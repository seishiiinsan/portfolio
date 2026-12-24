import * as THREE from "three";
import { curveX } from "@/lib/street";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, pulse } from "./pulse";

// Ce que partagent les objets construits dans le navigateur, sans rien à télécharger :
// décors de fête (voir lib/season.ts), distributeurs et borne d'arcade.

export const draw = (i: number, k = 0) => {
  const h = Math.sin(i * 91.3 + k * 217.9) * 43758.5453;
  return h - Math.floor(h);
};
export const uniforms = () => ({ uTime: pulse.time, uWake: pulse.wake });

export const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const HAZE = "vec3( 0.0685, 0.0545, 0.1329 )";
export const VEIL = "float veil( float d ) { d *= 0.0085; return 1.0 - exp( -d * d ); }";

export type Bulb = { p: THREE.Vector3; color: THREE.Color; size: number };
export const WARM = new THREE.Color(1, 0.6, 0.24);

/** Toutes les ampoules de la rue en un seul maillage. */
export function lights(bulbs: Bulb[]) {
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", ball.getAttribute("position"));
  g.instanceCount = bulbs.length;
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap((b, i) => [b.p.x, b.p.y, b.p.z, draw(i, 5)])), 4));
  g.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(bulbs.flatMap((b) => [b.color.r, b.color.g, b.color.b, b.size])), 4));
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(),
    vertexShader: /* glsl */ `
      attribute vec4 aAt, aTint; varying vec3 vC; varying float vD;
      ${PULSE_GLSL}
      void main() {
        vec4 v = viewMatrix * vec4( aAt.xyz + position * aTint.w, 1.0 );
        vD = -v.z;
        // Scintillement lent, jamais un clignotement.
        float twinkle = 0.72 + 0.28 * sin( uTime * ( 0.8 + aAt.w ) + aAt.w * 40.0 );
        vC = aTint.rgb * 3.4 * twinkle * power( vec2( aAt.z, fract( aAt.w * 9.0 ) * 0.89 / 37.0 + floor( aAt.w * 36.0 ) / 37.0 ) );
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC; varying float vD;
      ${VEIL}
      void main() {
        gl_FragColor = vec4( mix( vC, ${HAZE}, veil( vD ) ), 1.0 );
        ${OUT}`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  return o;
}

/** Guirlandes tendues d'une façade à l'autre : fils et ampoules. */
export function garlands(tints: THREE.Color[]) {
  const bulbs: Bulb[] = [];
  const wire: number[] = [];
  let n = 0;
  for (let s = 7; s < 106; s += 6.2) {
    const lean = n++ % 2 ? 1.3 : -1.3;
    const at = (t: number) => {
      const u = -3.8 + 7.6 * t;
      const along = s + lean * (t - 0.5);
      return new THREE.Vector3(curveX(along) + u, 5.35 - 0.85 * (1 - (2 * t - 1) ** 2), -along);
    };
    const count = 24;
    for (let i = 0; i < count; i++) {
      const p = at((i + 0.5) / count);
      p.y -= 0.05;
      bulbs.push({ p, color: i % 4 === 2 ? tints[(i + n) % tints.length] : WARM, size: 0.034 });
    }
    for (let i = 0; i < 20; i++) wire.push(...at(i / 20).toArray(), ...at((i + 1) / 20).toArray());
  }
  return { bulbs, wire };
}

/** Les fils des guirlandes. */
export function wires(points: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x09080c }));
  o.layers.set(DETAIL_LAYER);
  o.frustumCulled = false;
  return o;
}

/** Objets simples éclairés comme le reste de la rue : chaud côté vitrines, bleu côté ciel. */
export function painted(color: THREE.ColorRepresentation, gloss = 0, map?: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), uColor: { value: new THREE.Color(color) }, tMap: { value: map ?? null } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vP; varying vec2 vUv;
      void main() {
        #ifdef USE_INSTANCING
          vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 );
        #else
          vec4 w = modelMatrix * vec4( position, 1.0 );
        #endif
        vP = w.xyz; vN = normalize( mat3( modelMatrix ) * normal );
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vP; varying vec2 vUv; uniform vec3 uColor; uniform sampler2D tMap;
      ${PULSE_GLSL}
      ${VEIL}
      void main() {
        vec3 v = cameraPosition - vP; float d = length( v ); v /= d;
        vec3 n = normalize( vN );
        vec3 l = vec3( 0.42, 0.4, 0.62 ) * ( 0.6 + 0.4 * n.y ) + vec3( 1.1, 0.72, 0.46 ) * pow( 0.5 - 0.5 * n.x, 2.0 );
        vec3 c = uColor * l${map ? " * texture2D( tMap, vUv ).rgb" : ""};
        float f = 0.04 + 0.96 * pow( 1.0 - max( dot( n, v ), 0.0 ), 5.0 );
        vec3 r = reflect( -v, n );
        c += ${gloss.toFixed(2)} * ( f * l + pow( max( dot( r, normalize( vec3( -0.5, 0.7, 0.5 ) ) ), 0.0 ), 60.0 ) * vec3( 1.6, 1.3, 1.0 ) );
        gl_FragColor = vec4( mix( c * dawn( vP.z ), ${HAZE}, veil( d ) ), 1.0 );
        ${OUT}`,
  });
}
