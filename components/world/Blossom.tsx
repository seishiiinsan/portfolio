"use client";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { world } from "@/lib/world";
import { useDecor } from "./decor";
import { draw, fallen, falling, garlands, ground, HAZE, lights, OUT, painted, uniforms, VEIL, wires } from "./festive";
import { PULSE_GLSL, pulse } from "./pulse";

const PETALS: [THREE.Color, THREE.Color] = [new THREE.Color(0.95, 0.6, 0.68), new THREE.Color(1, 0.8, 0.83)];
const TINTS = [new THREE.Color(1, 0.35, 0.5), new THREE.Color(1, 0.55, 0.6), new THREE.Color(1, 0.75, 0.7)];

/** Pieds des cerisiers : le long de la rue, en travers, taille. Entre les vitrines, sans jamais masquer un panneau. */
const TREES: [number, number, number][] = [[-3.4, -3.55, 0.95], [5.2, -3.3, 1], [6.4, 3.35, 1.1], [22.9, 3.4, 1], [39.4, 3.3, 1.05], [51.2, -3.4, 1], [61.2, 3.3, 0.95], [77.6, -3.3, 1.05], [90.6, 3.3, 1], [98.6, -3.4, 1]];

/** Fait pousser un cerisier : renvoie le bois, et les points où s'ouvrent les fleurs. */
function grow(n: number, lean: number) {
  const wood: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector4[] = [];
  let id = n * 1000;
  const up = new THREE.Vector3(0, 1, 0);
  const limb = (from: THREE.Vector3, dir: THREE.Vector3, long: number, r: number, depth: number) => {
    let a = from.clone();
    const d = dir.clone();
    const parts = depth === 0 ? 5 : 3;
    for (let i = 0; i < parts; i++) {
      const step = long / parts;
      const b = a.clone().addScaledVector(d, step);
      const r0 = r * (1 - (0.5 * i) / parts);
      const r1 = r * (1 - (0.5 * (i + 1)) / parts);
      const c = new THREE.CylinderGeometry(r1, r0, step * 1.06, depth ? 5 : 9, 1, true);
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      wood.push(c);
      a = b;
      // Le bois se tord un peu, puis cherche la lumière du milieu de la rue.
      d.add(new THREE.Vector3((draw(id, 1) - 0.5) * 0.5 + lean * 0.07, 0.05, (draw(id, 2) - 0.5) * 0.5)).normalize();
      id++;
      if (depth > 1 || (depth === 1 && i === parts - 1)) tips.push(new THREE.Vector4(a.x, a.y, a.z, depth > 1 ? 0.3 : 0.36));
    }
    if (depth === 3) return;
    const kids = depth === 0 ? 5 : 3;
    for (let k = 0; k < kids; k++, id++) {
      const turn = (k / kids) * Math.PI * 2 + draw(id, 3) * 1.2;
      const open = depth === 0 ? 0.95 : 0.75;
      const e = d.clone().multiplyScalar(0.8).add(new THREE.Vector3(Math.cos(turn) * open + lean * 0.3, 0.28 - 0.12 * depth, Math.sin(turn) * open)).normalize();
      limb(a, e, long * (depth === 0 ? 0.52 : 0.66), r * 0.5, depth + 1);
    }
  };
  limb(new THREE.Vector3(), new THREE.Vector3(lean * 0.12, 1, 0).normalize(), 2.15, 0.1, 0);
  return { wood: mergeGeometries(wood), tips };
}

/** Toutes les fleurs de la rue en un seul maillage. */
function flowers(at: number[], how: number[]) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute("aHow", new THREE.InstancedBufferAttribute(new Float32Array(how), 3));
  g.instanceCount = at.length / 4;
  const o = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uSway: pulse.sway },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; attribute vec3 aHow; varying vec2 vQ; varying float vD, vK, vIn, vZ, vX, vY; uniform float uSway;
        ${PULSE_GLSL}
        void main() {
          float a = aAt.w * 6.2831, b = aHow.x * 2.4 - 1.2;
          vec3 x = vec3( cos( a ), 0.0, sin( a ) );
          vec3 y = vec3( -sin( a ) * sin( b ), cos( b ), cos( a ) * sin( b ) );
          vec3 c = aAt.xyz;
          c += uSway * 0.022 * vec3( sin( uTime * 1.1 + c.z * 1.4 + aAt.w ), sin( uTime * 1.7 + c.x * 2.0 ), 0.0 );
          vec3 w = c + ( x * position.x + y * position.y ) * 0.046 * ( 0.8 + 0.5 * aHow.y );
          vQ = position.xy; vK = aHow.y; vIn = aHow.z; vZ = w.z;
          vX = w.x - 5.0 * sin( -w.z / 24.0 ); vY = w.y;
          vec4 v = viewMatrix * vec4( w, 1.0 );
          vD = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vD, vK, vIn, vZ, vX, vY;
        ${PULSE_GLSL}
        ${VEIL}
        void main() {
          float r = length( vQ ), a = atan( vQ.y, vQ.x ) + vK * 6.0;
          // Cinq pétales échancrés ; de loin, la fleur se remplit pour ne pas scintiller.
          float lobe = abs( cos( a * 2.5 ) );
          float edge = mix( 0.62 + 0.36 * sqrt( lobe ) - 0.12 * smoothstep( 0.93, 1.0, lobe ), 0.95, smoothstep( 5.0, 14.0, vD ) );
          if ( r > edge ) discard;
          vec3 c = mix( vec3( 1.0, 0.86, 0.87 ), vec3( 0.95, 0.6, 0.68 ), vK * 0.6 );
          c = mix( vec3( 0.72, 0.16, 0.3 ), c, smoothstep( 0.05, 0.42, r ) );
          c *= 0.82 + 0.18 * sqrt( lobe );
          // Le cœur de la ramure est à l'ombre ; dessous, les vitrines la réchauffent, dessus, le ciel la bleuit.
          float under = smoothstep( 4.6, 2.2, vY );
          vec3 l = mix( vec3( 0.56, 0.5, 0.78 ), vec3( 1.15, 0.78, 0.62 ), 0.3 + 0.55 * under );
          c *= l * ( 0.32 + 0.68 * vIn );
          gl_FragColor = vec4( mix( c * dawn( vZ ), ${HAZE}, veil( vD ) ), 1.0 );
          ${OUT}`,
    }),
  );
  o.frustumCulled = false;
  return o;
}

function build(lite: boolean) {
  const root = new THREE.Group();
  const bark = painted(new THREE.Color(0.055, 0.034, 0.032), 0.12);
  const crate = painted(new THREE.Color(0.16, 0.085, 0.045), 0.1);
  const soil = painted(new THREE.Color(0.02, 0.014, 0.01));
  const at: number[] = [];
  const how: number[] = [];
  const each = lite ? 9 : 26;
  TREES.forEach(([s, u, size], n) => {
    // Le premier encadre l'arrivée ; sur un écran étroit, il cacherait le nom.
    if (n === 0 && innerHeight > innerWidth) return;
    const foot = ground(s, u);
    const { wood, tips } = grow(n, -Math.sign(u));
    const tree = new THREE.Mesh(wood, bark);
    tree.position.copy(foot).setY(0.34);
    tree.scale.setScalar(size);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.56), crate);
    box.position.copy(foot).setY(0.19);
    const earth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), soil);
    earth.position.copy(foot).setY(0.384);
    root.add(tree, box, earth);
    tips.forEach((t, k) => {
      for (let i = 0; i < each; i++) {
        const j = i + k * 40 + n * 9000;
        const r = Math.cbrt(draw(j, 1));
        const a = draw(j, 2) * 6.283;
        const z = draw(j, 3) * 2 - 1;
        const q = Math.sqrt(1 - z * z) * r;
        const grown = t.w * (lite ? 1.05 : 1);
        at.push(foot.x + size * (t.x + Math.cos(a) * q * grown), 0.34 + size * (t.y + z * r * grown * 0.8), foot.z + size * (t.z + Math.sin(a) * q * grown), draw(j, 4));
        how.push(draw(j, 5), draw(j, 6), 0.35 + 0.65 * r * (0.6 + 0.4 * z));
      }
    });
  });
  const { bulbs, wire } = garlands(TINTS);
  root.add(flowers(at, how), lights(bulbs), wires(wire), fallen(lite ? 1100 : 4200, PETALS, 0.02));
  if (!world.reduced) root.add(falling({ count: lite ? 260 : 900, tints: PETALS, size: 0.019, speed: 0.5 }));
  return { root };
}

export default function Blossom({ lite }: { lite: boolean }) {
  return <primitive object={useDecor(build, lite).root} />;
}
