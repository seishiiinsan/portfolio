"use client";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { PerformanceMonitor, useGLTF } from "@react-three/drei";
import { Bloom, EffectComposer, Noise, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { computeStops, curveSlope, curveX, panels, smooth } from "@/lib/street";
import { CHAPTERS, world } from "@/lib/world";
import Glass from "./Glass";
import Ground from "./Ground";
import { DETAIL_LAYER, prepareStreet } from "./materials";
import { linkFor, panelTexture, type Fonts } from "./panels";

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
      uniforms: { tSky: { value: sky }, haze: { value: new THREE.Color(FOG) } },
      vertexShader: `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 d; uniform sampler2D tSky; uniform vec3 haze;
        void main(){ vec3 n = normalize( d ); float h = max( n.y, 0.0 );
        vec2 uv = vec2( atan( -n.z, n.x ) / 6.2831853 + 0.5, asin( h ) / 1.5707963 );
        vec3 c = texture2D( tSky, uv ).rgb; c = c * c * 4.0; c *= 0.95 / ( 1.0 + 1.1 * dot( c, vec3( 0.3, 0.5, 0.2 ) ) );
        c = mix( haze * 1.2, c, smoothstep( 0.0, 0.16, h ) );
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

function Panels({ fonts, scale }: { fonts: Fonts; scale: number }) {
  const items = useMemo(
    () =>
      Object.entries(panels).map(([key, p]) => {
        const right = new THREE.Vector3(...p.right);
        const normal = new THREE.Vector3(...p.normal);
        const m = new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), normal).setPosition(...(p.center as [number, number, number]));
        return { key, p, m, map: panelTexture(key, fonts, scale), href: linkFor(key) };
      }),
    [fonts, scale],
  );
  useEffect(() => () => items.forEach((i) => i.map.dispose()), [items]);

  return items.map(({ key, p, m, map, href }) => (
    <mesh
      key={key}
      matrix={m}
      matrixAutoUpdate={false}
      onClick={href ? () => (href.startsWith("mailto:") ? (location.href = href) : window.open(href, "_blank", "noopener")) : undefined}
      onPointerOver={href ? () => (document.body.style.cursor = "pointer") : undefined}
      onPointerOut={href ? () => (document.body.style.cursor = "") : undefined}
    >
      <planeGeometry args={[p.w, p.h]} />
      <meshBasicMaterial map={map} color={new THREE.Color(PANEL_GLOW, PANEL_GLOW, PANEL_GLOW)} />
    </mesh>
  ));
}

const EYE = 1.62;

function CameraRig() {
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
  const tmp = useMemo(() => ({ look: new THREE.Vector3(), dir: new THREE.Vector3(), p: new THREE.Vector2() }), []);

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
    if (!world.reduced) tmp.p.lerp(pointer, 1 - Math.exp(-dt * 2.5));
    tmp.look.copy(cam.position).add(tmp.dir);
    cam.up.set(0, 1, 0);
    cam.lookAt(tmp.look);
    cam.rotateY(-tmp.p.x * 0.035);
    cam.rotateX(tmp.p.y * 0.02);
  });
  return null;
}

function Street({ url, shops, reflection }: { url: string; shops: string; reflection: number }) {
  const gltf = useGLTF(url, false, true);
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
      {ground && <Ground source={ground} scale={reflection} />}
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
  const gltf = useGLTF(url, false, true);
  const { gl } = useThree();
  useMemo(() => prepareStreet(gltf.scene, Math.min(8, gl.capabilities.getMaxAnisotropy())), [gltf, gl]);
  return <primitive object={gltf.scene} />;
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

  return (
    <Canvas
      dpr={dpr}
      gl={{ antialias: lite, powerPreference: "high-performance", stencil: false, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 }}
      camera={{ position: [0, EYE, 10] }}
      eventSource={document.body}
      eventPrefix="client"
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => (document.documentElement.dataset.mode = "text"))}
    >
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, 0.0085]} />
      <CameraRig />
      <Suspense fallback={null}>
        <Surroundings />
        <Panels fonts={fonts} scale={lite ? 0.75 : 1} />
        <Street url={lite ? "/world/street-lite.glb" : "/world/street.glb"} shops={lite ? "/world/shops-lite.glb" : "/world/shops.glb"} reflection={lite ? 0.35 : 0.5} />
        <Ready onReady={onReady} />
        <PerformanceMonitor
          flipflops={2}
          onDecline={() => setDpr((d) => {
            if (d <= 1) setEffects(false);
            return Math.max(0.8, d - 0.35);
          })}
        />
      </Suspense>
      {effects && (
        <EffectComposer multisampling={0}>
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
