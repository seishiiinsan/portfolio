import * as THREE from "three";
import { ALLEY_GLSL } from "@/lib/alley";
import { curveX } from "@/lib/street";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, hour, pulse } from "./pulse";

// Ce que partagent les objets construits dans le navigateur, sans rien à télécharger :
// décors de fête (voir lib/season.ts), distributeurs et borne d'arcade.

export const draw = (i: number, k = 0) => {
  const h = Math.sin(i * 91.3 + k * 217.9) * 43758.5453;
  return h - Math.floor(h);
};
export const uniforms = () => ({ uTime: pulse.time, uWake: pulse.wake, ...hour });

export const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const HAZE = "uHaze";
export const VEIL = "uniform vec3 uHaze; float veil( float d ) { d *= 0.0085; return 1.0 - exp( -d * d ); }";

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

/** Ce que reflète un objet lisse : le ciel étroit, deux rangées d'enseignes et le bitume mouillé. */
export const MIRROR = /* glsl */ `
float grain( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec4 h = vec4( 0.0, 57.0, 113.0, 170.0 ) + dot( i, vec3( 1.0, 57.0, 113.0 ) );
  vec4 a = fract( sin( h ) * 43758.5453 ), b = fract( sin( h + 1.0 ) * 43758.5453 );
  vec4 x = mix( a, b, f.x );
  vec2 y = mix( x.xz, x.yw, f.y );
  return mix( y.x, y.y, f.z );
}
vec3 mirror( vec3 r ) {
  float a = atan( r.x, r.z ), wall = smoothstep( 0.12, 0.4, abs( r.x ) );
  // Bandeaux clairs au-dessus des vitrines, vitrines chaudes dessous.
  float cut = smoothstep( 0.1, 0.35, sin( a * 11.0 + 2.0 * sin( a * 3.0 ) ) );
  vec3 hue = mix( vec3( 3.2, 2.5, 1.7 ), vec3( 2.2, 2.6, 3.4 ), 0.5 + 0.5 * sin( a * 5.0 + 1.0 ) );
  vec3 c = mix( vec3( 0.16, 0.14, 0.3 ), vec3( 0.05, 0.045, 0.06 ), wall );
  c += hue * cut * wall * smoothstep( 0.2, 0.25, r.y ) * smoothstep( 0.42, 0.36, r.y ) * 1.5;
  c += vec3( 2.0, 1.3, 0.75 ) * wall * smoothstep( -0.12, 0.0, r.y ) * smoothstep( 0.17, 0.12, r.y ) * ( 0.45 + 0.55 * cut );
  c = mix( c, vec3( 0.09, 0.08, 0.1 ) + 0.22 * hue * cut * wall, smoothstep( -0.05, -0.3, r.y ) );
  return c + uVault * ( 0.35 + 0.5 * r.y );
}`;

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
      uniform vec3 uVault;
      ${PULSE_GLSL}
      ${VEIL}
      ${MIRROR}
      void main() {
        vec3 v = cameraPosition - vP; float d = length( v ); v /= d;
        vec3 n = normalize( vN );
        vec3 l = vec3( 0.42, 0.4, 0.62 ) * ( 0.6 + 0.4 * n.y ) + vec3( 1.1, 0.72, 0.46 ) * pow( 0.5 - 0.5 * n.x, 2.0 );
        // Rien n'est parfaitement uni : un grain fin, des nuances, un peu de poussière en bas.
        float k = grain( vP * 9.0 ) * 0.5 + grain( vP * 46.0 ) * 0.3 + grain( vP * 190.0 ) * 0.2 * smoothstep( 9.0, 2.0, d );
        vec3 c = uColor * l${map ? " * texture2D( tMap, vUv ).rgb" : ""} * ( 0.8 + 0.4 * k );
        c *= mix( 0.6, 1.0, smoothstep( -0.05, 0.42, vP.y + 0.12 * n.y ) );
        n = normalize( n + ${(0.05 + 0.1 * (1 - Math.min(gloss, 1))).toFixed(3)} * ( vec3( grain( vP * 61.0 ), grain( vP * 61.0 + 7.0 ), grain( vP * 61.0 + 13.0 ) ) - 0.5 ) );
        float f = 0.045 + 0.7 * pow( 1.0 - max( dot( n, v ), 0.0 ), 5.0 );
        vec3 r = reflect( -v, n );
        c += ${gloss.toFixed(2)} * f * mirror( r );
        gl_FragColor = vec4( mix( c * dawn( vP.z ), ${HAZE}, veil( d ) ), 1.0 );
        ${OUT}`,
  });
}

/** Point du sol : le long de la rue, en travers, et hauteur. */
export const ground = (s: number, u: number, y = 0) => new THREE.Vector3(curveX(s) + u, y, -s);
/** De part et d'autre du portique ; sur un écran étroit, on se serre pour rester dans le cadre. */
export const gates = () => [-1, 1].map((side) => ({ side, at: ground(0.6, side * (innerHeight > innerWidth ? 1.75 : 2.55)) }));
/** Places libres au pied des façades. */
export const NOOKS: [number, number][] = [[4.3, -3.25], [15.2, -3.3], [24.2, 3.3], [31.2, -3.3], [44.2, 3.3], [57, -3.3], [70, 3.3], [85, -3.3], [97.6, -3.3]];

type Fall = { count: number; tints: [THREE.Color, THREE.Color]; size: number; speed: number };

const PETAL = /* glsl */ `
  // Pétale : une goutte échancrée au bout.
  float petal( vec2 q ) {
    float w = 0.72 * sqrt( max( 0.0, 1.0 - q.y * q.y ) ) * ( 0.8 + 0.25 * q.y );
    return smoothstep( 0.0, 0.12, w - abs( q.x ) ) * smoothstep( 0.0, 0.1, 1.0 - q.y - 0.32 * max( 0.0, 1.0 - abs( q.x ) * 4.0 ) );
  }`;

/** Pétales ou confettis qui tournoient autour du visiteur ; `uAmount` en règle la densité. */
export function falling({ count, tints, size, speed }: Fall) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 8)), 4));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), uAmount: { value: 1 }, uA: { value: tints[0] }, uB: { value: tints[1] } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; varying vec2 vQ; varying float vA, vZ, vK, vL; uniform float uAmount;
      ${PULSE_GLSL}
        ${ALLEY_GLSL}
      const vec3 BOX = vec3( 9.0, 7.0, 20.0 );
      void main() {
        float w = aSeed.w * 6.2831;
        float fast = ${speed.toFixed(2)} * ( 0.7 + 0.6 * fract( aSeed.w * 5.0 ) );
        vec3 p = aSeed.xyz * BOX + vec3( 0.35, -1.0, 0.12 ) * fast * uTime;
        p += vec3( sin( uTime * 1.1 + w ), 0.25 * sin( uTime * 2.2 + w ), cos( uTime * 0.8 + w * 1.7 ) ) * 0.28;
        vec3 o = cameraPosition - vec3( 4.5, 2.4, 18.0 );
        p = o + mod( p - o, BOX );
        // Chacun tourne sur lui-même autour de deux axes.
        float a = uTime * ( 1.0 + 1.6 * aSeed.x ) + w, b = uTime * ( 0.7 + aSeed.y ) + w * 2.0;
        vec3 x = vec3( cos( a ), 0.0, sin( a ) );
        vec3 y = vec3( -sin( a ) * sin( b ), cos( b ), cos( a ) * sin( b ) );
        float d = distance( p, cameraPosition );
        p += ( x * position.x + y * position.y ) * ${size.toFixed(4)} * ( 0.7 + 0.6 * aSeed.z );
        float axis = 5.0 * sin( -p.z / 24.0 );
        vA = smoothstep( 0.8, 1.8, d ) * smoothstep( 18.0, 13.0, d ) * max( step( abs( p.x - axis ), 3.4 ), inCourt( p ) ) * step( 0.0, p.y ) * step( fract( aSeed.w * 13.0 ), uAmount );
        vL = 0.55 + 0.45 * abs( cross( x, y ).y );
        vQ = position.xy; vZ = p.z; vK = fract( aSeed.w * 7.0 );
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vA, vZ, vK, vL; uniform vec3 uA, uB;
      ${PULSE_GLSL}
      ${PETAL}
      void main() {
        float a = vA * petal( vQ );
        if ( a < 0.02 ) discard;
        vec3 l = mix( vec3( 0.75, 0.7, 0.95 ), vec3( 1.2, 0.86, 0.62 ), 0.5 + 0.5 * sin( vZ * 0.8 ) );
        gl_FragColor = vec4( mix( uA, uB, vK ) * l * vL * ( 0.8 + 0.25 * vQ.y ) * dawn( vZ ), a );
        ${OUT}`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 4;
  o.layers.set(DETAIL_LAYER);
  return o;
}

/** Pétales tombés, plus nombreux le long des trottoirs. */
export function fallen(count: number, tints: [THREE.Color, THREE.Color], size: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at: number[] = [];
  for (let i = 0; i < count; i++) {
    // Par plaques, là où le vent les a poussés.
    const patch = Math.floor(draw(i, 1) * 90);
    const s = -9 + draw(patch, 2) * 116 + (draw(i, 3) + draw(i, 4) - 1) * 2.6;
    const side = draw(patch, 5) < 0.5 ? -1 : 1;
    const u = side * (3.55 - 2.9 * draw(i, 6) ** 2.2);
    at.push(curveX(s) + u, -s, draw(i, 7) * 6.283, size * (0.7 + 0.6 * draw(i, 8)));
  }
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), uA: { value: tints[0] }, uB: { value: tints[1] } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aAt; varying vec2 vQ; varying float vZ, vK, vD;
      ${PULSE_GLSL}
      void main() {
        float c = cos( aAt.z ), s = sin( aAt.z );
        vec3 p = vec3( aAt.x, 0.0, aAt.y ) + vec3( c * position.x + s * position.z, 0.0, c * position.z - s * position.x ) * aAt.w;
        p.y = 0.014;
        vQ = position.xz; vZ = p.z; vK = fract( aAt.z * 5.0 ); vD = distance( p, cameraPosition );
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vZ, vK, vD; uniform vec3 uA, uB;
      ${PULSE_GLSL}
      ${VEIL}
      ${PETAL}
      void main() {
        float a = petal( vQ ) * 0.92;
        if ( a < 0.02 ) discard;
        vec3 l = mix( vec3( 0.5, 0.47, 0.66 ), vec3( 0.85, 0.62, 0.46 ), 0.5 + 0.5 * sin( vZ * 0.8 ) );
        gl_FragColor = vec4( mix( mix( uA, uB, vK ) * l * dawn( vZ ), ${HAZE}, veil( vD ) ), a );
        ${OUT}`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 1;
  o.layers.set(DETAIL_LAYER);
  return o;
}

/** Contour d'un cœur, haut d'environ 1, centré. */
export function heart(size = 1) {
  const s = new THREE.Shape();
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (i) s.lineTo((x / 30) * size, ((y + 2.5) / 30) * size);
    else s.moveTo((x / 30) * size, ((y + 2.5) / 30) * size);
  }
  return s;
}

/** Même objet posé à plusieurs endroits. */
export function copies(g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[]) {
  const o = new THREE.InstancedMesh(g, m, at.length);
  at.forEach((k, i) => o.setMatrixAt(i, k));
  o.frustumCulled = false;
  return o;
}
