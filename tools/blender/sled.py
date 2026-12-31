"""Snowmobile and rescue sled. blender -b --factory-startup --python sled.py -- [review DIR [views]] [bake] [size N]
Matches Sled in src/sim/machines.ts: track under the seat, ski centres at x .49, f 1.0. Everything stands on z = 0.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
A = args(); reset()
paint = surface('spaint', '#c23a1e', .30, 0, wear=.18, grime=.3, low=.3)
black = surface('sblack', '#1c1e21', .5, 0, wear=.2, grime=.35, low=.3)
white = surface('swhite', '#d9dbdc', .35, 0, wear=.15, grime=.35, low=.3)
alu = surface('salu', '#a3a8ab', .38, .85, wear=.2, grime=.35)
rubber = surface('srubber', '#17181a', .85, 0, grime=.35, bump=.3, bump_scale=90)
seat = surface('sseat', '#26272a', .75, 0, grime=.2, bump=.2, bump_scale=160)
orange = surface('sorange', '#d8621b', .5, 0, wear=.3, grime=.35)
canvas = surface('scanvas', '#8c2f1f', .85, 0, grime=.3, bump=.25, bump_scale=120)
lens = simple('lens_head', '#fff1d6', .12, emit=.6)
tail = simple('lens_tail', '#b01810', .25)
glass = simple('glass', '#3a4a52', .05, 0)
PARTS = {'body': ((0, 0, 0), None), 'bars': ((0, .28, .92), 'body'), 'ski_L': ((-.49, 1.0, .20), 'body'), 'ski_R': ((.49, 1.0, .20), 'body'), 'lugs': ((0, 0, 0), 'body'), 'toboggan': ((0, 0, 0), None),
         'cam_cab': ((0, -.18, 1.42), 'body'), 'cam_blade': ((.55, .5, 1.0), 'body'), 'light_head': ((0, 1.18, .74), 'body'), 'light_rear': ((0, -1.52, .60), 'body'), 'light_work': ((0, 1.18, .78), 'body')}
B = 'body'
def shell(sec, mat, part=B, bevel=.01, cap=True):
    """sec: (f, half width, bottom z, top z, squareness) rings, front to back."""
    rows = []
    for f, w, z0, z1, k in sec:
        r = []
        for i in range(20):
            a = i / 20 * 2 * math.pi; c, s = math.cos(a), math.sin(a)
            r.append((math.copysign(abs(c) ** k, c) * w, f, (z0 + z1) / 2 + math.copysign(abs(s) ** k, s) * (z1 - z0) / 2))
        rows.append(r)
    return loft(rows, mat, part, bevel, 42, closed=True)
# hood and nose, belly pan, side panels
shell([(1.42, .10, .42, .56, .8), (1.36, .24, .36, .64, .7), (1.18, .34, .30, .78, .62), (.85, .37, .27, .90, .58), (.52, .35, .27, .97, .6), (.30, .28, .30, .96, .7), (.20, .18, .36, .90, .8)], paint)
shell([(1.40, .13, .30, .42, .7), (1.10, .33, .20, .40, .5), (.55, .36, .18, .42, .5), (.20, .30, .20, .46, .6)], black)
for s in (-1, 1):
    # dark vents and a white flash down each side
    for i in range(4):
        box((.03, .13, .022), (s * .352, .74 - i * .03, .50 + i * .055), black, B, rot=(0, 0, 0), bevel=.004)
    prism([(1.12, .62), (.50, .78), (.38, .78), (.48, .68), (1.08, .55)], s * .345, s * .372, white, B, .006)
    # running boards and foot wells
    prism([(.45, .30), (-1.15, .27), (-1.15, .245), (.45, .27)], s * .21, s * .44, alu, B, .006)
    tube([(s * .43, .42, .44), (s * .45, .30, .30), (s * .45, -1.12, .285)], .013, black, B, 7, .05)
    for i in range(9):
        box((.16, .02, .012), (s * .33, .30 - i * .15, .296 - i * .003), black, B, bevel=.002)
# tunnel, seat, tank
prism([(.40, .30), (.40, .60), (-1.30, .55), (-1.42, .44), (-1.42, .34), (-1.30, .32)], -.215, .215, alu, B, .012)
shell([(.30, .15, .60, .90, .7), (.12, .19, .58, .87, .62), (-.10, .19, .56, .80, .6)], paint)
shell([(-.02, .16, .56, .79, .6), (-.25, .185, .55, .75, .55), (-.70, .19, .55, .75, .5), (-1.02, .185, .54, .79, .5), (-1.12, .15, .54, .77, .6)], seat, bevel=.015)
tube([(-.20, -1.06, .50), (-.20, -1.46, .60), (.20, -1.46, .60), (.20, -1.06, .50)], .016, black, B, 8, .08)
prism([(-1.38, .50), (-1.44, .50), (-1.60, .12), (-1.56, .12)], -.20, .20, black, B, .008)
box((.26, .03, .05), (0, -1.47, .56), tail, B, bevel=.012)
for s in (-1, 1): box((.05, .012, .12), (s * .14, -1.52, .32), orange, B, bevel=.003)
# rack bag and tow hitch
shell([(-1.10, .17, .57, .72, .4), (-1.16, .20, .56, .76, .4), (-1.38, .20, .56, .76, .4), (-1.43, .17, .57, .72, .4)], canvas, bevel=.01)
box((.07, .16, .05), (0, -1.60, .30), alu, B, bevel=.008)
cyl(.018, (0, -1.64, .26), (0, -1.64, .40), alu, B, 10, .003)
# windshield, dash, lights
NW, NH = 16, 6
g = []
for k in range(NH + 1):
    t = k / NH
    for i in range(NW + 1):
        u = -1 + 2 * i / NW; w = .33 * (1 - .28 * t ** 2.2); a = u * 1.25
        g.append(P(math.sin(a) / math.sin(1.25) * w, .56 - .34 * t + .20 * math.cos(a) * (1 - .25 * t), .90 + .36 * t * (1 - .22 * u ** 4 * t)))
gf = [(k * (NW + 1) + i, k * (NW + 1) + i + 1, (k + 1) * (NW + 1) + i + 1, (k + 1) * (NW + 1) + i) for k in range(NH) for i in range(NW)]
finish(mesh('ws', g, gf + [f[::-1] for f in gf]), glass, 0, 1, B)
box((.26, .10, .10), (0, .40, .98), black, B, rot=(35, 0, 0), bevel=.02)
for s in (-1, 1):
    lathe([(0, 0), (.036, 0), (.042, .012), (.036, .016), (0, .013)], (s * .065, .355, 1.02), (0, -.6, .8), alu, B, 20)
    box((.17, .05, .09), (s * .13, 1.225, .665), lens, B, rot=(-32, 0, s * -18), bevel=.02)
prism([(1.45, .44), (1.52, .50), (1.52, .56), (1.40, .60)], -.17, .17, black, B, .012)
# handlebar on its post
H = 'bars'
tube([(0, .42, .72), (0, .28, 1.02)], .022, black, H, 9, 0)
tube([(-.37, .12, 1.08), (-.16, .24, 1.10), (.16, .24, 1.10), (.37, .12, 1.08)], .013, black, H, 8, .05)
for s in (-1, 1):
    cyl(.019, (s * .27, .175, 1.09), (s * .39, .11, 1.08), rubber, H, 12, .004)
    tube([(s * .25, .22, 1.09), (s * .36, .17, 1.07)], .006, alu, H, 5, 0)
    shell([(.30, .02, 1.02, 1.12, .7), (.24, .03, 1.0, 1.16, .7)], black, H) if 0 else None
box((.15, .06, .06), (0, .25, 1.12), black, H, bevel=.02)
# front suspension and skis
for s, n in ((-1, 'ski_L'), (1, 'ski_R')):
    x = s * .49
    for f in (.86, 1.12):
        tube([(s * .24, f - .02, .36), (x - s * .03, 1.0, .27)], .014, alu, B, 7, 0)
        tube([(s * .26, f - .02, .50), (x - s * .03, 1.0, .42)], .012, alu, B, 7, 0)
    ram((x - s * .06, 1.0, .33), (s * .27, .98, .66), .026, black, alu, B)
    lathe([(.040 if i % 2 else .032, .04 * i) for i in range(6)], (x - s * .09, 1.0, .40), (-s * .52, 0, .85), orange, B, 12)
    cyl(.024, (x, 1.0, .12), (x, 1.0, .46), alu, n, 12, .004)
    prism([(.90, .05), (1.10, .05), (1.06, .15), (.94, .15)], x - .035, x + .035, alu, n, .01)
    rows = [[(x + u * .085 * w, f, z + abs(u) ** 2 * .012 + t) for u, t in ((-1, 0), (-.5, -.006), (0, -.016), (.5, -.006), (1, 0), (1, .022), (0, .016), (-1, .022))] for f, z, w in ((.45, .022, .85), (.55, .012, 1), (1.0, .012, 1), (1.32, .014, 1), (1.46, .05, .95), (1.56, .12, .75), (1.61, .19, .4))]
    loft(rows, black if s else black, n, .004, 40, closed=True)
    tube([(x, 1.58, .16), (x, 1.44, .22), (x, 1.12, .06)], .010, orange, n, 7, .06)
# track belt: a loop with lugs under the tunnel
L = 'lugs'
path = [(.28, .30), (.20, .10), (0, .02), (-1.12, .02), (-1.36, .10), (-1.42, .24), (-1.34, .36), (.15, .42)]
pts = []
for i in range(len(path)):
    a, b = path[i], path[(i + 1) % len(path)]; n = max(1, round(math.dist(a, b) / .063))
    for k in range(n): pts.append((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, math.atan2(b[1] - a[1], b[0] - a[0])))
loft([[(x, f, z) for f, z, _ in pts] for x in (-.19, .19)], rubber, L, 0, 30, closed=False)
for f, z, a in pts:
    o = box((.36, .016, .042), (0, 0, 0), rubber, L, bevel=.003, seg=1)
    o.data.transform(Matrix.Translation(P(0, f - math.sin(a) * -.02, z - math.cos(a) * -.02 - .0)) @ Matrix.Rotation(-a if 0 else a, 4, 'X'))
for s in (-1, 1):
    for f in (-1.18, -.85, -.52, -.2):
        lathe([(0, -.015), (.075, -.015), (.085, 0), (.075, .015), (0, .015)], (s * .13, f, .125), (1, 0, 0), black, B, 18)
    tube([(s * .13, .05, .30), (s * .13, -.05, .07), (s * .13, -1.25, .07)], .016, alu, B, 7, .1)
# rescue sled: a long shell on runners, with a blanket and straps, tongue at the front (f = 0 is the hitch)
T = 'toboggan'
rows = []
for f, w, z, d in ((-.62, .20, .30, .10), (-.72, .28, .20, .16), (-.95, .34, .09, .24), (-1.6, .36, .06, .26), (-2.4, .35, .06, .26), (-2.62, .32, .10, .22)):
    o = [(-w, f, z + d), (-w * .97, f, z + d * .45), (-w * .75, f, z), (0, f, z - .01), (w * .75, f, z), (w * .97, f, z + d * .45), (w, f, z + d)]
    rows.append(o + [(x * .93, f, zz + .03) for x, f, zz in reversed(o)])
loft(rows, orange, T, .006, 40, closed=True)
for s in (-1, 1):
    tube([(0, 0, .34), (s * .12, -.35, .34), (s * .30, -.90, .28)], .018, alu, T, 8, .12)
    tube([(s * .35, -.80, .36), (s * .375, -1.6, .345), (s * .36, -2.5, .345)], .014, alu, T, 7, .1)
    prism([(-.95, .05), (-2.5, .02), (-2.5, 0), (-.98, 0)], s * .22 - .02, s * .22 + .02, black, T, .004)
shell([(-.98, .20, .12, .27, .7), (-1.15, .27, .11, .34, .7), (-1.7, .28, .10, .38, .7), (-2.2, .25, .10, .34, .7), (-2.48, .20, .12, .28, .7)], canvas, T, .01)
for f in (-1.25, -1.7, -2.12):
    tube([(-.35, f, .33), (-.24, f, .36), (0, f, .395), (.24, f, .36), (.35, f, .33)], .014, black, T, 6, .06)
box((.22, .02, .22), (0, -2.60, .30), white, T, bevel=.004)
box((.16, .025, .05), (0, -2.605, .30), paint, T, bevel=.002); box((.05, .025, .16), (0, -2.605, .30), paint, T, bevel=.002)
made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]
    made['toboggan'].location = P(0, -1.64, 0)
    studio()
    V = {'front': ((2.4, 3.2, 1.5), (0, .1, .5), 42), 'side': ((4.6, -.9, 1.1), (0, -.9, .45), 38), 'back': ((-2.4, -5.0, 1.9), (0, -1.2, .4), 42)}
    for v in [v for v in V if v in A] or list(V): shot(f'{d}/sled_{v}.jpg', *V[v][:2], lens=V[v][2], samples=10)
elif 'bake' in A:
    bake('sled', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 1024, apart=True)
    export('sled')
