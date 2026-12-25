"""Modélise la rue. Repère : X latéral, Y dans le sens de la marche, Z vers le haut (mètres)."""
import math
import random

import numpy as np

from geometry import RX, RZ, S, Scene, T
from shops import HOURS, OPEN, THEME, Shops

HALF = 3.9  # demi-largeur entre façades
END = 113.0  # façade qui ferme la rue
Y0, Y1 = -16.0, 128.0

# Arrêts de caméra : un par chapitre du site, dans l'ordre de lib/world.ts.
STOPS = dict(hero=-9.5, sivat=12.0, onbo=27.0, rinku=42.0, about=56.0, services=70.0, parcours=85.5, contact=101.5)


def cx(y):
    return 5.0 * math.sin(y / 24.0)


def frame(y, u=0.0):
    """Repère local de la rue à l'abscisse y, décalé latéralement de u."""
    a = math.atan(-5.0 / 24.0 * math.cos(y / 24.0))
    return T(cx(y), y) @ RZ(a) @ T(u)


TILES = dict(
    tile_white=1.2, tile_brown=2.4, tile_grey=1.6, mosaic=1.0, brick=1.6, concrete=3.0, concrete_dark=3.0,
    plaster=2.6, corrugated=1.4, wood=1.6, shutter=2.4, pavement=2.4, alu=1.0, metal_dark=1.0, white=1.0,
    parquet=1.5, terrazzo=1.6, oak=1.1, walnut=1.1,
    wall_cream=1.9, wall_green=1.9, wall_red=1.9, wall_blue=1.9,
)

# Cellules de l'atlas des enseignes (u0, v0), (u1, v1), origine en bas à gauche.
def sign_v(i):
    return ((i * 204 + 1) / 2048, 1 - 999 / 2048), ((i * 204 + 203) / 2048, 1 - 1 / 2048)


def sign_h(i):
    x, y = i % 3 * 682, 1000 + i // 3 * 174
    return ((x + 1) / 2048, 1 - (y + 173) / 2048), ((x + 681) / 2048, 1 - (y + 1) / 2048)


def cell(i, n=4, pad=0.004):
    x, y = i % n, i // n
    return (x / n + pad, 1 - (y + 1) / n + pad), ((x + 1) / n - pad, 1 - y / n - pad)


WARM = [0, 2, 3, 5, 7, 12]
COOL = [1, 4, 6, 8, 13]
DARK = [9, 10, 14, 15, 11, 9, 10]
SLAT = 0.077  # hauteur d'une lame de rideau de fer
TILE = lambda t: np.where(t < 0.34, np.sin(np.pi * np.minimum(t / 0.34, 1)), -0.22 * np.sin(np.pi * np.maximum(t - 0.34, 0) / 0.66))  # tuile en S


class Street(Shops):
    def __init__(self, props):
        self.s = Scene(TILES)
        self.r = random.Random(20)
        self.props = props
        self.panels = {}
        self.d = random.Random(31)  # tirages des détails ajoutés ensuite
        self.q = random.Random(7)  # tirages propres aux boutiques : la rue ne bouge pas quand on les retouche
        self.panes = []  # vitres, tracées par le site avec leurs reflets

    # --- éléments de façade ------------------------------------------------
    def prop(self, name, M):
        for mat, pos, nor, uv in self.props[name]:
            self.s.add(mat, M, pos, nor, uv)

    def facade(self, mat, M, x0, x1, z0, z1, holes, depth=0.2):
        """Mur percé d'ouvertures, avec tableaux."""
        xs = sorted({x0, x1, *[h[0] for h in holes], *[h[2] for h in holes]})
        zs = sorted({z0, z1, *[h[1] for h in holes], *[h[3] for h in holes]})
        for a, b in zip(xs, xs[1:]):
            for c, d in zip(zs, zs[1:]):
                mx, mz = (a + b) / 2, (c + d) / 2
                if any(h[0] < mx < h[2] and h[1] < mz < h[3] for h in holes):
                    continue
                self.s.quad(mat, M, (a, 0, c), (b, 0, c), (b, 0, d), (a, 0, d))
        for a, c, b, d in holes:
            q = self.s.quad
            q(mat, M, (a, 0, c), (a, depth, c), (a, depth, d), (a, 0, d))
            q(mat, M, (b, depth, c), (b, 0, c), (b, 0, d), (b, depth, d))
            q(mat, M, (a, depth, d), (b, depth, d), (b, 0, d), (a, 0, d))
            q("alu", M, (a, 0, c), (b, 0, c), (b, depth, c), (a, depth, c))

    def window(self, M, x0, z0, x1, z1, depth=0.2, lit=None, panes=2, mat="alu"):
        r, f = self.r, 0.045
        b = lambda a, c, d, e: self.s.box(mat, M, (a, depth - 0.07, c), (d, depth, e), skip="Y", div=1.6)
        b(x0, z0, x1, z0 + f)
        b(x0, z1 - f, x1, z1)
        b(x0, z0 + f, x0 + f, z1 - f)
        b(x1 - f, z0 + f, x1, z1 - f)
        lit = r.random() < 0.48 if lit is None else lit
        k = r.choice(r.choice([WARM, WARM, COOL])) if lit else r.choice(DARK)
        w = (x1 - x0) / panes
        for i in range(panes):
            a = x0 + i * w
            if i:
                b(a - f / 2, z0 + f, a + f / 2, z1 - f)
            (u0, v0), (u1, v1) = cell(k)
            if panes > 1 and k in (5, 6, 7, 8, 13):
                u0, u1 = u0 + (u1 - u0) * i / panes, u0 + (u1 - u0) * (i + 1) / panes
            y = depth - 0.02 - 0.015 * (i % 2)
            self.s.quad("window", M, (a, y, z0), (a + w, y, z0), (a + w, y, z1), (a, y, z1), uv=((u0, v0), (u1, v1)), div=9)

    def lightbox(self, M, w, h, uv, d=0.22, both=False, mat="sign", case="metal_dark"):
        """Caisson lumineux centré en bas : face avant vers -Y."""
        s = self.s
        s.box(case, M, (-w / 2, 0, 0), (w / 2, d, h), skip="yY" if both else "y")
        e = 0.035
        for (a, b, c, g) in ((-w / 2, 0, w / 2, e), (-w / 2, h - e, w / 2, h), (-w / 2, e, -w / 2 + e, h - e), (w / 2 - e, e, w / 2, h - e)):
            s.box(case, M, (a, -0.02, b), (c, 0.0, g), skip="Y", div=1.6)
            if both:
                s.box(case, M, (a, d, b), (c, d + 0.02, g), skip="y", div=1.6)
        if mat:
            s.quad(mat, M, (-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h), uv=uv, div=9)
            if both:
                s.quad(mat, M, (w / 2, d, 0), (-w / 2, d, 0), (-w / 2, d, h), (w / 2, d, h), uv=uv, div=9)

    def blade(self, M, x, z, i, w=0.62, h=3.0):
        """Enseigne drapeau, perpendiculaire à la façade, lisible des deux côtés."""
        B = M @ T(x, -0.12 - w / 2, z) @ RZ(math.pi / 2)
        self.lightbox(B, w, h, sign_v(i), d=0.2, both=True)
        for k in (0.25, h - 0.25):
            self.s.box("metal_dark", M, (x - 0.13, -0.14, z + k - 0.03), (x - 0.07, 0.02, z + k + 0.03))

    def panel(self, key, M, w, h, d=0.2, both=False):
        """Surface dont le contenu est dessiné par le site à partir de lib/content.ts."""
        self.lightbox(M, w, h, None, d=d, mat=None, both=False)
        self.panels[key] = dict(M=M @ T(0, -0.004, 0), w=w, h=h)

    # --- détails de construction -----------------------------------------------
    def sill(self, M, x0, x1, z):
        """Appui de fenêtre, en pente et en saillie."""
        self.s.box("concrete", M, (x0 - 0.05, -0.055, z - 0.065), (x1 + 0.05, 0.03, z - 0.004), skip="Y", bevel=0.01)

    def guard(self, M, x0, x1, z):
        """Garde-corps de fenêtre."""
        for k in (0.1, 0.24, 0.38):
            self.s.pipe("alu", M, (x0 - 0.02, -0.1, z + k), (x1 + 0.02, -0.1, z + k), 0.011, 7)
        for x in (x0 + 0.03, x1 - 0.03):
            self.s.box("alu", M, (x - 0.012, -0.112, z + 0.05), (x + 0.012, -0.09, z + 0.42), div=1)
            self.s.pipe("alu", M, (x, -0.1, z + 0.24), (x, 0.0, z + 0.24), 0.009, 5)

    def tiled_roof(self, M, x0, x1, y0, z0, y1, z1):
        """Toit de tuiles : cinq rangs détaillés au bord, le reste d'un seul tenant."""
        s, n = self.s, 5
        k = max(1, round((x1 - x0) / 0.27))
        at = lambda t: (y0 + (y1 - y0) * t, z0 + (z1 - z0) * t)
        step = 0.062
        for i in range(n + 1):
            (a, b), (c, d) = at(i * step), at((i + 1) * step if i < n else 1)
            s.wave("kawara", M, (x0, a, b + 0.03), (x1, a, b + 0.03), (x1, c, d), (x0, c, d), 0.27, 0.05, rows=1, seg=8, shape=TILE)
            s.quad("kawara", M, (x0, a, b), (x1, a, b), (x1, a, b + 0.035), (x0, a, b + 0.035))
        for i in range(k):  # abouts ronds
            x = x0 + (x1 - x0) * (i + 0.17) / k
            s.lathe("kawara", M @ T(x, y0 + 0.012, z0 + 0.034) @ RX(math.pi / 2), [(0.05, 0), (0.05, 0.022), (0.038, 0.026), (0.034, 0.018), (0, 0.022)], 12)

    def drain(self, M, x, H):
        """Descente d'eau : cuvette, manchons, colliers et coude."""
        s = self.s
        s.pipe("pipe", M, (x, -0.09, 0.2), (x, -0.09, H), 0.05, 12)
        s.tube("pipe", M, [(x, -0.09, 0.24), (x, -0.095, 0.17), (x, -0.13, 0.11), (x, -0.19, 0.08)], 0.052, 12)
        for z in np.arange(1.2, H, 2.2):
            s.lathe("pipe", M @ T(x, -0.09, z + 0.3), [(0.05, 0), (0.059, 0.004), (0.059, 0.085), (0.05, 0.09)], 12)
            s.lathe("metal_dark", M @ T(x, -0.09, z), [(0.051, 0), (0.056, 0.0), (0.056, 0.03), (0.051, 0.03)], 12)
            s.box("metal_dark", M, (x - 0.012, -0.045, z), (x + 0.012, 0, z + 0.03), skip="Y")

    def meter(self, M, x, z):
        """Compteur électrique sous son globe, coffret et gaines."""
        s = self.s
        s.box("alu", M, (x - 0.13, -0.1, z), (x + 0.13, 0, z + 0.42), skip="Y")
        D = M @ T(x, -0.1, z + 0.27) @ RX(math.pi / 2)
        s.lathe("metal_dark", D, [(0.098, 0), (0.098, 0.03), (0.09, 0.036)], 20)
        s.lathe("chrome", D, [(0.088, 0.03), (0.086, 0.042), (0.07, 0.05), (0.04, 0.054), (0, 0.055)], 20)
        s.box("white", M, (x - 0.06, -0.104, z + 0.05), (x + 0.06, -0.099, z + 0.12), skip="Y", div=1)
        s.pipe("alu", M, (x + 0.07, -0.05, 0.02), (x + 0.07, -0.05, z), 0.016, 8)
        s.pipe("alu", M, (x - 0.05, -0.05, z + 0.42), (x - 0.05, -0.05, 2.62), 0.02, 8)

    def hood(self, M, x, z):
        """Bouche de ventilation à capuchon."""
        D = M @ T(x, 0, z) @ RX(math.pi / 2)
        self.s.lathe("alu", D, [(0.1, 0), (0.1, 0.012), (0.082, 0.016), (0.082, 0.05), (0.074, 0.085), (0.05, 0.108), (0, 0.116)], 18)
        self.s.box("rubber", M, (x - 0.06, -0.1, z - 0.086), (x + 0.06, -0.02, z - 0.072), div=1)

    def aerial(self, M):
        """Antenne râteau."""
        s = self.s
        s.pipe("alu", M, (0, 0, 0), (0, 0, 2.4), 0.018, 6)
        s.pipe("alu", M, (0, -0.7, 2.2), (0, 0.6, 2.2), 0.012, 5)
        for i in range(9):
            q = 0.34 - i * 0.02
            s.pipe("alu", M, (-q, -0.66 + i * 0.15, 2.2), (q, -0.66 + i * 0.15, 2.2), 0.006, 4)

    def dish(self, M):
        """Parabole tournée vers le ciel."""
        s, D = self.s, M @ RX(math.pi / 2 - 0.6)
        s.lathe("white", D, [(0.0, 0.0), (0.1, 0.012), (0.18, 0.04), (0.225, 0.07), (0.23, 0.068)], 24)
        s.lathe("white", D @ T(0, 0, 0) @ RX(math.pi), [(0.23, -0.068), (0.18, -0.036), (0.1, -0.008), (0, 0.004)], 24)
        s.pipe("metal_dark", D, (0, 0.2, 0.06), (0, 0.05, 0.3), 0.008, 5)
        s.lathe("metal_dark", D @ T(0, 0.05, 0.27), [(0, 0), (0.03, 0.01), (0.03, 0.06), (0, 0.07)], 10)
        s.pipe("metal_dark", M, (0, 0.05, 0), (0, 0.12, -0.35), 0.015, 6)

    def laundry(self, M, x0, x1, z):
        """Linge sur sa perche."""
        s, d = self.s, self.d
        s.pipe("alu", M, (x0, -0.62, z), (x1, -0.62, z), 0.013, 7)
        x = x0 + 0.1
        while x < x1 - 0.5:
            w, h = d.uniform(0.32, 0.62), d.uniform(0.45, 0.8)
            mat = d.choice(["white", "wall_cream", "wall_blue", "white", "wall_red"])
            for y, turn in ((-0.636, 1), (-0.604, -1)):
                a, b = (x, x + w) if turn > 0 else (x + w, x)
                s.wave(mat, M, (a, y, z - h), (b, y, z - h), (b, y, z + 0.012), (a, y, z + 0.012), w / d.choice([2, 3]), 0.022, rows=3, seg=6)
            x += w + d.uniform(0.06, 0.4)

    def dress(self, M, w, floors, gh, fh, H, style, ground):
        """Ce qui s'accroche aux murs avec les années : gaines, bouches, caméras, lampes, linge."""
        s, d = self.s, self.d
        y = -0.028
        for i, z in enumerate((gh - 0.16, gh - 0.2)):  # câbles courant sur le bandeau
            t = np.linspace(-w / 2, w / 2, 13)
            s.tube("cable", M, np.stack([t, 0 * t + y - 0.012 * i, z - 0.03 * np.abs(np.sin(t * 2.1 + i))], 1), 0.009, 5)
        a = d.uniform(-w / 2 + 0.5, w / 2 - 0.5)
        s.box("alu", M, (a - 0.09, -0.075, gh - 0.27), (a + 0.09, 0, gh - 0.1), skip="Y", bevel=0.008)
        if style != "house":
            c = d.choice([-1, 1]) * (w / 2 - 0.32)
            s.pipe("pipe", M, (c, -0.03, gh - 0.1), (c, -0.03, H), 0.017, 7)
            for z in np.arange(gh + 0.5, H, 1.3):
                s.box("metal_dark", M, (c - 0.03, -0.05, z), (c + 0.03, 0, z + 0.018), skip="Y")
        for f in range(floors):
            z = gh + f * fh
            for _ in range(d.choice([0, 1, 1, 2])):
                self.hood(M, d.choice([-1, 1]) * (w / 2 - d.uniform(0.42, 0.62)), z + d.uniform(2.42, 2.6))
            if style == "balcony":
                if d.random() < 0.55:
                    self.laundry(M, -w / 2 + 0.5, w / 2 - d.uniform(0.6, w * 0.45), z + 1.95)
                if d.random() < 0.4:
                    self.dish(M @ T(d.uniform(-w / 3, w / 3), -0.98, z + 1.38))
                for _ in range(d.choice([0, 1, 2, 3])):
                    self.prop("plant", M @ T(d.uniform(-w / 2 + 0.5, w / 2 - 0.5), -0.68, z) @ RZ(d.uniform(0, 6)) @ S(d.uniform(1.4, 2.3)))
        if ground == "shutter":
            self.prop("wall_lamp", M @ T(-w / 2 + 0.17, -0.09, 2.75))
        elif d.random() < 0.5:
            self.prop("cctv", M @ T(d.choice([-1, 1]) * (w / 2 - 0.28), -0.16, gh - 0.62))

    def ac(self, M, x, z, y=-0.55):
        self.prop("ac_rust" if self.d.random() < 0.35 else "ac", M @ T(x, y, z))
        h = 0.42 + self.d.random() * 0.3  # liaisons gainées qui rentrent dans le mur, et leur goulotte
        self.s.tube("white", M, [(x + 0.4, y + 0.12, z + 0.16), (x + 0.5, y + 0.16, z + 0.17), (x + 0.545, y + 0.3, z + 0.24), (x + 0.55, -0.045, z + 0.36), (x + 0.55, -0.04, z + 0.36 + h), (x + 0.55, 0.02, z + 0.42 + h)], 0.026, 8)
        self.s.tube("pipe", M, [(x + 0.36, y + 0.2, z + 0.03), (x + 0.42, y + 0.24, z - 0.02), (x + 0.44, -0.03, z - 0.08), (x + 0.44, -0.025, z - 0.9)], 0.009, 6)

    def balcony(self, M, x0, x1, z, kind):
        s, d = self.s, 0.95
        s.box("concrete", M, (x0, -d, z - 0.14), (x1, 0, z), skip="Y")
        if kind == "solid":
            s.box("plaster", M, (x0, -d, z), (x1, -d + 0.09, z + 1.0))
            s.box("alu", M, (x0, -d - 0.02, z + 1.0), (x1, -d + 0.11, z + 1.06))
        else:
            s.box("metal_dark", M, (x0, -d, z + 1.04), (x1, -d + 0.05, z + 1.1))
            s.box("metal_dark", M, (x0, -d, z + 0.08), (x1, -d + 0.04, z + 0.12))
            n = int((x1 - x0) / 0.13)
            for i in range(n + 1):
                x = x0 + (x1 - x0 - 0.02) * i / n
                s.box("metal_dark", M, (x, -d + 0.01, z + 0.1), (x + 0.02, -d + 0.03, z + 1.05), skip="zZ", div=2)
        for x in (x0, x1 - 0.05):
            s.box("plaster" if kind == "solid" else "metal_dark", M, (x, -d + 0.05, z + (0 if kind == "solid" else 0.98)), (x + 0.05, 0, z + 1.04))

    # --- rez-de-chaussée -----------------------------------------------------
    def room(self, M, x0, x1, h, depth, wall, floor):
        """Hall d'entrée peu profond."""
        q, y0, f = self.s.quad, 0.12, 0.062  # au ras du sol fini, pour ne pas cuire de sommets enterrés
        q(floor, M, (x0, y0, 0.06), (x1, y0, 0.06), (x1, depth, 0.06), (x0, depth, 0.06))
        q("white", M, (x0, depth, h), (x1, depth, h), (x1, y0, h), (x0, y0, h))
        q(wall, M, (x0, y0, f), (x0, depth, f), (x0, depth, h), (x0, y0, h))
        q(wall, M, (x1, depth, f), (x1, y0, f), (x1, y0, h), (x1, depth, h))
        q(wall, M, (x0, depth, f), (x1, depth, f), (x1, depth, h), (x0, depth, h))
        x = (x0 + x1) / 2
        self.s.box("tube", M, (x - 0.09, 0.5, h - 0.06), (x + 0.09, depth - 0.3, h - 0.01), skip="Z", div=9)

    def glazing(self, M, x0, x1, z0, z1, n, mat="alu", y=0.05):
        f = 0.05
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            self.s.box(mat, M, (x - f / 2, y - 0.04, z0), (x + f / 2, y + 0.04, z1))
        for z in (z0, z1 - f):
            self.s.box(mat, M, (x0, y - 0.04, z), (x1, y + 0.04, z + f))
        self.panes.append(dict(M=M @ T((x0 + x1) / 2, y, z0), w=x1 - x0, h=z1 - z0))

    def fascia(self, M, w, z, i, h=0.95, y=-0.24):
        fw = min(w - 0.5, h * 3.92)
        self.lightbox(M @ T(0, y, z), fw, h, sign_h(i), d=-y)

    def g_shutter(self, M, w, h, sign):
        x = w / 2 - 0.35
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-x, 0.0, x, 2.6)], 0.16)
        slat = lambda t: np.sin(np.pi * t) ** 0.6
        self.s.wave("shutter", M, (x, 0.14, 0.09), (x, 0.14, 2.6), (-x, 0.14, 2.6), (-x, 0.14, 0.09), SLAT, 0.013, rows=math.ceil(4 * x / 0.9), seg=4, shape=slat, turn=True)
        self.s.box("metal_dark", M, (-x, -0.16, 2.5), (x, 0.14, 2.78))
        self.s.box("alu", M, (-x, 0.1, 0.01), (x, 0.15, 0.1), skip="Y", bevel=0.008)
        for a in (-x + 0.03, 0, x - 0.03):  # glissières
            self.s.box("alu", M, (a - 0.035, 0.075, 0), (a + 0.035, 0.15, 2.5), skip="Y", bevel=0.007)
        for a in (-x / 2, x / 2):  # serrure et poignée
            self.s.box("metal_dark", M, (a - 0.07, 0.085, 0.035), (a + 0.07, 0.1, 0.075), skip="Y", bevel=0.005)
            self.s.lathe("chrome", M @ T(a, 0.118, 0.55) @ RX(math.pi / 2), [(0.02, 0), (0.02, 0.012), (0.012, 0.016), (0, 0.016)], 12)
        if sign is not None:
            self.fascia(M, w, 2.85, sign, 0.8)
        for k in range(self.r.randint(1, 3)):
            i = self.r.choice([6, 7, 8, 9, 10, 11])
            px = self.r.uniform(-x, x - 0.6)
            self.s.quad("misc", M, (px, 0.125, 1.1), (px + 0.45, 0.125, 1.1), (px + 0.45, 0.125, 1.72), (px, 0.125, 1.72), uv=cell(i), div=9)

    def g_shop(self, M, w, h, sign):
        """Vitrine sur toute la largeur, porte dans la dernière travée ; l'intérieur suit l'enseigne."""
        x, s = w / 2 - 0.25, self.s
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-x, 0.12, x, 2.55)], 0.12)
        self.r.random()
        mat = "alu" if sign in (4, 6, 12, 17) else "metal_dark"
        self.glazing(M, -x, x, 0.12, 2.55, 4, mat)
        a = x / 2  # la porte occupe la dernière travée
        self.door(M, a, x, 2.55, mat)
        self.sticker(M, OPEN, a + 0.62, 1.55, 0.4, 0.4)
        self.sticker(M, HOURS, a - 0.35, 0.5, 0.34, 0.34)
        getattr(self, "t_" + THEME[sign])(M, x, 3.3, 2.6, (a + x) / 2)
        self.fascia(M, w, 2.72, sign, 0.86)
        for k in range(2):  # petites affiches collées à l'intérieur de la porte
            self.r.uniform(-x, x - 0.7)
            s.quad("misc", M, (x - 0.55, 0.045, 0.45 + 0.32 * k), (x - 0.34, 0.045, 0.45 + 0.32 * k), (x - 0.34, 0.045, 0.74 + 0.32 * k), (x - 0.55, 0.045, 0.74 + 0.32 * k), uv=cell(self.r.choice([6, 8, 9, 10])), div=9)

    def g_izakaya(self, M, w, h, sign, cloth=0):
        s, x = self.s, w / 2 - 0.2
        self.facade("wood", M, -w / 2, w / 2, 0, h, [(-x, 0.55, x - 1.5, 2.2), (x - 1.35, 0.04, x, 2.2)], 0.12)
        self.t_izakaya(M, x, 3.1, 2.5, x - 0.67)
        self.panes.append(dict(M=M @ T(-0.75, 0.07, 0.55), w=2 * x - 1.5, h=1.65))
        n = int((2 * x - 1.5) / 0.16)
        for i in range(n + 1):  # claustra
            a = -x + (2 * x - 1.5) * i / n
            s.box("wood", M, (a - 0.02, 0.0, 0.55), (a + 0.02, 0.05, 2.2), skip="zZ")
        for i in range(3):  # noren
            a = x - 1.35 + i * 0.45
            s.box("misc", M, (a + 0.01, -0.06, 1.5), (a + 0.44, -0.045, 2.15), uvs=dict(y=cell(cloth), Y=cell(cloth)), skip="xXzZ", div=0.25)
        s.pipe("wood", M, (x - 1.45, -0.05, 2.17), (x + 0.1, -0.05, 2.17), 0.018)
        # auvent de tuiles métalliques
        s.wave("awning", M, (-w / 2, -0.9, 2.35), (w / 2, -0.9, 2.35), (w / 2, 0, 2.73), (-w / 2, 0, 2.73), 0.105, 0.017, rows=3)
        s.pipe("metal_dark", M, (-w / 2, -0.93, 2.31), (w / 2, -0.93, 2.31), 0.035, 9)
        for i in range(3):  # équerres
            a = (i - 1) * (w / 2 - 0.12)
            s.pipe("metal_dark", M, (a, -0.04, 2.02), (a, -0.8, 2.3), 0.014, 6)
        s.quad("wood", M, (-w / 2, 0, 2.66), (w / 2, 0, 2.66), (w / 2, -0.85, 2.3), (-w / 2, -0.85, 2.3))
        s.box("metal_dark", M, (-w / 2, -0.88, 2.29), (w / 2, -0.84, 2.37))
        for i in range(max(2, int(w / 1.1))):
            self.lantern(M @ T(-w / 2 + 0.55 + i * 1.05, -0.62, 1.72), 4 if i % 4 != 3 else 5)
        self.fascia(M, w, 2.8, sign, 0.78, y=-0.18)

    def g_entry(self, M, w, h, sign):
        s = self.s
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-w / 2 + 0.5, 0.0, -w / 2 + 2.1, 2.45), (-w / 2 + 2.7, 1.0, w / 2 - 0.5, 2.3)], 0.25)
        a, b = -w / 2 + 0.5, -w / 2 + 2.1
        self.room(M, a, b, 2.45, 3.0, "tile_white", "pavement")
        for i in range(6):
            s.box("concrete", M, (a, 1.0 + i * 0.28, 0.06), (b, 3.0, 0.24 + i * 0.18), skip="Yz")
        for i in range(6):  # boîtes aux lettres
            p, z = b + 0.1 + i % 2 * 0.225, 1.13 + i // 2 * 0.25
            s.box("alu", M, (p, -0.13, z), (p + 0.215, 0, z + 0.24), skip="Y", bevel=0.006)
            s.box("rubber", M, (p + 0.03, -0.133, z + 0.175), (p + 0.185, -0.129, z + 0.2), skip="Y", div=1)
            s.box("white", M, (p + 0.05, -0.134, z + 0.1), (p + 0.165, -0.13, z + 0.135), skip="Y", div=1)
            s.lathe("chrome", M @ T(p + 0.107, -0.128, z + 0.05) @ RX(math.pi / 2), [(0.012, 0), (0.012, 0.008), (0, 0.01)], 8)
        self.prop("wall_lamp", M @ T(b + 0.33, -0.09, 2.05))
        self.window(M, -w / 2 + 2.7, 1.0, w / 2 - 0.5, 2.3, 0.25, lit=True, panes=3)
        s.box("concrete", M, (a - 0.15, -0.7, 2.6), (b + 0.15, 0, 2.74))
        s.box("tube", M, (a + 0.4, -0.45, 2.55), (b - 0.4, -0.35, 2.6), div=9)
        if sign is not None:
            self.fascia(M @ T(1.0), w - 2, 2.75, sign, 0.75)

    def g_project(self, M, w, h, key):
        """Boutique d'un projet : bandeau, vitrine et écran, tous dessinés par le site."""
        s, x = self.s, w / 2 - 0.3
        self.facade("metal_dark", M, -w / 2, w / 2, 0, h, [(-x, 0.25, x, 2.6)], 0.12)
        getattr(self, "t_" + key)(M, x, 3.4, 2.65, 0)
        self.glazing(M, -x, x, 0.25, 2.6, 3, "metal_dark")
        self.panel(f"{key}:fascia", M @ T(0, -0.26, 2.72), w - 0.9, 0.98, d=0.26)
        self.panel(f"{key}:screen", M @ T(0, 0.9, 0.735), 2.2, 1.24, d=0.06)

    # --- immeubles -------------------------------------------------------------
    def building(self, M, w, floors, style, wall, ground, depth=9.0, **kw):
        s, r = self.s, self.r
        self.wall = wall
        gh, fh = 3.75, 2.95
        H = gh + floors * fh
        getattr(self, "g_" + ground[0])(M, w, gh, *ground[1:])
        for f in range(floors):
            z = gh + f * fh
            if style == "flat":  # immeuble de commerces
                n = max(1, int(w / 2.3))
                hs, step = [], w / n
                for i in range(n):
                    c = -w / 2 + step * (i + 0.5)
                    hs.append((c - step * 0.34, z + 0.85, c + step * 0.34, z + 2.35))
                self.facade(wall, M, -w / 2, w / 2, z, z + fh, hs)
                for a in hs:
                    self.window(M, *a)
                    self.sill(M, a[0], a[2], a[1])
                    if self.d.random() < 0.3:
                        self.guard(M, a[0], a[2], a[1])
                s.box("concrete", M, (-w / 2, -0.06, z - 0.09), (w / 2, 0, z + 0.05), skip="Y")
            elif style == "ribbon":  # bureaux
                hs = [(-w / 2 + 0.25, z + 0.8, w / 2 - 0.25, z + 2.5)]
                self.facade(wall, M, -w / 2, w / 2, z, z + fh, hs, 0.12)
                self.sill(M, hs[0][0], hs[0][2], hs[0][1])
                n = max(3, int(w / 1.25))
                lit = r.random() < 0.6
                for i in range(n):
                    a = hs[0][0] + (hs[0][2] - hs[0][0]) * i / n
                    self.window(M, a, z + 0.8, a + (hs[0][2] - hs[0][0]) / n, z + 2.5, 0.12, lit=lit and r.random() < 0.85, panes=1, mat="metal_dark")
            elif style == "balcony":
                hs = [(-w / 2 + 0.5, z + 0.05, -w / 2 + 2.6, z + 2.2)]
                if w > 5.6:
                    hs.append((w / 2 - 2.6, z + 0.05, w / 2 - 0.5, z + 2.2))
                self.facade(wall, M, -w / 2, w / 2, z, z + fh, hs)
                for a in hs:
                    self.window(M, *a)
                self.balcony(M, -w / 2 + 0.15, w / 2 - 0.15, z, kw.get("rail", "bars"))
                self.ac(M, r.uniform(-0.3, 0.3), z)
            elif style == "house":
                hs = [(-w / 2 + 0.6, z + 0.7, w / 2 - 0.6, z + 2.1)]
                self.facade(wall, M, -w / 2, w / 2, z, z + fh, hs, 0.1)
                self.window(M, *hs[0], 0.1, panes=4, mat="wood")
                s.box("wood", M, (hs[0][0], -0.3, z + 0.62), (hs[0][2], 0, z + 0.68))
                s.box("metal_dark", M, (hs[0][0], -0.3, z + 1.05), (hs[0][2], -0.27, z + 1.09))
        # murs latéraux, arrière et toiture
        side = kw.get("side", "concrete")
        q = s.quad
        q(side, M, (-w / 2, depth, 0), (-w / 2, 0, 0), (-w / 2, 0, H), (-w / 2, depth, H), div=1.3)
        q(side, M, (w / 2, 0, 0), (w / 2, depth, 0), (w / 2, depth, H), (w / 2, 0, H), div=1.3)
        if style == "house":
            e = 0.7
            self.tiled_roof(M, -w / 2 - 0.2, w / 2 + 0.2, -e, H - 0.1, 3.6, H + 1.5)
            q("wood", M, (-w / 2 - 0.2, 0, H + 0.12), (w / 2 + 0.2, 0, H + 0.12), (w / 2 + 0.2, -e, H - 0.16), (-w / 2 - 0.2, -e, H - 0.16))
            s.pipe("metal_dark", M, (-w / 2 - 0.2, -e - 0.04, H - 0.12), (w / 2 + 0.2, -e - 0.04, H - 0.12), 0.06)
        else:
            q("concrete", M, (-w / 2, 0, H), (w / 2, 0, H), (w / 2, depth, H), (-w / 2, depth, H), div=3)
            s.box(wall, M, (-w / 2, 0, H), (w / 2, 0.18, H + 0.9))
            s.box("concrete", M, (-w / 2 - 0.04, -0.05, H + 0.9), (w / 2 + 0.04, 0.24, H + 0.98))
        # descentes d'eau, gaines, câbles, climatiseurs
        x = w / 2 - 0.12
        self.drain(M, x, H)
        if r.random() < 0.6:
            a = -w / 2 + 0.16
            s.box("alu", M, (a - 0.07, -0.13, 2.6), (a + 0.07, 0, H - 0.4), skip="Y", div=1)
            for z in np.arange(3.2, H - 0.6, 1.9):
                s.box("metal_dark", M, (a - 0.085, -0.14, z), (a + 0.085, 0, z + 0.025), skip="Y")
            self.meter(M, a, 1.35)
        self.dress(M, w, floors, gh, fh, H, style, ground[0])
        if style in ("flat", "house") and floors:
            for f in range(floors):
                if r.random() < 0.65:
                    self.ac(M, r.uniform(-w / 2 + 0.9, w / 2 - 0.9), gh + f * fh - 0.02, -0.42)
        if style != "house" and self.d.random() < 0.5:
            self.aerial(M @ T(self.d.uniform(-w / 3, w / 3), 1.2, H + 0.6))
        if r.random() < 0.6 and style != "house":
            t = M @ T(r.uniform(-1, 1), 2.6, H)
            s.lathe("alu", t, [(0.9, 0.8), (0.9, 2.5), (0.0, 2.9)], 14)
            for a in range(4):
                s.pipe("metal_dark", t, (0.7 * math.cos(a * 1.57), 0.7 * math.sin(a * 1.57), 0), (0.7 * math.cos(a * 1.57), 0.7 * math.sin(a * 1.57), 0.8), 0.04, 5)
        for i, (sx, sz, k, h) in enumerate(kw.get("blades", [])):
            self.blade(M, sx, sz, k, h / 4.9, h)

    # --- mobilier ----------------------------------------------------------------
    def lantern(self, M, k=4):
        n, prof = 12, [(0.092, 0.0)]  # papier plissé sur ses cercles de bambou
        for i in range(n):
            for t, dip in ((i + 0.5, 0.0), (i + 1, 0.0065)):
                c = 2 * t / n - 1
                prof.append((0.092 + 0.108 * max(0.0, 1 - abs(c) ** 2.6) ** 0.62 - dip, 0.48 * t / n))
        self.s.lathe("lantern", M, prof, 20, cell(k))
        for z in (-0.022, 0.468):
            self.s.lathe("rubber", M, [(0.05, z), (0.1, z), (0.102, z + 0.031), (0.05, z + 0.034)], 18)
        self.s.pipe("metal_dark", M, (-0.098, 0, 0.49), (0, 0, 0.56), 0.003, 4)
        self.s.pipe("metal_dark", M, (0.098, 0, 0.49), (0, 0, 0.56), 0.003, 4)
        self.s.pipe("metal_dark", M, (0, 0, 0.48), (0, 0, 0.62), 0.006, 4)

    def vending(self, M, k):
        s = self.s
        # La façade est peinte de face (textures.py) ; les volumes reprennent l'image par projection.
        u = lambda px: k * 0.5 + px / 1024
        X, Z = lambda px: px / 512 - 0.5, lambda py: 1.92 - py / 1024 * 1.84
        flat = (u(14), 1 - 660 / 1024)
        side = ((u(8), 1 - 1000 / 1024), (u(22), 1 - 600 / 1024))
        s.soft_box("vending", M, (-0.5, -0.001, 0.08), (0.5, 0.72, 1.92), "zy", dict(x=side, X=side, Z=side, Y=side), 0.3, 0.02, flat)
        s.box("metal_dark", M, (-0.47, 0.05, 0), (0.47, 0.68, 0.08))

        def face(x0, y0, x1, y1, d=0.0):
            """Rectangle de l'image (pixels, y vers le bas), posé à la profondeur d."""
            s.quad("vending", M, (X(x0), d, Z(y1)), (X(x1), d, Z(y1)), (X(x1), d, Z(y0)), (X(x0), d, Z(y0)), uv=((u(x0), 1 - y1 / 1024), (u(x1), 1 - y0 / 1024)), div=0.3)

        def well(x0, y0, x1, y1, d, tint):
            """Joues d'un creux."""
            a, b, c, e = X(x0), X(x1), Z(y1), Z(y0)
            t = ((u(tint[0]), 1 - tint[1] / 1024),) * 2
            for q in (((a, 0, c), (a, d, c), (a, d, e), (a, 0, e)), ((b, d, c), (b, 0, c), (b, 0, e), (b, d, e)), ((a, d, e), (b, d, e), (b, 0, e), (a, 0, e)), ((a, 0, c), (b, 0, c), (b, d, c), (a, d, c))):
                s.quad("vending", M, *q, uv=t, div=0.4)

        show, tray = (34, 40, 478, 560), (74, 862, 438, 930)
        xs, ys = (0, 34, 74, 438, 478, 512), (0, 40, 560, 862, 930, 1024)
        for a, b in zip(xs, xs[1:]):
            for c, e in zip(ys, ys[1:]):
                if not any(h[0] <= a and b <= h[2] and h[1] <= c and e <= h[3] for h in (show, tray)):
                    face(a, c, b, e)
        well(*show, 0.12, (256, 210))
        s.quad("vending", M, (X(34), 0.12, Z(560)), (X(478), 0.12, Z(560)), (X(478), 0.12, Z(40)), (X(34), 0.12, Z(40)), uv=((u(60), 1 - 212 / 1024), (u(450), 1 - 206 / 1024)), div=0.3)
        well(*tray, 0.09, (256, 900))
        face(*tray, 0.09)
        for row in range(3):
            y = 56 + row * 166
            face(34, y + 118, 478, y + 146, 0.004)  # réglette des boutons, puis l'étagère
            s.quad("vending", M, (X(34), 0.004, Z(y + 118)), (X(478), 0.004, Z(y + 118)), (X(478), 0.12, Z(y + 118)), (X(34), 0.12, Z(y + 118)), uv=((u(256), 1 - 210 / 1024),) * 2, div=0.4)
            s.quad("vending", M, (X(34), 0.12, Z(y + 146)), (X(478), 0.12, Z(y + 146)), (X(478), 0.004, Z(y + 146)), (X(34), 0.004, Z(y + 146)), uv=((u(256), 1 - 210 / 1024),) * 2, div=0.4)
            h = 116
            prof = [(1, 1.0), (1, 0.42), (0.97, 0.415), (0.97, 0.38), (0.86, 0.36), (0.86, 0.355)] if row == 2 else [(0.9, 1.0), (1, 0.97), (1, 0.7), (0.95, 0.69), (0.95, 0.41), (1, 0.4), (0.98, 0.3), (0.7, 0.16), (0.42, 0.1), (0.42, 0.0)]
            for i in range(9):
                c = 50 + i * 46.5 + 17
                a = np.linspace(math.pi, 2 * math.pi, 9)
                for (r0, t0), (r1, t1) in zip(prof, prof[1:]):
                    for q in range(8):
                        P, N, U = [], [], []
                        for g, rr, t in ((a[q], r0, t0), (a[q + 1], r0, t0), (a[q + 1], r1, t1), (a[q], r1, t1)):
                            px, py = c + 17 * rr * math.cos(g), y + h * t + 2
                            P.append((X(px), 0.052 + 17 / 512 * rr * math.sin(g), Z(py)))
                            N.append((math.cos(g), math.sin(g), 0.6 * (r0 - r1)))
                            U.append((u(c + 16.4 * rr * math.cos(g)), 1 - (y + h * t) / 1024))
                        o = [0, 1, 2, 0, 2, 3]
                        s.add("vending", M, [P[j] for j in o], [N[j] for j in o], [U[j] for j in o])
        # Monnayeur en saillie, cadre de vitrine et serrure.
        s.soft_box("vending", M, (X(330), -0.018, Z(800)), (X(470), 0.0, Z(610)), "Y", dict(y=((u(330), 1 - 800 / 1024), (u(470), 1 - 610 / 1024))), 0.4, 0.006, (u(336), 1 - 780 / 1024))
        for a, b, c, e in ((26, 32, 486, 40), (26, 560, 486, 568), (26, 40, 34, 560), (478, 40, 486, 560)):
            s.box("alu", M, (X(a), -0.012, Z(e)), (X(c), 0.0, Z(b)), skip="Y", bevel=0.004, div=0.6)
        s.lathe("chrome", M @ T(X(498), 0, Z(700)) @ RX(math.pi / 2), [(0.016, 0), (0.016, 0.008), (0.01, 0.011), (0, 0.011)], 12)

    def pole(self, y, side):
        """Poteau électrique avec traverses, transformateur et lampadaire."""
        s, M = self.s, frame(y, side * 3.25)
        s.lathe("concrete", M, [(0.17, 0), (0.163, 1.7), (0.15, 5), (0.13, 8), (0.11, 10.8), (0.09, 10.86), (0, 10.87)], 24)
        s.lathe("misc", M, [(0.178, 0.5), (0.174, 1.7)], 24, cell(13))
        for z in (1.98, 2.36, 5.55, 5.72, 6.62, 7.72, 8.36, 9.26, 10.16):  # colliers
            q = 0.174 - z * 0.0056
            s.lathe("alu", M, [(q, z), (q + 0.006, z + 0.004), (q + 0.006, z + 0.034), (q, z + 0.038)], 18)
        for i in range(15):  # échelons
            q = -1 if i % 2 else 1
            z = 2.7 + i * 0.42
            s.pipe("metal_dark", M, (0, q * 0.1, z), (0, q * 0.31, z), 0.009, 6)
            s.pipe("metal_dark", M, (0, q * 0.3, z), (0, q * 0.31, z + 0.035), 0.009, 6)
        s.pipe("alu", M, (side * 0.17, 0.05, 0.02), (side * 0.15, 0.05, 6.5), 0.022, 9)  # gaine de terre
        t = np.linspace(0, 2 * math.pi * 3, 55)  # réserve de câble enroulée
        s.tube("cable", M, np.stack([-side * 0.03 + 0.2 * np.cos(t), -0.2 + 0.012 * np.sin(t * 0.37), 7.75 + 0.2 * np.sin(t)], 1), 0.011, 5)
        for z in (8.4, 9.3, 10.2):
            s.box("metal_dark", M, (-0.95, -0.05, z), (0.95, 0.05, z + 0.09))
            for x in (-0.85, -0.45, 0.45, 0.85):
                s.lathe("white", M @ T(x, 0, z + 0.09), [(0.03, 0), (0.05, 0.03), (0.052, 0.06), (0.028, 0.08), (0.05, 0.1), (0.05, 0.13), (0.02, 0.15), (0, 0.17)], 12)
        B = M @ T(-side * 0.02, -0.42, 6.7)  # transformateur : cuve, ailettes, bornes
        s.lathe("alu", B, [(0, 0), (0.24, 0.0), (0.265, 0.03), (0.265, 0.82), (0.285, 0.825), (0.285, 0.86), (0.2, 0.93), (0, 0.95)], 28)
        for i in range(12):
            a = i * math.pi / 6
            s.box("alu", B @ RZ(a), (0.262, -0.006, 0.12), (0.312, 0.006, 0.74), skip="x")
        for a in (-0.11, 0.0, 0.11):
            s.lathe("white", B @ T(a, 0.03, 0.91), [(0.035, 0), (0.045, 0.02), (0.026, 0.04), (0.042, 0.065), (0.024, 0.085), (0.034, 0.11), (0.01, 0.13), (0, 0.17)], 12)
        s.box("metal_dark", M, (-0.06, -0.42, 6.9), (0.06, 0, 7.0))
        s.box("alu", M, (-0.17, -0.32, 1.9), (0.17, -0.14, 2.45))
        # lampadaire
        e = -side
        s.pipe("metal_dark", M, (0, 0, 5.6), (e * 1.25, 0, 5.95), 0.03, 6)
        s.box("alu", M, (min(e * 1.0, e * 1.6), -0.1, 5.93), (max(e * 1.0, e * 1.6), 0.1, 6.02))
        s.box("lamp", M, (min(e * 1.05, e * 1.55), -0.07, 5.915), (max(e * 1.05, e * 1.55), 0.07, 5.93), skip="Z", div=9)
        self.s.quad("misc", M, (-0.16, -0.17, 2.6), (0.16, -0.17, 2.6), (0.16, -0.17, 2.92), (-0.16, -0.17, 2.92), uv=cell(12), div=9)
        return [(M @ np.array([x, 0, z + 0.27, 1]))[:3] for z in (8.4, 9.3, 10.2) for x in (-0.85, -0.45, 0.45, 0.85)] + [(M @ np.array([side * 0.1, 0, z, 1]))[:3] for z in (6.4, 6.6, 7.3)]

    def cable(self, a, b, sag, r=0.011):
        t = np.linspace(0, 1, 13)[:, None]
        p = np.asarray(a) * (1 - t) + np.asarray(b) * t
        p[:, 2] -= (4 * sag * t * (1 - t))[:, 0]
        self.s.tube("cable", np.eye(4), p, r, 4)

    def bicycle(self, M):
        """Vélo de ville : garde-boue, carter, porte-bagages, panier."""
        s = self.s
        ring = lambda x, r, a0=0.0, a1=2 * math.pi, n=33: np.stack([x + r * np.cos(np.linspace(a0, a1, n)), 0 * np.linspace(a0, a1, n), 0.34 + r * np.sin(np.linspace(a0, a1, n))], 1)
        for x in (-0.52, 0.52):
            s.tube("rubber", M, ring(x, 0.32), 0.017, 8)
            s.tube("alu", M, ring(x, 0.298), 0.009, 6)
            s.lathe("alu", M @ T(x, 0.045, 0.34) @ RX(math.pi / 2), [(0.012, 0), (0.024, 0.01), (0.016, 0.02), (0.016, 0.07), (0.024, 0.08), (0.012, 0.09)], 10)
            for k in range(20):
                t = k * math.pi / 10
                s.pipe("alu", M, (x + 0.02 * math.cos(t + 1.2), 0.022 * (-1) ** k, 0.34 + 0.02 * math.sin(t + 1.2)), (x + 0.297 * math.cos(t), 0, 0.34 + 0.297 * math.sin(t)), 0.0016, 3)
        for x, a0, a1 in ((-0.52, 0.25, 3.35), (0.52, 0.35, 2.75)):  # garde-boue
            p = ring(x, 0.352, a0, a1, 19)
            for dy in (-0.017, 0.0, 0.017):
                s.tube("bike", M, p + [0, dy, -abs(dy) * 0.4], 0.011, 5)
            for q in (p[4], p[-3]):
                for yy in (-0.03, 0.03):
                    s.pipe("alu", M, (x, yy, 0.34), (q[0], yy * 0.8, q[2]), 0.003, 4)
        F = dict(r=(-0.52, 0, 0.34), b=(-0.06, 0, 0.3), seat=(-0.2, 0, 0.78), h=(0.36, 0, 0.8), f=(0.52, 0, 0.34), bar=(0.3, 0, 1.02))
        s.tube("bike", M, [F["h"], (0.2, 0, 0.56), (0.05, 0, 0.42), F["b"]], 0.02, 10)  # cadre à enjambement bas
        s.tube("bike", M, [(0.345, 0, 0.86), (0.2, 0, 0.66), (0.02, 0, 0.53), (-0.13, 0, 0.53)], 0.014, 9)
        for a, b, w in (("b", "seat", 0.016), ("h", "bar", 0.016)):
            s.pipe("bike", M, F[a], F[b], w, 10)
        for yy in (-0.055, 0.055):
            s.tube("bike", M, [(-0.09, yy * 0.4, 0.3), (-0.2, yy, 0.31), (-0.52, yy, 0.34)], 0.009, 7)
            s.tube("bike", M, [(-0.19, yy * 0.3, 0.74), (-0.24, yy, 0.68), (-0.52, yy, 0.34)], 0.008, 7)
            s.tube("bike", M, [(0.37, yy * 0.5, 0.77), (0.4, yy, 0.7), (0.47, yy, 0.45), (0.52, yy, 0.34)], 0.01, 8)
        s.tube("alu", M, [(0.12, -0.27, 1.02), (0.2, -0.27, 1.05), (0.27, -0.2, 1.08), (0.3, -0.06, 1.05), (0.3, 0.06, 1.05), (0.27, 0.2, 1.08), (0.2, 0.27, 1.05), (0.12, 0.27, 1.02)], 0.011, 8)
        for yy in (-0.27, 0.27):
            s.pipe("rubber", M, (0.21, yy, 1.052), (0.1, yy, 1.015), 0.016, 9)
            s.tube("alu", M, [(0.23, yy * 0.9, 1.05), (0.2, yy * 0.98, 1.02), (0.12, yy, 0.985)], 0.004, 5)
        s.tube("rubber", M, [(-0.36, 0, 0.9), (-0.33, 0, 0.905), (-0.24, 0, 0.9), (-0.14, 0, 0.895), (-0.07, 0, 0.89)], 0.032, 10)
        for yy in (-0.05, 0.05):  # selle, élargie à l'arrière
            s.tube("rubber", M, [(-0.36, yy, 0.893), (-0.3, yy, 0.9), (-0.2, yy * 0.5, 0.893)], 0.036, 9)
        s.pipe("alu", M, (-0.2, 0, 0.78), (-0.215, 0, 0.88), 0.013, 8)
        s.lathe("metal_dark", M @ T(-0.06, -0.03, 0.3) @ RX(math.pi / 2), [(0.0, 0), (0.088, 0.002), (0.09, 0.012), (0.07, 0.016), (0, 0.018)], 22)  # carter
        s.box("metal_dark", M, (-0.5, -0.05, 0.31), (-0.06, -0.034, 0.385), bevel=0.006)
        for k in (-1, 1):  # manivelles et pédales
            s.pipe("alu", M, (-0.06, k * 0.06, 0.3), (-0.06 + k * 0.12, k * 0.08, 0.3 - k * 0.11), 0.009, 6)
            s.box("rubber", M @ T(-0.06 + k * 0.12, k * 0.125, 0.3 - k * 0.11), (-0.04, -0.04, -0.011), (0.04, 0.04, 0.011))
        for yy in (-0.06, 0.0, 0.06):  # porte-bagages
            s.pipe("alu", M, (-0.8, yy, 0.72), (-0.27, yy, 0.72), 0.006, 5)
        for x in (-0.78, -0.55, -0.3):
            s.pipe("alu", M, (x, -0.065, 0.715), (x, 0.065, 0.715), 0.006, 5)
        for yy in (-0.065, 0.065):
            s.pipe("alu", M, (-0.62, yy, 0.72), (-0.53, yy, 0.35), 0.005, 5)
        s.lathe("chrome", M @ T(0.44, 0, 0.72) @ RZ(math.pi / 2) @ RX(math.pi / 2), [(0, 0.05), (0.03, 0.045), (0.036, 0.0), (0.02, -0.03), (0, -0.035)], 14)
        s.box("cone", M, (-0.875, -0.025, 0.5), (-0.86, 0.025, 0.545), bevel=0.003)
        for z in np.linspace(0.76, 1.0, 6):  # panier
            q = 0.17 - 0.03 * (1.0 - z) / 0.24
            e = 0.72 - 0.04 * (1.0 - z) / 0.24
            s.tube("alu", M, [(0.38, -q, z), (e, -q, z), (e, q, z), (0.38, q, z), (0.38, -q, z)], 0.0045 if z > 0.99 else 0.0025, 4)
        for t in np.linspace(0, 1, 11):
            x = 0.38 + 0.3 * t
            for k in (-1, 1):
                s.pipe("alu", M, (x, k * 0.14, 0.76), (x + 0.04 * t, k * 0.17, 1.0), 0.0022, 3)
            s.pipe("alu", M, (0.68, -0.14 + 0.28 * t, 0.76), (0.72, -0.17 + 0.34 * t, 1.0), 0.0022, 3)
            s.pipe("alu", M, (x, -0.14, 0.76), (x, 0.14, 0.76), 0.0022, 3)
        s.pipe("alu", M, (-0.52, 0.1, 0.34), (-0.6, 0.14, 0.0), 0.009, 6)

    def cone(self, M):
        s = self.s
        s.box("cone", M, (-0.19, -0.19, 0), (0.19, 0.19, 0.035), skip="z", bevel=0.01)
        s.lathe("cone", M, [(0.165, 0.035), (0.158, 0.055), (0.143, 0.065), (0.1, 0.3)], 26)
        s.lathe("white", M, [(0.102, 0.3), (0.0735, 0.45)], 26)
        s.lathe("cone", M, [(0.072, 0.45), (0.034, 0.685), (0.027, 0.7), (0.018, 0.7), (0.016, 0.6)], 26)

    def mirror(self, y, side):
        s, M = self.s, frame(y, side * 3.3)
        s.pipe("cone", M, (0, 0, 0), (0, 0, 3.1), 0.045, 9)
        D = M @ T(0, -0.1, 2.75) @ RZ(side * 0.35) @ RX(math.pi / 2 + 0.16)
        s.lathe("cone", D, [(0.0, -0.08), (0.34, -0.065), (0.365, -0.045), (0.372, 0.0), (0.365, 0.03), (0.345, 0.036), (0.33, 0.026)], 40)
        s.lathe("chrome", D, [(0.33, 0.0), (0.29, 0.018), (0.25, 0.034), (0.19, 0.05), (0.13, 0.06), (0.06, 0.067), (0.0, 0.069)], 40)
        s.box("metal_dark", M, (-0.06, -0.12, 2.6), (0.06, 0.05, 2.68))
        s.lathe("metal_dark", M, [(0.1, 0), (0.1, 0.012), (0.055, 0.03), (0.047, 0.05)], 16)

    def stand(self, key, y, u, turn, w, h, foot=0.28, d=0.24):
        """Panneau lumineux sur pied, tourné vers le passant."""
        M = frame(y, u) @ RZ(turn)
        self.panel(key, M @ T(0, 0, foot), w, h, d)
        for x in (-w / 2 + 0.12, w / 2 - 0.12):
            self.s.box("metal_dark", M, (x - 0.035, 0.06, 0), (x + 0.035, 0.16, foot))
            self.s.box("metal_dark", M, (x - 0.06, -0.24, 0), (x + 0.06, 0.46, 0.05))

    def clutter(self, at):
        """Objets posés le long des murs, relevés dans de vraies ruelles : jardinières, gaz, poubelles, chaises."""
        d, P = self.d, self.prop
        for y, sd in ((23.7, -1), (61.6, -1), (87.7, 1)):  # bouteilles de gaz, leur chaîne et leur détendeur
            for i in (0, 0.44):
                P("lpg", at(y + i, sd, 0.26) @ RZ(d.uniform(-0.5, 0.5)) @ S(1.45))
            self.s.tube("rubber", at(y + 0.22, sd, 0.0), [(-0.25, -0.24, 0.86), (-0.1, -0.1, 1.05), (0.0, -0.03, 1.1), (0.1, -0.1, 1.05), (0.25, -0.24, 0.86)], 0.012, 7)
            self.s.box("alu", at(y + 0.22, sd), (-0.08, -0.09, 1.04), (0.08, 0, 1.2), skip="Y")
        for y, sd in ((4.3, 1), (36.9, 1), (71.0, 1), (84.4, -1), (96.6, 1)):
            M = at(y, sd, 0.3) @ RZ(d.uniform(-0.05, 0.05))
            P("planter", M)
            for i, k in enumerate(("fern_a", "fern_b", "fern_a")):
                P(k, M @ T(-0.27 + 0.27 * i, 0, 0.33) @ RZ(d.uniform(0, 6)) @ S(d.uniform(0.6, 0.85)))
        for y, sd in ((11.5, 1), (53.2, 1), (66.6, -1), (89.7, -1), (-8.6, 1)):
            for i in range(2):
                M = at(y + 0.36 * i, sd, 0.24 + 0.05 * i) @ S(d.uniform(1.0, 1.35))
                P("pot_clay", M)
                P(d.choice(["fern_a", "fern_b"]), M @ T(0, 0, 0.17) @ RZ(d.uniform(0, 6)) @ S(0.62))
        for k, y, sd, off, turn in (
            ("bin", -2.5, -1, 0.36, 0.3), ("bin", 26.2, 1, 0.36, -0.4), ("bin", 55.4, 1, 0.36, 1.0), ("bin", 81.9, 1, 0.36, 0.2), ("bin", 100.6, -1, 0.4, 0.6),
            ("barrel", 39.9, -1, 0.36, 0.0), ("barrel", 78.0, -1, 0.36, 1.3), ("monobloc", 37.1, -1, 0.42, 0.35), ("monobloc", 62.2, 1, 0.42, -0.3), ("monobloc", 9.2, -1, 0.42, 0.2),
            ("stool_wood", 37.8, -1, 0.42, -0.2), ("box_grey", 29.0, -1, 0.26, 0.0), ("box_grey", 66.2, 1, 0.26, 0.0), ("box_grey", 97.0, -1, 0.26, 0.0),
            ("bucket", 8.6, -1, 0.24, 0.5), ("bucket", 58.6, 1, 0.24, 1.4), ("jerrycan", 24.75, -1, 0.24, 0.6), ("jerrycan", 40.4, -1, 0.2, -0.7),
            ("chalkboard", 10.8, -1, 0.72, -1.2), ("chalkboard", 51.5, 1, 0.8, 1.25), ("chalkboard", -5.9, 1, 0.8, 1.15), ("wet", 25.1, 1, 0.8, 1.3), ("wet", 79.2, -1, 0.8, -1.1),
            ("crate_wood", 8.5, 1, 0.34, 1.57), ("crate_wood", 65.0, -1, 0.34, 1.5),
        ):
            if k in ("bin", "barrel", "box_grey"):
                y = self.seam(y, sd, 0.42)
            P(k, at(y, sd, off) @ RZ(turn) @ S(0.72 if k == "chalkboard" else 1))
        for k, y, sd, lean in (("broom", 8.1, -1, 0.17), ("broom", 58.1, 1, 0.17), ("trolley", 65.9, -1, 0.2), ("trolley", 26.9, 1, 0.2)):
            P(k, at(y, sd, 0.36) @ RX(-lean))
        for k, y, sd, z in (("hose", 9.1, 1, 0.95), ("hose", 57.4, -1, 0.95), ("hose", 90.6, -1, 0.95), ("power", 24.2, 1, 1.25), ("payphone", 56.6, 1, 1.0), ("payphone", 22.9, -1, 1.0)):
            P(k, at(y, sd, 0.16) @ T(0, 0, z))
        for y, sd in ((6.0, -1), (30.8, -1), (52.6, -1), (73.0, -1), (95.0, 1)):
            P("flood", at(y, sd, 0.24) @ T(0, 0, 3.95))
        for sd in (-1, 1):  # herbes au pied des murs
            y = -10.0
            while y < 109:
                y += d.uniform(0.5, 2.6)
                if not (sd > 0 and 71.4 < y < 75.6):
                    P(d.choice(["weed_a", "weed_b"]), at(y, sd, d.uniform(0.02, 0.1)) @ RZ(d.uniform(0, 6)) @ S(d.uniform(0.7, 1.5)))

    # --- composition -----------------------------------------------------------------
    def build(self):
        s, r = self.s, self.r
        # Sol : bande principale (texture dédiée) et abords.
        ys = np.arange(Y0, Y1 + 0.01, 0.5)
        us = np.linspace(-4, 4, 9)
        g = lambda y, u: ((frame(y, u) @ np.array([0, 0, 0, 1]))[:3], ((u + 4) / 8, (y - Y0) / (Y1 - Y0)))
        for y0, y1 in zip(ys, ys[1:]):
            for u0, u1 in zip(us, us[1:]):
                c = [g(y0, u0), g(y0, u1), g(y1, u1), g(y0, u0), g(y1, u1), g(y1, u0)]
                s.add("ground", np.eye(4), [q[0] for q in c], [(0, 0, 1)] * 6, [q[1] for q in c])
        s.quad("concrete_dark", np.eye(4), (-30, Y0, -0.03), (30, Y0, -0.03), (30, 140, -0.03), (-30, 140, -0.03), div=6)

        L = [  # largeur, étages, style, mur, rez-de-chaussée, options
            (6.4, 3, "flat", "tile_white", ("shutter", 4), dict(blades=[(2.6, 3.6, 3, 3.4)])),
            (5.2, 1, "house", "wood", ("izakaya", 1, 0), {}),
            (6.8, 4, "balcony", "tile_brown", ("shop", 12), dict(rail="solid", blades=[(-2.9, 3.9, 0, 3.6), (-2.9, 7.8, 5, 2.8)])),
            (7.0, 3, "ribbon", "concrete", ("project", "sivat"), dict(blades=[(3.0, 4.2, 6, 3.4)])),
            (5.6, 4, "flat", "mosaic", ("entry", None), dict(blades=[(-2.3, 3.6, 2, 3.6), (-2.3, 7.5, 9, 3.2)])),
            (5.0, 1, "house", "plaster", ("izakaya", 10, 2), {}),
            (6.2, 4, "balcony", "tile_grey", ("shutter", 6), dict(blades=[(-2.6, 3.8, 1, 3.2)])),
            (7.0, 2, "flat", "brick", ("project", "rinku"), dict(blades=[(2.9, 4.1, 5, 3.0)])),
            (5.8, 4, "flat", "tile_white", ("shop", 17), dict(blades=[(-2.4, 3.8, 7, 3.0), (-2.4, 7.2, 3, 3.0)])),
            (6.4, 3, "balcony", "plaster", ("izakaya", 0, 1), dict(blades=[(-2.8, 3.9, 4, 3.8)])),
            (7.2, 5, "ribbon", "tile_grey", ("entry", 14), dict(blades=[(3.2, 5.0, 8, 3.2)])),
            (6.0, 1, "house", "corrugated", ("shutter", 13), {}),
            (6.6, 4, "flat", "tile_brown", ("shop", 5), dict(blades=[(-2.8, 3.8, 2, 3.4), (-2.8, 7.6, 7, 2.8)])),
            (6.4, 3, "balcony", "concrete", ("izakaya", 16, 3), dict(rail="solid", blades=[(-2.8, 3.8, 0, 3.4)])),
            (6.0, 4, "flat", "mosaic", ("shutter", 8), dict(blades=[(-2.4, 4, 9, 3.2)])),
            (6.4, 2, "flat", "plaster", ("shop", 15), dict(blades=[(-2.8, 3.8, 1, 2.8)])),
            (6.4, 4, "balcony", "tile_white", ("entry", None), {}),
            (6.4, 3, "flat", "brick", ("shutter", 9), {}),
            (6.4, 3, "flat", "concrete", ("shop", 3), {}),
        ]
        R = [
            (5.6, 4, "balcony", "plaster", ("shop", 2), dict(blades=[(-2.4, 3.9, 1, 3.4)])),
            (6.6, 3, "flat", "tile_brown", ("izakaya", 0, 1), dict(blades=[(2.9, 3.9, 4, 3.6), (2.9, 7.7, 2, 3.0)])),
            (5.4, 2, "house", "corrugated", ("shutter", 11), {}),
            (6.6, 5, "ribbon", "tile_grey", ("shop", 7), dict(blades=[(2.9, 4.0, 7, 3.4), (2.9, 7.8, 8, 3.2)])),
            (5.4, 3, "flat", "tile_white", ("izakaya", 1, 3), dict(blades=[(2.3, 3.9, 0, 3.6)])),
            (7.0, 4, "balcony", "mosaic", ("project", "onbo"), dict(rail="solid", blades=[(-3.0, 4.2, 9, 3.4)])),
            (5.6, 1, "house", "wood", ("shutter", 8), {}),
            (6.4, 4, "flat", "concrete", ("shop", 3), dict(blades=[(2.8, 3.9, 4, 3.6), (2.8, 7.8, 6, 3.4)])),
            (6.0, 3, "balcony", "tile_grey", ("entry", 12), dict(blades=[(2.6, 4.0, 3, 3.2)])),
            (7.2, 3, "ribbon", "brick", ("shop", 2), dict(blades=[(3.2, 4.0, 1, 3.4)])),
            (5.2, 1, "house", "plaster", ("izakaya", 10, 0), {}),
            (6.6, 5, "flat", "tile_white", ("shutter", 14), dict(blades=[(2.9, 3.9, 2, 3.6), (2.9, 7.8, 0, 3.6)])),
            (6.2, 3, "balcony", "tile_brown", ("shop", 4), dict(blades=[(2.7, 3.9, 8, 3.2)])),
            (5.6, 4, "flat", "mosaic", ("izakaya", 16, 2), dict(blades=[(2.4, 3.9, 5, 3.4), (2.4, 7.5, 7, 3.0)])),
            (6.8, 2, "flat", "concrete", ("entry", None), dict(blades=[(3.0, 3.9, 6, 3.0)])),
            (6.0, 4, "balcony", "plaster", ("shop", 6), dict(rail="solid", blades=[(2.6, 3.9, 0, 3.2)])),
            (6.4, 3, "flat", "tile_grey", ("shutter", 17), {}),
            (6.4, 4, "flat", "tile_white", ("izakaya", 1, 0), {}),
            (6.4, 3, "flat", "brick", ("shop", 13), {}),
        ]
        # Position imposée des boutiques de projet, au droit de leur arrêt.
        want = {k: STOPS[k] + 5.2 for k in ("sivat", "onbo", "rinku")}
        seams = {-1: [], 1: []}
        for side, rows in ((-1, L), (1, R)):
            y = -17.0
            for w, floors, style, wall, ground, kw in rows:
                if y + w / 2 > END - 2:
                    break
                if ground[0] == "project":
                    gap = want[ground[1]] - w / 2 - y
                    if gap > 2.4:  # comble l'espace restant avant la boutique
                        fills = [("izakaya", 10, 0), ("shop", 8 if side < 0 else 15)] if gap > 9 else [("izakaya", 10, 0) if gap > 4.4 else ("shutter", None)]
                        g = gap / len(fills)
                        for i, fill in enumerate(fills):
                            G = frame(y + g * (i + 0.5), side * HALF) @ RZ(-side * math.pi / 2)
                            self.building(G, g - 0.15, 2 + i, "flat", ("plaster", "tile_grey")[i], fill)
                    y = max(y, want[ground[1]] - w / 2)
                M = frame(y + w / 2, side * HALF) @ RZ(-side * math.pi / 2)
                self.building(M, w, floors, style, wall, ground, **kw)
                seams[side].append(y)
                y += w + r.choice([0.12, 0.2, 0.7])

        # Façade du fond : boutique de contact.
        E = frame(END - 2.0)
        self.wall = "tile_white"
        x = 3.6
        self.facade("wood", E, -7, 7, 0, 3.75, [(-x, 0.1, x, 2.7)], 0.12)
        self.t_contact(E, x, 3.4, 2.75, 0)
        for i in range(5):
            self.lantern(E @ T(-3.0 + i * 1.5, 0.45, 2.05) @ S(0.85), 5 if i % 2 else 4)
        self.glazing(E, -x, x, 0.1, 2.7, 5, "wood")
        self.panel("contact:fascia", E @ T(0, -0.28, 2.82), 6.6, 1.1, d=0.28)
        for f in range(4):
            z = 3.75 + f * 2.95
            hs = [(-6 + i * 2.6, z + 0.9, -4.4 + i * 2.6, z + 2.4) for i in range(5)]
            self.facade("tile_white", E, -7, 7, z, z + 2.95, hs)
            for h in hs:
                self.window(E, *h, lit=(f + int(h[0])) % 3 != 0)
        self.blade(E, -4.6, 4.0, 1, 0.75, 3.7)
        self.blade(E, 4.7, 4.0, 4, 0.75, 3.7)
        self.stand("contact", STOPS["contact"] + 4.6, 1.75, -0.3, 1.75, 2.3)

        # Portique d'entrée : le nom.
        A = frame(3.0)
        for x in (-3.35, 3.35):
            s.lathe("arch", A @ T(x), [(0.235, 0.0), (0.235, 0.025), (0.2, 0.03), (0.2, 0.28), (0.185, 0.32), (0.13, 0.35), (0.12, 0.38), (0.12, 3.9), (0.135, 3.91), (0.135, 4.0), (0.12, 4.01), (0.12, 5.86), (0.15, 5.9), (0.16, 5.95), (0.13, 6.04), (0.06, 6.1), (0, 6.11)], 36)
            for i in range(8):  # boulons d'ancrage
                a = i * math.pi / 4 + 0.2
                s.lathe("metal_dark", A @ T(x + 0.217 * math.cos(a), 0.217 * math.sin(a), 0.025), [(0.013, 0), (0.013, 0.012), (0.007, 0.013), (0.007, 0.024), (0, 0.025)], 6)
            s.box("metal_dark", A @ T(x), (-0.05, -0.128, 0.62), (0.05, -0.112, 0.8), skip="Y", bevel=0.004)
            self.lantern(A @ T(x * 0.86, -0.1, 3.2) @ S(1.25), 5)
        for z in (3.95, 5.55):
            s.box("arch", A, (-3.35, -0.06, z), (3.35, 0.06, z + 0.13))
        a = np.linspace(0, math.pi, 25)
        s.tube("arch", A, np.stack([-3.35 * np.cos(a), 0 * a, 5.65 + 0.85 * np.sin(a)], 1), 0.05, 8)
        s.tube("neon_pink", A, np.stack([-3.2 * np.cos(a), 0 * a - 0.07, 5.68 + 0.68 * np.sin(a)], 1), 0.016, 6)
        self.panel("hero", A @ T(0, -0.16, 4.1), 6.2, 1.42, d=0.32)

        # Panneaux de contenu, chacun face à son arrêt.
        self.stand("sivat", STOPS["sivat"] + 4.0, -1.75, 0.3, 1.72, 2.36)
        self.stand("onbo", STOPS["onbo"] + 4.0, 1.75, -0.3, 1.72, 2.36)
        self.stand("rinku", STOPS["rinku"] + 4.0, -1.75, 0.3, 1.72, 2.36)
        self.stand("about", STOPS["about"] + 4.2, 1.6, -0.27, 2.0, 2.4)
        M = frame(STOPS["services"] + 5.0, -2.15) @ RZ(0.34)
        for x in (-1.32, 1.32):
            s.box("metal_dark", M, (x - 0.05, 0.04, 0), (x + 0.05, 0.18, 4.45))
        for i in range(4):
            self.panel(f"service:{i}", M @ T(0, -0.02, 3.44 - i * 1.02), 2.54, 0.97, d=0.2)
        self.stand("parcours", STOPS["parcours"] + 4.6, 1.15, -0.2, 2.9, 1.75, foot=0.75)

        # Poteaux et câbles.
        tops = [self.pole(y, sd) for y, sd in ((-13, 1), (8.5, 1), (22.5, -1), (37, 1), (52.5, -1), (66.5, 1), (81, -1), (97, 1))]
        tops.append([p + np.array([0, 24, 0.5]) for p in tops[-1]])
        for A0, B0 in zip(tops, tops[1:]):
            for i, (a, b) in enumerate(zip(A0, B0)):
                if i % 2 == 0 or i > 11:
                    self.cable(a, b, 0.5 + 0.12 * (i % 5), 0.02 if i > 11 else 0.011)
            for _ in range(5):  # branchements vers les façades
                p = A0[r.randint(4, 14)]
                q = (frame(p[1] + r.uniform(-7, 9), r.choice([-1, 1]) * 3.88) @ np.array([0, 0, r.uniform(4.2, 8.0), 1]))[:3]
                self.cable(p, q, 0.35)
        for y, sd in ((17.6, 1), (61.8, 1)):
            self.mirror(y, sd)

        # Objets posés le long des façades. rot : 0 = face à la rue.
        def at(y, side, off=0.0):
            return frame(y, side * (HALF - off)) @ RZ(-side * math.pi / 2)

        for y, sd, k in ((-4.6, 1, 0), (-3.5, 1, 1), (33.6, -1, 1), (34.7, -1, 0), (35.8, -1, 0), (63.4, 1, 0), (64.5, 1, 1), (93.4, -1, 1), (94.5, -1, 0)):
            self.vending(at(y, sd, 0.86), k)
        for y, sd in ((-7.2, -1), (-6.6, -1), (6.5, -1), (22.0, 1), (22.6, 1), (23.3, 1), (47.6, 1), (48.2, 1), (74.5, 1), (75.2, 1), (98.4, 1), (99, 1)):
            self.bicycle(at(y, sd, 0.62) @ RZ(math.pi / 2 + r.uniform(-0.12, 0.12)) @ RX(0.1))
        for y, sd in ((-1.6, -1), (24.8, -1), (39.4, 1), (68.0, 1), (90.0, 1)):
            self.cone(at(y, sd, r.uniform(0.7, 1.0)))
        for y, sd in ((-5.2, -1), (9.8, 1), (19.8, -1), (38.2, 1), (50.4, -1), (52.0, 1), (77.0, -1), (80.0, 1), (91.0, -1)):
            for i in range(r.randint(2, 5)):
                self.prop("plant", at(y + i * 0.42, sd, 0.32) @ S(r.uniform(1.5, 2.6)))
        for y, sd in ((1.5, -1), (20.9, 1), (40.6, 1), (54.0, -1), (79.0, -1), (95.8, 1)):
            for i in range(3):
                self.prop("bag", at(y + 0.5 * i, sd, 0.45 + 0.12 * (i % 2)) @ RZ(r.uniform(0, 6)) @ S(0.8))
        for y, sd in ((0.2, 1), (8.0, -1), (25.4, 1), (38.0, -1), (59.0, -1), (83.0, 1), (92.0, -1)):
            for i in range(r.randint(2, 4)):
                self.prop(r.choice(["crate_y", "crate_r"]), at(y + r.uniform(-0.03, 0.03), sd, 0.42) @ T(0, 0, i * 0.29) @ RZ(r.uniform(-0.1, 0.1)))
            self.prop("carton", at(y + 0.75, sd, 0.4) @ RZ(r.uniform(-0.4, 0.4)))
        # Ce qui est haut se range entre deux boutiques, pas devant une vitrine.
        self.seam = lambda y, side, half: min((e + k * half for e in seams[side] for k in (-1, 1)), key=lambda e: abs(e - y))
        for y, sd in ((10.8, 1), (self.seam(53.4, -1, 0.5), -1), (self.seam(88.4, 1, 0.5), 1)):
            self.prop("utility", at(y, sd, 0.42))
        for y, sd in ((5.0, 1), (30.0, 1), (60.0, -1), (87.0, -1)):
            self.prop("cctv_b", at(y, sd, 0.05) @ T(0, 0, 3.4))
        self.clutter(at)

        # Silhouettes d'immeubles au-delà de la rue.
        for x, y, w, h in ((-24, 20, 14, 34), (26, 34, 16, 42), (-27, 58, 15, 30), (28, 70, 14, 36), (-20, 96, 14, 44), (22, 104, 16, 38), (-6, 138, 15, 56), (12, 146, 17, 47), (-24, 140, 14, 38), (31, 138, 13, 60), (-18, -8, 12, 28), (22, 2, 12, 30)):
            for k in range(1):
                s.box("tower", T(x, y), (-w / 2, -w / 2, 0), (w / 2, w / 2, h), uvs={f: ((0, 0), (round(w / 16, 2), h / 26)) for f in "xXyY"}, skip="zZ", div=30)
                s.box("concrete_dark", T(x, y), (-w / 2, -w / 2, h), (w / 2, w / 2, h + 0.6), skip="z", div=30)
                s.box("beacon", T(x, y), (-0.2, -0.2, h + 3.0), (0.2, 0.2, h + 3.4), div=9)
                s.pipe("metal_dark", T(x, y), (0, 0, h), (0, 0, h + 3.0), 0.08, 5)
        return s
