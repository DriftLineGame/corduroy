"""Shared helpers for Corduroy's model scripts (Blender 4.5, run with -b).

Axes: scripts think in (x right, f forward, z up). P() maps that to Blender so
the exported glTF has +Z forward, +Y up, which is what the game expects.
"""
import bpy, bmesh, math, os, sys, time
from mathutils import Vector, Matrix, Euler, noise

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'models')
CACHE = os.path.join(ROOT, '.cache')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


PARK = None  # set to [] to keep finished parts out of the scene until assemble()


def park():
    global PARK
    PARK = []
    return PARK


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def P(x, f, z):
    return Vector((x, -f, z))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = True
    sc.render.threads_mode = 'AUTO'
    return sc


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def active(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def finish(o, mat=None, bevel=0.0, seg=2, part=None, smooth=40, extra=None):
    """Apply bevel, smooth shading, material and part tag."""
    if mat is not None:
        o.data.materials.clear()
        o.data.materials.append(mat)
    active(o)
    for m in (extra or []):
        m(o)
    if bevel > 0:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = seg
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(28)
        b.harden_normals = False
        b.use_clamp_overlap = True
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
    o['part'] = part or 'body'
    if PARK is not None:
        # operators slow down with every object in the scene, so finished parts wait outside it
        bpy.context.scene.collection.objects.unlink(o)
        PARK.append(o)
    return o


def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def box(size, at, mat, part=None, rot=(0, 0, 0), bevel=0.012, seg=2, name='box'):
    """size and at are (x, f, z); rot is (pitch about x, roll about f, yaw about z) in degrees."""
    sx, sf, sz = [s / 2 for s in size]
    R = Euler([math.radians(a) for a in rot], 'XYZ').to_matrix()
    vs = [R @ Vector((x * sx, y * sf, z * sz)) + P(*at) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return finish(mesh(name, vs, fs), mat, min(bevel, min(size) * 0.45), seg, part)


def prism(profile, x0, x1, mat, part=None, bevel=0.012, seg=2, name='prism', smooth=40, taper=1.0):
    """Extrude an (f, z) polygon across x."""
    n = len(profile)
    vs = [P(x0, f, z) for f, z in profile] + [P(x1, f, z) for f, z in profile]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    fs += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return finish(mesh(name, vs, fs), mat, bevel, seg, part, smooth)


def plate(corners, thick, mat, part=None, bevel=0.008, seg=2, name='plate', smooth=40):
    """A slab from a flat polygon given as (x, f, z) corners, thickened both ways."""
    pts = [P(*c) for c in corners]
    n = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized() * thick / 2
    k = len(pts)
    vs = [p + n for p in pts] + [p - n for p in pts]
    fs = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))]
    fs += [(i, k + i, k + (i + 1) % k, (i + 1) % k) for i in range(k)]
    return finish(mesh(name, vs, fs), mat, bevel, seg, part, smooth)


def cyl(r, a, b, mat, part=None, verts=24, bevel=0.006, seg=2, r2=None, name='cyl'):
    """Cylinder between two (x, f, z) points."""
    a, b = P(*a), P(*b)
    d = b - a
    q = d.to_track_quat('Z', 'Y').to_matrix()
    r2 = r if r2 is None else r2
    vs, fs = [], []
    for t, rr in ((0, r), (1, r2)):
        for i in range(verts):
            an = 2 * math.pi * i / verts
            vs.append(a + q @ Vector((rr * math.cos(an), rr * math.sin(an), d.length * t)))
    fs = [tuple(range(verts)), tuple(range(2 * verts - 1, verts - 1, -1))]
    fs += [(i, (i + 1) % verts, verts + (i + 1) % verts, verts + i) for i in range(verts)]
    return finish(mesh(name, vs, fs), mat, min(bevel, r * 0.4), seg, part)


def lathe(profile, centre, axis, mat, part=None, verts=32, name='lathe', smooth=40, bevel=0):
    """Revolve (radius, along) pairs around an axis vector given as (x, f, z)."""
    c = P(*centre)
    ax = P(*axis).normalized()
    q = ax.to_track_quat('Z', 'Y').to_matrix()
    vs, fs = [], []
    n = len(profile)
    for i in range(verts):
        an = 2 * math.pi * i / verts
        for r, h in profile:
            vs.append(c + q @ Vector((r * math.cos(an), r * math.sin(an), h)))
    for i in range(verts):
        j = (i + 1) % verts
        for k in range(n - 1):
            if profile[k][0] < 1e-6 and profile[k + 1][0] < 1e-6:
                continue
            fs.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    o = mesh(name, vs, fs)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    return finish(o, mat, bevel, 2, part, smooth)


def tube(points, r, mat, part=None, sides=8, fillet=0.06, steps=4, cyclic=False, name='tube'):
    """Round bar through (x, f, z) points with rounded corners."""
    pts = [P(*p) for p in points]
    path = []
    n = len(pts)
    for i, p in enumerate(pts):
        if not cyclic and i in (0, n - 1):
            path.append(p)
            continue
        a, b = pts[i - 1], pts[(i + 1) % n]
        da, db = (a - p), (b - p)
        k = min(fillet, da.length * 0.45, db.length * 0.45)
        s, e = p + da.normalized() * k, p + db.normalized() * k
        if fillet <= 0 or da.angle(db) > 3.05:
            path.append(p)
            continue
        for t in range(steps + 1):
            t /= steps
            path.append((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e)
    m = len(path)
    vs, fs = [], []
    ref = None
    for i, p in enumerate(path):
        if cyclic:
            d = (path[(i + 1) % m] - path[i - 1]).normalized()
        else:
            d = (path[min(i + 1, m - 1)] - path[max(i - 1, 0)]).normalized()
        if ref is None:
            ref = d.orthogonal().normalized()
        ref = (ref - d * ref.dot(d)).normalized()
        bi = d.cross(ref)
        for s in range(sides):
            an = 2 * math.pi * s / sides
            vs.append(p + (ref * math.cos(an) + bi * math.sin(an)) * r)
    for i in range(m if cyclic else m - 1):
        j = (i + 1) % m
        for s in range(sides):
            t = (s + 1) % sides
            fs.append((i * sides + s, i * sides + t, j * sides + t, j * sides + s))
    if not cyclic:
        fs.append(tuple(range(sides)))
        fs.append(tuple(range((m - 1) * sides + sides - 1, (m - 1) * sides - 1, -1)))
    return finish(mesh(name, vs, fs), mat, 0, 2, part, 50)


def hose(a, b, sag, r, mat, part=None, out=(0, 0, 0), sides=6, n=10):
    """Hanging hydraulic hose between two points."""
    pts = []
    for i in range(n + 1):
        t = i / n
        s = 4 * t * (1 - t)
        pts.append(tuple(a[k] * (1 - t) + b[k] * t + out[k] * s - (sag * s if k == 2 else 0) for k in range(3)))
    return tube(pts, r, mat, part, sides, 0)


def ram(a, b, r, body, rod, part=None, split=0.58):
    """Hydraulic cylinder: fat barrel, chrome rod, end eyes."""
    A, B = Vector(a), Vector(b)
    m = A.lerp(B, split)
    cyl(r, a, tuple(m), body, part, 16)
    cyl(r * 1.15, tuple(A.lerp(B, split - 0.05)), tuple(A.lerp(B, split + 0.01)), body, part, 16)
    cyl(r * 0.5, tuple(m), b, rod, part, 12)
    for p in (a, b):
        cyl(r * 0.95, (p[0] - r * 0.9, p[1], p[2]), (p[0] + r * 0.9, p[1], p[2]), body, part, 14)


def hyd(parts, name, a, b, r, body, rod, pa, pb, split=0.58):
    """A cylinder that works in the game: the barrel hangs on part pa at point a and the rod on part pb at point b.
    The game turns each about its own eye so they always point at each other (src/vehicles/rams.ts)."""
    A, B = Vector(a), Vector(b)
    parts[name + '_a'] = (tuple(a), pa)
    parts[name + '_b'] = (tuple(b), pb)
    m = A.lerp(B, split)
    cyl(r, a, tuple(m), body, name + '_a', 16)
    cyl(r * 1.15, tuple(A.lerp(B, split - 0.05)), tuple(A.lerp(B, split + 0.01)), body, name + '_a', 16)
    cyl(r * 0.5, tuple(A.lerp(B, 0.12)), b, rod, name + '_b', 12)
    for p, n in ((a, '_a'), (b, '_b')):
        cyl(r * 0.95, (p[0] - r * 0.9, p[1], p[2]), (p[0] + r * 0.9, p[1], p[2]), body, name + n, 14)


def bolts(points, axis, r, mat, part=None, h=0.012):
    for p in points:
        q = tuple(p[i] + axis[i] * h for i in range(3))
        cyl(r, p, q, mat, part, 6, 0.002, 1)


def text(s, size, at, normal, up, mat, part=None, depth=0.003, align='CENTER', spacing=1.0):
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.body = s
    cu.size = size
    cu.extrude = depth
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.space_character = spacing
    cu.resolution_u = 2
    o = link(bpy.data.objects.new('txt', cu))
    z = P(*normal).normalized()
    y = P(*up).normalized()
    x = y.cross(z)
    M = Matrix((x, y, z)).transposed().to_4x4()
    M.translation = P(*at)
    o.matrix_world = M
    active(o)
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return finish(o, mat, 0, 1, part, 0)


# ---------------------------------------------------------------- materials

class N:
    """Tiny wrapper to keep shader graphs readable."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        self.t.nodes.clear()

    def n(self, kind, **kw):
        node = self.t.nodes.new(kind)
        ins = kw.pop('ins', {})
        for k, v in kw.items():
            setattr(node, k, v)
        for k, v in ins.items():
            self.set(node.inputs[k], v)
        return node

    def set(self, sock, v):
        if hasattr(v, 'is_output'):
            self.t.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=0.0, clamp=False):
        return self.n('ShaderNodeMath', operation=op, use_clamp=clamp, ins={0: a, 1: b}).outputs[0]

    def ramp(self, v, lo, hi):
        return self.n('ShaderNodeMapRange', clamp=True, interpolation_type='SMOOTHSTEP', ins={0: v, 1: lo, 2: hi}).outputs[0]

    def mix(self, f, a, b, blend='MIX'):
        m = self.n('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        self.set(m.inputs[0], f)
        self.set(m.inputs[6], a)
        self.set(m.inputs[7], b)
        return m.outputs[2]

    def noise(self, vec, scale, detail=6.0, rough=0.6, dist=0.0):
        return self.n('ShaderNodeTexNoise', ins={'Vector': vec, 'Scale': scale, 'Detail': detail, 'Roughness': rough, 'Distortion': dist}).outputs[0]


def rgb(h, a=1.0):
    """#rrggbb sRGB to linear RGBA."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (a,)


BAKED = []


def surface(name, color, rough=0.5, metal=0.0, wear=0.0, rust=0.0, grime=0.4, under='#6d6a66', under_metal=0.8,
            bump=0.0, bump_scale=60.0, fade=0.0, stripe=None, bevel=0.006, low=0.0, wood=False, scrape=0.0):
    """A weathered surface that can be previewed in Cycles and baked to maps.

    wear: paint rubbed off edges. rust: blotches and streaks. grime: dirt in corners.
    low: extra dirt near the ground, by world height. fade: sun-bleached patches.
    """
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    g = N(m)
    geo = g.n('ShaderNodeNewGeometry')
    pos, nor = geo.outputs['Position'], geo.outputs['Normal']
    sep = g.n('ShaderNodeSeparateXYZ', ins={0: pos})
    big = g.noise(pos, 1.7, 5)
    mid = g.noise(pos, 9.0, 7, 0.65)
    fine = g.noise(pos, 55.0, 5, 0.6)

    base = rgb(color)
    col = g.mix(g.math('MULTIPLY', g.ramp(big, 0.35, 0.7), 0.22), base, tuple(c * 0.72 for c in base[:3]) + (1,))
    if fade:
        up = g.ramp(g.n('ShaderNodeSeparateXYZ', ins={0: nor}).outputs[2], 0.1, 0.9)
        lum = sum(base[:3]) / 3
        pale = tuple(min(1, c * 0.75 + lum * 0.3 + 0.07) for c in base[:3]) + (1,)
        f = g.math('MULTIPLY', g.math('ADD', g.math('MULTIPLY', up, 0.5), g.ramp(mid, 0.4, 0.75)), fade)
        col = g.mix(f, col, pale)
    if wood:
        st = g.n('ShaderNodeVectorMath', operation='MULTIPLY', ins={0: pos, 1: (22, 22, 1.6)}).outputs[0]
        grain = g.noise(st, 1.6, 8, 0.7, 0.6)
        col = g.mix(g.ramp(grain, 0.3, 0.75), col, tuple(c * 0.42 for c in base[:3]) + (1,))
    ro = g.math('ADD', rough, g.math('MULTIPLY', g.math('SUBTRACT', mid, 0.5), 0.3), True)
    me = metal

    bev = g.n('ShaderNodeBevel', samples=6, ins={'Radius': bevel}).outputs[0]
    if wear:
        d = g.n('ShaderNodeVectorMath', operation='DOT_PRODUCT', ins={0: g.n('ShaderNodeBevel', samples=8, ins={'Radius': 0.02}).outputs[0], 1: nor}).outputs[1]
        edge = g.math('SUBTRACT', 1.0, d)
        e = g.math('MULTIPLY', g.ramp(edge, 0.015, 0.11), g.ramp(g.math('ADD', g.math('MULTIPLY', mid, 0.6), g.math('MULTIPLY', fine, 0.4)), 0.62 - 0.22 * wear, 0.68 - 0.18 * wear))
        chips = g.ramp(g.math('ADD', g.math('MULTIPLY', fine, 0.7), g.math('MULTIPLY', mid, 0.45)), 0.74 - 0.05 * wear, 0.77 - 0.05 * wear)
        w = g.math('MAXIMUM', e, g.math('MULTIPLY', chips, min(1, wear)))
        col = g.mix(w, col, rgb(under))
        ro = g.math('ADD', ro, g.math('MULTIPLY', w, 0.08), True)
        me = g.math('ADD', g.math('MULTIPLY', w, under_metal - metal), metal, True)
    if rust:
        sv = g.n('ShaderNodeVectorMath', operation='MULTIPLY', ins={0: pos, 1: (14, 14, 1.1)}).outputs[0]
        streak = g.noise(sv, 1.4, 6, 0.65)
        r = g.math('MULTIPLY', g.ramp(streak, 0.66 - 0.16 * rust, 0.80 - 0.12 * rust), g.ramp(big, 0.38, 0.6))
        blot = g.ramp(g.math('ADD', g.math('MULTIPLY', mid, 0.7), g.math('MULTIPLY', big, 0.35)), 0.66 - 0.1 * rust, 0.74 - 0.1 * rust)
        r = g.math('MAXIMUM', r, blot)
        rc = g.mix(fine, rgb('#5a2c14'), rgb('#9a5a2a'))
        col = g.mix(g.math('MULTIPLY', r, 0.85), col, rc)
        ro = g.math('ADD', ro, g.math('MULTIPLY', r, 0.35), True)
        me = g.math('MULTIPLY', me, g.math('SUBTRACT', 1.0, r), True)
    if grime:
        ao = g.n('ShaderNodeAmbientOcclusion', samples=8, ins={'Distance': 0.18}).outputs['AO']
        gr = g.math('MULTIPLY', g.math('SUBTRACT', 1.0, g.ramp(ao, 0.25, 0.9)), g.math('MULTIPLY', g.ramp(mid, 0.2, 0.6), grime))
        col = g.mix(gr, col, rgb('#2b2621'))
        ro = g.math('ADD', ro, g.math('MULTIPLY', gr, 0.3), True)
    if low:
        l = g.math('MULTIPLY', g.math('SUBTRACT', 1.0, g.ramp(g.math('ADD', sep.outputs[2], g.math('MULTIPLY', mid, 0.7)), 0.5, 1.7)), low)
        col = g.mix(l, col, rgb('#8d8a85'))
        ro = g.math('ADD', ro, g.math('MULTIPLY', l, 0.35), True)

    if scrape:
        # snow has polished the paint off up to roughly this height
        hv = g.n('ShaderNodeVectorMath', operation='MULTIPLY', ins={0: pos, 1: (3.0, 3.0, 26.0)}).outputs[0]
        s = g.math('SUBTRACT', 1.0, g.ramp(g.math('ADD', sep.outputs[2], g.math('MULTIPLY', g.math('SUBTRACT', g.noise(hv, 1.0, 7, 0.7), 0.5), 0.9)), scrape - 0.12, scrape + 0.10))
        col = g.mix(s, col, g.mix(mid, rgb('#8e8f90'), rgb('#c2c4c5')))
        ro = g.math('ADD', g.math('MULTIPLY', ro, g.math('SUBTRACT', 1.0, s)), g.math('MULTIPLY', s, 0.34), True)
        me = g.math('MAXIMUM', me, g.math('MULTIPLY', s, 0.95))

    nrm = bev
    if bump:
        nrm = g.n('ShaderNodeBump', ins={'Strength': bump, 'Distance': 0.01, 'Height': g.noise(pos, bump_scale, 4), 'Normal': bev}).outputs[0]
    elif wood:
        nrm = g.n('ShaderNodeBump', ins={'Strength': 0.35, 'Distance': 0.01, 'Height': grain, 'Normal': bev}).outputs[0]

    bs = g.n('ShaderNodeBsdfPrincipled', ins={'Base Color': col, 'Roughness': ro, 'Metallic': me, 'Normal': nrm})
    out = g.n('ShaderNodeOutputMaterial', name='OUT')
    g.t.links.new(bs.outputs[0], out.inputs[0])
    em = g.n('ShaderNodeEmission', name='EM')
    aob = g.n('ShaderNodeAmbientOcclusion', samples=16, ins={'Distance': 0.6}).outputs['AO']
    orm = g.n('ShaderNodeCombineColor', name='ORM', ins={0: aob, 1: ro, 2: me})
    cn = g.n('ShaderNodeMix', name='COL', data_type='RGBA', ins={0: 0.0})
    g.set(cn.inputs[6], col)
    m['baked'] = True
    BAKED.append(m)
    return m


def simple(name, color, rough=0.5, metal=0.0, emit=0.0, alpha=1.0, transmission=0.0):
    """A material that is exported as is, not baked (glass, lamps)."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgb(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = transmission
    if emit:
        b.inputs['Emission Color'].default_value = rgb(color)
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        m.surface_render_method = 'BLENDED'
    return m


# ---------------------------------------------------------------- assembly

def assemble(parts, root='root'):
    """Join objects by their 'part' tag. parts: {name: (pivot (x,f,z), parent or None)}."""
    global PARK
    for o in PARK or []:
        link(o)
    PARK = None
    groups = {}
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and 'part' in o:
            groups.setdefault(o['part'], []).append(o)
    made = {}
    for name, obs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = name
        o.data.name = name
        piv = P(*parts.get(name, ((0, 0, 0), None))[0])
        o.data.transform(Matrix.Translation(-piv))
        o.matrix_world = Matrix.Translation(piv)
        made[name] = o
    for name, (piv, parent) in parts.items():
        if name not in made:
            e = link(bpy.data.objects.new(name, None))
            e.empty_display_size = 0.1
            e.matrix_world = Matrix.Translation(P(*piv))
            made[name] = e
    bpy.context.view_layer.update()
    for name, (piv, parent) in parts.items():
        if parent:
            c, p = made[name], made[parent]
            w = c.matrix_world.copy()
            c.parent = p
            c.matrix_parent_inverse = Matrix.Identity(4)
            c.matrix_local = p.matrix_world.inverted() @ w
            bpy.context.view_layer.update()
    return made


def tris(obs=None):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (obs or bpy.context.scene.objects) if o.type == 'MESH')


def unwrap(obs, margin=0.002, angle=62):
    """One shared atlas for every baked face of these objects."""
    seen, uniq = set(), []
    for o in obs:
        if o.data.name not in seen:
            seen.add(o.data.name)
            uniq.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in uniq:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name='UVMap')
        o.select_set(True)
    bpy.context.view_layer.objects.active = uniq[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    return uniq


def bake(name, obs, size=2048, passes=('color', 'orm', 'normal'), samples=4, margin=6, apart=False):
    """Bake every surface() material on obs to <name>_color/_orm/_normal and swap in one atlas material."""
    sc = bpy.context.scene
    sc.cycles.use_denoising = False
    sc.render.bake.margin = margin
    sc.render.bake.use_selected_to_active = False
    sc.view_settings.view_transform = 'Raw' if False else 'Standard'
    # separate things that share one file all stand at the origin, and would bake each other's shade into themselves
    home = [(o, o.location.copy()) for o in obs if o.parent is None] if apart else []
    for i, (o, _) in enumerate(home):
        o.location.x += 60 * i
    bpy.context.view_layer.update()
    uniq = unwrap(obs)
    mats = {s.material for o in uniq for s in o.material_slots if s.material and s.material.get('baked')}
    others = {s.material for o in uniq for s in o.material_slots if s.material and not s.material.get('baked')}
    trash = bpy.data.images.new('trash', 32, 32)
    images = {}
    for ps in passes:
        im = bpy.data.images.new(f'{name}_{ps}', size, size, alpha=False, float_buffer=False)
        im.colorspace_settings.name = 'sRGB' if ps == 'color' else 'Non-Color'
        images[ps] = im
        for m in mats | others:
            t = m.node_tree
            tn = t.nodes.get('TARGET') or t.nodes.new('ShaderNodeTexImage')
            tn.name = 'TARGET'
            tn.image = im if m in mats else trash
            t.nodes.active = tn
            if m in mats and ps != 'normal':
                src = t.nodes['COL'].outputs[2] if ps == 'color' else t.nodes['ORM'].outputs[0]
                t.links.new(src, t.nodes['EM'].inputs[0])
                t.links.new(t.nodes['EM'].outputs[0], t.nodes['OUT'].inputs[0])
            elif m in mats:
                bs = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
                t.links.new(bs.outputs[0], t.nodes['OUT'].inputs[0])
        bpy.ops.object.select_all(action='DESELECT')
        for o in uniq:
            o.select_set(True)
        bpy.context.view_layer.objects.active = uniq[0]
        sc.cycles.samples = samples
        t0 = time.time()
        bpy.ops.object.bake(type='NORMAL' if ps == 'normal' else 'EMIT', use_clear=True, margin=margin)
        print(f'BAKE {name} {ps} {time.time() - t0:.0f}s', flush=True)
        im.filepath_raw = os.path.join(CACHE, f'{name}_{ps}.png')
        im.file_format = 'PNG'
        im.save()
    for o, at in home:
        o.location = at
    bpy.context.view_layer.update()
    atlas = bpy.data.materials.new(f'{name}_atlas')
    atlas.use_nodes = True
    t = atlas.node_tree
    b = t.nodes['Principled BSDF']
    ci = t.nodes.new('ShaderNodeTexImage'); ci.image = images.get('color')
    oi = t.nodes.new('ShaderNodeTexImage'); oi.image = images['orm']
    ni = t.nodes.new('ShaderNodeTexImage'); ni.image = images.get('normal')
    sp = t.nodes.new('ShaderNodeSeparateColor')
    nm = t.nodes.new('ShaderNodeNormalMap')
    if 'color' in images:
        t.links.new(ci.outputs[0], b.inputs['Base Color'])
    t.links.new(oi.outputs[0], sp.inputs[0])
    t.links.new(sp.outputs[1], b.inputs['Roughness'])
    t.links.new(sp.outputs[2], b.inputs['Metallic'])
    if 'normal' in images:
        t.links.new(ni.outputs[0], nm.inputs['Color'])
        t.links.new(nm.outputs[0], b.inputs['Normal'])
    # glTF reads occlusion from a specially named group
    grp = bpy.data.node_groups.get('glTF Material Output')
    if not grp:
        grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = t.nodes.new('ShaderNodeGroup'); gn.node_tree = grp
    t.links.new(sp.outputs[0], gn.inputs['Occlusion'])
    for o in uniq:
        for s in o.material_slots:
            if s.material in mats:
                s.material = atlas
        merge_slots(o)
    return atlas


def merge_slots(o):
    """Collapse duplicate material slots so each material is one draw."""
    me = o.data
    mats = [s.material for s in o.material_slots]
    uniq = []
    for m in mats:
        if m not in uniq:
            uniq.append(m)
    remap = [uniq.index(m) for m in mats]
    idx = [remap[p.material_index] for p in me.polygons]
    me.materials.clear()
    for m in uniq:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', idx)
    me.update()


def export(name, obs=None, anim=False, skins=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (obs or bpy.context.scene.objects):
        o.select_set(True)
    path = os.path.join(CACHE, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False,
                              export_animations=anim, export_skins=skins, export_yup=True, export_image_format='AUTO',
                              export_tangents=False, export_extras=False, export_optimize_animation_size=False,
                              export_animation_mode='ACTIONS')
    print('EXPORT', path, os.path.getsize(path) // 1024, 'KB', tris(), 'tris', flush=True)


# ---------------------------------------------------------------- review renders

def studio(night=False, ground='#dfe6ee'):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    if night:
        bg.inputs[0].default_value = rgb('#1c2a4a')
        bg.inputs[1].default_value = 0.25
    else:
        sky = w.node_tree.nodes.new('ShaderNodeTexSky')
        sky.sky_type = 'NISHITA'
        sky.sun_elevation = math.radians(18)
        sky.sun_rotation = math.radians(140)
        sky.sun_disc = False
        w.node_tree.links.new(sky.outputs[0], bg.inputs[0])
        bg.inputs[1].default_value = 0.22
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 3.2
        sun.angle = 0.01
        sun.color = (1, 0.9, 0.76)
        so = link(bpy.data.objects.new('sun', sun))
        so.rotation_euler = (math.radians(66), 0, math.radians(35))
    me = bpy.data.meshes.new('ground')
    me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    g = link(bpy.data.objects.new('ground', me))
    g.data.materials.append(simple('groundmat', ground, 0.8))
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    return g


def shot(path, eye, look, lens=50, size=(860, 560), samples=12):
    sc = bpy.context.scene
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    cam.data.lens = lens
    cam.data.clip_start = 0.02
    cam.location = P(*eye)
    cam.rotation_euler = (P(*look) - P(*eye)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------- vehicle bodies

def cut(o, cutters):
    """Subtract helper objects from o and delete them."""
    active(o)
    for c in cutters:
        m = o.modifiers.new('c', 'BOOLEAN')
        m.operation = 'DIFFERENCE'
        m.solver = 'EXACT'
        m.object = c
        bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return o


def panel(f0, f1, z0, z1, xf, mat, part='body', thick=.02, nf=8, nz=7, side=1, arches=(), bevel=.007, edge=None, name='panel'):
    """Curved side panel between two stations. xf(f, z) gives the half width; edge(u, v) may shift (f, z)."""
    outer, inner = [], []
    for i in range(nf + 1):
        for j in range(nz + 1):
            u, v = i / nf, j / nz
            f, z = f0 + (f1 - f0) * u, z0 + (z1 - z0) * v
            if edge:
                f, z = edge(f, z, u, v)
            x = xf(f, z)
            outer.append(P(side * x, f, z))
            inner.append(P(side * (x - thick), f, z))
    n = len(outer)
    row = nz + 1
    fs = []
    for i in range(nf):
        for j in range(nz):
            a = i * row + j
            fs.append((a, a + 1, a + row + 1, a + row))
            fs.append((n + a, n + a + row, n + a + row + 1, n + a + 1))
    ring = [i * row for i in range(nf + 1)] + [nf * row + j for j in range(1, row)] + [i * row + nz for i in range(nf - 1, -1, -1)] + [j for j in range(nz - 1, 0, -1)]
    for a, b in zip(ring, ring[1:] + ring[:1]):
        fs.append((a, b, n + b, n + a))
    o = mesh(name, outer + inner, fs)
    cs = []
    for f, z, r in arches:
        vs = []
        k = 28
        for x in (side * .3, side * 1.6):
            for i in range(k):
                an = 2 * math.pi * i / k
                vs.append(P(x, f + r * math.cos(an), z + r * math.sin(an)))
        cs.append(mesh('cutter', vs, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]))
    if cs:
        cut(o, cs)
    return finish(o, mat, bevel, 2, part, 35)


def loft(rows, mat, part='body', bevel=0, smooth=40, closed=False, name='loft'):
    """Skin a grid of (x, f, z) points, one list per row."""
    n = len(rows[0])
    vs = [P(*p) for r in rows for p in r]
    fs = []
    for i in range(len(rows) - 1):
        for j in range(n if closed else n - 1):
            k = (j + 1) % n
            fs.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    if closed:
        fs += [tuple(range(n)), tuple(range(len(vs) - 1, len(vs) - n - 1, -1))]
    return finish(mesh(name, vs, fs), mat, bevel, 2, part, smooth)


def tyre(c, r, w, part, rubber, rim, side=1, lugs=0, hub=None, rr=.60, verts=36):
    """Road tyre with tread blocks and a steel rim. c is the (x, f, z) centre; side is the outward x."""
    h = w / 2
    x, f, z = c
    lathe([(r * rr, -h * .82), (r * .78, -h), (r * .93, -h * .96), (r * .985, -h * .78), (r, -h * .5), (r, h * .5), (r * .985, h * .78), (r * .93, h * .96), (r * .78, h), (r * rr, h * .82)], c, (1, 0, 0), rubber, part, verts)
    s = side
    lathe([(0, h * .30), (r * .17, h * .30), (r * .19, h * .10), (r * .30, h * .12), (r * .42, h * .34), (r * .50, h * .30), (r * .54, h * .55), (r * (rr + .02), h * .80), (r * (rr + .035), h * .86), (r * (rr + .035), h * .74), (r * rr * .98, h * .1), (r * rr * .98, -h * .7), (r * (rr + .03), -h * .84)],
          c, (s, 0, 0), rim, part, max(20, verts - 8))
    if hub:
        lathe([(0, h * .52), (r * .11, h * .50), (r * .125, h * .30)], c, (s, 0, 0), hub, part, 16)
        for i in range(6):
            a = i * math.pi / 3
            p = (x + s * h * .14, f + math.cos(a) * r * .24, z + math.sin(a) * r * .24)
            cyl(r * .028, p, (p[0] + s * h * .14, p[1], p[2]), hub, part, 6, 0, 1)
    for i in range(lugs):
        for k, dx in enumerate((-.62, -.2, .24, .66)):
            a = 2 * math.pi * (i + (.5 if k % 2 else 0)) / lugs
            o = box((w * .20, 2 * math.pi * r / lugs * .62, r * .045), (0, 0, r * 1.005), rubber, part, rot=(0, 0, 14 if k % 2 else -14), bevel=0)
            o.data.transform(Matrix.Translation(P(x + dx * h, f, z)) @ Matrix.Rotation(a, 4, 'X'))
