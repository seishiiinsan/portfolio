"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { cue, say } from "@/lib/surprise";
import { world } from "@/lib/world";
import { useDecor } from "./decor";
import { copies, draw, falling, garlands, gates, ground, lights, NOOKS, painted, wires } from "./festive";
import { touchable } from "./touch";

const TINTS = [new THREE.Color(1, 0.55, 0.65), new THREE.Color(0.5, 0.85, 0.55), new THREE.Color(0.55, 0.7, 1), new THREE.Color(1, 0.85, 0.35)];
const PALETTES = [["#f7a8b8", "#fff6e4", "#d8456b"], ["#8fd0c4", "#fff6e4", "#1f7a6c"], ["#f6cf5b", "#fff6e4", "#d9682b"], ["#a9b8f0", "#fff6e4", "#4a55b8"]];

/** Œufs à trouver : le long de la rue, en travers, hauteur. Sur un distributeur, sur la borne, au pied des vitrines… */
const HIDDEN: [number, number, number][] = [[4.6, -3.2, 0], [15.6, -3.25, 0], [24.4, 3.3, 0], [34.7, -3.4, 1.92], [44.4, 3.25, 0], [57.3, -3.3, 0], [70.2, 3.25, 0], [85.2, -3.25, 0]];

/** Œuf de hauteur 1, posé sur sa pointe large. */
const egg = () =>
  new THREE.LatheGeometry(Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * Math.PI;
    return new THREE.Vector2(Math.max(0.0005, 0.37 * Math.sin(t) * (1 + 0.16 * Math.cos(t))), 0.5 - 0.5 * Math.cos(t));
  }), 40);

/** Décor peint à la main : bandes, vagues, pois et fleurs. */
function shell([base, cream, ink]: string[], k: number) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 512);
  const band = (y: number, h: number, tint: string) => ((g.fillStyle = tint), g.fillRect(0, y, 1024, h));
  const wave = (y: number, n: number, high: number, wide: number, tint: string, sharp: boolean) => {
    g.strokeStyle = tint;
    g.lineWidth = wide;
    g.lineJoin = "round";
    g.beginPath();
    for (let i = 0; i <= n * 8; i++) {
      const t = i / 8;
      const w = sharp ? Math.abs((t % 1) * 2 - 1) * 2 - 1 : Math.cos(t * Math.PI * 2);
      g.lineTo((t / n) * 1024, y + w * high);
    }
    g.stroke();
  };
  const dots = (y: number, n: number, r: number, tint: string) => {
    g.fillStyle = tint;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.ellipse(((i + 0.5) / n) * 1024, y, r, r * 0.8, 0, 0, 7);
      g.fill();
    }
  };
  band(186, 140, cream);
  band(180, 8, ink);
  band(324, 8, ink);
  if (k % 2) {
    for (let i = 0; i < 9; i++) for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      g.fillStyle = p === 5 ? "#f6cf5b" : ink;
      const x = ((i + 0.5) / 9) * 1024;
      g.beginPath();
      if (p === 5) g.arc(x, 256, 10, 0, 7);
      else g.ellipse(x + Math.cos((p / 5) * Math.PI * 2) * 22, 256 + Math.sin((p / 5) * Math.PI * 2) * 20, 14, 13, a, 0, 7);
      g.fill();
    }
  } else wave(256, 12, 32, 16, ink, true);
  wave(130, 16, 11, 9, cream, k % 2 === 0);
  wave(384, 16, 11, 9, cream, k % 2 === 0);
  dots(86, 12, 11, ink);
  dots(428, 12, 11, ink);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Grands œufs dans leur nid de paille, parmi les tulipes, à l'entrée. */
function nests(eggs: THREE.Material[]) {
  const o = new THREE.Group();
  const straw: number[] = [];
  const cups: THREE.Matrix4[][] = [[], [], []];
  const stems: THREE.Matrix4[] = [];
  const leaves: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  /** Une tulipe et ses deux feuilles ; elle penche vers l'extérieur du massif. */
  const tulip = (base: THREE.Vector3, a: number, open: number, long: number, tint: number) => {
    const lean = new THREE.Vector3(Math.cos(a) * open, 1, Math.sin(a) * open).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(up, lean);
    const one = new THREE.Vector3(1, 1, 1);
    cups[tint % 3].push(new THREE.Matrix4().compose(base.clone().addScaledVector(lean, long), q, one));
    stems.push(new THREE.Matrix4().compose(base.clone().addScaledVector(lean, long / 2), q, new THREE.Vector3(1, long, 1)));
    for (const t of [0.7, -0.9]) {
      const out = new THREE.Vector3(Math.cos(a + t) * 0.5, 1, Math.sin(a + t) * 0.5).normalize();
      leaves.push(new THREE.Matrix4().compose(base.clone().addScaledVector(out, 0.1), new THREE.Quaternion().setFromUnitVectors(up, out), one));
    }
  };
  // Jardinières de tulipes au pied des façades.
  const box = painted(new THREE.Color(0.52, 0.5, 0.48), 0.1);
  NOOKS.forEach(([s, u], n) => {
    const at = ground(s + 1.1, u * 1.03);
    const pot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.8), box);
    pot.position.copy(at).setY(0.12);
    o.add(pot);
    for (let i = 0; i < 16; i++) {
      const base = at.clone().add(new THREE.Vector3((draw(i, n) - 0.5) * 0.18, 0.2, ((i + 0.5) / 16 - 0.5) * 0.7));
      tulip(base, draw(i, n + 9) * 6.283, 0.16, 0.24 + 0.14 * draw(i, 9), n + (i % 5 === 0 ? 1 : 0));
    }
  });
  const shape = egg();
  gates().forEach(({ at, side }, n) => {
    [[0, 0.78, 0, 0], [1, 0.5, -0.34 * side, 0.24], [2, 0.42, 0.3 * side, 0.3]].forEach(([k, h, x, z]) => {
      const e = new THREE.Mesh(shape, eggs[(k + n * 2) % 4]);
      e.position.copy(at).add(new THREE.Vector3(x, 0.05, z));
      e.scale.setScalar(h);
      e.rotation.set(0.1 * (draw(k, n) - 0.5), k * 1.3, 0.24 * (draw(k + 4, n) - 0.5));
      o.add(e);
    });
    for (let i = 0; i < 620; i++) {
      const a = draw(i, n) * 6.283;
      const r = 0.36 + 0.24 * draw(i, 2);
      const b = a + 1.57 + (draw(i, 3) - 0.5) * 1.3;
      const c = at.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.02 + 0.15 * draw(i, 4) * (1 - Math.abs(r - 0.48) * 5), 0.08 + Math.sin(a) * r));
      const d = new THREE.Vector3(Math.cos(b), (draw(i, 5) - 0.4) * 0.5, Math.sin(b)).multiplyScalar(0.12);
      straw.push(...c.clone().sub(d).toArray(), ...c.clone().add(new THREE.Vector3(0, 0.008, 0)).toArray(), ...c.clone().add(d).toArray());
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + draw(i, 7) * 0.2;
      const r = 0.62 + 0.16 * draw(i, 8);
      tulip(at.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, 0.08 + Math.sin(a) * r)), a, 0.22, 0.26 + 0.14 * draw(i, 9), i);
    }
  });
  const hay = painted(new THREE.Color(0.5, 0.36, 0.14));
  hay.side = THREE.DoubleSide;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(straw, 3));
  g.computeVertexNormals();
  o.add(new THREE.Mesh(g, hay));
  // Tulipe : un calice à six pointes.
  const cup = new THREE.LatheGeometry([[0.004, 0], [0.026, 0.012], [0.033, 0.04], [0.024, 0.078]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const p = cup.getAttribute("position");
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.07) p.setY(i, 0.066 + 0.016 * Math.abs(Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 3)));
  cup.computeVertexNormals();
  [new THREE.Color(0.85, 0.16, 0.28), new THREE.Color(0.95, 0.6, 0.08), new THREE.Color(0.85, 0.7, 0.66)].forEach((tint, i) => {
    const m = painted(tint, 0.2);
    m.side = THREE.DoubleSide;
    o.add(copies(cup, m, cups[i]));
  });
  const green = painted(new THREE.Color(0.07, 0.2, 0.05), 0.1);
  o.add(copies(new THREE.CylinderGeometry(0.005, 0.006, 1, 6), green, stems), copies(new THREE.SphereGeometry(1, 8, 8).scale(0.016, 0.12, 0.004), green, leaves));
  return o;
}

function build(lite: boolean) {
  const root = new THREE.Group();
  const maps = PALETTES.map(shell);
  const eggs = maps.map((m) => painted("#ffffff", 0.45, m));
  const { bulbs, wire } = garlands(TINTS);
  root.add(lights(bulbs), wires(wire), nests(eggs));
  // Confettis de la chasse réussie : éteints jusque-là.
  const party = falling({ count: lite ? 300 : 1000, tints: [new THREE.Color(1, 0.5, 0.62), new THREE.Color(1, 0.85, 0.3)], size: 0.02, speed: 1.1 });
  party.material.uniforms.uAmount.value = 0;
  party.visible = false;
  if (!world.reduced) root.add(party);
  let left = 0;
  const shapes = egg();
  const hunt = HIDDEN.map(([s, u, y], i) => {
    const o = new THREE.Group();
    o.position.copy(ground(s, u, y));
    const e = new THREE.Mesh(shapes, eggs[i % 4]);
    e.scale.setScalar(0.27);
    e.rotation.set(0, i, 0.12);
    o.add(e);
    root.add(o);
    return { o, e, t: Infinity, found: false };
  });
  const gold = painted(new THREE.Color(0.95, 0.6, 0.12), 1.6);
  return {
    root,
    find(i: number) {
      const h = hunt[i];
      h.t = 0;
      if (h.found) return;
      h.found = true;
      h.e.material = gold;
      cue("oeuf", { x: h.o.position.x, z: h.o.position.z });
      const n = hunt.filter((q) => q.found).length;
      if (n < hunt.length) return say(n === 1 ? `Un œuf ! Il y en a ${hunt.length} dans la rue` : `${n} œufs sur ${hunt.length}`);
      say("Tous les œufs ! Joyeuses Pâques");
      left = 9;
    },
    update(dt: number) {
      for (const h of hunt) {
        if (h.t > 1.2) continue;
        h.t += dt;
        // Deux petits bonds en tournant sur lui-même.
        const t = Math.min(h.t / 1.2, 1);
        h.e.position.y = 0.24 * Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t * 0.6);
        h.o.rotation.y = t * Math.PI * 4;
      }
      left = Math.max(0, left - dt);
      party.material.uniforms.uAmount.value = Math.min(1, left / 3);
      party.visible = left > 0;
    },
    clear() {
      gold.dispose();
      eggs.forEach((e) => e.dispose());
      maps.forEach((m) => m.dispose());
    },
  };
}

export default function Easter({ lite }: { lite: boolean }) {
  const it = useDecor(build, lite);
  const hit = useMemo(() => new THREE.SphereGeometry(0.26, 10, 8), []);
  useEffect(() => () => hit.dispose(), [hit]);
  return (
    <>
      <primitive object={it.root} />
      {HIDDEN.map(([s, u, y], i) => (
        <mesh key={i} geometry={hit} position={ground(s, u, y + 0.14)} visible={false} {...touchable(() => it.find(i), 13)} />
      ))}
    </>
  );
}
