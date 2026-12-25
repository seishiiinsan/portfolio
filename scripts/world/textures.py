"""Dessine les textures propres à la rue : enseignes, fenêtres, distributeurs, marquages au sol.

Usage : python textures.py <dossier de travail>   (voir README.md)
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFilter, ImageFont

WORK = Path(sys.argv[1])
OUT = WORK / "tex"
OUT.mkdir(exist_ok=True)
rnd = random.Random(4)
nrng = np.random.default_rng(4)

DELA = "Dela+Gothic+One"
SANS = "Noto+Sans+JP"
SERIF = "Noto+Serif+JP"
BRUSH = "Yuji+Syuku"
REGGAE = "Reggae+One"
MARU = "Zen+Maru+Gothic"


def font(name, size):
    return ImageFont.truetype(str(WORK / "fonts" / f"{name}.ttf"), int(size))


def clouds(w, h, cell, octaves=4):
    """Bruit fractal en niveaux de gris (PIL « L »), étiré sur toute la plage."""
    acc = np.zeros((h, w), np.float32)
    amp = 1.0
    for _ in range(octaves):
        gw, gh = max(2, int(w / cell) + 2), max(2, int(h / cell) + 2)
        g = Image.fromarray(nrng.integers(0, 256, (gh, gw), dtype=np.uint8))
        acc += np.asarray(g.resize((w, h), Image.BICUBIC), np.float32) * amp
        amp *= 0.5
        cell = max(1.0, cell / 2)
    acc -= acc.min()
    return Image.fromarray((acc / acc.max() * 255).astype(np.uint8))


def fit(d, text, name, w, h):
    size = h
    while size > 6:
        f = font(name, size)
        x0, y0, x1, y1 = d.textbbox((0, 0), text, font=f)
        if x1 - x0 <= w and y1 - y0 <= h:
            return f, (x0, y0, x1, y1)
        size *= 0.95
    raise ValueError(text)


def centered(d, box, text, name, fill):
    x, y, w, h = box
    f, (x0, y0, x1, y1) = fit(d, text, name, w, h)
    d.text((x + (w - x1 + x0) / 2 - x0, y + (h - y1 + y0) / 2 - y0), text, font=f, fill=fill)


def backlight(im, tubes, vertical):
    """Caisson lumineux : tubes visibles par transparence, bords plus sombres, salissures."""
    w, h = im.size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / w if vertical else yy / h
    v = yy / h if vertical else xx / w
    tube = 0.5 + 0.5 * np.cos((u * tubes - 0.5) * 2 * math.pi)
    edge = np.minimum(1, np.minimum(np.minimum(u, 1 - u) * 9, np.minimum(v, 1 - v) * 22))
    dirt = np.asarray(clouds(w, h, 90), np.float32) / 255
    k = (0.80 + 0.2 * tube) * (0.62 + 0.38 * edge) * (0.84 + 0.16 * dirt)
    return Image.fromarray((np.asarray(im, np.float32) * k[..., None]).clip(0, 255).astype(np.uint8))


# --- Enseignes -------------------------------------------------------------
VERTICAL = [
    ("居酒屋", DELA, "#c81e1a", "#fff3dc", "営業中"),
    ("喫茶店", SERIF, "#f3ead6", "#4a2415", "2階"),
    ("カラオケ", DELA, "#142a86", "#ffe14a", "3階"),
    ("薬局", SANS, "#f4f8f4", "#0c8a4c", "処方箋"),
    ("中華そば", REGGAE, "#ffc928", "#b3140f", "深夜営業"),
    ("焼鳥", BRUSH, "#f7e7c6", "#1a0f0a", "炭火"),
    ("ビリヤード", DELA, "#0d5f52", "#f2fff0", "地下1階"),
    ("歯科", SANS, "#eef6ff", "#1257b8", "4階"),
    ("古本", SERIF, "#26407a", "#fdf6e4", "買取"),
    ("麻雀", DELA, "#f6f2ea", "#0e7a3a", "5階"),
]
HORIZONTAL = [
    ("ラーメン", REGGAE, "#d4231a", "#fff2d0"), ("酒場", BRUSH, "#f4e3bd", "#1d0f0a"),
    ("喫茶 こもれび", MARU, "#5b2f1c", "#ffe9c4"), ("古書店", SERIF, "#1f3b2d", "#f4ecd2"),
    ("クリーニング", SANS, "#eaf4ff", "#0f5ec2"), ("生花店", MARU, "#fdf3f1", "#c23a63"),
    ("青果", DELA, "#17803d", "#fffbe0"), ("定食", BRUSH, "#fff4dd", "#a3150f"),
    ("時計修理", SERIF, "#20242c", "#f0d9a0"), ("文房具", MARU, "#ffd23c", "#1c2f6b"),
    ("餃子", REGGAE, "#ffe9b8", "#bb1c12"), ("銭湯", DELA, "#1a4fa0", "#ffffff"),
    ("写真館", SANS, "#fafafa", "#23262b"), ("合鍵", DELA, "#f6cf1d", "#16181d"),
    ("理髪店", SANS, "#f3f7fb", "#b81f2b"), ("パン", MARU, "#f7dfb4", "#7a3b14"),
    ("お好み焼き", REGGAE, "#7d1613", "#ffdf8f"), ("自転車", SANS, "#0f6f8f", "#ffffff"),
]


def signs():
    S = Image.new("RGB", (2048, 2048))
    for i, (txt, f, bg, fg, sub) in enumerate(VERTICAL):
        im = Image.new("RGB", (204, 1000), bg)
        d = ImageDraw.Draw(im)
        if i % 3 != 1:
            d.rectangle((0, 0, 203, 16), fill=fg)
            d.rectangle((0, 983, 203, 999), fill=fg)
        top, bottom = 40, 815
        ch = (bottom - top) / len(txt)
        for j, c in enumerate(txt):
            if c == "ー":  # le trait d'allongement est vertical en écriture verticale
                t = Image.new("L", (160, 160))
                centered(ImageDraw.Draw(t), (10, 10, 140, 140), c, f, 255)
                t = t.rotate(-90)
                im.paste(Image.new("RGB", t.size, fg), (22, int(top + ch * j + ch / 2 - 80)), t)
            else:
                centered(d, (24, top + ch * j + ch * 0.06, 156, ch * 0.88), c, f, fg)
        d.rounded_rectangle((20, 850, 184, 950), 14, fill=fg)
        centered(d, (32, 868, 140, 62), sub, SANS, bg)
        S.paste(backlight(im, 2, True), (i * 204, 0))
    for i, (txt, f, bg, fg) in enumerate(HORIZONTAL):
        im = Image.new("RGB", (682, 174), bg)
        d = ImageDraw.Draw(im)
        if i % 2:
            d.rectangle((8, 8, 673, 165), outline=fg, width=4)
        centered(d, (50, 26, 582, 122), txt, f, fg)
        S.paste(backlight(im, 2, False), (i % 3 * 682, 1000 + i // 3 * 174))
    S.save(OUT / "signs.png")


# --- Fenêtres --------------------------------------------------------------
def window_cell(kind):
    n = 256
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n
    dark = np.array([9, 12, 19], np.float32)
    im = np.ones((n, n, 3), np.float32) * dark
    warm = np.array([255, 186, 104], np.float32)
    cool = np.array([205, 226, 255], np.float32)
    amber = np.array([255, 150, 62], np.float32)
    folds = 0.78 + 0.16 * np.sin(xx * 74 + 2 * np.sin(yy * 2 + xx * 9)) + 0.06 * np.sin(xx * 171)
    glow = np.exp(-((xx - 0.5) ** 2 * 3 + (yy - 0.25) ** 2 * 3.5))
    if kind in (0, 1, 2):  # rideaux tirés, pièce éclairée
        c = [warm, cool, amber][kind]
        im = c * (folds * (0.28 + 0.6 * glow))[..., None]
    elif kind in (3, 4):  # stores à lames
        c = [warm, cool][kind - 3]
        slat = 0.45 + 0.55 * (np.mod(yy * 26, 1) > 0.34)
        im = c * (slat * (0.2 + 0.62 * glow))[..., None]
    elif kind in (5, 6, 7, 8):  # pièce visible : plafond, mur, plafonnier, meubles
        c = [warm, cool, amber, cool][kind - 5]
        lum = np.where(yy < 0.3, 0.62 - 0.5 * np.abs(xx - 0.5), 0.4 - 0.25 * yy)
        im = c * lum[..., None]
        p = Image.fromarray(im.clip(0, 255).astype(np.uint8))
        d = ImageDraw.Draw(p)
        d.ellipse((88, 34, 168, 56), fill=(255, 250, 236))
        r = random.Random(kind)
        for k in range(5):
            x = r.randint(-10, 220)
            hh = r.randint(50, 150)
            t = tuple(int(v * r.uniform(0.08, 0.24)) for v in c)
            d.rectangle((x, n - hh, x + r.randint(26, 74), n), fill=t)
        if kind != 6:
            for a, b in ((0, 38), (218, 256)):
                d.rectangle((a, 0, b, n), fill=tuple(int(v * 0.46) for v in c))
        im = np.asarray(p.filter(ImageFilter.GaussianBlur(2.2)), np.float32)
    elif kind in (9, 10):  # éteint, rideau à peine visible
        im = np.array([44, 50, 64], np.float32) * (folds * (0.55 - 0.25 * yy))[..., None]
        if kind == 10:
            im[:, 96:170] = dark
    elif kind == 11:  # lueur d'écran dans le noir
        im = dark + np.array([70, 120, 235], np.float32) * (np.exp(-((xx - 0.7) ** 2 * 14 + (yy - 0.7) ** 2 * 12)) * 0.6)[..., None]
    elif kind == 12:  # shoji
        im = warm * (0.42 + 0.4 * glow)[..., None]
        grid = (np.mod(xx * 4, 1) < 0.045) | (np.mod(yy * 5, 1) < 0.05)
        im[grid] *= 0.22
    elif kind == 13:  # bureau, néons
        im = cool * (0.24 + 0.1 * (1 - yy))[..., None]
        for x in (0.14, 0.44, 0.74):
            im[(yy > 0.08) & (yy < 0.115) & (xx > x) & (xx < x + 0.2)] = 255
        im[yy > 0.72] *= 0.3
    noise = np.asarray(clouds(n, n, 60), np.float32)[..., None] / 255
    return Image.fromarray((im * (0.86 + 0.2 * noise)).clip(0, 255).astype(np.uint8))


def windows():
    S = Image.new("RGB", (1024, 1024))
    for i in range(16):
        S.paste(window_cell(i), (i % 4 * 256, i // 4 * 256))
    S.save(OUT / "windows.png")


# --- Distributeurs, rayons -------------------------------------------------
DRINKS = ["#c9252b", "#1e4fa3", "#f2f2ee", "#1d7a43", "#e7a51e", "#5a2f1a", "#3aa0c9", "#e6722a", "#d8d4c4", "#23262d"]


K = 4  # les distributeurs sont dessinés en grand, puis réduits


def shade(im, box, col, edge=0.42, gloss=0.55, at=0.24):
    """Remplit une zone d'une couleur bombée comme un cylindre : bords sombres, reflet vertical."""
    x0, y0, x1, y1 = (int(v * K) for v in box)
    u = (np.arange(x1 - x0) + 0.5) / (x1 - x0)
    body = edge + (1 - edge) * np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 0, 1))
    shine = gloss * np.exp(-(((u - at) / 0.055) ** 2)) + 0.25 * gloss * np.exp(-(((u - 0.8) / 0.09) ** 2))
    c = np.array(ImageColor.getrgb(col)[:3], float)[None] * body[:, None] + 255 * shine[:, None]
    im.paste(Image.fromarray(np.repeat(np.clip(c, 0, 255).astype(np.uint8)[None], y1 - y0, 0)), (x0, y0))


def tone(col, k):
    return "#%02x%02x%02x" % tuple(int(min(255, max(0, v * k))) for v in ImageColor.getrgb(col)[:3])


def zoom(*box):
    return [v * K for v in box]


LABEL = ["桜桃", "炭酸", "乳酸", "緑茶", "玉蜀黍", "加糖", "柚子", "蜜柑", "杏仁", "無糖"]  # dans l'ordre de DRINKS


def bottle(im, x, y, w, h, r, can):
    c = r.choice(DRINKS)
    name = LABEL[DRINKS.index(c)]
    d = ImageDraw.Draw(im)
    light = sum(ImageColor.getrgb(c)[:3]) > 520
    ink = "#22303f" if light else "#ffffff"
    if can:
        shade(im, (x + 1.5, y + h * 0.355, x + w - 1.5, y + h * 0.4), "#c9ccd2", 0.35)
        shade(im, (x, y + h * 0.4, x + w, y + h * 0.985), c)
        shade(im, (x, y + h * 0.56, x + w, y + h * 0.585), "#d8b257")
        shade(im, (x + 1, y + h * 0.985, x + w - 1, y + h), "#aeb2ba", 0.35)
        centered(d, zoom(x + 7, y + h * 0.62, w - 14, h * 0.16), name, SANS, ink)
        for q in (0.82, 0.86, 0.9):
            d.line(zoom(x + 9, y + h * q, x + w - 9, y + h * q), fill=ink, width=2)
        return
    for i in range(24):  # épaule
        t = i / 24
        q = w / 2 * (0.42 + 0.58 * math.sin(t * math.pi / 2) ** 1.3)
        shade(im, (x + w / 2 - q, y + h * (0.1 + 0.2 * t), x + w / 2 + q, y + h * (0.1 + 0.2 * (t + 1 / 24)) + 0.5), tone(c, 0.9), 0.5, 0.6)
    shade(im, (x, y + h * 0.3, x + w, y + h), tone(c, 0.82), 0.5, 0.6)
    for q in np.arange(0.74, 0.97, 0.05):  # côtes du plastique
        shade(im, (x, y + h * q, x + w, y + h * (q + 0.012)), tone(c, 0.55), 0.5, 0.3)
    shade(im, (x + w * 0.29, y, x + w * 0.71, y + h * 0.085), "#d8402f" if light else "#f2f2f2", 0.5, 0.35)
    shade(im, (x + w * 0.31, y + h * 0.085, x + w * 0.69, y + h * 0.1), "#dfe3e6", 0.5)
    shade(im, (x, y + h * 0.4, x + w, y + h * 0.7), "#f4f1e8", 0.55, 0.3)
    for q in (0.4, 0.655):
        shade(im, (x, y + h * q, x + w, y + h * (q + 0.045)), c, 0.55, 0.3)
    centered(d, zoom(x + 6, y + h * 0.465, w - 12, h * 0.15), name, DELA, "#2d4a63" if light else tone(c, 0.7))


def vending():
    N = 512 * K
    base, emis = (Image.new("RGB", (2 * N, 2 * N)) for _ in range(2))
    for k, body in enumerate(["#dfe2e3", "#a5191f"]):
        # Peinture vieillie : teinte inégale, bas sali, quelques rayures.
        grime = np.asarray(clouds(N // 4, N // 2, 70).resize((N, 2 * N), Image.BICUBIC), np.float32) / 255
        low = np.linspace(0, 1, 2 * N)[:, None] ** 5
        a = np.array(ImageColor.getrgb(body), np.float32) * (0.9 + 0.12 * grime - 0.42 * low * grime)[..., None]
        b = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(b)
        for _ in range(26):
            x, y = rnd.uniform(10, 500), rnd.uniform(575, 1015)
            d.line(zoom(x, y, x + rnd.uniform(-14, 14), y + rnd.uniform(-5, 5)), fill=tone(body, rnd.choice([0.72, 1.15])), width=1)
        r = random.Random(k)
        show = Image.new("RGB", (N, 2 * N), "#e9f0f6")
        ds = ImageDraw.Draw(show)
        for row in range(3):
            y = 56 + row * 166
            for i in range(9):
                x = 50 + i * 46.5
                bottle(show, x, y, 34, 116, r, row == 2)
                sold = r.random() < 0.15
                ds.rounded_rectangle(zoom(x - 1, y + 129, x + 35, y + 143), 4 * K, fill="#20242a")
                ds.rounded_rectangle(zoom(x, y + 130, x + 34, y + 142), 3 * K, fill="#ff5a4a" if sold else "#3fb7ee")
                ds.line(zoom(x + 2, y + 131.5, x + 32, y + 131.5), fill="#ffd0c8" if sold else "#c9f0ff", width=4)
                price = str((110, 130, 140, 160)[(k * 5 + row * 7 + i * 3) % 4])  # sans toucher au tirage des boissons, que le site connaît
                centered(ds, zoom(x + 6, y + 133, 22, 7), "売切" if sold else price, SANS, "#ffffff")
            ds.rectangle(zoom(36, y + 118, 476, y + 127), fill="#8d979f")
            ds.line(zoom(36, y + 118.5, 476, y + 118.5), fill="#dfe6ea", width=5)
        window = zoom(34, 40, 478, 560)
        b.paste(show.crop(window), window[:2])
        e = Image.new("RGB", (N, 2 * N))
        e.paste(show.crop(window).point(lambda v: int(v * 0.86)), window[:2])
        de = ImageDraw.Draw(e)
        plate = lambda dd, box, rad, fill: dd.rounded_rectangle(zoom(*box), rad * K, fill=fill)
        plate(d, (330, 610, 470, 800), 6, "#2b2f35")
        plate(d, (334, 614, 466, 796), 5, "#3a3f46")
        plate(d, (346, 630, 454, 672), 4, "#0b0d0c")
        plate(d, (352, 690, 412, 704), 3, "#0a0a0b")  # billets
        plate(de, (354, 706, 410, 708), 1, "#3cff7a")
        plate(d, (430, 688, 446, 720), 3, "#0a0a0b")  # pièces
        d.ellipse(zoom(426, 732, 450, 756), fill="#8f959c")
        d.ellipse(zoom(430, 736, 446, 752), fill="#c9ced4")
        plate(d, (352, 720, 412, 780), 4, "#15171a")
        for dd, ic in ((d, "#5fc3ff"), (de, "#2a6f99")):
            centered(dd, zoom(356, 640, 60, 22), "130", MARU, "#46ff8a")
            centered(dd, zoom(358, 736, 48, 26), "IC", DELA, ic)
        plate(d, (60, 850, 452, 960), 9, "#1a1c20")
        plate(d, (74, 862, 438, 930), 7, "#0a0b0d")
        for x in range(90, 425, 12):  # grille du bas
            plate(d, (x, 938, x + 7, 952), 2, "#0c0d0f")
        centered(d, zoom(50, 640, 250, 110), "つめたい", MARU, "#1b63c4" if k == 0 else "#ffffff")
        for x in (60, 100, 140):
            plate(d, (x, 790, x + 32, 814), 3, rnd.choice(["#e9e4d2", "#e7c34a", "#5a87b5"]))
        base.paste(b, (k * N, 0))
        emis.paste(e, (k * N, 0))
    base.resize((2048, 2048), Image.LANCZOS).save(OUT / "vending.png")
    emis.resize((2048, 2048), Image.LANCZOS).save(OUT / "vending_e.png")


# --- Affiches, tissus, lanternes -------------------------------------------
def misc():
    S = Image.new("RGB", (1024, 1024), "#888")
    cells = []

    def cell(bg):
        im = Image.new("RGB", (256, 256), bg)
        cells.append(im)
        return im, ImageDraw.Draw(im)

    for ch, bg, fg in (("酒", "#1c2c55", "#f2ead8"), ("麺", "#8f1a16", "#f6ead2"), ("湯", "#21486e", "#ffffff"), ("食", "#3a2a1e", "#f1e2c2")):  # noren
        im, d = cell(bg)
        centered(d, (58, 50, 140, 150), ch, BRUSH, fg)
        im.paste(ImageChops.multiply(im, clouds(256, 256, 50).point(lambda v: 170 + v // 3).convert("RGB")))
    for ch, bg, fg in (("酒", "#d8241a", "#1a0805"), ("祭", "#f3e6cc", "#b3170f")):  # lanternes : déroulé cylindrique
        im, d = cell(bg)
        for x in (18, 146):
            centered(d, (x, 60, 92, 130), ch, BRUSH, fg)
        for y in range(0, 256, 16):
            d.line((0, y, 256, y), fill="#7a120d" if bg != "#f3e6cc" else "#c8b48e", width=2)
        d.rectangle((0, 0, 256, 16), fill="#14100e")
        d.rectangle((0, 240, 256, 256), fill="#14100e")
    for t, sub, bg, fg in (("祭", "八月", "#e9b52b", "#a51913"), ("音楽", "今夜", "#22254a", "#ff7a59"), ("写真展", "入場無料", "#e8e4da", "#1d1d1f"), ("珈琲", "自家焙煎", "#3b2115", "#f0d9ae"), ("募集", "スタッフ", "#f7f7f2", "#1357b0"), ("お品書き", "本日", "#191512", "#f7efe0")):
        im, d = cell(bg)
        d.ellipse((60, 90, 196, 226), outline=fg, width=5)
        centered(d, (24, 24, 208, 86), t, DELA, fg)
        centered(d, (70, 140, 116, 40), sub, SANS, fg)
        im.paste(ImageChops.multiply(im, clouds(256, 256, 70).point(lambda v: 190 + v // 4).convert("RGB")))
    im, d = cell("#f0efe9")  # plaque de rue
    d.rectangle((0, 0, 256, 256), fill="#1d5e3c")
    centered(d, (24, 80, 208, 90), "一丁目", SANS, "#ffffff")
    im, d = cell("#f2c21b")  # bande jaune et noire
    for i in range(-256, 256, 64):
        d.polygon([(i, 256), (i + 32, 256), (i + 288, 0), (i + 256, 0)], fill="#15161a")
    for i, im in enumerate(cells):
        S.paste(im, (i % 4 * 256, i // 4 * 256))
    S.save(OUT / "misc.png")


# --- Sol -------------------------------------------------------------------
GROUND = dict(x=4.0, y0=-16.0, y1=128.0, w=512, h=8192)


def ground():
    """R : peinture, V : flaques, B : ton du bitume (0,5 = neutre)."""
    w, h = GROUND["w"], GROUND["h"]
    sx, sy = w / (2 * GROUND["x"]), h / (GROUND["y1"] - GROUND["y0"])
    X = lambda x: (x + GROUND["x"]) * sx
    Y = lambda y: h - (y - GROUND["y0"]) * sy
    paint = Image.new("L", (w, h))
    tone = Image.new("L", (w, h), 128)
    p, t = ImageDraw.Draw(paint), ImageDraw.Draw(tone)
    r = random.Random(12)
    for _ in range(26):  # reprises de bitume
        x, y = r.uniform(-2.6, 1.6), r.uniform(-14, 122)
        a, b = r.uniform(0.7, 2.2), r.uniform(1, 6)
        v = r.choice([84, 98, 150])
        t.rectangle((X(x), Y(y + b), X(x + a), Y(y)), fill=v, outline=52, width=2)
    for s in (-1, 1):  # caniveaux en dalles de béton
        a, b = sorted((X(s * 3.0), X(s * 3.45)))
        t.rectangle((a, 0, b, h), fill=214)
        for i in range(int((GROUND["y1"] - GROUND["y0"]) / 0.6)):
            y = Y(GROUND["y0"] + i * 0.6)
            t.line((a, y, b, y), fill=40, width=2)
            t.rectangle(((a + b) / 2 - 5, y - 20, (a + b) / 2 + 5, y - 16), fill=20)
        t.line((a, 0, a, h), fill=50, width=2)
        t.line((b, 0, b, h), fill=50, width=2)
        p.rectangle((X(s * 2.72) - 5, 0, X(s * 2.72) + 5, h), fill=255)
    for cy in (4.0, 101.0):  # passages piétons
        for i in range(9):
            x = -2.45 + i * 0.6
            p.rectangle((X(x), Y(cy + 2.2), X(x + 0.34), Y(cy)), fill=255)
    for cy in (22.0, 66.0):  # 止まれ
        for j, c in enumerate("止まれ"):
            g = Image.new("L", (200, 200))
            centered(ImageDraw.Draw(g), (4, 4, 192, 192), c, SANS, 255)
            cw, chh = int(1.5 * sx), int(1.9 * sy)
            paint.paste(g.resize((cw, chh)), (int(X(-0.75)), int(Y(cy + 2.1 * (3 - j)))))
        p.rectangle((X(-2.5), Y(cy - 0.6), X(2.5), Y(cy - 0.95)), fill=255)
    for _ in range(15):  # plaques d'égout
        x, y, q = r.uniform(-2, 2), r.uniform(-10, 118), 0.31
        t.ellipse((X(x - q), Y(y + q), X(x + q), Y(y - q)), fill=70, outline=25, width=3)
        for k in range(-3, 4):
            t.line((X(x + k * 0.075), Y(y + 0.2), X(x + k * 0.075), Y(y - 0.2)), fill=120, width=2)
    wear = clouds(w, h, 26, 5).point(lambda v: max(0, min(255, int((v - 84) * 5))))
    paint = ImageChops.multiply(paint.filter(ImageFilter.GaussianBlur(0.7)), wear)
    big = np.asarray(clouds(w, h, 150, 5), np.float32) / 255
    xs = (np.arange(w) / w * 2 - 1) * GROUND["x"]
    camber = np.interp(np.abs(xs), [0, 1.2, 2.5, 3.0, 3.4, 4], [0.0, 0.0, 0.07, 0.16, 0.16, 0.0])
    puddle = np.clip((big + camber - 0.56) * 5, 0, 1)
    puddle = Image.fromarray((puddle * 255).astype(np.uint8))
    Image.merge("RGB", (paint, puddle, tone)).save(OUT / "ground.png")


def tower():
    """Façade lointaine répétable : 8 x 8 fenêtres, éclairées au hasard."""
    r = random.Random(31)
    im = Image.new("RGB", (512, 512), "#0b0e15")
    d = ImageDraw.Draw(im)
    for i in range(8):
        for j in range(8):
            k = r.random()
            c = "#141a27" if k < 0.52 else r.choice(["#ffc27a", "#ffdca8", "#cfe2ff", "#f2a65a", "#dfe9ff"])
            if c != "#141a27":
                f = r.uniform(0.25, 1)
                c = tuple(int(int(c[n : n + 2], 16) * f) for n in (1, 3, 5))
            d.rectangle((i * 64 + 9, j * 64 + 14, i * 64 + 55, j * 64 + 50), fill=c)
            d.line((i * 64 + 32, j * 64 + 14, i * 64 + 32, j * 64 + 50), fill="#0b0e15", width=3)
    im.save(OUT / "tower.png")


# --- Boutiques -------------------------------------------------------------
def books():
    """64 dos de livres par rangée, 4 rangées ; la dernière bande est la tranche des pages."""
    r = random.Random(77)
    im = Image.new("RGB", (2048, 1024), "#e9e0cb")
    d = ImageDraw.Draw(im)
    titles = ["日本の庭", "旅の記録", "町の灯り", "珈琲と本", "夜の散歩", "海と風", "写真史", "料理帖", "星の地図", "建築入門", "詩集", "物語"]
    tones = ["#7b1f1a", "#1f3a5c", "#e8dfc8", "#2f4a37", "#c98a2b", "#262424", "#8a6a4a", "#d9d2c4", "#4b2e4f", "#b5492d", "#6d7f8c", "#efe9dc"]
    for row in range(4):
        for i in range(64):
            x, y = i * 32, row * 240
            c = r.choice(tones)
            ink = "#2a211b" if c in ("#e8dfc8", "#d9d2c4", "#efe9dc", "#c98a2b") else "#efe2c4"
            d.rectangle((x, y, x + 31, y + 239), fill=c)
            for k in r.sample([14, 22, 196, 206, 216], 2):
                d.rectangle((x, y + k, x + 31, y + k + 2), fill=ink)
            t = r.choice(titles)
            for j, ch in enumerate(t):
                centered(d, (x + 6, y + 38 + j * 25, 20, 22), ch, r.choice([SERIF, SANS]), ink)
            d.rectangle((x, y, x + 2, y + 239), fill=tuple(int(int(c[n : n + 2], 16) * 0.6) for n in (1, 3, 5)))
    for x in range(0, 2048, 3):
        d.line((x, 962, x, 1023), fill=r.choice(["#d8cdb4", "#e4dac4", "#cfc3a8"]))
    im.save(OUT / "books.png")


def paper():
    """Menus sur bandes de papier, étiquettes de prix, façade de machine à laver, étoffes."""
    r = random.Random(5)
    im = Image.new("RGB", (1024, 1024), "#e7dcc0")
    d = ImageDraw.Draw(im)
    menu = ["醤油ラーメン", "味噌ラーメン", "焼き餃子", "日替わり定食", "唐揚げ", "冷奴", "枝豆", "生ビール", "おでん", "焼き魚", "天ぷら", "親子丼", "うどん", "チャーハン", "お茶漬け", "玉子焼き"]
    for i, t in enumerate(menu):  # rangée 1 : bandes verticales 64 x 384
        x = i * 64
        d.rectangle((x, 0, x + 60, 384), fill=r.choice(["#f3ead2", "#f0e3c4", "#f6efdd"]))
        step = 270 / len(t)
        for j, ch in enumerate(t):
            centered(d, (x + 8, 14 + j * step, 44, min(44, step - 2)), "｜" if ch == "ー" else ch, BRUSH, "#231712")
        centered(d, (x + 6, 300, 48, 60), f"{r.choice([380, 450, 580, 680, 750, 880])}", SERIF, "#a8180f")
    for i in range(16):  # rangée 2 : étiquettes 64 x 64
        d.rectangle((i * 64 + 2, 386, i * 64 + 61, 446), fill="#fffdf4", outline="#c8221a", width=3)
        centered(d, (i * 64 + 8, 398, 48, 34), f"{r.choice([98, 120, 158, 198, 248, 320])}円", SANS, "#c8221a")
    # machine à laver : bandeau de commande 512 x 96
    d.rectangle((0, 450, 512, 546), fill="#dfe4e8")
    d.rectangle((24, 470, 170, 526), fill="#0d2230")
    centered(d, (36, 478, 120, 40), "0:34", SANS, "#6ff0ff")
    for i in range(5):
        d.ellipse((210 + i * 56, 478, 250 + i * 56, 518), fill=["#e24b3a", "#f2b632", "#3a8ee2", "#5bb865", "#f4f6f8"][i], outline="#8b949c", width=2)
    # étoffes pliées 8 x 128
    for i, c in enumerate(["#e9e6df", "#90a9c4", "#c9746a", "#5b6f5a", "#ddc48e", "#3c4660", "#b8a9c9", "#f4f3ef"]):
        d.rectangle((i * 128, 550, i * 128 + 128, 678), fill=c)
        for y in range(550, 678, 5):
            d.line((i * 128, y, i * 128 + 128, y), fill=tuple(int(int(c[n : n + 2], 16) * r.uniform(0.86, 1.0)) for n in (1, 3, 5)))
    # affiches 256 x 340
    for i, (a, b, t, s2) in enumerate((("#e4572e", "#f7e7ce", "夏祭り", "八月十五日"), ("#17435c", "#f4c95d", "港町", "写真展"), ("#f1ede2", "#28536b", "珈琲", "自家焙煎"), ("#2b4a3a", "#f3e9d2", "花市", "毎週土曜"))):
        x = i * 256
        d.rectangle((x, 682, x + 254, 1022), fill=a)
        d.ellipse((x + 50, 730, x + 204, 884), fill=b)
        centered(d, (x + 20, 900, 214, 70), t, DELA, b)
        centered(d, (x + 60, 980, 134, 26), s2, SANS, b)
    im.save(OUT / "paper.png")


VINYL = ["写真館", "喫茶", "ベーカリー", "古書", "生花", "コインランドリー", "青果", "自転車"]


def vinyl():
    """Lettrages adhésifs collés sur les vitres (blanc sur transparent)."""
    im = Image.new("RGBA", (1024, 1024), (255, 250, 238, 0))
    d = ImageDraw.Draw(im)
    w = (255, 250, 238, 255)
    for i, t in enumerate(VINYL):  # 512 x 128
        centered(d, (i % 2 * 512 + 16, i // 2 * 128 + 14, 480, 96), t, MARU if i % 2 else DELA, w)
    d.ellipse((20, 540, 236, 756), outline=w, width=8)  # ouvert
    centered(d, (52, 600, 152, 64), "営業中", SANS, w)
    centered(d, (72, 676, 112, 34), "OPEN", SANS, w)
    d.rectangle((280, 540, 500, 760), outline=w, width=4)  # horaires
    for j, t in enumerate(["営業時間", "平日 10:00-20:00", "土日 11:00-19:00", "定休日 水曜"]):
        centered(d, (296, 556 + j * 50, 188, 40), t, SANS, w)
    for k in range(8):  # bande de sécurité
        d.rectangle((k * 128 + 20, 800, k * 128 + 108, 816), fill=w)
    im.save(OUT / "vinyl.png")


if __name__ == "__main__":
    books()
    paper()
    vinyl()
    tower()
    signs()
    windows()
    vending()
    misc()
    ground()
