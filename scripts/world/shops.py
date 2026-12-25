"""Intérieurs des boutiques, un thème par enseigne, garnis d'objets scannés (shops_models.py).

Repère d'une boutique : X le long de la façade, Y vers le fond (0 = trottoir), Z vers le haut.
"""
import math

from geometry import RX, RZ, S, T

FLOOR = 0.06

# Lettrages collés sur les vitres : cellules de vinyl.png.
VINYL = {k: ((i % 2 * 0.5 + 0.004, 1 - (i // 2 + 1) * 0.125 + 0.004), (i % 2 * 0.5 + 0.496, 1 - i // 2 * 0.125 - 0.004)) for i, k in enumerate(["photo", "cafe", "bakery", "books", "florist", "laundry", "greengrocer", "bikes"])}
OPEN = ((0.012, 0.255), (0.238, 0.48))
HOURS = ((0.268, 0.252), (0.494, 0.478))
DASHES = ((0.0, 0.2), (1.0, 0.222))


def strip(i):
    return (i / 16 + 0.001, 1 - 384 / 1024), (i / 16 + 0.058, 0.999)


def tag(i):
    return (i / 16 + 0.002, 1 - 447 / 1024), (i / 16 + 0.06, 1 - 386 / 1024)


def fabric(i):
    return (i / 8 + 0.004, 1 - 677 / 1024), (i / 8 + 0.12, 1 - 552 / 1024)


def poster(i):
    return (i / 4 + 0.001, 1 - 1021 / 1024), (i / 4 + 0.248, 1 - 683 / 1024)


WASHER = ((0.0, 1 - 545 / 1024), (0.5, 1 - 451 / 1024))


class Shops:
    """À mélanger à street.Street : fournit `interior` et les thèmes."""

    def put(self, M, name, x, y, z=FLOOR, a=0.0, k=1.0):
        self.prop(name, M @ T(x, y, z) @ RZ(a) @ S(k))

    # --- agencement ---------------------------------------------------------------
    def shell(self, M, X, D, h, wall, floor, back=None, ceiling="white"):
        """Coque de la pièce, maillée assez fin pour garder les ombres de contact."""
        q, y0, f = self.s.quad, 0.12, FLOOR + 0.002
        q(floor, M, (-X, y0, FLOOR), (X, y0, FLOOR), (X, D, FLOOR), (-X, D, FLOOR), div=0.14)
        q(ceiling, M, (-X, D, h), (X, D, h), (X, y0, h), (-X, y0, h))
        q(wall, M, (-X, y0, f), (-X, D, f), (-X, D, h), (-X, y0, h), div=0.3)
        q(wall, M, (X, D, f), (X, y0, f), (X, y0, h), (X, D, h), div=0.3)
        q(back or wall, M, (-X, D, f), (X, D, f), (X, D, h), (-X, D, h), div=0.22)
        b = self.s.box  # plinthe et corniche
        for z0, z1, d in ((f, f + 0.09, 0.02), (h - 0.05, h, 0.028)):
            b("oak", M, (-X, D - d, z0), (X, D, z1), skip="Yz" if z0 == f else "YZ", bevel=0.005)
            b("oak", M, (-X, y0, z0), (-X + d, D, z1), skip="xz" if z0 == f else "xZ", bevel=0.005)
            b("oak", M, (X - d, y0, z0), (X, D, z1), skip="Xz" if z0 == f else "XZ", bevel=0.005)
        self.overhead(M, X, D, h, ceiling)
        self.fittings(M, X, D, h)

    def overhead(self, M, X, D, h, ceiling):
        """Plafond : dalles sur ossature, climatiseur, détecteurs ; ou solives quand il est en bois."""
        s, y0 = self.s, 0.12
        if ceiling == "walnut":
            n = max(3, round(2 * X / 0.62))
            for i in range(1, n):
                x = -X + 2 * X * i / n
                s.box("walnut", M, (x - 0.035, y0, h - 0.09), (x + 0.035, D, h), skip="yYZ", div=0.5, bevel=0.006)
        else:
            n, m = round(2 * X / 0.6), round((D - y0) / 0.6)
            for i in range(1, n):
                x = -X + 2 * X * i / n
                s.box("white", M, (x - 0.012, y0, h - 0.006), (x + 0.012, D, h), skip="yYZ", div=0.6, bevel=0)
            for i in range(1, m):
                y = y0 + (D - y0) * i / m
                s.box("white", M, (-X, y - 0.012, h - 0.006), (X, y + 0.012, h), skip="xXZ", div=0.6, bevel=0)
        # climatiseur à quatre voies, vers le fond, hors des dalles lumineuses
        A = M @ T(X * 0.42, D * 0.72, h)
        s.box("white", A, (-0.4, -0.4, -0.045), (0.4, 0.4, 0), skip="Z", div=0.3, bevel=0.012)
        for i in range(5):
            s.box("rubber", A, (-0.2, -0.17 + i * 0.075, -0.047), (0.2, -0.14 + i * 0.075, -0.044), skip="Z", div=1, bevel=0)
        for k in range(4):
            Q = A @ RZ(k * math.pi / 2)
            s.box("rubber", Q, (-0.27, -0.35, -0.0475), (0.27, -0.305, -0.044), skip="Z", div=1, bevel=0)
            s.box("white", Q, (-0.26, -0.338, -0.056), (0.26, -0.318, -0.046), skip="Z", div=1, bevel=0.002)
        for x, y, r in ((-X * 0.45, D * 0.62, 0.05), (X * 0.1, D * 0.85, 0.035), (-X * 0.2, 0.55, 0.05)):
            s.lathe("white", M @ T(x, y, h) @ RX(math.pi), [(0, 0.03), (r * 0.6, 0.03), (r, 0.012), (r, 0)][::-1], 14)

    def fittings(self, M, X, D, h):
        """Ce qui traîne sur tous les murs : goulotte, prises, interrupteurs, tableau, extincteur."""
        s = self.s
        for side in (-1, 1):
            W = M @ T(side * X, 0.62 + 0.2 * side, 0) @ RZ(-side * math.pi / 2)  # x : le long du mur, y négatif : vers la pièce
            s.box("white", W, (-0.035, -0.009, 0.27), (0.035, 0, 0.39), skip="Y", div=1, bevel=0.003)
            for z in (0.31, 0.35):
                s.box("rubber", W, (-0.012, -0.0098, z - 0.006), (0.012, -0.0088, z + 0.006), skip="Y", div=1, bevel=0)
        W = M @ T(X, 0.42) @ RZ(-math.pi / 2)
        s.box("white", W, (-0.04, -0.01, 1.2), (0.04, 0, 1.32), skip="Y", div=1, bevel=0.003)
        for z in (1.235, 1.275):
            s.box("white", W, (-0.022, -0.015, z), (0.022, -0.009, z + 0.03), skip="Y", div=1, bevel=0.002)
        s.box("white", M, (-X + 0.028, D - 0.045, h - 0.05 - 0.06), (X - 0.028, D, h - 0.05), skip="YZ", div=0.4, bevel=0.006)
        s.box("white", M, (-X, D - 0.028, 0.15), (-X + 0.04, D, h - 0.1), skip="xYzZ", div=0.4, bevel=0.006)

    def panels_light(self, M, X, D, h, n, light="tube"):
        """Dalles lumineuses encastrées."""
        for i in range(n):
            x = -X + 2 * X * (i + 0.5) / n
            self.s.box("alu", M, (x - 0.33, D * 0.3 - 0.03, h - 0.03), (x + 0.33, D * 0.3 + 0.63, h), skip="Z")
            self.s.quad(light, M, (x - 0.3, D * 0.3 + 0.6, h - 0.032), (x + 0.3, D * 0.3 + 0.6, h - 0.032), (x + 0.3, D * 0.3, h - 0.032), (x - 0.3, D * 0.3, h - 0.032), div=9)

    def spots(self, M, x0, x1, y, h, n):
        """Rail de spots braqués vers le fond."""
        s = self.s
        s.box("metal_dark", M, (x0, y - 0.02, h - 0.05), (x1, y + 0.02, h - 0.02))
        for i in range(n):
            P = M @ T(x0 + (x1 - x0) * (i + 0.5) / n, y, h - 0.12) @ RX(0.5)
            s.lathe("metal_dark", P, [(0.045, -0.12), (0.045, 0.05), (0, 0.06)], 10)
            s.lathe("spot", P, [(0.0, -0.1), (0.04, -0.1)], 10)

    def pendant(self, M, x, y, z, h, k=0.62):
        """Suspension industrielle, ampoule chaude visible par-dessous."""
        self.put(M, "lamp_metal", x, y, z, k=k)
        top = z + 1.36 * k
        if top < h:
            self.s.pipe("cable", M, (x, y, top - 0.02), (x, y, h), 0.006, 4)
        self.s.lathe("bulb", M @ T(x, y, z + 0.05 * k), [(0, 0), (0.075 * k, 0.03), (0.1 * k, 0.1), (0.07 * k, 0.17), (0, 0.2)], 10)

    def globe(self, M, x, y, z, h, k=0.8):
        self.put(M, "lamp_globe", x, y, z, k=k)
        self.s.pipe("cable", M, (x, y, z + 0.93 * k), (x, y, h), 0.006, 4)
        r, c = 0.219 * k, 0.215 * k
        self.s.lathe("bulb", M @ T(x, y, z + c), [(r * math.sin(a), -r * math.cos(a)) for a in [math.pi * i / 10 for i in range(11)]], 18)

    def table(self, M, x, y, w, d, h, z=FLOOR, mat="oak"):
        s = self.s
        s.box(mat, M, (x - w / 2, y - d / 2, z + h - 0.035), (x + w / 2, y + d / 2, z + h), div=0.2)
        for a in (-1, 1):
            for b in (-1, 1):
                u, v = x + a * (w / 2 - 0.04), y + b * (d / 2 - 0.04)
                s.box(mat, M, (u - 0.022, v - 0.022, z), (u + 0.022, v + 0.022, z + h - 0.035), skip="zZ", div=0.4)

    def rack(self, M, x0, x1, y0, y1, zs, mat="oak", top=None, back=True):
        """Bibliothèque : joues, tablettes et fond."""
        s, top = self.s, top or zs[-1] + 0.42
        n = max(1, round((x1 - x0) / 1.05))
        for i in range(n + 1):
            x = x0 + (x1 - x0) * i / n
            s.box(mat, M, (x - 0.015, y0, FLOOR), (x + 0.015, y1, top), skip="z", div=0.35)
        for z in [*zs, top - 0.025]:
            s.box(mat, M, (x0, y0, z), (x1, y1, z + 0.025), skip="Y", div=0.25)
        if back:
            s.quad(mat, M, (x0, y1 - 0.01, FLOOR), (x1, y1 - 0.01, FLOOR), (x1, y1 - 0.01, top), (x0, y1 - 0.01, top), div=0.35)
        return [(x0 + (x1 - x0) * i / n + 0.02, x0 + (x1 - x0) * (i + 1) / n - 0.02) for i in range(n)]

    def counter(self, M, x0, x1, y0, y1, h=0.95, mat="oak", top="metal_dark"):
        s = self.s
        s.box(mat, M, (x0, y0, FLOOR), (x1, y1, FLOOR + h - 0.04), skip="zZ", div=0.25)
        s.box(top, M, (x0 - 0.03, y0 - 0.04, FLOOR + h - 0.04), (x1 + 0.03, y1 + 0.02, FLOOR + h), div=0.2)

    def books(self, M, x0, x1, y, z, h=0.24):
        """Rangée de livres : paquets de hauteurs inégales, dos imprimés et tranches visibles."""
        q, x = self.q, x0
        while x < x1 - 0.12:
            n = q.randint(3, 9)
            hh = h * q.uniform(0.78, 1.0)
            w = min(n * hh * 32 / 240, x1 - x)
            u, row, d = q.randint(0, 64 - n) / 64, q.randint(0, 3), q.uniform(0.13, 0.17)
            front = ((u, 1 - (row + 1) * 240 / 1024 + 0.004), (u + n / 64, 1 - row * 240 / 1024 - 0.002))
            side = ((u + 0.002, front[0][1]), (u + 0.006, front[1][1]))
            y0 = y + q.uniform(0, 0.025)
            self.s.box("books", M, (x, y0, z), (x + w, y0 + d, z + hh), uvs=dict(y=front, Z=((0.1, 0.004), (0.4, 0.055)), x=side, X=side), skip="zY", div=0.3)
            x += w + (q.uniform(0.05, 0.16) if q.random() < 0.18 else 0.002)

    def pile(self, M, x, y, z, n):
        """Pile de livres à plat."""
        q = self.q
        for _ in range(n):
            w, d, h = q.uniform(0.13, 0.17), q.uniform(0.19, 0.24), q.uniform(0.015, 0.04)
            u, row = q.randint(0, 63) / 64, q.randint(0, 3)
            c = ((u + 0.003, 1 - (row + 0.9) * 240 / 1024), (u + 0.012, 1 - (row + 0.1) * 240 / 1024))
            page = ((0.1, 0.004), (0.3, 0.055))
            self.s.box("books", M @ T(x, y, z) @ RZ(q.uniform(-0.25, 0.25)), (-w / 2, -d / 2, 0), (w / 2, d / 2, h), uvs=dict(y=c, Z=c, x=page, X=page), skip="zY", div=1)
            z += h

    def picture(self, M, x, z, y, w, h, uv):
        self.s.box("metal_dark", M, (x - w / 2 - 0.02, y - 0.025, z - 0.02), (x + w / 2 + 0.02, y, z + h + 0.02), skip="Y", div=1)
        self.s.quad("paper", M, (x - w / 2, y - 0.027, z), (x + w / 2, y - 0.027, z), (x + w / 2, y - 0.027, z + h), (x - w / 2, y - 0.027, z + h), uv=uv, div=0.4)

    def strips(self, M, x0, x1, y, z, h=0.5, first=0):
        """Menu suspendu : une bande de papier par plat."""
        w, i, x = h / 6, first, x0
        while x + w < x1:
            a = self.q.uniform(-0.012, 0.012)
            self.s.quad("paper", M @ T(x + w / 2, y, z) @ RX(0.03), (-w / 2, a, 0), (w / 2, -a, 0), (w / 2, 0, h), (-w / 2, 0, h), uv=strip(i % 16), div=1)
            x += w * 1.28
            i += 1

    def price(self, M, x, y, z, k=0.09):
        self.s.quad("paper", M @ T(x, y, z) @ RX(-0.25), (-k / 2, 0, 0), (k / 2, 0, 0), (k / 2, 0, k), (-k / 2, 0, k), uv=tag(self.q.randint(0, 15)), div=1)

    def folded(self, M, x, y, z, n):
        """Pile de linge plié."""
        for _ in range(n):
            f, h = fabric(self.q.randint(0, 7)), self.q.uniform(0.035, 0.055)
            j = self.q.uniform(-0.012, 0.012)
            self.s.box("paper", M, (x - 0.17 + j, y - 0.13, z), (x + 0.17 + j, y + 0.13, z + h - 0.004), uvs={c: f for c in "xXyZ"}, skip="zY", div=0.4)
            z += h

    def bucket(self, M, x, y, z, plant, k=1.0, r=0.13, h=0.24, mat="alu", a=None, lift=0.0):
        """Seau de fleurs ou pot garni."""
        B = M @ T(x, y, z)
        self.s.lathe(mat, B, [(r * 0.74, 0), (r, h), (r * 1.06, h + 0.012), (r * 0.93, h)], 14)
        self.s.lathe("soil", B, [(r * 0.94, h - 0.025), (0, h - 0.015)], 14)
        self.put(M, plant, x, y, z + h - 0.03 + lift, self.q.uniform(0, 6.28) if a is None else a, k)

    def stepped(self, M, x0, x1, y0, steps, rise=0.24, tread=0.34, base=0.32):
        """Présentoir en gradins ; renvoie (y milieu, z dessus) de chaque marche."""
        out = []
        for i in range(steps):
            y, z = y0 + i * tread, FLOOR + base + i * rise
            self.s.box("oak", M, (x0, y, z - 0.03), (x1, y + tread, z), skip="Y", div=0.2)
            self.s.quad("oak", M, (x0, y + 0.02, FLOOR if i == 0 else z - rise), (x1, y + 0.02, FLOOR if i == 0 else z - rise), (x1, y + 0.02, z - 0.03), (x0, y + 0.02, z - 0.03), div=0.3)
            out.append((y + tread / 2, z))
        for x in (x0, x1):
            for i in range(steps):
                z = FLOOR + base + i * rise
                self.s.box("oak", M, (x - 0.012, y0 + i * tread, FLOOR), (x + 0.012, y0 + (i + 1) * tread, z), skip="z", div=0.4)
        return out

    def door(self, M, x0, x1, z1, mat="alu", y=0.05):
        """Battant plus épais que la vitrine, avec barre de tirage."""
        s, f = self.s, 0.085
        for a, b in ((x0 + 0.03, x0 + 0.03 + f), (x1 - 0.03 - f, x1 - 0.03)):
            s.box(mat, M, (a, y - 0.03, 0.13), (b, y + 0.03, z1 - 0.06), div=0.8)
        for a, b in ((0.13, 0.34), (z1 - 0.06 - f, z1 - 0.06)):
            s.box(mat, M, (x0 + 0.03 + f, y - 0.03, a), (x1 - 0.03 - f, y + 0.03, b), div=0.8)
        for d in (-0.085, 0.085):
            s.pipe("chrome", M, (x0 + 0.075, y + d, 0.85), (x0 + 0.075, y + d, 1.45), 0.014, 8)
            for z in (0.92, 1.38):
                s.pipe("chrome", M, (x0 + 0.075, y, z), (x0 + 0.075, y + d, z), 0.009, 6)

    def sticker(self, M, uv, x, z, w, h, y=0.036):
        self.s.quad("vinyl", M, (x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y, z + h), (x - w / 2, y, z + h), uv=uv, div=0.4)

    # --- thèmes : X demi-largeur utile, D profondeur, h plafond, door abscisse du battant ---------
    def t_photo(self, M, X, D, h, door):
        s = self.s
        self.shell(M, X, D, h, "wall_cream", "parquet")
        self.panels_light(M, X, D, h, 3)
        self.spots(M, -X + 0.3, door - 0.3, 0.5, h, 5)
        w = door - 0.75 + X  # largeur de la vitrine hors porte
        plinths = ((0.07, 0.62, "camera", 1.25, 0.5), (0.23, 0.9, "movie_camera", 1.0, 2.6), (0.4, 0.5, "frame_a", 1.25, 0.2), (0.53, 0.72, "camera", 1.1, -0.6), (0.68, 0.44, "frame_b", 1.3, -0.25), (0.84, 0.86, "camera", 1.2, 0.15))
        for t, z, name, k, a in plinths:
            x = -X + 0.15 + w * t
            s.box("white", M, (x - 0.17, 0.36, FLOOR), (x + 0.17, 0.7, z), skip="z", div=0.14)
            self.put(M, name, x, 0.53, z, a, k)
        # plateau : fond papier, tabouret, boîte à lumière et caméra sur trépied
        c = -X + 1.35
        arc = [(D - 0.05, 2.3), (D - 0.05, 0.75), (D - 0.12, 0.4), (D - 0.32, 0.18), (D - 0.62, 0.09), (D - 1.3, 0.075)]
        for (y0, z0), (y1, z1) in zip(arc, arc[1:]):
            s.quad("backdrop", M, (c - 0.95, y1, z1), (c + 0.95, y1, z1), (c + 0.95, y0, z0), (c - 0.95, y0, z0), div=0.25)
        s.pipe("metal_dark", M, (c - 1.1, D - 0.06, 2.32), (c + 1.1, D - 0.06, 2.32), 0.035, 8)
        self.put(M, "bar_stool", c, D - 0.75, 0.08)
        L = M @ T(c + 1.35, D - 1.15, 1.75) @ RZ(-0.9)
        s.box("metal_dark", L, (-0.3, 0.0, -0.3), (0.3, 0.16, 0.3), skip="y", div=1)
        s.quad("tube", L, (-0.28, -0.01, -0.28), (0.28, -0.01, -0.28), (0.28, -0.01, 0.28), (-0.28, -0.01, 0.28), div=9)
        for a in range(3):
            t = a * 2.094 + 0.4
            s.pipe("metal_dark", M, (c + 1.35, D - 1.05, 0.7), (c + 1.35 + 0.35 * math.cos(t), D - 1.05 + 0.35 * math.sin(t), FLOOR), 0.012, 5)
        s.pipe("metal_dark", M, (c + 1.35, D - 1.05, 0.6), (c + 1.35, D - 1.05, 1.7), 0.014, 6)
        # comptoir et cadres au mur
        self.counter(M, 0.55, X - 0.25, D - 1.0, D - 0.55, mat="white", top="oak")
        self.put(M, "register", X - 0.85, D - 0.78, 1.01, 0.15, 0.62)
        self.put(M, "camera", 0.95, D - 0.8, 1.01, -0.4)
        self.put(M, "books_old", 1.45, D - 0.75, 1.01, 0.1, 0.7)
        for x, z, n in ((0.75, 1.75, "frame_c"), (1.45, 1.55, "frame_d"), (2.1, 1.75, "frame_e")):
            if x < X - 0.35:
                self.put(M, n, x, D - 0.05, z)
        s.box("oak", M, (0.5, D - 0.24, 1.36), (X - 0.2, D - 0.01, 1.385), skip="Y", div=0.2)
        for i in range(int((X - 0.8) / 0.34)):
            self.put(M, ("camera", "camera", "frame_a", "camera", "frame_b")[i % 5], 0.7 + i * 0.34, D - 0.13, 1.385, 0.3 - 0.2 * (i % 4), 0.8)
        for x, a in ((-X + 0.62, 0.3), (-X + 0.15 + w * 0.6, -0.2)):  # valises et livres au pied des socles
            self.put(M, "suitcase", x, 0.95, a=a, k=0.8)
            self.put(M, "books_old", x, 0.95, FLOOR + 0.455, a, 0.7)
        for i, z in enumerate((1.25, 1.25)):
            self.picture(M @ T(X - 0.02, 1.0 + i * 0.9) @ RZ(-math.pi / 2), 0, z, 0, 0.55, 0.73, poster((1, 2)[i]))
        self.sticker(M, VINYL["photo"], -X + 1.15, 1.95, 1.5, 0.375)

    def t_cafe(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_green", "parquet", ceiling="wall_cream")
        self.panels_light(M, X, D, h, 2, "tube_warm")
        self.spots(M, -X + 0.3, X - 0.3, D - 1.5, h, 5)
        for i, x in enumerate((-X + 0.95, 0.35 * door - 0.05)):
            self.put(M, "round_table", x, 0.95, a=0.3 * i, k=0.62)
            z = FLOOR + 1.01 * 0.62
            self.put(M, "chair", x - 0.62, 1.0, a=-math.pi / 2 + 0.15, k=0.92)
            self.put(M, "chair", x + 0.62, 1.05, a=math.pi / 2 - 0.25, k=0.92)
            self.put(M, "tea_set", x + 0.02, 0.93, z, 0.35 + i * 2.4, 0.62)
            self.put(M, ("cake_berry", "cake_carrot")[i], x + 0.05, 1.18, z, i, 0.85)
            self.pendant(M, x, 0.95, 1.58, h)
        c0, c1 = -X + 0.75, X - 0.35
        self.counter(M, c0, c1, D - 1.25, D - 0.75, 1.0)
        z = FLOOR + 1.0
        for x, n, a, k in ((0.08, "register", 0.2, 0.6), (0.24, "croissant", 0.3, 1), (0.3, "croissant", 1.2, 1), (0.36, "croissant", 0.6, 1), (0.48, "cake_berry", 0, 1), (0.6, "cake_carrot", 0, 1), (0.75, "tea_set", 0.4, 0.7), (0.9, "pot_enamel", 0.5, 0.8)):
            self.put(M, n, c0 + (c1 - c0) * x, D - 1.0, z, a, k)
        for i in range(3):
            self.put(M, "bar_stool", c0 + 0.7 + i * 0.85, D - 1.55, a=i)
        for zz in (1.5, 1.95):
            s.box("oak", M, (-X + 0.5, D - 0.28, zz), (X - 0.5, D - 0.01, zz + 0.03), skip="Y", div=0.2)
            x = -X + 0.65
            while x < X - 0.7:
                n = q.choice(["wine_a", "wine_b", "wine_c", "wine_d", "vase_a", "vase_b", "vase_c", "bowl", "pot_brass", "vase_d"])
                k = {"vase_a": 0.75, "vase_b": 0.75, "vase_c": 0.75, "vase_d": 0.75, "bowl": 0.7, "pot_brass": 0.7}.get(n, 0.95)
                self.put(M, n, x, D - 0.15, zz + 0.03, q.uniform(0, 6), k)
                x += 0.13 if n[:4] == "wine" else 0.3
        self.put(M, "plant_a", -X + 0.38, D - 1.75, k=1.05)
        self.put(M, "plant_b", X - 0.4, D - 1.9, a=1, k=0.9)
        self.picture(M @ T(-X + 0.02, 1.35) @ RZ(math.pi / 2), 0, 1.2, 0, 0.5, 0.66, poster(2))
        self.put(M, "clock", X - 0.35, D - 0.06, 2.12)
        self.sticker(M, VINYL["cafe"], -X + 0.95, 2.0, 1.4, 0.35)

    def t_books(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_cream", "parquet")
        self.panels_light(M, X, D, h, 3, "tube_warm")
        zs = [0.12, 0.46, 0.8, 1.14, 1.48, 1.82]
        for a, b in self.rack(M, -X + 0.05, X - 0.05, D - 0.32, D - 0.02, zs, "walnut", 2.2):
            for z in zs:
                self.books(M, a, b, D - 0.3, z + 0.025, 0.27)
        for sd in (-1, 1):  # rayonnages le long des murs latéraux
            W = M @ T(sd * X, D / 2) @ RZ(-sd * math.pi / 2)
            for a, b in self.rack(W, -D / 2 + 0.45, D / 2 - 0.4, -0.32, -0.02, zs, "walnut", 2.2):
                for z in zs:
                    self.books(W, a, b, -0.3, z + 0.025, 0.27)
        # vitrine : gradins de livres, face visible
        for k, (y, z) in enumerate(self.stepped(M, -X + 0.45, door - 0.75, 0.28, 2, 0.2, 0.3, 0.5)):
            x = -X + 0.62
            while x < door - 0.95:
                r = q.random()
                if r < 0.45:
                    self.pile(M, x, y, z, q.randint(2, 6))
                    x += 0.27
                elif r < 0.8:  # livre debout, couverture imprimée
                    i = q.randint(0, 3)
                    self.s.box("paper", M @ T(x, y + 0.02, z) @ RX(-0.2), (-0.08, 0, 0), (0.08, 0.02, 0.22), uvs=dict(y=poster(i), Z=tag(0), x=fabric(i), X=fabric(i)), skip="zY", div=1)
                    x += 0.22
                else:
                    self.put(M, "books_old", x + 0.14, y, z, q.uniform(-0.2, 0.2), 0.7)
                    x += 0.5
        self.table(M, -0.55, 1.75, 1.5, 0.7, 0.72, mat="walnut")
        for i in range(9):
            self.pile(M, -1.15 + i % 5 * 0.3, 1.58 + i // 5 * 0.33, FLOOR + 0.72, q.randint(2, 8))
        self.put(M, "desk_lamp", 0.1, 1.85, FLOOR + 0.72, 0.6, 0.6)
        self.put(M, "armchair", X - 0.95, 1.55, a=0.5)
        self.put(M, "ladder", -X + 1.0, D - 0.85, a=0.12, k=1.1)
        for x in (-1.3, 0.2):
            self.globe(M, x, 1.35, 1.72, h, 0.62)
        self.sticker(M, VINYL["books"], -X + 1.0, 1.95, 1.3, 0.325)

    def t_florist(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_green", "terrazzo", back="brick")
        self.panels_light(M, X, D, h, 3)
        self.spots(M, -X + 0.3, door - 0.3, 0.42, h, 5)
        flora = [("gazania_a", 2.0), ("gazania_b", 1.7), ("gazania_c", 1.55), ("empodium_a", 1.9), ("empodium_b", 2.2), ("calathea_b", 1.15), ("anthurium_c", 0.72), ("gazania_b", 1.8), ("gazania_c", 1.5)]
        j = 0
        for k, (y, z) in enumerate(self.stepped(M, -X + 0.15, door - 0.72, 0.3, 4)):
            x = -X + 0.36 + 0.12 * (k % 2)
            while x < door - 0.85:
                n, kk = flora[j % len(flora)]
                j += 1
                self.bucket(M, x, y, z, n, kk, 0.1, 0.15, ("alu", "terracotta", "white", "bike")[j % 4 if j % 3 else 0], lift=0.02 if n[:3] != "gaz" else -0.05)
                if q.random() < 0.6:
                    self.price(M, x + 0.1, y - 0.145, z + 0.01)
                x += q.uniform(0.29, 0.34)
        self.put(M, "watering_can", door - 0.35, 1.25, a=0.7, k=0.95)
        self.put(M, "plant_a", X - 0.45, D - 0.5, a=2, k=1.2)
        self.put(M, "plant_b", X - 0.5, D - 1.35, a=1)
        self.counter(M, -0.2, X - 1.05, D - 0.95, D - 0.45)
        for x, n, k in ((0.0, "vase_blue", 0.9), (0.35, "vase_a", 0.9), (0.62, "vase_c", 0.9), (1.05, "vase_d", 0.9)):
            self.put(M, n, x, D - 0.7, FLOOR + 0.95, x * 5, k)
        self.put(M, "plant_b", -X + 0.6, D - 0.45, a=4, k=1.1)
        for i in range(4):
            x = -X + 0.8 + i * 1.05
            s.box("oak", M, (x - 0.35, D - 0.26, 1.8), (x + 0.35, D - 0.01, 1.83), skip="Y", div=0.2)
            self.bucket(M, x - 0.15, D - 0.14, 1.83, ("calathea_b", "anthurium_b", "calathea", "anthurium_c")[i], 0.62, 0.09, 0.14, "terracotta")
        self.sticker(M, VINYL["florist"], -X + 0.9, 2.05, 1.2, 0.3)

    def t_bakery(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_cream", "terrazzo", back="brick")
        self.panels_light(M, X, D, h, 2, "tube_warm")
        for i, x in enumerate((-X + 0.8, -X + 1.95, -X + 3.1)):
            self.pendant(M, x, 0.65, 1.62, h, 0.55)
        for k, (y, z) in enumerate(self.stepped(M, -X + 0.15, door - 0.72, 0.28, 3, 0.2, 0.4, 0.5)):
            x = -X + 0.45
            while x < door - 0.95:
                r = q.randint(0, 3) if k else q.randint(0, 2)
                if r == 0:  # plateau de croissants
                    s.box("alu", M, (x - 0.2, y - 0.15, z), (x + 0.2, y + 0.15, z + 0.012), skip="z", div=0.2)
                    for i in range(6):
                        self.put(M, "croissant", x - 0.125 + i % 3 * 0.125, y - 0.07 + i // 3 * 0.14, z + 0.012, 1.3 + q.uniform(-0.2, 0.2), 0.85)
                    x += 0.47
                elif r == 1:  # petits pains sur planche
                    s.box("walnut", M, (x - 0.19, y - 0.15, z), (x + 0.19, y + 0.15, z + 0.018), skip="z", div=0.2)
                    for i in range(8):
                        self.put(M, "bun", x - 0.135 + i % 4 * 0.09, y - 0.065 + i // 4 * 0.13, z + 0.018, q.uniform(0, 6), 0.8)
                    x += 0.45
                elif r == 2:
                    n = q.choice(["cake_berry", "cake_carrot"])
                    s.lathe("white", M @ T(x, y, z), [(0.07, 0), (0.02, 0.02), (0.02, 0.09), (0.15, 0.1), (0.15, 0.112), (0, 0.112)], 18)
                    self.put(M, n, x, y, z + 0.112, q.uniform(0, 6))
                    x += 0.4
                else:
                    self.put(M, "basket", x, y, z, 0.1, 0.8)
                    for i in range(7):
                        self.put(M, "bun", x + 0.075 * math.cos(i * 1.05) * (i > 0), y + 0.06 * math.sin(i * 1.05) * (i > 0), z + 0.055 + 0.03 * (i == 0), i, 0.85)
                    x += 0.42
                self.price(M, x - 0.26, y - 0.18, z + 0.004, 0.08)
        self.counter(M, 0.1, X - 0.3, D - 1.15, D - 0.7)
        self.put(M, "register", X - 0.75, D - 0.92, 1.01, 0.2, 0.62)
        self.put(M, "cake_berry", 0.45, D - 0.92, 1.01)
        self.put(M, "cake_carrot", 0.85, D - 0.92, 1.01)
        for z in (1.35, 1.75):
            s.box("oak", M, (-X + 0.2, D - 0.36, z), (X - 0.2, D - 0.01, z + 0.03), skip="Y", div=0.2)
            x = -X + 0.45
            while x < X - 0.4:
                self.put(M, "basket", x, D - 0.18, z + 0.03, q.uniform(-0.1, 0.1), 0.85)
                for i in range(5):
                    self.put(M, "croissant" if int(x * 7) % 2 else "bun", x - 0.08 + 0.04 * i, D - 0.18 + 0.03 * (i % 2), z + 0.09, i, 0.95)
                x += 0.48
        self.put(M, "hamper", X - 0.45, 1.7, k=0.9)
        self.sticker(M, VINYL["bakery"], -X + 1.1, 2.0, 1.6, 0.4)

    def t_diner(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_cream", "terrazzo")
        self.panels_light(M, X, D, h, 3, "tube_warm")
        for i, x in enumerate((-X + 0.95, 0.45 * door - 0.2)):
            self.table(M, x, 0.85, 0.75, 0.68, 0.72, mat="walnut")
            for a, r in ((-0.68, -math.pi / 2), (0.68, math.pi / 2)):
                self.put(M, "chair", x + a, 0.88, a=r + q.uniform(-0.2, 0.2), k=0.92)
            z = FLOOR + 0.72
            self.put(M, "bowl", x - 0.18, 0.85, z, 0, 0.9)
            self.put(M, "bowl", x + 0.2, 0.8, z, 1, 0.75)
            self.put(M, "cleaner_c", x + 0.02, 1.08, z, 0, 0.42)
            self.pendant(M, x, 0.85, 1.6, h, 0.55)
        c0, c1 = -X + 0.3, X - 0.9
        self.counter(M, c0, c1, D - 1.2, D - 0.75, 1.0, "walnut", "oak")
        for i in range(5):
            x = c0 + 0.45 + i * (c1 - c0 - 0.8) / 4
            self.put(M, "bar_stool", x, D - 1.55, a=i)
            self.put(M, ("bowl", "pot_enamel", "bowl", "tea_set", "pot_brass")[i], x, D - 0.98, FLOOR + 1.0, i, 0.75)
        self.strips(M, -X + 0.35, X - 0.8, D - 0.03, 1.8)
        s.box("walnut", M, (-X + 0.2, D - 0.3, 1.4), (X - 0.9, D - 0.01, 1.43), skip="Y", div=0.2)
        x = -X + 0.4
        while x < X - 1.1:
            n = q.choice(["wine_a", "wine_b", "wine_c", "bowl", "vase_c"])
            self.put(M, n, x, D - 0.16, 1.43, q.uniform(0, 6), 0.9)
            x += 0.12 if n[:4] == "wine" else 0.32
        self.put(M, "tv", X - 0.45, D - 0.4, 1.75, 0.35, 0.95)
        s.box("oak", M, (X - 0.8, D - 0.65, 1.71), (X, D, 1.75), skip="YX", div=0.3)
        self.put(M, "clock", X - 1.2, D - 0.06, 2.15)
        self.put(M, "plant_b", X - 0.4, D - 1.1, a=2, k=0.85)

    def t_laundry(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "tile_white", "terrazzo")
        self.panels_light(M, X, D, h, 3)
        n = int((2 * X - 0.2) / 0.74)
        for row in range(2):
            for i in range(n):
                x, z, y = -X + 0.1 + 0.37 + i * (2 * X - 0.2) / n, FLOOR + 0.05 + row * 1.02, D - 0.72
                s.box("white", M, (x - 0.345, y, z), (x + 0.345, D - 0.02, z + 0.99), skip="Y", div=0.25)
                s.quad("paper", M, (x - 0.33, y - 0.004, z + 0.82), (x + 0.33, y - 0.004, z + 0.82), (x + 0.33, y - 0.004, z + 0.945), (x - 0.33, y - 0.004, z + 0.945), uv=WASHER, div=0.4)
                P = M @ T(x, y, z + 0.44) @ RX(math.pi / 2)
                s.lathe("chrome", P, [(0.27, 0), (0.275, 0.035), (0.25, 0.055), (0.205, 0.045), (0.2, 0.02)], 26)
                s.lathe("rubber", P, [(0.2, 0.012), (0.0, 0.006)], 22)
                if q.random() < 0.7:  # linge derrière le hublot
                    f = fabric(q.randint(0, 7))
                    s.lathe("paper", P @ T(0, -0.05, 0.004), [(0.145, 0.006), (0.12, 0.03), (0.06, 0.035), (0, 0.024)], 12, f)
                s.box("metal_dark", M, (x + 0.225, y - 0.07, z + 0.4), (x + 0.26, y - 0.03, z + 0.5))
        self.table(M, -0.55, 1.35, 2.0, 0.72, 0.82, mat="white")
        for i in range(5):
            self.folded(M, -1.3 + i * 0.4, 1.35 + 0.08 * (i % 2), FLOOR + 0.82, q.randint(3, 8))
        self.put(M, "hamper", -X + 0.5, 1.1, k=0.95)
        self.folded(M, -X + 0.5, 1.08, FLOOR + 0.3, 3)
        self.put(M, "basket", X - 0.6, 1.5, k=1.1)
        for i in range(3):
            self.put(M, "bar_stool", -X + 0.7 + i * 0.62, 0.5, a=i, k=0.68)
        s.box("oak", M, (X - 0.3, 0.7, 1.2), (X - 0.02, 1.9, 1.23), skip="X", div=0.25)
        for i in range(9):
            self.put(M, ("cleaner_a", "cleaner_b", "cleaner_c")[i % 3], X - 0.16, 0.8 + i * 0.12, 1.23, -math.pi / 2)
        self.sticker(M, VINYL["laundry"], -X + 1.25, 1.95, 2.0, 0.5)

    def t_greengrocer(self, M, X, D, h, door):
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_cream", "concrete")
        self.panels_light(M, X, D, h, 2)
        for i in range(4):
            self.pendant(M, -X + 0.6 + i * 1.05, 0.8, 1.72, h, 0.5)
        goods = [("apple", 0.092, 1), ("lemon", 0.075, 1), ("sweet_potato", 0.085, 1.35), ("pomegranate", 0.11, 0.95), ("onion", 0.08, 1.05), ("avocado", 0.1, 0.9), ("pears", 0.16, 0.95), ("lemon", 0.075, 1), ("apple", 0.092, 1)]
        j = 0
        for k, (y, z) in enumerate(self.stepped(M, -X + 0.12, door - 0.72, 0.28, 3, 0.26, 0.42, 0.42)):
            n = int((door - 0.72 + X - 0.12) / 0.62)
            for i in range(n):
                x = -X + 0.12 + 0.31 + i * 0.62
                name, step, kk = goods[(j * 2 + k) % len(goods)]
                j += 1
                # cagette inclinée vers le client
                C = M @ T(x, y, z) @ RX(0.16)
                for lo, hi in (((-0.29, -0.19, 0), (0.29, -0.175, 0.12)), ((-0.29, 0.175, 0), (0.29, 0.19, 0.12)), ((-0.29, -0.175, 0), (-0.275, 0.175, 0.12)), ((0.275, -0.175, 0), (0.29, 0.175, 0.12))):
                    s.box("oak", C, lo, hi, skip="z", div=0.3)
                s.quad("soil", C, (-0.275, -0.175, 0.045), (0.275, -0.175, 0.045), (0.275, 0.175, 0.045), (-0.275, 0.175, 0.045), div=0.3)
                nx, ny = int(0.54 / step), int(0.34 / step)
                for a in range(nx):
                    for b in range(ny):
                        u = (a - (nx - 1) / 2) * 0.53 / nx + q.uniform(-0.006, 0.006)
                        v = (b - (ny - 1) / 2) * 0.33 / ny + q.uniform(-0.006, 0.006)
                        self.prop(name, C @ T(u, v, 0.05 + q.uniform(0, 0.012)) @ RZ(q.uniform(0, 6.28)) @ RX(q.uniform(-0.3, 0.3)) @ S(kk))
                self.price(M, x + 0.12, y - 0.215, z + 0.03, 0.12)
        self.counter(M, 0.3, X - 0.3, D - 1.0, D - 0.55)
        self.put(M, "register", X - 0.8, D - 0.78, 1.01, 0.1, 0.62)
        self.put(M, "bananas", 0.6, D - 0.8, 1.01, 0.4, 0.9)
        self.put(M, "hamper", 1.2, D - 0.8, 1.01, 0, 0.6)
        for z in (1.3, 1.75):
            s.box("oak", M, (-X + 0.2, D - 0.32, z), (X - 0.2, D - 0.01, z + 0.03), skip="Y", div=0.2)
            x = -X + 0.4
            while x < X - 0.4:
                n = q.choice(["wine_a", "wine_c", "basket", "vase_a", "vase_c", "wine_b"])
                self.put(M, n, x, D - 0.16, z + 0.03, 0, 0.85)
                x += 0.12 if n[:4] == "wine" else 0.36
        for i in range(3):
            self.put(M, "crate", X - 0.55, 1.35 + 0.02 * i, FLOOR + i * 0.35, 0.08 * i, 0.95)
        self.sticker(M, VINYL["greengrocer"], -X + 0.9, 2.05, 1.2, 0.3)

    def t_bikes(self, M, X, D, h, door):
        s = self.s
        self.shell(M, X, D, h, "wall_cream", "concrete", back="wall_green")
        self.panels_light(M, X, D, h, 3)
        self.spots(M, -X + 0.3, door - 0.3, 0.4, h, 4)
        for i, x in enumerate((-X + 0.95, 0.4 * door - 0.05)):
            s.box("oak", M, (x - 0.85, 0.35, FLOOR), (x + 0.85, 0.95, FLOOR + 0.1 + 0.1 * i), skip="z", div=0.15)
            self.bicycle(M @ T(x, 0.65, FLOOR + 0.1 + 0.1 * i) @ RZ(0.12 - 0.3 * i))
        for i, (x, z) in enumerate(((-X + 1.05, 1.35), (-X + 2.95, 1.35))):  # vélos accrochés au fond
            self.bicycle(M @ T(x, D - 0.22, z))
        self.table(M, -0.6, D - 0.55, 2.4, 0.7, 0.86, mat="walnut")
        self.put(M, "tool_chest", -1.3, D - 0.55, FLOOR + 0.86, 0.1, 0.8)
        self.put(M, "cleaner_b", -0.6, D - 0.5, FLOOR + 0.86)
        self.put(M, "cleaner_a", -0.45, D - 0.6, FLOOR + 0.86, 1)
        self.put(M, "desk_lamp", 0.2, D - 0.5, FLOOR + 0.86, 0.5, 0.75)
        for i in range(4):
            self.put(M, "tyre", X - 0.5, D - 0.6, FLOOR + i * 0.17, i)
        self.put(M, "tool_chest", X - 0.55, 1.5, a=0.3 - math.pi / 2)
        self.put(M, "ladder", -X + 0.45, D - 1.2, a=0.4, k=1.2)
        for i in range(3):  # chambres et jantes au mur
            R = M @ T(X - 0.03, 0.8 + i * 0.75, 1.75) @ RZ(-math.pi / 2) @ RX(math.pi / 2)
            s.lathe("rubber", R, [(0.33, 0), (0.35, 0.02), (0.33, 0.04), (0.305, 0.03), (0.305, 0.01), (0.33, 0)], 28)
            for k in range(12):
                t = k * math.pi / 6
                s.pipe("alu", R, (0, 0, 0.02), (0.31 * math.cos(t), 0.31 * math.sin(t), 0.02), 0.0025, 3)
        self.picture(M, X - 0.9, 1.35, D - 0.01, 0.6, 0.8, poster(1))
        self.sticker(M, VINYL["bikes"], -X + 1.0, 1.95, 1.5, 0.375)

    def t_keys(self, M, X, D, h, door):
        """Clés et cordonnerie : valises, horloges, petits objets."""
        self.shell(M, X, D, h, "wall_cream", "parquet")
        self.panels_light(M, X, D, h, 3)
        zs = [0.3, 0.75, 1.2, 1.65]
        for a, b in self.rack(M, -X + 0.1, X - 0.1, D - 0.4, D - 0.02, zs, "oak", 2.1):
            for i, z in enumerate(zs):
                n, k = self.q.choice([("suitcase", 0.8), ("books_old", 1), ("vase_blue", 0.8), ("pot_brass", 1), ("camera", 1.2), ("suitcase", 0.7)])
                self.put(M, n, (a + b) / 2, D - 0.22, z + 0.025, 0, k)
        self.counter(M, -X + 0.6, door - 0.8, 1.6, 2.05, mat="walnut")
        self.put(M, "register", door - 1.3, 1.82, 1.01, 0.1, 0.62)
        for y, z in self.stepped(M, -X + 0.15, door - 0.72, 0.25, 2, 0.22, 0.3, 0.3):
            x = -X + 0.4
            while x < door - 1.0:
                n, k, w = self.q.choice([("suitcase", 0.62, 0.5), ("clock", 0.95, 0.4), ("vase_blue", 0.8, 0.32), ("camera", 1.1, 0.32), ("bust", 0.7, 0.3), ("pot_brass", 0.9, 0.34), ("desk_lamp", 0.55, 0.4), ("vase_d", 0.8, 0.3)])
                self.put(M, n, x + w / 2 - 0.15, y, z, self.q.uniform(-0.3, 0.3), k)
                x += w
        self.put(M, "console", X - 0.95, D - 0.75, a=-0.35, k=0.85)
        for x in (-X + 0.9, -X + 2.3):
            self.globe(M, x, 1.1, 1.8, h, 0.6)

    def t_izakaya(self, M, X, D, h, door):
        """Comptoir, tabourets, bouteilles et menus suspendus."""
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_cream", "concrete", ceiling="walnut")
        self.panels_light(M, X, D, h, 2, "tube_warm")
        c1 = door - 0.85
        self.counter(M, -X, c1, D - 1.45, D - 1.0, 1.0, "wood", "walnut")
        z = FLOOR + 1.0
        x, i = -X + 0.35, 0
        while x < c1 - 0.2:
            self.put(M, "bar_stool", x, D - 1.85, a=i)
            self.put(M, "bowl", x, D - 1.3, z, i, 0.75)
            self.put(M, ("wine_a", "vase_c", "wine_c", "tea_set")[i % 4], x + 0.24, D - 1.16, z, i, (0.9, 0.5, 0.9, 0.45)[i % 4])
            x += 0.62
            i += 1
        for zz in (1.2, 1.6):
            s.box("walnut", M, (-X + 0.05, D - 0.3, zz), (X - 0.4, D - 0.01, zz + 0.03), skip="Y", div=0.2)
            x = -X + 0.18
            while x < X - 0.55:
                n = q.choice(["wine_a", "wine_b", "wine_c", "wine_d", "wine_a", "wine_c", "bowl", "vase_c"])
                self.put(M, n, x, D - 0.15, zz + 0.03, q.uniform(0, 6), 0.95)
                x += 0.105 if n[:4] == "wine" else 0.3
        s.box("walnut", M, (-X, D - 0.75, FLOOR + 0.85), (c1 - 0.2, D - 0.02, FLOOR + 0.9), skip="Y", div=0.2)
        for i, n in enumerate(("pot_enamel", "pot_brass", "pot_enamel")):
            self.put(M, n, -X + 0.6 + i * 0.8, D - 0.4, FLOOR + 0.9, i)
        self.strips(M, -X + 0.1, c1, D - 1.05, h - 0.52, 0.42, q.randint(0, 15))
        for x in (-X + 0.7, (-X + c1) / 2 + 0.35, c1 - 0.35):
            self.pendant(M, x, D - 1.55, 1.72, h, 0.45)
        self.table(M, door, D - 0.7, 0.7, 0.7, 0.7, mat="walnut")
        self.put(M, "tea_set", door, D - 0.7, FLOOR + 0.7, 0.4, 0.55)

    # --- projets ------------------------------------------------------------------
    def t_sivat(self, M, X, D, h, door):
        self.shell(M, X, D, h, "wall_cream", "parquet", back="wall_red")
        self.put(M, "cabinet", 0, 0.98, k=0.98)
        self.put(M, "desk", -X + 1.25, D - 0.85, a=math.pi * 0.04, k=0.95)
        self.put(M, "laptop", -X + 1.2, D - 0.95, FLOOR + 0.75, 0.2, 0.7)
        self.put(M, "desk_lamp", -X + 0.6, D - 0.75, FLOOR + 0.75, 0.8, 0.75)
        self.put(M, "armchair", X - 0.9, 1.65, a=0.7)
        self.put(M, "plant_a", X - 0.45, 0.75, a=1, k=1.15)
        self.put(M, "plant_b", -X + 0.5, 0.75, a=3)
        self.put(M, "books_old", -X + 1.75, D - 0.8, FLOOR + 0.75, 0.1, 0.8)
        for x in (-X + 0.55, X - 0.55):
            self.pendant(M, x, 1.1, 1.7, h, 0.6)
        self.spots(M, -X + 0.4, X - 0.4, D - 1.1, h, 6)
        self.picture(M, X - 1.1, 1.2, D - 0.01, 0.75, 1.0, poster(1))

    def t_onbo(self, M, X, D, h, door):
        self.shell(M, X, D, h, "wall_cream", "terrazzo", back="wall_blue")
        self.put(M, "cabinet", 0, 0.98, k=0.98)
        self.put(M, "sofa", -0.7, D - 0.6, a=0, k=1.0)
        self.put(M, "low_table", -X + 0.65, 1.45, a=math.pi / 2, k=0.8)
        self.put(M, "vase_blue", -X + 0.65, 1.45, FLOOR + 0.31, 0, 0.8)
        self.put(M, "lounge", X - 0.85, 1.75, a=0.75, k=0.95)
        self.put(M, "plant_b", X - 0.45, 0.72, a=2, k=1.1)
        self.put(M, "plant_a", -X + 0.42, 0.72, a=4, k=1.0)
        for x in (-X + 0.6, X - 0.6):
            self.globe(M, x, 1.15, 1.75, h, 0.75)
        self.spots(M, -X + 0.4, X - 0.4, D - 1.1, h, 6)
        self.picture(M, X - 1.2, 1.2, D - 0.01, 0.75, 1.0, poster(2))

    def t_rinku(self, M, X, D, h, door):
        self.shell(M, X, D, h, "wall_cream", "parquet", back="brick")
        self.put(M, "cabinet", 0, 0.98, k=0.98)
        zs = [0.35, 0.85, 1.35, 1.8]
        for (a, b), row in zip(self.rack(M, -X + 0.2, X - 0.2, D - 0.36, D - 0.02, zs, "walnut", 2.25), range(9)):
            for i, z in enumerate(zs):
                if (row + i) % 2:
                    self.books(M, a, b - 0.25, D - 0.34, z + 0.025, 0.25)
                else:
                    n, k = (("vase_a", 0.85), ("camera", 1.2), ("vase_d", 0.8), ("bust", 0.7), ("vase_blue", 0.7), ("frame_b", 1.1))[(row * 2 + i) % 6]
                    self.put(M, n, (a + b) / 2, D - 0.2, z + 0.025, 0.2, k)
        self.put(M, "lounge", X - 0.85, 1.7, a=0.8, k=0.95)
        self.put(M, "side_table", -X + 0.55, 1.4)
        self.put(M, "tv", -X + 0.55, 1.4, FLOOR + 0.55, 0.3, 0.8)
        self.put(M, "plant_a", -X + 0.42, 0.7, a=2)
        self.put(M, "bust", X - 0.4, 0.72, FLOOR + 0.9, 0.3)
        self.s.box("white", M, (X - 0.58, 0.55, FLOOR), (X - 0.22, 0.89, FLOOR + 0.9), skip="z", div=0.15)
        for x in (-X + 0.55, X - 0.75):
            self.pendant(M, x, 1.2, 1.72, h, 0.6)
        self.spots(M, -X + 0.4, X - 0.4, D - 1.1, h, 6)

    def t_contact(self, M, X, D, h, door):
        """Bar du fond de la rue, dernier arrêt."""
        s, q = self.s, self.q
        self.shell(M, X, D, h, "wall_green", "parquet", back="brick", ceiling="walnut")
        self.counter(M, -X + 0.5, 1.5, D - 1.5, D - 1.0, 1.05, "walnut", "oak")
        z = FLOOR + 1.05
        for i in range(5):
            x = -X + 0.95 + i * 0.85
            self.put(M, "bar_stool", x, D - 1.95, a=i)
            self.put(M, ("tea_set", "croissant", "wine_c", "cake_berry", "register")[i], x + 0.1, D - 1.25, z, 0.3 * i, (0.6, 1, 1, 1, 0.6)[i])
        for zz in (1.2, 1.6, 2.0):
            s.box("walnut", M, (-X + 0.3, D - 0.3, zz), (1.7, D - 0.01, zz + 0.03), skip="Y", div=0.2)
            x = -X + 0.45
            while x < 1.55:
                n = q.choice(["wine_a", "wine_b", "wine_c", "wine_d", "wine_b", "wine_c", "vase_a", "bowl"])
                self.put(M, n, x, D - 0.15, zz + 0.03, q.uniform(0, 6), 0.95 if n[0] == "w" else 0.75)
                x += 0.105 if n[:4] == "wine" else 0.3
        self.put(M, "coffee_cart", X - 1.05, D - 0.75, k=0.85)
        self.put(M, "round_table", X - 1.1, 1.05, k=0.62)
        self.put(M, "tea_set", X - 1.1, 1.05, FLOOR + 0.63, 1, 0.62)
        self.put(M, "chair", X - 1.75, 1.1, a=-math.pi / 2, k=0.92)
        self.put(M, "chair", X - 0.45, 1.15, a=math.pi / 2, k=0.92)
        self.put(M, "lounge", -X + 1.05, 0.85, a=-0.6, k=0.95)
        self.put(M, "side_table", -X + 1.95, 0.7)
        self.put(M, "books_old", -X + 1.95, 0.7, FLOOR + 0.55, 0.3, 0.7)
        self.put(M, "plant_a", -X + 0.35, 1.3, a=1, k=1.2)
        self.put(M, "plant_b", 0.4, 0.75, a=2)
        for i in range(4):
            self.pendant(M, -X + 1.0 + i * 1.0, D - 1.45, 1.75, h, 0.55)
        self.globe(M, X - 1.1, 1.05, 1.75, h, 0.75)
        self.strips(M, 1.85, X - 0.1, D - 0.03, 2.05, 0.45)


THEME = {2: "cafe", 3: "books", 4: "laundry", 5: "florist", 6: "greengrocer", 7: "diner", 8: "keys", 12: "photo", 13: "keys", 15: "bakery", 17: "bikes"}
