"""Assemble out/street.glb et out/shops.glb (non compressés) et les textures du site à partir de la cuisson.

Usage : python export.py <dossier de travail> <public/world>
"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from PIL import Image

W, PUB = Path(sys.argv[1]), Path(sys.argv[2])
OUT = W / "out"
PUB.mkdir(parents=True, exist_ok=True)
src = (Path(__file__).parent / "build.py").read_text()
# Reprend les tables de matériaux de build.py sans relancer la cuisson.
ns = {}
exec(src[src.index("RANGE = ") : src.index("def log")], ns)
PBR, PLAIN, IMAGED, RANGE = (ns[k] for k in ("PBR", "PLAIN", "IMAGED", "RANGE"))
SHOP = ns["SHOP"]

npz = dict(np.load(OUT / "street.npz"))
npz.update({f"{k}|d": v for k, v in np.load(OUT / "daylight.npz").items()})  # lumière du jour, voir daylight.py
# Les rideaux d'entrée (noren) ont leur propre matériau : le site les fait bouger.
tri = lambda a: a.reshape(-1, 3, a.shape[1])
P, U = tri(npz["misc|p"]), tri(npz["misc|u"])
cloth = np.repeat((U[:, :, 1].min(1) > 0.75) & (P[:, :, 2].min(1) > 1.49) & (P[:, :, 2].max(1) < 2.16), 3)
for k in [k for k in npz if k.startswith("misc|")]:
    npz["noren|" + k[5:]], npz[k] = npz[k][cloth], npz[k][~cloth]
IMAGED["noren"] = IMAGED["misc"]
names = sorted({k.split("|")[0] for k in npz})
CHUNK = 28.0  # longueur de rue par morceau : la carte graphique saute ceux hors champ


def view(b, target=None):
    while len(blob) % 4:
        blob.append(0)
    views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(b), **({"target": target} if target else {})))
    blob.extend(b)
    return len(views) - 1


def acc(a, ctype, kind, target, **kw):
    accs.append(dict(bufferView=view(a.tobytes(), target), componentType=ctype, count=len(a), type=kind, **kw))
    return len(accs) - 1


def tex(path, size, mode="RGB"):
    key = (str(path), size)
    if key not in seen:
        im = Image.open(path).convert(mode)
        if im.width > size:
            im = im.resize((size, size * im.height // im.width), Image.LANCZOS)
        p = OUT / "t.png"
        im.save(p, compress_level=1)
        images.append(dict(bufferView=view(p.read_bytes()), mimeType="image/png"))
        textures.append(dict(source=len(images) - 1, sampler=0))
        seen[key] = len(textures) - 1
    return dict(index=seen[key])


def pbr_material(name):
    m = dict(name=name, pbrMetallicRoughness={})
    p = m["pbrMetallicRoughness"]
    if name in PBR:
        d, tint = PBR[name]
        d = W / "ph" / d
        p.update(baseColorFactor=[*tint, 1], baseColorTexture=tex(d / "Diffuse.jpg", 1024), metallicRoughnessTexture=tex(d / "arm.jpg", 512))
        m["normalTexture"] = tex(d / "nor_gl.jpg", 512 if name != "wood" else 1024)
        m["occlusionTexture"] = p["metallicRoughnessTexture"]
    elif name.split("_")[0] in ("scan", "kit"):
        t = lambda k, n, mode="RGB": tex(W / "tex" / f"{name.split('_')[0]}_{k}.png", n, mode)
        p.update(baseColorTexture=t("diffuse", 4096, "RGBA"), metallicRoughnessTexture=t("arm", 1024))
        m["normalTexture"] = t("normal", 2048)
        if name.endswith("_leaf"):
            m.update(alphaMode="MASK", alphaCutoff=0.45, doubleSided=True)
    elif name == "vinyl":
        m["alphaMode"] = "BLEND"
        p.update(baseColorTexture=tex(W / "tex" / "vinyl.png", 1024, "RGBA"), roughnessFactor=0.6, metallicFactor=0)
    elif name in IMAGED:
        p.update(baseColorTexture=tex(W / "tex" / IMAGED[name], 2048 if name in ("books", "vending") else 1024), roughnessFactor=0.35 if name == "vending" else 0.6, metallicFactor=0)
        if name == "vending":
            m["emissiveTexture"] = tex(W / "tex" / "vending_e.png", 2048)
            m["emissiveFactor"] = [1, 1, 1]
    elif name in PLAIN:
        c, r, mt = PLAIN[name]
        p.update(baseColorFactor=[*c, 1], roughnessFactor=r, metallicFactor=mt)
        if name.startswith("wall_"):  # le grain du plâtre, sous la couleur unie
            m["normalTexture"] = tex(W / "ph" / PBR["plaster"][0] / "nor_gl.jpg", 512)
    else:  # lumineux : le site règle l'intensité visible
        img = {"sign": ("signs.png", 2048), "window": ("windows.png", 1024), "tower": ("tower.png", 512), "lantern": ("misc.png", 1024)}.get(name)
        p.update(baseColorFactor=[1, 1, 1, 1], roughnessFactor=0.1, metallicFactor=0)
        if img:
            p["baseColorTexture"] = tex(W / "tex" / img[0], img[1])
    return m


def unbury(P, C):
    """Un sommet enfoncé dans la matière cuit au noir et tache tout le triangle : on lui donne la lumière voisine."""
    _, v = np.unique(np.floor(P / 0.22).astype(np.int64), axis=0, return_inverse=True)
    v, lit = v.ravel(), C.max(1) > 0.004
    n = np.maximum(np.bincount(v, lit), 1)
    near = np.stack([np.bincount(v, C[:, i] * lit) / n for i in range(3)], 1)[v]
    return np.where(lit[:, None], np.maximum(C, near * 0.25), near * 0.85)


def even(P, N, C, radius=0.45):
    """Adoucit la lumière des murs intérieurs : on les voit de près, et leur maillage lâche laisserait des taches."""
    key, first, inv = np.unique(np.round(np.hstack([P * 200, N * 10])).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    p, n, c = P[first], N[first], C[first]
    out = c.copy()
    w0 = np.where(c.max(1) > 0.03, 1.0, 0.06)  # un sommet caché derrière un meuble cuit au noir
    for i in range(0, len(p), 512):
        q = slice(i, i + 512)
        d = ((p[q, None] - p[None]) ** 2).sum(2)
        w = np.exp(-d / (2 * radius**2)) * (d < (3 * radius) ** 2) * ((n[q] @ n.T) > 0.95) * w0
        out[q] = w @ c / w.sum(1, keepdims=True)
    return out[inv.ravel()]


def add_mesh(name, P, N, U, C, D=None):
    """Soude les coins identiques et ajoute le maillage au fichier en cours."""
    bare = name in PLAIN and not name.startswith("wall_")  # sans texture : ni place dans l'image, ni couture
    if bare:
        U = np.zeros_like(U)
    # Remet dans le bon sens les triangles retournés par la simplification.
    a, b, c = (P[i::3] for i in range(3))
    back = np.repeat((np.cross(b - a, c - a) * (N[::3] + N[1::3] + N[2::3])).sum(1) < 0, 3)
    turn = np.arange(len(P)).reshape(-1, 3)[:, [0, 2, 1]].ravel()
    order = np.where(back, turn, np.arange(len(P)))
    P, N, U = P[order], N[order], U[order]
    C, D = (a if a is None else a[order] for a in (C, D))
    # Objets simplifiés : normales et UV voisines sont confondues puis moyennées.
    fn, fu = (1.4, 900) if name.startswith("scan") else (5, 2000) if name.startswith("kit") else (60, 4000)
    key = np.round(np.hstack([P * 1000, N * fn, U * fu])).astype(np.int64)
    _, first, inv, n = np.unique(key, axis=0, return_index=True, return_inverse=True, return_counts=True)
    N, U, C, D = (a if a is None else (np.stack([np.bincount(inv.ravel(), a[:, i]) for i in range(a.shape[1])], 1) / n[:, None])[inv.ravel()] for a in (N, U, C, D))
    P, N, U = P[first], N[first], U[first].copy()
    U[:, 1] = 1 - U[:, 1]
    pos = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1).astype(np.float32)
    nor = np.stack([N[:, 0], N[:, 2], -N[:, 1]], 1).astype(np.float32)
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    idx = inv.ravel().reshape(-1, 3).astype(np.uint32)
    idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
    at = dict(
        POSITION=acc(pos, 5126, "VEC3", 34962, min=pos.min(0).tolist(), max=pos.max(0).tolist()),
        NORMAL=acc(nor, 5126, "VEC3", 34962),
    )
    if not bare:
        at["TEXCOORD_0"] = acc(U.astype(np.float32), 5126, "VEC2", 34962)
    if C is not None:
        c = np.sqrt(np.clip(C[first] / RANGE, 0, 1))
        c = np.hstack([c, np.ones((len(c), 1))])
        step = 128 if name.startswith(("scan", "kit")) else 64  # neuf ou dix bits suffisent, et se compressent mieux
        c = np.round(c * 65535 / step) * step
        at["COLOR_0"] = acc(np.minimum(c, 65535).astype(np.uint16), 5123, "VEC4", 34962, normalized=True)
    if D is not None:  # ciel, soleil rasant, soleil haut
        d = np.round(np.sqrt(np.clip(D[first], 0, 1)) * 255).astype(np.uint8)
        at["COLOR_1"] = acc(np.hstack([d, np.full((len(d), 1), 255, np.uint8)]), 5121, "VEC4", 34962, normalized=True)
    meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=acc(idx.ravel(), 5125, "SCALAR", 34963), material=len(materials) - 1)]))
    nodes.append(dict(name=name, mesh=len(meshes) - 1))
    print(f"{name:22s} {len(pos):7d} sommets {len(idx):7d} triangles")


def write_glb(file, names, split=False):
    global blob, views, accs, images, textures, materials, meshes, nodes, seen
    blob = bytearray()
    views, accs, images, textures, materials, meshes, nodes, seen = [], [], [], [], [], [], [], {}
    for name in names:
        P, N, U = (npz[f"{name}|{c}"] for c in "pnu")
        C, D = npz.get(f"{name}|c"), npz.get(f"{name}|d")
        if name.startswith(("scan", "kit")):
            C = unbury(P, C)
        if name.startswith("wall_"):
            C = even(P, N, C)
        elif name in ("parquet", "terrazzo"):
            C = even(P, N, C, 0.2)
        elif name == "white":
            inside = (N[:, 2] < -0.9) & (P[:, 2] > 2.3) & (P[:, 2] < 2.9)  # plafonds
            C = C.copy()
            C[inside] = even(P[inside], N[inside], C[inside])
        materials.append(pbr_material(name))
        part = np.floor(np.repeat(P.reshape(-1, 3, 3).mean(1)[:, 1], 3) / CHUNK) if split else np.zeros(len(P))
        for k in np.unique(part):
            i = part == k
            add_mesh(name, P[i], N[i], U[i], None if C is None else C[i], None if D is None else D[i])
    while len(blob) % 4:
        blob.append(0)
    g = dict(
        asset=dict(version="2.0", generator="portfolio/scripts/world"), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes,
        materials=materials, textures=textures, images=images, samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)],
        accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))],
    )
    j = json.dumps(g).encode()
    j += b" " * (-len(j) % 4)
    with open(OUT / file, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(blob)))
        f.write(struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(blob), 0x004E4942) + blob)


write_glb("street.glb", [n for n in names if n not in SHOP])
write_glb("shops.glb", [n for n in names if n in SHOP], split=True)


# --- images du site -------------------------------------------------------------
def hdr(path):
    im = bpy.data.images.load(str(path))
    im.colorspace_settings.name = "Non-Color"
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1, :, :3]  # ligne 0 = zénith


def sqrt8(a, rng):
    n = np.random.default_rng(0).random(a.shape) - 0.5  # tramage contre les bandes
    return Image.fromarray(np.clip(np.sqrt(np.clip(a / rng, 0, 1)) * 255 + n, 0, 255).round().astype(np.uint8))


layout = json.loads((OUT / "layout.json").read_text())
sky = hdr(W / "ph" / "sky.hdr")
h, w = sky.shape[:2]
# Colonne c du site : azimut a (depuis +X vers +Y Blender) ; Blender lit u = 0,5 - a / 2π.
a = (np.arange(w) + 0.5) / w * 2 * math.pi - math.pi + layout["skyTurn"]
cols = ((0.5 - a / (2 * math.pi)) % 1 * w).astype(int) % w
top = sky[: h // 2, cols] * np.array([0.62, 0.82, 1.25])
sqrt8(top, 4.0).save(PUB / "sky.webp", quality=95)

# Autres ciels, ramenés à une clarté moyenne commune ; en plein jour, le soleil se place comme dans daylight.py.
for name, mean, sun in (("jour", 0.55, math.atan2(0.34, -0.62)), ("couvert", 0.6, 0.0), ("nuit", 0.035, 0.0)):
    s = hdr(W / "ph" / f"{name}.hdr")
    h, w = s.shape[:2]
    s = s[: h // 2]
    peak = np.argmax(s.sum(2).max(0))
    a = (np.arange(w) + 0.5) / w * 2 * math.pi - math.pi + (2 * math.pi * (0.5 - peak / w) - sun)
    s = s[:, ((0.5 - a / (2 * math.pi)) % 1 * w).astype(int) % w]
    s = np.minimum(s, np.percentile(s, 99.7))
    if name == "nuit":  # un bleu profond plutôt que le gris-vert des lampes au sodium
        s = s * np.array([0.6, 0.78, 1.62])
    im = sqrt8(s * mean / s.mean(), 4.0)
    im.resize((1536, 384), Image.LANCZOS).save(PUB / f"sky-{name}.webp", quality=97 if name == "nuit" else 84)  # sombre, il se couvrirait de carrés

for name, out in (("env", "env"), ("env-jour", "env-jour")):
    e = hdr(OUT / f"{name}.hdr")
    e = np.roll(e, -e.shape[1] // 4, axis=1)
    sqrt8(e, 16.0).save(PUB / f"{out}.webp", quality=92)

# Reflets des vitres, rangés sur quatre colonnes dans l'ordre de layout["panes"].
pw, ph = layout["probe"]["w"], layout["probe"]["h"]
cells = [hdr(OUT / f"probe_{i}.hdr") for i in range(len(layout["panes"]))]
sheet = np.zeros((math.ceil(len(cells) / 4) * ph, 4 * pw, 3), np.float32)
for i, c in enumerate(cells):
    sheet[i // 4 * ph : (i // 4 + 1) * ph, i % 4 * pw : (i % 4 + 1) * pw] = c
sqrt8(sheet, 16.0).save(PUB / "panes.webp", quality=84)

L = np.load(OUT / "ground_light.npy")
for _ in range(2):  # lisse le bruit de cuisson : l'éclairage du sol varie lentement
    for ax in (0, 1):
        L = sum(np.roll(L, k, ax) * g for k, g in ((-1, 0.27), (0, 0.46), (1, 0.27)))
sqrt8(L, 4.0).save(PUB / "ground-light.webp", quality=86)
D = np.load(OUT / "ground_day.npy")
for ax in (0, 1):
    D = sum(np.roll(D, k, ax) * g for k, g in ((-1, 0.27), (0, 0.46), (1, 0.27)))
sqrt8(D, 1.0).save(PUB / "ground-day.webp", quality=86)
g = Image.open(W / "tex" / "ground.png")
g.save(PUB / "ground-mask.webp", quality=78)
for k, f in (("diffuse", "Diffuse"), ("normal", "nor_gl"), ("arm", "arm")):
    Image.open(W / "ph" / "asphalt_02" / f"{f}.jpg").save(PUB / f"asphalt-{k}.webp", quality=82)
(Path(__file__).parents[2] / "lib" / "street.json").write_text(json.dumps(layout, indent=1) + "\n")
