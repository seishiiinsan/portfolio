import { getSeason, SEASON_SKY } from "./season";

// L'heure et le temps qu'il fait chez le visiteur, traduits en lumière.
// L'heure vient de son horloge ; la météo, de app/api/meteo. Pour essayer :
//  ?heure=14:30 règle l'horloge, ?meteo=soleil, nuages, pluie ou neige choisit le temps.

export type Weather = "neige" | "sec" | "pluie";
export type Sky = { weather: Weather; /** Couverture nuageuse, de 0 à 1. */ cloud: number; lat: number; lon: number; known: boolean };
type RGB = [number, number, number];

const ASKED: Record<string, { weather: Weather; cloud: number }> = {
  soleil: { weather: "sec", cloud: 0.15 },
  nuages: { weather: "sec", cloud: 1 },
  pluie: { weather: "pluie", cloud: 1 },
  neige: { weather: "neige", cloud: 1 },
};
const query = (key: string) => new URLSearchParams(location.search).get(key);

/** Codes météo de l'OMM : 51 à 67 et 80 à 82 pour la pluie, 71 à 77 et 85, 86 pour la neige, 95 et plus pour l'orage. */
function read(code: number): Weather {
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "neige";
  return code >= 51 ? "pluie" : "sec";
}

let sky: Sky | null = null;
/** Le ciel du visiteur, ou celui de toujours (une rue après la pluie) quand on n'en sait rien. */
export const getSky = () => (sky ??= guess());

function guess(): Sky {
  // Sans position, le fuseau horaire donne la longitude ; la latitude est celle de la France.
  const lon = -new Date(new Date().getFullYear(), 0, 1).getTimezoneOffset() / 4;
  const asked = ASKED[query("meteo") ?? ""];
  return { ...(asked ?? { weather: "pluie", cloud: 0.5 }), lat: 46, lon, known: !!asked };
}

/** Demande la météo, sans jamais retenir le chargement plus de deux secondes. */
export async function loadSky() {
  if (sky) return;
  const found = guess();
  try {
    const r = await fetch("/api/meteo", { signal: AbortSignal.timeout(2000) });
    const m = (await r.json()) as { lat?: number; lon?: number; code?: number; cloud?: number };
    if (m.lat !== undefined && m.lon !== undefined) Object.assign(found, { lat: m.lat, lon: m.lon });
    if (!found.known && m.code !== undefined) {
      const weather = read(m.code);
      Object.assign(found, { weather, cloud: weather === "sec" ? (m.cloud ?? 0.5) : Math.max(m.cloud ?? 1, 0.85), known: true });
    }
  } catch {
    // Hors ligne ou trop lent : la rue garde son temps habituel.
  }
  sky = found;
}

/** Hauteur du soleil, en degrés, à l'instant et à l'endroit donnés (à un degré près). */
export function sunHeight(date: Date, lat: number, lon: number) {
  const rad = Math.PI / 180;
  const d = date.getTime() / 864e5 - 10957.5; // jours depuis le 1er janvier 2000 à midi
  const g = (357.53 + 0.98560028 * d) * rad;
  const l = (280.46 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const tilt = 23.44 * rad;
  const dec = Math.asin(Math.sin(tilt) * Math.sin(l));
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l));
  const turn = (280.46 + 360.98564737 * d + lon) * rad - ra;
  return Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(turn)) / rad;
}

/** L'horloge du visiteur, ou l'heure demandée dans l'adresse. */
export function clock() {
  const now = new Date();
  const m = /^(\d{1,2})(?:[:h](\d{2}))?$/.exec(query("heure") ?? "");
  if (m) now.setHours(Number(m[1]), Number(m[2] ?? 0), 0, 0);
  return now;
}

const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB;
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export type Backdrop = "nuit" | "jour" | "couvert";
/** Tout ce que la rue doit savoir de l'heure. L'heure bleue (soleil vers -5°) est la lumière d'origine : tout y vaut zéro ou un. */
export function lightAt(height: number, cloud: number) {
  const day = ramp(-3, 11, height);
  const night = ramp(-7, -13, height);
  const clear = 1 - ramp(0.45, 0.95, cloud);
  const golden = ramp(-1.5, 2.5, height) * (1 - ramp(9, 20, height));
  const dusk: RGB = [0.0685, 0.0545, 0.1329];
  let haze = mix(dusk, [0.02, 0.019, 0.04], night);
  haze = mix(haze, mix([0.36, 0.4, 0.45], [0.4, 0.52, 0.68], clear), day);
  haze = mix(haze, [0.5, 0.31, 0.24], golden * clear * 0.75);
  return {
    day,
    night,
    /** Lumière venue de la voûte, du soleil rasant et du soleil haut : ils dosent les trois éclairages cuits de jour. */
    vault: scale(mix([1.02, 1.08, 1.16], [0.86, 1.02, 1.3], clear), 1.3 * day),
    low: scale([1, 0.6, 0.3], 2.8 * golden * clear),
    high: scale([1, 0.92, 0.8], 1.35 * ramp(9, 24, height) * clear),
    /** Part de l'éclairage de l'heure bleue (enseignes, vitrines et ciel du soir) qui reste perceptible. */
    lamps: mix(mix([1, 1, 1], [0.88, 0.84, 0.78], night), [0.42, 0.42, 0.42], day),
    /** Éclat des enseignes, des fenêtres et des réverbères. */
    glow: [1 - 0.28 * day, 1 - 0.9 * day, 1 - day] as RGB,
    haze,
    /** Le ciel affiché : celui du soir, fondu vers un autre. */
    backdrop: (day > 0 ? (clear > 0.5 ? "jour" : "couvert") : "nuit") as Backdrop,
    blend: Math.max(ramp(1, 12, height), night),
    /** Clarté des objets simples, éclairés sans calcul. */
    boost: 1 + 1.4 * day,
  };
}
export type Light = ReturnType<typeof lightAt>;

/** Ce qui se passe dans la rue maintenant : une fête garde son temps et, au besoin, sa nuit ; sinon, le ciel du visiteur. */
export function now() {
  const id = getSeason();
  const feast = id && SEASON_SKY[id];
  const s = getSky();
  const weather = feast ? feast.weather : s.weather;
  const cloud = feast ? (weather === "neige" ? 0.95 : 0.3) : s.cloud;
  const light = lightAt(feast && feast.night ? -5 : sunHeight(clock(), s.lat, s.lon), cloud);
  // La nuit, la rue reste mouillée : c'est là qu'elle brille. Un jour sec, elle sèche.
  const wet = weather === "sec" ? 1 - 0.85 * light.day : 1;
  return { ...light, weather, cloud, wet, sky: feast ? feast.sky : 1 };
}
