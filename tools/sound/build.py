"""Turns CC0 field recordings into the seamless machine loops in public/audio.

  python3 tools/sound/build.py RAW_DIR [ski]      (needs numpy, scipy and ffmpeg)

RAW_DIR holds the Freesound previews as <sound id>.mp3. Sources and authors are in CREDITS.md.
Each loop gets a steady engine note, even loudness and a hidden 0.2 s run-up at both ends,
so gaps that MP3 adds at the ends are never heard (see PAD in src/audio/sound.ts).
"""
import subprocess, sys, os, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt

RAW, OUT = sys.argv[1], os.path.join(os.path.dirname(__file__), '../../public/audio')
R, PAD = 44100, 0.2
rng = np.random.default_rng(7)

def load(n):
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-i', f'{RAW}/{n}.mp3', '-ac', '1', '-ar', str(R), t.name], check=True)
        return wavfile.read(t.name)[1].astype(float) / 32768
def cut(n, *spans): x = load(n); return [x[int(a * R):int(b * R)] for a, b in spans]
def band(x, lo=None, hi=None):
    if lo: x = sosfiltfilt(butter(3, lo, 'high', fs=R, output='sos'), x)
    if hi: x = sosfiltfilt(butter(3, hi, 'low', fs=R, output='sos'), x)
    return x

def pitch(x, start, wander=0.05):
    """Follow the firing note from a first guess, by its harmonics and half orders."""
    hop, win = int(0.03 * R), int(0.18 * R); N = 1 << 16
    f = np.fft.rfftfreq(N, 1 / R); out = []; g = start
    pad = np.pad(x, win // 2, mode='reflect')
    for i in range(0, len(x), hop):
        P = np.abs(np.fft.rfft(pad[i:i + win] * np.hanning(win), N)) ** 0.6
        c = g * np.linspace(1 - wander, 1 + wander, 61)
        s = np.array([sum(np.interp(k * q, f, P) for k in (0.5, 1, 1.5, 2, 3, 4)) for q in c]) * (1 - 0.8 * ((c / g - 1) / wander / 2) ** 2)
        g = c[np.argmax(s)]; out.append(g)
    p = np.convolve(np.pad(out, 3, mode='edge'), np.ones(7) / 7, 'valid')
    return np.interp(np.arange(len(x)), np.arange(len(p)) * hop, p)
def steady(x, start, to):
    """Resample so the note stays at one pitch."""
    p = pitch(x, start); t = np.concatenate([[0], np.cumsum(p / to)])[:-1]
    print(f'    note {p.min():.0f} to {p.max():.0f} Hz, now {to}')
    return np.interp(np.arange(0, t[-1]), t, x)
def even(x, secs=0.3):
    """Take out slow swells but keep every beat."""
    n = int(secs * R); e = np.sqrt(np.convolve(np.pad(x * x, n // 2, mode='reflect'), np.hanning(n) / np.hanning(n).sum(), 'same')[n // 2:n // 2 + len(x)])
    return x / np.maximum(e, e.max() * 0.02)

def match(a, b, reach, n):
    """Where near the start of b does it best carry on from a?"""
    m = np.correlate(b[:n + reach], a[:n], 'valid')
    e = np.sqrt(np.convolve(b[:n + reach] ** 2, np.ones(n), 'valid') * (a[:n] ** 2).sum()) + 1e-9
    return int(np.argmax(m / e))
def quilt(parts, secs, grain, fade=0.05, reach=0.03):
    """A long loop from short recordings: random grains, joined where the waves line up."""
    n, r = int(fade * R), int(reach * R); w = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n))
    parts = [p for p in parts if len(p) > grain * R + n * 2 + r + 9]
    size = np.array([len(p) for p in parts], float)
    def grab():
        p = parts[rng.choice(len(parts), p=size / size.sum())]; k = rng.integers(0, len(p) - int(grain * R) - n - r - 2)
        return p[k:k + int(grain * R) + n + r]
    out = grab()[:int(grain * R)]
    while len(out) < (secs + 0.6) * R:
        g = grab(); k = match(out[-n:], g, r, n); g = g[k:k + int(grain * R)]
        out = np.concatenate([out[:-n], out[-n:] * (1 - w) + g[:n] * w, g[n:]])
    at = int(secs * R); e = at + match(out[:n], out[at:], r * 2, n)
    loop = out[:e].copy(); loop[:n] = out[e:e + n] * (1 - w) + out[:n] * w
    return loop

def save(name, loop, rms=-20):
    loop = loop - loop.mean(); loop *= 10 ** (rms / 20) / loop.std()
    loop = np.tanh(loop / 0.9) * 0.9  # rounds off the odd click
    p = int(PAD * R); x = np.concatenate([loop[-p:], loop, loop[:p]])
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        wavfile.write(t.name, R, (x * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t.name, '-ac', '1', '-ar', str(R), '-b:a', '96k', '-map_metadata', '-1', f'{OUT}/{name}.mp3'], check=True)
    print(f'{name:14} {len(loop) / R:.3f} s  peak {np.abs(loop).max():.2f}  {os.path.getsize(f"{OUT}/{name}.mp3") // 1024} KB')

def engine(name, n, spans, start, to, secs=5, grain=0.7, lo=28, hi=None):
    save(name, quilt([even(steady(band(p, lo, hi), start, to)) for p in cut(n, *spans)], secs, grain))
def texture(name, parts, secs=5, grain=0.6, smooth=0.3): save(name, quilt([even(p, smooth) for p in parts], secs, grain, 0.08))
def loud(n, floor, lo=None, hi=None, least=0.35):
    """Only the parts of a recording where something is happening."""
    x = load(n); h = int(0.05 * R); e = np.array([np.std(x[i:i + h]) for i in range(0, len(x) - h, h)]); on = 20 * np.log10(e + 1e-9) > floor
    x = band(x, lo, hi); out = []; k = 0
    while k < len(on):
        j = k
        while j < len(on) and on[j]: j += 1
        if (j - k) * 0.05 > least: out.append(x[k * h:j * h])
        k = max(j, k + 1)
    print(f'    {name_of(n)}: {len(out)} parts, {sum(map(len, out)) / R:.1f} s'); return out
def steps(name, n, count=8, slot=0.5, lo=70):
    """Single footsteps, loudest and cleanest first, one every half second. Played one at a time."""
    x = band(load(n), lo); h = int(0.01 * R); e = np.array([np.std(x[i:i + h]) for i in range(0, len(x) - h, h)]); found = []
    for i in range(12, len(e) - 50):
        if e[i] == e[max(0, i - 25):i + 25].max():
            a = i  # back to where the foot first touches
            while a > i - 18 and e[a - 1] > e[i] * 0.10: a -= 1
            before = e[max(0, a - 8):a].mean() / e[i]; found.append((before, e[i], a))
    mid = np.median([f[1] for f in found]); best = sorted(f for f in found if 0.6 * mid < f[1] < 3 * mid)[:count]
    out = np.zeros(int(count * slot * R)); w = int((slot - 0.06) * R); fade = np.ones(w); fade[:220] = np.linspace(0, 1, 220); fade[-int(0.16 * R):] = np.linspace(1, 0, int(0.16 * R)) ** 2
    for k, (_, _, a) in enumerate(best):
        g = x[a * h:a * h + w] * fade; g = g / np.sqrt((g ** 2).mean()) * 0.075; out[int(k * slot * R):int(k * slot * R) + w] = np.tanh(g / 0.8) * 0.8
    with tempfile.NamedTemporaryFile(suffix='.wav') as t:
        wavfile.write(t.name, R, (out * 32767).astype(np.int16)); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', t.name, '-ac', '1', '-b:a', '96k', '-map_metadata', '-1', f'{OUT}/{name}.mp3'], check=True)
    print(f'{name:14} {len(best)} of {len(found)} steps, peak {np.abs(out).max():.2f}')
def name_of(n): return f'recording {n}'

def skiing():
    texture('ski-glide', [band(p, 260, 5200) for p in cut(592379, (1.75, 3.65))], secs=5, grain=0.7, smooth=0.25)
    texture('ski-carve', [band(p, 220) for p in cut(592379, (0.40, 1.45), (4.0, 5.0))], secs=4, grain=0.4, smooth=0.14)
    steps('steps-firm', 559459)
    steps('steps-soft', 453168)

if __name__ == '__main__':
    if len(sys.argv) > 2: skiing(); sys.exit()  # only the skiing sounds
    # ---- snowcat: a big slow diesel on steel tracks
    engine('cat-idle', 565598, [(11, 42)], 42.6, 42.6, secs=7, grain=1.4)
    engine('cat-load', 165199, [(14, 24), (52, 59)], 79, 79, secs=7, grain=1.2)
    engine('cat-high', 438113, [(40, 51)], 103, 103, secs=6, grain=1.0, lo=80)
    texture('cat-tracks', [band(p, 320) for p in cut(329800, (2.2, 13.2))], secs=6, grain=1.1)
    texture('cat-hydraulic', [band(p, 250, 7000) for p in cut(212941, (4.65, 6.2), (3.0, 3.9))], secs=3, grain=0.4)
    texture('cat-tiller', [band(p, 120) for p in cut(187564, (18.4, 22.8))], secs=4, grain=0.9)
    texture('snow-spray', [band(p, 350) for p in cut(843392, (30, 55))], secs=5, grain=1.2)
    # ---- truck: a tired V8 with a loud exhaust on winter tyres
    engine('truck-idle', 651534, [(5.9, 8.3)], 63, 63, secs=5, grain=0.75)
    engine('truck-load', 127981, [(0.55, 1.75)], 160, 163, secs=4, grain=0.35)
    engine('truck-high', 433866, [(2.3, 3.7), (6.75, 8.6)], 126, 126, secs=5, grain=0.4, lo=45)
    a = quilt([even(p) for p in loud(66048, -36, 250, 9000, 1)], 5, 0.8, 0.08); b = quilt([even(band(p, 50, 900)) for p in cut(179121, (0.5, 22))], 6, 1.2, 0.08)[:len(a)]
    texture('truck-tires', [np.concatenate([a, a]) * 0.7 + np.concatenate([b, b]) * 0.7], secs=5, grain=1.0)
    texture('truck-pump', [band(p, 90, 7000) for p in cut(342463, (54.2, 56.3), (60.2, 62.4))], secs=4, grain=0.7, smooth=0.16)
    texture('snow-scrape', loud(382270, -38, 180), secs=5, grain=0.3, smooth=0.2)
    # ---- on skis, on a board and on foot
    skiing()
