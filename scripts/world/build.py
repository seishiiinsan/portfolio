"""Construit la rue, cuit son éclairage avec Cycles et exporte le GLB du site.

Usage : python build.py <dossier de travail> [--samples N] [--preview y ...]
"""
import argparse
import json
import math
import re
import sys
import time
from pathlib import Path

import bpy
import bmesh  # noqa: E402  (fourni par bpy)
import numpy as np
from mathutils import Matrix

sys.path.insert(0, str(Path(__file__).parent))
import street as st  # noqa: E402
from shops_models import MODELS as SHOP_MODELS  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("work", type=Path)
ap.add_argument("--samples", type=int, default=96)
ap.add_argument("--preview", type=float, nargs="*")
ap.add_argument("--reflections", action="store_true", help="refait seulement les reflets des vitres")
ap.add_argument("--only", nargs="*", help="recuit seulement ces matériaux, garde le reste de la cuisson précédente")
ap.add_argument("--front", type=int, nargs="*", help="aperçu de face des vitrines de ces numéros")
args = ap.parse_args()
PH, TEX = args.work / "ph", args.work / "tex"
OUT = args.work / "out"
OUT.mkdir(exist_ok=True)

RANGE = 8.0  # irradiance maximale encodée dans les couleurs de sommets

# nom : (dossier Poly Haven, teinte)
PBR = dict(
    tile_white=("long_white_tiles", (0.86, 0.87, 0.88)), tile_brown=("rectangular_facade_tiles_02", (1, 1, 1)),
    tile_grey=("rectangular_facade_tiles", (1, 1, 1)), mosaic=("rounded_square_tiled_wall", (0.9, 0.95, 1)),
    brick=("brick_wall_10", (1, 1, 1)), concrete=("concrete_layers_02", (0.85, 0.86, 0.88)),
    concrete_dark=("concrete_layers_02", (0.35, 0.36, 0.4)), plaster=("white_plaster_02", (1, 0.97, 0.92)),
    corrugated=("corrugated_iron_02", (0.9, 1, 1)), wood=("wood_shutter", (0.6, 0.52, 0.48)),
    shutter=("painted_metal_shutter", (0.9, 0.92, 0.92)), pavement=("concrete_pavement", (0.8, 0.8, 0.82)),
    ground=("asphalt_02", (1, 1, 1)),
    parquet=("herringbone_parquet", (0.95, 0.85, 0.75)), terrazzo=("terrazzo_tiles", (0.75, 0.82, 0.92)),
    oak=("oak_veneer_01", (1, 0.95, 0.88)), walnut=("oak_veneer_01", (0.4, 0.27, 0.19)),
)
# nom : couleur, rugosité, métal
PLAIN = dict(
    alu=((0.42, 0.43, 0.45), 0.42, 0.6), metal_dark=((0.045, 0.047, 0.052), 0.45, 0.4), white=((0.72, 0.73, 0.72), 0.5, 0),
    pipe=((0.5, 0.49, 0.46), 0.5, 0), cable=((0.012, 0.012, 0.014), 0.6, 0), rubber=((0.015, 0.015, 0.016), 0.7, 0),
    bike=((0.05, 0.12, 0.2), 0.3, 0.2), cone=((0.85, 0.16, 0.03), 0.45, 0), arch=((0.42, 0.03, 0.03), 0.35, 0.1),
    chrome=((0.95, 0.95, 0.95), 0.03, 1), wall_cream=((0.74, 0.68, 0.58), 0.9, 0),
    wall_green=((0.13, 0.21, 0.165), 0.85, 0), wall_red=((0.42, 0.07, 0.05), 0.85, 0), wall_blue=((0.07, 0.14, 0.3), 0.85, 0), backdrop=((0.62, 0.6, 0.56), 0.8, 0),
    soil=((0.05, 0.035, 0.025), 0.95, 0), terracotta=((0.46, 0.2, 0.11), 0.8, 0),
)
IMAGED = dict(misc="misc.png", vending="vending.png", books="books.png", paper="paper.png", vinyl="vinyl.png")
# Matériaux du second fichier, chargé après la rue : le garni des boutiques.
SHOP = {"scan", "scan_leaf", "books", "paper", "vinyl", "soil", "terracotta", "backdrop"}
# nom : (image ou None, couleur, intensité)
EMIT = dict(
    sign=("signs.png", (1, 1, 1), 5.0), window=("windows.png", (1, 1, 1), 1.7), lantern=("misc.png", (1, 0.62, 0.4), 7.0),
    vending=("vending_e.png", (0.9, 0.96, 1), 3.2), tube=(None, (0.9, 0.96, 1), 13.0), tube_warm=(None, (1, 0.66, 0.34), 12.0),
    lamp=(None, (1, 0.86, 0.66), 110.0), tower=("tower.png", (1, 1, 1), 0.7), neon_pink=(None, (1, 0.16, 0.36), 16.0),
    beacon=(None, (1, 0.05, 0.03), 8.0), bulb=(None, (1, 0.7, 0.4), 110.0), spot=(None, (1, 0.85, 0.66), 260.0),
)
UNLIT = {"sign", "window", "tube", "tube_warm", "lamp", "tower", "neon_pink", "beacon", "lantern", "bulb", "spot"}
# Lumière moyenne émise par chaque panneau dessiné côté site.
PANEL_LIGHT = {
    "hero": (1, 0.42, 0.3, 4.0), "sivat": (0.95, 0.2, 0.13, 3.4), "sivat:fascia": (0.95, 0.2, 0.13, 3.6), "sivat:screen": (1, 0.7, 0.6, 2.0),
    "onbo": (0.2, 0.55, 1, 3.4), "onbo:fascia": (0.2, 0.55, 1, 3.6), "onbo:screen": (0.7, 0.85, 1, 2.0),
    "rinku": (1, 0.55, 0.62, 3.6), "rinku:fascia": (1, 0.55, 0.62, 3.6), "rinku:screen": (1, 0.8, 0.8, 2.0),
    "about": (1, 0.87, 0.66, 3.4), "parcours": (0.9, 0.97, 1, 3.4), "contact": (1, 0.8, 0.5, 3.6), "contact:fascia": (1, 0.8, 0.5, 4.0),
    "service:0": (0.25, 0.8, 0.65, 3), "service:1": (1, 0.75, 0.2, 3), "service:2": (0.95, 0.3, 0.25, 3), "service:3": (0.45, 0.5, 1, 3),
}

PROPS = dict(  # nom : (modèle, triangles visés, objets retenus, matériau exclu)
    ac=("exterior_aircon_unit", 700, ["exterior_aircon_unit"]), bag=("trashbag", 900, None), carton=("cardboard_box_01", 260, None),
    crate_y=("plastic_crate_02", 1000, None), crate_r=("plastic_crate_03", 1000, None), camera=("security_camera_01", 800, None),
    utility=("utility_box_01", 900, None), plant=("potted_plant_04", 1300, None), stool=("metal_stool_01", 450, None),
)


def log(*a):
    print(f"[{time.time() - t0:6.1f}s]", *a, flush=True)


t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")
bpy.ops.preferences.addon_enable(module="io_scene_gltf2")


SCAN = json.loads((TEX / "scan.json").read_text())  # place de chaque matière dans l'atlas


def weld(o):
    """Recoud un scan : sans cela, chaque couture d'UV s'ouvre à la simplification et double les sommets."""
    me, bm = o.data, bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(o.dimensions) * 2e-4 / max(o.scale))
    bm.to_mesh(me)
    bm.free()
    if "custom_normal" in me.attributes:
        me.attributes.remove(me.attributes["custom_normal"])
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.set_sharp_from_angle(angle=math.radians(48))


def load_prop(name, tris, only, atlas=False):
    """Charge un modèle, l'allège et renvoie ses coins de triangles posés au sol, centrés, par matériau."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(PH / name / f"{name}.gltf"))
    objs = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    if only:
        objs = [o for o in objs if any(k in o.name for k in only)]
    for o in objs:
        if atlas:
            weld(o)
        o.data.calc_loop_triangles()
    total = sum(len(o.data.loop_triangles) for o in objs)
    for o in objs:
        m = o.modifiers.new("d", "DECIMATE")
        m.ratio = min(1, tris / total)
        t = o.modifiers.new("t", "TRIANGULATE")
        t.keep_custom_normals = True
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in objs:
        me = o.evaluated_get(dg).to_mesh()
        n = len(me.loops)
        if not n:  # entièrement simplifié
            continue
        vi = np.empty(n, np.int32)
        me.loops.foreach_get("vertex_index", vi)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        no = np.array([c.vector[:] for c in me.corner_normals])
        uv = np.empty(n * 2)
        me.uv_layers[0].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        W = np.array(o.matrix_world)
        pos = co.reshape(-1, 3)[vi] @ W[:3, :3].T + W[:3, 3]
        no = no @ np.linalg.inv(W[:3, :3])
        if not atlas:
            out.append((f"prop:{name}", pos, no, uv))
            continue
        mi = np.empty(n // 3, np.int32)
        me.polygons.foreach_get("material_index", mi)
        for i, slot in enumerate(o.material_slots):
            mat = slot.material.name  # Blender suffixe les homonymes (.001)
            c = SCAN.get(f"{name}/{mat}") or SCAN.get(f"{name}/{re.sub(r'[.][0-9]{3}$', '', mat)}")
            k = np.repeat(mi == i, 3)
            if not c or not k.any():  # verre des cadres et des lampes : laissé de côté
                continue
            t = uv[k].reshape(-1, 3, 2)
            t = np.clip(t - np.floor(t.mean(1, keepdims=True)), 0, 1).reshape(-1, 2) * 0.992 + 0.004
            t = np.stack([c["x"] + t[:, 0] * c["s"], 1 - c["y"] - (1 - t[:, 1]) * c["s"]], 1)
            out.append(("scan_leaf" if c["mask"] else "scan", pos[k], no[k], t))
    lo = np.min([p.min(0) for _, p, _, _ in out], 0)
    hi = np.max([p.max(0) for _, p, _, _ in out], 0)
    c = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
    log("prop", name, only or "", sum(len(p) // 3 for _, p, _, _ in out), "tris", np.round(hi - lo, 2))
    return [(m, p - c, n, u) for m, p, n, u in out]


props = {k: load_prop(*v) for k, v in PROPS.items()} | {k: load_prop(*v, atlas=True) for k, v in SHOP_MODELS.items()}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")

street = st.Street(props)
geo = street.build()
log("triangles", {k: sum(len(p[0]) for p in v) // 3 for k, v in geo.parts.items()})
log("matériaux", len(geo.parts), "triangles", sum(len(p[0]) for v in geo.parts.values() for p in v) // 3)


def prop_images(name):
    d = json.loads((PH / name / f"{name}.gltf").read_text())
    m = d["materials"][0]
    uri = lambda t: PH / name / d["images"][d["textures"][t["index"]]["source"]]["uri"]
    p = m["pbrMetallicRoughness"]
    return uri(p["baseColorTexture"]), uri(m["normalTexture"]), uri(p["metallicRoughnessTexture"])


# --- matériaux Blender (cuisson) ------------------------------------------------
def material(name):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    nt = mt.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")

    def image(path, tint, colorspace="sRGB"):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(str(path), check_existing=True)
        n.image.colorspace_settings.name = colorspace
        m = nt.nodes.new("ShaderNodeMix")
        m.data_type, m.blend_type = "RGBA", "MULTIPLY"
        m.inputs[0].default_value = 1
        nt.links.new(n.outputs[0], m.inputs[6])
        m.inputs[7].default_value = (*tint, 1)
        return m.outputs[2]

    dif = nt.nodes.new("ShaderNodeBsdfDiffuse")
    if name == "ground":
        dif.inputs[0].default_value = (0.05, 0.05, 0.055, 1)
    elif name in PBR:
        nt.links.new(image(PH / PBR[name][0] / "Diffuse.jpg", PBR[name][1]), dif.inputs[0])
    elif name.startswith("scan"):
        nt.links.new(image(TEX / "scan_diffuse.png", (1, 1, 1)), dif.inputs[0])
    elif name.startswith("prop:"):
        nt.links.new(image(prop_images(name[5:])[0], (1, 1, 1)), dif.inputs[0])
    elif name in IMAGED:
        nt.links.new(image(TEX / IMAGED[name], (1, 1, 1)), dif.inputs[0])
    elif name in PLAIN:
        dif.inputs[0].default_value = (*PLAIN[name][0], 1)
    else:
        dif.inputs[0].default_value = (0.02, 0.02, 0.02, 1)
    sh = dif.outputs[0]
    e = EMIT.get(name) or (name in PANEL_LIGHT and (None, PANEL_LIGHT[name][:3], PANEL_LIGHT[name][3]))
    if e:
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs[1].default_value = e[2]
        if e[0]:
            nt.links.new(image(TEX / e[0], e[1]), em.inputs[0])
        else:
            em.inputs[0].default_value = (*e[1], 1)
        add = nt.nodes.new("ShaderNodeAddShader")
        nt.links.new(sh, add.inputs[0])
        nt.links.new(em.outputs[0], add.inputs[1])
        sh = add.outputs[0]
    if name in ("scan_leaf", "vinyl"):  # découpe des feuilles et des lettres
        tr, mx = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
        nt.links.new(next(n for n in nt.nodes if n.type == "TEX_IMAGE").outputs[1], mx.inputs[0])
        nt.links.new(tr.outputs[0], mx.inputs[1])
        nt.links.new(sh, mx.inputs[2])
        sh = mx.outputs[0]
    nt.links.new(sh, out.inputs[0])
    return mt


def make_object(name, pos, nor, uv):
    n = len(pos)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n)
    me.vertices.foreach_set("co", pos.astype(np.float32).ravel())
    me.loops.add(n)
    me.loops.foreach_set("vertex_index", np.arange(n, dtype=np.int32))
    me.polygons.add(n // 3)
    me.polygons.foreach_set("loop_start", np.arange(0, n, 3, dtype=np.int32))
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", uv.astype(np.float32).ravel())
    me.update()
    me.validate()
    me.normals_split_custom_set(nor.astype(np.float32).tolist())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(material(name))
    return o


data = {k: geo.merged(k) for k in geo.parts}
objs = {}
for k, (p, n, u) in data.items():
    objs[k] = make_object(k, p, n, u)
boards = []  # panneaux sur pied
for key, p in street.panels.items():
    M, w, h = p["M"], p["w"], p["h"]
    c = np.array([(-w / 2, 0, 0, 1), (w / 2, 0, 0, 1), (w / 2, 0, h, 1), (-w / 2, 0, h, 1)]) @ M.T
    board = make_object(key, c[[0, 1, 2, 0, 2, 3], :3], np.repeat([-M[:3, 1]], 6, 0), np.zeros((6, 2)))
    if ":" not in key:
        boards.append(board)

# --- ciel -----------------------------------------------------------------------
sc = bpy.context.scene
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
nt = world.node_tree
env = nt.nodes.new("ShaderNodeTexEnvironment")
env.image = bpy.data.images.load(str(PH / "sky.hdr"))
mp = nt.nodes.new("ShaderNodeMapping")
tc = nt.nodes.new("ShaderNodeTexCoord")
SKY_TURN = math.radians(-80)  # place la lueur du couchant dans l'axe de la rue
mp.inputs["Rotation"].default_value = (0, 0, SKY_TURN)
nt.links.new(tc.outputs["Generated"], mp.inputs[0])
nt.links.new(mp.outputs[0], env.inputs[0])
tint = nt.nodes.new("ShaderNodeMix")
tint.data_type, tint.blend_type = "RGBA", "MULTIPLY"
tint.inputs[0].default_value = 1
tint.inputs[7].default_value = (0.62, 0.82, 1.25, 1)
nt.links.new(env.outputs[0], tint.inputs[6])
bg = next(n for n in nt.nodes if n.type == "BACKGROUND")
nt.links.new(tint.outputs[2], bg.inputs[0])
bg.inputs[1].default_value = 1.0

sc.render.engine = "CYCLES"
cy = sc.cycles
cy.device = "CPU"
cy.max_bounces = 5
cy.diffuse_bounces = 4
cy.caustics_reflective = cy.caustics_refractive = False
cy.sample_clamp_indirect = 6
sc.view_settings.view_transform = "AgX"

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam


def look(y, u=0.0, z=1.6, pan=0.0):
    m = st.frame(y, u) @ st.T(0, 0, z) @ st.RZ(pan) @ st.RX(math.pi / 2)
    cam.matrix_world = Matrix(m.tolist())


if args.preview or args.front:
    cy.samples = 14
    cy.use_denoising = True
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(52)
    sc.render.resolution_x, sc.render.resolution_y = 640, 360
    for i in args.front or []:
        P = street.panes[i]
        cam.data.angle = math.radians(50)
        cam.matrix_world = Matrix((P["M"] @ st.T(0.3, -3.6, 1.6 - P["M"][2, 3]) @ st.RZ(0.12) @ st.RX(math.pi / 2 - 0.08)).tolist())
        sc.render.filepath = str(OUT / f"front_{i}.png")
        bpy.ops.render.render(write_still=True)
        log("vitrine", i)
    for y in args.preview or []:
        look(y)
        sc.render.filepath = str(OUT / f"preview_{y:g}.png")
        bpy.ops.render.render(write_still=True)
        log("aperçu", y)
    sys.exit()

# --- panorama de réflexion, au milieu de la rue ------------------------------------
cy.samples = 64
cy.use_denoising = True
cam.data.type = "PANO"
cam.data.panorama_type = "EQUIRECTANGULAR"
sc.render.resolution_x, sc.render.resolution_y = 512, 256
cam.matrix_world = Matrix((st.T(st.cx(49), 49, 2.2) @ st.RX(math.pi / 2)).tolist())
sc.render.image_settings.file_format = "HDR"
sc.render.filepath = str(OUT / "env.hdr")
if not args.only:
    bpy.ops.render.render(write_still=True)
    log("panorama")

# --- reflets des vitres : ce que chaque devanture voit en face d'elle ----------------
PROBE = dict(w=512, h=288, lat0=-40, lat1=60, off=1.5, z=1.7)
cy.samples = 24
sc.render.resolution_x, sc.render.resolution_y = PROBE["w"], PROBE["h"]
cam.data.latitude_min, cam.data.latitude_max = math.radians(PROBE["lat0"]), math.radians(PROBE["lat1"])
cam.data.longitude_min, cam.data.longitude_max = -math.pi / 2, math.pi / 2
for b in boards:  # trop près des sondes : ils rempliraient toute la vitre
    b.hide_render = True
for i, P in enumerate(() if args.only else street.panes):
    cam.matrix_world = Matrix((P["M"] @ st.T(0, -PROBE["off"], PROBE["z"] - P["M"][2, 3]) @ st.RZ(math.pi) @ st.RX(math.pi / 2)).tolist())
    sc.render.filepath = str(OUT / f"probe_{i}.hdr")
    bpy.ops.render.render(write_still=True)
for b in boards:
    b.hide_render = False
log("reflets", len(street.panes))
if args.reflections:
    sys.exit()

# --- cuisson ------------------------------------------------------------------------
cy.use_denoising = False
cy.samples = args.samples
bk = sc.render.bake
bk.use_pass_direct = bk.use_pass_indirect = True
bk.use_pass_color = False


def select(o):
    for q in bpy.context.selected_objects:
        q.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


light = {}
if args.only:
    old = np.load(OUT / "street.npz")
    light = {k: old[f"{k}|c"] for k in data if k not in args.only and f"{k}|c" in old.files}
for k, o in objs.items():
    if k in light:
        continue
    if k in UNLIT or k == "ground" or k == "chrome":
        continue
    a = o.data.color_attributes.new("bake", "FLOAT_COLOR", "CORNER")
    o.data.color_attributes.active_color = a
    select(o)
    cy.samples = args.samples // 3 if k.startswith("scan") else args.samples  # sommets très serrés : le bruit se lisse
    bpy.ops.object.bake(type="DIFFUSE", target="VERTEX_COLORS")
    c = np.empty(len(o.data.loops) * 4, np.float32)
    o.data.color_attributes["bake"].data.foreach_get("color", c)
    # Les coins confondus (même position, même normale) sont moyennés : le bruit baisse d'autant.
    p, nr, _ = data[k]
    _, inv_ = np.unique(np.round(np.hstack([p * 500, nr * 20])).astype(np.int64), axis=0, return_inverse=True)
    inv_ = inv_.ravel()
    cnt = np.bincount(inv_)
    c = c.reshape(-1, 4)[:, :3]
    light[k] = np.stack([np.bincount(inv_, c[:, i]) / cnt for i in range(3)], 1)[inv_].astype(np.float32)
    log("cuit", k, len(light[k]), "moyenne", light[k].mean(0).round(3))

# Sol : carte d'éclairage dédiée, en bande.
if not args.only:
    o = objs["ground"]
    img = bpy.data.images.new("ground_light", 192, 3072, float_buffer=True)
    cy.samples = args.samples
    n = o.data.materials[0].node_tree.nodes.new("ShaderNodeTexImage")
    n.image = img
    o.data.materials[0].node_tree.nodes.active = n
    select(o)
    bk.margin = 4
    bpy.ops.object.bake(type="DIFFUSE", target="IMAGE_TEXTURES")
    px = np.empty(192 * 3072 * 4, np.float32)
    img.pixels.foreach_get(px)
    np.save(OUT / "ground_light.npy", px.reshape(3072, 192, 4)[::-1, :, :3])
    log("cuit sol")
np.savez(OUT / "street.npz", **{f"{k}|{c}": v for k, d in data.items() for c, v in zip("pnu", d)}, **{f"{k}|c": v for k, v in light.items()})

inv = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]  # vers le repère Y-haut du web
layout = dict(
    panels={k: dict(center=inv(p["M"] @ np.array([0, 0, p["h"] / 2, 1])), right=inv(p["M"][:3, 0]), normal=inv(-p["M"][:3, 1]), w=p["w"], h=p["h"]) for k, p in street.panels.items()},
    panes=[dict(center=inv(p["M"] @ np.array([0, 0, p["h"] / 2, 1])), right=inv(p["M"][:3, 0]), w=round(p["w"], 3), h=round(p["h"], 3)) for p in street.panes],
    probe=PROBE, across=2 * st.HALF,
    stops=st.STOPS, end=st.END, skyTurn=SKY_TURN, range=RANGE,
)
(OUT / "layout.json").write_text(json.dumps(layout, indent=1))
log("terminé")
