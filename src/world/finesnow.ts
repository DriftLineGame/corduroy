import { CELL, HALF, N, SIZE } from './layout';
import type { SnowGrid } from './snow';

const MAX_DENSITY = 620;

/** Fine cells are 25 cm, kept in 8 m tiles that only exist where something has touched the snow. */
export const FINE = 0.25;
export const TILE = 32;
const T = TILE, TN = SIZE / (T * FINE), GN = SIZE / FINE, PER = CELL / FINE;
export const MAX_TILES = 1600;
/** How many tiles to let go at once when there are too many, so it happens rarely. */
const BATCH = 24;
/** Tiles at least this far from the camera's snow are not in the picture's close-up layer, nor are their neighbours. */
const OUT = 20;
/** Density of snow that has been cut and rolled. */
export const WORKED = 340;
/** State value for "scraped to the ground". */
export const BARE = -1;

export interface Tile {
  /** Height above the 2 m grid's own surface, metres. */
  h: Float32Array;
  /** Above 0: loose snow lying on top, metres. Below 0: how far it has been pressed. BARE: scraped. */
  s: Float32Array;
}
const key = (i: number, j: number) => (j >> 5) * TN + (i >> 5);
const loc = (i: number, j: number) => (j & 31) * T + (i & 31);

/**
 * The close-up snow. The 2 m grid stays the truth for scores and far views; this holds everything smaller:
 * the pile in front of a blade, windrows, ruts. Finished work is folded back into the grid without
 * moving the surface, because each grid point is taken out of the fine layer with the same weights it is drawn with.
 */
export class FineSnow {
  readonly tiles = new Map<number, Tile>();
  /** Changed since the renderer last looked, in fine cells. */
  dirty = { i0: GN, j0: GN, i1: -1, j1: -1 };
  /** Set when everything must be redrawn. */
  all = true;
  /** Grid points whose share of the fine layer still has to be folded in. */
  readonly pending = new Set<number>();
  /** Snow moved in or out of each grid point's share since it was last folded, kg per square metre. */
  private readonly owed = new Float32Array(N * N);
  /** The tile the close-up picture is centred on. */
  readonly eye = { a: -1e6, b: -1e6 };
  private lastKey = -1;
  private last: Tile | undefined;

  constructor(private readonly g: SnowGrid) {}

  clear(): void { this.tiles.clear(); this.pending.clear(); this.owed.fill(0); this.lastKey = -1; this.last = undefined; this.all = true; }

  private tile(i: number, j: number): Tile | undefined {
    const k = key(i, j);
    if (k !== this.lastKey) { this.lastKey = k; this.last = this.tiles.get(k); }
    return this.last;
  }
  private make(i: number, j: number): Tile {
    let t = this.tile(i, j);
    if (!t) {
      if (this.tiles.size >= MAX_TILES) this.forget(i >> 5, j >> 5);
      t = { h: new Float32Array(T * T), s: new Float32Array(T * T) };
      this.tiles.set(key(i, j), t);
      this.lastKey = key(i, j); this.last = t;
    }
    return t;
  }
  /** Its average height is gone from the picture too: redraw the band of the hill it was in. */
  private level(k: number): void { const j = (Math.floor(k / TN) * T) / PER; this.g.bands[(j - 1 < 0 ? 0 : j - 1) >> 6] = 1; this.g.bands[Math.min(this.g.bands.length - 1, (j + T / PER) >> 6)] = 1; }
  /** Forget a tile whose shape no longer shows. */
  drop(k: number): void { this.tiles.delete(k); this.level(k); this.lastKey = -1; this.last = undefined; this.all = true; }
  /**
   * Too many tiles: fold the oldest into the grid for good, far from the camera and from the work at tile (a, b).
   * Folding here must never make a tile, or one fold would start the next without end.
   */
  private forget(a: number, b: number): void {
    const E = this.eye, off = (k: number, x: number, y: number) => Math.max(Math.abs((k % TN) - x), Math.abs(Math.floor(k / TN) - y)), D = this.dirty, was = { ...D };
    const go: number[] = [];
    let seen = true;
    for (const k of this.tiles.keys()) { if (off(k, E.a, E.b) >= OUT && off(k, a, b) > 3) { go.push(k); if (go.length === BATCH) break; } }
    if (!go.length) { seen = false; for (const k of this.tiles.keys()) if (off(k, a, b) > 3) { go.push(k); if (go.length === BATCH) break; } }
    for (const k of go) {
      const i0 = ((k % TN) * T) / PER, j0 = (Math.floor(k / TN) * T) / PER;
      for (let y = 0; y <= T / PER; y++) for (let x = 0; x <= T / PER; x++) this.fold((j0 + y) * N + i0 + x, false);
      this.tiles.delete(k); this.level(k);
      this.lastKey = -1; this.last = undefined;
    }
    // nothing of it was in the close-up picture, so that need not be drawn again
    if (seen) Object.assign(D, was); else this.all = true;
  }

  static cell(v: number): number { return Math.round((v + HALF) / FINE); }
  static pos(i: number): number { return i * FINE - HALF; }
  /** The tile at tile coordinates, if it exists. */
  at(a: number, b: number): Tile | undefined { return a < 0 || b < 0 || a >= TN || b >= TN ? undefined : this.tiles.get(b * TN + a); }
  /** The renderer has caught up. */
  clean(): void { const d = this.dirty; d.i0 = d.j0 = GN; d.i1 = d.j1 = -1; }
  h(i: number, j: number): number { const t = this.tile(i, j); return t ? t.h[loc(i, j)] : 0; }
  s(i: number, j: number): number { const t = this.tile(i, j); return t ? t.s[loc(i, j)] : 0; }
  state(x: number, z: number): number { return this.s(FineSnow.cell(x), FineSnow.cell(z)); }

  /** Average height of the piles and ruts round a grid point, metres. */
  mean(i: number, j: number): number {
    if (!this.tiles.size) return 0;
    const a = i * PER, b = j * PER;
    // most of the hill has none: look at the corners' tiles first
    if (!this.tile(a - 3, b - 3) && !this.tile(a + 3, b - 3) && !this.tile(a - 3, b + 3) && !this.tile(a + 3, b + 3)) return 0;
    let s = 0;
    for (let y = -3; y <= 3; y += 2) for (let x = -3; x <= 3; x += 2) s += this.h(a + x, b + y);
    return s / 16;
  }
  /** Smooth fine height at a point. */
  height(x: number, z: number): number {
    if (!this.tiles.size) return 0;
    const gx = (x + HALF) / FINE, gz = (z + HALF) / FINE, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j;
    return (this.h(i, j) * (1 - u) + this.h(i + 1, j) * u) * (1 - v) + (this.h(i, j + 1) * (1 - u) + this.h(i + 1, j + 1) * u) * v;
  }

  set(i: number, j: number, h: number, s: number): void {
    if (i < 0 || j < 0 || i >= GN || j >= GN) return;
    const t = this.make(i, j), l = loc(i, j);
    if (t.h[l] !== h) {
      // the four grid points around it share this cell
      const a = Math.floor(i / PER), b = Math.floor(j / PER);
      const k = b * N + a;
      if (!this.pending.has(k) || !this.pending.has(k + N + 1)) { this.pending.add(k); this.pending.add(k + 1); this.pending.add(k + N); this.pending.add(k + N + 1); }
    }
    t.h[l] = h; t.s[l] = s;
    const d = this.dirty;
    if (i < d.i0) d.i0 = i; if (i > d.i1) d.i1 = i;
    if (j < d.j0) d.j0 = j; if (j > d.j1) d.j1 = j;
  }

  /** Loose snow around a grid point loses its sharp tips and edges, the way a fresh heap settles. Nothing is made or lost. */
  soften(k: number): void {
    const ci = (k % N) * PER, cj = Math.floor(k / N) * PER, g = this.g;
    const up = (i: number, j: number) => g.sample(g.surface, FineSnow.pos(i), FineSnow.pos(j)) + this.h(i, j);
    for (let t = 0; t < 2; t++) for (let b = -PER / 2; b < PER / 2; b++) for (let a = -PER / 2; a < PER / 2; a++) {
      const i = ci + a, j = cj + b, s = this.s(i, j);
      if (s < 0.03 || i < 1 || j < 1 || i >= GN - 1 || j >= GN - 1) continue;
      const e = up(i + 1, j), w = up(i - 1, j), n = up(i, j - 1), q = up(i, j + 1), over = up(i, j) - (e + w + n + q) / 4;
      if (over < 0.02) continue;
      const m = Math.min(s, (over - 0.01) * 0.8) / 4;
      this.set(i, j, this.h(i, j) - m * 4, Math.max(0, s - m * 4) || -0.05); this.carry(i, j, -m * 4 * WORKED);
      for (const [x, y] of [[i + 1, j], [i - 1, j], [i, j - 1], [i, j + 1]]) { this.set(x, y, this.h(x, y) + m, Math.max(0, this.s(x, y)) + m); this.carry(x, y, m * WORKED); }
    }
  }

  /** Move one grid point's share of the fine layer into the grid. The drawn surface does not move. grow: false leaves out tiles that do not exist. */
  fold(k: number, grow = true): void {
    this.pending.delete(k);
    const ci = (k % N) * PER, cj = Math.floor(k / N) * PER;
    let sum = 0;
    for (let b = 1 - PER; b < PER; b++) for (let a = 1 - PER; a < PER; a++) {
      const h = this.h(ci + a, cj + b);
      if (h) sum += h * (1 - Math.abs(a) / PER) * (1 - Math.abs(b) / PER);
    }
    // snow dumped on or cut from corduroy spoils it; the tiller smoothing its own bed does not
    const g = this.g, hurt = Math.abs(this.owed[k]) / 350 - 0.02, kg = g.depth[k] * g.density[k] + this.owed[k];
    let d = sum / (PER * PER);
    d = Math.max(d, 0.01 - g.depth[k]);
    if (Math.abs(d) < 0.0015 && Math.abs(this.owed[k]) < 0.5) return;
    // the mass is known exactly, so pressed snow comes out denser and nothing is made or lost
    g.depth[k] += d;
    const den = Math.min(MAX_DENSITY, Math.max(60, kg / g.depth[k]));
    g.density[k] = den;
    this.owed[k] = kg - den * g.depth[k];
    if (hurt > 0) g.quality[k] = g.quality[k] * (1 - Math.min(1, hurt * 9));
    g.touch(k);
    for (let b = 1 - PER; b < PER; b++) for (let a = 1 - PER; a < PER; a++) {
      const i = ci + a, j = cj + b, w = (1 - Math.abs(a) / PER) * (1 - Math.abs(b) / PER);
      if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
      const t = grow ? this.make(i, j) : this.tile(i, j);
      if (t) t.h[loc(i, j)] -= d * w;
    }
    const D = this.dirty;
    D.i0 = Math.min(D.i0, Math.max(0, ci - PER)); D.i1 = Math.max(D.i1, Math.min(GN - 1, ci + PER));
    D.j0 = Math.min(D.j0, Math.max(0, cj - PER)); D.j1 = Math.max(D.j1, Math.min(GN - 1, cj + PER));
  }

  /** Snow carried to (or from, below 0) a fine cell, kg per square metre of that cell. */
  carry(i: number, j: number, kg: number): void {
    const a = Math.min(N - 2, Math.floor(i / PER)), b = Math.min(N - 2, Math.floor(j / PER)), u = i / PER - a, v = j / PER - b, k = b * N + a, m = kg / (PER * PER), o = this.owed;
    o[k] += m * (1 - u) * (1 - v); o[k + 1] += m * u * (1 - v); o[k + N] += m * (1 - u) * v; o[k + N + 1] += m * u * v;
    this.pending.add(k); this.pending.add(k + 1); this.pending.add(k + N); this.pending.add(k + N + 1);
  }

  /** Fold every waiting point that ok allows, or all of them. */
  settle(ok?: (x: number, z: number) => boolean): void {
    const L = [...this.pending].filter((k) => !ok || ok((k % N) * CELL - HALF, Math.floor(k / N) * CELL - HALF));
    for (const k of L) this.soften(k);
    for (const k of L) this.fold(k);
  }

  /** Mass not folded in yet, kg. */
  mass(): number {
    let m = 0;
    for (const v of this.owed) m += v;
    return m * CELL * CELL;
  }

  /** Tiles worth keeping: a list of numbers, then heights in millimetres, then states in centimetres. */
  pack(): Uint8Array {
    const keep: [number, Tile][] = [];
    for (const [k, t] of this.tiles) {
      let big = false;
      for (let l = 0; l < T * T && !big; l++) big = Math.abs(t.h[l]) > 0.008 || t.s[l] > 0.02 || t.s[l] === BARE;
      if (big) keep.push([k, t]);
    }
    const n = keep.length, C = T * T, out = new Uint8Array(4 + n * (4 + C * 3)), v = new DataView(out.buffer);
    v.setUint32(0, n, true);
    let o = 4;
    for (const [k] of keep) { v.setUint32(o, k, true); o += 4; }
    // low bytes, high bytes and states apart, which squeezes better
    keep.forEach(([, t], q) => {
      for (let l = 0; l < C; l++) {
        const mm = Math.max(-32768, Math.min(32767, Math.round(t.h[l] * 1000)));
        out[o + q * C + l] = mm & 255; out[o + (n + q) * C + l] = (mm >> 8) & 255;
        out[o + (2 * n + q) * C + l] = Math.max(-100, Math.min(127, Math.round(t.s[l] * 100))) & 255;
      }
    });
    return out;
  }
  unpack(b: Uint8Array | undefined): void {
    this.clear();
    if (!b || b.length < 4) return;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(0, true), C = T * T;
    if (b.length !== 4 + n * (4 + C * 3)) throw new Error('The close-up snow in this save is damaged.');
    const o = 4 + n * 4;
    for (let q = 0; q < n; q++) {
      const k = v.getUint32(4 + q * 4, true), t: Tile = { h: new Float32Array(C), s: new Float32Array(C) };
      if (k >= TN * TN) throw new Error('The close-up snow in this save is damaged.');
      for (let l = 0; l < C; l++) {
        t.h[l] = (((b[o + q * C + l] | (b[o + (n + q) * C + l] << 8)) << 16) >> 16) / 1000;
        t.s[l] = ((b[o + (2 * n + q) * C + l] << 24) >> 24) / 100;
      }
      this.tiles.set(k, t);
    }
  }
}
