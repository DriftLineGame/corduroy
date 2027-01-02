"""Inside the day lodge: a timber hall with a food court, a fireplace and tables. Original design.
blender -b --factory-startup --python hall.py -- [review DIR [views]] [bake] [size N]
The floor is z = 0 and the front door is at f = +4.9, x = 0. The light is worked out here and baked into its own picture:
red is the lamps, green is daylight through the windows, blue is the fire. The game mixes the three. Numbers shared with src/world/hallplan.ts.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
import lib
import numpy as np
A = args(); reset(); parked = park(); Rn = random.Random(5)
S = lambda n, c, r=.7, m=0, **k: surface(n, c, r, m, **k)
floorw = S('hfloor', '#8a6242', .42, wood=True, grime=.5); pine = S('hpine', '#b98a58', .62, wood=True, grime=.3); pine2 = S('hpine2', '#a87646', .62, wood=True, grime=.3)
timber = S('htimber', '#8f5c30', .6, wood=True, grime=.45); dark = S('hdark', '#4a2f1e', .5, wood=True, grime=.4); top = S('htop', '#a06e42', .34, wood=True, grime=.35)
plaster = S('hplaster', '#d9ccb2', .9, grime=.25, bump=.1, bump_scale=90); tile = S('htile', '#dfe3de', .22, grime=.2); stone = S('hstone', '#8b867e', .9, grime=.9); stone2 = S('hstone2', '#6e6a63', .9, grime=.9); stone3 = S('hstone3', '#9a9081', .9, grime=.9)
mortar = S('hmortar', '#55514b', .95, grime=.8); soot = S('hsoot', '#16120f', .95, grime=.3); iron = S('hiron', '#1f2123', .45, .6, wear=.2); steel = S('hsteel', '#b4b8ba', .28, .9, grime=.25); enamel = S('henamel', '#234236', .35, wear=.15, grime=.2)
red = S('hred', '#9c3322', .6, grime=.25); blue = S('hblue', '#2c5068', .6, grime=.25); cream = S('hcream', '#e6dcc4', .6, grime=.2); cloth = S('hcloth', '#6e3a2b', .95, grime=.3, bump=.3, bump_scale=160); cloth2 = S('hcloth2', '#394a44', .95, grime=.3, bump=.3, bump_scale=160)
leaf = S('hleaf', '#33502c', .8, grime=.3); paper = S('hpaper', '#efe8d6', .85, grime=.1); gold = S('hgold', '#b08a3c', .35, .8); brown = S('hbrown', '#8a5a2c', .6, grime=.2); bun = S('hbun', '#c98b45', .55, grime=.2); green = S('hgreen', '#5d8a3c', .6, grime=.2); glassy = S('hjar', '#a9b7b2', .12, grime=.1)
bulb = simple('bulb', '#ffe2b0', .2, emit=8); sky = simple('outside', '#b9cfe6', .5, emit=1.2); fire = simple('fire', '#ff7a1c', .5, emit=6); board = simple('board', '#15181a', .7); glow = simple('case_light', '#ffd9a0', .3, emit=5); clear = simple('clear', '#cfe0e0', .05, alpha=.16)
H = 'hall'; X, F, EH, RH = 7.7, 4.9, 3.2, 7.9
slope = (RH - EH) / X; roof = lambda x: RH - abs(x) * slope
b = lambda size, at, mat, bevel=.01, **k: box(size, at, mat, H, bevel=bevel, seg=1, **k)


def beam(a, c, w, h, mat=timber, bevel=.016):
    a, c = Vector(a), Vector(c); d = (c - a).normalized(); u = Vector((0, 0, 1)); u = u - d * u.dot(d); u = u.normalized() if u.length > .01 else Vector((1, 0, 0)); s = d.cross(u) * w / 2; u = u * h / 2
    return finish(mesh('beam', [P(*(p + s * i + u * j)) for p in (a, c) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]), mat, bevel, 1, H)


# ---- floor boards, in three tones and random lengths
x = -X
while x < X - .01:
    w = min(.19, X - x); f = -F
    while f < F - .01:
        n = min(Rn.uniform(1.4, 3.2), F - f)
        b((w - .006, n - .006, .03), (x + w / 2, f + n / 2, -.015), Rn.choice([floorw, floorw, floorw, S('hfloor2', '#7c5638', .42, wood=True, grime=.5), S('hfloor3', '#96704c', .42, wood=True, grime=.5)]), .003); f += n
    x += w
b((2 * X, 2 * F, .04), (0, 0, -.05), dark, 0)
# ---- walls: boards below a rail, plaster above, pine boards up in the gables


def wall(p, q, side, holes=(), hi=EH):
    """A wall from p to q. side is the way it faces. holes are (from, to, low, high) along it."""
    (x0, f0), (x1, f1) = p, q; L = math.hypot(x1 - x0, f1 - f0); ux, uf = (x1 - x0) / L, (f1 - f0) / L; nx, nf = side
    def slab(a, c, z0, z1, mat, t, bev=.004):
        if c - a < .01 or z1 - z0 < .01: return
        m = (a + c) / 2; sz = (c - a, t, z1 - z0) if abs(ux) > .5 else (t, c - a, z1 - z0)
        b(sz, (x0 + ux * m + nx * t / 2, f0 + uf * m + nf * t / 2, (z0 + z1) / 2), mat, bev)
    def spans(z0, z1):
        cuts = [(0, L)]
        for a, c, lo, high in holes:
            if high <= z0 + 1e-3 or lo >= z1 - 1e-3: continue
            cuts = [s for u, v in cuts for s in ((u, min(v, a)), (max(u, c), v)) if s[1] - s[0] > .01]
        return cuts
    levels = sorted({0, 1.05, hi} | {z for h in holes for z in h[2:] if 0 < z < hi})
    for z0, z1 in zip(levels, levels[1:]):
        for a, c in spans(z0, z1):
            if z1 <= 1.05 + 1e-3:
                n = max(1, round((c - a) / .16))
                for i in range(n): slab(a + (c - a) * i / n + .003, a + (c - a) * (i + 1) / n - .003, z0, z1, pine2 if i % 3 else pine, .035)
            else: slab(a, c, z0, z1, plaster, .03, 0)
    for a, c in spans(1.0, 1.1): slab(a, c, 1.04, 1.12, timber, .07, .012)
    for a, c in spans(0, .1): slab(a, c, 0, .13, dark, .055, .008)


WIN = [(1.35, 3.55, .95, 2.45), (4.2, 6.4, .95, 2.45)]
front = [(X - 1.0, X + 1.0, 0, 2.3)] + [(X + a, X + c, lo, hi) for a, c, lo, hi in WIN] + [(X - c, X - a, lo, hi) for a, c, lo, hi in WIN]
wall((-X, F), (X, F), (0, -1), front); wall((-X, -F), (X, -F), (0, 1), [(X + 5.6, X + 6.7, 0, 2.15)]); wall((-X, -F), (-X, F), (1, 0), [(F + 2.2, F + 4.0, .95, 2.45)]); wall((X, -F), (X, F), (-1, 0), [(F - 1.1, F + .5, 0, 2.3), (F + 2.2, F + 4.0, .95, 2.45)])


def window(c, w, z0, z1, n, bars=(1, 1), view=True):
    """A cased window with something outside. n is the way it faces."""
    (x, f), (nx, nf) = c, n; along = abs(nf) > .5; sz = lambda a, t, h: (a, t, h) if along else (t, a, h); at = lambda s, o, z: (x + (s if along else 0) + nx * o, f + (0 if along else s) + nf * o, z); h, m = z1 - z0, (z0 + z1) / 2
    if view: b(sz(w, .01, h), at(0, -.10, m), sky, 0)
    for s in (-1, 1): b(sz(.10, .16, h + .2), at(s * (w / 2 + .04), .0, m), timber); b(sz(.045, .05, h), at(s * (w / 2 - .03), -.04, m), cream, .006)
    for z, d in ((z1 + .05, .18), (z0 - .05, .26)): b(sz(w + .28, d, .09), at(0, (d - .16) / 2, z), timber, .014)
    for z in (z0 + .02, z1 - .02): b(sz(w, .05, .045), at(0, -.04, z), cream, .006)
    for i in range(bars[0]): b(sz(.035, .05, h), at(w * ((i + 1) / (bars[0] + 1) - .5), -.04, m), cream, .005)
    for i in range(bars[1]): b(sz(w, .05, .035), at(0, -.04, z0 + h * (i + 1) / (bars[1] + 1)), cream, .005)


for a, c, lo, hi in WIN:
    for s in (-1, 1): window((s * (a + c) / 2, F), c - a, lo, hi, (0, -1), (2, 1))
window((-X, 3.1), 1.8, .95, 2.45, (1, 0)); window((X, 3.1), 1.8, .95, 2.45, (-1, 0))
# gables: pine boards, and the big glass over the door
for s, fr in ((1, F), (-1, -F)):
    n = 44
    for i in range(n):
        x0, x1 = -X + 2 * X * i / n + .004, -X + 2 * X * (i + 1) / n - .004; xm = (x0 + x1) / 2; lo = EH
        if s > 0 and abs(xm) < 3.6: lo = roof(xm) - .45
        z = roof(xm) + .1
        if z - lo > .02: b((x1 - x0, .03, z - lo), (xm, fr - s * .015, (z + lo) / 2), pine if i % 3 else pine2, .003)
g0, g1 = 3.45, 3.6
plate([(-g1, F + .09, g0), (g1, F + .09, g0), (g1, F + .09, roof(g1) - .5), (0, F + .09, roof(0) - .5), (-g1, F + .09, roof(g1) - .5)], .01, sky, H, 0)
b((2 * g1 + .3, .2, .14), (0, F - .02, g0 - .05), timber)
for x in (-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6): b((.11, .14, roof(x) - .45 - g0), (x, F, (roof(x) - .45 + g0) / 2), timber)
for s in (-1, 1): beam((0, F, roof(0) - .48), (s * 3.75, F, roof(3.75) - .48), .14, .12)
b((2 * 3.6, .1, .08), (0, F, 4.7), timber)
# ---- roof boards, rafters, ties and braces
n = 30
for s in (-1, 1):
    for i in range(n):
        x0, x1 = X * i / n, X * (i + 1) / n
        plate([(s * x0, -F, roof(x0) + .06), (s * x0, F, roof(x0) + .06), (s * (x1 - .006), F, roof(x1 - .006) + .06), (s * (x1 - .006), -F, roof(x1 - .006) + .06)], .02, pine if i % 4 else pine2, H, 0)
    for x in (1.9, 3.9, 5.8): beam((s * x, -F, roof(x) - .06), (s * x, F, roof(x) - .06), .12, .18)
beam((0, -F, RH - .12), (0, F, RH - .12), .2, .3)
TIES = (3.1, 0.1, -2.75)
for f in TIES:
    beam((-X, f, 3.5), (X, f, 3.5), .2, .3)
    for s in (-1, 1):
        beam((s * X, f, roof(X) - .02), (0, f, RH - .22), .18, .24); beam((s * (X - .09), f, 0), (s * (X - .09), f, EH + .2), .2, .2); beam((s * (X - .1), f, 2.35), (s * (X - 1.1), f, 3.4), .12, .14); beam((s * 2.9, f, 3.6), (0, f, RH - 1.9), .13, .16)
        for xx in (X - .09, 2.9): b((.36, .215, .22), (s * xx, f, 3.5), iron, .008); [cyl(.02, (s * xx + dx, f - .125, 3.5 + dz), (s * xx + dx, f + .125, 3.5 + dz), steel, H, 8, 0) for dx in (-.11, .11) for dz in (-.06, .06)]
    beam((0, f, 3.6), (0, f, RH - .25), .2, .2); b((.28, .215, .34), (0, f, 3.55), iron, .008)
# ---- front door: two leaves with glass
for s in (-1, 1):
    b((.12, .2, 2.4), (s * 1.02, F - .02, 1.2), timber)
    b((.94, .06, 2.22), (s * .48, F + .02, 1.13), enamel, .012); b((.66, .03, 1.05), (s * .48, F - .018, 1.5), sky, 0)
    for z in (.94, 2.06): b((.76, .04, .05), (s * .48, F - .03, z), dark, .008)
    for x in (.10, .86): b((.05, .04, 1.16), (s * x, F - .03, 1.5), dark, .008)
    b((.70, .03, .55), (s * .48, F - .02, .45), dark, .02); cyl(.014, (s * .09, F - .09, .95), (s * .09, F - .09, 1.35), gold, H, 10); [cyl(.012, (s * .09, F - .09, z), (s * .09, F, z), gold, H, 8, 0) for z in (.97, 1.33)]
b((2.3, .22, .14), (0, F - .02, 2.37), timber); b((.55, .04, .17), (0, F - .14, 2.37), green, .01); text('EXIT', .12, (0, F - .165, 2.37), (0, -1, 0), (0, 0, 1), cream, H, .004)
b((1.9, 1.15, .018), (0, F - .8, .009), soot, .006); b((1.7, .95, .022), (0, F - .8, .011), cloth2, .006)
# the way to the rentals
for f in (-1.16, .56): b((.2, .12, 2.4), (X - .02, f, 1.2), timber)
b((.2, 1.9, .14), (X - .02, -.3, 2.37), timber); b((.05, 1.6, 2.25), (X + .05, -.3, 1.12), dark)
for i in range(8): b((.03, .19, 2.2), (X + .01, -1.0 + i * .2, 1.12), pine2 if i % 2 else pine, .006)
for z in (.35, 1.85): b((.03, 1.56, .13), (X - .015, -.3, z), dark, .008)
b((.07, 1.5, .34), (X - .16, -.3, 2.72), enamel, .015); text('RENTALS', .19, (X - .20, -.3, 2.72), (-1, 0, 0), (0, 0, 1), cream, H, .006, spacing=1.1)
# ---- fireplace
FX, FF = -X, -.8
def stones(c, size, face, n):
    """Coursed stone on a box: c its middle, size (x, f, z)."""
    z = c[2] - size[2] / 2
    while z < c[2] + size[2] / 2 - .05:
        h = min(Rn.uniform(.16, .30), c[2] + size[2] / 2 - z); s = -size[1] / 2
        while s < size[1] / 2 - .02:
            w = min(Rn.uniform(.2, .5), size[1] / 2 - s); m = s + w / 2
            if not face(c[1] + m, z + h / 2, w / 2, h / 2): b((size[0] + Rn.uniform(.0, .06), w - .02, h - .02), (c[0] + .02, c[1] + m, z + h / 2), Rn.choice([stone, stone, stone2, stone3]), .03)
            s += w
        z += h
hole = lambda f, z, w, h: abs(f - FF) < .62 + w * .5 and z < 1.0 + h * .3 and z > .25
b((.62, 2.5, 1.9), (FX + .2, FF, .95), mortar, 0) if False else None
for s in (-1, 1): b((.66, .5, 1.3), (FX + .33, FF + s * .95, .65), mortar, 0)
b((.66, 2.4, .9), (FX + .33, FF, 1.5), mortar, 0); b((.5, 1.5, 4.0), (FX + .25, FF, 3.9), mortar, 0)
stones((FX + .36, FF, 1.0), (.70, 2.5, 2.0), hole, 0); stones((FX + .28, FF, 3.95), (.54, 1.6, 3.9), lambda *a: False, 0)
b((.06, 1.3, 1.1), (FX + .05, FF, .75), soot, 0); b((.6, 1.3, .05), (FX + .33, FF, .24), soot, 0); b((.66, .08, .16), (FX + .40, FF, 1.18), iron, .01)
for s in (-1, 1): b((.6, .03, 1.0), (FX + .33, FF + s * .66, .7), soot, 0)
b((1.35, 2.9, .2), (FX + .68, FF, .10), stone2, .03); b((.62, 2.8, .14), (FX + .5, FF, 2.05), timber, .02)
for s in (-1, 1): beam((FX + .72, FF + s * 1.05, 1.72), (FX + .95, FF + s * 1.05, 1.98), .12, .12)
for i, (dx, a) in enumerate(((.34, 8), (.5, -10), (.42, 3))): cyl(.065, (FX + dx, FF - .42, .36 + (i == 2) * .12), (FX + dx + math.sin(math.radians(a)) * .5, FF + .42, .36 + (i == 2) * .12), brown, H, 12, .01)
for k, (df, h, w) in enumerate(((0, .62, .5), (-.24, .44, .32), (.24, .48, .34))): plate([(FX + .44 + k * .03, FF + df - w / 2, .36), (FX + .44 + k * .03, FF + df + w / 2, .36), (FX + .44 + k * .03, FF + df + w / 2, .36 + h), (FX + .44 + k * .03, FF + df - w / 2, .36 + h)], .002, fire, H, 0)
b((.02, 1.1, .05), (FX + .55, FF, .29), fire, 0)
for s in (-.5, .5): cyl(.014, (FX + .78, FF + s, .2), (FX + .78, FF + s, .55), iron, H, 8); lathe([(0, .05), (.03, .03), (.03, 0), (0, -.02)], (FX + .78, FF + s, .57), (0, 0, 1), gold, H, 10)
# wood stack, tools, and things on the mantel
for i in range(4):
    for j in range(4 - (i > 2)): cyl(.07, (FX + .22, 1.05 + j * .15 + (i % 2) * .05, .1 + i * .135), (FX + .62, 1.05 + j * .15 + (i % 2) * .05, .1 + i * .135), Rn.choice([brown, pine2, dark]), H, 10, .008)
for f, h, r, m in ((-1.85, .22, .06, enamel), (-1.6, .14, .05, gold), (.05, .26, .05, blue), (.25, .18, .06, cream)): lathe([(0, 0), (r, 0), (r * 1.15, h * .5), (r * .6, h * .85), (r * .7, h), (0, h)], (FX + .55, f, 2.12), (0, 0, 1), m, H, 16)
for s in (-1, 1): # crossed old wooden skis and poles
    pts = [(FX + .62 + .02 * s, FF - s * .72, 2.45), (FX + .62 + .02 * s, FF + s * .66, 4.35), (FX + .68 + .02 * s, FF + s * .74, 4.48)]
    for p, q in zip(pts, pts[1:]): beam(p, q, .025, .09, red if s > 0 else brown, .006)
lathe([(0, .02), (.30, .02), (.32, .0), (.30, -.02), (0, -.02)], (FX + .66, FF, 3.4), (1, 0, 0), cream, H, 32); lathe([(.29, .03), (.33, .03), (.33, -.01), (.29, -.01), (.29, .03)], (FX + .66, FF, 3.4), (1, 0, 0), gold, H, 32)
text('EST. 1961', .085, (FX + .70, FF, 3.29), (1, 0, 0), (0, 0, 1), enamel, H, .004); text('TIDELINE', .115, (FX + .70, FF, 3.45), (1, 0, 0), (0, 0, 1), enamel, H, .004)
# ---- armchairs, a low table and a rug by the fire
b((2.5, 3.0, .016), (-5.35, FF, .008), cloth, .004); b((2.1, 2.6, .02), (-5.35, FF, .010), cream, .004); b((1.9, 2.4, .024), (-5.35, FF, .012), cloth, .004)
for k in range(5): b((.9 - abs(k - 2) * .3, .1, .026), (-5.35, FF + (k - 2) * .4, .013), blue, .003)


def arm(x, f, yaw, mat):
    c, s = math.cos(yaw), math.sin(yaw); at = lambda u, v, z: (x + u * c - v * s, f + u * s + v * c, z); r = (0, 0, -math.degrees(yaw))
    b((.66, .66, .2), at(0, .02, .33), mat, .05, rot=r); b((.70, .18, .62), at(0, -.34, .66), mat, .07, rot=r)
    for q in (-1, 1): b((.15, .74, .36), at(q * .40, -.02, .42), mat, .06, rot=r); b((.17, .72, .03), at(q * .40, 0, .61), dark, .012, rot=r); [cyl(.022, at(q * .36, v, 0), at(q * .36, v, .26), dark, H, 8) for v in (-.34, .32)]
arm(-5.0, .45, math.radians(118), cloth2); arm(-5.0, -2.05, math.radians(62), cloth2)
lathe([(0, .42), (.40, .42), (.41, .40), (.40, .37), (.05, .36), (.04, .05), (.22, .0), (0, 0)], (-5.55, FF, 0), (0, 0, 1), top, H, 32)
# ---- tables and chairs
TABLES = [(-5.9, 3.35), (-3.1, 3.35), (-2.9, .75), (3.0, 3.35), (5.9, 3.35), (3.0, .75), (5.7, .75)]
def chair(x, f, s, mat):
    """s = +1 faces +f."""
    b((.44, .42, .035), (x, f, .455), mat, .012)
    for q in (-1, 1):
        beam((x + q * .18, f + s * .17, 0), (x + q * .18, f + s * .17, .45), .04, .04, dark, .005); beam((x + q * .18, f - s * .20, 0), (x + q * .19, f - s * .26, .95), .04, .04, dark, .005); beam((x + q * .18, f + s * .17, .2), (x + q * .18, f - s * .2, .2), .025, .03, dark, .004)
    for z, h in ((.88, .12), (.68, .06)): b((.36, .025, h), (x, f - s * (.225 + (z - .45) * .07), z), mat, .008)
for i, (x, f) in enumerate(TABLES):
    for k in range(5): b((1.86, .165, .045), (x, f + (k - 2) * .17, .735), top, .01)
    for q in (-1, 1):
        beam((x + q * .72, f - .34, .03), (x + q * .72, f + .34, .03), .09, .07, dark); beam((x + q * .72, f - .3, .68), (x + q * .72, f + .3, .68), .08, .06, dark); b((.09, .2, .6), (x + q * .72, f, .36), timber, .012)
    beam((x - .72, f, .32), (x + .72, f, .32), .06, .1, timber)
    for dx in (-.45, .45):
        for s in (-1, 1): chair(x + dx + Rn.uniform(-.03, .03), f - s * (.66 + Rn.uniform(0, .05)), s, red if (i + (dx > 0)) % 3 == 0 else enamel if i % 2 else pine2)
    # what stands on it
    b((.12, .09, .1), (x, f, .81), iron, .01); b((.10, .07, .09), (x, f, .85), paper, .004); cyl(.022, (x + .13, f + .03, .757), (x + .13, f + .03, .90), red, H, 12, .006); cyl(.022, (x + .13, f - .04, .757), (x + .13, f - .04, .89), bun, H, 12, .006)
    for dx, s in ((-.45, 1), (.45, -1), (.45, 1)):
        if Rn.random() < .35: continue
        px, pf = x + dx, f - s * .22; b((.36, .26, .012), (px, pf, .764), dark if i % 2 else red, .02)
        if Rn.random() < .5: lathe([(0, .0), (.085, .0), (.115, .05), (.108, .05), (.08, .012), (0, .012)], (px + .06, pf, .771), (0, 0, 1), cream, H, 20); lathe([(0, .045), (.10, .038), (.10, .03), (0, .03)], (px + .06, pf, .771), (0, 0, 1), red, H, 16)
        else: lathe([(0, 0), (.12, .004), (.135, .018), (0, .012)], (px + .05, pf, .771), (0, 0, 1), cream, H, 20); lathe([(0, .07), (.04, .062), (.052, .03), (.05, 0), (0, 0)], (px + .05, pf, .783), (0, 0, 1), bun, H, 14)
        lathe([(0, 0), (.036, 0), (.04, .09), (.034, .09), (.031, .008), (0, .008)], (px - .11, pf + .05 * s, .771), (0, 0, 1), blue, H, 14)
# ---- the counter
C0, C1, CF = -3.5, 4.5, -2.0
b((C1 - C0, .62, .96), ((C0 + C1) / 2, CF - .42, .5), dark, .01)
n = 50
for i in range(n): b(((C1 - C0) / n - .008, .03, .84), (C0 + (C1 - C0) * (i + .5) / n, CF - .10, .55), pine2 if i % 4 else pine, .006)
b((C1 - C0 + .16, .80, .055), ((C0 + C1) / 2, CF - .40, 1.03), top, .016); b((C1 - C0, .05, .1), ((C0 + C1) / 2, CF - .08, .09), iron, .008)
cyl(.022, (C0 + .1, CF + .06, .22), (C1 - .1, CF + .06, .22), gold, H, 12); [cyl(.014, (x, CF + .06, .22), (x, CF - .1, .22), gold, H, 8, 0) for x in np.linspace(C0 + .3, C1 - .3, 6)]
text('FOOD COURT', .27, ((C0 + C1) / 2, CF - .070, .55), (0, 1, 0), (0, 0, 1), cream, H, .012, spacing=1.15)
# tray rail, till, pastry case, jars, cups
for k in range(3): cyl(.014, (C0, CF + .12 + k * .09, .86), (C1 - 1.3, CF + .12 + k * .09, .86), steel, H, 10)
for x in np.linspace(C0 + .2, C1 - 1.5, 5): b((.03, .36, .03), (x, CF + .1, .835), iron, .005)
b((.42, .40, .10), (3.9, CF - .42, 1.11), iron, .012); b((.36, .05, .26), (3.9, CF - .36, 1.30), iron, .012, rot=(18, 0, 0)); b((.30, .012, .19), (3.9, CF - .395, 1.31), glow, 0, rot=(18, 0, 0)); b((.09, .14, .05), (4.28, CF - .25, 1.08), iron, .012)
cx0, cx1 = 1.2, 3.0
for z in (1.08, 1.34, 1.60): b((cx1 - cx0, .46, .018), ((cx0 + cx1) / 2, CF - .42, z), steel if z < 1.5 else dark, .004)
for x in (cx0, cx1): b((.025, .48, .56), (x, CF - .42, 1.33), dark, .006)
b((cx1 - cx0 - .05, .03, .02), ((cx0 + cx1) / 2, CF - .22, 1.585), glow, 0); b((cx1 - cx0 - .05, .006, .50), ((cx0 + cx1) / 2, CF - .19, 1.33), clear, 0)
for z in (1.09, 1.35):
    for i in range(7):
        px = cx0 + .17 + i * .245; k = (i + (z > 1.2) * 2) % 3; lathe([(0, 0), (.095, .002), (.105, .014), (0, .008)], (px, CF - .40, z), (0, 0, 1), cream, H, 16)
        if k == 0: lathe([(0, .07), (.05, .06), (.06, .03), (.05, 0), (0, 0)], (px, CF - .40, z + .01), (0, 0, 1), bun, H, 14); lathe([(0, .078), (.035, .072), (.04, .062), (0, .06)], (px, CF - .40, z + .01), (0, 0, 1), cream, H, 12)
        elif k == 1: [b((.05, .1, .045), (px + d, CF - .40, z + .035), brown, .01) for d in (-.03, .03)]
        else: [lathe([(0, .02), (.05, .016), (.052, 0), (0, 0)], (px + .012 * j, CF - .40, z + .01 + j * .02), (0, 0, 1), bun, H, 12) for j in range(3)]
for i, m in enumerate((bun, brown, red)): lathe([(0, 0), (.07, 0), (.075, .17), (.055, .2), (.055, .23), (0, .24)], (.35 + i * .22, CF - .5, 1.058), (0, 0, 1), m, H, 18); lathe([(.078, .0), (.08, .17), (.06, .2), (.06, .24), (0, .255)], (.35 + i * .22, CF - .5, 1.057), (0, 0, 1), glassy, H, 18) if False else None
for i in range(4): lathe([(0, 0), (.032, 0), (.045, .11), (.04, .11), (.03, .01)] , (-.5 + i * .1, CF - .55, 1.058), (0, 0, 1), cream, H, 14); lathe([(0, .11), (.032, .11), (.045, .22), (.04, .22)], (-.5 + i * .1, CF - .55, 1.058), (0, 0, 1), cream, H, 14)
for k in range(8): b((.44, .32, .012), (-3.15, CF - .4, 1.065 + k * .014), red if k % 2 else dark, .02) # trays
b((.7, .44, .42), (-1.5, CF - .44, 1.27), steel, .03); b((.5, .02, .1), (-1.5, CF - .21, 1.40), iron, .005); [cyl(.02, (-1.72 + i * .15, CF - .2, 1.28), (-1.72 + i * .15, CF - .2, 1.17), iron, H, 10) for i in range(4)]; [lathe([(0, .0), (.036, 0), (.04, .07), (0, .07)], (-1.8 + i * .13, CF - .42, 1.48), (0, 0, 1), blue, H, 12) for i in range(5)] # coffee machine
# three menu boards, which the game writes on
for i in range(3):
    x = -2.15 + i * 2.65; b((2.5, .07, .98), (x, CF - .5, 2.72), dark, .015, rot=(-8, 0, 0)); o = plate([(x - 1.18, CF - .395, 2.28), (x + 1.18, CF - .395, 2.28), (x + 1.18, CF - .518, 3.15), (x - 1.18, CF - .518, 3.15)], .004, board, H, 0)
    for q in (-1, 1): cyl(.012, (x + q * .9, CF - .58, 3.18), (x + q * .9, CF - .75, 3.45), iron, H, 8, 0); cyl(.03, (x + q * .7, CF + .1, 3.26), (x + q * .7, CF + .02, 3.18), iron, H, 12, .004, r2=.055); cyl(.01, (x + q * .7, CF + .1, 3.26), (x + q * .7, CF - .55, 3.3), iron, H, 8, 0)
# ---- kitchen: tiles, range and hood, fryers, oven, fridge, sink, shelves
for i in range(60):
    for j in range(9):
        b((.196, .012, .146), (-3.9 + .1 + i * .2 * .83, -F + .04, 1.0 + j * .15 + .07), tile, .004) if -3.9 + .1 + i * .166 < 5.3 and False else None
b((9.2, .014, 1.35), (.7, -F + .035, 1.72), tile, 0)
for j in range(10): b((9.2, .004, .006), (.7, -F + .0435, 1.05 + j * .15), mortar, 0)
for i in range(47): b((.006, .004, 1.35), (-3.9 + i * .2, -F + .0435, 1.72), mortar, 0)
K = -F + .42
def unit(x, w, h=.92, mat=steel): b((w - .01, .74, h - .1), (x, K, h / 2 + .05), mat, .012); b((w - .02, .66, .1), (x, K - .03, .05), iron, 0)
unit(-.3, 1.2); b((1.18, .74, .03), (-.3, K, .935), iron, .006) # range with four burners and an oven
for dx in (-.3, .3):
    for df in (-.17, .17): lathe([(.05, .0), (.11, .0), (.11, .018), (.05, .018)], (-.3 + dx, K + df, .95), (0, 0, 1), iron, H, 20)
b((1.0, .02, .5), (-.3, K + .375, .42), iron, .01); cyl(.014, (-.72, K + .42, .72), (.12, K + .42, .72), steel, H, 10); [cyl(.026, (-.75 + i * .18, K + .37, .83), (-.75 + i * .18, K + .41, .83), iron, H, 12) for i in range(6)]
lathe([(0, 0), (.15, 0), (.155, .22), (.145, .22), (.14, .01)], (-.6, K - .17, .97), (0, 0, 1), steel, H, 24); lathe([(0, 0), (.12, 0), (.15, .05), (.145, .05), (.118, .008)], (0, K + .17, .97), (0, 0, 1), iron, H, 24); beam((0.1, K + .28, 1.02), (.26, K + .44, 1.05), .03, .018, iron)
prism([(-F + .05, 1.95), (-F + .95, 1.95), (-F + .95, 2.08), (-F + .45, 2.6), (-F + .05, 2.6)], -1.15, 1.35, steel, H, .01, 1); b((.4, .36, 1.2), (.1, -F + .25, 3.15), steel, .01); b((2.1, .05, .03), (.1, -F + .85, 1.945), glow, 0)
unit(.75, .8); [b((.3, .5, .03), (.75 + d, K, .93), soot, .005) for d in (-.18, .18)]; [b((.22, .34, .14), (.75 + d, K + .05, .99), iron, .01) for d in (-.18, .18)]; [beam((.75 + d, K + .22, 1.03), (.75 + d, K + .5, 1.12), .03, .02, red) for d in (-.18, .18)] # fryers
unit(1.75, 1.15, .8); b((1.1, .74, .42), (1.75, K, 1.04), steel, .015); b((.94, .02, .2), (1.75, K + .375, 1.04), iron, .006); b((.86, .012, .12), (1.75, K + .387, 1.04), glow, 0); b((1.1, .74, .42), (1.75, K, 1.48), steel, .015); b((.94, .02, .2), (1.75, K + .375, 1.48), iron, .006) # pizza ovens
unit(2.9, 1.1); b((1.1, .76, .03), (2.9, K, .935), top, .008); b((.5, .3, .02), (2.75, K + .1, .96), cream, .02); [lathe([(0, 0), (.06, 0), (.1, .06), (.095, .06), (.055, .006)], (3.2, K - .1, .95 + .025 * i), (0, 0, 1), cream, H, 18) for i in range(5)]
b((1.15, .78, 2.05), (4.2, K, 1.07), steel, .02); [b((.55, .03, 1.85), (4.2 + d, K + .40, 1.09), steel, .012) for d in (-.285, .285)]; [cyl(.016, (4.2 + d, K + .45, .9), (4.2 + d, K + .45, 1.4), iron, H, 10) for d in (-.05, .05)] # fridge
unit(-1.9, 1.3); b((1.0, .5, .06), (-1.9, K, .92), iron, .02); tube([(-1.9, K - .28, .93), (-1.9, K - .28, 1.3), (-1.9, K - .05, 1.34), (-1.9, K, 1.22)], .016, steel, H, 10, .08); unit(-3.1, 1.1); b((1.1, .76, .03), (-3.1, K, .935), top, .008) # sink and bench
[b((.05, .012, .22 + .03 * (i % 3)), (-3.45 + i * .1, -F + .06, 1.55), steel, .004) for i in range(6)]
for x, w in ((-2.55, 2.1), (2.95, 1.0)):
    for z in (1.75, 2.15):
        b((w, .28, .03), (x, -F + .19, z), timber, .006)
        for i in range(int(w / .17)):
            r = Rn.random(); px = x - w / 2 + .1 + i * .17
            if r < .45: lathe([(0, 0), (.05, 0), (.055, .13), (.04, .16), (0, .165)], (px, -F + .18, z + .015), (0, 0, 1), Rn.choice([bun, brown, red, green, glassy]), H, 12)
            elif r < .8: lathe([(0, 0), (.036, 0), (.042, .09), (0, .09)], (px, -F + .18, z + .015), (0, 0, 1), Rn.choice([cream, blue]), H, 12)
            else: b((.13, .2, .2), (px, -F + .18, z + .115), Rn.choice([brown, paper]), .01)
# ---- store room corner: a half wall, shelves for the crates, and the back door
b((.10, 1.7, 2.3), (5.0, -F + .85, 1.15), pine2, .01); b((.16, 1.76, .08), (5.0, -F + .85, 2.32), timber)
for z in (.12, .72, 1.32, 1.92):
    b((.62, 1.75, .04), (X - .36, -3.55, z), timber, .008)
for f in (-4.4, -2.7):
    for x in (X - .64, X - .07): b((.05, .05, 2.2), (x, f, 1.1), timber, .008)
b((1.06, .05, 2.12), (6.15, -F - .02, 1.06), enamel, .012); b((.5, .03, .5), (6.15, -F + .01, 1.55), sky, 0); [b((.1, .16, 2.25), (6.15 + d, -F + .02, 1.12), timber) for d in (-.58, .58)]; b((1.3, .16, .1), (6.15, -F + .02, 2.27), timber); cyl(.014, (5.76, -F + .07, .95), (5.76, -F + .07, 1.25), steel, H, 10)
b((.95, .03, .18), (6.15, -F + .09, 2.50), enamel, .01); text('DELIVERIES', .105, (6.15, -F + .11, 2.50), (0, 1, 0), (0, 0, 1), cream, H, .004)
# ---- on the walls: trail map, pictures, notices, a clock, coats and a plant
def frame(c, w, h, n, mat, fr=dark):
    (x, f, z), (nx, nf) = c, n; al = abs(nf) > .5; sz = lambda a, t, hh: (a, t, hh) if al else (t, a, hh)
    b(sz(w, .02, h), (x + nx * .05, f + nf * .05, z), mat, .002)
    for q in (-1, 1): b(sz(.05, .05, h + .08), (x + nx * .05 + (q * (w / 2 + .02) if al else 0), f + nf * .05 + (0 if al else q * (w / 2 + .02)), z), fr, .008); b(sz(w + .09, .05, .05), (x + nx * .05, f + nf * .05, z + q * (h / 2 + .02)), fr, .008)
frame((X, 1.45, 1.85), 1.2, .9, (-1, 0), paper)
for k, (a, c, m) in enumerate(((-.45, .1, green), (-.2, .25, blue), (.1, .05, red), (.32, .2, green), (-.05, -.1, soot))): tube([(X - .075, 1.45 + a * .9, 2.18), (X - .075, 1.45 + a + .1, 2.0), (X - .075, 1.45 + a * .6, 1.8), (X - .075, 1.45 + c * .4, 1.55)], .012, m, H, 6, .1)
for f, z, m in ((1.55, 1.95, blue), (1.55, 1.38, green), (.95, 1.7, red)): frame((-X, f + .1, z + .25), .55, .4, (1, 0), m); plate([(-X + .075, f - .12, z + .12), (-X + .075, f + .32, z + .12), (-X + .075, f + .14, z + .38)], .004, cream, H, 0)
for x in (-4.55, 4.9): b((.5 if x < 0 else .4, .03, .05), (x, F - .06, 2.72), dark)
lathe([(0, .03), (.26, .03), (.28, .01), (.28, 0), (0, 0)], (4.9, CF - .9, 2.75), (0, 1, 0), cream, H, 32) if False else None
b((1.5, .04, .1), (-5.9, -F + .07, 1.72), dark, .01); frame((-5.3, -F, 2.45), 1.3, .8, (0, 1), pine2); [b((Rn.uniform(.16, .26), .006, Rn.uniform(.18, .28)), (-5.75 + i * .22, -F + .07, 2.45 + Rn.uniform(-.2, .2)), Rn.choice([paper, cream, red, blue]), 0, rot=(0, Rn.uniform(-6, 6), 0)) for i in range(5)]
for i, m in enumerate((red, blue, cloth2, bun, enamel)): cyl(.012, (-6.5 + i * .3, -F + .09, 1.72), (-6.5 + i * .3, -F + .19, 1.76), gold, H, 8, 0); loft([[(-6.5 + i * .3 + (.03 + .12 * (j / 6) ** .6) * math.cos(a), -F + .17 + (.02 + .07 * (j / 6) ** .6) * math.sin(a), 1.74 - j * .13) for a in [math.pi * 2 * k / 14 for k in range(14)]] for j in range(7)], m, H, 0, 60, closed=True)
b((1.5, .36, .05), (-5.9, -F + .22, .45), top, .012); [b((.06, .32, .43), (-5.9 + d, -F + .22, .215), dark) for d in (-.66, .66)]; [b((.1, .28, .13), (-6.4 + i * .17, -F + .22, .07), Rn.choice([iron, red, blue]), .03) for i in range(6)]
for x, f in ((-7.1, 4.3), (7.1, 1.95)):
    lathe([(0, 0), (.17, 0), (.22, .34), (.19, .34), (.18, .28), (0, .28)], (x, f, 0), (0, 0, 1), stone3, H, 20); cyl(.025, (x, f, .28), (x, f, .7), brown, H, 8, 0)
    for k in range(7): lathe([(0, .30), (.05, .2), (.34 - k * .042, .0), (.05, .05)], (x, f, .45 + k * .17), (0, 0, 1), leaf, H, 11, smooth=0)
for i, m in enumerate((green, blue, iron)): b((.42, .42, .85), (-7.35 + .0 * i, -2.95 - i * .47 + .1, .43), m, .03); b((.26, .1, .12), (-7.35, -2.95 - i * .47 + .1, .87), soot, .01) # bins
# ---- pendant lamps
LAMPS = [(x, f) for f in (3.35, .75) for x in (-5.9 if f > 2 else -2.9, -3.1 if f > 2 else 3.0, 3.0 if f > 2 else 5.7, 5.9 if f > 2 else None) if x is not None]
COUNTER = [(-2.6, -2.3), (-.4, -2.3), (1.6, -2.3), (3.8, -2.3)]
for x, f in LAMPS:
    z = 2.35; cyl(.007, (x, f, z + .25), (x, f, roof(x)), iron, H, 6, 0); lathe([(.03, .27), (.05, .25), (.06, .18), (.24, .02), (.245, 0), (.235, .0), (.05, .17)], (x, f, z), (0, 0, 1), enamel, H, 28); lathe([(0, -.05), (.04, -.035), (.055, 0), (.045, .04), (0, .07)], (x, f, z + .05), (0, 0, 1), bulb, H, 16)
for x, f in COUNTER: cyl(.006, (x, f, 2.1), (x, f, 3.4), iron, H, 6, 0) if False else None
made = assemble({H: ((0, 0, 0), None)}); obs = list(made.values())
# crates for the shelves, one of each colour
print('TRIS', tris(obs), flush=True)


def light(kind):
    """Put in one kind of light: lamps, day or fire."""
    sc = bpy.context.scene
    for o in [o for o in sc.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    def point(x, f, z, e, r=.08, c=(1, 1, 1)): l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.shadow_soft_size = r; l.color = c; o = link(bpy.data.objects.new('l', l)); o.location = P(x, f, z)
    def area(c, n, w, h, e): l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size = w; l.size_y = h; l.energy = e; o = link(bpy.data.objects.new('l', l)); o.location = P(*c); o.rotation_euler = P(*n).to_track_quat('-Z', 'Y').to_euler()
    for m in bpy.data.materials:
        if m.use_nodes and 'Principled BSDF' in m.node_tree.nodes: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0
    if kind == 'lamps':
        for x, f in LAMPS: point(x, f, 2.30, 30, .10)
        for x in (-2.4, .2, 3.0): area((x, -3.3, 3.2), (0, -.2, -1), 1.6, .3, 26)
        for x in (-2.15, .5, 3.15): area((x, CF + .2, 3.2), (0, -.5, -.6), 2.2, .1, 9)
        area((2.1, CF - .25, 1.57), (0, -.3, -1), 1.7, .04, 3); area((6.4, -3.3, 2.9), (0, 0, -1), .6, .6, 12)
    if kind == 'day':
        for a, c, lo, hi in WIN:
            for s in (-1, 1): area((s * (a + c) / 2, F - .12, (lo + hi) / 2), (0, -1, -.25), c - a, hi - lo, 42)
        area((0, F - .15, 5.0), (0, -1, -.35), 6.4, 2.6, 190)
        for s in (-1, 1): area((s * (X - .14), 3.1, 1.7), (-s, 0, -.25), 1.8, 1.5, 32)
    if kind == 'fire': point(FX + .62, FF, .62, 46, .16); point(FX + .9, FF, .45, 14, .2)


if 'review' in A:
    d = A[A.index('review') + 1]; sc = bpy.context.scene; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
    light('lamps'); keep = [o for o in sc.objects if o.type == 'LIGHT']
    for m, e in ((bulb, 20), (sky, .5), (fire, 8), (glow, 4)): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = e
    l = bpy.data.lights.new('fl', 'POINT'); l.energy = 60; l.color = (1, .45, .15); l.shadow_soft_size = .15; o = link(bpy.data.objects.new('fl', l)); o.location = P(FX + .7, FF, .6)
    for o in keep: o.data.color = (1, .80, .56)
    sc.view_settings.view_transform = 'AgX'
    views = {'door': ((0, 4.5, 1.75), (0, -3, 1.6), 19), 'counter': ((1.5, 1.2, 1.7), (.6, -3, 1.45), 22), 'fire': ((-1.2, 2.2, 1.7), (-7, -1.2, 1.3), 24), 'right': ((-2.5, -1.0, 1.9), (6.5, 2.2, 1.0), 22), 'store': ((3.2, -1.2, 1.8), (7.2, -4.6, 1.1), 26), 'up': ((0, -1.4, 1.7), (0, 5, 4.2), 18)}
    for v in [v for v in views if v in A]: shot(f'{d}/hall_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10, size=(760, 480))
elif 'bake' in A:
    size = int(A[A.index('size') + 1]) if 'size' in A else 4096; half = 2048; sc = bpy.context.scene
    atlas = bake('hall', obs, size, passes=('color', 'orm'), samples=2, margin=4)
    im = bpy.data.images['hall_orm']; im.scale(1024, 1024); im.save()  # shine needs no detail
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 0
    t = atlas.node_tree; tn = t.nodes.new('ShaderNodeTexImage'); out = np.zeros((half, half, 4), np.float32); out[..., 3] = 1
    mats = {s.material for o in obs for s in o.material_slots if s.material and s.material is not atlas}; trash = bpy.data.images.new('trash2', 32, 32)
    for m in mats: q = m.node_tree.nodes.new('ShaderNodeTexImage'); q.image = trash; m.node_tree.nodes.active = q
    bs = t.nodes['Principled BSDF']; [t.links.remove(l) for l in list(bs.inputs['Metallic'].links)]; bs.inputs['Metallic'].default_value = 0  # metal would take no light
    for k, kind in enumerate(('lamps', 'day', 'fire')):
        light(kind); im = bpy.data.images.new('light_' + kind, half, half, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; tn.image = im; t.nodes.active = tn
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]
        sc.cycles.samples = 160; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 5; t0 = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True, margin=3)
        # take the grain out with the same denoiser renders use
        im.filepath_raw = os.path.join(CACHE, f'hall_{kind}.exr'); im.file_format = 'OPEN_EXR'; im.save(); s2 = bpy.data.scenes.get('dn') or bpy.data.scenes.new('dn'); s2.use_nodes = True; c = s2.node_tree; c.nodes.clear(); i1 = c.nodes.new('CompositorNodeImage'); i1.image = bpy.data.images.load(im.filepath_raw, check_existing=False); i1.image.colorspace_settings.name = 'Non-Color'
        dn = c.nodes.new('CompositorNodeDenoise'); dn.use_hdr = True; co = c.nodes.new('CompositorNodeComposite'); c.links.new(i1.outputs[0], dn.inputs[0]); c.links.new(dn.outputs[0], co.inputs[0]); s2.render.resolution_x = s2.render.resolution_y = half; s2.render.resolution_percentage = 100; s2.render.image_settings.file_format = 'OPEN_EXR'; s2.render.filepath = os.path.join(CACHE, f'hall_{kind}_dn.exr'); s2.view_settings.view_transform = 'Raw'
        if not s2.camera: s2.camera = bpy.data.objects.new('dncam', bpy.data.cameras.new('dncam')); s2.collection.objects.link(s2.camera)
        bpy.ops.render.render(write_still=True, scene='dn'); res = bpy.data.images.load(s2.render.filepath, check_existing=False); px = np.empty(half * half * 4, np.float32); res.pixels.foreach_get(px); px = px.reshape(half, half, 4)
        v = px[..., :3] @ np.array([.3, .5, .2], np.float32); hi = float(np.percentile(v, 99.6)); print(f'LIGHT {kind} {time.time() - t0:.0f}s mean {v.mean():.3f} top {hi:.3f}', flush=True); out[..., k] = np.sqrt(np.clip(v / (hi * 1.5), 0, 1))
    li = bpy.data.images.new('hall_light', half, half); li.colorspace_settings.name = 'Non-Color'; li.pixels.foreach_set(out.ravel()); li.filepath_raw = os.path.join(CACHE, 'hall_light.png'); li.file_format = 'PNG'; li.save()
    # the light travels in the place of the normal map: it is the third picture the file can carry
    nm = t.nodes.new('ShaderNodeNormalMap'); tn.image = li; t.links.new(tn.outputs[0], nm.inputs['Color']); t.links.new(nm.outputs[0], bs.inputs['Normal'])
    sep = next(n for n in t.nodes if n.type == 'SEPARATE_COLOR'); t.links.new(sep.outputs[2], bs.inputs['Metallic'])
    for m in mats: [m.node_tree.nodes.remove(n) for n in list(m.node_tree.nodes) if n.type == 'TEX_IMAGE']
    for o in [o for o in sc.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    export('hall', obs)
