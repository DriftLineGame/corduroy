"""The old fixed-grip double chair: drive station, return station, tower and chair. Original design.

blender -b --factory-startup --python lift.py -- [review DIR [views]] [bake] [size N]
The line runs along f. Gauge (distance between the two ropes) is 2 * GA. Ropes run at the parts' origins:
drive and return have the rope at z = 0 there (the game hangs them at the right height, legs reach down);
tower: rope plane at z = 0 of 'head', 'shaft' is 1 m tall and gets stretched; chair hangs from z = 0.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
reset()
parked = park()
green = surface('lgreen', '#3d5b4c', .5, 0, wear=.7, rust=.6, grime=.6, fade=.45)
galv = surface('lgalv', '#8a8f92', .5, .75, wear=.2, rust=.45, grime=.5, under='#a9adb0', under_metal=1)
steel = surface('lsteel', '#7d8184', .42, .9, wear=.3, rust=.45, grime=.6, under='#b8bbbd', under_metal=1)
dark = surface('ldark', '#26292c', .6, .1, wear=.4, rust=.4, grime=.5)
rubber = surface('lrubber', '#1b1b1d', .85, 0, grime=.4)
wood = surface('lwood', '#8c5f36', .7, 0, wood=True, grime=.6, fade=.5)
red = surface('lred', '#a33420', .5, 0, wear=.7, rust=.4, grime=.6, fade=.3)
cream = surface('lcream', '#d3cbb6', .5, 0, wear=.5, rust=.4, grime=.6)
concrete = surface('lconcrete', '#8b8a86', .9, 0, grime=.6, bump=.4, bump_scale=30)
yellow = surface('lyellow', '#c0901c', .5, 0, wear=.8, rust=.4, grime=.6)
snow = simple('snowcap', '#e8eef6', .9)
glow = simple('lens_window', '#ffc276', .08, emit=.5)
bulb = simple('lens_work', '#fff1d6', .15, emit=.6)
GA = 1.8
PARTS = {n: ((0, 0, 0), None) for n in ('drive', 'return', 'head', 'shaft', 'foot', 'chair')}
PARTS['bull_drive'] = ((0, 0, 0), 'drive')
PARTS['bull_return'] = ((0, 0, 0), 'return')


def ibeam(a, b, w, h, mat, part):
    """Rolled steel beam between two points; h is measured vertically unless the beam stands up."""
    A_, B_ = P(*a), P(*b)
    d = (B_ - A_).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < .8 else Vector((0, 1, 0))
    sx = d.cross(up).normalized(); up = sx.cross(d).normalized()
    t = min(w, h) * .13
    pr = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, -h / 2 + t), (t / 2, -h / 2 + t), (t / 2, h / 2 - t), (w / 2, h / 2 - t), (w / 2, h / 2), (-w / 2, h / 2), (-w / 2, h / 2 - t), (-t / 2, h / 2 - t), (-t / 2, -h / 2 + t), (-w / 2, -h / 2 + t)]
    n = len(pr)
    vs = [A_ + sx * x + up * y for x, y in pr] + [B_ + sx * x + up * y for x, y in pr]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return finish(mesh('ib', vs, fs), mat, .006, 1, part)


def bullwheel(part):
    lathe([(GA - .30, -.07), (GA - .02, -.10), (GA + .06, -.09), (GA + .06, -.055), (GA - .015, -.035), (GA - .02, 0), (GA - .015, .035), (GA + .06, .055), (GA + .06, .09), (GA - .02, .10), (GA - .30, .07), (GA - .30, -.07)], (0, 0, 0), (0, 0, 1), green, part, 56)
    lathe([(GA - .018, -.03), (GA - .010, 0), (GA - .018, .03)], (0, 0, 0), (0, 0, 1), rubber, part, 56)
    lathe([(0, -.20), (.24, -.20), (.27, -.16), (.27, .16), (.24, .20), (0, .20)], (0, 0, 0), (0, 0, 1), dark, part, 28)
    for k in range(8):
        a = k * math.pi / 4
        ibeam((math.cos(a) * .24, math.sin(a) * .24, 0), (math.cos(a) * (GA - .28), math.sin(a) * (GA - .28), 0), .14, .14, green, part)


def snowtop(x0, x1, f0, f1, z, t, part, n=9):
    top = []
    for i in range(n + 1):
        r = []
        for j in range(n + 1):
            u, v = i / n, j / n
            k = min(1, min(u, 1 - u) * abs(x1 - x0) / .30) ** .45 * min(1, min(v, 1 - v) * abs(f1 - f0) / .30) ** .45
            x, f = x0 + (x1 - x0) * u, f0 + (f1 - f0) * v
            r.append((x, f, z - .02 + t * k * (.88 + .2 * noise.noise(Vector((x * .7, f * .7, z))))))
        top.append(r)
    loft(top, snow, part, 0, 80)


def rail(pts, part, h=1.0):
    for z in (h, h * .5):
        tube([(x, f, zz + z) for x, f, zz in pts], .02, yellow, part, 6, 0)
    for x, f, zz in pts:
        tube([(x, f, zz), (x, f, zz + h)], .02, yellow, part, 6, 0)


# ================================================================= drive station (bottom); hill is toward +f
D = 'drive'
HR = 4.4      # rope height above the ground
bullwheel('bull_drive')
for x in (-.95, .95):
    for f in (-1.0, 1.0):
        ibeam((x, f, -HR - .4), (x, f, .55), .24, .24, green, D)
        box((.7, .7, .5), (x, f, -HR), concrete, D, bevel=.03)
        box((.42, .42, .03), (x, f, -HR + .27), steel, D, bevel=.005)
        bolts([(x + i * .15, f + j * .15, -HR + .285) for i in (-1, 1) for j in (-1, 1)], (0, 0, 1), .02, steel, D, .03)
    ibeam((x, -2.6, .62), (x, 2.9, .62), .18, .28, green, D)
    ibeam((x, -.9, -HR + .6), (x, .9, -.6), .12, .12, green, D)
for f in (-1.0, 0, 1.0):
    ibeam((-.95, f, .62), (.95, f, .62), .16, .24, green, D)
cyl(.10, (0, 0, .15), (0, 0, .80), steel, D, 20)
# machine room on top: ribbed box, sloped roof, windows, stairs
box((3.4, 4.6, .10), (0, .1, .82), dark, D, bevel=.01)
z0, z1 = .87, 3.05
for (x0, f0), (x1, f1) in (((1.6, 2.2), (-1.6, 2.2)), ((-1.6, 2.2), (-1.6, -2.0)), ((-1.6, -2.0), (1.6, -2.0)), ((1.6, -2.0), (1.6, 2.2))):
    n = 14 if abs(x1 - x0) > .1 else 18
    rows = []
    L = math.hypot(x1 - x0, f1 - f0)
    nx, nf = -(f1 - f0) / L, (x1 - x0) / L
    for i in range(n):
        for u, o in ((0, 0), (.6, 0), (.7, .022), (.9, .022)):
            t = (i + u) / n
            x, f = x0 + (x1 - x0) * t + nx * o, f0 + (f1 - f0) * t + nf * o
            rows.append([(x, f, z0), (x, f, z1 - (f + 2.0) * .07)])
    rows.append([(x1, f1, z0), (x1, f1, z1 - (f1 + 2.0) * .07)])
    loft(rows, cream, D, 0, 10)
for x in (-1.6, 1.6):
    for f in (-2.0, 2.2):
        box((.10, .10, 2.2), (x, f, z0 + 1.0), green, D, bevel=.008)
plate([(-1.95, -2.4, z1 + .06), (1.95, -2.4, z1 + .06), (1.95, 2.6, z1 - .29), (-1.95, 2.6, z1 - .29)], .09, green, D, .015)
top = []
for i in range(13):
    r = []
    for j in range(13):
        u, v = i / 12, j / 12
        k = min(1, min(u, 1 - u) * 3.9 / .30) ** .45 * min(1, min(v, 1 - v) * 5 / .30) ** .45
        x, f = -1.95 + 3.9 * u, -2.4 + 5 * v
        r.append((x, f, z1 + .085 - .07 * (f + 2.4) + .38 * k * (.88 + .2 * noise.noise(Vector((x * .7, f * .7, 1))))))
    top.append(r)
loft(top, snow, D, 0, 80)
for x, w in ((-.75, 1.0), (.75, 1.0)):
    box((w, .03, .75), (x, 2.215, 1.95), glow, D, bevel=0)
    for t in (-1, 1):
        box((.06, .06, .87), (x + t * (w / 2 + .03), 2.225, 1.95), green, D, bevel=.006)
        box((w + .12, .06, .06), (x, 2.225, 1.95 + t * .405), green, D, bevel=.006)
box((.03, 1.1, .7), (1.63, .9, 1.95), glow, D, bevel=0)
box((.05, .85, 1.95), (1.63, -1.2, 1.86), green, D, bevel=.01)
# stairs down the side
box((1.0, 1.3, .06), (2.15, -1.2, .82), galv, D, bevel=.008)
n = 17
for k in range(n):
    box((.85, .26, .03), (2.2, -2.0 - k * .24, .60 - k * (HR + .55) / n), galv, D, bevel=.004, seg=1)
for x in (1.76, 2.64):
    plate([(x, -1.85, .82), (x, -1.85, .60), (x, -2.0 - n * .24, -HR + .0), (x, -2.0 - n * .24, -HR + .25)], .03, galv, D, .004)
    tube([(x, -1.85, 1.8), (x, -2.0 - n * .24, -HR + 1.15), (x, -2.0 - n * .24, -HR + .2)], .02, yellow, D, 6, .05)
rail([(2.64, -1.85, .85), (2.64, -.55, .85), (1.7, -.55, .85)], D)
# motor, gearbox and exhaust poking out
box((.9, 1.0, .5), (0, -.2, 1.15), dark, D)
tube([(-1.1, -1.4, 2.8), (-1.1, -1.4, 3.8), (-1.1, -1.6, 3.95)], .06, steel, D, 10, .1)
# breakover sheaves toward the hill
for s in (-1, 1):
    ibeam((s * .95, 2.7, .50), (s * GA, 2.7, .50), .12, .18, green, D)
    box((.06, 1.7, .14), (s * GA + s * .10, 2.7, .30), green, D, bevel=.01)
    for k in range(4):
        f = 2.0 + k * .46
        lathe([(0, -.045), (.10, -.045), (.18, -.05), (.20, -.045), (.175, 0), (.20, .045), (.18, .05), (.10, .045), (0, .045)], (s * GA, f, .20), (1, 0, 0), rubber, D, 22)
        cyl(.03, (s * GA - .06, f, .20), (s * GA + s * .14, f, .20), steel, D, 10)
# operator hut with a big window and stop buttons
hx, hf = -4.0, 2.6
G0 = -HR
box((2.1, 2.1, .3), (hx, hf, G0), wood, D, bevel=.015)
for k in range(9):
    z = G0 + .28 + k * .25
    for (dx, df, sx, sf) in ((0, -1.0, 2.0, .05), (-1.0, 0, .05, 2.0), (0, 1.0, 2.0, .05), (1.0, 0, .05, 2.0)):
        if 2.9 < k < 7 and not (df == -1.0):
            continue
        box((sx, sf, .24), (hx + dx, hf + df, z), wood, D, bevel=.005, seg=1)
for dx, df, sx, sf in ((0, 1.0, 1.8, .02), (1.0, 0, .02, 1.8), (-1.0, 0, .02, 1.8)):
    box((sx, sf, .98), (hx + dx, hf + df, G0 + 1.5), glow, D, bevel=0)
for dx in (-1, 1):
    for df in (-1, 1):
        box((.12, .12, 2.4), (hx + dx, hf + df, G0 + 1.3), green, D, bevel=.01)
box((2.7, 2.7, .10), (hx, hf, G0 + 2.55), green, D, bevel=.015)
snowtop(hx - 1.35, hx + 1.35, hf - 1.35, hf + 1.35, G0 + 2.62, .36, D)
box((.25, .12, .35), (hx + 1.15, hf + 1.0, G0 + 1.25), yellow, D, bevel=.015)
cyl(.05, (hx + 1.15, hf + 1.06, G0 + 1.30), (hx + 1.15, hf + 1.10, G0 + 1.30), red, D, 16)
# loading boards
box((3.8, .10, .12), (GA + .1, 1.2, G0 + .22), red, D, bevel=.01)
box((1.5, .05, .32), (0, 3.1, .45), green, D, bevel=.01)
text('TIDELINE DOUBLE', .13, (0, 3.13, .45), (0, 1, 0), (0, 0, 1), cream, D, .004, spacing=1.05)
for s in (-1, 1):
    box((.3, .14, .2), (s * 1.3, 2.75, .02), dark, D, rot=(-25, 0, 0), bevel=.02)
    box((.24, .02, .15), (s * 1.3, 2.84, -.02), bulb, D, rot=(-25, 0, 0), bevel=0)

# ================================================================= return station (top): downhill is toward +f
R_ = 'return'
bullwheel('bull_return')
ibeam((0, 0, -HR - .4), (0, 0, .5), .34, .34, green, R_)
box((1.3, 1.3, .6), (0, 0, -HR), concrete, R_, bevel=.04)
ibeam((0, -1.9, .62), (0, 3.0, .62), .22, .30, green, R_)
ibeam((0, -1.7, .45), (0, -2.9, -HR - .2), .20, .20, green, R_)
box((.9, .9, .5), (0, -2.95, -HR), concrete, R_, bevel=.04)
ibeam((0, .2, -1.6), (0, 1.9, .48), .14, .14, green, R_)
cyl(.10, (0, 0, .15), (0, 0, .75), steel, R_, 20)
ram((0, -1.75, .95), (0, .2, .95), .08, dark, steel, R_)
for s in (-1, 1):
    ibeam((0, 2.7, .50), (s * GA, 2.7, .50), .12, .18, green, R_)
    box((.06, 1.7, .14), (s * GA + s * .10, 2.7, .30), green, R_, bevel=.01)
    for k in range(4):
        f = 2.0 + k * .46
        lathe([(0, -.045), (.10, -.045), (.18, -.05), (.20, -.045), (.175, 0), (.20, .045), (.18, .05), (.10, .045), (0, .045)], (s * GA, f, .20), (1, 0, 0), rubber, R_, 22)
        cyl(.03, (s * GA - .06, f, .20), (s * GA + s * .14, f, .20), steel, R_, 10)
snowtop(-.12, .12, -1.9, 3.0, .79, .16, R_, 8)
box((1.3, .05, .5), (0, .20, -2.15), red, R_, bevel=.02)
text('UNLOAD HERE', .15, (0, .232, -2.15), (0, 1, 0), (0, 0, 1), cream, R_, .004)
for k in range(12):
    tube([(.17, .0, -HR + .5 + k * .38), (.42, .0, -HR + .5 + k * .38)], .014, galv, R_, 6, 0)
tube([(.42, 0, -HR + .4), (.42, 0, .5)], .018, galv, R_, 6, 0)

# ================================================================= tower
H = 'head'
SH = 'shaft'
cyl(.21, (0, 0, 0), (0, 0, 1), galv, SH, 22, 0, r2=.21)
F = 'foot'
box((1.1, 1.1, .8), (0, 0, -.1), concrete, F, bevel=.04)
lathe([(.21, .30), (.36, .30), (.36, .34), (.21, .34)], (0, 0, 0), (0, 0, 1), steel, F, 24)
bolts([(math.cos(a) * .30, math.sin(a) * .30, .34) for a in [i * math.pi / 5 for i in range(10)]], (0, 0, 1), .022, steel, F, .05)
cyl(.21, (0, 0, -1.6), (0, 0, .55), galv, H, 22)
ibeam((-GA - .12, 0, .42), (GA + .12, 0, .42), .20, .30, green, H)
box((.6, .5, .10), (0, 0, .24), green, H, bevel=.01)
for s in (-1, 1):
    plate([(s * .22, 0, -.55), (s * .22, 0, .26), (s * 1.0, 0, .28)], .02, green, H, .003)
    x = s * GA
    box((.10, .16, .30), (x + s * .10, 0, .26), green, H, bevel=.012)
    box((.05, 2.7, .13), (x + s * .10, 0, .06), green, H, bevel=.012)
    for q in (-1, 1):
        box((.045, 1.05, .10), (x + s * .13, q * .85, -.05), green, H, bevel=.01)
        for w in (-1, 1):
            f = q * .85 + w * .40
            lathe([(0, -.045), (.11, -.045), (.185, -.052), (.205, -.045), (.175, 0), (.205, .045), (.185, .052), (.11, .045), (0, .045)], (x, f, -.19), (1, 0, 0), rubber, H, 22)
            lathe([(0, .05), (.09, .05), (.10, .04)], (x, f, -.19), (s, 0, 0), green, H, 16)
            cyl(.028, (x - .05, f, -.19), (x + s * .16, f, -.19), steel, H, 10)
    # rope catcher and work platform
    plate([(x - s * .12, -1.3, -.02), (x - s * .12, 1.3, -.02), (x - s * .15, 1.3, -.20), (x - s * .15, -1.3, -.20)], .015, steel, H, .003)
    box((.34, 2.5, .03), (x - s * .48, 0, .28), galv, H, bevel=.004)
    for q in (-1.1, 1.1):
        tube([(x - s * .62, q, .30), (x - s * .62, q, 1.05)], .016, yellow, H, 6, 0)
    tube([(x - s * .62, -1.2, 1.05), (x - s * .62, 1.2, 1.05)], .016, yellow, H, 6, 0)
    snowtop(x - s * .64, x - s * .32, -1.2, 1.2, .30, .10, H, 6)
snowtop(-GA, GA, -.11, .11, .58, .15, H, 8)
tube([(-.55, 0, .55), (-.55, 0, 1.55), (.55, 0, 1.55), (.55, 0, .55)], .03, green, H, 8, .05)
for k in range(5):
    tube([(-.16, .24, -1.5 + k * .36), (.16, .24, -1.5 + k * .36)], .012, galv, H, 6, 0)

# ================================================================= double chair
C = 'chair'
lathe([(.0, -.16), (.05, -.16), (.058, -.12), (.058, .12), (.05, .16), (0, .16)], (0, 0, 0), (0, 1, 0), steel, C, 14)
box((.08, .10, .16), (.0, 0, -.08), dark, C, bevel=.015)
# the hanger curves out and round behind the riders
tube([(0, 0, -.10), (0, 0, -.45), (0, -.42, -.75), (0, -.44, -1.75), (0, -.30, -2.05)], .028, galv, C, 9, .16, 5)
for s in (-1, 1):
    tube([(0, -.36, -1.72), (s * .50, -.38, -1.72), (s * .52, -.34, -2.30), (s * .52, .16, -2.34), (s * .52, .16, -2.12), (s * .52, -.36, -2.08)], .017, galv, C, 7, .06, 3)
tube([(-.52, -.35, -2.06), (.52, -.35, -2.06)], .015, galv, C, 7, 0)
tube([(-.52, .12, -2.35), (.52, .12, -2.35)], .017, galv, C, 7, 0)
tube([(-.52, -.32, -2.33), (.52, -.32, -2.33)], .017, galv, C, 7, 0)
for k in range(4):
    box((1.06, .098, .028), (0, -.25 + k * .115, -2.305), wood, C, bevel=.007)
for k in range(3):
    box((1.06, .026, .10), (0, -.375 + k * .012, -2.06 + k * .125), wood, C, rot=(-6, 0, 0), bevel=.007)
tube([(-.50, -.36, -1.60), (-.50, .30, -1.95), (.50, .30, -1.95), (.50, -.36, -1.60)], .015, red, C, 7, .06)
box((.16, .012, .20), (0, -.415, -1.60), cream, C, bevel=.004)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items()}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]
    from_ = {'return': (12, 0, HR), 'drive': (0, 0, HR), 'head': (7, 4, 6), 'shaft': (7, 4, 0), 'foot': (7, 4, 0), 'chair': (5.0, 7, 3.0)}
    for k, v in from_.items():
        made[k].location = P(*v)
    made['shaft'].scale = (1, 1, 4.6)
    studio('night' in A)
    views = {'drive': ((-10, 13, 3.4), (-.6, 0, 3.4), 36), 'rest': ((3, 17, 3), (8.6, 2, 3.4), 36), 'chair': ((3.4, 10.2, 1.9), (5.0, 7, 1.6), 45)}
    for v in [v for v in views if v in A]:
        shot(f'{d}/lift_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10)
elif 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    bake('lift', list(made.values()), size, margin=4, apart=True)
    export('lift')
