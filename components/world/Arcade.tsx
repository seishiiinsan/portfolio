"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { drawGame, H, machine, step, W, wakeMachine } from "@/lib/arcade";
import { curveSlope, curveX } from "@/lib/street";
import { cue } from "@/lib/surprise";
import { enter, getVisit, subscribeVisit } from "@/lib/visit";
import { world } from "@/lib/world";
import { OUT, painted, uniforms } from "./festive";
import type { Fonts } from "./panels";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, powerAt } from "./pulse";
import { touchable } from "./touch";

/** Contre la façade de gauche, après les distributeurs, tournée vers qui descend la rue. */
const PLACE = { s: 37.05, u: -3.08 };
const TURN = 0.87;
const WIDE = 0.62;

/** Profil du meuble, de côté : profondeur (vers le joueur) et hauteur. */
const PROFILE: [number, number][] = [
  [-0.36, 0], [0.24, 0], [0.24, 0.76], [0.35, 0.86], [0.36, 0.93], [0.11, 1.0], [-0.04, 1.44], [0.12, 1.53], [0.16, 1.57], [0.13, 1.78], [-0.36, 1.8],
];
/** Dalle de l'écran, inclinée vers l'arrière. */
const SCREEN = { z: 0.015, y: 1.225, tilt: Math.atan(0.15 / 0.44), w: 0.52, h: 0.39 };

const base = (() => {
  const n = Math.hypot(1, curveSlope(PLACE.s));
  const right = new THREE.Vector3(1 / n, 0, curveSlope(PLACE.s) / n);
  const back = new THREE.Vector3(-right.z, 0, right.x);
  const out = right.clone().multiplyScalar(Math.cos(TURN)).addScaledVector(back, Math.sin(TURN));
  const across = new THREE.Vector3(0, 1, 0).cross(out);
  const at = new THREE.Vector3(curveX(PLACE.s), 0, -PLACE.s).addScaledVector(right, PLACE.u);
  return new THREE.Matrix4().makeBasis(across, new THREE.Vector3(0, 1, 0), out).setPosition(at);
})();

/** Où se tenir pour jouer, et où regarder. */
export function arcadePose(aspect: number) {
  const back = aspect > 1 ? 0.86 : Math.min(1.25, 0.56 / aspect);
  const at = (d: number, up = 0) => new THREE.Vector3(0, SCREEN.y + Math.sin(SCREEN.tilt) * d + up, SCREEN.z + Math.cos(SCREEN.tilt) * d).applyMatrix4(base);
  return { eye: at(back), center: at(0, aspect > 1 ? 0.02 : -0.06), before: at(1.9, -0.1) };
}

function canvas(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Tube cathodique : lignes, bombé léger et bords plus sombres. */
function tube(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), tGame: { value: map }, uOn: { value: 1 } },
    vertexShader: "varying vec2 vQ; varying float vD; void main() { vQ = uv; vec4 v = modelViewMatrix * vec4( position, 1.0 ); vD = -v.z; gl_Position = projectionMatrix * v; }",
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vD; uniform sampler2D tGame; uniform float uOn;
      void main() {
        vec2 q = vQ * 2.0 - 1.0;
        q *= 1.0 + 0.035 * q.yx * q.yx;
        vec2 edge = smoothstep( 1.0, 0.975, abs( q ) );
        vec3 c = texture2D( tGame, q * 0.5 + 0.5 ).rgb;
        // De loin, les lignes se fondent au lieu de moirer.
        c *= 1.0 - 0.22 * smoothstep( 2.2, 1.0, vD ) * ( 0.5 + 0.5 * cos( q.y * 3.14159 * ${H / 2}.0 ) );
        c *= 1.25 - 0.35 * dot( q, q ) * 0.5;
        c += 0.02 + 0.05 * smoothstep( 0.5, 0.0, length( vQ - vec2( 0.2, 0.85 ) ) );
        gl_FragColor = vec4( c * edge.x * edge.y * uOn, 1.0 );
        ${OUT}`,
  });
}

function cabinet(fonts: Fonts) {
  const root = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, tilt = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.rotation.x = tilt;
    root.add(o);
    return o;
  };
  const black = painted("#15131a", 0.1);
  const rubber = painted("#ffc533", 0.6);

  // Flancs : dégradé de nuit, soleil et bandes, comme sur les bornes d'époque.
  const art = canvas(410, 920, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 920);
    sky.addColorStop(0, "#2a1a6b");
    sky.addColorStop(0.55, "#d8327a");
    sky.addColorStop(1, "#ff8a3c");
    c.fillStyle = sky;
    c.fillRect(0, 0, 410, 920);
    c.fillStyle = "#ffd23f";
    c.beginPath();
    c.arc(190, 470, 120, 0, 7);
    c.fill();
    c.fillStyle = "#d8327a";
    for (let i = 0; i < 5; i++) c.fillRect(60, 480 + i * 24, 260, 5 + i * 2.4);
    c.fillStyle = "#1a1338";
    c.beginPath();
    c.moveTo(0, 640);
    for (const [x, y] of [[40, 640], [40, 600], [90, 600], [90, 560], [130, 560], [130, 630], [200, 630], [200, 585], [250, 585], [250, 615], [310, 615], [310, 570], [360, 570], [360, 640], [410, 640]]) c.lineTo(x, y);
    c.lineTo(410, 760);
    c.lineTo(0, 760);
    c.fill();
    c.fillStyle = "#3ddcff";
    c.fillRect(0, 760, 410, 14);
    c.fillRect(0, 788, 410, 7);
  });
  const shape = new THREE.Shape(PROFILE.map(([z, y]) => new THREE.Vector2(z, y)));
  const panel = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false }).rotateY(-Math.PI / 2);
  const flank = new THREE.ShapeGeometry(shape);
  const uv = flank.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + 0.38) / 0.8, uv.getY(i) / 1.8);
  const picture = painted("#ffffff", 0.35, art);
  picture.side = THREE.DoubleSide;
  add(panel, rubber, WIDE / 2 + 0.022);
  add(panel, rubber, -WIDE / 2);
  add(flank.clone().rotateY(-Math.PI / 2), picture, WIDE / 2 + 0.0235);
  add(flank.clone().rotateY(-Math.PI / 2), picture, -WIDE / 2 - 0.0235);
  flank.dispose();

  // Panneaux entre les flancs, un par arête du profil.
  PROFILE.forEach(([z0, y0], i) => {
    const [z1, y1] = PROFILE[(i + 1) % PROFILE.length];
    if (i === 0) return;
    const long = Math.hypot(z1 - z0, y1 - y0);
    const o = add(new THREE.BoxGeometry(WIDE, long, 0.018), black, 0, (y0 + y1) / 2, (z0 + z1) / 2);
    o.rotation.x = Math.atan2(z1 - z0, y1 - y0);
    o.translateZ(i < 9 ? -0.012 : 0.012);
  });

  // Monnayeur.
  add(new THREE.BoxGeometry(0.3, 0.34, 0.012), painted("#2a2830", 0.9), 0, 0.38, 0.245);
  for (const x of [-0.07, 0.07]) {
    add(new THREE.BoxGeometry(0.075, 0.1, 0.014), painted("#0b0a0d", 0.6), x, 0.45, 0.25);
    add(new THREE.BoxGeometry(0.03, 0.042, 0.016), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.12) }), x, 0.455, 0.251);
  }

  // Pupitre : manche et boutons.
  const deck = new THREE.Group();
  deck.position.set(0, 0.965, 0.235);
  deck.rotation.x = Math.atan2(0.07, 0.25);
  root.add(deck);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    deck.add(o);
    return o;
  };
  const steel = painted("#b9bac4", 1.4);
  put(new THREE.CylinderGeometry(0.034, 0.036, 0.006, 24), black, -0.16, 0.004, 0);
  put(new THREE.CylinderGeometry(0.0055, 0.0055, 0.08, 10), steel, -0.16, 0.042, 0);
  put(new THREE.SphereGeometry(0.02, 20, 14), painted("#d3261d", 1.2), -0.16, 0.088, 0);
  const jump = new THREE.MeshBasicMaterial({ color: "#ff5a4a" });
  put(new THREE.CylinderGeometry(0.031, 0.033, 0.01, 24), steel, 0.12, 0.005, 0.01);
  const button = put(new THREE.CylinderGeometry(0.024, 0.025, 0.016, 24), jump, 0.12, 0.014, 0.01);
  for (const [x, tint] of [[0.2, "#ffc533"], [0.045, "#2f7fe0"]] as const) {
    put(new THREE.CylinderGeometry(0.02, 0.022, 0.008, 20), steel, x, 0.004, -0.02);
    put(new THREE.CylinderGeometry(0.014, 0.015, 0.012, 20), painted(tint, 1), x, 0.011, -0.02);
  }

  // Fronton lumineux.
  const title = canvas(1024, 340, (c) => {
    const g = c.createLinearGradient(0, 0, 1024, 0);
    g.addColorStop(0, "#d8327a");
    g.addColorStop(1, "#ff8a3c");
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 340);
    c.fillStyle = "#3ddcff";
    c.fillRect(0, 292, 1024, 16);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    c.font = `400 118px ${fonts.display}`;
    c.lineWidth = 30;
    c.strokeStyle = "#1a1338";
    c.strokeText("Saute-flaques", 512, 160, 940);
    c.fillStyle = "#fff3df";
    c.fillText("Saute-flaques", 512, 160, 940);
  });
  const marquee = new THREE.MeshBasicMaterial({ map: title });
  const front = add(new THREE.PlaneGeometry(WIDE - 0.01, 0.2), marquee, 0, 1.675, 0.149);
  front.rotation.x = -Math.atan2(0.03, 0.21);

  // Écran.
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const glass = tube(map);
  add(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), glass, 0, SCREEN.y, SCREEN.z + 0.022, -SCREEN.tilt);

  // Lueur de l'écran au sol, et ombre sous le meuble.
  const pool = (size: number, z: number, y: number, tint: string, add: boolean) => {
    const o = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: { uOn: { value: 1 } },
        vertexShader: "varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
        fragmentShader: `varying vec2 vQ; uniform float uOn; void main() { float a = max( 0.0, 1.0 - length( vQ ) ); gl_FragColor = vec4( ${tint}, a * a * uOn ); }`,
      }),
    );
    o.position.set(0, y, z);
    o.layers.set(DETAIL_LAYER);
    o.renderOrder = 1;
    root.add(o);
    return o.material;
  };
  pool(1.5, -0.05, 0.012, "vec3( 0.0 )", false);
  const spill = pool(2.2, 0.75, 0.016, "vec3( 0.19, 0.1, 0.18 )", true);

  root.applyMatrix4(base);
  root.traverse((o) => {
    if (o.layers.mask === 1) o.layers.enable(DETAIL_LAYER);
  });
  return { root, map, screen: c.getContext("2d")!, glass, marquee, jump, button, spill, textures: [art, title, map] };
}

/** La borne d'arcade : elle joue seule en attendant quelqu'un, puis se laisse jouer pour de vrai. */
export default function Arcade({ fonts }: { fonts: Fonts }) {
  const it = useMemo(() => cabinet(fonts), [fonts]);
  const hit = useMemo(() => new THREE.BoxGeometry(WIDE + 0.1, 1.85, 0.8).translate(0, 0.92, 0).applyMatrix4(base), []);
  const clock = useMemo(() => ({ t: 0, due: 0 }), []);
  useEffect(() => {
    wakeMachine();
    // Chacun trouve une borne prête, et la laisse de même.
    return subscribeVisit(wakeMachine);
  }, []);
  useEffect(
    () => () => {
      hit.dispose();
      it.textures.forEach((t) => t.dispose());
      it.root.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.geometry.dispose(), (o.material as THREE.Material).dispose());
      });
    },
    [it, hit],
  );
  useFrame((_, delta) => {
    const playing = getVisit() === "arcade";
    const power = powerAt(-PLACE.s, 0.4);
    it.glass.uniforms.uOn.value = power;
    it.marquee.color.setScalar(1.15 * power);
    it.spill.uniforms.uOn.value = power;
    // Loin des yeux, la borne ne dessine rien.
    if (!playing && Math.abs(world.z + PLACE.s) > 18) return;
    const dt = Math.min(delta, 0.05);
    const g = machine.game;
    const still = world.reduced && !playing;
    if (!still) {
      clock.t += dt;
      const noise = step(g, dt);
      if (noise) cue(noise);
    }
    it.jump.color.setRGB(1.6, 0.25, 0.16).multiplyScalar((0.7 + 0.5 * Math.sin(clock.t * 4)) * power);
    it.button.position.y = playing && g.held ? 0.008 : 0.014;
    clock.due -= delta;
    if (!playing && clock.due > 0) return;
    clock.due = still ? Infinity : 0.045;
    drawGame(it.screen, g, fonts, clock.t);
    it.map.needsUpdate = true;
  });
  return (
    <>
      <primitive object={it.root} />
      <mesh geometry={hit} visible={false} {...touchable(() => enter("arcade"), 14)} />
    </>
  );
}
