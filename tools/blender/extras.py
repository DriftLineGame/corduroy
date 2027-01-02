"""Things people wear and carry: soft boots, hats, hair, sunglasses, scarves, packs, long coats, skis on a shoulder.
blender -b --factory-startup --python extras.py    reads .cache/skier.glb and boarder.glb, writes .cache/extra_ski.glb and extra_board.glb
Every piece is skinned to the same skeleton as the figure. Its first UV holds which palette slot (x) and which part (y) it is, both over 32.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import CACHE
SLOT = {n: i for i, n in enumerate(['skin', 'jacketA', 'jacketB', 'pants', 'trim', 'glove', 'helmet', 'lens', 'frame', 'boot', 'bootB', 'metal', 'gearA', 'gearB', 'dark', 'base', 'hair', 'scarf', 'pack', 'white'])}
PART = {n: i for i, n in enumerate(['body', 'helmet', 'goggles', 'beanie', 'pom', 'shades', 'hair', 'braids', 'scarf', 'pack', 'coat', 'skis', 'board', 'phone', 'cup', 'boots'])}


def ss(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


for KIND, out in (('skier', 'extra_ski'), ('boarder', 'extra_board')):
    BOARD = KIND == 'boarder'
    kx, kz, LZ = (.955, .972, .032) if BOARD else (1, 1, .032)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CACHE, KIND + '.glb'))
    rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    full = next(o for o in bpy.data.objects if o.type == 'MESH' and o.parent == rig)
    sl = [int(full.data.uv_layers[1].data[p.loop_start].uv[0] * 16) for p in full.data.polygons]
    V3 = [v.co.copy() for v in full.data.vertices]
    cloth = BVHTree.FromPolygons(V3, [tuple(p.vertices) for p, s in zip(full.data.polygons, sl) if s in (1, 2, 3, 4)])
    skin = BVHTree.FromPolygons(V3, [tuple(p.vertices) for p, s in zip(full.data.polygons, sl) if s == 0])
    made = []

    def J(x, y, z):
        return Vector((x * kx, y, z * kz + LZ))

    WR, FI, EL = J(.368, -.050, .885), J(.425, -.115, .73), J(.295, .010, 1.08)
    HC = J(0, -.005, 1.475) + Vector((0, -.006, .098 * kz))
    hs = .97 if BOARD else 1

    def put(name, vs, fs, slot, part, weight, smooth=50, thick=0):
        """weight: a bone, or a function of a point giving {bone: share}."""
        me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in vs], [], fs); me.validate()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.00005); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        if thick:
            m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thick; m.offset = 1; bpy.ops.object.modifier_apply(modifier='s')
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        uv = o.data.uv_layers.new(name='UVMap')
        for d in uv.data: d.uv = ((SLOT[slot] + .5) / 32, 1 - (PART[part] + .5) / 32)
        for v in o.data.vertices:
            for b, w in (weight(v.co) if callable(weight) else {weight: 1}).items():
                if w > .001: (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([v.index], w, 'REPLACE')
        o.parent = rig; k = o.modifiers.new('a', 'ARMATURE'); k.object = rig
        made.append(o)
        return o

    def sheet(name, fn, nu, nv, closed, slot, part, weight, thick=0, smooth=50, cap=False):
        vs = [fn(i / (nu if closed else nu - 1), j / (nv - 1)) for j in range(nv) for i in range(nu)]
        fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu if closed else nu - 1)]
        if cap: fs += [tuple(range(nu)), tuple(range(nu * nv - 1, nu * (nv - 1) - 1, -1))]
        return put(name, vs, fs, slot, part, weight, smooth, thick)

    def tube(name, pts, r, slot, part, weight, n=8):
        """A round cord through the points; r is a number or a function of 0 to 1."""
        pts = [Vector(p) for p in pts]; m = len(pts); vs, fs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, m - 1)] - pts[max(i - 1, 0)]).normalized(); a = d.cross(Vector((.31, .2, .93))).normalized(); b = d.cross(a)
            q = r(i / (m - 1)) if callable(r) else r
            vs += [p + (a * math.cos(2 * math.pi * k / n) + b * math.sin(2 * math.pi * k / n)) * q for k in range(n)]
        fs = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(m - 1) for k in range(n)] + [tuple(range(n)), tuple(range(n * m - 1, n * (m - 1) - 1, -1))]
        return put(name, vs, fs, slot, part, weight)

    def box(name, at, half, slot, part, weight, M=None, e=5, nu=16, nv=7):
        """A pillow: rounded in every direction."""
        def f(u, v):
            a = 2 * math.pi * u; h = v * 2 - 1; k = (1 - abs(h) ** e) ** (1 / e) if abs(h) < 1 else 0; c, s = math.cos(a), math.sin(a); k = .0001 + k
            p = Vector((half[0] * k * abs(c) ** (2 / e) * (1 if c > 0 else -1), half[1] * k * abs(s) ** (2 / e) * (1 if s > 0 else -1), half[2] * h))
            return Vector(at) + (M @ p if M else p)
        return sheet(name, f, nu, nv, True, slot, part, weight, 0, 45)

    # ------------------------------------------------------------ head
    def shell(r, th, ph):
        d = Vector((math.sin(ph) * math.sin(th), -math.sin(ph) * math.cos(th), math.cos(ph))); back = max(0, -math.cos(th)) * math.sin(ph)
        return HC + Vector((d.x * (.093 + r) * hs, (d.y * (.113 + r) + back * .006) * hs, (d.z * (.112 + r) - .002) * hs))

    def edge(f, s, b):
        """How far down something on the head reaches: front, side, back, degrees from the crown."""
        return lambda th: math.radians(s + (f - s) * max(0, math.cos(th)) ** 1.5 + (b - s) * max(0, -math.cos(th)) ** 1.2)
    be = edge(80, 104, 114)

    def beanie(u, v):
        th = u * 2 * math.pi; ph = max(.001, v * be(th)); k = .010 + .002 * max(0, math.cos(th)) + .010 * (1 - ss(0, .55, v)) + .004 * ss(-.2, -1, math.cos(th)) * ss(.2, .5, v)
        return shell(k + .0014 * math.sin(th * 26) * ss(.06, .3, v), th, ph)
    sheet('beanie', beanie, 104, 15, True, 'helmet', 'beanie', 'head', -.004)
    def cuff(u, v):
        th = u * 2 * math.pi; r = .0125 + .003 * max(0, math.cos(th)) + .0055 * math.sin(math.pi * (.08 + .84 * v)) ** .5 + .0014 * math.sin(th * 26); return shell(r, th, be(th) * (.72 + .285 * v))
    sheet('cuff', cuff, 104, 7, True, 'jacketB', 'beanie', 'head', .0)
    top = shell(.020, 0, 0)
    sheet('pom', lambda u, v: top + Vector((math.sin(math.pi * v) * math.cos(2 * math.pi * u), math.sin(math.pi * v) * math.sin(2 * math.pi * u), math.cos(math.pi * v) + .7)) * (.030 + .003 * math.sin(u * 44 + v * 9) * math.sin(math.pi * v)), 18, 9, True, 'jacketB', 'pom', 'head')
    he = edge(58, 84, 128)
    sheet('hair', lambda u, v: shell(-.004 + .005 * math.sin(u * 2 * math.pi * 7 + v * 5) * ss(.1, .5, v) * .5 + .006 * (1 - v), u * 2 * math.pi, max(.001, v * he(u * 2 * math.pi))), 40, 12, True, 'hair', 'hair', 'head', .004)

    def face_y(x, z):
        h = skin.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        return h[0].y if h[0] else HC.y - .09
    zs = HC.z - .010

    def shades(u, v):
        a = (u * 2 - 1); b = (v * 2 - 1); n = 3; k = 1 / max(1e-6, (abs(a) ** n + abs(b) ** n) ** (1 / n)) if (a or b) else 1; m = max(abs(a), abs(b)); a, b = a * k * m, b * k * m
        an = a * .86; drop = .012 * max(0, 1 - abs(a) * 5) * (1 if b < 0 else 0)
        return Vector((math.sin(an) * .092 * hs, HC.y - .016 - math.cos(an) * .108 * hs - .004 * (1 - b * b), zs + .004 + b * .027 + drop))
    sheet('lens', shades, 25, 7, False, 'lens', 'shades', 'head', .0025)
    rim = [shades(.5 + .5 * math.cos(t) / max(abs(math.cos(t)), abs(math.sin(t))), .5 + .5 * math.sin(t) / max(abs(math.cos(t)), abs(math.sin(t)))) + Vector((0, -.001, 0)) for t in [math.pi * i / 16 for i in range(17)]]
    tube('rim', rim, .0032, 'frame', 'shades', 'head', 5)
    for s in (1, -1): tube('arm', [(s * .068 * hs, HC.y - .078, zs + .012), (s * .082 * hs, HC.y - .03, zs + .010), (s * .084 * hs, HC.y + .02, zs + .004)], .003, 'frame', 'shades', 'head', 5)
    for s in (1, -1):
        pts = [Vector((s * (.062 + .026 * ss(0, .25, t)), HC.y + .045 - .145 * ss(.05, .55, t) - .02 * t, HC.z - .085 - .235 * t)) for t in [i / 13 for i in range(14)]]
        for p in pts:
            h = cloth.ray_cast(Vector((p.x, -1, p.z)), Vector((0, 1, 0)))
            if h[0] and p.z < HC.z - .17: p.y = min(p.y, h[0].y - .012)
        tube('braid', pts, lambda t: (.0155 + .0035 * math.sin(t * 34)) * (1 - .45 * ss(.8, 1, t)), 'hair', 'braids', lambda p: {'head': 1 - ss(HC.z - .22, HC.z - .11, p.z) * 0 - ss(0, 1, (HC.z - .11 - p.z) / .12), 'chest': ss(0, 1, (HC.z - .11 - p.z) / .12)}, 7)

    def scarf(u, v):
        a = 2 * math.pi * u; c = math.cos(a); w = v + .05 * math.sin(a * 2 + .6)
        z = HC.z - .176 + v * (.088 + .012 * max(0, -c)) - .022 * max(0, c) * (1 - v) * 1.2
        roll = abs(math.sin(math.pi * (w * 2.6 + .12))) ** .7; r = .010 + .011 * roll - .010 * ss(.86, 1, v) - .012 * ss(.10, 0, v)
        return Vector((math.sin(a) * (.079 + r) * hs, HC.y + .014 - c * (.082 + .012 * max(0, c) * v + r) * hs, z))
    sheet('scarf', scarf, 40, 15, True, 'scarf', 'scarf', lambda p: {'head': .6 * ss(HC.z - .15, HC.z - .09, p.z), 'neck': 1 - .6 * ss(HC.z - .15, HC.z - .09, p.z)}, -.004)

    # ------------------------------------------------------------ body
    def back(x, z, d=1):
        h = cloth.ray_cast(Vector((x, d, z)), Vector((0, -d, 0))); return h[0].y if h[0] else .12 * d
    by = max(back(x, z * kz + LZ) for x in (-.06, 0, .06) for z in (1.12, 1.2, 1.28)) + .066
    box('pack', (0, by, 1.20 * kz + LZ), (.135 * kx, .072, .205), 'pack', 'pack', 'chest', None, 3.2, 22, 11)
    box('pocket', (0, by + .062, 1.13 * kz + LZ), (.100, .034, .095), 'pack', 'pack', 'chest', None, 3.2, 16, 7)
    tube('zip', [(x, by + .070 - abs(x) * .12, 1.315 * kz + LZ + (.0 - x * x * 2)) for x in [(-.09 + .18 * i / 8) for i in range(9)]], .0035, 'dark', 'pack', 'chest', 5)
    for s in (1, -1):
        pts = []
        for i in range(15):
            t = i / 14; x = s * (.095 + .020 * math.sin(math.pi * t)) * kx; z = (1.02 + .36 * ss(0, .72, t)) * kz + LZ
            if t < .72: pts.append(Vector((x, back(x, z, -1) - .006, z)))
            else:
                q = (t - .72) / .28; fr = back(x, 1.37 * kz + LZ, -1); pts.append(Vector((x, fr + (by - .05 - fr) * q, 1.385 * kz + LZ + .035 * math.sin(math.pi * min(1, q + .12)))))
        vs, fs = [], []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, 14)] - pts[max(i - 1, 0)]).normalized(); w = Vector((1, 0, 0)) * .024; n = d.cross(w).normalized() * (1 if s else 1)
            if n.y > 0 and i < 10: n = -n
            if i >= 10 and n.z < 0: n = -n
            vs += [p - w, p - w * .8 + n * .008, p + w * .8 + n * .008, p + w]
        fs = [(i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k + 4) for i in range(14) for k in range(3)]
        put('strap', vs, fs, 'dark', 'pack', 'chest')

    def hull(a, z):
        d = Vector((math.sin(a), -math.cos(a), 0)); h = cloth.ray_cast(Vector((0, 0, z)) + d * .6, -d); return (h[0] - Vector((0, 0, z))).length if h[0] else .2
    base = [hull(2 * math.pi * i / 40, .80 * kz + LZ) for i in range(40)]; base = [(base[i - 1] + 2 * base[i] + base[(i + 1) % 40]) / 4 for i in range(40)]

    def coat(u, v):
        a = 2 * math.pi * u; z = (.86 - .27 * v) * kz + LZ; r = base[round(u * 40) % 40] + .007 + .022 * v + .005 * math.sin(a * 7 + 1) * v
        return Vector((math.sin(a) * r, -math.cos(a) * r, z))
    def legs(p):
        k = .62 * ss(.80, .62, p.z - LZ); q = ss(-.07, .07, p.x); return {'hips': 1 - k, 'thigh.L': k * q, 'thigh.R': k * (1 - q)}
    sheet('coat', coat, 40, 8, True, 'jacketA', 'coat', legs, .006)

    # ------------------------------------------------------------ carried
    def plank(at, along, up, length, wide, tip, slot, part, weight, thick=.016, bend=.07):
        """A ski or board: along points to the tip, up out of the top sheet."""
        side = along.cross(up).normalized(); nl, top_, bot = 30, [], []
        for i in range(nl):
            t = .5 - .5 * math.cos(math.pi * i / (nl - 1)); f = t * 2 - 1; w = wide + (tip - wide) * f * f; e = 0
            for a, q in ((1, (t - .85) / .15), (0, (.07 - t) / .07)):
                if q > 0: w *= math.sqrt(max(0, 1 - q ** 2.4)) * .97 + .03; e = bend * q * q * (1 if a else .35)
            c = Vector(at) + along * (length * (t - .5)) + up * e
            for k in (-1, 1): top_.append(c + side * k * w / 2 + up * thick / 2); bot.append(c + side * k * w / 2 - up * thick / 2)
        n = nl * 2; ft = [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(nl - 1)]; fb = [(n + a, n + d, n + c, n + b) for a, b, c, d in ft]
        rim_ = [(i * 2 + k, i * 2 + 2 + k, n + i * 2 + 2 + k, n + i * 2 + k) for i in range(nl - 1) for k in (0, 1)]
        put('top', top_ + bot, ft, slot, part, weight, 40); put('rest', top_ + bot, fb + rim_, 'base', part, weight, 40)
    sh = J(-.150, .012, 1.345); rest = sh + Vector((0, 0, .105)); fwd = Vector((0.03, -1, -.26)).normalized(); out_ = Vector((0, 0, 1)); out_ = (out_ - fwd * out_.dot(fwd)).normalized(); sd = fwd.cross(out_)
    for k in (-1, 1): # base to base, standing on edge on the shoulder
        plank(rest + sd * k * .012 + out_ * .035 - fwd * .02, fwd, sd * k, 1.68, .074, .104, 'gearA', 'skis', 'chest')
        for o, h in ((.18, (.03, .045, .026)), (-.16, (.032, .06, .030))):
            box('bind', rest + sd * k * (.030 + .012) + out_ * .035 - fwd * (.02 - o), (h[2], h[1], h[0]), 'gearB' if o > 0 else 'dark', 'skis', 'chest', Matrix((sd, -fwd, out_)).transposed(), 4, 10, 5)
        tube('pole', [rest + sd * k * .022 - out_ * .010 + fwd * .62, rest + sd * k * .022 - out_ * .012 - fwd * .60], .0075, 'metal', 'skis', 'chest', 6)
    c = J(.262, -.03, .98); al = Vector((0, -1, .16)).normalized(); plank(c, al, Vector((1, 0, .10)).normalized(), 1.50, .250, .292, 'gearA', 'board', lambda p: {'chest': .5, 'hips': .5}, .014, .09)
    for o in (.25, -.25):
        for q in (.05, -.05): box('strap', c + al * (o + q * .6) + Vector((.05, 0, 0)), (.045, .030, .055), 'dark', 'board', lambda p: {'chest': .5, 'hips': .5}, None, 3, 10, 5)

    # what the right hand holds: along the grip of a closed fist, as a ski pole would be
    w, f = Vector((-WR.x, WR.y, WR.z)), Vector((-FI.x, FI.y, FI.z)); d = (f - w).normalized(); palm = (Vector((1, 0, 0)) - d * d.x).normalized(); g0 = w + d * .078 + palm * .034; ax = d.cross(palm).normalized(); ax = -ax if ax.y > 0 else ax
    R = Matrix((d, palm, ax)).transposed()
    box('phone', g0 + ax * .045 + d * .012, (.038, .0045, .078), 'dark', 'phone', 'hand.R', R, 7, 12, 5); box('screen', g0 + ax * .045 + d * .012 - palm * .0035, (.034, .0025, .072), 'white', 'phone', 'hand.R', R, 7, 12, 5)
    def cup(u, v):
        a = 2 * math.pi * u; r = .030 + .009 * v; return g0 + ax * (-.045 + .115 * v) + (d * math.cos(a) + palm * math.sin(a)) * r
    sheet('cup', cup, 16, 4, True, 'white', 'cup', 'hand.R', 0, 40, True); sheet('sleeve', lambda u, v: g0 + ax * (-.015 + .05 * v) + (d * math.cos(2 * math.pi * u) + palm * math.sin(2 * math.pi * u)) * (.0345 + .003 * v), 16, 2, True, 'bootB', 'cup', 'hand.R')
    lid = g0 + ax * .070; sheet('lid', lambda u, v: lid + ax * (.010 * v) + (d * math.cos(2 * math.pi * u) + palm * math.sin(2 * math.pi * u)) * (.041 - .006 * v), 16, 2, True, 'dark', 'cup', 'hand.R', 0, 40, True)

    # ------------------------------------------------------------ soft boots for walking
    for s, sx in (('L', 1), ('R', -1)):
        fx, fy = J(.172, .052, 0).x * sx, .052; ft = 'foot.' + s; shin = 'shin.' + s
        def ring(secs, slot, weight, nu=20, e=2.5):
            vs = []
            for cy, z, hw, hl, tilt, toe in secs:
                for i in range(nu):
                    a = 2 * math.pi * i / nu; co, si = math.cos(a), math.sin(a); x = hw * abs(co) ** (2 / e) * (1 if co > 0 else -1); y = hl * abs(si) ** (2 / e) * (1 if si > 0 else -1)
                    fr = max(0, -y / hl); x *= 1 - .14 * fr; vs.append(Vector((fx + x + sx * .006 * fr, fy + cy + y, z + y * tilt + toe * fr ** 3)))
            n = len(secs); fs = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(n - 1) for i in range(nu)] + [tuple(range(nu)), tuple(range(n * nu - 1, (n - 1) * nu - 1, -1))]
            put('boot', vs, fs, slot, 'boots', weight)
        soft = lambda p: {shin: ss(.14, .22, p.z), ft: 1 - ss(.14, .22, p.z)}
        ring([(-.068, .004, .044, .136, 0, .022), (-.068, .016, .050, .142, 0, .020), (-.068, .034, .051, .142, 0, .012), (-.067, .040, .047, .137, 0, .010)], 'bootB', ft, 22, 2.7)
        ring([(-.066, .030, .045, .135, 0, .010), (-.065, .060, .048, .134, -.02, .004), (-.055, .088, .047, .120, -.06, 0), (-.035, .116, .046, .098, -.10, 0), (-.014, .146, .047, .077, -.10, 0), (-.006, .185, .050, .068, -.05, 0), (-.003, .24, .054, .067, 0, 0), (-.003, .30, .056, .067, 0, 0)], 'boot', soft)
        ring([(-.004, .285, .055, .066, 0, 0), (-.004, .300, .058, .069, 0, 0), (-.004, .318, .058, .069, 0, 0), (-.004, .330, .052, .063, 0, 0)], 'boot', shin, 20, 2.3)
    bpy.data.objects.remove(full)
    bpy.ops.object.select_all(action='DESELECT')
    for o in made: o.select_set(True)
    bpy.context.view_layer.objects.active = made[0]; bpy.ops.object.join(); o = made[0]; o.name = o.data.name = 'extra'; o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('extra')); rig.select_set(True)
    print(out, sum(len(p.vertices) - 2 for p in o.data.polygons), 'triangles', flush=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(CACHE, out + '.glb'), export_format='GLB', use_selection=True, export_animations=False, export_skins=True, export_yup=True)
