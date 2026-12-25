"use client";
import { useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useDecor, type Built } from "./decor";
import { draw, FOG_GLSL, OUT, uniforms } from "./figure";
import { MIRROR } from "./festive";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, pulse } from "./pulse";
import { getVisit } from "@/lib/visit";
import { CAR, CARS, CROSS, LINE, runLine, train, tremor } from "@/lib/train";
import { world } from "@/lib/world";

/** Repère de la ligne : x vers la droite de la rue, z vers le visiteur. */
const base = new THREE.Matrix4()
  .makeBasis(new THREE.Vector3(CROSS.rx, 0, CROSS.rz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-CROSS.rz, 0, CROSS.rx))
  .setPosition(CROSS.x, 0, CROSS.z);

/** Façade de l'immeuble de gauche, percée du portail. */
const GATE = -3.9;
const DECK = LINE.rail - 0.42;
const SIDE = 1.33;
const TALL = 2.75;

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
  new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** Acier et béton de l'ouvrage : lueur chaude venue des enseignes, d'en bas, et bleu du ciel. */
function steel(color: THREE.ColorRepresentation, rust: number) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), uColor: { value: new THREE.Color(color) }, uTrain: pulse.train },
    vertexShader: "varying vec3 vP, vN, vL; void main() { vL = position; vec4 w = modelMatrix * vec4( position, 1.0 ); vP = w.xyz; vN = mat3( modelMatrix ) * normal; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: /* glsl */ `
      varying vec3 vP, vN, vL; uniform vec3 uColor; uniform vec2 uTrain; uniform float uWet;
      ${PULSE_GLSL}
      ${FOG_GLSL}
      float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
      float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      void main() {
        vec3 n = normalize( vN );
        float d = distance( vP, cameraPosition );
        vec2 q = vL.xy + vL.zz * 0.7;
        // Coulures : l'eau descend, la rouille avec elle.
        float grime = noise( vec2( q.x * 5.0, q.y * 0.7 ) ) * 0.6 + noise( q * 9.0 ) * 0.4;
        vec3 base = uColor * ( 0.55 + 0.7 * grime );
        base = mix( base, vec3( 0.16, 0.07, 0.035 ), ${rust.toFixed(2)} * smoothstep( 0.55, 0.8, grime ) );
        float near = smoothstep( 13.0, 2.0, abs( vL.x ) );
        vec3 l = vec3( 0.16, 0.16, 0.29 ) * ( 0.75 + 0.45 * n.y );
        l += vec3( 1.0, 0.62, 0.42 ) * near * ( 0.32 + 0.55 * max( -n.y, 0.0 ) ) * ( 0.75 + 0.35 * sin( vL.x * 1.7 ) );
        l += vec3( 1.0, 0.86, 0.66 ) * uTrain.y * 0.7 * smoothstep( ${(DECK - 0.2).toFixed(2)}, ${(DECK + 0.8).toFixed(2)}, vP.y );
        // Rangées de rivets le long des semelles et des raidisseurs, chacun avec son point clair et son ombre.
        vec2 rivet = vec2( vL.x, vL.y - ${DECK.toFixed(3)} );
        float row = smoothstep( 0.05, 0.03, abs( abs( rivet.y ) - 0.52 ) ) * step( 0.6, abs( n.z ) );
        vec2 c = ( vec2( fract( rivet.x / 0.14 ), 0.5 + ( abs( rivet.y ) - 0.52 ) / 0.14 ) - 0.5 ) * 0.14;
        float dome = smoothstep( 0.02, 0.014, length( c ) ) * row * smoothstep( 22.0, 12.0, d );
        base *= 1.0 + dome * ( 0.35 - 26.0 * c.y );
        base *= 1.0 - 0.45 * row * smoothstep( 0.03, 0.02, length( c + vec2( 0.0, 0.008 ) ) ) * ( 1.0 - dome );
        // L'arête mouillée des semelles prend un reflet.
        vec3 v = normalize( cameraPosition - vP );
        l += vec3( 0.5, 0.42, 0.5 ) * pow( 1.0 - abs( dot( n, v ) ), 4.0 ) * ( 0.4 + 0.6 * uWet );
        gl_FragColor = vec4( mix( base * l * dawn( vP.z ), HAZE, veil( d ) ), 1.0 );
        ${OUT}`,
  });
}

/** Flanc d'une voiture : inox brossé, filet de couleur, fenêtres et voyageurs. */
function side(seed: number) {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 320;
  const g = c.getContext("2d")!;
  const k = c.width / CAR;
  const metal = g.createLinearGradient(0, 0, 0, 320);
  for (const [t, v] of [[0, "#8f949c"], [0.12, "#aab0b8"], [0.6, "#969ca5"], [1, "#5f646d"]] as const) metal.addColorStop(t, v);
  g.fillStyle = metal;
  g.fillRect(0, 0, 2048, 320);
  g.fillStyle = "rgba(30,34,42,.18)";
  for (let y = 190; y < 300; y += 14) g.fillRect(0, y, 2048, 2);
  g.fillStyle = "#1f9b52";
  g.fillRect(0, 34, 2048, 20);
  g.fillRect(0, 196, 2048, 13);
  const glow = (x: number, y: number, w: number, h: number) => {
    const v = g.createLinearGradient(0, y, 0, y + h);
    v.addColorStop(0, "#fffbe9");
    v.addColorStop(0.55, "#f3e0b5");
    v.addColorStop(1, "#a98d61");
    g.fillStyle = v;
    g.beginPath();
    g.roundRect(x, y, w, h, 7);
    g.fill();
  };
  const riders = (x: number, y: number, w: number, h: number, id: number) => {
    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, 7);
    g.clip();
    // Barres, poignées suspendues, puis les silhouettes.
    g.strokeStyle = "rgba(90,74,50,.8)";
    g.lineWidth = 2;
    for (let i = 14; i < w; i += 26) {
      g.beginPath();
      g.moveTo(x + i, y);
      g.lineTo(x + i, y + 16);
      g.arc(x + i, y + 21, 5, -Math.PI / 2, 5);
      g.stroke();
    }
    const count = Math.floor(draw(id, seed + 3) * 4);
    for (let i = 0; i < count; i++) {
      const at = x + w * ((i + 0.2 + 0.6 * draw(id * 7 + i, seed)) / Math.max(count, 1));
      const head = y + h * (draw(id + i * 5, seed + 9) < 0.55 ? 0.3 : 0.58);
      g.fillStyle = ["#1d1b22", "#2c2530", "#33302c", "#20262e"][(id + i) % 4];
      g.beginPath();
      g.ellipse(at, head, 11, 14, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.roundRect(at - 23, head + 14, 46, 150, 14);
      g.fill();
    }
    g.restore();
  };
  // Quatre portes, et les baies entre elles.
  const doors = [2.35, 6.65, 10.95, 15.25].map((x) => x * k);
  doors.forEach((x, i) => {
    g.fillStyle = "rgba(20,22,28,.55)";
    g.fillRect(x - 78, 62, 156, 252);
    g.fillStyle = "#a4aab2";
    g.fillRect(x - 74, 66, 72, 246);
    g.fillRect(x + 2, 66, 72, 246);
    for (const s of [-66, 10]) {
      glow(x + s, 78, 56, 108);
      riders(x + s, 78, 56, 108, i * 9 + (s > 0 ? 4 : 1) + 40);
    }
    const next = doors[i + 1] ?? 2048 + 40;
    const a = x + 92;
    const b = Math.min(next - 92, 2020);
    if (b - a < 60) return;
    const w = (b - a - 12) / 2;
    for (const s of [0, 1]) {
      g.fillStyle = "#23262c";
      g.fillRect(a + s * (w + 12) - 4, 74, w + 8, 112);
      glow(a + s * (w + 12), 78, w, 104);
      riders(a + s * (w + 12), 78, w, 104, i * 5 + s);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** La peau de la rame : le clair des fenêtres rayonne, le reste prend la lumière de la rue. */
function skin(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), tMap: { value: map } },
    vertexShader: "varying vec3 vP, vN; varying vec2 vUv; varying float vU; void main() { vUv = uv; vec4 w = modelMatrix * vec4( position, 1.0 ); vP = w.xyz; vN = mat3( modelMatrix ) * normal; vU = w.x - 5.0 * sin( -w.z / 24.0 ); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: /* glsl */ `
      varying vec3 vP, vN; varying vec2 vUv; varying float vU; uniform sampler2D tMap; uniform vec3 uVault;
      ${PULSE_GLSL}
      ${FOG_GLSL}
      ${MIRROR}
      void main() {
        if ( vU < ${(GATE - 2.2).toFixed(2)} ) discard; // passée dans l'immeuble
        vec3 t = texture2D( tMap, vUv ).rgb;
        float lit = smoothstep( 0.1, 0.42, t.r - t.b * 0.82 );
        float d = distance( vP, cameraPosition );
        vec3 l = vec3( 0.2, 0.2, 0.34 ) + vec3( 0.7, 0.48, 0.36 ) * smoothstep( 14.0, 2.0, abs( vU ) );
        // Inox brossé : traits horizontaux très fins, reflets étirés, crasse sous les baies et au bas de caisse.
        vec3 n = normalize( vN ), v = normalize( cameraPosition - vP );
        float brush = grain( vec3( vUv.x * 60.0, vUv.y * 900.0, 1.0 ) );
        float soot = smoothstep( 0.35, 0.0, vUv.y ) * 0.5 + 0.3 * smoothstep( 0.5, 0.8, grain( vec3( vUv.x * 90.0, vUv.y * 3.0, 4.0 ) ) );
        vec3 r = reflect( -v, normalize( n + vec3( 0.0, 0.16 * ( brush - 0.5 ), 0.0 ) ) );
        float f = 0.06 + 0.94 * pow( 1.0 - max( dot( n, v ), 0.0 ), 5.0 );
        vec3 metal = t * ( 1.0 - 0.6 * soot ) * ( l * ( 0.85 + 0.3 * brush ) + 0.42 * mirror( r ) );
        // Derrière la vitre, la lumière du wagon baisse vers le plancher ; dessus, un voile de reflet.
        vec3 inside = t * t * vec3( 3.9, 3.5, 2.9 ) + f * mirror( reflect( -v, n ) );
        gl_FragColor = vec4( mix( mix( metal, inside, lit ), HAZE, veil( d ) ), 1.0 );
        ${OUT}`,
  });
}

function build(lite: boolean): Built {
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  root.matrix.copy(base);
  const add = (parts: THREE.BufferGeometry[], m: THREE.Material, to: THREE.Object3D = root) => {
    const o = new THREE.Mesh(mergeGeometries(parts), m);
    parts.forEach((p) => p.dispose());
    to.add(o);
    return o;
  };
  const W = LINE.half;
  const FAR = 58;

  // Tablier : deux poutres d'acier raidies, entretoises dessous.
  const beams: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const z = s * W;
    beams.push(box(GATE - 0.4, FAR, DECK - 0.62, DECK + 0.62, z - 0.03, z + 0.03));
    for (const y of [DECK - 0.62, DECK + 0.62]) beams.push(box(GATE - 0.4, FAR, y - 0.035, y + 0.035, z - 0.17, z + 0.17));
    for (let x = GATE; x < 16; x += 0.98) beams.push(box(x - 0.02, x + 0.02, DECK - 0.6, DECK + 0.6, z - 0.14, z + 0.14));
  }
  for (let x = GATE + 0.5; x < 12; x += 1.96) beams.push(box(x - 0.09, x + 0.09, DECK - 0.5, DECK - 0.15, -W, W));
  // Poteaux de caténaire.
  for (const x of [5.6, 24, 42]) {
    for (const s of [-1, 1]) beams.push(box(x - 0.08, x + 0.08, DECK + 0.6, DECK + 5.3, s * (W + 0.02) - 0.08, s * (W + 0.02) + 0.08));
    beams.push(box(x - 0.07, x + 0.07, DECK + 5.05, DECK + 5.25, -W - 0.1, W + 0.1));
  }
  add(beams, steel("#3f6f63", 0.75));
  const slab = [box(GATE - 0.4, FAR, DECK - 0.14, DECK + 0.05, -W, W)];
  for (const s of [-0.53, 0.53]) slab.push(box(GATE - 0.4, FAR, DECK + 0.05, DECK + 0.2, s - 0.035, s + 0.035));
  add(slab, steel("#5b5a60", 0.35));

  // Portail dans l'immeuble : cadre de béton, puis le noir du tunnel et ses lampes.
  const lo = LINE.rail - 1.15;
  const hi = LINE.rail + 4.55;
  add(
    [box(GATE - 0.5, GATE + 0.34, lo - 0.3, hi + 0.4, 2.3, 2.85), box(GATE - 0.5, GATE + 0.34, lo - 0.3, hi + 0.4, -2.85, -2.3), box(GATE - 0.5, GATE + 0.34, hi, hi + 0.4, -2.3, 2.3), box(GATE - 0.5, GATE + 0.34, lo - 0.3, lo, -2.3, 2.3)],
    steel("#8d8a8a", 0.3),
  );
  const tunnel = add([box(GATE - 8, GATE + 0.1, lo, hi, -2.32, 2.32)], new THREE.MeshBasicMaterial({ color: 0x07060a, side: THREE.BackSide }));
  tunnel.renderOrder = 0;
  add([-1.2, -3.4, -5.6].map((x) => box(GATE + x - 0.3, GATE + x + 0.3, hi - 0.75, hi - 0.69, -2.31, -2.25)), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.75) }));

  // Gabarit : bandes jaunes et noires sur la poutre, face au visiteur.
  const stripes = document.createElement("canvas");
  stripes.width = 512;
  stripes.height = 32;
  const g = stripes.getContext("2d")!;
  g.fillStyle = "#d9a514";
  g.fillRect(0, 0, 512, 32);
  g.fillStyle = "#16130f";
  for (let x = -32; x < 512; x += 32) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 32, 0);
    g.lineTo(x + 48, 0);
    g.lineTo(x + 16, 32);
    g.fill();
  }
  const band = new THREE.CanvasTexture(stripes);
  band.colorSpace = THREE.SRGBColorSpace;
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.24), new THREE.MeshBasicMaterial({ map: band, color: 0x9a8f88 }));
  tape.position.set(0, DECK - 0.42, W + 0.18);
  root.add(tape);
  // Fils : caténaire et porteur.
  const wire: number[] = [];
  for (let x = GATE; x < 56; x += 2) wire.push(x, LINE.rail + 3.72, 0, x + 2, LINE.rail + 3.72, 0, x, LINE.rail + 4.3 - 0.3 * Math.sin((x + 4) / 5), 0, x + 2, LINE.rail + 4.3 - 0.3 * Math.sin((x + 6) / 5), 0);
  const line = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x0a090e }));
  line.layers.set(DETAIL_LAYER);
  root.add(line);

  // La rame, avant à x = 0, le reste vers la droite.
  const cars = new THREE.Group();
  const flank = Array.from({ length: lite ? 1 : 2 }, (_, i) => skin(side(i)));
  const y0 = LINE.rail + 0.62;
  const dark: THREE.BufferGeometry[] = [];
  const flanks = flank.map((): THREE.BufferGeometry[] => []);
  for (let i = 0; i < CARS; i++) {
    const x = i * CAR + CAR / 2;
    const long = CAR - 0.55;
    const list = flanks[i % flank.length];
    // Caisse galbée : elle rentre un peu en bas, et s'arrondit vers le toit.
    for (const turn of [0, Math.PI]) {
      const shell = new THREE.PlaneGeometry(long, TALL, 1, 14);
      const p = shell.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        const h = p.getY(k) / TALL + 0.5;
        p.setZ(k, -0.07 * Math.max(0, 0.32 - h) - 0.34 * Math.max(0, h - 0.84) ** 1.6 * 6);
      }
      shell.computeVertexNormals();
      list.push(shell.rotateY(turn).translate(x, y0 + TALL / 2, turn ? -SIDE : SIDE));
    }
    dark.push(box(x - long / 2, x + long / 2, y0 + TALL, y0 + TALL + 0.16, -SIDE + 0.12, SIDE - 0.12));
    dark.push(box(x - long / 2, x + long / 2, y0 - 0.12, y0, -SIDE, SIDE));
    // Sur le toit, climatiseurs à ailettes ; sous le plancher, coffres inégaux ; aux bouts, bogies et roues.
    for (const [a, w] of [[-5.4, 2.6], [-1.3, 2.6], [2.8, 2.6]]) {
      dark.push(box(x + a, x + a + w, y0 + TALL + 0.16, y0 + TALL + 0.42, -0.8, 0.8));
      for (let k = 0; k < 9; k++) dark.push(box(x + a + 0.2 + k * 0.26, x + a + 0.26 + k * 0.26, y0 + TALL + 0.2, y0 + TALL + 0.44, -0.83, 0.83));
    }
    for (const [a, w, h] of [[-3.4, 1.5, 0.42], [-1.7, 0.8, 0.34], [-0.7, 1.9, 0.48], [1.4, 0.7, 0.3], [2.3, 1.2, 0.44]]) dark.push(box(x + a, x + a + w, y0 - 0.12 - h, y0 - 0.1, -SIDE + 0.1, SIDE - 0.1));
    for (const s of [-1, 1]) {
      dark.push(box(x - long / 2, x + long / 2, y0 + TALL - 0.2, y0 + TALL - 0.17, s * (SIDE - 0.01) - 0.025, s * (SIDE - 0.01) + 0.025));
      dark.push(box(x - 5, x + 5, y0 - 0.28, y0 - 0.24, s * (SIDE - 0.09) - 0.02, s * (SIDE - 0.09) + 0.02));
    }
    for (const b of [-6, 6]) {
      dark.push(box(x + b - 1.25, x + b + 1.25, y0 - 0.42, y0 - 0.2, -SIDE + 0.3, SIDE - 0.3));
      for (const s of [-1, 1]) {
        dark.push(box(x + b - 0.32, x + b + 0.32, y0 - 0.5, y0 - 0.12, s * (SIDE - 0.24) - 0.07, s * (SIDE - 0.24) + 0.07));
        for (const e of [-0.85, 0.85]) dark.push(new THREE.CylinderGeometry(0.4, 0.4, 0.1, 18).rotateX(Math.PI / 2).translate(x + b + e, y0 - 0.22, s * 0.62));
      }
    }
    dark.push(box(x + long / 2, x + long / 2 + 0.55, y0, y0 + TALL - 0.2, -0.8, 0.8));
    dark.push(box(x - long / 2 - 0.01, x + long / 2 + 0.01, y0, y0 + TALL, -SIDE + 0.13, SIDE - 0.13));
  }
  flanks.forEach((l, i) => add(l, flank[i], cars));
  add(dark, steel("#4d5057", 0.1), cars);
  // Cabine et phares.
  const cab = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.5, 0.42) });
  add([box(-0.02, 0.24, y0 + 1.3, y0 + 2.25, -1.05, 1.05)], cab, cars);
  add([-0.95, 0.95].map((z) => box(-0.05, 0.2, y0 + 0.62, y0 + 0.8, z - 0.14, z + 0.14)), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 6.4, 5) }), cars);
  root.add(cars);
  cars.visible = false;
  root.traverse((o) => void (o.frustumCulled = false));

  return {
    root,
    update(dt) {
      const me = -world.z;
      if (!world.reduced) runLine(dt, me, getVisit() !== null);
      cars.visible = train.running;
      cars.position.x = train.head;
      if (train.running) cars.position.y = 0.012 * Math.sin(train.head * 1.9);
      pulse.train.value.set(train.head, train.over);
      pulse.shiver.value = tremor(me);
    },
    clear() {
      band.dispose();
      flank.forEach((m) => (m.uniforms.tMap.value as THREE.Texture).dispose());
    },
  };
}

/** Le métro aérien et son pont, au-dessus de la rue. */
export default function Train({ lite }: { lite: boolean }) {
  const { root } = useDecor(build, lite);
  return useMemo(() => <primitive object={root} />, [root]);
}
