import * as THREE from "three";
import type { SeasonId } from "@/lib/season";
import { FIGURE_LIGHT, OUT, uniforms } from "./figure";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL } from "./pulse";

// Ce que le chat porte sur la tête, selon la fête. Mesures en mètres, origine entre les oreilles.

const cloth = (r: number, g: number, b: number) =>
  new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), uColor: { value: new THREE.Color(r, g, b) } },
    side: THREE.DoubleSide,
    vertexShader: "varying vec3 vN, vP; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vP = w.xyz; vN = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec3 vN, vP; uniform vec3 uColor; ${PULSE_GLSL} ${FIGURE_LIGHT}
      void main() { gl_FragColor = vec4( uColor * street( normalize( vN ), vec3( 0.0 ), 1.0 ) * dawn( vP.z ), 1.0 ); ${OUT}`,
  });

type Put = (g: THREE.BufferGeometry, m: THREE.Material, x?: number, y?: number, z?: number) => THREE.Mesh;

/** Cône mou dont la pointe retombe de `fall` sur le côté. */
function cone(bottom: number, high: number, fall: number, sag = 0) {
  const g = new THREE.CylinderGeometry(0.003, bottom, high, 20, 10, true);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / high + 0.5;
    p.setXYZ(i, p.getX(i) - fall * k * k, p.getY(i) + high / 2 - sag * k * k * k, p.getZ(i));
  }
  g.computeVertexNormals();
  return g;
}

const HATS: Record<SeasonId, (put: Put) => void> = {
  noel(put) {
    const white = cloth(0.95, 0.92, 0.88);
    put(cone(0.034, 0.085, 0.05, 0.035), cloth(0.75, 0.03, 0.025));
    put(new THREE.SphereGeometry(0.012, 12, 10), white, -0.052, 0.05);
    put(new THREE.TorusGeometry(0.034, 0.0085, 10, 24).rotateX(Math.PI / 2), white);
  },
  "nouvel-an"(put) {
    const red = cloth(0.7, 0.03, 0.03);
    put(cone(0.027, 0.085, 0), cloth(0.95, 0.6, 0.12));
    for (const [y, r] of [[0.02, 0.0215], [0.045, 0.0135]]) put(new THREE.TorusGeometry(r, 0.0022, 6, 24).rotateX(Math.PI / 2), red, 0, y);
    put(new THREE.IcosahedronGeometry(0.0105, 1), red, 0, 0.086);
  },
  "saint-valentin"(put) {
    const red = cloth(0.72, 0.02, 0.06);
    for (const side of [-1, 1]) {
      const loop = put(new THREE.ConeGeometry(0.02, 0.036, 18).rotateZ((side * Math.PI) / 2).scale(1, 1, 0.55), red, side * 0.02, 0.012);
      loop.rotation.z = side * 0.18;
    }
    put(new THREE.SphereGeometry(0.0085, 14, 10), cloth(0.55, 0.012, 0.045), 0, 0.012, 0.003);
  },
  paques(put) {
    const white = cloth(0.9, 0.86, 0.84);
    const pink = cloth(0.9, 0.42, 0.48);
    for (const side of [-1, 1]) {
      const ear = put(new THREE.SphereGeometry(1, 16, 14).scale(0.014, 0.056, 0.006), white, side * 0.019, 0.058);
      const inner = put(new THREE.SphereGeometry(1, 14, 12).scale(0.0085, 0.044, 0.006), pink, side * 0.019, 0.056, 0.0022);
      ear.rotation.z = inner.rotation.z = side * -0.2;
    }
    put(new THREE.TorusGeometry(0.036, 0.0035, 8, 24, Math.PI), white, 0, -0.018);
  },
  cerisiers(put) {
    const petal = cloth(1, 0.62, 0.7);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      put(new THREE.SphereGeometry(1, 14, 10).scale(0.0125, 0.0145, 0.003).rotateZ(a), petal, -Math.sin(a) * 0.0145 + 0.012, Math.cos(a) * 0.0145 + 0.012, 0.018);
    }
    put(new THREE.SphereGeometry(0.0055, 12, 8), cloth(0.95, 0.55, 0.1), 0.012, 0.012, 0.021);
  },
  halloween(put) {
    const black = cloth(0.045, 0.03, 0.065);
    put(new THREE.CylinderGeometry(0.06, 0.062, 0.003, 32), black, 0, 0.004);
    put(cone(0.033, 0.1, 0.03, 0.012), black, 0, 0.004);
    put(new THREE.CylinderGeometry(0.0305, 0.034, 0.012, 24, 1, true), cloth(0.9, 0.25, 0.02), 0, 0.011);
  },
};

export function headgear(season?: SeasonId) {
  if (!season) return null;
  const at = new THREE.Group();
  at.position.set(0.004, 0.258, 0.022);
  at.rotation.set(-0.12, -0.45, 0.16);
  HATS[season]((g, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    at.add(o);
    return o;
  });
  at.traverse((o) => o.layers.enable(DETAIL_LAYER));
  return at;
}
