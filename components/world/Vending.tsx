"use client";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { curveSlope, curveX } from "@/lib/street";
import { cue, say } from "@/lib/surprise";
import { world } from "@/lib/world";
import { draw, painted } from "./festive";
import { DETAIL_LAYER } from "./materials";
import { touchable } from "./touch";

// Les distributeurs marchent : on touche une boisson, elle s'allume, tombe et roule sur le trottoir.

/** Emplacements et modèle (0 blanc, 1 rouge) : les mêmes que dans scripts/world/street.py. */
const MACHINES = [[-4.6, 1, 0], [-3.5, 1, 1], [33.6, -1, 1], [34.7, -1, 0], [35.8, -1, 0], [63.4, 1, 0], [64.5, 1, 1], [93.4, -1, 1], [94.5, -1, 0]] as const;
const FRONT = 3.9 - 0.86;
const BOTTOM = 0.08;
const TALL = 1.84;

const TEA = "Thé vert glacé";
const NAMES: Record<string, string> = {
  "#3aa0c9": "Soda au yuzu", "#d8d4c4": "Lait d'amande", "#e7a51e": "Soupe de maïs bien chaude", "#5a2f1a": "Café au lait", "#1d7a43": TEA,
  "#1e4fa3": "Eau pétillante", "#23262d": "Café noir", "#e6722a": "Jus de mandarine", "#f2f2ee": "Boisson au yaourt", "#c9252b": "Soda à la cerise",
};
/** Couleurs des boissons en vitrine, rangée par rangée (scripts/world/textures.py). */
const SHELVES = [
  ["#3aa0c9 #3aa0c9 #d8d4c4 #e7a51e #5a2f1a #1d7a43 #e7a51e #1e4fa3 #e7a51e", "#d8d4c4 #23262d #e7a51e #1e4fa3 #5a2f1a #1e4fa3 #5a2f1a #1d7a43 #e6722a", "#d8d4c4 #d8d4c4 #1e4fa3 #3aa0c9 #c9252b #5a2f1a #5a2f1a #1e4fa3 #23262d"],
  ["#f2f2ee #1e4fa3 #e6722a #e6722a #1d7a43 #c9252b #3aa0c9 #c9252b #e7a51e", "#1d7a43 #1e4fa3 #c9252b #d8d4c4 #3aa0c9 #3aa0c9 #d8d4c4 #e6722a #d8d4c4", "#1d7a43 #e6722a #c9252b #d8d4c4 #1e4fa3 #e7a51e #5a2f1a #d8d4c4 #3aa0c9"],
].map((m) => m.map((row) => row.split(" ")));

const R = 0.034;
const LONG = 0.125;
/** Canettes laissées dans la rue avant que la plus ancienne ne resserve. */
const CANS = 8;

type Can = { o: THREE.Group; body: THREE.ShaderMaterial; t: number; from: THREE.Vector3; way: THREE.Vector3; far: number; roll: THREE.Group };

function can(): Can {
  const o = new THREE.Group();
  const roll = new THREE.Group();
  const body = painted("#ffffff", 0.7);
  const metal = painted("#9a9ca4", 1.2);
  // Couchée : son axe est l'axe x du groupe, qui roule autour de lui.
  const tube = (r0: number, r1: number, h: number, x: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 20).rotateZ(Math.PI / 2), m);
    mesh.position.x = x;
    roll.add(mesh);
  };
  tube(R, R, LONG - 0.024, 0, body);
  tube(R * 1.004, R * 1.004, 0.03, 0.012, painted("#efe9da", 0.5));
  tube(R * 0.8, R, 0.012, LONG / 2 - 0.006, metal);
  tube(R, R * 0.8, 0.012, -LONG / 2 + 0.006, metal);
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.002, 0.03), painted("#c4231a", 0.4));
  label.position.y = R;
  roll.add(label);
  o.add(roll);
  o.visible = false;
  o.traverse((m) => m.layers.enable(DETAIL_LAYER));
  return { o, body, t: Infinity, from: new THREE.Vector3(), way: new THREE.Vector3(), far: 0, roll };
}

/** Instants de la chute : la touche s'allume, la canette sort, puis roule jusqu'à s'arrêter. */
const DROP = 0.55;
const FALL = 0.2;
const ROLL = 1.7;

export default function Vending() {
  const machines = useMemo(
    () =>
      MACHINES.map(([s, side, model]) => {
        const n = Math.hypot(1, curveSlope(s));
        const right = new THREE.Vector3(1 / n, 0, curveSlope(s) / n);
        const out = right.clone().multiplyScalar(-side);
        const center = new THREE.Vector3(curveX(s), BOTTOM + TALL / 2, -s).addScaledVector(right, side * FRONT);
        // Vu de face, l'axe x va vers la droite du passant.
        const across = new THREE.Vector3(0, 1, 0).cross(out);
        const matrix = new THREE.Matrix4().makeBasis(across, new THREE.Vector3(0, 1, 0), out).setPosition(center);
        return { model, out, across, center, matrix };
      }),
    [],
  );
  const hit = useMemo(() => new THREE.PlaneGeometry(1, TALL), []);
  const glow = useMemo(() => {
    const o = new THREE.Mesh(
      new THREE.PlaneGeometry(0.085, 0.215),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uOn: { value: 0 } },
        vertexShader: "varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
        fragmentShader: "varying vec2 vQ; uniform float uOn; void main() { vec2 q = 1.0 - pow( abs( vQ ), vec2( 4.0 ) ); gl_FragColor = vec4( vec3( 1.0, 0.86, 0.55 ) * 1.6, uOn * q.x * q.y ); }",
      }),
    );
    o.layers.set(DETAIL_LAYER);
    o.visible = false;
    return o;
  }, []);
  const cans = useMemo(() => Array.from({ length: CANS }, can), []);
  const state = useMemo(() => ({ count: 0, lit: Infinity }), []);

  const pick = (k: number, e: ThreeEvent<MouseEvent>) => {
    const { model, center, matrix, across, out } = machines[k];
    // Boisson touchée ; plus bas que la vitrine, la machine choisit.
    const px = e.uv!.x * 512;
    const py = (1 - e.uv!.y) * 1024;
    const inside = py < 560;
    const col = inside ? THREE.MathUtils.clamp(Math.round((px - 67) / 46.5), 0, 8) : Math.floor(Math.random() * 9);
    const row = inside ? THREE.MathUtils.clamp(Math.floor((py - 48) / 166), 0, 2) : Math.floor(Math.random() * 3);
    const tint = SHELVES[model][row][col];
    glow.position.set((67 + col * 46.5) / 512 - 0.5, 0.5 * TALL - ((56 + row * 166 + 66) / 1024) * TALL, 0.004).applyMatrix4(matrix);
    glow.quaternion.setFromRotationMatrix(matrix);
    glow.visible = true;
    state.lit = 0;

    const c = cans[state.count % CANS];
    const i = state.count++;
    c.t = world.reduced ? 99 : 0;
    c.body.uniforms.uColor.value.set(tint);
    c.from.copy(center).setY(0.19).addScaledVector(across, (draw(i, 1) - 0.5) * 0.3);
    c.way.copy(out).addScaledVector(across, (draw(i, 2) - 0.5) * 0.7).normalize();
    c.far = 0.55 + 0.7 * draw(i, 3);
    c.o.visible = false;
    c.o.rotation.set(0, Math.atan2(c.way.x, c.way.z), 0);
    cue("distributeur", { x: center.x, z: center.z });
    say(`Klong ! ${NAMES[tint]}`);
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (glow.visible) {
      state.lit += dt;
      glow.material.uniforms.uOn.value = Math.max(0, 1 - state.lit / 1.4) * (state.lit < 0.5 && Math.floor(state.lit * 10) % 2 ? 0.35 : 1);
      if (state.lit > 1.4) glow.visible = false;
    }
    for (const c of cans) {
      if (c.t === Infinity) continue;
      c.t += dt;
      const t = c.t - DROP;
      if (t < 0) continue;
      c.o.visible = true;
      const r = Math.min(t / ROLL, 1);
      const x = c.far * (1 - (1 - r) ** 2.2);
      // Elle tombe du bac, rebondit une fois, puis roule.
      const y = t < FALL ? 0.19 - (0.19 - R) * (t / FALL) ** 2 : R + 0.035 * Math.max(0, 1 - ((t - FALL - 0.09) / 0.09) ** 2);
      c.o.position.copy(c.from).addScaledVector(c.way, x + 0.02).setY(y);
      c.roll.rotation.x = x / R;
      if (r === 1) c.t = Infinity;
    }
  });
  useEffect(
    () => () => {
      hit.dispose();
      for (const o of [glow, ...cans.map((c) => c.o)])
        o.traverse((m) => {
          if (m instanceof THREE.Mesh) (m.geometry.dispose(), (m.material as THREE.Material).dispose());
        });
    },
    [hit, glow, cans],
  );
  return (
    <>
      {machines.map((m, k) => (
        <mesh key={k} geometry={hit} matrix={m.matrix} matrixAutoUpdate={false} visible={false} {...touchable((e) => pick(k, e), 13)} />
      ))}
      <primitive object={glow} />
      {cans.map((c, i) => (
        <primitive key={i} object={c.o} />
      ))}
    </>
  );
}
