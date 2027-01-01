"""The old snowcat: a worn 1980s narrow groomer. Original design.

blender -b --factory-startup --python snowcat.py -- [review DIR] [bake] [size N]
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

reset()
paint = surface('paint', '#ad3f1c', 0.46, 0, wear=1.0, rust=0.62, grime=0.9, fade=0.5, low=0.4)
bladep = surface('bladep', '#ad3f1c', 0.44, 0, wear=1.0, rust=0.6, grime=0.8, fade=0.4, scrape=0.62)
cream = surface('cream', '#d8ccb0', 0.45, 0, wear=0.9, rust=0.62, grime=0.95, fade=0.2, low=0.3)
frame = surface('frame', '#23262a', 0.55, 0.1, wear=0.7, rust=0.5, grime=0.6, low=0.35)
steel = surface('steel', '#83868a', 0.42, 0.9, wear=0.3, rust=0.42, grime=0.7, under='#b8bbbd', under_metal=1)
worn = surface('worn', '#a9adb0', 0.3, 1.0, wear=0.3, rust=0.12, grime=0.4, under='#d0d2d4', under_metal=1)
chrome = surface('chrome', '#d6d8da', 0.12, 1.0, grime=0.2)
rubber = surface('rubber', '#1b1b1d', 0.82, 0, grime=0.5, bump=0.25, bump_scale=130, low=0.35)
plastic = surface('plastic', '#1d1f22', 0.6, 0, grime=0.4, bump=0.12, bump_scale=300)
vinyl = surface('vinyl', '#3a3431', 0.62, 0, grime=0.5, bump=0.2, bump_scale=220, wear=0.0)
fabric = surface('fabric', '#5b4636', 0.92, 0, grime=0.5, bump=0.5, bump_scale=420)
liner = surface('liner', '#8d8778', 0.9, 0, grime=0.4, bump=0.3, bump_scale=300)
yellow = surface('yellow', '#c99a1e', 0.5, 0, wear=0.8, rust=0.3, grime=0.6)
white = surface('white', '#e6e2d6', 0.5, 0, wear=0.5, grime=0.3)
gauge = surface('gauge', '#0f1012', 0.4, 0, grime=0.0)
glass = simple('glass', '#a8bcc0', 0.04, 0, alpha=0.18)
lens = simple('lens_head', '#fff1d6', 0.15, emit=0.6)
wlens = simple('lens_work', '#fff1d6', 0.15, emit=0.6)
tail = simple('lens_tail', '#c01810', 0.25, emit=0.3)
amber = simple('lens_beacon', '#f08a10', 0.2, emit=0.3)
dash = simple('lens_dash', '#ffb35a', 0.4, emit=0.4)

PARTS = {
    'body': ((0, 0, 0), None),
    'blade_arm': ((0, 1.75, 0.62), 'body'),
    'blade': ((0, 2.95, 0.55), 'blade_arm'),
    'tiller_arm': ((0, -2.05, 0.72), 'body'),
    'tiller': ((0, -3.05, 0.5), 'tiller_arm'),
    'rotor': ((0, -3.42, 0.24), 'tiller'),
    'flap': ((0, -3.78, 0.42), 'tiller'),
    'wiper_L': ((-0.42, 1.955, 1.70), 'body'),
    'wiper_R': ((0.42, 1.955, 1.70), 'body'),
    'stick_L': ((-0.16, 1.28, 1.45), 'body'),
    'stick_R': ((0.16, 1.28, 1.45), 'body'),
    'joystick': ((0.42, 0.72, 1.62), 'body'),
    'needle_rpm': ((-0.20, 1.518, 1.735), 'body'),
    'needle_temp': ((0.0, 1.518, 1.735), 'body'),
    'needle_fuel': ((0.20, 1.518, 1.735), 'body'),
    'cam_cab': ((0.0, 0.62, 2.18), 'body'),
    'cam_blade': ((0.0, 2.1, 2.55), 'body'),
    'cam_tiller': ((0.0, -1.0, 2.85), 'body'),
    'light_head': ((0.0, 2.06, 1.42), 'body'),
    'light_work': ((0.0, 1.45, 2.92), 'body'),
    'light_rear': ((0.0, -0.05, 2.92), 'body'),
}

# ---------------------------------------------------------------- running gear
TX = 1.36       # track centre
TW = 1.25       # track width
WHEELS = [(-1.42, .41, .35), (-0.72, .41, .35), (-0.02, .41, .35), (0.68, .41, .35), (1.36, .43, .35)]
IDLER = (2.02, .63, .32)
SPROCKET = (-2.10, .66, .33)


def wheel(part, x, f, z, r):
    """Rubber-tyred road wheel with a dished steel rim. One mesh per side, both halves of the bogie."""
    for dx in (-0.26, 0.26):
        lathe([(r * .62, -.085), (r * .9, -.09), (r * .985, -.07), (r, -.03), (r, .03), (r * .985, .07), (r * .9, .09), (r * .62, .085)], (x + dx, f, z), (1, 0, 0), rubber, part, 26)
        lathe([(0, .02), (r * .2, .02), (r * .24, -.03), (r * .45, -.035), (r * .56, .03), (r * .64, .035), (r * .64, .07), (r * .60, .075), (r * .60, .05), (r * .5, .045),
               (r * .42, -.015), (r * .26, -.01), (r * .22, .06), (0, .065)], (x + dx, f, z), (1 if dx > 0 else -1, 0, 0), cream, part, 18)
        s = 1 if dx > 0 else -1
        for i in range(5):
            a = i * 2 * math.pi / 5
            cyl(.014, (x + dx + s * -.02, f + math.cos(a) * r * .34, z + math.sin(a) * r * .34), (x + dx + s * .012, f + math.cos(a) * r * .34, z + math.sin(a) * r * .34), steel, part, 6, 0, 1)
    cyl(.05, (x - .3, f, z), (x + .3, f, z), steel, part, 14)


def sprocket(part, x, f, z, r):
    for dx in (-0.2, 0.2):
        n = 11
        prof = []
        for i in range(n):
            a = 2 * math.pi * i / n
            for da, rr in ((-.42, .80), (-.2, .84), (-.12, 1.0), (.12, 1.0), (.2, .84), (.42, .80)):
                an = a + da * math.pi / n
                prof.append((f + math.cos(an) * r * rr, z + math.sin(an) * r * rr))
        prism(prof, x + dx - .035, x + dx + .035, plastic, part, .006, 1)
        lathe([(0, .0), (r * .3, .0), (r * .36, .05), (r * .7, .05), (r * .7, .075), (r * .3, .08), (r * .24, .12), (0, .13)], (x + dx, f, z), (1 if dx > 0 else -1, 0, 0), frame, part, 24)
    cyl(.12, (x - .24, f, z), (x + .24, f, z), frame, part, 20)


for side, sx in (('L', -1), ('R', 1)):
    for i, (f, z, r) in enumerate(WHEELS):
        n = f'wheel_{side}{i}'
        PARTS[n] = ((sx * TX, f, z), 'body')
        if side == 'L' and i == 0:
            wheel(n, sx * TX, f, z, r)
    n = f'idler_{side}'
    PARTS[n] = ((sx * TX, IDLER[0], IDLER[1]), 'body')
    if side == 'L':
        wheel(n, sx * TX, *IDLER)
    n = f'sprocket_{side}'
    PARTS[n] = ((sx * TX, SPROCKET[0], SPROCKET[1]), 'body')
    if side == 'L':
        sprocket(n, sx * TX, *SPROCKET)
    # suspension arms and axle boxes
    for f, z, r in WHEELS:
        prism([(f - .06, z - .06), (f + .06, z - .06), (f + .34, .74), (f + .22, .80)], sx * .66, sx * .74, frame, 'body', .012)
        cyl(.075, (sx * .72, f, z), (sx * 1.08, f, z), steel, 'body', 16)
    cyl(.09, (sx * .6, *SPROCKET[:2]), (sx * 1.15, *SPROCKET[:2]), frame, 'body', 18)
    lathe([(0, 0), (.24, 0), (.26, .05), (.26, .16), (.2, .2), (.0, .2)], (sx * .66, *SPROCKET[:2]), (sx, 0, 0), frame, 'body', 24)
    cyl(.07, (sx * .6, *IDLER[:2]), (sx * 1.08, *IDLER[:2]), steel, 'body', 16)
    ram((sx * .7, 1.2, .8), (sx * .7, 1.93, .74), .045, frame, chrome, 'body')

# one track link: aluminium crossbar with a steel ice edge over four rubber belts, repeated by the game
LP = .185
PARTS['link'] = ((0, 0, 0), None)
bar = [(-.045, 0), (.045, 0), (.038, .022), (.014, .034), (.010, .082), (-.010, .082), (-.014, .034), (-.038, .022)]


def linkbox(x0, x1, prof, mat, bevel=.004):
    # local track space: f along travel, z outward from the belt
    prism([(f, z) for f, z in prof], x0, x1, mat, 'link', bevel, 1)


linkbox(-TW / 2, TW / 2, [(f, z + .012) for f, z in bar], worn, 0)
for bx in (-.52, -.18, .18, .52):
    linkbox(bx - .085, bx + .085, [(-LP / 2 - .002, -.012), (LP / 2 + .002, -.012), (LP / 2 + .002, .012), (-LP / 2 - .002, .012)], rubber, 0)
for gx in (-.37, .37):
    # guide horns that keep the wheels centred
    tube([(gx - .06, 0, -.01), (gx - .045, 0, -.10), (gx + .045, 0, -.10), (gx + .06, 0, -.01)], .011, steel, 'link', 4, 0, 1)

# ---------------------------------------------------------------- chassis
prism([(-2.25, .62), (-1.9, .46), (1.55, .46), (2.02, .66), (2.02, 1.02), (-2.25, 1.02)], -.64, .64, frame, 'body', .025)
for sx in (-1, 1):
    prism([(-2.3, .84), (2.12, .84), (2.12, .98), (-2.3, .98)], sx * .60, sx * .70, paint, 'body', .015)
    bolts([(sx * .70, f, .91) for f in (-2.1, -1.5, -.9, -.3, .3, .9, 1.5, 1.98)], (sx, 0, 0), .018, steel, 'body')
box((1.5, .10, .30), (0, 2.12, .86), paint, 'body', bevel=.025)
for x in (-.55, .55):
    tube([(x - .06, 2.17, .80), (x - .06, 2.30, .80), (x + .06, 2.30, .80), (x + .06, 2.17, .80)], .018, yellow, 'body', 8, .05)
box((1.3, .16, .34), (0, -2.32, .82), frame, 'body', bevel=.02)

# fenders over the tracks, with raised grip strips and folded lips
for sx in (-1, 1):
    pts = [(2.36, .92), (2.30, 1.06), (2.02, 1.17), (-2.05, 1.17), (-2.42, 1.10), (-2.55, .92), (-2.52, .91), (-2.40, 1.075), (-2.04, 1.14), (2.01, 1.14), (2.27, 1.035), (2.33, .91)]
    prism(pts, sx * .70, sx * 2.0, paint, 'body', .006, 1)
    prism([(1.95, 1.11), (1.95, 1.18), (-2.0, 1.18), (-2.0, 1.11)], sx * 1.985, sx * 2.015, paint, 'body', .008)
    for f in [i * .085 for i in range(-22, 23)]:
        if -1.95 < f < 1.9:
            box((.86, .022, .012), (sx * 1.52, f, 1.176), steel, 'body', bevel=.004, seg=1)
    # mud flaps
    plate([(sx * .78, -2.53, .93), (sx * 1.96, -2.53, .93), (sx * 1.94, -2.60, .58), (sx * .80, -2.60, .58)], .014, rubber, 'body')
    # access step by the door
    tube([(sx * 2.0, .95, 1.10), (sx * 2.1, .95, .80), (sx * 2.1, .50, .80), (sx * 2.0, .50, 1.10)], .016, frame, 'body', 8, .05)
    box((.10, .44, .02), (sx * 2.08, .725, .80), steel, 'body', bevel=.005)

# ---------------------------------------------------------------- cab
Z0, ZB, ZT = 1.10, 1.66, 2.66


def hw(z):
    return 1.04 - max(0, z - ZB) * .085


F_REAR = .02
# floor and lower shell
box((2.0, 1.9, .05), (0, .98, 1.12), frame, 'body', bevel=.01)
box((1.88, 1.75, .012), (0, .95, 1.152), rubber, 'body', bevel=.004)
nose = [(1.72, 1.06), (2.0, 1.12), (2.08, 1.22), (2.06, 1.52), (1.985, 1.64), (1.94, 1.66), (1.90, 1.64), (1.98, 1.50), (1.99, 1.25), (1.93, 1.17), (1.72, 1.12)]
prism(nose, -1.04, 1.04, paint, 'body', .012)
prism([(2.052, 1.555), (2.078, 1.395), (2.090, 1.39), (2.066, 1.565)], -1.0, 1.0, cream, 'body', .003, 1)
for sx in (-1, 1):
    # cheek panel between nose and door
    prism([(1.62, 1.12), (1.98, 1.14), (2.05, 1.24), (2.03, 1.5), (1.93, 1.655), (1.62, 1.655)], sx * 1.01, sx * 1.045, paint, 'body', .010)
    # door skin with a gap all round
    prism([(.80, 1.145), (1.605, 1.145), (1.605, 1.65), (.80, 1.65)], sx * 1.02, sx * 1.06, paint, 'body', .014)
    prism([(.80, 1.395), (1.605, 1.395), (1.605, 1.555), (.80, 1.555)], sx * 1.058, sx * 1.064, cream, 'body', .002, 1)
    prism([(F_REAR, 1.12), (.785, 1.12), (.785, 1.655), (F_REAR, 1.655)], sx * 1.01, sx * 1.045, paint, 'body', .010)
    prism([(F_REAR, 1.395), (.785, 1.395), (.785, 1.555), (F_REAR, 1.555)], sx * 1.044, sx * 1.050, cream, 'body', .002, 1)
    box((.03, .13, .035), (sx * 1.078, .93, 1.60), plastic, 'body', bevel=.01)
    for z in (1.22, 1.56):
        cyl(.018, (sx * 1.065, 1.615, z - .05), (sx * 1.065, 1.615, z + .05), frame, 'body', 10)
    # inner door trim
    prism([(.80, 1.18), (1.60, 1.18), (1.60, 1.62), (.80, 1.62)], sx * .985, sx * 1.018, liner, 'body', .015)
    box((.05, .45, .06), (sx * .955, 1.15, 1.52), vinyl, 'body', bevel=.02)
prism([(-.02, 1.10), (.03, 1.10), (.03, 1.80), (-.02, 1.80)], -1.03, 1.03, paint, 'body', .010)


def pillar(p0, p1, w, d, mat=paint):
    """Rectangular post between two (x, f, z) points, w across, d deep."""
    x0, f0, z0 = p0
    x1, f1, z1 = p1
    c0 = [(x0 - w / 2, f0 - d / 2), (x0 + w / 2, f0 - d / 2), (x0 + w / 2, f0 + d / 2), (x0 - w / 2, f0 + d / 2)]
    c1 = [(x1 - w / 2, f1 - d / 2), (x1 + w / 2, f1 - d / 2), (x1 + w / 2, f1 + d / 2), (x1 - w / 2, f1 + d / 2)]
    vs = [P(a, b, z0) for a, b in c0] + [P(a, b, z1) for a, b in c1]
    fs = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)]
    finish(mesh('pillar', vs, fs), mat, .014, 2, 'body')


AF, AT = 1.93, 1.52
for sx in (-1, 1):
    pillar((sx * (hw(ZB) - .035), AF, ZB - .03), (sx * (hw(ZT) - .035), AT, ZT + .02), .075, .085)
    pillar((sx * (hw(ZB) - .03), .79, ZB - .03), (sx * (hw(ZT) - .03), .79, ZT + .02), .06, .07)
    pillar((sx * (hw(ZB) - .04), .05, ZB - .03), (sx * (hw(ZT) - .04), .05, ZT + .02), .08, .09)
pillar((0, AF, ZB - .03), (0, AT, ZT + .02), .028, .05)
# headers
for sx in (-1, 1):
    prism([(.02, ZT - .07), (AT + .05, ZT - .07), (AT + .02, ZT + .03), (.02, ZT + .03)], sx * (hw(ZT) - .07), sx * (hw(ZT) + .005), paint, 'body', .012)
box((1.9, .08, .09), (0, AT + .01, ZT - .02), paint, 'body')
box((1.9, .08, .09), (0, .05, ZT - .02), paint, 'body')

# glazing with rubber gaskets
def pane(c, part='body', gasket=.016):
    plate(c, .008, glass, part, 0)
    n = len(c)
    tube(c, gasket, rubber, part, 6, .03, 3, cyclic=True)


def gz(f):
    return f


for sx in (-1, 1):
    def fx(z):
        return AF + .02 - (z - ZB) * (AF - AT) / (ZT - ZB)
    z0, z1 = ZB + .015, ZT - .065
    pane([(sx * .035, fx(z0), z0), (sx * (hw(z0) - .08), fx(z0), z0), (sx * (hw(z1) - .08), fx(z1), z1), (sx * .035, fx(z1), z1)])
    a0, a1 = fx(z0) - .075, fx(z1) - .075
    pane([(sx * (hw(z0) - .01), .84, z0), (sx * (hw(z0) - .01), a0, z0), (sx * (hw(z1) - .01), a1, z1), (sx * (hw(z1) - .01), .84, z1)])
    pane([(sx * (hw(z0) - .01), .11, z0), (sx * (hw(z0) - .01), .745, z0), (sx * (hw(z1) - .01), .745, z1), (sx * (hw(z1) - .01), .11, z1)])
pane([(-.9, .03, 1.86), (.9, .03, 1.86), (.86, .03, ZT - .07), (-.86, .03, ZT - .07)])

# roof: crowned slab with a rain lip
roof = [(-.12, ZT + .03), (-.12, ZT + .09), (.1, ZT + .145), (1.3, ZT + .15), (1.62, ZT + .11), (1.78, ZT + .055), (1.77, ZT + .03), (1.6, ZT + .03)]
prism(roof, -1.03, 1.03, cream, 'body', .035, 3)
for x in (-.62, -.31, 0, .31, .62):
    prism([(.12, ZT + .14), (1.25, ZT + .145), (1.22, ZT + .165), (.15, ZT + .16)], x - .045, x + .045, cream, 'body', .010)
box((1.78, 1.45, .02), (0, .78, ZT - .06), liner, 'body', bevel=.006)

# light bar
tube([(-.86, 1.42, ZT + .10), (-.86, 1.46, ZT + .23), (.86, 1.46, ZT + .23), (.86, 1.42, ZT + .10)], .020, frame, 'body', 10, .06)


def lamp(c, d, r, mat, part='body', depth=.12):
    """Round lamp: bucket, bezel, lens. d is the (x, f, z) direction it points."""
    lathe([(0, -depth), (r * .55, -depth), (r * .92, -depth * .45), (r * 1.02, -.012), (r * 1.08, -.012), (r * 1.08, .012), (r * .96, .014), (r * .93, .0), (r * .93, -.004)], c, d, plastic, part, 24)
    lathe([(0, .012), (r * .5, .008), (r * .94, -.004)], c, d, mat, part, 24)


for x in (-.70, -.40, .40, .70):
    lamp((x, 1.55, ZT + .24), (0, 1, -.22), .085, wlens)
    box((.03, .05, .09), (x, 1.46, ZT + .20), frame, 'body', bevel=.006)
for x in (-.78, .78):
    lamp((x, -.10, ZT + .20), (0, -1, -.42), .080, wlens)
    box((.03, .08, .10), (x, -.02, ZT + .15), frame, 'body', bevel=.006)
lathe([(0, 0), (.075, 0), (.08, .03), (.07, .035)], (0, .42, ZT + .15), (0, 0, 1), frame, 'body', 20)
lathe([(.066, .03), (.066, .11), (.05, .14), (0, .15)], (0, .42, ZT + .15), (0, 0, 1), amber, 'body', 20)
PARTS['whip'] = ((.722, .195, ZT + .20), 'body')
tube([(.722, .195, ZT + .18), (.732, .17, ZT + .7), (.742, .13, ZT + 1.28)], .006, plastic, 'whip', 6, 0)
lathe([(0, 0), (.012, .003), (.012, .03), (0, .034)], (.742, .13, ZT + 1.27), (0, 0, 1), tail, 'whip', 8)
lathe([(.014, 0), (.014, .09), (.007, .10)], (.722, .195, ZT + .2), (0, 0, 1), steel, 'whip', 10)
cyl(.018, (.72, .2, ZT + .12), (.722, .195, ZT + .2), plastic, 'body', 10)

# headlights in the nose, marker lamps
for sx in (-1, 1):
    for x in (.56, .80):
        lamp((sx * x, 2.082, 1.315), (0, 1, -.06), .088, lens)
    box((.12, .02, .05), (sx * .22, 2.086, 1.30), amber, 'body', bevel=.006)
    box((.10, .02, .12), (sx * 1.7, -2.555, 1.0), tail, 'body', bevel=.008)
box((.30, .02, .10), (0, 2.092, 1.47), white, 'body', bevel=.004)
text('BRUIN', .115, (0, 2.105, 1.468), (0, 1, .25), (0, 0, 1), frame, 'body', .003)
for sx in (-1, 1):
    text('BRUIN 160', .125, (sx * 1.066, 1.2, 1.475), (sx, 0, 0), (0, 0, 1), frame, 'body', .002, spacing=1.05)

# grab rails and mirrors
for sx in (-1, 1):
    tube([(sx * 1.06, 1.70, 1.25), (sx * 1.14, 1.70, 1.25), (sx * 1.10, 1.70, 2.15), (sx * 1.02, 1.70, 2.15)], .015, yellow, 'body', 8, .06)
    tube([(sx * 1.06, .73, 1.25), (sx * 1.13, .73, 1.25), (sx * 1.09, .73, 2.35), (sx * 1.0, .73, 2.35)], .015, yellow, 'body', 8, .06)
    tube([(sx * 1.0, 1.62, 2.52), (sx * 1.38, 1.74, 2.50), (sx * 1.40, 1.74, 2.02), (sx * 1.03, 1.74, 2.02)], .012, plastic, 'body', 8, .06)
    box((.22, .045, .36), (sx * 1.40, 1.765, 2.26), plastic, 'body', rot=(0, 0, sx * 10), bevel=.018)
    box((.19, .006, .32), (sx * 1.396, 1.741, 2.26), chrome, 'body', rot=(0, 0, sx * 10), bevel=.002, seg=1)

# wipers
for s, x in (('L', -.42), ('R', .42)):
    part = 'wiper_' + s
    cyl(.022, (x, 1.93, 1.70), (x, 1.985, 1.705), plastic, part, 12)
    tube([(x, 1.985, 1.705), (x + .10, 1.86, 2.02), (x + .16, 1.80, 2.18)], .008, plastic, part, 6, .02)
    plate([(x + .085, 1.905, 1.93), (x + .110, 1.905, 1.93), (x + .245, 1.715, 2.42), (x + .220, 1.715, 2.42)], .012, rubber, part, .002)

# ---------------------------------------------------------------- cab interior
prism([(1.52, 1.16), (1.95, 1.16), (1.95, 1.62), (1.80, 1.80), (1.58, 1.83), (1.50, 1.62)], -.62, .62, vinyl, 'body', .035, 3)
box((1.96, .34, .05), (0, 1.80, 1.655), vinyl, 'body', bevel=.02)
plate([(-.36, 1.530, 1.655), (.36, 1.530, 1.655), (.36, 1.548, 1.815), (-.36, 1.548, 1.815)], .02, gauge, 'body', .006)
for i, x in enumerate((-.20, 0, .20)):
    lathe([(.068, .0), (.075, .012), (.083, .012), (.083, .0)], (x, 1.523, 1.735), (0, -1, .1), chrome, 'body', 28)
    lathe([(0, .002), (.067, .002)], (x, 1.5255, 1.735), (0, -1, .1), dash, 'body', 24)
    for k in range(9):
        a = math.radians(-120 + 30 * k)
        c, s = math.sin(a), math.cos(a)
        plate([(x + c * .046 - s * .002, 1.521, 1.735 + s * .046 + c * .002), (x + c * .046 + s * .002, 1.521, 1.735 + s * .046 - c * .002),
               (x + c * .062 + s * .002, 1.521, 1.735 + s * .062 - c * .002), (x + c * .062 - s * .002, 1.521, 1.735 + s * .062 + c * .002)], .002, gauge, 'body', 0)
for n, x in (('needle_rpm', -.20), ('needle_temp', 0), ('needle_fuel', .20)):
    plate([(x - .0035, 1.516, 1.722), (x + .0035, 1.516, 1.722), (x + .0012, 1.516, 1.790), (x - .0012, 1.516, 1.790)], .003, tail, n, 0)
    cyl(.010, (x, 1.522, 1.735), (x, 1.510, 1.735), gauge, n, 12, .002)
for i in range(6):
    x = -.42 + i * .168
    box((.03, .022, .05), (x, 1.525, 1.60), plastic, 'body', bevel=.006)
    cyl(.012, (x, 1.513, 1.60), (x, 1.495, 1.612), steel if i % 2 else yellow, 'body', 10, .003)
for x in (-.5, .5):
    for k in range(4):
        box((.13, .012, .008), (x, 1.548 + k * .004, 1.70 + k * .022), plastic, 'body', bevel=.002, seg=1)
# steering levers
for n, x in (('stick_L', -.16), ('stick_R', .16)):
    tube([(x, 1.28, 1.17), (x, 1.30, 1.45), (x * 1.15, 1.22, 1.72)], .012, steel, n, 8, .05)
    lathe([(0, -.07), (.017, -.065), (.021, -.03), (.019, .03), (.022, .06), (0, .07)], (x * 1.17, 1.208, 1.765), (x * .1, -.25, 1), rubber, n, 14)
    lathe([(.05, 0), (.035, .03), (.018, .055)], (x, 1.28, 1.16), (0, 0, 1), rubber, 'body', 16)
for x in (-.10, .10):
    plate([(x - .04, 1.52, 1.20), (x + .04, 1.52, 1.20), (x + .04, 1.44, 1.32), (x - .04, 1.44, 1.32)], .012, steel, 'body', .004)


def seat(x):
    """Bucket seat: soft cushions from subdivided boxes on a sprung base."""
    lathe([(.17, 0), (.17, .02), (.10, .05), (.10, .12), (.15, .16)], (x, .60, 1.155), (0, 0, 1), frame, 'body', 20)

    def cushion(size, at, rot, mat, pinch=.12):
        sx, sf, sz = size
        R = Euler([math.radians(a) for a in rot]).to_matrix()
        vs, fs = [], []
        nu, nv = 9, 9
        for face in (1, -1):
            for i in range(nu):
                for j in range(nv):
                    u, v = i / (nu - 1) * 2 - 1, j / (nv - 1) * 2 - 1
                    e = (1 - abs(u) ** 5) * (1 - abs(v) ** 5)
                    bol = .30 * (abs(u) ** 3) * (1 - abs(u) ** 9)
                    seam = -.10 * math.exp(-((abs(u) - .55) / .06) ** 2) if face > 0 else 0
                    h = face * sz / 2 * (max(e, 0) ** .35) * (1 + (bol + seam if face > 0 else 0))
                    k = 1 - .05 * (abs(u * v) ** 3)
                    vs.append(R @ Vector((u * sx / 2 * k, v * sf / 2 * k, h)) + P(*at))
        o = nu * nv
        for i in range(nu - 1):
            for j in range(nv - 1):
                a = i * nv + j
                fs.append((a, a + 1, a + nv + 1, a + nv))
                fs.append((o + a, o + a + nv, o + a + nv + 1, o + a + 1))
        ring = [i * nv for i in range(nu)] + [(nu - 1) * nv + j for j in range(1, nv)] + [i * nv + nv - 1 for i in range(nu - 2, -1, -1)] + [j for j in range(nv - 2, 0, -1)]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            fs.append((a, b, o + b, o + a))
        finish(mesh('cushion', vs, fs), mat, 0, 1, 'body', 80)
    cushion((.50, .50, .15), (x, .66, 1.40), (-6, 0, 0), fabric)
    cushion((.48, .68, .13), (x, .37, 1.74), (-102, 0, 0), fabric)
    cushion((.27, .17, .10), (x, .29, 2.16), (-100, 0, 0), vinyl)
    for d in (-.05, .05):
        cyl(.007, (x + d, .31, 2.02), (x + d, .295, 2.16), chrome, 'body', 8, 0)


seat(0)
box((.10, .40, .05), (.38, .62, 1.56), vinyl, 'body', bevel=.02)
box((.05, .06, .30), (.38, .50, 1.40), frame, 'body')
box((.10, .36, .05), (-.36, .60, 1.56), vinyl, 'body', bevel=.02)
box((.05, .06, .30), (-.36, .50, 1.40), frame, 'body')
lathe([(.030, 0), (.022, .02), (.012, .04)], (.42, .72, 1.585), (0, 0, 1), rubber, 'body', 14)
tube([(.42, .72, 1.60), (.42, .725, 1.68)], .009, steel, 'joystick', 8, 0)
lathe([(0, -.045), (.018, -.04), (.024, 0), (.026, .035), (.018, .05), (0, .055)], (.42, .73, 1.71), (0, .1, 1), plastic, 'joystick', 14)
cyl(.007, (.42, .748, 1.745), (.42, .753, 1.763), tail, 'joystick', 8, 0)
# radio, extinguisher and a thermos: someone works in here
box((.24, .16, .07), (.0, 1.42, ZT - .11), plastic, 'body', bevel=.01)
box((.10, .01, .025), (-.03, 1.335, ZT - .105), dash, 'body', bevel=.002)
cyl(.016, (.08, 1.34, ZT - .11), (.08, 1.32, ZT - .11), steel, 'body', 12, .003)
cyl(.055, (-.80, .24, 1.17), (-.80, .24, 1.50), tail, 'body', 18, .02)
lathe([(0, 0), (.02, 0), (.02, .06), (0, .07)], (-.80, .24, 1.50), (0, 0, 1), steel, 'body', 12)
cyl(.045, (.74, 1.12, 1.17), (.74, 1.12, 1.43), worn, 'body', 18, .01)
cyl(.040, (.74, 1.12, 1.43), (.74, 1.12, 1.50), plastic, 'body', 18, .008)

# ---------------------------------------------------------------- engine deck
prism([(-2.18, 1.04), (-.06, 1.04), (-.06, 1.66), (-.30, 1.72), (-2.02, 1.62), (-2.18, 1.50)], -.98, .98, paint, 'body', .022)
prism([(-.32, 1.725), (-1.96, 1.63), (-1.96, 1.655), (-.32, 1.752)], -.80, .80, paint, 'body', .010)
prism([(-2.0, 1.395), (-.08, 1.395), (-.08, 1.555), (-2.0, 1.515)], -.986, .986, cream, 'body', .003, 1)
for sx in (-1, 1):
    for k in range(11):
        f = -1.86 + k * .085
        box((.03, .055, .26), (sx * .985, f, 1.23), frame, 'body', rot=(0, 0, sx * 32), bevel=.004, seg=1)
    box((.02, .98, .30), (sx * .975, -1.44, 1.23), plastic, 'body', bevel=.004)
    prism([(-.80, 1.09), (-.14, 1.09), (-.14, 1.36), (-.80, 1.36)], sx * .97, sx * .995, paint, 'body', .008)
    box((.03, .10, .03), (sx * 1.005, -.47, 1.32), plastic, 'body', bevel=.008)
    # rubber hood latches
    for f in (-.6, -1.6):
        z = 1.735 + (f + .32) * .058
        box((.03, .05, .12), (sx * .84, f, z - .04), rubber, 'body', bevel=.008)
for k in range(13):
    box((1.5, .02, .022), (0, -2.195, 1.10 + k * .029), plastic, 'body', rot=(28, 0, 0), bevel=.003, seg=1)
box((1.6, .02, .43), (0, -2.176, 1.28), frame, 'body', bevel=.004)
# exhaust with a pierced heat shield and flap cap
cyl(.055, (.74, -.42, 1.66), (.74, -.42, 2.45), steel, 'body', 18)
lathe([(.085, 0), (.085, .52)], (.74, -.42, 1.80), (0, 0, 1), worn, 'body', 20)
for k in range(5):
    for j in range(8):
        a = j * math.pi / 4 + (k % 2) * .39
        box((.012, .012, .055), (.74 + math.cos(a) * .086, -.42 + math.sin(a) * .086, 1.86 + k * .10), gauge, 'body', bevel=0)
tube([(.74, -.42, 2.44), (.74, -.42, 2.56), (.74, -.60, 2.68)], .055, steel, 'body', 14, .12, 5)
lathe([(.0, 0), (.062, 0), (.062, .008), (0, .010)], (.74, -.625, 2.70), (0, -.55, .8), worn, 'body', 16)
# air cleaner, fuel cap, tool box, deck rails, jerry can, shovel
lathe([(0, 0), (.12, 0), (.13, .03), (.13, .22), (.10, .26), (.05, .28), (.05, .34), (.11, .36), (.10, .42), (0, .44)], (-.70, -.40, 1.72), (0, 0, 1), frame, 'body', 24)
cyl(.05, (.45, -1.75, 1.63), (.45, -1.75, 1.70), steel, 'body', 16)
box((.70, .38, .24), (-.30, -1.66, 1.77), yellow, 'body', bevel=.015)
box((.72, .40, .04), (-.30, -1.66, 1.90), yellow, 'body', bevel=.012)
box((.06, .015, .05), (-.30, -1.865, 1.86), steel, 'body', bevel=.004)
box((.18, .34, .40), (.76, -1.05, 1.89), tail and paint, 'body', bevel=.035)
tube([(.76, -.92, 2.09), (.76, -.94, 2.14), (.76, -1.14, 2.14), (.76, -1.16, 2.09)], .012, paint, 'body', 8, .03)
for sx in (-1, 1):
    tube([(sx * .93, -.15, 1.68), (sx * .93, -.15, 2.02), (sx * .93, -2.02, 1.98), (sx * .93, -2.02, 1.60)], .017, yellow, 'body', 8, .09)
    tube([(sx * .93, -.15, 1.86), (sx * .93, -2.02, 1.80)], .012, yellow, 'body', 8, 0)
    cyl(.017, (sx * .93, -1.1, 1.68), (sx * .93, -1.1, 2.0), yellow, 'body', 8, 0)
tube([(-.93, -2.02, 1.98), (.93, -2.02, 1.98)], .017, yellow, 'body', 8, 0)
cyl(.014, (-.88, -.35, 1.76), (-.88, -1.55, 1.70), cream, 'body', 10, 0)
plate([(-1.0, -1.55, 1.71), (-.76, -1.55, 1.71), (-.78, -1.90, 1.69), (-.98, -1.90, 1.69)], .008, worn, 'body', .004)

# ---------------------------------------------------------------- blade
ba = 'blade_arm'
for sx in (-1, 1):
    prism([(1.70, .54), (1.86, .52), (2.54, .42), (2.64, .51), (2.54, .60), (1.90, .72), (1.70, .70)], sx * .50, sx * .60, paint, ba, .015)
    cyl(.05, (sx * .44, 1.77, .62), (sx * .66, 1.77, .62), steel, ba, 16)
box((1.1, .14, .16), (0, 2.55, .52), paint, ba, bevel=.02)
# one tongue in the middle carries the blade, so nothing meets it when it is turned
# it slides forward as the blade turns, so the blade's end clears the track
PARTS['tongue'] = ((0, 2.5, .54), ba)
box((.38, .30, .28), (0, 2.58, .54), paint, ba, bevel=.02)
box((.28, .74, .18), (0, 2.55, .54), worn, 'tongue', bevel=.015)
cyl(.075, (0, 2.92, .40), (0, 2.92, .74), steel, 'tongue', 18)
hyd(PARTS, 'hyd0', (.30, 2.03, .92), (.34, 2.55, .63), .045, frame, chrome, 'body', ba)
hyd(PARTS, 'hyd1', (-.30, 2.03, .92), (-.34, 2.55, .63), .045, frame, chrome, 'body', ba)

b = 'blade'
BW, BH = 2.15, 1.12


def moldboard(h=BH, thick=.03):
    pts = []
    for i in range(10):
        t = i / 9
        a = math.radians(-34 + 78 * t)
        pts.append((3.42 - .62 * math.cos(a) + .30, .03 + h * t))
    back = [(f - thick, z) for f, z in reversed(pts)]
    return pts + back


def shear(o, fn):
    for v in o.data.vertices:
        x, f, z = v.co.x, -v.co.y, v.co.z
        x, f, z = fn(x, f, z)
        v.co = P(x, f, z)


prism(moldboard(), -BW, BW, bladep, b, .006, 1)
for sx in (-1, 1):
    o = prism(moldboard(), sx * (BW + .012), sx * (BW + .74), bladep, b, .006, 1)
    shear(o, lambda x, f, z: (sx * BW + (x - sx * BW) * .90, f + (abs(x) - BW) * .46, z))
    o = prism([(3.13, .02), (3.16, .02), (3.16, .16), (3.13, .16)], sx * (BW + .012), sx * (BW + .74), worn, b, .004, 1)
    shear(o, lambda x, f, z: (sx * BW + (x - sx * BW) * .90, f + (abs(x) - BW) * .46, z))
    # hinge knuckles and wing brace
    for z in (.22, .50, .78, 1.02):
        cyl(.035, (sx * BW, 3.02, z - .06), (sx * BW, 3.02, z + .06), frame, b, 12)
    ram((sx * 1.55, 2.92, .42), (sx * 2.55, 3.08, .42), .035, frame, chrome, b)
    for z in (.30, .62, .94):
        o = box((.60, .035, .06), (sx * (BW + .36), 3.03, z), frame, b, bevel=.01)
        shear(o, lambda x, f, z: (x, f + (abs(x) - BW) * .46, z))
prism([(3.13, .0), (3.165, .0), (3.165, .16), (3.13, .16)], -BW, BW, worn, b, .004, 1)
bolts([(x * .24, 3.165, .10) for x in range(-8, 9)], (0, 1, 0), .016, steel, b)
for k in range(38):
    x = -2.10 + k * .1135
    box((.045, .022, .07), (x, 3.15, -.012), worn, b, bevel=.004, seg=1)
for x in (-1.9, -1.35, -.8, -.27, .27, .8, 1.35, 1.9):
    prism([(3.09, .10), (3.05, .10), (2.98, .32), (2.96, .62), (3.00, .92), (3.08, 1.08), (3.12, 1.08), (3.07, .62)], x - .02, x + .02, frame, b, .005, 1)
box((4.2, .10, .10), (0, 2.985, .36), frame, b, bevel=.015)
box((4.2, .09, .09), (0, 3.01, .84), frame, b, bevel=.015)
box((.80, .16, .46), (0, 2.985, .60), frame, b, bevel=.02)
lathe([(.0, 0), (.16, 0), (.16, .10), (0, .10)], (0, 2.90, .56), (0, 0, 1), steel, b, 24)
hyd(PARTS, 'hyd2', (.56, 2.36, .55), (1.32, 2.96, .60), .040, frame, chrome, ba, b)
hyd(PARTS, 'hyd3', (-.56, 2.36, .55), (-1.32, 2.96, .60), .040, frame, chrome, ba, b)
# snow lip: perforated top guard
for k in range(26):
    x = -2.08 + k * .1664
    cyl(.009, (x, 3.16, 1.13), (x, 3.27, 1.33), frame, b, 6, 0)
tube([(-2.1, 3.27, 1.335), (2.1, 3.27, 1.335)], .016, frame, b, 8, 0)
tube([(-2.1, 3.215, 1.235), (2.1, 3.215, 1.235)], .010, frame, b, 6, 0)
for sx in (-1, 1):
    # edge flags so the driver can see the blade ends
    tube([(sx * 2.74, 3.36, 1.05), (sx * 2.76, 3.36, 1.85)], .009, yellow, b, 6, 0)
    lathe([(0, 0), (.02, .005), (.02, .05), (0, .055)], (sx * 2.76, 3.36, 1.83), (0, 0, 1), tail, b, 10)

# ---------------------------------------------------------------- tiller
ta = 'tiller_arm'
for sx in (-1, 1):
    prism([(-2.0, .62), (-2.0, .80), (-2.6, .98), (-3.10, .78), (-3.10, .62), (-2.62, .82)], sx * .42, sx * .52, paint, ta, .014)
    cyl(.05, (sx * .36, -2.06, .72), (sx * .58, -2.06, .72), steel, ta, 16)
    hyd(PARTS, 'hyd4' if sx > 0 else 'hyd5', (sx * .22, -2.30, 1.14), (sx * .30, -2.98, .82), .045, frame, chrome, 'body', ta)
box((.95, .14, .14), (0, -2.62, .90), paint, ta, bevel=.02)

t = 'tiller'
HW = 2.62
WX = 4.08


def cover(x0, x1, mat):
    prof = []
    for i in range(9):
        a = math.radians(20 + 150 * i / 8)
        prof.append((-3.42 + .36 * math.cos(a), .30 + .33 * math.sin(a)))
    inner = [(-3.42 + (f + 3.42) * .93, .30 + (z - .30) * .93) for f, z in reversed(prof)]
    prism(prof + inner, x0, x1, mat, t, .005, 1)


cover(-HW, HW, paint)
for sx in (-1, 1):
    cover(sx * (HW + .05), sx * WX, paint)
    for x in (HW, HW + .05, WX):
        disc = [(-3.42 + .37 * math.cos(math.radians(a)), .30 + .34 * math.sin(math.radians(a))) for a in range(-10, 200, 21)] + [(-3.60, .12), (-3.24, .12)]
        prism(disc, sx * (x - .014), sx * (x + .014), frame, t, .004, 1)
    # side finisher hinge, lift ram and hydraulic motor
    for z in (.42, .58):
        cyl(.03, (sx * (HW - .08), -3.18, z), (sx * (HW + .16), -3.18, z), steel, t, 12)
    ram((sx * 1.75, -3.10, .86), (sx * 3.15, -3.24, .70), .04, frame, chrome, t)
    cyl(.10, (sx * WX, -3.42, .24), (sx * (WX + .13), -3.42, .24), frame, t, 20)
    cyl(.055, (sx * (WX + .13), -3.42, .24), (sx * (WX + .20), -3.42, .24), steel, t, 14)
    hose((sx * (WX + .1), -3.36, .32), (sx * 2.2, -3.10, .82), -.18, .016, rubber, t, (0, .10, 0))
    hose((sx * (WX + .12), -3.40, .33), (sx * 2.2, -3.05, .80), -.12, .016, rubber, t, (0, .16, 0))
    for x in (.5, 1.1, 1.7, 2.3):
        prism([(-3.10, .60), (-3.10, .72), (-3.42, .70), (-3.42, .625)], sx * x - .02, sx * x + .02, frame, t, .005, 1)
box((5.2, .14, .14), (0, -3.10, .78), paint, t, bevel=.018)
for sx in (-1, 1):
    box((1.42, .11, .11), (sx * 3.38, -3.16, .70), paint, t, bevel=.015)
box((1.15, .16, .30), (0, -3.10, .74), frame, t, bevel=.02)
text('KEEP CLEAR', .10, (-1.55, -3.688, .556), (0, -1, .95), (0, .95, 1), white, t, .002)
text('KEEP CLEAR', .10, (1.55, -3.688, .556), (0, -1, .95), (0, .95, 1), white, t, .002)
for x in (-2.35, 2.35):
    box((.16, .10, .012), (x, -3.62, .565), yellow, t, rot=(-45, 0, 0), bevel=.003)

r = 'rotor'
cyl(.10, (-WX + .04, -3.42, .24), (WX - .04, -3.42, .24), frame, r, 12, 0)
nT = 78
for k in range(nT):
    x = -WX + .10 + k * (2 * WX - .2) / (nT - 1)
    for j in (0, 1):
        a = k * .42 + j * math.pi
        o = box((.03, .05, .11), (0, 0, .135), worn, r, bevel=0)
        M = Matrix.Translation(P(x, -3.42, .24)) @ Matrix.Rotation(a, 4, 'X')
        o.data.transform(M)

# comb flap: a ridged plastic sheet that presses the corduroy
fl = 'flap'
RIDGE = .102
n = int(round(2 * WX / RIDGE))
rows = 7
vs, fs = [], []
sub = 4
cols = n * sub + 1
for j in range(rows):
    s = j / (rows - 1)
    f = -3.76 - .50 * s - .10 * s * s
    z = .44 - .40 * s ** .75 + .012 * s
    amp = .018 * min(1, max(0, (s - .25) / .4))
    for i in range(cols):
        x = -WX + i * (2 * WX) / (cols - 1)
        w = math.cos(2 * math.pi * (i / sub))
        vs.append(P(x, f, z + amp * (w * .5 + .5)))
for j in range(rows - 1):
    for i in range(cols - 1):
        a = j * cols + i
        fs.append((a, a + 1, a + cols + 1, a + cols))
o = mesh('flap', vs, fs)
finish(o, plastic, 0, 1, fl, 50)
box((2 * WX, .05, .035), (0, -3.77, .455), steel, fl, bevel=.006)
bolts([(-WX + .1 + k * .27, -3.77, .472) for k in range(30)], (0, 0, 1), .014, steel, fl)

# hoses from the chassis to both tools
for sx in (-1, 1):
    hose((sx * .25, 2.02, .95), (sx * .50, 2.56, .60), .16, .017, rubber, ba)
    hose((sx * .18, 2.02, .98), (sx * .42, 2.56, .60), .20, .017, rubber, ba)
    hose((sx * .12, -2.38, .95), (sx * .60, -3.05, .84), .16, .017, rubber, 'body')
    hose((sx * .20, -2.38, .92), (sx * .85, -3.05, .82), .22, .017, rubber, 'body')

made = assemble(PARTS)

# repeat wheel meshes on both sides
for side, rot in (('L', 0), ('R', math.pi)):
    for i in range(5):
        n = f'wheel_{side}{i}'
        if n != 'wheel_L0':
            e = made[n]
            o = link(bpy.data.objects.new(n + '_m', made['wheel_L0'].data))
            o.parent = e
for a in ('idler', 'sprocket'):
    o = link(bpy.data.objects.new(a + '_R_m', made[a + '_L'].data))
    o.parent = made[a + '_R']
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, 'total', tris())


def track_path(side):
    """Closed belt path around the wheels, shared with the game's track code (convex hull of circles)."""
    circles = [(f, z, r + .018) for f, z, r in WHEELS] + [(*IDLER[:2], IDLER[2] + .018), (*SPROCKET[:2], SPROCKET[2] + .03)]
    pts = []
    for f, z, r in circles:
        for k in range(72):
            a = 2 * math.pi * k / 72
            pts.append((f + r * math.cos(a), z + r * math.sin(a)))
    pts = sorted(set(pts))

    def half(ps):
        h = []
        for p in ps:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (p[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (p[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(p)
        return h
    lo, up = half(pts), half(pts[::-1])
    return lo[:-1] + up[:-1]


def preview_tracks():
    path = track_path('L')
    seg = [math.dist(path[i], path[(i + 1) % len(path)]) for i in range(len(path))]
    L = sum(seg)
    n = round(L / LP)
    for sx in (-1, 1):
        for k in range(n):
            d = k * L / n
            i = 0
            while d > seg[i]:
                d -= seg[i]; i += 1
            a, b = path[i], path[(i + 1) % len(path)]
            t = d / seg[i]
            f, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            an = math.atan2(b[1] - a[1], b[0] - a[0])
            o = link(bpy.data.objects.new('pl', made['link'].data))
            # link local +z must face outward: hull runs counter-clockwise, so outward is to the right of travel
            o.matrix_world = Matrix.Translation(P(sx * TX, f, z)) @ Matrix.Rotation(-(an + math.pi), 4, 'X')
    print('links per side', n, 'length', L)


a = args()
if 'review' in a:
    d = a[a.index('review') + 1]
    preview_tracks()
    made['link'].hide_render = True
    night = 'night' in a
    studio(night)
    if night:
        for nme, e in (('light_head', 60), ('light_work', 90), ('light_rear', 50)):
            l = bpy.data.lights.new(nme, 'SPOT'); l.energy = e * 12; l.spot_size = 1.5; l.color = (1, .85, .62)
            o = link(bpy.data.objects.new(nme + '_l', l)); o.location = made[nme].matrix_world.translation + P(0, .12 if nme != 'light_rear' else -.2, .03)
            o.rotation_euler = P(0, 1 if nme != 'light_rear' else -1, -.25).to_track_quat('-Z', 'Y').to_euler()
        for m in (lens, wlens):
            m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 12
        l = bpy.data.lights.new('dome', 'POINT'); l.energy = 8; l.color = (1, .75, .45)
        link(bpy.data.objects.new('dome', l)).location = P(0, .7, 2.5)
    views = {
        'front34': ((4.6, 7.2, 2.6), (0, .3, 1.2), 42), 'rear34': ((-5.2, -7.6, 3.0), (0, -.8, 1.0), 42), 'side': ((10.5, -.3, 1.6), (0, -.3, 1.2), 50),
        'front': ((0, 11, 1.8), (0, 0, 1.3), 55), 'back': ((0, -12, 2.2), (0, 0, 1.2), 55), 'cab': ((0, .62, 2.16), (0, 2.6, 1.75), 18), 'close': ((3.4, 3.3, 1.9), (.9, 1.0, 1.25), 45), 'tracks': ((3.6, -2.6, .9), (1.4, -.8, .7), 40),
    }
    pick = [v for v in views if v in a] or list(views)
    for v in pick:
        shot(f'{d}/snowcat_{v}{"_night" if night else ""}.jpg', *views[v][:2], lens=views[v][2])
elif 'bake' in a:
    size = int(a[a.index('size') + 1]) if 'size' in a else 2048
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bake('snowcat', obs, size)
    export('snowcat')
