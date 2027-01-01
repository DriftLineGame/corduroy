"""A quad bike with a small plow. Original design. blender -b --factory-startup --python quad.py -- [review DIR [views]] [bake] [size N]
Matches Quad in src/sim/machines.ts: wheel centres at x .47, f .66 and -.62, radius .32. The rider sits where the snowmobile's rider does.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
A = args(); reset()
paint = surface('qpaint', '#3c5a2c', .34, 0, wear=.3, grime=.55, fade=.2, low=.6)
black = surface('qblack', '#1c1e20', .62, 0, wear=.2, grime=.45, low=.5, bump=.12, bump_scale=240)
steel = surface('qsteel', '#7f8386', .4, .85, wear=.3, rust=.25, grime=.45)
chrome = surface('qchrome', '#c6c9cb', .22, 1, rust=.1, grime=.35)
rubber = surface('qrubber', '#18181a', .9, 0, grime=.4, bump=.2, bump_scale=140, low=.5)
seat = surface('qseat', '#232427', .72, 0, grime=.3, bump=.2, bump_scale=170)
yellow = surface('qyellow', '#dba514', .46, 0, wear=.9, rust=.35, grime=.6, scrape=.35)
engine = surface('qengine', '#55585b', .5, .6, grime=.6, rust=.15)
white = surface('qwhite', '#d8d9d6', .4, 0, wear=.2, grime=.45)
lens = simple('lens_head', '#fff1d6', .12, emit=.6)
tail = simple('lens_tail', '#b01810', .25, emit=.3)
WX, FF, FR, R = .47, .66, -.62, .32
B, H = 'body', 'bars'
PARTS = {B: ((0, 0, 0), None), H: ((0, .28, .92), B), 'plow_arm': ((0, .30, .30), B), 'plow': ((0, 1.24, .22), 'plow_arm'),
         'cam_cab': ((0, -.18, 1.42), B), 'cam_blade': ((.5, .55, 1.15), B), 'light_head': ((0, .90, .78), B), 'light_rear': ((0, -1.06, .72), B), 'light_work': ((0, .92, .80), B)}
for n, x, f in (('wheel_FL', WX, FF), ('wheel_FR', -WX, FF), ('wheel_RL', WX, FR), ('wheel_RR', -WX, FR)): PARTS[n] = ((x, f, R), B)
for n, x, f, s in (('wheel_FL', WX, FF, 1), ('wheel_FR', -WX, FF, -1), ('wheel_RL', WX, FR, 1), ('wheel_RR', -WX, FR, -1)):
    w = .21 if f > 0 else .26
    tyre((x, f, R - .012), R - .022, w, n, rubber, steel, s, 0, chrome, rr=.50, verts=40)
    for i in range(16):
        for k in (-1, 1):
            a = 2 * math.pi * (i + (.5 if k > 0 else 0)) / 16
            o = box((w * .50, .042, .032), (0, 0, R - .012), rubber, n, rot=(0, 0, 30 * k), bevel=.004, seg=1)
            o.data.transform(Matrix.Translation(P(x + k * w * .23, f, R)) @ Matrix.Rotation(a, 4, 'X'))
# frame tubes, engine and axles
for s in (-1, 1):
    tube([(s * .17, .92, .46), (s * .18, .60, .32), (s * .18, -.55, .32), (s * .17, -.92, .52)], .021, black, B, 9, .1)
    tube([(s * .17, .92, .46), (s * .15, .70, .70), (s * .12, .10, .74), (s * .15, -.62, .70), (s * .17, -.92, .52)], .019, black, B, 9, .1)
    for f in (FF, FR):
        for df in (-.11, .11): tube([(s * .17, f + df, .34), (s * (WX - .10), f, .30)], .016, black, B, 8, 0)
        for df in (-.09, .09): tube([(s * .16, f + df, .52), (s * (WX - .10), f, .42)], .014, black, B, 8, 0)
        cyl(.018, (s * .10, f, .34), (s * (WX - .06), f, R), steel, B, 10)
        lathe([(0, 0), (.075, 0), (.075, .05), (.05, .07), (0, .07)], (s * (WX - .14), f, R), (s, 0, 0), engine, B, 18)
        ram((s * (WX - .14), f, .36), (s * .20, f - .03 if f > 0 else f + .03, .74), .026, black, chrome, B)
        lathe([(.044 if i % 2 else .034, .03 * i) for i in range(9)], (s * (WX - .17), f, .42), (-s * .32, 0, .92), yellow, B, 14)
    # foot wells with a grippy floor
    box((.24, .46, .018), (s * .33, .02, .30), black, B, bevel=.006)
    for i in range(7): box((.20, .012, .012), (s * .33, -.16 + i * .06, .313), steel, B, bevel=.002, seg=1)
    tube([(s * .45, .30, .36), (s * .46, .10, .29), (s * .46, -.14, .29), (s * .45, -.34, .38)], .014, black, B, 8, .05)
box((.30, .52, .30), (0, .02, .45), engine, B, bevel=.04, seg=3)
for i in range(6): box((.33, .012, .18), (0, .18 - i * .045, .50), engine, B, bevel=.003, seg=1)
lathe([(0, 0), (.11, 0), (.12, .015), (.10, .05), (0, .055)], (.15, -.02, .42), (1, 0, 0), black, B, 24)
lathe([(0, 0), (.10, 0), (.10, .03), (0, .04)], (-.15, .05, .42), (-1, 0, 0), steel, B, 24)
tube([(-.10, .22, .48), (-.20, .24, .40), (-.22, -.30, .44), (-.17, -.62, .56)], .020, steel, B, 9, .08)
cyl(.062, (-.17, -.56, .57), (-.19, -1.00, .62), steel, B, 18, .01)
cyl(.02, (-.19, -1.0, .62), (-.19, -1.05, .62), black, B, 10)
# bodywork: nose, tank, seat and mudguards swept over every wheel
def skin(rows, mat, sm=46, part=B, bev=0): loft(rows, mat, part, bev, sm)
def ring(f, w, z0, z1, k=.55, n=18):
    r = []
    for i in range(n):
        a = i / n * 2 * math.pi; c, s = math.cos(a), math.sin(a)
        r.append((math.copysign(abs(c) ** k, c) * w, f, (z0 + z1) / 2 + math.copysign(abs(s) ** k, s) * (z1 - z0) / 2))
    return r
loft([ring(1.00, .13, .58, .68), ring(.94, .20, .55, .76), ring(.80, .23, .54, .85), ring(.60, .20, .58, .91), ring(.42, .15, .64, .93), ring(.30, .11, .68, .91)], paint, B, .006, 44, closed=True)
loft([ring(.34, .09, .66, .90), ring(.22, .15, .64, .92), ring(.04, .165, .62, .90), ring(-.10, .14, .62, .82), ring(-.16, .10, .62, .76)], paint, B, .006, 44, closed=True)
loft([ring(-.02, .10, .64, .83, .5), ring(-.12, .15, .62, .82, .42), ring(-.36, .175, .60, .795, .38), ring(-.62, .18, .60, .82, .38), ring(-.80, .17, .62, .84, .42), ring(-.86, .13, .66, .81, .5)], seat, B, .008, 44, closed=True)
for f in (-.24, -.42, -.60): tube([(-.17, f, .66), (-.155, f, .785), (0, f, .80), (.155, f, .785), (.17, f, .66)], .0045, black, B, 5, .03)
lathe([(0, 0), (.042, 0), (.046, .012), (.040, .026), (0, .028)], (0, .14, .912), (0, 0, 1), black, B, 20)
for s in (-1, 1):
    for fc, a0, a1, in_ in ((FF, 22, 166, .18), (FR, 14, 158, .165)):
        rows = []
        for k in range(17):
            a = math.radians(a0 + (a1 - a0) * k / 16); r = R + .10
            rows.append([(s * x, fc + math.cos(a) * (r + e), R + math.sin(a) * (r + e) * .97) for x, e in ((in_, .035), (.32, .03), (.48, .012), (.575, -.012), (.60, -.055), (.585, -.055), (.56, -.03), (.48, -.006), (.32, .012), (in_, .018))])
        loft(rows, paint, B, .003, 50, closed=True)
        rim_ = [(s * .60, fc + math.cos(math.radians(a0 + (a1 - a0) * k / 16)) * (R + .045), R + math.sin(math.radians(a0 + (a1 - a0) * k / 16)) * (R + .045) * .97) for k in range(17)]
        tube(rim_, .012, black, B, 7, 0)
    # light pods, louvres and the name
    box((.15, .07, .085), (s * .125, .955, .70), black, B, rot=(-22, 0, s * -14), bevel=.022, seg=3)
    box((.118, .05, .058), (s * .127, .978, .704), lens, B, rot=(-22, 0, s * -14), bevel=.018, seg=3)
    box((.09, .03, .05), (s * .16, -1.0, .70), tail, B, bevel=.012)
    for i in range(4): box((.012, .09, .010), (s * .224, .76 - i * .012, .66 + i * .030), black, B, rot=(12, 0, 0), bevel=.003, seg=1)
    text('MARTEN 500', .050, (s * .170, .04, .735), (s, 0, .1), (0, 0, 1), white, B, .004, spacing=1.1)
# racks front and back, bumper, hitch
for f0, f1, z, w in ((.94, .46, .965, .34), (-.60, -1.10, .90, .36)):
    tube([(-w, f0, z), (w, f0, z), (w, f1, z), (-w, f1, z)], .012, black, B, 8, .05, cyclic=True)
    for i in range(1, 6): tube([(-w + 2 * w * i / 6, f0, z), (-w + 2 * w * i / 6, f1, z)], .008, black, B, 6, 0)
    for s in (-1, 1):
        for f in (f0 * .97, f1 * .97 + .02): tube([(s * w * .6, f, z), (s * .14, f * .92, z - .14)], .009, black, B, 6, 0)
tube([(-.15, .90, .44), (-.20, 1.03, .48), (-.20, 1.05, .74), (.20, 1.05, .74), (.20, 1.03, .48), (.15, .90, .44)], .017, black, B, 9, .06)
tube([(-.20, 1.045, .60), (.20, 1.045, .60)], .013, black, B, 8, 0)
box((.07, .18, .05), (0, -1.02, .38), steel, B, bevel=.008)
lathe([(0, 0), (.018, 0), (.018, .03), (.026, .045), (.026, .06), (0, .078)], (0, -1.08, .405), (0, 0, 1), chrome, B, 14)
# winch and its rope to the plow
box((.24, .10, .09), (0, .97, .40), black, B, bevel=.015); cyl(.035, (-.06, 1.0, .40), (.06, 1.0, .40), steel, B, 14)
# strapped on the back rack: a shovel and a rolled tarp
cyl(.055, (-.25, -.98, .955), (.25, -.98, .955), surface('qtarp', '#a5562a', .85, 0, grime=.35, bump=.25, bump_scale=120), B, 16, .012)
for x in (-.14, .14): tube([(x, -.92, .91), (x, -.92, 1.0), (x, -1.04, 1.0), (x, -1.04, .91)], .006, black, B, 5, .02)
# handlebar
tube([(0, .44, .70), (0, .28, 1.02)], .020, black, H, 9, 0)
tube([(-.37, .12, 1.08), (-.17, .23, 1.10), (.17, .23, 1.10), (.37, .12, 1.08)], .012, black, H, 9, .05)
box((.15, .10, .05), (0, .27, 1.10), black, H, rot=(28, 0, 0), bevel=.018, seg=3)
lathe([(0, 0), (.034, 0), (.038, .008), (.034, .014), (0, .012)], (0, .255, 1.125), (0, -.5, .86), chrome, H, 22)
for s in (-1, 1):
    cyl(.018, (s * .26, .175, 1.09), (s * .385, .112, 1.08), rubber, H, 12, .004)
    tube([(s * .24, .22, 1.09), (s * .36, .165, 1.07)], .006, chrome, H, 6, 0)
    loft([[(s * (.245 + .15 * u), .245 - .085 * u + .05 * math.sin(u * math.pi), 1.045 + z * (1 - .25 * abs(2 * u - 1))) for u in [i / 8 for i in range(9)]] for z in (-.05, 0, .05)], black, H, .006, 60)
# the plow: push tubes under the nose, a curved blade with ribs, a steel edge and skid shoes
PA, PL = 'plow_arm', 'plow'
for s in (-1, 1): tube([(s * .15, .30, .29), (s * .17, .86, .20), (s * .30, 1.16, .20)], .020, black, PA, 9, .08)
tube([(-.30, 1.14, .20), (.30, 1.14, .20)], .022, black, PA, 9, 0)
cyl(.03, (0, 1.16, .13), (0, 1.16, .30), steel, PA, 14)
HW = .70
prof = [(1.33 + .11 * ((1 - 2 * u) ** 2) - .05, .012 + .47 * u) for u in [i / 10 for i in range(11)]]
loft([[(x, f, z) for f, z in prof] + [(x, f - .014, z) for f, z in reversed(prof)] for x in [-HW + 2 * HW * i / 10 for i in range(11)]], yellow, PL, .003, 46, closed=True)
for x in (-.66, -.33, 0, .33, .66): prism([(1.25, .03), (1.29, .06), (1.27, .24), (1.30, .46), (1.24, .44), (1.21, .24)], x - .008, x + .008, yellow, PL, .003)
tube([(-HW, 1.375, .485), (HW, 1.375, .485)], .014, yellow, PL, 8, 0)
box((2 * HW + .01, .012, .075), (0, 1.387, .042), steel, PL, rot=(-20, 0, 0), bevel=.003)
bolts([(x * .2, 1.397, .055) for x in range(-3, 4)], (0, 1, .2), .010, steel, PL)
for s in (-1, 1):
    cyl(.012, (s * .42, 1.25, .02), (s * .42, 1.25, .18), steel, PL, 10)
    lathe([(0, 0), (.05, 0), (.055, .012), (.02, .022), (0, .022)], (s * .42, 1.25, .002), (0, 0, 1), steel, PL, 18)
    ram((s * .06, 1.16, .22), (s * .36, 1.26, .22), .014, black, chrome, PL)
    tube([(s * HW, 1.37, .48), (s * HW, 1.37, .72)], .006, simple('marker', '#e8641c', .5), PL, 6, 0)
text('MARTEN', .09, (0, 1.290, .27), (0, 1, .0), (0, 0, 1), black, PL, .004, spacing=1.2)
made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]; studio()
    V = {'front': ((2.4, 3.3, 1.5), (0, .2, .55), 45), 'side': ((4.2, .2, 1.0), (0, .15, .55), 45), 'back': ((-2.3, -3.0, 1.6), (0, -.1, .55), 45)}
    for v in [v for v in V if v in A] or list(V): shot(f'{d}/quad_{v}.jpg', *V[v][:2], lens=V[v][2], samples=10)
elif 'bake' in A:
    bake('quad', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 1024, apart=True); export('quad')
