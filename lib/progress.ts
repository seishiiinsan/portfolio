// Avancement du chargement de la rue, de 0 à 1.
// Il ne recule jamais : chaque étape ne retient que sa meilleure valeur.

const WEIGHT = { code: 0.05, street: 0.7, rest: 0.1, warm: 0.15 };
type Step = keyof typeof WEIGHT;

const done: Record<Step, number> = { code: 0, street: 0, rest: 0, warm: 0 };

export function report(step: Step, value: number) {
  done[step] = Math.max(done[step], Math.min(value, 1));
}

export function resetProgress() {
  for (const k in done) done[k as Step] = 0;
}

export const getProgress = () => (Object.keys(WEIGHT) as Step[]).reduce((sum, k) => sum + WEIGHT[k] * done[k], 0);
