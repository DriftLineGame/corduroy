import { FIRST_RUNS, BASE, CELL, HALF, LIFT, LINK_PATH, LOT, N, PATHS, PEAK, makePath, type Path, ROAD_PATH, ROAD_W, RUNS, SIZE, SUMMIT, nearest, roadHeight, runHeight, type Near, type RunId } from './layout';
import { clamp, fbm, lerp, ridged, smooth, vnoise } from './noise';

/** What lies under the snow. */
export const enum Ground { Grass = 0, Asphalt = 1, Gravel = 2, Rock = 3 }

/** Broad shape of the mountain: heights the surface must pass through, joined by a thin-plate spline. */
function controls(): [number, number, number][] {
  const c: [number, number, number][] = [];
  for (const r of RUNS) {
    const p = PATHS[r.id];
    const step = 34;
    const k = Math.round(p.len / step);
    for (let i = 0; i <= k; i++) {
      const j = Math.round((i / k) * (p.n - 1));
      c.push([p.x[j], p.z[j], runHeight(r.id, p.s[j])]);
    }
  }
  for (let i = 0; i <= 5; i++) {
    const j = Math.round((i / 5) * (ROAD_PATH.n - 1));
    if (i) c.push([ROAD_PATH.x[j], ROAD_PATH.z[j], roadHeight(ROAD_PATH.s[j])]);
  }
  c.push(
    // summit shoulder and saddle to the second peak
    [0, -318, SUMMIT + 1], [70, -325, SUMMIT - 2], [-20, -285, SUMMIT], [20, -400, SUMMIT - 22], [-110, -400, SUMMIT - 14], [-240, -480, SUMMIT + 18],
    [-420, -600, 262], [-600, -720, 392], [-700, -800, 452], [-820, -700, 380], [-640, -960, 356], [-900, -1000, 330], [-500, -860, 330],
    // base bench
    [100, 255, -0.6], [60, 280, -1], [140, 230, 0], [-60, 235, -0.6], [0, 300, -8], [90, 320, -12],
    // flanks
    [-340, -230, 122], [-420, -90, 92], [-340, 30, 58], [-280, 180, 8], [-560, 60, 60], [-760, 160, 40], [-620, -300, 160], [-900, -300, 210], [-1100, -40, 120],
    [260, -260, 118], [300, -120, 72], [300, 40, 24], [260, 170, -6], [420, -340, 92], [520, -120, 10], [560, 160, -62], [760, -340, 24], [980, -120, -90],
    [240, -520, 128], [480, -720, 150], [150, -820, 214], [-180, -900, 268], [820, -860, 110], [1100, -700, 10], [100, -1120, 210], [560, -1120, 170], [1120, -1120, 60],
    [-160, 380, -44], [-420, 420, -52], [-760, 520, -60], [-1100, 460, 10], [0, 560, -92], [-260, 740, -142], [160, 860, -170], [-620, 900, -190], [-1100, 940, -140],
    [420, 1060, -160], [860, 340, -118], [1120, 300, -150], [1120, 720, -150], [-160, 1120, -230], [700, 1140, -150], [-1120, -560, 250], [-1140, -1140, 300], [-560, -1140, 300],
  );
  return c;
}

interface Bed { p: Path; y: Float64Array; half: number }
const U = (r2: number) => (r2 < 1e-9 ? 0 : 0.5 * r2 * Math.log(r2));

/** Solve a thin-plate spline with light smoothing. Lengths are scaled to keep the matrix well behaved. */
function solveTPS(c: [number, number, number][], lambda: number) {
  const K = 1 / 400;
  const n = c.length, m = n + 3;
  const A = Array.from({ length: m }, () => new Float64Array(m + 1));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) A[i][j] = U(((c[i][0] - c[j][0]) * K) ** 2 + ((c[i][1] - c[j][1]) * K) ** 2);
    A[i][i] += lambda;
    A[i][n] = A[n][i] = 1;
    A[i][n + 1] = A[n + 1][i] = c[i][0] * K;
    A[i][n + 2] = A[n + 2][i] = c[i][1] * K;
    A[i][m] = c[i][2];
  }
  for (let i = 0; i < m; i++) {
    let p = i;
    for (let r = i + 1; r < m; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < m; r++) {
      if (r === i) continue;
      const f = A[r][i] / A[i][i];
      if (f) for (let k = i; k <= m; k++) A[r][k] -= f * A[i][k];
    }
  }
  const w = new Float64Array(m);
  for (let i = 0; i < m; i++) w[i] = A[i][m] / A[i][i];
  return (x: number, z: number) => {
    let h = w[n] + w[n + 1] * x * K + w[n + 2] * z * K;
    for (let i = 0; i < n; i++) h += w[i] * U(((x - c[i][0]) * K) ** 2 + ((z - c[i][1]) * K) ** 2);
    return h;
  };
}

/** Scenery beyond the map: ocean and islands to the south-east, alpine peaks to the north-west. */
export function farHeight(x: number, z: number): number {
  const u = (x + z) * Math.SQRT1_2; // toward the ocean
  const v = (x - z) * Math.SQRT1_2;
  const land = smooth(5200, 600, u + fbm(v / 2600, 3.1, 3, 90) * 1500);
  const rug = ridged(x / 2300, z / 2300, 6, 41);
  const alpine = smooth(300, -2600, u) * smooth(700, 1900, Math.hypot(x, z));
  let h = lerp(-1160, -420, land) + land * smooth(3200, -400, u) * 420;
  h += rug * land * (130 + smooth(3000, -1000, u) * 160) + alpine * (rug * 640 + ridged(x / 780 + 3, z / 780, 5, 143) * (0.35 + rug) * 420 - 190);
  // islands
  const isl = fbm(x / 2300 + 7, z / 1500, 4, 77);
  h = Math.max(h, -1160 + smooth(0.16, 0.62, isl) * 420 * smooth(4200, 6400, u) * smooth(15000, 9000, u));
  return h;
}

export class Terrain {
  /** Bare ground height, row-major, z then x. */
  readonly h = new Float32Array(N * N);
  readonly ground = new Uint8Array(N * N);
  /** 0 none, 1 green, 2 blue, 3 black, 4 lot, 5 road: what a cell belongs to. */
  readonly zone = new Uint8Array(N * N);
  readonly inner: (x: number, z: number) => number;

  /** The bed of a run on the second mountain: the natural hillside, evened out and always falling. */
  private bed(p: Path, width: number): Bed {
    const raw = Array.from({ length: p.n }, (_, i) => this.inner(p.x[i], p.z[i])), y = new Float64Array(p.n);
    for (let i = 0; i < p.n; i++) { const r = Math.min(26, i, p.n - 1 - i); let a = 0; for (let j = i - r; j <= i + r; j++) a += raw[j]; y[i] = a / (2 * r + 1); }
    for (let i = 1; i < p.n; i++) y[i] = Math.min(y[i], y[i - 1] - 0.05 * (p.s[i] - p.s[i - 1]));
    return { p, y, half: width / 2 };
  }

  constructor() {
    this.inner = solveTPS(controls(), 0.0006);
    const beds = [...PEAK.runs.map((r) => this.bed(makePath(r.pts), r.width)), this.bed(LINK_PATH, 14)], pads = [PEAK.lift.top, PEAK.lift.bottom].map(([x, z]) => [x, z, this.inner(x, z)]);
    const [PB, PT] = [PEAK.lift.bottom, PEAK.lift.top], px = PT[0] - PB[0], pz = PT[1] - PB[1], pl = px * px + pz * pz;
    const g = 8, gn = SIZE / g + 1;
    const coarse = new Float32Array(gn * gn);
    for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) coarse[j * gn + i] = this.inner(i * g - HALF, j * g - HALF);

    // how "worked" each spot is: 1 on runs, base, road and lift line, falling to 0 in the wild
    const near: Near = { d: 0, s: 0, side: 0, i: 0 };
    const at = (i: number, j: number) => coarse[clamp(j, 0, gn - 1) * gn + clamp(i, 0, gn - 1)];
    const cr = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    const { bottom: LB, top: LT } = LIFT;
    const lx = LT[0] - LB[0], lz = LT[1] - LB[1], ll = lx * lx + lz * lz;

    for (let j = 0; j < N; j++) {
      const z = j * CELL - HALF;
      for (let i = 0; i < N; i++) {
        const x = i * CELL - HALF;
        const k = j * N + i;
        const gx = (i * CELL) / g, gz = (j * CELL) / g;
        const ix = Math.floor(gx), iz = Math.floor(gz), tx = gx - ix, tz = gz - iz;
        let h = cr(
          cr(at(ix - 1, iz - 1), at(ix, iz - 1), at(ix + 1, iz - 1), at(ix + 2, iz - 1), tx),
          cr(at(ix - 1, iz), at(ix, iz), at(ix + 1, iz), at(ix + 2, iz), tx),
          cr(at(ix - 1, iz + 1), at(ix, iz + 1), at(ix + 1, iz + 1), at(ix + 2, iz + 1), tx),
          cr(at(ix - 1, iz + 2), at(ix, iz + 2), at(ix + 1, iz + 2), at(ix + 2, iz + 2), tx), tz);

        let wild = 1;
        let zone = 0;
        let ground: Ground = Ground.Grass;
        const inBox = x > -330 && x < 270 && z > -360 && z < 330;
        if (inBox) {
          const be = Math.hypot((x - BASE.x) / BASE.rx, (z - BASE.z) / BASE.rz);
          const b = smooth(1.35, 0.85, be);
          h = lerp(h, 0, b);
          wild *= 1 - b;
          for (let r = 0; r < RUNS.length; r++) {
            const run = RUNS[r];
            nearest(PATHS[run.id], x, z, near);
            const hw = run.width / 2;
            wild = Math.min(wild, smooth(hw, hw + 34, near.d));
            if (near.d < hw + 16) {
              const w = smooth(hw + 16, hw - 1, near.d);
              const flat = runHeight(run.id, near.s);
              h = lerp(h, flat + (h - flat) * 0.3, w);
            }
            if (near.d < hw && !zone) zone = r + 1;
          }
          const t = clamp(((x - LB[0]) * lx + (z - LB[1]) * lz) / ll, 0, 1);
          const dl = Math.hypot(x - LB[0] - lx * t, z - LB[1] - lz * t);
          wild = Math.min(wild, 0.25 + 0.75 * smooth(6, 26, dl));
          // level ground where people get on and off the lift
          for (const e of [0, 1]) { const L = Math.sqrt(ll), ox = e ? LT[0] : LB[0], oz = e ? LT[1] : LB[1], u = ((x - ox) * lx + (z - oz) * lz) / L * (e ? -1 : 1), v = Math.abs(((x - ox) * -lz + (z - oz) * lx) / L), out = Math.hypot(Math.max(0, -6 - u, (u - 10) / (e ? 2.4 : 1)), Math.max(0, v - (e ? 10 : 6.5)) / (e ? 1.7 : 1)); if (out < 10) { h = lerp(h, e ? 174.5 : 0.05, smooth(10, 0, out)); wild *= smooth(0, 10, out); } }
        }
        if (x > -870 && x < 30 && z > -750 && z < -240) {
          let up = 0, sum = 0, most = 0;
          for (const b of beds) {
            nearest(b.p, x, z, near);
            if (near.d > b.half + 40) continue;
            const w = smooth(b.half + 22, b.half - 1, near.d), i = near.i, f = b.p.s[i + 1] > b.p.s[i] ? (near.s - b.p.s[i]) / (b.p.s[i + 1] - b.p.s[i]) : 0;
            wild = Math.min(wild, smooth(b.half, b.half + 34, near.d));
            if (w > 0) { up += w * (b.y[i] + (b.y[i + 1] - b.y[i]) * f); sum += w; most = Math.max(most, w); }
          }
          if (sum > 0 && z < -300) { const y = up / sum; h = lerp(h, y + (h - y) * 0.22, most); } else if (sum > 0) { const q = smooth(-262, -300, z) * most, y = up / sum; h = lerp(h, y, q); }
          for (const [a, b, y] of pads) { const d = Math.hypot(x - a, z - b); if (d < 34) { h = lerp(h, y, smooth(26, 11, d)); wild *= smooth(10, 34, d); } }
          const t = clamp(((x - PB[0]) * px + (z - PB[1]) * pz) / pl, 0, 1);
          wild = Math.min(wild, 0.3 + 0.7 * smooth(6, 26, Math.hypot(x - PB[0] - px * t, z - PB[1] - pz * t)));
        }
        const dx = Math.abs(x - LOT.x) - LOT.w / 2, dz = Math.abs(z - LOT.z) - LOT.d / 2;
        const dLot = Math.max(dx, dz);
        if (dLot < 14) {
          h = lerp(h, -0.35, smooth(14, 2, dLot));
          wild *= smooth(0, 14, dLot);
        }
        if (z > 240 && x > 100) {
          nearest(ROAD_PATH, x, z, near);
          if (near.d < 40) {
            const w = smooth(26, ROAD_W / 2 + 1.5, near.d);
            h = lerp(h, roadHeight(near.s) - 0.35 * smooth(20, 0, near.s), w);
            wild = Math.min(wild, smooth(ROAD_W / 2, 30, near.d));
            if (near.d < ROAD_W / 2) { ground = Ground.Asphalt; zone = 5; } else if (near.d < ROAD_W / 2 + 1.5) ground = Ground.Gravel;
          }
        }
        if (dLot < 0) { ground = Ground.Asphalt; zone = 4; } else if (dLot < 2 && ground !== Ground.Asphalt) ground = Ground.Gravel;

        const high = smooth(230, 420, h);
        const bumps = fbm(x / 70, z / 70, 4, 11) * 5.5 + fbm(x / 13, z / 13, 3, 23) * 0.75;
        h += bumps * wild + fbm(x / 26, z / 26, 2, 5) * 0.22 * (1 - wild) * (zone === 4 || zone === 5 ? 0 : 1) * smooth(0.9, 1.3, Math.hypot((x - BASE.x) / BASE.rx, (z - BASE.z) / BASE.rz));
        if (high > 0) {
          const wx = x * 0.8 + z * 0.6 + fbm(x / 130, z / 130, 3, 71) * 70, wz = z * 0.8 - x * 0.6 + fbm(x / 130, z / 130, 3, 83) * 70;
          h += (ridged(wx / 260, wz / 260, 5, 61) - 0.35) * 95 * high * wild;
        }
        if (ground === Ground.Grass && (vnoise(x / 9, z / 9, 7) > 0.8 || high > 0.6)) ground = Ground.Rock;
        this.h[k] = h;
        this.ground[k] = ground;
        this.zone[k] = zone;
      }
    }
  }

  /** Bilinear bare-ground height. */
  height(x: number, z: number): number {
    return bilinear(this.h, x, z);
  }

  /** Height for the coarse mesh that surrounds the playable map. */
  outer(x: number, z: number): number {
    const m = Math.max(Math.abs(x), Math.abs(z));
    const f = farHeight(x, z);
    if (m >= HALF + 900) return f;
    const cx = clamp(x, -HALF, HALF), cz = clamp(z, -HALF, HALF);
    return lerp(this.height(cx, cz), f, smooth(0, 900, m - HALF));
  }

  zoneAt(x: number, z: number): number {
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.zone[j * N + i];
  }
}

export function bilinear(a: Float32Array, x: number, z: number): number {
  const gx = clamp((x + HALF) / CELL, 0, N - 1.001), gz = clamp((z + HALF) / CELL, 0, N - 1.001);
  const i = gx | 0, j = gz | 0, u = gx - i, v = gz - j, k = j * N + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + N] * (1 - u) + a[k + N + 1] * u) * v;
}

/** Grid zone of each run: 1 to 3 for the first three, 10 and up for new ones. */
export const zoneOf = (id: RunId): number => { const i = RUNS.findIndex((r) => r.id === id); return i < FIRST_RUNS ? i + 1 : i - FIRST_RUNS + 10; };
