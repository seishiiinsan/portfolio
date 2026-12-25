import { onCue, type Noise } from "./surprise";
import { curveX, panes } from "./street";
import { onBurst } from "./newYear";
import { getSeason, type SeasonId } from "./season";
import { world } from "./world";

// L'ambiance sonore est entièrement synthétisée : rien à télécharger.
// Elle ne démarre qu'à la demande et suit la position du visiteur dans la rue.

const RATE = 22050;

/** Bruit blanc reproductible. */
function noise(length: number, seed: number) {
  const out = new Float32Array(length);
  let a = seed;
  for (let i = 0; i < length; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) | 0;
    out[i] = a / 2147483648;
  }
  return out;
}

/** Raccorde la fin au début, pour une boucle sans clic. */
function seamless(x: Float32Array, fade: number) {
  const n = x.length - fade;
  const out = x.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = x[i] * Math.sqrt(t) + x[n + i] * Math.sqrt(1 - t);
  }
  return out;
}

function buffer(ctx: BaseAudioContext, channels: Float32Array[], rate = RATE) {
  const b = ctx.createBuffer(channels.length, channels[0].length, rate);
  channels.forEach((c, i) => b.getChannelData(i).set(c));
  return b;
}

/** Averse légère : un souffle, et des milliers d'impacts minuscules. */
function rain(ctx: BaseAudioContext) {
  const make = (seed: number) => {
    const n = RATE * 7;
    const w = noise(n, seed);
    const r = noise(n, seed + 99);
    const x = new Float32Array(n);
    let low = 0;
    let env = 0;
    for (let i = 0; i < n; i++) {
      low += 0.35 * (w[i] - low);
      if (r[i] > 0.9965) env = Math.max(env, 0.25 + 0.75 * Math.abs(w[(i * 7) % n]) ** 3);
      env *= 0.985;
      x[i] = (w[i] - low) * 0.1 + w[i] * env * 0.34;
    }
    return seamless(x, RATE);
  };
  return buffer(ctx, [make(11), make(47)]);
}

/** Rumeur de la ville : trafic lointain, très grave, qui enfle et retombe. */
function city(ctx: BaseAudioContext) {
  const make = (seed: number) => {
    const n = RATE * 21;
    const w = noise(n, seed);
    const x = new Float32Array(n);
    let a = 0;
    let b = 0;
    let c = 0;
    for (let i = 0; i < n; i++) {
      a += 0.02 * (w[i] - a);
      b += 0.05 * (a - b);
      c += 0.09 * (w[i] - c);
      const t = i / RATE;
      const swell = 0.6 + 0.4 * Math.sin((t * 2 * Math.PI) / 20 + seed);
      const car = Math.exp(-(((t - 7 - (seed % 3)) / 1.8) ** 2)) + 0.7 * Math.exp(-(((t - 15) / 2.4) ** 2));
      x[i] = b * 9 * swell + (c - a) * 0.22 * car;
    }
    return seamless(x, RATE);
  };
  return buffer(ctx, [make(5), make(23)]);
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Instruments simples ; le mur de la boutique étouffera le reste. */
type Note = { at: number; midi: number; long: number; gain: number; voice: "pluck" | "keys" | "bass" | "brush" | "pad" };

function perform(notes: Note[], seconds: number) {
  const n = Math.round(seconds * RATE);
  const x = new Float32Array(n);
  const hiss = noise(RATE, 77);
  for (const { at, midi, long, gain, voice } of notes) {
    const f = hz(midi);
    const start = Math.round(at * RATE);
    const len = Math.round((long + 0.6) * RATE);
    // Corde pincée (Karplus-Strong).
    const line = new Float32Array(Math.max(2, Math.round(RATE / f)));
    if (voice === "pluck") for (let i = 0; i < line.length; i++) line[i] = hiss[(i * 3 + start) % RATE];
    let k = 0;
    for (let i = 0; i < len; i++) {
      const t = i / RATE;
      const end = Math.min(1, Math.max(0, (long + 0.6 - t) / 0.5));
      let y = 0;
      if (voice === "pluck") {
        const next = (k + 1) % line.length;
        y = line[k];
        line[k] = 0.5 * (line[k] + line[next]) * 0.9965;
        k = next;
      } else if (voice === "keys") {
        // Piano électrique : modulation de fréquence qui s'éteint vite.
        y = Math.sin(2 * Math.PI * f * t + 1.1 * Math.exp(-t * 5) * Math.sin(2 * Math.PI * f * 2 * t)) * Math.exp(-t * 1.5) * Math.min(1, t * 200) * (1 + 0.12 * Math.sin(t * 30));
      } else if (voice === "bass") {
        y = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t)) * Math.exp(-t * 2.4) * Math.min(1, t * 120);
      } else if (voice === "pad") {
        y = (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.004 * t) + 0.2 * Math.sin(4 * Math.PI * f * t)) * Math.min(1, t * 1.4);
      } else {
        y = hiss[i % RATE] * Math.exp(-t * 26);
      }
      // Ce qui dépasse la fin revient au début : la boucle reste continue.
      x[(start + i) % n] += y * gain * end;
    }
  }
  return x;
}

/** Trois ambiances de boutique, chacune en boucle. */
const TUNES = {
  /** Izakaya : cordes pincées sur une gamme pentatonique japonaise. */
  izakaya() {
    const beat = 0.42;
    const line = [74, 0, 77, 79, 81, 0, 79, 77, 74, 0, 72, 69, 67, 0, 69, 0, 74, 77, 79, 0, 84, 81, 79, 0, 81, 0, 79, 77, 74, 0, 69, 0];
    const notes: Note[] = [];
    line.forEach((m, i) => m && notes.push({ at: i * beat + (i % 2) * 0.03, midi: m - 5, long: 1.3, gain: 0.5, voice: "pluck" }));
    [50, 50, 48, 45, 50, 53, 48, 50].forEach((m, i) => notes.push({ at: i * 4 * beat, midi: m - 5, long: 1.4, gain: 0.5, voice: "bass" }, { at: (i * 4 + 2) * beat, midi: 60, long: 0.1, gain: 0.12, voice: "brush" }));
    return perform(notes, line.length * beat);
  },
  /** Café : accords de jazz au piano électrique, contrebasse et balais. */
  cafe() {
    const beat = 0.6;
    const chords = [[50, 65, 69, 72, 76], [55, 65, 69, 71, 76], [48, 64, 67, 71, 74], [45, 61, 67, 70, 76]];
    const notes: Note[] = [];
    chords.forEach(([root, ...tones], bar) => {
      const at = bar * 4 * beat;
      for (const [k, g] of [[0, 0.17], [1.66, 0.11], [3, 0.08]]) tones.forEach((m, i) => notes.push({ at: at + k * beat + i * 0.012, midi: m, long: 1.2, gain: g, voice: "keys" }));
      [0, 7, 10, 4].forEach((d, i) => notes.push({ at: at + i * beat, midi: root - 12 + d, long: 0.45, gain: 0.5, voice: "bass" }));
      for (let i = 0; i < 4; i++) {
        notes.push({ at: at + i * beat, midi: 60, long: 0.1, gain: i % 2 ? 0.2 : 0.09, voice: "brush" });
        if (i % 2) notes.push({ at: at + (i + 0.66) * beat, midi: 60, long: 0.05, gain: 0.08, voice: "brush" });
      }
    });
    [[0.5, 79], [1, 76], [2.66, 74], [5, 76], [5.66, 74], [6.5, 71], [9, 74], [9.66, 76], [10.5, 79], [13, 76], [14, 73]].forEach(([b, m]) => notes.push({ at: b * beat, midi: m, long: 0.9, gain: 0.15, voice: "keys" }));
    return perform(notes, 16 * beat);
  },
  /** Boutiques de projet : nappe calme et quelques notes claires. */
  studio() {
    const notes: Note[] = [];
    [[53, 60, 64, 69], [50, 57, 65, 69], [46, 58, 62, 69], [48, 55, 64, 67]].forEach((c, i) => {
      c.forEach((m) => notes.push({ at: i * 4, midi: m, long: 4, gain: 0.09, voice: "pad" }));
      [76, 72, 81, 79].forEach((m, k) => notes.push({ at: i * 4 + k * 0.75 + 0.5, midi: m - (i % 2) * 2 * (k % 2), long: 1.2, gain: 0.1, voice: "keys" }));
    });
    return perform(notes, 16);
  },
};
type Tune = keyof typeof TUNES;

/** « Douce nuit » (Gruber, 1818, domaine public) à la boîte à musique, pour les fêtes. */
function carol() {
  const eighth = 0.5;
  const notes: Note[] = [];
  const phrase = [[67, 1.5], [69, 0.5], [67, 1], [64, 3]];
  const rise = [[69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1], ...phrase];
  const melody = [...phrase, ...phrase, [74, 2], [74, 1], [71, 3], [72, 2], [72, 1], [67, 3], ...rise, ...rise,
    [74, 2], [74, 1], [77, 1.5], [74, 0.5], [71, 1], [72, 3], [76, 3], [72, 1.5], [67, 0.5], [64, 1], [67, 1.5], [65, 0.5], [62, 1], [60, 6]];
  let t = 0;
  for (const [m, long] of melody) {
    notes.push({ at: t * eighth, midi: m + 12, long: long * eighth + 0.8, gain: 0.34, voice: "keys" }, { at: t * eighth, midi: m + 24, long: 0.5, gain: 0.07, voice: "keys" });
    t += long;
  }
  const C = [48, 55, 64], G = [43, 59, 62], F = [41, 57, 60];
  [C, C, C, C, G, G, C, C, F, F, C, C, F, F, C, C, G, G, C, C, C, G, C, C].forEach((c, bar) => {
    c.forEach((m, i) => notes.push({ at: (bar * 3 + i) * eighth, midi: m, long: 1.4, gain: i ? 0.13 : 0.28, voice: i ? "keys" : "bass" }));
  });
  return perform(notes, t * eighth);
}

/** Vitre → musique. Les numéros suivent lib/street.json. */
const PLAYING: [number, Tune][] = [
  [0, "izakaya"], [4, "studio"], [5, "izakaya"], [7, "studio"], [9, "izakaya"], [12, "cafe"], [13, "cafe"], [14, "izakaya"],
  [15, "cafe"], [17, "izakaya"], [19, "studio"], [21, "cafe"], [22, "izakaya"], [26, "studio"],
];
/** Même volume perçu pour toutes les boucles. */
function level(x: Float32Array, rms: number) {
  let sum = 0;
  for (const v of x) sum += v * v;
  const k = rms / Math.sqrt(sum / x.length);
  return x.map((v) => Math.tanh(v * k));
}

type Source = { x: number; z: number; gain: GainNode; pan: StereoPannerNode; wall: BiquadFilterNode };

export type Ambience = { stop: () => void };

/** Rend la main à l'affichage entre deux calculs longs. */
const breathe = () => new Promise((r) => setTimeout(r, 30));

/** Monte toute l'ambiance dans un contexte, réel ou de rendu. */
export async function compose(ctx: BaseAudioContext, season?: SeasonId) {
  const snow = season === "noel";
  const dry = season !== undefined && season !== "halloween";
  const out = ctx.createGain();
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -12;
  limit.ratio.value = 6;
  out.connect(limit).connect(ctx.destination);

  const loop = (b: AudioBuffer, to: AudioNode, offset = 0) => {
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.connect(to);
    s.start(0, offset % b.duration);
  };
  // Le dehors passe par un filtre commun : il s'assourdit quand on entre quelque part.
  const outside = ctx.createBiquadFilter();
  outside.type = "lowpass";
  outside.frequency.value = 9000;
  outside.connect(out);
  const bed = (b: AudioBuffer, volume: number) => {
    const g = ctx.createGain();
    g.gain.value = volume;
    g.connect(outside);
    loop(b, g);
  };
  // Sans pluie, il ne reste qu'un souffle.
  bed(rain(ctx), dry ? 0.09 : 0.85);
  await breathe();
  bed(city(ctx), 0.09);

  let noel: Float32Array | undefined;
  const made = {} as Record<Tune, AudioBuffer>;
  for (const tune of Object.keys(TUNES) as Tune[]) {
    await breathe();
    made[tune] = buffer(ctx, [level(snow && tune !== "izakaya" ? (noel ??= carol()) : TUNES[tune](), 0.16)]);
  }
  const sources: Source[] = PLAYING.map(([i, tune], k) => {
    const p = panes[i];
    const wall = ctx.createBiquadFilter();
    wall.type = "lowpass";
    wall.frequency.value = 400;
    wall.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    loop(made[tune], wall, k * 3.7);
    wall.connect(gain).connect(pan).connect(out);
    return { x: p.center[0], z: p.center[2], gain, pan, wall };
  });

  const splash = buffer(ctx, [noise(RATE / 2, 7)]);
  const drip = (when: number, side: number, loud: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const p = ctx.createStereoPanner();
    const f = 900 + Math.random() * 900;
    o.frequency.setValueAtTime(f, when);
    o.frequency.exponentialRampToValueAtTime(f * 1.7, when + 0.05);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(loud, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
    p.pan.value = side;
    o.connect(g).connect(p).connect(outside);
    o.start(when);
    o.stop(when + 0.13);
  };
  const step = (when: number, side: number, loud: number) => {
    // Un pas mouillé : le talon, sourd, puis la semelle dans l'eau.
    // Dans la neige, il crisse en deux temps.
    const parts = snow
      ? [[0, 850 + Math.random() * 200, 1.4, 0.42, 0.13], [0.09, 1500 + Math.random() * 400, 1.8, 0.34, 0.15]]
      : [[0, 170, 0.8, 0.5, 0.07], [0.035, 2300 + Math.random() * 700, 0.7, 0.16, 0.12]];
    for (const [delay, f, q, g0, long] of parts) {
      const s = ctx.createBufferSource();
      s.buffer = splash;
      const b = ctx.createBiquadFilter();
      b.type = "bandpass";
      b.frequency.value = f;
      b.Q.value = q;
      const g = ctx.createGain();
      const p = ctx.createStereoPanner();
      p.pan.value = side * 0.18;
      g.gain.setValueAtTime(0.0001, when + delay);
      g.gain.exponentialRampToValueAtTime(g0 * loud, when + delay + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, when + delay + long);
      s.connect(b).connect(g).connect(p).connect(outside);
      s.start(when + delay, Math.random() * 0.3, long + 0.02);
    }
  };

  /** Un feu d'artifice : le coup sourd arrive après la lumière, puis le crépitement. */
  const boom = (when: number, side: number, loud: number) => {
    const p = ctx.createStereoPanner();
    p.pan.value = side;
    p.connect(outside);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(95, when);
    o.frequency.exponentialRampToValueAtTime(34, when + 0.5);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.75 * loud, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.95);
    o.connect(g).connect(p);
    o.start(when);
    o.stop(when + 1);
    const puff = (at: number, f: number, gain: number, long: number) => {
      const s = ctx.createBufferSource();
      s.buffer = splash;
      s.loop = true;
      const b = ctx.createBiquadFilter();
      b.type = "lowpass";
      b.frequency.value = f;
      const v = ctx.createGain();
      v.gain.setValueAtTime(0.0001, at);
      v.gain.exponentialRampToValueAtTime(gain * loud, at + 0.006);
      v.gain.exponentialRampToValueAtTime(0.0001, at + long);
      s.connect(b).connect(v).connect(p);
      s.start(at, Math.random() * 0.4);
      s.stop(at + long + 0.02);
    };
    puff(when, 480, 0.55, 1.3);
    for (let i = 0; i < 22; i++) puff(when + 0.9 + Math.random() * 1.3, 5200, 0.03 + 0.05 * Math.random(), 0.035);
  };

  /** Bruits des surprises : ronron, canette qui dégringole, notes de la borne. */
  const chirp = (kind: Noise, when: number, side: number, loud: number) => {
    const p = ctx.createStereoPanner();
    p.pan.value = side;
    p.connect(outside);
    const note = (type: OscillatorType, at: number, f0: number, f1: number, long: number, gain: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, at);
      o.frequency.exponentialRampToValueAtTime(f1, at + long);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(gain * loud, at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, at + long);
      o.connect(g).connect(p);
      o.start(at);
      o.stop(at + long + 0.02);
    };
    if (kind === "saut") note("square", when, 300, 720, 0.13, 0.07);
    else if (kind === "poisson") {
      note("square", when, 988, 988, 0.07, 0.06);
      note("square", when + 0.07, 1319, 1319, 0.2, 0.06);
    } else if (kind === "oeuf") {
      [784, 988, 1175, 1568].forEach((f, i) => note("triangle", when + i * 0.085, f, f, 0.32, 0.22));
    } else if (kind === "perdu") {
      note("square", when, 420, 90, 0.42, 0.08);
      drip(when + 0.1, side, 0.12 * loud);
      drip(when + 0.2, side, 0.09 * loud);
    } else if (kind === "distributeur") {
      note("sine", when, 1760, 1760, 0.12, 0.1);
      // Trois chocs de tôle, puis la canette qui roule.
      [0.4, 0.5, 0.56].forEach((d, i) => {
        note("triangle", when + d, 210 - i * 30, 90, 0.16, 0.5 - i * 0.12);
        note("sine", when + d, 1240 + i * 330, 1180 + i * 330, 0.2, 0.09);
      });
      for (let i = 0; i < 9; i++) note("sine", when + 0.78 + 0.08 * i + 0.008 * i * i, 2100 + 160 * (i % 3), 1900, 0.05, 0.05 * (1 - i / 10));
    } else {
      // Un souffle grave, battu vingt-cinq fois par seconde, qui va et vient avec la respiration.
      const s = ctx.createBufferSource();
      s.buffer = splash;
      s.loop = true;
      const b = ctx.createBiquadFilter();
      b.type = "lowpass";
      b.frequency.value = 340;
      const beat = ctx.createGain();
      beat.gain.value = 0.5;
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.type = "sawtooth";
      lfo.frequency.value = 25;
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(beat.gain);
      const breath = ctx.createGain();
      breath.gain.setValueAtTime(0, when);
      for (let i = 0; i < 4; i++) {
        breath.gain.linearRampToValueAtTime((i % 2 ? 1.1 : 0.8) * loud, when + i * 1.15 + 0.35);
        breath.gain.linearRampToValueAtTime(0.04 * loud, when + i * 1.15 + 1.15);
      }
      breath.gain.linearRampToValueAtTime(0, when + 4.8);
      s.connect(b).connect(beat).connect(breath).connect(p);
      s.start(when);
      lfo.start(when);
      s.stop(when + 4.9);
      lfo.stop(when + 4.9);
    }
  };

  let steps = Math.floor(world.steps);
  let nextDrip = 0.4;
  /** Place les sources autour du visiteur ; en boutique, la rue s'assourdit et la musique s'éclaircit. */
  const update = (at = ctx.currentTime, snap = false) => {
    const set = (p: AudioParam, v: number) => (snap ? p.setValueAtTime(v, at) : p.setTargetAtTime(v, at, 0.12));
    const { inside } = world;
    let near = Infinity;
    let best = -1;
    sources.forEach((s, i) => {
      const d = Math.hypot(s.x - world.x, s.z - world.z);
      if (d < near) [near, best] = [d, i];
    });
    sources.forEach((s, i) => {
      const dx = s.x - world.x;
      const dz = s.z - world.z;
      const d = Math.hypot(dx, dz);
      const reach = d > 26 ? 0 : 1 / (1 + (d / 4.2) ** 2);
      const mine = i === best ? inside : 0;
      set(s.gain.gain, reach * (0.95 - 0.8 * inside) * (1 - mine) + mine * 0.6);
      set(s.wall.frequency, 260 + 1500 * reach ** 1.5 + mine * 9000);
      // Droite du visiteur : le regard tourné de `yaw` autour de la verticale.
      const right = (dx * Math.cos(world.yaw) - dz * Math.sin(world.yaw)) / Math.max(d, 0.5);
      set(s.pan.pan, Math.max(-0.85, Math.min(0.85, right * 0.85)) * (1 - mine));
    });
    set(outside.frequency, 9000 - 8300 * inside);
    const n = Math.floor(world.steps);
    if (n !== steps) {
      steps = n;
      if (world.pace > 0.12 && inside < 0.5) step(at + 0.01, n % 2 ? 1 : -1, 0.12 + 0.14 * world.pace);
    }
    if (!dry && at > nextDrip) {
      nextDrip = at + 0.35 + Math.random() * 1.9;
      drip(at + 0.02, Math.random() * 1.6 - 0.8, 0.015 + 0.04 * Math.random());
    }
  };
  return { out, update, boom, chirp };
}

/** Démarre l'ambiance dans un contexte créé pendant le clic : les navigateurs l'exigent. */
export async function startAmbience(ctx: AudioContext): Promise<Ambience> {
  const { out, update, boom, chirp } = await compose(ctx, getSeason());
  const sideOf = (x: number, z: number, distance: number) => ((x - world.x) * Math.cos(world.yaw) - (z - world.z) * Math.sin(world.yaw)) / Math.max(distance, 0.5);
  const offCue = onCue(({ noise, at }) => {
    if (ctx.state !== "running") return;
    if (!at) return chirp(noise, ctx.currentTime + 0.01, 0, 1);
    const d = Math.hypot(at.x - world.x, at.z - world.z);
    chirp(noise, ctx.currentTime + 0.01, Math.max(-0.7, Math.min(0.7, sideOf(at.x, at.z, d))), 1 / (1 + (d / 7) ** 2));
  });
  const offBurst = onBurst(({ x, z, distance, power }) => {
    if (ctx.state !== "running") return;
    const side = sideOf(x, z, distance);
    boom(ctx.currentTime + distance / 340, Math.max(-0.7, Math.min(0.7, side * 1.6)), 0.55 * power);
  });
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 1.6);
  const timer = setInterval(() => ctx.state === "running" && update(), 60);
  const onHide = () => void (document.hidden ? ctx.suspend() : ctx.resume());
  document.addEventListener("visibilitychange", onHide);
  return {
    stop() {
      clearInterval(timer);
      offBurst();
      offCue();
      document.removeEventListener("visibilitychange", onHide);
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
      setTimeout(() => void ctx.close(), 700);
    },
  };
}
