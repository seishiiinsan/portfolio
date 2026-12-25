import { curveSlope, curveX } from "./street";

// La ruelle cachée derrière un rideau de fer, côté droit de la rue.
// Repère partagé avec scripts/world/alley.py : x le long de la façade (vers l'entrée de la rue), y la profondeur, h la hauteur.

export const ALLEY = {
  /** Abscisse du milieu de l'immeuble traversé, et demi-largeur de la rue. */
  s: 73.4, half: 3.9,
  /** Percée dans le rideau de fer. */
  x0: 0.12, x1: 2.2, top: 2.5,
  /** Fin du passage couvert et mur du fond de la cour. */
  court: 9, back: 16.2,
  /** Portique où pendent les plaques. */
  rack: { x: -1, y: 13.75, turn: 0.4 },
};
export const MIDDLE = (ALLEY.x0 + ALLEY.x1) / 2;
const n = Math.hypot(1, curveSlope(ALLEY.s));
const [c, k] = [1 / n, -curveSlope(ALLEY.s) / n];
const [ox, oz] = [curveX(ALLEY.s), -ALLEY.s];

/** Point de la ruelle dans le repère de la rue. */
export const inAlley = (x: number, y: number, h: number): [number, number, number] => [ox + c * (ALLEY.half + y) + k * x, h, oz - k * (ALLEY.half + y) + c * x];
/** Angle qui tourne vers la rue un objet posé face à l'avant de la ruelle. */
export const ALLEY_YAW = Math.atan2(-c, k);

const f = (v: number) => v.toFixed(5);
/** Place d'un point du monde dans la ruelle : x le long de la façade, y la profondeur. */
export const ALLEY_GLSL = /* glsl */ `
vec2 alley( vec3 p ) {
  vec2 d = vec2( p.x - ${f(ox)}, ${f(oz)} - p.z );
  return vec2( ${f(k)} * d.x - ${f(c)} * d.y, ${f(c)} * d.x + ${f(k)} * d.y - ${f(ALLEY.half)} );
}
/** 1 à ciel ouvert dans la cour du sanctuaire. */
float inCourt( vec3 p ) { vec2 a = alley( p ); return step( ${f(ALLEY.court + 0.3)}, a.y ) * step( a.y, ${f(ALLEY.back)} ) * step( abs( a.x ), 3.2 ); }`;
