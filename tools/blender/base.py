"""Base area: garage with workshop bay, lodge, ticket hut and yard props. Original designs.

blender -b --factory-startup --python base.py -- [review DIR [views]] [bake] [size N] [only garage|lodge]
Each building faces +f and sits with its floor at z = 0. The game places them one by one.
Two atlases: base_a (garage) and base_b (lodge, hut, props).
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
only = A[A.index('only') + 1] if 'only' in A else None
reset()
parked = park()
Rn = random.Random(4)
siding = surface('siding', '#5d6f72', .55, .2, wear=.35, rust=.7, grime=.5, fade=.6, low=.5, bevel=.004)
trim = surface('trim', '#c7bfa9', .6, 0, wear=.5, rust=.45, grime=.6, low=.4)
metal = surface('roofmetal', '#4a4f52', .5, .4, wear=.3, rust=.6, grime=.4, fade=.4)
door = surface('door', '#9a4a2a', .5, .1, wear=.6, rust=.5, grime=.7, fade=.4, low=.6)
steel = surface('bsteel', '#7d8184', .42, .9, wear=.3, rust=.45, grime=.6, under='#b8bbbd', under_metal=1)
dark = surface('bdark', '#26292c', .6, .1, wear=.4, rust=.4, grime=.5)
concrete = surface('concrete', '#8b8a86', .9, 0, grime=.6, bump=.4, bump_scale=30, low=.0)
log = surface('log', '#7a4f2c', .75, 0, wood=True, grime=.8, fade=.35)
plank = surface('plank', '#8f6f4c', .8, 0, wood=True, grime=.7, fade=.4)
deckw = surface('deckw', '#86715a', .85, 0, wood=True, grime=.6, fade=.5)
green = surface('greentrim', '#27443a', .55, 0, wear=.55, grime=.6, fade=.35)
stone = surface('stone', '#7d7b78', .9, 0, grime=.8, bump=.7, bump_scale=14)
stone2 = surface('stone2', '#66625c', .9, 0, grime=.8, bump=.7, bump_scale=14)
shingle = surface('shingle', '#43413f', .9, 0, grime=.6, bump=.6, bump_scale=40, fade=.3)
white = surface('bwhite', '#ddd8ca', .6, 0, wear=.4, grime=.4)
yellow = surface('byellow', '#c0901c', .5, 0, wear=.8, rust=.4, grime=.6)
redp = surface('bred', '#9c2f1e', .5, 0, wear=.7, rust=.4, grime=.6)
rubber = surface('brubber', '#1b1b1d', .85, 0, grime=.4)
snow = simple('snowcap', '#e8eef6', .9)
ice = simple('icicle', '#cfe2ee', .08, alpha=.55)
glow = simple('lens_window', '#ffc276', .08, emit=.5)
bulb = simple('lens_work', '#fff1d6', .15, emit=.6)


def ribbed(p0, p1, z0, z1, mat, part, top=None, pitch=.30, d=.028):
    """Box-profile metal sheet from p0 to p1 (x, f). It faces left of travel."""
    (x0, f0), (x1, f1) = p0, p1
    L = math.hypot(x1 - x0, f1 - f0)
    ux, uf = (x1 - x0) / L, (f1 - f0) / L
    nx, nf = -uf, ux
    st = []
    n = max(1, round(L / pitch))
    w = L / n
    for i in range(n):
        for u, o in ((0, 0), (.62, 0), (.70, d), (.92, d)):
            st.append(((i + u) * w, o))
    st.append((L, 0))
    rows = []
    for s, o in st:
        x, f = x0 + ux * s + nx * o, f0 + uf * s + nf * o
        zt = top(s / L) if top else z1
        rows.append([(x, f, z0), (x, f, zt)])
    return loft(rows, mat, part, 0, 10)


def slab(corners, t, mat, part, bevel=.01):
    return plate(corners, t, mat, part, bevel)


def snowslab(a, b, c, d, t, part, seed=0, nu=22, nv=12, sag=.10):
    """Settled snow on a sloped roof. a,b run along the eave, d,c along the ridge."""
    a, b, c, d = [Vector(v) for v in (a, b, c, d)]
    top, bot = [], []
    for i in range(nu + 1):
        r0, r1 = [], []
        for j in range(nv + 1):
            u, v = i / nu, j / nv
            p = a.lerp(b, u).lerp(d.lerp(c, u), v)
            eu = min(u, 1 - u) * (b - a).length
            ev = min(v, 1.0 if False else 1) * (d - a).length
            k = min(1, eu / .35) ** .45 * min(1, (ev + .02) / .30) ** .45
            h = t * k * (.86 + .22 * noise.noise(Vector((p.x * .5 + seed, p.y * .5, 3))) + .06 * noise.noise(Vector((p.x * 1.8, p.y * 1.8, seed))))
            creep = (1 - v) ** 6 * .16 * (.7 + .6 * noise.noise(Vector((p.x * .9 + seed, 1, 9))))
            out = (a - d); out.z = 0; out = out.normalized() * creep
            r0.append((p.x + out.x, p.y + out.y, p.z + h - sag * (1 - v) ** 8 * .5))
            r1.append((p.x + out.x * .8, p.y + out.y * .8, p.z - .005 - sag * (1 - v) ** 8 * .8))
        top.append(r0); bot.append(r1)
    loft(top, snow, part, 0, 80)
    rim = [bot[i][0] for i in range(nu + 1)]
    loft([[bot[i][0], top[i][0]] for i in range(nu + 1)], snow, part, 0, 80)
    for i in (0, nu):
        loft([[bot[i][j], top[i][j]] for j in range(nv + 1)], snow, part, 0, 80)
    L = (b - a).length
    k = 0
    R = random.Random(seed + 5)
    while k < L:
        k += R.uniform(.12, .7)
        u = k / L
        if u > .98:
            break
        q = rim[min(nu, int(u * nu))]
        l = R.uniform(.08, .55) * (1.2 if R.random() > .8 else .7)
        p = a.lerp(b, u)
        cyl(R.uniform(.010, .022), (p.x + (q[0] - a.lerp(b, round(u * nu) / nu).x) * .8, p.y + (q[1] - a.lerp(b, round(u * nu) / nu).y) * .8, p.z - .06), (p.x, p.y, p.z - .06 - l), ice, part, 5, 0, 1, .002)


def window(x, z, w, h, f, part, mat=trim, bars=(1, 1), side=None, glass=glow, fr=.07):
    """Framed window on a wall facing +f (side None) or on a wall facing +-x at x (side = sign, x/f swapped)."""
    def b(cx, cz, sx, sz, d, m, off):
        if side is None:
            box((sx, d, sz), (x + cx, f + off, z + cz), m, part, bevel=min(.008, d * .3))
        else:
            box((d, sx, sz), (f + side * off, x + cx, z + cz), m, part, bevel=min(.008, d * .3))
    b(0, 0, w, h, .02, glass, .01)
    for s in (-1, 1):
        b(s * (w / 2 + fr / 2), 0, fr, h + 2 * fr, .08, mat, .04)
        b(0, s * (h / 2 + fr / 2), w + 2 * fr + (.10 if s < 0 else 0), fr, .08 + (.05 if s < 0 else 0), mat, .04)
    for i in range(1, bars[0] + 1):
        b(-w / 2 + w * i / (bars[0] + 1), 0, .035, h, .03, mat, .03)
    for i in range(1, bars[1] + 1):
        b(0, -h / 2 + h * i / (bars[1] + 1), w, .035, .03, mat, .03)


def rollup(x, w, h, f, part, mat, open_=0.0, win=True):
    """Sectional overhead door with tracks. open_ is how far it is raised."""
    n = 6
    sh = h / n
    for i in range(n):
        z = i * sh + open_ * h
        if z + sh > h + .02:
            continue
        box((w, .05, sh - .012), (x, f - .16, z + sh / 2), mat, part, bevel=.010)
        for k in range(3):
            box((w - .16, .015, .030), (x, f - .132, z + sh * (.25 + k * .25)), mat, part, bevel=.005, seg=1)
        if win and i == 3:
            for k in range(max(2, int(w // 1.3))):
                m = max(2, int(w // 1.3))
                box((.72, .02, sh * .58), (x - w / 2 + w * (k + .5) / m, f - .122, z + sh / 2), glow, part, bevel=0)
    for s in (-1, 1):
        box((.12, .22, h + .1), (x + s * (w / 2 + .06), f - .04, h / 2), trim, part, bevel=.012)
        box((.05, .10, h), (x + s * (w / 2 - .01), f - .20, h / 2), steel, part, bevel=.005)
    box((w + .36, .24, .20), (x, f - .04, h + .12), trim, part, bevel=.012)


def yardlamp(at, d, part):
    x, f, z = at
    cyl(.02, (x, f, z), (x + d[0] * .5, f + d[1] * .5, z + .12), dark, part, 10)
    c = (x + d[0] * .55, f + d[1] * .55, z + .06)
    lathe([(.03, .10), (.06, .08), (.17, -.02), (.18, -.05), (.165, -.05)], c, (0, 0, 1), dark, part, 20)
    lathe([(0, -.075), (.06, -.065), (.09, -.03), (.09, .0)], c, (0, 0, 1), bulb, part, 14)


PARTS = {}

# ================================================================= garage
if only in (None, 'garage'):
    G = 'garage'
    PARTS[G] = ((0, 0, 0), None)
    W, D, EH, RH = 11.0, 7.0, 4.9, 6.9  # half width, half depth, eave, ridge
    # the ridge runs front to back so the big doors sit under the gable
    ridge = lambda x: EH + (RH - EH) * (1 - abs(x) / W)
    box((2 * W + .3, 2 * D + .3, .5), (0, 0, -.20), concrete, G, bevel=.03)
    box((2 * W + .5, 1.6, .36), (0, D + .8, -.19), concrete, G, rot=(-2, 0, 0), bevel=.02)
    doors = [(-5.7, 9.2, 4.2), (3.0, 4.2, 3.5), (8.2, 4.2, 3.5)]
    edges = [-W]
    for x, w, h in doors:
        edges += [x - w / 2 - .12, x + w / 2 + .12]
    edges.append(W)
    for i in range(0, len(edges), 2):
        a, b = edges[i], edges[i + 1]
        if b - a > .05:
            ribbed((b, D), (a, D), .05, 0, siding, G, lambda u, a=a, b=b: ridge(b + (a - b) * u) - .02)
    for x, w, h in doors:
        ribbed((x + w / 2 + .12, D), (x - w / 2 - .12, D), h + .2, 0, siding, G, lambda u, x=x, w=w: ridge(x + (w / 2 + .12) * (1 - 2 * u)) - .02)
    ribbed((-W, -D), (W, -D), .05, 0, siding, G, lambda u: ridge(-W + 2 * W * u) - .02)
    ribbed((-W, D), (-W, -D), .05, EH, siding, G)
    ribbed((W, -D), (W, D), .05, EH, siding, G)
    rollup(*doors[0], D, G, door, .86)
    rollup(*doors[1], D, G, door)
    rollup(*doors[2], D, G, door)
    for s in (-1, 1):
        for f in (-D, D):
            box((.20, .20, EH), (s * W, f, EH / 2), trim, G, bevel=.015)
        # roof with standing seams, fascia and overhang
        ov = .55
        zz = lambda x: ridge(x) + .02
        e, r = W + ov, 0
        ez = EH - (RH - EH) * ov / W
        slab([(s * e, -D - .6, ez + .06), (s * e, D + .6, ez + .06), (0, D + .6, RH + .06), (0, -D - .6, RH + .06)], .06, metal, G)
        k = -D - .55
        while k < D + .6:
            t = math.atan2(RH - EH, W)
            box((math.hypot(W + ov, RH - ez), .035, .05), (s * e / 2, k, (ez + RH) / 2 + .11), metal, G, rot=(0, s * math.degrees(t), 0), bevel=.006, seg=1)
            k += .55
        for f in (-D - .62, D + .62):
            slab([(s * (e + .02), f, ez - .16), (s * (e + .02), f, ez + .12), (0, f, RH + .12), (0, f, RH - .16)], .05, trim, G)
        box((.05, 2 * D + 1.24, .26), (s * (e + .02), 0, ez - .03), trim, G, bevel=.01)
        tube([(s * (e + .08), -D - .6, ez + .02), (s * (e + .08), D + .6, ez - .02)], .06, trim, G, 8, 0)
        tube([(s * (e + .08), D + .45, ez - .03), (s * (W + .10), D + .12, EH - .5), (s * (W + .10), D + .12, .3), (s * (W + .3), D + .3, .15)], .045, trim, G, 8, .08)
        snowslab((s * (e + .02), -D - .55, ez + .10), (s * (e + .02), D + .55, ez + .10), (0, D + .55, RH + .10), (0, -D - .55, RH + .10), .42, G, seed=3 + s)
    # interior: frames, bench, shelves, drums, lamps
    for f in (-D + .15, -2.4, 2.2, D - .3):
        for s in (-1, 1):
            box((.22, .22, EH), (s * (W - .15), f, EH / 2), dark, G, bevel=.01)
            t = math.degrees(math.atan2(RH - EH, W))
            box((math.hypot(W, RH - EH), .16, .28), (s * W / 2, f, (EH + RH) / 2 - .20), dark, G, rot=(0, s * t, 0), bevel=.01)
    slab([(-W + .05, -D + .06, .06), (W - .05, -D + .06, .06), (W - .05, -D + .06, EH), (-W + .05, -D + .06, EH)], .02, white, G, 0)
    for s in (-1, 1):
        slab([(s * (W - .05), -D, .06), (s * (W - .05), D, .06), (s * (W - .05), D, EH), (s * (W - .05), -D, EH)], .02, white, G, 0)
        slab([(s * W, -D, EH - .05), (s * W, D, EH - .05), (0, D, RH - .06), (0, -D, RH - .06)], .02, white, G, 0)
    box((6.4, .75, .08), (-5.8, -D + .55, .95), plank, G, bevel=.01)
    for x in (-8.9, -6.9, -4.7, -2.7):
        box((.10, .6, .9), (x, -D + .55, .46), dark, G, bevel=.01)
    box((5.6, .04, 1.2), (-5.8, -D + .10, 1.95), plank, G, bevel=.006)
    for k in range(17):
        x = -8.4 + k * .32
        l = Rn.uniform(.2, .55)
        box((Rn.uniform(.03, .07), .025, l), (x, -D + .14, 2.30 - l / 2), Rn.choice([steel, redp, yellow, dark]), G, bevel=.006, seg=1)
        box((Rn.uniform(.06, .12), .03, .05), (x, -D + .14, 2.30), steel, G, bevel=.006, seg=1)
    box((.9, .55, .85), (-1.6, -D + .5, .50), redp, G, bevel=.02)
    for k in range(5):
        box((.82, .02, .13), (-1.6, -D + .785, .20 + k * .155), redp, G, bevel=.006)
        box((.5, .03, .02), (-1.6, -D + .80, .235 + k * .155), steel, G, bevel=.004, seg=1)
    box((.35, .3, .28), (-8.3, -D + .5, 1.13), dark, G, bevel=.02)
    tube([(-4.4, -D + .55, 1.0), (-4.4, -D + .55, 1.18), (-4.1, -D + .75, 1.18)], .05, steel, G, 10, .03)
    for x, f, m in ((9.9, -6.0, redp), (9.2, -6.2, dark), (9.8, -5.2, yellow)):
        lathe([(0, .05), (.29, .05), (.30, .08), (.29, .32), (.305, .34), (.29, .36), (.29, .62), (.305, .64), (.29, .66), (.29, .92), (.30, .95), (.28, .95), (.27, .92), (0, .92)], (x, f, 0), (0, 0, 1), m, G, 24)
    for x in (2.2, 5.4):
        for z in (.35, 1.15, 1.95, 2.75):
            box((2.5, .55, .04), (x, -D + .45, z), dark, G, bevel=.004)
            for k in range(6):
                if Rn.random() < .75:
                    h = Rn.uniform(.15, .45)
                    box((Rn.uniform(.2, .36), .38, h), (x - 1.0 + k * .4, -D + .45, z + .02 + h / 2), Rn.choice([plank, dark, white, redp, steel, yellow]), G, bevel=.012)
        for dx in (-1.25, 1.25):
            for df in (.2, .7):
                box((.05, .05, 3.0), (x + dx, -D + df, 1.5), dark, G, bevel=.004)
    for k in range(4):
        lathe([(.26, -.11), (.40, -.13), (.45, -.06), (.45, .06), (.40, .13), (.26, .11)], (8.2, -6.2, .14 + k * .26), (0, 0, 1), rubber, G, 24)
    for x in (-6.5, 0, 6.5):
        for f in (-3.6, 3.2):
            box((1.5, .22, .10), (x, f, 4.45), dark, G, bevel=.02)
            box((1.4, .16, .02), (x, f, 4.395), bulb, G, bevel=0)
            for dx in (-.6, .6):
                tube([(x + dx, f, 4.5), (x + dx, f, ridge(x + dx) - .3)], .006, steel, G, 5, 0)
    # outside: sign, lamps, side door, windows, vents, meter
    box((5.0, .08, .72), (3.6, D + .10, 5.30), green, G, bevel=.02)
    text('GROOMING & REPAIR', .36, (3.6, D + .145, 5.30), (0, 1, 0), (0, 0, 1), white, G, .012, spacing=1.08)
    for x in (-10.3, -.72, 5.6, 10.6):
        yardlamp((x, D + .05, 4.35), (0, 1), G)
    for f in (-4.6, -1.4, 1.8):
        window(f, 2.2, 1.1, .9, W + .02, G, bars=(1, 0), side=1)
    box((.06, 1.0, 2.1), (W + .04, 4.9, 1.08), door, G, bevel=.012)
    for s in (-1, 1):
        box((.12, .10, 2.25), (W + .05, 4.9 + s * .55, 1.12), trim, G, bevel=.01)
    box((.12, 1.2, .10), (W + .05, 4.9, 2.25), trim, G, bevel=.01)
    cyl(.02, (W + .07, 4.55, 1.05), (W + .13, 4.55, 1.05), steel, G, 10)
    box((.35, 1.5, .12), (W + .35, 4.9, .02), concrete, G)
    lathe([(.16, 0), (.16, 1.0), (.24, 1.05), (.24, 1.12), (.0, 1.30)], (5.5, -3.2, 6.05), (0, 0, 1), steel, G, 18)
    # workshop bay, a lean-to on the -x side
    LW, LD = 6.4, 5.0
    lx0, lx1 = -W - LW, -W
    lz0, lz1 = 3.3, 4.55
    box((LW + .2, 2 * LD + .2, .5), ((lx0 + lx1) / 2, -1.2, -.20), concrete, G, bevel=.03)
    F0, F1 = -1.2 - LD, -1.2 + LD
    top = lambda x: lz0 + (lz1 - lz0) * (x - lx0) / LW
    dx, dw, dh = lx0 + 2.9, 4.0, 2.75
    for a, b, z in ((lx0, dx - dw / 2 - .12, .05), (dx + dw / 2 + .12, lx1, .05), (dx - dw / 2 - .12, dx + dw / 2 + .12, dh + .2)):
        ribbed((b, F1), (a, F1), z, 0, siding, G, lambda u, a=a, b=b: top(b + (a - b) * u))
    ribbed((lx0, F0), (lx1, F0), .05, 0, siding, G, lambda u: top(lx0 + LW * u))
    ribbed((lx0, F1), (lx0, F0), .05, lz0, siding, G)
    rollup(dx, dw, dh, F1, G, door)
    for f in (F0, F1):
        box((.16, .16, lz0), (lx0, f, lz0 / 2), trim, G, bevel=.012)
    slab([(lx0 - .45, F0 - .4, top(lx0 - .45) + .08), (lx0 - .45, F1 + .4, top(lx0 - .45) + .08), (lx1, F1 + .4, lz1 + .08), (lx1, F0 - .4, lz1 + .08)], .06, metal, G)
    for f in (F0 - .42, F1 + .42):
        slab([(lx0 - .47, f, top(lx0 - .45) - .10), (lx0 - .47, f, top(lx0 - .45) + .13), (lx1, f, lz1 + .13), (lx1, f, lz1 - .10)], .05, trim, G)
    box((.05, F1 - F0 + .84, .22), (lx0 - .47, -1.2, top(lx0 - .45) + .02), trim, G, bevel=.01)
    snowslab((lx0 - .45, F0 - .38, top(lx0 - .45) + .11), (lx0 - .45, F1 + .38, top(lx0 - .45) + .11), (lx1, F1 + .38, lz1 + .11), (lx1, F0 - .38, lz1 + .11), .38, G, seed=21, nu=16)
    window(-3.6, 1.8, 1.0, .8, lx0 - .02, G, bars=(1, 0), side=-1)
    window(.6, 1.8, 1.0, .8, lx0 - .02, G, bars=(1, 0), side=-1)
    box((2.2, .06, .42), (dx, F1 + .10, 3.22), green, G, bevel=.015)
    text('WORKSHOP', .24, (dx, F1 + .135, 3.22), (0, 1, 0), (0, 0, 1), white, G, .01, spacing=1.08)
    yardlamp((lx1 - .5, F1 + .04, 3.2), (0, 1), G)
    # stove pipe and a stack of pallets
    tube([(lx0 + 1.2, F0 + 1.2, 3.4), (lx0 + 1.2, F0 + 1.2, 5.0)], .10, steel, G, 14, 0)
    lathe([(.18, 0), (.02, .14), (0, .14)], (lx0 + 1.2, F0 + 1.2, 5.06), (0, 0, 1), steel, G, 16)
    for k in range(5):
        for j in range(5):
            box((1.2, .10, .02), (lx0 - 1.0, F0 + 1.2 + j * .24, .14 * k + .13), plank, G, rot=(0, 0, k * 3), bevel=.003, seg=1)
        for j in (-.5, 0, .5):
            box((.09, 1.05, .09), (lx0 - 1.0 + j, F0 + 1.68, .14 * k + .07), plank, G, rot=(0, 0, k * 3), bevel=.004, seg=1)

# ================================================================= lodge
if only in (None, 'lodge'):
    L = 'lodge'
    PARTS[L] = ((0, 0, 0), None)
    W, D, EH, RH = 8.0, 5.2, 3.6, 8.2
    slope = (RH - EH) / W
    ridge = lambda x: RH - abs(x) * slope
    # stone skirt from individual blocks
    box((2 * W - .1, 2 * D - .1, 1.0), (0, 0, .35), stone2, L, bevel=.02)

    def stones(p0, p1, z0, z1):
        (x0, f0), (x1, f1) = p0, p1
        n = math.hypot(x1 - x0, f1 - f0)
        z = z0
        while z < z1 - .05:
            h = min(Rn.uniform(.20, .32), z1 - z)
            s = -Rn.uniform(0, .3)
            while s < n:
                w = Rn.uniform(.30, .70)
                a, b = max(0, s), min(n, s + w)
                if b - a > .08:
                    m = (a + b) / 2 / n
                    c = (x0 + (x1 - x0) * m, f0 + (f1 - f0) * m, z + h / 2)
                    d = .16 + Rn.uniform(0, .07)
                    sz = (b - a - .02, d, h - .02) if abs(x1 - x0) > abs(f1 - f0) else (d, b - a - .02, h - .02)
                    box(sz, c, Rn.choice([stone, stone2, stone]), L, bevel=.03, seg=1)
                s += w
            z += h
    stones((-W, D), (W, D), -.1, .95); stones((-W, -D), (W, -D), -.1, .95)
    stones((-W, -D), (-W, D), -.1, .95); stones((W, -D), (W, D), -.1, .95)
    # log walls
    ld = .29
    k = 0
    z = .95 + ld / 2
    while z < RH - .5:
        half = W if z < EH else (RH - z) / slope
        for s in (-1, 1):
            if s < 0 or half * 2 < 1.2:
                tube([(-half - (.28 if z < EH else -.05), s * D, z), (half + (.28 if z < EH else -.05), s * D, z)], ld / 2 * 1.04, log, L, 8, 0)
            else:
                # front wall leaves room for the big window and the doors
                op = 2.5
                if z < 6.6:
                    o = op if z < 5.0 else op * max(.05, (6.9 - z) / 1.9)
                    for t in (-1, 1):
                        if half > o + .1:
                            tube([(t * o, D, z), (t * (half + (.28 if z < EH else -.05)), D, z)], ld / 2 * 1.04, log, L, 8, 0)
                else:
                    tube([(-half, D, z), (half, D, z)], ld / 2 * 1.04, log, L, 8, 0)
            if z < EH:
                tube([(s * W, -D - .28, z + ld / 2), (s * W, D + .28, z + ld / 2)], ld / 2 * 1.04, log, L, 8, 0)
        z += ld
    # tall window wall
    slab([(-2.45, D - .06, 1.0), (2.45, D - .06, 1.0), (2.45, D - .06, 5.0), (0, D - .06, 6.85), (-2.45, D - .06, 5.0)], .02, glow, L, 0)
    for x in (-2.5, -1.25, 0, 1.25, 2.5):
        h = 5.0 + (2.5 - abs(x)) / 2.5 * 1.9 - 1.0
        box((.16, .20, h), (x, D + .02, 1.0 + h / 2), log, L, bevel=.02)
    for z in (3.15, 5.0):
        box((5.1, .18, .15), (0, D + .02, z), log, L, bevel=.02)
    for s in (-1, 1):
        slab([(s * 2.6, D + .02, 4.95), (0, D + .02, 6.95), (0, D + .02, 7.12), (s * 2.6, D + .02, 5.12)], .18, log, L, .02)
    # doors in the middle
    for s in (-1, 1):
        box((.98, .07, 2.05), (s * .55, D + .08, 2.02), green, L, bevel=.015)
        box((.62, .03, 1.15), (s * .55, D + .115, 2.30), glow, L, bevel=0)
        box((.03, .06, .30), (s * .12, D + .14, 1.95), steel, L, bevel=.01)
    # roof
    ov, of = 1.0, 1.6
    e = W + ov
    ez = RH - e * slope
    for s in (-1, 1):
        slab([(s * e, -D - .8, ez + .10), (s * e, D + of, ez + .10), (0, D + of, RH + .10), (0, -D - .8, RH + .10)], .14, shingle, L, .02)
        slab([(s * (e - .05), -D - .75, ez - .02), (s * (e - .05), D + of - .05, ez - .02), (0, D + of - .05, RH - .02), (0, -D - .75, RH - .02)], .06, plank, L, 0)
        for f in (-D - .82, D + of + .02):
            slab([(s * (e + .02), f, ez - .20), (s * (e + .02), f, ez + .18), (0, f, RH + .20), (0, f, RH - .18)], .09, green, L, .015)
        box((.08, 2 * D + of + .8, .28), (s * (e + .03), (of - .8) / 2, ez + .02), green, L, bevel=.015)
        k = -D
        while k < D + of:
            sl = math.degrees(math.atan(slope))
            tube([(s * (e - .06), k, ez - .14), (s * (W - .6), k, RH - (W - .6) * slope - .14)], .085, log, L, 7, 0)
            k += 1.1
        snowslab((s * (e + .02), -D - .78, ez + .18), (s * (e + .02), D + of, ez + .18), (0, D + of, RH + .18), (0, -D - .78, RH + .18), .55, L, seed=40 + s, nu=26, nv=14)
    # porch frame under the gable overhang
    for s in (-1, 1):
        x = s * 5.6
        tube([(x, D + 1.25, .55), (x, D + 1.25, ridge(x) - .15)], .15, log, L, 10, 0)
        tube([(x, D + 1.25, ridge(x) - 1.1), (x - s * 1.0, D + 1.25, ridge(x - s) - .25)], .08, log, L, 8, 0)
    tube([(-6.4, D + 1.25, 4.35), (6.4, D + 1.25, 4.35)], .14, log, L, 10, 0)
    for x in (-3.4, 0, 3.4):
        tube([(x, D + 1.25, 4.35), (x, D + 1.25, ridge(x) - .15)], .10, log, L, 8, 0)
    # deck, steps, rail
    dz, d0, d1 = .92, D, D + 4.2
    for k in range(29):
        box((13.4, .135, .05), (0, d0 + .10 + k * .145, dz), deckw, L, bevel=.006, seg=1)
    box((13.5, .08, .26), (0, d1 + .02, dz - .14), deckw, L, bevel=.01)
    for s in (-1, 1):
        box((.08, 4.2, .26), (s * 6.72, (d0 + d1) / 2, dz - .14), deckw, L, bevel=.01)
    for x in (-6.5, -3.3, -1.7, 1.7, 3.3, 6.5):
        box((.16, .16, 1.0), (x, d1 - .1, .40), log, L, bevel=.015)
        box((.11, .11, 1.05), (x, d1 - .05, dz + .52), log, L, bevel=.015)
    for a, b in ((-6.5, -1.7), (1.7, 6.5)):
        for z in (.35, .68):
            box((b - a, .04, .09), ((a + b) / 2, d1 - .05, dz + z), log, L, bevel=.008)
        box((b - a + .1, .15, .05), ((a + b) / 2, d1 - .05, dz + 1.05), deckw, L, bevel=.01)
    for s in (-1, 1):
        for z in (.35, .68):
            box((.04, 4.1, .09), (s * 6.6, (d0 + d1) / 2, dz + z), log, L, bevel=.008)
        box((.15, 4.2, .05), (s * 6.6, (d0 + d1) / 2, dz + 1.05), deckw, L, bevel=.01)
        box((.11, .11, 1.05), (s * 6.6, D + 2.0, dz + .52), log, L, bevel=.015)
    for k in range(5):
        for j in (0, 1):
            box((3.2, .15, .05), (0, d1 + .16 + k * .31 + j * .155, dz - .18 * (k + 1)), deckw, L, bevel=.006, seg=1)
    for s in (-1, 1):
        slab([(s * 1.62, d1, dz - .30), (s * 1.62, d1, dz), (s * 1.62, d1 + 1.6, -.05), (s * 1.62, d1 + 1.3, -.05)], .06, deckw, L, .008)
        tube([(s * 1.62, d1 - .02, dz + .95), (s * 1.62, d1 + 1.5, .95), (s * 1.62, d1 + 1.5, 0)], .03, dark, L, 8, .08)
    # chimney
    for z in [i * .30 for i in range(32)]:
        for dx in (-.42, .06, .48):
            for df in (-1, 1):
                w = Rn.uniform(.36, .56)
                box((w, .22, .28), (-W - .55 + dx * .9 + .0, -1.0 + df * .42, z + Rn.uniform(.10, .16)), Rn.choice([stone, stone2]), L, bevel=.03, seg=1)
        box((.95, .8, .29), (-W - .55, -1.0, z + .14), stone2, L, bevel=.03, seg=1)
    box((1.35, 1.35, .14), (-W - .55, -1.0, 9.72), concrete, L, bevel=.03)
    cyl(.16, (-W - .55, -1.0, 9.75), (-W - .55, -1.0, 10.2), dark, L, 16)
    # side and back windows, sign, lamps
    for s in (-1, 1):
        for f in ((-3.2, 1.6) if s < 0 else (-3.2, -.4, 2.4)):
            window(f, 2.35, 1.4, 1.2, s * W + s * .14, L, green, bars=(1, 1), side=s)
        window(s * 4.8, 2.35, 1.5, 1.3, D + .13, L, green, bars=(1, 1))
        yardlamp((s * 2.9, D + .16, 3.2), (0, 1), L)
    o = [window(x, 2.35, 1.4, 1.2, D, 'back', green) for x in (-4.5, 0, 4.5)]
    for ob in [o for o in parked if o.get('part') == 'back']:
        ob.data.transform(Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Translation(P(0, .13, 0)))
        ob['part'] = L
        ob.data.update()
    box((3.6, .09, .62), (0, D + 1.42, 4.75), plank, L, bevel=.03)
    text('TIDELINE LODGE', .30, (0, D + 1.472, 4.75), (0, 1, 0), (0, 0, 1), white, L, .012, spacing=1.08)

    # ------------------------------------------------------------- ticket hut
    H = 'hut'
    PARTS[H] = ((0, 0, 0), None)
    W, D, EH, RH = 1.9, 1.5, 2.45, 3.55
    box((4.0, 3.2, .3), (0, 0, .05), deckw, H, bevel=.02)
    rg = lambda x: RH - abs(x) / W * (RH - EH)
    for k in range(9):
        z = .32 + k * .26
        for s in (-1, 1):
            box((.05, 2 * D, .27), (s * W, 0, z), plank, H, rot=(0, s * -6, 0), bevel=.006, seg=1)
            if s < 0 or not 1.0 < z < 2.25:
                box((2 * W, .05, .27), (0, s * D, z), plank, H, rot=(s * 6, 0, 0), bevel=.006, seg=1)
            else:
                for t in (-1, 1):
                    box((.55, .05, .27), (t * (W - .275), D, z), plank, H, rot=(6, 0, 0), bevel=.006, seg=1)
    for s in (-1, 1):
        for f in (-D, D):
            box((.13, .13, EH + .1), (s * W, f, EH / 2 + .1), green, H, bevel=.012)
        slab([(-W, s * D, EH + .0), (W, s * D, EH + .0), (0, s * D, RH)], .05, plank, H, .005)
        ez = EH - .28 * (RH - EH) / W * 1.6
        slab([(s * (W + .45), -D - .4, ez + .05), (s * (W + .45), D + .75, ez + .05), (0, D + .75, RH + .08), (0, -D - .4, RH + .08)], .08, shingle, H, .012)
        for f in (-D - .42, D + .77):
            slab([(s * (W + .47), f, ez - .08), (s * (W + .47), f, ez + .10), (0, f, RH + .13), (0, f, RH - .06)], .05, green, H, .008)
        snowslab((s * (W + .45), -D - .38, ez + .09), (s * (W + .45), D + .73, ez + .09), (0, D + .73, RH + .12), (0, -D - .38, RH + .12), .34, H, seed=60 + s, nu=12, nv=8)
    window(0, 1.62, 2.4, 1.05, D - .03, H, green, bars=(2, 0))
    box((2.9, .42, .06), (0, D + .22, 1.02), deckw, H, bevel=.012)
    for x in (-1.1, 1.1):
        slab([(x, D + .02, .70), (x, D + .02, .98), (x, D + .36, .98)], .05, green, H, .006)
    box((2.2, .06, .42), (0, D + .14, 2.62), green, H, bevel=.015)
    text('TICKETS', .27, (0, D + .175, 2.62), (0, 1, 0), (0, 0, 1), white, H, .01, spacing=1.12)
    yardlamp((1.55, D + .05, 2.35), (0, 1), H)
    box((.06, .85, 1.95), (W + .04, -.3, 1.20), green, H, bevel=.012)
    box((.70, .03, .95), (-1.62, D + .05, 1.55), white, H, bevel=.006)
    for k in range(6):
        box((.52 - (k % 3) * .08, .012, .035), (-1.65, D + .068, 1.90 - k * .13), dark if k else redp, H, bevel=0)

    # ------------------------------------------------------------- props
    B = 'bench'
    PARTS[B] = ((0, 0, 0), None)
    for k in range(5):
        box((1.8, .14, .045), (0, -.32 + k * .16, .75), deckw, B, bevel=.008)
    for s in (-1, 1):
        for k in range(2):
            box((1.8, .14, .045), (0, s * (.66 + k * .16), .45), deckw, B, bevel=.008)
        for x in (-.65, .65):
            slab([(x, s * .12, .73), (x, s * .24, .73), (x, s * .72, 0), (x, s * .60, 0)], .05, deckw, B, .006)
    for x in (-.65, .65):
        box((.05, 1.7, .10), (x, 0, .41), deckw, B, bevel=.008)
        box((.05, .8, .09), (x, 0, .70), deckw, B, bevel=.008)
    loft([[(-.88 + 1.76 * i / 10, -.38 + .76 * j / 6, .775 + .20 * (min(1, min(i, 10 - i) / 1.4) * min(1, min(j, 6 - j) / 1.2)) ** .5 * (.9 + .2 * noise.noise(Vector((i * .4, j * .4, 0))))) for j in range(7)] for i in range(11)], snow, B, 0, 80)

    K = 'rack'
    PARTS[K] = ((0, 0, 0), None)
    for s in (-1, 1):
        for x in (-1.6, 1.6):
            tube([(x, s * .38, 0), (x, 0, 1.0)], .045, log, K, 8, 0)
    tube([(-1.75, 0, 1.0), (1.75, 0, 1.0)], .055, log, K, 8, 0)
    tube([(-1.75, .20, .42), (1.75, .20, .42)], .04, log, K, 8, 0)
    for k in range(15):
        tube([(-1.5 + k * .21, .02, 1.05), (-1.5 + k * .21, .17, 1.07)], .012, steel, K, 6, 0)

    M = 'mapboard'
    PARTS[M] = ((0, 0, 0), None)
    for s in (-1, 1):
        tube([(s * 1.5, 0, -.2), (s * 1.5, 0, 2.75)], .10, log, M, 9, 0)
        slab([(s * 1.95, -.35, 2.62), (s * 1.95, .45, 2.62), (0, .45, 3.05), (0, -.35, 3.05)], .06, shingle, M, .01)
        snowslab((s * 1.95, -.33, 2.65), (s * 1.95, .43, 2.65), (0, .43, 3.08), (0, -.33, 3.08), .24, M, seed=80 + s, nu=8, nv=6)
    box((2.9, .06, 1.5), (0, .04, 1.72), white, M, bevel=.01)
    for z in (.94, 2.50):
        box((3.1, .10, .10), (0, .05, z), green, M, bevel=.012)
    # a painted trail map: hill, runs, lift
    slab([(-1.35, .078, 1.02), (1.35, .078, 1.02), (.9, .078, 1.55), (.35, .078, 2.30), (.05, .078, 2.12), (-.35, .078, 2.36), (-.95, .078, 1.60)], .006, siding, M, 0)
    for pts, m in (([(-.30, 2.25), (-.75, 1.85), (-.55, 1.55), (-.72, 1.30), (-.2, 1.10)], green), ([(-.22, 2.20), (.55, 1.80), (.50, 1.40), (.05, 1.10)], dark), ([(-.28, 2.22), (.0, 1.75), (-.02, 1.40), (-.05, 1.10)], redp)):
        tube([(x, .086, z) for x, z in pts], .016, m, M, 5, .12)
    text('TIDELINE MOUNTAIN', .17, (0, .085, 2.40), (0, 1, 0), (0, 0, 1), dark, M, .004, spacing=1.05)

    T = 'tank'
    PARTS[T] = ((0, 0, 0), None)
    lathe([(0, -1.25), (.3, -1.22), (.52, -1.08), (.55, -.95), (.55, .95), (.52, 1.08), (.3, 1.22), (0, 1.25)], (0, 0, 1.45), (1, 0, 0), white, T, 28)
    for x in (-.8, .8):
        for f in (-.45, .45):
            box((.09, .09, 1.1), (x, f, .55), dark, T, bevel=.008)
        box((.09, 1.0, .09), (x, 0, 1.0), dark, T, bevel=.008)
    text('DIESEL', .26, (0, .555, 1.5), (0, 1, 0), (0, 0, 1), redp, T, .004, spacing=1.1)
    box((.42, .3, .5), (1.05, .62, .85), redp, T, bevel=.03)
    hose((1.15, .78, .9), (.75, .70, .95), .35, .018, rubber, T)
    loft([[(-1.15 + 2.3 * i / 10, -.42 + .84 * j / 6, 1.45 + math.sqrt(max(0, .5525 ** 2 - (-.42 + .84 * j / 6) ** 2)) + .18 * (min(1, min(i, 10 - i) / 1.4) * min(1, min(j, 6 - j) / 1.2)) ** .5) for j in range(7)] for i in range(11)], snow, T, 0, 80)

    Lp = 'lamppost'
    PARTS[Lp] = ((0, 0, 0), None)
    lathe([(.16, 0), (.16, .25), (.10, .32), (.075, 3.0), (.06, 6.4), (0, 6.4)], (0, 0, 0), (0, 0, 1), dark, Lp, 12)
    for s in (-1, 1):
        tube([(0, 0, 6.2), (s * .5, 0, 6.45), (s * 1.0, 0, 6.42)], .035, dark, Lp, 8, .15)
        box((.62, .26, .12), (s * 1.15, 0, 6.40), dark, Lp, bevel=.03)
        box((.48, .19, .02), (s * 1.17, 0, 6.335), bulb, Lp, bevel=0)

    Sg = 'sign'
    PARTS[Sg] = ((0, 0, 0), None)
    for s in (-1, 1):
        tube([(s * 2.1, 0, -.3), (s * 2.1, 0, 3.0)], .16, log, Sg, 10, 0)
    for k in range(4):
        box((4.6, .10, .36), (0, .06, .95 + k * .38), plank, Sg, bevel=.02)
    text('TIDELINE', .62, (0, .115, 1.80), (0, 1, 0), (0, 0, 1), white, Sg, .02, spacing=1.12)
    text('MOUNTAIN', .30, (0, .115, 1.18), (0, 1, 0), (0, 0, 1), white, Sg, .015, spacing=1.6)
    loft([[(-2.35 + 4.7 * i / 16, -.01 + .14 * j / 4, 2.19 + .22 * (min(1, min(i, 16 - i) / 1.4) * min(1, min(j, 4 - j) / .9 + .2)) ** .5) for j in range(5)] for i in range(17)], snow, Sg, 0, 80)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items()}, tris())

if 'review' in A:
    d = A[A.index('review') + 1]
    off = {'garage': (0, 0), 'lodge': (0, 0), 'hut': (16, 2), 'bench': (12, 6), 'rack': (12, 9), 'mapboard': (19.5, 5), 'tank': (22, 0), 'lamppost': (21, 7), 'sign': (15, 11)}
    for k, v in off.items():
        if k in made:
            made[k].location = P(v[0], v[1], .12)
    studio('night' in A)
    if 'night' in A:
        for m, e in ((glow, 1.6), (bulb, 14)):
            m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = e
    views = {'g1': ((-14, 24, 5), (-2, 0, 2.6), 32), 'g2': ((22, 16, 4), (2, 0, 2.8), 34), 'gin': ((-5.5, 12, 2.2), (-3, -4, 1.8), 26),
             'l1': ((-13, 20, 4.2), (0, 0, 3.6), 32), 'l2': ((17, 17, 5), (3, 0, 3), 32), 'props': ((10, 17, 3), (17, 4, 1.4), 32)}
    for v in [v for v in views if v in A]:
        shot(f'{d}/base_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10)
elif 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    n = 'base_a' if only == 'garage' else 'base_b'
    bake(n, list(made.values()), size, margin=4, apart=only != 'garage')
    export(n)
