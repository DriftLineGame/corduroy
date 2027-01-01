import { APRONS, BUILDINGS, CELL, HALF, N, PATHS, RUNS, WORKSHOP, footprint, nearest, type Near, type RunDef, type RunId } from './layout';
import { FineSnow } from './finesnow';
import { angDiff, clamp, fbm, lerp, smooth } from './noise';
import { Ground, zoneOf, type Terrain } from './terrain';

/** Snow densities, kg per cubic metre. */
export const FRESH = 110, SETTLED = 250, GROOMED = 430, MAX_DENSITY = 620;
const AREA = CELL * CELL;

/** Groomed quality at which a cell counts as groomed. */
export const GROOMED_AT = 0.5;

/**
 * The snow grid: the single source of truth for physics, visuals, scoring and saves.
 * Sample points sit every 2 m; each stands for a 2 x 2 m patch around it.
 */
export class SnowGrid {
  readonly depth = new Float32Array(N * N); // metres
  readonly density = new Float32Array(N * N); // kg/m3
  readonly quality = new Uint8Array(N * N); // groomed 0..255
  readonly dir = new Uint8Array(N * N); // groom heading, 256 steps per half turn
  readonly ice = new Uint8Array(N * N);
  readonly bumps = new Uint8Array(N * N);
  /** Surface height (ground + snow), kept in step with depth. */
  readonly surface = new Float32Array(N * N);
  /** Bounds of cells changed since the renderer last looked. */
  dirty = { i0: N, j0: N, i1: -1, j1: -1 };
  /** Goes up with every edit, so scores know when to refresh. */
  version = 0;

  /** Piles, windrows and ruts, close up. */
  readonly fine = new FineSnow(this);

  constructor(readonly terrain: Terrain) {
    this.reset();
  }

  /** Snow standing more than most metres above the ground around it slides down onto its four neighbours. Nothing is made or lost. */
  slump(cells: readonly number[], most: number): void {
    const s = this.surface;
    for (const k of cells) {
      const over = s[k] - (s[k - 1] + s[k + 1] + s[k - N] + s[k + N]) / 4 - most;
      if (over <= 0 || this.depth[k] < 0.3) continue;
      const rho = this.density[k], kg = this.cut(k, Math.min(this.depth[k] * 0.5, over * 0.8));
      for (const q of [k - 1, k + 1, k - N, k + N]) this.add(q, kg / 4, rho);
    }
  }

  /** December 1: natural snow in the woods, a thin but skiable green run. Later winters can begin barer. */
  reset(cover = 1): void {
    this.fine.clear();
    const near: Near = { d: 0, s: 0, side: 0, i: 0 };
    const { h, zone, ground } = this.terrain;
    for (let j = 0; j < N; j++) {
      const z = j * CELL - HALF;
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF, k = j * N + i;
        const drift = fbm(x / 34, z / 34, 3, 301), fine = fbm(x / 8, z / 8, 2, 311);
        let d = 0.62 + drift * 0.3 + fine * 0.08 + smooth(0, 200, h[k]) * 0.25;
        const zn = zone[k];
        if (zn === 1) {
          nearest(PATHS.green, x, z, near);
          d = 0.36 + drift * 0.14 + fine * 0.07 + smooth(6, 12, near.d) * 0.12;
        } else if (zn === 4 || zn === 5) d = 0.2 + drift * 0.05 + fine * 0.03;
        if (ground[k] === Ground.Rock) {
          const sx = i > 0 && i < N - 1 ? (h[k + 1] - h[k - 1]) / 4 : 0, sz = j > 0 && j < N - 1 ? (h[k + N] - h[k - N]) / 4 : 0;
          d *= 1 - 0.95 * smooth(0.75, 1.25, Math.hypot(sx, sz));
        }
        if (z > 190 && z < 290 && x > -70 && x < 150) {
          for (const b of BUILDINGS) if (b.w > 3.9) d = lerp(0.05, d, smooth(0.5, 4, footprint(b, x, z)));
          d = lerp(0.05, d, smooth(0.5, 4, footprint(WORKSHOP, x, z)));
          for (const [ax, az, hw, hd] of APRONS) d = lerp(Math.min(d, 0.13 + fine * 0.03), d, smooth(0, 5, footprint({ x: ax, z: az, w: hw * 2, d: hd * 2 }, x, z)));
        }
        this.depth[k] = Math.max(0.04 * cover, d * cover);
        this.density[k] = zn === 1 ? 290 : 180;
        this.quality[k] = 0;
        this.dir[k] = 0;
        this.ice[k] = 0;
        this.bumps[k] = zn === 1 ? 70 + fine * 60 : 20;
        this.surface[k] = h[k] + this.depth[k];
      }
    }
    this.markAll();
  }

  markAll(): void {
    this.dirty = { i0: 0, j0: 0, i1: N - 1, j1: N - 1 };
    this.version++;
  }

  /** Bands of 64 rows whose picture is out of date after weather. The renderer catches up one band a frame. */
  readonly bands = new Uint8Array(Math.ceil(N / 64));
  /** Rows j0 to j1 were changed by the weather. */
  sweep(j0: number, j1: number): void { for (let b = j0 >> 6; b <= j1 >> 6; b++) this.bands[b] = 1; }

  touch(k: number): void {
    const i = k % N, j = (k / N) | 0, d = this.dirty;
    if (i < d.i0) d.i0 = i;
    if (i > d.i1) d.i1 = i;
    if (j < d.j0) d.j0 = j;
    if (j > d.j1) d.j1 = j;
    this.surface[k] = this.terrain.h[k] + this.depth[k];
    this.version++;
  }

  index(x: number, z: number): number {
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    return clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1);
  }

  /** Snow surface height, piles and ruts included. */
  height(x: number, z: number): number {
    return this.sample(this.surface, x, z) + this.fine.height(x, z);
  }
  /** Height of the ground under the snow. */
  floor(x: number, z: number): number { return this.sample(this.surface, x, z) - this.sample(this.depth, x, z); }
  /** Snow depth at a point, piles and ruts included. */
  depthAt(x: number, z: number): number {
    return Math.max(0, this.sample(this.depth, x, z) + this.fine.height(x, z));
  }

  sample(a: Float32Array | Uint8Array, x: number, z: number): number {
    const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
    const i = gx | 0, j = gz | 0, u = gx - i, v = gz - j, k = j * N + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + N] * (1 - u) + a[k + N + 1] * u) * v;
  }

  /** Snow mass over the whole grid or one zone, tonnes. For tests and scoring. */
  mass(): number {
    let m = 0;
    for (let k = 0; k < this.depth.length; k++) m += this.depth[k] * this.density[k];
    return (m * AREA + this.fine.mass()) / 1000;
  }

  /**
   * Take snow off a cell. Returns the mass removed (kg).
   * Never digs into the ground: the last centimetre stays.
   */
  cut(k: number, dh: number): number {
    const take = Math.min(dh, Math.max(0, this.depth[k] - 0.01));
    if (take <= 0) return 0;
    this.depth[k] -= take;
    this.quality[k] = this.quality[k] * (1 - Math.min(1, take * 12));
    this.touch(k);
    return take * AREA * this.density[k];
  }

  /** Add a mass of snow (kg) at a density, mixing with what is there. */
  add(k: number, kg: number, density: number): void {
    if (kg <= 0) return;
    const old = this.depth[k] * this.density[k] * AREA;
    const dh = kg / (density * AREA);
    this.depth[k] += dh;
    this.density[k] = (old + kg) / (this.depth[k] * AREA);
    this.quality[k] = this.quality[k] * (1 - Math.min(1, dh * 10));
    this.touch(k);
  }

  /** Squash snow toward a target density, keeping its mass. */
  compact(k: number, target: number, rate: number): void {
    const d = this.density[k];
    if (d >= target) return;
    const nd = d + (target - d) * clamp(rate, 0, 1);
    this.depth[k] *= d / nd;
    this.density[k] = nd;
    this.touch(k);
  }

  /** Fresh snowfall in metres. Buries corduroy and ice. */
  snowfall(k: number, metres: number, density = FRESH): void {
    this.add(k, metres * density * AREA, density);
    this.ice[k] = this.ice[k] * (1 - Math.min(1, metres * 20));
    this.bumps[k] = this.bumps[k] * (1 - Math.min(1, metres * 4));
  }

  /** Tracks and tyres rough up groomed snow. amount 0..1. */
  wear(k: number, amount: number): void {
    if (this.quality[k] === 0) return;
    this.quality[k] = Math.max(0, this.quality[k] * (1 - amount) - amount * 4);
    this.touch(k);
  }

  /**
   * One pass of the tiller over a cell. share is how much of the cell this step covered.
   * Returns nothing; the cell's quality moves toward target.
   */
  till(k: number, share: number, target: number, heading: number): void {
    const f = clamp(share, 0, 1);
    const q = Math.round(clamp(target, 0, 1) * 255);
    const old = this.quality[k];
    // a good pass repairs a bad one; a worse pass over good snow does harm it, but gently
    const rate = q >= old ? f : f * 0.5;
    this.quality[k] = clamp(Math.round(old + (q - old) * rate + (q > old ? 0.5 : -0.5)), 0, 255);
    this.dir[k] = encodeDir(heading);
    this.bumps[k] = this.bumps[k] * (1 - 0.9 * f);
    this.ice[k] = this.ice[k] * (1 - 0.6 * f);
    if (this.density[k] > GROOMED) {
      // hard ruts are chewed loose again, back to a groomed bed
      const d = this.density[k], nd = d + (GROOMED - d) * f;
      this.depth[k] *= d / nd;
      this.density[k] = nd;
    } else this.compact(k, lerp(this.density[k], GROOMED, target), f);
    this.touch(k);
  }

  /** Move heights in a small patch toward each other without losing mass. */
  level(cells: number[], strength: number, keep = 0): void {
    if (cells.length < 2) return;
    // work on residuals from a fitted plane so slopes stay slopes
    let n = 0, sx = 0, sz = 0, sy = 0;
    for (const k of cells) { sx += k % N; sz += (k / N) | 0; sy += this.surface[k]; n++; }
    sx /= n; sz /= n; sy /= n;
    let xx = 1e-6, zz = 1e-6, xz = 0, xy = 0, zy = 0;
    for (const k of cells) {
      const x = (k % N) - sx, z = ((k / N) | 0) - sz, y = this.surface[k] - sy;
      xx += x * x; zz += z * z; xz += x * z; xy += x * y; zy += z * y;
    }
    const det = xx * zz - xz * xz;
    const a = det > 1e-3 ? (xy * zz - zy * xz) / det : 0, b = det > 1e-3 ? (zy * xx - xy * xz) / det : 0;
    let load = 0;
    for (const k of cells) {
      const r = this.surface[k] - (sy + a * ((k % N) - sx) + b * (((k / N) | 0) - sz));
      if (r > 0) load += this.cut(k, keep ? Math.min(r * strength, Math.max(0, this.depth[k] - keep)) : r * strength);
    }
    if (load <= 0) return;
    let room = 0;
    const need: number[] = [];
    for (const k of cells) {
      const r = Math.max(0, sy + a * ((k % N) - sx) + b * (((k / N) | 0) - sz) - this.surface[k]);
      need.push(r); room += r;
    }
    cells.forEach((k, i) => this.add(k, room > 0 ? (load * need[i]) / room : load / cells.length, Math.max(this.density[k], 300)));
  }
}

/** Groom headings are the same forwards and backwards, so store a half turn. */
/** The whole grid as small byte blocks: millimetres of depth, and one byte for everything else. */
export function packSnow(g: SnowGrid): Record<string, Uint8Array> {
  g.fine.settle();
  const n = g.depth.length, d = new Uint8Array(n * 2), den = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const mm = Math.min(65535, Math.max(0, (g.depth[i] * 1000 + 0.5) | 0));
    d[i] = mm & 255; d[n + i] = mm >> 8;
    den[i] = Math.min(255, Math.max(0, (g.density[i] / 2.5 + 0.5) | 0));
  }
  return { depth: d, density: den, quality: new Uint8Array(g.quality), dir: new Uint8Array(g.dir), ice: new Uint8Array(g.ice), bumps: new Uint8Array(g.bumps), fine: g.fine.pack() };
}
/**
 * A fault in v2.3 to v13.5 could leave one point of the grid as a tower of snow. Anything standing that far above
 * all its neighbours is not real snow, so it goes back to their depth. Returns how many were mended.
 */
export function mend(g: SnowGrid): number {
  const D = g.depth, near: number[] = [], den: number[] = [];
  let n = 0;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    if (D[k] < 4) continue;
    near.length = den.length = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) { near.push(D[k + b * N + a]); den.push(g.density[k + b * N + a]); }
    near.sort((p, q) => p - q); den.sort((p, q) => p - q);
    if (D[k] - near[4] < 4) continue;
    D[k] = near[4]; g.density[k] = den[4]; g.surface[k] = g.terrain.h[k] + D[k]; n++;
  }
  return n;
}
export function unpackSnow(g: SnowGrid, b: Record<string, Uint8Array>): void {
  const n = g.depth.length;
  if (b.depth?.length !== n * 2) throw new Error('The snow in this save does not fit this mountain.');
  for (let i = 0; i < n; i++) {
    g.depth[i] = (b.depth[i] | (b.depth[n + i] << 8)) / 1000;
    g.density[i] = b.density[i] * 2.5;
    g.surface[i] = g.terrain.h[i] + g.depth[i];
  }
  g.quality.set(b.quality); g.dir.set(b.dir); g.ice.set(b.ice); g.bumps.set(b.bumps);
  mend(g);
  g.fine.unpack(b.fine);
  g.markAll();
}

export const encodeDir = (h: number) => {
  const t = ((h % Math.PI) + Math.PI) % Math.PI;
  return Math.round((t / Math.PI) * 256) & 255;
};
export const decodeDir = (d: number) => (d / 256) * Math.PI;

/**
 * Tiller result from 0 to 1. Slow, on settled snow of decent depth, near or below freezing: perfect.
 * speed in m/s, depth in metres, temp in Celsius.
 */
export function groomQuality(speed: number, depth: number, density: number, temp: number, best = 4.2): number {
  const v = Math.abs(speed);
  const pace = v < 0.4 ? 0.75 : v <= best ? 1 : 1 - 0.75 * smooth(best, best * 2, v);
  const cover = smooth(0.05, 0.22, depth);
  const powder = 1 - 0.45 * smooth(0.35, 0.8, depth) * smooth(260, 130, density);
  const heat = temp <= -1 ? 1 : 1 - 0.55 * smooth(-1, 5, temp);
  const cold = temp >= -18 ? 1 : 0.92;
  return clamp(pace * cover * powder * heat * cold, 0, 1);
}

export type Grade = 'S' | 'A' | 'B' | 'C' | '-';
export interface RunScore { percent: number; quality: number; grade: Grade; depth: number; thin: number; cells: number }

/** Live groomed percentage and grade for a run, read straight from the grid. */
export class RunScorer {
  private readonly cells = new Map<RunId, Uint32Array>();
  private readonly heading = new Map<RunId, Float32Array>();
  private readonly along = new Map<RunId, Float32Array>();

  constructor(private readonly snow: SnowGrid) { for (const r of RUNS) this.measure(r); }

  /** Find a run's cells, in order from the top down. */
  measure(r: RunDef): void {
    const near: Near = { d: 0, s: 0, side: 0, i: 0 }, p = PATHS[r.id], zone = zoneOf(r.id), list: [number, number, number][] = [];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < p.n; i++) { x0 = Math.min(x0, p.x[i]); x1 = Math.max(x1, p.x[i]); z0 = Math.min(z0, p.z[i]); z1 = Math.max(z1, p.z[i]); }
    const lo = (v: number) => clamp(Math.floor((v - r.width + HALF) / CELL), 0, N - 1), hi = (v: number) => clamp(Math.ceil((v + r.width + HALF) / CELL), 0, N - 1);
    for (let j = lo(z0); j <= hi(z1); j++) for (let i = lo(x0); i <= hi(x1); i++) {
      const k = j * N + i;
      if (this.snow.terrain.zone[k] !== zone) continue;
      nearest(p, i * CELL - HALF, j * CELL - HALF, near);
      // the outer metre is feathered edge that no groomer is judged on
      if (near.d > r.width / 2 - 1) continue;
      list.push([k, Math.atan2(p.x[near.i + 1] - p.x[near.i], p.z[near.i + 1] - p.z[near.i]), near.s]);
    }
    list.sort((a, b) => a[2] - b[2]);
    this.cells.set(r.id, Uint32Array.from(list, (v) => v[0]));
    this.heading.set(r.id, Float32Array.from(list, (v) => v[1]));
    this.along.set(r.id, Float32Array.from(list, (v) => v[2]));
  }
  /** Forget runs that no longer exist. */
  prune(): void { for (const id of [...this.cells.keys()]) if (!PATHS[id]) { this.cells.delete(id); this.heading.delete(id); this.along.delete(id); } }
  heads(id: RunId): Float32Array { return this.heading.get(id)!; }
  /** Metres from the top for each cell in list(). */
  metres(id: RunId): Float32Array { return this.along.get(id)!; }

  list(id: RunId): Uint32Array {
    return this.cells.get(id)!;
  }

  score(id: RunId): RunScore {
    const s = this.snow, cells = this.cells.get(id)!, heads = this.heading.get(id)!;
    let done = 0, q = 0, depth = 0, thin = 0;
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i], v = s.quality[k] / 255;
      depth += s.depth[k];
      if (s.depth[k] < 0.15) thin++;
      if (v >= GROOMED_AT) {
        done++;
        // stripes that run with the fall line score higher than wandering ones
        const off = Math.abs(angDiff(decodeDir(s.dir[k]) * 2, heads[i] * 2)) / 2;
        q += v * (1 - 0.3 * smooth(0.25, 1.2, off));
      }
    }
    const n = cells.length;
    const percent = (done / n) * 100;
    const quality = done ? q / done : 0;
    return { percent, quality, grade: gradeOf(percent, quality), depth: depth / n, thin: thin / n, cells: n };
  }
}

export function gradeOf(percent: number, quality: number): Grade {
  if (percent < 15) return '-';
  if (percent >= 95 && quality >= 0.88) return 'S';
  if (percent >= 85 && quality >= 0.76) return 'A';
  if (percent >= 65 && quality >= 0.6) return 'B';
  return 'C';
}
