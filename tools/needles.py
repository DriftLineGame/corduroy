"""Draw the conifer atlas (two fir sprays, snow, bark) and pack impostor renders. python3 needles.py [pack]"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, '.cache')
OUT = os.path.join(ROOT, 'public', 'models')
os.makedirs(C, exist_ok=True)


def dilate(a, n=24):
    """Bleed colour into transparent texels so mipmaps do not get dark fringes."""
    rgb, al = a[..., :3].astype(float), a[..., 3:].astype(float) / 255
    acc, w = rgb * al, al.copy()
    for _ in range(n):
        s = sum(np.roll(acc, d, (0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        k = sum(np.roll(w, d, (0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        fill = (w < .01) & (k > .01)
        f = fill[..., 0]
        acc[f] = (s / np.maximum(k, 1e-6))[f]
        w[f] = 1
    rgb = np.where(w > 0.001, acc / np.maximum(w, .001), rgb)
    return np.concatenate([np.clip(rgb, 0, 255), a[..., 3:]], -1).astype(np.uint8)


def spray(w, h, seed):
    ss = 3
    W, H = w * ss, h * ss
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    R = random.Random(seed)

    def needles(x0, y0, x1, y1, ln, dens):
        L = math.hypot(x1 - x0, y1 - y0)
        a = math.atan2(y1 - y0, x1 - x0)
        n = int(L * dens)
        for i in range(n):
            t = i / max(1, n)
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            for s in (-1, 1):
                an = a + s * R.uniform(.55, 1.0)
                l = ln * R.uniform(.7, 1.1) * (1 - .35 * t)
                g = R.uniform(.7, 1.25)
                frost = R.random() < .07
                c = (int(46 * g), int(72 * g), int(48 * g)) if not frost else (170, 184, 192)
                if R.random() < .12:
                    c = (int(66 * g), int(84 * g), int(44 * g))
                d.line((x, y, x + math.cos(an) * l, y + math.sin(an) * l), fill=c + (255,), width=int(ss * 2.0))
        d.line((x0, y0, x1, y1), fill=(74, 56, 42, 255), width=int(ss * 2.2))

    cx = W / 2
    base, tip = H * .995, H * .03
    # main stem runs up the image, base at the bottom
    steps = 21
    for i in range(steps):
        t = i / (steps - 1)
        y = base + (tip - base) * t
        reach = W * .485 * (math.sin(min(1, .22 + t * 1.05) * math.pi * .86)) ** .8 * (1 - .55 * t ** 3)
        for s in (-1, 1):
            r = reach * R.uniform(.8, 1.03)
            an = math.radians(R.uniform(38, 52))
            x1, y1 = cx + s * r, y - r * math.tan(math.pi / 2 - an) * .52
            needles(cx, y, x1, y1, W * .055, .115 / ss * 3)
            for k in (.35, .58, .80):
                bx, by = cx + (x1 - cx) * k, y + (y1 - y) * k
                q = r * .34 * (1.05 - k * .55)
                for s2 in (-1, 1):
                    aa = math.atan2(y1 - y, x1 - cx) + s2 * .72
                    needles(bx, by, bx + math.cos(aa) * q, by + math.sin(aa) * q, W * .046, .115 / ss * 3)
    needles(cx, base, cx, tip, W * .06, .14)
    return im.resize((w, h), Image.LANCZOS)


def tile_noise(n, f, seed, sx=1, sy=1):
    r = np.random.default_rng(seed)
    o = np.zeros((n, n))
    amp, tot = 1, 0
    for k in range(5):
        g = r.random((max(2, f * sy), max(2, f * sx)))
        t = Image.fromarray((g * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)
        o += np.asarray(t) / 255 * amp
        tot += amp
        amp *= .55
        f *= 2
    return o / tot


if 'pack' not in sys.argv:
    S = 1024
    at = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    at.paste(spray(512, 1024, 5), (0, 0))
    at.paste(spray(512, 768, 9), (512, 0))
    a = np.asarray(at).copy()
    n = 240
    sn = tile_noise(n, 6, 3)
    # snow lies on the boughs: swell the needle silhouette until it closes, keep its lobed edge
    sil = at.crop((0, 0, 512, 1024)).getchannel('A').resize((n, n), Image.LANCZOS)
    soft = np.asarray(sil.filter(ImageFilter.GaussianBlur(9))) / 255
    wide = np.asarray(sil.filter(ImageFilter.GaussianBlur(20))) / 255
    fld = soft * .55 + wide * .75 + (sn - .5) * .35
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1)
    fld += .5 * np.clip(1 - np.hypot((xx - .5) / .30, (yy - .5) / .42), 0, 1)
    fld *= np.clip(np.minimum(np.minimum(xx, 1 - xx), np.minimum(yy, 1 - yy)) / .05, 0, 1)
    al = np.clip((fld - .40) / .05, 0, 1)
    lip = np.clip((fld - .40) / .24, 0, 1)  # rolls off into cooler shade at the edge
    snow = np.stack([176 + lip * 56 + sn * 20, 194 + lip * 42 + sn * 16, 222 + lip * 22 + sn * 10, al * 255], -1)
    bk = tile_noise(n, 5, 8, 6, 1)
    lic = tile_noise(n, 9, 12)
    bark = np.stack([50 + bk * 70, 43 + bk * 60, 38 + bk * 52], -1)
    bark = np.where((lic > .60)[..., None], bark * .5 + np.array([92, 100, 88]) * .5, bark)
    bark = np.concatenate([bark, np.full((n, n, 1), 255)], -1)
    a[S - n - 2:S - 2, 526:526 + n] = snow
    a[S - n - 2:S - 2, 780:780 + n] = bark
    # solid colour right up to the region borders
    a[S - 252:, 768:] = np.where(a[S - 252:, 768:, 3:] == 0, [80, 70, 62, 255], a[S - 252:, 768:])
    Image.fromarray(dilate(a)).save(os.path.join(C, 'needles.png'))
else:
    CW, CH, V = 192, 384, 8
    for ps, name in (('c', 'tree_imp_color'), ('n', 'tree_imp_normal')):
        sheet = np.zeros((CH * 5, CW * V, 4), np.uint8)
        for i in range(5):
            for v in range(V):
                sheet[i * CH:(i + 1) * CH, v * CW:(v + 1) * CW] = np.asarray(Image.open(os.path.join(C, 'imp', f'{ps}_{i}_{v}.png')).convert('RGBA'))
        if ps == 'c':
            # renders are linear; store as sRGB
            x = sheet[..., :3] / 255
            sheet[..., :3] = (np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055) * 255).astype(np.uint8)
        im = Image.fromarray(dilate(sheet))
        im.save(os.path.join(OUT, name + '.webp'), quality=88, exact=True)
        im.resize((sheet.shape[1] // 2, sheet.shape[0] // 2)).save(os.path.join(C, name + '_preview.png'))
    print('packed', sheet.shape)
