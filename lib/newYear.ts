// Le passage à la nouvelle année, à l'heure du visiteur.

/** L'année fêtée, et les secondes qui en séparent (0 une fois qu'elle est là). */
export function newYear(now = new Date()) {
  const y = now.getFullYear();
  if (now.getMonth() === 0 && now.getDate() === 1) return { year: y, left: 0 };
  return { year: y + 1, left: Math.max(0, Math.ceil((new Date(y + 1, 0, 1).getTime() - now.getTime()) / 1000)) };
}

/** Bouquet final : la première minute de l'année. */
export const isFinale = (now = new Date()) => now.getMonth() === 0 && now.getDate() === 1 && now.getHours() === 0 && now.getMinutes() === 0;

export function countdown(left: number) {
  if (left > 86400) return `${Math.ceil(left / 86400)} jours`;
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${two(left / 3600)}:${two((left / 60) % 60)}:${two(left % 60)}`;
}

type Burst = { x: number; z: number; distance: number; power: number };
const listeners = new Set<(b: Burst) => void>();
/** Prévient le son qu'une fusée vient d'éclater. */
export const burst = (b: Burst) => listeners.forEach((l) => l(b));
export function onBurst(l: (b: Burst) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
