"""Lumière du jour de la rue, cuite à part de l'heure bleue.

Trois éclairages en niveaux de gris, que le site colore et dose selon l'heure et le ciel du visiteur :
voûte du ciel, soleil rasant venu de l'entrée de la rue, soleil haut de biais. Les lampes sont éteintes.

Usage : python daylight.py <dossier de travail> [--samples N]
Lit out/street.npz (build.py) ; ajoute out/daylight.npz, out/ground_day.npy et out/env-jour.hdr. alley.py s'en sert aussi.
"""
import math
import re
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

# D'où vient le soleil (x, y dans le sens de la marche, z) ; bas, il est dans le dos du visiteur et dore les façades devant lui, et son étendue : assez large pour des ombres douces.
SUNS = dict(low=((-0.3, -1.0, 0.44), 12), high=((-0.62, 0.34, 1.0), 9))


def switch_off():
    """Éteint tout ce qui brille par soi-même."""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.node_tree else ():
            if n.type == "EMISSION":
                n.inputs[1].default_value = 0


def skies(sc):
    """Installe tour à tour chaque éclairage ; un sol ou un mur en pleine lumière vaut alors 1."""
    world = bpy.data.worlds.new("jour")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    sc.world = world
    bg.inputs[0].default_value = (1, 1, 1, 1)
    bg.inputs[1].default_value = 1
    yield "sky"
    bg.inputs[1].default_value = 0
    for name, (at, size) in SUNS.items():
        lamp = bpy.data.lights.new(name, "SUN")
        lamp.energy, lamp.angle = math.pi, math.radians(size)
        o = bpy.data.objects.new(name, lamp)
        o.rotation_euler = Vector(at).to_track_quat("Z", "Y").to_euler()
        sc.collection.objects.link(o)
        yield name
        bpy.data.objects.remove(o)


def select(o):
    for q in bpy.context.selected_objects:
        q.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def settings(sc):
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device, cy.use_denoising = "CPU", False
    cy.max_bounces, cy.diffuse_bounces = 4, 3
    cy.caustics_reflective = cy.caustics_refractive = False
    bk = sc.render.bake
    bk.use_pass_direct = bk.use_pass_indirect = True
    bk.use_pass_color = False


def bake(sc, objs, data, samples, after=None):
    """Cuit les trois éclairages au sommet ; `after(nom, rang)` est appelé pendant que chacun est en place."""
    settings(sc)
    switch_off()
    out = {k: np.zeros((len(data[k][0]), 3), np.float32) for k in objs}
    same = {}
    for k in objs:
        p, n = data[k][:2]
        same[k] = np.unique(np.round(np.hstack([p * 500, n * 20])).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
    for i, name in enumerate(skies(sc)):
        sc.cycles.samples = samples
        for k, o in objs.items():
            ca = o.data.color_attributes
            a = ca.get("jour") or ca.new("jour", "FLOAT_COLOR", "CORNER")
            ca.active_color = a
            select(o)
            bpy.ops.object.bake(type="DIFFUSE", target="VERTEX_COLORS")
            c = np.empty(len(o.data.loops) * 4, np.float32)
            ca["jour"].data.foreach_get("color", c)
            v = c.reshape(-1, 4)[:, :3].mean(1)
            out[k][:, i] = (np.bincount(same[k], v) / np.bincount(same[k]))[same[k]]
        if after:
            after(name, i)
        print("jour", name, flush=True)
    return out


if __name__ == "__main__":
    HERE = Path(__file__).parent
    sys.path.insert(0, str(HERE))
    W = Path(sys.argv[1])
    samples = int(sys.argv[sys.argv.index("--samples") + 1]) if "--samples" in sys.argv else 64
    import street as st

    PH, TEX, OUT = W / "ph", W / "tex", W / "out"
    src = (HERE / "build.py").read_text()
    part = lambda a, b: src[src.index(a) : src.index(b)]
    exec("import json, bmesh\n" + part("RANGE = ", "def log") + "\nSCAN = ('scan', 'kit')\n" + part("def log", "t0 = time.time()"))
    t0 = time.time()
    exec(part("# --- matériaux Blender", "data = {k"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="cycles")

    npz = np.load(OUT / "street.npz")
    names = sorted({k.split("|")[0] for k in npz.files} - (SHOP - {"kit", "kit_leaf"}))  # le garni des boutiques reste à la lumière des lampes
    data = {k: tuple(npz[f"{k}|{c}"] for c in "pnu") for k in names}
    objs = {k: make_object(k, *d) for k, d in data.items()}
    ground = objs.pop("ground")
    lit = {k: o for k, o in objs.items() if k not in UNLIT - {"window", "tower"} and k != "chrome"}
    log("matériaux", len(lit))

    sc = bpy.context.scene
    img = bpy.data.images.new("sol", 192, 3072, float_buffer=True)
    nt = ground.data.materials[0].node_tree
    n = nt.nodes.new("ShaderNodeTexImage")
    n.image = img
    nt.nodes.active = n
    floor = np.zeros((3072, 192, 3), np.float32)

    def after(name, i):
        select(ground)
        sc.render.bake.margin = 4
        bpy.ops.object.bake(type="DIFFUSE", target="IMAGE_TEXTURES")
        px = np.empty(192 * 3072 * 4, np.float32)
        img.pixels.foreach_get(px)
        floor[:, :, i] = px.reshape(3072, 192, 4)[::-1, :, :3].mean(2)
        log("cuit", name)

    day = bake(sc, lit, data, samples, after)
    np.savez(OUT / "daylight.npz", **day)
    np.save(OUT / "ground_day.npy", floor)

    # Panorama de réflexion en plein jour, du même point que celui de l'heure bleue.
    world = bpy.data.worlds.new("panorama")
    world.use_nodes = True
    env = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(PH / "jour.hdr"))
    world.node_tree.links.new(env.outputs[0], next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0])
    sc.world = world
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type, cam.data.panorama_type = "PANO", "EQUIRECTANGULAR"
    cam.matrix_world = Matrix((st.T(st.cx(49), 49, 2.2) @ st.RX(math.pi / 2)).tolist())
    sc.cycles.samples, sc.cycles.use_denoising = 64, True
    sc.render.resolution_x, sc.render.resolution_y = 512, 256
    sc.render.image_settings.file_format = "HDR"
    sc.render.filepath = str(OUT / "env-jour.hdr")
    bpy.ops.render.render(write_still=True)
    log("terminé")
