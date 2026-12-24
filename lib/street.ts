import layout from "./street.json";
import { CHAPTERS, type ChapterId } from "./world";

// Géométrie de la rue côté navigateur. Doit rester alignée sur scripts/world/street.py :
// même courbe, mêmes arrêts. Repère : la marche se fait vers -Z.

export type Panel = { center: number[]; right: number[]; normal: number[]; w: number; h: number };
export const panels = layout.panels as Record<string, Panel>;
/** Vitres des boutiques et point de vue depuis lequel leur reflet a été calculé. */
export const panes = layout.panes as { center: number[]; right: number[]; w: number; h: number }[];
export const probe = { ...layout.probe, across: layout.across };
export const BAKED_RANGE = layout.range;

export const curveX = (s: number) => 5 * Math.sin(s / 24);
/** Pente latérale de la rue à l'abscisse s. */
export const curveSlope = (s: number) => (5 / 24) * Math.cos(s / 24);

/** Panneau que la caméra cadre à chaque arrêt. */
const FOCUS: Record<ChapterId, string[]> = {
  hero: ["hero"],
  sivat: ["sivat"],
  onbo: ["onbo"],
  rinku: ["rinku"],
  about: ["about"],
  services: ["service:0", "service:1", "service:2", "service:3"],
  parcours: ["parcours"],
  contact: ["contact"],
};

/** Décalage latéral de la caméra : à l'opposé du panneau. */
const SIDE: Record<ChapterId, number> = {
  hero: 0, sivat: 0.35, onbo: -0.35, rinku: 0.35, about: -0.35, services: 0.3, parcours: -0.2, contact: -1.1,
};

/** Place du panneau dans l'image : > 0 le décale vers son côté de la rue. */
const OFFSET: Record<ChapterId, number> = {
  hero: 0, sivat: 0.2, onbo: 0.2, rinku: 0.2, about: 0.18, services: 0.16, parcours: 0.1, contact: 0.26,
};

export type Stop = { s: number; u: number; target: [number, number, number]; offset: number };

/** Recule chaque arrêt juste assez pour que son panneau tienne dans l'image. */
export function computeStops(vfov: number, aspect: number): Stop[] {
  const tv = Math.tan((vfov * Math.PI) / 360);
  const th = tv * aspect;
  return CHAPTERS.map((id) => {
    const list = FOCUS[id].map((k) => panels[k]);
    const x = list.reduce((a, p) => a + p.center[0], 0) / list.length;
    const z = list.reduce((a, p) => a + p.center[2], 0) / list.length;
    const top = Math.max(...list.map((p) => p.center[1] + p.h / 2));
    const bottom = Math.min(...list.map((p) => p.center[1] - p.h / 2));
    const w = Math.max(...list.map((p) => p.w));
    const wide = aspect > 1;
    const dist = Math.max(w / 2 / (wide ? 0.54 : 0.88) / th, (top - bottom) / 2 / 0.74 / tv);
    const s = -z - (id === "hero" ? Math.min(Math.max(dist, 9.5), 15) : dist);
    return {
      s,
      u: SIDE[id],
      target: [x, (top + bottom) / 2, z],
      offset: wide ? OFFSET[id] : 0,
    };
  });
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
