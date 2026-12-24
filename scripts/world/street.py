"""Modélise la rue. Repère : X latéral, Y dans le sens de la marche, Z vers le haut (mètres)."""
import math
import random

import numpy as np

from geometry import RX, RZ, S, Scene, T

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
    plaster=2.6, corrugated=1.4, wood=1.6, shutter=1.1, pavement=2.4, alu=1.0, metal_dark=1.0, white=1.0,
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


class Street:
    def __init__(self, props):
        self.s = Scene(TILES)
        self.r = random.Random(20)
        self.props = props
        self.panels = {}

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

    def ac(self, M, x, z, y=-0.55):
        self.prop("ac", M @ T(x, y, z))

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
    def room(self, M, x0, x1, h, depth, wall, floor, light, tubes=3, back=None):
        """Intérieur peu profond, vu à travers la vitrine."""
        q, y0, f = self.s.quad, 0.12, 0.062  # au ras du sol fini, pour ne pas cuire de sommets enterrés
        q(floor, M, (x0, y0, 0.06), (x1, y0, 0.06), (x1, depth, 0.06), (x0, depth, 0.06))
        q("white", M, (x0, depth, h), (x1, depth, h), (x1, y0, h), (x0, y0, h))
        q(wall, M, (x0, y0, f), (x0, depth, f), (x0, depth, h), (x0, y0, h))
        q(wall, M, (x1, depth, f), (x1, y0, f), (x1, y0, h), (x1, depth, h))
        q(back or wall, M, (x0, depth, f), (x1, depth, f), (x1, depth, h), (x0, depth, h))
        for i in range(tubes):
            x = x0 + (x1 - x0) * (i + 0.5) / tubes
            self.s.box(light, M, (x - 0.09, 0.5, h - 0.06), (x + 0.09, depth - 0.3, h - 0.01), skip="Z", div=9)

    def glazing(self, M, x0, x1, z0, z1, n, mat="alu", y=0.05):
        f = 0.05
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            self.s.box(mat, M, (x - f / 2, y - 0.04, z0), (x + f / 2, y + 0.04, z1))
        for z in (z0, z1 - f):
            self.s.box(mat, M, (x0, y - 0.04, z), (x1, y + 0.04, z + f))
        self.s.quad("glass", M, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), div=9)

    def fascia(self, M, w, z, i, h=0.95, y=-0.24):
        fw = min(w - 0.5, h * 3.92)
        self.lightbox(M @ T(0, y, z), fw, h, sign_h(i), d=-y)

    def g_shutter(self, M, w, h, sign):
        x = w / 2 - 0.35
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-x, 0.0, x, 2.6)], 0.16)
        self.s.quad("shutter", M, (-x, 0.14, 0), (x, 0.14, 0), (x, 0.14, 2.6), (-x, 0.14, 2.6))
        self.s.box("metal_dark", M, (-x, -0.16, 2.5), (x, 0.14, 2.78))
        self.s.box("alu", M, (-0.03, 0.08, 0), (0.03, 0.14, 2.5))
        if sign is not None:
            self.fascia(M, w, 2.85, sign, 0.8)
        for k in range(self.r.randint(1, 3)):
            i = self.r.choice([6, 7, 8, 9, 10, 11])
            px = self.r.uniform(-x, x - 0.6)
            self.s.quad("misc", M, (px, 0.125, 1.1), (px + 0.45, 0.125, 1.1), (px + 0.45, 0.125, 1.72), (px, 0.125, 1.72), uv=cell(i), div=9)

    def g_shop(self, M, w, h, sign, warm=False):
        x = w / 2 - 0.25
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-x, 0.12, x, 2.55)], 0.12)
        d = 2.7
        self.room(M, -x, x, 2.6, d, "white", "mosaic", "tube_warm" if warm else "tube")
        s = self.s
        for z in range(4):
            s.box("white", M, (-x + 0.05, d - 0.45, 0.35 + z * 0.52), (x - 0.05, d - 0.02, 0.38 + z * 0.52), skip="Y")
        v = self.r.random()
        s.quad("shelf", M, (-x + 0.05, d - 0.3, 0.38), (x - 0.05, d - 0.3, 0.38), (x - 0.05, d - 0.3, 2.4), (-x + 0.05, d - 0.3, 2.4), uv=((v, 0), (v + (2 * x) / 4.2, 1)))
        for k in (-0.5, 0.45):  # gondoles
            a = k * x
            s.box("shelf", M, (a - 0.6, 1.0, 0.06), (a + 0.6, 1.45, 1.25), uvs={"y": ((v + k, 0.25), (v + k + 0.3, 0.75))}, skip="z")
        self.glazing(M, -x, x, 0.12, 2.55, 4)
        self.fascia(M, w, 2.72, sign, 0.86)
        for k in range(2):
            px = self.r.uniform(-x, x - 0.7)
            s.quad("misc", M, (px, 0.04, 0.4), (px + 0.5, 0.04, 0.4), (px + 0.5, 0.04, 1.1), (px, 0.04, 1.1), uv=cell(self.r.choice([6, 8, 9, 10])), div=9)

    def g_izakaya(self, M, w, h, sign, cloth=0):
        s, x = self.s, w / 2 - 0.2
        self.facade("wood", M, -w / 2, w / 2, 0, h, [(-x, 0.55, x - 1.5, 2.2), (x - 1.35, 0.04, x, 2.2)], 0.12)
        self.room(M, -x, x, 2.5, 2.4, "wood", "wood", "tube_warm", 2)
        s.box("wood", M, (-x, 1.1, 0.06), (x - 1.5, 1.55, 1.05))
        s.quad("shelf", M, (-x, 2.35, 1.3), (x - 1.4, 2.35, 1.3), (x - 1.4, 2.35, 2.1), (-x, 2.35, 2.1), uv=((0.1, 0), (0.9, 0.5)))
        for i in range(3):
            self.prop("stool", M @ T(-x + 0.6 + i * 0.95, 0.75, 0.06))
        n = int((2 * x - 1.5) / 0.16)
        for i in range(n + 1):  # claustra
            a = -x + (2 * x - 1.5) * i / n
            s.box("wood", M, (a - 0.02, 0.0, 0.55), (a + 0.02, 0.05, 2.2), skip="zZ")
        for i in range(3):  # noren
            a = x - 1.35 + i * 0.45
            s.box("misc", M, (a + 0.01, -0.06, 1.5), (a + 0.44, -0.045, 2.15), uvs=dict(y=cell(cloth), Y=cell(cloth)), skip="xXzZ", div=0.25)
        s.pipe("wood", M, (x - 1.45, -0.05, 2.17), (x + 0.1, -0.05, 2.17), 0.018)
        # auvent de tuiles métalliques
        s.quad("corrugated", M, (-w / 2, -0.85, 2.36), (w / 2, -0.85, 2.36), (w / 2, 0, 2.72), (-w / 2, 0, 2.72))
        s.quad("wood", M, (-w / 2, 0, 2.66), (w / 2, 0, 2.66), (w / 2, -0.85, 2.3), (-w / 2, -0.85, 2.3))
        s.box("metal_dark", M, (-w / 2, -0.88, 2.29), (w / 2, -0.84, 2.37))
        for i in range(max(2, int(w / 1.1))):
            self.lantern(M @ T(-w / 2 + 0.55 + i * 1.05, -0.62, 1.72), 4 if i % 4 != 3 else 5)
        self.fascia(M, w, 2.8, sign, 0.78, y=-0.18)

    def g_entry(self, M, w, h, sign):
        s = self.s
        self.facade(self.wall, M, -w / 2, w / 2, 0, h, [(-w / 2 + 0.5, 0.0, -w / 2 + 2.1, 2.45), (-w / 2 + 2.7, 1.0, w / 2 - 0.5, 2.3)], 0.25)
        a, b = -w / 2 + 0.5, -w / 2 + 2.1
        self.room(M, a, b, 2.45, 3.0, "tile_white", "pavement", "tube", 1)
        for i in range(6):
            s.box("concrete", M, (a, 1.0 + i * 0.28, 0.06), (b, 3.0, 0.24 + i * 0.18), skip="Yz")
        s.box("alu", M, (b + 0.12, -0.12, 1.15), (b + 0.52, 0, 1.85))  # boîtes aux lettres
        self.window(M, -w / 2 + 2.7, 1.0, w / 2 - 0.5, 2.3, 0.25, lit=True, panes=3)
        s.box("concrete", M, (a - 0.15, -0.7, 2.6), (b + 0.15, 0, 2.74))
        s.box("tube", M, (a + 0.4, -0.45, 2.55), (b - 0.4, -0.35, 2.6), div=9)
        if sign is not None:
            self.fascia(M @ T(1.0), w - 2, 2.75, sign, 0.75)

    def g_project(self, M, w, h, key):
        """Boutique d'un projet : bandeau, vitrine et écran, tous dessinés par le site."""
        s, x = self.s, w / 2 - 0.3
        self.facade("metal_dark", M, -w / 2, w / 2, 0, h, [(-x, 0.25, x, 2.6)], 0.12)
        self.room(M, -x, x, 2.65, 2.6, "plaster", "wood", "tube_warm", 3)
        self.glazing(M, -x, x, 0.25, 2.6, 3, "metal_dark")
        self.panel(f"{key}:fascia", M @ T(0, -0.26, 2.72), w - 0.9, 0.98, d=0.26)
        self.panel(f"{key}:screen", M @ T(0, 0.85, 0.72), 2.75, 1.55, d=0.08)
        for a in (-0.9, 0.9):
            s.box("metal_dark", M, (a - 0.03, 0.87, 0.06), (a + 0.03, 0.91, 0.75))
        self.prop("plant", M @ T(-x + 0.5, 0.8, 0.06) @ S(2.6))
        self.prop("plant", M @ T(x - 0.5, 0.8, 0.06) @ S(2.2))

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
                s.box("concrete", M, (-w / 2, -0.06, z - 0.09), (w / 2, 0, z + 0.05), skip="Y")
            elif style == "ribbon":  # bureaux
                hs = [(-w / 2 + 0.25, z + 0.8, w / 2 - 0.25, z + 2.5)]
                self.facade(wall, M, -w / 2, w / 2, z, z + fh, hs, 0.12)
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
            q("corrugated", M, (-w / 2 - 0.2, -e, H - 0.1), (w / 2 + 0.2, -e, H - 0.1), (w / 2 + 0.2, 3.6, H + 1.5), (-w / 2 - 0.2, 3.6, H + 1.5))
            q("wood", M, (-w / 2 - 0.2, 0, H + 0.12), (w / 2 + 0.2, 0, H + 0.12), (w / 2 + 0.2, -e, H - 0.16), (-w / 2 - 0.2, -e, H - 0.16))
            s.pipe("metal_dark", M, (-w / 2 - 0.2, -e - 0.04, H - 0.12), (w / 2 + 0.2, -e - 0.04, H - 0.12), 0.06)
        else:
            q("concrete", M, (-w / 2, 0, H), (w / 2, 0, H), (w / 2, depth, H), (-w / 2, depth, H), div=3)
            s.box(wall, M, (-w / 2, 0, H), (w / 2, 0.18, H + 0.9))
            s.box("concrete", M, (-w / 2 - 0.04, -0.05, H + 0.9), (w / 2 + 0.04, 0.24, H + 0.98))
        # descentes d'eau, gaines, câbles, climatiseurs
        x = w / 2 - 0.12
        s.pipe("pipe", M, (x, -0.09, 0.1), (x, -0.09, H), 0.055, 7)
        for z in np.arange(1.2, H, 2.2):
            s.box("metal_dark", M, (x - 0.08, -0.16, z), (x + 0.08, 0, z + 0.04))
        if r.random() < 0.6:
            a = -w / 2 + 0.16
            s.box("alu", M, (a - 0.07, -0.13, 2.6), (a + 0.07, 0, H - 0.4), skip="Y", div=1)
            s.box("alu", M, (a - 0.16, -0.24, 1.35), (a + 0.16, 0, 1.85))
        if style in ("flat", "house") and floors:
            for f in range(floors):
                if r.random() < 0.65:
                    self.ac(M, r.uniform(-w / 2 + 0.9, w / 2 - 0.9), gh + f * fh - 0.02, -0.42)
        if r.random() < 0.6 and style != "house":
            t = M @ T(r.uniform(-1, 1), 2.6, H)
            s.lathe("alu", t, [(0.9, 0.8), (0.9, 2.5), (0.0, 2.9)], 14)
            for a in range(4):
                s.pipe("metal_dark", t, (0.7 * math.cos(a * 1.57), 0.7 * math.sin(a * 1.57), 0), (0.7 * math.cos(a * 1.57), 0.7 * math.sin(a * 1.57), 0.8), 0.04, 5)
        for i, (sx, sz, k, h) in enumerate(kw.get("blades", [])):
            self.blade(M, sx, sz, k, h / 4.9, h)

    # --- mobilier ----------------------------------------------------------------
    def lantern(self, M, k=4):
        prof = [(0.09, 0.0), (0.15, 0.05), (0.19, 0.14), (0.2, 0.24), (0.19, 0.34), (0.15, 0.43), (0.09, 0.48)]
        self.s.lathe("lantern", M, prof, 14, cell(k))
        self.s.pipe("metal_dark", M, (0, 0, 0.48), (0, 0, 0.62), 0.006, 4)

    def vending(self, M, k):
        s = self.s
        uv = ((k * 0.5 + 0.002, 0.002), (k * 0.5 + 0.498, 0.998))
        flat = ((k * 0.5 + 0.02, 0.33), (k * 0.5 + 0.05, 0.36))
        s.box("vending", M, (-0.5, 0, 0.08), (0.5, 0.72, 1.92), uvs=dict(y=uv, x=flat, X=flat, Z=flat, Y=flat), skip="z", div=0.3)
        s.box("metal_dark", M, (-0.47, 0.05, 0), (0.47, 0.68, 0.08))

    def pole(self, y, side):
        """Poteau électrique avec traverses, transformateur et lampadaire."""
        s, M = self.s, frame(y, side * 3.25)
        s.lathe("concrete", M, [(0.17, 0), (0.15, 5), (0.11, 10.8), (0, 10.85)], 14)
        s.lathe("misc", M, [(0.176, 0.5), (0.172, 1.7)], 14, cell(13))
        for z in (8.4, 9.3, 10.2):
            s.box("metal_dark", M, (-0.95, -0.05, z), (0.95, 0.05, z + 0.09))
            for x in (-0.85, -0.45, 0.45, 0.85):
                s.lathe("white", M @ T(x, 0, z + 0.09), [(0.045, 0), (0.05, 0.06), (0.03, 0.08), (0.05, 0.13), (0, 0.17)], 8)
        s.lathe("alu", M @ T(-side * 0.02, -0.42, 6.7), [(0, 0), (0.27, 0.02), (0.27, 0.85), (0.2, 0.93), (0, 0.95)], 16)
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
        s = self.s
        for x in (-0.52, 0.52):
            a = np.linspace(0, 2 * math.pi, 25)
            c = np.stack([x + 0.32 * np.cos(a), 0 * a, 0.34 + 0.32 * np.sin(a)], 1)
            s.tube("rubber", M, c, 0.018, 6)
            for k in range(10):
                t = k * math.pi / 5
                s.pipe("alu", M, (x, 0, 0.34), (x + 0.31 * math.cos(t), 0, 0.34 + 0.31 * math.sin(t)), 0.003, 3)
        P = dict(r=(-0.52, 0, 0.34), b=(-0.06, 0, 0.3), seat=(-0.2, 0, 0.78), h=(0.36, 0, 0.8), f=(0.52, 0, 0.34), bar=(0.3, 0, 1.02))
        for a, b, w in (("r", "b", 0.012), ("r", "seat", 0.01), ("b", "seat", 0.016), ("b", "h", 0.02), ("h", "f", 0.014), ("h", "bar", 0.014)):
            s.pipe("bike", M, P[a], P[b], w, 7)
        s.pipe("alu", M, (0.27, -0.27, 1.05), (0.27, 0.27, 1.05), 0.012, 6)
        s.box("rubber", M, (-0.34, -0.09, 0.84), (-0.08, 0.09, 0.9))
        s.pipe("alu", M, (-0.2, 0, 0.78), (-0.21, 0, 0.85), 0.013, 6)
        for z in (0.0, 0.08, 0.16, 0.24):  # panier
            for a, b in (((0.4, -0.17), (0.72, -0.17)), ((0.72, -0.17), (0.72, 0.17)), ((0.72, 0.17), (0.4, 0.17)), ((0.4, 0.17), (0.4, -0.17))):
                s.pipe("alu", M, (*a, 0.76 + z), (*b, 0.76 + z), 0.004, 3)
        for t in np.linspace(0, 1, 7):
            for yy in (-0.17, 0.17):
                s.pipe("alu", M, (0.4 + 0.32 * t, yy, 0.76), (0.4 + 0.32 * t, yy, 1.0), 0.003, 3)
            s.pipe("alu", M, (0.72, -0.17 + 0.34 * t, 0.76), (0.72, -0.17 + 0.34 * t, 1.0), 0.003, 3)
        s.pipe("alu", M, (-0.52, 0.1, 0.34), (-0.6, 0.14, 0.0), 0.01, 5)

    def cone(self, M):
        s = self.s
        s.box("cone", M, (-0.19, -0.19, 0), (0.19, 0.19, 0.035), skip="z")
        s.lathe("cone", M, [(0.15, 0.035), (0.1, 0.3)], 14)
        s.lathe("white", M, [(0.1, 0.3), (0.072, 0.45)], 14)
        s.lathe("cone", M, [(0.072, 0.45), (0.03, 0.7), (0, 0.7)], 14)

    def mirror(self, y, side):
        s, M = self.s, frame(y, side * 3.3)
        s.pipe("cone", M, (0, 0, 0), (0, 0, 3.1), 0.045, 9)
        D = M @ T(0, -0.1, 2.75) @ RZ(side * 0.35) @ RX(math.pi / 2 + 0.16)
        s.lathe("cone", D, [(0.0, -0.08), (0.36, -0.06), (0.37, 0.02), (0.33, 0.03)], 26)
        s.lathe("chrome", D, [(0.33, 0.0), (0.25, 0.035), (0.13, 0.06), (0.0, 0.068)], 26)

    def stand(self, key, y, u, turn, w, h, foot=0.28, d=0.24):
        """Panneau lumineux sur pied, tourné vers le passant."""
        M = frame(y, u) @ RZ(turn)
        self.panel(key, M @ T(0, 0, foot), w, h, d)
        for x in (-w / 2 + 0.12, w / 2 - 0.12):
            self.s.box("metal_dark", M, (x - 0.035, 0.06, 0), (x + 0.035, 0.16, foot))
            self.s.box("metal_dark", M, (x - 0.06, -0.24, 0), (x + 0.06, 0.46, 0.05))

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
            (5.6, 4, "balcony", "plaster", ("shop", 2, True), dict(blades=[(-2.4, 3.9, 1, 3.4)])),
            (6.6, 3, "flat", "tile_brown", ("izakaya", 0, 1), dict(blades=[(2.9, 3.9, 4, 3.6), (2.9, 7.7, 2, 3.0)])),
            (5.4, 2, "house", "corrugated", ("shutter", 11), {}),
            (6.6, 5, "ribbon", "tile_grey", ("shop", 7, True), dict(blades=[(2.9, 4.0, 7, 3.4), (2.9, 7.8, 8, 3.2)])),
            (5.4, 3, "flat", "tile_white", ("izakaya", 1, 3), dict(blades=[(2.3, 3.9, 0, 3.6)])),
            (7.0, 4, "balcony", "mosaic", ("project", "onbo"), dict(rail="solid", blades=[(-3.0, 4.2, 9, 3.4)])),
            (5.6, 1, "house", "wood", ("shutter", 8), {}),
            (6.4, 4, "flat", "concrete", ("shop", 0, True), dict(blades=[(2.8, 3.9, 4, 3.6), (2.8, 7.8, 6, 3.4)])),
            (6.0, 3, "balcony", "tile_grey", ("entry", 12), dict(blades=[(2.6, 4.0, 3, 3.2)])),
            (7.2, 3, "ribbon", "brick", ("shop", 2, True), dict(blades=[(3.2, 4.0, 1, 3.4)])),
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
        for side, rows in ((-1, L), (1, R)):
            y = -17.0
            for w, floors, style, wall, ground, kw in rows:
                if y + w / 2 > END - 2:
                    break
                if ground[0] == "project":
                    gap = want[ground[1]] - w / 2 - y
                    if gap > 2.4:  # comble l'espace restant avant la boutique
                        G = frame(y + gap / 2, side * HALF) @ RZ(-side * math.pi / 2)
                        fill = ("izakaya", 10, 0) if gap > 4.4 else ("shutter", None)
                        self.building(G, gap - 0.15, 2, "flat", "plaster", fill, depth=9.0)
                    y = max(y, want[ground[1]] - w / 2)
                M = frame(y + w / 2, side * HALF) @ RZ(-side * math.pi / 2)
                self.building(M, w, floors, style, wall, ground, **kw)
                y += w + r.choice([0.12, 0.2, 0.7])

        # Façade du fond : boutique de contact.
        E = frame(END - 2.0)
        self.wall = "tile_white"
        x = 3.6
        self.facade("wood", E, -7, 7, 0, 3.75, [(-x, 0.1, x, 2.7)], 0.12)
        self.room(E, -x, x, 2.75, 3.4, "plaster", "wood", "tube_warm", 4)
        s.box("wood", E, (-2.4, 1.9, 0.06), (1.0, 2.5, 1.05))
        for i in range(3):
            self.prop("stool", E @ T(-1.9 + i * 1.1, 1.4, 0.06))
            self.prop("plant", E @ T(1.9 + i * 0.6, 0.6, 0.06) @ S(2 + 0.4 * i))
        for z in (1.25, 1.75, 2.25):  # étagères du bar
            s.box("wood", E, (-2.6, 3.1, z), (1.4, 3.38, z + 0.035))
            s.quad("shelf", E, (-2.6, 3.2, z + 0.035), (1.4, 3.2, z + 0.035), (1.4, 3.2, z + 0.42), (-2.6, 3.2, z + 0.42), uv=((0.1, 0.25), (0.95, 0.5)))
        for i in range(5):
            self.lantern(E @ T(-3.0 + i * 1.5, 1.2, 2.0) @ S(0.85), 5 if i % 2 else 4)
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
            s.lathe("arch", A @ T(x), [(0.2, 0), (0.2, 0.3), (0.12, 0.34), (0.12, 5.9), (0.16, 5.95), (0, 6.1)], 16)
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
        for y, sd in ((10.8, 1), (53.4, -1), (88.4, 1)):
            self.prop("utility", at(y, sd, 0.42))
        for y, sd in ((5.0, 1), (30.0, 1), (60.0, -1), (87.0, -1)):
            self.prop("camera", at(y, sd, 0.05) @ T(0, 0, 3.4))

        # Silhouettes d'immeubles au-delà de la rue.
        for x, y, w, h in ((-24, 20, 14, 34), (26, 34, 16, 42), (-27, 58, 15, 30), (28, 70, 14, 36), (-20, 96, 14, 44), (22, 104, 16, 38), (-6, 138, 15, 56), (12, 146, 17, 47), (-24, 140, 14, 38), (31, 138, 13, 60), (-18, -8, 12, 28), (22, 2, 12, 30)):
            for k in range(1):
                s.box("tower", T(x, y), (-w / 2, -w / 2, 0), (w / 2, w / 2, h), uvs={f: ((0, 0), (round(w / 16, 2), h / 26)) for f in "xXyY"}, skip="zZ", div=30)
                s.box("concrete_dark", T(x, y), (-w / 2, -w / 2, h), (w / 2, w / 2, h + 0.6), skip="z", div=30)
                s.box("beacon", T(x, y), (-0.2, -0.2, h + 3.0), (0.2, 0.2, h + 3.4), div=9)
                s.pipe("metal_dark", T(x, y), (0, 0, h), (0, 0, h + 3.0), 0.08, 5)
        return s
