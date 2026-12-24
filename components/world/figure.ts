import { pulse } from "./pulse";

// Ce que partagent les habitants de la rue : lumière, brume et sortie des shaders.

export const FOG_GLSL = /* glsl */ `
const vec3 HAZE = vec3( 0.0685, 0.0545, 0.1329 );
float veil( float dist ) { float f = 0.0085 * dist; return 1.0 - exp( -f * f ); }`;
export const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const uniforms = () => ({ uTime: pulse.time, uWake: pulse.wake, uFlash: pulse.flash });
/** Tirage reproductible : la rue est la même à chaque visite. */
export const draw = (i: number, k = 0) => {
  const h = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Lumière de la rue sur un corps : douce du ciel, chaude des vitrines de part et d'autre, reflet du sol. */
export const FIGURE_LIGHT = /* glsl */ `
vec3 street( vec3 n, vec3 v, float x ) {
  float side = n.x * -sign( x );
  vec3 l = vec3( 0.2, 0.19, 0.31 ) * ( 0.65 + 0.35 * n.y );
  l += vec3( 1.25, 0.8, 0.5 ) * pow( max( 0.5 - 0.5 * side, 0.0 ), 2.2 ) * 0.9;
  l += vec3( 0.5, 0.42, 0.55 ) * pow( max( 0.5 + 0.5 * side, 0.0 ), 2.0 ) * 0.8;
  l += uFlash * ( 0.6 + 0.4 * n.y );
  return l;
}`;
