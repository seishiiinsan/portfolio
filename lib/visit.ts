import { panes } from "./street";

// Visite d'une boutique de projet : laquelle, et par où l'on y entre.

export const SHOPS = ["sivat", "onbo", "rinku"] as const;
export type ShopId = (typeof SHOPS)[number];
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
let current: ShopId | null = null;

export const getVisit = () => current;
export const getServerVisit = () => null;
export function setVisit(id: ShopId | null) {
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
export const enter = (id: ShopId) => dispatchEvent(new CustomEvent<ShopId>(ENTER, { detail: id }));
