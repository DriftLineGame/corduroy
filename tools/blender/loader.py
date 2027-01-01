"""A compact wheel loader carrying a snow blower: cab in the middle, engine behind, auger and chute in front. Original design.

blender -b --factory-startup --python loader.py -- [review DIR [views]] [bake] [size N]
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

reset()
paint = surface('lpaint', '#c9541a', 0.4, 0, wear=.55, rust=.3, grime=.7, fade=.3, low=.7)
cream = surface('lcream', '#d6cfbd', 0.45, 0, wear=.5, rust=.25, grime=.7, low=.6)
frame = surface('lframe', '#26282b', 0.6, .1, wear=.5, rust=.4, grime=.6, low=.5)
steel = surface('lsteel', '#8b8e91', .38, .9, wear=.3, rust=.3, grime=.5, under='#c2c5c7', under_metal=1)
chrome = surface('lchrome', '#c9cccd', .2, 1, rust=.1, grime=.4, low=.3)
rubber = surface('lrubber', '#1a1a1c', .87, 0, grime=.45, bump=.25, bump_scale=130, low=.5)
plastic = surface('lplastic', '#1e2022', .6, 0, grime=.35, bump=.12, bump_scale=300)
vinyl = surface('lvinyl', '#2c2e31', .6, 0, grime=.4, bump=.25, bump_scale=240)
yellow = surface('lyellow', '#dba514', .46, 0, wear=.9, rust=.35, grime=.6, scrape=.3)
gauge = surface('lgauge', '#0e0f11', .4, 0, grime=0)
glass = simple('glass', '#a8bcc0', .04, 0, alpha=.18)
lens = simple('lens_head', '#fff1d6', .15, emit=.6)
wlens = simple('lens_work', '#fff1d6', .15, emit=.6)
tail = simple('lens_tail', '#c01810', .25, emit=.3)
amber = simple('lens_beacon', '#f08a10', .2, emit=.3)
dash = simple('lens_dash', '#ffb35a', .4, emit=.4)

W0 = .66
B, A, H, C = 'body', 'arm', 'head', 'chute'
WX, WF, R = .68, 1.05, .56
PV, HD = (.95, 1.34), (2.02, .46)  # where the arms hinge, and where the blower hangs from them (f, z)
PARTS = {
    B: ((0, 0, 0), None), A: ((0, *PV), B), H: ((0, *HD), A), 'auger': ((0, 2.66, .43), H), C: ((0, 2.08, 1.02), H),
    'steer_wheel': ((0, .36, 1.56), B), 'wiper': ((0, .765, 1.24), B),
    'needle_rpm': ((-.14, .575, 1.5), B), 'needle_temp': ((0, .575, 1.5), B), 'needle_fuel': ((.14, .575, 1.5), B),
    'cam_cab': ((0, -.12, 2.02), B), 'cam_blade': ((0, .9, 2.75), B), 'cam_tiller': ((0, -1.2, 2.5), B),
    'light_head': ((0, .95, 2.42), B), 'light_work': ((0, .8, 2.5), B), 'light_rear': ((0, -.75, 2.45), B),
}
for n, x, f in (('wheel_FL', WX, WF), ('wheel_FR', -WX, WF), ('wheel_RL', WX, -WF), ('wheel_RR', -WX, -WF)):
    PARTS[n] = ((x, f, R), B)


def lamp(c, d, r, mat, part=B, depth=.08, ring=plastic):
    lathe([(0, -depth), (r * .6, -depth), (r * .95, -depth * .4), (r * 1.02, -.01), (r * 1.12, -.01), (r * 1.12, .014), (r * .96, .016), (r * .93, 0), (r * .93, -.004)], c, d, ring, part, 24)
    lathe([(0, .016), (r * .5, .011), (r * .94, -.004)], c, d, mat, part, 20)


# ---------------------------------------------------------------- wheels: fat tyres with deep chevron lugs
def wheel(x, f, part, s):
    w = .38
    tyre((x, f, R - .018), R - .03, w, part, rubber, cream, s, 0, steel, rr=.52, verts=40)
    for i in range(18):
        for k in (-1, 1):
            a = 2 * math.pi * (i + (.5 if k > 0 else 0)) / 18
            o = box((w * .52, .075, .05), (0, 0, R - .012), rubber, part, rot=(0, 0, 34 * k), bevel=.006, seg=1)
            o.data.transform(Matrix.Translation(P(x + k * w * .23, f, R)) @ Matrix.Rotation(a, 4, 'X'))


for n, x, f, s in (('wheel_FL', WX, WF, 1), ('wheel_FR', -WX, WF, -1), ('wheel_RL', WX, -WF, 1), ('wheel_RR', -WX, -WF, -1)):
    wheel(x, f, n, s)

# ---------------------------------------------------------------- chassis
for s in (-1, 1):
    prism([(-2.05, .52), (1.35, .52), (1.45, .68), (1.45, .96), (-2.05, .92)], s * .36, s * .42, frame, B, .014)
for f in (-1.05, 1.05):
    cyl(.085, (-.52, f, R), (.52, f, R), frame, B, 16)
    lathe([(0, -.19), (.12, -.16), (.19, -.05), (.19, .05), (.12, .16), (0, .19)], (0, f, R), (0, 1, 0), frame, B, 22)
    for s in (-1, 1):
        lathe([(0, 0), (.15, 0), (.15, .09), (.11, .13), (0, .13)], (s * .40, f, R), (s, 0, 0), frame, B, 18)
        ram((s * .18, f + .16, R + .02), (s * .46, f + .22, R + .02), .028, frame, chrome, B)
box((.72, 2.2, .1), (0, -.1, .62), frame, B, bevel=.02)
cyl(.045, (0, .9, .52), (0, -.9, .52), steel, B, 12)
# side tanks and steps
for s in (-1, 1):
    box((.34, .78, .42), (s * .64, 0, .78), frame, B, bevel=.05, seg=3)
    for z in (.50, .74):
        box((.30, .44, .03), (s * .74, .02, z), steel, B, bevel=.008)
        for k in range(5):
            box((.28, .012, .014), (s * .74, -.16 + k * .09, z + .02), steel, B, bevel=0)
    for f in (-.17, .21):
        box((.05, .02, .34), (s * .70, f, .62), steel, B, bevel=.004)
    tube([(s * .66, .34, .96), (s * .76, .34, 1.02), (s * .80, .36, 1.30), (s * .76, .38, 1.66), (s * .645, .38, 1.70)], .014, yellow, B, 8, .05)
    text('BADGER 60', .10, (s * (W0 + .002), -.02, 1.085), (s, 0, 0), (0, 0, 1), cream, B, .003, spacing=1.05)
    # round mudguards
    for fc in (WF, -WF):
        rows = []
        for k in range(15):
            a = math.radians(8 + 164 * k / 14)
            r = R + .10
            rows.append([(s * x, fc + math.cos(a) * (r + e), R + math.sin(a) * (r + e)) for x, e in ((.47, 0), (.86, 0), (.885, -.03), (.885, -.055), (.86, -.022), (.47, -.022))])
        loft(rows, plastic, B, .004, 50, closed=True)
        for a in (40, 140):
            q = math.radians(a)
            tube([(s * .42, fc + math.cos(q) * .5, R + .25), (s * .62, fc + math.cos(q) * .66, R + math.sin(q) * .64)], .014, frame, B, 6, 0)

# ---------------------------------------------------------------- engine hood, sloping away so the driver sees behind
EW = .50


def hood(f, x, lift=0):
    u = (f + .72) / -1.5
    return 1.56 - .20 * u ** 1.5 - .05 * abs(x / EW) ** 4 + lift


rows = []
for i in range(13):
    f = -.72 - 1.5 * i / 12
    w = EW - .03 * (i / 12) ** 2
    top = [(x * w / EW, f - (.05 * (1 - abs(x / EW) ** 2) if i == 12 else 0), hood(f, x)) for x in [-EW + 2 * EW * k / 14 for k in range(15)]]
    rows.append([(-w - .012, f, .90), (-w - .012, f, 1.25)] + top + [(w + .012, f, 1.25), (w + .012, f, .90)])
loft(rows, paint, B, 0, 46)
plate([(-EW, -.72, .90), (EW, -.72, .90), (EW, -.72, 1.52), (-EW, -.72, 1.52)], .02, paint, B)
# rear: grille, counterweight, lamps, name
prism([(-2.20, .84), (-2.26, .90), (-2.285, 1.30), (-2.24, 1.36), (-2.18, 1.36)], -.46, .46, paint, B, .02)
box((.74, .03, .34), (0, -2.285, 1.13), gauge, B, bevel=.006)
for k in range(9):
    box((.72, .03, .014), (0, -2.297, .985 + k * .036), plastic, B, rot=(25, 0, 0), bevel=.003, seg=1)
prism([(-2.02, .48), (-2.42, .54), (-2.46, .62), (-2.46, .84), (-2.38, .90), (-2.02, .90)], -.80, .80, frame, B, .05, 3)
text('BADGER', .12, (0, -2.462, .73), (0, -1, 0), (0, 0, 1), cream, B, .004, spacing=1.25)
for s in (-1, 1):
    box((.14, .03, .10), (s * .68, -2.462, .78), tail, B, bevel=.012)
    box((.14, .02, .05), (s * .68, -2.462, .66), amber, B, bevel=.008)
    # side louvres and the name along the hood
    for k in range(7):
        box((.014, .30, .018), (s * (EW + .004), -1.72, 1.00 + k * .036), plastic, B, rot=(0, s * 22, 0), bevel=.003, seg=1)
    box((.02, .10, .03), (s * (EW + .014), -1.94, 1.28), chrome, B, bevel=.006)
# exhaust, air intake
cyl(.062, (-.30, -1.05, 1.5), (-.30, -1.05, 1.88), steel, B, 18)
for k in range(5):
    box((.008, .05, .20), (-.366, -1.05 + (k - 2) * .016, 1.70), gauge, B, bevel=0)
tube([(-.30, -1.05, 1.88), (-.30, -1.05, 2.14), (-.34, -1.16, 2.24)], .032, chrome, B, 12, .05, 5)
cyl(.05, (.30, -1.02, 1.5), (.30, -1.02, 1.74), plastic, B, 16)
lathe([(0, 0), (.095, 0), (.10, .02), (.10, .09), (.07, .13), (0, .14)], (.30, -1.02, 1.74), (0, 0, 1), plastic, B, 20)

# ---------------------------------------------------------------- cab
F0, F1, Z0, Z1, W0, W1 = -.68, .78, .98, 2.46, .66, .60


def cx(z):
    return W0 - (W0 - W1) * max(0, (z - 1.2) / (Z1 - 1.2))


def ff(z):  # the windscreen leans back a little
    return F1 - .10 * max(0, (z - 1.2) / (Z1 - 1.2))


def post(a, b, w, d, mat=paint):
    (x0, f0, z0), (x1, f1, z1) = a, b
    vs = [P(x0 + i * w / 2, f0 + j * d / 2, z0) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [P(x1 + i * w / 2, f1 + j * d / 2, z1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    finish(mesh('post', vs, [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]), mat, .016, 2, B)


for s in (-1, 1):
    post((s * (cx(1.1) - .03), ff(1.1) - .03, Z0), (s * (cx(Z1) - .03), ff(Z1) - .03, Z1), .065, .07, frame)
    post((s * (cx(1.1) - .03), F0 + .03, Z0), (s * (cx(Z1) - .03), F0 + .05, Z1), .07, .08, frame)
    # lower side skins and the door: a handle, hinges, a low window so the driver sees the wheel
    prism([(F0, Z0), (F1 - .02, Z0), (F1 - .02, 1.16), (F0, 1.24)], s * (W0 - .035), s * (W0 - .002), paint, B, .012)
    box((.03, .14, .035), (s * (W0 + .012), -.50, 1.20), chrome, B, bevel=.008)
    for z in (1.10, 1.95):
        cyl(.016, (s * (cx(z) + .01), .74, z - .05), (s * (cx(z) + .01), .74, z + .05), steel, B, 10)
    box((.02, 1.30, .03), (s * cx(Z1 - .02), .04, Z1 - .01), frame, B, bevel=.006)
prism([(F1 - .05, Z0), (F1, Z0), (F1, 1.17), (F1 - .05, 1.19)], -W0 + .02, W0 - .02, paint, B, .012)
prism([(F0, Z0), (F0 + .04, Z0), (F0 + .04, 1.55), (F0, 1.55)], -W0 + .02, W0 - .02, paint, B, .012)


def pane(c, g=.012):
    plate(c, .006, glass, B, 0)
    tube(c, g, rubber, B, 6, .04, 3, cyclic=True)


zt, zb = Z1 - .05, 1.20
pane([(-cx(zb) + .07, ff(zb), zb), (cx(zb) - .07, ff(zb), zb), (cx(zt) - .07, ff(zt), zt), (-cx(zt) + .07, ff(zt), zt)])
pane([(-cx(1.58) + .07, F0 + .01, 1.58), (cx(1.58) - .07, F0 + .01, 1.58), (cx(zt) - .07, F0 + .03, zt), (-cx(zt) + .07, F0 + .03, zt)])
for s in (-1, 1):
    pane([(s * (cx(1.27) - .006), F0 + .09, 1.27), (s * (cx(1.19) - .006), ff(1.19) - .08, 1.19), (s * (cx(zt) - .006), ff(zt) - .08, zt), (s * (cx(zt) - .006), F0 + .10, zt)])
    # mirrors on long arms
    tube([(s * .60, .74, 2.30), (s * .86, .90, 2.30), (s * .86, .90, 1.98)], .012, frame, B, 8, .05)
    box((.17, .05, .30), (s * .87, .905, 2.02), plastic, B, rot=(0, 0, s * 8), bevel=.022)
    box((.145, .006, .265), (s * .867, .878, 2.02), chrome, B, rot=(0, 0, s * 8), bevel=.002, seg=1)
# roof with an overhang all round
rows = []
for i in range(11):
    u = i / 10
    f = -.82 + 1.80 * u
    rows.append([(a * (.72 - .05 * abs(2 * u - 1) ** 4), f, Z1 + .135 - .055 * abs(a) ** 4 - .05 * abs(2 * u - 1) ** 5) for a in [-1 + k / 6 for k in range(13)]])
loft(rows, cream, B, 0, 50)
loft([[(x * .99, f, Z1 - .01) for x, f, z in r] for r in rows], plastic, B, 0, 50)
rim = [rows[0][0], rows[0][6], rows[0][12], rows[5][12], rows[10][12], rows[10][6], rows[10][0], rows[5][0]]
tube([(x, f, Z1 + .03) for x, f, z in rim], .042, cream, B, 8, .10, 4, cyclic=True)
for x in (-.52, -.30, .30, .52):
    lamp((x, .99, Z1 + .03), (0, 1, -.22), .058, wlens)
for s in (-1, 1):
    lamp((s * .50, -.86, Z1 + .03), (0, -1, -.35), .055, wlens)
    # headlamps stand on stalks beside the cab, above the blower
    tube([(s * .55, .80, 1.30), (s * .66, .98, 1.38)], .016, frame, B, 8, 0)
    box((.22, .12, .15), (s * .70, 1.02, 1.42), plastic, B, bevel=.02)
    lamp((s * .70, 1.085, 1.43), (0, 1, 0), .058, lens, depth=.03)
    box((.05, .02, .10), (s * .795, 1.08, 1.42), amber, B, bevel=.006)
lathe([(0, 0), (.065, 0), (.07, .025), (.06, .03)], (.30, -.45, Z1 + .125), (0, 0, 1), frame, B, 20)
lathe([(.057, .025), (.057, .09), (.045, .115), (0, .125)], (.30, -.45, Z1 + .125), (0, 0, 1), amber, B, 20)
PARTS['whip'] = ((-.45, -.55, Z1 + .11), B)
tube([(-.45, -.55, Z1 + .11), (-.47, -.60, Z1 + .5), (-.50, -.68, Z1 + .95)], .0045, steel, 'whip', 6, 0)
lathe([(.022, 0), (.018, .03), (.007, .05)], (-.45, -.55, Z1 + .105), (0, 0, 1), plastic, B, 12)
cyl(.016, (0, .745, 1.215), (0, .79, 1.245), plastic, 'wiper', 10)
tube([(0, .79, 1.245), (.015, .782, 1.5), (.02, .758, 1.72)], .007, plastic, 'wiper', 6, .02)
plate([(.008, .772, 1.46), (.03, .772, 1.46), (.03, .712, 2.08), (.008, .712, 2.08)], .008, rubber, 'wiper', .002)

# ---------------------------------------------------------------- inside
box((1.24, 1.40, .04), (0, .04, 1.0), rubber, B, bevel=.01)
box((.50, .50, .24), (0, -.28, 1.12), frame, B, bevel=.04)
box((.50, .50, .11), (0, -.24, 1.29), vinyl, B, bevel=.045, seg=3)
box((.48, .11, .62), (0, -.50, 1.60), vinyl, B, rot=(-8, 0, 0), bevel=.05, seg=3)
box((.26, .09, .18), (0, -.56, 2.0), vinyl, B, rot=(-8, 0, 0), bevel=.04, seg=3)
for s in (-1, 1):
    box((.08, .34, .05), (s * .33, -.28, 1.50), vinyl, B, bevel=.02)
box((.16, .54, .34), (-.50, -.20, 1.20), plastic, B, bevel=.03)
tube([(-.47, .0, 1.36), (-.46, .02, 1.50)], .012, steel, B, 8, 0)
lathe([(0, -.03), (.022, -.03), (.03, .02), (.024, .07), (0, .08)], (-.46, .02, 1.50), (.05, .1, 1), rubber, B, 14)
for k, m in enumerate((yellow, tail, cream)):
    box((.03, .05, .02), (-.54 + k * .04, -.16, 1.38), m, B, bevel=.005)
prism([(.52, 1.0), (.72, 1.0), (.72, 1.40), (.60, 1.47), (.56, 1.44)], -.30, .30, plastic, B, .025, 3)
plate([(-.24, .562, 1.42), (.24, .562, 1.42), (.24, .60, 1.585), (-.24, .60, 1.585)], .03, gauge, B, .012)
up = Vector((0, .224, .975)).normalized()
for n, x in (('needle_rpm', -.14), ('needle_temp', 0), ('needle_fuel', .14)):
    c, d = (x, .574, 1.502), (0, -.975, .224)
    lathe([(.050, 0), (.056, .008), (.060, .008), (.060, 0)], c, d, chrome, B, 24)
    lathe([(0, .002), (.051, .002)], c, d, dash, B, 20)
    for k in range(9):
        a = math.radians(-120 + 30 * k)
        ce, si = math.sin(a), math.cos(a)
        q = lambda r, t: (x + ce * r + si * t, .570 + up.y * (si * r - ce * t), 1.503 + up.z * (si * r - ce * t))
        plate([q(.034, -.0014), q(.034, .0014), q(.046, .0014), q(.046, -.0014)], .001, gauge, B, 0)
    q = lambda r, t: (x + t, .566 + up.y * r, 1.504 + up.z * r)
    plate([q(-.010, -.0024), q(-.010, .0024), q(.043, .001), q(.043, -.001)], .0015, tail, n, 0)
cyl(.03, (0, .58, 1.30), (0, .40, 1.54), plastic, B, 14)
ax = Vector((0, -.5, .86)).normalized()
e1, e2 = Vector((1, 0, 0)), ax.cross(Vector((1, 0, 0)))
wc = Vector((0, .36, 1.56))
ring = lambda r, a: tuple(wc + (e1 * math.cos(a) + e2 * math.sin(a)) * r)
tube([ring(.17, 2 * math.pi * k / 26) for k in range(26)], .014, plastic, 'steer_wheel', 10, 0, cyclic=True)
for a in (.2, math.pi - .2, math.pi * 1.5):
    tube([ring(.03, a), ring(.165, a)], .010, plastic, 'steer_wheel', 8, 0)
lathe([(0, .02), (.04, .018), (.055, 0), (.05, -.03)], tuple(wc), tuple(ax), vinyl, 'steer_wheel', 18)

# ---------------------------------------------------------------- arms: two bent box beams, a cross tube and lift rams
for s in (-1, 1):
    prism([(.86, 1.27), (.98, 1.25), (1.52, 1.02), (1.92, .40), (2.08, .40), (2.08, .56), (1.68, 1.16), (1.02, 1.44), (.88, 1.43)], s * .30, s * .40, paint, A, .016, 2)
    cyl(.05, (s * .27, *PV), (s * .44, *PV), steel, A, 16)
    cyl(.045, (s * .27, HD[0], HD[1] + .02), (s * .44, HD[0], HD[1] + .02), steel, A, 16)
    prism([(.72, .92), (1.06, .92), (1.06, 1.42), (.94, 1.46), (.82, 1.42)], s * .42, s * .47, frame, B, .012)
    hyd(PARTS, 'hyd0' if s > 0 else 'hyd1', (s * .35, 1.12, .74), (s * .35, 1.56, .98), .04, frame, chrome, B, A)
cyl(.06, (-.34, 1.62, 1.03), (.34, 1.62, 1.03), paint, A, 16)
hyd(PARTS, 'hyd2', (0, 1.20, 1.20), (0, 1.98, .78), .038, frame, chrome, A, H)
for s in (-1, 1):
    hose((s * .12, 1.0, 1.30), (s * .16, 2.05, .70), .12, .014, rubber, A, out=(0, .2, .1))

# ---------------------------------------------------------------- the blower
HW, MH = 1.10, .96
b0, b1 = 2.27, 3.02
arc = [(b1 - .06, .03), (b0 + .22, .03)] + [(b0 + .22 - .20 * math.sin(math.radians(a)), .25 - .22 * math.cos(math.radians(a))) for a in range(15, 91, 15)] + [(b0 + .02, .70), (b0 + .08, .88), (b0 + .22, MH), (b1 - .24, MH + .01)]
inn = [(f + .022, z + .022) if z < .7 else (f + .018, z - .022) for f, z in arc]
loft([[(x, f, z) for f, z in arc + inn[::-1]] for x in [-HW + 2 * HW * k / 12 for k in range(13)]], paint, H, .003, 40, closed=True)
for s in (-1, 1):
    # cheeks, with a worn yellow leading edge
    ch = [(b0, .02), (b1 - .02, .02), (b1 + .05, .22), (b1 + .04, .62), (b1 - .14, .92), (b1 - .26, MH + .02), (b0 + .10, MH + .02), (b0 - .01, .72)]
    prism(ch, s * (HW - .005), s * (HW + .025), paint, H, .008)
    prism([(b1 - .07, .02), (b1 - .01, .02), (b1 + .06, .22), (b1 + .05, .62), (b1 - .13, .93), (b1 - .18, .90), (b1 - .01, .60), (b1, .24)], s * (HW + .002), s * (HW + .034), yellow, H, .005)
    prism([(b0 + .10, .0), (b1 - .25, .0), (b1 - .12, .05), (b1 - .12, .08), (b0 + .10, .08)], s * (HW + .03), s * (HW + .10), steel, H, .008)
    lathe([(0, 0), (.14, 0), (.15, .02), (.12, .06), (0, .07)], (s * (HW + .025), 2.66, .43), (s, 0, 0), frame, H, 22)
    bolts([(s * (HW + .09), 2.66 + math.cos(k * math.pi / 3) * .09, .43 + math.sin(k * math.pi / 3) * .09) for k in range(6)], (s, 0, 0), .012, steel, H)
    tube([(s * (HW - .03), b0 + .12, MH), (s * (HW + .02), b0 + .12, 1.75)], .008, plastic, H, 6, 0)
    lathe([(0, 0), (.028, .005), (.028, .10), (0, .11)], (s * (HW + .02), b0 + .12, 1.70), (0, 0, 1), tail, H, 12)
    text('KEEP CLEAR', .07, (s * .72, b0 + .005, .80), (0, -1, 0), (0, 0, 1), cream, H, .003)
prism([(b1 - .16, .0), (b1 + .01, .0), (b1 + .01, .02), (b1 - .16, .04)], -HW, HW, steel, H, .004, 1)
bolts([(x * .2, b1 - .08, .035) for x in range(-5, 6)], (0, 0, 1), .014, steel, H)
# warning stripes along the top lip
for k in range(11):
    x = -1.0 + k * .2
    plate([(x - .05, b1 - .245, MH + .018), (x + .03, b1 - .245, MH + .018), (x + .07, b1 - .33, MH + .014), (x - .01, b1 - .33, MH + .014)], .004, frame if k % 2 else yellow, H, 0)
# auger: a shaft with two ribbons that carry snow to the middle, toothed at the rim, and a paddle in the centre
AF, AZ, AR = 2.66, .43, .33
cyl(.07, (-HW + .01, AF, AZ), (HW - .01, AF, AZ), frame, 'auger', 18)
for s in (-1, 1):
    n, turns = 54, 2.25
    rows = []
    for i in range(n + 1):
        u = i / n
        a = 2 * math.pi * turns * u * s
        x = s * (HW - .04 - u * (HW - .22))
        rows.append([(x + dx, AF + math.cos(a) * r, AZ + math.sin(a) * r) for r, dx in ((.19, -.012), (AR, -.012), (AR, .012), (.19, .012))])
    loft(rows, yellow, 'auger', .002, 40, closed=True)
    for i in range(2, n, 3):
        a = 2 * math.pi * turns * i / n * s
        x = s * (HW - .04 - i / n * (HW - .22))
        o = box((.03, .075, .035), (0, 0, AR + .008), steel, 'auger', bevel=.003, seg=1)
        o.data.transform(Matrix.Translation(P(x, AF, AZ)) @ Matrix.Rotation(a - math.pi / 2, 4, 'X'))
    for i in range(0, n + 1, 9):
        a = 2 * math.pi * turns * i / n * s
        x = s * (HW - .04 - i / n * (HW - .22))
        cyl(.013, (x, AF, AZ), (x, AF + math.cos(a) * .25, AZ + math.sin(a) * .25), steel, 'auger', 8, 0)
for k in range(4):
    o = box((.34, .02, .24), (0, 0, .18), yellow, 'auger', bevel=.006)
    o.data.transform(Matrix.Translation(P(0, AF, AZ)) @ Matrix.Rotation(k * math.pi / 2, 4, 'X'))
# fan drum behind the mouth, gearbox, hitch plate
lathe([(.44, -.26), (.47, -.24), (.47, .02), (.44, .04), (0, .04)], (0, 2.27, .52), (0, 1, 0), paint, H, 40)
lathe([(0, -.29), (.30, -.29), (.34, -.26), (.44, -.26)], (0, 2.27, .52), (0, 1, 0), frame, H, 40)
lathe([(0, 0), (.15, 0), (.17, .03), (.17, .12), (.10, .16), (0, .16)], (0, 1.98, .52), (0, -1, 0), frame, H, 24)
bolts([(math.cos(k * math.pi / 5) * .39, 2.005, .52 + math.sin(k * math.pi / 5) * .39) for k in range(10)], (0, -1, 0), .015, steel, H)
for s in (-1, 1):
    prism([(1.96, .36), (2.10, .32), (2.30, .32), (2.30, .78), (2.08, .84), (1.96, .58)], s * .24, s * .29, frame, H, .01)
    prism([(1.96, .36), (2.10, .32), (2.30, .32), (2.30, .78), (2.08, .84), (1.96, .58)], s * .41, s * .46, frame, H, .01)
    ram((s * .55, 2.24, .45), (s * .95, 2.26, .78), .02, frame, chrome, H)
cyl(.03, (-.06, 1.98, .78), (.06, 1.98, .78), steel, H, 12)
# turret and chute: a square spout that curves over, with a flap at its tip
lathe([(.20, 0), (.23, 0), (.23, .05), (.20, .05)], (0, 2.08, .965), (0, 0, 1), steel, H, 30)
lathe([(.205, 0), (.25, .0), (.25, .03), (.205, .03)], (0, 2.08, 1.02), (0, 0, 1), frame, C, 30)
bolts([(math.cos(k * math.pi / 6) * .228, 2.08 + math.sin(k * math.pi / 6) * .228, 1.05) for k in range(12)], (0, 0, 1), .010, steel, C)
path = [(0, 1.03, 90), (0, 1.35, 90), (.01, 1.55, 86), (.05, 1.72, 72), (.13, 1.87, 54), (.25, 1.98, 36), (.40, 2.05, 20)]
rows = []
for i, (f, z, a) in enumerate(path):
    d = .175 - .012 * i
    w = .19 - .010 * i
    q = math.radians(a)
    nf, nz = -math.sin(q), math.cos(q)  # towards the back of the spout
    o = [(-w, d), (w, d), (w, -d * .9), (w - .02, -d * .9), (w - .02, d - .02), (-w + .02, d - .02), (-w + .02, -d * .9), (-w, -d * .9)]
    rows.append([(x, 2.08 + f + nf * e, z + nz * e) for x, e in o])
loft(rows, paint, C, .004, 40, closed=True)
for i in (1, 3, 5):
    f, z, a = path[i]
    q = math.radians(a); nf, nz = -math.sin(q), math.cos(q)
    d, w = .175 - .012 * i, .19 - .010 * i
    tube([(x, 2.08 + f + nf * e, z + nz * e) for x, e in ((-w - .006, -d), (-w - .006, d + .006), (w + .006, d + .006), (w + .006, -d))], .012, frame, C, 6, .02)
f, z, a = path[-1]
prism([(2.08 + f - .06, z + .105), (2.08 + f + .24, z + .12), (2.08 + f + .24, z + .135), (2.08 + f - .06, z + .125)], -.14, .14, yellow, C, .004, 1)
ram((.0, 2.08 + .02, 1.95), (.0, 2.08 + f - .02, z + .17), .016, frame, chrome, C)
lathe([(0, 0), (.06, 0), (.06, .10), (0, .11)], (-.30, 2.10, 1.0), (0, 0, 1), frame, H, 16)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in args():
    V0 = args()
    d = V0[V0.index('review') + 1]
    studio()
    V = {'front': ((4.3, 5.6, 2.5), (0, .5, 1.05), 42), 'side': ((7.6, .5, 1.6), (0, .45, 1.15), 42), 'back': ((-4.0, -5.4, 2.5), (0, 0, 1.1), 42), 'head': ((1.9, 5.0, 1.5), (0, 2.6, .75), 46), 'cab': ((0, -.12, 2.02), (0, 3, 1.1), 18)}
    for v in [v for v in V if v in V0] or list(V): shot(f'{d}/loader_{v}.jpg', *V[v][:2], lens=V[v][2], samples=10)
elif 'bake' in args():
    V0 = args()
    bake('loader', [o for o in made.values() if o.type == 'MESH'], int(V0[V0.index('size') + 1]) if 'size' in V0 else 1024, apart=True)
    export('loader')
