"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo } from "react";
import * as THREE from "three";
import { ALLEY, ALLEY_YAW, inAlley, MIDDLE } from "@/lib/alley";
import { say } from "@/lib/surprise";
import { enter, getVisit } from "@/lib/visit";
import { world } from "@/lib/world";
import { useGlb } from "./load";
import { DETAIL_LAYER, dressAlley, prepareStreet } from "./materials";
import { lampTexture, PLAQUES, plaqueTexture, type Fonts } from "./panels";
import { powerAt, pulse } from "./pulse";
import { touchable } from "./touch";

let told = false;
const V = (x: number, y: number, h: number) => new THREE.Vector3(...inAlley(x, y, h));

/** Chemin de la visite : du trottoir au portique des plaques, et ce qu'on y regarde. */
export function alleyPose(aspect: number) {
  const { x, y, turn } = ALLEY.rack;
  // Sur un écran étroit, on reste plus loin pour garder les deux colonnes dans le cadre.
  const away = aspect > 1 ? 3.05 : Math.min(3.7, 1.75 / Math.max(aspect, 0.3));
  const at = (d: number, h: number) => V(x + Math.sin(turn) * d, y - Math.cos(turn) * d, h);
  const aside = aspect > 1 ? 0.62 : 0; // laisse voir le sanctuaire, à droite des plaques
  return {
    way: [V(MIDDLE, -0.6, 1.6), V(1.42, 3.2, 1.6), V(1.3, 7.4, 1.58), at(away, 1.42)],
    ahead: V(MIDDLE, 15, 1.35),
    center: V(x + Math.cos(turn) * aside, y + Math.sin(turn) * aside, aspect > 1 ? 1.12 : 1.02),
  };
}

const W = 0.84;
const H = 0.49;
/** Plaque en forme de maison, un peu épaisse, percée en haut par sa cordelette. */
function plaqueShape() {
  const s = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H * 0.78), new THREE.Vector2(0, H), new THREE.Vector2(-W / 2, H * 0.78)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: false });
  const p = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / W + 0.5, p.getY(i) / H);
  return g;
}

function Rack({ fonts, scale }: { fonts: Fonts; scale: number }) {
  const { root, items } = useMemo(() => {
    const root = new THREE.Group();
    root.position.copy(V(ALLEY.rack.x, ALLEY.rack.y, 0));
    root.rotation.y = ALLEY_YAW + ALLEY.rack.turn;
    const shape = plaqueShape();
    const cord = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.02, 0.015) });
    const thread = new THREE.CylinderGeometry(0.005, 0.005, 1, 5);
    const items = PLAQUES.slice(0, 6).map((_, i) => {
      const hook = new THREE.Group();
      hook.position.set(i % 2 ? 0.46 : -0.46, 2.085 - 0.56 * Math.floor(i / 2), 0.05);
      const face = new THREE.MeshBasicMaterial({ map: plaqueTexture(i, fonts, W, H, scale) });
      const edge = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.11, 0.045) });
      const board = new THREE.Mesh(shape, [face, edge]);
      board.position.y = -0.035 - H;
      hook.add(board);
      for (const side of [-1, 1]) {
        const t = new THREE.Mesh(thread, cord);
        t.scale.y = 0.075;
        t.position.set(side * 0.022, -0.02, 0.012);
        t.rotation.z = side * 0.6;
        hook.add(t);
      }
      root.add(hook);
      return { hook, face };
    });
    root.traverse((o) => o.layers.set(DETAIL_LAYER));
    return { root, items };
  }, [fonts, scale]);
  useEffect(
    () => () => {
      items.forEach((i) => i.face.map!.dispose());
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) (m.geometry.dispose(), [m.material].flat().forEach((x) => x.dispose()));
      });
    },
    [root, items],
  );
  useFrame(() => {
    const t = pulse.time.value;
    items.forEach(({ hook, face }, i) => {
      // L'éclairage vient du toit du portique : les plaques du haut sont les plus vives.
      face.color.setScalar((0.86 - 0.07 * Math.floor(i / 2)) * powerAt(-ALLEY.s, 0.4));
      hook.rotation.x = pulse.sway.value * 0.014 * Math.sin(t * 0.9 + i * 1.7);
      hook.rotation.z = pulse.sway.value * 0.009 * Math.sin(t * 0.7 + i * 2.3);
    });
  });
  return <primitive object={root} />;
}

/** Lampe de papier au bord du trottoir : elle indique la ruelle à qui descend la rue. */
function Signpost({ fonts, scale }: { fonts: Fonts; scale: number }) {
  const [w, h] = [0.36, 0.92];
  const { root, paper } = useMemo(() => {
    const root = new THREE.Group();
    root.position.copy(V(2.62, -0.42, 0));
    root.rotation.y = ALLEY_YAW + 0.75;
    const paper = new THREE.MeshBasicMaterial({ map: lampTexture(fonts, w, h, scale) });
    const wood = new THREE.MeshStandardMaterial({ color: 0x1a0d07, roughness: 0.6, envMapIntensity: 0.5 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.8), paper);
    box.position.y = 0.16 + h / 2;
    root.add(box);
    const post = new THREE.BoxGeometry(0.035, h + 0.2, 0.035);
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const m = new THREE.Mesh(post, wood);
        m.position.set((x * w) / 2, 0.02 + (h + 0.2) / 2, z * w * 0.4);
        root.add(m);
      }
    for (const y of [0.15, 0.17 + h]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.04, w * 0.8 + 0.08), wood);
      m.position.y = y;
      root.add(m);
    }
    return { root, paper };
  }, [fonts, scale, w, h]);
  useEffect(
    () => () => {
      paper.map!.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) (m.geometry.dispose(), (m.material as THREE.Material).dispose());
      });
    },
    [root, paper],
  );
  useFrame(() => paper.color.setScalar(0.72 * powerAt(-ALLEY.s, 0.2)));
  return <primitive object={root} {...touchable(() => enter("ruelle"), 30)} />;
}

/** Plantes, tabourets et bouteilles : leurs matériaux arrivent avec le garni des boutiques. */
function Furnish({ root, shops }: { root: THREE.Object3D; shops: string }) {
  const gltf = useGlb(shops);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    prepareStreet(gltf.scene, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    dressAlley(root, gltf.scene);
  }, [root, gltf, gl]);
  return null;
}

/** La ruelle : passage couvert, petit bar, et la cour du sanctuaire où se lit le parcours. */
export default function Alley({ street, shops, fonts, scale }: { street: string; shops: string; fonts: Fonts; scale: number }) {
  const gltf = useGlb("/world/alley.glb");
  const from = useGlb(street);
  const gl = useThree((s) => s.gl);
  const root = useMemo(() => {
    prepareStreet(from.scene, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    dressAlley(gltf.scene, from.scene);
    return gltf.scene;
  }, [gltf, from, gl]);
  const group = useMemo(() => new THREE.Group(), []);
  // Hors de vue tant qu'on en est loin ou qu'on l'a dépassée : la carte graphique n'a rien à en dessiner.
  useFrame(() => {
    const s = -world.z;
    group.visible = s > 26 && s < 82;
    // Une seule fois, à l'approche : sur un écran étroit, l'entrée resterait hors du cadre.
    if (!told && s > 60 && s < 70 && !getVisit()) {
      told = true;
      say("À droite, une lanterne : une ruelle s'ouvre");
    }
  });
  return (
    <>
      <primitive object={group}>
        <primitive object={root} />
        <Rack fonts={fonts} scale={scale} />
      </primitive>
      <Signpost fonts={fonts} scale={scale} />
      <mesh position={inAlley(MIDDLE, 0.2, 1.25)} rotation-y={ALLEY_YAW} visible={false} {...touchable(() => enter("ruelle"), 30)}>
        <boxGeometry args={[ALLEY.x1 - ALLEY.x0, ALLEY.top, 0.4]} />
      </mesh>
      <Suspense fallback={null}>
        <Furnish root={root} shops={shops} />
      </Suspense>
    </>
  );
}
