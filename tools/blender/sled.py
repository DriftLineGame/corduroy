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
# hood in faceted panels: dark belly pan, painted sides up to a crease, a narrow top with a scoop, and a cut line between them
dash_ = surface('sdash', '#2a2d31', .6, 0, grime=.25, bump=.25, bump_scale=140)
def facet(sec, mat, part=B, bevel=.008, sm=24):
    """sec: f and half a cross section as (x, z) points from the bottom middle to the top middle."""
    rows = []
    for f, pts in sec:
        rows.append([(x, f, z) for x, z in pts] + [(-x, f, z) for x, z in reversed(pts) if x > 1e-4])
    loft(rows, mat, part, bevel, sm, closed=True)
HOOD = [(1.46, .47, .10, .11, .505, .05, .53), (1.34, .44, .215, .225, .57, .12, .625), (1.14, .415, .315, .325, .645, .165, .74), (.92, .41, .375, .38, .715, .18, .835), (.70, .415, .385, .385, .765, .175, .91), (.50, .43, .36, .355, .80, .15, .955), (.34, .46, .305, .30, .815, .12, .955), (.20, .52, .225, .22, .81, .10, .90)]
facet([(f, [(0, zb), (w0, zb), (w1 * 1.02, zb + (zs - zb) * .55), (w1, zs), (wt, zt - .012), (0, zt)]) for f, zb, w0, w1, zs, wt, zt in HOOD], paint)
facet([(1.50, [(0, .32), (.07, .32), (.115, .40), (.10, .475), (0, .475)]), (1.34, [(0, .24), (.17, .24), (.235, .34), (.225, .45), (0, .45)]), (1.05, [(0, .20), (.27, .20), (.355, .32), (.345, .425), (0, .425)]), (.70, [(0, .185), (.31, .185), (.395, .32), (.39, .425), (0, .425)]), (.36, [(0, .19), (.27, .19), (.325, .32), (.315, .465), (0, .465)]), (.16, [(0, .22), (.22, .22), (.24, .34), (.225, .50), (0, .50)])], black)
# scoop on top, its mesh, and a nose bar that takes the knocks
facet([(1.06, [(0, .76), (.095, .76), (.085, .80), (0, .812)]), (.86, [(0, .83), (.125, .83), (.11, .905), (0, .918)]), (.62, [(0, .90), (.12, .90), (.10, .952), (0, .962)])], paint)
box((.155, .012, .052), (0, 1.052, .795), black, B, rot=(28, 0, 0), bevel=.004)
for i in range(5): box((.006, .012, .05), (-.05 + i * .025, 1.062, .797), alu, B, rot=(28, 0, 0), bevel=.001, seg=1)
tube([(-.20, 1.36, .33), (-.17, 1.53, .40), (-.15, 1.56, .52), (.15, 1.56, .52), (.17, 1.53, .40), (.20, 1.36, .33)], .017, black, B, 9, .06)
tube([(-.165, 1.545, .44), (.165, 1.545, .44)], .012, black, B, 8, 0)
for s in (-1, 1):
    # the lower flank: louvres, a catch, a stripe that runs the length of it, and the name
    for i in range(5): box((.014, .115, .016), (s * .378, 1.02 - i * .045, .475 + i * .026), black, B, rot=(18, 0, 0), bevel=.004)
    prism([(1.18, .555), (.66, .655), (.30, .665), (.34, .70), (.68, .69), (1.20, .585)], s * .372, s * .3935, white, B, .004)
    text('KITE 440', .062, (s * .398, .60, .565), (s, 0, .05), (0, 0, 1), white, B, .004, spacing=1.1)
    for f in (.40, .98): box((.016, .045, .028), (s * (.335 if f < .5 else .368), f, .475), alu, B, bevel=.005)
    # hand guards and a mirror
    loft([[(s * (.245 + .155 * u), .245 - .085 * u + .05 * math.sin(u * math.pi), 1.045 + z * (1 - .25 * abs(2 * u - 1))) for u in [i / 8 for i in range(9)]] for z in (-.055, .0, .055)], black, 'bars', .006, 60)
    # running boards and foot wells
    prism([(.45, .30), (-1.15, .27), (-1.15, .245), (.45, .27)], s * .21, s * .44, alu, B, .006)
    tube([(s * .43, .42, .44), (s * .45, .30, .30), (s * .45, -1.12, .285)], .013, black, B, 7, .05)
    for i in range(9):
        box((.16, .02, .012), (s * .33, .30 - i * .15, .296 - i * .003), black, B, bevel=.002)
# tunnel, seat, tank
for s in (-1, 1):
    prism([(.36, .30), (.30, .56), (-.30, .54), (-1.24, .50), (-1.30, .33)], s * .214, s * .224, black, B, .004)
    for i in range(7): bolts([(s * .226, .20 - i * .22, .345)], (s, 0, 0), .008, alu, B)
    tube([(s * .215, .30, .50), (s * .36, .34, .47), (s * .41, .40, .30)], .012, black, B, 7, .05)
    shell([(.28, .035, .60, .80, .6), (.10, .045, .58, .80, .6), (-.05, .03, .58, .74, .6)], rubber) if 0 else None
prism([(.40, .30), (.40, .60), (-1.30, .55), (-1.42, .44), (-1.42, .34), (-1.30, .32)], -.215, .215, alu, B, .012)
shell([(.30, .15, .60, .90, .7), (.12, .19, .58, .87, .62), (-.10, .19, .56, .80, .6)], paint)
shell([(.02, .13, .58, .815, .6), (-.10, .165, .56, .79, .5), (-.30, .185, .55, .755, .42), (-.62, .19, .55, .752, .40), (-.70, .19, .55, .80, .40), (-1.00, .185, .54, .815, .40), (-1.09, .15, .54, .79, .5)], seat, bevel=.012)
for f in (-.30, -.46, -.62): tube([(-.187, f, .60), (-.178, f, .745), (0, f, .757), (.178, f, .745), (.187, f, .60)], .0045, black, B, 5, .03)
box((.24, .03, .012), (0, .10, .868), black, B, rot=(-8, 0, 0), bevel=.005)
lathe([(0, 0), (.040, 0), (.044, .010), (.040, .022), (0, .024)], (0, .20, .895), (0, 0, 1), black, B, 20)
loft([[(x, -1.13 - .035 * k, .80 + .19 * k + (.016 if abs(x) < .1 else 0)) for x in (-.15, -.1, 0, .1, .15)] for k in (0, .5, 1)] , seat, B, .0, 60)
tube([(-.15, -1.12, .56), (-.15, -1.165, .99), (.15, -1.165, .99), (.15, -1.12, .56)], .014, black, B, 8, .05)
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
    box((.20, .05, .102), (s * .125, 1.318, .603), black, B, rot=(-38, 0, s * -20), bevel=.028, seg=3)
    box((.165, .05, .070), (s * .126, 1.331, .610), lens, B, rot=(-38, 0, s * -20), bevel=.022, seg=3)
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
    rows = [[(x + u * .092 * w, f, z + h) for u, h in ((-1, .008), (-.55, -.004), (-.22, -.006), (-.16, -.024 * (w > .6)), (.16, -.024 * (w > .6)), (.22, -.006), (.55, -.004), (1, .008), (1, .030), (.80, .036), (.45, .026), (-.45, .026), (-.80, .036), (-1, .030))] for f, z, w in ((.42, .052, .70), (.50, .030, .92), (.75, .022, 1), (1.15, .022, 1), (1.36, .030, .98), (1.50, .062, .90), (1.62, .118, .74), (1.70, .180, .52), (1.735, .228, .34))]
    loft(rows, orange, n, .003, 50, closed=True)
    tube([(x - .035, 1.70, .20), (x - .035, 1.60, .285), (x - .03, 1.34, .065)], .009, black, n, 7, .05)
    tube([(x + .035, 1.70, .20), (x + .035, 1.60, .285), (x + .03, 1.34, .065)], .009, black, n, 7, .05)
    tube([(x - .035, 1.60, .283), (x + .035, 1.60, .283)], .009, black, n, 6, 0)
    prism([(.80, .045), (1.24, .045), (1.16, .075), (.88, .075)], x - .05, x + .05, black, n, .006)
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
