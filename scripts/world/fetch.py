"""Télécharge les ressources libres de la rue (Poly Haven, CC0 ; polices Google Fonts, OFL).

Usage : python fetch.py <dossier de travail>
"""
import json
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from shops_models import MODELS as SHOP_MODELS

WORK = Path(sys.argv[1])
UA = {"User-Agent": "portfolio-build"}
MODELS = """exterior_aircon_unit trashbag cardboard_box_01 plastic_crate_02 plastic_crate_03
security_camera_01 utility_box_01 potted_plant_04 metal_stool_01""".split() + [m[0] for m in SHOP_MODELS.values()]
TEXTURES = """asphalt_02 concrete_pavement long_white_tiles concrete_layers_02 white_plaster_02 brick_wall_10
rectangular_facade_tiles rectangular_facade_tiles_02 corrugated_iron_02 rounded_square_tiled_wall wood_shutter
painted_metal_shutter herringbone_parquet terrazzo_tiles oak_veneer_01""".split()
FONTS = ["Dela+Gothic+One", "Noto+Sans+JP:wght@700", "Noto+Serif+JP:wght@700", "Yuji+Syuku", "Reggae+One", "Zen+Maru+Gothic:wght@700"]


def read(url, headers=UA):
    return urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90).read()


def save(url, path):
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(read(url))


def files(name):
    return json.loads(read(f"https://api.polyhaven.com/files/{name}"))


def model(name):
    g = files(name)["gltf"]["1k"]["gltf"]
    save(g["url"], WORK / "ph" / name / f"{name}.gltf")
    for rel, f in g["include"].items():
        save(f["url"], WORK / "ph" / name / rel)


def texture(name):
    f = files(name)
    for k in ("Diffuse", "nor_gl", "arm"):
        save(f[k]["1k"]["jpg"]["url"], WORK / "ph" / name / f"{k}.jpg")


def font(name):
    # Sans navigateur moderne annoncé, Google Fonts renvoie un TTF complet.
    css = read(f"https://fonts.googleapis.com/css2?family={name}", {"User-Agent": "curl"}).decode()
    save(re.search(r"url\((.*?)\)", css)[1], WORK / "fonts" / f"{name.split(':')[0]}.ttf")


with ThreadPoolExecutor(6) as ex:
    list(ex.map(model, MODELS))
    list(ex.map(texture, TEXTURES))
    list(ex.map(font, FONTS))
save(files("qwantani_dusk_2_puresky")["hdri"]["2k"]["hdr"]["url"], WORK / "ph" / "sky.hdr")
# Autres ciels de la journée : plein jour, temps couvert, nuit.
for name, sky in dict(jour="kloofendal_48d_partly_cloudy_puresky", couvert="kloofendal_overcast_puresky", nuit="qwantani_night_puresky").items():
    save(files(sky)["hdri"]["2k"]["hdr"]["url"], WORK / "ph" / f"{name}.hdr")
