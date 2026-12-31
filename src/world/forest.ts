import { CELL, GARAGE, HALF, LIFT, LOT, N, PATHS, ROAD_PATH, RUNS, SIZE, nearest, type Near } from './layout';
import { clamp, fbm, hash2, smooth } from './noise';
import type { Terrain } from './terrain';

export const VARIANTS = 5;

/** Every tree on the mountain as flat arrays: x, y, z, scale, yaw, variant, flags. */
export class Forest {
  readonly n: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly scale: Float32Array;
  readonly yaw: Float32Array;
  readonly kind: Uint8Array;
  /** 0 wild, otherwise the run (1 to 3) whose clearing removes it. */
  readonly run: Uint8Array;
  /** 1 once a tree has been cut or mulched. */
  readonly gone: Uint8Array;
  /** Canopy height per 8 m cell for long-distance shadows and ground shade. */
  readonly canopy: Float32Array;
  static readonly CG = 8;
  static readonly CN = SIZE / 8;
  /** Trees bucketed on a 16 m grid for collision and near-tree lookup. */
  static readonly BG = 16;
  static readonly BN = SIZE / 16;
  readonly bucketStart: Uint32Array;
  readonly bucketItems: Uint32Array;

  constructor(t: Terrain) {
    const step = 5.4;
    const cols = Math.floor(SIZE / step);
    const xs: number[] = [], zs: number[] = [], sc: number[] = [], kd: number[] = [], rn: number[] = [];
    const near: Near = { d: 0, s: 0, side: 0, i: 0 };
    const [bx, bz] = LIFT.bottom, [tx, tz] = LIFT.top;
    const lx = tx - bx, lz = tz - bz, ll = lx * lx + lz * lz;
    for (let j = 0; j < cols; j++) {
      for (let i = 0; i < cols; i++) {
        const x = (i + 0.1 + 0.8 * hash2(i, j, 1)) * step - HALF, z = (j + 0.1 + 0.8 * hash2(i, j, 2)) * step - HALF;
        const h = t.height(x, z);
        const r = hash2(i, j, 3);
        const slope = Math.hypot(t.height(x + 3, z) - t.height(x - 3, z), t.height(x, z + 3) - t.height(x, z - 3)) / 6;
        let dens = 0.62 + fbm(x / 95, z / 95, 3, 101) * 0.75;
        dens *= smooth(330, 215, h) * smooth(1.35, 0.8, slope);
        dens = Math.max(dens, smooth(400, 250, h) * 0.07);
        let run = 0;
        if (x > -340 && x < 280 && z > -370 && z < 330) {
          for (let k = 0; k < RUNS.length; k++) {
            nearest(PATHS[RUNS[k].id], x, z, near);
            const hw = RUNS[k].width / 2;
            if (near.d < hw - 0.5) run = k + 1;
            else if (near.d < hw + 2.5 && run === 0) dens = 0;
          }
          if (run) {
            if (!RUNS[run - 1].overgrown) continue;
            continue; // brush has its own, denser pass below
          }
          const tl = clamp(((x - bx) * lx + (z - bz) * lz) / ll, -0.03, 1.03);
          if (Math.hypot(x - bx - lx * tl, z - bz - lz * tl) < LIFT.corridor) continue;
          // summit clearing and base area stay open
          if (Math.hypot((x - 18) / 74, (z + 284) / 26) < 1) continue;
          if (Math.hypot((x - 34) / 122, (z - 230) / 58) < 1) continue;
        }
        if (Math.abs(x - LOT.x) < LOT.w / 2 + 6 && Math.abs(z - LOT.z) < LOT.d / 2 + 6) continue;
        if (Math.hypot(x - GARAGE.x, z - GARAGE.z) < 26) continue;
        if (z > 235 && x > 90) {
          nearest(ROAD_PATH, x, z, near);
          if (near.d < 8.5) continue;
        }
        if (r > dens) continue;
        const v = hash2(i, j, 4);
        const kindNoise = fbm(x / 160, z / 160, 2, 211);
        // 0-2 tall firs, 3 hemlock with a drooping top, 4 young tree
        const kind = v < 0.16 ? 4 : v + kindNoise * 0.6 > 0.72 ? 3 : Math.floor(hash2(i, j, 5) * 2.999);
        const s = (0.68 + 0.62 * hash2(i, j, 6)) * smooth(430, 180, h) ** 0.5;
        xs.push(x); zs.push(z); sc.push(Math.max(0.2, s)); kd.push(kind); rn.push(0);
      }
    }
    // brush and saplings that have taken over the two neglected runs
    const bs = 2.3;
    for (let j = Math.floor(-310 / bs); j < 200 / bs; j++) for (let i = Math.floor(20 / bs); i < 215 / bs; i++) {
      const x = (i + 0.1 + 0.8 * hash2(i, j, 21)) * bs, z = (j + 0.1 + 0.8 * hash2(i, j, 22)) * bs;
      let run = 0;
      for (let k = 0; k < RUNS.length; k++) {
        nearest(PATHS[RUNS[k].id], x, z, near);
        if (near.d < RUNS[k].width / 2 - 0.5) { run = RUNS[k].overgrown ? k + 1 : -1; if (run < 0) break; }
      }
      if (run <= 0 || Math.hypot((x - 18) / 74, (z + 284) / 26) < 0.8) continue;
      if (hash2(i, j, 23) > 0.30 + fbm(x / 16, z / 16, 2, 55) * 0.75) continue;
      const big = hash2(i, j, 24);
      xs.push(x); zs.push(z); sc.push(0.14 + 0.24 * big + (big > 0.9 ? 0.25 : 0)); kd.push(4); rn.push(run);
    }
    const n = (this.n = xs.length);
    this.x = Float32Array.from(xs);
    this.z = Float32Array.from(zs);
    this.scale = Float32Array.from(sc);
    this.kind = Uint8Array.from(kd);
    this.run = Uint8Array.from(rn);
    this.y = new Float32Array(n);
    this.gone = new Uint8Array(n);
    this.yaw = new Float32Array(n);
    this.canopy = new Float32Array(Forest.CN * Forest.CN);
    const counts = new Uint32Array(Forest.BN * Forest.BN + 1);
    for (let i = 0; i < n; i++) {
      this.y[i] = t.height(this.x[i], this.z[i]);
      this.yaw[i] = hash2(i, 9, 9) * Math.PI * 2;
      counts[this.bucket(this.x[i], this.z[i]) + 1]++;
    }
    this.shade();
    for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
    this.bucketStart = counts;
    this.bucketItems = new Uint32Array(n);
    const fill = counts.slice();
    for (let i = 0; i < n; i++) this.bucketItems[fill[this.bucket(this.x[i], this.z[i])]++] = i;
  }

  static readonly HEIGHTS = [17, 14.5, 19, 15.5, 7.5];

  height(i: number): number {
    return Forest.HEIGHTS[this.kind[i]] * this.scale[i];
  }

  /** Work out the canopy again from the trees still standing. */
  shade(): void {
    this.canopy.fill(0);
    for (let i = 0; i < this.n; i++) {
      if (this.gone[i] || (this.run[i] && this.run[i] < 4)) continue;
      const ci = clamp(Math.floor((this.x[i] + HALF) / Forest.CG), 0, Forest.CN - 1), cj = clamp(Math.floor((this.z[i] + HALF) / Forest.CG), 0, Forest.CN - 1);
      this.canopy[cj * Forest.CN + ci] += this.height(i) * 0.42;
    }
    for (let i = 0; i < this.canopy.length; i++) this.canopy[i] = Math.min(16, this.canopy[i]);
  }

  bucket(x: number, z: number): number {
    const i = clamp(Math.floor((x + HALF) / Forest.BG), 0, Forest.BN - 1), j = clamp(Math.floor((z + HALF) / Forest.BG), 0, Forest.BN - 1);
    return j * Forest.BN + i;
  }

  /** Call fn for every standing tree within r of a point. */
  around(x: number, z: number, r: number, fn: (i: number, dx: number, dz: number) => void): void {
    const g = Forest.BG, bn = Forest.BN;
    const i0 = clamp(Math.floor((x - r + HALF) / g), 0, bn - 1), i1 = clamp(Math.floor((x + r + HALF) / g), 0, bn - 1);
    const j0 = clamp(Math.floor((z - r + HALF) / g), 0, bn - 1), j1 = clamp(Math.floor((z + r + HALF) / g), 0, bn - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const b = j * bn + i;
      for (let k = this.bucketStart[b]; k < this.bucketStart[b + 1]; k++) {
        const t = this.bucketItems[k];
        if (this.gone[t]) continue;
        const dx = this.x[t] - x, dz = this.z[t] - z;
        if (dx * dx + dz * dz < r * r) fn(t, dx, dz);
      }
    }
  }
}

export const gridIndex = (x: number, z: number) =>
  clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1);
