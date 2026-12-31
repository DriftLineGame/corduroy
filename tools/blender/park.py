"""Terrain park: a box, a flat rail, a kinked rail, and the bamboo poles that mark a jump.

blender -b --factory-startup --python park.py -- [review DIR [views]] [bake] [size N]
Each stands on z = 0 with its middle at the origin and runs along f. Deck heights match FEATURE in src/resort/park.ts.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
reset()
steel = surface('ksteel', '#8b9092', .32, .9, wear=.35, rust=.3, grime=.35, under='#c3c7c9', under_metal=1)
frame = surface('kframe', '#26292c', .55, .2, wear=.5, rust=.35, grime=.5)
sheet = surface('ksheet', '#dfe3e4', .28, 0, wear=.35, grime=.35, under='#aeb4b6')
orange = surface('korange', '#e0571c', .42, 0, wear=.5, rust=.12, grime=.35)
teal = surface('kteal', '#157f86', .42, 0, wear=.5, rust=.2, grime=.35)
bamboo = surface('kbamboo', '#d8761f', .6, 0, wear=.3, grime=.4, low=.4)
band = surface('kband', '#1a4f9c', .7, 0, grime=.3)
PARTS = {}
def part(n):
    PARTS[n] = ((0, 0, 0), None)
    return n


# box: a plastic sheet between steel edges on a plywood and steel frame, 6 m
B = part('box'); H = .40
box((.50, 6.0, .024), (0, 0, H - .014), sheet, B, bevel=.004)
for x in (-1, 1):
    cyl(.026, (x * .275, -3.0, H - .022), (x * .275, 3.0, H - .022), steel, B, 14, .004)
    box((.03, 5.96, .24), (x * .262, 0, H - .16), orange, B, bevel=.006)
    for i in range(7):
        cyl(.012, (x * .276, -2.7 + i * .9, H - .10), (x * .286, -2.7 + i * .9, H - .10), steel, B, 8, .002)
for y in (-2.985, 2.985):
    box((.50, .03, .24), (0, y, H - .16), orange, B, bevel=.006)
for i in range(4):
    y = -2.6 + i * 5.2 / 3
    box((.50, .06, .06), (0, y, H - .30), frame, B, bevel=.006)
    for x in (-1, 1):
        box((.06, .06, .60), (x * .22, y, -.05), frame, B, bevel=.006)

# rails: round pipe on welded legs with feet, two leg frames shown above the snow
def rail(name, pts, paint):
    R = part(name); r = .06
    tube([(0, y, z - r) for y, z in pts], r, steel, R, 18, .25, 6)
    for (y, z) in (pts[0], pts[-1]):
        s = 1 if y > 0 else -1
        tube([(0, y, z - r), (0, y + s * .22, z - r - .06), (0, y + s * .34, z - r - .30), (0, y + s * .34, -.4)], r, steel, R, 18, .14, 6)
    L = pts[-1][0] - pts[0][0]; n = max(3, round(L / 1.9))
    def top(y):
        for (a, u), (b, v) in zip(pts, pts[1:]):
            if y <= b: return u + (v - u) * (y - a) / (b - a)
    leg = []
    for i in range(n):
        y = pts[0][0] + .7 + (L - 1.4) * i / (n - 1); t = top(y) - .10; leg.append((y, t))
        tube([(-.34, y, -.35), (-.05, y, t)], .03, paint, R, 10, 0)
        tube([(.34, y, -.35), (.05, y, t)], .03, paint, R, 10, 0)
        box((.16, .09, .02), (0, y, t + .005), frame, R, bevel=.004)
        cyl(.022, (-.22, y, .02), (.22, y, .02), paint, R, 10, .003)
    for (a, u), (b, v) in zip(leg, leg[1:]):
        cyl(.018, (0, a, .06), (0, b, .06), paint, R, 8, 0)
rail('rail', [(-4, .50), (4, .50)], teal)
rail('kink', [(-6, .45), (-2.04, .45), (1.2, 1.0), (6, .45)], orange)

# marker pole: bamboo with taped bands
P_ = part('pole')
tube([(0, 0, -.4), (.01, 0, .7), (.03, .01, 1.75)], .017, bamboo, P_, 9, .5, 5)
for z in (.35, .8, 1.25):
    lathe([(.0172, -.012), (.022, 0), (.0172, .012)], (.006, 0, z), (0, 0, 1), bamboo, P_, 10)
for z in (1.45, 1.6):
    lathe([(.018, -.045), (.0215, -.045), (.0215, .045), (.018, .045)], (.024, .006, z), (0, 0, 1), band, P_, 10)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]
    for n, x in (('box', -2.4), ('rail', 0), ('kink', 2.6), ('pole', -3.4)):
        made[n].location = P(x, 0, 0)
    studio('night' in A)
    views = {'park': ((7.5, 8.5, 3.0), (0, 0, .3), 40), 'close': ((-4.6, 5.2, 1.4), (-1.6, 1.6, .3), 45)}
    for v in [v for v in views if v in A] or list(views):
        shot(f'{d}/park_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10)
elif 'bake' in A:
    bake('park', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 1024, apart=True)
    export('park')
