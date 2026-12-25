"use client";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, Noise, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from "postprocessing";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from "react";
import * as THREE from "three";
import { report } from "@/lib/progress";
import { computeStops, curveSlope, curveX, panels, smooth } from "@/lib/street";
import { getSeason, type SeasonId } from "@/lib/season";
import { enter, getVisit, inShop, isShop, type PlaceId } from "@/lib/visit";
import { CHAPTERS, world } from "@/lib/world";
import Alley, { alleyPose } from "./Alley";
import Arcade, { arcadePose } from "./Arcade";
import Glass from "./Glass";
import Ground from "./Ground";
import Life, { catPose } from "./Life";
import Boards, { boardPose } from "./Boards";
import { useGlb, warm } from "./load";
import { DETAIL_LAYER, prepareStreet } from "./materials";
import { linkFor, panelTexture, type Fonts } from "./panels";
import { AWAKE, greetAt, powerAt, pulse, splash } from "./pulse";
import { touchable } from "./touch";
import Train from "./Train";
import Vending from "./Vending";

type Weather = "neige" | "sec" | "pluie";
/** Décor de chaque fête, chargé seulement pendant celle-ci (dates dans lib/season.ts). `sky` : clarté du ciel. */
const DECOR: Record<SeasonId, { Decor: ComponentType<{ lite: boolean }>; weather: Weather; sky: number }> = {
  "nouvel-an": { Decor: lazy(() => import("./NewYear")), weather: "sec", sky: 0.16 },
  noel: { Decor: lazy(() => import("./Christmas")), weather: "neige", sky: 1 },
  "saint-valentin": { Decor: lazy(() => import("./Valentine")), weather: "sec", sky: 0.8 },
  paques: { Decor: lazy(() => import("./Easter")), weather: "sec", sky: 1.1 },
  cerisiers: { Decor: lazy(() => import("./Blossom")), weather: "sec", sky: 1 },
  halloween: { Decor: lazy(() => import("./Halloween")), weather: "pluie", sky: 0.3 },
};

const FOG = "#4a4266";
/** Au-dessus de 1, le panneau rayonne légèrement (bloom) tout en restant lisible. */
const PANEL_GLOW = 1.12;

/** Décode une image encodée en racine carrée vers des valeurs linéaires HDR. */
function decode(img: HTMLImageElement, range: number) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(px.length);
  const row = c.width * 4;
  for (let y = 0; y < c.height; y++)
    for (let i = 0; i < row; i++) {
      const v = px[y * row + i] / 255;
      out[(c.height - 1 - y) * row + i] = i % 4 === 3 ? 1 : v * v * range;
    }
  const t = new THREE.DataTexture(out, c.width, c.height, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function Surroundings() {
  const { gl, scene } = useThree();
  const env = useLoader(THREE.ImageLoader, "/world/env.webp");
  const sky = useLoader(THREE.TextureLoader, "/world/sky.webp");

  useLayoutEffect(() => {
    const src = decode(env, 16);
    const pm = new THREE.PMREMGenerator(gl);
    const rt = pm.fromEquirectangular(src);
    scene.environment = rt.texture;
    src.dispose();
    pm.dispose();
    return () => {
      scene.environment = null;
      rt.dispose();
    };
  }, [env, gl, scene]);

  const material = useMemo(() => {
    sky.colorSpace = THREE.NoColorSpace;
    sky.wrapS = THREE.RepeatWrapping;
    sky.generateMipmaps = false;
    sky.minFilter = THREE.LinearFilter;
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { tSky: { value: sky }, uSky: pulse.sky, uFlash: pulse.flash, haze: { value: new THREE.Color(FOG) } },
      vertexShader: `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 d; uniform sampler2D tSky; uniform vec3 haze, uFlash; uniform float uSky;
        void main(){ vec3 n = normalize( d ); float h = max( n.y, 0.0 );
        vec2 uv = vec2( atan( -n.z, n.x ) / 6.2831853 + 0.5, asin( h ) / 1.5707963 );
        vec3 c = texture2D( tSky, uv ).rgb; c = c * c * 4.0; c *= 0.95 / ( 1.0 + 1.1 * dot( c, vec3( 0.3, 0.5, 0.2 ) ) );
        c = mix( haze * 1.2, c, smoothstep( 0.0, 0.16, h ) ) * uSky + uFlash * 0.12;
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
  }, [sky]);

  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[10, 48, 24]} />
    </mesh>
  );
}

/** Les panneaux d'un projet font entrer dans sa boutique ; celui du contact ouvre un courriel. */
function opener(key: string) {
  const id = key.split(":")[0];
  if (isShop(id)) return () => enter(id);
  const href = linkFor(key);
  return href ? () => void (location.href = href) : undefined;
}

function Panels({ fonts, scale }: { fonts: Fonts; scale: number }) {
  const items = useMemo(
    () =>
      Object.entries(panels).map(([key, p]) => {
        const right = new THREE.Vector3(...p.right);
        const normal = new THREE.Vector3(...p.normal);
        const m = new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), normal).setPosition(...(p.center as [number, number, number]));
        const material = new THREE.MeshBasicMaterial({ map: panelTexture(key, fonts, scale) });
        const seed = (Math.abs(p.center[0] * 7.3 + p.center[1] * 3.1) % 1) * 0.8;
        return { key, p, m, material, seed, open: opener(key) };
      }),
    [fonts, scale],
  );
  useEffect(() => () => items.forEach((i) => (i.material.map!.dispose(), i.material.dispose())), [items]);
  useFrame(() => {
    for (const { material, p, seed } of items) material.color.setScalar(PANEL_GLOW * powerAt(p.center[2], seed) * (0.9 + 0.16 * greetAt(p.center[2])));
  });

  return items.map(({ key, p, m, material, open }) => (
    <mesh
      key={key}
      matrix={m}
      matrixAutoUpdate={false}
      material={material}
      {...(open && touchable(open))}
    >
      <planeGeometry args={[p.w, p.h]} />
    </mesh>
  ));
}

/** Fait avancer le temps de la rue et, à l'arrivée, son allumage. */
function Pulse() {
  // Une arrivée directe sur un chapitre ou un visiteur qui préfère le calme trouvent la rue déjà allumée.
  useLayoutEffect(() => {
    pulse.wake.value = world.reduced || world.target > 0.02 ? AWAKE : -0.7;
    pulse.sway.value = world.reduced ? 0 : 1;
  }, []);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (!world.reduced) pulse.time.value += dt;
    pulse.me.value = world.z;
    // Qui se met en marche n'attend pas : l'allumage presse le pas avec lui.
    if (pulse.wake.value < AWAKE) pulse.wake.value += dt * (world.target > 0.02 ? 4 : 1);
  });
  return null;
}

const EYE = 1.62;
/** Longueur d'un pas, et cadence maximale quand on défile vite (pas par seconde). */
const STRIDE = 0.8;
const CADENCE = 2.1;

/** Durée d'une approche, en secondes : la ruelle se parcourt à pied. */
const APPROACH = 2.7;
const WALK = 8;

/** Point d'une courbe lisse passant par quatre points, départ et arrivée compris. */
function along(p: THREE.Vector3[], t: number, out: THREE.Vector3) {
  const x = Math.min(t, 0.99999) * (p.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const a = p[Math.max(i - 1, 0)];
  const b = p[i];
  const c = p[i + 1];
  const d = p[Math.min(i + 2, p.length - 1)];
  const at = (k: "x" | "y" | "z") =>
    0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
  return out.set(at("x"), at("y"), at("z"));
}

function CameraRig({ focus }: { focus: RefObject<DepthOfFieldEffect | null> }) {
  const { camera, size } = useThree();
  const stops = useMemo(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    cam.fov = aspect > 1.2 ? 46 : aspect > 0.8 ? 54 : 62;
    cam.aspect = aspect;
    cam.layers.enable(DETAIL_LAYER);
    cam.near = 0.08;
    cam.far = 260;
    cam.updateProjectionMatrix();
    return computeStops(cam.fov, aspect);
  }, [camera, size]);
  const tmp = useMemo(() => ({ look: new THREE.Vector3(), dir: new THREE.Vector3(), p: new THREE.Vector2(), s: NaN, t: 0, walk: 0, ahead: new THREE.Vector3(), blur: 0, shop: null as PlaceId | null, go: getVisit() ? 1 : 0, foot: 0, dirNow: new THREE.Vector3(), eye: new THREE.Vector3(), at: new THREE.Vector3(), way: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], from: new THREE.Quaternion() }), []);
  // Au doigt, le « pointeur » saute d'un toucher à l'autre : le regard ne le suit pas.
  const mouse = useMemo(() => matchMedia("(hover: hover) and (pointer: fine)").matches, []);

  useFrame(({ pointer }, dt) => {
    const cam = camera as THREE.PerspectiveCamera;
    const k = world.reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 5);
    world.current += (world.target - world.current) * k;
    const last = CHAPTERS.length - 1;
    const x = Math.min(Math.max(world.current, 0), last);
    const i = Math.min(Math.floor(x), last - 1);
    const f = x - i;
    // Ralentit près des panneaux sans jamais s'arrêter.
    const e = f - 0.105 * Math.sin(2 * Math.PI * f);
    const a = stops[i];
    const b = stops[i + 1];
    const s = a.s + (b.s - a.s) * e;
    const u = a.u + (b.u - a.u) * smooth(0.15, 0.85, f);

    const n = Math.hypot(1, curveSlope(s));
    cam.position.set(curveX(s) + u / n, EYE, -(s - (u * curveSlope(s)) / n));

    // Regard : loin devant, tourné vers le panneau à l'approche de chaque arrêt.
    const ahead = s + 11;
    tmp.dir.set(curveX(ahead) - cam.position.x, 0.45, -ahead - cam.position.z).normalize();
    let near: typeof a | null = null;
    let w = 0;
    if (f < 0.24) {
      near = a;
      w = 1 - smooth(0.03, 0.24, f);
    } else if (f > 0.5) {
      near = b;
      w = smooth(0.5, 0.96, f);
    }
    if (near && w > 0) {
      tmp.look.set(...near.target).sub(cam.position).normalize();
      // Laisse le panneau hors du centre pour garder la rue dans le cadre.
      const shift = near.offset * (cam.aspect / 1.78) * Math.sign(near.u || 0);
      const c = Math.cos(shift);
      const q = Math.sin(shift);
      const { x: lx, z: lz } = tmp.look;
      tmp.look.x = lx * c - lz * q;
      tmp.look.z = lx * q + lz * c;
      // À l'entrée, on garde la chaussée visible sous le portique.
      tmp.dir.lerp(tmp.look, near === stops[0] ? w * 0.42 : w).normalize();
    }
    if (!world.reduced) {
      const h = Math.min(Math.max(dt, 0.001), 0.1);
      if (mouse) tmp.p.lerp(pointer, 1 - Math.exp(-h * 2.8));
      // Balancement de la marche, d'autant plus net qu'on avance ; à l'arrêt, une simple respiration.
      const speed = (Number.isNaN(tmp.s) ? 0 : Math.abs(s - tmp.s) / h) + tmp.walk;
      world.pace += (Math.min(speed / 1.6, 1) - world.pace) * (1 - Math.exp(-h * 4));
      world.steps += Math.min(speed / STRIDE, CADENCE) * h;
      tmp.t += h;
      const beat = world.steps * Math.PI;
      // Le pied se pose un peu devant : l'onde s'élargit et remonte dans le champ de vision.
      const foot = Math.floor(world.steps);
      if (foot !== tmp.foot) {
        tmp.foot = foot;
        const side = foot % 2 ? 0.16 : -0.16;
        if (!getVisit() && !tmp.walk) splash(cam.position.x + side + (curveX(s + 1.7) - curveX(s)), cam.position.z - 1.7, 0.45 + 0.55 * world.pace);
      }
      const sideways = (Math.sin(beat) * 0.016 * world.pace + Math.sin(tmp.t * 0.5) * 0.004) / n;
      cam.position.x += sideways;
      cam.position.z -= sideways * curveSlope(s);
      cam.position.y += (Math.abs(Math.sin(beat)) - 0.5) * 0.026 * world.pace + Math.sin(tmp.t * 1.1) * 0.003;
    }
    if (!world.reduced && pulse.shiver.value > 0) {
      // Le métro passe : la rue tremble à peine sous les pieds.
      const jolt = pulse.shiver.value * 0.0075;
      cam.position.y += jolt * (Math.sin(tmp.t * 61) + 0.6 * Math.sin(tmp.t * 87 + 1));
      cam.position.x += jolt * 0.5 * Math.sin(tmp.t * 73);
    }
    tmp.s = s;
    tmp.look.copy(cam.position).add(tmp.dir);
    cam.up.set(0, 1, 0);
    cam.lookAt(tmp.look);
    // La tête suit la souris : largement en marchant, à peine devant un panneau à lire.
    const free = 1 - 0.62 * w;
    cam.rotateY(-tmp.p.x * 0.17 * free);
    cam.rotateX(tmp.p.y * 0.075 * free);
    cam.rotateZ(Math.sin(world.steps * Math.PI) * 0.0022 * world.pace);

    // Visite : la caméra longe l'enseigne, passe par la première travée et se tourne vers le caisson.
    const visit = getVisit();
    if (visit) tmp.shop = visit;
    const go = world.reduced ? (visit ? 1 : 0) : Math.min(1, Math.max(0, tmp.go + (Math.min(dt, 0.1) / (tmp.shop === "ruelle" ? WALK : APPROACH)) * (visit ? 1 : -1)));
    tmp.go = go;
    // Devant une surprise, on reste dans la rue : le son et les passants ne changent pas.
    world.inside = tmp.shop && isShop(tmp.shop) ? go : 0;
    world.hidden = tmp.shop === "ruelle" ? smooth(0.2, 0.75, go) : 0;
    if (tmp.shop && go > 0) {
      const [outside, pane, stand] = tmp.way;
      let e = go * go * go * (go * (go * 6 - 15) + 10);
      let turn = smooth(0.08, 0.8, e);
      if (tmp.shop === "ruelle") {
        // On marche d'un pas égal, le regard droit devant, puis il se pose sur les plaques.
        e = smooth(0, 1, go);
        const pose = alleyPose(cam.aspect);
        along([cam.position, ...pose.way], e, tmp.eye);
        const d = tmp.eye.distanceTo(tmp.ahead);
        tmp.walk = d < 1 && dt > 0 ? Math.min(d / Math.min(Math.max(dt, 0.001), 0.1), 3) : 0;
        tmp.ahead.copy(tmp.eye);
        if (!world.reduced) tmp.eye.y += (Math.abs(Math.sin(world.steps * Math.PI)) - 0.5) * 0.026 * world.pace;
        tmp.at.lerpVectors(pose.ahead, pose.center, smooth(0.6, 0.97, e));
        turn = smooth(0.01, 0.2, e);
      } else if (!isShop(tmp.shop)) {
        const pose = tmp.shop === "arcade" ? arcadePose(cam.aspect) : catPose();
        tmp.at.copy(pose.center);
        along([cam.position, pose.before, pose.eye], e, tmp.eye);
      } else {
        outside.set(...inShop(tmp.shop, 2.35, EYE, -1.25));
        pane.set(...inShop(tmp.shop, 2.1, 1.56, 0));
        const pose = boardPose(tmp.shop, cam.aspect);
        stand.set(...pose.eye);
        along([cam.position, outside, pane, stand], e, tmp.eye);
        tmp.at.set(...pose.center);
        tmp.at.y -= 0.1; // laisse la place des boutons sous le caisson
      }
      tmp.from.copy(cam.quaternion);
      cam.position.copy(tmp.eye);
      cam.lookAt(tmp.at);
      const loose = isShop(tmp.shop) || tmp.shop === "ruelle" ? 1 : 0.25;
      cam.rotateY(-tmp.p.x * 0.1 * loose);
      cam.rotateX(tmp.p.y * 0.05 * loose);
      // Le regard se tourne vers la boutique avant que le corps n'y entre.
      cam.quaternion.slerpQuaternions(tmp.from, cam.quaternion.clone(), turn);
    } else {
      tmp.walk = 0;
      if (!visit) tmp.shop = null;
    }
    world.x = cam.position.x;
    world.eye = cam.position.y;
    world.z = cam.position.z;
    cam.getWorldDirection(tmp.dirNow);
    world.yaw = Math.atan2(-tmp.dirNow.x, -tmp.dirNow.z);

    // Mise au point sur la boutique devant laquelle on s'arrête ; le reste s'adoucit.
    const lens = focus.current;
    if (lens) {
      const on = go > 0 ? 0 : near && near !== stops[0] ? smooth(0.25, 0.9, w) : 0;
      tmp.blur += (on - tmp.blur) * (1 - Math.exp(-Math.min(dt, 0.1) * 4));
      const d = near ? Math.hypot(near.target[0] - cam.position.x, near.target[2] - cam.position.z) : 12;
      lens.cocMaterial.focusDistance = d + 1.2;
      lens.cocMaterial.focusRange = d * 0.55 + 5 + (1 - tmp.blur) * 60;
      lens.bokehScale = 2 * tmp.blur;
    }
  });
  return null;
}

function Street({ url, shops, reflection, rain }: { url: string; shops: string; reflection: number; rain: number }) {
  const gltf = useGlb(url, (part) => report("street", part));
  const { gl } = useThree();
  const ground = useMemo(() => {
    prepareStreet(gltf.scene, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    let g: THREE.Mesh | null = null;
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).name === "ground") g = o as THREE.Mesh;
    });
    return g as THREE.Mesh | null;
  }, [gltf, gl]);
  return (
    <>
      <primitive object={gltf.scene} />
      {ground && <Ground source={ground} scale={reflection} rain={rain} />}
      <Suspense fallback={null}>
        <Shops url={shops} />
      </Suspense>
      <Suspense fallback={null}>
        <Glass />
      </Suspense>
    </>
  );
}

/** Garni des boutiques : chargé une fois la rue en place, pour ne pas retarder la première image. */
function Shops({ url }: { url: string }) {
  const gltf = useGlb(url);
  const { gl, scene, camera } = useThree();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    prepareStreet(gltf.scene, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    warm(gl, gltf.scene, camera, scene, outputs()).then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [gltf, gl, scene, camera]);
  return ready ? <primitive object={gltf.scene} /> : null;
}

/** Les deux sorties où la scène est dessinée : l'écran, et les images intermédiaires. */
let offscreen: THREE.WebGLRenderTarget | null = null;
const outputs = () => [null, (offscreen ??= new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }))];

/** Une fois tout chargé, prépare la carte graphique, puis lance le rendu. */
function Warmup({ onDone }: { onDone: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let live = true;
    report("street", 1);
    report("rest", 1);
    warm(gl, scene, camera, scene, outputs(), (part) => report("warm", part)).then(() => live && onDone());
    return () => {
      live = false;
    };
  }, [gl, scene, camera, onDone]);
  return null;
}

/** Signale la première image réellement affichée. */
function Ready({ onReady }: { onReady: () => void }) {
  const [n, setN] = useState(0);
  useFrame(() => {
    if (n < 3) {
      setN(n + 1);
      if (n === 2) onReady();
    }
  });
  return null;
}

export default function World({ lite, fonts, onReady }: { lite: boolean; fonts: Fonts; onReady: () => void }) {
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, lite ? 1.5 : 1.75));
  const [effects, setEffects] = useState(!lite);
  const [{ Decor, weather }] = useState(() => {
    const id = getSeason();
    const season = id ? DECOR[id] : { Decor: null, weather: "pluie" as Weather, sky: 1 };
    pulse.sky.value = season.sky;
    pulse.snow.value = season.weather === "neige" ? 1 : 0;
    return season;
  });
  const rain = weather === "pluie";
  const [lens, setLens] = useState(!lite);
  const focus = useRef<DepthOfFieldEffect>(null);
  const [warmed, setWarmed] = useState(false);
  const start = useCallback(() => setWarmed(true), []);

  useEffect(() => {
    report("code", 1);
    const files = THREE.DefaultLoadingManager;
    files.onProgress = (_, loaded, total) => report("rest", loaded / total);
    return () => void (files.onProgress = () => {});
  }, []);

  return (
    <Canvas
      dpr={dpr}
      frameloop={warmed ? "always" : "never"}
      gl={{ antialias: lite, powerPreference: "high-performance", stencil: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      camera={{ position: [0, EYE, 10] }}
      eventSource={document.body}
      eventPrefix="client"
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => (document.documentElement.dataset.mode = "text"))}
    >
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, 0.0085]} />
      <CameraRig focus={focus} />
      <Suspense fallback={null}>
        <Pulse />
        <Surroundings />
        <Panels fonts={fonts} scale={lite ? 0.75 : 1} />
        <Street url={lite ? "/world/street-lite.glb" : "/world/street.glb"} shops={lite ? "/world/shops-lite.glb" : "/world/shops.glb"} reflection={lite ? 0.35 : 0.5} rain={world.reduced || !rain ? 0 : 1} />
        <Life lite={lite} rain={rain} dry={weather === "sec"} />
        <Alley street={lite ? "/world/street-lite.glb" : "/world/street.glb"} shops={lite ? "/world/shops-lite.glb" : "/world/shops.glb"} fonts={fonts} scale={lite ? 0.7 : 1} />
        <Train lite={lite} />
        <Vending />
        <Arcade fonts={fonts} />
        {Decor && <Decor lite={lite} />}
        <Boards fonts={fonts} scale={lite ? 0.75 : 1} />
        <Warmup onDone={start} />
        <Ready onReady={onReady} />
        <PerformanceMonitor
          flipflops={2}
          onDecline={() => {
            // On renonce d'abord au flou, puis à la définition, enfin aux autres effets.
            if (lens) return setLens(false);
            setDpr((d) => {
              if (d <= 1) setEffects(false);
              return Math.max(0.8, d - 0.35);
            });
          }}
        />
      </Suspense>
      {effects && (
        <EffectComposer multisampling={0}>
          {lens ? <DepthOfField ref={focus} focusDistance={12} focusRange={60} bokehScale={0} resolutionScale={0.5} /> : <></>}
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.95} luminanceSmoothing={0.35} radius={0.72} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
          <Vignette offset={0.28} darkness={0.52} />
          <Noise blendFunction={BlendFunction.OVERLAY} opacity={0.045} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
