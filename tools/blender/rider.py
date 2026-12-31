"""Skier and snowboarder: CC0 human body, cloth-simulated outerwear, modelled gear, one skinned mesh.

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
LOOK = dict(skin='#c48f70', jacketA='#1f6f8b', jacketB='#e8b23a', pants='#2a2f38', trim='#15171a', glove='#24262a', helmet='#e9e6df', lens='#d9772e', frame='#17191c',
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


HEM = (.77 if not BOARD else .70) * kz + LIFTZ
CUFF = 2.02


def in_jacket(p):
    t = arm_t(p)
    if t is not None:
        return t < CUFF
    return p.z > HEM and p.z < 1.452 * kz + LIFTZ and not (abs(p.x) > .26 and p.z < 1.0)


def jacket_off(p):
    t = arm_t(p)
    if t is not None:
        return .026 + .010 * math.sin(min(t, 2) * math.pi / 2) + (.012 if BOARD else 0)
    n = smoothstep(1.36, 1.44, p.z - LIFTZ)
    return (.036 if BOARD else .028) * (1 - n) + .022 * n + .016 * smoothstep(1.05, .8, p.z)


def smoothstep(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


ANK = (.13 if BOARD else .16) + LIFTZ


def in_pants(p):
    return ANK < p.z < 1.0 * kz + LIFTZ and not (abs(p.x) > .235 * kx)


def pants_off(p):
    z = p.z - LIFTZ
    return (.030 if BOARD else .022) + .034 * smoothstep(.55, .15, z) + .006 * smoothstep(.5, .7, z)




def snap_j(p):
    t = arm_t(p)
    if t is not None and t > 1.5:
        s_ = 1 if p.x > 0 else -1
        ax = (side(WR, s_) - side(EL, s_)).normalized()
        c = side(WR, s_) + ax * .004
        return p - ax * (p - c).dot(ax)
    if p.z < 1.0:
        return Vector((p.x, p.y, HEM))
    return Vector((p.x, p.y, 1.447 * kz + LIFTZ - .10 * (p.y - .02)))


jacket = garment('jacket', in_jacket, jacket_off, snap=snap_j)
pants = garment('pants', in_pants, pants_off, snap=lambda p: Vector((p.x, p.y, ANK if p.z < .5 else 1.0 * kz + LIFTZ)))

# proxy boots so the pant legs drape over something solid
prox = []
for s in (1, -1):
    c = side(JT['foot'], s)
    o = lathe([(.0, 0), (.088, 0), (.088, .16), (.084, .30), (.06, .36), (0, .37)], (c.x, -(c.y - .012), .0), (0, .05, 1), None, None, 20)
    prox.append(o)


def drape(o, pin_fn, frames, grow, pressure=0.0, thick=.010, stiff=8):
    vg = o.vertex_groups.new(name='pin')
    for v in o.data.vertices:
        w = pin_fn(v.co)
        if w > 0:
            vg.add([v.index], w, 'REPLACE')
    c = o.modifiers.new('cloth', 'CLOTH')
    st = c.settings
    st.quality = 7
    st.mass = .25
    st.tension_stiffness = stiff
    st.compression_stiffness = stiff
    st.shear_stiffness = 4
    st.bending_stiffness = .35
    st.air_damping = 2
    st.vertex_group_mass = 'pin'
    st.pin_stiffness = 2
    st.shrink_min = -grow
    if pressure:
        st.use_pressure = True
        st.uniform_pressure_force = pressure
    c.collision_settings.distance_min = .004
    c.collision_settings.collision_quality = 3
    c.point_cache.frame_start = 1
    c.point_cache.frame_end = frames
    t0 = time.time()
    for f in range(1, frames + 1):
        sc.frame_set(f)
    bpy.context.view_layer.update()
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(ev)
    o.modifiers.clear()
    old = o.data
    o.data = me
    print('CLOTH', o.name, len(me.vertices), f'{time.time() - t0:.0f}s', flush=True)
    sc.frame_set(1)


body.modifiers['Armature'].show_viewport = False
for o in [body] + prox:
    m = o.modifiers.new('col', 'COLLISION')
    o.collision.thickness_outer = .008
    o.collision.cloth_friction = 12


def near_edge(a, b, x):
    return max(0, min(1, 1 - abs(x - a) / b))


def pin_j(p):
    t = arm_t(p)
    if t is not None:
        return .9 if t > 1.93 else 0
    if p.z > 1.40 * kz + LIFTZ:
        return .95
    return .85 if p.z < HEM + .025 else 0


def pin_p(p):
    return 1 if p.z > .93 * kz + LIFTZ else (.6 if p.z < ANK + .02 else 0)


drape(pants, pin_p, 34, .055 if BOARD else .045)
prox_p = pants.modifiers.new('col', 'COLLISION')
pants.collision.thickness_outer = .004
drape(jacket, pin_j, 38, .075 if BOARD else .062, pressure=.6)
pants.modifiers.clear()
for o in [body] + prox:
    for m in list(o.modifiers):
        if m.type == 'COLLISION':
            o.modifiers.remove(m)
for o in prox:
    bpy.data.objects.remove(o)
body.modifiers['Armature'].show_viewport = True


def slot_by(o, fn, slots):
    o.data.materials.clear()
    for s in slots:
        o.data.materials.append(mat(s))
    for p in o.data.polygons:
        p.material_index = slots.index(fn(p.center))
        p.use_smooth = True


def rim(o, thick=.006):
    """Turn garment openings into real hems."""
    active(o)
    m = o.modifiers.new('sol', 'SOLIDIFY')
    m.thickness = thick
    m.offset = -1
    m.use_rim_only = True
    bpy.ops.object.modifier_apply(modifier='sol')


def jacket_slot(p):
    t = arm_t(p)
    if t is None:
        return 'jacketB' if p.z > YZ else 'jacketA'
    q = Vector((abs(p.x), p.y, p.z))
    return 'jacketB' if (q - AY).dot(EL - SH) < 0 else 'jacketA'


def reduce(o, tgt):
    n = tris([o])
    if n <= tgt:
        return
    active(o)
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = tgt / n
    bpy.ops.object.modifier_apply(modifier='d')


reduce(jacket, 12500)
reduce(pants, 8200)
YZ = (1.255 if BOARD else 1.225) * kz + LIFTZ
AY = SH.lerp(EL, .30 if BOARD else .42)
bm = bmesh.new(); bm.from_mesh(jacket.data)
dn = (EL - SH).normalized()
for sx in (1, -1):
    n_ = Vector((dn.x * sx, dn.y, dn.z))
    g_ = [f for f in bm.faces if (arm_t(f.calc_center_median()) is not None) and f.calc_center_median().x * sx > 0]
    gg = set(g_) | {e for f in g_ for e in f.edges} | {v for f in g_ for v in f.verts}
    bmesh.ops.bisect_plane(bm, geom=list(gg), plane_co=side(AY, sx), plane_no=n_, dist=.0008)
g_ = [f for f in bm.faces if arm_t(f.calc_center_median()) is None]
gg = set(g_) | {e for f in g_ for e in f.edges} | {v for f in g_ for v in f.verts}
bmesh.ops.bisect_plane(bm, geom=list(gg), plane_co=Vector((0, 0, YZ)), plane_no=Vector((0, 0, 1)), dist=.0008)
bm.to_mesh(jacket.data); bm.free()
slot_by(jacket, jacket_slot, ['jacketA', 'jacketB'])
slot_by(pants, lambda p: 'pants', ['pants'])
rim(jacket); rim(pants)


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


skin_from_body(jacket)
skin_from_body(pants)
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


# ---------------------------------------------------------------- head: skin, helmet, goggles
face = body.copy()
face.data = body.data.copy()
link(face)
bm = bmesh.new(); bm.from_mesh(face.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < 1.385 * kz + LIFTZ or f.calc_center_median().z > 1.665 * kz + LIFTZ or abs(f.calc_center_median().x) > .1], context='FACES')
bm.to_mesh(face.data); bm.free()
face.modifiers.clear()
face.parent = None
slot_by(face, lambda p: 'skin', ['skin'])
PIECES.append(face)

HC = JT['head'] + Vector((0, -.006, .098 * kz))
hs = 0.97 if BOARD else 1.0


def shell(r, th, ph):
    """Helmet surface: th around (0 = front), ph from crown (0) down."""
    d = Vector((math.sin(ph) * math.sin(th), -math.sin(ph) * math.cos(th), math.cos(ph)))
    back = max(0, -math.cos(th)) * math.sin(ph)
    return HC + Vector((d.x * (.093 + r), d.y * (.113 + r) + back * .006, d.z * (.112 + r) - .002)) * 1.0


def brim(th):
    c = math.cos(th)
    # front edge rides above the goggles, sides drop over the ears, back covers the skull
    return math.radians(66 + 48 * smoothstep(.72, -.05, c))


def helmet_fn(r, lip=0):
    def f(u, v):
        th = u * 2 * math.pi
        ph = max(.0005, v * brim(th))
        k = r
        # raised spine and swept vents give it a designed shape
        k += .006 * math.exp(-(math.sin(th) * math.sin(ph) / .22) ** 2) * smoothstep(0, .5, ph) * (1 - smoothstep(1.5, 1.9, ph))
        k -= .004 * math.exp(-((abs(math.sin(th) * math.sin(ph)) - .52) / .09) ** 2) * smoothstep(.2, .7, ph)
        return shell(k * hs, th, ph)
    return f


grid(helmet_fn(.026), 48, 18, 'helmet', True, .016, 'head', 'helmet')
for sx in (-1, 1):
    for i, (th, ph, ln) in enumerate(((.42, .62, .030), (.40, .98, .026), (2.5, .75, .034), (2.6, 1.15, .028))):
        c = shell(.0265 * hs, sx * th, ph)
        a = shell(.0275 * hs, sx * th, ph - ln / .11)
        b_ = shell(.0275 * hs, sx * (th + .05), ph + ln / .11)
        n = (c - HC).normalized()
        o = tube([(a.x, -a.y, a.z), (c.x, -c.y, c.z), (b_.x, -b_.y, b_.z)], .0048, mat('dark'), 'x', 8, 0)
        add(o, 'head')
    # ear pad, soft
    def pad(u, v, sx=sx):
        a = u * 2 * math.pi
        r = math.sin(v * math.pi / 2) if v < 1 else 1
        c = HC + Vector((sx * (.088 * hs + .016 * math.cos(v * math.pi / 2)), .010, -.046))
        return c + Vector((0, math.cos(a) * .042 * r, math.sin(a) * .052 * r))
    grid(pad, 18, 7, 'dark', True, 0, 'head', 'pad')
    # chin strap
    p0 = HC + Vector((sx * .096, -.004, -.095)); p1 = HC + Vector((sx * .062, -.050, -.150)); p2 = HC + Vector((0, -.068, -.172))
    add(tube([(p.x, -p.y, p.z) for p in (p0, p1, p2)], .0045, mat('dark'), 'x', 6, .02), 'head')


def gog(u, v, r):
    """Goggle face as a curved panel; u, v in -1..1 with a rounded outline."""
    n = 3.2
    k = 1 / max(1e-6, (abs(u) ** n + abs(v) ** n) ** (1 / n)) if (u or v) else 1
    m_ = max(abs(u), abs(v))
    u2, v2 = u * k * m_, v * k * m_
    an = u2 * .92
    z = HC.z - .005 + v2 * .043 * (1 - .18 * u2 * u2) - (0.010 * (1 - min(1, abs(u2) * 3.2)) if v2 < 0 else 0) * -1 * (-v2)
    return Vector((HC.x + math.sin(an) * (.100 + r), HC.y - .012 - math.cos(an) * (.106 + r) + (1 - abs(v2)) * -.004, z))


grid(lambda u, v: gog(u * 2 - 1, v * 2 - 1, .016), 26, 13, 'lens', False, .003, 'head', 'lens')
ring = []
for i in range(56):
    a = 2 * math.pi * i / 56
    c, s = math.cos(a), math.sin(a)
    k = 1 / max(abs(c), abs(s))
    p = gog(c * k, s * k, .013)
    ring.append((p.x, -p.y, p.z))
add(tube(ring, .0075, mat('frame'), 'x', 8, 0, cyclic=True), 'head')
def foam(u, v):
    a = u * 2 * math.pi
    k = 1 / max(abs(math.cos(a)), abs(math.sin(a)))
    return gog(math.cos(a) * k, math.sin(a) * k, .012 - v * .030)


grid(foam, 40, 4, 'frame', True, 0, 'head', 'foam')


def strap(u, v):
    th = math.radians(62) + u * math.radians(236)
    p = shell(.0275 * hs, th, math.radians(94) + (v - .5) * .30)
    return p


grid(strap, 40, 4, 'trim', False, .003, 'head', 'strap')

# ---------------------------------------------------------------- collar, hood, zips, pockets
NK = J(0, .012, 1.395)


def hood(u, v):
    a = math.pi * (.06 + .88 * u)
    b_ = v * 2 * math.pi
    fat = .020 + .016 * math.sin(a) ** 2
    r = .088 + .010 * math.sin(a)
    c = NK + Vector((math.cos(a) * r, .012 + math.sin(a) * r * .88, -.004 - .026 * math.sin(a)))
    out = Vector((math.cos(a), math.sin(a), 0))
    taper = min(1, math.sin(a) * 2.4)
    w = 1 + .08 * math.sin(a * 9 + 1.3 * math.sin(b_)) * taper
    return c + out * math.cos(b_) * fat * .82 * taper * w + Vector((0, 0, 1)) * math.sin(b_) * fat * 1.0 * taper * w




def collar(u, v):
    a = u * 2 * math.pi
    rx, ry = .083 + .010 * (1 - v), .090 + .012 * (1 - v)
    fold = .003 * math.sin(a * 11 + v * 4) * (1 - v)
    c = NK + Vector((0, -.012 - .016 * v, -.022 + v * .088 - .014 * v * math.cos(a)))
    return c + Vector((math.sin(a) * (rx + fold), math.cos(a) * (ry + fold), 0))


grid(collar, 40, 8, 'jacketB', True, .010, 'neck', 'collar')
grid(hood, 30, 12, 'jacketB', False, 0, 'chest', 'hood')


def surf_point(o, x, z, front=True):
    """Hit the garment from the front or back at (x, z)."""
    hit, loc, nrm, _ = o.ray_cast(Vector((x, -1 if front else 1, z)), Vector((0, 1 if front else -1, 0)))
    return (loc, nrm) if hit else (None, None)


def ribbon(pts, w, m, lift=.005, thick=.003):
    """Strip that hugs a garment: list of (point, normal)."""
    pts = [p for p in pts if p[0] is not None]
    if len(pts) < 2:
        return
    for _ in range(6):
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


z0, z1 = HEM + .015, 1.415 * kz + LIFTZ
ribbon([surf_point(jacket, 0, z0 + (z1 - z0) * i / 34) for i in range(35)], .013, 'trim')
for sx in (-1, 1):
    ribbon([surf_point(jacket, sx * (.075 + .045 * i / 10), 1.00 * kz + LIFTZ - .12 * i / 10) for i in range(11)], .013, 'trim')
    ribbon([surf_point(pants, sx * (.085 + .055 * i / 10), .86 * kz + LIFTZ - .10 * i / 10) for i in range(11)], .012, 'trim')
ribbon([surf_point(jacket, .085, 1.20 * kz + LIFTZ + .11 * i / 8) for i in range(9)], .011, 'trim')


# ---------------------------------------------------------------- gloves from the real hands
def in_hand(p):
    q = Vector((abs(p.x), p.y, p.z))
    return q.x > .30 * kx and (q - WR).dot((WR - EL).normalized()) > -.012


glove = garment('glove', lambda p: in_hand(p) and p.x > 0, lambda p: .0065, 0, 1)
gl2 = garment('glove2', lambda p: in_hand(p) and p.x < 0, lambda p: .0065, 0, 1)
for g, s in ((glove, 'L'), (gl2, 'R')):
    # curl the fingers so hands can hold a pole or just look relaxed
    sx = 1 if s == 'L' else -1
    w, f = side(WR, sx), side(JT['fingers'], sx)
    d = (f - w).normalized()
    palm = Vector((-sx, 0, 0)) - d * Vector((-sx, 0, 0)).dot(d)
    palm.normalize()
    axis = d.cross(palm).normalized()
    if not BOARD:
        for k0, ang in ((.070, 48), (.105, 58), (.130, 42)):
            pv = w + d * k0
            R = Matrix.Rotation(math.radians(ang), 3, axis)
            for v in g.data.vertices:
                r = (v.co - pv).dot(d)
                thumb = (v.co - w).dot(Vector((0, -1, 0)) - d * -d.y) > .040 and (v.co - w).dot(d) < .10
                if r > 0 and not thumb:
                    t = min(1, r / .018)
                    Rk = Matrix.Rotation(math.radians(ang) * t, 3, axis)
                    v.co = pv + Rk @ (v.co - pv)
    slot_by(g, lambda p: 'glove', ['glove'])
    add(g, 'hand.' + s)
    cu = [(.050, -.055), (.053, -.02), (.047, .012), (.044, .016)]
    ax = (w - side(EL, sx)).normalized()
    c = w + ax * .0
    o = lathe([(.043, -.052), (.046, -.05), (.047, -.02), (.044, .004), (.042, .012), (.036, .014)], (c.x, -c.y, c.z), (ax.x, -ax.y, ax.z), mat('trim'), 'x', 22)
    add(o, 'hand.' + s)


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
        loft([(fx, fy - .020, .29, .053, .067, .06), (fx, fy - .026, .335, .055, .069, .06), (fx, fy - .027, .342, .048, .062, .06)], 'dark', b_)
        for k, (z, y, w) in enumerate(((.072, -.150, .046), (.098, -.118, .047), (.185, -.084, .054), (.255, -.094, .056))):
            add(tube([(fx + sx * w * 1.02, -(fy + y + .055), z - .004), (fx + sx * w * .62, -(fy + y + .008), z + .004), (fx - sx * w * .1, -(fy + y - .010), z + .008), (fx - sx * w * .9, -(fy + y + .045), z + .002)], .0045, mat('metal'), 'x', 6, .02), b_)
            add(box((.010, .040, .016), (fx + sx * (w + .006), -(fy + y + .068), z - .004), mat('metal'), 'x', bevel=.003, seg=1), b_)
        add(tube([(fx - .054, -(fy - .028), .285), (fx - .034, -(fy - .094), .292), (fx, -(fy - .108), .294), (fx + .034, -(fy - .094), .292), (fx + .054, -(fy - .028), .285)], .011, mat('trim'), 'x', 8, .03), b_)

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
            return Vector((fx + math.sin(a) * w_, fy + .070 + math.cos(a) * .052 * (1 - .1 * v) + .012 * v - .03, SKI_Z + .095 + v * .245 - .035 * abs(math.sin(a)) ** 3 * v))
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
for o, tgt in ((face, 2600),):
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
    V = {'front': ((.9, 3.4, 1.3), (0, 0, .85), 62), 'back': ((-1.4, -3.2, 1.5), (0, 0, .85), 62), 'face': ((.45, 1.1, 1.62), (0, .05, 1.48), 60), 'feet': ((1.0, 1.4, .6), (0, .1, .12), 50)}
    for v in [v for v in V if v in A] or list(V):
        shot(f'{d}/{KIND}_{v}.jpg', *V[v][:2], lens=V[v][2], size=(620, 760) if v in ('front', 'back') else (700, 520))
if 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    bake(KIND, [rider], size, passes=('orm', 'normal'))
    export(KIND, [rider, rig], skins=True)
