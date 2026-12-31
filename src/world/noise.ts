/** Integer-hash noise. No Math.sin, so every browser builds exactly the same mountain. */

export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise, 0 to 1. */
export function vnoise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise, roughly -1 to 1. */
export function fbm(x: number, y: number, oct: number, seed = 0, gain = 0.5): number {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += (vnoise(x, y, seed + i * 17) * 2 - 1) * a;
    n += a;
    a *= gain;
    const t = x * 1.62 - y * 1.18;
    y = x * 1.18 + y * 1.62;
    x = t;
  }
  return s / n;
}

/** Ridged noise for rock and peaks, 0 to 1. */
export function ridged(x: number, y: number, oct: number, seed = 0): number {
  let s = 0, a = 1, n = 0, prev = 1;
  for (let i = 0; i < oct; i++) {
    let r = 1 - Math.abs(vnoise(x, y, seed + i * 31) * 2 - 1);
    r *= r;
    s += r * a * prev;
    n += a;
    prev = r;
    a *= 0.5;
    const t = x * 1.62 - y * 1.18;
    y = x * 1.18 + y * 1.62;
    x = t;
  }
  return s / n;
}

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Angle difference wrapped to -PI..PI. */
export const angDiff = (a: number, b: number) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth approach that behaves the same at any frame rate. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
