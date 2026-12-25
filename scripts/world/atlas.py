"""Range les textures des objets scannés dans deux atlas, boutiques et rue : deux matériaux au lieu de cent.

Usage : python atlas.py <dossier de travail>   ->  tex/{scan,kit}_{diffuse,normal,arm}.png et tex/{scan,kit}.json
"""
import json
import sys
from pathlib import Path

from PIL import Image

from shops_models import BIG, CUTOUT, KIT, MODELS

W = Path(sys.argv[1])
SIZE = 4096
SMALL = {  # objets de quelques centimètres : une case de 256 suffit
    "ceramic_vase_01", "ceramic_vase_02", "ceramic_vase_03", "ceramic_vase_04", "wine_bottles_01", "wooden_bowl_02", "food_apple_01",
    "food_avocado_01", "lemon", "food_pears_asian_01", "sweet_potato", "yellow_onion", "food_pomegranate_01", "multi_cleaner_bottle",
    "bleach_bottle", "all_purpose_cleaner", "old_tyre", "wall_clock", "brass_pot_01", "bananas", "side_table_01", "marble_bust_01",
    "standing_picture_frame_01", "standing_picture_frame_02", "modern_ceiling_lamp_01", "desk_lamp_arm_01", "vintage_video_camera",
    "vintage_suitcase", "metal_tool_chest", "flower_gazania", "flower_empodium", "hamburger_buns",
}

BOTTLE = {"glass_orange": (0.11, 0.035, 0.008), "glass_yellow": (0.2, 0.15, 0.04), "glass_clear": (0.3, 0.32, 0.3), "glass_green": (0.015, 0.05, 0.02)}


def cells(models):
    out = {}
    for name in sorted({m[0] for m in models.values()}):
        d = json.loads((W / "ph" / name / f"{name}.gltf").read_text())
        img = lambda t: W / "ph" / name / d["images"][d["textures"][t["index"]]["source"]]["uri"] if t else None
        for m in d["materials"]:
            tinted = next((c for k, c in BOTTLE.items() if m["name"].endswith(k)), None)
            if tinted:  # verre des bouteilles : opaque et sombre, comme une bouteille pleine
                out[f"{name}/{m['name']}"] = dict(size=256, mask=False, factor=tinted, arm=(255, 25, 0), maps=[None] * 3)
                continue
            if m.get("alphaMode") == "BLEND" and not {name, m["name"]} & CUTOUT or "glass" in m["name"].lower() or "_wine_" in m["name"]:
                continue
            p = m["pbrMetallicRoughness"]
            out[f"{name}/{m['name']}"] = dict(
                size=256 if name in SMALL else 1024 if name in BIG and m["name"] not in CUTOUT else 512, mask=m.get("alphaMode") == "MASK" or bool({name, m["name"]} & CUTOUT), factor=p.get("baseColorFactor", [1, 1, 1, 1])[:3],
                maps=[img(p.get("baseColorTexture")), img(m.get("normalTexture")), img(p.get("metallicRoughnessTexture"))],
            )
    return out


for name, models, size_ in (("scan", MODELS, SIZE), ("kit", KIT, SIZE)):
    C = cells(models)
    blank = [(200, 200, 200, 255), (128, 128, 255), (255, 150, 0)]
    sheets = [Image.new("RGBA", (size_, size_)), Image.new("RGB", (size_ // 2, size_ // 2), blank[1]), Image.new("RGB", (size_ // 4, size_ // 4), blank[2])]
    slots = [(x, y) for y in range(0, size_, 512) for x in range(0, size_, 512)]
    quarter = []
    where = {}
    for key, c in sorted(C.items(), key=lambda kv: -kv[1]["size"]):
        s = c["size"]
        if s == 1024:
            x, y = next((x, y) for x, y in slots if x % 1024 == y % 1024 == 0 and all(q in slots for q in ((x + 512, y), (x, y + 512), (x + 512, y + 512))))
            slots = [q for q in slots if not (x <= q[0] < x + 1024 and y <= q[1] < y + 1024)]
        elif s == 512:
            x, y = slots.pop(0)
        else:
            if not quarter:
                a, b = slots.pop(0)
                quarter = [(a, b), (a + 256, b), (a, b + 256), (a + 256, b + 256)]
            x, y = quarter.pop(0)
        where[key] = dict(x=x / size_, y=y / size_, s=s / size_, mask=c["mask"])
        for i, (sheet, path) in enumerate(zip(sheets, c["maps"])):
            n = s >> i
            if path:
                im = Image.open(path).convert("RGBA" if i == 0 else "RGB").resize((n, n), Image.LANCZOS)
                if i == 0 and not c["mask"]:
                    im.putalpha(255)
            else:
                col = tuple(int(255 * v ** (1 / 2.2)) for v in c["factor"]) + (255,) if i == 0 else c.get("arm", blank[2]) if i == 2 else blank[1]
                im = Image.new("RGBA" if i == 0 else "RGB", (n, n), col)
            sheet.paste(im, (x >> i, y >> i))
    for sheet, n in zip(sheets, ("diffuse", "normal", "arm")):
        sheet.save(W / "tex" / f"{name}_{n}.png", compress_level=1)
    (W / "tex" / f"{name}.json").write_text(json.dumps(where))
    print(name, len(where), "cases,", len(slots), "emplacements libres")
