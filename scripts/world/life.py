"""Le chat de la rue (scan Poly Haven, CC0). Les passants sont dans people.py.

Usage : python life.py <dossier de travail> <public/world>
Produit life.glb.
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

cat.data.materials.clear()
cat.data.materials.append(bpy.data.materials.new("cat"))
cat.data.name = "cat"
for o in list(bpy.data.objects):
    if o is not cat:
        bpy.data.objects.remove(o)
cat.data.calc_loop_triangles()
print(len(cat.data.loop_triangles), tuple(round(v, 2) for v in cat.dimensions))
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
    cam.location = (0.5, -0.9, 0.45)
    cam.rotation_euler = (Vector((0, 0, 0.14)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = str(W / "life.png")
    bpy.ops.render.render(write_still=True)
    for o in (cam, sun):
        bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=str(W / "out" / "life.glb"), export_materials="PLACEHOLDER", export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_animations=False)
