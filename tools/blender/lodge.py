"""The day lodge: a timber-frame hall with a glazed gable, a stone chimney, a deck and a rentals wing. Original design.

blender -b --factory-startup --python lodge.py -- [review DIR [views]] [bake] [size N]
It faces +f and stands with the ground at z = 0. Built the way such lodges are: a stone plinth, board and batten
walls, posts and trusses of heavy timber joined with bolted steel plates, and a steep roof that carries its snow.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
box_ = box


def box(*a, seg=1, **k):  # a single bevel is enough at this size, and there are thousands of them
    return box_(*a, seg=seg, **k)


reset()
parked = park()
Rn = random.Random(11)
cedar = surface('cedar', '#6b4630', .78, 0, wood=True, grime=.8, fade=.35, low=.25)
cedar2 = surface('cedar2', '#573826', .78, 0, wood=True, grime=.8, fade=.3)
timber = surface('timber', '#a4703f', .68, 0, wood=True, grime=.75, fade=.35)
deckw = surface('ldeck', '#8c755c', .85, 0, wood=True, grime=.6, fade=.5)
soffit = surface('soffit', '#b98a58', .7, 0, wood=True, grime=.5)
green = surface('ltrim', '#234236', .55, 0, wear=.3, grime=.6, fade=.3)
roof = surface('lroof', '#3b4340', .45, .5, wear=.15, grime=.4, fade=.3)
stone = surface('lstone', '#85817b', .9, 0, grime=.9, bump=.8, bump_scale=13)
stone2 = surface('lstone2', '#6a655e', .9, 0, grime=.9, bump=.8, bump_scale=13)
stone3 = surface('lstone3', '#958b7c', .9, 0, grime=.9, bump=.8, bump_scale=13)
mortar = surface('mortar', '#5f5b55', .95, 0, grime=.9, bump=.4, bump_scale=30)
cap = surface('lcap', '#98958e', .85, 0, grime=.6, bump=.35, bump_scale=30)
iron = surface('liron', '#26282a', .5, .6, wear=.35, rust=.25, grime=.5)
steel = surface('lsteel', '#8d9194', .38, .9, wear=.2, grime=.5)
white = surface('lwhite', '#e4dcc8', .6, 0, grime=.35)
red = surface('lred', '#9c3322', .5, 0, wear=.4, grime=.5)
letters = simple('lettering', '#e9e0ca', .6)  # too fine for the shared picture
snow = simple('snowcap', '#e8eef6', .9)
ice = simple('icicle', '#cfe2ee', .08, alpha=.55)
glow = simple('lens_window', '#ffc276', .08, emit=.5)
hall = simple('lens_hall', '#ffc276', .08, emit=.5)  # glass that looks into the big room
bulb = simple('lens_work', '#fff1d6', .15, emit=.6)
STONES = [stone, stone2, stone, stone3]
L = 'lodge'
W, D, EH, RH = 8.0, 5.2, 4.1, 9.3
slope = (RH - EH) / W
ridge = lambda x: RH - abs(x) * slope
BASE = .95


def beam(a, b, w, h, mat=timber, part=L, up=(0, 0, 1), bevel=.018, lift=0):
    """A squared timber from a to b, w wide and h deep."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    u = Vector(up)
    u = (u - d * u.dot(d))
    u = u.normalized() if u.length > .01 else Vector((1, 0, 0))
    s = d.cross(u) * w / 2
    u = u * h / 2
    c = Vector((0, 0, lift))
    return finish(mesh('beam', [P(*(p + c + s * i + u * j)) for p in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                       [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]), mat, bevel, 1, part)


def batten(p0, p1, z0, top, mat=cedar, pitch=.34, seed=0):
    """Board and batten wall from p0 to p1. It faces left of travel. top is a height or a function of the metres along."""
    (x0, f0), (x1, f1) = p0, p1
    n_ = math.hypot(x1 - x0, f1 - f0)
    ux, uf = (x1 - x0) / n_, (f1 - f0) / n_
    nx, nf = -uf, ux
    n = max(1, round(n_ / pitch))
    w = n_ / n
    st = [(0, 0)]
    for i in range(n):
        st += [((i + 1) * w - .035, 0), ((i + 1) * w - .035, .026), ((i + 1) * w + .035, .026), ((i + 1) * w + .035, 0)]
    st = [(min(n_, s), o) for s, o in st[:-2]]
    rows = []
    for s, o in st:
        zt = top(s) if callable(top) else top
        rows.append([(x0 + ux * s + nx * o, f0 + uf * s + nf * o, z0), (x0 + ux * s + nx * o, f0 + uf * s + nf * o, max(z0 + .01, zt))])
    return loft(rows, mat, L, 0, 20)


def stones(p0, p1, z0, z1, out=.16, size=(.26, .44)):
    """Coursed rubble, every block its own shape. It faces left of travel."""
    (x0, f0), (x1, f1) = p0, p1
    n = math.hypot(x1 - x0, f1 - f0)
    ux, uf = (x1 - x0) / n, (f1 - f0) / n
    nx, nf = -uf, ux
    yaw = math.degrees(math.atan2(-uf, ux))
    z = z0
    while z < z1 - .05:
        h = min(Rn.uniform(*size) * .8, z1 - z)
        if z1 - z - h < .12:
            h = z1 - z
        s = -Rn.uniform(0, .3)
        while s < n:
            w = Rn.uniform(size[0], size[1] * 1.7)
            a, b = max(0, s), min(n, s + w)
            if b - a > .07:
                d = out + Rn.uniform(0, .07)
                m, k = (a + b) / 2, d / 2 - .06
                box((b - a - .022, d, h - .022), (x0 + ux * m + nx * k, f0 + uf * m + nf * k, z + h / 2), Rn.choice(STONES), L, rot=(0, 0, yaw), bevel=.035)
            s += w
        z += h


def snowslab(a, b, c, d, t, seed=0, nu=22, nv=12, sag=.10, lip=.16, fringe=True):
    """Settled snow on a roof. a,b run along the eave, d,c along the ridge. It hangs over the eave a little, as it creeps."""
    a, b, c, d = [Vector(v) for v in (a, b, c, d)]
    out = (a - d); out.z = 0; out = out.normalized()
    top, bot = [], []
    for i in range(nu + 1):
        r0, r1 = [], []
        for j in range(nv + 1):
            u, v = i / nu, j / nv
            p = a.lerp(b, u).lerp(d.lerp(c, u), v)
            eu = min(u, 1 - u) * (b - a).length
            k = min(1, eu / .35) ** .45 * min(1, (v * (d - a).length + .02) / .30) ** .45
            h = t * k * (.86 + .24 * noise.noise(Vector((p.x * .45 + seed, p.y * .45, 3))) + .07 * noise.noise(Vector((p.x * 1.7, p.y * 1.7, seed))))
            o = out * (1 - v) ** 6 * lip * (.8 + .9 * noise.noise(Vector((p.x * .8 + seed, p.y * .8, 9))))
            r0.append((p.x + o.x, p.y + o.y, p.z + h - sag * (1 - v) ** 8 * .5))
            r1.append((p.x + o.x * .8, p.y + o.y * .8, p.z - .005 - sag * (1 - v) ** 8 * .8))
        top.append(r0); bot.append(r1)
    loft(top, snow, L, 0, 80)
    loft([[bot[i][0], top[i][0]] for i in range(nu + 1)], snow, L, 0, 80)
    for i in (0, nu):
        loft([[bot[i][j], top[i][j]] for j in range(nv + 1)], snow, L, 0, 80)
    if not fringe:
        return
    R = random.Random(seed + 5)
    n_, k = (b - a).length, 0
    while k < n_:
        # they grow in groups, longest in the middle, where meltwater finds a low point
        k += R.uniform(.3, 1.5)
        big = R.uniform(.25, 1)
        for i in range(R.randint(2, 6)):
            s = k + i * R.uniform(.06, .12)
            if s > n_ - .1:
                break
            q = a.lerp(b, s / n_)
            l = big * R.uniform(.25, .9) * .75
            o = out * lip * .55
            icicle((q.x + o.x, q.y + o.y, q.z - .05), l)
        k += .5


def icicle(at, l):
    x, f, z = at
    r = .012 + l * .022
    lathe([(0, 0), (r, -.0), (r * .8, -l * .22), (r * .62, -l * .5), (r * .3, -l * .8), (0, -l)], (x, f, z), (0, 0, 1), ice, L, 6, smooth=60)


def window(x, z, w, h, f, mat=green, bars=(1, 1), side=None, back=False, sill=True):
    """Framed window on a wall facing +f, or (side) on a wall facing +-x at x = f, or (back) facing -f."""
    def b(cx, cz, sx, sz, d, m, off, bev=.008):
        if side is not None:
            box((d, sx, sz), (f + side * off, x + cx, z + cz), m, L, bevel=min(bev, d * .3))
        else:
            box((sx, d, sz), (x + cx, f + (-off if back else off), z + cz), m, L, bevel=min(bev, d * .3))
    fr = .11
    b(0, 0, w, h, .02, glow, .02, 0)
    for s in (-1, 1):
        b(s * (w / 2 + fr / 2), 0, fr, h + .02, .10, mat, .05)
        b(s * (w / 2 - .02), 0, .05, h, .05, white, .04)
    b(0, h / 2 + fr / 2 + .01, w + 2 * fr + .12, fr + .03, .13, mat, .06)
    if sill:
        b(0, -h / 2 - .05, w + 2 * fr + .16, .08, .20, mat, .09)
        # a little snow lies on the sill
        b(.05, -h / 2 + .02, w * .86, .06, .11, snow, .10, .025)
    for i in range(1, bars[0] + 1):
        b(-w / 2 + w * i / (bars[0] + 1), 0, .038, h, .035, white, .035)
    for i in range(1, bars[1] + 1):
        b(0, -h / 2 + h * i / (bars[1] + 1), w, .038, .035, white, .035)


def lantern(at, out=(0, 1)):
    """A wall lantern on an iron bracket."""
    x, f, z = at
    ox, of = out
    box((.10 if of else .03, .03 if of else .10, .26), (x + ox * .015, f + of * .015, z + .12), iron, L, bevel=.008)
    tube([(x, f, z + .20), (x + ox * .24, f + of * .24, z + .24), (x + ox * .24, f + of * .24, z + .12)], .014, iron, L, 6, .05)
    c = (x + ox * .24, f + of * .24, z)
    lathe([(0, .14), (.05, .12), (.12, .06), (.125, .045), (.0, .045)], c, (0, 0, 1), iron, L, 10)
    box((.13, .13, .20), (c[0], c[1], c[2] - .06), bulb, L, bevel=.015)
    for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        box((.016, .016, .22), (c[0] + i * .07, c[1] + j * .07, c[2] - .06), iron, L, bevel=0)
    box((.17, .17, .025), (c[0], c[1], c[2] - .175), iron, L, bevel=.006)


def plates(c, ax=0, r=.19):
    """A steel gusset with four bolts, on the front face of a joint."""
    x, f, z = c
    lathe([(0, .0), (r, 0), (r, .014), (r - .01, .02), (0, .02)], (x, f, z), (0, 1, 0), iron, L, 8, smooth=20)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        p = (x + math.cos(a) * r * .62, f + .02, z + math.sin(a) * r * .62)
        bolts([p], (0, 1, 0), .022, steel, L, .018)


# ---------------------------------------------------------------- hall: plinth and walls
box((2 * W - .1, 2 * D - .1, BASE + .1), (0, 0, (BASE + .1) / 2 - .1), mortar, L, bevel=.02)
stones((-W, D), (W, D), -.15, BASE); stones((W, D), (W, -D), -.15, BASE); stones((W, -D), (-W, -D), -.15, BASE); stones((-W, -D), (-W, D), -.15, BASE)
for p0, p1 in (((-W - .05, D), (W + .05, D)), ((-W - .05, -D), (W + .05, -D))):
    box((2 * W + .5, .34, .09), (0, p0[1] + (.02 if p0[1] > 0 else -.02), BASE + .045), cap, L, bevel=.02)
for s in (-1, 1):
    box((.34, 2 * D + .1, .09), (s * (W + .02), 0, BASE + .045), cap, L, bevel=.02)
G = 3.1  # half width of the glass
z0 = BASE + .09
# batten() faces left of travel, so each wall is walked with the outside on the left
batten((G, D), (W, D), z0, lambda s: ridge(G + s) - .05)
batten((-W, D), (-G, D), z0, lambda s: ridge(-W + s) - .05)
batten((W, -D), (-W, -D), z0, lambda s: ridge(W - s) - .05)
batten((W, D), (W, -D), z0, EH); batten((-W, -D), (-W, D), z0, EH)
# corner posts, belt rail and eave plate
for s in (-1, 1):
    for f in (-D, D):
        beam((s * W, f, z0), (s * W, f, EH + .1), .30, .30, up=(0, 1, 0))
    beam((s * (W + .02), -D, 3.62), (s * (W + .02), D, 3.62), .09, .22)
    for f in (1.75, -1.75):
        beam((s * (W + .01), f, z0), (s * (W + .01), f, EH), .12, .20, up=(1, 0, 0))
    beam((s * G, D + .02, 3.62), (s * W, D + .02, 3.62), .09, .22)
beam((-W, -D - .02, 3.62), (W, -D - .02, 3.62), .09, .22)
# shingled upper gable at the back, in courses
k = 0
z = 4.0
while z < RH - .7:
    half = (RH - z - .1) / slope
    half = min(half, W)
    n = max(2, int(half * 2 / .55))
    for i in range(n):
        w = half * 2 / n
        box((w - .012, .035, .36), (-half + w * (i + .5), -D - .045 - .012 * (i % 2), z + .05 + Rn.uniform(-.015, .015)), Rn.choice([cedar2, cedar2, cedar]), L, rot=(-5, 0, 0), bevel=0)
    z += .27

# ---------------------------------------------------------------- the glazed gable
gz = z0
for a, b in ((-G, G),):
    plate([(a, D - .05, gz), (b, D - .05, gz), (b, D - .05, ridge(G) - .15), (0, D - .05, RH - .25), (a, D - .05, ridge(G) - .15)], .02, hall, L, 0)
for x in (-G, -1.05, 1.05, G):
    beam((x, D + .03, gz), (x, D + .03, ridge(x) - .15), .20 if abs(x) < 2 else .26, .24, up=(0, 1, 0))
for x in (-2.07, 2.07):
    beam((x, D + .01, gz), (x, D + .01, ridge(x) - .15), .09, .14, up=(0, 1, 0))
beam((0, D + .01, 5.2), (0, D + .01, RH - .3), .10, .14, up=(0, 1, 0))
for zz, t in ((3.30, .24), (5.05, .30)):
    beam((-G, D + .03, zz), (G, D + .03, zz), .22, t)
for s in (-1, 1):
    beam((s * G, D + .01, 6.55 - .0), (0, D + .01, 6.55), .12, .10)
    beam((s * (G + .1), D + .04, ridge(G + .1) - .22), (0, D + .04, RH - .22), .24, .26)
for s in (-1, 1):
    for zz in (1.9,):
        beam((s * 1.05, D, zz), (s * G, D, zz), .07, .07)
# double doors
for s in (-1, 1):
    x = s * .50
    box((.96, .07, 2.18), (x, D + .07, gz + 1.10), green, L, bevel=.012)
    box((.66, .03, 1.42), (x, D + .10, gz + 1.33), hall, L, bevel=0)
    for dx, sx, sz, cz in ((0, .76, .06, 2.07), (0, .76, .06, .60), (-.36, .06, 1.5, 1.33), (.36, .06, 1.5, 1.33), (0, .03, 1.42, 1.33)):
        box((sx, .03, sz), (x + dx, D + .125, gz + cz), green, L, bevel=.006)
    box((.62, .02, .26), (x, D + .11, gz + .33), steel, L, bevel=.004)
    tube([(s * .10, D + .12, gz + .90), (s * .10, D + .20, gz + .95), (s * .10, D + .20, gz + 1.45), (s * .10, D + .12, gz + 1.50)], .016, steel, L, 8, .04)
box((2.3, .06, .06), (0, D + .07, gz + 2.24), green, L, bevel=.008)
box((2.3, .9, .03), (0, D + .62, BASE + .03), iron, L, bevel=.006)

# ---------------------------------------------------------------- roof
ov, of, ob = 1.15, 2.7, .9
e = W + ov
ez = RH - e * slope
F0, F1 = -D - ob, D + of
ang = math.atan(slope)
for s in (-1, 1):
    plate([(s * e, F0, ez + .16), (s * e, F1, ez + .16), (0, F1, RH + .16), (0, F0, RH + .16)], .10, roof, L, .015)
    plate([(s * (e - .05), F0 + .05, ez + .06), (s * (e - .05), F1 - .05, ez + .06), (0, F1 - .05, RH + .06), (0, F0 + .05, RH + .06)], .07, soffit, L, 0)
    # standing seams show along the eave and the verge where the snow has slid back
    f = F0 + .2
    while f < F1:
        beam((s * e, f, ez + .24), (s * (e - 1.0), f, ez + .24 + slope), .03, .05, roof, bevel=.004)
        f += .48
    for f in (F0 - .03, F1 + .03):
        plate([(s * (e + .03), f, ez - .16), (s * (e + .03), f, ez + .22), (0, f, RH + .22), (0, f, RH - .16)], .10, timber, L, .015)
        plate([(s * (e + .03), f + (.04 if f > 0 else -.04), ez + .10), (s * (e + .03), f + (.04 if f > 0 else -.04), ez + .25), (0, f + (.04 if f > 0 else -.04), RH + .25), (0, f + (.04 if f > 0 else -.04), RH + .10)], .05, green, L, .008)
    # gutter and downpipe
    beam((s * (e + .10), F0 + .1, ez + .05), (s * (e + .10), F1 - .1, ez + .05), .13, .12, green, bevel=.02)
    for f in (-D + .2,):
        tube([(s * (e + .10), f, ez), (s * (e - .1), f, ez - .35), (s * (W + .14), f, ez - .55), (s * (W + .14), f, .4)], .045, green, L, 8, .12)
    # rafter tails
    f = F0 + .35
    while f < F1 - .2:
        beam((s * (e - .04), f, ez - .06), (s * (W - .3), f, ridge(W - .3) - .06), .11, .18, up=(0, 0, 1))
        f += .95
    snowslab((s * (e + .04), F0, ez + .22), (s * (e + .04), F1 - .02, ez + .22), (0, F1 - .02, RH + .22), (0, F0, RH + .22), .62, seed=40 + s, nu=34, nv=16)
for f in (D + .9, D + of - .35):
    pass
# purlins carry the overhang
for s in (-1, 1):
    for x in (3.1, 6.2):
        beam((s * x, D - .2, ridge(x) - .18), (s * x, F1 + .12, ridge(x) - .18), .22, .30)
        box((.24, .03, .32), (s * x, F1 + .13, ridge(x) - .18), iron, L, bevel=.006)
beam((0, D - .2, RH - .20), (0, F1 + .12, RH - .20), .24, .32)

# ---------------------------------------------------------------- porch truss on stone piers
TF = D + of - .55
TZ = 4.35
for s in (-1, 1):
    x = s * 5.9
    # battered stone pier
    for zz, r in [(i * .27 - .1, .47 - i * .018) for i in range(9)]:
        for (dx, df, sx, sf) in ((-.5, 0, .46, .98), (.5, 0, .46, .98)) if int(round(zz * 100)) % 2 else ((0, -.5, .98, .46), (0, .5, .98, .46)):
            box((2 * r * sx, 2 * r * sf, .262), (x + dx * r, TF + df * r, zz + .13), Rn.choice(STONES), L, bevel=.035)
    box((.98, .98, .10), (x, TF, 2.38), cap, L, bevel=.02)
    beam((x, TF, 2.43), (x, TF, ridge(x) - .36), .30, .30, up=(0, 1, 0))
    box((.38, .38, .16), (x, TF, 2.52), iron, L, bevel=.01)
    # curved braces, from three short pieces
    for t in (-1, 1):
        pts = [(x + t * (.10 + 1.05 * (1 - math.cos(a))), TF, TZ - 1.3 + 1.15 * math.sin(a)) for a in (0, .52, 1.05, 1.5)]
        for p, q in zip(pts, pts[1:]):
            beam(p, q, .14, .17, up=(0, 1, 0), bevel=.012)
    plates((x, TF + .15, TZ), r=.2)
beam((-6.6, TF, TZ), (6.6, TF, TZ), .28, .34)
for s in (-1, 1):
    beam((s * 7.0, TF, ridge(7.0) - .34), (0, TF, RH - .34), .26, .30)
    beam((s * 3.1, TF, TZ), (s * 3.1, TF, ridge(3.1) - .4), .20, .20, up=(0, 1, 0))
    beam((0, TF, TZ + .5), (s * 3.1, TF, ridge(3.1) - .55), .18, .20, up=(0, 1, 0))
    plates((s * 3.1, TF + .15, TZ), r=.18); plates((s * 3.1, TF + .15, ridge(3.1) - .45), r=.17)
beam((0, TF, TZ), (0, TF, RH - .4), .26, .26, up=(0, 1, 0))
plates((0, TF + .15, TZ + .3), r=.22); plates((0, TF + .15, RH - .62), r=.24)
# the sign hangs in the truss
box((4.3, .10, .78), (0, TF + .25, 3.52), cedar2, L, bevel=.03)
for zz in (3.52 - .40, 3.52 + .40):
    box((4.42, .13, .07), (0, TF + .25, zz), timber, L, bevel=.015)
for x in (-1.7, 1.7):
    tube([(x, TF + .25, 3.95), (x, TF + .1, TZ - .15)], .014, iron, L, 6, 0)
text('TIDELINE LODGE', .40, (0, TF + .31, 3.53), (0, 1, 0), (0, 0, 1), letters, L, .02, spacing=1.1)
text('EST. 1968', .11, (0, TF + .31, 3.24), (0, 1, 0), (0, 0, 1), letters, L, .01, spacing=1.4)
snowcap_ = [[(-2.2 + 4.4 * i / 14, TF + .18 + .14 * j / 3, 3.95 + .11 * min(1, min(i, 14 - i) / 1.2) ** .5 * (1 if 0 < j < 3 else .25)) for j in range(4)] for i in range(15)]
loft(snowcap_, snow, L, 0, 80)
# lantern by each side of the doors and on the piers
for x in (-3.9, 3.9):
    lantern((x, D + .04, 2.95))
for s in (-1, 1):
    lantern((s * 5.9, TF + .15, 3.25))

# ---------------------------------------------------------------- deck
dz, d0, d1, dw = BASE + .02, D + .1, D + 5.0, 8.3
n = int((d1 - d0) / .152)
for k in range(n):
    box((2 * dw, .140, .045), (0, d0 + .07 + k * .152, dz - .02), deckw, L, bevel=.006, seg=1)
d1 = d0 + n * .152
for s in (-1, 1):
    box((.07, d1 - d0, .30), (s * (dw + .03), (d0 + d1) / 2, dz - .17), timber, L, bevel=.01)
    box((dw - 2.1, .07, .30), (s * (dw + 2.1) / 2, d1 + .03, dz - .17), timber, L, bevel=.01)
box((2 * dw - .3, d1 - d0 - .3, .05), (0, (d0 + d1) / 2, .25), iron, L, bevel=0)
# lattice skirt in the dark under the deck
for s in (-1, 1):
    x = s * 2.2
    while abs(x) < dw - .1:
        box((.085, .03, dz - .30), (x, d1 - .02, (dz - .30) / 2), cedar2, L, bevel=0)
        x += s * .17
    f = d0 + .1
    while f < d1:
        box((.03, .085, dz - .30), (s * (dw - .02), f, (dz - .30) / 2), cedar2, L, bevel=0)
        f += .17


def rail(a, b, n):
    """Timber posts and a wide cap rail with iron balusters."""
    (x0, f0), (x1, f1) = a, b
    l = math.hypot(x1 - x0, f1 - f0)
    for i in range(n + 1):
        x, f = x0 + (x1 - x0) * i / n, f0 + (f1 - f0) * i / n
        box((.14, .14, 1.16), (x, f, dz + .50), timber, L, bevel=.014)
        plate([(x - .10, f - .10, dz + 1.10), (x + .10, f - .10, dz + 1.10), (x + .10, f + .10, dz + 1.10), (x - .10, f + .10, dz + 1.10)], .04, iron, L, .01)
    for zz, w, h in ((.14, .05, .08), (.94, .15, .05)):
        beam((x0, f0, dz + zz), (x1, f1, dz + zz), w, h, bevel=.01)
    m = int(l / .15)
    for i in range(1, m):
        if abs((i / m * n) % 1 - .5) > .46:
            continue
        x, f = x0 + (x1 - x0) * i / m, f0 + (f1 - f0) * i / m
        box((.018, .018, .80), (x, f, dz + .54), iron, L, bevel=0)
    # a ridge of snow along the cap
    R = random.Random(int(x0 * 7 + f1 * 3))
    nn = max(6, int(l / .22))
    ux, uf = (x1 - x0) / l, (f1 - f0) / l
    rows = []
    for i in range(nn + 1):
        s = l * i / nn
        h = .10 * (.7 + .6 * noise.noise(Vector((s * 1.1, x0, f0)))) * min(1, min(i, nn - i) / 1.3) ** .5
        rows.append([(x0 + ux * s - uf * o, f0 + uf * s + ux * o, dz + .965 + h * k) for o, k in ((-.075, 0), (-.06, .7), (0, 1), (.06, .7), (.075, 0))])
    loft(rows, snow, L, 0, 80)


df = d1 - .08
rail((-dw + .08, df), (-1.9, df), 3); rail((1.9, df), (dw - .08, df), 3)
rail((-dw + .08, d0 + .25), (-dw + .08, df), 2); rail((dw - .08, d0 + .25), (dw - .08, df), 2)
# steps and handrails
ns = 5
for k in range(ns):
    zz = dz - (k + 1) * dz / (ns + 1)
    for j in (0, 1):
        box((3.6, .155, .045), (0, d1 + .12 + k * .32 + j * .162, zz), deckw, L, bevel=.006, seg=1)
    box((3.5, .03, dz / (ns + 1)), (0, d1 + .05 + k * .32, zz + .07), cedar2, L, bevel=0)
for s in (-1, 1):
    beam((s * 1.84, d1, dz - .20), (s * 1.84, d1 + 1.75, -.10), .08, .30)
    tube([(s * 1.84, d1 - .05, dz + .92), (s * 1.84, d1 + 1.6, .98), (s * 1.84, d1 + 1.75, .90), (s * 1.84, d1 + 1.75, -.1)], .026, iron, L, 8, .08)
    tube([(s * 1.84, d1 + .8, dz + .48), (s * 1.84, d1 + .8, .2)], .018, iron, L, 6, 0)

# ---------------------------------------------------------------- strings of bulbs from the eaves to the deck rail
for s in (-1, 1):
    for a, b in (((s * 5.9, TF + .2, 4.0), (s * (dw - .1), df, dz + 1.9)), ((s * 5.9, TF + .2, 4.0), (s * 1.95, df, dz + 1.9))):
        n = 12
        pts = [tuple(a[i] + (b[i] - a[i]) * k / n - (.42 * 4 * (k / n) * (1 - k / n) if i == 2 else 0) for i in range(3)) for k in range(n + 1)]
        tube(pts, .006, iron, L, 4, 0)
        for p in pts[1:-1]:
            lathe([(0, .0), (.018, -.01), (.032, -.05), (.026, -.08), (0, -.095)], p, (0, 0, 1), bulb, L, 6, smooth=60)
    for x in (s * (dw - .1), s * 1.95):
        beam((x, df, dz + .9), (x, df, dz + 1.95), .07, .07, up=(0, 1, 0), bevel=.01)

# ---------------------------------------------------------------- picnic tables, heater, planters, firewood on the deck
for x, f, yaw in ((-5.2, D + 2.2, 8), (5.0, D + 2.3, -6)):
    M = Matrix.Rotation(math.radians(yaw), 4, 'Z')
    first = len(parked)
    for k in range(5):
        box((1.75, .135, .04), (0, -.30 + k * .15, .74), deckw, L, bevel=.008, seg=1)
    for s in (-1, 1):
        for k in range(2):
            box((1.75, .13, .04), (0, s * (.64 + k * .145), .45), deckw, L, bevel=.008, seg=1)
        for q in (-.62, .62):
            beam((q, s * .18, .72), (q, s * .66, 0), .05, .09)
    for q in (-.62, .62):
        beam((q, -.78, .40), (q, .78, .40), .05, .09)
    loft([[(-.85 + 1.70 * i / 10, -.36 + .72 * j / 6, .765 + .16 * (min(1, min(i, 10 - i) / 1.4) * min(1, min(j, 6 - j) / 1.2)) ** .5 * (.9 + .25 * noise.noise(Vector((i * .4 + x, j * .4, 0))))) for j in range(7)] for i in range(11)], snow, L, 0, 80)
    for o in parked[first:]:
        o.data.transform(Matrix.Translation(P(x, f, dz)) @ M)
for s in (-1, 1):
    x, f = s * 2.9, D + .62
    box((.62, .42, .46), (x, f, dz + .23), cedar2, L, bevel=.02)
    for zz in (.06, .40):
        box((.66, .46, .05), (x, f, dz + zz), iron, L, bevel=.008)
    for i in range(9):  # a clipped little fir in each planter
        lathe([(.24 - i * .025, 0), (.10 - i * .008, .12), (0, .13)], (x, f, dz + .50 + i * .105), (0, 0, 1), green, L, 9, smooth=0)
    lathe([(.17, 0), (.10, .07), (0, .10)], (x, f, dz + 1.30), (0, 0, 1), snow, L, 8, smooth=80)
# firewood stacked against the wall
for i in range(13):
    for j in range(6):
        r = Rn.uniform(.055, .075)
        x = -7.35 + i * .145 + (j % 2) * .07
        cyl(r, (x, D + .10, dz + .07 + j * .128), (x, D + .10 + Rn.uniform(.36, .42), dz + .07 + j * .128), Rn.choice([cedar, timber, cedar2]), L, 7, .004, 1)
for x in (-7.5, -5.35):
    beam((x, D + .3, dz), (x, D + .3, dz + .98), .07, .07, up=(0, 1, 0))

# ---------------------------------------------------------------- chimney
cx, cf = -W - .62, -.8
for a, b, r in ((-.15, 2.9, .74), (2.9, 3.3, .66), (3.3, 3.7, .58), (3.7, 10.66, .50)):
    box((2 * r, 2 * r, b - a), (cx, cf, (a + b) / 2), mortar, L, bevel=0)
    for p0, p1 in (((-r, r), (r, r)), ((r, r), (r, -r)), ((r, -r), (-r, -r)), ((-r, -r), (-r, r))):
        k = .05
        q0 = (cx + p0[0] + (k if p0[0] > 0 else -k) * (p0[0] != p1[0]), cf + p0[1])
        q1 = (cx + p1[0] + (k if p1[0] > 0 else -k) * (p0[0] != p1[0]), cf + p1[1])
        stones(q0, q1, a, b, out=.11, size=(.22, .34))
box((1.42, 1.42, .14), (cx, cf, 10.72), cap, L, bevel=.03)
for s in (-.28, .28):
    lathe([(.15, 0), (.13, .42), (.15, .44), (.15, .48), (.10, .48), (.10, .30)], (cx, cf + s, 10.78), (0, 0, 1), red, L, 12)
loft([[(cx - .68 + 1.36 * i / 7, cf - .68 + 1.36 * j / 7, 10.79 + .13 * (min(1, min(i, 7 - i) / 1.2) * min(1, min(j, 7 - j) / 1.2)) ** .5) for j in range(8)] for i in range(8)], snow, L, 0, 80)

# ---------------------------------------------------------------- side and back windows
for s in (-1, 1):
    for f in ((-3.5, 3.4) if s < 0 else (3.4,)):
        window(f, 2.35, 1.5, 1.45, s * W + s * .02, bars=(1, 2), side=s)
for x in (-4.5, 0, 4.5):
    window(x, 2.45, 1.7, 1.4, -D - .02, bars=(1, 1), back=True)
window(0, 6.1, 1.3, 1.2, -D - .09, bars=(1, 1), back=True)
for s in (-1, 1):
    window(s * 5.6, 2.45, 1.7, 1.5, D + .02, bars=(1, 2))
# back door with its own hood
box((1.0, .07, 2.1), (6.6, -D - .05, z0 + 1.05), green, L, bevel=.012)

# ---------------------------------------------------------------- rentals wing
X0, X1, fa, fb, we, wr = W, W + 7.4, -4.4, 2.0, 3.2, 5.75
fm = (fa + fb) / 2
ws = (wr - we) / ((fb - fa) / 2)
wz = lambda f: wr - abs(f - fm) * ws
box((X1 - X0 - .1, fb - fa - .1, .55), ((X0 + X1) / 2, fm, .17), mortar, L, bevel=.02)
stones((X0, fb), (X1, fb), -.15, .5); stones((X1, fb), (X1, fa), -.15, .5); stones((X1, fa), (X0, fa), -.15, .5)
for a, b in ((fa, 0), (fb, 0)):
    box((X1 - X0 + .25, .30, .08), ((X0 + X1) / 2 + .1, a, .54), cap, L, bevel=.02)
box((.30, fb - fa, .08), (X1 + .02, fm, .54), cap, L, bevel=.02)
batten((X0, fb), (X1, fb), .58, we, cedar2); batten((X1, fa), (X0, fa), .58, we, cedar2)
batten((X1, fb), (X1, fa), .58, lambda s: wz(fb - s) - .05, cedar2)
for f in (fa, fb):
    beam((X1, f, .58), (X1, f, we + .1), .26, .26, up=(0, 1, 0))
    beam((X0, f + (.02 if f > 0 else -.02), we - .28), (X1, f + (.02 if f > 0 else -.02), we - .28), .09, .20)
wo = .8
for s, f in ((-1, fa), (1, fb)):
    fe = f + s * wo
    zz = we - wo * ws
    plate([(X0 - .05, fe, zz + .14), (X1 + .85, fe, zz + .14), (X1 + .85, fm, wr + .14), (X0 - .05, fm, wr + .14)], .09, roof, L, .012)
    plate([(X0, fe - s * .04, zz + .05), (X1 + .8, fe - s * .04, zz + .05), (X1 + .8, fm, wr + .05), (X0, fm, wr + .05)], .06, soffit, L, 0)
    plate([(X1 + .88, fe + s * .02, zz - .14), (X1 + .88, fe + s * .02, zz + .20), (X1 + .88, fm, wr + .20), (X1 + .88, fm, wr - .14)], .09, timber, L, .014)
    beam((X0, fe + s * .08, zz + .03), (X1 + .8, fe + s * .08, zz + .03), .12, .11, green, bevel=.02)
    x = X0 + .4
    while x < X1 + .7:
        beam((x, fe - s * .03, zz - .06), (x, f - s * .25, wz(f - s * .25) - .06), .10, .16)
        x += .9
    snowslab((X0 + .1, fe + s * .03, zz + .19), (X1 + .85, fe + s * .03, zz + .19), (X1 + .85, fm, wr + .19), (X0 + .1, fm, wr + .19), .52, seed=70 + s, nu=18, nv=12)
for f in (fm - 1.5, fm + 1.5, fm):
    beam((X1 - .1, f, wz(f) - .16), (X1 + .95, f, wz(f) - .16), .18, .24)
# front of the wing: a wide counter window, a door, and a sign
window(11.05, 1.95, 2.7, 1.5, fb + .02, bars=(3, 0))
box((1.02, .07, 2.1), (13.95, fb + .05, 1.62), red, L, bevel=.012)
box((.60, .03, .85), (13.95, fb + .09, 2.05), glow, L, bevel=0)
box((.03, .05, .22), (13.55, fb + .11, 1.55), steel, L, bevel=.008)
for s in (-1, 1):
    box((.10, .10, 2.2), (13.95 + s * .56, fb + .05, 1.66), green, L, bevel=.01)
box((1.24, .12, .12), (13.95, fb + .05, 2.80), green, L, bevel=.01)
for k in range(2):
    box((1.6, .32, .05), (13.95, fb + .25 + k * .33, .42 - k * .20), deckw, L, bevel=.008)
lantern((13.15, fb + .04, 2.45))
window(fm, 2.0, 1.6, 1.3, X1 + .02, bars=(1, 1), side=1)
window(11.6, 2.0, 1.5, 1.2, fa - .02, bars=(1, 1), back=True)
box((2.9, .08, .50), (11.05, fb + 1.0, 3.05), cedar2, L, bevel=.02)
for zz in (2.79, 3.31):
    box((3.0, .11, .05), (11.05, fb + 1.0, zz), timber, L, bevel=.01)
text('SKI & BOARD RENTALS', .215, (11.05, fb + 1.045, 3.05), (0, 1, 0), (0, 0, 1), letters, L, .012, spacing=1.06)
for x in (9.9, 12.2):
    tube([(x, fb + 1.0, 3.3), (x, fb + .6, we - .2)], .012, iron, L, 6, 0)
# skis and boards leaning in a rack by the door
for x in (8.55, 9.35):
    beam((x, fb + .15, .5), (x, fb + .15, 1.5), .06, .06, up=(0, 1, 0))
beam((8.45, fb + .15, 1.25), (9.45, fb + .15, 1.25), .06, .08)
for i in range(7):
    c = Rn.choice([red, green, white, steel, red])
    x = 8.55 + i * .13
    pts = [(x, fb + .55, .12), (x, fb + .24, 1.35), (x, fb + .16, 1.72), (x, fb + .20, 1.83)]
    for p, q in zip(pts, pts[1:]):
        beam(p, q, .075, .014, c, up=(0, 1, 0), bevel=0)
# roof furniture: vents and a snow guard above the door
for x, f in ((10, fm + .8), (12.4, fm - 1.1)):
    cyl(.07, (x, f, wz(f)), (x, f, wz(f) + 1.05), steel, L, 10)
    lathe([(0, .10), (.13, .02), (.13, 0), (0, 0)], (x, f, wz(f) + 1.08), (0, 0, 1), steel, L, 10)
# a flag pole with the hill's flag, hung still
cyl(.045, (-7.0, d1 + .9, -.2), (-7.0, d1 + .9, 7.0), steel, L, 12, r2=.028)
lathe([(0, .07), (.05, .05), (.07, 0), (.05, -.05), (0, -.07)], (-7.0, d1 + .9, 7.05), (0, 0, 1), steel, L, 10)
loft([[(-6.96 + 1.35 * i / 10, d1 + .9 + .10 * math.sin(i * .9) * (i / 10), 6.85 - .95 * j / 4 - .16 * (i / 10) ** 2) for j in range(5)] for i in range(11)], green, L, 0, 60)
loft([[(-6.96 + 1.35 * i / 10, d1 + .902 + .10 * math.sin(i * .9) * (i / 10), 6.50 - .28 * j / 2 - .16 * (i / 10) ** 2) for j in range(3)] for i in range(11)], white, L, 0, 60)

made = assemble({L: ((0, 0, 0), None)})
print('TRIS', tris(), {s.material.name: sum(len(p.vertices) - 2 for p in made[L].data.polygons if p.material_index == i) for i, s in enumerate(made[L].material_slots) if s.material.name in ('snowcap', 'icicle', 'lens_window', 'lens_work')})

if 'review' in A:
    d = A[A.index('review') + 1]
    studio('night' in A)
    if 'night' in A:
        for m, en in ((glow, 1.6), (hall, 1.6), (bulb, 14)):
            m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = en
    views = {'front': ((-9, 25, 3.2), (1.5, 0, 3.8), 30), 'left': ((21, 17, 3.0), (5, 0, 3), 30), 'porch': ((-3.6, 14.5, 2.6), (.6, 5, 3.4), 24), 'back': ((16, -19, 5), (1, 0, 3.4), 30), 'chim': ((-19, 8, 4), (-4, 0, 4), 32)}
    for v in [v for v in views if v in A]:
        shot(f'{d}/lodge_{v}.jpg', *views[v][:2], lens=views[v][2], samples=8)
elif 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    bake('lodge', list(made.values()), size, margin=4)
    export('lodge')
