"""The guest shuttle, and a pallet of food for the lodge. Original designs. blender -b --factory-startup --python fleet.py -- [review DIR [views]] [bake] [size N]
The bus is 10.4 m long and 2.5 m wide; its doors are on its right (x < 0). The pallet takes forks from both ends, tops 5 to 11 cm up.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
A = args(); reset()
green = surface('bgreen', '#28564a', .32, 0, wear=.12, grime=.55, low=.75)
cream = surface('bcream', '#d8cdb2', .36, 0, wear=.1, grime=.5, low=.5)
orange = surface('borange', '#c9641f', .36, 0, grime=.45)
trim = surface('btrim', '#191b1d', .6, 0, grime=.4, bump=.1, bump_scale=260, low=.4)
rubber = surface('brubber', '#18181a', .88, 0, grime=.45, bump=.2, bump_scale=130, low=.6)
steel = surface('bsteel', '#9da1a4', .36, .85, grime=.45, rust=.1)
wood = surface('pwood', '#a98556', .8, 0, grime=.45, wood=True)
card = surface('pcard', '#a87c4d', .85, 0, grime=.25, bump=.1, bump_scale=200)
card2 = surface('pcard2', '#8f6a42', .85, 0, grime=.3, bump=.1, bump_scale=200)
sack = surface('psack', '#d8cdb4', .9, 0, grime=.3, bump=.3, bump_scale=140)
ink = surface('pink', '#3a2b1e', .8, 0)
produce = surface('pgreen', '#4e7a35', .6, 0, grime=.2)
glass = simple('glass', '#10171d', .06, 0)
lens = simple('lens_head', '#fff1d6', .12, emit=.6); tail = simple('lens_red', '#b01810', .25)
K = 'bus'; PARTS = {K: ((0, 0, 0), None), 'pallet': ((0, 0, 0), None), 'dock': ((0, 0, 0), None), 'crate': ((0, 0, 0), None)}
L0, L1, HW, R = 5.2, -5.2, 1.24, .47
WF, WR = 2.72, -2.55
# body: one lofted shell with a raked nose and rounded roof edges, cream above the belt line
def sec(w, z0, z1, rr=.22, n=6):
    o = [(w - .02, z0), (w, z0 + .06), (w, .98), (w - .005, 1.30), (w - .03, z1 - rr)]
    o += [(w - .03 - rr + rr * math.cos(a), z1 - rr + rr * math.sin(a)) for a in [math.pi / 2 * i / n for i in range(1, n + 1)]]
    return o
ST = [(5.20, 1.10, .46, 2.55), (5.16, 1.18, .40, 2.72), (5.02, 1.225, .36, 2.86), (4.75, HW, .34, 2.93), (3.4, HW, .34, 2.95), (-4.7, HW, .34, 2.95), (-5.02, 1.225, .36, 2.92), (-5.16, 1.18, .42, 2.82), (-5.20, 1.10, .50, 2.68)]
def half(lo, hi, mat, out=0):
    rows = []
    for f, w, z0, z1 in ST:
        s = sec(w + out, z0, z1); pts = [(x, max(lo, min(hi, z))) for x, z in s]
        rows.append([(x, f, z) for x, z in pts] + [(-x, f, z) for x, z in reversed(pts)])
    loft(rows, mat, K, .010, 40, closed=True)
half(.3, 1.32, green); half(1.30, 3.2, cream)
# stripes that sweep up towards the back, and the name of the hill
for s in (-1, 1):
    for z, h, m in ((1.16, .10, orange), (1.03, .045, cream)):
        box((.012, 9.5, h), (s * (HW + .003), 0, z + h / 2), m, K, bevel=.002, seg=1)
    text('TIDELINE MOUNTAIN', .30 if s > 0 else .205, (s * (HW + .006), .2 if s > 0 else 1.06, .68), (s, 0, 0), (0, 0, 1), cream, K, .005, spacing=1.05)
    # windows in a dark band, with slim posts and a sliding pane line
    f0, f1, z0, z1 = 3.72, -4.72, 1.42, 2.44
    plate([(s * (HW - .002), f0 + .05, z0 - .04), (s * (HW - .002), f1 - .05, z0 - .04), (s * (HW - .026), f1 - .05, z1 + .04), (s * (HW - .026), f0 + .05, z1 + .04)], .012, trim, K, .004)
    n = 7
    for i in range(n):
        if s < 0 and i == 3: continue
        a = f0 - (f0 - f1) * i / n - .045; b = f0 - (f0 - f1) * (i + 1) / n + .045
        plate([(s * (HW + .006), a, z0), (s * (HW + .006), b, z0), (s * (HW - .018), b, z1), (s * (HW - .018), a, z1)], .008, glass, K, .003)
        plate([(s * (HW + .012), a, 2.10), (s * (HW + .012), b, 2.10), (s * (HW + .010), b, 2.13), (s * (HW + .010), a, 2.13)], .008, trim, K, 0)
    # wheels, arches, skirts with locker doors
    for f in (WF, WR):
        cyl(R + .09, (s * (HW - .34), f, R), (s * (HW + .003), f, R), trim, K, 36, 0)
        for x in (HW - .10,): tyre((s * x, f, R - .01), R - .015, .28, K, rubber, steel, s, 14, steel, rr=.58, verts=36)
        tube([(s * (HW + .006), f + math.cos(a) * (R + .11), R + math.sin(a) * (R + .11)) for a in [math.pi * i / 14 for i in range(15)]], .024, trim, K, 7, 0)
    for a, b in ((1.95, .85), (.75, -.35), (-.45, -1.55)):
        tube([(s * (HW + .003), a, .42), (s * (HW + .003), b, .42), (s * (HW + .003), b, .96), (s * (HW + .003), a, .96)], .006, trim, K, 5, .03, cyclic=True); box((.02, .12, .04), (s * (HW + .010), (a + b) / 2, .90), steel, K, bevel=.006)
    box((.03, 9.6, .05), (s * (HW - .005), 0, .36), trim, K, bevel=.008)
    for f in (3.9, .3, -3.4): box((.02, .09, .04), (s * (HW + .006), f, .50), simple('lens_lamp_b', '#f08a10', .2, emit=.3), K, bevel=.006)
    # mirrors on long arms
    tube([(s * 1.16, 5.02, 2.62), (s * 1.42, 5.34, 2.58), (s * 1.44, 5.36, 2.30)], .018, trim, K, 8, .06); box((.22, .09, .42), (s * 1.44, 5.37, 2.10), trim, K, bevel=.035, seg=3); plate([(s * 1.35, 5.318, 1.93), (s * 1.53, 5.318, 1.93), (s * 1.53, 5.318, 2.27), (s * 1.35, 5.318, 2.27)], .005, steel, K, 0)
# doors on the right: two glazed leaves, front and middle
for fc in (4.18, -.50):
    plate([(-(HW + .008), fc + .46, .44), (-(HW + .008), fc - .46, .44), (-(HW - .016), fc - .46, 2.46), (-(HW - .016), fc + .46, 2.46)], .014, trim, K, .004)
    for a, b in ((.43, .02), (-.02, -.43)):
        plate([(-(HW + .018), fc + a, .62), (-(HW + .018), fc + b, .62), (-(HW - .006), fc + b, 2.38), (-(HW - .006), fc + a, 2.38)], .008, glass, K, .003); tube([(-(HW + .03), fc + (b if a > 0 else a) + (.06 if a > 0 else -.06), 1.05), (-(HW + .03), fc + (b if a > 0 else a) + (.06 if a > 0 else -.06), 1.75)], .012, steel, K, 7, 0)
    box((.10, .90, .05), (-(HW - .01), fc, .38), steel, K, bevel=.008)
# windscreen in two panes, destination sign, lamps, bumper, wipers
rake = lambda z: 5.214
for s in (-1, 1):
    plate([(s * .025, rake(1.28) + .012, 1.28), (s * 1.05, rake(1.28) + .006, 1.28), (s * 1.02, rake(2.34) + .006, 2.34), (s * .025, rake(2.34) + .012, 2.34)], .012, glass, K, .004)
    tube([(s * .30, 5.235, 1.24), (s * .34, 5.24, 1.60), (s * .30, 5.24, 1.98)], .009, trim, K, 6, .03); plate([(s * .325, 5.236, 1.46), (s * .345, 5.236, 1.46), (s * .315, 5.236, 2.12), (s * .295, 5.236, 2.12)], .010, rubber, K, 0)
    box((.42, .07, .22), (s * .82, 5.185, .84), trim, K, rot=(0, 0, s * -8), bevel=.05, seg=3)
    for x in (.74, .92): lathe([(0, .014), (.066, .008), (.074, 0), (.074, -.02)], (s * x, 5.222 - (.016 if x > .8 else 0), .84), (0, 1, 0), lens, K, 24)
    cyl(.05, (s * .80, 5.20, .50), (s * .80, 5.245, .50), lens, K, 16, .004); box((.16, .05, .34), (s * 1.03, -5.19, 1.05), tail, K, bevel=.02); box((.12, .04, .10), (s * 1.03, -5.20, 1.32), simple('lens_lamp_b', '#f08a10', .2, emit=.3), K, bevel=.012)
box((1.36, .06, .15), (0, 5.20, 2.455), trim, K, bevel=.02)
text('TIDELINE', .125, (0, 5.233, 2.455), (0, 1, 0), (0, 0, 1), simple('lens_lamp_s', '#ffb54a', .3, emit=.8), K, .004, spacing=1.15)
prism([(5.10, .30), (5.30, .34), (5.32, .56), (5.24, .64), (5.10, .64)], -1.17, 1.17, trim, K, .03, 3)
for i in range(4): box((1.00, .03, .018), (0, 5.212, .74 + i * .075), steel, K, bevel=.004)
# back: window, engine louvres, plate, bumper and a ski box
plate([(-.92, -5.212, 1.78), (.92, -5.212, 1.78), (.90, -5.212, 2.50), (-.90, -5.212, 2.50)], .012, glass, K, .004)
for i in range(7): box((1.30, .03, .02), (0, -5.212, .78 + i * .065), trim, K, rot=(20, 0, 0), bevel=.004, seg=1)
prism([(-5.10, .32), (-5.28, .36), (-5.30, .56), (-5.22, .62), (-5.10, .62)], -1.16, 1.16, trim, K, .03, 3)
for s in (-1, 1): box((.50, .32, 1.10), (s * .50, -5.40, 1.14), trim, K, bevel=.04, seg=3); box((.44, .02, 1.00), (s * .50, -5.566, 1.14), green, K, bevel=.012)
# roof: hatches, air unit, rails with skis strapped on
for f in (3.0, -2.2): box((.70, .70, .07), (0, f, 2.97), cream, K, bevel=.025)
prism([(-3.0, 2.94), (-3.1, 3.12), (-4.3, 3.16), (-4.5, 2.94)], -.70, .70, cream, K, .05, 3)
for s in (-1, 1): tube([(s * .86, 2.2, 2.96), (s * .86, 2.2, 3.07), (s * .86, -1.5, 3.07), (s * .86, -1.5, 2.96)], .018, steel, K, 8, .05)
for f in (1.8, .4, -1.1): tube([(-.86, f, 3.07), (.86, f, 3.07)], .016, steel, K, 7, 0)
import random
random.seed(4)
cols = [surface(f'bski{i}', c, .35, 0, grime=.15) for i, c in enumerate(('#b0332a', '#2f5d8c', '#d9dcdc', '#d09a2a'))]
for i in range(11):
    x = -.72 + i * .144; f = .35 + random.uniform(-.25, .25); m = cols[i % 4]
    for d in (-.028, .028): prism([(f + .86, 3.09), (f + .94, 3.15), (f + .92, 3.16), (f + .84, 3.10), (f - .84, 3.10), (f - .84, 3.09)], x + d - .024, x + d + .024, m, K, .003, 1)
# ---- pallet: boards, blocks, and a week's food strapped on
Q = 'pallet'
for x in (-.55, 0, .55):
    for f in (-.44, 0, .44): box((.10, .12, .085), (x, f, .062), wood, Q, bevel=.006)
    box((.10, 1.0, .020), (x, 0, .010), wood, Q, bevel=.004); box((.10, 1.0, .020), (x, 0, .114), wood, Q, bevel=.004)
for i in range(7): box((1.20, .10, .020), (0, -.45 + i * .15, .134), wood, Q, bevel=.004)
def carton(x, f, z, w, d, h, m, word, rot=0):
    box((w, d, h), (x, f, z + h / 2), m, Q, rot=(0, 0, rot), bevel=.008); plate([(x - w / 2, f - .025, z + h + .002), (x + w / 2, f - .025, z + h + .002), (x + w / 2, f + .025, z + h + .002), (x - w / 2, f + .025, z + h + .002)], .002, cream, Q, 0)
    for sgn in (-1, 1): text(word, min(.075, w / len(word) * 1.3), (x, f + sgn * (d / 2 + .001), z + h * .55), (0, sgn, 0), (0, 0, 1), ink, Q, .002)
Z = .146
for i, w in enumerate(('SOUP', 'BUNS', 'COCOA')): carton(-.39 + i * .39, -.245, Z, .375, .46, .34, card if i % 2 else card2, w)
for i, w in enumerate(('CHEESE', 'PASTA')): carton(-.30 + i * .585, .245, Z, .57, .46, .34, card2 if i else card, w)
for i, w in enumerate(('CHILI', 'FRIES')): carton(-.30 + i * .58, -.245, Z + .345, .555, .45, .30, card if i else card2, w)
# a crate of greens, and two sacks of flour
for f in (.03, .45): box((.56, .018, .22), (-.29, f, Z + .345 + .11), wood, Q, bevel=.003)
for x in (-.565, -.015): box((.018, .42, .22), (x, .24, Z + .345 + .11), wood, Q, bevel=.003)
box((.53, .40, .12), (-.29, .24, Z + .42), wood, Q, bevel=.003)
for i in range(14):
    o = lathe([(0, -.05), (.05, -.03), (.068, .01), (.05, .05), (0, .065)], (-.50 + (i % 5) * .105, .11 + (i // 5) * .125, Z + .535 + (i % 3) * .012), (random.uniform(-.3, .3), random.uniform(-.3, .3), 1), (produce, orange)[i % 3 == 1], Q, 12)
for k, (x, z) in enumerate(((.28, Z + .345), (.30, Z + .48))):
    rows = []
    for i in range(9):
        u = -1 + i / 4; w = .22 * (1 - abs(u) ** 4 * .25); h = .075 * (1 - abs(u) ** 5)
        rows.append([(x + u * .28, .24 + math.cos(a) * w, z + .075 + math.sin(a) * h * (1.0 if math.sin(a) > 0 else .95)) for a in [2 * math.pi * j / 16 for j in range(16)]])
    loft(rows, sack, Q, .004, 50, closed=True)
text('FLOUR', .085, (.30, .24, Z + .632), (0, 0, 1), (0, 1, 0), ink, Q, .002)
for x in (-.34, .34): tube([(x, -.50, .13), (x, -.487, Z + .65), (x, .0, Z + .66), (x, .48, Z + .655), (x, .50, .13)], .007, trim, Q, 5, .04)
# the delivery door on the back of the lodge: it hangs on a wall at f = 0 and faces +f, with the ground at z = 0
D = 'dock'; lamp = simple('lens_lamp_d', '#fff1d6', .2, emit=.6)
for i in range(16): box((.136, .05, 2.5), (-1.02 + i * .136, .03, 1.35), wood if i % 3 else card2, D, bevel=.006, seg=1)
for s in (-1, 1): box((.16, .16, 2.62), (s * .72, .08, 1.36), card2, D, bevel=.014)
box((1.9, .20, .18), (0, .09, 2.72), card2, D, bevel=.014); box((1.28, .09, 2.36), (0, .09, 1.30), green, D, bevel=.014)
for z in (.55, 1.25): box((1.0, .03, .5), (0, .14, z), green, D, bevel=.02)
box((.56, .03, .5), (0, .14, 1.98), glass, D, bevel=.004)
for s in (-1, 1): box((.05, .05, .58), (s * .30, .145, 1.98), cream, D, bevel=.006)
for z in (1.70, 2.26): box((.66, .05, .05), (0, .145, z), cream, D, bevel=.006)
tube([(.48, .135, 1.12), (.48, .22, 1.12), (.48, .22, 1.42), (.48, .135, 1.42)], .014, steel, D, 8, .03); box((1.2, .02, .24), (0, .145, .26), steel, D, bevel=.004)
plate([(-1.15, .02, 3.36), (1.15, .02, 3.36), (1.15, 1.25, 2.98), (-1.15, 1.25, 2.98)], .05, green, D, .012)
for s in (-1, 1):
    tube([(s * .98, .06, 2.45), (s * .98, 1.08, 2.98)], .035, card2, D, 6, 0); box((.07, 1.2, .07), (s * .98, .62, 3.10), card2, D, rot=(17, 0, 0), bevel=.01)
    for z in (.45, .75): box((.16, .14, .24), (s * 1.02, .10, z), rubber, D, bevel=.02)
box((1.34, .05, .28), (0, .21, 2.74), cream, D, bevel=.01); text('DELIVERIES', .17, (0, .24, 2.74), (0, 1, 0), (0, 0, 1), green, D, .005, spacing=1.05)
lathe([(.02, .10), (.05, .09), (.13, .0), (.12, .0), (.03, .06)], (.9, .22, 2.36), (0, 0, 1), trim, D, 18); lathe([(0, -.04), (.035, -.02), (.045, .01), (0, .05)], (.9, .22, 2.37), (0, 0, 1), lamp, D, 12); tube([(.9, .05, 2.44), (.9, .22, 2.52), (.9, .22, 2.46)], .013, trim, D, 6, .03)
box((1.9, 1.5, .10), (0, .85, .03), wood, D, bevel=.01)
# a case of food, as it stands on the kitchen shelves
C = 'crate'
box((.40, .32, .27), (0, 0, .135), card, C, bevel=.008); box((.404, .05, .002), (0, 0, .271), cream, C, bevel=0); box((.05, .002, .06), (0, .161, .24), cream, C, bevel=0)
box((.16, .004, .10), (-.08, .161, .13), cream, C, bevel=0); box((.10, .005, .016), (-.09, .162, .15), ink, C, bevel=0); box((.06, .005, .012), (-.11, .162, .115), ink, C, bevel=0); box((.05, .005, .05), (.12, .161, .10), orange, C, bevel=0)
made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]; made['pallet'].location = P(4.5, 4.0, 0); made['dock'].location = P(-5, 0, 0); made['crate'].location = P(-4.2, 2.2, 0); studio()
    V = {'bus': ((-8.6, 9.4, 3.0), (0, .4, 1.35), 42), 'busback': ((8.0, -10.5, 3.2), (0, -.4, 1.35), 42), 'pallet': ((6.3, 6.4, 1.5), (4.5, 4.0, .42), 50), 'dock': ((-8.0, 5.4, 2.0), (-5, .3, 1.55), 40)}
    for v in [v for v in V if v in A] or list(V): shot(f'{d}/fleet_{v}.jpg', *V[v][:2], lens=V[v][2], samples=10)
elif 'bake' in A:
    bake('fleet', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 2048, apart=True); export('fleet')
