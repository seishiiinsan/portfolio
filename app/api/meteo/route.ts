// Le temps qu'il fait chez le visiteur, sans rien lui demander.
// L'hébergeur (Vercel) déduit une position approximative de la connexion. On l'arrondit à un quart de degré
// (une vingtaine de kilomètres) avant d'interroger Open-Meteo : ni l'adresse IP ni la position exacte ne sortent d'ici,
// et rien n'est enregistré. Le site n'a ni publicité ni abonnement, ce que demande l'usage gratuit d'Open-Meteo.

export const dynamic = "force-dynamic";

const coarse = (v: string | null, max: number) => {
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= max ? Math.round(n * 4) / 4 : null;
};

export async function GET(request: Request) {
  const lat = coarse(request.headers.get("x-vercel-ip-latitude"), 90);
  const lon = coarse(request.headers.get("x-vercel-ip-longitude"), 180);
  const headers = { "Cache-Control": "private, max-age=600" };
  if (lat === null || lon === null) return Response.json({}, { headers });
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,cloud_cover`;
    const r = await fetch(url, { next: { revalidate: 900 }, signal: AbortSignal.timeout(1500) });
    if (!r.ok) throw new Error(String(r.status));
    const { current } = await r.json();
    return Response.json({ lat, lon, code: Number(current.weather_code), cloud: Number(current.cloud_cover) / 100 }, { headers });
  } catch {
    // Sans météo, la position suffit encore à savoir où en est le soleil.
    return Response.json({ lat, lon }, { headers: { "Cache-Control": "no-store" } });
  }
}
