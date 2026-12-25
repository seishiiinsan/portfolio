"""Petites primitives de modélisation : chaque matériau accumule ses triangles."""
import math

import numpy as np


def T(x=0.0, y=0.0, z=0.0):
    m = np.eye(4)
    m[:3, 3] = (x, y, z)
    return m


def RZ(a):
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    m[:2, :2] = ((c, -s), (s, c))
    return m


def RX(a):
    c, s = math.cos(a), math.sin(a)
    m = np.eye(4)
    m[1:3, 1:3] = ((c, -s), (s, c))
    return m


def S(k):
    return np.diag([k, k, k, 1.0])


class Scene:
    """Coins de triangles (position, normale, uv) regroupés par matériau."""

    # Matières dont les arêtes accrochent la lumière.
    SOFT = {"alu", "metal_dark", "concrete", "arch", "white", "plaster", "walnut", "oak"}

    def __init__(self, tiles, div=0.55):
        self.tiles = tiles  # taille en mètres d'une répétition de texture
        self.div = div
        self.parts = {}

    def add(self, mat, M, pos, nor, uv):
        pos = np.asarray(pos, float)
        nor = np.asarray(nor, float) @ M[:3, :3].T
        nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
        self.parts.setdefault(mat, []).append((pos @ M[:3, :3].T + M[:3, 3], nor, np.asarray(uv, float)))

    def merged(self, mat):
        p = self.parts[mat]
        return [np.concatenate([q[i] for q in p]) for i in range(3)]

    def quad(self, mat, M, a, b, c, d, uv=None, div=None):
        """Quadrilatère a-b-c-d (sens direct vu de face), subdivisé pour la cuisson par sommet."""
        a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d))
        n = np.cross(b - a, d - a)
        ln = np.linalg.norm(n)
        if ln < 1e-9:
            return
        n /= ln
        lu, lv = np.linalg.norm(b - a), np.linalg.norm(d - a)
        div = div or self.div
        nu, nv = max(1, math.ceil(lu / div)), max(1, math.ceil(lv / div))
        u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
        u, v = u.ravel()[:, None], v.ravel()[:, None]
        P = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * u * v + d * (1 - u) * v
        if uv is None:
            t = self.tiles.get(mat, 1.0)
            ax = int(np.argmax(np.abs(n)))
            i, j = {0: (1, 2), 1: (0, 2), 2: (0, 1)}[ax]
            UV = np.stack([P[:, i], P[:, j]], 1) / t
        else:
            (u0, v0), (u1, v1) = uv
            UV = np.concatenate([u0 + (u1 - u0) * u, v0 + (v1 - v0) * v], 1)
        g = np.arange((nu + 1) * (nv + 1)).reshape(nv + 1, nu + 1)
        p00, p10, p11, p01 = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, 1:].ravel(), g[1:, :-1].ravel()
        idx = np.stack([p00, p10, p11, p00, p11, p01], 1).ravel()
        self.add(mat, M, P[idx], np.repeat(n[None], len(idx), 0), UV[idx])

    def strip(self, mat, M, a, b, na, nb, div=None, uv=None):
        """Bande entre les arêtes a et b (chacune : deux points), dont la normale passe de na à nb."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        n = max(1, math.ceil(np.linalg.norm(a[1] - a[0]) / (div or self.div)))
        t = np.linspace(0, 1, n + 1)[:, None]
        A, B = a[0] * (1 - t) + a[1] * t, b[0] * (1 - t) + b[1] * t
        P = np.stack([A[:-1], A[1:], B[1:], A[:-1], B[1:], B[:-1]], 1).reshape(-1, 3)
        N = np.tile(np.array([na, na, nb, na, nb, nb], float), (n, 1))
        if np.cross(P[1] - P[0], P[2] - P[0]) @ (np.asarray(na, float) + nb) < 0:
            o = np.arange(len(P)).reshape(-1, 3)[:, [0, 2, 1]].ravel()
            P, N = P[o], N[o]
        i, j = {0: (1, 2), 1: (0, 2), 2: (0, 1)}[int(np.argmax(np.abs(na)))]
        U = np.repeat([uv], len(P), 0) if uv else np.stack([P[:, i], P[:, j]], 1) / self.tiles.get(mat, 1.0)
        self.add(mat, M, P, N, U)

    def soft_box(self, mat, M, lo, hi, skip, uvs, div, bevel, edge):
        """Pavé aux arêtes adoucies, entre les faces présentes seulement."""
        lo, hi = np.asarray(lo, float), np.asarray(hi, float)
        side = {"x": (0, 0), "X": (0, 1), "y": (1, 0), "Y": (1, 1), "z": (2, 0), "Z": (2, 1)}
        on = {v for k, v in side.items() if k not in skip}
        outer = (lo, hi)
        # Retrait d'une face le long d'un axe : nul du côté d'une face absente.
        inner = [[c[a] + (bevel if s == 0 else -bevel) * ((a, s) in on) for a in range(3)] for s, c in ((0, lo), (1, hi))]
        unit = lambda a, s: np.eye(3)[a] * (2 * s - 1)
        for k, f in self.faces((0, 0, 0), (1, 1, 1)).items():  # même ordre des coins que pour un pavé simple
            if k in skip:
                continue
            a, s = side[k]
            self.quad(mat, M, *[[outer[s][a] if q == a else inner[p[q]][q] for q in range(3)] for p in f], uv=(uvs or {}).get(k), div=div)
        for a, b, c in ((0, 1, 2), (0, 2, 1), (1, 2, 0)):
            for s, t in np.ndindex(2, 2):
                if (a, s) not in on or (b, t) not in on:
                    continue
                A, B = np.zeros((2, 3)), np.zeros((2, 3))
                for e in (0, 1):
                    A[e, a], A[e, b], A[e, c] = outer[s][a], inner[t][b], inner[e][c]
                    B[e, a], B[e, b], B[e, c] = inner[s][a], outer[t][b], inner[e][c]
                self.strip(mat, M, A, B, unit(a, s), unit(b, t), div, edge)
        for s in np.ndindex(2, 2, 2):
            if all((a, s[a]) in on for a in range(3)):
                P = np.array([[outer[s[a]][a] if a == k else inner[s[a]][a] for a in range(3)] for k in range(3)])
                N = np.array([unit(a, s[a]) for a in range(3)])
                if np.cross(P[1] - P[0], P[2] - P[0]) @ N.sum(0) < 0:
                    P, N = P[[0, 2, 1]], N[[0, 2, 1]]
                self.add(mat, M, P, N, [edge or (0, 0)] * 3)

    @staticmethod
    def faces(lo, hi):
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        return {
            "y": ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)),
            "Y": ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)),
            "x": ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)),
            "X": ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)),
            "Z": ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)),
            "z": ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)),
        }

    def box(self, mat, M, lo, hi, skip="", uvs=None, div=None, bevel=None, edge=None):
        """Pavé ; `skip` liste les faces à omettre parmi x X y Y z Z, `uvs` fixe l'UV d'une face.

        `bevel` adoucit les arêtes (`edge` : leur UV) ; sans précision, les pièces assez épaisses le sont.
        """
        if bevel is None:
            thin = min(h - l for l, h in zip(lo, hi))
            bevel = min(0.012, thin * 0.16) if mat in self.SOFT and thin >= 0.055 and not uvs else 0
        if bevel:
            return self.soft_box(mat, M, lo, hi, skip, uvs, div, bevel, edge)
        for k, f in self.faces(lo, hi).items():
            if k not in skip:
                self.quad(mat, M, *f, uv=(uvs or {}).get(k), div=div)

    def wave(self, mat, M, a, b, c, d, pitch, height, rows=2, seg=6, shape=None, turn=False):
        """Surface ondulée a-b-c-d : les ondes se succèdent de a vers b.

        `shape` : profil sur une onde, sinus sinon ; `turn` : couche la matière d'un quart de tour.
        """
        a, b, c, d = (np.asarray(v, float) for v in (a, b, c, d))
        n = np.cross(b - a, d - a)
        n /= np.linalg.norm(n)
        across = np.linalg.norm(b - a)
        k = max(1, round(across / pitch))
        x = np.linspace(0, 1, k * seg + 1)
        h = (shape or (lambda t: 0.5 - 0.5 * np.cos(2 * math.pi * t)))(x * k % 1.0) * height
        t = (b - a) / across
        v = np.linspace(0, 1, rows + 1)[:, None, None]
        P = (a + (b - a) * x[:, None]) * (1 - v) + (d + (c - d) * x[:, None]) * v + n * h[None, :, None]
        N = np.broadcast_to(n - np.gradient(h, x * across)[:, None] * t, P.shape)
        s = self.tiles.get(mat, 1.0)
        U = np.stack(np.broadcast_arrays(x * across / s, v[:, :, 0] * np.linalg.norm(d - a) / s), 2)
        if turn:
            U = U[:, :, ::-1]
        g = np.arange((rows + 1) * len(x)).reshape(rows + 1, len(x))
        p00, p10, p11, p01 = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, 1:].ravel(), g[1:, :-1].ravel()
        i = np.stack([p00, p10, p11, p00, p11, p01], 1).ravel()
        self.add(mat, M, P.reshape(-1, 3)[i], N.reshape(-1, 3)[i], U.reshape(-1, 2)[i])

    def lathe(self, mat, M, profile, seg=12, uv=((0, 0), (1, 1)), arc=2 * math.pi):
        """Solide de révolution autour de Z ; profil = [(rayon, z), ...] de bas en haut."""
        prof = np.asarray(profile, float)
        ln = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))])
        ln /= ln[-1]
        (u0, v0), (u1, v1) = uv
        for i in range(len(prof) - 1):
            (r0, z0), (r1, z1) = prof[i], prof[i + 1]
            sl = np.array([z1 - z0, r0 - r1])
            sl /= max(np.linalg.norm(sl), 1e-9)
            for k in range(seg):
                P, N, U = [], [], []
                for f, r, z, l in ((0, r0, z0, 0), (1, r0, z0, 0), (1, r1, z1, 1), (0, r1, z1, 1)):
                    a = (k + f) / seg * arc
                    c, s = math.cos(a), math.sin(a)
                    P.append((r * c, r * s, z))
                    N.append((c * sl[0], s * sl[0], sl[1]))
                    U.append((u0 + (u1 - u0) * (k + f) / seg, v0 + (v1 - v0) * ln[i + l]))
                o = [0, 1, 2, 0, 2, 3]
                self.add(mat, M, [P[q] for q in o], [N[q] for q in o], [U[q] for q in o])

    def tube(self, mat, M, pts, r, seg=6):
        """Tube le long d'une polyligne (câbles, tuyaux, cadres)."""
        pts = np.asarray(pts, float)
        tan = np.gradient(pts, axis=0)
        rings = []
        for p, t in zip(pts, tan):
            t = t / max(np.linalg.norm(t), 1e-9)
            ref = np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0])
            a = np.cross(t, ref)
            a /= np.linalg.norm(a)
            b = np.cross(a, t)
            ang = np.arange(seg + 1) / seg * 2 * math.pi
            n = np.cos(ang)[:, None] * a + np.sin(ang)[:, None] * b
            rings.append((p + n * r, n))
        for i in range(len(rings) - 1):
            (p0, n0), (p1, n1) = rings[i], rings[i + 1]
            for k in range(seg):
                P = [p0[k], p1[k], p1[k + 1], p0[k], p1[k + 1], p0[k + 1]]
                N = [n0[k], n1[k], n1[k + 1], n0[k], n1[k + 1], n0[k + 1]]
                fn = np.cross(P[1] - P[0], P[2] - P[0])
                if fn @ N[0] < 0:
                    P, N = [P[0], P[2], P[1], P[3], P[5], P[4]], [N[0], N[2], N[1], N[3], N[5], N[4]]
                self.add(mat, M, P, N, [(k / seg, i), (k / seg, i + 1), ((k + 1) / seg, i + 1)] * 2)

    def pipe(self, mat, M, a, b, r, seg=8):
        self.tube(mat, M, [a, b], r, seg)
