import { curveX, panels } from "./street";

// Les passants vivent vraiment dans la rue : chacun la descend, fait demi-tour à son bout et
// la remonte. Personne n'apparaît ni ne disparaît devant le visiteur ; on se croise.

/** Bouts de la promenade, en mètres : derrière le point de départ, et devant la dernière vitrine. */
const START = -17;
const FINISH = 102;
/** Distance gardée avec le visiteur, d'épaule à épaule. */
const ROOM = 1.2;

/** Chevalets posés dans la rue : on les contourne tous par le côté libre. */
const BOARDS = ["sivat", "onbo", "rinku", "about", "service:0", "parcours", "contact"].map((k) => {
  const [x, , z] = panels[k].center;
  return { s: -z, free: x > curveX(-z) ? -1 : 1 };
});
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const smoothstep = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (x: number, to: number, rate: number, dt: number) => to + (x - to) * Math.exp(-rate * dt);
const draw = (i: number, k: number) => {
  const h = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Côté libre de la rue à l'abscisse s, de -1 à 1, avec un passage en douceur entre deux chevalets. */
function freeSide(s: number) {
  let side: number = BOARDS[0].free;
  for (let i = 1; i < BOARDS.length; i++) {
    const middle = (BOARDS[i - 1].s + BOARDS[i].s) / 2;
    side += (BOARDS[i].free - BOARDS[i - 1].free) * smoothstep(s, middle - 4, middle + 4);
  }
  return side;
}

export type Stroller = {
  /** Position : le long de la rue, et en travers. */
  s: number;
  u: number;
  /** 1 : descend la rue comme le visiteur, -1 : la remonte. */
  dir: 1 | -1;
  /** Décalage par rapport au flot ; chaque sens a le sien, pour se croiser sans se heurter. */
  lane: number;
  /** Allure naturelle et vitesse du moment (m/s), longueur de deux pas (m), chemin parcouru (m). */
  pace: number;
  v: number;
  stride: number;
  walked: number;
  /** Orientation du corps par rapport à la rue : 0 la remonte, π la descend. */
  angle: number;
};

/** Milieu du flot des passants, du côté libre. */
const FLOW = 1.85;
const lanes = (dir: 1 | -1, i: number) => dir * (0.42 + 0.16 * draw(i, 2));

/** Passant numéro i, déjà en route quelque part dans la rue. */
export function stroller(i: number, stride: number): Stroller {
  const dir = i % 2 ? 1 : -1;
  const lane = lanes(dir, i);
  const s = START + 24 + ((i * 0.618) % 1) * (FINISH - START - 30);
  return { s, u: freeSide(s) * FLOW + lane, dir, lane, pace: stride * (0.98 + 0.12 * draw(i, 4)), v: stride, stride, walked: draw(i, 6) * stride, angle: dir > 0 ? Math.PI : 0 };
}

/** Fait avancer tout le monde de dt secondes. `me` et `mine` : place du visiteur, le long de la rue et en travers. */
export function stroll(people: Stroller[], dt: number, me: number, mine: number, indoors: boolean) {
  for (const [i, w] of people.entries()) {
    if (w.dir > 0 ? w.s > FINISH : w.s < START) {
      w.dir = w.dir > 0 ? -1 : 1;
      w.lane = lanes(w.dir, i);
    }
    const heading = w.dir > 0 ? Math.PI : 0;
    const turning = Math.abs(heading - w.angle) > 1.2;
    // On ralentit derrière plus lent que soi.
    const blocked = people.some((o) => o !== w && o.dir === w.dir && (o.s - w.s) * w.dir > 0 && Math.abs(o.s - w.s) < 1.6 && Math.abs(o.u - w.u) < 0.8);
    w.v = damp(w.v, turning ? 0.3 : blocked ? w.pace * 0.6 : w.pace, 3, dt);

    let goal = freeSide(w.s) * FLOW + w.lane;
    const close = 1 - smoothstep(Math.abs(w.s - me), 2, 8);
    if (close > 0 && !indoors) {
      // Le visiteur arrive : on passe du côté libre, ou de celui où l'on est déjà entre deux chevalets.
      const free = freeSide(me);
      const side = Math.abs(free) > 0.4 && Math.abs(w.s - me) > 2.2 ? Math.sign(free) : w.u >= mine ? 1 : -1;
      goal = mine + side * Math.max((goal - mine) * side, ROOM * close);
    }
    // Face à quelqu'un, chacun serre de son côté.
    const facing = people.find((o) => o.dir !== w.dir && (o.s - w.s) * w.dir > 0 && Math.abs(o.s - w.s) < 5 && Math.abs(o.u - w.u) < 0.9);
    if (facing) goal = facing.u + w.dir * 1.05;
    // Le visiteur file droit sur quelqu'un : un pas de côté plus vif.
    const hurry = !indoors && Math.abs(w.s - me) < 3 && Math.abs(w.u - mine) < 0.9;
    if (hurry) goal = mine + (w.u >= mine ? 1.2 : -1.2);
    const most = hurry ? 2.4 : 0.85;
    const du = clamp((clamp(goal, -2.75, 2.75) - w.u) * (hurry ? 4 : 1.4), -most, most);
    const ds = turning ? 0 : Math.sqrt(Math.max(w.v * w.v - du * du, 0.05));
    w.u += du * dt;
    w.s += ds * w.dir * dt;
    w.walked += Math.hypot(ds, du) * dt;
    // Le corps suit sa trajectoire, avec un léger retard.
    w.angle = damp(w.angle, heading - (turning ? 0 : Math.atan2(du, ds) * w.dir), 2.6, dt);
  }
}
