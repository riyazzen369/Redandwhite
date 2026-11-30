"""
build_mayla.py  -  rebuilds, rigs, animates and exports mayla.glb from scratch.

Usage:  blender -b --python build_mayla.py -- [--out DIR] [--stage N]
Needs:  Blender 4.2 LTS, and the CC0 "Human Base Meshes" bundle v1.2.0 from blender.org
        (https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.2.0.zip)
        unzipped so that HBM_BLEND below points at human_base_meshes_bundle.blend.
Coordinates: Blender Z-up, character faces -Y (glTF export turns this into +Y up, facing +Z).
"""
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion, Euler
from mathutils.kdtree import KDTree

ARGV = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
def arg(name, default):
    return ARGV[ARGV.index(name)+1] if name in ARGV else default
OUT = arg('--out', '/workspace/outputs/mayla')
STAGE = int(arg('--stage', '99'))
HBM_BLEND = arg('--hbm', '/workspace/tools/hbm/human_base_meshes_bundle.blend')
TEX = os.path.join(OUT, 'textures'); os.makedirs(TEX, exist_ok=True)
random.seed(7); np.random.seed(7)
P = 'mixamorig:'
S = 1.70 / 1.6426           # base mesh is 1.643 m; Mayla is 1.70 m barefoot
FPS = 30

def log(*a): print('[mayla]', *a, flush=True)

# ------------------------------------------------------------------ helpers
def sel_only(objs, active=None):
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
    for o in bpy.context.view_layer.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]

def verts_np(me):
    a = np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)

def set_verts(me, co):
    me.vertices.foreach_set('co', np.asarray(co, dtype=np.float64).ravel()); me.update()

def new_obj(name, me):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def mesh_from(name, verts, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces]); me.validate(); me.update(); return me

def dup(o, name):
    n = o.copy(); n.data = o.data.copy(); n.name = name; n.data.name = name
    bpy.context.scene.collection.objects.link(n); return n

def delete_verts(o, mask):
    """delete vertices where mask is True"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(mask)[0]], context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()

def apply_mods(o):
    sel_only([o])
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t*t*(3-2*t)

def weights_np(o, names):
    """vertex x group weight matrix for the given group names"""
    idx = {g.name: i for i, g in enumerate(o.vertex_groups)}
    W = np.zeros((len(o.data.vertices), len(names)))
    col = {idx[n]: j for j, n in enumerate(names) if n in idx}
    for v in o.data.vertices:
        for g in v.groups:
            j = col.get(g.group)
            if j is not None: W[v.index, j] = g.weight
    return W

def set_weights(o, names, W, clear=True):
    if clear:
        for g in list(o.vertex_groups): o.vertex_groups.remove(g)
    groups = [o.vertex_groups.get(n) or o.vertex_groups.new(name=n) for n in names]
    for j, g in enumerate(groups):
        nz = np.nonzero(W[:, j] > 1e-4)[0]
        for i in nz: g.add([int(i)], float(W[i, j]), 'REPLACE')

def normalize_limit(W, k=4):
    """keep k largest influences per row and normalize"""
    W = W.copy()
    if W.shape[1] > k:
        idx = np.argsort(-W, axis=1)[:, k:]
        np.put_along_axis(W, idx, 0.0, axis=1)
    s = W.sum(1, keepdims=True); s[s == 0] = 1; return W / s

# ------------------------------------------------------------------ 1. base body
def load_base():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(HBM_BLEND) as (src, dst):
        dst.objects = ['GEO-body_female_realistic', 'GEO-body_female_realistic.eye.L', 'GEO-body_female_realistic.eye.R']
    body, eL, eR = dst.objects
    for o in dst.objects: bpy.context.scene.collection.objects.link(o)
    sel_only([body]); mr = body.modifiers[0]; mr.levels = 1
    bpy.ops.object.modifier_apply(modifier=mr.name)
    eyes = []
    for e in (eL, eR):
        mw = e.matrix_world.copy(); e.parent = None; e.matrix_world = mw
        e.location -= body.location * 1  # body sits at x=-1.34 in the bundle
        eyes.append(e)
    body.location = (0, 0, 0)
    for o in [body] + eyes:
        o.data = o.data.copy()
        sel_only([o]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        co = verts_np(o.data); co *= S; set_verts(o.data, co)
    # body structure: a slimmer, more defined waist (hourglass) and a slightly narrower ribcage, arms left alone
    co = verts_np(body.data); zb = co[:, 2] / S; ax = np.abs(co[:, 0])
    torso = smoothstep(0.215, 0.165, ax)                       # 1 on the trunk, 0 on the arms
    waist = np.exp(-((zb - 1.07) / 0.085) ** 2)                # peak at the natural waist
    ribs = np.exp(-((zb - 1.20) / 0.07) ** 2) * 0.35
    hips = np.exp(-((zb - 0.90) / 0.07) ** 2) * 0.35
    k = 1 - 0.085 * waist * torso - 0.03 * ribs * torso
    co[:, 0] *= k; co[:, 1] = 0.010 + (co[:, 1] - 0.010) * (1 - 0.05 * waist * torso)
    set_verts(body.data, co)
    body.name = body.data.name = 'Src'
    eyes[0].name = 'EyeL'; eyes[1].name = 'EyeR'
    return body, eyes

# joints in base-mesh units (left side, +X); right side mirrored
J = {
 'Hips': ((0, 0.005, 0.905), (0, 0.008, 0.98)),
 'Spine': ((0, 0.008, 0.98), (0, 0.012, 1.07)),
 'Spine1': ((0, 0.012, 1.07), (0, 0.015, 1.17)),
 'Spine2': ((0, 0.015, 1.17), (0, 0.012, 1.34)),
 'Neck': ((0, 0.005, 1.365), (0, -0.01, 1.445)),
 'Head': ((0, -0.01, 1.445), (0, -0.01, 1.62)),
 'HeadTop_End': ((0, -0.01, 1.62), (0, -0.01, 1.68)),
 'LeftShoulder': ((0.025, 0.0, 1.335), (0.165, 0.012, 1.318)),
 'LeftArm': ((0.165, 0.012, 1.318), (0.237, 0.025, 1.064)),
 'LeftForeArm': ((0.237, 0.025, 1.064), (0.348, -0.028, 0.858)),
 'LeftHand': ((0.348, -0.028, 0.858), (0.372, -0.072, 0.783)),
 'LeftUpLeg': ((0.085, 0.0, 0.845), (0.095, -0.008, 0.465)),
 'LeftLeg': ((0.095, -0.008, 0.465), (0.12, 0.03, 0.075)),
 'LeftFoot': ((0.12, 0.03, 0.075), (0.15, -0.085, 0.02)),
 'LeftToeBase': ((0.15, -0.085, 0.02), (0.163, -0.15, 0.015)),
 'LeftToe_End': ((0.163, -0.15, 0.015), (0.168, -0.18, 0.015)),
}
def hx(z): return 0.35 + (0.855 - z) * 0.355
FING = {  # (y, z) side-view points: base, 2, 3, tip
 'Thumb': [(-0.055, 0.835), (-0.095, 0.815), (-0.128, 0.80), (-0.16, 0.788)],
 'Index': [(-0.098, 0.788), (-0.118, 0.755), (-0.132, 0.735), (-0.145, 0.718)],
 'Middle': [(-0.078, 0.778), (-0.098, 0.742), (-0.11, 0.72), (-0.12, 0.70)],
 'Ring': [(-0.058, 0.776), (-0.075, 0.742), (-0.087, 0.72), (-0.096, 0.702)],
 'Pinky': [(-0.040, 0.778), (-0.053, 0.75), (-0.062, 0.733), (-0.07, 0.716)],
}
for f, pts in FING.items():
    xs = [0.338]*4 if f == 'Thumb' else [hx(z) - 0.004 for _, z in pts]
    P3 = [(x, y, z) for x, (y, z) in zip(xs, pts)]
    end = tuple(np.array(P3[3]) + (np.array(P3[3]) - np.array(P3[2])) * 0.6)
    for i in range(4):
        J['LeftHand%s%d' % (f, i+1)] = (P3[i], P3[i+1] if i < 3 else end)
PARENT = {'Hips': None, 'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck',
          'HeadTop_End': 'Head', 'LeftShoulder': 'Spine2', 'LeftArm': 'LeftShoulder', 'LeftForeArm': 'LeftArm',
          'LeftHand': 'LeftForeArm', 'LeftUpLeg': 'Hips', 'LeftLeg': 'LeftUpLeg', 'LeftFoot': 'LeftLeg',
          'LeftToeBase': 'LeftFoot', 'LeftToe_End': 'LeftToeBase'}
for f in FING:
    for i in range(4):
        PARENT['LeftHand%s%d' % (f, i+1)] = 'LeftHand' if i == 0 else 'LeftHand%s%d' % (f, i)
NONDEFORM = {'HeadTop_End', 'LeftToe_End', 'RightToe_End'} | {'%sHand%s4' % (s, f) for s in ('Left', 'Right') for f in FING}
for k in list(J):
    if k.startswith('Left'):
        r = 'Right' + k[4:]; (h, t) = J[k]
        J[r] = ((-h[0], h[1], h[2]), (-t[0], t[1], t[2]))
        p = PARENT[k]; PARENT[r] = ('Right' + p[4:]) if p.startswith('Left') else p
ORDER = list(PARENT.keys())

def build_armature():
    arm = bpy.data.armatures.new('Armature'); rig = new_obj('Armature', arm)
    rig.name = 'Mayla_Rig'
    sel_only([rig]); bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for n in ORDER:
        h, t = J[n]
        b = eb.new(P + n); b.head = Vector(h) * S; b.tail = Vector(t) * S
        b.use_deform = n not in NONDEFORM
    for n in ORDER:
        b = eb[P + n]
        if PARENT[n]:
            b.parent = eb[P + PARENT[n]]
            b.use_connect = (b.parent.tail - b.head).length < 1e-5
    # consistent rolls: point local Z forward-ish (-Y) for limbs, back for spine
    for b in eb:
        b.align_roll(Vector((0, -1, 0)) if abs(b.vector.normalized().y) < 0.9 else Vector((0, 0, 1)))
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig

def pb_rot_arm(pb, q_arm):
    """set a pose-bone rotation from a rotation expressed in armature axes (relative to rest)"""
    M = pb.bone.matrix_local.to_quaternion()
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = M.inverted() @ q_arm @ M

def pb_loc_arm(pb, v):
    pb.location = pb.bone.matrix_local.to_3x3().inverted() @ Vector(v)

def heel_pose(rig, src, eyes):
    """bend feet into 9 cm pumps and lift the body; bake it into the rest pose"""
    co = verts_np(src.data)
    A = Vector(J['LeftFoot'][0]) * S; B = Vector(J['LeftFoot'][1]) * S
    foot = co[(co[:, 0] > 0.05) & (co[:, 2] < 0.03) & (co[:, 1] > 0.0)]
    Hh = Vector(foot[np.argmin(foot[:, 2] - 0.3 * foot[:, 1])])      # heel bottom/back point
    best = None
    for a in np.linspace(0, 45, 451):
        R = Matrix.Rotation(math.radians(a), 3, 'X')
        bz = (A + R @ (B - A)).z; hz = (A + R @ (Hh - A)).z
        L = 0.012 - bz
        err = abs(hz + L - 0.095)
        if best is None or err < best[0]: best = (err, a, L)
    _, ang, L = best
    log('heel pose angle %.1f deg, lift %.3f m' % (ang, L))
    pb = rig.pose.bones
    pb_loc_arm(pb[P + 'Hips'], (0, 0, L))
    for s in ('Left', 'Right'):
        pb_rot_arm(pb[P + s + 'Foot'], Quaternion((1, 0, 0), math.radians(ang)))
        pb_rot_arm(pb[P + s + 'ToeBase'], Quaternion((1, 0, 0), math.radians(-ang * 0.92)))
    bpy.context.view_layer.update()
    for o in [src]:
        sel_only([o]); m = o.modifiers.get('Armature')
        bpy.ops.object.modifier_apply(modifier=m.name)
    for e in eyes:
        e.data.transform(Matrix.Translation((0, 0, L)))
    sel_only([rig]); bpy.ops.object.mode_set(mode='POSE')
    bpy.ops.pose.select_all(action='SELECT'); bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    m = src.modifiers.new('Armature', 'ARMATURE'); m.object = rig
    return L

def stage1():
    src, eyes = load_base()
    co = verts_np(src.data)
    a = src.data.attributes.new('flat', 'FLOAT_VECTOR', 'POINT'); a.data.foreach_set('vector', co.ravel())
    a = src.data.attributes.new('sid', 'INT', 'POINT'); a.data.foreach_set('value', np.arange(len(co)))
    rig = build_armature()
    sel_only([src, rig], rig)
    log('heat weighting', len(src.data.vertices), 'verts')
    src.scale = rig.scale = (10, 10, 10)      # bone heat is unreliable at metre scale
    bpy.context.view_layer.update()
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    src.parent = None; src.matrix_world = Matrix.Identity(4); rig.scale = (1, 1, 1)
    bpy.context.view_layer.update()
    log('groups', len(src.vertex_groups))
    L = heel_pose(rig, src, eyes)
    global RIG; RIG = rig
    return src, eyes, rig, L

# ------------------------------------------------------------------ 2. garments from the body
RIG = None
def bpos(name, tail=False):
    b = RIG.data.bones[P + name]; return np.array(b.tail_local if tail else b.head_local)

def zf(zb, L):   # base-mesh height (above the ankles) -> final height
    return zb * S + L

def attr_np(o, name, comps=3):
    a = o.data.attributes[name]; n = len(a.data)
    if comps == 1:
        v = np.zeros(n, dtype=np.int64 if a.data_type == 'INT' else np.float64); a.data.foreach_get('value', v); return v
    v = np.zeros(n*3); a.data.foreach_get('vector', v); return v.reshape(-1, 3)

def group_sums(o):
    names = [g.name for g in o.vertex_groups]
    W = weights_np(o, names)
    def s(pred): return W[:, [i for i, n in enumerate(names) if pred(n[len(P):])]].sum(1)
    return dict(
        head=s(lambda n: n in ('Head', 'Neck')),
        hand=s(lambda n: 'Hand' in n),
        arm=s(lambda n: any(k in n for k in ('Arm', 'Hand', 'Shoulder'))),
        leg=s(lambda n: any(k in n for k in ('UpLeg', 'Leg', 'Foot', 'Toe'))),
        foot=s(lambda n: any(k in n for k in ('Foot', 'Toe'))),
        W=W, names=names)

def convex_hull_2d(pts):
    pts = sorted(set(map(tuple, np.round(pts, 6))))
    if len(pts) < 3: return np.array(pts)
    def cross(o, a, b): return (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return np.array(lo[:-1] + up[:-1])

def ring_from_hull(h, n, c):
    """sample a closed convex polygon at n angles around centre c"""
    out = []
    for k in range(n):
        a = 2*math.pi*k/n; d = np.array([math.sin(a), -math.cos(a)])   # k=0 -> front (-Y)
        best = None
        for i in range(len(h)):
            p0, p1 = h[i], h[(i+1) % len(h)]
            e = p1 - p0; M = np.array([[d[0], -e[0]], [d[1], -e[1]]])
            if abs(np.linalg.det(M)) < 1e-12: continue
            t, u = np.linalg.solve(M, p0 - c)
            if t > 0 and -1e-6 <= u <= 1+1e-6 and (best is None or t > best): best = t
        out.append(c + d*(best or 0.01))
    return np.array(out)

def loft(rings, cap=True):
    """rings: list of (n,3) arrays -> verts, quads (+fan caps)"""
    n = len(rings[0]); V = np.concatenate(rings); F = []
    for r in range(len(rings)-1):
        for k in range(n):
            a, b = r*n + k, r*n + (k+1) % n
            F.append((a, b, b+n, a+n))
    if cap:
        c0 = len(V); c1 = c0 + 1
        V = np.vstack([V, rings[0].mean(0), rings[-1].mean(0)])
        last = (len(rings)-1)*n
        for k in range(n):
            F.append((c0, (k+1) % n, k)); F.append((c1, last+k, last+(k+1) % n))
    return V, F

def largest_component(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    seen = set(); comps = []
    for v in bm.verts:
        if v.index in seen: continue
        stack = [v]; comp = []; seen.add(v.index)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.link_edges:
                w = e.other_vert(x)
                if w.index not in seen: seen.add(w.index); stack.append(w)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    rm = [v for c in comps[1:] for v in c]
    if rm: bmesh.ops.delete(bm, geom=rm, context='VERTS')
    bm.to_mesh(o.data); bm.free()

def decimate_to(o, tris, keep=None):
    """keep: optional bool mask of verts the collapse must not touch (e.g. a seam shared with another mesh)"""
    cur = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if cur > tris:
        m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = tris / cur; m.use_collapse_triangulate = True
        if keep is not None:
            g = o.vertex_groups.new(name='_keep'); g.add([int(i) for i in np.nonzero(~keep)[0]], 1.0, 'REPLACE')
            m.vertex_group = '_keep'; m.vertex_group_factor = 1.0
        apply_mods(o)
        if keep is not None: o.vertex_groups.remove(o.vertex_groups['_keep'])
    m = o.modifiers.new('tri', 'TRIANGULATE'); m.keep_custom_normals = True; apply_mods(o)

def transfer_weights(src, dst, mode='POLYINTERP_NEAREST'):
    sel_only([dst])
    for g in list(dst.vertex_groups): dst.vertex_groups.remove(g)
    m = dst.modifiers.new('dt', 'DATA_TRANSFER'); m.object = src
    m.use_vert_data = True; m.data_types_verts = {'VGROUP_WEIGHTS'}; m.vert_mapping = mode
    m.layers_vgroup_select_src = 'ALL'; m.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.datalayout_transfer(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)

def neckline_z(co, L):
    """crew neckline height as a function of angle around the neck (front low, back high)"""
    c = np.array([0, 0.0, 0]); th = np.arctan2(co[:, 0], -(co[:, 1] - 0.0))
    zfront, zback = zf(1.368, L), zf(1.408, L)
    return zfront + (zback - zfront) * (1 - np.cos(th)) / 2

def wrist_cut(co, side, back=0.012):
    """signed distance along the forearm axis past the wrist (positive = towards the hand)"""
    sx = 1 if side == 'Left' else -1
    e = np.array(J['LeftForeArm'][0]) * S; w = np.array(J['LeftForeArm'][1]) * S
    e[0] *= sx; w[0] *= sx
    return (co - w) @ ((w - e) / np.linalg.norm(w - e)) + back

def make_dress(src, L):
    gs = group_sums(src); co = verts_np(src.data)
    HEM = zf(0.45, L)
    # (1) body copy pushed out 4 mm
    off = dup(src, 'DressOff'); off.modifiers.clear()
    m = off.modifiers.new('d', 'DISPLACE'); m.strength = 0.0045; m.mid_level = 0; m.direction = 'NORMAL'
    apply_mods(off)
    # (2) skirt / torso filler from per-slice convex hulls (bridges legs, cleavage, small of back)
    keep = (gs['arm'] < 0.25) & (gs['head'] < 0.5)
    E = np.array([e.vertices[:] for e in src.data.edges]); E = E[keep[E[:, 0]] & keep[E[:, 1]]]
    z0, z1 = co[E[:, 0], 2], co[E[:, 1], 2]
    rings = []
    zs = np.linspace(HEM - 0.03, zf(1.235, L), 46)
    for z in zs:
        m = (np.minimum(z0, z1) <= z) & (np.maximum(z0, z1) > z)
        t = ((z - z0[m]) / (z1[m] - z0[m]))[:, None]
        band = co[E[m, 0]] * (1 - t) + co[E[m, 1]] * t
        h = convex_hull_2d(band[:, :2]); c = band[:, :2].mean(0)
        r = ring_from_hull(h, 72, c)
        r = c + (r - c) * 1.0 + (r - c) / np.linalg.norm(r - c, axis=1)[:, None] * 0.006
        rings.append(np.column_stack([r, np.full(len(r), z)]))
    V, F = loft(rings)
    fill = new_obj('DressFill', mesh_from('DressFill', V, F))
    # (3) union by voxel remesh
    sel_only([off, fill], off); bpy.ops.object.join()
    m = off.modifiers.new('rm', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.0055; apply_mods(off)
    m = off.modifiers.new('sm', 'SMOOTH'); m.factor = 0.6; m.iterations = 4; apply_mods(off)
    d = off; d.name = d.data.name = 'Dress'
    # (4) cut openings using the nearest body vertex
    dc = verts_np(d.data)
    kd = KDTree(len(co))
    for i, p in enumerate(co): kd.insert(p, i)
    kd.balance()
    near = np.array([kd.find(p)[1] for p in dc])
    cut = dc[:, 2] < HEM
    cut |= (dc[:, 2] > neckline_z(dc, L)) & (np.abs(dc[:, 0]) < 0.16)
    cut |= gs['head'][near] > 0.6
    for side in ('Left', 'Right'):
        sx = 1 if side == 'Left' else -1
        cut |= (wrist_cut(dc, side) > 0) & (dc[:, 0] * sx > 0.2)
    delete_verts(d, cut); largest_component(d)
    decimate_to(d, 11000)
    smooth_openings(d)
    add_collar(d, L)
    return d

def add_collar(o, L):
    """rolled knit crew-neck collar: two extruded rings along the neck opening hide the cut edge"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
    zlim = zf(1.30, L)
    ring = [e for e in bm.edges if e.is_boundary and all(v.co.z > zlim and abs(v.co.x) < 0.18 for v in e.verts)]
    if not ring: bm.free(); log('collar: no neck loop found'); return
    vs = {v for e in ring for v in e.verts}
    c = np.mean([[v.co.x, v.co.y] for v in vs], 0)
    # push the rim out a hair so the skin below can never poke through
    for v in vs:
        dx, dy = v.co.x - c[0], v.co.y - c[1]; n = math.hypot(dx, dy) or 1
        v.co.x += dx / n * 0.0025; v.co.y += dy / n * 0.0025
    for up, inward in ((0.0085, 0.0010), (0.0075, -0.0045)):
        r = bmesh.ops.extrude_edge_only(bm, edges=ring)
        nv = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in nv:
            dx, dy = v.co.x - c[0], v.co.y - c[1]; n = math.hypot(dx, dy) or 1
            v.co.x += dx / n * inward; v.co.y += dy / n * inward; v.co.z += up
        ring = [g for g in r['geom'] if isinstance(g, bmesh.types.BMEdge) and g.is_boundary]
    bm.to_mesh(o.data); bm.free(); o.data.update()
    log('collar added')

def smooth_openings(o, iters=12, lam=0.5):
    """relax the stair-stepped neckline / cuff / hem loops along the boundary only"""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    bnd = [v for v in bm.verts if v.is_boundary]
    nb = {v.index: [e.other_vert(v).index for e in v.link_edges if e.is_boundary] for v in bnd}
    P = np.array([v.co[:] for v in bm.verts])
    for _ in range(iters):
        Q = P.copy()
        for i, ns in nb.items():
            if len(ns) == 2: Q[i] = P[i] * (1 - lam) + lam * 0.5 * (P[ns[0]] + P[ns[1]])
        P = Q
    for v in bm.verts: v.co = P[v.index]
    bm.to_mesh(o.data); bm.free()

def toe_box(c, shrink=1.0, zb=0.003):
    """reshape the toes into a smooth pointed pump toe box (in place)"""
    c = c.copy()
    for sx in (1, -1):
        B = bpos(('Left' if sx > 0 else 'Right') + 'ToeBase'); T = bpos(('Left' if sx > 0 else 'Right') + 'Toe_End')
        ys = B[1] + 0.035; yt_old = T[1] - 0.012; yt = T[1] - 0.055
        m = (c[:, 0] * sx > 0) & (c[:, 1] < ys) & (c[:, 2] < 0.075)
        y = c[m, 1]; k = (yt - ys) / (yt_old - ys)
        yn = ys + (y - ys) * k
        t = np.clip((ys - yn) / (ys - yt), 0, 1)
        cx = B[0] + (T[0] - B[0]) * 0.75 * t - sx * 0.004
        w = (0.046 * (1 - t) ** 0.75 + 0.003) * shrink
        h = (0.040 * (1 - t) ** 0.9 + 0.008) * shrink
        x0 = c[m, 0] - (B[0] + (T[0] - B[0]) * 0.4)
        zc = c[m, 2] - zb
        phi = np.arctan2(np.maximum(zc, 0) / 0.04, x0 / 0.045)
        nx = cx + w * np.cos(phi); nz = zb + h * np.sin(phi) * (zc > 0.004)
        bl = smoothstep(0.0, 0.25, t)
        c[m, 0] = c[m, 0] * (1 - bl) + nx * bl
        c[m, 2] = c[m, 2] * (1 - bl) + nz * bl
        c[m, 1] = yn
    return c

def make_stockings(src, L):
    gs = group_sums(src); co = verts_np(src.data)
    st = dup(src, 'Stockings'); st.modifiers.clear()
    delete_verts(st, ~((gs['leg'] > 0.5) & (co[:, 2] < zf(0.45, L) + 0.07)))
    c = verts_np(st.data)
    for sx in (1, -1):
        B = bpos(('Left' if sx > 0 else 'Right') + 'ToeBase'); T = bpos(('Left' if sx > 0 else 'Right') + 'Toe_End')
        ys = B[1] + 0.03
        m = (c[:, 0] * sx > 0) & (c[:, 1] < ys) & (c[:, 2] < 0.07)
        t = np.clip((ys - c[m, 1]) / (ys - T[1] + 0.01), 0, 1)
        cx = B[0] + (T[0] - B[0]) * 0.6
        c[m, 0] = cx + (c[m, 0] - cx) * (1 - 0.42 * t)
        c[m, 2] = 0.006 + (c[m, 2] - 0.006) * (1 - 0.30 * t)
    c[:, 2] = np.maximum(c[:, 2], 0.0045)
    set_verts(st.data, c)
    decimate_to(st, 7000)
    return st

def make_body_parts(src, eyes, L):
    gs = group_sums(src); co = verts_np(src.data)
    HC = zf(1.378, L)
    head = dup(src, 'Head'); head.modifiers.clear()
    delete_verts(head, co[:, 2] < HC)
    body = dup(src, 'Body'); body.modifiers.clear()
    keep = np.zeros(len(co), bool)
    for side in ('Left', 'Right'):
        sx = 1 if side == 'Left' else -1
        keep |= (wrist_cut(co, side, back=0.05) > 0) & (co[:, 0] * sx > 0.2) & (co[:, 2] > 0.6)
    keep |= (co[:, 2] >= neckline_z(co, L) - 0.035) & (co[:, 2] < HC) & (np.abs(co[:, 0]) < 0.16) & (gs['arm'] < 0.5)
    # also keep the head's first vertex row so the faces straddling HC stay in the body: the body's top edge
    # then IS the head's bottom edge (no gap at the neck seam)
    ed = np.zeros(len(src.data.edges) * 2, np.int64); src.data.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2)
    neck = keep & (co[:, 2] > HC - 0.03)
    for a_, b_ in ((0, 1), (1, 0)):
        m = neck[ed[:, a_]] & (co[ed[:, b_], 2] >= HC); keep[ed[m, b_]] = True
    delete_verts(body, ~keep)
    return head, body

def make_shoes(stock):
    """procedural pointed-toe pumps built around the (posed) stocking feet, plus 9 cm stilettos"""
    co = verts_np(stock.data)
    objs = []
    for sx in (1, -1):
        B = bpos(('Left' if sx > 0 else 'Right') + 'ToeBase'); T = bpos(('Left' if sx > 0 else 'Right') + 'Toe_End')
        ft = co[(co[:, 0] * sx > 0) & (co[:, 2] < 0.16)]
        yback = ft[ft[:, 2] < 0.13][:, 1].max() + 0.004
        ytip = T[1] - 0.035; yfoot = ft[:, 1].min()
        N, M = 26, 22
        ys = np.linspace(yback, ytip, N)
        rows = []; secs = []
        for i, y in enumerate(ys):
            sl = ft[np.abs(ft[:, 1] - y) < 0.006]
            if y > yfoot + 0.008 and len(sl) > 3:
                zs_ = sl[:, 2].min() - 0.0025
                sl2 = sl[sl[:, 2] < zs_ + 0.055]
                cx = (sl2[:, 0].max() + sl2[:, 0].min()) / 2; w = (sl2[:, 0].max() - sl2[:, 0].min()) / 2 + 0.0032
                top = sl2[:, 2].max() + 0.003
                secs.append([y, cx, zs_, w, top])
            else:
                secs.append(None)
        # fill the toe extension with a taper to a point
        last = max(i for i, sc in enumerate(secs) if sc is not None)
        y0, cx0, z0, w0, t0 = secs[last]
        for i in range(last + 1, N):
            t = (ys[i] - y0) / (ytip - y0)
            secs[i] = [ys[i], cx0 + (B[0] + sx * 0.012 - cx0) * t * 0.5 - sx * 0.004 * t, 0.003, w0 * (1 - t) ** 0.85 + 0.0025, 0.003 + (t0 - 0.003) * (1 - t) ** 0.9 + 0.004 * (1 - t)]
        # smooth the section parameters
        A = np.array(secs)
        for _ in range(3):
            A[1:-1, 1:] = (A[:-2, 1:] + 2 * A[1:-1, 1:] + A[2:, 1:]) / 4
        A[:, 2] = np.maximum(A[:, 2], 0.003)
        for i in range(N):
            y, cx, zs_, w, top = A[i]
            u = (y - yback) / (ytip - yback)                      # 0 heel .. 1 tip
            hh = max((top - zs_) / 2, 0.004)
            zc = zs_ + hh
            # opening half-angle from the top: heel counter high, throat open, toe box closed
            ub = (B[1] + 0.022 - yback) / (ytip - yback)
            th0 = math.radians(np.interp(u, [0, 0.12, 0.30, ub - 0.09, ub, 1.0], [40, 62, 105, 98, 0, 0]))
            ring = []
            for j in range(M):
                th = th0 + (2*math.pi - 2*th0) * j / (M - 1)
                x = cx + w * math.sin(th) * sx
                z = zc - hh * math.cos(th) * -1
                z = zc + hh * math.cos(th)
                z = max(z, zs_)
                ring.append((x, y, z))
            rows.append(ring)
        V = []; F = []
        for i in range(N):
            V.extend(rows[i])
        for i in range(N - 1):
            for j in range(M - 1):
                a = i * M + j; F.append((a, a + 1, a + M + 1, a + M))
        # close the heel back with a fan
        c0 = len(V); V.append(tuple(np.mean(rows[0], 0)))
        for j in range(M - 1): F.append((c0, j + 1, j))
        o = new_obj('shoe', mesh_from('shoe', np.array(V), F))
        m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.0018; m.offset = 1
        apply_mods(o)
        # stiletto
        hv = A[(A[:, 0] > yback - 0.045)]
        hb = np.array([hv[:, 1].mean(), yback - 0.022, A[0:4, 2].mean()])
        rings = []
        for k, tt in enumerate(np.linspace(0, 1, 9)):
            zc = (hb[2] + 0.002) * (1 - tt)
            rx = 0.015 * (1 - tt) + 0.0045 * tt; ry = 0.018 * (1 - tt) + 0.005 * tt
            yc = hb[1] + 0.008 * tt - 0.004 * math.sin(tt * math.pi)
            ang = np.linspace(0, 2*math.pi, 16, endpoint=False)
            rings.append(np.column_stack([hb[0] + rx*np.sin(ang), yc - ry*np.cos(ang), np.full(16, zc)]))
        V2, F2 = loft(rings)
        hl = new_obj('heel', mesh_from('heel', V2, F2))
        for ob in (o, hl):
            g = ob.vertex_groups.new(name=P + ('LeftFoot' if sx > 0 else 'RightFoot'))
            g.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
        objs += [o, hl]
    sel_only(objs, objs[0]); bpy.ops.object.join(); sh = bpy.context.object
    sh.name = sh.data.name = 'Shoes'
    m = sh.modifiers.new('tri', 'TRIANGULATE'); apply_mods(sh)
    return sh

def _project_boundary(src_obj, dst_obj, zlo, zhi):
    """move dst's boundary verts in [zlo, zhi] onto the nearest point of src's boundary polyline"""
    bs = bmesh.new(); bs.from_mesh(src_obj.data)
    segs = np.array([[e.verts[0].co[:], e.verts[1].co[:]] for e in bs.edges
                     if e.is_boundary and zlo < e.verts[0].co.z < zhi]); bs.free()
    A, D = segs[:, 0], segs[:, 1] - segs[:, 0]; dd = np.maximum((D * D).sum(1), 1e-12)
    bd = bmesh.new(); bd.from_mesh(dst_obj.data)
    for v in bd.verts:
        if not v.is_boundary or not (zlo < v.co.z < zhi): continue
        p = np.array(v.co[:]); t = np.clip(((p - A) * D).sum(1) / dd, 0, 1); q = A + D * t[:, None]
        d2 = ((q - p) ** 2).sum(1); k = np.argmin(d2)
        if d2[k] < 0.01 ** 2: v.co = q[k]
    bd.to_mesh(dst_obj.data); bd.free()

def stitch_neck(head, body):
    """head and body are decimated separately; weld their shared neck edge back together"""
    _project_boundary(head, body, 1.40, 1.52)
    _project_boundary(body, head, 1.40, 1.52)

def make_head_body_final(head, body, eyes):
    # head: protect the face, decimate the scalp/neck (hidden under hat and hair)
    co = verts_np(head.data)
    face = (co[:, 1] < -0.06) & (co[:, 2] > 1.47) & (co[:, 2] < 1.66) & (np.abs(co[:, 0]) < 0.07)
    g = head.vertex_groups.new(name='_dec'); g.add([int(i) for i in np.nonzero(~face)[0]], 1.0, 'REPLACE')
    g.add([int(i) for i in np.nonzero(face)[0]], 0.02, 'REPLACE')
    g.add([int(i) for i in np.nonzero(co[:, 2] < 1.50)[0]], 0.0, 'REPLACE')   # keep the neck seam intact (matches Body)
    m = head.modifiers.new('dec', 'DECIMATE'); m.ratio = 17000 / sum(len(p.vertices) - 2 for p in head.data.polygons); m.vertex_group = '_dec'; m.vertex_group_factor = 1.0
    m.use_collapse_triangulate = True
    apply_mods(head); head.vertex_groups.remove(head.vertex_groups['_dec'])
    decimate_to(body, 5200, keep=verts_np(body.data)[:, 2] > 1.40)
    stitch_neck(head, body)
    # eyes become part of the head mesh (wet cornea via the skin material's ORM)
    for e in eyes:
        e.data.attributes.new('sid', 'INT', 'POINT')
        a = e.data.attributes['sid']; a.data.foreach_set('value', np.full(len(e.data.vertices), -1))
        g = e.vertex_groups.new(name=P + 'Head'); g.add(list(range(len(e.data.vertices))), 1.0, 'REPLACE')
    nh = len(head.data.vertices)
    sel_only([head] + eyes, head); bpy.ops.object.join()
    decimate_to(head, 10**9)
    return head, body

def seam_normals(src, objs):
    """copy the body's smooth normals onto the split skin meshes so the cuts are invisible"""
    sn = np.zeros(len(src.data.vertices)*3); src.data.vertices.foreach_get('normal', sn); sn = sn.reshape(-1, 3)
    sc = verts_np(src.data)
    kd = KDTree(len(sc))
    for i, p in enumerate(sc): kd.insert(p, i)
    kd.balance()
    for o in objs:
        me = o.data; c = verts_np(me)
        vn = np.zeros(len(c)*3); me.vertices.foreach_get('normal', vn); vn = vn.reshape(-1, 3)
        sid = attr_np(o, 'sid', 1) if 'sid' in me.attributes else np.full(len(c), -1)
        out = np.zeros_like(vn)
        bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        bnd = np.array([v.is_boundary for v in bm.verts]); bm.free()
        for i, p in enumerate(c):
            if sid[i] == -1 or not bnd[i]: continue
            _, j, d = kd.find(p)
            if d < 0.004: out[i] = sn[j]
        me.normals_split_custom_set_from_vertices([tuple(n) for n in out])

# ------------------------------------------------------------------ 3. hat, hair, props
HAT = {}
def head_metrics(head):
    co = verts_np(head.data); co = co[co[:, 2] > 1.5]
    top = co[:, 2].max()
    zc = top - 0.072
    band = co[np.abs(co[:, 2] - zc) < 0.012]
    cx, cy = 0.0, (band[:, 1].min() + band[:, 1].max()) / 2
    return dict(top=top, zc=zc, cy=cy, rx=np.abs(band[:, 0]).max(), ry=(band[:, 1].max() - band[:, 1].min()) / 2)

def lathe(profile, seg, sx=1.0, sy=1.0):
    """profile: list of (r, z); r=0 points become poles"""
    V = []; F = []; idx = []
    for (r, z) in profile:
        if r < 1e-6:
            idx.append([len(V)] * seg); V.append((0, 0, z))
        else:
            row = []
            for k in range(seg):
                a = 2*math.pi*k/seg
                row.append(len(V)); V.append((r*math.sin(a)*sx, -r*math.cos(a)*sy, z))
            idx.append(row)
    for i in range(len(idx)-1):
        a, b = idx[i], idx[i+1]
        for k in range(seg):
            q = [a[k], a[(k+1) % seg], b[(k+1) % seg], b[k]]
            q = [x for j, x in enumerate(q) if x not in q[:j]]
            if len(q) >= 3: F.append(tuple(q))
    return np.array(V, float), F

def make_hat(head):
    _c = verts_np(head.data); log("head top verts", _c[np.argsort(-_c[:,2])[:6]].round(3).tolist()); hm = head_metrics(head); HAT.update(hm)
    sx = (hm['rx'] + 0.006) / 0.085; sy = (hm['ry'] + 0.006) / 0.085
    # profile (r, z): inner crown pole -> inner wall -> brim underside -> rolled edge -> brim top -> crown -> top pole
    prof = [(0, 0.092), (0.04, 0.091), (0.07, 0.088), (0.080, 0.075), (0.082, 0.04), (0.084, 0.008), (0.086, -0.002),
            (0.10, -0.004), (0.13, -0.007), (0.165, -0.010), (0.192, -0.012), (0.203, -0.010), (0.207, -0.006),
            (0.205, -0.002), (0.195, 0.000), (0.165, 0.002), (0.13, 0.004), (0.104, 0.006), (0.093, 0.008),
            (0.091, 0.03), (0.0895, 0.06), (0.088, 0.088), (0.085, 0.097), (0.078, 0.101), (0.05, 0.1035), (0, 0.104)]
    V, F = lathe(prof, 72, sx, sy)
    hat = new_obj('Hat', mesh_from('Hat', V, F))
    part = hat.data.attributes.new('part', 'INT', 'FACE'); part.data.foreach_set('value', np.zeros(len(F), int))
    # ribbon band
    rb = [(0.0925, 0.009), (0.0935, 0.009), (0.0925, 0.036), (0.0915, 0.036)]
    rv, rf = lathe([(r + 0.0015, z) for r, z in [(0.0912, 0.0085), (0.0905, 0.037)]], 72, sx, sy)
    rib = []
    for k in range(72):
        a = 2*math.pi*k/72
        def pr(z):
            r = np.interp(z, [0.008, 0.03, 0.06], [0.093, 0.091, 0.0895]) + 0.0022
            return (r*math.sin(a)*sx, -r*math.cos(a)*sy, z)
        rib.append([pr(0.0085), pr(0.037)])
    # bow at back-left (character's left = +X, back = +Y)
    ba = math.radians(145)                    # angle from front, towards +X
    bdir = np.array([math.sin(ba)*sx, -math.cos(ba)*sy, 0]); bdir /= np.linalg.norm(bdir)
    rr = 0.0935 + 0.003
    bc = np.array([math.sin(ba)*rr*sx, -math.cos(ba)*rr*sy, 0.023])
    tng = np.cross([0, 0, 1], bdir); tng /= np.linalg.norm(tng)
    bow = []
    def loop(sign):
        pts = []
        for t in np.linspace(0, 2*math.pi, 20, endpoint=False):
            u = 0.024 * (1 - math.cos(t)) * sign; v = 0.011 * math.sin(t)
            out = 0.006 * math.sin(t*0.5) ** 2
            p = bc + tng * u + np.array([0, 0, v]) + bdir * (out + 0.002)
            pts.append(p)
        return np.array(pts)
    def strip(path, w, nrm_fn):
        rows = []
        for i, p in enumerate(path):
            n = nrm_fn(i)
            rows.append([p - n * w / 2, p + n * w / 2])
        return rows
    allV = list(V); allF = list(F); partv = [0] * len(F)
    def add_strip(rows, closed, thick=0.0015, pid=1):
        base = len(allV); n = len(rows)
        for (a, b) in rows: allV.extend([a, b])
        rng = range(n) if closed else range(n - 1)
        for i in rng:
            j = (i + 1) % n
            allF.append((base + 2*i, base + 2*j, base + 2*j + 1, base + 2*i + 1)); partv.append(pid)
    add_strip(rib, True)
    for sgn in (1, -1):
        L0 = loop(sgn)
        rows = [[p - bdir * 0.0 + np.array([0, 0, -0.0]) - bdir*0.0, p] for p in L0]
        # give the loop a ribbon width along the bow axis (bdir)
        rows = [[p - bdir * 0.004, p + bdir * 0.004] for p in L0]
        rows = [[r[0] + np.array([0, 0, 0]), r[1]] for r in rows]
        # loops are flat ribbons: width along z instead, path in tng/bdir plane
        rows = []
        for t in np.linspace(0, 2*math.pi, 24):
            u = 0.026 * (1 - math.cos(t)) * sgn; v = 0.010 * math.sin(t)
            p = bc + tng * u + bdir * (0.004 + v)
            rows.append([p + np.array([0, 0, -0.012]), p + np.array([0, 0, 0.012])])
        add_strip(rows, False)
    # knot
    kn = []
    for t in np.linspace(0, 2*math.pi, 13):
        p = bc + tng * 0.006 * math.sin(t) + bdir * (0.004 + 0.006 * (1 + math.cos(t)) * 0.5)
        kn.append([p + np.array([0, 0, -0.011]), p + np.array([0, 0, 0.011])])
    add_strip(kn, False)
    # two tails: run down over the brim and droop off its edge
    for sgn, ln in ((1, 0.15), (-1, 0.13)):
        rows = []
        for t in np.linspace(0, 1, 14):
            off = sgn * 0.010 + sgn * 0.02 * t
            r = 0.098 + t * ln * 0.85
            a2 = ba + off * 2.2
            dr = np.array([math.sin(a2)*sx, -math.cos(a2)*sy, 0])
            zt = 0.016 - 0.012 * min(t*3, 1)
            rr2 = np.interp(r, [0.09, 0.19, 0.2], [0, 0, 0])
            edge = max(0, r - 0.198)
            p = dr * min(r, 0.2) + np.array([0, 0, zt - edge * 2.0 + 0.004])
            w = 0.020 * (1 - 0.25 * t)
            tn = np.cross([0, 0, 1], dr); tn /= np.linalg.norm(tn)
            rows.append([p - tn * w / 2, p + tn * w / 2])
        add_strip(rows, False)
    me = mesh_from('Hat', np.array(allV), allF)
    hat.data = me
    a = me.attributes.new('part', 'INT', 'FACE')
    a.data.foreach_set('value', np.array(partv[:len(me.polygons)], dtype=np.int64) if len(partv) >= len(me.polygons) else np.zeros(len(me.polygons), int))
    # place on the head with a slight backward tilt
    M = Matrix.Translation((0, hm['cy'] + 0.004, hm['zc'] - 0.004)) @ Matrix.Rotation(math.radians(-4), 4, 'X')
    me.transform(M)
    g = hat.vertex_groups.new(name=P + 'Head'); g.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    m = hat.modifiers.new('tri', 'TRIANGULATE'); apply_mods(hat)
    return hat

def polar_envelope(objs, cy, zmin, zmax, nz=110, na=90):
    """max radius of the clothed torso+head per (height, angle) bin around the vertical axis through (0, cy);
    then 'hung' from the top so hair falls straight from the back of the head onto the back"""
    pts = np.vstack([verts_np(o.data) for o in objs])
    pts = pts[~((np.abs(pts[:, 0]) > 0.165) & (pts[:, 2] < 1.47))]          # ignore the arms
    zs = np.linspace(zmin, zmax, nz); R = np.zeros((nz, na))
    ang = np.arctan2(pts[:, 0], -(pts[:, 1] - cy)) % (2*math.pi)
    rad = np.hypot(pts[:, 0], pts[:, 1] - cy)
    zi = np.clip(((pts[:, 2] - zmin) / (zmax - zmin) * (nz - 1)).round().astype(int), 0, nz - 1)
    ai = (ang / (2*math.pi) * na).astype(int) % na
    np.maximum.at(R, (zi, ai), rad)
    for _ in range(4):
        R = np.maximum(R, np.maximum(np.roll(R, 1, 1), np.roll(R, -1, 1)) * 0.99)
    for i in range(1, nz - 1):
        R[i] = np.maximum(R[i], np.minimum(R[i-1], R[i+1]))
    dz = zs[1] - zs[0]
    for i in range(nz - 2, -1, -1):            # hang from above
        R[i] = np.maximum(R[i], R[i+1] - 0.18 * dz)
    return zs, R

def env_r(zs, R, z, a):
    na = R.shape[1]; zi = np.interp(z, zs, np.arange(len(zs)))
    a = (a % (2*math.pi)) / (2*math.pi) * na
    i0 = int(np.floor(zi)); i1 = min(i0 + 1, len(zs) - 1); fz = zi - i0
    a0 = int(np.floor(a)) % na; a1 = (a0 + 1) % na; fa = a - np.floor(a)
    r0 = R[i0, a0] * (1 - fa) + R[i0, a1] * fa; r1 = R[i1, a0] * (1 - fa) + R[i1, a1] * fa
    return r0 * (1 - fz) + r1 * fz

def make_hair(head, dress, body, hat):
    hm = HAT; cy = hm['cy']
    zs, R = polar_envelope([head, dress, body], cy, 0.90, hm['top'] + 0.02)
    hat_z = hm['zc'] - 0.004
    V = []; F = []; UV = []
    rng = np.random.default_rng(5)
    BACK = math.pi
    layers = [(0.004, 26, 1.02), (0.012, 24, 0.99), (0.021, 22, 0.96), (0.030, 16, 1.00)]   # long hair, down to mid-back
    for li, (off0, n, zend0) in enumerate(layers):
        span = math.radians(118 if li < 3 else 100)          # half-angle covered around the back
        for k in range(n):
            f = (k + 0.5) / n
            a0 = BACK + (f * 2 - 1) * span + rng.uniform(-0.04, 0.04)
            side = a0 - BACK
            a1 = BACK + side * 0.42                         # sides sweep behind the shoulders
            zend = zend0 + 0.07 * (abs(side) / span) ** 2 + rng.uniform(-0.025, 0.025)
            ph = rng.uniform(0, 2*math.pi); ph2 = rng.uniform(0, 2*math.pi)
            nseg = 22
            zroot = hat_z + 0.012 - 0.004 * li
            rows = []
            for i in range(nseg + 1):
                t = i / nseg
                z = zroot + (zend - zroot) * (t ** 0.95)
                sw = smoothstep(hat_z - 0.09, hat_z - 0.24, z)
                a = a0 + (a1 - a0) * sw
                amp = smoothstep(0.12, 0.55, t)
                r = env_r(zs, R, z, a) + off0 + 0.004 + 0.006 * amp + 0.012 * amp * (0.5 + 0.5 * math.sin(ph + t * 12.5))
                at = a + 0.030 * amp * math.sin(ph2 + t * 9.0) / max(r, 0.06)          # loose waves
                p = np.array([r * math.sin(at), cy - r * math.cos(at), z])
                slot = r * (2 * span / n)
                w = max(slot * (1.9 if li < 3 else 1.5), 0.03) * (1 - 0.45 * t ** 2)
                tn = np.array([math.cos(at), math.sin(at), 0.0])
                rows.append((p, tn, w, t))
            base = len(V)
            u0 = rng.uniform(0.0, 0.62); u1 = u0 + 0.24
            for (p, tn, w, t) in rows:
                V.append(p - tn * w / 2); V.append(p + tn * w / 2)
                UV.append((u0, 1 - t)); UV.append((u1, 1 - t))
            for i in range(nseg):
                q = base + 2 * i
                F.append((q, q + 2, q + 3, q + 1))
    # side strands framing the face from under the brim, sweeping back behind the ears
    for sgn in (1, -1):
        for j in range(6):
            # front locks: start beside the temple, sweep forward over the shoulder and fall onto the chest
            a0 = sgn * math.radians(66 + j * 7); a1 = sgn * math.radians(34 + j * 6)
            zend = 1.06 - j * 0.035; nseg = 22; ph = rng.uniform(0, 6.28)
            rows = []
            for i in range(nseg + 1):
                t = i / nseg; z = hat_z + 0.01 + (zend - hat_z - 0.01) * t
                a = a0 + (a1 - a0) * smoothstep(0.20, 0.75, t)
                r = env_r(zs, R, z, a) + 0.008 + 0.004 * j + 0.008 * math.sin(ph + t * 11) * t
                a = a + 0.05 * math.sin(ph + t * 8.5) * t * t
                p = np.array([r * math.sin(a), cy - r * math.cos(a), z])
                tn = np.array([math.cos(a), math.sin(a), 0.0]); w = 0.040 * (1 - 0.35 * t)
                rows.append((p, tn, w, t))
            base = len(V); u0 = rng.uniform(0, 0.62)
            for (p, tn, w, t) in rows:
                V.append(p - tn * w / 2); V.append(p + tn * w / 2); UV.append((u0, 1 - t)); UV.append((u0 + 0.2, 1 - t))
            for i in range(nseg):
                q = base + 2 * i; F.append((q, q + 2, q + 3, q + 1))
    # scalp cap: the head surface above the hairline, pushed out 3 mm, opaque hair
    co = verts_np(head.data)
    th = np.arctan2(co[:, 0], -(co[:, 1] - cy)); ab = np.abs(th)
    hl = np.interp(ab, [0, 0.6, 1.25, 1.75, math.pi], [1.712, 1.70, 1.635, 1.60, 1.555])
    capv = co[:, 2] > hl
    sid = attr_np(head, 'sid', 1)
    bm = bmesh.new(); bm.from_mesh(head.data); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    cap_faces = [f for f in bm.faces if all(capv[v.index] and sid[v.index] != -1 for v in f.verts)]
    vmap = {}
    for f in cap_faces:
        idx = []
        for v in f.verts:
            if v.index not in vmap:
                vmap[v.index] = len(V)
                V.append(np.array(v.co) + np.array(v.normal) * 0.003)
                ang = math.atan2(v.co.x, -(v.co.y - cy))
                UV.append((0.88 + 0.10 * (ang / math.pi + 1) / 2, 0.05 + 0.9 * np.clip((v.co.z - 1.5) / 0.26, 0, 1)))
            idx.append(vmap[v.index])
        F.append(tuple(idx))
    bm.free()
    hme = mesh_from('Hair', np.array(V), F)
    hair = new_obj('Hair', hme)
    uvl = hme.uv_layers.new(name='UVMap')
    for poly in hme.polygons:
        for li in poly.loop_indices:
            uvl.data[li].uv = UV[hme.loops[li].vertex_index]
    m = hair.modifiers.new('tri', 'TRIANGULATE'); apply_mods(hair)
    return hair

def rounded_box(sx, sy, sz, r, seg=3):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(scale=True)
    m = o.modifiers.new('b', 'BEVEL'); m.width = r; m.segments = seg; m.limit_method = 'NONE'
    apply_mods(o); return o

def make_props(rig):
    # folder: closed, cream fabric cover, with fabric swatches peeking out; in the hand's local frame later
    f = rounded_box(0.014, 0.235, 0.315, 0.004)
    parts = [f]
    cols = 5
    for i in range(cols):
        s = rounded_box(0.004, 0.06, 0.012, 0.0012, 1)
        s.location = (0.0, 0.065 - i * 0.032 + 0.0, 0.1575 + 0.003)
        s.location = (0, 0.1175 + 0.006, 0.10 - i * 0.045)
        s.scale = (1, 0.3, 1); apply_scale = True
        sel_only([s]); bpy.ops.object.transform_apply(location=True, scale=True)
        parts.append(s)
    for i, p in enumerate(parts):
        pa = p.data.attributes.new('part', 'INT', 'FACE'); pa.data.foreach_set('value', np.full(len(p.data.polygons), 10 + i))
    sel_only(parts, f); bpy.ops.object.join(); folder = bpy.context.object; folder.name = folder.data.name = 'Folder'
    # tablet: graphite body + separate screen surface (material TabletScreen)
    t = rounded_box(0.0075, 0.172, 0.246, 0.0035)
    pa = t.data.attributes.new('part', 'INT', 'FACE'); pa.data.foreach_set('value', np.full(len(t.data.polygons), 20))
    bpy.ops.mesh.primitive_plane_add(size=1)
    sc = bpy.context.object; sc.scale = (0.229, 0.157, 1); sc.rotation_euler = (0, math.radians(-90), 0)
    sc.location = (-0.0038, 0, 0)
    sel_only([sc]); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    m = sc.modifiers.new('s', 'SUBSURF'); m.subdivision_type = 'SIMPLE'; m.levels = 1; apply_mods(sc)
    pa = sc.data.attributes.new('part', 'INT', 'FACE'); pa.data.foreach_set('value', np.full(len(sc.data.polygons), 30))
    sel_only([t, sc], t); bpy.ops.object.join(); tab = bpy.context.object; tab.name = tab.data.name = 'Tablet'
    for o in (folder, tab):
        m = o.modifiers.new('tri', 'TRIANGULATE'); apply_mods(o)
    # place: stack held in the left hand, plane parallel to the palm (palm faces -X), hanging along the thigh
    hb = rig.data.bones[P + 'LeftHand']
    Mh = rig.matrix_world @ hb.matrix_local
    palm = Vector(J['LeftHandMiddle1'][0]) * S * 0.5 + Vector(J['LeftHand'][0]) * S * 0.5
    folder.data.transform(Matrix.Translation(palm + Vector((-0.020, -0.015, -0.115))) @ Matrix.Rotation(math.radians(-12), 4, 'Y'))
    tab.data.transform(Matrix.Translation(palm + Vector((-0.032, -0.012, -0.095))) @ Matrix.Rotation(math.radians(-12), 4, 'Y'))
    for o in (folder, tab):
        mw = o.matrix_world.copy()
        o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = P + 'LeftHand'
        o.matrix_world = mw
    return folder, tab

# ------------------------------------------------------------------ 4. extra bones, weights, morphs
def fpt(x, y, z, L): return np.array([x * S, y * S, z * S + L])

def add_secondary_bones(rig, L):
    cy = HAT['cy']
    sel_only([rig]); bpy.ops.object.mode_set(mode='EDIT'); eb = rig.data.edit_bones
    hz = [1.525, 1.40, 1.27, 1.14]
    prev = eb[P + 'Spine2']
    for i in range(3):
        b = eb.new(P + 'Hair%d' % (i + 1))
        b.head = Vector((0, cy + 0.105, hz[i])); b.tail = Vector((0, cy + 0.11, hz[i + 1]))
        b.parent = prev; b.use_connect = i > 0; prev = b
        b.align_roll(Vector((0, -1, 0)))
    hips = eb[P + 'Hips']
    z0, z1, z2 = zf(0.80, L), zf(0.63, L), zf(0.45, L)
    b1 = eb.new(P + 'Skirt1'); b1.head = Vector((0, -0.02, z0)); b1.tail = Vector((0, -0.02, z1)); b1.parent = hips
    b2 = eb.new(P + 'Skirt2'); b2.head = b1.tail; b2.tail = Vector((0, -0.02, z2)); b2.parent = b1; b2.use_connect = True
    for b in (b1, b2): b.align_roll(Vector((0, -1, 0)))
    bpy.ops.object.mode_set(mode='OBJECT')

def finalize_weights(o, W, names):
    W = normalize_limit(W, 4)
    W[W < 0.01] = 0; W = normalize_limit(W, 4)
    set_weights(o, names, W)

def weight_all(src, rig, L, dress, stock, shoes, head, body, hair, hat):
    for o in (dress, stock, head, body):
        transfer_weights(src, o)
    names = [b.name for b in rig.data.bones if b.use_deform]
    # head: eyes rigid to the head bone
    W = weights_np(head, names); sid = attr_np(head, 'sid', 1)
    W[sid == -1] = 0; W[sid == -1, names.index(P + 'Head')] = 1
    finalize_weights(head, W, names)
    for o in (stock, body):
        finalize_weights(o, weights_np(o, names), names)
    # dress: pencil skirt blends hips, both thighs and the skirt chain
    W = weights_np(dress, names); c = verts_np(dress.data)
    zc, zh = zf(0.80, L), zf(0.45, L)
    sk = c[:, 2] < zc + 0.03
    t = np.clip((zc - c[:, 2]) / (zc - zh), 0, 1)
    blend = smoothstep(zc + 0.03, zc - 0.03, c[:, 2])
    wL = smoothstep(-0.035, 0.035, c[:, 0])
    legs = 0.30 + 0.50 * t; skirt = 0.10 + 0.15 * t; hips = 1 - legs - skirt
    Wn = np.zeros_like(W)
    Wn[:, names.index(P + 'LeftUpLeg')] = legs * wL
    Wn[:, names.index(P + 'RightUpLeg')] = legs * (1 - wL)
    Wn[:, names.index(P + 'Skirt1')] = skirt * (1 - t)
    Wn[:, names.index(P + 'Skirt2')] = skirt * t
    Wn[:, names.index(P + 'Hips')] = hips
    W = np.where(sk[:, None], W * (1 - blend[:, None]) + Wn * blend[:, None], W)
    finalize_weights(dress, W, names)
    # shoes: foot, toe box follows the toes
    c = verts_np(shoes.data); W = np.zeros((len(c), len(names)))
    for sx, sd in ((1, 'Left'), (-1, 'Right')):
        m = c[:, 0] * sx > 0
        B = bpos(sd + 'ToeBase')
        tt = smoothstep(B[1] + 0.012, B[1] - 0.012, c[:, 1])
        W[m, names.index(P + sd + 'Foot')] = 1 - tt[m]
        W[m, names.index(P + sd + 'ToeBase')] = tt[m]
    finalize_weights(shoes, W, names)
    # hair: head above the nape, then Spine2 + the hair chain down the back
    c = verts_np(hair.data); W = np.zeros((len(c), len(names)))
    wh = smoothstep(1.47, 1.585, c[:, 2])
    rest = 1 - wh
    hz = np.array([1.525, 1.40, 1.27, 1.14]); mids = (hz[:-1] + hz[1:]) / 2
    W[:, names.index(P + 'Head')] = wh
    W[:, names.index(P + 'Spine2')] = rest * 0.35
    for i in range(3):
        d = np.abs(c[:, 2] - mids[i]); wi = np.clip(1 - d / 0.13, 0, 1)
        W[:, names.index(P + 'Hair%d' % (i + 1))] = rest * 0.65 * wi
    W[:, names.index(P + 'Hair1')] += rest * 0.65 * (W[:, [names.index(P + 'Hair%d' % (i + 1)) for i in range(3)]].sum(1) == 0)
    finalize_weights(hair, W, names)
    for o in (dress, stock, shoes, head, body, hair, hat):
        for m in list(o.modifiers): o.modifiers.remove(m)
        m = o.modifiers.new('Armature', 'ARMATURE'); m.object = rig
        o.parent = rig

MOUTH = {}
def make_morphs(head, L):
    me = head.data; co = verts_np(me); sid = attr_np(head, 'sid', 1); skin = sid != -1
    head.shape_key_add(name='Basis', from_mix=False)
    keys = {}
    E = [fpt(sx * 0.0329, -0.1216, 1.5344, L) for sx in (1, -1)]
    # blink: rotate the upper lid down over the eyeball, lift the lower lid a little
    d = np.zeros_like(co)
    for e in E:
        v = co - e; r = np.linalg.norm(v, axis=1)
        elev = np.degrees(np.arctan2(v[:, 2], -v[:, 1])); azi = np.degrees(np.arctan2(np.abs(v[:, 0]), -v[:, 1]))
        near = skin & (r < 0.0205) & (r > 0.0095) & (v[:, 1] < 0.004) & (azi < 75)
        wu = near * (elev > -6) * np.clip((52 - elev) / 22, 0, 1) * np.clip((0.0205 - r) / 0.004, 0, 1)
        wl = near * (elev <= -6) * np.clip((elev + 42) / 22, 0, 1) * np.clip((0.0205 - r) / 0.004, 0, 1)
        for w, ang in ((wu, 36.0), (wl, -10.0)):
            idx = np.nonzero(w > 0)[0]
            for i in idx:
                R = Matrix.Rotation(math.radians(ang * w[i]), 3, 'X')
                d[i] += np.array(R @ Vector(v[i])) - v[i]
    keys['blink'] = d
    # mouth landmarks
    # lip crease: per-column most recessed point of the front lip surface
    # the mouth line = the sharp edge loop where the lips meet (a height window used before found the wrong feature, about 2 cm too low, which also put the jaw hinge in the wrong place)
    bm_ = bmesh.new(); bm_.from_mesh(head.data); bm_.edges.ensure_lookup_table(); mpts = []
    for e_ in bm_.edges:
        if len(e_.link_faces) != 2: continue
        mid_ = (e_.verts[0].co + e_.verts[1].co) / 2
        if abs(mid_.x) < 0.032 and 1.555 < mid_.z < 1.575 and mid_.y < -0.13 and math.degrees(e_.calc_face_angle(0.0)) > 35: mpts.append((mid_.x, mid_.z))
    bm_.free(); mpts = np.array(mpts); cf_ = np.polyfit(mpts[:, 0], mpts[:, 1], 2)
    xs = np.linspace(-0.026, 0.026, 27); zcr = np.polyval(cf_, xs)
    log('mouth line fit', np.round(cf_, 4).tolist(), 'centre z', round(float(zcr[13]), 4), 'from', len(mpts), 'edges')
    MOUTH["xs"] = xs; MOUTH["zc"] = zcr; log("lip crease", np.round(zcr, 4).tolist())
    zm_x = np.interp(co[:, 0], xs, zcr)
    hinge = fpt(0, -0.005, 1.505, L)
    v = co - hinge
    zm = float(zcr[len(zcr) // 2])
    lip = (np.abs(co[:, 0]) < 0.0245) & (co[:, 1] < -0.105)
    corner = smoothstep(0.034, 0.022, np.abs(co[:, 0]))
    soft = smoothstep(zm + 0.004, zm - 0.03, co[:, 2]) * (1 - corner) + (co[:, 2] < zm_x + 0.0016) * corner
    lowface = skin * np.where(lip, (co[:, 2] < zm_x + 0.0016).astype(float), soft)
    wz = smoothstep(zm - 0.11, zm - 0.04, co[:, 2])
    wx = smoothstep(0.075, 0.03, np.abs(co[:, 0]))
    wy = smoothstep(-0.005, -0.075, co[:, 1])
    w = lowface * wz * wx * wy
    d = np.zeros_like(co)
    for i in np.nonzero(w > 0)[0]:
        R = Matrix.Rotation(math.radians(4.5 * w[i]), 3, 'X')
        d[i] = np.array(R @ Vector(v[i])) - v[i]
    up = skin & (co[:, 1] < -0.1) & (co[:, 2] > zm_x + 0.0008) & (co[:, 2] < zm_x + 0.012) & (np.abs(co[:, 0]) < 0.022)
    d[up, 2] += 0.0012 * np.clip(1 - (co[up, 2] - zm_x[up]) / 0.012, 0, 1)
    keys['mouthOpen'] = d
    # smile: corners up/out/back, cheeks up
    d = np.zeros_like(co)
    for sx in (1, -1):
        c0 = fpt(sx * 0.0245, -0.128, 1.4530, L)
        g = np.exp(-np.sum((co - c0) ** 2, 1) / (2 * 0.011 ** 2)) * skin
        d += g[:, None] * np.array([sx * 0.0035, 0.0028, 0.0042])
        c1 = fpt(sx * 0.036, -0.122, 1.478, L)
        g = np.exp(-np.sum((co - c1) ** 2, 1) / (2 * 0.016 ** 2)) * skin
        d += g[:, None] * np.array([0, -0.0008, 0.0022])
    keys['smile'] = d
    # browUp
    d = np.zeros_like(co)
    for sx in (1, -1):
        c0 = fpt(sx * 0.034, -0.128, 1.565, L)
        g = np.exp(-np.sum((co - c0) ** 2 * np.array([0.6, 1, 1.3]), 1) / (2 * 0.016 ** 2)) * skin
        d += g[:, None] * np.array([0, 0, 0.0055])
    keys['browUp'] = d
    # ---- resting face: relaxed lids (not startled), a gentle closed smile, a slimmer jaw and chin
    ZB = 0.34; ZS = 0.42                                   # share of blink / smile baked into the rest pose
    rest = ZB * keys['blink'] + ZS * keys['smile']
    zeye = E[0][2]
    slim = smoothstep(zeye - 0.004, zm - 0.040, co[:, 2]) * smoothstep(zm - 0.105, zm - 0.060, co[:, 2]) * skin
    rest[:, 0] += -co[:, 0] * 0.085 * slim
    rest[:, 1] += (co[:, 1] + 0.12) * 0.0 * slim
    keys['blink'] = keys['blink'] * (1 - ZB); keys['smile'] = keys['smile'] * (1 - ZS)
    co = co + rest
    set_verts(me, co)
    me.shape_keys.key_blocks['Basis'].data.foreach_set('co', co.ravel())
    for name in ('blink', 'smile', 'mouthOpen', 'browUp'):
        k = head.shape_key_add(name=name, from_mix=False)
        k.data.foreach_set('co', (co + keys[name]).ravel())
    return list(keys)

# ------------------------------------------------------------------ 5. UVs, procedural textures, materials
def srgb2lin(c): c = np.asarray(c, float); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin2srgb(c): c = np.clip(np.asarray(c, float), 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) for i in (0, 2, 4)]) / 255.0

def unwrap(objs, margin=0.004):
    sel_only(objs, objs[0]); bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')

def cyl_uv(o, L):
    """wrap the head once around the vertical axis: u = angle (0.5 = straight ahead), v = height. The crown (under the hat) gets its own small planar patch."""
    me = o.data; co = verts_np(me)
    top = co[co[:, 2] > 1.52]
    cx, cy = (top[:, 0].min() + top[:, 0].max()) / 2, (top[:, 1].min() + top[:, 1].max()) / 2
    zmin, zmax = co[:, 2].min(), co[:, 2].max(); zc = zmax - 0.02
    uvl = me.uv_layers.active.data
    eyes_c = [fpt(sx * 0.0329, -0.1216, 1.5344, L) for sx in (1, -1)]
    for p in me.polygons:
        vs = [co[me.loops[li].vertex_index] for li in p.loop_indices]
        # eyeballs: the lid skin lies in front of the ball along the wrap direction, so the ball gets its own planar patch (front half) and the interior patch (back half)
        ball = False
        for k, e in enumerate(eyes_c):
            if all(np.linalg.norm(np.asarray(v) - e) < 0.0140 for v in vs):
                ball = True
                if p.normal[1] < 0:
                    u0 = 0.85 if k == 0 else 0.15
                    for li, v in zip(p.loop_indices, vs):
                        uvl[li].uv = (u0 + (v[0] - e[0]) * 2.44, 0.955 + (v[2] - e[2]) * 2.44)
                else:
                    for li, v in zip(p.loop_indices, vs):
                        uvl[li].uv = (0.12 + v[0] * 3.0, 0.003 + (v[2] - 1.40) * 0.05)
                break
        if ball: continue
        if max(v[2] for v in vs) > zc:      # crown: planar patch in the top strip
            for li, v in zip(p.loop_indices, vs):
                uvl[li].uv = (0.5 + (v[0] - cx) * 1.6, 0.955 + (v[1] - cy) * 0.16)
            continue
        # inward-facing / interior surfaces (mouth cavity, the backs of the lips, nostrils, eyeball backs) sit on or behind the wrap axis and would fold over the face:
        # they get a small planar patch of their own in the bottom strip of the texture
        cxp = sum(v[0] for v in vs) / len(vs); cyp = sum(v[1] for v in vs) / len(vs); czp = sum(v[2] for v in vs) / len(vs)
        rc = math.hypot(cxp - cx, cyp - cy); ox, oy = (cxp - cx) / max(rc, 1e-6), (cyp - cy) / max(rc, 1e-6)
        inward = (p.normal[0] * ox + p.normal[1] * oy) < -0.15
        if (rc < 0.052 and 1.40 < czp < 1.60) or inward:      # mouth cavity (near the axis, mouth height) or anything facing inward anywhere (eyeball backs too)
            for li, v in zip(p.loop_indices, vs):
                uvl[li].uv = (0.12 + v[0] * 3.0, 0.003 + (v[2] - 1.40) * 0.05)
            continue
        us = [math.atan2(v[0] - cx, -(v[1] - cy)) / (2 * math.pi) + 0.5 for v in vs]
        u0 = us[0]; us = [u + round(u0 - u) for u in us]       # keep every polygon in one piece across the seam
        for li, u, v in zip(p.loop_indices, us, vs):
            uvl[li].uv = (u, 0.02 + 0.89 * (v[2] - zmin) / (zc - zmin))
    log('head UV: cylindrical, centre', round(cx, 4), round(cy, 4), 'z', round(zmin, 3), round(zmax, 3))

def value_noise3(p, scale, seed=0):
    """smooth 3D value noise in [0,1] for an (N,3) array"""
    rng = np.random.default_rng(seed); G = rng.random((64, 64, 64))
    q = p * scale; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * G[(i[:, 0] + dx) % 64, (i[:, 1] + dy) % 64, (i[:, 2] + dz) % 64]
    return out

def fbm3(p, scale, octaves=4, seed=0):
    s = 0; a = 0.5; t = 0
    for o in range(octaves):
        s += a * value_noise3(p, scale * 2 ** o, seed + o); t += a; a *= 0.5
    return s / t

def raster(objs, size, skip=None, key=None):
    """rasterise rest-pose surfaces into UV space: per-texel position, normal, object index, face index
    skip: optional {object index: bool mask over polygons} of faces that live in another texture.
    Triangles whose UVs run past 0..1 (the one seam of a wrapped UV map) are drawn again shifted by one texture width."""
    pos = np.zeros((size, size, 3), np.float32); nrm = np.zeros((size, size, 3), np.float32)
    oid = np.full((size, size), -1, np.int32); fid = np.full((size, size), -1, np.int32)
    kbuf = np.full((size, size), -1e9, np.float32)
    for k, o in enumerate(objs):
        me = o.data; me.calc_loop_triangles()
        co = verts_np(me)
        vn = np.zeros(len(co) * 3); me.vertices.foreach_get('normal', vn); vn = vn.reshape(-1, 3)
        uvl = me.uv_layers.active.data
        uv = np.zeros(len(uvl) * 2); uvl.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * size - 0.5
        sk = skip.get(k) if skip else None
        for lt in me.loop_triangles:
            if sk is not None and sk[lt.polygon_index]: continue
            li = lt.loops; vi = lt.vertices
            t0 = uv[list(li)]
            shifts = [0.0]
            if t0[:, 0].max() > size - 1: shifts.append(-float(size))
            if t0[:, 0].min() < 0: shifts.append(float(size))
            for sh in shifts:
                t = t0 + np.array([sh, 0.0])
                x0, y0 = np.floor(t.min(0)).astype(int); x1, y1 = np.ceil(t.max(0)).astype(int)
                x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size - 1), min(y1, size - 1)
                if x1 < x0 or y1 < y0: continue
                xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
                P_ = np.stack([xs.ravel(), ys.ravel()], 1).astype(float)
                a, b, c = t
                d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
                if abs(d) < 1e-12: continue
                l1 = ((b[1] - c[1]) * (P_[:, 0] - c[0]) + (c[0] - b[0]) * (P_[:, 1] - c[1])) / d
                l2 = ((c[1] - a[1]) * (P_[:, 0] - c[0]) + (a[0] - c[0]) * (P_[:, 1] - c[1])) / d
                l3 = 1 - l1 - l2
                e = -0.02
                m = (l1 >= e) & (l2 >= e) & (l3 >= e)
                if not m.any(): continue
                L_ = np.stack([l1[m], l2[m], l3[m]], 1)
                px = P_[m].astype(int)
                pp = L_ @ co[list(vi)]
                if key is not None:
                    kk = key(pp).astype(np.float32); keep = kk >= kbuf[px[:, 1], px[:, 0]] - 1e-6
                    if not keep.any(): continue
                    px = px[keep]; pp = pp[keep]; L_ = L_[keep]; kbuf[px[:, 1], px[:, 0]] = kk[keep]
                pos[px[:, 1], px[:, 0]] = pp
                nrm[px[:, 1], px[:, 0]] = L_ @ vn[list(vi)]
                oid[px[:, 1], px[:, 0]] = k; fid[px[:, 1], px[:, 0]] = lt.polygon_index
    return pos, nrm, oid, fid

def dilate(img, mask, iters=6):
    img = img.copy(); m = mask.copy()
    for _ in range(iters):
        acc = np.zeros_like(img, dtype=np.float32); cnt = np.zeros(m.shape, np.float32)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sm = np.roll(np.roll(m, dy, 0), dx, 1); si = np.roll(np.roll(img, dy, 0), dx, 1)
            acc += si * sm[..., None]; cnt += sm
        new = (~m) & (cnt > 0)
        img[new] = acc[new] / cnt[new][:, None]; m = m | new
    img[~m] = img[m].mean(0) if m.any() else 0
    return img

def save_img(arr, name, srgb=True):
    """arr: HxWxC float in 0..1 (already in output space); written with bpy (no PIL), PNG"""
    a = np.clip(np.asarray(arr, dtype=np.float32), 0, 1)
    if name.endswith('_normal'):  # keep tangent-space detail subtle; strong maps read as stripes in real-time
        k = {'skin_normal': 0.3, 'face_normal': 0.2, 'dress_normal': 0.45, 'hair_normal': 0.3}.get(name, 1.0)
        v = (a[..., :3] - 0.5) * 2; v[..., :2] *= k
        v /= np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9; a = np.clip(v * 0.5 + 0.5, 0, 1)
    H, W = a.shape[:2]; C = a.shape[2]
    rgba = np.ones((H, W, 4), dtype=np.float32); rgba[..., :C] = a[..., :min(C, 4)]
    path = os.path.join(TEX, name + '.png')
    img = bpy.data.images.new(name, W, H, alpha=(C == 4), float_buffer=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    img.pixels.foreach_set(rgba.ravel()); img.alpha_mode = 'STRAIGHT'
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    img.pack() if False else None
    return img

def height_to_normal(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-gx, -gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5

def uv_grid(size):
    v, u = np.mgrid[0:size, 0:size] / size; return u, v

# ---- reference face: the client's photo is projected (front view, mirrored from its clear half) onto the face area of the skin texture
REF_MID, REF_EYE, REF_MOUTH_Y, REF_MOLE = 745.0, (676.7, 329.0), 462.0, (715.7, 522.0)     # pixel landmarks measured on ref/layla_ref.jpg (1552x1328)

def box_blur(a, r):
    k = 2 * r + 1; p = np.pad(a, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (a.ndim - 2), mode='edge')
    c = np.cumsum(np.cumsum(p, 0), 1)
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)

def prep_ref():
    path = arg('--ref', '')
    if not path or not os.path.exists(path): log('no reference photo, procedural face'); return None
    img = bpy.data.images.load(path); W, H = img.size
    a = srgb2lin(np.array(img.pixels[:], np.float32).reshape(H, W, 4)[::-1, :, :3]).astype(np.float32)
    # remove the beauty mark (it is repainted once, procedurally): fill with the median of a ring of skin around it
    mx, my = int(REF_MOLE[0]), int(REF_MOLE[1]); yy, xx = np.mgrid[my - 24:my + 25, mx - 24:mx + 25]; rr = np.hypot(xx - mx, yy - my)
    ring = a[yy[(rr > 15) & (rr < 22)], xx[(rr > 15) & (rr < 22)]]; fill = np.median(ring, 0)
    wgt = smoothstep(14.0, 8.0, rr)[..., None]; a[my - 24:my + 25, mx - 24:mx + 25] = a[my - 24:my + 25, mx - 24:mx + 25] * (1 - wgt) + fill * wgt
    # flatten the photo's studio lighting (low-frequency luminance) so the skin works under our own lights; features keep their contrast
    y0, y1, x0, x1 = 200, 640, 560, 900; c = a[y0:y1, x0:x1]; lum = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    skin = ((c[..., 0] > 0.10) & (c[..., 0] > c[..., 2] * 1.2)).astype(np.float32)
    lb = box_blur(lum * skin, 36) / np.maximum(box_blur(skin, 36), 1e-3); lm = float(np.median(lum[skin > 0.5]))
    k = np.clip(lb / lm, 0.55, 1.6) ** 0.65
    raw = a.copy()
    a[y0:y1, x0:x1] = c / k[..., None]
    # smooth skin layer: the photo's skin with the features (eyes, brows, nostrils, lips) filled in from their surroundings and then blurred, so the face is even and has no blotches
    c = a[y0:y1, x0:x1]; feat = np.zeros(c.shape[:2], np.float32)
    for (fx0, fx1, fy0, fy1) in ((630, 735, 262, 358), (682, 810, 395, 500), (690, 745, 396, 428)): feat[fy0 - y0:fy1 - y0, fx0 - x0:fx1 - x0] = 1.0     # brows+eye, mouth, nostrils
    ok = (((c[..., 0] > 0.10) & (c[..., 0] > c[..., 2] * 1.2)).astype(np.float32)) * (1 - feat)
    def nblur(rr):
        num = c * ok[..., None]; den = ok.copy()
        for _ in range(3): num = box_blur(num, rr); den = box_blur(den, rr)
        return num / np.maximum(den[..., None], 1e-3), den
    s_fine, d_fine = nblur(14); s_wide, d_wide = nblur(42)        # a fine blur where there is skin around, a wide one to fill the feature holes
    wf = (np.clip((d_fine - 0.02) / 0.23, 0, 1) ** 1.0)[..., None]
    soft = s_fine * wf + s_wide * (1 - wf)
    lumv = (soft @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]; soft = lumv + (soft - lumv) * 0.92          # a touch less saturated
    soft_full = a.copy(); soft_full[y0:y1, x0:x1] = soft
    mid = a.copy(); mid[y0:y1, x0:x1] = box_blur(a[y0:y1, x0:x1], 2)
    patch = a[350:420, 650:700].reshape(-1, 3); tone = np.median(patch, 0)
    log('reference photo ready, skin tone', np.round(lin2srgb(tone) * 255).astype(int).tolist())
    return {'img': a, 'raw': raw, 'soft': soft_full, 'mid': mid, 'tone': tone}

def sample_ref(a, u, v):
    H, W = a.shape[:2]; u = np.clip(u, 0, W - 1.001); v = np.clip(v, 0, H - 1.001)
    x0 = np.floor(u).astype(int); y0 = np.floor(v).astype(int); fx = (u - x0)[:, None]; fy = (v - y0)[:, None]
    return (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x0 + 1] * fx * (1 - fy) + a[y0 + 1, x0] * (1 - fx) * fy + a[y0 + 1, x0 + 1] * fx * fy)

def tex_skin(head, body, L):
    REF = prep_ref()
    face = tex_skin_pass([head], L, 2048, True, REF, 'face')
    skin = tex_skin_pass([body], L, 1024, False, REF, 'skin')
    return face, skin

def tex_skin_pass(objs, L, size, is_head, REF, name):
    # for the head: where surfaces overlap in the wrapped UV map the one farthest from the head's axis (the outside one) wins
    pos, nrm, oid, fid = raster(objs, size, key=(lambda P: np.hypot(P[:, 0] - 0.0003, P[:, 1] + 0.0634)) if is_head else None); mask = oid >= 0
    P_ = pos.reshape(-1, 3); N_ = nrm.reshape(-1, 3)
    rowi = np.repeat(np.arange(size), size)                       # texture row of every texel (v), to tell the side patches (bottom strip) from the wrapped face
    base = REF['tone'] if REF else srgb2lin(rgb('#BC8561'))     # the photo's own skin tone (or the warm wheatish concept tone)
    n1 = fbm3(P_, 40, 4, 1); n2 = fbm3(P_, 220, 2, 2)
    col = np.tile(base, (len(P_), 1)) * ((0.985 + 0.03 * n1[:, None]) * (0.992 + 0.016 * n2[:, None]) if is_head else (0.93 + 0.12 * n1[:, None]) * (0.97 + 0.05 * n2[:, None]))      # an even face: almost no blotchiness
    rough = 0.52 + 0.08 * (n2 - 0.5)
    E = [fpt(sx * 0.0329, -0.1216, 1.5344, L) for sx in (1, -1)]
    ishead = (oid.ravel() == 0) & is_head
    # cheeks and nose warmth
    for sx in (1, -1):
        g = np.exp(-np.sum((P_ - fpt(sx * 0.045, -0.115, 1.495, L)) ** 2, 1) / (2 * 0.022 ** 2)) * ishead
        col = col * (1 - 0.12 * g[:, None]) + srgb2lin(rgb('#C25F55')) * 0.12 * g[:, None]      # soft rose blush
        # nose bridge / forehead a touch lighter, eye sockets a touch deeper
        g2 = np.exp(-np.sum((P_ - fpt(sx * 0.030, -0.120, 1.545, L)) ** 2, 1) / (2 * 0.011 ** 2)) * ishead
        col = col * (1 - 0.12 * g2[:, None]) + srgb2lin(rgb('#8A5A40')) * 0.12 * g2[:, None]
    # lips
    xs, zc = MOUTH['xs'], MOUTH['zc']
    # the per-column crease sampled from the mesh is noisy (that is what drew a wavy lip line): fit a smooth curve for painting only
    zfit = np.polyval(np.polyfit(xs, zc, 4), xs)
    zm_x = np.interp(P_[:, 0], xs, zfit); zm = zfit[len(zfit) // 2]
    hz = np.where(P_[:, 2] > zm_x, 0.0085 - 0.0015 * np.cos(np.clip(P_[:, 0] / 0.006, -3.14, 3.14)) * (np.abs(P_[:, 0]) < 0.019), 0.0115)
    ell = (P_[:, 0] / 0.0255) ** 2 + ((P_[:, 2] - zm_x) / hz) ** 2
    lipm = smoothstep(1.05, 0.75, ell) * (P_[:, 1] < -0.115) * ishead
    lipc = srgb2lin(rgb('#A8505A'))     # soft rose lip colour
    col = col * (1 - lipm[:, None] * 0.88) + lipc * lipm[:, None] * 0.88
    # slightly deeper centre of the lower lip, lighter cupid's bow edge
    low = lipm * (P_[:, 2] < zm_x) * np.exp(-((P_[:, 0] / 0.012) ** 2))
    col = col * (1 - 0.18 * low[:, None]) + srgb2lin(rgb('#8E3C48')) * 0.18 * low[:, None]
    rough = rough * (1 - lipm) + 0.28 * lipm
    inner = ((P_[:, 2] > zm_x - 0.0006) & (P_[:, 2] < zm_x + 0.0012) & (np.abs(P_[:, 0]) < 0.0225) & (P_[:, 1] < -0.13)) * ishead
    col[inner > 0] = col[inner > 0] * 0.35 + srgb2lin(rgb('#5A2228')) * 0.65
    w = np.zeros(len(P_), np.float32)
    if REF:     # the real face: skin, brows, lips, philtrum, chin from the photo; the eyeballs and lid lines stay procedural (they must catch light)
        ex = abs(E[0][0]); ez = E[0][2]; sxp = (REF_MID - REF_EYE[0]) / ex; szp = (REF_MOUTH_Y - REF_EYE[1]) / (ez - zm)
        # piecewise vertical map (mouth line = photo row 462). The photo's lips and chin are taller than this mesh's, so each zone gets its own scale:
        #   upper lip 0.0085 m <-> 13 px, lower lip 0.0115 m <-> 33 px, chin (lower lip edge to jaw edge, 0.029 m) <-> 63 px; above the lip the eye line fixes the scale
        d = P_[:, 2] - zm; up = np.maximum(d, 0.0); dn = np.maximum(-d, 0.0)
        # above the lip the mesh nose is longer than the photographed one, so the nose is anchored feature by feature (measured on the mesh):
        #   nose base 0.0355 m above the mouth line <-> photo row 425, nose tip 0.0565 m <-> row 405, eye line <-> row 329
        szp3 = (405.0 - REF_EYE[1]) / (ez - zm - 0.038)
        v_above = np.where(up < 0.0085, REF_MOUTH_Y - up * 1529.0,
                  np.where(up < 0.031, 449.0 - (up - 0.0085) * (25.0 / 0.0225),
                  np.where(up < 0.038, 424.0 - (up - 0.031) * (19.0 / 0.007),
                  np.where(up < ez - zm, 405.0 - (up - 0.038) * szp3, REF_EYE[1] - (up - (ez - zm)) * 1900.0))))      # above the eye line the brows keep a natural scale
        v = np.where(d >= 0, v_above,
                     np.where(dn < 0.0115, REF_MOUTH_Y + dn * 2870.0, np.where(dn < 0.0605, REF_MOUTH_Y + 33.0 + (dn - 0.0115) * 1286.0, REF_MOUTH_Y + 96.0 + (dn - 0.0605) * 1286.0)))
        sx_loc = sxp + (2430.0 - sxp) * smoothstep(0.034, 0.012, np.abs(d))       # the photo's mouth is a little wider than the mesh's: widen the sampling around the lips
        u = REF_MID - np.abs(P_[:, 0]) * sx_loc
        vtop = 262.0 + np.clip((u - 690.0) * 0.72, 0, 60) + 6.0      # the photo has the hat brim shadow falling diagonally across its forehead: stay below that edge
        w = smoothstep(0.052, 0.040, np.abs(P_[:, 0])) * smoothstep(vtop - 8.0, vtop + 8.0, v) * smoothstep(-0.0615, -0.052, d) * smoothstep(-0.2, -0.45, N_[:, 1]) * (P_[:, 1] < -0.06) * ishead
        u_edge = 630.0 + np.maximum(v - 420.0, 0.0) * 0.75       # measured face edge in the photo (x pixel) for each row
        w = w * smoothstep(u_edge, u_edge + 14.0, u)
        for e_ in E: w = w * smoothstep(0.0195, 0.027, np.linalg.norm(P_ - e_, axis=1))
        lw = (smoothstep(0.034, 0.024, np.abs(P_[:, 0])) * smoothstep(-0.0145, -0.0105, d) * smoothstep(0.0125, 0.0085, d)).astype(np.float32)[:, None]      # the lips keep their own photographed colour
        bt = (smoothstep(266.0, 274.0, v) * smoothstep(306.0, 296.0, v)).astype(np.float32)[:, None]          # brow band of the photo
        nt = (smoothstep(398.0, 404.0, v) * smoothstep(430.0, 424.0, v) * smoothstep(692.0, 702.0, u)).astype(np.float32)[:, None]      # nostril band
        tot = np.clip(lw + bt + nt, 0, 1); den_ = np.maximum(lw + bt + nt, 1e-4)
        detail = (sample_ref(REF['raw'], u, v) * lw + sample_ref(REF['mid'], u, v) * (bt + nt)) / den_
        pc = sample_ref(REF['soft'], u, v) * (1 - tot) + detail * tot                                          # even skin everywhere, real detail only on lips / brows / nostrils
        pc = pc * np.array([0.96, 0.94, 0.91], np.float32)      # a touch deeper, to sit in our lighting
        col = col * (1 - w[:, None]) + pc * w[:, None]
        rough = rough * (1 - 0.5 * w) + 0.5 * 0.5 * w
        log('reference face applied: px/m', round(sxp), round(szp), 'texels', int((w > 0.5).sum()))
    # beauty mark beside the mouth (character's right cheek), as in the concept art
    mole_e = 0.0115 + (REF_MOLE[1] - (REF_MOUTH_Y + 33.0)) / 1286.0 if REF else 0.0
    mx, mz = (-(REF_MID - REF_MOLE[0]) / (sxp + (2430.0 - sxp) * float(smoothstep(0.034, 0.012, mole_e))), zm - mole_e) if REF else (-0.0345, zm + 0.0045)      # the mole sits where it does in the photo (viewer-left of centre, below the lip)
    mole = ishead * (P_[:, 1] < -0.09) * smoothstep(0.0021, 0.0011, np.hypot(P_[:, 0] - mx, P_[:, 2] - mz))
    col = col * (1 - 0.9 * mole[:, None]) + srgb2lin(rgb('#2A170F')) * 0.9 * mole[:, None]
    # inside of the mouth bag
    bag = ishead & (rowi < 0.021 * size) & (P_[:, 1] > -0.135) & (P_[:, 1] < -0.06) & (np.abs(P_[:, 2] - zm) < 0.011) & (np.abs(P_[:, 0]) < 0.02) & (N_[:, 1] > -0.15)
    col[bag] = srgb2lin(rgb('#3A1214'))
    # eyes, lash line, brows
    eye = np.zeros(len(P_), bool)
    for sx, e in zip((1, -1), E):
        v = P_ - e; r = np.linalg.norm(v, axis=1)
        isball = ishead & (r < 0.0131)
        eye |= isball
        d = v / np.maximum(r, 1e-6)[:, None]
        fwd = np.array([sx * 0.06, -1, 0.0]); fwd /= np.linalg.norm(fwd)
        ang = np.degrees(np.arccos(np.clip(d @ fwd, -1, 1)))
        iris_n = fbm3(P_ * np.array([1, 1, 1]), 900, 2, 9)
        sclera = srgb2lin(rgb('#ECE4DC')) * (1 - 0.15 * smoothstep(40, 80, ang))[:, None]
        iris = srgb2lin(rgb('#3B2416')) * (0.7 + 0.6 * iris_n)[:, None]
        c_eye = np.where((ang < 25.5)[:, None], iris, sclera)
        c_eye = np.where(((ang > 23.5) & (ang < 27))[:, None], srgb2lin(rgb('#1A0E08')), c_eye)
        c_eye = np.where((ang < 10.5)[:, None], np.array([0.005, 0.004, 0.004]), c_eye)
        col[isball] = c_eye[isball]
        rough[isball] = 0.04
        lash = ishead & ~isball & (r > 0.0118) & (r < 0.0168) & (v[:, 1] < -0.002) & (v[:, 2] > -0.0012)
        col[lash] = col[lash] * 0.10 + srgb2lin(rgb('#100807')) * 0.90          # kohl-lined upper lids
        # small outer wing
        wing = ishead & ~isball & (sx * v[:, 0] > 0.010) & (sx * v[:, 0] < 0.0225) & (np.abs(v[:, 2] - 0.0006 * (sx * v[:, 0] - 0.010) / 0.001) < 0.0014) & (v[:, 1] < -0.002)
        col[wing] = col[wing] * 0.15 + srgb2lin(rgb('#100807')) * 0.85
        lower = ishead & ~isball & (r > 0.0120) & (r < 0.0136) & (v[:, 1] < -0.004) & (v[:, 2] < -0.003)
        col[lower] = col[lower] * 0.55 + srgb2lin(rgb('#2A1810')) * 0.45
        # brow: curve in the x-z plane above the eye
        t = np.clip((sx * P_[:, 0] - 0.016) / 0.042, 0, 1)
        bz = e[2] + 0.0128 + 0.0082 * np.sin(t * math.pi * 0.85) - 0.0022 * t
        th = 0.0049 * (1 - t) + 0.0020 * t + 0.0008
        db = np.abs(P_[:, 2] - bz)
        # soft, feathered brow: wide smooth falloff + fine low-contrast hair grain (no hard hatch lines), thinning toward the tail and the inner edge
        grain = 0.88 + 0.12 * fbm3(P_ * np.array([1, 1, 1]), 1400, 2, 5)
        taper = smoothstep(0.0, 0.18, t) * smoothstep(1.02, 0.80, t) * 0.35 + 0.65
        brow = ishead & (sx * P_[:, 0] > 0.012) & (sx * P_[:, 0] < 0.062) & (P_[:, 1] < -0.07) & (db < th * 1.5)
        bw = smoothstep(th * 1.15, th * 0.15, db) * grain * taper * brow * (1.0 - np.clip(2.5 * w, 0, 1)) * smoothstep(0.98, 0.70, t)      # the tail of the brow fades out instead of streaking to the temple      # the photo supplies the brows where it can; the procedural brow fills in the rest
        col = col * (1 - bw[:, None] * 0.85) + srgb2lin(rgb('#2A1C14')) * bw[:, None] * 0.85
        rough = rough * (1 - bw) + 0.7 * bw
    # finger nails: slightly lighter, glossier at fingertips (body object)
    col = col.reshape(size, size, 3); rough = rough.reshape(size, size)
    col = dilate(col, mask); 
    bc = lin2srgb(col)
    hmap = (n2.reshape(size, size) - 0.5)
    nm = height_to_normal(hmap, 0.4 if is_head else 1.2)
    orm = np.stack([np.ones((size, size)), dilate(rough[..., None], mask)[..., 0], np.zeros((size, size))], -1)
    return save_img(bc, name + '_baseColor'), save_img(nm, name + '_normal', False), save_img(orm, name + '_orm', False)

def tex_hair(size=2048):
    rng = np.random.default_rng(11)
    u, v = uv_grid(size)                    # v = 1 at the root, 0 at the tips
    W = size; alpha = np.zeros((size, size)); shade = np.zeros((size, size)); hgt = np.zeros((size, size))
    n = 900
    for k in range(n):
        x = rng.uniform(0, 0.875); w = rng.uniform(0.6, 1.6) / W
        end = rng.uniform(0.0, 0.22); wav = rng.uniform(0, 6.28)
        cx = x + 0.0025 * np.sin(v[:, 0] * 25 + wav)
        dx = np.abs(u - cx[:, None])
        s = np.clip(1 - dx / w, 0, 1) * (v > end)
        s *= smoothstep(end, end + 0.08, v)
        alpha = np.maximum(alpha, s * rng.uniform(0.7, 1.0))
        shade = np.maximum(shade, s * rng.uniform(0.0, 1.0))
        hgt += s * rng.uniform(0.3, 1.0)
    # dense under-layer so cards are not see-through near the root
    under = smoothstep(0.25, 0.7, v) * 0.85
    alpha = np.maximum(alpha, under * (u < 0.875))
    cap = u >= 0.875
    alpha[cap] = 1
    base = srgb2lin(rgb('#120C0A')); hi = srgb2lin(rgb('#3A2A22'))
    col = base + (hi - base) * (0.25 + 0.75 * shade[..., None]) * (0.6 + 0.4 * (1 - v[..., None]))
    col[cap] = base * 1.1
    stripes = 0.5 + 0.5 * np.sin(u * W * 1.7 + np.sin(v * 40) * 2)
    col[cap] = col[cap] * (0.8 + 0.4 * stripes[cap][:, None])
    col *= (0.75 + 0.25 * smoothstep(1.0, 0.85, v))[..., None]       # darker at the roots
    bc = np.concatenate([lin2srgb(col), alpha[..., None]], -1)
    h = hgt + 0.5 * stripes * cap
    nm = height_to_normal(h * 0.5, 2.0)
    ao = 0.75 + 0.25 * smoothstep(1.0, 0.7, v)
    orm = np.stack([ao, np.full_like(u, 0.42) + 0.08 * (1 - shade), np.zeros_like(u)], -1)
    return save_img(bc, 'hair_baseColor'), save_img(nm, 'hair_normal', False), save_img(orm, 'hair_orm', False)

def tex_dress(size=1024):
    u, v = uv_grid(size)
    p = np.stack([u.ravel() * 3, v.ravel() * 3, np.zeros(size * size)], 1)
    lf = fbm3(p, 6, 3, 21).reshape(size, size)
    k = 2 * math.pi * 170
    weave = (np.sin(u * k) * np.sin(v * k)) * 0.5 + 0.5
    rib = 0.5 + 0.5 * np.sin((u + v) * k * 0.5)
    base = srgb2lin(rgb('#8E1B24'))
    col = base * (0.94 + 0.1 * lf[..., None]) * (0.96 + 0.06 * weave[..., None])
    nm = height_to_normal(weave * 0.6 + rib * 0.4, 0.55)
    orm = np.stack([np.ones_like(u), 0.6 + 0.05 * (lf - 0.5) + 0.03 * (weave - 0.5), np.zeros_like(u)], -1)
    return save_img(lin2srgb(col), 'dress_baseColor'), save_img(nm, 'dress_normal', False), save_img(orm, 'dress_orm', False)

def tex_legwear(stock, shoes, size=1024):
    pos, nrm, oid, fid = raster([stock, shoes], size); mask = oid >= 0
    P_ = pos.reshape(-1, 3); N_ = nrm.reshape(-1, 3); o = oid.ravel()
    skin = srgb2lin(rgb('#BC8561')); black = srgb2lin(rgb('#0B0A0C'))
    z = P_[:, 2]
    op = 0.58 + 0.30 * smoothstep(0.40, 0.56, z) + 0.30 * smoothstep(0.08, 0.03, z)
    op = np.clip(op, 0, 0.93)
    # sheer: thinner where the leg faces the viewer (normal mostly horizontal-forward), denser at the silhouette
    facing = np.abs(N_[:, 1])
    op = np.clip(op + 0.12 * (1 - facing), 0, 0.95)
    col = skin * (1 - op[:, None]) * 0.85 + black * op[:, None]
    rough = np.full(len(P_), 0.35)
    sh = o == 1
    col[sh] = srgb2lin(rgb('#0E0D10'))
    rough[sh] = 0.25
    sole = sh & (N_[:, 2] < -0.6)
    col[sole] = srgb2lin(rgb('#2B1A14')); rough[sole] = 0.6
    col = dilate(col.reshape(size, size, 3), mask); rough = dilate(rough.reshape(size, size, 1), mask)[..., 0]
    u, v = uv_grid(size); k = 2 * math.pi * 260
    mesh = (np.sin((u + v) * k) * np.sin((u - v) * k)) * 0.5 + 0.5
    nm = height_to_normal(mesh * (oid == 0) * 0.5, 1.0)
    orm = np.stack([np.ones_like(u), rough, np.zeros_like(u)], -1)
    return save_img(lin2srgb(col), 'legwear_baseColor'), save_img(nm, 'legwear_normal', False), save_img(orm, 'legwear_orm', False)

def face_parts(o):
    a = o.data.attributes.get('part')
    if a is None: return np.zeros(len(o.data.polygons), int)
    v = np.zeros(len(o.data.polygons), dtype=np.int64); a.data.foreach_get('value', v); return v

def tex_accessories(hat, folder, tab, size=2048):
    objs = [hat, folder, tab]
    parts = [face_parts(o) for o in objs]
    pos, nrm, oid, fid = raster(objs, size, skip={2: parts[2] == 30}); mask = oid >= 0  # screen has its own texture
    pid = np.full(oid.shape, -1)
    for k, pp in enumerate(parts):
        m = oid == k; pid[m] = pp[fid[m]]
    P_ = pos.reshape(-1, 3); pidf = pid.ravel()
    n1 = fbm3(P_, 300, 3, 31); n2 = fbm3(P_, 40, 3, 32)
    col = np.zeros((len(P_), 3)); rough = np.full(len(P_), 0.8); metal = np.zeros(len(P_)); h = n1 * 0.4
    pal = {0: ('#141316', 0.82, 0), 1: ('#8E1B24', 0.30, 0), 10: ('#ECE2CC', 0.82, 0), 11: ('#8E1B24', 0.7, 0),
           12: ('#F3F1EA', 0.75, 0), 13: ('#2E2F36', 0.75, 0), 14: ('#C4A05A', 0.6, 0), 15: ('#2C6670', 0.75, 0),
           20: ('#3A3C42', 0.35, 0.75)}
    for k, (hx_, r_, m_) in pal.items():
        m = pidf == k
        col[m] = srgb2lin(rgb(hx_)) * (0.92 + 0.12 * n2[m, None]); rough[m] = r_; metal[m] = m_
    sat = pidf == 1
    col[sat] *= (0.85 + 0.3 * (0.5 + 0.5 * np.sin(P_[sat, 2] * 2400)))[:, None]
    h = np.where(sat, 0.5 + 0.5 * np.sin(P_[:, 2] * 2400), h)
    fab = (pidf >= 10) & (pidf < 20)
    col = dilate(col.reshape(size, size, 3), mask)
    rough = dilate(rough.reshape(size, size, 1), mask)[..., 0]; metal = dilate(metal.reshape(size, size, 1), mask)[..., 0]
    u, v = uv_grid(size); k = 2 * math.pi * 300
    weave = (np.sin(u * k) * np.sin(v * k)) * 0.5 + 0.5
    hh = h.reshape(size, size) * 0.5 + weave * 0.3 * fab.reshape(size, size)
    nm = height_to_normal(hh, 0.8)
    orm = np.stack([np.ones_like(u), rough, metal], -1)
    return save_img(lin2srgb(col), 'accessories_baseColor'), save_img(nm, 'accessories_normal', False), save_img(orm, 'accessories_orm', False)

def tex_screen(size=1024):
    """screen UI (no text, no PIL): portrait tablet lookbook with colour swatches"""
    a = np.ones((size, size, 3)) * np.array([246, 242, 236]) / 255.0
    def rect(x0, y0, x1, y1, c):
        a[int(y0 * size):int(y1 * size), int(x0 * size):int(x1 * size)] = np.array(c) / 255.0
    rect(0, 0, 1, 0.15, (142, 27, 36)); rect(0.3, 0.06, 0.7, 0.09, (255, 255, 255)); rect(0.38, 0.11, 0.62, 0.125, (250, 220, 220))
    sw = [(142, 27, 36), (250, 250, 246), (196, 160, 90), (46, 47, 54), (44, 102, 112), (190, 120, 110)]
    for i in range(6):
        x = 0.06 + (i % 2) * 0.46; y = 0.26 + (i // 2) * 0.2
        rect(x, y, x + 0.42, y + 0.14, sw[i]); rect(x, y + 0.15, x + 0.25, y + 0.165, (60, 50, 50))
    rect(0.2, 0.9, 0.8, 0.97, (142, 27, 36))
    return save_img(a[::-1], 'screen_baseColor')

def make_material(name, bc, nm=None, orm=None, alpha_clip=None, double=False, emissive=None):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; N = nt.nodes; Lk = nt.links
    bsdf = N['Principled BSDF']
    t = N.new('ShaderNodeTexImage'); t.image = bc
    Lk.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if nm:
        tn = N.new('ShaderNodeTexImage'); tn.image = nm
        nmap = N.new('ShaderNodeNormalMap'); Lk.new(tn.outputs['Color'], nmap.inputs['Color']); Lk.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    if orm:
        to = N.new('ShaderNodeTexImage'); to.image = orm
        sp = N.new('ShaderNodeSeparateColor'); Lk.new(to.outputs['Color'], sp.inputs['Color'])
        Lk.new(sp.outputs['Green'], bsdf.inputs['Roughness']); Lk.new(sp.outputs['Blue'], bsdf.inputs['Metallic'])
        grp = bpy.data.node_groups.get('glTF Material Output')
        if grp is None:
            grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
            grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = N.new('ShaderNodeGroup'); gn.node_tree = grp
        Lk.new(sp.outputs['Red'], gn.inputs['Occlusion'])
    else:
        bsdf.inputs['Roughness'].default_value = 0.15
    if alpha_clip is not None:
        # glTF exporter's alpha-clip pattern: 1 - (alpha < cutoff)  -> alphaMode MASK
        lt = N.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = alpha_clip
        inv = N.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
        Lk.new(t.outputs['Alpha'], lt.inputs[0]); Lk.new(lt.outputs[0], inv.inputs[1]); Lk.new(inv.outputs[0], bsdf.inputs['Alpha'])
        mat.blend_method = 'CLIP'; mat.alpha_threshold = alpha_clip
    if emissive:
        Lk.new(t.outputs['Color'], bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = 1.0
    mat.use_backface_culling = not double
    return mat

def assign(o, mat, faces_mask=None, slot_mat=None):
    if not o.data.materials: o.data.materials.append(mat)
    if slot_mat is not None:
        o.data.materials.append(slot_mat); idx = len(o.data.materials) - 1
        mi = np.zeros(len(o.data.polygons), dtype=np.int32); mi[faces_mask] = idx
        o.data.polygons.foreach_set('material_index', mi)

def stage_materials(head, body, hair, dress, stock, shoes, hat, folder, tab, L):
    for o in (head, body): o.data.uv_layers.new(name='UVMap') if not o.data.uv_layers else None
    # remove inherited base-mesh UVs and unwrap fresh, one atlas per material
    for o in (head, body, dress, stock, shoes, hat, folder, tab):
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap')
    unwrap([body], 0.003); cyl_uv(head, L); unwrap([dress], 0.004); unwrap([stock, shoes], 0.004)
    # tablet screen gets planar UVs; everything else of the props/hat shares one atlas
    tp = face_parts(tab); scr = tp == 30
    unwrap([hat, folder, tab], 0.003)
    uvl = tab.data.uv_layers.active.data; co = verts_np(tab.data)
    ys, zs = co[:, 1], co[:, 2]
    sv = co[[v for p in tab.data.polygons if scr[p.index] for v in p.vertices]]
    y0, y1, z0, z1 = sv[:, 1].min(), sv[:, 1].max(), sv[:, 2].min(), sv[:, 2].max()
    for p in tab.data.polygons:
        if scr[p.index]:
            for li in p.loop_indices:
                vv = co[tab.data.loops[li].vertex_index]
                uvl[li].uv = ((vv[1] - y0) / (y1 - y0), (vv[2] - z0) / (z1 - z0))
    log('textures...')
    fk, sk = tex_skin(head, body, L); log('skin tex')
    hr = tex_hair(); log('hair tex')
    dr = tex_dress(); lw = tex_legwear(stock, shoes); ac = tex_accessories(hat, folder, tab); sc = tex_screen()
    M = dict(
        face=make_material('M_Face', *fk),
        skin=make_material('M_Skin', *sk),
        hair=make_material('M_Hair', *hr, alpha_clip=0.5, double=True),
        dress=make_material('M_Dress', *dr, double=True),
        leg=make_material('M_Legwear', *lw, double=True),
        acc=make_material('M_Accessories', *ac, double=True),
        screen=make_material('TabletScreen', sc, emissive=True))
    assign(head, M['face']); assign(body, M['skin'])
    assign(hair, M['hair']); assign(dress, M['dress'])
    for o in (stock, shoes): assign(o, M['leg'])
    for o in (hat, folder): assign(o, M['acc'])
    assign(tab, M['acc'], scr, M['screen'])
    return M

# ------------------------------------------------------------------ 6. animation (FK keys + baked IK for planted feet / tablet hold)
CLIPS = [('Idle', 120), ('Walk', 33), ('Welcome', 90), ('TabletShow', 90), ('Talk', 120), ('TurnLeft', 27), ('TurnRight', 27)]
FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']

def qarm(spec):
    q = Quaternion()
    for ax, deg in spec:
        q = Quaternion(Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[ax]), math.radians(deg)) @ q
    return q

def curl_spec(rig, side, amount, thumb=12):
    """per-finger-bone rotations that curl the fingers towards the palm (palm faces the body)"""
    n = Vector((-1, 0, 0)) if side == 'Left' else Vector((1, 0, 0))
    out = {}
    for f in FINGERS:
        for i in range(1, 4):
            name = '%sHand%s%d' % (side, f, i); b = rig.data.bones[P + name]
            d = (b.tail_local - b.head_local).normalized()
            ax = d.cross(n).normalized()
            ang = thumb if f == 'Thumb' else amount * (0.7 if i == 1 else 1.0)
            out[name] = Quaternion(ax, math.radians(ang))
    return out

def base_pose(rig):
    P0 = {
        'LeftArm': qarm([('Y', 7)]), 'LeftForeArm': qarm([('X', -10)]), 'LeftHand': qarm([('X', -4)]),
        'RightArm': qarm([('Y', -9), ('X', -4)]), 'RightForeArm': qarm([('X', -16)]), 'RightHand': qarm([('Y', -6)]),
    }
    P0.update(curl_spec(rig, 'Left', 38, 18)); P0.update(curl_spec(rig, 'Right', 14, 8))
    return P0

def apply_pose(rig, pose, frame, loc=None):
    for name, q in pose.items():
        pb = rig.pose.bones[P + name]; pb_rot_arm(pb, q)
        pb.keyframe_insert('rotation_quaternion', frame=frame, group=pb.name)
    if loc is not None:
        pb = rig.pose.bones[P + 'Hips']; pb_loc_arm(pb, loc); pb.keyframe_insert('location', frame=frame, group=pb.name)

def merged(base, extra):
    out = dict(base)
    for k, q in extra.items(): out[k] = q @ out.get(k, Quaternion())
    return out

def all_rot_bones(rig):
    return [b.name[len(P):] for b in rig.data.bones]

def neutral_full(rig, base):
    p = {n: Quaternion() for n in all_rot_bones(rig)}; p.update(base); return p

CTRL = {}
def setup_controls(rig, shoes):
    """IK/rotation targets for feet and hands (removed again after baking)"""
    def empty(name):
        e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e); e.rotation_mode = 'QUATERNION'; return e
    for s in ('Left', 'Right'):
        fb = rig.data.bones[P + s + 'Foot']
        ft = empty('FT_' + s); ft.location = fb.head_local; ft.rotation_quaternion = fb.matrix_local.to_quaternion()
        hb = rig.data.bones[P + s + 'Hand']
        ht = empty('HT_' + s); ht.location = hb.head_local; ht.rotation_quaternion = hb.matrix_local.to_quaternion()
        kp = empty('KP_' + s); sx = 1 if s == 'Left' else -1
        kp.location = Vector((sx * 0.11, -0.7, 0.55))
        ep = empty('EP_' + s); ep.location = Vector((sx * 0.55, 0.35, 1.05))
        for e in (kp, ep):
            mw = e.matrix_world.copy(); e.parent = rig; e.parent_type = 'BONE'
            e.parent_bone = P + ('Hips' if e is kp else 'Spine2'); e.matrix_world = mw
        CTRL[s] = dict(ft=ft, ht=ht, kp=kp, ep=ep)
    bpy.context.view_layer.update()
    for s in ('Left', 'Right'):
        c = CTRL[s]; pb = rig.pose.bones
        ik = pb[P + s + 'Leg'].constraints.new('IK'); ik.name = 'legIK'; ik.target = c['ft']; ik.pole_target = c['kp']; ik.chain_count = 2
        cr = pb[P + s + 'Foot'].constraints.new('COPY_ROTATION'); cr.name = 'footRot'; cr.target = c['ft']
        ik2 = pb[P + s + 'ForeArm'].constraints.new('IK'); ik2.name = 'armIK'; ik2.target = c['ht']; ik2.pole_target = c['ep']; ik2.chain_count = 2
        cr2 = pb[P + s + 'Hand'].constraints.new('COPY_ROTATION'); cr2.name = 'handRot'; cr2.target = c['ht']
        ik2.influence = cr2.influence = 0.0
    # pick pole angles that reproduce the rest pose
    bpy.context.view_layer.update()
    for s in ('Left', 'Right'):
        for cname, bname, ref in (('legIK', 'Leg', 'UpLeg'), ('armIK', 'ForeArm', 'Arm')):
            con = rig.pose.bones[P + s + bname].constraints[cname]
            old = con.influence; con.influence = 1.0
            best = None
            for a in range(-180, 181, 3):
                con.pole_angle = math.radians(a); bpy.context.view_layer.update()
                m1 = rig.pose.bones[P + s + ref].matrix; m0 = rig.data.bones[P + s + ref].matrix_local
                err = (m1.to_quaternion().rotation_difference(m0.to_quaternion())).angle
                m1 = rig.pose.bones[P + s + bname].matrix; m0 = rig.data.bones[P + s + bname].matrix_local
                err += (m1.to_quaternion().rotation_difference(m0.to_quaternion())).angle
                if best is None or err < best[0]: best = (err, a)
            con.pole_angle = math.radians(best[1]); con.influence = old
            log('pole', s, cname, best)

def key_ctrl(e, frame, loc=None, rot=None):
    if loc is not None: e.location = Vector(loc); e.keyframe_insert('location', frame=frame)
    if rot is not None: e.rotation_quaternion = rot; e.keyframe_insert('rotation_quaternion', frame=frame)

def key_infl(rig, side, frame, v, arm=True):
    pb = rig.pose.bones
    for bn, cn in (((side + 'ForeArm'), 'armIK'), ((side + 'Hand'), 'handRot')) if arm else (((side + 'Leg'), 'legIK'), ((side + 'Foot'), 'footRot')):
        c = pb[P + bn].constraints[cn]; c.influence = v
        c.keyframe_insert('influence', frame=frame)

def rest_feet():
    out = {}
    for s in ('Left', 'Right'):
        ft = CTRL[s]['ft']; out[s] = (ft.location.copy(), ft.rotation_quaternion.copy())
    return out

def new_clip(rig, head, name):
    a = bpy.data.actions.new(name); a.use_fake_user = True
    rig.animation_data_create(); rig.animation_data.action = a
    for s in ('Left', 'Right'):
        for k in ('ft', 'ht'):
            e = CTRL[s][k]; e.animation_data_create(); e.animation_data.action = bpy.data.actions.new('%s_%s_%s' % (name, k, s))
    sk = head.data.shape_keys; sk.animation_data_create()
    sa = bpy.data.actions.new(name + '_face'); sa.use_fake_user = True; sk.animation_data.action = sa
    for kb in sk.key_blocks[1:]: kb.value = 0
    return a, sa

def key_face(head, frame, **vals):
    kbs = head.data.shape_keys.key_blocks
    for n, v in vals.items():
        kbs[n].value = v; kbs[n].keyframe_insert('value', frame=frame)

def key_blink(head, f0):
    key_face(head, f0, blink=0); key_face(head, f0 + 2, blink=1); key_face(head, f0 + 4, blink=1); key_face(head, f0 + 7, blink=0)

def plant_feet(frames, feet=None):
    feet = feet or rest_feet()
    for s in ('Left', 'Right'):
        for f in frames: key_ctrl(CTRL[s]['ft'], f, feet[s][0], feet[s][1])

def _bsel(rig, name, v):          # Blender 5: bone selection lives on the pose bone
    try: rig.pose.bones[name].select = v
    except Exception: rig.data.bones[name].select = v

def _drop_fcurves(a, pred):        # works with legacy actions and Blender 5 layered actions
    if hasattr(a, 'fcurves'):
        for fc in [fc for fc in a.fcurves if pred(fc)]: a.fcurves.remove(fc)
        return
    for layer in a.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                for fc in [fc for fc in cb.fcurves if pred(fc)]: cb.fcurves.remove(fc)

def bake_clip(rig, n, arms=False):
    sel_only([rig]); bpy.ops.object.mode_set(mode='POSE')
    for pb_ in rig.pose.bones: _bsel(rig, pb_.name, False)
    names = ['UpLeg', 'Leg', 'Foot'] + (['Arm', 'ForeArm', 'Hand'] if arms else [])
    for s in ('Left', 'Right'):
        for nm in names: _bsel(rig, P + s + nm, True)
    bpy.ops.nla.bake(frame_start=0, frame_end=n, only_selected=True, visual_keying=True, clear_constraints=False,
                     use_current_action=True, clean_curves=False, bake_types={'POSE'})
    bpy.ops.object.mode_set(mode='OBJECT')
    a = rig.animation_data.action
    _drop_fcurves(a, lambda fc: 'constraints' in fc.data_path)
    for s in ('Left', 'Right'):
        pb = rig.pose.bones
        for bn, cn in ((s + 'ForeArm', 'armIK'), (s + 'Hand', 'handRot')): pb[P + bn].constraints[cn].influence = 0
        for bn, cn in ((s + 'Leg', 'legIK'), (s + 'Foot', 'footRot')): pb[P + bn].constraints[cn].influence = 1

def sinf(t): return math.sin(2 * math.pi * t)

def anim_idle(rig, head, n=120):
    B = base_pose(rig); full = neutral_full(rig, B)
    for f in range(0, n + 1, 10):
        t = f / n
        p = dict(full)
        p['Spine1'] = qarm([('X', 0.9 * sinf(t * 2))]); p['Spine2'] = qarm([('X', -0.8 * sinf(t * 2)), ('Z', 1.0 * sinf(t))])
        p['Hips'] = qarm([('Y', 1.6 * sinf(t)), ('Z', -1.2 * sinf(t))])
        p['Neck'] = qarm([('Z', -0.8 * sinf(t)), ('X', 0.6 * sinf(t * 2 + 0.2))]); p['Head'] = qarm([('Y', -1.5 * sinf(t)), ('X', 1.0 * sinf(t * 2))])
        p['RightArm'] = merged({'a': B['RightArm']}, {'a': qarm([('X', 1.5 * sinf(t * 2))])})['a']
        for s in ('Left', 'Right'): p[s + 'Shoulder'] = qarm([('X', -0.6 * sinf(t * 2))])
        apply_pose(rig, p, f, loc=(0.012 * sinf(t), 0, -0.004 + 0.002 * sinf(t * 2)))
    plant_feet([0, n])
    key_face(head, 0, blink=0, smile=0.25, mouthOpen=0, browUp=0); key_face(head, n, blink=0, smile=0.25, mouthOpen=0, browUp=0)
    key_blink(head, 44); key_blink(head, 98)

def anim_walk(rig, head, shoes, n=33):
    B = base_pose(rig); full = neutral_full(rig, B)
    feet = rest_feet(); v = 0.80 / (n / FPS)            # 0.40 m steps
    sc = verts_np(shoes.data)
    for f in range(0, n + 1):
        t = f / n
        p = dict(full)
        # timing follows real gait (measured on the rig: left foot forward at t=0, local -X on an arm = swing forward, local Y = twist about the vertical):
        #   pelvis twist and shoulder counter-twist peak at heel strike (cos), pelvic drop / side sway at mid-stance (sin), arms reach their extremes at heel strike
        cs = math.cos(2 * math.pi * t); sw = math.sin(2 * math.pi * t)
        p['Hips'] = qarm([('Z', 5.5 * sinf(t)), ('Y', 8.5 * cs)])
        p['Spine'] = qarm([('Y', -3.5 * cs), ('Z', -2.5 * sinf(t))])
        p['Spine1'] = qarm([('Y', -4.5 * cs), ('Z', -3.0 * sinf(t))])
        p['Spine2'] = qarm([('Y', -5.0 * cs), ('Z', -2.5 * sinf(t)), ('X', 1.5)])
        p['Neck'] = qarm([('Y', 2.5 * cs), ('Z', 1.0 * sinf(t))]); p['Head'] = qarm([('Y', 3.0 * cs), ('Z', 1.2 * sinf(t)), ('X', -1.5 - 0.8 * math.cos(4 * math.pi * t))])   # the head stays level and keeps looking ahead
        p['RightShoulder'] = qarm([('X', -2.0 * cs)]); p['LeftShoulder'] = qarm([('X', 1.0 * cs)])
        # right arm swings freely, opposite to the left leg; the elbow folds more as the hand comes forward. the left arm holds the folder
        p['RightArm'] = qarm([('X', -21 * cs), ('Z', 1.5 * (1 - cs))]) @ B['RightArm']; p['RightForeArm'] = qarm([('X', -9 - 13 * max(0, cs))]) @ B['RightForeArm']
        p['RightHand'] = qarm([('X', -4 * max(0, cs))]) @ B['RightHand']
        p['LeftArm'] = qarm([('X', 5 * cs)]) @ B['LeftArm']
        p['Skirt1'] = qarm([('X', 2 * math.sin(4 * math.pi * t))]); p['Skirt2'] = qarm([('Z', 2 * sinf(t))])
        for i, h in enumerate(('Hair1', 'Hair2', 'Hair3')):
            p[h] = qarm([('Y', 2.0 * (i + 1) * math.sin(2 * math.pi * t - 0.6 * (i + 1))), ('X', 1.5 * math.sin(4 * math.pi * t - 0.8))])
        bob = -0.030 - 0.013 * math.cos(4 * math.pi * t)          # lowest at heel strike, highest at mid-stance (about 2.6 cm peak to peak)
        apply_pose(rig, p, f, loc=(0.026 * sinf(t), 0, bob))
        for s, ph in (('Left', 0.0), ('Right', 0.5)):
            u = (t - ph) % 1.0
            A0, q0 = feet[s]; sx = 1 if s == 'Left' else -1
            ball = Vector(bpos(s + 'ToeBase')); ankle = A0.copy()
            ft_side = sc[sc[:, 0] * sx > 0]
            heel = Vector(ft_side[np.argmin(ft_side[:, 2] - 0.0 * ft_side[:, 1])]) if False else Vector((ankle.x, ft_side[ft_side[:, 2] < 0.01][:, 1].max(), 0.0))
            ycon, yoff = -0.33, 0.33                     # contact in front, toe-off behind (relative to rest)
            xcon = -sx * 0.008                            # land just past the centre line (catwalk cross)
            dxr = xcon - ankle.x
            if u < 0.6:                                   # stance: ground point moves back at walking speed
                gy = ycon + (yoff - ycon) * (u / 0.6)
                if u < 0.10:                              # heel strike -> foot flat, pivot on the heel tip
                    ang = -10 * (1 - u / 0.10)
                    piv = heel + Vector((dxr, gy, 0))
                    R = Quaternion((1, 0, 0), math.radians(ang))
                    loc = piv + R @ (ankle - heel)
                elif u < 0.36:
                    ang = 0; R = Quaternion(); loc = ankle + Vector((dxr, gy, 0))
                else:                                     # heel rises, pivot on the ball
                    ang = 38 * ((u - 0.36) / 0.24) ** 1.3
                    piv = ball + Vector((dxr, gy, 0)) + Vector((0, ball.y - heel.y, 0)) * 0
                    piv = Vector((ball.x + dxr, ball.y + gy, ball.z))
                    R = Quaternion((1, 0, 0), math.radians(ang))
                    loc = piv + R @ (ankle - ball)
            else:                                         # swing: arc forward, around the standing foot
                w = (u - 0.6) / 0.4; e = w * w * (3 - 2 * w)
                gy = yoff + (ycon - yoff) * e
                ang = 38 * (1 - e) ** 1.5 - 10 * smoothstep(0.6, 1.0, w)
                lift = 0.065 * math.sin(math.pi * w) ** 1.2
                out = sx * 0.07 * math.sin(math.pi * w)
                R = Quaternion((1, 0, 0), math.radians(ang))
                # position so that the toe-off pivot / contact pivot match the stance ends
                b_off = Vector((ball.x + dxr + out, ball.y + gy, ball.z + lift))
                loc_ball = b_off + R @ (ankle - ball)
                h_off = Vector((heel.x + dxr + out, heel.y + gy, heel.z + lift))
                loc_heel = h_off + R @ (ankle - heel)
                loc = loc_ball * (1 - e) + loc_heel * e
            key_ctrl(CTRL[s]['ft'], f, loc, R @ q0)
            # toes bend at push-off
            tb = rig.pose.bones[P + s + 'ToeBase']
            tang = -min(ang, 38) * 0.75 if (0.36 <= u < 0.62) else 0
            pb_rot_arm(tb, qarm([('X', tang)])); tb.keyframe_insert('rotation_quaternion', frame=f, group=tb.name)
    key_face(head, 0, smile=0.3, blink=0); key_face(head, n, smile=0.3, blink=0)

def anim_welcome(rig, head, n=90):
    B = base_pose(rig); full = neutral_full(rig, B)
    def pose(raise_, wave, bow):
        p = dict(full)
        p['RightShoulder'] = qarm([('Y', 6 * raise_)])
        p['RightArm'] = qarm([('Y', 62 * raise_), ('X', -22 * raise_)]) @ B['RightArm']
        p['RightForeArm'] = qarm([('X', -105 * raise_), ('Y', -12 * raise_), ('Z', wave * raise_)]) @ B['RightForeArm']
        p['RightHand'] = qarm([('X', 10 * raise_), ('Y', 0.4 * wave * raise_)]) @ B['RightHand']
        p.update({k: v for k, v in curl_spec(rig, 'Right', 14 * (1 - raise_) + 4 * raise_, 8).items()})
        p['Spine'] = qarm([('X', 6 * bow)]); p['Spine1'] = qarm([('X', 6 * bow)]); p['Spine2'] = qarm([('X', 4 * bow), ('Z', -3 * raise_)])
        p['Neck'] = qarm([('X', 5 * bow)]); p['Head'] = qarm([('X', 6 * bow), ('Y', -4 * raise_), ('Z', -4 * raise_)])
        p['Hips'] = qarm([('X', -2 * bow)])
        return p
    keys = [(0, 0, 0, 0), (14, 0.85, 0, 0), (20, 1, 8, 0), (26, 1, -14, 0), (32, 1, 14, 0), (38, 1, -14, 0), (44, 1, 14, 0),
            (50, 1, 0, 0.2), (58, 0.45, 0, 1), (68, 0.1, 0, 1), (78, 0, 0, 0.3), (90, 0, 0, 0)]
    for f, r, w, b in keys:
        apply_pose(rig, pose(r, w, b), f, loc=(0, 0.012 * b, -0.008 * b))
    plant_feet([0, n])
    key_face(head, 0, smile=0.25, browUp=0, blink=0); key_face(head, 12, smile=1.0, browUp=0.6); key_face(head, 46, smile=1.0, browUp=0.4)
    key_face(head, 70, smile=0.9, browUp=0); key_face(head, n, smile=0.25, browUp=0, blink=0)
    key_blink(head, 60)

def anim_tablet(rig, head, folder, tab, n=90):
    B = base_pose(rig); full = neutral_full(rig, B)
    for f in (0, n): apply_pose(rig, full, f)
    for f in (30, 62):
        p = dict(full); p['Spine2'] = qarm([('X', 2)]); p['Head'] = qarm([('X', 9), ('Z', -6)]); p['Neck'] = qarm([('X', 4)])
        p.update(curl_spec(rig, 'Right', 22, 10))
        apply_pose(rig, p, f)
    plant_feet([0, n])
    # target: tablet portrait in front of the chest, screen to camera (-Y)
    hb = rig.data.bones[P + 'LeftHand']; Mrest = hb.matrix_local
    tco = verts_np(tab.data); tw = np.array([list(tab.matrix_world @ Vector(c)) for c in tco]); tc = Vector(tw.mean(0))
    Rz = Matrix.Rotation(math.radians(90), 4, 'Z') @ Matrix.Rotation(math.radians(-8), 4, 'Y')
    want_c = Vector((0.03, -0.36, 1.22))
    hand_w = want_c - (Rz.to_3x3() @ (tc - Mrest.translation))
    qh = (Rz @ Mrest).to_quaternion()
    hl = CTRL['Left']['ht']; q0 = Mrest.to_quaternion(); l0 = Mrest.translation.copy()
    key_ctrl(hl, 0, l0, q0); key_ctrl(hl, 30, hand_w, qh); key_ctrl(hl, 62, hand_w + Vector((0, 0, 0.01)), qh); key_ctrl(hl, n, l0, q0)
    # right hand supports the far edge of the tablet
    hr = CTRL['Right']['ht']; rb = rig.data.bones[P + 'RightHand']; Rr = rb.matrix_local
    edge = want_c + Vector((-0.10, 0.012, -0.05))
    qr = (Matrix.Rotation(math.radians(-80), 4, 'Z') @ Matrix.Rotation(math.radians(-40), 4, 'Y') @ Rr).to_quaternion()
    key_ctrl(hr, 0, Rr.translation, Rr.to_quaternion()); key_ctrl(hr, 30, edge, qr); key_ctrl(hr, 62, edge + Vector((0, 0, 0.01)), qr); key_ctrl(hr, n, Rr.translation, Rr.to_quaternion())
    for s, (a, b) in (('Left', (0, 0)), ('Right', (0, 0))):
        for f, v in ((0, 0), (8, 0.25), (30, 1), (62, 1), (82, 0.25), (n, 0)): key_infl(rig, s, f, v)
    key_face(head, 0, smile=0.25, browUp=0); key_face(head, 30, smile=0.8, browUp=0.4); key_face(head, 62, smile=0.8, browUp=0.2); key_face(head, n, smile=0.25, browUp=0)
    key_blink(head, 70)

def anim_talk(rig, head, n=120):
    B = base_pose(rig); full = neutral_full(rig, B)
    beats = [(0, 0, 0, 0), (16, 1, 8, -4), (32, 0.6, -6, 5), (48, 1, 10, 2), (64, 0.4, -4, -6), (80, 0.9, 6, 4), (96, 0.5, -8, 0), (110, 0.2, 2, -2), (120, 0, 0, 0)]
    for f, g, nod, tilt in beats:
        p = dict(full)
        p['RightArm'] = qarm([('X', -18 * g), ('Y', 8 * g)]) @ B['RightArm']
        p['RightForeArm'] = qarm([('X', -62 * g), ('Z', 10 * g * (1 if nod > 0 else -1))]) @ B['RightForeArm']
        p['RightHand'] = qarm([('Y', -18 * g), ('X', 8 * g)]) @ B['RightHand']
        p.update(curl_spec(rig, 'Right', 14 - 8 * g, 8))
        p['Head'] = qarm([('X', nod * 0.5), ('Y', tilt)]); p['Neck'] = qarm([('X', nod * 0.3), ('Z', tilt * 0.6)])
        p['Spine2'] = qarm([('Z', -3 * g), ('X', 1.5 * g)]); p['Hips'] = qarm([('Y', 1.2 * sinf(f / n))])
        apply_pose(rig, p, f, loc=(0.008 * sinf(f / n), 0, -0.003))
    plant_feet([0, n])
    rng = np.random.default_rng(4)
    key_face(head, 0, mouthOpen=0, smile=0.3, browUp=0, blink=0)
    f = 6
    while f < 108:
        if (f // 26) % 2 == 1 and rng.random() < 0.3: key_face(head, f, mouthOpen=0.05); f += 6; continue
        key_face(head, f, mouthOpen=float(rng.uniform(0.35, 0.85))); key_face(head, f + 3, mouthOpen=float(rng.uniform(0.05, 0.25))); f += int(rng.integers(5, 8))
    key_face(head, 112, mouthOpen=0); key_face(head, n, mouthOpen=0, smile=0.3, browUp=0, blink=0)
    key_face(head, 30, browUp=0); key_face(head, 38, browUp=0.8); key_face(head, 52, browUp=0); key_face(head, 60, smile=0.6); key_face(head, 90, smile=0.3)
    key_blink(head, 24); key_blink(head, 74)

def anim_turn(rig, head, n=27, sign=1):
    B = base_pose(rig); full = neutral_full(rig, B); feet = rest_feet()
    for f in range(0, n + 1, 3):
        t = f / n; e = t * t * (3 - 2 * t)
        p = dict(full)
        p['Hips'] = qarm([('Z', sign * 90 * e)])
        lead = smoothstep(0.0, 0.6, t)
        p['Spine2'] = qarm([('Z', sign * 8 * math.sin(math.pi * t))]); p['Head'] = qarm([('Z', sign * 10 * math.sin(math.pi * min(1, t * 1.3)))])
        apply_pose(rig, p, f, loc=(0, 0, -0.012 * math.sin(math.pi * t)))
    # feet: the inner foot pivots, the outer foot steps round in an arc
    first, second = ('Left', 'Right') if sign > 0 else ('Right', 'Left')
    for s, (t0, t1) in ((first, (0.0, 0.55)), (second, (0.4, 1.0))):
        A0, q0 = feet[s]
        for f in range(0, n + 1):
            t = f / n; w = smoothstep(t0, t1, t)
            ang = sign * 90 * w
            R = Quaternion((0, 0, 1), math.radians(ang))
            loc = R @ A0
            loc.z += 0.05 * math.sin(math.pi * w) if 0 < w < 1 else 0
            key_ctrl(CTRL[s]['ft'], f, loc, R @ q0)
    key_face(head, 0, smile=0.25, blink=0); key_blink(head, 6); key_face(head, n, smile=0.25, blink=0)

def stage_animation(rig, head, shoes, folder, tab):
    setup_controls(rig, shoes)
    scene = bpy.context.scene; scene.render.fps = FPS
    sk = head.data.shape_keys
    made = []
    for name, n in CLIPS:
        scene.frame_start, scene.frame_end = 0, n
        a, sa = new_clip(rig, head, name)
        for pb in rig.pose.bones: pb.rotation_mode = 'QUATERNION'
        {'Idle': lambda: anim_idle(rig, head, n), 'Walk': lambda: anim_walk(rig, head, shoes, n),
         'Welcome': lambda: anim_welcome(rig, head, n), 'TabletShow': lambda: anim_tablet(rig, head, folder, tab, n),
         'Talk': lambda: anim_talk(rig, head, n), 'TurnLeft': lambda: anim_turn(rig, head, n, 1),
         'TurnRight': lambda: anim_turn(rig, head, n, -1)}[name]()
        bake_clip(rig, n, arms=(name == 'TabletShow'))
        made.append((name, a, sa)); log('clip', name, n + 1, 'frames')
    # remove helper constraints/controls
    for pb in rig.pose.bones:
        for c in list(pb.constraints): pb.constraints.remove(c)
    for s in CTRL:
        for e in CTRL[s].values(): bpy.data.objects.remove(e)
    # NLA tracks named after the clips (rig + face) so the exporter merges them by name
    rig.animation_data.action = None; sk.animation_data.action = None
    for name, a, sa in made:
        tr = rig.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, a); st.name = name
        tr2 = sk.animation_data.nla_tracks.new(); tr2.name = name; st2 = tr2.strips.new(name, 0, sa); st2.name = name
        tr.mute = tr2.mute = True
    for pb in rig.pose.bones:
        pb.rotation_quaternion = Quaternion(); pb.location = Vector()
    return made

# ------------------------------------------------------------------ 7. export
def export_glb(path, objs, rig):
    sel_only(objs + [rig], rig)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT', export_image_format='AUTO',
        export_skins=True, export_all_influences=False, export_morph=True, export_morph_normal=False,
        export_animations=True, export_animation_mode='ACTIONS', export_nla_strips=True, export_force_sampling=True,
        export_frame_step=1, export_anim_slide_to_zero=True, export_optimize_animation_size=True,
        export_def_bones=False, export_lights=False, export_cameras=False, export_extras=False)

def build_all():
    import time; t0 = time.time()
    src, eyes, rig, L = stage1()
    dress = make_dress(src, L); stock = make_stockings(src, L); head, body = make_body_parts(src, eyes, L)
    shoes = make_shoes(stock)
    head, body = make_head_body_final(head, body, eyes)
    hat = make_hat(head); hair = make_hair(head, dress, body, hat)
    folder, tab = make_props(rig)
    add_secondary_bones(rig, L)
    weight_all(src, rig, L, dress, stock, shoes, head, body, hair, hat)
    seam_normals(src, [head, body, stock])
    make_morphs(head, L)
    bpy.data.objects.remove(src)
    stage_materials(head, body, hair, dress, stock, shoes, hat, folder, tab, L)
    if STAGE < 6: return
    stage_animation(rig, head, shoes, folder, tab)
    objs = [body, head, hair, hat, dress, stock, shoes, folder, tab]
    for o in objs:
        if o not in (folder, tab): o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.update()
        other = bpy.data.meshes.get(o.name)
        if other is not None and other != o.data: other.name = '_' + o.name
        o.data.name = o.name
    export_glb(os.path.join(OUT, 'mayla_raw.glb'), objs, rig)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'mayla.blend'))
    log('built in %.0fs' % (time.time() - t0))

if __name__ == '__main__' and not globals().get('NO_MAIN'):
    build_all()
