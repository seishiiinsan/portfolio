"use client";
import * as THREE from "three";
import { panels } from "@/lib/street";
import { world } from "@/lib/world";
import { useDecor } from "./decor";
import { copies, draw, fallen, falling, garlands, gates, heart, lights, NOOKS, ground, painted, wires } from "./festive";
import { powerAt, pulse } from "./pulse";

const PINK = new THREE.Color(1, 0.16, 0.32);
const TINTS = [new THREE.Color(1, 0.06, 0.1), PINK, new THREE.Color(1, 0.5, 0.55)];
const ROSES: [THREE.Color, THREE.Color] = [new THREE.Color(0.62, 0.012, 0.03), new THREE.Color(0.8, 0.06, 0.12)];

/** Enseigne au néon sous le portique : deux cœurs l'un dans l'autre, traversés d'une flèche. */
function neon(lite: boolean) {
  const hero = panels.hero;
  // Sans halo autour (version allégée), un tube trop vif virerait au blanc.
  const glow = lite ? 0.42 : 1;
  const o = new THREE.Group();
  const right = new THREE.Vector3(...hero.right);
  const normal = new THREE.Vector3(...hero.normal);
  const center = new THREE.Vector3(...hero.center).setY(hero.center[1] - hero.h / 2 - 0.84);
  o.applyMatrix4(new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), normal).setPosition(center));
  o.scale.setScalar(1.2);
  const tubes: { m: THREE.MeshBasicMaterial; tint: THREE.Color; seed: number }[] = [];
  const tube = (points: THREE.Vector3[], closed: boolean, tint: THREE.Color, seed: number) => {
    const m = new THREE.MeshBasicMaterial();
    tubes.push({ m, tint, seed });
    const curve = new THREE.CatmullRomCurve3(points, closed);
    o.add(new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 3, 0.014, 8, closed), m));
  };
  const outline = (size: number, x: number, y: number) => heart(size).getPoints().slice(0, -1).map((p) => new THREE.Vector3(p.x + x, p.y + y, 0.03));
  tube(outline(0.98, 0, 0), true, new THREE.Color(3.4, 0.22, 0.5), 0.2);
  tube(outline(0.66, 0, -0.01), true, new THREE.Color(3.2, 1.2, 1.5), 0.55);
  const arrow = (a: [number, number][]) => a.map(([x, y]) => new THREE.Vector3(x, y, 0.06));
  const gold = new THREE.Color(3, 1.9, 0.7);
  tube(arrow([[-0.86, -0.25], [-0.45, -0.13]]), false, gold, 0.8);
  tube(arrow([[0.42, 0.13], [0.86, 0.26]]), false, gold, 0.8);
  tube(arrow([[0.72, 0.33], [0.79, 0.285], [0.86, 0.26], [0.815, 0.2], [0.77, 0.13]]), false, gold, 0.8);
  for (const d of [0, 0.07, 0.14]) tube(arrow([[-0.9 + d, -0.16 + d * 0.3], [-0.84 + d, -0.244 + d * 0.3], [-0.87 + d, -0.35 + d * 0.3]]), false, gold, 0.8);
  // Câbles jusqu'au portique.
  const dark = painted("#17141b", 0.4);
  for (const x of [-0.26, 0.26]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.42, 6), dark);
    rod.position.set(x, 0.6, 0.02);
    o.add(rod);
  }
  return { o, light: () => tubes.forEach(({ m, tint, seed }) => m.color.copy(tint).multiplyScalar(glow * powerAt(center.z, seed))) };
}

/** Une rose, de face vers le haut : des corolles emboîtées. */
function rose() {
  const cup = (r: number, h: number, y: number, turn: number) => {
    const g = new THREE.LatheGeometry([[0.001, 0], [r * 0.7, h * 0.15], [r, h * 0.6], [r * 0.93, h * 0.95], [r * 1.04, h]].map(([x, z]) => new THREE.Vector2(x, z)), 15);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)) + turn;
      const k = 1 + 0.13 * Math.cos(a * 5) * (p.getY(i) / h);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * (0.9 + 0.1 * Math.cos(a * 5)) + y, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  return [cup(0.042, 0.05, 0, 0), cup(0.031, 0.05, 0.007, 0.6), cup(0.02, 0.048, 0.013, 1.3), cup(0.01, 0.045, 0.018, 2)];
}

/** Seaux de roses à l'entrée. */
function bouquets() {
  const o = new THREE.Group();
  const heads: THREE.Matrix4[] = [];
  const stems: THREE.Matrix4[] = [];
  const leaves: THREE.Matrix4[] = [];
  const zinc = painted("#8e939c", 0.9);
  const up = new THREE.Vector3(0, 1, 0);
  for (const { at, side } of gates())
    for (const [k, dx, dz, h] of [[0, 0, 0, 0.42], [1, side * 0.36, 0.26, 0.3]] as const) {
      const foot = at.clone().add(new THREE.Vector3(dx, 0, dz));
      const pail = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.48, h * 0.36, h, 24, 1, true), zinc);
      pail.position.copy(foot).setY(h / 2);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(h * 0.48, 0.008, 6, 28).rotateX(Math.PI / 2), zinc);
      lip.position.copy(foot).setY(h);
      o.add(pail, lip);
      const n = k ? 15 : 30;
      for (let i = 0; i < n; i++) {
        const r = Math.sqrt((i + 0.5) / n);
        const a = i * 2.4 + side;
        const lean = new THREE.Vector3(Math.cos(a) * r * 0.62, 1, Math.sin(a) * r * 0.62).normalize();
        const long = h * 0.75 + 0.22 * (1 - r * 0.5) + 0.05 * draw(i, k);
        const base = foot.clone().add(new THREE.Vector3(Math.cos(a) * r * h * 0.26, h * 0.5, Math.sin(a) * r * h * 0.26));
        const tip = base.clone().addScaledVector(lean, long);
        const q = new THREE.Quaternion().setFromUnitVectors(up, lean);
        const s = 1.05 + 0.35 * draw(i, 9);
        heads.push(new THREE.Matrix4().compose(tip, q, new THREE.Vector3(s, s, s)));
        stems.push(new THREE.Matrix4().compose(base.clone().lerp(tip, 0.5), q, new THREE.Vector3(1, long, 1)));
        for (const f of [0.62, 0.82]) {
          const b = a + f * 9;
          const out = lean.clone().add(new THREE.Vector3(Math.cos(b) * 1.4, 0, Math.sin(b) * 1.4)).normalize();
          leaves.push(new THREE.Matrix4().compose(base.clone().lerp(tip, f).addScaledVector(out, 0.045), new THREE.Quaternion().setFromUnitVectors(up, out), new THREE.Vector3(1, 1, 1)));
        }
      }
    }
  const reds = [painted(new THREE.Color(0.34, 0.006, 0.016)), painted(new THREE.Color(0.46, 0.01, 0.024)), painted(new THREE.Color(0.55, 0.016, 0.035)), painted(new THREE.Color(0.4, 0.008, 0.02))];
  rose().forEach((g, i) => {
    reds[i].side = THREE.DoubleSide;
    o.add(copies(g, reds[i], heads));
  });
  const green = painted(new THREE.Color(0.03, 0.1, 0.03), 0.1);
  o.add(copies(new THREE.CylinderGeometry(0.004, 0.004, 1, 5), green, stems));
  o.add(copies(new THREE.SphereGeometry(1, 8, 6).scale(0.018, 0.042, 0.005), green, leaves));
  return o;
}

/** Ballons en cœur, attachés par trois au pied des façades : ils tirent doucement sur leur fil. */
function balloons(lite: boolean) {
  const o = new THREE.Group();
  const puff = new THREE.ExtrudeGeometry(heart(0.3), { depth: 0.02, bevelSize: 0.03, bevelThickness: 0.07, bevelSegments: 5, curveSegments: 1 }).translate(0, 0, -0.01);
  puff.computeVertexNormals();
  const foil = [painted(new THREE.Color(0.62, 0.02, 0.05), 1.1), painted(new THREE.Color(0.8, 0.2, 0.32), 1), painted(new THREE.Color(0.75, 0.55, 0.52), 1)];
  const string = new THREE.LineBasicMaterial({ color: 0x6d6470 });
  const bunches: { g: THREE.Group; seed: number }[] = [];
  NOOKS.filter((_, i) => !lite || i % 2 === 0).forEach(([s, u], n) => {
    const foot = ground(s, u);
    const weight = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), foil[n % 2]);
    weight.position.copy(foot).setY(0.065);
    o.add(weight);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      g.position.copy(foot).setY(0.12);
      const y = 1.5 + 0.34 * i + 0.15 * draw(n, i);
      const x = [0, -0.22, 0.2][i] * -Math.sign(u);
      const b = new THREE.Mesh(puff, foil[(n + i) % 3]);
      b.position.set(x - Math.sign(u) * 0.12, y, (draw(n, i + 5) - 0.5) * 0.4);
      b.rotation.y = -Math.sign(u) * (0.5 + 0.5 * draw(n, i + 9));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(b.position.x * 0.5, y * 0.5, b.position.z * 0.4), b.position.clone().setY(y - 0.17)]), string);
      g.add(b, line);
      o.add(g);
      bunches.push({ g, seed: n * 2.1 + i });
    }
  });
  const sway = () => {
    for (const { g, seed } of bunches) {
      const t = pulse.time.value * 0.7 + seed;
      g.rotation.set(0.035 * Math.sin(t * 1.3), 0.25 * Math.sin(t * 0.4), 0.045 * Math.sin(t));
    }
  };
  return { o, sway };
}

function build(lite: boolean) {
  const root = new THREE.Group();
  const { bulbs, wire } = garlands(TINTS);
  const sign = neon(lite);
  const air = balloons(lite);
  root.add(lights(bulbs), wires(wire), sign.o, bouquets(), air.o, fallen(lite ? 350 : 1100, ROSES, 0.022));
  if (!world.reduced) root.add(falling({ count: lite ? 90 : 260, tints: ROSES, size: 0.021, speed: 0.55 }));
  return {
    root,
    update() {
      sign.light();
      if (!world.reduced) air.sway();
    },
  };
}

export default function Valentine({ lite }: { lite: boolean }) {
  return <primitive object={useDecor(build, lite).root} />;
}
