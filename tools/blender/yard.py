"""Yard and lift-line things: a flat trailer with its ramp, the tow ball for the trucks, the ticket booth, and the posts, signs and
fences round the lift line. Original designs.

blender -b --factory-startup --python yard.py -- [review DIR [views]] [bake] [size N]
Everything stands on z = 0 at its own origin and faces +f. The trailer's origin is on the ground between its wheels, its coupler at
f = 4.75, z = 0.46; 'ramp' turns about its hinge at the back edge of the deck. 'hitch' has its origin at the ball.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

A = args()
reset()
green = surface('ygreen', '#2f5546', .42, 0, wear=.35, rust=.25, grime=.35)
cream = surface('ycream', '#d8cfb8', .5, 0, wear=.2, grime=.35, low=.35)
galv = surface('ygalv', '#8d9294', .5, .75, wear=.2, rust=.25, grime=.45, under='#a9adb0', under_metal=1)
steel = surface('ysteel', '#7d8184', .42, .9, wear=.3, rust=.35, grime=.5, under='#b8bbbd', under_metal=1)
dark = surface('ydark', '#25282b', .55, .1, wear=.45, rust=.35, grime=.45)
rubber = surface('yrubber', '#19191b', .85, 0, grime=.4, bump=.25, bump_scale=130, low=.45)
wood = surface('ywood', '#8f6540', .7, 0, wood=True, grime=.5, fade=.35)
trim = surface('ytrim', '#6a4526', .6, 0, wood=True, grime=.4, fade=.2)
red = surface('yred', '#b3341f', .45, 0, wear=.35, rust=.2, grime=.35)
orange = surface('yorange', '#d9651c', .5, 0, wear=.25, grime=.35)
white = surface('ywhite', '#e9e6dc', .5, 0, wear=.15, grime=.3)
blue = surface('yblue', '#24557d', .45, 0, wear=.25, grime=.35)
snow = simple('snowcap', '#e8eef6', .9)
glow = simple('lens_window', '#ffc276', .08, emit=.5)
lamp_ = simple('lens_lamp', '#fff1d6', .15, emit=.6)
tail = simple('lens_red', '#b01810', .25)
PARTS = {}
def part(n, piv=(0, 0, 0), parent=None):
    PARTS[n] = (piv, parent)
    return n


def cap(x0, x1, f0, f1, z, t, p, n=8, tilt=0):
    """A soft pillow of snow lying on something flat."""
    rows = []
    for i in range(n + 1):
        r = []
        for j in range(n + 1):
            u, v = i / n, j / n
            k = min(1, min(u, 1 - u) * abs(x1 - x0) / .32) ** .45 * min(1, min(v, 1 - v) * abs(f1 - f0) / .32) ** .45
            x, f = x0 + (x1 - x0) * u, f0 + (f1 - f0) * v
            r.append((x, f, z + tilt * v - .02 + t * k * (.86 + .22 * noise.noise(Vector((x * .8, f * .8, z))))))
        rows.append(r)
    loft(rows, snow, p, 0, 80)


# ---------------------------------------------------------------- trailer
T = part('trailer'); R = part('ramp', (0, -3.4, .60), 'trailer')
DZ, HW, F0, F1 = .60, 1.02, -3.4, 3.1
for s in (-1, 1):
    # rounded side rails, stake pockets and a rub rail
    box((.09, F1 - F0, .15), (s * HW, (F0 + F1) / 2, DZ - .055), dark, T, bevel=.02, seg=3)
    tube([(s * (HW + .10), F0 + .15, DZ - .02), (s * (HW + .10), F1 - .15, DZ - .02)], .018, dark, T, 8, 0)
    for k in range(9):
        f = F0 + .2 + k * (F1 - F0 - .4) / 8
        if abs(f - .0) > 1.05 or k in (0, 8): box((.10, .07, .10), (s * (HW + .06), f, DZ - .04), dark, T, bevel=.012)
    # wheels under round mudguards
    for f in (-.44, .44):
        tyre((s * (HW + .17), f, .33), .33, .20, T, rubber, galv, s, lugs=0, verts=32)
        cyl(.045, (s * .5, f, .33), (s * (HW + .1), f, .33), steel, T, 10, 0)
    pr = []
    for f, a0, a1 in ((.44, -.25, 1.15), (-.44, 1.95, 3.40)):
        for i in range(9):
            a = a0 + (a1 - a0) * i / 8
            pr.append((f + math.cos(a) * .41, .33 + math.sin(a) * .41))
    rows = [[(s * x, f, z + (.012 if x < HW + .28 else 0)) for f, z in pr] for x in (HW + .04, HW + .28, HW + .30)]
    loft(rows, green, T, 0, 50)
    loft([[(s * x, f, z - .012) for f, z in pr] for x in (HW + .04, HW + .30)], dark, T, 0, 50)
    tube([(s * (HW + .30), f, z) for f, z in pr], .012, green, T, 6, 0)
    # tongue, chains and a reflector
    tube([(s * .92, 2.2, DZ - .13), (s * .60, 3.15, DZ - .13), (s * .05, 4.42, DZ - .14)], .045, dark, T, 8, .16, 5)
    tube([(s * .05, 4.35, .42), (s * .11, 4.55, .25), (s * .07, 4.72, .36)], .011, galv, T, 6, .08, 4)
    box((.05, .02, .05), (s * (HW + .055), 1.9, DZ - .055), orange, T, rot=(0, 0, 90), bevel=.006)
    box((.05, .30, .11), (s * (HW - .02), F0 - .005, DZ - .06), tail, T, rot=(0, 0, 90), bevel=.012)
    # tie-down rings
    for f in (-2.6, -1.0, .8, 2.6):
        lathe([(.035, -.008), (.043, 0), (.035, .008), (.027, 0), (.035, -.008)], (s * (HW - .14), f, DZ + .055), (1, 0, .2), galv, T, 14)
for k in range(8):
    box((2 * HW - .1, .07, .09), (0, F0 + .15 + k * .89, DZ - .08), dark, T, bevel=.01)
for k in range(11):
    x = -HW + .13 + k * (2 * HW - .26) / 10
    box((.165, F1 - F0 - .10, .035), (x, (F0 + F1) / 2, DZ + .02), wood, T, bevel=.008)
box((2 * HW + .09, .09, .17), (0, F1 + .02, DZ - .05), dark, T, bevel=.02, seg=3)
tube([(-HW, F1, DZ), (-HW, F1, DZ + .42), (HW, F1, DZ + .42), (HW, F1, DZ)], .028, dark, T, 10, .12, 6)
tube([(-.35, F1, DZ), (-.35, F1, DZ + .42)], .02, dark, T, 8, 0); tube([(.35, F1, DZ), (.35, F1, DZ + .42)], .02, dark, T, 8, 0)
box((.09, 1.1, .09), (0, 3.95, DZ - .14), dark, T, bevel=.012)
# coupler, lever, jack and winch post with a strap drum
loft([[(x * w, f, z + h) for x, h in ((-1, -.05), (-1, .03), (-.6, .065), (.6, .065), (1, .03), (1, -.05))] for f, w, z in ((4.38, .055, .47), (4.55, .06, .48), (4.68, .075, .495), (4.78, .07, .495), (4.84, .035, .485))], galv, T, .004, 50, closed=False)
tube([(0, 4.55, .54), (0, 4.42, .62), (0, 4.30, .60)], .013, galv, T, 7, .03)
cyl(.032, (.0, 3.62, .10), (.0, 3.62, .98), galv, T, 14, .004); cyl(.04, (0, 3.62, .42), (0, 3.62, .80), dark, T, 14, .004)
lathe([(0, 0), (.10, .0), (.11, .02), (.04, .05), (0, .05)], (0, 3.62, .035), (0, 0, 1), galv, T, 18)
cyl(.025, (0, 3.62, .035), (0, 3.62, .2), galv, T, 10, 0)
tube([(0, 3.62, .98), (.13, 3.62, .98), (.13, 3.62, 1.06)], .012, galv, T, 7, .02)
box((.34, .26, .22), (0, 3.28, DZ + .20), green, T, bevel=.035, seg=3)
box((.42, .012, .14), (0, F0 - .03, DZ - .06), white, T, bevel=.004)
text('TIDELINE', .10, (HW + .052, -2.15, DZ - .062), (1, 0, 0), (0, 0, 1), white, T, .002, spacing=1.1)
text('TIDELINE', .10, (-HW - .052, -2.15, DZ - .062), (-1, 0, 0), (0, 0, 1), white, T, .002, spacing=1.1)
# ramp, standing up when it is closed
RL = 1.75
for s in (-1, 1):
    tube([(s * .96, F0 - .05, DZ), (s * .96, F0 - .05, DZ + RL)], .03, dark, R, 10, 0)
    cyl(.035, (s * .80, F0 - .02, DZ), (s * 1.0, F0 - .02, DZ), steel, R, 12, .003)
tube([(-.96, F0 - .05, DZ + RL), (.96, F0 - .05, DZ + RL)], .03, dark, R, 10, 0)
for k in range(3): tube([(-.48 + k * .48, F0 - .05, DZ), (-.48 + k * .48, F0 - .05, DZ + RL)], .018, dark, R, 8, 0)
for k in range(24):
    z = DZ + .05 + k * (RL - .06) / 23
    tube([(-.94, F0 - .02, z), (.94, F0 - .02, z)], .007, galv, R, 5, 0)
for k in range(16):
    x = -.88 + k * 1.76 / 15
    tube([(x, F0 - .028, DZ + .03), (x, F0 - .028, DZ + RL - .02)], .005, galv, R, 4, 0)

# ---------------------------------------------------------------- tow ball on a drop bar
H = part('hitch')
box((.075, .42, .06), (0, .20, -.07), dark, H, bevel=.008)
box((.10, .13, .035), (0, -.0, -.055), dark, H, bevel=.012)
lathe([(0, -.04), (.032, -.04), (.032, -.03), (.02, -.025), (.02, .0), (.029, .012), (.034, .03), (.029, .049), (.016, .06), (0, .062)], (0, 0, 0), (0, 0, 1), steel, H, 20)
tube([(-.32, .36, -.03), (.32, .36, -.03)], .035, dark, H, 10, 0)
for s in (-1, 1): lathe([(.026, -.006), (.032, 0), (.026, .006), (.02, 0), (.026, -.006)], (s * .10, .10, -.10), (1, 0, 0), galv, H, 12)

# ---------------------------------------------------------------- ticket booth: two windows under a deep roof
B = part('booth')
# the same timber, cedar and rubble stone as the lodge next door
import random
Rn = random.Random(8)
cedar = surface('ycedar', '#6b4630', .78, 0, wood=True, grime=.8, fade=.35, low=.25)
beamw = surface('ybeam', '#a4703f', .68, 0, wood=True, grime=.75, fade=.35)
STONES = [surface('ystone', '#85817b', .9, 0, grime=.9, bump=.8, bump_scale=13), surface('ystone2', '#6a655e', .9, 0, grime=.9, bump=.8, bump_scale=13), surface('ystone3', '#958b7c', .9, 0, grime=.9, bump=.8, bump_scale=13)]
ice = simple('icicle', '#cfe2f2', .08)
def rubble(p0, p1, z0, z1, out=.13):
    (x0, f0), (x1, f1) = p0, p1
    n = math.hypot(x1 - x0, f1 - f0); ux, uf = (x1 - x0) / n, (f1 - f0) / n; nx, nf = -uf, ux; yaw = math.degrees(math.atan2(-uf, ux)); z = z0
    while z < z1 - .05:
        h = min(Rn.uniform(.19, .29), z1 - z)
        if z1 - z - h < .12: h = z1 - z
        u = -Rn.uniform(0, .25)
        while u < n:
            w = Rn.uniform(.22, .58); a, c = max(0, u), min(n, u + w)
            if c - a > .07:
                d = out + Rn.uniform(0, .05); m, k = (a + c) / 2, d / 2 - .03
                box((c - a - .02, d, h - .02), (x0 + ux * m + nx * k, f0 + uf * m + nf * k, z + h / 2), Rn.choice(STONES), B, rot=(0, 0, yaw), bevel=.028, seg=1)
            u += w
        z += h
def icicles(x0, x1, f, z, n):
    for _ in range(n):
        l = Rn.uniform(.06, .30) ** 1.15; rr = .010 + l * .026
        lathe([(0, 0), (rr, 0), (rr * .8, -l * .25), (rr * .6, -l * .5), (rr * .3, -l * .8), (0, -l)], (Rn.uniform(x0, x1), f, z), (0, 0, 1), ice, B, 6, smooth=60)
W, D, EH = 2.7, 1.55, 2.75
box((2 * W + .5, 2 * D + .4, .24), (0, 0, .06), trim, B, bevel=.02)
box((2 * W + .5, 1.5, .16), (0, D + .85, .03), wood, B, bevel=.02)
for k in range(5): box((2 * W + .46, .27, .03), (0, D + .28 + k * .29, .125), wood, B, bevel=.008)
def boards(x0, x1, f, z0, z1, mat, side):
    """Upright boards with soft edges along a wall."""
    n = max(1, round(abs(x1 - x0) / .20)); w = (x1 - x0) / n
    for i in range(n):
        x = x0 + (i + .5) * w
        if side: box((.05, abs(w) - .006, z1 - z0), (f, x, (z0 + z1) / 2), mat, B, bevel=.010, seg=1)
        else: box((abs(w) - .006, .05, z1 - z0), (x, f, (z0 + z1) / 2), mat, B, bevel=.010, seg=1)
boards(-W, W, -D, .18, EH, cedar, 0)
for s in (-1, 1): boards(-D, D, s * W, .18, EH, cedar, 1)
boards(-W, W, D, .18, 1.02, cedar, 0)
boards(-W, W, D, 2.18, EH, cedar, 0)
# stone to knee height all round, with a cap the snow lies on
SH = .86
rubble((-W, D), (W, D), .10, SH); rubble((W, D), (W, -D), .10, SH); rubble((-W, -D), (-W, D), .10, SH)
rubble((W, -D), (-.86, -D), .10, SH); rubble((-1.94, -D), (-W, -D), .10, SH)
for x0, x1, f0, f1 in ((-W - .17, W + .17, D, D + .19), (-.86, W + .17, -D - .19, -D), (-W - .17, -1.94, -D - .19, -D), (W, W + .19, -D, D), (-W - .19, -W, -D, D)):
    box((x1 - x0, f1 - f0, .07), ((x0 + x1) / 2, (f0 + f1) / 2, SH + .03), STONES[2], B, bevel=.018)
cap(-.80, W + .12, -D - .18, -D - .03, SH + .065, .06, B, 8); cap(W + .03, W + .18, -D, D - .1, SH + .065, .05, B, 8); cap(-W - .18, -W - .03, -D, D - .1, SH + .065, .05, B, 8)
# the back: a lit window, a lamp over the door, a wood stack under a little roof, and a ski left leaning there
for x in (.55, 1.75):
    box((.92, .03, .78), (x, -D - .035, 1.72), glow, B, bevel=0)
    for k in (-1, 1): box((.10, .10, 1.0), (x + k * .51, -D - .06, 1.72), beamw, B, bevel=.014); box((1.16, .11, .10), (x, -D - .065, 1.72 + k * .46), beamw, B, bevel=.014)
    box((.03, .04, .78), (x, -D - .055, 1.72), cream, B, bevel=.004); box((.92, .04, .03), (x, -D - .055, 1.80), cream, B, bevel=.004)
    cap(x - .55, x + .55, -D - .15, -D - .03, 1.305, .07, B, 8)
for a in range(5):
    for c in range(9 - a % 2):
        rr = Rn.uniform(.052, .066); cyl(rr, (1.02 + c * .135 + (a % 2) * .068 - .12, -D - .20, .19 + a * .118), (1.02 + c * .135 + (a % 2) * .068 - .12, -D - .56, .19 + a * .118), Rn.choice((wood, beamw, trim)), B, 9, .006)
for x in (.80, 2.24): box((.08, .46, .95), (x, -D - .38, .58), beamw, B, bevel=.014)
plate([(.70, -D - .66, 1.00), (2.34, -D - .66, 1.00), (2.34, -D - .16, 1.13), (.70, -D - .16, 1.13)], .04, trim, B, .01)
cap(.72, 2.32, -D - .64, -D - .18, 1.03, .13, B, 8, tilt=.12)
lathe([(0, 0), (.05, 0), (.14, -.08), (.15, -.10), (.12, -.10), (0, -.03)], (-1.4, -D - .30, 2.52), (0, 0, 1), dark, B, 20); lathe([(0, 0), (.05, -.01), (.055, -.04), (0, -.07)], (-1.4, -D - .30, 2.47), (0, 0, 1), lamp_, B, 14)
tube([(-1.4, -D - .02, 2.44), (-1.4, -D - .14, 2.56), (-1.4, -D - .30, 2.52)], .014, dark, B, 7, .05)
for x in (-W + .06, 0, W - .06): box((.30 if x == 0 else .24, .10, 1.2), (x, D, 1.60), beamw, B, bevel=.02)
for s in (-1, 1):
    for f in (-D, D): box((.24, .24, EH - .1), (s * W, f, EH / 2 + .1), beamw, B, bevel=.03, seg=3)
box((2 * W - .1, .04, EH - .2), (0, -D + .06, EH / 2 + .1), cream, B, bevel=.004)
box((2 * W - .1, 2 * D - .1, .04), (0, 0, .2), trim, B, bevel=.004)
for s in (-1, 1): box((.04, 2 * D - .1, EH - .2), (s * (W - .05), 0, EH / 2 + .1), cream, B, bevel=.004)
box((2 * W - .1, 2 * D - .1, .04), (0, 0, EH), cream, B, bevel=.004)
for k in range(3): box((1.6, .22, .03), (.4, -D + .18, 1.25 + k * .38), trim, B, bevel=.005)
for x in (-1.32, 1.32):
    # frame, half a pane, counter with a rounded nose and brackets
    for s in (-1, 1): box((.09, .13, 1.24), (x + s * 1.10, D + .01, 1.62), cream, B, bevel=.02)
    box((2.29, .13, .09), (x, D + .01, 2.22), cream, B, bevel=.02)
    box((2.1, .02, .42), (x, D - .01, 1.98), glow, B, bevel=0)
    box((2.12, .05, .05), (x, D, 1.76), cream, B, bevel=.012)
    box((2.42, .52, .07), (x, D + .20, 1.04), trim, B, bevel=.028, seg=3)
    for s in (-1, 1): tube([(x + s * .95, D + .04, .68), (x + s * .95, D + .14, .92), (x + s * .95, D + .40, .99)], .022, dark, B, 8, .10, 5)
    box((.30, .22, .22), (x + .62, D - .32, 1.18), dark, B, bevel=.03); box((.26, .02, .17), (x + .62, D - .44, 1.20), blue, B, bevel=.008)
    lathe([(0, 0), (.19, 0), (.19, .035), (0, .035)], (x, D + 1.41, 2.50), (0, 1, 0), white, B, 28)
    text('1' if x < 0 else '2', .26, (x, D + 1.448, 2.50), (0, 1, 0), (0, 0, 1), green, B, .004)
# deep roof with a rounded edge, on posts, and the big sign
rz = lambda f: EH + .30 - (f + D + .5) * .055
prof = [(-D - .5, rz(-D - .5) - .16), (-D - .56, rz(-D - .5) - .02), (-D - .5, rz(-D - .5) + .04), (D + 1.55, rz(D + 1.55) + .04), (D + 1.64, rz(D + 1.55) - .03), (D + 1.62, rz(D + 1.55) - .15), (D + 1.5, rz(D + 1.55) - .19)]
prism(prof, -W - .5, W + .5, trim, B, .03, 3)
cap(-W - .46, W + .46, -D - .46, D + 1.52, rz(-D - .46) + .06, .36, B, 14, tilt=rz(D + 1.52) - rz(-D - .46))
for s in (-1, 1):
    box((.19, .19, rz(D + 1.32) - .62), (s * (W + .12), D + 1.32, (rz(D + 1.32) - .12 + .5) / 2), beamw, B, bevel=.022, seg=2)
    for k in range(3): box((.38 - k * .02, .38 - k * .02, .155), (s * (W + .12), D + 1.32, .18 + k * .16), STONES[k], B, rot=(0, 0, k * 4 - 4), bevel=.035)
    for z_ in (.72, 2.30): box((.205, .205, .05), (s * (W + .12), D + 1.32, z_), dark, B, bevel=.006)
    tube([(s * (W + .12), D + 1.32, 2.05), (s * (W - .30), D + 1.34, rz(D + 1.32) - .16)], .055, beamw, B, 8, 0)
    lathe([(0, 0), (.05, 0), (.17, -.10), (.18, -.12), (.15, -.12), (.03, -.03), (0, -.03)], (s * 1.32, D + .95, rz(D + .95) - .16), (0, 0, 1), dark, B, 24)
    lathe([(0, 0), (.06, -.01), (.07, -.05), (0, -.09)], (s * 1.32, D + .95, rz(D + .95) - .21), (0, 0, 1), lamp_, B, 16)
# rafter ends under the eaves, and icicles
for k in range(8): box((.10, .50, .13), (-W + .1 + k * (2 * W - .2) / 7, D + 1.30, rz(D + 1.3) - .20), beamw, B, bevel=.012)
for k in range(8): box((.10, .42, .13), (-W + .1 + k * (2 * W - .2) / 7, -D - .24, rz(-D - .24) - .20), beamw, B, bevel=.012)
box((2 * W + .5, .17, .20), (0, D + 1.32, rz(D + 1.32) - .27), beamw, B, bevel=.02)
icicles(-W - .4, W + .4, D + 1.60, rz(D + 1.6) - .14, 34); icicles(-W - .4, W + .4, -D - .53, rz(-D - .5) - .14, 22)
sg = [(-2.1 + 4.2 * i / 24, D + 1.60, rz(D + 1.6) + .02 + .16 * math.sin(math.pi * i / 24)) for i in range(25)]
plate([(-2.1, D + 1.64, rz(D + 1.6) + .02), (2.1, D + 1.64, rz(D + 1.6) + .02)] + [(x, D + 1.64, z + .52) for x, _, z in reversed(sg)], .08, green, B, .01)
tube([(x, D + 1.64, z + .53) for x, _, z in sg], .035, cream, B, 8, 0)
text('TICKETS', .46, (0, D + 1.685, rz(D + 1.6) + .36), (0, 1, 0), (0, 0, 1), white, B, .012, spacing=1.16)
# price board, door at the back, a planter of spruce tips is left out: keep it plain
box((.05, 1.15, 1.3), (W + .05, .1, 1.62), white, B, bevel=.012); box((.02, 1.0, .22), (W + .08, .1, 2.08), green, B, bevel=.006)
text('TODAY', .15, (W + .093, .1, 2.08), (1, 0, 0), (0, 0, 1), white, B, .002, spacing=1.1)
for k in range(5):
    box((.012, .5, .035), (W + .078, .27, 1.84 - k * .15), dark, B, bevel=0); box((.012, .16, .035), (W + .078, -.28, 1.84 - k * .15), red, B, bevel=0)
box((.95, .06, 2.05), (-1.4, -D - .03, 1.22), cream, B, bevel=.02); lathe([(0, 0), (.03, 0), (.035, .05), (0, .06)], (-1.05, -D - .06, 1.2), (0, -1, 0), steel, B, 14)
box((.66, .02, .55), (-1.4, -D - .065, 1.75), glow, B, bevel=0)

# ---------------------------------------------------------------- lift line: rope post, signs, net fence, boards
Q = part('post')
lathe([(0, 0), (.17, 0), (.18, .03), (.15, .055), (.05, .08), (.03, .12), (.028, 1.02), (.045, 1.04), (.055, 1.075), (.045, 1.11), (0, 1.13)], (0, 0, 0), (0, 0, 1), blue, Q, 22)
lathe([(.03, .92), (.043, .925), (.043, .965), (.03, .97)], (0, 0, 0), (0, 0, 1), white, Q, 18)
def sign(name, lines, paint, w, h, size, z=2.05, legs=True):
    G = part(name)
    if legs:
        for s in (-1, 1):
            tube([(s * (w / 2 - .12), 0, 0), (s * (w / 2 - .12), 0, z + h / 2 + .06)], .038, galv, G, 10, 0)
            lathe([(0, 0), (.055, 0), (.055, .035), (0, .05)], (s * (w / 2 - .12), 0, z + h / 2 + .05), (0, 0, 1), dark, G, 14)
    # rounded board
    r, pts = .10, []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(7):
            a = math.radians(a0 + i * 15); pts.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    plate([(x, .05, z + y) for x, y in pts], .035, paint, G, .008)
    tube([(x, .05, z + y) for x, y in pts], .017, white if paint is not white else red, G, 7, 0, cyclic=True)
    for i, t in enumerate(lines):
        y = z + (len(lines) - 1) * size * .62 - i * size * 1.24
        text(t, size, (0, .070, y), (0, 1, 0), (0, 0, 1), white if paint is not white else red, G, .004, spacing=1.1)
        text(t, size, (0, .030, y), (0, -1, 0), (0, 0, 1), white if paint is not white else red, G, .004, spacing=1.1)
sign('sign_line', ['LIFT LINE'], green, 2.3, .55, .30, 2.35)
sign('sign_wait', ['WAIT', 'HERE'], red, .86, .62, .20, 1.25)
sign('sign_load', ['LOAD', 'HERE'], green, .86, .62, .20, 1.25)
sign('sign_unload', ['UNLOAD', 'HERE'], green, 1.05, .62, .19, 1.6)
sign('sign_tips', ['TIPS UP'], orange, 1.35, .42, .23, 2.2)
sign('sign_slow', ['SLOW'], orange, 1.5, .55, .34, 1.35)
N_ = part('fence')
for s in (-1, 1):
    tube([(s * 1.5, 0, 0), (s * 1.5, 0, 1.28)], .026, orange, N_, 8, 0)
    lathe([(0, 0), (.036, 0), (.036, .04), (0, .055)], (s * 1.5, 0, 1.27), (0, 0, 1), dark, N_, 10)
sagf = lambda u: .05 * (1 - u * u)
for k in range(9):
    z = .22 + k * .115
    tube([(1.5 * u, .0, z - sagf(u) * k / 8) for u in (-1, -.5, 0, .5, 1)], .011 if k in (0, 8) else .006, orange, N_, 4, 0)
for i in range(21):
    u = -1 + i / 10
    tube([(1.5 * u, 0, .22), (1.5 * u, 0, 1.14 - sagf(u))], .005, orange, N_, 4, 0)
L_ = part('line_board')
box((2.6, .16, .07), (0, 0, .035), red, L_, bevel=.025, seg=3)
K = part('bin')
lathe([(0, .05), (.25, .05), (.27, .08), (.30, .92), (.32, .94), (.32, .98), (.29, .99), (.20, 1.08), (0, 1.10)], (0, 0, 0), (0, 0, 1), green, K, 28)
box((.26, .06, .14), (0, .27, .99), dark, K, rot=(-20, 0, 0), bevel=.02)
cap(-.2, .2, -.2, .2, 1.08, .10, K, 6)

made = assemble(PARTS)
print('TRIS', {k: tris([v]) for k, v in made.items() if v.type == 'MESH'}, tris())
if 'review' in A:
    d = A[A.index('review') + 1]
    for n, x, f in (('booth', 9, 0), ('hitch', 0, 6.5), ('post', 14, 2), ('post', 14, 2), ('sign_line', 17, 0), ('sign_wait', 15.2, 1.4), ('sign_load', 16.4, 1.4), ('sign_unload', 17.7, 1.4), ('sign_tips', 19.3, 1.0), ('sign_slow', 21, 0), ('fence', 20.5, 2.2), ('line_board', 16.5, 2.8), ('bin', 14.2, .4)):
        made[n].location = P(x, f, 0)
    if 'down' in A: made['ramp'].rotation_euler = (math.radians(110), 0, 0)
    studio('night' in A)
    views = {'trailer': ((5.8, 7.2, 2.6), (0, .4, .6), 40), 'back': ((-4.6, -8.2, 2.6), (0, -1.6, .6), 40), 'booth': ((5.6, 9.6, 2.3), (9, .6, 1.7), 32), 'boothb': ((13.6, -7.6, 2.3), (9, -.6, 1.5), 32), 'signs': ((16.6, 9.4, 2.0), (17.4, 0, 1.3), 34)}
    for v in [v for v in views if v in A] or list(views):
        shot(f'{d}/yard_{v}.jpg', *views[v][:2], lens=views[v][2], samples=10)
elif 'bake' in A:
    bake('yard', [o for o in made.values() if o.type == 'MESH'], int(A[A.index('size') + 1]) if 'size' in A else 2048, apart=True)
    export('yard')
