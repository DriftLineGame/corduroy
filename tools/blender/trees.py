"""Snow-loaded conifers: two mesh LODs and baked impostors for five variants.

blender -b --factory-startup --python trees.py -- [review DIR] [impostors] [export]
Needs .cache/needles.png from tools/needles.py.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
sc = reset()
# atlas regions (u0, v0, u1, v1), v up
SPRAY = [(0.0, 0.0, .5, 1.0), (.5, 0.25, 1.0, 1.0)]
SNOW = (.52, .02, .73, .23)
BARK = (.77, .02, .98, .23)

m = bpy.data.materials.new('tree')
m.use_nodes = True
nt = m.node_tree
b = nt.nodes['Principled BSDF']
im = nt.nodes.new('ShaderNodeTexImage')
im.image = bpy.data.images.load(os.path.join(CACHE, 'needles.png'))
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1
nt.links.new(im.outputs[0], mul.inputs[6]); nt.links.new(vc.outputs[0], mul.inputs[7])
nt.links.new(mul.outputs[2], b.inputs['Base Color'])
nt.links.new(im.outputs[1], b.inputs['Alpha'])
b.inputs['Roughness'].default_value = .9
m.surface_render_method = 'DITHERED'

VAR = [
    dict(h=17, r=2.15, whorls=27, per=6, droop=.62, top=.0, seed=3, bare=.10),
    dict(h=14.5, r=2.35, whorls=22, per=6, droop=.50, top=.0, seed=11, bare=.05),
    dict(h=19, r=2.0, whorls=30, per=6, droop=.72, top=.0, seed=23, bare=.14),
    dict(h=15.5, r=2.75, whorls=22, per=6, droop=.82, top=.9, seed=31, bare=.08),
    dict(h=7.5, r=1.75, whorls=14, per=6, droop=.45, top=.0, seed=47, bare=.0),
]


def build(vi, lod):
    v = VAR[vi]
    R = random.Random(v['seed'])
    H, RAD = v['h'], v['r']
    vs, fs, uv, col = [], [], [], []

    def quad(ids, uvs, c):
        fs.append(ids); uv.append(uvs); col.append(c)

    def lean(z):
        # top bends over with its load on hemlocks
        t = max(0, z / H - .72) / .28
        return Vector((v['top'] * t * t * 1.0, v['top'] * t * t * .3, -v['top'] * t ** 3 * .55))

    # trunk
    sides = 8 if lod == 0 else 5
    rings = 9 if lod == 0 else 4
    base = len(vs)
    for i in range(rings + 1):
        t = i / rings
        r = (.0145 * H * (1 - t) ** .9 + .012) * (1 + .5 * max(0, .06 - t) / .06)
        c = Vector((0, 0, H * t - .5 * (1 - t))) + lean(H * t)
        for s in range(sides):
            a = 2 * math.pi * s / sides
            vs.append(c + Vector((math.cos(a) * r, math.sin(a) * r, 0)))
    for i in range(rings):
        for s in range(sides):
            a, b_ = base + i * sides + s, base + i * sides + (s + 1) % sides
            u0, v0, u1, v1 = BARK
            q0, q1 = s / sides, (s + 1) / sides
            t0, t1 = (i % 2) * .5, (i % 2) * .5 + .5
            f = lambda p, q: (u0 + (u1 - u0) * p, v0 + (v1 - v0) * q)
            quad((a, b_, b_ + sides, a + sides), [f(q0, t0), f(q1, t0), f(q1, t1), f(q0, t1)], .55)

    W = int(v['whorls'] * 1.22) if lod == 0 else int(v['whorls'] * .78)
    per = v['per'] if lod == 0 else 5
    phase = 0
    for w in range(W):
        t = v['bare'] + (1 - v['bare'] - .015) * (w / (W - 1)) ** .92
        z = H * t
        k = (1 - t) ** .78
        full = min(1, (t - v['bare']) / .10 + .55)
        L0 = RAD * k * full + .16
        n = max(3, per - (2 if t > .85 else 0))
        phase += .9 + R.random() * .5
        for j in range(n):
            a = phase + 2 * math.pi * j / n + R.uniform(-.22, .22)
            L = L0 * R.uniform(.74, 1.16) * (1.12 if lod else 1)
            if R.random() < .06:
                continue
            out = Vector((math.cos(a), math.sin(a), 0))
            sd = Vector((-math.sin(a), math.cos(a), 0))
            up0 = .18 + .55 * t ** 2          # leaves the trunk rising
            dr = v['droop'] * (1.05 - .55 * t) * R.uniform(.8, 1.2)  # then sags under snow
            wid = (.36 * L + .13) * R.uniform(.85, 1.15) * (1.25 if lod else 1)
            zc = min(H * .985, z + R.uniform(-1, 1) * H / W * .95)
            o = Vector((0, 0, zc)) + lean(zc)

            def spine(s):
                return o + out * (L * (s - .10 * s * s)) + Vector((0, 0, L * (up0 * s - dr * 1.15 * s * s)))

            roof = .26 + .12 * R.random()
            S = 4 if lod == 0 else 2
            reg = SPRAY[R.randrange(2)]
            sh = R.uniform(.8, 1.08)
            idx = len(vs)
            cols = (-1, 0, 1)
            for i in range(S + 1):
                s = i / S
                c = spine(s)
                ww = wid * (.62 + .5 * math.sin(min(1, s * 1.25) * math.pi * .8))
                for q in cols:
                    vs.append(c + sd * q * ww - Vector((0, 0, abs(q) * ww * roof)))
            for i in range(S):
                for q in range(2):
                    p = idx + i * 3 + q
                    u0, v0, u1, v1 = reg
                    f = lambda x, y: (u0 + (u1 - u0) * (x / 2 * .96 + .02), v0 + (v1 - v0) * (y * .97 + .015))
                    # darker toward the trunk, where light hardly reaches
                    quad((p, p + 3, p + 4, p + 1), [f(q, i / S), f(q, (i + 1) / S), f(q + 1, (i + 1) / S), f(q + 1, i / S)], sh * (.50 + .50 * (i + .5) / S) * (.72 + .28 * t))
            # snow pad: a lumpy pillow with real thickness
            load = R.uniform(.55, 1.15)
            if R.random() < .10:
                load *= .3
            thick = (.050 + .050 * L) * load
            NS = 5 if lod == 0 else 3
            NQ = 5 if lod == 0 else 3
            i0 = len(vs)
            for i in range(NS):
                s = .10 + .84 * i / (NS - 1)
                c = spine(s)
                ww = wid * (.62 + .5 * math.sin(min(1, s * 1.25) * math.pi * .8)) * (1.0 if lod == 0 else .95)
                en = math.sin(math.pi * (.10 + .84 * i / (NS - 1))) ** .5
                ww *= (.50 + .5 * en) * (1 + .30 * math.sin(s * 9 + j * 2.1 + w))
                for q in range(NQ):
                    x = q / (NQ - 1) * 2 - 1
                    lump = 1 + .55 * (noise.noise(Vector((zc * 3 + s * 3.1, x * 1.7, j * 5.3))))
                    e = max(0, 1 - abs(x) ** 2.6) * en * lump
                    jag = 1 + .22 * noise.noise(Vector((s * 5 + j, x * 3, zc)))
                    vs.append(c + sd * x * ww * jag + Vector((0, 0, -abs(x) * ww * roof + .02 + thick * 1.9 * e)))
            for i in range(NS - 1):
                for q in range(NQ - 1):
                    p = i0 + i * NQ + q
                    u0, v0, u1, v1 = SNOW
                    f = lambda x, y: (u0 + (u1 - u0) * x, v0 + (v1 - v0) * y)
                    quad((p, p + NQ, p + NQ + 1, p + 1), [f(q / (NQ - 1), i / (NS - 1)), f(q / (NQ - 1), (i + 1) / (NS - 1)), f((q + 1) / (NQ - 1), (i + 1) / (NS - 1)), f((q + 1) / (NQ - 1), i / (NS - 1))],
                         .74 + .26 * min(1, (i + .6) / (NS - 1) * 1.3))
    # snow cap on the leader
    c = Vector((0, 0, H)) + lean(H)
    i0 = len(vs)
    ns = 6 if lod == 0 else 4
    for i, (r, z) in enumerate(((.13, -.62), (.15, -.35), (.10, -.05), (.04, .14))):
        for s in range(ns):
            a = 2 * math.pi * s / ns
            vs.append(c + Vector((math.cos(a) * r, math.sin(a) * r, z)))
    for i in range(3):
        for s in range(ns):
            p, q = i0 + i * ns + s, i0 + i * ns + (s + 1) % ns
            f = lambda x, y: (SNOW[0] + (SNOW[2] - SNOW[0]) * (.42 + .16 * x), SNOW[1] + (SNOW[3] - SNOW[1]) * (.42 + .16 * y))
            quad((p, q, q + ns, p + ns), [f(s / ns, i / 3), f((s + 1) / ns, i / 3), f((s + 1) / ns, (i + 1) / 3), f(s / ns, (i + 1) / 3)], .95)

    me = bpy.data.meshes.new(f'tree{vi}_lod{lod}')
    me.from_pydata([tuple(p) for p in vs], [], fs)
    me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap')
    me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    # adding a layer moves the others in memory, so look both up again before writing
    ul, cl = me.uv_layers['UVMap'], me.color_attributes['Col']
    for p in me.polygons:
        for li, u in zip(p.loop_indices, uv[p.index]):
            ul.data[li].uv = u
            c = col[p.index]
            cl.data[li].color = (c, c, c, 1)
        p.use_smooth = True
    me.materials.append(m)
    me.color_attributes.active_color = cl
    me.color_attributes.render_color_index = 0
    o = link(bpy.data.objects.new(me.name, me))
    # bend normals outward so the crown lights like one soft shape instead of hundreds of flat cards
    ns_ = []
    for vtx in me.vertices:
        c = vtx.co
        out = Vector((c.x, c.y, 0)) - Vector((lean(c.z).x, lean(c.z).y, 0))
        out = out.normalized() if out.length > .05 else Vector((0, 0, 1))
        k = (out + Vector((0, 0, .45))).normalized()
        nn = vtx.normal if vtx.normal.z > 0 else -vtx.normal
        ns_.append((nn * .55 + k * .75).normalized())
    me.normals_split_custom_set_from_vertices([tuple(q) for q in ns_])
    return o


trees = {(i, l): build(i, l) for i in range(5) for l in (0, 1)}
print('TREE TRIS', {k: tris([o]) for k, o in trees.items()})

if 'export' in A:
    export('trees', list(trees.values()))

if 'review' in A:
    d = A[A.index('review') + 1]
    studio()
    for (i, l), o in trees.items():
        o.location = (i * 6 - 12, 0 if l == 0 else 9, 0)
    shot(f'{d}/trees.jpg', (-6, 27, 5), (0, 0, 8.0), 34, (1000, 640), 12)
    shot(f'{d}/trees_close.jpg', (-7.5, 7.5, 3.2), (-7, 0, 4.2), 40, (860, 620), 12)

if 'impostors' in A:
    VIEWS, CW, CH = 8, 192, 384
    for o in trees.values():
        o.hide_render = True
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[1].default_value = 0
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Raw'
    sc.render.resolution_x, sc.render.resolution_y = CW, CH
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.cycles.use_denoising = False
    sc.cycles.samples = 24
    sc.cycles.transparent_max_bounces = 32
    out = nt.nodes['Material Output']
    em = nt.nodes.new('ShaderNodeEmission')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mx = nt.nodes.new('ShaderNodeMixShader')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 6; ao.inputs['Distance'].default_value = 1.4
    aom = nt.nodes.new('ShaderNodeMapRange'); aom.inputs[1].default_value = .0; aom.inputs[2].default_value = .75; aom.inputs[3].default_value = .42; aom.inputs[4].default_value = 1
    nt.links.new(ao.outputs['AO'], aom.inputs[0])
    m2 = nt.nodes.new('ShaderNodeVectorMath'); m2.operation = 'SCALE'
    nt.links.new(mul.outputs[2], m2.inputs[0]); nt.links.new(aom.outputs[0], m2.inputs['Scale'])
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    enc = nt.nodes.new('ShaderNodeVectorMath'); enc.operation = 'MULTIPLY_ADD'; enc.inputs[1].default_value = (.5, .5, .5); enc.inputs[2].default_value = (.5, .5, .5)
    # shading normals flip on back faces; undo that so both sides light the same way
    fl = nt.nodes.new('ShaderNodeVectorMath'); fl.operation = 'SCALE'
    sg = nt.nodes.new('ShaderNodeMapRange'); sg.inputs[3].default_value = 1; sg.inputs[4].default_value = -1
    nt.links.new(geo.outputs['Backfacing'], sg.inputs[0])
    nt.links.new(geo.outputs['Normal'], fl.inputs[0]); nt.links.new(sg.outputs[0], fl.inputs['Scale'])
    nt.links.new(fl.outputs[0], enc.inputs[0])
    nt.links.new(im.outputs[1], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])
    cd = bpy.data.cameras.new('imp'); cd.type = 'ORTHO'
    cam = link(bpy.data.objects.new('imp', cd)); sc.camera = cam
    os.makedirs(os.path.join(CACHE, 'imp'), exist_ok=True)
    for i in range(5):
        o = trees[(i, 0)]
        o.hide_render = False
        H = VAR[i]['h'] * 1.05
        cd.ortho_scale = H
        for vw in range(VIEWS):
            a = 2 * math.pi * vw / VIEWS
            # view vw looks at the tree from azimuth a, measured in the game's x/z plane
            eye = P(math.sin(a) * 40, math.cos(a) * 40, H / 2 - .3 + 6)
            cam.location = eye
            cam.rotation_euler = (P(0, 0, H / 2 - .3) - eye).to_track_quat('-Z', 'Y').to_euler()
            for ps, src in (('c', m2.outputs[0]), ('n', enc.outputs[0])):
                nt.links.new(src, em.inputs[0])
                sc.render.filepath = os.path.join(CACHE, 'imp', f'{ps}_{i}_{vw}.png')
                bpy.ops.render.render(write_still=True)
        o.hide_render = True
