"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ALLEY_GLSL } from "@/lib/alley";
import { curveX } from "@/lib/street";
import { world } from "@/lib/world";
import { type Bulb, draw, garlands, HAZE, lights, OUT, painted, uniforms, VEIL, WARM, wires } from "./festive";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, pulse } from "./pulse";

const TINTS = [new THREE.Color(1, 0.1, 0.06), new THREE.Color(0.12, 0.75, 0.2), new THREE.Color(0.15, 0.4, 1), new THREE.Color(1, 0.75, 0.12)];

/** Neige : de gros flocons lents dans une boîte accrochée à la caméra. */
function snowfall(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aFlake", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 3)), 4));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aFlake; varying vec2 vQ; varying float vA, vZ;
      ${PULSE_GLSL}
        ${ALLEY_GLSL}
      const vec3 BOX = vec3( 9.0, 7.0, 22.0 );
      void main() {
        float w = aFlake.w * 6.2831;
        vec3 p = aFlake.xyz * BOX + vec3( 0.16, -0.62 - 0.4 * aFlake.w, 0.05 ) * uTime;
        p.xz += vec2( sin( uTime * 0.9 + w ), cos( uTime * 0.7 + w * 1.7 ) ) * 0.16;
        vec3 o = cameraPosition - vec3( 4.5, 2.6, 20.0 );
        p = o + mod( p - o, BOX );
        vec4 v = viewMatrix * vec4( p, 1.0 );
        float d = -v.z;
        v.xy += position.xy * ( 0.006 + 0.010 * fract( aFlake.w * 7.0 ) );
        float axis = 5.0 * sin( -p.z / 24.0 );
        // Ni sous les auvents, ni collé à l'objectif.
        vA = smoothstep( 0.7, 2.0, d ) * smoothstep( 22.0, 14.0, d ) * max( step( abs( p.x - axis ), 3.0 ), inCourt( p ) ) * step( 0.0, p.y );
        vQ = position.xy; vZ = p.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vA, vZ;
      ${PULSE_GLSL}
      void main() {
        float a = vA * smoothstep( 1.0, 0.25, length( vQ ) );
        vec3 c = mix( vec3( 0.62, 0.62, 0.8 ), vec3( 0.95, 0.78, 0.66 ), 0.5 + 0.5 * sin( vZ * 0.8 ) );
        gl_FragColor = vec4( c * dawn( vZ ), a * 0.85 );
        ${OUT}`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 4;
  o.layers.set(DETAIL_LAYER);
  return o;
}

const TREE = { s: -0.9, u: 2.75, height: 2.6, base: 0.42 };

/** Sapin : des rameaux d'aiguilles instanciés en étages, enneigés sur le dessus. */
function tree(narrow: boolean) {
  // Sur un écran étroit, il se rapproche pour rester dans le cadre.
  const foot = new THREE.Vector3(curveX(TREE.s) + (narrow ? 2.1 : TREE.u), 0, -TREE.s);
  // Un rameau : une tige et ses aiguilles, couché vers +X, long de 1.
  const pos: number[] = [];
  const tip: number[] = [];
  const needles = 60;
  for (let i = 0; i < needles; i++) {
    const t = (i + 0.5) / needles;
    const a = i * 2.4;
    const reach = 0.3 * (1 - t * 0.62);
    const dir = [0.75, Math.sin(a) * 0.55 + 0.1, Math.cos(a)];
    const k = reach / Math.hypot(...dir);
    const w = 0.013;
    pos.push(t - w, 0, 0, t + w, 0, 0, t + dir[0] * k, dir[1] * k, dir[2] * k);
    pos.push(t, 0, -w, t, 0, w, t + dir[0] * k * 0.8, dir[1] * k + 0.03, dir[2] * k * 0.8);
    tip.push(0, 0, 1, 0, 0, 1);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aTip", new THREE.Float32BufferAttribute(tip, 1));
  const at: number[] = [];
  const how: number[] = [];
  const bulbs: Bulb[] = [];
  const balls: Bulb[] = [];
  const tiers = 19;
  let id = 0;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = TREE.base + 0.2 + t * (TREE.height - 0.35);
    const radius = 0.98 * (1 - t) ** 0.85 + 0.12;
    const n = Math.round(6 + 13 * (1 - t));
    for (let k = 0; k < n; k++, id++) {
      const a = (k / n) * Math.PI * 2 + i * 0.7 + draw(id) * 0.3;
      const len = radius * (0.86 + 0.24 * draw(id, 1));
      const droop = -0.32 + 0.5 * t + 0.16 * draw(id, 2);
      at.push(foot.x, y + 0.08 * draw(id, 3), foot.z, a);
      how.push(len, droop, draw(id, 4), t);
      const end = new THREE.Vector3(foot.x + Math.cos(a) * len * 0.93, y + droop * len * 0.9, foot.z - Math.sin(a) * len * 0.93);
      if (k % 3 === 0) bulbs.push({ p: end.clone().add(new THREE.Vector3(0, 0.03, 0)), color: id % 2 ? WARM : TINTS[id % 4], size: 0.02 });
      else if (k % 3 === 1 && t < 0.9) balls.push({ p: end.add(new THREE.Vector3(0, -0.06, 0)), color: id % 4 < 2 ? new THREE.Color(0.42, 0.012, 0.012) : new THREE.Color(0.5, 0.3, 0.07), size: 0.034 + 0.01 * draw(id, 6) });
    }
  }
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute("aHow", new THREE.InstancedBufferAttribute(new Float32Array(how), 4));
  g.instanceCount = id;
  const branches = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uSway: pulse.sway },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aTip; attribute vec4 aAt, aHow; varying float vTip, vR, vT, vD, vZ, vUp, vEdge;
        uniform float uSway;
        ${PULSE_GLSL}
        void main() {
          vec3 p = position;
          float len = aHow.x;
          vec3 q = vec3( p.x * len, p.y * 0.42 + p.x * len * aHow.y, p.z * 0.42 );
          q.y += 0.01 * uSway * sin( uTime * 1.1 + aAt.w * 3.0 ) * p.x;
          float c = cos( aAt.w ), s = sin( aAt.w );
          vec3 w = aAt.xyz + vec3( c * q.x + s * q.z, q.y, -s * q.x + c * q.z );
          vTip = aTip; vR = aHow.z; vT = p.x; vZ = w.z; vUp = p.y; vEdge = c;
          vec4 v = viewMatrix * vec4( w, 1.0 );
          vD = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying float vTip, vR, vT, vD, vZ, vUp, vEdge;
        ${PULSE_GLSL}
        ${VEIL}
        void main() {
          vec3 c = mix( vec3( 0.012, 0.045, 0.026 ), vec3( 0.045, 0.13, 0.062 ), vTip * 0.6 + vR * 0.4 );
          // Le cœur du sapin reste sombre, les guirlandes réchauffent le bout des rameaux.
          c *= 0.25 + 0.95 * vT;
          vec3 l = mix( vec3( 0.75, 0.68, 0.95 ), vec3( 1.7, 1.05, 0.62 ), 0.5 - 0.5 * vEdge );
          float snow = smoothstep( 0.0, 0.1, vUp ) * smoothstep( 0.35, 0.75, vT + 0.3 * vR );
          c = mix( c, vec3( 0.5, 0.52, 0.58 ), snow * 0.75 ) * l * dawn( vZ );
          gl_FragColor = vec4( mix( c, ${HAZE}, veil( vD ) ), 1.0 );
          ${OUT}`,
    }),
  );
  branches.frustumCulled = false;
  return { branches, bulbs, balls, foot };
}

function decor(narrow: boolean) {
  const root = new THREE.Group();
  const { bulbs, wire } = garlands(TINTS);
  const fir = tree(narrow);
  root.add(lights([...bulbs, ...fir.bulbs]));

  root.add(wires(wire), fir.branches);

  // Une boule par couleur de verre.
  const sphere = new THREE.SphereGeometry(1, 14, 10);
  const m = new THREE.Matrix4();
  for (const red of [true, false]) {
    const set = fir.balls.filter((b) => b.color.g < 0.1 === red);
    const mesh = new THREE.InstancedMesh(sphere, painted(red ? new THREE.Color(0.42, 0.012, 0.012) : new THREE.Color(0.5, 0.3, 0.07), 1), set.length);
    set.forEach((b, i) => mesh.setMatrixAt(i, m.makeScale(b.size, b.size, b.size).setPosition(b.p)));
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.05, TREE.height, 8), painted(0x2a1a10));
  trunk.position.copy(fir.foot).setY(TREE.base + TREE.height / 2 - 0.1);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.21, TREE.base, 24), painted(new THREE.Color(0.32, 0.018, 0.014), 0.5));
  pot.position.copy(fir.foot).setY(TREE.base / 2);
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.262, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.22, 1), painted(new THREE.Color(0.75, 0.78, 0.86)));
  mound.position.copy(fir.foot).setY(TREE.base - 0.005);
  const shape = new THREE.Shape(
    Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin((i * Math.PI) / 5), Math.cos((i * Math.PI) / 5)).multiplyScalar(i % 2 ? 0.055 : 0.135)),
  );
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelSize: 0.012, bevelThickness: 0.015, bevelSegments: 1 }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.55, 0.5) }),
  );
  star.position.copy(fir.foot).setY(TREE.base + TREE.height + 0.08);
  star.rotation.y = -0.25;
  root.add(trunk, pot, mound, star);
  return root;
}

export default function Christmas({ lite }: { lite: boolean }) {
  const root = useMemo(() => {
    const g = decor(innerHeight > innerWidth);
    if (!world.reduced) g.add(snowfall(lite ? 700 : 2400));
    return g;
  }, [lite]);
  useEffect(
    () => () =>
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) (m.geometry.dispose(), (m.material as THREE.Material).dispose());
      }),
    [root],
  );
  return <primitive object={root} />;
}
