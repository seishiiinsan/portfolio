import * as THREE from "three";
import { education, experiences, profile, projects, services } from "@/lib/content";
import { panels } from "@/lib/street";

// Dessine le contenu du site sur les panneaux lumineux de la rue.
// Tout vient de lib/content.ts : modifier ce fichier suffit à mettre la rue à jour.

export type Fonts = { display: string; text: string };
type Ctx = CanvasRenderingContext2D;

const PROJECT_STYLE: Record<string, { bg: string; fg: string; ink: string; kana: string }> = {
  sivat: { bg: "#c4231a", fg: "#fff4e2", ink: "#ffd9b8", kana: "作品 一" },
  onbo: { bg: "#0f4fb8", fg: "#f4f9ff", ink: "#b9dcff", kana: "作品 二" },
  rinku: { bg: "#ffe3dd", fg: "#7a1228", ink: "#b8405a", kana: "作品 三" },
};
const SERVICE_STYLE = [
  { bg: "#0d6b57", fg: "#f3fff6" },
  { bg: "#ffc72e", fg: "#33210a" },
  { bg: "#c62a22", fg: "#fff3e0" },
  { bg: "#2b2f8f", fg: "#f3f1ff" },
];

const projectFor = (id: string) => projects.find((p) => p.title.toLowerCase().startsWith(id))!;

export function linkFor(key: string): string | undefined {
  const id = key.split(":")[0];
  if (id === "contact") return `mailto:${profile.email}`;
  return undefined;
}

function wrap(g: Ctx, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
}

/** Écrit un paragraphe et renvoie l'ordonnée sous la dernière ligne. */
function para(g: Ctx, text: string, x: number, y: number, width: number, size: number, font: string, lead = 1.32) {
  g.font = font.replace("$", `${size}px`);
  for (const l of wrap(g, text, width)) {
    y += size * lead;
    g.fillText(l, x, y - size * (lead - 1));
  }
  return y;
}

function fitSize(g: Ctx, text: string, font: string, width: number, max: number) {
  g.font = font.replace("$", `${max}px`);
  return Math.min(max, (max * width) / g.measureText(text).width);
}

/** Caisson rétroéclairé : néons devinés derrière la surface, bords plus sombres. */
function backlight(g: Ctx, w: number, h: number) {
  const horizontal = w > h;
  const n = 3;
  const grad = horizontal ? g.createLinearGradient(0, 0, 0, h) : g.createLinearGradient(0, 0, w, 0);
  for (let i = 0; i <= n * 2; i++) grad.addColorStop(i / (n * 2), i % 2 ? "rgba(0,0,0,0)" : "rgba(0,0,0,.13)");
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,.34)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}

function chips(g: Ctx, items: string[], x: number, y: number, size: number, width: number, fonts: Fonts, color: string) {
  g.font = `700 ${size}px ${fonts.text}`;
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = Math.max(2, size * 0.07);
  let cx = x;
  for (const t of items) {
    const w = g.measureText(t).width + size * 1.1;
    if (cx + w > x + width) {
      cx = x;
      y += size * 2;
    }
    g.beginPath();
    g.roundRect(cx, y, w, size * 1.6, size * 0.3);
    g.stroke();
    g.fillText(t, cx + size * 0.55, y + size * 1.15);
    cx += w + size * 0.45;
  }
}

/** Remplit un cadre avec une image, en la rognant au besoin. */
function cover(g: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height);
  const [sw, sh] = [w / k, h / k];
  g.drawImage(img, (img.width - sw) / 2, 0, sw, sh, x, y, w, h);
}

/** Grand caisson suspendu au fond d'une boutique : le projet en détail. */
function drawBoard(id: string, g: Ctx, w: number, h: number, f: Fonts, img?: HTMLImageElement) {
  const st = PROJECT_STYLE[id];
  const p = projectFor(id);
  const B = `700 $ ${f.text}`;
  const D = `400 $ ${f.display}`;
  const wide = w > h;
  g.textBaseline = "alphabetic";
  g.fillStyle = "#faf3e6";
  g.fillRect(0, 0, w, h);
  // Visuel : à gauche sur le caisson large, en haut sur le caisson haut.
  const [vw, vh] = wide ? [w * 0.5, h] : [w, h * 0.36];
  g.fillStyle = st.bg;
  g.fillRect(0, 0, vw, vh);
  if (img) {
    // Capture entière, posée sur la couleur du projet.
    const k = Math.min((vw * 0.92) / img.width, (vh * 0.9) / img.height);
    const [iw, ih] = [img.width * k, img.height * k];
    g.save();
    g.shadowColor = "rgba(0,0,0,.35)";
    g.shadowBlur = vw * 0.04;
    g.shadowOffsetY = vw * 0.012;
    g.drawImage(img, (vw - iw) / 2, (vh - ih) / 2, iw, ih);
    g.restore();
  } else {
    g.fillStyle = st.fg;
    g.textAlign = "center";
    const s = fitSize(g, p.title.toUpperCase(), D, vw * 0.8, vh * 0.34);
    g.font = D.replace("$", `${s}px`);
    g.fillText(p.title.toUpperCase(), vw / 2, vh * 0.52 + s * 0.2);
    g.fillStyle = st.ink;
    g.font = `700 ${Math.min(vw, vh) * 0.07}px ${f.text}`;
    g.fillText("Captures à venir", vw / 2, vh * 0.9);
    g.textAlign = "left";
  }
  const u = wide ? h : w; // unité de taille des textes
  const x = wide ? vw + u * 0.07 : u * 0.08;
  const tw = w - x - u * (wide ? 0.07 : 0.08);
  let y = wide ? u * 0.06 : vh + u * 0.05;
  const accent = st.bg === "#ffe3dd" ? st.fg : st.bg;
  g.fillStyle = accent;
  const s = fitSize(g, p.title, D, tw, u * 0.13);
  g.font = D.replace("$", `${s}px`);
  y += s;
  g.fillText(p.title, x, y);
  y += u * 0.035;
  g.fillRect(x, y, tw, u * 0.007);
  g.fillStyle = "#241a14";
  y = para(g, p.description, x, y + u * 0.03, tw, u * 0.066, B, 1.3);
  const fact = (label: string, value: string) => {
    g.fillStyle = accent;
    y = para(g, label, x, y + u * 0.03, tw, u * 0.042, B, 1.3);
    g.fillStyle = "#241a14";
    y = para(g, value, x, y, tw, u * 0.054, B, 1.25);
  };
  fact("Mon rôle", p.role);
  chips(g, [p.year, ...p.tags], x, h - u * 0.15, u * 0.05, tw, f, accent);
  backlight(g, w, h);
}

function draw(key: string, g: Ctx, w: number, h: number, f: Fonts, img?: HTMLImageElement) {
  const B = `700 $ ${f.text}`;
  const D = `400 $ ${f.display}`;
  const [id, part] = key.split(":");
  g.textBaseline = "alphabetic";
  const fill = (c: string) => {
    g.fillStyle = c;
    g.fillRect(0, 0, w, h);
  };
  const center = (text: string, y: number, max: number, width: number, font: string) => {
    const s = fitSize(g, text, font, width, max);
    g.font = font.replace("$", `${s}px`);
    g.textAlign = "center";
    g.fillText(text, w / 2, y + s * 0.36);
    g.textAlign = "left";
  };

  if (id === "hero") {
    fill("#b3170f");
    g.strokeStyle = "#ffe7c4";
    g.lineWidth = h * 0.016;
    g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86);
    g.fillStyle = "#fff1da";
    center(profile.name.toUpperCase(), h * 0.41, h * 0.42, w * 0.9, D);
    center(profile.role, h * 0.75, h * 0.17, w * 0.86, B);
  } else if (id in PROJECT_STYLE) {
    const st = PROJECT_STYLE[id];
    const p = projectFor(id);
    if (part === "fascia") {
      fill(st.bg);
      g.fillStyle = st.fg;
      center(p.title.toUpperCase(), h * 0.5, h * 0.66, w * 0.8, D);
    } else if (part === "screen") {
      if (img) return cover(g, img, 0, 0, w, h);
      // Sans capture dans content.ts, l'écran annonce le projet.
      fill("#f1ede6");
      g.fillStyle = st.bg === "#ffe3dd" ? "#7a1228" : st.bg;
      g.fillRect(0, 0, w, h * 0.13);
      g.strokeStyle = "#1b1b1d";
      g.setLineDash([h * 0.04, h * 0.03]);
      g.lineWidth = h * 0.008;
      g.strokeRect(w * 0.05, h * 0.22, w * 0.9, h * 0.68);
      g.setLineDash([]);
      g.fillStyle = "#1b1b1d";
      center(p.title, h * 0.48, h * 0.2, w * 0.7, D);
      center("Visuel à venir", h * 0.7, h * 0.1, w * 0.7, B);
    } else {
      const m = w * 0.09;
      fill(st.bg);
      g.fillStyle = st.ink;
      g.font = `700 ${w * 0.05}px ${f.text}`;
      g.fillText(st.kana, m, h * 0.085);
      g.textAlign = "right";
      g.fillText(p.year, w - m, h * 0.085);
      g.textAlign = "left";
      g.fillRect(m, h * 0.11, w - m * 2, h * 0.005);
      g.fillStyle = st.fg;
      const words = p.title.toUpperCase().split(" ");
      let y = h * 0.13;
      for (const t of words) {
        const s = fitSize(g, t, D, w - m * 2, w * (words.length > 1 ? 0.2 : 0.3));
        y += s * 1.02;
        g.font = D.replace("$", `${s}px`);
        g.fillText(t, m, y);
      }
      y = para(g, p.description, m, y + h * 0.035, w - m * 2, w * 0.074, B);
      g.fillStyle = st.ink;
      para(g, p.role, m, y + h * 0.022, w - m * 2, w * 0.054, B);
      chips(g, p.tags, m, h * 0.805, w * 0.05, w - m * 2, f, st.fg);
      g.fillStyle = st.fg;
      g.fillRect(m, h * 0.888, w - m * 2, h * 0.07);
      g.fillStyle = st.bg;
      center("Entrer dans la boutique", h * 0.923, w * 0.058, w * 0.74, B);
    }
  } else if (id === "about") {
    const m = w * 0.08;
    fill("#f6e8cd");
    g.fillStyle = "#7c2415";
    g.font = `400 ${w * 0.105}px ${f.display}`;
    g.fillText("À propos", m, h * 0.125);
    g.fillRect(m, h * 0.155, w - m * 2, h * 0.006);
    g.fillStyle = "#26190f";
    const y = para(g, profile.about, m, h * 0.18, w - m * 2, w * 0.0465, B, 1.36);
    g.fillStyle = "#7c2415";
    para(g, profile.goal, m, y + h * 0.02, w - m * 2, w * 0.0465, B, 1.36);
  } else if (id === "service") {
    const i = Number(part);
    const st = SERVICE_STYLE[i];
    const sv = services[i];
    const m = h * 0.13;
    fill(st.bg);
    g.fillStyle = st.fg;
    const floor = h * 0.36;
    g.fillRect(m, m, floor, h - m * 2);
    g.fillStyle = st.bg;
    g.textAlign = "center";
    g.font = `400 ${h * 0.17}px ${f.display}`;
    g.fillText(`${4 - i}F`, m + floor / 2, h * 0.56);
    g.textAlign = "left";
    g.fillStyle = st.fg;
    const x = m * 1.9 + floor;
    const tw = w - x - m;
    const s = fitSize(g, sv.title, D, tw, h * 0.17);
    g.font = D.replace("$", `${s}px`);
    g.fillText(sv.title, x, m + h * 0.15);
    para(g, sv.text, x, h * 0.305, tw, h * 0.118, B, 1.18);
    g.font = `700 ${h * 0.1}px ${f.text}`;
    g.globalAlpha = 0.85;
    g.fillText(sv.tools.join("  ·  "), x, h - m * 1.05);
    g.globalAlpha = 1;
  } else if (id === "parcours") {
    // Plan de ligne : la formation en haut, l'expérience en correspondance.
    const m = w * 0.05;
    fill("#f7f9f8");
    g.fillStyle = "#12814b";
    g.fillRect(0, 0, w, h * 0.17);
    g.fillStyle = "#fff";
    g.font = `400 ${h * 0.1}px ${f.display}`;
    g.fillText("Parcours", m, h * 0.12);
    g.textAlign = "right";
    g.font = `700 ${h * 0.055}px ${f.text}`;
    g.fillText(profile.city, w - m, h * 0.105);
    g.textAlign = "left";
    const row = (label: string, items: { title: string; place: string; period: string }[], y: number, color: string) => {
      g.fillStyle = color;
      g.font = `700 ${h * 0.05}px ${f.text}`;
      g.fillText(label, m, y - h * 0.075);
      const list = [...items].reverse();
      const step = (w - m * 2) / list.length;
      g.fillRect(m, y - h * 0.014, w - m * 2, h * 0.028);
      list.forEach((e, i) => {
        const x = m + step * i + h * 0.03;
        g.beginPath();
        g.arc(x, y, h * 0.032, 0, 7);
        g.fillStyle = "#fff";
        g.fill();
        g.lineWidth = h * 0.014;
        g.strokeStyle = "#17191c";
        g.stroke();
        g.fillStyle = "#17191c";
        let ty = para(g, e.title, x - h * 0.03, y + h * 0.045, step - h * 0.06, h * 0.052, B, 1.18);
        g.fillStyle = "#33383d";
        ty = para(g, [e.place, e.period].filter(Boolean).join(" · "), x - h * 0.03, ty + h * 0.004, step - h * 0.06, h * 0.046, B, 1.2);
      });
    };
    row("Formation", education, h * 0.33, "#12814b");
    row("Expériences", experiences, h * 0.775, "#e0582a");
  } else if (id === "contact") {
    if (part === "fascia") {
      fill("#fff0d0");
      g.fillStyle = "#3a1a0c";
      center("Prêt pour la suite ?", h * 0.5, h * 0.6, w * 0.84, D);
    } else {
      const m = w * 0.09;
      fill("#fff0d0");
      g.fillStyle = "#a3150f";
      g.font = `700 ${w * 0.05}px ${f.text}`;
      g.fillText("営業中 · Ouvert", m, h * 0.09);
      g.fillRect(m, h * 0.115, w - m * 2, h * 0.005);
      g.fillStyle = "#3a1a0c";
      let y = para(g, "Discutons de votre projet", m, h * 0.13, w - m * 2, w * 0.135, D, 1.16);
      y = para(g, profile.availability, m, y + h * 0.03, w - m * 2, w * 0.062, B);
      g.fillStyle = "#a3150f";
      g.fillRect(m, h * 0.7, w - m * 2, h * 0.1);
      g.fillStyle = "#fff0d0";
      const s = fitSize(g, profile.email, B, w * 0.74, w * 0.075);
      g.font = B.replace("$", `${s}px`);
      g.fillText(profile.email, m + w * 0.04, h * 0.75 + s * 0.35);
      g.fillStyle = "#3a1a0c";
      const names = profile.links.map((l) => l.label).join("  ·  ");
      const n = fitSize(g, names, B, w - m * 2, w * 0.06);
      g.font = B.replace("$", `${n}px`);
      g.fillText(names, m, h * 0.88);
    }
  }
  backlight(g, w, h);
}

/** Texture dessinée tout de suite, puis redessinée si le projet fournit une capture. */
function painted(w: number, h: number, src: string | undefined, paint: (g: Ctx, w: number, h: number, img?: HTMLImageElement) => void) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext("2d")!;
  paint(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (src) {
    const img = new Image();
    img.onload = () => {
      paint(g, c.width, c.height, img);
      t.needsUpdate = true;
    };
    img.src = src;
  }
  return t;
}

export function panelTexture(key: string, fonts: Fonts, scale: number) {
  const p = panels[key];
  const screen = key.endsWith(":screen");
  const small = key.endsWith(":fascia") || screen;
  const density = (key === "hero" ? 300 : small ? 190 : 620) * scale;
  const src = screen ? projectFor(key.split(":")[0]).image : undefined;
  return painted(p.w * density, p.h * density, src, (g, w, h, img) => draw(key, g, w, h, fonts, img));
}

export function boardTexture(id: string, fonts: Fonts, w: number, h: number, scale: number) {
  return painted(w * 640 * scale, h * 640 * scale, projectFor(id).image, (g, cw, ch, img) => drawBoard(id, g, cw, ch, fonts, img));
}

/** Ce qu'on lit au portique du sanctuaire : une plaque par étape, puis le vœu. */
export const PLAQUES = [
  ...experiences.map((e) => ({ kind: "Expérience", ...e })),
  ...education.map((e) => ({ kind: "Formation", ...e })),
  { kind: "Le vœu", title: "", place: "", period: "", text: profile.goal },
];

const seeded = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

/** Bois clair veiné, à peine bruni sur les bords. */
function timber(g: Ctx, w: number, h: number, seed: number) {
  g.fillStyle = "#d9b27c";
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const y = seeded(i + seed * 91) * h;
    const bend = (seeded(i * 3.1 + seed) - 0.5) * h * 0.09;
    g.strokeStyle = `rgba(${seeded(i * 7 + seed) > 0.4 ? "112,66,24" : "255,226,170"},${0.06 + 0.13 * seeded(i * 5 + seed)})`;
    g.lineWidth = 1 + 3 * seeded(i * 11 + seed);
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(w * 0.3, y + bend, w * 0.7, y - bend, w, y + bend * 0.4);
    g.stroke();
  }
}

/** Plaque votive : écrite à l'encre sur le bois, sous le toit en pointe que lui donne sa forme. */
export function plaqueTexture(i: number, f: Fonts, w: number, h: number, scale: number) {
  const it = PLAQUES[i];
  return painted(w * 1000 * scale, h * 1000 * scale, undefined, (g, W, H) => {
    timber(g, W, H, i + 1);
    const x = W * 0.075;
    const wide = W * 0.85;
    const ink = "#1d120b";
    g.textBaseline = "alphabetic";
    g.textAlign = "center";
    g.fillStyle = "#a3170f";
    g.font = `400 ${H * 0.082}px ${f.display}`;
    g.fillText(it.kind, W / 2, H * 0.265);
    g.textAlign = "left";
    g.fillStyle = ink;
    if ("text" in it) {
      para(g, it.text, x, H * 0.29, wide, H * 0.083, `700 $ ${f.text}`, 1.24);
      return;
    }
    const y = para(g, it.title, x, H * 0.31, wide, H * (it.title.length > 34 ? 0.118 : 0.138), `700 $ ${f.text}`, 1.16);
    g.fillStyle = "#5a3212";
    para(g, [it.place, it.period].filter(Boolean).join(" · "), x, Math.max(y + H * 0.04, H * 0.7), wide, H * 0.105, `700 $ ${f.text}`, 1.2);
  });
}

/** Lampe posée au bord du trottoir, qui indique la ruelle. */
export function lampTexture(f: Fonts, w: number, h: number, scale: number) {
  return painted(w * 900 * scale, h * 900 * scale, undefined, (g, W, H) => {
    const glow = g.createRadialGradient(W / 2, H * 0.5, W * 0.1, W / 2, H * 0.5, H * 0.62);
    glow.addColorStop(0, "#fff0cf");
    glow.addColorStop(1, "#e9a65a");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillStyle = "#a3170f";
    g.font = `400 ${W * 0.36}px ${f.display}`;
    g.fillText("小", W / 2, H * 0.24);
    g.fillText("路", W / 2, H * 0.43);
    g.fillStyle = "#24130a";
    g.font = `700 ${fitSize(g, "La ruelle", `700 $ ${f.text}`, W * 0.8, W * 0.2)}px ${f.text}`;
    g.fillText("La ruelle", W / 2, H * 0.6);
    g.font = `700 ${fitSize(g, "mon parcours", `700 $ ${f.text}`, W * 0.8, W * 0.2)}px ${f.text}`;
    g.fillText("mon parcours", W / 2, H * 0.69);
    g.font = `400 ${W * 0.34}px ${f.text}`;
    g.fillText("→", W / 2, H * 0.88);
  });
}
