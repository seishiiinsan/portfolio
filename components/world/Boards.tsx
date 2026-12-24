"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getVisit, inShop, SHOPS, type ShopId } from "@/lib/visit";
import { boardTexture, type Fonts } from "./panels";
import { DETAIL_LAYER } from "./materials";
import { powerAt } from "./pulse";

const CEILING = 2.62;

/** Caisson et point de vue, selon que l'écran est large ou haut. Le caisson pivote un peu vers l'entrée. */
export function boardPose(id: ShopId, aspect: number) {
  const wide = aspect > 1;
  const [w, h] = wide ? [2.3, 1.3] : [1.08, 1.6];
  const y = wide ? 1.62 : 1.5;
  const center = inShop(id, wide ? -0.3 : 0.25, y, 2.6);
  // Recule autant que la pièce le permet, sans passer derrière l'écran de vitrine.
  const eye = inShop(id, 1.72, wide ? 1.56 : 1.5, wide ? 1.05 : 0.85);
  const back = inShop(id, 0, 0, 0);
  const deep = inShop(id, 0, 0, 1);
  const face = Math.atan2(back[0] - deep[0], back[2] - deep[2]);
  const toEye = Math.atan2(eye[0] - center[0], eye[2] - center[2]);
  const swing = Math.atan2(Math.sin(toEye - face), Math.cos(toEye - face));
  return { w, h, center, eye, yaw: face + THREE.MathUtils.clamp(swing, -0.36, 0.36) };
}

/** Caissons suspendus dans les boutiques des projets. */
export default function Boards({ fonts, scale }: { fonts: Fonts; scale: number }) {
  const wide = useThree((s) => s.size.width > s.size.height);
  const boards = useMemo(() => {
    const dark = new THREE.MeshBasicMaterial({ color: 0x0b0a0c });
    return SHOPS.map((id) => {
      const { w, h, center, yaw } = boardPose(id, wide ? 1.78 : 0.5);
      const group = new THREE.Group();
      group.position.set(...center);
      group.rotation.y = yaw;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: boardTexture(id, fonts, w, h, scale) }));
      face.position.z = 0.032;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.06), dark);
      group.add(face, frame);
      const drop = CEILING - center[1] - h / 2;
      for (const s of [-1, 1]) {
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, drop, 6), dark);
        wire.position.set(s * w * 0.4, h / 2 + drop / 2, 0);
        group.add(wire);
      }
      group.traverse((o) => o.layers.set(DETAIL_LAYER));
      return { id, group, face, z: center[2] };
    });
  }, [fonts, scale, wide]);
  useEffect(
    () => () =>
      boards.forEach(({ group, face }) => {
        face.material.map!.dispose();
        group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) (m.geometry.dispose(), (m.material as THREE.Material).dispose());
        });
      }),
    [boards],
  );
  useFrame(() => {
    // Discret vu de la rue, pleinement lisible une fois entré.
    for (const b of boards) {
      const c = b.face.material.color;
      c.setScalar(c.r + ((getVisit() === b.id ? 0.95 : 0.6) * powerAt(b.z, 0.5) - c.r) * 0.06);
    }
  });
  return boards.map((b) => <primitive key={b.id} object={b.group} />);
}
