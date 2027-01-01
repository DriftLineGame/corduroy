"""The old 4x4 with a plow: a boxy, tired 1980s pickup. Original design.

blender -b --factory-startup --python truck.py -- [review DIR [views]] [bake] [size N]
Script +x is the driver's side (left), because the exported model faces +Z.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

reset()
paint = surface('tpaint', '#2f5a63', 0.42, 0, wear=.75, rust=.55, grime=.8, fade=.55, low=.75)
cream = surface('tcream', '#cfc6ae', 0.45, 0, wear=.7, rust=.5, grime=.8, fade=.2, low=.7)
frame = surface('tframe', '#202225', 0.6, .1, wear=.5, rust=.6, grime=.6, low=.4)
steel = surface('tsteel', '#85888b', .4, .9, wear=.3, rust=.35, grime=.6, under='#b8bbbd', under_metal=1)
chrome = surface('tchrome', '#c9cccd', .2, 1, rust=.25, grime=.55, low=.4)
rubber = surface('trubber', '#19191b', .85, 0, grime=.4, bump=.25, bump_scale=130, low=.45)
plastic = surface('tplastic', '#1d1f21', .6, 0, grime=.4, bump=.12, bump_scale=300)
vinyl = surface('tvinyl', '#433a33', .6, 0, grime=.5, bump=.2, bump_scale=220)
fabric = surface('tfabric', '#6a5644', .92, 0, grime=.5, bump=.5, bump_scale=420)
liner = surface('tliner', '#8b8474', .9, 0, grime=.4, bump=.3, bump_scale=300)
yellow = surface('tyellow', '#c48f17', .46, 0, wear=1, rust=.5, grime=.7, scrape=.34)
gauge = surface('tgauge', '#0e0f11', .4, 0, grime=0)
wood = surface('twood', '#8a6a48', .8, 0, wood=True, grime=.4)
glass = simple('glass', '#a8bcc0', .04, 0, alpha=.18)
lens = simple('lens_head', '#fff1d6', .15, emit=.6)
wlens = simple('lens_work', '#fff1d6', .15, emit=.6)
tail = simple('lens_tail', '#c01810', .25, emit=.3)
amber = simple('lens_beacon', '#f08a10', .2, emit=.3)
dash = simple('lens_dash', '#ffb35a', .4, emit=.4)

FA, RA, R, TX = 1.62, -1.72, .405, .80
PARTS = {
    'body': ((0, 0, 0), None),
    'plow_arm': ((0, 2.02, .52), 'body'),
    'plow': ((0, 2.86, .42), 'plow_arm'),
    'steer_wheel': ((.40, .77, 1.40), 'body'),
    'wiper_L': ((.62, 1.12, 1.345), 'body'),
    'wiper_R': ((-.10, 1.12, 1.345), 'body'),
    'needle_rpm': ((.50, .935, 1.355), 'body'),
    'needle_temp': ((.40, .935, 1.355), 'body'),
    'needle_fuel': ((.30, .935, 1.355), 'body'),
    'cam_cab': ((.40, .26, 1.66), 'body'),
    'cam_blade': ((0, 1.1, 2.15), 'body'),
    'cam_tiller': ((0, -1.0, 2.5), 'body'),
    'light_head': ((0, 2.36, .98), 'body'),
    'light_work': ((0, .50, 2.12), 'body'),
    'light_rear': ((0, -.32, 2.05), 'body'),
}
for n, x, f in (('wheel_FL', TX, FA), ('wheel_FR', -TX, FA), ('wheel_RL', TX, RA), ('wheel_RR', -TX, RA)):
    PARTS[n] = ((x, f, R), 'body')

B = 'body'


def side(f, z):
    """Half width: flat flanks, a shoulder crease, tucked sills, cab leaning in above the belt."""
    x = .945 - .035 * max(0, (.78 - z) / .3) ** 2
    x -= .012 * max(0, (z - 1.02) / .22) ** 2
    if .99 < z < 1.06:
        x += .008 * (1 - abs(z - 1.025) / .035)
    x -= .045 * max(0, (f - 1.75) / .6) ** 2
    x -= .02 * max(0, (-2.1 - f) / .5) ** 2
    return x


def cabside(f, z):
    return side(f, 1.22) - .02 - max(0, z - 1.24) * .20


# ---------------------------------------------------------------- frame and running gear
for sx in (-1, 1):
    prism([(-2.55, .50), (2.15, .50), (2.15, .64), (-2.55, .64)], sx * .38, sx * .46, frame, B, .01)
for f in (-2.4, -1.1, .1, 1.15, 2.0):
    box((.8, .10, .10), (0, f, .57), frame, B)
for f in (FA, RA):
    cyl(.055, (-.72, f, R), (.72, f, R), frame, B, 14)
    lathe([(0, -.16), (.10, -.13), (.165, -.04), (.165, .04), (.10, .13), (0, .16)], (.12 if f > 0 else 0, f, R), (0, 1, 0), frame, B, 20)
    for sx in (-1, 1):
        for k in range(4):
            prism([(f - .62 + k * .09, .50 + k * .0 - .012 * k), (f + .62 - k * .09, .50 - .012 * k), (f + .3, .455 - .012 * k), (f - .3, .455 - .012 * k)], sx * .52, sx * .58, frame, B, .003, 1)
        cyl(.028, (sx * .48, f + .10, R + .02), (sx * .44, f + .22, .86), steel, B, 10)
cyl(.05, (0, 1.2, .5), (0, -1.55, .43), steel, B, 12)
tube([(-.30, .9, .44), (-.52, .3, .42), (-.52, -1.1, .42), (-.62, -1.3, .60), (-.66, -2.2, .56), (-.68, -2.68, .47)], .032, steel, B, 10, .12)
lathe([(0, -.32), (.09, -.30), (.10, -.26), (.10, .26), (.09, .30), (0, .32)], (-.52, -.55, .42), (0, 1, 0), steel, B, 16)
box((.5, 1.1, .20), (.30, -.6, .62), frame, B, bevel=.04)
tyre((TX, FA, R), R, .25, 'wheel_FL', rubber, cream, 1, 26, steel)
tyre((-TX, FA, R), R, .25, 'wheel_FR', rubber, cream, -1, 26, steel)

# ---------------------------------------------------------------- body panels
WA = .50
for s in (-1, 1):
    # front fender, door, cab corner, bed side, with real gaps between them
    panel(1.135, 2.40, .56, 1.168, side, paint, B, .02, 14, 8, s, [(FA, R + .03, WA)], edge=lambda f, z, u, v: (f, z - .054 * u ** 1.6 * v))
    panel(.045, 1.120, .50, 1.225, side, paint, B, .035, 8, 8, s)
    panel(-.395, .030, .50, 1.225, side, paint, B, .02, 5, 8, s)
    panel(-2.62, -.455, .56, 1.185, side, paint, B, .025, 18, 8, s, [(RA, R + .03, WA)])
    # rocker
    prism([(-.40, .44), (1.13, .44), (1.13, .51), (-.40, .51)], s * .80, s * .925, paint, B, .012)
    # faded two-tone band
    for a, b in ((1.145, 2.33), (.055, 1.11), (-.385, .02), (-2.60, -.465)):
        panel(a, b, .80, .965, lambda f, z: side(f, z) + .003, cream, B, .006, 6, 2, s, bevel=0)
    # arch lips
    for fc in (FA, RA):
        pts = []
        for k in range(19):
            a = math.radians(-8 + 196 * k / 18)
            f, z = fc + math.cos(a) * WA, R + .03 + math.sin(a) * WA
            pts.append((s * (side(f, z) + .004), f, z))
        tube(pts, .013, paint, B, 6, 0)
        # dark inner arch
        rows = [[(s * x, fc + math.cos(math.radians(a)) * (WA + .03), R + .03 + math.sin(math.radians(a)) * (WA + .03)) for x in (.46, .90)] for a in range(-5, 186, 19)]
        loft(rows, frame, B)
    box((.022, .17, .028), (s * (side(.2, 1.1) + .016), .19, 1.10), chrome, B, bevel=.009)
    box((.012, .20, .05), (s * (side(.2, 1.1) + .002), .19, 1.10), plastic, B, bevel=.006)
    box((.012, .035, .11), (s * (side(1.7, .9) + .004), 2.22, .885), amber, B, bevel=.005)
    # mirror
    tube([(s * .93, 1.02, 1.24), (s * 1.12, 1.02, 1.32), (s * 1.12, 1.02, 1.60), (s * .90, .98, 1.55)], .010, chrome, B, 8, .05)
    box((.19, .05, .27), (s * 1.13, 1.035, 1.47), plastic, B, rot=(0, 0, s * 8), bevel=.022)
    box((.165, .006, .24), (s * 1.128, 1.008, 1.47), chrome, B, rot=(0, 0, s * 8), bevel=.002, seg=1)
    plate([(s * .62, RA - .60, .52), (s * .93, RA - .60, .52), (s * .92, RA - .62, .20), (s * .63, RA - .62, .20)], .012, rubber, B)

# hood with a raised centre and leading lip
rows = []
for i in range(13):
    u = i / 12
    f = 1.13 + 1.25 * u
    row = []
    for j in range(17):
        x = -.885 + 1.77 * j / 16
        a = abs(x) / .885
        z = 1.205 - .055 * u ** 1.6 - .035 * a ** 3
        z += .020 * (1 if a < .56 else max(0, 1 - (a - .56) / .07)) * min(1, u * 6 + .2)
        z -= .05 * max(0, (u - .93) / .07) ** 2
        row.append((x * (1 - .05 * u ** 2), f, z))
    rows.append(row)
loft(rows, paint, B, 0, 50)
box((1.70, .05, .06), (0, 1.13, 1.165), frame, B)
for k in range(9):
    box((.09, .012, .008), (-.36 + k * .09, 1.20, 1.232), plastic, B, bevel=0)
box((1.74, 1.3, .02), (0, 1.75, .80), frame, B)
box((.9, .7, .28), (0, 1.55, .92), frame, B, bevel=.05)

# nose: grille, round lamps, bumper
prism([(2.33, .66), (2.395, .66), (2.405, 1.10), (2.34, 1.12)], -.87, .87, paint, B, .02)
box((1.18, .03, .27), (0, 2.405, .955), gauge, B, bevel=.006)
for k in range(7):
    box((1.16, .035, .012), (0, 2.418, .84 + k * .039), chrome, B, bevel=.004, seg=1)
for x in (-.39, 0, .39):
    box((.022, .04, .27), (x, 2.42, .955), chrome, B, bevel=.005, seg=1)
tube([(-.60, 2.42, .815), (.60, 2.42, .815), (.60, 2.42, 1.095), (-.60, 2.42, 1.095)], .013, chrome, B, 8, .03, 3, cyclic=True)
text('MULE', .085, (0, 2.445, .955), (0, 1, 0), (0, 0, 1), cream, B, .004, spacing=1.35)


def lamp(c, d, r, mat, part=B, depth=.10, ring=chrome):
    lathe([(0, -depth), (r * .6, -depth), (r * .95, -depth * .4), (r * 1.02, -.01), (r * 1.12, -.01), (r * 1.12, .014), (r * .96, .016), (r * .93, 0), (r * .93, -.004)], c, d, ring, part, 28)
    lathe([(0, .016), (r * .5, .011), (r * .94, -.004)], c, d, mat, part, 24)


for s in (-1, 1):
    lamp((s * .735, 2.415, .985), (0, 1, 0), .095, lens)
    box((.16, .02, .045), (s * .735, 2.412, .815), amber, B, bevel=.006)
prism([(2.42, .52), (2.56, .53), (2.575, .56), (2.575, .68), (2.55, .70), (2.42, .70)], -.92, .92, chrome, B, .014)
for s in (-1, 1):
    prism([(2.20, .53), (2.52, .53), (2.52, .69), (2.20, .69)], s * .90, s * .94, chrome, B, .012)

# cab: pillars, roof, glass
def post(a, b, w, d, mat=paint):
    (x0, f0, z0), (x1, f1, z1) = a, b
    vs = [P(x0 + i * w / 2, f0 + j * d / 2, z0) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [P(x1 + i * w / 2, f1 + j * d / 2, z1) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    finish(mesh('post', vs, [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]), mat, .014, 2, B)


BZ, TZ = 1.225, 1.80
WF, WT = 1.10, .72
for s in (-1, 1):
    post((s * (cabside(1, BZ) - .02), WF, BZ - .03), (s * (cabside(.7, TZ) - .02), WT, TZ + .01), .055, .075)
    post((s * (cabside(0, BZ) - .02), .03, BZ - .03), (s * (cabside(0, TZ) - .02), .03, TZ + .01), .055, .085)
    post((s * (cabside(-.3, BZ) - .03), -.35, BZ - .03), (s * (cabside(-.2, TZ) - .03), -.27, TZ + .01), .075, .10)
    # door frame top and vent window bar
    prism([(-.30, TZ - .045), (WT, TZ - .045), (WT, TZ + .02), (-.30, TZ + .02)], s * (cabside(0, TZ) - .045), s * (cabside(0, TZ) + .004), paint, B, .010)
    post((s * (cabside(.8, BZ) - .015), .80, BZ - .02), (s * (cabside(.6, TZ) - .015), .70, TZ - .02), .018, .022, frame)
    tube([(s * (cabside(0, TZ) + .008), -.28, TZ + .012), (s * (cabside(0, TZ) + .008), WT, TZ + .012), (s * (cabside(1, 1.3) + .004), WF - .02, BZ + .03)], .010, chrome, B, 6, .04)
box((1.52, .07, .06), (0, WT, TZ), paint, B)
box((1.52, .07, .06), (0, -.27, TZ), paint, B)
rows = []
for i in range(11):
    u = i / 10
    f = -.335 + 1.13 * u
    row = []
    for j in range(13):
        a = -1 + j / 6
        x = a * (cabside(0, TZ) + .012)
        z = TZ + .07 - .035 * abs(a) ** 4 - .03 * abs(2 * u - 1) ** 5
        row.append((x, f, z))
    rows.append(row)
top = loft(rows, paint, B, 0, 50)
und = loft([[(x * .995, f, z - .035) for x, f, z in r] for r in rows], liner, B, 0, 50)
tube([rows[0][0], rows[0][6], rows[0][12], rows[5][12], rows[10][12], rows[10][6], rows[10][0], rows[5][0]], .018, paint, B, 8, .05, 3, cyclic=True)
prism([(-.375, 1.0), (-.335, 1.0), (-.335, 1.30), (-.375, 1.30)], -.90, .90, paint, B, .01)
prism([(1.10, 1.12), (1.165, 1.16), (1.15, 1.235), (1.09, 1.245)], -.90, .90, paint, B, .012)


def pane(c, g=.012):
    plate(c, .006, glass, B, 0)
    tube(c, g, rubber, B, 6, .035, 3, cyclic=True)


def ws(z):
    return WF + .015 - (z - BZ) * (WF - WT) / (TZ - BZ)


z0, z1 = BZ + .02, TZ - .035
xw = lambda z: cabside(1, z) - .055
pane([(-xw(z0), ws(z0), z0), (xw(z0), ws(z0), z0), (xw(z1), ws(z1), z1), (-xw(z1), ws(z1), z1)])
pane([(-.70, -.352, 1.31), (.70, -.352, 1.31), (.64, -.292, z1), (-.64, -.292, z1)])
for s in (-1, 1):
    cx = lambda z: s * (cabside(.4, z) - .010)
    pane([(cx(z0), .085, z0), (cx(z0), .785, z0), (cx(z1), .685, z1), (cx(z1), .085, z1)], .009)
    pane([(cx(z0), .82, z0), (cx(z0), ws(z0) - .06, z0), (cx(z1), .705, z1 - .02)], .008)
    pane([(cx(z0), -.29, z0), (cx(z0), -.02, z0), (cx(z1), -.02, z1), (cx(z1), -.215, z1)], .009)

# roof beacon and work lamps on a home-made bar
tube([(-.66, .48, TZ + .05), (-.66, .50, TZ + .17), (.66, .50, TZ + .17), (.66, .48, TZ + .05)], .015, frame, B, 8, .05)
for x in (-.48, -.22, .22, .48):
    lamp((x, .56, TZ + .22), (0, 1, -.16), .062, wlens, ring=plastic, depth=.08)
lathe([(0, 0), (.065, 0), (.07, .025), (.06, .03)], (0, .22, TZ + .065), (0, 0, 1), frame, B, 20)
lathe([(.057, .025), (.057, .09), (.045, .115), (0, .125)], (0, .22, TZ + .065), (0, 0, 1), amber, B, 20)
lamp((-.52, -.36, TZ + .10), (0, -1, -.4), .06, wlens, ring=plastic, depth=.08)
lamp((.52, -.36, TZ + .10), (0, -1, -.4), .06, wlens, ring=plastic, depth=.08)
PARTS['whip'] = ((-.80, 1.12, 1.24), B)
tube([(-.80, 1.12, 1.24), (-.845, 1.07, 1.75), (-.90, .99, 2.30)], .0045, steel, 'whip', 6, 0)
lathe([(0, 0), (.010, .003), (.010, .02), (0, .024)], (-.90, .99, 2.29), (0, 0, 1), plastic, 'whip', 8)
lathe([(.022, 0), (.018, .03), (.007, .05)], (-.80, 1.12, 1.235), (-.08, -.1, 1), plastic, B, 12)
# tail pipe, out behind the right rear wheel
tube([(-.52, -1.9, .42), (-.60, -2.35, .44), (-.80, -2.56, .42)], .032, steel, B, 12, .1, 5)
for s, x in (('L', .62), ('R', -.10)):
    p = 'wiper_' + s
    cyl(.014, (x, 1.10, 1.325), (x, 1.135, 1.355), plastic, p, 10)
    tube([(x, 1.135, 1.355), (x - .16, 1.10, 1.375), (x - .30, 1.075, 1.40)], .006, plastic, p, 6, .02)
    plate([(x - .08, 1.115, 1.352), (x - .08, 1.112, 1.366), (x - .50, 1.082, 1.400), (x - .50, 1.085, 1.386)], .008, rubber, p, .002)

# ---------------------------------------------------------------- bed with a sander load
for s in (-1, 1):
    prism([(-2.60, 1.165), (-.455, 1.165), (-.455, 1.205), (-2.60, 1.205)], s * .82, s * .945, paint, B, .010)
    panel(-2.58, -.47, .74, 1.17, lambda f, z: .80, paint, B, .02, 6, 3, s, bevel=.004)
    box((.24, .92, .24), (s * .69, RA, .86), paint, B, bevel=.05)
    tube([(s * .885, -2.45, 1.20), (s * .885, -2.45, 1.30), (s * .885, -.62, 1.30), (s * .885, -.62, 1.20)], .014, chrome, B, 8, .06)
box((1.62, 2.14, .03), (0, -1.53, .74), paint, B, bevel=.004)
for k in range(11):
    box((.05, 2.1, .014), (-.60 + k * .12, -1.53, .762), paint, B, bevel=.004, seg=1)
prism([(-.485, .72), (-.455, .72), (-.455, 1.20), (-.485, 1.20)], -.82, .82, paint, B, .008)
prism([(-2.64, .60), (-2.60, .60), (-2.60, 1.185), (-2.64, 1.185)], -.80, .80, paint, B, .010)
prism([(-2.650, .80), (-2.640, .80), (-2.640, .965), (-2.650, .965)], -.78, .78, cream, B, .002, 1)
text('MULE 4x4', .12, (0, -2.653, .885), (0, -1, 0), (0, 0, 1), paint, B, .003, spacing=1.2)
box((.18, .02, .045), (0, -2.655, 1.09), plastic, B, bevel=.006)
for s in (-1, 1):
    box((.10, .03, .30), (s * .865, -2.635, .93), tail, B, bevel=.010)
    box((.085, .012, .07), (s * .865, -2.653, .83), cream, B, bevel=.003)
prism([(-2.82, .50), (-2.66, .50), (-2.66, .64), (-2.80, .66), (-2.82, .64)], -.90, .90, chrome, B, .012)
box((.09, .20, .06), (0, -2.86, .47), frame, B)
lathe([(0, 0), (.02, 0), (.018, .05), (.028, .07), (.025, .095), (0, .105)], (0, -2.92, .50), (0, 0, 1), chrome, B, 14)
# what lives in the bed: sandbags, shovel, chains, a spare
def bag(x, f, z, yaw):
    c = Vector((x, f, z))
    vs, fs = [], []
    nu, nv = 12, 10
    for i in range(nv + 1):
        t = math.pi * i / nv
        for j in range(nu):
            a = 2 * math.pi * j / nu
            e = lambda v, p: math.copysign(abs(v) ** p, v)
            u, v, w = e(math.cos(t), .6) * .27, e(math.sin(t), .7) * e(math.cos(a), .6) * .17, e(math.sin(t), .6) * e(math.sin(a), .8) * .075
            w += .012 * noise.noise(Vector((u * 9 + x * 7, v * 9 + f * 5, z)))
            cy, sy = math.cos(yaw), math.sin(yaw)
            vs.append(P(x + u * cy - v * sy, f + u * sy + v * cy, z + w))
    for i in range(nv):
        for j in range(nu):
            fs.append((i * nu + j, i * nu + (j + 1) % nu, (i + 1) * nu + (j + 1) % nu, (i + 1) * nu + j))
    o = mesh('bag', vs, fs)
    active(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.002); bpy.ops.object.mode_set(mode='OBJECT')
    finish(o, liner, 0, 1, B, 60)
for q in ((-.28, -2.2, .84, .1), (.30, -2.22, .84, -.12), (-.30, -1.92, .84, -.08), (.28, -1.9, .84, .15), (.0, -2.08, .97, .3)):
    bag(*q)
cyl(.017, (-.45, -.60, .80), (.42, -1.55, .82), wood, B, 10, 0)
plate([(.36, -1.50, .80), (.52, -1.62, .80), (.66, -1.86, .80), (.46, -1.74, .80)], .01, steel, B, .004)
tyre((-.25, -.95, .87), .36, .22, B, rubber, cream, 1, 0, None)
sp = [o for o in bpy.context.scene.objects if o.get('part') == B][-2:]
for o in sp:
    o.data.transform(Matrix.Translation(P(-.25, -.95, .885)) @ Matrix.Rotation(math.radians(90), 4, 'Y') @ Matrix.Translation(-P(-.25, -.95, .87)))

# ---------------------------------------------------------------- interior
box((1.72, 1.48, .04), (0, .38, .60), rubber, B, bevel=.01)
box((.36, 1.1, .16), (0, .55, .66), rubber, B, bevel=.05)
prism([(.92, .70), (1.10, .70), (1.12, 1.18), (1.02, 1.265), (.90, 1.255), (.86, 1.20), (.90, 1.02)], -.88, .88, vinyl, B, .03, 3)
plate([(.20, .908, 1.265), (.60, .908, 1.265), (.60, .985, 1.44), (.20, .985, 1.44)], .03, gauge, B, .012)
prism([(.90, 1.42), (1.05, 1.36), (1.05, 1.40), (.88, 1.465)], .18, .62, vinyl, B, .012)
for n, x in (('needle_rpm', .50), ('needle_temp', .40), ('needle_fuel', .30)):
    c = (x, .932, 1.355)
    d = (0, -1, .43)
    lathe([(.040, 0), (.046, .008), (.050, .008), (.050, 0)], c, d, chrome, B, 24)
    lathe([(0, .002), (.041, .002)], c, d, dash, B, 20)
    up = Vector((0, .43, 1)).normalized()
    for k in range(9):
        a = math.radians(-120 + 30 * k)
        ce, si = math.sin(a), math.cos(a)
        q = lambda r, t: (x + ce * r + si * t, .9275 + up.y * (si * r - ce * t), 1.357 + up.z * (si * r - ce * t))
        plate([q(.027, -.0012), q(.027, .0012), q(.037, .0012), q(.037, -.0012)], .001, gauge, B, 0)
    q = lambda r, t: (x + t, .924 + up.y * r, 1.3585 + up.z * r)
    plate([q(-.008, -.002), q(-.008, .002), q(.034, .0008), q(.034, -.0008)], .0015, tail, n, 0)
# column and wheel
cyl(.032, (.40, 1.0, 1.26), (.40, .80, 1.38), plastic, B, 16)
S = 'steer_wheel'
ax = Vector((0, -.86, .51)).normalized()
e1, e2 = Vector((1, 0, 0)), ax.cross(Vector((1, 0, 0)))
wc = Vector((.40, .77, 1.40))
rim = lambda r, a: tuple(wc + (e1 * math.cos(a) + e2 * math.sin(a)) * r)
tube([rim(.195, 2 * math.pi * k / 28) for k in range(28)], .013, plastic, S, 10, 0, cyclic=True)
for a in (.15, math.pi - .15, math.pi * 1.5):
    tube([rim(.03, a), rim(.19, a)], .010, plastic, S, 8, 0)
lathe([(0, .02), (.04, .018), (.055, 0), (.05, -.03)], tuple(wc), tuple(ax), vinyl, S, 20)
# radio, heater, plow controller, shifter, mirror, visors
box((.22, .03, .07), (0, .885, 1.12), gauge, B, bevel=.006)
box((.09, .006, .02), (-.02, .868, 1.13), dash, B, bevel=0)
for x in (-.09, .09):
    cyl(.012, (x, .872, 1.105), (x, .852, 1.105), chrome, B, 12, .002)
box((.24, .02, .06), (0, .888, 1.215), plastic, B, bevel=.005)
for x in (-.68, -.34, .72):
    for k in range(4):
        box((.12, .010, .007), (x, .868, 1.19 + k * .017), plastic, B, bevel=0)
box((.10, .06, .09), (.10, .80, .98), yellow, B, bevel=.012)
tube([(.10, .79, 1.02), (.10, .775, 1.09)], .006, steel, B, 8, 0)
lathe([(0, -.012), (.012, -.008), (.014, .004), (0, .014)], (.10, .772, 1.095), (0, 0, 1), rubber, B, 12)
tube([(0, .52, .72), (0, .55, .95), (.03, .50, 1.08)], .009, steel, B, 8, .05)
lathe([(0, -.02), (.018, -.012), (.02, .005), (0, .022)], (.032, .495, 1.095), (0, -.1, 1), plastic, B, 14)
lathe([(.06, 0), (.045, .03), (.015, .07)], (0, .52, .72), (0, 0, 1), rubber, B, 16)
box((.22, .02, .06), (0, .70, 1.70), plastic, B, bevel=.01)
for s in (-1, 1):
    box((.50, .17, .018), (s * .38, .62, 1.795), liner, B, rot=(-8, 0, 0), bevel=.008)
    panel(.08, 1.08, .62, 1.21, lambda f, z: .885, liner, B, .03, 4, 4, s, bevel=.01)
    box((.05, .36, .05), (s * .835, .42, 1.06), vinyl, B, bevel=.018)
    cyl(.012, (s * .85, .55, .90), (s * .80, .62, .90), chrome, B, 10)
for x in (.30, .50):
    box((.07, .02, .05), (x, .93, .74), rubber, B, rot=(25, 0, 0), bevel=.006)


def bench(z, f, sz, rot, h, pad):
    vs, fs = [], []
    nu, nv = 25, 9
    Rm = Euler((math.radians(rot), 0, 0)).to_matrix()
    for face in (1, -1):
        for i in range(nu):
            for j in range(nv):
                u, v = i / (nu - 1) * 2 - 1, j / (nv - 1) * 2 - 1
                e = max(0, (1 - abs(u) ** 9) * (1 - abs(v) ** 5)) ** .35
                rib = .09 * abs(math.cos(u * math.pi * 6)) if face > 0 and abs(v) < .72 else 0
                vs.append(Rm @ Vector((u * .80, v * sz / 2, face * h / 2 * e * (1 + rib))) + P(0, f, z))
    o = nu * nv
    for i in range(nu - 1):
        for j in range(nv - 1):
            a = i * nv + j
            fs += [(a, a + 1, a + nv + 1, a + nv), (o + a, o + a + nv, o + a + nv + 1, o + a + 1)]
    finish(mesh('bench', vs, fs), pad, 0, 1, B, 80)


bench(.96, .30, .50, -5, .17, fabric)
bench(1.25, -.08, .62, -103, .14, fabric)
box((1.5, .44, .22), (0, .28, .76), frame, B)
lathe([(0, 0), (.032, 0), (.037, .09), (.039, .09), (.039, .10), (0, .10)], (-.02, .90, 1.268), (0, 0, 1), cream, B, 18)

# ---------------------------------------------------------------- plow
A = 'plow_arm'
for s in (-1, 1):
    prism([(1.98, .46), (2.10, .44), (2.50, .37), (2.54, .46), (2.10, .56), (1.98, .58)], s * .30, s * .37, frame, A, .01)
prism([(2.40, .35), (2.52, .35), (2.52, .45), (2.40, .45)], -.42, .42, frame, A, .012)
prism([(2.45, .36), (2.84, .36), (2.87, .41), (2.84, .46), (2.45, .46)], -.075, .075, frame, A, .012)
PF = 2.98
pl = 'plow'
HWp, H = 1.18, .74
prof = []
for i in range(11):
    t = i / 10
    a = math.radians(-42 + 104 * t)
    prof.append((PF + .30 - .36 * math.cos(a), .045 + (H - .045) * t))
back = [(f - .016, z) for f, z in reversed(prof)]


def wide(f, z, x):
    # classic plow: taller at the ends
    return z + .07 * max(0, (abs(x) - .5) / .68) ** 2 * (z / H)


o = mesh('mb', [P(x, f, wide(f, z, x)) for x in [-HWp + 2 * HWp * k / 24 for k in range(25)] for f, z in prof + back], [])
rows = [[(x, f, wide(f, z, x)) for f, z in prof + back] for x in [-HWp + 2 * HWp * k / 24 for k in range(25)]]
bpy.data.objects.remove(o)
loft(rows, yellow, pl, .004, 40, closed=True)
prism([(PF + .015, .0), (PF + .035, .0), (PF + .03, .15), (PF + .01, .15)], -HWp, HWp, steel, pl, .003, 1)
bolts([(x * .22, PF + .032, .10) for x in range(-5, 6)], (0, 1, 0), .014, steel, pl)
prism([(prof[-1][0] - .01, H - .02), (prof[-1][0] + .13, H - .10), (prof[-1][0] + .135, H - .085), (prof[-1][0], H + .005)], -HWp * .97, HWp * .97, rubber, pl, .003, 1)
for x in (-1.05, -.7, -.35, 0, .35, .7, 1.05):
    prism([(f - .012, wide(f, z, x)) for f, z in prof[1:10]] + [(PF - .05, .66), (PF - .12, .36), (PF - .07, .10)], x - .012, x + .012, yellow, pl, .003, 1)
for z, f in ((.17, -.05), (.52, -.09)):
    box((2.3, .06, .07), (0, PF + f, z), yellow, pl, bevel=.008)
box((.5, .10, .16), (0, PF - .135, .36), frame, pl, bevel=.012)
lathe([(0, 0), (.09, 0), (.09, .08), (0, .08)], (0, PF - .20, .42), (0, 0, 1), steel, pl, 20)
for s in (-1, 1):
    tube([(s * 1.14, PF - .02, .72), (s * 1.16, PF - .02, 1.30)], .008, plastic, pl, 6, 0)
    lathe([(0, 0), (.03, .005), (.03, .06), (0, .065)], (s * 1.16, PF - .02, 1.27), (0, 0, 1), tail, pl, 12)
    lathe([(0, 0), (.07, 0), (.075, .015), (.03, .03), (.02, .12), (0, .12)], (s * .62, PF - .16, .02), (0, 0, 1), steel, pl, 18)
    hyd(PARTS, 'hyd0' if s > 0 else 'hyd1', (s * .34, 2.18, .47), (s * .66, PF - .125, .40), .028, frame, chrome, A, pl)
    for d in (.0, .06):
        ram((s * .52, PF - .10, .54 + d), (s * .40, PF - .30, .40), .012, steel, steel, pl)
# lift frame bolted ahead of the grille
F = 2.62
for s in (-1, 1):
    prism([(F - .16, .40), (F - .04, .40), (F - .02, 1.02), (F - .07, 1.02)], s * .36, s * .42, yellow, B, .008)
box((.9, .05, .07), (0, F - .05, 1.02), yellow, B, bevel=.01)
box((.9, .05, .07), (0, F - .10, .50), yellow, B, bevel=.01)
PARTS['lever'] = ((0, F - .04, .96), B)
PARTS['chain'] = ((0, F + .24, .92), 'lever')
prism([(F - .04, 1.02), (F + .26, .96), (F + .26, .92), (F - .04, .90)], -.05, .05, yellow, 'lever', .01)
hyd(PARTS, 'hyd2', (0, F - .04, .56), (0, F + .14, .92), .035, frame, chrome, B, 'lever')
for k in range(9):
    z = .905 - k * .048
    tube([(-.012 if k % 2 else 0, F + .24 - (0 if k % 2 else .012), z), (.012 if k % 2 else 0, F + .24 + (0 if k % 2 else .012), z), (.012 if k % 2 else 0, F + .24 + (0 if k % 2 else .012), z - .06), (-.012 if k % 2 else 0, F + .24 - (0 if k % 2 else .012), z - .06)], .005, steel, 'chain', 5, .008, 2, True)
for s in (-1, 1):
    lamp((s * .40, F, 1.20), (0, 1, -.05), .075, lens, ring=plastic, depth=.09)
    cyl(.012, (s * .40, F - .05, 1.05), (s * .40, F - .05, 1.14), frame, B, 8, 0)
hose((.1, F - .05, .70), (.42, PF - .25, .46), .06, .010, rubber, B)
hose((-.1, F - .05, .70), (-.42, PF - .25, .46), .06, .010, rubber, B)

# rear wheels reuse the front meshes
made = assemble(PARTS)
for a, b in (('wheel_FL', 'wheel_RL'), ('wheel_FR', 'wheel_RR')):
    o = link(bpy.data.objects.new(b + '_m', made[a].data)); o.parent = made[b]
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, 'total', tris())

a = args()
if 'review' in a:
    d = a[a.index('review') + 1]
    studio('night' in a)
    views = {'front34': ((4.2, 6.6, 1.9), (0, .5, .85), 45), 'rear34': ((-4.4, -6.4, 2.3), (0, -.4, .8), 45), 'side': ((9.5, 0, 1.4), (0, 0, .95), 50),
             'cab': ((.40, .26, 1.66), (.34, 2.6, 1.22), 18), 'plow': ((2.6, 5.2, 1.3), (.1, 2.7, .7), 45), 'top': ((3, -4.2, 4.2), (0, -1.2, .8), 40)}
    for v in [v for v in views if v in a] or list(views):
        shot(f'{d}/truck_{v}.jpg', *views[v][:2], lens=views[v][2])
elif 'bake' in a:
    size = int(a[a.index('size') + 1]) if 'size' in a else 2048
    bake('truck', [o for o in bpy.context.scene.objects if o.type == 'MESH'], size)
    export('truck')
