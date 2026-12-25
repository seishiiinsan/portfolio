"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";

export type Built = { root: THREE.Object3D; update?: (dt: number) => void; clear?: () => void };

/** Monte le décor d'une fête, le fait vivre et le range en partant. */
export function useDecor<T extends Built>(build: (lite: boolean) => T, lite: boolean) {
  const it = useMemo(() => build(lite), [build, lite]);
  useEffect(
    () => () => {
      it.clear?.();
      it.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.geometry) return;
        m.geometry.dispose();
        for (const k of [m.material].flat()) k.dispose();
      });
    },
    [it],
  );
  useFrame((_, dt) => it.update?.(Math.min(dt, 0.1)));
  return it;
}
