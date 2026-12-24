import { useLoader } from "@react-three/fiber";
import type * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Charge un GLB ; la géométrie est décompressée hors du fil principal, pour que la page reste vive. */
export function useGlb(url: string, onProgress?: (part: number) => void) {
  return useLoader(
    GLTFLoader,
    url,
    (l) => {
      MeshoptDecoder.useWorkers?.(2);
      l.setMeshoptDecoder(MeshoptDecoder);
    },
    onProgress && ((e) => e.lengthComputable && onProgress(e.loaded / e.total)),
  );
}

const frame = () => new Promise(requestAnimationFrame);

/**
 * Envoie textures et shaders à la carte graphique avant le premier affichage, par petites tranches :
 * sans cela, la première image les prépare tous d'un coup et la page se fige.
 */
export async function warm(gl: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, targets: (THREE.WebGLRenderTarget | null)[], onStep?: (part: number) => void) {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const mat of m ? [m].flat() : [])
      for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture && !(v as THREE.Texture).isRenderTargetTexture) textures.add(v as THREE.Texture);
  });
  let i = 0;
  let start = performance.now();
  for (const t of textures) {
    gl.initTexture(t);
    i++;
    if (performance.now() - start < 6) continue;
    onStep?.((0.6 * i) / textures.size);
    await frame();
    start = performance.now();
  }
  for (const target of targets) {
    // Un shader dépend de la sortie visée : l'écran, ou les images intermédiaires des effets et des reflets.
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const compiled = gl.compileAsync(root, camera, scene);
    gl.setRenderTarget(prev);
    await compiled;
  }
  onStep?.(1);
}
