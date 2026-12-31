"""Small gear and guest cars: two snow guns, hydrant, light tower, three cars, and the mulcher drum and winch that bolt onto a snowcat.

blender -b --factory-startup --python props.py -- [review DIR [views]] [bake] [size N]
Every part stands on z = 0 at its own origin and faces +f. Heads that turn have their origin on the pivot.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
reset()
yellow = surface('pyellow', '#d59a1c', .45, 0, wear=.7, rust=.45, grime=.6, low=.4)
blue = surface('pblue', '#2b6fa8', .4, 0, wear=.25, grime=.35, low=.3)
galv = surface('pgalv', '#8d9294', .5, .75, wear=.2, rust=.3, grime=.5, under='#a9adb0', under_metal=1)
steel = surface('psteel', '#7d8184', .42, .9, wear=.3, rust=.35, grime=.5, under='#b8bbbd', under_metal=1)
dark = surface('pdark', '#232629', .6, .1, wear=.4, rust=.3, grime=.5)
rubber = surface('prubber', '#19191b', .85, 0, grime=.4, bump=.25, bump_scale=130, low=.45)
red = surface('pred', '#b3341f', .45, 0, wear=.6, rust=.4, grime=.5)
carpaint = surface('cpaint', '#d9dadb', .3, .05, grime=.45, low=.9)
trimm = surface('ctrim', '#1b1d20', .55, 0, grime=.4, low=.5)
rimm = surface('crim', '#a7abae', .35, .8, grime=.6, low=.4)
cloth = surface('ccloth', '#3a3b3f', .9, 0, grime=.3)
glass = simple('glass', '#20292f', .05, 0)
lens = simple('lens_lamp', '#fff1d6', .15, emit=.6)
tail = simple('lens_red', '#b01810', .25)
PARTS = {}
def part(n, piv=(0, 0, 0), parent=None):
    PARTS[n] = (piv, parent)
    return n


def wheel(c, r, w, p, side):
    tyre(c, r, w, p, rubber, rimm if p.startswith('car') else steel, side, lugs=0, verts=28)


# ---------------------------------------------------------------- snow gun: a big ducted fan on a towable frame
def gun(name, paint, k, old):
    B = part(name); H = part(name + '_head', (0, 0, 1.55 * k), name)
    s = lambda v: v * k
    # A-frame trailer with a tow eye at the front and a screw jack
    for x in (-1, 1):
        tube([(x * s(.52), s(-.75), s(.42)), (x * s(.52), s(.35), s(.42)), (x * s(.06), s(1.35), s(.40))], s(.04), dark, B, 8, s(.12), 4)
        wheel((x * s(.70), s(-.25), s(.30)), s(.30), s(.20), B, x)
        prism([(s(-.36), s(.28)), (s(-.14), s(.28)), (s(-.20), s(.44)), (s(-.30), s(.44))], x * s(.50) - .02, x * s(.50) + .02, dark, B, .006)
        tube([(x * s(.52), s(-.72), s(.42)), (x * s(.78), s(-1.05), s(.05))], s(.025), steel, B, 7, 0)
        cyl(s(.07), (x * s(.78), s(-1.05), 0), (x * s(.78), s(-1.05), s(.03)), steel, B, 14, .004)
    cyl(s(.045), (-s(.7), s(-.25), s(.30)), (s(.7), s(-.25), s(.30)), steel, B, 10, 0)
    lathe([(s(.045), -s(.02)), (s(.08), -s(.02)), (s(.08), s(.02)), (s(.045), s(.02)), (s(.045), -s(.02))], (0, s(1.42), s(.40)), (0, 0, 1), steel, B, 16)
    cyl(s(.03), (0, s(1.12), 0), (0, s(1.12), s(.72)), steel, B, 10, .003)
    cyl(s(.09), (0, s(1.12), 0), (0, s(1.12), s(.03)), steel, B, 14, .004)
    # column, control box and compressor
    lathe([(0, 0), (s(.16), 0), (s(.13), s(.10)), (s(.09), s(.16)), (s(.09), s(.92)), (s(.13), s(.98)), (s(.13), s(1.05)), (0, s(1.05))], (0, 0, s(.42)), (0, 0, 1), paint, B, 20)
    box((s(.62), s(.36), s(.46)), (0, s(-.62), s(.72)), paint, B, bevel=.02)
    box((s(.50), .015, s(.34)), (0, s(-.81), s(.74)), galv, B, bevel=.006)
    for i in range(3):
        cyl(s(.025), (s(-.14 + i * .14), s(-.815), s(.84)), (s(-.14 + i * .14), s(-.845), s(.84)), red if i == 0 else dark, B, 12, .003)
    for i in range(5):
        box((s(.34), .012, s(.014)), (0, s(-.82), s(.62) + i * s(.03)), dark, B, bevel=.002)
    cyl(s(.13), (-s(.24), s(.12), s(.56)), (s(.24), s(.12), s(.56)), dark, B, 20, .01)
    hose((s(.12), s(-.5), s(.55)), (s(.10), s(.05), s(1.3)), s(.14), s(.02), rubber, B)
    hose((s(-.3), s(-.62), s(.5)), (s(-.75), s(-1.15), s(.06)), s(.1), s(.03), rubber, B)
    # yoke
    for x in (-1, 1):
        prism([(s(-.10), s(1.42)), (s(.10), s(1.42)), (s(.07), s(1.98)), (s(-.07), s(1.98))], x * s(.52) - s(.02), x * s(.52) + s(.02), dark, H, .008)
        cyl(s(.06), (x * s(.46), 0, s(1.92)), (x * s(.58), 0, s(1.92)), steel, H, 14, .005)
    box((s(1.08), s(.22), s(.05)), (0, 0, s(1.44)), dark, H, bevel=.01)
    # barrel, tipped up 22 degrees: worked out along its own axis
    t = math.radians(22)
    ax = (0, math.cos(t), math.sin(t)); c = (0, 0, s(1.92))
    prof = [(.30, -.62), (.40, -.60), (.455, -.50), (.44, -.30), (.42, .10), (.40, .48), (.36, .62), (.345, .62), (.385, .46), (.40, .1), (.42, -.3), (.43, -.48), (.30, -.62)]
    lathe([(s(r), s(z)) for r, z in prof], c, ax, paint, H, 44)
    lathe([(s(.447), s(-.02)), (s(.462), s(-.02)), (s(.462), s(.03)), (s(.447), s(.03))], c, ax, galv, H, 44)
    P_ = lambda r, a, z: (r * math.cos(a), c[1] + ax[1] * z - math.sin(t) * r * math.sin(a), c[2] + ax[2] * z + math.cos(t) * r * math.sin(a))
    # nozzle ring at the mouth, fan and grille at the back
    lathe([(s(.355), s(.60)), (s(.395), s(.60)), (s(.395), s(.68)), (s(.355), s(.68)), (s(.355), s(.60))], c, ax, steel, H, 44)
    for i in range(30):
        a = i / 30 * 2 * math.pi
        cyl(s(.012), P_(s(.372), a, s(.67)), P_(s(.36), a, s(.715)), dark, H, 6, 0, 1)
    lathe([(0, s(-.40)), (s(.09), s(-.36)), (s(.10), s(-.12)), (s(.05), s(.02)), (0, s(.04))], c, ax, dark, H, 20)
    for i in range(7):
        a = i / 7 * 2 * math.pi
        q0, q1, q2, q3 = P_(s(.08), a - .22, s(-.34)), P_(s(.38), a - .10, s(-.30)), P_(s(.38), a + .16, s(-.18)), P_(s(.08), a + .25, s(-.20))
        finish(mesh('fan', [P(*q) for q in (q0, q1, q2, q3)], [(0, 1, 2, 3), (3, 2, 1, 0)]), dark, 0, 1, H)
    for r in (.12, .19, .26, .33, .39):
        lathe([(s(r), s(-.585)), (s(r + .007), s(-.59)), (s(r), s(-.596)), (s(r - .007), s(-.59)), (s(r), s(-.585))], c, ax, steel, H, 36)
    for i in range(4):
        a = i / 4 * math.pi
        tube([P_(s(.41), a, s(-.59)), P_(s(.41), a + math.pi, s(-.59))], s(.008), steel, H, 5, 0)
    # work lamp and a tilt ram
    lamp((s(.30), s(.30), s(2.42)), (0, .95, -.3), s(.07), lens, H, trimm, depth=s(.07)) if 0 else None
    ram((0, s(-.02), s(1.46)), (0, s(-.30), s(1.62)), s(.03), dark, steel, H)
    if old:
        box((s(.36), .008, s(.10)), (0, s(-.82), s(.93)), red, B, bevel=.003)


gun('gun', yellow, .92, True)
gun('gun2', blue, 1.12, False)

# ---------------------------------------------------------------- hydrant and valve post
Hy = part('hydrant')
lathe([(0, 0), (.20, 0), (.20, .05), (.10, .07), (.10, .80), (.14, .82), (.14, .88), (.09, .92), (.06, 1.02), (0, 1.04)], (0, 0, 0), (0, 0, 1), red, Hy, 24)
for x in (-1, 1):
    lathe([(0, 0), (.055, 0), (.055, .10), (.075, .10), (.075, .15), (0, .15)], (x * .09, 0, .60), (x, 0, 0), steel, Hy, 16)
lathe([(.10, -.012), (.12, 0), (.10, .012), (.09, 0), (.10, -.012)], (0, 0, 1.10), (0, 0, 1), steel, Hy, 24)
for i in range(3):
    a = i * 2.094
    cyl(.008, (0, 0, 1.10), (math.cos(a) * .1, math.sin(a) * .1, 1.10), steel, Hy, 6, 0, 1)
cyl(.012, (0, 0, 1.03), (0, 0, 1.12), steel, Hy, 8, 0)
tube([(.18, .22, 0), (.18, .22, 2.1)], .022, galv, Hy, 8, 0)
box((.30, .14, .42), (.18, .28, 1.30), galv, Hy, bevel=.012)
box((.20, .012, .10), (.18, .355, 1.42), yellow, Hy, bevel=.003)
prism([(.20, 1.92), (.24, 1.92), (.24, 2.24), (.20, 2.24)], -.02, .38, red, Hy, .004)

# ---------------------------------------------------------------- light tower
T = part('tower')
for x in (-1, 1):
    tube([(x * .55, -.8, .46), (x * .55, .5, .46), (x * .05, 1.5, .44)], .04, dark, T, 8, .12, 4)
    wheel((x * .74, -.15, .33), .33, .20, T, x)
    tube([(x * .55, .45, .46), (x * 1.05, .75, .06)], .025, steel, T, 7, 0)
    tube([(x * .55, -.75, .46), (x * 1.05, -1.05, .06)], .025, steel, T, 7, 0)
    for f in (.75, -1.05):
        cyl(.09, (x * 1.05, f, 0), (x * 1.05, f, .04), steel, T, 14, .004)
cyl(.045, (-.74, -.15, .33), (.74, -.15, .33), steel, T, 10, 0)
box((.98, 1.10, .62), (0, -.18, .82), yellow, T, bevel=.035)
box((.70, .015, .40), (0, -.735, .84), dark, T, bevel=.01)
for i in range(6):
    box((.62, .02, .018), (0, -.742, .70 + i * .055), galv, T, bevel=.003)
cyl(.045, (.30, -.50, 1.12), (.30, -.50, 1.32), dark, T, 12, .004)
box((.34, .02, .26), (.505, -.1, .88), galv, T, rot=(0, 0, 90), bevel=.006)
for k, (a, b, r) in enumerate(((.5, 2.9, .075), (2.8, 5.0, .058), (4.9, 6.9, .042))):
    cyl(r, (0, .50, a), (0, .50, b), galv, T, 14, .006)
    if k: lathe([(r, 0), (r + .03, 0), (r + .03, .05), (r, .05)], (0, .50, a), (0, 0, 1), dark, T, 16)
box((1.35, .06, .06), (0, .50, 6.92), galv, T, bevel=.008)
box((.95, .06, .06), (0, .50, 6.50), galv, T, bevel=.008)
for x, z in ((-.52, 6.92), (-.18, 6.92), (.18, 6.92), (.52, 6.92), (-.34, 6.50), (.34, 6.50)):
    lamp((x, .56, z - .10), (x * .4, .8, -.5), .13, lens, T, trimm, depth=.12) if 0 else None
    box((.27, .10, .22), (x, .60, z - .13), trimm, T, rot=(-28, 0, x * -20), bevel=.012)
    box((.23, .012, .18), (x, .655, z - .155), lens, T, rot=(-28, 0, x * -20), bevel=.004)


# ---------------------------------------------------------------- guest cars: one body each for a wagon, a small hatch and a van
def car(n, L, W, prof, roof, wheels, r, win):
    """prof: side outline (f, z) from the front bumper over the roof to the back; roof: how much each point pulls in."""
    C = part(n)
    hw = W / 2
    rows = []
    for u in (-1, -.985, -.94, -.80, -.5, 0, .5, .80, .94, .985, 1):
        a = abs(u); ed = max(0, (a - .80) / .20) ** 2.2
        rows.append([(u * hw * (1 - pull), f * (1 - ed * .035), z - ed * (.05 if z > .5 else -.03)) for (f, z), pull in zip(prof, roof)])
    loft(rows, carpaint, C, .012, 34, closed=True)
    # window band: a slightly smaller dark shell pushed out through the pillars
    for (f0, z0, f1, z1, f2, z2, f3, z3) in win['side']:
        for s in (-1, 1):
            x = lambda z: s * (hw * (1 - win['pull'] * max(0, (z - win['belt']) / (win['top'] - win['belt']))) + .004)
            finish(mesh('win', [P(x(z), f, z) for f, z in ((f0, z0), (f1, z1), (f2, z2), (f3, z3))], [(0, 1, 2, 3), (3, 2, 1, 0)]), glass, 0, 1, C)
    for (f0, z0, f1, z1, w0, w1) in win['ends']:
        dx = .012 if f0 > 0 else -.012
        finish(mesh('win', [P(-w0 * hw, f0 + dx, z0 + .008), P(w0 * hw, f0 + dx, z0 + .008), P(w1 * hw, f1 + dx, z1 + .012), P(-w1 * hw, f1 + dx, z1 + .012)], [(0, 1, 2, 3), (3, 2, 1, 0)]), glass, 0, 1, C)
    F, K = prof[0][0], prof[-1][0]
    for s in (-1, 1):
        for f in wheels:
            cyl(r + .06, (s * (hw - .16), f, r), (s * (hw + .004), f, r), trimm, C, 26, 0)
            wheel((s * (hw - .10), f, r), r, .21, C, s)
        box((.40, .10, .17), (s * (hw - .27), F - .01, .69), trimm, C, rot=(0, 0, s * -16), bevel=.03)
        box((.32, .05, .11), (s * (hw - .27), F + .035, .69), lens, C, rot=(0, 0, s * -16), bevel=.02)
        cyl(.05, (s * (hw - .30), F + .02, .37), (s * (hw - .30), F + .055, .37), lens, C, 14, .004)
        # rims stand proud of the tyre so the wheel reads from a distance
        for f in wheels:
            lathe([(0, .012), (.055, .012), (.06, -.005), (r * .56, -.012), (r * .62, .010), (r * .66, .010), (r * .66, -.03)], (s * (hw + .010), f, r), (s, 0, 0), rimm, C, 24)
            for i in range(5):
                a = i * 1.2566
                finish(mesh('sp', [P(s * (hw + .013), f + math.cos(a + q) * r * k, r + math.sin(a + q) * r * k) for q, k in ((-.18, .20), (.18, .20), (.13, .58), (-.13, .58))], [(0, 1, 2, 3), (3, 2, 1, 0)]), trimm, 0, 1, C)
        # wheel-arch lips, door seams and sill
        for f in wheels:
            tube([(s * (hw + .002), f + math.cos(a) * (r + .075), r + math.sin(a) * (r + .075)) for a in [math.pi * i / 12 for i in range(13)]], .022, trimm, C, 6, 0)
        for f in (.92 if L < 4.6 else 1.2, -.34 if L < 4.6 else -.10, -1.15 if L > 4 else -1.0):
            box((.012, .012, win['belt'] - .40), (s * (hw + .002), f, win['belt'] / 2 + .17), trimm, C, bevel=.002)
        box((.24, .08, .24), (s * (hw - .19), K - .005, .84), tail, C, rot=(0, 0, s * 12), bevel=.02)
        box((.20, .10, .13), (s * (hw + .09), win['mir'], win['belt'] + .06), carpaint, C, bevel=.03)
        box((.02, .62, .02), (s * (hw + .006), .25, win['belt'] - .13), trimm, C, bevel=.004)
        box((.03, L * .52, .09), (s * (hw - .005), -.02, .30), trimm, C, bevel=.012)
    box((W * .92, .16, .24), (0, F + .0, .37), trimm, C, bevel=.03)
    box((W * .50, .06, .15), (0, F + .02, .66), trimm, C, bevel=.02)
    for i in range(3): box((W * .47, .02, .014), (0, F + .052, .62 + i * .04), galv, C, bevel=.003)
    box((W * .92, .16, .22), (0, K + .0, .38), trimm, C, bevel=.03)
    box((.52, .03, .12), (0, K - .02, .66), galv, C, bevel=.004)
    for s in (-1, 1):
        box((.035, L * .32, .06), (s * hw * .74, win['rack'], win['top'] - .015), trimm, C, bevel=.01)
        box((W * .76, .05, .025), (0, win['rack'] + s * L * .13, win['top'] + .075), trimm, C, bevel=.006)
    return C


wag = [(2.20, .30), (2.24, .62), (2.12, .80), (1.10, .96), (.42, 1.44), (-.30, 1.52), (-1.70, 1.48), (-2.10, 1.05), (-2.20, .84), (-2.22, .32)]
C1 = car('car_a', 4.5, 1.82, wag, [.02, .0, .02, .03, .16, .18, .18, .06, .02, .03], (1.38, -1.35), .33,
         dict(side=[(.86, 1.00, .36, 1.36, -.30, 1.42, -.30, 1.00), (-.36, 1.00, -.36, 1.42, -1.55, 1.39, -1.86, 1.02)], ends=[(1.04, .99, .46, 1.40, .84, .74), (-2.08, 1.08, -1.74, 1.43, .82, .74)], belt=.98, top=1.50, pull=.16, mir=.80, rack=-.55))
for x in (-.38, -.22, .20, .36):
    prism([(1.0, 1.60), (-1.15, 1.60), (-1.15, 1.615), (.92, 1.615), (1.08, 1.66)], x - .045, x + .045, red if x < 0 else blue, C1, .004)
hat = [(1.88, .30), (1.92, .64), (1.78, .84), (1.00, 1.00), (.30, 1.50), (-.40, 1.56), (-1.35, 1.48), (-1.80, 1.02), (-1.88, .84), (-1.88, .32)]
C2 = car('car_b', 3.8, 1.72, hat, [.03, .0, .02, .04, .16, .18, .18, .06, .02, .03], (1.18, -1.20), .31,
         dict(side=[(.76, 1.03, .26, 1.42, -.32, 1.46, -.32, 1.03), (-.38, 1.03, -.38, 1.46, -1.20, 1.41, -1.52, 1.05)], ends=[(.94, 1.03, .34, 1.46, .84, .74), (-1.74, 1.08, -1.40, 1.43, .82, .74)], belt=1.0, top=1.54, pull=.16, mir=.70, rack=-.45))
van = [(2.32, .32), (2.36, .72), (2.24, .98), (1.62, 1.14), (1.02, 1.80), (.40, 1.92), (-2.05, 1.92), (-2.26, 1.40), (-2.30, .90), (-2.30, .34)]
C3 = car('car_c', 4.7, 1.92, van, [.02, .0, .01, .03, .12, .13, .13, .04, .01, .02], (1.50, -1.48), .34,
         dict(side=[(1.40, 1.18, 1.00, 1.66, .34, 1.72, .34, 1.18), (.27, 1.18, .27, 1.72, -.85, 1.72, -.85, 1.18), (-.92, 1.18, -.92, 1.72, -1.95, 1.70, -2.08, 1.20)], ends=[(1.56, 1.18, 1.06, 1.76, .86, .80), (-2.25, 1.40, -2.09, 1.80, .82, .78)], belt=1.16, top=1.90, pull=.12, mir=1.28, rack=-.6))
sbox = loft([[(x, f, 2.02 + z * (1 - max(0, abs(x) - .30) * 1.2)) for f, z in ((.55, .02), (.42, .22), (-1.2, .26), (-1.5, .20), (-1.55, .02))] for x in (-.42, -.38, -.2, 0, .2, .38, .42)], trimm, C3, .02, 40, closed=True)

# ---------------------------------------------------------------- things that bolt onto a snowcat
M = part('drum'); R = part('drum_rotor', (0, .10, .42), 'drum')
prism([(-.30, .10), (-.34, .75), (-.10, 1.02), (.42, 1.00), (.62, .82), (.55, .78), (.38, .90), (-.06, .92), (-.22, .70), (-.20, .10)], -1.62, 1.62, dark, M, .02)
for x in (-1.62, 1.55):
    prism([(-.32, .05), (.50, .05), (.60, .80), (.40, .98), (-.10, 1.0), (-.33, .74)], x, x + .07, dark, M, .012)
    prism([(-.40, 0), (.55, 0), (.62, .08), (-.40, .08)], x - .01, x + .08, steel, M, .01)
for x in (-1.0, 1.0):
    tube([(x, .60, .84), (x, .92, 1.35), (x, .72, 1.62)], .05, yellow, M, 8, .15, 4)
tube([(-1.05, .72, 1.62), (1.05, .72, 1.62)], .05, yellow, M, 8, 0)
box((.9, .28, .34), (0, -.42, .78), yellow, M, bevel=.03)
cyl(.20, (-1.52, .10, .42), (1.52, .10, .42), steel, R, 26, .01)
for i in range(38):
    x = -1.44 + (i % 19) * .16; a = i * 2.4
    o = box((.10, .12, .09), (0, 0, .23), steel, R, bevel=.012)
    o.data.transform(Matrix.Translation(P(x, .10, .42)) @ Matrix.Rotation(a, 4, 'X'))
W = part('winch')
box((1.5, 1.0, .5), (0, 0, .25), dark, W, bevel=.03)
cyl(.30, (-.5, .0, .62), (.5, 0, .62), steel, W, 28, .01)
for x in (-.55, .5):
    cyl(.42, (x, 0, .62), (x + .06, 0, .62), dark, W, 28, .008)
for x in (-1, 1):
    tube([(x * .42, .1, .5), (x * .30, -1.2, 1.75), (x * .10, -2.9, 2.35)], .06, yellow, W, 8, .3, 5)
box((.5, .3, .22), (0, -2.95, 2.36), dark, W, bevel=.03)
lathe([(0, -.06), (.14, -.06), (.10, 0), (.14, .06), (0, .06)], (0, -3.05, 2.30), (1, 0, 0), steel, W, 22)
tube([(0, 0, .9), (0, -2.98, 2.46)], .012, steel, W, 6, 0)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]
    row = [('gun', -5), ('gun2', -2.6), ('hydrant', -.9), ('tower', .9), ('car_a', 3.6), ('car_b', 6.2), ('car_c', 8.8), ('drum', -8.4), ('winch', -11.5)]
    for n, x in row:
        made[n].location = P(x, 0, 0)
    studio('night' in A)
    views = {'gear': ((-1.0, 7.4, 2.4), (-2.6, 0, 1.1), 42), 'back': ((-5.6, -5.2, 2.2), (-3.4, 0, 1.2), 42), 'cars': ((9.8, 9.6, 2.6), (6.1, 0, .7), 42), 'carback': ((2.2, -9.0, 2.8), (6.1, 0, .7), 42), 'cat': ((-7.6, 6.4, 2.6), (-10, 0, 1.0), 38), 'tower': ((3.2, 9.5, 3.4), (.9, 0, 3.3), 38)}
    for v in [v for v in views if v in A] or list(views):
        shot(f'{d}/props_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10)
elif 'bake' in A:
    bake('props', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 2048, apart=True)
    export('props')
