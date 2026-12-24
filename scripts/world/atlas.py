"""Range les textures des objets de vitrine dans un seul atlas : un matériau au lieu de quatre-vingts.

Usage : python atlas.py <dossier de travail>   ->  tex/scan_{diffuse,normal,arm}.png et tex/scan.json
"""
import json
import sys
from pathlib import Path

from PIL import Image

from shops_models import CUTOUT, MODELS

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


def cells():
    out = {}
    for name in sorted({m[0] for m in MODELS.values()}):
        d = json.loads((W / "ph" / name / f"{name}.gltf").read_text())
        img = lambda t: W / "ph" / name / d["images"][d["textures"][t["index"]]["source"]]["uri"] if t else None
        for m in d["materials"]:
            tinted = next((c for k, c in BOTTLE.items() if m["name"].endswith(k)), None)
            if tinted:  # verre des bouteilles : opaque et sombre, comme une bouteille pleine
                out[f"{name}/{m['name']}"] = dict(size=256, mask=False, factor=tinted, arm=(255, 25, 0), maps=[None] * 3)
                continue
            if m.get("alphaMode") == "BLEND" and name not in CUTOUT or "glass" in m["name"].lower() or "_wine_" in m["name"]:
                continue
            p = m["pbrMetallicRoughness"]
            out[f"{name}/{m['name']}"] = dict(
                size=256 if name in SMALL else 512, mask=m.get("alphaMode") == "MASK" or name in CUTOUT, factor=p.get("baseColorFactor", [1, 1, 1, 1])[:3],
                maps=[img(p.get("baseColorTexture")), img(m.get("normalTexture")), img(p.get("metallicRoughnessTexture"))],
            )
    return out


C = cells()
blank = [(200, 200, 200, 255), (128, 128, 255), (255, 150, 0)]
sheets = [Image.new("RGBA", (SIZE, SIZE)), Image.new("RGB", (SIZE // 2, SIZE // 2), blank[1]), Image.new("RGB", (SIZE // 4, SIZE // 4), blank[2])]
slots = [(x, y) for y in range(0, SIZE, 512) for x in range(0, SIZE, 512)]
quarter = []
where = {}
for key, c in sorted(C.items(), key=lambda kv: -kv[1]["size"]):
    s = c["size"]
    if s == 512:
        x, y = slots.pop(0)
    else:
        if not quarter:
            a, b = slots.pop(0)
            quarter = [(a, b), (a + 256, b), (a, b + 256), (a + 256, b + 256)]
        x, y = quarter.pop(0)
    where[key] = dict(x=x / SIZE, y=y / SIZE, s=s / SIZE, mask=c["mask"])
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
    sheet.save(W / "tex" / f"scan_{n}.png", compress_level=1)
(W / "tex" / "scan.json").write_text(json.dumps(where))
print(len(where), "cases,", len(slots), "emplacements libres")
