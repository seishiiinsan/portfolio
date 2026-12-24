"""Habitants de la rue : un chat (scan Poly Haven, CC0) et un passant sous son parapluie.

Usage : python life.py <dossier de travail> <public/world>
Produit life.glb. UV du passant : u = jambe (0 gauche, 0,5 corps, 1 droite), v = 1 pour le parapluie.
"""
import json
import math
import sys
import urllib.request
from pathlib import Path

import bpy
import bmesh  # noqa: E402  (fourni par bpy)
from mathutils import Matrix, Vector

W, PUB = Path(sys.argv[1]), Path(sys.argv[2])
NAME = "concrete_cat_statue"
UA = {"User-Agent": "portfolio-build"}


def read(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()


def fetch():
    d = W / "ph" / NAME
    if (d / f"{NAME}.gltf").exists():
        return d
    g = json.loads(read(f"https://api.polyhaven.com/files/{NAME}"))["gltf"]["1k"]["gltf"]
    d.mkdir(parents=True, exist_ok=True)
    for rel, f in g["include"].items():
        (d / rel).parent.mkdir(parents=True, exist_ok=True)
        (d / rel).write_bytes(read(f["url"]))
    (d / f"{NAME}.gltf").write_bytes(read(g["url"]))
    return d


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="io_scene_gltf2")
col = bpy.context.scene.collection


def finish(o, tris, smooth=0):
    """Allège, lisse et fige les modificateurs."""
    if smooth:
        m = o.modifiers.new("s", "SMOOTH")
        m.iterations = smooth
    n = len(o.data.polygons) * 2
    m = o.modifiers.new("d", "DECIMATE")
    m.ratio = min(1, tris / n)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data = me
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return o


# --- chat --------------------------------------------------------------------
bpy.ops.import_scene.gltf(filepath=str(fetch() / f"{NAME}.gltf"))
cat = next(o for o in bpy.data.objects if o.type == "MESH")
cat.name = "cat"
cat.data.transform(cat.matrix_world)
cat.matrix_world = Matrix()
cat.parent = None
finish(cat, 3200)


# --- passant -------------------------------------------------------------------
def tube(bm, pts, seg=14):
    """Volume suivant des sections (centre, rayon x, rayon y)."""
    rings = []
    for (x, y, z), rx, ry in pts:
        rings.append([bm.verts.new((x + rx * math.cos(a), y + ry * math.sin(a), z)) for a in (i / seg * 2 * math.pi for i in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])


def ball(bm, c, r):
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*r, 1)))


def limb(bm, a, b, ra, rb, n=8):
    """Membre incliné entre deux points."""
    a, b = Vector(a), Vector(b)
    for i in range(n + 1):
        t = i / n
        r = ra + (rb - ra) * t
        ball(bm, a.lerp(b, t), (r, r, max(r, (b - a).length / n)))


def solid(name, build, color, tris, uv=(0.5, 0.0), voxel=0.011, smooth=6):
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    if voxel:
        m = o.modifiers.new("r", "REMESH")
        m.mode, m.voxel_size = "VOXEL", voxel
        o.data = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        o.modifiers.clear()
        finish(o, tris, smooth)
    paint(o, color, uv)
    return o


def paint(o, color, uv):
    me = o.data
    c = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    c.data.foreach_set("color", [v for _ in me.loops for v in (*color, 1)])
    u = me.uv_layers.new(name="UVMap")
    u.data.foreach_set("uv", [v for _ in me.loops for v in uv])


# Marche vers -Y ; la jambe droite est du côté x < 0.
def leg(s):
    def f(bm):
        limb(bm, (s * 0.085, 0.01, 0.92), (s * 0.08, 0.0, 0.5), 0.085, 0.062)
        limb(bm, (s * 0.08, 0.0, 0.5), (s * 0.075, 0.02, 0.09), 0.058, 0.042)
        ball(bm, (s * 0.078, -0.045, 0.045), (0.047, 0.125, 0.045))
        ball(bm, (s * 0.078, 0.03, 0.05), (0.043, 0.06, 0.05))
    return f


def coat(bm):
    tube(bm, [((0, 0.02, 0.62), 0.215, 0.165), ((0, 0.015, 0.8), 0.2, 0.15), ((0, 0.01, 1.05), 0.172, 0.12), ((0, 0.01, 1.25), 0.195, 0.125),
              ((0, 0.02, 1.4), 0.2, 0.11), ((0, 0.025, 1.47), 0.12, 0.085), ((0, 0.02, 1.53), 0.07, 0.07)], 24)
    limb(bm, (0.2, 0.02, 1.39), (0.255, 0.03, 1.12), 0.062, 0.052)  # bras gauche, le long du corps
    limb(bm, (0.255, 0.03, 1.12), (0.25, -0.05, 0.88), 0.05, 0.04)
    limb(bm, (-0.2, 0.02, 1.39), (-0.245, -0.03, 1.14), 0.062, 0.052)  # bras droit, plié sur le manche
    limb(bm, (-0.245, -0.03, 1.14), (-0.12, -0.24, 1.2), 0.05, 0.04)


def head(bm):
    ball(bm, (0, -0.005, 1.65), (0.076, 0.095, 0.115))
    ball(bm, (0, -0.05, 1.6), (0.05, 0.05, 0.06))
    limb(bm, (0, 0.015, 1.5), (0, 0.01, 1.58), 0.05, 0.05, 3)
    ball(bm, (0.248, -0.075, 0.82), (0.032, 0.04, 0.055))
    ball(bm, (-0.1, -0.255, 1.21), (0.042, 0.042, 0.045))


def hair(bm):
    ball(bm, (0, 0.022, 1.69), (0.09, 0.103, 0.1))
    ball(bm, (0, 0.06, 1.61), (0.078, 0.06, 0.09))


def bag(bm):
    tube(bm, [((0.29, 0.03, 0.72), 0.04, 0.13), ((0.29, 0.03, 0.95), 0.045, 0.14)], 12)


HOLD = (-0.09, -0.25)


def canopy(bm):
    """Toile à huit pans, tendue entre les baleines."""
    seg, rings = 48, 9
    top = 2.02
    grid = []
    for j in range(rings + 1):
        t = j / rings
        row = []
        for i in range(seg):
            a = i / seg * 2 * math.pi
            k = abs(math.sin(a * 4))  # 0 sur une baleine, 1 au milieu d'un pan
            r = 0.52 * math.sin(t * 1.18) / math.sin(1.18) * (1 - 0.055 * k * t)
            z = top - 0.29 * (1 - math.cos(t * 1.18)) / (1 - math.cos(1.18)) + 0.02 * k * t * t
            row.append(bm.verts.new((HOLD[0] * 0.5 + r * math.cos(a), HOLD[1] * 0.4 + r * math.sin(a), z)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for i in range(seg):
            q = (i + 1) % seg
            bm.faces.new((a[i], b[i], b[q], a[q]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)


def shaft(bm):
    a, b = Vector((*HOLD, 1.12)), Vector((HOLD[0] * 0.5, HOLD[1] * 0.4, 2.07))
    q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, segments=8, radius1=0.008, radius2=0.006, depth=(b - a).length, cap_ends=True, matrix=Matrix.Translation((a + b) / 2) @ q)


parts = [
    solid("legL", leg(1), (0.018, 0.02, 0.028), 420, (0.0, 0.0)), solid("legR", leg(-1), (0.018, 0.02, 0.028), 420, (1.0, 0.0)),
    solid("coat", coat, (0.09, 0.075, 0.07), 1300), solid("head", head, (0.42, 0.26, 0.19), 500, voxel=0.008, smooth=4),
    solid("hair", hair, (0.012, 0.01, 0.01), 260, voxel=0.009), solid("bag", bag, (0.05, 0.025, 0.015), 120, voxel=0.012, smooth=2),
    solid("canopy", canopy, (0.5, 0.55, 0.6), 0, (0.5, 1.0), voxel=0), solid("shaft", shaft, (0.4, 0.4, 0.42), 0, (0.5, 0.5), voxel=0),
]
for o in parts:
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in parts:
    o.data.materials.clear()
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
walker = parts[0]
walker.name = walker.data.name = "walker"
walker.data.materials.append(bpy.data.materials.new("walker"))

cat.data.materials.clear()
cat.data.materials.append(bpy.data.materials.new("cat"))
cat.data.name = "cat"
for o in list(bpy.data.objects):
    if o not in (cat, walker):
        bpy.data.objects.remove(o)
for o in (cat, walker):
    o.data.calc_loop_triangles()
    print(o.name, len(o.data.loop_triangles), tuple(round(v, 2) for v in o.dimensions))
if "--look" in sys.argv:  # aperçu
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    col.objects.link(cam)
    sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (0.9, 0, 0.6)
    col.objects.link(sun)
    sc.world = bpy.data.worlds.new("w")
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 12
    sc.render.resolution_x, sc.render.resolution_y = 500, 600
    for i, (loc, at) in enumerate((((0.5, -0.9, 0.45), (0, 0, 0.14)), ((2.2, -3.6, 1.6), (0, 0, 1.05)), ((1.6, 3.9, 1.6), (0, 0, 1.05)))):
        cat.hide_render, walker.hide_render = i > 0, i == 0
        cam.location = loc
        cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = str(W / f"life_{i}.png")
        bpy.ops.render.render(write_still=True)
    for o in (cam, sun):
        bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=str(W / "out" / "life.glb"), export_materials="PLACEHOLDER", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_animations=False)
