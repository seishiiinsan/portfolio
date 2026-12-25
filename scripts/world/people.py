"""Passants : corps et vêtements MakeHuman (CC0), habillés, posés et animés, un atlas chacun.

usage : people.py <dossier de travail> [--look]   ->  <dossier>/out/people.glb
Le dossier contient makehuman/ (packs CC0 décompressés) et mpfb.zip (extension Blender MPFB).
"""
import math, os, sys
from pathlib import Path

WORK = Path(sys.argv[1]).resolve()
os.environ.setdefault("BLENDER_USER_RESOURCES", str(WORK / "blender"))

import bpy  # à charger avant bmesh
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

LOOK = "--look" in sys.argv
ONLY = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
PACK = WORK / "makehuman"
SIZE = 2048
FRAMES = 24

# Chacun : morphologie, tenue (nom, teinte ; un 0 en quatrième retire la couleur d'origine), coiffure, accessoire, allure.
CAST = {
    "veste": dict(body=dict(gender=1.0, age=0.55, muscle=0.55, weight=0.5, height=0.56), skin="young_asian_male",
                  wear=[("male_casualsuit05", (1, 1, 1)), ("shoes03", (1, 1, 1))], hair=("short04", (1, 1, 1)), brows="eyebrow001", pace=1.0),
    "pull": dict(body=dict(gender=0.0, age=0.5, muscle=0.45, weight=0.45, height=0.5), skin="young_asian_female",
                 wear=[("toigo_fisherman_sweater", (2.3, 2.05, 1.7, 0)), ("toigo_wool_pants", (0.55, 0.5, 0.5)), ("toigo_ankle_boots_female", (0.16, 0.1, 0.08))],
                 hair=("toigo_blunt_bob_with_bangs", (0.16, 0.15, 0.17)), brows="eyebrow009", carry="phone", pace=0.86),
    "costume": dict(body=dict(gender=1.0, age=0.68, muscle=0.5, weight=0.56, height=0.55), skin="middleage_asian_male",
                    wear=[("toigo_male_double-breasted_suit", (0.8, 0.8, 0.8)), ("shoes01", (0.35, 0.3, 0.3))], hair=("short02", (0.55, 0.55, 0.6)), brows="eyebrow001", carry="umbrella", cloth=(0.02, 0.022, 0.03), pace=1.04),
    "tailleur": dict(body=dict(gender=0.0, age=0.55, muscle=0.5, weight=0.45, height=0.55), skin="young_asian_female",
                     wear=[("toigo_female_double-breasted_suit", (1.5, 1.25, 1.0)), ("toigo_ankle_boots_female", (0.1, 0.09, 0.1))], hair=("culturalibre_hair_01", (0.9, 0.8, 0.8)), brows="eyebrow009", carry="umbrella", cloth=(0.32, 0.012, 0.015), pace=0.94),
    "ancien": dict(body=dict(gender=1.0, age=0.92, muscle=0.42, weight=0.58, height=0.45), skin="old_asian_male", tone=(0.86, 0.98, 1.08),
                   wear=[("toigo_fisherman_sweater", (0.3, 0.36, 0.5, 0)), ("cortu_cargo_pants", (1, 0.95, 0.85)), ("shoes04", (1, 1, 1)), ("fedora01", (0.6, 0.55, 0.5))],
                   hair=("short02", (1.7, 1.75, 1.9)), brows="eyebrow001", pace=0.78),
}

# Angles d'une marche normale (Winter), en degrés, du contact du talon au suivant.
GAIT = {
    "hip": ([0, 10, 20, 30, 40, 50, 60, 70, 80, 90], [27, 22, 12, 2, -8, -14, -8, 10, 24, 29]),
    "knee": ([0, 7, 15, 27, 38, 48, 58, 66, 73, 82, 91, 96], [5, 12, 18, 12, 6, 10, 32, 56, 62, 46, 16, 5]),
    "ankle": ([0, 6, 16, 30, 44, 52, 58, 64, 72, 82, 92], [0, -5, 3, 8, 10, 4, -12, -18, -9, 0, 1]),
}


def gait(name, p):
    x, y = GAIT[name]
    return math.radians(np.interp((p % 1) * 100, x, y, period=100))


def smooth_gait(name, p):
    """La table est en segments droits : on arrondit ses angles."""
    return sum(w * gait(name, p + d) for d, w in ((-0.04, 0.1), (-0.02, 0.25), (0, 0.3), (0.02, 0.25), (0.04, 0.1)))


rot = lambda axis, a: Matrix.Rotation(a, 3, axis)


def install():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    module = "bl_ext.user_default.mpfb"
    try:
        bpy.ops.preferences.addon_enable(module=module)
        assert module in bpy.context.preferences.addons
    except Exception:
        bpy.ops.extensions.package_install_files(filepath=str(WORK / "mpfb.zip"), repo="user_default", enable_on_install=True)


def find(kind, name):
    return str(next((PACK / kind / name).glob("*.mhclo")))


def active(o, *also):
    bpy.ops.object.select_all(action="DESELECT")
    for x in (o, *also):
        x.select_set(True)
    bpy.context.view_layer.objects.active = o


def pose(rig, world):
    """Pose chaque os d'après la rotation voulue dans le repère du corps, en partant du repos."""
    placed = {}
    for b in rig.data.bones:  # les parents viennent avant leurs enfants
        rest = b.matrix_local
        up = b.parent
        base = placed[up.name] @ up.matrix_local.inverted() @ rest if up else rest.copy()
        if b.name in world:
            turn = world[b.name]
            shift = Vector()
            if isinstance(turn, tuple):
                turn, shift = turn
            base = Matrix.Translation(base.translation + shift) @ (turn @ rest.to_3x3()).to_4x4()
        placed[b.name] = base
        pb = rig.pose.bones[b.name]
        pb.rotation_mode = "QUATERNION"
        local = (placed[up.name] @ up.matrix_local.inverted() @ rest if up else rest).inverted() @ base
        pb.rotation_quaternion = local.to_quaternion()
        pb.location = local.translation


def towards(bone, d):
    return (bone.tail_local - bone.head_local).rotation_difference(Vector(d)).to_matrix()


def gaze(o):
    """Iris ramené à sa taille réelle : l'œil simplifié de MakeHuman le montre presque deux fois trop grand."""
    me = o.data
    lay = me.uv_layers[0].data
    uv = np.empty(len(lay) * 2)
    lay.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    left = np.repeat([p.center.x > 0 for p in me.polygons], [p.loop_total for p in me.polygons])
    for side in (left, ~left):
        mid = (uv[side].min(0) + uv[side].max(0)) / 2
        d = uv[side] - mid
        far = np.linalg.norm(d, axis=1, keepdims=True) / np.linalg.norm(d, axis=1).max()
        uv[side] = mid + d * (1 + 0.55 * (1 - far))
    lay.foreach_set("uv", uv.ravel())


def settle(rig, meshes, carry):
    """Des bras écartés de MakeHuman à une posture debout, qui devient la pose de repos."""
    b = rig.data.bones
    w = {}
    for s, k in (("l", 1), ("r", -1)):
        upper, lower = (0.16 * k, 0.05, -1), (0.05 * k, -0.24, -1)
        if carry == "umbrella" and s == "r":
            upper, lower = (0.16 * k, -0.2, -1), (-0.06 * k, -0.95, 0.75)
        if carry == "phone" and s == "l":
            upper, lower = (0.1 * k, -0.12, -1), (-0.38 * k, -1, 0.42)
        w[f"upperarm_{s}"] = towards(b[f"upperarm_{s}"], upper)
        w[f"lowerarm_{s}"] = w[f"hand_{s}"] = towards(b[f"lowerarm_{s}"], lower)
        # Doigts à demi repliés, autour de l'axe de la paume.
        across = (b[f"pinky_01_{s}"].head_local - b[f"index_01_{s}"].head_local).normalized()
        out = b[f"middle_01_{s}"].tail_local - b[f"middle_01_{s}"].head_local
        palm = Vector((-0.6 * k, 0, -1))
        sign = 1 if across.cross(out).dot(palm) > 0 else -1
        tight = 2.6 if s == "r" and carry == "umbrella" else 1
        for f in ("index", "middle", "ring", "pinky"):
            for i in (1, 2, 3):
                a = math.radians((9, 26, 38)[i - 1] * tight * (1.15 if f == "pinky" else 1))
                w[f"{f}_0{i}_{s}"] = w[f"hand_{s}"] @ Matrix.Rotation(sign * a, 3, across)
        # Les jambes se rapprochent, les pieds restent à plat.
        hip, foot = b[f"thigh_{s}"].head_local, b[f"foot_{s}"].head_local
        w[f"thigh_{s}"] = w[f"calf_{s}"] = (foot - hip).rotation_difference(Vector((0.075 * k - hip.x, foot.y - hip.y, foot.z - hip.z))).to_matrix()
        w[f"foot_{s}"] = w[f"ball_{s}"] = rot("Z", 0)
    pose(rig, w)
    bpy.context.view_layer.update()
    for o in meshes:
        active(o)
        if o.data.shape_keys:
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    active(rig)
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    # Doigts, sourcils : tout suit la main ou la tête.
    for o in meshes:
        for s in "lr":
            hand = o.vertex_groups.get(f"hand_{s}")
            for g in [g for g in o.vertex_groups if g.name.endswith(f"_{s}") and g.name[:3] in ("ind", "mid", "rin", "pin", "thu")]:
                hand = hand or o.vertex_groups.new(name=f"hand_{s}")
                for v in o.data.vertices:
                    for e in v.groups:
                        if e.group == g.index and e.weight > 0:
                            hand.add([v.index], e.weight, "ADD")
                            break
                o.vertex_groups.remove(g)
    bpy.ops.object.mode_set(mode="EDIT")
    for e in list(rig.data.edit_bones):
        if e.name[:3] in ("ind", "mid", "rin", "pin", "thu"):
            rig.data.edit_bones.remove(e)
    bpy.ops.object.mode_set(mode="OBJECT")


def walk(rig, soles, who):
    """Un cycle complet, deux pas. Rend la longueur parcourue, mesurée sur le pied d'appui."""
    size = 0.9 + 0.1 * who["pace"]
    lean = math.radians(3 if who["pace"] < 0.8 else 1.5)
    carry = who.get("carry")
    rig.animation_data_create()
    rig.animation_data.action = bpy.data.actions.new("walk")
    feet, drops = [], []

    def turns(p):
        c, s = math.cos(2 * math.pi * p), math.sin(2 * math.pi * p)
        rad = math.radians
        chest = rot("Z", rad(6) * c * size) @ rot("X", lean) @ rot("Y", rad(0.8) * s)
        w = {
            "pelvis": rot("Z", rad(-6) * c * size) @ rot("Y", rad(-3.2) * s) @ rot("X", lean * 0.4),
            "spine_01": rot("Z", rad(-1.5) * c * size) @ rot("Y", rad(-0.6) * s) @ rot("X", lean * 0.7),
            "spine_02": rot("Z", rad(1.8) * c * size) @ rot("X", lean),
            "spine_03": chest,
            "neck_01": rot("Z", rad(1.5) * c) @ rot("X", lean + rad(14 if carry == "phone" else 3)),
            "head": rot("Z", rad(0.6) * c) @ rot("X", rad(24 if carry == "phone" else 4)),
        }
        for side, k, q in (("l", 1, p), ("r", -1, p + 0.5)):
            c2 = math.cos(2 * math.pi * (q - 0.03))
            held = (carry == "umbrella" and side == "r") or (carry == "phone" and side == "l")
            swing = rad(6 - 21 * c2) * size if not held else rad(-1.2 * c2)
            bend = rad(20 - 15 * math.cos(2 * math.pi * (q - 0.11))) if not held else 0
            w[f"clavicle_{side}"] = chest
            w[f"upperarm_{side}"] = chest @ rot("X", -swing)
            w[f"lowerarm_{side}"] = w[f"upperarm_{side}"] @ rot("X", -bend)
            w[f"hand_{side}"] = w[f"lowerarm_{side}"]
            hip, knee, ankle = (smooth_gait(n, q) * (size if n == "hip" else 1) for n in ("hip", "knee", "ankle"))
            toe_out = rot("Z", rad(5) * k)
            w[f"thigh_{side}"] = toe_out @ rot("X", -hip)
            w[f"calf_{side}"] = toe_out @ rot("X", knee - hip)
            pitch = knee - hip - ankle
            w[f"foot_{side}"] = toe_out @ rot("X", pitch)
            # Au départ du pas, les orteils restent au sol pendant que le talon monte.
            w[f"ball_{side}"] = toe_out @ rot("X", pitch if pitch < 0 else pitch * 0.35)
        return w, 0.024 * s

    # Hauteur du bassin : le point le plus bas des semelles touche toujours le sol.
    for f in range(FRAMES):
        w, side = turns(f / FRAMES)
        w["pelvis"] = (w["pelvis"], Vector((side, 0, 0)))
        pose(rig, w)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        lows = []
        for o in soles:
            e = o.evaluated_get(dg)
            m = e.to_mesh()
            co = np.empty(len(m.vertices) * 3)
            m.vertices.foreach_get("co", co)
            lows.append(co.reshape(-1, 3)[:, 2].min())
            e.to_mesh_clear()
        drops.append(min(lows))
        feet.append(rig.pose.bones["foot_l"].head.y)
    drops = np.array(drops)
    drops = sum(np.roll(drops, k) * w for k, w in ((-1, 0.25), (0, 0.5), (1, 0.25)))
    for f in range(FRAMES + 1):
        w, side = turns(f / FRAMES)
        w["pelvis"] = (w["pelvis"], Vector((side, 0, -drops[f % FRAMES])))
        pose(rig, w)
        for pb in rig.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
            if pb.name == "pelvis":
                pb.keyframe_insert("location", frame=f + 1)
    a, b = round(0.12 * FRAMES), round(0.42 * FRAMES)
    return (feet[b] - feet[a]) / (b - a) * FRAMES


def surface(o, tint):
    """Matière de cuisson : couleur, creux du tissu et découpe, lus dans les textures d'origine."""
    for mat in o.data.materials:
        mat["cloth"] = o["kind"] in ("cloth", "hat")
        mat["nature"] = {"skin": 0.2, "hair": 0.35, "brows": 0.35, "lashes": 0.35, "eyes": 0.7}.get(o["kind"], 0.0)
        mat["face"] = o["kind"] in ("eyes", "brows", "lashes")
        nt = mat.node_tree
        images = {n.name: n.image for n in nt.nodes if n.type == "TEX_IMAGE" and n.image}
        diffuse = images.get("diffuseTexture")
        normal = images.get("normalmapTexture")
        ao = images.get("aomapTexture")
        nt.nodes.clear()
        new = nt.nodes.new
        out, emit = new("ShaderNodeOutputMaterial"), new("ShaderNodeEmission")
        nt.links.new(emit.outputs[0], out.inputs[0])

        def tex(img, raw):
            n = new("ShaderNodeTexImage")
            n.image = img
            if raw:
                img.colorspace_settings.name = "Non-Color"
            return n

        def times(a, b):
            m = new("ShaderNodeMix")
            m.data_type, m.blend_type, m.clamp_result = "RGBA", "MULTIPLY", False
            m.inputs[0].default_value = 1
            nt.links.new(a, m.inputs[6])
            if isinstance(b, tuple):
                m.inputs[7].default_value = (*b, 1)
            else:
                nt.links.new(b, m.inputs[7])
            return m.outputs[2]

        d = tex(diffuse, False)
        c = d.outputs[0]
        if len(tint) == 4:
            grey = new("ShaderNodeRGBToBW")
            nt.links.new(c, grey.inputs[0])
            c = grey.outputs[0]
        c = times(c, tuple(tint[:3]))
        if ao:
            c = times(c, tex(ao, True).outputs[0])
        if normal:
            sep, p = new("ShaderNodeSeparateColor"), new("ShaderNodeMath")
            nt.links.new(tex(normal, True).outputs[0], sep.inputs[0])
            p.operation = "POWER"
            nt.links.new(sep.outputs[2], p.inputs[0])
            p.inputs[1].default_value = 3.5
            c = times(c, p.outputs[0])
        nt.links.new(c, emit.inputs[0])
        a = new("ShaderNodeEmission")
        a.name = "alpha"
        nt.links.new(d.outputs[1], a.inputs[0])
        emit.name = "color"


def flat(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    for n, c in (("color", color), ("alpha", (1, 1, 1))):
        e = nt.nodes.new("ShaderNodeEmission")
        e.name = n
        e.inputs[0].default_value = (*c, 1)
    nt.links.new(nt.nodes["color"].outputs[0], out.inputs[0])
    return m


def thing(name, verts, faces, mat, bone, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.uv_layers.new(name="UVMap")
    o.vertex_groups.new(name=bone).add(range(len(verts)), 1, "REPLACE")
    return o


def tube(a, b, r, n=6):
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y")
    ring = [q @ Vector((r * math.cos(t), r * math.sin(t), 0)) for t in (2 * math.pi * i / n for i in range(n))]
    v = [a + p for p in ring] + [b + p for p in ring]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return v, f + [tuple(range(n))[::-1], tuple(range(n, 2 * n))]


def umbrella(grip, cloth):
    """Parapluie ouvert : huit baleines, toile tendue entre elles et creusée au bord."""
    top = grip + Vector((-0.02, 0.09, 0.68))
    axis = (top - grip).normalized()
    q = axis.to_track_quat("Z", "Y")
    R, H, rings, spans = 0.54, 0.2, 6, 24
    v, f = [top], []
    for i in range(1, rings + 1):
        t = i / rings
        for j in range(spans):
            a = 2 * math.pi * j / spans
            between = 0.5 - 0.5 * math.cos(8 * a)  # 0 sur une baleine, 1 entre deux
            r = R * math.sin(t * 1.32) / math.sin(1.32) * (1 - 0.055 * between * t)
            z = -H * (1 - math.cos(t * 1.32)) / (1 - math.cos(1.32)) + 0.016 * between * t
            v.append(top + q @ Vector((r * math.cos(a), r * math.sin(a), z)))
    f += [(0, 1 + j, 1 + (j + 1) % spans) for j in range(spans)]
    for i in range(rings - 1):
        for j in range(spans):
            a, b = 1 + i * spans + j, 1 + i * spans + (j + 1) % spans
            f.append((a, a + spans, b + spans, b))
    parts = [thing("toile", v, f, flat("toile", cloth), "spine_03")]
    metal = flat("metal", (0.62, 0.62, 0.66))
    parts.append(thing("manche", *tube(grip - axis * 0.1, top + axis * 0.05, 0.0085), metal, "spine_03"))
    parts.append(thing("poignee", *tube(grip - axis * 0.14, grip + axis * 0.05, 0.013), flat("poignee", (0.05, 0.03, 0.02)), "spine_03"))
    for k in range(8):
        a = 2 * math.pi * k / 8
        parts.append(thing("baleine", *tube(top - axis * 0.3, top + q @ Vector((0.3 * math.cos(a), 0.3 * math.sin(a), -0.075)), 0.0025, 3), metal, "spine_03"))
    return parts


def phone(rig):
    b = rig.data.bones["hand_l"]
    d = (b.tail_local - b.head_local).normalized()
    side = d.cross(Vector((0, 0, 1))).normalized()
    up = side.cross(d).normalized()
    c = b.head_local + d * 0.1 + up * 0.017
    corner = lambda x, y, z: c + side * x + d * y + up * z
    v = [corner(x, y, z) for z in (0, 0.009) for y in (-0.075, 0.075) for x in (-0.036, 0.036)]
    f = [(0, 2, 3, 1), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5), (4, 5, 7, 6)]
    shell = thing("coque", v, f, flat("coque", (0.02, 0.02, 0.025)), "hand_l")
    s = [corner(x, y, 0.0102) for y in (-0.07, 0.07) for x in (-0.032, 0.032)]
    return [shell, thing("ecran", s, [(0, 1, 3, 2)], flat("ecran", (0.62, 0.78, 1)), "hand_l")]


def strip(parts, skin, neck):
    """Retire ce que personne ne verra : la peau sous les vêtements, l'intérieur de la bouche, le pantalon sous le pull."""
    hands = {skin.vertex_groups[n].index for n in ("hand_l", "hand_r")}
    kept = {v.index for v in skin.data.vertices if v.co.z > neck - 0.02 or (v.co.z > neck - 0.13 and abs(v.co.x) < 0.1) or any(g.group in hands and g.weight > 0.2 for g in v.groups)}
    tree = BVHTree.FromPolygons([v.co.copy() for v in skin.data.vertices], [list(p.vertices) for p in skin.data.polygons])
    golden = math.pi * (3 - math.sqrt(5))
    rays = [Vector((math.cos(i * golden) * math.sqrt(1 - t * t), math.sin(i * golden) * math.sqrt(1 - t * t), t)) for i, t in ((i, 0.12 + 0.88 * (i + 0.5) / 26) for i in range(26))]

    def buried(p):
        q = p.normal.to_track_quat("Z", "Y")
        c = p.calc_center_median() + p.normal * 0.0015
        return all(tree.ray_cast(c, q @ d, 0.2)[0] for d in rays)

    def cut(o, gone):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[p for p in bm.faces if gone(p)], context="FACES")
        bm.to_mesh(o.data)
        bm.free()

    cut(skin, lambda p: not any(v.index in kept for v in p.verts) or buried(p))
    clothes = [o for o in parts if o["kind"] == "cloth"]
    for hat in [o for o in parts if o["kind"] == "hat"]:
        brim = np.median([v.co.z for v in hat.data.vertices if v.co.y > np.percentile([w.co.y for w in hat.data.vertices], 90)])
        cut(next(o for o in parts if o["kind"] == "hair"), lambda p: p.calc_center_median().z > brim)
    if len(clothes) > 1:
        top, bottom = clothes[:2]
        torso = [v.co.z for v in top.data.vertices if abs(v.co.x) < 0.1]
        hem = min(torso)
        # Le bas du pull s'écarte un peu et passe par-dessus la ceinture.
        for v in top.data.vertices:
            if abs(v.co.x) < 0.24:
                v.co += Vector((v.normal.x, v.normal.y, 0)) * 0.014 * max(0, min(1, (hem + 0.2 - v.co.z) / 0.12))
        cut(bottom, lambda p: min(v.co.z for v in p.verts) > hem + 0.035)


CUTOUTS = {"hair": (0, 0, 0.6, 0.25), "brows": (0.61, 0, 0.17, 0.12), "lashes": (0.61, 0.13, 0.17, 0.12)}


def islands(me, li, uv):
    """Numéro d'îlot de chaque coin de face : deux coins se touchent s'ils partagent sommet et position."""
    _, corner = np.unique(np.column_stack([li, np.round(uv * 1e5).astype(int)]), axis=0, return_inverse=True)
    corner = corner.ravel()
    label = np.arange(corner.max() + 1)
    face = np.repeat(np.arange(len(me.polygons)), [p.loop_total for p in me.polygons])
    while True:
        low = np.full(len(me.polygons), len(label))
        np.minimum.at(low, face, label[corner])
        new = label.copy()
        np.minimum.at(new, corner, low[face])
        if (new == label).all():
            return label[corner]
        label = new


def unwrap(parts, face):
    """Un seul dépliage par personne : le visage y prend plus de place que sa taille réelle."""
    for o in parts:
        me = o.data
        old = me.uv_layers[0]
        old.name = "source"
        new = me.uv_layers.new(name="atlas")
        co = np.empty(len(me.loops) * 2)
        old.data.foreach_get("uv", co)
        new.data.foreach_set("uv", co)
    rects = {**CUTOUTS, "eyes": (0.79, 0, 0.12, 0.12)}
    swatch = 0
    main = []
    for o in parts:
        lay = o.data.uv_layers["atlas"].data
        kind = o["kind"]
        if kind in rects:
            x, y, w, h = rects[kind]
            co = np.empty(len(lay) * 2)
            lay.foreach_get("uv", co)
            co = co.reshape(-1, 2)
            lo, hi = co.min(0), co.max(0)
            lay.foreach_set("uv", ((co - lo) / (hi - lo) * (w - 0.01, h - 0.01) + (x + 0.004, y + 0.004)).ravel())
        elif kind == "flat":
            x, y = 0.93 + 0.035 * (swatch % 2), 0.02 + 0.035 * (swatch // 2)
            swatch += 1
            n = len(lay)
            a = np.arange(n) * 2.4
            lay.foreach_set("uv", np.stack([x + 0.008 * np.cos(a), y + 0.008 * np.sin(a)], 1).ravel())
        else:
            main.append(o)
        o.data.uv_layers.active = o.data.uv_layers["atlas"]
    active(*main)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in main:
        me = o.data
        lay = me.uv_layers["atlas"].data
        co = np.empty(len(lay) * 2)
        lay.foreach_get("uv", co)
        co = co.reshape(-1, 2)
        li = np.empty(len(me.loops), int)
        me.loops.foreach_get("vertex_index", li)
        z = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", z)
        z = z.reshape(-1, 3)[li]
        # L'îlot entier grandit, sinon il se déchire.
        scale = np.where(np.isin(isles := islands(me, li, co), isles[z[:, 2] > face]), 2.1, 1.0) if o["kind"] == "skin" else np.full(len(li), 0.7 if o["kind"] == "shoes" else 1.0)
        lay.foreach_set("uv", (co * scale[:, None]).ravel())
    active(*main)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in main:
        lay = o.data.uv_layers["atlas"].data
        co = np.empty(len(lay) * 2)
        lay.foreach_get("uv", co)
        lay.foreach_set("uv", (co.reshape(-1, 2) * (1, 0.745) + (0, 0.255)).ravel())


def spread(rgb, known):
    """Prolonge les couleurs dans les vides de l'atlas : les images réduites ne mélangent pas de noir aux coutures."""
    if rgb.shape[0] <= 4:
        return np.where(known[..., None], rgb, rgb[known].mean(0) if known.any() else 0)
    w = known.astype(np.float32)[..., None]
    half = lambda a: a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]
    n = half(w)
    small = spread(half(rgb * w) / np.maximum(n, 1), n[..., 0] > 0)
    return np.where(known[..., None], rgb, small.repeat(2, 0).repeat(2, 1))


def bake(o, name):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 4
    s.render.bake.margin = 6
    s.render.bake.use_selected_to_active = False
    px = {}
    for pas in ("color", "alpha"):
        img = bpy.data.images.new(f"{name}-{pas}", SIZE, SIZE, alpha=False, float_buffer=False)
        if pas == "alpha":
            img.colorspace_settings.name = "Non-Color"
        for m in o.data.materials:
            nt = m.node_tree
            n = nt.nodes.get("cible") or nt.nodes.new("ShaderNodeTexImage")
            n.name, n.image = "cible", img
            nt.nodes.active = n
            uv = nt.nodes.get("uv") or nt.nodes.new("ShaderNodeUVMap")
            uv.name, uv.uv_map = "uv", "source"
            for t in nt.nodes:
                if t.type == "TEX_IMAGE" and t.name != "cible":
                    nt.links.new(uv.outputs[0], t.inputs[0])
            out = next(t for t in nt.nodes if t.type == "OUTPUT_MATERIAL")
            nt.links.new(nt.nodes[pas].outputs[0], out.inputs[0])
        active(o)
        bpy.ops.object.bake(type="EMIT")
        a = np.empty(SIZE * SIZE * 4, np.float32)
        img.pixels.foreach_get(a)
        px[pas] = a.reshape(SIZE, SIZE, 4)
    # Occultation, dans les sommets.
    me = o.data
    shade = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = shade
    s.cycles.samples = 48
    world = s.world or bpy.data.worlds.new("w")
    s.world = world
    world.light_settings.distance = 0.6
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    full = px["color"].copy()
    full[..., 3] = px["alpha"][..., 0]
    # Entre les mèches, la couleur des cheveux plutôt que du blanc : les bords découpés restent propres.
    for x, y, w, h in CUTOUTS.values():
        part = full[int(y * SIZE):int((y + h) * SIZE), int(x * SIZE):int((x + w) * SIZE)]
        solid = part[..., 3] > 0.6
        if solid.any():
            part[part[..., 3] < 0.45, :3] = part[solid][:, :3].mean(0)
        if (x, y) == CUTOUTS["brows"][:2]:  # poils fins : épaissis, sinon ils s'évanouissent à deux mètres
            part[..., 3] = np.minimum(part[..., 3] * 1.5, 1)
    full[..., :3] = spread(full[..., :3], px["alpha"][..., 0] + px["color"][..., :3].sum(2) > 0)
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=True)
    img.alpha_mode = "CHANNEL_PACKED"
    img.pixels.foreach_set(full.ravel())
    img.file_format = "PNG"
    img.filepath_raw = str(WORK / f"out/people-{name}.png")
    img.save()
    return img


def person(name, who):
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService

    body = TargetService.get_default_macro_info_dict()
    body.update(proportions=0.65, race=dict(asian=1.0, caucasian=0.0, african=0.0))
    body.update(who["body"])
    h = HumanService.create_human(macro_detail_dict=body)
    rig = HumanService.add_builtin_rig(h, "game_engine")
    add = lambda path, kind: HumanService.add_mhclo_asset(path, h, asset_type=kind, subdiv_levels=0, material_type="MAKESKIN")
    parts = []

    def keep(o, kind, tint):
        o["kind"] = kind
        surface(o, tint)
        parts.append(o)

    for cloth, tint in who["wear"]:
        keep(add(find("clothes", cloth), "Clothes"), "shoes" if "shoes" in cloth or "boots" in cloth else "hat" if "fedora" in cloth else "cloth", tint)
    keep(add(find("hair", who["hair"][0]), "Hair"), "hair", who["hair"][1])
    keep(add(find("eyes", "low-poly"), "Eyes"), "eyes", (1, 1, 1))
    gaze(parts[-1])
    keep(add(find("eyebrows", who["brows"]), "Eyebrows"), "brows", (0.6, 0.55, 0.55))
    keep(add(find("eyelashes", "eyelashes01"), "Eyelashes"), "lashes", (0.5, 0.5, 0.5))
    HumanService.set_character_skin(str(next((PACK / "skins" / who["skin"]).glob("*.mhmat"))), h, skin_type="MAKESKIN")
    keep(h, "skin", who.get("tone", (1, 1, 1)))

    settle(rig, parts, who.get("carry"))
    strip(parts, h, rig.data.bones["neck_01"].head_local.z)
    for o in parts:
        o.parent = None
        active(o)
        bpy.ops.object.shade_smooth()
        print("  ", o["kind"], len(o.data.vertices), "sommets")
    if who.get("carry") == "umbrella":
        b = rig.data.bones["hand_r"]
        extra = umbrella(b.head_local + (b.tail_local - b.head_local).normalized() * 0.085, who["cloth"])
    else:
        extra = phone(rig) if who.get("carry") == "phone" else []
    for o in extra:
        o["kind"] = "flat"
    unwrap(parts + extra, rig.data.bones["neck_01"].head_local.z + 0.02)

    everything = parts + extra
    foot = next(o for o in parts if o["kind"] == "shoes").copy()
    foot.data = foot.data.copy()
    bpy.context.scene.collection.objects.link(foot)
    active(h, *everything)
    bpy.ops.object.join()
    h.name = h.data.name = name
    for other in [o for o in bpy.data.objects if o.type == "MESH" and o not in (h, foot)]:
        other.hide_render = True
    img = bake(h, name)
    # COLOR_0 : rouge, l'occultation ; vert, la matière (0,2 peau, 0,35 poil, 0,5 écran, 0,7 œil, 1 toile de parapluie) ; bleu, 1 sur les vêtements.
    me = h.data
    c = np.empty(len(me.loops) * 4, np.float32)
    me.color_attributes["Color"].data.foreach_get("color", c)
    li = np.empty(len(me.loops), int)
    me.loops.foreach_get("vertex_index", li)
    mats = np.empty(len(me.polygons), int)
    me.polygons.foreach_get("material_index", mats)
    kinds = np.array([{"toile": 1.0, "ecran": 0.5}.get(m.name.split(".")[0], m.get("nature", 0.0)) for m in me.materials])
    # Une valeur par sommet, sinon chaque coin de triangle deviendrait un sommet distinct.
    n = len(me.vertices)
    point = np.zeros((n, 4), np.float32)
    count = np.maximum(np.bincount(li, minlength=n), 1)
    point[:, 0] = np.bincount(li, c.reshape(-1, 4)[:, 0], n) / count
    point[li, 1] = np.repeat(kinds[mats], [p.loop_total for p in me.polygons])
    point[li, 2] = np.repeat(np.array([float(m.get("cloth", False)) for m in me.materials])[mats], [p.loop_total for p in me.polygons])
    face = np.repeat(np.array([bool(m.get("face", False)) for m in me.materials])[mats], [p.loop_total for p in me.polygons])
    point[li[face], 0] = 0.9  # au fond de l'orbite, le calcul rendrait les yeux noirs
    point[:, 3] = 1
    me.color_attributes.remove(me.color_attributes["Color"])
    shade = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    shade.data.foreach_set("color", point.ravel())
    me.color_attributes.active_color = shade

    me.materials.clear()
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    bsdf = nt.nodes["Principled BSDF"]
    nt.links.new(t.outputs[0], bsdf.inputs["Base Color"])
    nt.links.new(t.outputs[1], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.8
    me.materials.append(m)
    me.polygons.foreach_set("material_index", np.zeros(len(me.polygons), int))
    me.uv_layers.remove(me.uv_layers["source"])
    for o in (h, foot):
        o.parent = rig
        o.modifiers.new("rig", "ARMATURE").object = rig
    rig.name = f"{name}-rig"
    stride = walk(rig, [foot], who)
    bpy.data.objects.remove(foot)
    rig["stride"] = round(stride, 4)
    rig.animation_data.action.name = name
    print(name, "taille", round(h.dimensions.z, 2), "sommets", len(me.vertices), "triangles", sum(p.loop_total - 2 for p in me.polygons), "cycle", rig["stride"], "m")
    return rig


def look(rigs):
    s = bpy.context.scene
    for o in bpy.data.objects:
        o.hide_render = False
    for i, r in enumerate(rigs):
        r.location.x = i * 1.15
    s.cycles.samples, s.cycles.use_denoising = 16, True
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.4, 0.42, 0.5, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle = 3, 0.3
    sun.rotation_euler = (0.9, 0.3, 0.5)
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(cam)
    s.camera = cam
    s.view_settings.view_transform = "Standard"
    s.render.resolution_x, s.render.resolution_y = 1500, 640
    mid = (len(rigs) - 1) * 0.575
    def shot(file, at, to, lens, frame):
        s.frame_set(frame)
        cam.data.lens = lens
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        s.render.filepath = str(WORK / f"out/{file}.png")
        bpy.ops.render.render(write_still=True)
    shot("people-face", (mid, -9, 1.3), (mid, 0, 0.98), 55, 5)
    shot("people-dos", (mid + 5, 6.5, 1.5), (mid, 0, 0.98), 52, 11)
    s.render.resolution_x, s.render.resolution_y = 1500, 420
    shot("people-tete", (mid, -7, 1.6), (mid, 0, 1.5), 46, 1)
    for r in rigs:
        r.location.x = 0


(WORK / "out").mkdir(exist_ok=True)
install()
rigs = [person(n, w) for n, w in CAST.items() if not ONLY or n in ONLY]
if LOOK:
    look(rigs)
bpy.ops.object.select_all(action="DESELECT")
for r in rigs:
    r.select_set(True)
    for c in r.children:
        c.select_set(True)
if ONLY:
    sys.exit()
bpy.ops.export_scene.gltf(filepath=str(WORK / "out/people.glb"), use_selection=True, export_extras=True, export_yup=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_influence_nb=4, export_def_bones=False, export_image_format="AUTO")
