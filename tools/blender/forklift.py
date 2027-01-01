"""A yard forklift with snow tyres. Original design. blender -b --factory-startup --python forklift.py -- [review DIR [views]] [bake] [size N]
Matches Forklift in src/sim/machines.ts: drive wheels x .54 f .72 r .38, steer wheels x .48 f -.78 r .30. Fork tops are 5 cm up when lowered.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
A = args(); reset()
paint = surface('fpaint', '#d89a1c', .38, 0, wear=.55, rust=.25, grime=.6, fade=.2, low=.7)
frame = surface('fframe', '#25272a', .58, .1, wear=.5, rust=.3, grime=.55, low=.5)
steel = surface('fsteel', '#85898c', .36, .9, wear=.3, rust=.3, grime=.5, under='#c2c5c7', under_metal=1)
chrome = surface('fchrome', '#c9cccd', .2, 1, rust=.05, grime=.35)
rubber = surface('frubber', '#1a1a1c', .87, 0, grime=.45, bump=.25, bump_scale=130, low=.5)
plastic = surface('fplastic', '#1e2022', .6, 0, grime=.35, bump=.12, bump_scale=300)
vinyl = surface('fvinyl', '#2a2c2f', .6, 0, grime=.4, bump=.25, bump_scale=240)
cream = surface('fcream', '#d9d2c0', .45, 0, wear=.3, grime=.5)
red = surface('fred', '#a92c20', .4, 0, grime=.3)
lens = simple('lens_head', '#fff1d6', .15, emit=.6)
tail = simple('lens_tail', '#c01810', .25, emit=.3)
amber = simple('lens_beacon', '#f08a10', .2, emit=.3)
B, M, I, C = 'body', 'mast', 'mast_in', 'carriage'
FX, FF, FR_, RX, RF, RR_ = .54, .72, .38, .48, -.78, .30
PARTS = {B: ((0, 0, 0), None), M: ((0, .98, .30), B), I: ((0, 1.02, .30), M), C: ((0, 1.10, .30), M), 'steer_wheel': ((0, .33, 1.20), B),
         'cam_cab': ((0, -.20, 1.86), B), 'cam_blade': ((.62, .55, 1.55), B), 'light_head': ((0, .78, 1.95), B), 'light_rear': ((0, -.80, 2.0), B), 'light_work': ((0, .8, 1.9), B),
         'wheel_FL': ((FX, FF, FR_), B), 'wheel_FR': ((-FX, FF, FR_), B), 'wheel_RL': ((RX, RF, RR_), B), 'wheel_RR': ((-RX, RF, RR_), B)}
for n, x, f, r, w, s in (('wheel_FL', FX, FF, FR_, .28, 1), ('wheel_FR', -FX, FF, FR_, .28, -1), ('wheel_RL', RX, RF, RR_, .20, 1), ('wheel_RR', -RX, RF, RR_, .20, -1)):
    tyre((x, f, r - .012), r - .022, w, n, rubber, cream, s, 0, steel, rr=.56, verts=40)
    for i in range(18):
        for k in (-1, 1):
            a = 2 * math.pi * (i + (.5 if k > 0 else 0)) / 18
            o = box((w * .5, r * .11, .030), (0, 0, r - .012), rubber, n, rot=(0, 0, 28 * k), bevel=.004, seg=1)
            o.data.transform(Matrix.Translation(P(x + k * w * .23, f, r)) @ Matrix.Rotation(a, 4, 'X'))
# chassis
prism([(.98, .22), (.98, .58), (.50, .60), (.44, .48), (-.30, .48), (-.36, .60), (-1.02, .60), (-1.02, .24), (-.50, .18), (.40, .18)], -.38, .38, paint, B, .03, 3)
for s in (-1, 1):
    # front mudguards, step and side panels
    rows = []
    for k in range(13):
        a = math.radians(6 + 150 * k / 12); r = FR_ + .07
        rows.append([(s * x, FF + math.cos(a) * (r + e), FR_ + math.sin(a) * (r + e)) for x, e in ((.37, .012), (.68, .012), (.70, -.02), (.685, -.02), (.67, -.004), (.37, -.004))])
    loft(rows, paint, B, .004, 50, closed=True)
    box((.24, .44, .03), (s * .47, .03, .34), frame, B, bevel=.008)
    for i in range(6): box((.20, .014, .012), (s * .47, -.14 + i * .068, .360), steel, B, bevel=.002, seg=1)
    prism([(.24, .18), (.24, .33), (-.18, .33), (-.18, .18)], s * .40, s * .57, frame, B, .012)
    text('HAUL 25', .105, (s * .515, -.66, .80), (s, 0, 0), (0, 0, 1), frame, B, .004, spacing=1.05)
    prism([(-.34, .92), (-1.00, .88), (-1.02, .90), (-.34, .94)], s * .50, s * .512, frame, B, .003)
    for f in (-.34, -.95): tube([(s * .50, f, .95), (s * .50, f, 1.04)], .010, frame, B, 7, 0)
cyl(.06, (-.42, FF, FR_), (.42, FF, FR_), frame, B, 16); lathe([(0, -.14), (.10, -.12), (.14, 0), (.10, .12), (0, .14)], (0, FF, FR_), (0, 1, 0), frame, B, 20)
cyl(.05, (-.40, RF, RR_), (.40, RF, RR_), frame, B, 14)
# hood under the seat, and the counterweight: one heavy rounded casting
prism([(.14, .58), (.14, .90), (.06, .96), (-.62, .96), (-.62, .58)], -.42, .42, paint, B, .035, 3)
rows = []
for f, w, z0, z1 in ((-.44, .50, .34, .94), (-.70, .52, .32, 1.00), (-.98, .52, .32, 1.00), (-1.16, .48, .34, .97), (-1.25, .38, .40, .90)):
    r = []
    for i in range(24):
        a = i / 24 * 2 * math.pi; c, s = math.cos(a), math.sin(a)
        r.append((math.copysign(abs(c) ** .34, c) * w, f, (z0 + z1) / 2 + math.copysign(abs(s) ** .34, s) * (z1 - z0) / 2))
    rows.append(r)
loft(rows, paint, B, .012, 44, closed=True)
box((.52, .03, .22), (0, -1.245, .62), plastic, B, bevel=.02)
for i in range(6): box((.48, .02, .012), (0, -1.262, .545 + i * .03), frame, B, rot=(24, 0, 0), bevel=.003, seg=1)
text('2500 KG', .075, (0, -1.252, .80), (0, -1, 0), (0, 0, 1), frame, B, .004, spacing=1.1)
cyl(.028, (0, -1.24, .44), (0, -1.32, .44), steel, B, 12); lathe([(.02, 0), (.045, 0), (.045, .02), (.02, .02)], (0, -1.31, .44), (0, -1, 0), steel, B, 16)
# propane bottle across the back, in its straps
cyl(.145, (-.28, -.90, 1.16), (.28, -.90, 1.16), cream, B, 30, .05, 4)
lathe([(0, 0), (.06, 0), (.06, .06), (0, .06)], (.33, -.90, 1.16), (1, 0, 0), steel, B, 16)
for x in (-.15, .15): tube([(x, -.90 + math.cos(a) * .15, 1.16 + math.sin(a) * .15) for a in [i * math.pi / 8 for i in range(16)]], .010, frame, B, 6, 0, cyclic=True); box((.05, .22, .06), (x, -.90, 1.02), frame, B, bevel=.01)
hose((.38, -.88, 1.15), (.44, -.50, .88), .05, .010, rubber, B, out=(.06, 0, 0))
# overhead guard: four posts, a frame and bars, beacon, lamps
for s in (-1, 1):
    tube([(s * .47, .62, .60), (s * .46, .56, 1.20), (s * .43, .44, 2.06), (s * .43, .36, 2.12), (s * .43, -.66, 2.12), (s * .44, -.74, 2.04), (s * .46, -.80, .98)], .030, frame, B, 10, .07, 4)
    tube([(s * .44, -.74, 1.60), (s * .44, -.69, 1.60)], .012, frame, B, 6, 0)
    tube([(s * .45, .50, 1.55), (s * .50, .52, 1.55), (s * .50, .50, 1.20), (s * .46, .55, 1.20)], .012, steel, B, 8, .03)
    box((.12, .07, .12), (s * .46, .52, 1.98), plastic, B, bevel=.018)
    lathe([(0, .012), (.045, .006), (.048, 0), (0, -.01)], (s * .46, .558, 1.98), (0, 1, -.1), lens, B, 20)
    box((.07, .03, .13), (s * .44, -.79, 1.92), plastic, B, bevel=.01); box((.055, .02, .06), (s * .44, -.807, 1.95), tail, B, bevel=.006); box((.055, .02, .045), (s * .44, -.807, 1.885), amber, B, bevel=.006)
for f in [.38 - i * .125 for i in range(9)]: tube([(-.43, f, 2.125), (.43, f, 2.125)], .013, frame, B, 7, 0)
plate([(-.42, .40, 2.145), (.42, .40, 2.145), (.42, -.66, 2.145), (-.42, -.66, 2.145)], .012, simple('glass', '#a8bcc0', .04, 0, alpha=.18), B, 0)
lathe([(0, 0), (.055, 0), (.058, .02), (.05, .025)], (-.28, -.60, 2.15), (0, 0, 1), frame, B, 18); lathe([(.046, .022), (.046, .075), (.035, .098), (0, .105)], (-.28, -.60, 2.15), (0, 0, 1), amber, B, 18)
# seat, belt, levers, dash, wheel, pedals, extinguisher
box((.46, .46, .10), (0, -.22, 1.00), vinyl, B, bevel=.04, seg=3); box((.44, .10, .50), (0, -.46, 1.26), vinyl, B, rot=(-10, 0, 0), bevel=.045, seg=3)
for s in (-1, 1): box((.05, .30, .07), (s * .245, -.24, 1.06), vinyl, B, bevel=.02)
box((.03, .012, .30), (.20, -.38, 1.16), red, B, rot=(-10, 0, 0), bevel=.004)
prism([(.42, .58), (.58, .58), (.56, 1.06), (.42, 1.12), (.36, 1.02)], -.40, .40, plastic, B, .025, 3)
cyl(.028, (0, .44, 1.00), (0, .36, 1.17), plastic, B, 12)
ax = Vector((0, -.42, .91)).normalized(); e1 = Vector((1, 0, 0)); e2 = ax.cross(e1); wc = Vector((0, .33, 1.20))
ring = lambda r, a: tuple(wc + (e1 * math.cos(a) + e2 * math.sin(a)) * r)
tube([ring(.155, 2 * math.pi * k / 24) for k in range(24)], .013, plastic, 'steer_wheel', 9, 0, cyclic=True)
for a in (.2, math.pi - .2, math.pi * 1.5): tube([ring(.02, a), ring(.15, a)], .009, steel, 'steer_wheel', 7, 0)
lathe([(0, .015), (.035, .012), (.045, 0), (.04, -.03)], tuple(wc), tuple(ax), vinyl, 'steer_wheel', 16); cyl(.016, ring(.155, 2.4), tuple(Vector(ring(.155, 2.4)) + ax * .05), vinyl, 'steer_wheel', 10)
for k in range(3):
    tube([(-.28 + k * .07, .46, 1.08), (-.28 + k * .07, .40, 1.24)], .007, steel, B, 7, 0); lathe([(0, -.02), (.018, -.015), (.022, .01), (.012, .03), (0, .032)], (-.28 + k * .07, .395, 1.25), (0, -.3, 1), (red, rubber, rubber)[k], B, 12)
lathe([(0, 0), (.05, 0), (.055, .008), (.05, .012), (0, .01)], (.22, .415, 1.085), (0, -.7, .7), chrome, B, 20)
for x in (-.16, .02, .18): box((.09, .03, .11), (x, .44, .66), rubber, B, rot=(-40, 0, 0), bevel=.01)
cyl(.045, (.36, -.62, 1.02), (.36, -.62, 1.28), red, B, 18, .015); cyl(.014, (.36, -.62, 1.28), (.36, -.62, 1.34), plastic, B, 10)
box((.50, .56, .015), (0, .18, .605), rubber, B, bevel=.004)
# mast: outer channels, cross members, tilt rams; inner channels that rise; carriage and forks
for s in (-1, 1):
    prism([(.94, .10), (1.08, .10), (1.08, 2.02), (.94, 2.02)], s * .33, s * .345, frame, M, .004)
    for f in (.945, 1.065): prism([(f - .008, .10), (f + .008, .10), (f + .008, 2.02), (f - .008, 2.02)], s * .29, s * .345, frame, M, .003)
    prism([(.965, .12), (1.055, .12), (1.055, 2.00), (.965, 2.00)], s * .268, s * .283, steel, I, .003)
    for f in (.97, 1.05): prism([(f - .007, .12), (f + .007, .12), (f + .007, 2.00), (f - .007, 2.00)], s * .235, s * .283, steel, I, .003)
    hyd(PARTS, 'hyd0' if s > 0 else 'hyd1', (s * .40, .42, .62), (s * .36, .94, .74), .032, frame, chrome, B, M)
    cyl(.028, (s * .20, 1.0, .14), (s * .20, 1.0, 1.86), frame, M, 14); cyl(.016, (s * .20, 1.0, .5), (s * .20, 1.0, 1.96), chrome, I, 12)
    # chains over their wheels
    for d in (-.012, .012): tube([(s * .11 + d, 1.03, .46), (s * .11 + d, 1.03, 1.92)], .006, steel, I, 5, 0)
    lathe([(0, -.02), (.045, -.02), (.038, 0), (.045, .02), (0, .02)], (s * .11, 1.01, 1.93), (1, 0, 0), steel, I, 20)
    # forks: an upright shank, a heel and a tapering blade
    prism([(1.155, .03), (1.155, .62), (1.20, .62), (1.20, .075), (1.26, .050), (2.24, .050), (2.26, .035), (2.24, .020), (1.22, .010)], s * .20, s * .32, steel, C, .006)
    box((.15, .06, .05), (s * .26, 1.15, .60), steel, C, bevel=.008); box((.045, .05, .30), (s * .245, 1.06, .36), frame, C, bevel=.006)
    for z in (.26, .50): lathe([(0, -.012), (.032, -.012), (.032, .012), (0, .012)], (s * .25, 1.02, z), (1, 0, 0), steel, C, 16)
for z in (.16, 1.96): box((.66, .05, .09), (0, .955 if z < 1 else .945, z), frame, M, bevel=.010)
for z in (.20, 1.94): box((.48, .03, .07), (0, .978, z), steel, I, bevel=.006)
for z in (.22, .54): box((.80, .035, .09), (0, 1.13, z), frame, C, bevel=.010)
for s in (-1, 1): box((.035, .035, .40), (s * .385, 1.13, .38), frame, C, bevel=.006)
# load guard above the forks
tube([(-.36, 1.13, .56), (-.36, 1.13, 1.16), (.36, 1.13, 1.16), (.36, 1.13, .56)], .014, frame, C, 8, .03)
for x in (-.24, -.12, 0, .12, .24): tube([(x, 1.13, .58), (x, 1.13, 1.16)], .009, frame, C, 6, 0)
made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]; studio()
    V = {'front': ((3.2, 4.6, 2.0), (0, .3, .95), 45), 'side': ((5.6, .4, 1.3), (0, .4, 1.0), 45), 'back': ((-2.9, -3.9, 2.0), (0, 0, .95), 45)}
    for v in [v for v in V if v in A] or list(V): shot(f'{d}/fork_{v}.jpg', *V[v][:2], lens=V[v][2], samples=10)
elif 'bake' in A:
    bake('forklift', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 1024, apart=True); export('forklift')
