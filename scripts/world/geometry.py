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

    def box(self, mat, M, lo, hi, skip="", uvs=None, div=None):
        """Pavé ; `skip` liste les faces à omettre parmi x X y Y z Z, `uvs` fixe l'UV d'une face."""
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        faces = {
            "y": ((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)),
            "Y": ((x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)),
            "x": ((x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)),
            "X": ((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)),
            "Z": ((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)),
            "z": ((x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)),
        }
        for k, f in faces.items():
            if k not in skip:
                self.quad(mat, M, *f, uv=(uvs or {}).get(k), div=div)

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
