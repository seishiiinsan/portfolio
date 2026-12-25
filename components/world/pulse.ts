import * as THREE from "three";
import { CROSS, LINE } from "@/lib/train";

// Ce qui bat dans toute la rue : le temps, et l'allumage à l'arrivée.
// Les matériaux partagent ces mêmes objets, mis à jour une seule fois par image.

/** Valeur de `wake` à partir de laquelle tout est allumé. */
export const AWAKE = 6;

export const pulse = {
  time: { value: 0 },
  /** Secondes écoulées depuis le début de l'allumage. */
  wake: { value: AWAKE },
  /** 0 fige rideaux et lanternes. */
  sway: { value: 1 },
  /** 1 quand la rue est enneigée. */
  snow: { value: 0 },
  /** Clarté du ciel : 1 à l'heure bleue, moins en pleine nuit. */
  sky: { value: 1 },
  /** Lueur du ciel quand un feu d'artifice éclate. */
  flash: { value: new THREE.Color(0, 0, 0) },
  /** Abscisse z du visiteur : les enseignes montent quand il approche. */
  me: { value: 0 },
  /** Métro : place de l'avant de la rame, et part de la rame au-dessus de la rue. */
  train: { value: new THREE.Vector2(0, 0) },
  /** Derniers pas dans l'eau : x, z, instant, force. */
  steps: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0)) },
  /** Frisson des flaques au passage du métro. */
  shiver: { value: 0 },
};

/** Lumière de l'heure qu'il est chez le visiteur, tenue à jour par Hour.tsx (voir lib/hour.ts). */
export const hour = {
  uVault: { value: new THREE.Color(0, 0, 0) },
  uLow: { value: new THREE.Color(0, 0, 0) },
  uHigh: { value: new THREE.Color(0, 0, 0) },
  uLamps: { value: new THREE.Color(1, 1, 1) },
  /** Éclat des enseignes, des fenêtres, des réverbères. */
  uGlow: { value: new THREE.Vector3(1, 1, 1) },
  uHaze: { value: new THREE.Color(0.0685, 0.0545, 0.1329) },
  uBoost: { value: 1 },
  /** 1 quand la rue est trempée, 0 quand elle est sèche. */
  uWet: { value: 1 },
};

const turn = [0, 0];
/** Un pied se pose : l'onde part de là. Visiteur et passants ont chacun leur moitié de la réserve. */
export function splash(x: number, z: number, power: number, other = false) {
  const k = Number(other);
  pulse.steps.value[k * 4 + (turn[k]++ % 4)].set(x, z, pulse.time.value, power);
}

const f = (v: number) => v.toFixed(4);
/** Lueur des fenêtres du métro sur la rue : des carrés de lumière qui filent, plus vifs près de la ligne. */
export const TRAIN_GLSL = /* glsl */ `
uniform vec2 uTrain;
vec3 trainLight( vec3 p, vec3 n ) {
  if ( uTrain.y <= 0.0 ) return vec3( 0.0 );
  vec3 d = p - vec3( ${f(CROSS.x)}, ${f(LINE.rail + 1.9)}, ${f(CROSS.z)} );
  vec2 q = vec2( dot( d.xz, vec2( ${f(CROSS.rx)}, ${f(CROSS.rz)} ) ), dot( d.xz, vec2( ${f(-CROSS.rz)}, ${f(CROSS.rx)} ) ) );
  // Sous le tablier, l'ombre ; puis la lumière descend de biais.
  float away = length( vec2( q.y, d.y ) );
  float open_ = smoothstep( 1.6, 4.5, abs( q.y ) );
  float slide = q.x - uTrain.x + abs( q.y ) * 0.12;
  float pane = 0.35 + 0.65 * smoothstep( -0.35, 0.35, sin( slide * 2.4 ) ) * smoothstep( 0.02, 0.1, abs( fract( slide / 17.6 ) - 0.5 ) );
  float facing = 0.5 + 0.5 * max( dot( n, normalize( vec3( 0.0, -d.y, 0.0 ) - vec3( ${f(-CROSS.rz)}, 0.0, ${f(CROSS.rx)} ) * q.y ) ), 0.0 );
  return vec3( 1.0, 0.9, 0.72 ) * uTrain.y / ( uBoost * uBoost * uBoost ) * open_ * pane * facing * 22.0 / ( 5.0 + away ) * smoothstep( 34.0, 12.0, away );
}`;

/** Instant où l'allumage atteint l'abscisse z : la lumière part du visiteur et court vers le fond. */
const DELAY = "clamp( ( 11.0 - z ) / 42.0, 0.0, 2.9 )";

export const PULSE_GLSL = /* glsl */ `
uniform float uTime, uWake, uBoost;
uniform vec3 uFlash;
uniform float uMe;
/** Une enseigne s'avive quand le visiteur arrive à sa hauteur. */
float greet( float z ) { float d = ( uMe - 4.5 - z ) / 6.5; return 0.88 + 0.62 * exp( -d * d ); }
float wakeAt( float z ) { return ${DELAY}; }
/** Part de lumière ambiante déjà revenue à l'abscisse z. */
float rise( float z ) { return mix( 0.13, 1.0, smoothstep( 0.0, 1.3, uWake - wakeAt( z ) ) ); }
/** La même, plus forte en plein jour, pour les objets éclairés sans calcul. */
float dawn( float z ) { return rise( z ) * uBoost; }
/** Une rue étroite reçoit peu de jour : comme l'œil, on relève l'ombre sans brûler le haut des façades. */
vec3 lift( vec3 d ) { return d * 5.5 / ( 1.0 + 2.0 * d ); }
/** Puissance d'une lampe : seat.x = son abscisse, seat.y = son tirage au sort. */
float power( vec2 seat ) {
  float k = uWake - wakeAt( seat.x ) - seat.y * 0.9;
  float on = step( 0.0, k ) * ( k < 0.34 ? step( 0.14, k ) * 0.75 + step( k, 0.06 ) * 0.5 : 1.0 );
  // Quelques tubes fatigués baissent un instant, sans jamais clignoter vite.
  float r = fract( seat.y * 37.0 );
  if ( r > 0.9 ) {
    float t = mod( uTime + r * 90.0, 6.0 + 50.0 * ( r - 0.9 ) );
    on *= 1.0 - 0.55 * smoothstep( 0.0, 0.03, t ) * smoothstep( 0.13, 0.09, t ) - 0.4 * smoothstep( 0.6, 0.64, t ) * smoothstep( 0.95, 0.8, t );
  }
  return mix( 0.035, 1.0, on );
}`;

/** Même loi que power(), pour les objets réglés depuis JavaScript. */
export function powerAt(z: number, seed: number) {
  const k = pulse.wake.value - Math.min(Math.max((11 - z) / 42, 0), 2.9) - seed * 0.9;
  const on = k < 0 ? 0 : k < 0.06 ? 0.5 : k < 0.14 ? 0 : k < 0.34 ? 0.75 : 1;
  return (0.035 + 0.965 * on) * hour.uGlow.value.x;
}

/** Même loi que greet(), pour les objets réglés depuis JavaScript. */
export const greetAt = (z: number) => 0.88 + 0.62 * Math.exp(-(((pulse.me.value - 4.5 - z) / 6.5) ** 2));

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

/** Branche les valeurs partagées sur un matériau de three. */
export function feed(s: Pick<Shader, "uniforms">) {
  s.uniforms.uTime = pulse.time;
  s.uniforms.uWake = pulse.wake;
  s.uniforms.uSway = pulse.sway;
  s.uniforms.uSnow = pulse.snow;
  s.uniforms.uFlash = pulse.flash;
  s.uniforms.uMe = pulse.me;
  s.uniforms.uTrain = pulse.train;
  Object.assign(s.uniforms, hour);
}

/**
 * Remplace la projection de three pour pousser les sommets dans le repère du monde :
 * les positions compressées du GLB n'ont pas d'unité exploitable.
 */
export const swayProject = (move: string) => /* glsl */ `
vec4 street = modelMatrix * vec4( transformed, 1.0 );
{ ${move} }
vec4 mvPosition = viewMatrix * street;
gl_Position = projectionMatrix * mvPosition;`;

/** Bruit doux, pour des bords de neige irréguliers. */
export const SNOW_GLSL = /* glsl */ `
uniform float uSnow;
float snowHash( vec2 p ) { return fract( sin( dot( p, vec2( 41.3, 289.1 ) ) ) * 43758.5453 ); }
float snowNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( snowHash( i ), snowHash( i + vec2( 1, 0 ) ), f.x ), mix( snowHash( i + vec2( 0, 1 ) ), snowHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}`;

/** Petite brise irrégulière, déphasée d'un objet à l'autre. */
export const BREEZE = /* glsl */ `
uniform float uSway;
float breeze( float phase ) { return uSway * ( sin( uTime * 1.35 + phase ) * 0.6 + sin( uTime * 2.3 + phase * 1.7 ) * 0.25 + sin( uTime * 0.43 + phase * 0.3 ) * 0.5 ); }`;

/**
 * Donne à chaque lampe (chaque îlot de triangles) sa place dans l'allumage :
 * tout un secteur partage un seul maillage, il faut donc retrouver les objets.
 */
export function seatLamps(mesh: THREE.Mesh) {
  const g = mesh.geometry;
  if (g.getAttribute("aSeat")) return;
  mesh.updateWorldMatrix(true, false);
  const pos = g.getAttribute("position");
  const n = pos.count;
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const v = new THREE.Vector3();
  const z = new Float32Array(n);
  const corner = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    z[i] = v.z;
    const key = `${Math.round(v.x * 200)},${Math.round(v.y * 200)},${Math.round(v.z * 200)}`;
    const j = corner.get(key);
    if (j === undefined) corner.set(key, i);
    else parent[find(i)] = find(j);
  }
  const index = g.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = find(index.getX(i));
    parent[find(index.getX(i + 1))] = a;
    parent[find(index.getX(i + 2))] = a;
  }
  const seat = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const h = Math.sin(z[r] * 91.7 + r * 0.37) * 43758.5453;
    seat[i * 2] = z[r];
    seat[i * 2 + 1] = h - Math.floor(h);
  }
  g.setAttribute("aSeat", new THREE.BufferAttribute(seat, 2));
}
