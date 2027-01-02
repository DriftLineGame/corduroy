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

/** The three first runs are green, blue and black. Runs the player cuts get ids of their own. */
export type RunId = string;
export type Rating = 'green' | 'blue' | 'black';
export const ratingOf = (r: RunDef): Rating => r.rating ?? (r.id as Rating);
export interface RunDef {
  id: RunId;
  name: string;
  width: number;
  grade: number;
  /** Covered in brush at the start. */
  overgrown: boolean;
  /** Sign on the map: how hard it is. */
  rating?: Rating;
  /** Cut by the player. */
  own?: boolean;
  /** On the second mountain, reached by its own lift. */
  peak?: boolean;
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
/** The second mountain: its lift, two runs above the trees, and the way across from the first summit. */
export const PEAK = {
  name: 'Gannet Peak',
  lift: { bottom: [-150, -335] as [number, number], top: [-640, -690] as [number, number], corridor: 8, towers: 12 },
  link: [[-14, -290], [-60, -325], [-108, -337], [-146, -330], [-176, -302], [-194, -262]] as [number, number][],
  runs: [
    { id: 'peak1', name: 'Skyline', width: 30, grade: 0.25, overgrown: false, rating: 'blue', peak: true, own: true,
      pts: [[-652, -684], [-700, -668], [-760, -646], [-812, -608], [-818, -558], [-775, -520], [-710, -490], [-640, -462], [-560, -445], [-470, -430], [-385, -412], [-300, -395], [-235, -372], [-166, -340]] },
    { id: 'peak2', name: 'Gale', width: 26, grade: 0.39, overgrown: false, rating: 'black', peak: true, own: true,
      pts: [[-652, -682], [-692, -652], [-706, -604], [-676, -558], [-614, -526], [-540, -500], [-455, -474], [-380, -447], [-308, -416], [-235, -384], [-168, -344]] },
  ] as RunDef[],
};
export interface Box { x: number; z: number; w: number; d: number }
export const LOT: Box = { x: 96, z: 252, w: 66, d: 38 };
/** Ground north of the lot that can be paved, nearest first. The last is narrower, to stay clear of Saltwind. */
export const ANNEX: readonly Box[] = [{ x: 96, z: 223, w: 66, d: 20 }, { x: 96, z: 203, w: 66, d: 20 }, { x: 103, z: 183.5, w: 52, d: 19 }];
/** Every part of the parking lot there is now. Kept up to date by the resort. */
export const LOTS: Box[] = [LOT];
/** Metres outside the parking lot, or less than nothing on it. */
export const lotGap = (x: number, z: number): number => { let d = 1e9; for (const b of LOTS) d = Math.min(d, Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(z - b.z) - b.d / 2)); return d; };
/** Where the lot ends, to the north. */
export const lotTop = (): number => Math.min(...LOTS.map((b) => b.z - b.d / 2));
export const lotArea = (): number => LOTS.reduce((n, b) => n + b.w * b.d, 0);
export const GARAGE = { x: 28, z: 236, w: 22, d: 14, rot: 0 };
/** Everything built at the base. rot turns the model's front (its +Z side) to face that way, in radians. */
export interface Building { part: string; model: 'garage' | 'lodge' | 'signs' | 'yard'; x: number; z: number; rot: number; w: number; d: number; solid: boolean }
const UP = Math.PI; // facing the hill
export const BUILDINGS: Building[] = [
  { part: 'garage', model: 'garage', x: 28, z: 236, rot: UP, w: 22, d: 14, solid: true },
  { part: 'lodge', model: 'lodge', x: -38, z: 223, rot: UP, w: 16.4, d: 10.8, solid: true },
  { part: 'booth', model: 'yard', x: -13, z: 213, rot: UP, w: 5.5, d: 3.3, solid: true },
  { part: 'mapboard', model: 'signs', x: -4, z: 206, rot: UP, w: 3.4, d: 0.5, solid: true },
  { part: 'rack', model: 'signs', x: -27, z: 206.5, rot: UP, w: 3.6, d: 0.9, solid: true },
  { part: 'rack', model: 'signs', x: -21.5, z: 206.5, rot: UP, w: 3.6, d: 0.9, solid: true },
  { part: 'bench', model: 'signs', x: -52, z: 211, rot: UP + 0.3, w: 1.9, d: 1.8, solid: true },
  { part: 'bench', model: 'signs', x: -56, z: 216, rot: UP - 0.5, w: 1.9, d: 1.8, solid: true },
  { part: 'tank', model: 'signs', x: 52, z: 226, rot: UP, w: 2.8, d: 1.4, solid: true },
  { part: 'sign', model: 'signs', x: 137, z: 251, rot: 1.05, w: 4.6, d: 0.6, solid: true },
  { part: 'lamppost', model: 'signs', x: 80, z: 230.5, rot: 0, w: 0.4, d: 0.4, solid: true },
  { part: 'lamppost', model: 'signs', x: 112, z: 230.5, rot: 0, w: 0.4, d: 0.4, solid: true },
  { part: 'lamppost', model: 'signs', x: 80, z: 273.5, rot: 0, w: 0.4, d: 0.4, solid: true },
  { part: 'lamppost', model: 'signs', x: 112, z: 273.5, rot: 0, w: 0.4, d: 0.4, solid: true },
  { part: 'lamppost', model: 'signs', x: 6, z: 212, rot: 0, w: 0.4, d: 0.4, solid: true },
];
/** The workshop bay is a lean-to on the garage; it needs its own box for collisions. */
export const WORKSHOP = { x: 42.2, z: 237.2, w: 6.8, d: 10 };
/** Kept clear of deep snow at the start so doors open and machines can roll out: x, z, half width, half depth. */
export const APRONS: [number, number, number, number][] = [[31, 215, 16, 15], [-13, 207, 5, 5], [56, 238, 14, 9], [-38, 205, 9, 6], [9.5, 224, 3.2, 7.5], [-18, 223, 9, 7], [-31, 232.5, 20, 3.6]];
/** Where machines start: x, z, heading. */
export const PARKING: Record<string, [number, number, number]> = { cat: [33.7, 214, Math.PI], truck: [24, 214.5, Math.PI] };

/** How far a point is outside a building's footprint; 0 or less is inside. */
export function footprint(b: { x: number; z: number; w: number; d: number; rot?: number }, x: number, z: number): number {
  const c = Math.cos(b.rot ?? 0), s = Math.sin(b.rot ?? 0), dx = x - b.x, dz = z - b.z;
  const lx = Math.abs(dx * c - dz * s) - b.w / 2, lz = Math.abs(dx * s + dz * c) - b.d / 2;
  return lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz);
}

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
export const FIRST_RUNS = 3;
export const LINK_PATH = makePath(PEAK.link);
/** Add a run the player drew. */
export function addRun(r: RunDef): void { RUNS.push(r); PATHS[r.id] = makePath(r.pts); }
/** Back to the three original runs. */
export function resetRuns(): void { while (RUNS.length > FIRST_RUNS) delete PATHS[RUNS.pop()!.id]; }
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
