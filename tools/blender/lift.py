"""The Tideline chairlift: rounded drive and return stations, tubular towers, wheel sets, ladders and a padded double chair.
Original design.

blender -b --factory-startup --python lift.py -- [review DIR [views]] [bake] [size N]
The line runs along f. Gauge (distance between the two ropes) is 2 * GA. Ropes run at the parts' origins:
drive and return: rope at z = 0, +f points down the line, level out to f = 7. +x is the side going up at the bottom.
tower: 'shaft' is 1 m tall and gets stretched, 'rung' is a metre of ladder and gets repeated, 'head' is the level crossarm with the rope
plane at z = 0, 'train' is one wheel set, which tilts with the rope and has its origin on it.
chair hangs from z = 0; the top of its seat is at z = -SEAT.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
reset()
parked = park()
green = surface('lgreen', '#2f5748', .42, 0, wear=.3, rust=.2, grime=.35, fade=.2)
galv = surface('lgalv', '#969b9e', .48, .7, wear=.15, rust=.15, grime=.35, under='#a9adb0', under_metal=1)
steel = surface('lsteel', '#7d8184', .42, .9, wear=.3, rust=.3, grime=.5, under='#b8bbbd', under_metal=1)
dark = surface('ldark', '#26292c', .55, .1, wear=.3, rust=.2, grime=.4)
rubber = surface('lrubber', '#1b1b1d', .85, 0, grime=.4)
wood = surface('lwood', '#8c5f36', .7, 0, wood=True, grime=.45, fade=.3)
red = surface('lred', '#ab3420', .42, 0, wear=.35, rust=.2, grime=.35, fade=.1)
cream = surface('lcream', '#ddd5c0', .42, 0, wear=.15, rust=.15, grime=.3)
concrete = surface('lconcrete', '#8b8a86', .9, 0, grime=.6, bump=.4, bump_scale=30)
yellow = surface('lyellow', '#c8951c', .5, 0, wear=.4, rust=.2, grime=.45)
pad = surface('lpad', '#243a4c', .62, 0, grime=.3, wear=.1)
snow = simple('snowcap', '#e8eef6', .9)
glow = simple('lens_window', '#ffc276', .08, emit=.5)
bulb = simple('lens_work', '#fff1d6', .15, emit=.6)
GA, HR, SEAT = 1.8, 4.4, 3.35
PARTS = {n: ((0, 0, 0), None) for n in ('drive', 'return', 'head', 'shaft', 'rung', 'foot', 'train', 'chair', 'bull')}


def ibeam(a, b, w, h, mat, part):
    A_, B_ = P(*a), P(*b)
    d = (B_ - A_).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))
    s = d.cross(up).normalized()
    u = s.cross(d).normalized()
    t = min(w, h) * .13
    prof = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, -h / 2 + t), (t / 2, -h / 2 + t), (t / 2, h / 2 - t), (w / 2, h / 2 - t), (w / 2, h / 2), (-w / 2, h / 2), (-w / 2, h / 2 - t), (-t / 2, h / 2 - t), (-t / 2, -h / 2 + t), (-w / 2, -h / 2 + t)]
    n = len(prof)
    vs = [q + s * x + u * y for q in (A_, B_) for x, y in prof]
    fs = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return finish(mesh('ib', vs, fs), mat, .006, 1, part)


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


def column(f, r, part, top=.46):
    """A round leg on the centre line with a concrete foot and a collar under the frame."""
    cyl(r, (0, f, -HR - .5), (0, f, top), green, part, 30, .01, r2=r * .86)
    lathe([(0, .30), (r * 1.95, .30), (r * 2.05, .24), (r * 2.05, -.4), (0, -.4)], (0, f, -HR), (0, 0, 1), concrete, part, 30, bevel=.02)
    lathe([(r, .36), (r * 1.6, .36), (r * 1.6, .30), (r, .30)], (0, f, -HR), (0, 0, 1), steel, part, 30)
    bolts([(math.cos(a) * r * 1.36, f + math.sin(a) * r * 1.36, -HR + .36) for a in [i * math.pi / 6 for i in range(12)]], (0, 0, 1), .022, steel, part, .04)
    lathe([(r * .86, top - .55), (r * 1.0, top - .5), (r * 1.7, top - .03), (r * 1.7, top)], (0, f, 0), (0, 0, 1), green, part, 30)


def wheel_(x, f, z, r, part, side):
    lathe([(0, -.045), (r * .55, -.045), (r * .9, -.052), (r, -.045), (r * .86, 0), (r, .045), (r * .9, .052), (r * .55, .045), (0, .045)], (x, f, z), (1, 0, 0), rubber, part, 24)
    lathe([(0, .056), (r * .40, .056), (r * .48, .046)], (x, f, z), (side, 0, 0), yellow, part, 18)
    cyl(.026, (x, f, z), (x + side * .15, f, z), steel, part, 10)


# ================================================================= the big wheel, turned by the game
B = 'bull'
lathe([(GA - .30, -.07), (GA - .02, -.10), (GA + .06, -.09), (GA + .06, -.055), (GA - .015, -.035), (GA - .02, 0), (GA - .015, .035), (GA + .06, .055), (GA + .06, .09), (GA - .02, .10), (GA - .30, .07), (GA - .30, -.07)], (0, 0, 0), (0, 0, 1), yellow, B, 64)
lathe([(GA - .018, -.03), (GA - .010, 0), (GA - .018, .03)], (0, 0, 0), (0, 0, 1), rubber, B, 64)
lathe([(0, -.24), (.26, -.24), (.30, -.18), (.30, .18), (.26, .24), (0, .24)], (0, 0, 0), (0, 0, 1), dark, B, 32)
for k in range(8):
    a = k * math.pi / 4
    ibeam((math.cos(a) * .26, math.sin(a) * .26, 0), (math.cos(a) * (GA - .28), math.sin(a) * (GA - .28), 0), .13, .13, yellow, B)

# ================================================================= stations
WX, FB, FF, ZL, ZT = 2.62, -3.15, 8.0, -.30, 2.05


def shell(part, high=1.0, stripe=red):
    """The rounded cover: a loaf open underneath, its ends rounded in plan and from the side."""
    n, m = 30, 40
    # stations along the line, with how much of the full section each has: the ends close as low domes
    dome = ((.20, .0), (.185, .35), (.14, .66), (.07, .88))
    fs = [(FB - d, k) for d, k in dome] + [(FB + (FF - FB) * (.5 - .5 * math.cos(i / n * math.pi)), 1) for i in range(n + 1)] + [(FF + d, k) for d, k in reversed(dome)]

    def size(f):
        # superellipse in plan: full width along most of its length, tight round corners at the ends
        u = abs((f - (FB + FF) / 2) / ((FF - FB) / 2 + .02))
        return max(0.0, 1 - min(1, u) ** 7) ** (1 / 2.6)

    def ring(at, off, a0, a1, q):
        f, g = at
        k = size(f)
        f -= math.copysign(off, f) if g < 1 else 0
        w = max(.004, (WX - off) * (.30 + .70 * k) * g)
        h = max(.004, (ZT * high - ZL - off) * (.42 + .58 * k) * g ** .8)
        out = []
        for j in range(q + 1):
            a = math.pi * (a0 + (a1 - a0) * j / q)
            c, s = math.cos(a), math.sin(a)
            x = math.copysign(abs(c) ** .52, c) * w
            z = ZL + abs(s) ** .62 * h
            out.append((x, f, z))
        return out
    # colour bands: skirt, stripe and roof meet exactly
    for a0, a1, q, mat, o in ((0, .085, 4, cream, 0), (.915, 1, 4, cream, 0), (.085, .125, 2, stripe, -.012), (.875, .915, 2, stripe, -.012), (.125, .875, 24, green, 0)):
        loft([ring(f, o, a0, a1, q) for f in fs], mat, part, 0, 50)
    # inside, seen from below
    loft([ring(f, .07, 0, 1, 20)[::-1] for f in fs], dark, part, 0, 50)
    # rolled lip all round the bottom edge
    edge = [ring(f, 0, 0, 1, 2) for f in fs[1:-1]]
    tube([e[0] for e in edge] + [e[-1] for e in reversed(edge)], .045, dark, part, 8, 0, cyclic=True)
    # snow on the roof
    top = []
    for i in range(15):
        f = FB + .5 + (FF - FB - 1.0) * i / 14
        row = []
        for j in range(13):
            v = j / 12
            a = math.pi * (.30 + .40 * v)
            k = size(f)
            c, s = math.cos(a), math.sin(a)
            x, z = math.copysign(abs(c) ** .52, c) * WX * (.30 + .70 * k), ZL + abs(s) ** .62 * (ZT * high - ZL) * (.42 + .58 * k)
            e = min(1, min(i, 14 - i) / 2.2) ** .5 * min(1, min(j, 12 - j) / 2.6) ** .5
            row.append((x, f, z - .03 + .30 * e * (.85 + .3 * noise.noise(Vector((x * .8, f * .6, 2))))))
        top.append(row)
    loft(top, snow, part, 0, 80)


def frame(part, legs):
    for f, r in legs: column(f, r, part)
    for x in (-.85, .85): ibeam((x, FB + .55, .58), (x, 7.4, .58), .16, .26, green, part)
    for f in (-2.4, 0, 2.6, 5.0, 7.2): ibeam((-1.95, f, .60), (1.95, f, .60), .14, .20, green, part)
    cyl(.11, (0, 0, .1), (0, 0, .62), steel, part, 20)
    # wheels that hand the rope over to the line, on rounded side beams
    for s in (-1, 1):
        box((.07, 3.3, .17), (s * (GA + .13), 5.45, .28), green, part, bevel=.03, seg=3)
        for f in (4.4, 6.5): box((.10, .14, .40), (s * (GA + .13), f, .42), green, part, bevel=.02)
        for k in range(6): wheel_(s * GA, 4.0 + k * .58, .205, .205, part, s)
        for f in (-.9, 2.2): box((.05, .9, .05), (s * 1.35, f, .40), bulb, part, bevel=.012)


def hut(hx, hf, part, face):
    """Rounded cabin for whoever runs the lift. face: +1 looks to +x."""
    G = -HR
    box((2.3, 2.5, .34), (hx, hf, G + .10), wood, part, bevel=.03)
    def outline(o, r=.38):
        w, d, pts = 1.02 - o, 1.12 - o, []
        for cx, cy, a0 in ((w - r, d - r, 0), (-w + r, d - r, 90), (-w + r, -d + r, 180), (w - r, -d + r, 270)):
            for i in range(6):
                a = math.radians(a0 + i * 18); pts.append((hx + cx + math.cos(a) * r, hf + cy + math.sin(a) * r))
        return pts
    def band(z0, z1, o, mat):
        q = outline(o); loft([[(x, y, z0) for x, y in q], [(x, y, z1) for x, y in q]], mat, part, 0, 40, closed=True)
    band(G + .24, G + 1.12, 0, cream); band(G + 1.12, G + 1.20, -.025, red); band(G + 1.20, G + 2.16, .035, glow); band(G + 2.16, G + 2.40, 0, cream)
    for k, (x, y) in enumerate(outline(.0)):
        if k % 6 in (0, 5): cyl(.032, (x, y, G + 1.15), (x, y, G + 2.2), cream, part, 8, 0)
    q = outline(-.24, .5); loft([[(hx + (x - hx) * k, hf + (y - hf) * k, z) for x, y in q] for k, z in ((.93, G + 2.38), (1, G + 2.42), (1, G + 2.48), (.9, G + 2.58), (.5, G + 2.68), (.02, G + 2.72))], green, part, 0, 45, closed=True)
    snowtop(hx - 1.15, hx + 1.15, hf - 1.25, hf + 1.25, G + 2.62, .28, part)
    box((.30, .16, .42), (hx + face * 1.12, hf + .55, G + 1.02), yellow, part, bevel=.03, seg=3)
    cyl(.06, (hx + face * 1.26, hf + .55, G + 1.08), (hx + face * 1.32, hf + .55, G + 1.08), red, part, 18, .012)
    # chimney and lamp
    cyl(.06, (hx - face * .5, hf - .6, G + 2.5), (hx - face * .5, hf - .6, G + 3.2), dark, part, 14)
    lathe([(0, .10), (.12, .04), (.10, 0), (0, 0)], (hx - face * .5, hf - .6, G + 3.2), (0, 0, 1), dark, part, 16)


D = 'drive'
shell(D)
frame(D, ((-2.55, .30), (2.6, .36), (6.6, .30)))
hut(-4.7, 4.6, D, 1)
for s in (-1, 1):
    text('TIDELINE', .42, (s * (WX + .005), 2.45, -.06), (s, 0, .02), (0, 0, 1), green, D, .012, spacing=1.35)
# drive under the cover: gearbox, motor and brake disc
box((1.2, 1.3, .52), (0, 0, .98), dark, D, bevel=.05, seg=3)
cyl(.30, (0, .7, 1.05), (0, 2.0, 1.05), cream, D, 26, .03)
for k in range(9): lathe([(.30, 0), (.325, 0), (.325, .03), (.30, .03)], (0, .82 + k * .12, 1.05), (0, 1, 0), cream, D, 24)
# service ladder with hoops up the back leg
for x in (-.22, .22): tube([(x, -3.02, -HR), (x, -3.02, .2)], .02, yellow, D, 7, 0)
for k in range(14): tube([(-.22, -3.02, -HR + .4 + k * .31), (.22, -3.02, -HR + .4 + k * .31)], .013, yellow, D, 6, 0)
for k in range(4): tube([(-.22, -3.02, -HR + 2.3 + k * .55), (-.36, -3.38, -HR + 2.3 + k * .55), (0, -3.68, -HR + 2.3 + k * .55), (.36, -3.38, -HR + 2.3 + k * .55), (.22, -3.02, -HR + 2.3 + k * .55)], .013, yellow, D, 6, .12)
# loading mat edge lights
for s in (-1, 1): cyl(.05, (GA + s * 1.05, 4.5, -HR), (GA + s * 1.05, 4.5, -HR + .72), yellow, D, 12)

R_ = 'return'
shell(R_, .80)
frame(R_, ((-2.55, .30), (2.6, .36), (6.6, .30)))
hut(4.7, 4.2, R_, -1)
for s in (-1, 1): text('TIDELINE', .42, (s * (WX + .005), 2.45, -.06), (s, 0, .02), (0, 0, 1), green, R_, .012, spacing=1.35)
ram((0, -1.9, .95), (0, .2, .95), .09, dark, steel, R_)
box((1.0, .8, .4), (0, .5, .95), dark, R_, bevel=.04)

# ================================================================= tower
SH = 'shaft'
cyl(.30, (0, 0, 0), (0, 0, 1), galv, SH, 28, 0, r2=.235)
F = 'foot'
lathe([(0, .30), (.62, .30), (.66, .26), (.66, -.7), (0, -.7)], (0, 0, 0), (0, 0, 1), concrete, F, 30, bevel=.015)
lathe([(.29, .42), (.32, .42), (.50, .345), (.50, .30), (.29, .30)], (0, 0, 0), (0, 0, 1), steel, F, 30)
bolts([(math.cos(a) * .43, math.sin(a) * .43, .35) for a in [i * math.pi / 6 for i in range(12)]], (0, 0, 1), .024, steel, F, .06)
# a padded wrap round the foot, as beside every run
lathe([(.31, .5), (.40, .52), (.42, .60), (.42, 1.95), (.40, 2.03), (.31, 2.05)], (0, 0, 0), (0, 0, 1), pad, F, 28)
for z in (.95, 1.6): lathe([(.42, -.03), (.43, -.02), (.43, .02), (.42, .03)], (0, 0, z), (0, 0, 1), yellow, F, 28)
RG = 'rung'
for x in (-.19, .19): tube([(x, .40, 0), (x, .40, 1)], .017, galv, RG, 6, 0)
for k in range(3): tube([(-.19, .40, .17 + k * .333), (.19, .40, .17 + k * .333)], .013, galv, RG, 6, 0)
box((.05, .16, .03), (0, .33, .5), galv, RG, bevel=.004)

H = 'head'
AZ = .82
cyl(.235, (0, 0, -1.2), (0, 0, AZ), galv, H, 28, r2=.225)
lathe([(.235, -.35), (.33, -.28), (.33, .10), (.26, .18)], (0, 0, AZ - .35), (0, 0, 1), green, H, 28)
# crossarm: a round-edged box that narrows towards the ends
arm = []
for i in range(17):
    u = -1 + i / 8
    x, h, w = u * (GA + .34), .34 - .14 * abs(u) ** 1.3, .32 - .08 * abs(u)
    c = AZ + .02 + .05 * (1 - u * u)
    arm.append([(x, math.copysign(abs(math.cos(a)) ** .4, math.cos(a)) * w / 2, c + math.copysign(abs(math.sin(a)) ** .4, math.sin(a)) * h / 2) for a in [k * math.pi / 8 + .001 for k in range(16)]])
loft(arm, green, H, 0, 40, closed=True)
for s in (-1, 1):
    x = s * (GA + .13)
    box((.12, .20, .62), (x, 0, AZ - .34), green, H, bevel=.03, seg=3)
    lathe([(0, -.10), (.09, -.10), (.09, .10), (0, .10)], (x, 0, .27), (1, 0, 0), steel, H, 20, bevel=.01)
# lifting frame
tube([(-GA + .05, 0, AZ + .1), (-GA + .05, 0, AZ + 1.05), (GA - .05, 0, AZ + 1.05), (GA - .05, 0, AZ + .1)], .045, green, H, 10, .28, 6)
tube([(0, 0, AZ + .1), (0, 0, AZ + 1.05)], .035, green, H, 9, 0)
snowtop(-GA, GA, -.14, .14, AZ + .22, .15, H, 8)
lathe([(.0, .02), (.22, .0), (.235, -.03)], (0, 0, AZ + .22), (0, 0, 1), dark, H, 24)

T = 'train'
# origin on the rope; built for the +x side, and turned round for the other
box((.07, 1.7, .15), (.13, 0, .27), green, T, bevel=.035, seg=3)
for q in (-1, 1):
    lathe([(0, -.05), (.055, -.05), (.055, .06), (0, .06)], (.13, q * .72, .25), (1, 0, 0), steel, T, 14)
    box((.055, 1.12, .12), (.13, q * .72, .185), green, T, bevel=.03, seg=3)
    for w in (-1, 1): wheel_(0, q * .72 + w * .36, .205, .20, T, 1)
# rope catcher, walkway and its rail
plate([(-.10, -1.35, .02), (-.10, 1.35, .02), (-.15, 1.35, -.12), (-.15, -1.35, -.12)], .014, steel, T, .003)
box((.42, 2.9, .035), (.50, 0, .06), galv, T, bevel=.008)
for q in (-1.4, 0, 1.4): tube([(.69, q, .07), (.69, q, 1.02)], .017, yellow, T, 6, 0)
for z in (.55, 1.02): tube([(.69, -1.42, z), (.69, 1.42, z)], .017, yellow, T, 7, 0)
for q in (-.9, .9): tube([(.13, q, .25), (.50, q, .05)], .02, galv, T, 6, 0)
snowtop(.32, .68, -1.35, 1.35, .08, .07, T, 6)

# ================================================================= double chair
C = 'chair'
lathe([(0, -.19), (.052, -.19), (.062, -.14), (.062, .14), (.052, .19), (0, .19)], (0, 0, 0), (0, 1, 0), steel, C, 16)
box((.10, .15, .20), (0, 0, -.10), dark, C, bevel=.03, seg=3)
lathe([(0, -.06), (.05, -.06), (.05, .06), (0, .06)], (0, 0, -.20), (1, 0, 0), steel, C, 14)
S_ = -SEAT
# the hanger sweeps back behind the riders, then opens into the frame that carries the seat
tube([(0, 0, -.16), (0, 0, -.55), (0, -.46, -1.05), (0, -.50, S_ + .98)], .034, galv, C, 12, .32, 7)
tube([(-.60, .30, S_ + .20), (-.60, -.36, S_ + .22), (-.60, -.48, S_ + 1.02), (.60, -.48, S_ + 1.02), (.60, -.36, S_ + .22), (.60, .30, S_ + .20)], .024, galv, C, 10, .13, 5)
for s in (-1, 1):
    tube([(s * .60, .24, S_ + .20), (s * .60, .27, S_ - .08), (s * .60, -.34, S_ - .08), (s * .60, -.37, S_ + .24)], .022, galv, C, 9, .09, 4)
    tube([(s * .60, -.22, S_ + .235), (s * .60, .22, S_ + .235)], .034, dark, C, 10, 0)
for f in (-.26, .16): tube([(-.60, f, S_ - .085), (.60, f, S_ - .085)], .02, galv, C, 8, 0)


def cushion(cx, w, f0, f1, z, t, tilt, back=False):
    """A stuffed pad with a rolled front edge."""
    rows = []
    n, m = 10, 14
    for i in range(n + 1):
        u = -1 + 2 * i / n
        e = max(.0, 1 - abs(u) ** 6) ** .5
        row = []
        for j in range(m):
            a = 2 * math.pi * j / m
            c, s = math.cos(a), math.sin(a)
            p, q = math.copysign(abs(c) ** .45, c), math.copysign(abs(s) ** .6, s)
            l = (f1 - f0) / 2 * (.90 + .10 * e)
            y, h = p * l, q * t / 2 * (.55 + .45 * e) * (1.0 + (.12 if q > 0 else 0))
            if back: row.append((cx + u * w / 2, z + tilt * y + h, (f0 + f1) / 2 + y))
            else: row.append((cx + u * w / 2, (f0 + f1) / 2 + y, z + h + tilt * y))
        rows.append(row)
    loft(rows, pad, C, 0, 60, closed=True)


for s in (-1, 1):
    cushion(s * .285, .55, -.36, .22, S_ - .055, .11, .05)
    cushion(s * .285, .55, S_ + .13, S_ + .66, -.435, .09, -.13, True)
for x in (-.42, .42): tube([(x, -.40, S_ + .1), (x, -.49, S_ + .72)], .016, galv, C, 7, 0)
# safety bar, lifted up and back, with foot rests
tube([(-.56, -.46, S_ + .92), (-.56, -.02, S_ + 1.32), (.56, -.02, S_ + 1.32), (.56, -.46, S_ + .92)], .021, yellow, C, 9, .12, 5)
tube([(0, -.02, S_ + 1.32), (0, .22, S_ + 1.60)], .017, yellow, C, 8, 0)
tube([(-.40, .22, S_ + 1.60), (.40, .22, S_ + 1.60)], .020, dark, C, 9, 0)
# number plate
box((.24, .014, .17), (0, -.52, S_ + .84), cream, C, bevel=.02, seg=3)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris(), flush=True)
if 'review' in A:
    d = A[A.index('review') + 1]
    def copy(k, at, yaw=0, sc=(1, 1, 1), pitch=0):
        o = link(made[k].copy()); o.location = P(*at); o.rotation_euler = (pitch, 0, yaw); o.scale = sc; return o
    for k in ('head', 'shaft', 'foot', 'rung', 'train', 'chair', 'return', 'drive', 'bull'): made[k].hide_render = True
    for f0, k, yaw in ((0, 'drive', 0), (-26, 'return', 0)):
        for o in (copy(k, (0, f0, HR)), copy('bull', (0, f0, HR))): o.hide_render = False
    H0 = 6.4
    for k, at, yaw, sc in [('head', (0, 18, H0), 0, (1, 1, 1)), ('foot', (0, 18, 0), 0, (1, 1, 1)), ('shaft', (0, 18, 0), 0, (1, 1, H0 - .9)), ('train', (GA, 18, H0), 0, (1, 1, 1)), ('train', (-GA, 18, H0), math.pi, (1, 1, 1))] + [('rung', (0, 18, 2.2 + i), 0, (1, 1, 1)) for i in range(4)] + [('chair', (GA, 4.5, HR), 0, (1, 1, 1)), ('chair', (-GA, 9.5, HR), math.pi, (1, 1, 1)), ('chair', (GA, 15, HR + 1.4), 0, (1, 1, 1))]:
        copy(k, at, yaw, sc).hide_render = False
    studio('night' in A)
    views = {'drive': ((9.5, 14.5, 2.4), (0, 3, 2.9), 30), 'back': ((9, -9, 2.2), (0, 1.5, 3.0), 30), 'under': ((5.2, 8.6, 1.7), (1.2, 3.8, 2.6), 26), 'chair': ((4.6, 7.0, 1.7), (1.8, 4.5, 1.9), 42), 'tower': ((5.5, 23, 3.2), (0, 18, 5.0), 32), 'rest': ((-9.5, -13, 2.4), (0, -23, 2.7), 30)}
    for v in [v for v in views if v in A] or list(views):
        shot(f'{d}/lift_{v}.jpg', *views[v][:2], lens=views[v][2], samples=8, size=(760, 500))
elif 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 2048
    bake('lift', [o for o in made.values() if o.type == 'MESH'], size, margin=4, apart=True)
    export('lift')
