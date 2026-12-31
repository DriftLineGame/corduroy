/**
 * The mountain's plan. World axes: +x east, +z south, +y up, metres.
 * y = 0 is the base area (1,080 m above sea level). The hill faces south-east, over the ocean.
 */
import { clamp } from './noise';

export const SIZE = 2304;
export const HALF = SIZE / 2;
export const CELL = 2;
export const N = SIZE / CELL + 1; // samples per side
export const BASE_ALT = 1080;
export const SUMMIT = 180;

export type RunId = 'green' | 'blue' | 'black';
export interface RunDef {
  id: RunId;
  name: string;
  width: number;
  grade: number;
  overgrown: boolean;
  pts: [number, number][];
}

export const RUNS: RunDef[] = [
  {
    id: 'green', name: 'Lantern', width: 24, grade: 0.2, overgrown: false,
    pts: [[8, -292], [-50, -300], [-120, -294], [-190, -262], [-246, -202], [-264, -128], [-228, -64], [-150, -42], [-104, -2], [-112, 54], [-156, 104], [-144, 158], [-86, 178], [-30, 188]],
  },
  {
    id: 'blue', name: 'Saltwind', width: 24, grade: 0.3, overgrown: true,
    pts: [[56, -290], [110, -268], [160, -218], [186, -150], [196, -78], [182, -4], [146, 60], [100, 116], [56, 164], [36, 190]],
  },
  {
    id: 'black', name: 'Widowmaker', width: 20, grade: 0.45, overgrown: true,
    pts: [[34, -282], [58, -220], [72, -150], [70, -76], [52, -4], [38, 60], [26, 116]],
  },
];

export const LIFT = { bottom: [-22, 168] as [number, number], top: [-14, -262] as [number, number], corridor: 9, towers: 8 };
export const LOT = { x: 96, z: 252, w: 66, d: 38 };
export const GARAGE = { x: 28, z: 236, w: 22, d: 14, rot: 0 };
export const BASE = { x: 40, z: 226, rx: 112, rz: 56 };
export const ROAD: [number, number][] = [[129, 262], [170, 272], [224, 300], [276, 352], [318, 428], [378, 500], [452, 560], [524, 640], [566, 740], [640, 840], [752, 910], [880, 960], [1010, 1040], [1160, 1130]];
export const ROAD_W = 8;

export interface Path {
  n: number;
  x: Float64Array;
  z: Float64Array;
  s: Float64Array;
  len: number;
}

/** Centripetal-ish Catmull-Rom through the points, resampled about every `step` metres. */
export function makePath(pts: [number, number][], step = 2): Path {
  const ax: number[] = [], az: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(2, Math.ceil(L / 0.5));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      ax.push(f(p0[0], p1[0], p2[0], p3[0]));
      az.push(f(p0[1], p1[1], p2[1], p3[1]));
    }
  }
  const last = pts[pts.length - 1];
  ax.push(last[0]); az.push(last[1]);
  const cs = [0];
  for (let i = 1; i < ax.length; i++) cs.push(cs[i - 1] + Math.hypot(ax[i] - ax[i - 1], az[i] - az[i - 1]));
  const len = cs[cs.length - 1];
  const n = Math.max(2, Math.round(len / step) + 1);
  const x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = (len * i) / (n - 1);
    while (k < cs.length - 2 && cs[k + 1] < d) k++;
    const t = clamp((d - cs[k]) / (cs[k + 1] - cs[k] || 1), 0, 1);
    x[i] = ax[k] + (ax[k + 1] - ax[k]) * t;
    z[i] = az[k] + (az[k + 1] - az[k]) * t;
    s[i] = d;
  }
  return { n, x, z, s, len };
}

export interface Near { d: number; s: number; side: number; i: number }

/** Closest point on a path: distance, distance along, and signed side (+ is right of travel). */
export function nearest(p: Path, x: number, z: number, out: Near = { d: 0, s: 0, side: 0, i: 0 }): Near {
  let best = Infinity, bi = 0;
  for (let i = 0; i < p.n; i += 4) {
    const d = (p.x[i] - x) ** 2 + (p.z[i] - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const a = Math.max(0, bi - 5), b = Math.min(p.n - 2, bi + 5);
  best = Infinity;
  for (let i = a; i <= b; i++) {
    const ex = p.x[i + 1] - p.x[i], ez = p.z[i + 1] - p.z[i];
    const t = clamp(((x - p.x[i]) * ex + (z - p.z[i]) * ez) / (ex * ex + ez * ez), 0, 1);
    const dx = x - (p.x[i] + ex * t), dz = z - (p.z[i] + ez * t);
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      out.i = i;
      out.s = p.s[i] + (p.s[i + 1] - p.s[i]) * t;
      out.side = Math.sign(dz * ex - dx * ez) || 1;
    }
  }
  out.d = Math.sqrt(best);
  return out;
}

export const PATHS = Object.fromEntries(RUNS.map((r) => [r.id, makePath(r.pts)])) as Record<RunId, Path>;
export const ROAD_PATH = makePath(ROAD);

/** Height along a run: steady grade with eased ends and gentle rollers. */
export function runHeight(id: RunId, s: number): number {
  const p = PATHS[id];
  const t = clamp(s / p.len, 0, 1);
  const end = id === 'black' ? 4 : 0;
  const e = 0.035;
  // quadratic ease at both ends keeps the middle at an even grade
  const g = (u: number) => (u < e ? (u * u) / (2 * e) : u > 1 - e ? 1 - e - ((1 - u) * (1 - u)) / (2 * e) : u - e / 2);
  const roll = Math.sin((s / p.len) * Math.PI) * Math.sin(s / (id === 'green' ? 19 : 15)) * (id === 'green' ? 0.55 : 0.8);
  return SUMMIT + (end - SUMMIT) * (g(t) / (1 - e)) + roll;
}

export function roadHeight(s: number): number {
  return -0.075 * Math.max(0, s - 20) - 0.4 * clamp(s / 20, 0, 1);
}
