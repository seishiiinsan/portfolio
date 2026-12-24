// État partagé entre le DOM (chapitres) et la scène 3D.
// Chaque chapitre correspond à un arrêt de la caméra dans l'univers 3D.

export const CHAPTERS = [
  "hero",
  "sivat",
  "onbo",
  "rinku",
  "about",
  "services",
  "parcours",
  "contact",
] as const;

export type ChapterId = (typeof CHAPTERS)[number];

/** État de défilement partagé, muté hors React pour ne pas re-render. */
export const world = {
  /** Index fractionnaire de chapitre visé (0 → CHAPTERS.length - 1). */
  target: 0,
  /** Index lissé, utilisé par la caméra. */
  current: 0,
  /** Vrai quand l'utilisateur préfère moins d'animation. */
  reduced: false,
};
