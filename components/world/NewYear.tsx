"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { countdown, newYear } from "@/lib/newYear";
import { curveX, panels } from "@/lib/street";
import { world } from "@/lib/world";
import { draw, garlands, lights, painted, wires } from "./festive";
import { fireworks } from "./Fireworks";
import { powerAt, pulse } from "./pulse";

const TINTS = [new THREE.Color(1, 0.08, 0.05), new THREE.Color(1, 0.72, 0.3), new THREE.Color(1, 0.9, 0.75)];

/** Kadomatsu : trois bambous taillés en biais, pin et paille, de part et d'autre de l'entrée. */
function kadomatsu(at: THREE.Vector3, side: number) {
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = side * -0.35;
  const green = painted(new THREE.Color(0.1, 0.24, 0.06), 0.35);
  const pale = painted(new THREE.Color(0.62, 0.58, 0.3));
  const straw = painted(new THREE.Color(0.42, 0.29, 0.13));
  const rope = painted(new THREE.Color(0.6, 0.5, 0.3));
  const pine = painted(new THREE.Color(0.025, 0.085, 0.035));
  pine.side = THREE.DoubleSide;
  const add = (geometry: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geometry, m);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };

  const R = 0.062;
  const CUT = 2.1; // pente de la taille
  [[0, 1.52, 0.03], [-0.115, 1.24, 0.06], [0.115, 1.06, 0.07]].forEach(([x, top, z]) => {
    const tube = new THREE.CylinderGeometry(R, R, top, 20, 1, true);
    const p = tube.getAttribute("position");
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) - (p.getZ(i) + R) * CUT * 0.5);
    add(tube, green, x, top / 2, z);
    // La face taillée, claire, avec le creux du bambou.
    const tilt = Math.atan(CUT * 0.5);
    for (const [r, m, lift] of [[R, pale, 0], [R * 0.72, straw, 0.0015]] as const) {
      const face = add(new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2).scale(1, 1, 1 / Math.cos(tilt)).rotateX(tilt), m, x, top - R * CUT * 0.5 + lift, z + lift);
      face.renderOrder = 0;
    }
    for (let y = 0.52; y < top - 0.2; y += 0.27) add(new THREE.TorusGeometry(R + 0.001, 0.0045, 6, 20).rotateX(Math.PI / 2), pale, x, y, z);
  });
  add(new THREE.CylinderGeometry(0.235, 0.215, 0.42, 28), straw, 0, 0.21, 0.04);
  for (const y of [0.1, 0.23, 0.36]) for (const d of [-0.014, 0.014]) add(new THREE.TorusGeometry(0.236, 0.011, 6, 28).rotateX(Math.PI / 2), rope, 0, y + d, 0.04);
  // Rameaux de pin : des gerbes d'aiguilles.
  const needles: number[] = [];
  for (let k = 0; k < 13; k++) {
    const a = (k / 13) * Math.PI * 2;
    const base = new THREE.Vector3(Math.cos(a) * 0.15, 0.42 + 0.1 * draw(k, 1), 0.04 + Math.sin(a) * 0.15);
    const tip = base.clone().add(new THREE.Vector3(Math.cos(a) * 0.12, 0.2 + 0.16 * draw(k, 2), Math.sin(a) * 0.12));
    for (let i = 0; i < 46; i++) {
      const o = base.clone().lerp(tip, i / 46);
      const d = new THREE.Vector3(draw(i, k) - 0.5, 0.35 + 0.5 * draw(i, k + 20), draw(i, k + 40) - 0.5).normalize().multiplyScalar(0.12);
      const w = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(0.0032);
      needles.push(...o.clone().sub(w).toArray(), ...o.clone().add(w).toArray(), ...o.clone().add(d).toArray());
    }
  }
  const fir = new THREE.BufferGeometry();
  fir.setAttribute("position", new THREE.Float32BufferAttribute(needles, 3));
  fir.computeVertexNormals();
  add(fir, pine);
  // Baies rouges du nandina.
  const berry = painted(new THREE.Color(0.55, 0.012, 0.01), 1);
  const ball = new THREE.SphereGeometry(0.0135, 8, 6);
  const spots = new THREE.InstancedMesh(ball, berry, 26);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 26; i++) spots.setMatrixAt(i, m.makeTranslation(0.16 + 0.07 * (draw(i, 3) - 0.5), 0.58 + 0.13 * draw(i, 4), 0.17 + 0.07 * (draw(i, 5) - 0.5)));
  spots.frustumCulled = false;
  g.add(spots);
  return g;
}

/** Enseigne sous le portique : l'année qui vient, et le temps qui en sépare. */
function sign(font: { display: string; text: string }) {
  const hero = panels.hero;
  const W = 2.9;
  const H = 0.74;
  const c = document.createElement("canvas");
  c.width = 1160;
  c.height = 296;
  const g = c.getContext("2d")!;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  let shown = "";
  const paint = () => {
    const { year, left } = newYear();
    const text = left ? countdown(left) : "Bonne année";
    if (text === shown) return;
    shown = text;
    g.fillStyle = "#fff3df";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#c3221a";
    g.fillRect(0, 0, 400, c.height);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff3df";
    g.font = `400 132px ${font.display}`;
    g.fillText(String(year), 200, 158, 360);
    g.fillStyle = "#2a1210";
    if (left) {
      g.font = `800 84px ${font.text}`;
      g.fillText("dans", 780, 62);
      g.font = `400 124px ${font.display}`;
      // Chiffres à pas fixe : le compte à rebours ne tremble pas.
      if (text.includes(":")) [...text].forEach((d, i) => g.fillText(d, 780 + (i - 3.5) * 82, 200));
      else g.fillText(text, 780, 200, 700);
    } else {
      g.font = `400 106px ${font.display}`;
      g.fillText(text, 780, 158, 710);
    }
    map.needsUpdate = true;
  };
  paint();
  const right = new THREE.Vector3(...hero.right);
  const normal = new THREE.Vector3(...hero.normal);
  const center = new THREE.Vector3(...hero.center).setY(hero.center[1] - hero.h / 2 - 0.3 - H / 2);
  const face = new THREE.MeshBasicMaterial({ map });
  const o = new THREE.Group();
  o.applyMatrix4(new THREE.Matrix4().makeBasis(right, new THREE.Vector3(0, 1, 0), normal).setPosition(center));
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), face);
  front.position.z = 0.052;
  const frame = painted(new THREE.Color(0.03, 0.026, 0.03), 0.6);
  o.add(front, new THREE.Mesh(new THREE.BoxGeometry(W + 0.08, H + 0.08, 0.1), frame));
  for (const x of [-1.2, 1.2]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), frame);
    rod.position.set(x, H / 2 + 0.17, 0);
    o.add(rod);
  }
  return { o, paint, light: () => face.color.setScalar(1.12 * powerAt(center.z, 0.3)), dispose: () => map.dispose() };
}

export default function NewYear({ lite }: { lite: boolean }) {
  const { root, board, show } = useMemo(() => {
    const root = new THREE.Group();
    const { bulbs, wire } = garlands(TINTS);
    root.add(lights(bulbs), wires(wire));
    const narrow = innerHeight > innerWidth;
    for (const side of [-1, 1]) {
      const s = 0.6;
      root.add(kadomatsu(new THREE.Vector3(curveX(s) + side * (narrow ? 1.75 : 2.55), 0, -s), side));
    }
    const css = getComputedStyle(document.documentElement);
    const board = sign({ display: css.getPropertyValue("--display"), text: css.getPropertyValue("--text") });
    root.add(board.o);
    const show = world.reduced ? null : fireworks(lite);
    if (show) root.add(show.group);
    return { root, board, show };
  }, [lite]);
  useEffect(
    () => () => {
      pulse.flash.value.setRGB(0, 0, 0);
      board.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) (m.geometry.dispose(), (m.material as THREE.Material).dispose());
      });
    },
    [root, board],
  );
  useFrame((_, dt) => {
    board.paint();
    board.light();
    show?.update(Math.min(dt, 0.1));
  });
  return <primitive object={root} />;
}
