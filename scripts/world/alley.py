"""La ruelle cachée derrière un rideau de fer : passage, petit bar et sanctuaire.

Usage : python alley.py <dossier de travail> <public/world> [--samples N] [--preview nom ...]
Demande la cuisson de la rue (out/street.npz) : elle y prend la lumière des enseignes voisines.
Le fichier produit ne contient aucune texture ; le site reprend, par leur nom, les matériaux de la rue.
"""
import argparse
import json
import math
import random
import struct
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import street as st  # noqa: E402
from geometry import RX, RZ, S, Scene, T  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("work", type=Path)
ap.add_argument("pub", type=Path)
ap.add_argument("--samples", type=int, default=160)
ap.add_argument("--preview", nargs="*")
args = ap.parse_args()
PH, TEX, OUT = args.work / "ph", args.work / "tex", args.work / "out"

# Reprend de build.py les matériaux, le chargement des modèles et la mise en place de Cycles.
src = (HERE / "build.py").read_text()
part = lambda a, b: src[src.index(a) : src.index(b)]
exec("import re, time\nimport bpy, bmesh\nfrom mathutils import Matrix\nfrom shops_models import MODELS as SHOP_MODELS\n" + part("RANGE = ", "props = {k"))
exec(part("def prop_images", "data = {k"))

USED = """bar_stool bowl wine_a wine_b wine_c wine_d vase_c vase_d tea_set pot_enamel pot_brass plant_a plant_b
calathea calathea_b lamp_metal""".split()
props = {k: load_prop(*PROPS[k]) for k in ("ac", "plant", "crate_y", "crate_r", "carton", "bag")} | {k: load_prop(SHOP_MODELS[k][0], int(SHOP_MODELS[k][1] * 0.6), SHOP_MODELS[k][2], atlas=True) for k in USED}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")

# Seules sources de la ruelle, elles éclairent plus que leurs semblables de la rue.
STREET_EMIT = dict(EMIT)
for k, gain in dict(lantern=3.2, tube_warm=1.6, bulb=1.25).items():
    EMIT[k] = (*EMIT[k][:2], EMIT[k][2] * gain)

# --- repère : x le long de la rue (vers son entrée), y la profondeur, z la hauteur --------------
AT = 73.4  # milieu de l'immeuble dans la rue
M = st.frame(AT, st.HALF) @ RZ(-math.pi / 2)
X0, X1, TOP = 0.12, 2.2, 2.5  # percée dans le rideau de fer
MID = (X0 + X1) / 2
DEEP, BACK = 9.0, 16.2  # fin du passage, mur du fond
LEFT, RIGHT = -3.2, 3.5
RACK = dict(x=-1.0, y=13.75, turn=0.4)  # portique des plaques


class Alley(st.Street):
    def rope(self, M, x, z, w, r=0.05):
        """Corde sacrée torsadée et ses papiers pliés."""
        t = np.linspace(-1, 1, 25)
        sag = 0.09 * (1 - t**2)
        for k in range(3):
            a = t * 14 + k * 2.094
            fat = r * (0.55 + 0.45 * (1 - t**2))
            self.s.tube("plaster", M, np.stack([x + t * w / 2, fat * np.cos(a) * 0.6, z - sag + fat * np.sin(a) * 0.6], 1), r * 0.62, 6)
        for u in (-0.6, 0.0, 0.6):
            px, pz = x + u * w / 2, z - 0.09 * (1 - u * u) - 0.03
            for i in range(4):
                dx = 0.035 * (i % 2)
                self.s.quad("white", M, (px + dx - 0.04, -0.01, pz - 0.075 * (i + 1)), (px + dx + 0.04, -0.01, pz - 0.075 * (i + 1)), (px + dx + 0.04, -0.01, pz - 0.075 * i), (px + dx - 0.04, -0.01, pz - 0.075 * i), div=9)

    def torii(self, M, w, h):
        s = self.s
        for k in (-1, 1):
            s.lathe("arch", M @ T(k * w / 2), [(0.1, 0.24), (0.085, h)], 14)
            s.lathe("rubber", M @ T(k * w / 2), [(0.125, 0), (0.115, 0.24), (0.1, 0.24)], 14)
        s.box("arch", M, (-w / 2 - 0.2, -0.045, h - 0.42), (w / 2 + 0.2, 0.045, h - 0.28), div=0.4)
        s.box("arch", M, (-0.06, -0.035, h - 0.28), (0.06, 0.035, h))
        n = 8  # linteau relevé aux extrémités
        for i in range(n):
            a, b = (-1 + 2 * i / n), (-1 + 2 * (i + 1) / n)
            za, zb = h + 0.1 * abs(a) ** 2.4, h + 0.1 * abs(b) ** 2.4
            xa, xb = a * (w / 2 + 0.42), b * (w / 2 + 0.42)
            for mat, d, lo, hi in (("arch", 0.075, 0, 0.13), ("rubber", 0.1, 0.13, 0.19)):
                q = lambda *c: s.quad(mat, M, *c, div=9)
                q((xa, -d, za + lo), (xb, -d, zb + lo), (xb, -d, zb + hi), (xa, -d, za + hi))
                q((xb, d, zb + lo), (xa, d, za + lo), (xa, d, za + hi), (xb, d, zb + hi))
                q((xa, d, za + lo), (xb, d, zb + lo), (xb, -d, zb + lo), (xa, -d, za + lo))
                q((xa, -d, za + hi), (xb, -d, zb + hi), (xb, d, zb + hi), (xa, d, za + hi))

    def stone_lantern(self, M, k=1.0):
        s, L = self.s, M @ S(k)
        s.lathe("concrete", L, [(0.27, 0), (0.27, 0.1), (0.2, 0.16), (0.1, 0.2), (0.09, 0.82), (0.13, 0.88), (0.24, 0.96), (0.24, 1.03), (0.15, 1.05)], 6)
        for i in range(6):
            a = i * math.pi / 3
            s.pipe("concrete", L, (0.16 * math.cos(a), 0.16 * math.sin(a), 1.04), (0.16 * math.cos(a), 0.16 * math.sin(a), 1.31), 0.028, 5)
        s.lathe("tube_warm", L, [(0.0, 1.06), (0.085, 1.08), (0.095, 1.17), (0.07, 1.27), (0, 1.29)], 10)
        s.lathe("concrete", L, [(0.16, 1.3), (0.36, 1.33), (0.34, 1.38), (0.12, 1.53), (0.05, 1.55), (0.085, 1.62), (0.06, 1.7), (0, 1.75)], 6)

    def gable(self, M, w, d, z, rise, over=0.16, mat="corrugated", edge="walnut"):
        """Toit à deux pans, faîte dans l'axe x."""
        s = self.s
        a, b, e = -w / 2 - over, w / 2 + over, d / 2 + over * 1.4
        s.quad(mat, M, (a, -e, z), (b, -e, z), (b, 0, z + rise), (a, 0, z + rise), div=0.25)
        s.quad(mat, M, (b, e, z), (a, e, z), (a, 0, z + rise), (b, 0, z + rise), div=0.25)
        s.quad(edge, M, (a, 0, z + rise - 0.04), (b, 0, z + rise - 0.04), (b, -e, z - 0.04), (a, -e, z - 0.04), div=0.25)
        s.quad(edge, M, (a, e, z - 0.04), (b, e, z - 0.04), (b, 0, z + rise - 0.04), (a, 0, z + rise - 0.04), div=0.25)
        s.box(edge, M, (a, -e - 0.02, z - 0.05), (b, -e + 0.02, z + 0.015), div=0.4)
        s.pipe("metal_dark", M, (a - 0.03, 0, z + rise + 0.03), (b + 0.03, 0, z + rise + 0.03), 0.045, 8)
        for x in (a, b):
            for k in (-1, 1):
                s.pipe(edge, M, (x, k * e, z - 0.01), (x, 0, z + rise), 0.03, 5)

    # --- parties ------------------------------------------------------------------------
    def mouth(self):
        """Entrée sur la rue : cadre de bois, auvent, lanternes et panneau au sol."""
        s = self.s
        for x in (X0 - 0.02, X1 + 0.02):
            s.box("walnut", M, (x - 0.09, -0.1, 0), (x + 0.09, 0.3, TOP), div=0.25)
        s.box("walnut", M, (X0 - 0.3, -0.13, TOP - 0.1), (X1 + 0.3, 0.3, TOP + 0.1), div=0.25)
        s.quad("corrugated", M, (X0 - 0.35, -0.72, 2.6), (X1 + 0.35, -0.72, 2.6), (X1 + 0.35, 0, 2.84), (X0 - 0.35, 0, 2.84), div=0.25)
        s.quad("walnut", M, (X0 - 0.35, 0, 2.8), (X1 + 0.35, 0, 2.8), (X1 + 0.35, -0.72, 2.56), (X0 - 0.35, -0.72, 2.56), div=0.25)
        s.box("walnut", M, (X0 - 0.35, -0.74, 2.54), (X1 + 0.35, -0.7, 2.62), div=0.4)
        for x in (X0 + 0.05, X1 - 0.05):
            self.lantern(M @ T(x, -0.5, 1.86) @ S(1.12), 4)
        n = 5  # rideau d'entrée, assez court pour laisser voir le fond
        w = (X1 - X0 - 0.3) / n
        s.pipe("walnut", M, (X0, 0.14, 2.2), (X1, 0.14, 2.2), 0.018, 6)
        for i in range(n):
            a = X0 + 0.15 + i * w
            (u0, v0), (u1, v1) = st.cell(3)
            s.quad("noren", M, (a + 0.012, 0.14, 1.78), (a + w - 0.012, 0.14, 1.78), (a + w - 0.012, 0.14, 2.19), (a + 0.012, 0.14, 2.19), uv=((u0, v0), (u1, v1)), div=0.14)

    def passage(self):
        s, r = self.s, self.r
        q = s.quad
        q("pavement", M, (X0, 0, 0.03), (X1, 0, 0.03), (X1, DEEP, 0.03), (X0, DEEP, 0.03), div=0.2)
        s.box("concrete", M, (X0, -0.12, 0), (X1, 0.0, 0.03), skip="zY", div=0.3)
        B0, B1, Z0, Z1 = 2.7, 6.5, 1.0, 2.2  # ouverture du bar
        wall = lambda y0, y1, z0, z1, mat="wood": q(mat, M, (X0, y0, z0), (X0, y1, z0), (X0, y1, z1), (X0, y0, z1), div=0.22)
        wall(0.3, B0, 0.03, TOP)
        wall(B0, B1, 0.03, Z0 - 0.04)
        wall(B0, B1, Z1, TOP)
        wall(B1, DEEP, 0.03, TOP, "plaster")
        q("plaster", M, (X1, DEEP, 0.03), (X1, 0.3, 0.03), (X1, 0.3, TOP), (X1, DEEP, TOP), div=0.22)
        q("walnut", M, (X1, 0, TOP), (X0, 0, TOP), (X0, DEEP, TOP), (X1, DEEP, TOP), div=0.25)
        # soubassement de bois, lisses et poteaux
        for y0, y1, x, k in ((0.3, DEEP, X1, -1), (B1, DEEP, X0, 1)):
            for i in range(int((y1 - y0) / 0.14)):
                y = y0 + i * 0.14
                a, b = sorted((x, x + k * 0.022))
                s.box("walnut", M, (a, y + 0.008, 0.03), (b, y + 0.132, 0.98), skip="zX" if k < 0 else "zx", div=0.4)
            a, b = sorted((x, x + k * 0.05))
            s.box("walnut", M, (a, y0, 0.98), (b, y1, 1.04), div=0.3)
        for y in (0.35, B0 - 0.06, B1 + 0.06, 8.94):
            s.box("walnut", M, (X0, y - 0.06, 0.03), (X0 + 0.09, y + 0.06, TOP), skip="zZx", div=0.25)
            s.box("walnut", M, (X1 - 0.09, y - 0.06, 0.03), (X1, y + 0.06, TOP), skip="zZX", div=0.25)
            s.box("walnut", M, (X0, y - 0.06, TOP - 0.13), (X1, y + 0.06, TOP), skip="Zx", div=0.25)
        for y in (1.55, 3.9, 5.3, 7.75):
            s.box("walnut", M, (X0, y - 0.05, TOP - 0.1), (X1, y + 0.05, TOP), skip="Zx", div=0.25)
        # tuyaux, compteur, affiches
        s.pipe("pipe", M, (X1 - 0.07, 0.4, 2.28), (X1 - 0.07, 8.8, 2.28), 0.035, 7)
        s.pipe("pipe", M, (X1 - 0.07, 7.2, 0.03), (X1 - 0.07, 7.2, 2.28), 0.03, 7)
        for y in np.arange(0.9, 8.8, 1.3):
            s.box("metal_dark", M, (X1 - 0.12, y, 2.23), (X1, y + 0.03, 2.33))
        s.box("alu", M, (X1 - 0.16, 7.5, 1.25), (X1, 7.9, 1.8))
        for i, (y, c) in enumerate(((1.0, 11), (1.6, 6), (4.3, 9), (4.85, 11), (6.6, 7))):
            z = 1.24 + 0.05 * (i % 2)
            q("misc", M, (X1 - 0.008, y + 0.42, z), (X1 - 0.008, y, z), (X1 - 0.008, y, z + 0.58), (X1 - 0.008, y + 0.42, z + 0.58), uv=st.cell(c), div=0.2)
        for y in (1.1, 2.35, 7.15, 8.4):
            self.lantern(M @ T(MID, y, 1.94) @ S(0.8), 5 if y > 2 else 4)
        for x, y, p, k in ((X1 - 0.24, 2.3, "plant", 2.1), (X1 - 0.25, 8.35, "plant", 2.4), (X0 + 0.24, 8.4, "plant", 1.8), (X0 + 0.26, 7.75, "plant", 2.2)):
            self.prop(p, M @ T(x, y, 0.03) @ RZ(y) @ S(k))
        for i in range(3):
            self.prop(("crate_y", "crate_r", "crate_y")[i], M @ T(X0 + 0.3, 1.0, 0.03 + i * 0.29) @ RZ(math.pi / 2 + 0.06 * (i - 1)))
        self.prop("crate_r", M @ T(X0 + 0.3, 1.62, 0.03) @ RZ(math.pi / 2 - 0.08))
        self.put(M, "wine_c", X0 + 0.3, 1.62, 0.3)
        self.bar(B0, B1, Z0, Z1)

    def bar(self, B0, B1, Z0, Z1):
        """Bar de quatre tabourets, ouvert sur le passage. Repère B : x vers le fond, y s'éloigne du client."""
        s, r = self.s, self.r
        q, D, w = s.quad, 2.0, B1 - B0
        B = M @ T(X0, B0) @ RZ(math.pi / 2)
        q("concrete", B, (0, 0, 0.05), (w, 0, 0.05), (w, D, 0.05), (0, D, 0.05), div=0.4)
        q("walnut", B, (0, D, TOP), (w, D, TOP), (w, 0, TOP), (0, 0, TOP), div=0.3)
        q("wall_red", B, (0, D, 0.05), (w, D, 0.05), (w, D, TOP), (0, D, TOP), div=0.2)
        q("wall_cream", B, (0, 0, 0.05), (0, D, 0.05), (0, D, TOP), (0, 0, TOP), div=0.25)
        q("wall_cream", B, (w, D, 0.05), (w, 0, 0.05), (w, 0, TOP), (w, D, TOP), div=0.25)
        s.box("oak", B, (0, -0.32, Z0 - 0.05), (w, 0.3, Z0), div=0.12)
        s.box("walnut", B, (0, 0.3, Z0), (w, 0.44, Z0 + 0.16), div=0.2)
        s.box("walnut", B, (0, -0.02, Z1), (w, 0.06, Z1 + 0.06), div=0.3)
        for i in range(4):
            x = 0.5 + i * 0.93
            self.put(B, "bar_stool", x, -0.58, 0.03, i * 1.3, 0.92)
            self.put(B, ("tea_set", "bowl", "vase_c", "bowl")[i], x, 0.02, Z0, i, (0.5, 0.7, 0.5, 0.7)[i])
            self.put(B, ("wine_a", "wine_c", "wine_b", "wine_d")[i], x + 0.3, 0.14, Z0, i, 0.95)
        for zz in (1.12, 1.5, 1.88):
            s.box("walnut", B, (0.12, D - 0.26, zz), (w - 0.12, D - 0.01, zz + 0.03), skip="Y", div=0.16)
            s.box("tube_warm", B, (0.16, D - 0.03, zz - 0.022), (w - 0.16, D - 0.015, zz - 0.006), div=9)
            x = 0.24
            while x < w - 0.3:
                n = r.choice(["wine_a", "wine_b", "wine_c", "wine_d", "wine_a", "wine_c", "vase_d", "vase_c", "bowl"])
                if zz > 1.8 and n[:4] == "wine":
                    n = "wine_b"
                self.put(B, n, x, D - 0.13, zz + 0.03, r.uniform(0, 6), 0.95 if n[:4] == "wine" else 0.8)
                x += 0.15 if n[:4] == "wine" else 0.3
        s.box("walnut", B, (0.05, D - 0.6, 0.86), (w - 0.05, D - 0.02, 0.92), div=0.3)
        self.put(B, "pot_enamel", 0.7, D - 0.36, 0.92, 1)
        self.put(B, "pot_brass", 1.9, D - 0.36, 0.92, 2)
        self.put(B, "pot_enamel", 3.0, D - 0.36, 0.92, 3)
        for x in (0.95, 1.9, 2.85):
            self.pendant(B, x, 0.32, 1.72, TOP, 0.36)
        for i in range(4):  # petits rideaux du bar
            self.s.quad("noren", B, (0.06 + i * w / 4, 0.0, 1.87), (0.02 + (i + 1) * w / 4, 0.0, 1.87), (0.02 + (i + 1) * w / 4, 0.0, Z1), (0.06 + i * w / 4, 0.0, Z1), uv=st.cell(0), div=0.16)

    def rear(self, L, w, floors, wall, skipz=0.0):
        """Arrière d'immeuble donnant sur la cour."""
        s, r = self.s, self.r
        for f in range(floors):
            z = skipz + f * 2.95
            hs = [(-w / 2 + 0.7, z + 0.95, -w / 2 + 2.1, z + 2.1), (w / 2 - 2.0, z + 1.2, w / 2 - 1.0, z + 2.1)]
            self.facade(wall, L, -w / 2, w / 2, z, z + 2.95, hs, 0.14)
            for i, h in enumerate(hs):
                self.window(L, *h, 0.14, lit=(f + i) % 2 == 0, panes=2 - i)
            self.ac(L, 0.1, z + 0.75, -0.42)
            s.box("alu", L, (-0.35, -0.42, z + 0.68), (0.55, 0, z + 0.73))
        s.pipe("pipe", L, (w / 2 - 0.4, -0.08, 0), (w / 2 - 0.4, -0.08, skipz + floors * 2.95), 0.05, 7)
        s.box("concrete", L, (-w / 2, -0.06, skipz + floors * 2.95), (w / 2, 0.3, skipz + floors * 2.95 + 0.4), div=1)

    def court(self):
        """Cour à ciel ouvert : portiques, sanctuaire et plaques votives."""
        s, r, q = self.s, self.r, self.s.quad
        q("soil", M, (LEFT, DEEP, 0.0), (RIGHT, DEEP, 0.0), (RIGHT, BACK, 0.0), (LEFT, BACK, 0.0), div=0.25)
        # dalles de pierre irrégulières
        for y in np.arange(DEEP + 0.02, 14.2, 0.62):
            for k in (0, 1):
                a = MID - 0.62 + k * 0.63 + r.uniform(-0.03, 0.03)
                s.box("concrete", M @ T(a + 0.3, y + 0.29 + r.uniform(-0.03, 0.03)) @ RZ(r.uniform(-0.05, 0.05)), (-0.29, -0.28, 0), (0.29, 0.28, 0.045 + r.uniform(0, 0.012)), skip="z", div=0.2)
        for i, (x, y) in enumerate(((0.05, 11.2), (-0.35, 11.75), (0.0, 12.3), (-0.62, 12.6), (-0.1, 12.95), (-1.2, 12.35))):
            s.lathe("concrete", M @ T(x, y) @ RZ(i), [(0.3, 0), (0.28, 0.04), (0, 0.045)], 7)
        # murs de clôture, chaperon de tuiles
        H = 2.35
        for a, b in (((LEFT, DEEP), (LEFT, BACK)), ((LEFT, BACK), (RIGHT, BACK)), ((RIGHT, BACK), (RIGHT, DEEP))):
            a, b = np.array(a), np.array(b)
            d = (b - a) / np.linalg.norm(b - a)
            L = M @ T(*a) @ RZ(math.atan2(d[1], d[0]))
            n = np.linalg.norm(b - a)
            q("wood", L, (0, 0, 0), (n, 0, 0), (n, 0, H), (0, 0, H), div=0.25)
            s.box("walnut", L, (0, -0.03, 0.0), (n, 0.0, 0.14), skip="zY", div=0.3)
            q("corrugated", L, (0, -0.26, H - 0.02), (n, -0.26, H - 0.02), (n, 0.05, H + 0.16), (0, 0.05, H + 0.16), div=0.3)
            q("corrugated", L, (n, 0.36, H - 0.02), (0, 0.36, H - 0.02), (0, 0.05, H + 0.16), (n, 0.05, H + 0.16), div=0.6)
            q("walnut", L, (0, 0.0, H - 0.05), (n, 0.0, H - 0.05), (n, -0.26, H - 0.05), (0, -0.26, H - 0.05), div=0.3)
            s.box("walnut", L, (0, -0.28, H - 0.06), (n, -0.25, H), div=0.5)
            for x in np.arange(0.9, n, 1.8):
                s.box("walnut", L, (x - 0.06, -0.05, 0), (x + 0.06, 0, H), skip="zZY", div=0.3)
        # arrière de l'immeuble traversé, puis voisins
        F = M @ T(0, DEEP) @ RZ(math.pi)
        self.facade("plaster", F, -RIGHT, -LEFT, 0, 18.5, [(-X1, 0.0, -X0, TOP)], 0.01)
        s.box("walnut", F, (-X1 - 0.12, -0.06, TOP), (-X0 + 0.12, 0, TOP + 0.14), div=0.3)
        self.rear(M @ T(-5.4, 12.5) @ RZ(math.pi / 2), 8.5, 3, "tile_brown")
        self.rear(M @ T(6.0, 13.5) @ RZ(-math.pi / 2), 8.0, 2, "plaster")
        self.rear(M @ T(-3.7, 18.2), 6.4, 3, "concrete")
        self.rear(M @ T(3.4, 17.5), 7.8, 3, "tile_grey")
        # portiques
        self.torii(M @ T(MID, 9.75), 1.7, 2.3)
        self.torii(M @ T(MID, 13.1), 1.6, 2.2)
        self.torii(M @ T(MID, 13.75), 1.55, 2.1)
        self.rope(M @ T(MID, 13.04), 0, 1.78, 1.35)
        self.shrine(M @ T(MID, 15.2))
        self.stone_lantern(M @ T(2.55, 12.7) @ RZ(0.3), 0.92)
        self.stone_lantern(M @ T(2.55, 14.6) @ RZ(0.2), 0.92)
        self.stone_lantern(M @ T(-2.5, 12.1) @ RZ(0.8), 0.8)
        self.rack(M @ T(RACK["x"], RACK["y"]) @ RZ(RACK["turn"]))
        for x, y, p, k in (
            (-2.65, 14.9, "plant_a", 1.5), (-2.2, 15.6, "calathea", 1.5), (0.2, 15.55, "calathea_b", 1.5), (2.9, 15.6, "plant_b", 1.6), (3.0, 13.6, "calathea", 1.4),
            (3.0, 11.4, "plant_a", 1.35), (2.9, 10.3, "calathea_b", 1.5), (-2.7, 13.3, "calathea_b", 1.3), (-2.8, 11.0, "plant_b", 1.4), (-2.4, 10.1, "calathea", 1.3),
        ):
            self.put(M, p, x, y, 0.0, r.uniform(0, 6), k)
        for x, y, a in ((-3.0, 15.95, 0.0), (3.2, 15.95, 1.0), (3.25, 12.2, 2.0)):  # bambous
            for i in range(6):
                b = M @ T(x + r.uniform(-0.18, 0.18), y + r.uniform(-0.12, 0.12))
                h, l = r.uniform(3.4, 4.8), r.uniform(-0.3, 0.3)
                t = np.linspace(0, 1, 7)[:, None]
                s.tube("wall_green", b, np.hstack([l * t**2, 0.15 * t**2 * (i % 3 - 1), h * t]), 0.021, 6)
                for j in range(34):  # feuilles
                    u = r.uniform(0.42, 1)
                    P = b @ T(l * u * u + r.uniform(-0.28, 0.28), 0.15 * u * u * (i % 3 - 1) + r.uniform(-0.22, 0.22), h * u) @ RZ(r.uniform(0, 6.28)) @ RX(r.uniform(-1.1, -0.3))
                    n = np.array([0, 0, 1.0])
                    c = [(-0.018, 0, 0), (0.018, 0, 0), (0.0, -0.2, 0.0)]
                    s.add("wall_green", P, c, [n] * 3, [(0, 0)] * 3)
                    s.add("wall_green", P, [c[0], c[2], c[1]], [-n] * 3, [(0, 0)] * 3)
        # guirlande de lanternes au-dessus de la cour
        for a, b, n in (((LEFT + 0.1, 10.0, 3.3), (RIGHT - 0.1, 12.4, 3.4), 5), ((RIGHT - 0.1, 13.0, 3.5), (LEFT + 0.1, 15.4, 3.3), 5)):
            a, b = np.array(a), np.array(b)
            s_ = lambda t: a + (b - a) * t - np.array([0, 0, 0.5 * 4 * t * (1 - t) / 2])
            s.tube("cable", M, [s_(t) for t in np.linspace(0, 1, 15)], 0.008, 4)
            for i in range(n):
                p = s_((i + 0.5) / n)
                self.lantern(M @ T(p[0], p[1], p[2] - 0.5) @ S(0.8), 5 if i % 2 else 4)

    def shrine(self, H):
        """Petit sanctuaire : socle de pierre, coffre de bois, toit et corde."""
        s, q = self.s, self.s.quad
        s.box("concrete", H, (-0.85, -0.62, 0), (0.85, 0.7, 0.22), skip="z", div=0.2)
        s.box("concrete", H, (-0.68, -0.4, 0.22), (0.68, 0.62, 0.42), skip="z", div=0.2)
        s.box("concrete", H, (-0.45, -0.85, 0), (0.45, -0.62, 0.11), skip="zY", div=0.2)
        z0, z1 = 0.42, 1.5
        for x in (-0.55, 0.55):
            for y in (-0.3, 0.5):
                s.box("arch", H, (x - 0.045, y - 0.045, z0), (x + 0.045, y + 0.045, z1), div=0.25)
        s.box("arch", H, (-0.62, -0.38, z0), (0.62, 0.56, z0 + 0.07), div=0.2)
        # chambre ouverte, éclairée de l'intérieur
        q("walnut", H, (-0.52, 0.46, z0), (0.52, 0.46, z0), (0.52, 0.46, z1), (-0.52, 0.46, z1), div=0.15)
        q("walnut", H, (-0.52, 0.0, z0), (-0.52, 0.46, z0), (-0.52, 0.46, z1), (-0.52, 0.0, z1), div=0.15)
        q("walnut", H, (0.52, 0.46, z0), (0.52, 0.0, z0), (0.52, 0.0, z1), (0.52, 0.46, z1), div=0.15)
        q("oak", H, (-0.52, 0.46, z1 - 0.02), (0.52, 0.46, z1 - 0.02), (0.52, -0.3, z1 - 0.02), (-0.52, -0.3, z1 - 0.02), div=0.2)
        for k in (-1, 1):
            q("wood", H, (k * 0.57, k * 0.5, z0), (k * 0.57, -k * 0.3, z0), (k * 0.57, -k * 0.3, z1), (k * 0.57, k * 0.5, z1), div=0.2)
            for i in range(5):  # portes à claire-voie, ouvertes
                x = k * (0.27 + i * 0.058)
                s.box("oak", H, (x - 0.009, -0.02, z0 + 0.1), (x + 0.009, 0.005, z1 - 0.12), skip="zZ", div=0.3)
            for z in (z0 + 0.1, z0 + 0.5, z1 - 0.14):
                a, b = sorted((k * 0.26, k * 0.51))
                s.box("oak", H, (a, -0.025, z), (b, 0.01, z + 0.03), div=0.3)
        for i in range(3):  # gradins
            s.box("oak", H, (-0.4, 0.32 - i * 0.1, z0 + 0.07), (0.4, 0.45, z0 + 0.33 - i * 0.09), skip="zY", div=0.15)
        s.lathe("chrome", H @ T(0, 0.38, z0 + 0.52) @ RX(math.pi / 2), [(0.0, -0.012), (0.12, -0.012), (0.125, 0.0), (0.12, 0.012), (0.0, 0.014)], 24)
        for k in (-1, 1):
            self.put(H, "vase_c", k * 0.27, 0.27, z0 + 0.24, 0.5, 0.7)
            s.lathe("bulb", H @ T(k * 0.13, 0.2, z0 + 0.24), [(0.0, 0.0), (0.012, 0.0), (0.012, 0.07), (0.0, 0.1)], 8)
            self.lantern(H @ T(k * 0.62, -0.5, 1.0) @ S(0.72), 5)
        s.box("tube_warm", H, (-0.4, 0.04, z1 - 0.045), (0.4, 0.07, z1 - 0.025), div=9)
        self.gable(H @ T(0, 0.08), 1.3, 1.0, z1 + 0.02, 0.5)
        q("walnut", H, (-0.6, -0.36, z1 - 0.1), (0.6, -0.36, z1 - 0.1), (0.6, -0.36, z1 + 0.05), (-0.6, -0.36, z1 + 0.05), div=0.2)
        self.rope(H @ T(0, -0.42), 0, z1 - 0.02, 1.1, 0.055)
        # tronc à offrandes
        O = H @ T(0, -0.42)
        s.box("oak", O, (-0.32, -0.13, 0.42), (0.32, 0.1, 0.68), skip="zZ", div=0.15)
        for i in range(7):
            s.box("walnut", O, (-0.32, -0.12 + i * 0.033, 0.665), (0.32, -0.105 + i * 0.033, 0.69), div=0.3)

    def rack(self, R):
        """Portique où pendent les plaques ; celles-ci sont dessinées par le site."""
        s = self.s
        for x in (-1.0, 1.0):
            s.box("arch", R, (x - 0.05, -0.05, 0.05), (x + 0.05, 0.05, 2.18), div=0.25)
            s.box("concrete", R, (x - 0.13, -0.18, 0), (x + 0.13, 0.18, 0.09), skip="z", div=0.2)
        for z in (0.42, 0.98, 1.54, 2.1):
            s.box("arch", R, (-1.05, -0.025, z - 0.025), (1.05, 0.025, z + 0.025), div=0.25)
        for z in (0.98, 1.54, 2.1):
            for x in (-0.46, 0.46):
                s.lathe("metal_dark", R @ T(x, -0.03, z) @ RX(math.pi / 2), [(0.008, 0), (0.008, 0.05), (0.016, 0.05), (0, 0.06)], 7)
        self.gable(R, 2.2, 0.44, 2.2, 0.24, 0.12)
        s.box("bulb", R, (-0.9, -0.33, 2.16), (0.9, -0.3, 2.18), div=9)
        s.box("walnut", R, (-0.95, -0.36, 2.15), (0.95, -0.335, 2.2), div=0.5)


r = Alley(props)
r.r = random.Random(4)
r.mouth()
r.passage()
r.court()
data = {k: r.s.merged(k) for k in r.s.parts}
log("triangles", sum(len(d[0]) for d in data.values()) // 3, {k: len(d[0]) // 3 for k, d in sorted(data.items(), key=lambda e: -len(e[1][0]))[:14]})
objs = {k: make_object(k, *d) for k, d in data.items()}
for k in ("noren",):  # même image que le reste de l'atlas
    objs[k].data.materials[0] = material("misc")

# --- la rue autour, telle qu'elle a été cuite, moins le rideau de fer percé --------------------
EMIT.update(STREET_EMIT)
npz = np.load(OUT / "street.npz")
inv = np.linalg.inv(M)
for k in sorted({n.split("|")[0] for n in npz.files}):
    if k == "ground":
        continue
    p, n, u = (npz[f"{k}|{c}"] for c in "pnu")
    c = p.reshape(-1, 3, 3).mean(1)
    l = c @ inv[:3, :3].T + inv[:3, 3]
    hole = (l[:, 0] > X0) & (l[:, 0] < X1) & (l[:, 1] > -0.4) & (l[:, 1] < 8) & (l[:, 2] < TOP)
    keep = np.repeat((np.linalg.norm(l - [1, 5, 4], axis=1) < 26) & ~hole, 3)
    if keep.any():
        make_object(k, p[keep], n[keep], u[keep])
log("voisinage")

exec(part("# --- ciel", "if args.preview or args.front"))
sc.cycles.max_bounces, sc.cycles.diffuse_bounces = 7, 6
if args.preview is not None:
    cy.samples, cy.use_denoising = 24, True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(52)
    VIEW = dict(rue=((2.6, -4.6, 1.62), (1.2, 3, 1.4)), passage=((1.3, 0.6, 1.62), (1.0, 6, 1.4)), bar=((1.75, 3.0, 1.62), (-0.5, 5.2, 1.4)), cour=((MID, 8.3, 1.62), (0.9, 14, 1.3)), plaques=((0.1, 11.2, 1.55), (-0.5, 13.8, 1.35)))
    from mathutils import Vector

    for name in args.preview or VIEW:
        a, b = ((M @ np.array([*v, 1]))[:3] for v in VIEW[name])
        cam.matrix_world = Matrix.Translation(a) @ (Vector(b) - Vector(a)).to_track_quat("-Z", "Y").to_matrix().to_4x4()
        sc.render.filepath = str(OUT / f"alley_{name}.png")
        bpy.ops.render.render(write_still=True)
        log("aperçu", name)
    sys.exit()

# --- cuisson et export -----------------------------------------------------------------------
cy.use_denoising = False
bk = sc.render.bake
bk.use_pass_direct = bk.use_pass_indirect = True
bk.use_pass_color = False
exec(part("def select", "light = {}"))
light = {}
for k, o in objs.items():
    if k in UNLIT or k == "chrome":
        continue
    a = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    o.data.color_attributes.active_color = a
    select(o)
    cy.samples = args.samples // 3 if k.startswith("scan") else args.samples
    bpy.ops.object.bake(type="DIFFUSE", target="VERTEX_COLORS")
    c = np.empty(len(o.data.loops) * 4, np.float32)
    o.data.color_attributes["bake"].data.foreach_get("color", c)
    p, n, _ = data[k]
    _, i_ = np.unique(np.round(np.hstack([p * 500, n * 20])).astype(np.int64), axis=0, return_inverse=True)
    i_ = i_.ravel()
    c = c.reshape(-1, 4)[:, :3]
    light[k] = np.stack([np.bincount(i_, c[:, j]) / np.bincount(i_) for j in range(3)], 1)[i_].astype(np.float32)
    log("cuit", k, light[k].mean(0).round(3))

import daylight  # noqa: E402

day = daylight.bake(sc, {k: o for k, o in objs.items() if k not in UNLIT - {"window"} and k != "chrome"}, data, args.samples // 3)
exsrc = (HERE / "export.py").read_text()
exec(exsrc[exsrc.index("def view(") : exsrc.index("def tex(")] + exsrc[exsrc.index("def unbury") : exsrc.index("def write_glb")])
blob = bytearray()
views, accs, materials, meshes, nodes = [], [], [], [], []
for k, (p, n, u) in sorted(data.items()):
    materials.append(dict(name=k))
    C = light.get(k)
    if C is not None:
        C = even(p, n, C, 0.32) if k == "soil" else unbury(p, C)
    add_mesh(k, p, n, u, C, day.get(k))
while len(blob) % 4:
    blob.append(0)
g = dict(
    asset=dict(version="2.0", generator="portfolio/scripts/world"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
    materials=materials, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))],
)
j = json.dumps(g).encode()
j += b" " * (-len(j) % 4)
(OUT / "alley.glb").write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + blob)
log("terminé : reste à compresser, voir optimize.sh")
