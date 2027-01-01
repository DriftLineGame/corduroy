"""Skier and snowboarder: CC0 human face and hands, tailored outerwear, modelled gear, one skinned mesh.

blender -b --factory-startup --python rider.py -- skier|boarder [review DIR] [bake] [size N]
Every surface carries a palette slot in its second UV set, so one mesh can wear any colours.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from mathutils.kdtree import KDTree

A = args()
KIND = 'boarder' if 'boarder' in A else 'skier'
BOARD = KIND == 'boarder'
SRC = os.environ.get('HUMAN_BLEND', os.path.join(CACHE, 'human_base_meshes_bundle.blend'))
SLOTS = ['skin', 'jacketA', 'jacketB', 'pants', 'trim', 'glove', 'helmet', 'lens', 'frame', 'boot', 'bootB', 'metal', 'gearA', 'gearB', 'dark', 'base']
S = {n: i for i, n in enumerate(SLOTS)}
LOOK = dict(skin='#2c3a48', jacketA='#1f6f8b', jacketB='#e8b23a', pants='#2a2f38', trim='#15171a', glove='#24262a', helmet='#e9e6df', lens='#d9772e', frame='#17191c',
            boot='#33373d', bootB='#c9472a', metal='#a9adb1', gearA='#c8402a', gearB='#f0ece2', dark='#141517', base='#1a1b1d')
if BOARD:
    LOOK.update(jacketA='#a8443a', jacketB='#33404f', pants='#8a7a5c', helmet='#2c3036', lens='#4aa3a8', boot='#4a4038', bootB='#20201f', gearA='#e0b84a', gearB='#2f5a63')
ROUGH = dict(skin=.55, jacketA=.62, jacketB=.62, pants=.72, trim=.5, glove=.6, helmet=.28, lens=.08, frame=.4, boot=.36, bootB=.4, metal=.3, gearA=.22, gearB=.24, dark=.6, base=.3)

sc = reset()
MAT = {}


def mat(slot):
    if slot not in MAT:
        soft = slot in ('jacketA', 'jacketB', 'pants', 'glove')
        MAT[slot] = surface('s_' + slot, LOOK[slot], ROUGH[slot], .85 if slot == 'metal' else 0, grime=.18 if soft else .3, bump=.22 if soft else 0, bump_scale=210 if slot != 'pants' else 260)
        MAT[slot]['slot'] = slot
    return MAT[slot]


# ---------------------------------------------------------------- body
with bpy.data.libraries.load(SRC) as (a, b):
    b.objects = [n for n in a.objects if n == ('GEO-body_female_realistic' if BOARD else 'GEO-body_male_realistic')]
body = b.objects[0]
link(body)
bpy.context.view_layer.update()
body.data = body.data.copy()
body.data.transform(body.matrix_world)
body.matrix_world = Matrix.Identity(4)
for m in list(body.modifiers):
    body.modifiers.remove(m)
xs = [v.co.x for v in body.data.vertices]
LIFTZ = .032
body.data.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, 0, LIFTZ)))
kx, kz = (.955, .972) if BOARD else (1, 1)


def J(x, y, z):
    return Vector((x * kx, y, z * kz + LIFTZ))


JT = {
    'hips': J(0, -.005, .90), 'spine': J(0, -.005, 1.02), 'chest': J(0, .01, 1.17), 'neck': J(0, .025, 1.395), 'head': J(0, -.005, 1.475), 'top': J(0, -.01, 1.69),
    'shoulder': J(.03, .02, 1.36), 'upperarm': J(.165, .012, 1.345), 'forearm': J(.295, .010, 1.08), 'hand': J(.368, -.050, .885), 'fingers': J(.425, -.115, .73),
    'thigh': J(.095, -.012, .875), 'shin': J(.135, .008, .475), 'foot': J(.172, .052, .095), 'toe': J(.172, -.13, .03),
}
JT['foot'].z = .095 + LIFTZ
JT['toe'].z = LIFTZ


def side(v, s):
    return Vector((v.x * s, v.y, v.z))


arm = bpy.data.armatures.new('rig')
rig = link(bpy.data.objects.new('rig', arm))
active(rig)
bpy.ops.object.mode_set(mode='EDIT')


def bone(n, h, t, parent=None, roll=None):
    e = arm.edit_bones.new(n)
    e.head, e.tail = h, t
    if parent:
        e.parent = arm.edit_bones[parent]
    e.align_roll(roll or Vector((0, -1, 0)))
    return e


bone('root', Vector((0, 0, 0)), Vector((0, 0, .2)))
bone('hips', JT['hips'], JT['spine'], 'root')
bone('spine', JT['spine'], JT['chest'], 'hips')
bone('chest', JT['chest'], JT['neck'], 'spine')
bone('neck', JT['neck'], JT['head'], 'chest')
bone('head', JT['head'], JT['top'], 'neck')
for s, x in (('L', 1), ('R', -1)):
    bone('shoulder.' + s, side(JT['shoulder'], x), side(JT['upperarm'], x), 'chest')
    bone('upperarm.' + s, side(JT['upperarm'], x), side(JT['forearm'], x), 'shoulder.' + s)
    bone('forearm.' + s, side(JT['forearm'], x), side(JT['hand'], x), 'upperarm.' + s)
    bone('hand.' + s, side(JT['hand'], x), side(JT['fingers'], x), 'forearm.' + s)
    bone('thigh.' + s, side(JT['thigh'], x), side(JT['shin'], x), 'hips')
    bone('shin.' + s, side(JT['shin'], x), side(JT['foot'], x), 'thigh.' + s)
    bone('foot.' + s, side(JT['foot'], x), side(JT['toe'], x), 'shin.' + s, Vector((0, 0, 1)))
if BOARD:
    bone('board', Vector((0, 0, 0)), Vector((0, -.2, 0)), 'root', Vector((0, 0, 1)))
bpy.ops.object.mode_set(mode='OBJECT')

active(body)
body.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
bad = sum(1 for v in body.data.vertices if not v.groups)
print('RIG unweighted', bad)


def seg_dist(p, a, b):
    d = b - a
    t = max(0, min(1, (p - a).dot(d) / d.length_squared))
    return (p - a - d * t).length, t


# ---------------------------------------------------------------- outerwear from the body surface
def garment(name, keep, offset, subdiv=1, smooth_it=6, snap=None):
    """Copy the chosen faces, push them off the skin and relax them."""
    me = body.data.copy()
    o = link(bpy.data.objects.new(name, me))
    for vg in body.vertex_groups:
        o.vertex_groups.new(name=vg.name)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
    # drop stray islands
    bm.verts.ensure_lookup_table()
    left, best = set(bm.verts), []
    while left:
        st = [left.pop()]
        isl = list(st)
        while st:
            v = st.pop()
            for e in v.link_edges:
                w = e.other_vert(v)
                if w in left:
                    left.discard(w); st.append(w); isl.append(w)
        if len(isl) > len(best):
            best = isl
    bs = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in bs], context='VERTS')
    bm.normal_update()
    if snap:
        for v in bm.verts:
            if any(e.is_boundary for e in v.link_edges):
                v.co = snap(v.co)
    for v in bm.verts:
        v.co += v.normal * offset(v.co)
    bnd = {v for e in bm.edges if e.is_boundary for v in (e.verts)}
    for _ in range(smooth_it):
        new = {v: v.co.lerp(sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges), .5) for v in bm.verts if v not in bnd}
        for v, c in new.items():
            v.co = c
    bm.to_mesh(me)
    bm.free()
    if subdiv:
        active(o)
        m = o.modifiers.new('s', 'SUBSURF')
        m.levels = subdiv
        bpy.ops.object.modifier_apply(modifier='s')
    return o


SH, EL, WR = JT['upperarm'], JT['forearm'], JT['hand']


def arm_t(p):
    """0 at the shoulder, 1 at the elbow, 2 at the wrist, or None if the point is not on an arm."""
    q = Vector((abs(p.x), p.y, p.z))
    d1, t1 = seg_dist(q, SH, EL)
    d2, t2 = seg_dist(q, EL, WR + (WR - EL) * .4)
    if q.x < .185 * kx or min(d1, d2) > .085:
        return None
    return t1 if d1 < d2 else 1 + t2 * 1.4


def smoothstep(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


HEM = (.800 if not BOARD else .775) * kz + LIFTZ
ANK = (.155 if not BOARD else .125) + LIFTZ
TOP = 1.452 * kz + LIFTZ


def waist(z, off):
    """Middle and half sizes of the trunk at a height, arms left out, with room for the clothes."""
    near = [v.co for v in body.data.vertices if abs(v.co.z - z) < .022 and abs(v.co.x) < .185 * kx and arm_t(v.co) is None]
    xs_, ys_ = [abs(c.x) for c in near], [c.y for c in near]
    return Vector((0, (min(ys_) + max(ys_)) / 2, z)), max(xs_) + off, (max(ys_) - min(ys_)) / 2 + off


def rings(rows, nu=40, exp=2.35):
    """Closed tube through rows of (centre, half width, half depth, axis)."""
    vs, fs = [], []
    for c, hw_, hd, ax in rows:
        ax = ax.normalized()
        x_ = Vector((1, 0, 0)) - ax * ax.x
        x_.normalize()
        y_ = ax.cross(x_)
        for i in range(nu):
            a = 2 * math.pi * i / nu
            co, si = math.cos(a), math.sin(a)
            vs.append(c + x_ * hw_ * abs(co) ** (2 / exp) * (1 if co > 0 else -1) + y_ * hd * abs(si) ** (2 / exp) * (1 if si > 0 else -1))
    n = len(rows)
    fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(n - 1) for i in range(nu)]
    fs += [tuple(range(nu - 1, -1, -1)), tuple(range((n - 1) * nu, n * nu))]
    return vs, fs


def along(pts, n):
    """Even steps along a smooth line through (point, radius) pairs."""
    out = []
    for k in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
        for i in range(n):
            t = i / n
            f = lambda a_, b_, c_, d_: .5 * ((2 * b_) + (c_ - a_) * t + (2 * a_ - 5 * b_ + 4 * c_ - d_) * t * t + (3 * b_ - a_ - 3 * c_ + d_) * t ** 3)
            out.append((f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])))
    out.append(pts[-1])
    return out


def limb(pts, n=8, nu=28):
    L = along(pts, n)
    return rings([(c, r, r, (L[min(i + 1, len(L) - 1)][0] - L[max(i - 1, 0)][0])) for i, (c, r) in enumerate(L)], nu, 2.1)


def sew(name, shapes, voxel, relax, press):
    """Melt closed shapes into one piece of clothing, relax the seams, then press folds into it along its surface."""
    vs, fs = [], []
    for v_, f_ in shapes:
        k = len(vs)
        vs += v_
        fs += [tuple(i + k for i in q) for q in f_]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in vs], [], fs)
    o = link(bpy.data.objects.new(name, me))
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    active(o)
    m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier='r')
    m = o.modifiers.new('s', 'SMOOTH'); m.factor = .5; m.iterations = relax
    bpy.ops.object.modifier_apply(modifier='s')
    me = o.data
    new = [v.co + v.normal * press(v.co, v.normal) for v in me.vertices]
    for v, c in zip(me.vertices, new):
        v.co = c
    return o


from mathutils import noise as mnoise


def fold(p, sx, sz, seed):
    return mnoise.noise(Vector((p.x * sx + seed, p.y * sx, p.z * sz + seed * 1.7)))


def press_j(p, n):
    t = arm_t(p)
    if t is not None:
        puff = 0 if BOARD else .0045 * (abs(math.sin(t * math.pi * 2.6)) ** .6 - .6)
        bend = math.exp(-((t - 1) / .22) ** 2)
        return puff + (.0045 + .005 * bend) * fold(p, 9, 26, 3.1)
    z = (p.z - LIFTZ) / kz
    puff = 0 if BOARD else .0060 * (abs(math.sin((z - .745) * math.pi / .094)) ** .6 - .6) * smoothstep(1.42, 1.36, z)
    return puff + (.0055 + (.004 if BOARD else 0)) * fold(p, 7, 17, 7.7) * smoothstep(1.47, 1.40, z)


def press_p(p, n):
    z = p.z - LIFTZ
    knee = math.exp(-((z - .47) / .09) ** 2)
    stack = smoothstep(.34, .16, z)
    return (.005 + .005 * knee) * fold(p, 9, 18, 1.3) + .0045 * stack * math.sin(z * 120 + 1.2 * fold(p, 4, 2, 9))


bag = .007 if BOARD else 0
trunk = []
for z, off in ((.66, .044), (.74, .044), (.82, .043), (.90, .041), (.98, .038), (1.06, .038), (1.14, .037), (1.22, .035), (1.30, .030)):
    z = z * kz + LIFTZ
    c, w_, d_ = waist(max(z, .84 * kz + LIFTZ), off + bag)
    c.z = z
    trunk.append([c, min(w_, .215 * kx + bag), d_, Vector((0, 0, 1))])
# evened out from ring to ring, so nothing bulges or pinches
for _ in range(3):
    w2 = [(trunk[max(i - 1, 0)][1] + 2 * r[1] + trunk[min(i + 1, len(trunk) - 1)][1]) / 4 for i, r in enumerate(trunk)]
    d2 = [(trunk[max(i - 1, 0)][2] + 2 * r[2] + trunk[min(i + 1, len(trunk) - 1)][2]) / 4 for i, r in enumerate(trunk)]
    y2 = [(trunk[max(i - 1, 0)][0].y + 2 * r[0].y + trunk[min(i + 1, len(trunk) - 1)][0].y) / 4 for i, r in enumerate(trunk)]
    for r, w_, d_, y_ in zip(trunk, w2, d2, y2):
        r[1], r[2], r[0].y = w_, d_, y_
for z, w_, d_, y_ in ((1.355, .150, .104, .012), (1.395, .098, .090, .014), (1.43, .084, .088, .004), (1.50, .081, .088, -.006)):
    trunk.append([Vector((0, y_, z * kz + LIFTZ)), w_ * kx + bag * .3, d_ + bag * .3, Vector((0, -.12, 1))])
shapes = [rings([tuple(r) for r in trunk], 48)]
for sx in (1, -1):
    ax_ = (WR - EL).normalized()
    pts = [(J(.055, .016, 1.325), .070), (J(.135, .014, 1.325), .076), (SH.lerp(EL, .18), .074), (SH.lerp(EL, .62), .068), (EL, .066), (EL.lerp(WR, .5), .062), (WR - ax_ * .01, .056), (WR + ax_ * .05, .055)]
    shapes.append(limb([(side(p, sx), r + bag * .45) for p, r in pts]))
jacket = sew('jacket', shapes, .0085, 18, press_j)

shapes = []
c, w_, d_ = waist(.90 * kz + LIFTZ, .016)
shapes.append(rings([(Vector((0, c.y, z * kz + LIFTZ)), w_ * k, d_ * k, Vector((0, 0, 1))) for z, k in ((.825, .80), (.86, .96), (.90, 1), (.96, .99), (1.02, .94))], 40))
for sx in (1, -1):
    wide = .006 if BOARD else 0
    pts = [(J(.092, .004, .90), .086), (J(.100, .002, .78), .098 + wide), (J(.118, .006, .62), .090 + wide), (J(.135, .004, .475), .083 + wide), (J(.153, .026, .33), .086 + wide), (J(.168, .040, .20), .095 + wide), (Vector((JT['foot'].x, .040, ANK - .05)), .100 + wide)]
    shapes.append(limb([(side(p, sx), r) for p, r in pts]))
pants = sew('pants', shapes, .0085, 8, press_p)


def slot_by(o, fn, slots):
    o.data.materials.clear()
    for s in slots:
        o.data.materials.append(mat(s))
    for p in o.data.polygons:
        p.material_index = slots.index(fn(p.center))
        p.use_smooth = True


def jacket_slot(p):
    return 'jacketB' if p.z > YZ else 'jacketA'


def reduce(o, tgt):
    n = tris([o])
    if n <= tgt:
        return
    active(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = tgt / n
    bpy.ops.object.modifier_apply(modifier='d')


def hem(o, at, out, mine, dark, lip=.012, deep=.045, tight=.90):
    """Cut a garment off square and close the end: a turned hem, then a dark lining a little way up. Nothing can ever be seen through."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    fs = [f for f in bm.faces if mine(f.calc_center_median())]
    geom = list(set(fs) | {e for f in fs for e in f.edges} | {v for f in fs for v in f.verts})
    r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=at, plane_no=out, dist=.0005, clear_outer=True)
    edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
    vs = {v for e in edges for v in e.verts}
    mid = sum((v.co for v in vs), Vector()) / len(vs)
    for k, (move, squeeze, slot) in enumerate(((0, 1 - lip / .09, None), (-.012, 1 - lip / .05, None), (-deep, tight, dark))):
        ex = bmesh.ops.extrude_edge_only(bm, edges=edges)['geom']
        edges = [e for e in ex if isinstance(e, bmesh.types.BMEdge) and all(v in ex for v in e.verts)]
        edges = [e for e in edges if len(e.link_faces) == 1]
        for v in {v for e in edges for v in e.verts}:
            f = v.co - mid
            lift = f.dot(out)
            v.co = mid + (f - out * lift) * squeeze + out * (lift * 0 + move)
        if slot is not None:
            for f in ex:
                if isinstance(f, bmesh.types.BMFace):
                    f.material_index = slot
    for f in bmesh.ops.edgeloop_fill(bm, edges=edges)['faces']:
        f.material_index = dark
        f.smooth = False
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()


reduce(jacket, 11000)
reduce(pants, 7000)
YZ = (1.305 if BOARD else 1.300) * kz + LIFTZ
bm = bmesh.new(); bm.from_mesh(jacket.data)
# one straight line right round the body and both sleeves
bmesh.ops.bisect_plane(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], plane_co=Vector((0, 0, YZ)), plane_no=Vector((0, 0, 1)), dist=.0008)
bm.to_mesh(jacket.data); bm.free()
slot_by(jacket, jacket_slot, ['jacketA', 'jacketB', 'dark'])
slot_by(pants, lambda p: 'pants', ['pants', 'dark'])
hem(jacket, Vector((0, 0, HEM)), Vector((0, 0, -1)), lambda p: p.z < .95 and abs(p.x) < .27 and arm_t(p) is None, 2, .016, .050, .88)
hem(jacket, Vector((0, -.006, TOP)), Vector((0, -.16, 1)).normalized(), lambda p: p.z > 1.36 * kz + LIFTZ and abs(p.x) < .12, 1, .010, .030, .90)
for sx in (1, -1):
    ax_ = (side(WR, sx) - side(EL, sx)).normalized()
    hem(jacket, side(WR, sx) - ax_ * .026, ax_, lambda p: p.x * sx > .24 * kx and p.z < 1.08, 2, .010, .030, .86)
    hem(pants, Vector((0, 0, ANK)), Vector((0, 0, -1)), lambda p: p.x * sx > 0 and p.z < .5, 1, .012, .022, .78)
print('CLOTHES', tris([jacket]), tris([pants]), 'open edges', [sum(1 for e in o.data.edges if 0) for o in (jacket,)], flush=True)


# ---------------------------------------------------------------- weights
def tag(o, bone=None, src=None):
    """Weight an object fully to one bone, or copy weights from the nearest body skin."""
    o['bone'] = bone or ''
    if bone:
        o.vertex_groups.clear()
        g = o.vertex_groups.new(name=bone)
        g.add(range(len(o.data.vertices)), 1, 'REPLACE')
    return o


kd = KDTree(len(body.data.vertices))
for v in body.data.vertices:
    kd.insert(v.co, v.index)
kd.balance()
names = [g.name for g in body.vertex_groups]


def skin_from_body(o, soft=8):
    o.vertex_groups.clear()
    for n in names:
        o.vertex_groups.new(name=n)
    raw = []
    # which way the cloth faces, evened out over its folds
    near = [[] for _ in o.data.vertices]
    for e in o.data.edges:
        a, b = e.vertices
        near[a].append(b); near[b].append(a)
    face = [v.normal.copy() for v in o.data.vertices]
    for _ in range(6):
        face = [(f + sum((face[j] for j in near[i]), Vector())).normalized() for i, f in enumerate(face)]
    for v in o.data.vertices:
        acc = {}
        # only skin facing the same way counts, so the side of the jacket never sticks to the arm hanging beside it
        found = [(1 / (d + .012) ** 2 * max(0, body.data.vertices[i].normal.dot(face[v.index]) - .15) ** 2, i) for _, i, d in kd.find_n(v.co, 60)]
        found = sorted(found, reverse=True)[:soft]
        if not found or found[0][0] <= 0:
            found = [(1 / (d + .012) ** 2, i) for _, i, d in kd.find_n(v.co, soft)]
        for w, i in found:
            for g in body.data.vertices[i].groups:
                acc[g.group] = acc.get(g.group, 0) + g.weight * w
        t = sum(acc.values()) or 1
        raw.append({k: x / t for k, x in acc.items()})
    # smooth weights over the cloth so folds move together
    nb = [[] for _ in raw]
    for e in o.data.edges:
        a, b = e.vertices
        nb[a].append(b); nb[b].append(a)
    for _ in range(5):
        new = []
        for i, w in enumerate(raw):
            acc = {k: x * .5 for k, x in w.items()}
            for j in nb[i]:
                for k, x in raw[j].items():
                    acc[k] = acc.get(k, 0) + x * .5 / len(nb[i])
            new.append(acc)
        raw = new
    for i, w in enumerate(raw):
        top = sorted(w.items(), key=lambda t: -t[1])[:4]
        s = sum(x for _, x in top)
        for k, x in top:
            o.vertex_groups[k].add([i], x / s, 'REPLACE')


def steer(o, fn):
    """Put weights worked out by hand over the ones copied from the body: fn gives (share, {bone: weight}) or None."""
    for v in o.data.vertices:
        r = fn(v.co)
        if not r or r[0] <= 0:
            continue
        k, mine = r
        w = {names[g.group]: g.weight * (1 - k) for g in v.groups}
        for n, x in mine.items():
            w[n] = w.get(n, 0) + x * k
        top = sorted(w.items(), key=lambda t: -t[1])[:4]
        t_ = sum(x for _, x in top)
        for g in [g.group for g in v.groups]:
            o.vertex_groups[g].remove([v.index])
        for n, x in top:
            if x > .002:
                o.vertex_groups[n].add([v.index], x / t_, 'REPLACE')


def drape_j(p):
    t = arm_t(p)
    if t is not None:
        s_ = '.L' if p.x > 0 else '.R'
        return (smoothstep(1.25, 1.6, t), {'forearm' + s_: 1}) if t > 1.25 else None
    z = (p.z - LIFTZ) / kz
    if z > 1.36:
        k = smoothstep(1.38, 1.46, z) * .22
        return smoothstep(1.36, 1.40, z), {'neck': k, 'chest': 1 - k}
    if z < 1.04:
        # the skirt hangs from the hips and is only nudged by the legs under it
        k = .55 * smoothstep(.92, .74, z)
        q = smoothstep(-.06, .06, p.x)
        up = smoothstep(.94, 1.04, z)
        return smoothstep(1.04, .96, z), {'hips': (1 - k) * (1 - up), 'spine': up, 'thigh.L': k * q, 'thigh.R': k * (1 - q)}
    return None


def drape_p(p):
    s_ = '.L' if p.x > 0 else '.R'
    z = p.z - LIFTZ
    return (1, {'shin' + s_: 1}) if z < .33 else None


skin_from_body(jacket)
skin_from_body(pants)
steer(jacket, drape_j)
steer(pants, drape_p)
PIECES = [jacket, pants]


def add(o, bone=None):
    if bone:
        tag(o, bone)
    else:
        skin_from_body(o)
    PIECES.append(o)
    return o


def grid(fn, nu, nv, m, closed_u=False, thick=0.0, bone=None, name='grid', smooth=60):
    vs = [fn(i / (nu if closed_u else nu - 1), j / (nv - 1)) for j in range(nv) for i in range(nu)]
    fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu if closed_u else nu - 1)]
    o = mesh(name, vs, fs)
    ex = []
    if thick:
        def sol(o):
            k = o.modifiers.new('s', 'SOLIDIFY'); k.thickness = thick; k.offset = -1
        ex = [sol]
    finish(o, mat(m), 0, 1, 'x', smooth, ex)
    return add(o, bone) if bone is not None else o


# ---------------------------------------------------------------- head: neck warmer over the nose, helmet, goggles
HC = JT['head'] + Vector((0, -.006, .098 * kz))
hs = 0.97 if BOARD else 1.0
# height from the middle of the head: how far it reaches to the front, to each side and to the back
HEAD = [(.100, .040, .038, .046), (.085, .068, .060, .074), (.060, .092, .078, .096), (.030, .103, .085, .104), (0, .107, .087, .106), (-.020, .111, .087, .104), (-.040, .113, .085, .100),
        (-.060, .110, .081, .094), (-.080, .104, .075, .087), (-.098, .096, .069, .081), (-.114, .081, .063, .073), (-.130, .068, .062, .070), (-.148, .063, .062, .068), (-.166, .062, .062, .067), (-.184, .058, .058, .062)]


def head_at(a, z, r=0):
    """Point on the cloth of the head: a = 0 in front."""
    k = max(1, next((n for n in range(len(HEAD)) if HEAD[n][0] <= z), len(HEAD) - 1))
    p0, p1, p2, p3 = HEAD[max(k - 2, 0)], HEAD[k - 1], HEAD[k], HEAD[min(k + 1, len(HEAD) - 1)]
    t = max(0, min(1, (p1[0] - z) / (p1[0] - p2[0])))
    F, W, B = (.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t ** 3) for n in (1, 2, 3))
    co, si = math.cos(a), math.sin(a)
    # a soft nose under the cloth
    F += .013 * math.exp(-(a / .20) ** 2) * math.exp(-((z + .036) / .020) ** 2)
    # the cloth gathers in a few easy folds round the neck
    r += .0032 * smoothstep(-.085, -.125, z) * math.sin(z * 205 + 1.1 * math.sin(a * 2 + .5))
    return HC + Vector((si * (W * hs + r), -co * ((F if co > 0 else B) * hs + r), z * kz))


o = grid(lambda u, v: head_at(u * 2 * math.pi, .100 - .284 * v), 56, 44, 'skin', True, 0, None, 'buff')
for v in o.data.vertices:
    z = (v.co.z - HC.z) / kz
    k = smoothstep(-.150, -.085, z)
    for n, w in (('head', k), ('neck', 1 - k)):
        if w > .001:
            (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([v.index], w, 'REPLACE')
PIECES.append(o)


def shell(r, th, ph):
    """Helmet surface: th around (0 = front), ph from crown (0) down."""
    d = Vector((math.sin(ph) * math.sin(th), -math.sin(ph) * math.cos(th), math.cos(ph)))
    back = max(0, -math.cos(th)) * math.sin(ph)
    return HC + Vector((d.x * (.093 + r), d.y * (.113 + r) + back * .006, d.z * (.112 + r) - .002)) * 1.0


def brim(th):
    # the front edge sits on the goggles, the sides come down level with the strap, the back covers the skull
    c = math.cos(th)
    return math.radians(74 + 24 * smoothstep(.56, .10, c) + 12 * smoothstep(-.2, -.95, c))


def helmet_fn(r):
    def f(u, v):
        th = u * 2 * math.pi
        ph = max(.0005, v * brim(th))
        k = r - .0035 * smoothstep(.90, 1, v)
        # a low raised panel down the middle
        side_ = abs(math.sin(th) * math.sin(ph))
        k += .0035 * smoothstep(.40, .33, side_) * smoothstep(.02, .25, v) * smoothstep(1, .86, v)
        return shell(k * hs, th, ph)
    return f


grid(helmet_fn(.0285), 72, 26, 'helmet', True, .010, 'head', 'helmet')
# the rim: a thin soft edge all the way round
add(tube([(lambda p: (p.x, -p.y, p.z))(shell(.0235 * hs, 2 * math.pi * i / 72, brim(2 * math.pi * i / 72) + .012)) for i in range(72)], .0042, mat('dark'), 'x', 6, 0, cyclic=True), 'head')
for sx in (-1, 1):
    for th, p0, p1 in ((.36, .50, .98), (.72, .62, 1.06), (2.50, .62, 1.10)):
        # vents: slim slots that run front to back
        def vent(u, v, th=th, p0=p0, p1=p1, sx=sx):
            a = u * 2 * math.pi
            q = math.sin(v * math.pi / 2)
            ph = (p0 + p1) / 2 + math.sin(a) * q * (p1 - p0) / 2
            w = .0062 * abs(math.cos(a)) ** .7 * (1 if math.cos(a) > 0 else -1) * q
            return shell((.0292 + .0036 * (1 if th == .36 else 0) + .0006 * math.cos(v * math.pi / 2)) * hs, sx * (th * (.72 + .28 * math.sin(ph)) + w / (.12 * math.sin(ph))), ph)
        grid(vent, 20, 4, 'dark', True, 0, 'head', 'vent')


def liner(u, v):
    """Padding that hangs from the shell over the ears and round the back of the neck."""
    th = math.radians(60 + 240 * u)
    c = math.cos(th)
    ear = math.exp(-((abs(math.pi - th) - math.radians(88)) / math.radians(26)) ** 2)
    ph0 = brim(th) - .10
    ph1 = math.radians(113 + 21 * ear) * 1
    end = smoothstep(0, .07, u) * smoothstep(1, .93, u)
    a = v * math.pi
    ph = ph0 + (max(ph1, ph0 + .12) - ph0) * (.5 - .5 * math.cos(a)) * (.45 + .55 * end)
    return shell((.006 + .0165 * math.sin(a) ** .55 * (.55 + .45 * end)) * hs, th, ph)


grid(liner, 52, 12, 'dark', False, 0, 'head', 'liner')
# chin strap, snug under the jaw
chin = []
for i in range(25):
    a = math.radians(-82 + 164 * i / 24)
    q = math.cos(a) ** .8 if math.cos(a) > 0 else 0
    chin.append(head_at(a, -.062 - .050 * q, .0045))
add(tube([(p.x, -p.y, p.z) for p in chin], .0042, mat('dark'), 'x', 6, .0), 'head')
b0 = head_at(math.radians(38), -.062 - .050 * math.cos(math.radians(38)) ** .8, .007)
o = box((.014, .008, .016), (b0.x, -b0.y, b0.z), mat("dark"), None, (0, 0, 0), .003)
add(o, 'head')


def gog(u, v, r):
    """Goggle face as a curved panel; u, v in -1..1 with a rounded outline."""
    n = 3.0
    k = 1 / max(1e-6, (abs(u) ** n + abs(v) ** n) ** (1 / n)) if (u or v) else 1
    m_ = max(abs(u), abs(v))
    u2, v2 = u * k * m_, v * k * m_
    an = u2 * .96
    z = HC.z - .004 + v2 * .050 * (1 - .16 * u2 * u2)
    if v2 < 0:
        # room for the nose
        z += .013 * math.exp(-(u2 / .20) ** 2) * v2 * v2
    return Vector((HC.x + math.sin(an) * (.101 + r), HC.y - .012 - math.cos(an) * (.119 + r) + v2 * v2 * .004, z))


grid(lambda u, v: gog(u * 2 - 1, v * 2 - 1, .0165), 32, 17, 'lens', False, .003, 'head', 'lens')


def gring(r, a):
    k = 1 / max(abs(math.cos(a)), abs(math.sin(a)))
    return gog(math.cos(a) * k, math.sin(a) * k, r)


add(tube([(p.x, -p.y, p.z) for p in (gring(.0135, 2 * math.pi * i / 72) for i in range(72))], .0070, mat('frame'), 'x', 8, 0, cyclic=True), 'head')
grid(lambda u, v: gring(.014 - v * .034, u * 2 * math.pi), 48, 4, 'frame', True, 0, 'head', 'foam')


def strap(u, v):
    """From one side of the frame, out over the helmet and round to the other."""
    th = math.radians(51) + u * math.radians(258)
    d = min(u, 1 - u) * 258
    r = .0125 + .0215 * smoothstep(2, 26, d)
    return shell(r * hs, th, math.radians(93.5) + (v - .5) * (.27 + .05 * smoothstep(0, 20, d)))


grid(strap, 72, 5, 'trim', False, .0025, 'head', 'strap')

# ---------------------------------------------------------------- zips, pockets
def surf_point(o, x, z, front=True):
    """Hit the garment from the front or back at (x, z)."""
    hit, loc, nrm, _ = o.ray_cast(Vector((x, -1 if front else 1, z)), Vector((0, 1 if front else -1, 0)))
    return (loc, nrm) if hit else (None, None)


def ribbon(pts, w, m, lift=.0065, thick=.003):
    """Strip that hugs a garment: list of (point, normal)."""
    pts = [p for p in pts if p[0] is not None]
    if len(pts) < 2:
        return
    for _ in range(2):
        pts = [pts[0]] + [((pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]).normalized()) for i in range(1, len(pts) - 1)] + [pts[-1]]
    vs, fs = [], []
    for i, (p, n) in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)][0] - pts[max(i - 1, 0)][0]).normalized()
        s = d.cross(n).normalized() * w / 2
        for k in (-1, -.8, .8, 1):
            vs.append(p + s * k + n * (lift + (thick if abs(k) < 1 else -.002)))
    for i in range(len(pts) - 1):
        for k in range(3):
            fs.append((i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k + 4))
    add(finish(mesh('ribbon', vs, fs), mat(m), 0, 1, 'x', 60))


z0, z1 = HEM + .006, TOP - .004
ribbon([surf_point(jacket, 0, z0 + (z1 - z0) * i / 34) for i in range(35)], .013, 'trim')
for sx in (-1, 1):
    ribbon([surf_point(jacket, sx * (.080 + .035 * i / 10), 1.02 * kz + LIFTZ - .12 * i / 10) for i in range(11)], .013, 'trim')
ribbon([surf_point(jacket, .085, 1.20 * kz + LIFTZ + .11 * i / 8) for i in range(9)], .011, 'trim')


# ---------------------------------------------------------------- padded gloves
BALL = [Vector((math.sin(math.pi * (j + .5) / 8) * math.cos(2 * math.pi * i / 12), math.sin(math.pi * (j + .5) / 8) * math.sin(2 * math.pi * i / 12), math.cos(math.pi * (j + .5) / 8))) for j in range(8) for i in range(12)]
BALLF = [(j * 12 + i, j * 12 + (i + 1) % 12, (j + 1) * 12 + (i + 1) % 12, (j + 1) * 12 + i) for j in range(7) for i in range(12)] + [tuple(range(11, -1, -1)), tuple(range(84, 96))]


def beads(pts):
    """Closely packed balls along a line of (point, radius): melted together they make a finger."""
    return [([c + b_ * r for b_ in BALL], BALLF) for c, r in along(pts, 7)]


for s, sx in (('L', 1), ('R', -1)):
    w, f = side(WR, sx), side(JT['fingers'], sx)
    d = (f - w).normalized()
    palm = Vector((-sx, 0, 0)) - d * Vector((-sx, 0, 0)).dot(d)
    palm.normalize()
    wide_ = d.cross(palm).normalized()
    if wide_.y > 0:
        wide_ = -wide_  # towards the thumb
    at = lambda a, b_, c_: w + d * a + wide_ * b_ + palm * c_
    parts_ = []
    for q in (-.027, -.009, .009, .027):
        parts_ += beads([(at(-.005, q * .7, .004), .024), (at(.040, q * .95, .004), .0235), (at(.078, q * 1.05, .003), .0200)])
    for n, q in enumerate((-.030, -.0105, .0095, .0295)):
        ln = (.90, 1, 1.03, .97)[n]
        if BOARD:
            parts_ += beads([(at(.080, q, .003), .0165), (at(.080 + .040 * ln, q * 1.06, .008), .0155), (at(.080 + .070 * ln, q * 1.04, .020), .0145), (at(.080 + .090 * ln, q, .036), .0130)])
        else:
            parts_ += beads([(at(.080, q, .003), .0170), (at(.080 + .028 * ln, q, .018), .0165), (at(.080 + .026 * ln, q, .046), .0158), (at(.080 + .002 * ln, q, .060), .0150), (at(.062, q, .056), .0135)])
    if BOARD:
        parts_ += beads([(at(.022, .028, .008), .0200), (at(.056, .050, .018), .0175), (at(.086, .060, .028), .0150)])
    else:
        parts_ += beads([(at(.022, .028, .010), .0200), (at(.054, .046, .026), .0180), (at(.082, .040, .050), .0160), (at(.096, .020, .064), .0145)])
    g = sew('glove', parts_, .0042, 5, lambda p, n: .0016 * fold(p, 34, 34, 2.2))
    reduce(g, 2600)
    slot_by(g, lambda p: 'glove', ['glove'])
    add(g, 'hand.' + s)
    ax = (w - side(EL, sx)).normalized()
    c = w + ax * .0
    def cuffed(name, prof, slot):
        o = lathe(prof, (c.x, -c.y, c.z), (ax.x, -ax.y, ax.z), mat(slot), 'x', 28)
        gh, gf = o.vertex_groups.new(name='hand.' + s), o.vertex_groups.new(name='forearm.' + s)
        for v in o.data.vertices:
            t = smoothstep(.012, -.022, (v.co - c).dot(ax))
            gf.add([v.index], t, 'REPLACE')
            gh.add([v.index], 1 - t, 'REPLACE')
        PIECES.append(o)
    wide = .0685 + bag * .45
    cuffed('cuff', [(0, .046), (.030, .045), (.040, .036), (.0455, .020), (.0470, .006), (.0520, -.008), (.0600, -.022), (wide, -.040), (wide + .0015, -.062), (wide - .001, -.068), (wide - .006, -.066), (.045, -.050), (0, -.045)], 'glove')
    cuffed('band', [(.0475, .012), (.0500, .010), (.0505, .004), (.0530, -.004), (.0520, -.0075)], 'trim')


# ---------------------------------------------------------------- boots
def loft(sections, m, bone, nu=24, exp=2.6, cap=True, name='loft'):
    """Stack of superellipse rings: (centre x, y, z, half width, half length, tilt)."""
    vs, fs = [], []
    for cx, cy, cz, hw_, hl, tilt in sections:
        for i in range(nu):
            a = 2 * math.pi * i / nu
            c, s = math.cos(a), math.sin(a)
            x = hw_ * abs(c) ** (2 / exp) * (1 if c > 0 else -1)
            y = hl * abs(s) ** (2 / exp) * (1 if s > 0 else -1)
            # toes are narrower than heels
            x *= 1 - .16 * max(0, -y / hl)
            vs.append(Vector((cx + x, cy + y, cz + y * tilt)))
    n = len(sections)
    for j in range(n - 1):
        for i in range(nu):
            fs.append((j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i))
    if cap:
        fs.append(tuple(range(nu)))
        fs.append(tuple(range(n * nu - 1, (n - 1) * nu - 1, -1)))
    return add(finish(mesh(name, vs, fs), mat(m), 0, 1, 'x', 50), bone)


boots_from = len(PIECES)
for s, sx in (('L', 1), ('R', -1)):
    fx, fy = JT['foot'].x * sx, JT['foot'].y
    b_ = 'foot.' + s
    if BOARD:
        loft([(fx, fy - .072, .0, .049, .143, 0), (fx, fy - .072, .012, .053, .148, 0), (fx, fy - .072, .03, .053, .147, 0)], 'bootB', b_, exp=3)
        loft([(fx, fy - .070, .028, .051, .143, 0), (fx, fy - .069, .055, .053, .142, 0), (fx, fy - .058, .085, .052, .128, -.02), (fx, fy - .036, .115, .051, .102, -.05), (fx, fy - .014, .150, .053, .080, -.05),
              (fx, fy - .006, .20, .056, .073, -.03), (fx, fy - .004, .26, .059, .072, 0), (fx, fy - .004, .30, .061, .073, 0)], 'boot', b_)
        for k in range(6):
            z = .10 + k * .030
            y = fy - .155 + k * .0165 + (.02 if k == 0 else 0)
            add(tube([(fx - .026, -(y + .012), z), (fx, -(y - .004), z + .010), (fx + .026, -(y + .012), z)], .003, mat('gearB'), 'x', 6, 0), b_)
    else:
        loft([(fx, fy - .070, .0, .034, .148, 0), (fx, fy - .070, .018, .036, .150, 0), (fx, fy - .070, .030, .044, .146, 0)], 'dark', b_, exp=3.4)
        loft([(fx, fy - .068, .026, .049, .143, 0), (fx, fy - .067, .050, .051, .142, 0), (fx, fy - .056, .078, .050, .128, -.03), (fx, fy - .034, .105, .049, .104, -.08), (fx, fy - .012, .135, .050, .082, -.10),
              (fx, fy - .004, .165, .050, .074, -.08)], 'boot', b_, exp=2.9)
        # upper cuff leans forward and overlaps the shell
        loft([(fx, fy - .006, .120, .055, .080, -.06), (fx, fy - .006, .160, .057, .079, -.05), (fx, fy - .013, .230, .059, .077, -.03), (fx, fy - .024, .300, .061, .076, .06), (fx, fy - .026, .312, .055, .070, .06)], 'bootB', b_, exp=2.7)
        loft([(fx, fy - .020, .29, .053, .067, .06), (fx, fy - .026, .335, .055, .069, .06), (fx, fy - .027, .342, .048, .062, .06)], 'trim', b_)
        for k, (z, y, w) in enumerate(((.072, -.150, .046), (.098, -.118, .047), (.185, -.084, .054), (.255, -.094, .056))):
            add(tube([(fx + sx * w * 1.02, -(fy + y + .055), z - .004), (fx + sx * w * .62, -(fy + y + .008), z + .004), (fx - sx * w * .1, -(fy + y - .010), z + .008), (fx - sx * w * .9, -(fy + y + .045), z + .002)], .0045, mat('metal'), 'x', 6, .02), b_)
            add(box((.010, .040, .016), (fx + sx * (w + .006), -(fy + y + .068), z - .004), mat('metal'), 'x', bevel=.003, seg=1), b_)
        add(tube([(fx - .054, -(fy - .028), .285), (fx - .034, -(fy - .078), .292), (fx, -(fy - .088), .294), (fx + .034, -(fy - .078), .292), (fx + .054, -(fy - .028), .285)], .011, mat('trim'), 'x', 8, .03), b_)

# the upper of a boot bends with the shin, so it never comes through the trousers
for o in PIECES[boots_from:]:
    bn = o['bone']
    g_, h_ = o.vertex_groups[0], o.vertex_groups.new(name=bn.replace('foot', 'shin'))
    for v in o.data.vertices:
        k = smoothstep(.12, .21, v.co.z)
        g_.add([v.index], 1 - k, 'REPLACE')
        h_.add([v.index], k, 'REPLACE')

# ---------------------------------------------------------------- skis and poles, or the board
SKI_Z = -.062  # boot sole sits this far above the running surface


def plank(cx, cy, length, waist, tip, tail, thick, up_tip, up_tail, m_top, m_base, bone, nose=.18, tailn=.10, stripe=None):
    """A ski or board: sidecut outline, rocker, separate top sheet, sidewall and base. Forward is -y."""
    nl, nw = 44, 9
    top, bot = [], []
    for i in range(nl):
        t = i / (nl - 1)
        t = .5 - .5 * math.cos(math.pi * (t * .92 + .04)) if 0 else t
        y = length * (t - .5)
        f = -y / (length / 2)
        w = waist + (tip - waist) * max(0, f) ** 2 + (tail - waist) * max(0, -f) ** 2
        e = 0
        if t < nose:  # tip is at y = -length/2
            q = 1 - t / nose
            w *= math.sqrt(max(0, 1 - q ** 2.3)) * .985 + .015
            e = up_tip * q ** 2.0
        if t > 1 - tailn:
            q = (t - (1 - tailn)) / tailn
            w *= math.sqrt(max(0, 1 - q ** 3.4)) * .97 + .03
            e = up_tail * q ** 2.0
        th = thick * (1 - .45 * abs(f) ** 2)
        for j in range(nw):
            u = j / (nw - 1) * 2 - 1
            z = SKI_Z + e
            top.append(Vector((cx + u * w / 2, cy + y, z + th * (1 - .16 * abs(u) ** 8))))
            bot.append(Vector((cx + u * w / 2, cy + y, z)))
    n = nl * nw
    vs = top + bot
    ft, fb, fs = [], [], []
    for i in range(nl - 1):
        for j in range(nw - 1):
            a = i * nw + j
            ft.append((a, a + 1, a + nw + 1, a + nw))
            fb.append((n + a, n + a + nw, n + a + nw + 1, n + a + 1))
        fs.append((i * nw, (i + 1) * nw, n + (i + 1) * nw, n + i * nw))
        fs.append((i * nw + nw - 1, n + i * nw + nw - 1, n + (i + 1) * nw + nw - 1, (i + 1) * nw + nw - 1))
    fs.append(tuple(range(nw)) + tuple(n + j for j in range(nw - 1, -1, -1)))
    fs.append(tuple((nl - 1) * nw + j for j in range(nw)) + tuple(n + (nl - 1) * nw + j for j in range(nw - 1, -1, -1)))
    me = bpy.data.meshes.new('plank')
    me.from_pydata([tuple(v) for v in vs], [], ft + fb + fs)
    for s_ in (m_top, m_base, 'metal', stripe or m_top):
        me.materials.append(mat(s_))
    for k, p in enumerate(me.polygons):
        if k < len(ft):
            i, j = divmod(k, nw - 1)
            t = (i + .5) / nl
            band = stripe and ((.24 < t < .30 or .33 < t < .345 or .68 < t < .72) if bone.startswith('foot') else ((j in (2, 3) and t > .1) or .47 < t < .53))
            p.material_index = 3 if band else 0
        elif k < 2 * len(ft):
            p.material_index = 1
        else:
            p.material_index = 2
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new('plank', me))
    active(o)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    o['part'] = 'x'
    return add(o, bone)


def gb(size, at, m, bone, rot=(0, 0, 0), bevel=.004):
    return add(box(size, at, mat(m), 'x', rot, bevel, 2), bone)


if not BOARD:
    for s, sx in (('L', 1), ('R', -1)):
        fx, fy = JT['foot'].x * sx, JT['foot'].y - .070
        bn = 'foot.' + s
        plank(fx, fy - .03, 1.70, .086, .128, .114, .017, .135, .045, 'gearA', 'base', bn, .15, .06, 'gearB')
        ff = -fy
        # toe piece
        gb((.074, .085, .022), (fx, ff + .185, SKI_Z + .028), 'dark', bn)
        gb((.066, .070, .030), (fx, ff + .182, SKI_Z + .052), 'gearB', bn, (-8, 0, 0), .010)
        for q in (-1, 1):
            gb((.020, .040, .018), (fx + q * .030, ff + .148, SKI_Z + .078), 'dark', bn, (0, 0, q * 24), .005)
        gb((.050, .030, .012), (fx, ff + .150, SKI_Z + .056), 'metal', bn, bevel=.003)
        # heel piece and brake
        gb((.070, .120, .020), (fx, ff - .195, SKI_Z + .027), 'dark', bn)
        gb((.058, .080, .048), (fx, ff - .195, SKI_Z + .058), 'gearB', bn, (10, 0, 0), .012)
        gb((.044, .034, .026), (fx, ff - .160, SKI_Z + .088), 'dark', bn, bevel=.007)
        gb((.034, .060, .010), (fx, ff - .250, SKI_Z + .074), 'metal', bn, (22, 0, 0), .003)
        gb((.060, .20, .014), (fx, ff - .02, SKI_Z + .024), 'dark', bn)
        for q in (-1, 1):
            add(tube([(fx + q * .030, ff - .12, SKI_Z + .045), (fx + q * .056, ff - .16, SKI_Z + .040), (fx + q * .058, ff - .24, SKI_Z + .044)], .0035, mat('metal'), 'x', 6, .02), bn)
        # pole, gripped in the curled hand and pointing back and down
        w, f = side(WR, sx), side(JT['fingers'], sx)
        d = (f - w).normalized()
        palm = (Vector((-sx, 0, 0)) - d * Vector((-sx, 0, 0)).dot(d)).normalized()
        g0 = w + d * .078 + palm * .034
        ax = d.cross(palm).normalized()
        if ax.y > 0:
            ax = -ax  # toward the front: the grip top
        t0, t1 = g0 + ax * .075, g0 - ax * 1.06
        P3 = lambda v: (v.x, -v.y, v.z)
        hb = 'hand.' + s
        a3 = P3(ax)
        add(lathe([(0, -.075), (.013, -.070), (.0155, -.045), (.0135, -.02), (.0155, .0), (.0135, .025), (.0165, .05), (.021, .062), (.019, .078), (0, .084)], P3(g0), a3, mat('dark'), 'x', 14), hb)
        add(cyl(.0082, P3(g0 - ax * .07), P3(t1), mat('gearA'), 'x', 10, .001, 1, .0055), hb)
        add(cyl(.0085, P3(g0 - ax * .20), P3(g0 - ax * .42), mat('gearB'), 'x', 10, .001, 1, .0080), hb)
        bc = t1 + ax * .055
        add(lathe([(.006, .010), (.018, .006), (.046, -.004), (.048, -.001), (.018, .012), (.006, .018)], P3(bc), a3, mat('dark'), 'x', 18), hb)
        add(cyl(.0048, P3(t1), P3(t1 - ax * .030), mat('metal'), 'x', 8, .001, 1, .002), hb)
        lo = g0 + ax * .058
        bk = w - d * .012
        add(tube([P3(lo + palm * .010), P3(lo + palm * .035 - d * .05), P3(bk + palm * .045), P3(bk - palm * .046), P3(lo - palm * .024 - d * .03), P3(lo - palm * .008)], .0042, mat('trim'), 'x', 6, .03), hb)
else:
    # board points along x under both feet: built facing -y, then turned
    before = len(PIECES)
    plank(0, 0, 1.54, .252, .298, .296, .016, .105, .100, 'gearA', 'base', 'board', .16, .16, 'gearB')
    R = Matrix.Rotation(math.radians(90), 4, 'Z')
    for o in PIECES[before:]:
        o.data.transform(R)
    fy = JT['foot'].y - .070
    PIECES[before].data.transform(Matrix.Translation((0, fy, 0)))
    for s, sx in (('L', 1), ('R', -1)):
        fx = JT['foot'].x * sx
        ff = -fy
        bn = 'foot.' + s
        gb((.115, .26, .018), (fx, ff, SKI_Z + .027), 'dark', bn, bevel=.006)
        gb((.118, .20, .014), (fx, ff + .01, SKI_Z + .043), 'bootB', bn, bevel=.005)
        lathe_o = lathe([(0, 0), (.050, 0), (.050, .006), (0, .008)], (fx, ff, SKI_Z + .050), (0, 0, 1), mat('metal'), 'x', 24)
        add(lathe_o, bn)
        for q in (-1, 1):
            add(plate([(fx + q * .061, ff + .115, SKI_Z + .035), (fx + q * .061, ff - .125, SKI_Z + .035), (fx + q * .063, ff - .150, SKI_Z + .125), (fx + q * .061, ff + .02, SKI_Z + .085)], .009, mat('dark'), 'x', .003), bn)

        def hb_(u, v):
            a = (u - .5) * math.radians(172)
            w_ = .068 * (1 - .16 * v) * (1 - .12 * math.sin(v * math.pi))
            return Vector((fx + math.sin(a) * w_, fy + .070 + math.cos(a) * .052 * (1 - .1 * v) + .012 * v - .03, SKI_Z + .095 + v * .185 - .035 * abs(math.sin(a)) ** 3 * v))
        grid(hb_, 14, 10, 'gearB', False, .007, bn, 'highback')
        # ankle and toe straps
        def strap2(y0, z_, w_, rise, wide, m_):
            def f(u, v):
                a = math.pi * u
                return Vector((fx + math.cos(a) * w_, fy + y0 + (v - .5) * wide + .012 * math.sin(a), SKI_Z + z_ + math.sin(a) ** .8 * rise + (v - .5) * wide * .75))
            return grid(f, 18, 4, m_, False, .007, bn, 'strap')
        strap2(-.075, .115, .062, .105, .060, 'dark')
        strap2(-.150, .070, .060, .070, .040, 'dark')
        for (y0, z_) in ((-.060, .165), (-.140, .112)):
            gb((.016, .055, .026), (fx + sx * .066, ff - y0, SKI_Z + z_), 'metal', bn, bevel=.004)

# ---------------------------------------------------------------- trim down, join, skin
bpy.data.objects.remove(body)
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH' and o not in PIECES:
        bpy.data.objects.remove(o)


print('TRIS before', {o.name: tris([o]) for o in PIECES if tris([o]) > 1200}, tris(PIECES))
for o, tgt in ():
    if tris([o]) > tgt:
        reduce(o, tgt)
        for q in o.data.polygons:
            q.use_smooth = True
for o in PIECES:
    o.parent = None
    slots = [s_.material.get('slot', 'dark') for s_ in o.material_slots]
    uv2 = o.data.uv_layers.new(name='slot')
    for p in o.data.polygons:
        s_ = slots[p.material_index]
        for li in p.loop_indices:
            uv2.data[li].uv = ((S[s_] + .5) / 16, .5)
bpy.ops.object.select_all(action='DESELECT')
for o in PIECES:
    if len(o.data.uv_layers) < 2:
        o.data.uv_layers.new(name='UVMap')
    names_ = [l.name for l in o.data.uv_layers]
    o.select_set(True)
# rebuild so UVMap is always first and slot second
for o in PIECES:
    sl = [tuple(d.uv) for d in o.data.uv_layers['slot'].data]
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    a_ = o.data.uv_layers.new(name='UVMap')
    b_ = o.data.uv_layers.new(name='slot')
    for d, u in zip(b_.data, sl):
        d.uv = u
    o.data.uv_layers.active_index = 0
bpy.context.view_layer.objects.active = jacket
bpy.ops.object.join()
rider = bpy.context.object
rider.name = KIND
rider.data.name = KIND
print('TRIS', KIND, tris([rider]), 'verts', len(rider.data.vertices))
m = rider.modifiers.new('Armature', 'ARMATURE')
m.object = rig
rider.parent = rig

if 'review' in A:
    d = A[A.index('review') + 1]
    studio()
    g = bpy.data.objects['ground']
    g.location.z = SKI_Z
    V = {'front': ((.9, 3.4, 1.3), (0, 0, .85), 62), 'back': ((-1.4, -3.2, 1.5), (0, 0, .85), 62), 'face': ((.45, 1.1, 1.62), (0, .05, 1.48), 60), 'side': ((1.25, .15, 1.60), (0, .02, 1.50), 60), 'nape': ((-.6, -1.1, 1.62), (0, 0, 1.48), 60), 'hand': ((.95, .9, 1.0), (.36, .05, .92), 62), 'feet': ((1.0, 1.4, .6), (0, .1, .12), 50)}
    for v in [v for v in V if v in A] or list(V):
        shot(f'{d}/{KIND}_{v}.jpg', *V[v][:2], lens=V[v][2], size=(620, 760) if v in ('front', 'back') else (700, 520))
if 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    bake(KIND, [rider], size, passes=('orm', 'normal'))
    export(KIND, [rider, rig], skins=True)
