import { panes } from "./street";

// Visite d'une boutique de projet ou d'une surprise de la rue : laquelle, et par où l'on y entre.

export const SHOPS = ["sivat", "onbo", "rinku"] as const;
export type ShopId = (typeof SHOPS)[number];
/** Surprises dont on s'approche sans quitter la rue, et leur arrêt de caméra (fractionnaire). */
export const NEARBY = { arcade: 2.5, chat: 0.72, ruelle: 4.7 };
/** Là où l'on peut s'arrêter : une boutique, la borne d'arcade, le chat ou la ruelle. */
export type PlaceId = ShopId | keyof typeof NEARBY;
export const isShop = (id: string): id is ShopId => (SHOPS as readonly string[]).includes(id);

/** Vitrine de chaque boutique (numéro de vitre dans street.json) et travée la plus proche du visiteur. */
const FRONT: Record<ShopId, { pane: number; side: 1 | -1 }> = {
  sivat: { pane: 4, side: -1 },
  onbo: { pane: 19, side: 1 },
  rinku: { pane: 7, side: -1 },
};

/** Point de la boutique : x le long de la vitrine (côté entrée positif), y la hauteur, d la profondeur derrière la vitre. */
export function inShop(id: ShopId, x: number, y: number, d: number): [number, number, number] {
  const { pane, side } = FRONT[id];
  const { center, right } = panes[pane];
  const [rx, , rz] = right;
  // La normale sortante de la vitre est (-rz, 0, rx).
  return [center[0] + rx * x * side + rz * d, y, center[2] + rz * x * side - rx * d];
}

const EVENT = "visitchange";
let current: PlaceId | null = null;

export const getVisit = () => current;
export const getServerVisit = () => null;
export function setVisit(id: PlaceId | null) {
  if (id === current) return;
  current = id;
  dispatchEvent(new Event(EVENT));
}
export function subscribeVisit(cb: () => void) {
  addEventListener(EVENT, cb);
  return () => removeEventListener(EVENT, cb);
}

/** Demande d'entrer : le défilement amène d'abord le visiteur devant la boutique. */
export const ENTER = "visitenter";
export const enter = (id: PlaceId) => dispatchEvent(new CustomEvent<PlaceId>(ENTER, { detail: id }));
