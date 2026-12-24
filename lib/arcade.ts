// « Saute-flaques », le jeu de la borne : le chat du quartier remonte la rue sous la pluie.
// Un seul geste, sauter ; plus on appuie longtemps, plus on saute haut.

export const W = 320;
export const H = 240;
export const GROUND = 196;
const CAT_X = 52;
const CAT_W = 30;
const GRAVITY = 1250;
const JUMP = 335;
const KEY = "saute-flaques";

type Thing = { kind: "flaque" | "cone" | "poisson"; x: number; w: number; y: number };
export type Game = {
  phase: "attente" | "jeu" | "perdu";
  /** Distance en pixels, vitesse en pixels par seconde. */
  way: number;
  speed: number;
  /** Hauteur au-dessus du sol et vitesse verticale. */
  y: number;
  vy: number;
  held: boolean;
  fish: number;
  things: Thing[];
  /** Où poser le prochain obstacle. */
  next: number;
  /** Secondes passées dans la phase. */
  t: number;
  best: number;
};

const read = () => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};
export const newGame = (best = 0): Game => ({ phase: "attente", way: 0, speed: 118, y: 0, vy: 0, held: false, fish: 0, things: [], next: W + 60, t: 0, best });
export const score = (g: Game) => Math.floor(g.way / 24) + g.fish * 10;

export type Sound = "saut" | "poisson" | "perdu";

const start = (g: Game) => Object.assign(g, newGame(g.best), { phase: "jeu" });

/** Appui sur le bouton. */
export function press(g: Game): Sound | null {
  if (g.phase === "attente") {
    start(g);
    return null;
  }
  // Un instant de répit, pour ne pas relancer la partie avec le dernier saut.
  if (g.phase === "perdu") {
    if (g.t > 0.6) start(g);
    return null;
  }
  if (g.y > 0) return null;
  g.vy = JUMP;
  g.held = true;
  return "saut";
}
export const release = (g: Game) => void (g.held = false);

function spawn(g: Game, random: () => number) {
  while (g.next < g.way + W + 80) {
    const cone = g.way > 700 && random() < 0.4;
    const w = cone ? 14 : 26 + random() * Math.min(34, 12 + g.way / 160);
    g.things.push({ kind: cone ? "cone" : "flaque", x: g.next, w, y: 0 });
    if (random() < 0.45) g.things.push({ kind: "poisson", x: g.next + w / 2 - 9, w: 18, y: 58 + random() * 14 });
    // Toujours de quoi retomber et reprendre appui.
    g.next += w + g.speed * (0.95 + random() * 0.8);
  }
  g.things = g.things.filter((o) => o.x + o.w > g.way - 40);
}

/** Avance la partie ; renvoie le bruit à jouer, s'il y en a un. */
export function step(g: Game, dt: number, random: () => number = Math.random): Sound | null {
  g.t += dt;
  if (g.phase === "perdu") return null;
  if (g.phase === "attente") {
    // En attendant un joueur, la borne joue toute seule.
    const danger = g.things.find((o) => o.kind !== "poisson" && o.x + o.w > g.way + CAT_X);
    if (danger && g.y === 0 && danger.x - g.way - CAT_X - CAT_W < 12) {
      g.vy = JUMP;
      g.held = true;
    }
  } else g.speed = Math.min(255, 118 + g.way / 75);
  g.way += g.speed * dt;
  if (g.y > 0 || g.vy > 0) {
    g.vy -= GRAVITY * (g.held && g.vy > 0 ? 0.62 : 1) * dt;
    g.y += g.vy * dt;
    if (g.y <= 0) {
      g.y = g.vy = 0;
      g.held = false;
    }
  }
  spawn(g, random);
  const a = g.way + CAT_X;
  for (const o of g.things) {
    // Les bords pardonnent un peu.
    const over = a + CAT_W - 7 > o.x + 3 && a + 7 < o.x + o.w - 3;
    if (!over) continue;
    if (o.kind === "poisson") {
      if (Math.abs(g.y + 10 - o.y) < 24) {
        g.things = g.things.filter((q) => q !== o);
        g.fish++;
        return g.phase === "jeu" ? "poisson" : null;
      }
    } else if (g.y < (o.kind === "cone" ? 15 : 2)) {
      if (g.phase === "attente") continue;
      g.phase = "perdu";
      g.t = 0;
      if (score(g) > g.best) {
        g.best = score(g);
        try {
          localStorage.setItem(KEY, String(g.best));
        } catch {}
      }
      return "perdu";
    }
  }
  return null;
}

// --- Dessin ------------------------------------------------------------------

/** Le chat, un caractère par pixel double : deux foulées et le saut. */
const TOP = ["............#..#", "............####", "#..........##o##", "#..........#####", ".#..##########..", "..############.."];
const LEGS = [
  ["..###########...", "..##......##....", ".##........##...", "#............#.."],
  ["..###########...", "...##....##.....", "....##..##......", "................"],
  ["..###########...", ".##........###..", "##...........##.", "................"],
];

function cat(c: CanvasRenderingContext2D, x: number, y: number, pose: number, wet: boolean) {
  [...TOP, ...LEGS[pose]].forEach((row, j) =>
    [...row].forEach((p, i) => {
      if (p === ".") return;
      c.fillStyle = p === "o" ? (wet ? "#ff5a4a" : "#ffd23f") : j === 5 && i > 9 ? "#fff3df" : "#f08a3c";
      c.fillRect(x + i * 2, y + j * 2, 2, 2);
    }),
  );
}

const hash = (n: number) => {
  const h = Math.sin(n * 127.1) * 43758.5453;
  return h - Math.floor(h);
};

export function drawGame(c: CanvasRenderingContext2D, g: Game, fonts: { display: string; text: string }, time: number) {
  const px = Math.round;
  c.fillStyle = "#1a1338";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#3a1f55";
  c.fillRect(0, 96, W, 100);
  c.fillStyle = "#ffe9b8";
  c.beginPath();
  c.arc(250, 62, 20, 0, 7);
  c.fill();
  // Deux rangées d'immeubles, la plus lointaine glisse le moins vite.
  for (const [k, wide, tint, lit] of [[0.16, 54, "#2a1a4c", "#6a4a7c"], [0.42, 72, "#120c26", "#ffc56b"]] as const) {
    const off = g.way * k;
    for (let n = Math.floor(off / wide); n * wide < off + W; n++) {
      const x = px(n * wide - off);
      const h = 52 + hash(n + k * 99) * (k < 0.3 ? 88 : 56);
      c.fillStyle = tint;
      c.fillRect(x, GROUND - h, wide - 5, h);
      c.fillStyle = lit;
      for (let j = 0; j < h / 14 - 1; j++) for (let i = 0; i < 4; i++) if (hash(n * 31 + j * 7 + i + k) > 0.62) c.fillRect(x + 7 + i * 12, px(GROUND - h + 8 + j * 14), 5, 7);
      if (k > 0.3 && hash(n * 3) > 0.45) {
        c.fillStyle = ["#ff3d6e", "#3ddcff", "#7dff8a"][n % 3 < 0 ? 0 : n % 3];
        c.fillRect(x + wide - 14, px(GROUND - h + 16), 8, 34);
      }
    }
  }
  c.fillStyle = "#2c2740";
  c.fillRect(0, GROUND, W, H - GROUND);
  c.fillStyle = "#4a4266";
  c.fillRect(0, GROUND, W, 3);
  c.fillStyle = "#6d6488";
  for (let x = -(px(g.way) % 64); x < W; x += 64) c.fillRect(x, GROUND + 24, 30, 4);

  for (const o of g.things) {
    const x = px(o.x - g.way);
    if (o.kind === "flaque") {
      c.fillStyle = "#3ddcff";
      c.fillRect(x, GROUND + 1, px(o.w), 6);
      c.fillRect(x + 4, GROUND + 7, px(o.w) - 8, 3);
      c.fillStyle = "#d9f8ff";
      c.fillRect(x + 6, GROUND + 2, px(o.w / 3), 2);
    } else if (o.kind === "cone") {
      c.fillStyle = "#ff7a2e";
      c.fillRect(x - 1, GROUND - 3, 16, 4);
      for (let i = 0; i < 9; i++) {
        c.fillStyle = i > 2 && i < 6 ? "#fff3df" : "#ff7a2e";
        c.fillRect(px(x + 2 + i * 0.6), GROUND - 5 - i * 2, px(10 - i * 1.1), 2);
      }
    } else {
      const y = GROUND - o.y - 10 + px(Math.sin(time * 4 + o.x) * 2);
      c.fillStyle = "#ffd23f";
      c.fillRect(x + 4, y, 12, 8);
      c.fillRect(x + 2, y + 2, 16, 4);
      c.fillRect(x - 2, y, 4, 2);
      c.fillRect(x - 2, y + 6, 4, 2);
      c.fillStyle = "#1a1338";
      c.fillRect(x + 13, y + 2, 2, 2);
    }
  }
  const pose = g.y > 0 ? 2 : g.phase === "perdu" ? 1 : Math.floor(g.way / 16) % 2;
  cat(c, CAT_X, px(GROUND - g.y - 19), pose, g.phase === "perdu");
  if (g.phase === "perdu") {
    c.fillStyle = "#3ddcff";
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI;
      const r = 14 + Math.min(g.t, 0.45) * 70;
      c.fillRect(px(CAT_X + 16 + Math.cos(a) * r), px(GROUND - 4 - Math.sin(a) * r + 160 * Math.min(g.t, 0.45) ** 2), 4, 4);
    }
  }

  c.textBaseline = "alphabetic";
  c.fillStyle = "#fff3df";
  c.textAlign = "left";
  c.font = `400 20px ${fonts.display}`;
  if (g.phase !== "attente") c.fillText(String(score(g)), 14, 30);
  c.font = `700 14px ${fonts.text}`;
  c.textAlign = "right";
  if (g.best) c.fillText(`Record ${g.best}`, W - 14, 28);
  c.textAlign = "center";
  const line = (text: string, y: number, size: number, tint: string) => {
    c.font = `400 ${size}px ${fonts.display}`;
    c.lineWidth = 6;
    c.lineJoin = "round";
    c.strokeStyle = "#1a1338";
    c.strokeText(text, W / 2, y, W - 24);
    c.fillStyle = tint;
    c.fillText(text, W / 2, y, W - 24);
  };
  if (g.phase === "attente") {
    line("Saute-flaques", 84, 34, "#ff5a4a");
    if (time % 1.2 < 0.8) line("Appuyez pour jouer", 122, 17, "#fff3df");
  } else if (g.phase === "perdu") {
    line("Plouf !", 84, 40, "#3ddcff");
    line(score(g) >= g.best && g.best ? `Nouveau record : ${g.best}` : `Score : ${score(g)}`, 116, 18, "#ffd23f");
    if (g.t > 0.6 && time % 1.2 < 0.8) line("Encore une partie ?", 148, 15, "#fff3df");
  }
}

// --- La partie en cours, partagée entre la borne et les commandes ---------------
export const machine = { game: newGame() };
export const wakeMachine = () => void (machine.game = newGame(read()));
