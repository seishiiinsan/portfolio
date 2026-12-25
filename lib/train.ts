import { curveSlope, curveX } from "./street";

// Le métro aérien : sa ligne franchit la rue au-dessus d'une maison basse, et entre en face
// dans un immeuble. Ce fichier tient l'horaire ; le décor, la lumière et le son le suivent.

/** Où la ligne coupe la rue, et hauteur du rail. */
export const LINE = { s: 67.15, rail: 11.95, half: 1.95 };
const n = Math.hypot(1, curveSlope(LINE.s));
/** Point de la rue sous la ligne, sens de la ligne (vers la droite du visiteur) et sens de la rue. */
export const CROSS = { x: curveX(LINE.s), z: -LINE.s, rx: 1 / n, rz: curveSlope(LINE.s) / n };

export const CARS = 4;
export const CAR = 17.6;
const LENGTH = CARS * CAR;
const SPEED = 15.5;
/** La rame arrive de loin à droite et finit dans l'immeuble de gauche. */
const FROM = 78;
const TO = -8 - LENGTH;

export const train = {
  /** Abscisse de l'avant de la rame sur sa ligne, 0 au milieu de la rue. */
  head: FROM,
  running: false,
  /** Entre 0 et 1 : à quel point la rame occupe le dessus de la rue. */
  over: 0,
  speed: SPEED,
};
/** Secondes avant la prochaine rame. */
let wait = 6;
let seen = false;

const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Fait vivre la ligne. `me` : abscisse du visiteur ; `busy` : il est occupé ailleurs que dans la rue. */
export function runLine(dt: number, me: number, busy: boolean) {
  if (!train.running) {
    wait -= dt;
    // La première attend que le visiteur ait passé le portique : il a alors le pont sous les yeux.
    const ready = seen ? wait <= 0 : wait <= 0 && me > 3;
    if (!ready || busy) return;
    train.running = seen = true;
    train.head = FROM;
  }
  train.head -= SPEED * dt;
  train.over = ramp(16, -2, train.head) * (1 - ramp(4, -14, train.head + LENGTH));
  if (train.head < TO) {
    train.running = false;
    train.over = 0;
    wait = 42 + 22 * Math.random();
  }
}

/** Point de la rame le plus proche du milieu de la rue, dans le repère du monde. */
export function nearestCar() {
  const at = Math.max(train.head, Math.min(0, train.head + LENGTH));
  return { x: CROSS.x + CROSS.rx * at, y: LINE.rail + 0.5, z: CROSS.z + CROSS.rz * at };
}
/** Ce que ressent le sol à l'abscisse `me`. */
export const tremor = (me: number) => train.over / (1 + ((me - LINE.s) / 20) ** 2);
