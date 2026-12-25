// Les surprises de la rue : ce qu'on y touche répond, par un mot et, si le son est allumé, par un bruit.

export type Noise = "ronron" | "distributeur" | "saut" | "poisson" | "perdu" | "oeuf" | "pas";
type Cue = { noise: Noise; at?: { x: number; z: number } };

const listeners = new Set<(c: Cue) => void>();
/** Demande un bruit, à un endroit de la rue ou, sans endroit, tout près. */
export const cue = (noise: Noise, at?: Cue["at"]) => listeners.forEach((l) => l({ noise, at }));
export function onCue(l: (c: Cue) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Durée d'un ronron, en secondes. */
export const PURR = 4.5;
const PURRS = ["Rrrron, rrrron…", "Il ferme les yeux", "Encore, encore", "Vous avez un nouvel ami"];
let strokes = 0;
let since = -Infinity;
/** Une caresse au chat ; tant qu'elle dure, le ronron continue sans se répéter. */
export function caress() {
  const now = performance.now();
  if (now - since < PURR * 700) return;
  since = now;
  cue("ronron");
  say(PURRS[strokes++ % PURRS.length]);
}

const EVENT = "streetword";
/** Affiche un mot en bas de l'écran, lu aussi par les lecteurs d'écran. */
export const say = (text: string) => dispatchEvent(new CustomEvent<string>(EVENT, { detail: text }));
export function onSay(l: (text: string) => void) {
  const f = (e: Event) => l((e as CustomEvent<string>).detail);
  addEventListener(EVENT, f);
  return () => removeEventListener(EVENT, f);
}
