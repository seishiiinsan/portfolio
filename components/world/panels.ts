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
  if (id in PROJECT_STYLE) return projectFor(id).href;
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

function draw(key: string, g: Ctx, w: number, h: number, f: Fonts) {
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
      // Emplacement provisoire : à remplacer par une vraie capture du projet.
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
      chips(g, p.tags, m, h * (p.href ? 0.805 : 0.89), w * 0.05, w - m * 2, f, st.fg);
      if (p.href) {
        g.fillStyle = st.fg;
        g.fillRect(m, h * 0.888, w - m * 2, h * 0.07);
        g.fillStyle = st.bg;
        g.font = `700 ${w * 0.056}px ${f.text}`;
        g.fillText(`Visiter ${p.href.replace(/^https?:\/\//, "")}`, m + w * 0.035, h * 0.934);
      }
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

export function panelTexture(key: string, fonts: Fonts, scale: number) {
  const p = panels[key];
  const small = key.endsWith(":fascia") || key.endsWith(":screen");
  const density = (key === "hero" ? 300 : small ? 190 : 620) * scale;
  const c = document.createElement("canvas");
  c.width = Math.round(p.w * density);
  c.height = Math.round(p.h * density);
  draw(key, c.getContext("2d")!, c.width, c.height, fonts);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
