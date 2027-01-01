import { BUILDINGS, LOT, LOTS, ROAD_PATH } from '../world/layout';
import { angDiff, clamp } from '../world/noise';

type Pt = [number, number];
/** Axles and doors, metres ahead of the middle of the bus, as built in tools/blender/fleet.py. The doors are on its right. */
const FRONT = 2.72, BACK = -2.55, DOORS = [4.18, -0.5] as const, SIDE = 1.24;
export const BUS = { w: 2.5, d: 10.5, seats: 30 };
/** Where the middle of the bus stands while people get on and off, and where they wait for it. */
export const STOP = { x: 80, z: 242.3 }, SHELTER: Pt = [76, 239.4];
const STEP = 0.5;

/** In along the road, past the front row, round the far end of the lot and out again: a point every half metre, with round corners. */
function route(): Pt[] {
  const R = ROAD_PATH, pts: Pt[] = [], far = Math.min(R.n - 1, 58);
  const road = (i: number, side: number): Pt => { const a = Math.min(i, R.n - 2), dx = R.x[a + 1] - R.x[a], dz = R.z[a + 1] - R.z[a], l = Math.hypot(dx, dz); return [R.x[i] + (dz / l) * side, R.z[i] - (dx / l) * side]; };
  for (let i = far; i >= 10; i -= 4) pts.push(road(i, 1.9));
  pts.push([134, 263.2], [125.8, 261.6], [125.8, 242.3], [65.4, 242.3], [65.4, 260.6], [124, 260.6]);
  for (let i = 6; i <= far; i += 4) pts.push(road(i, -1.9));
  const out: Pt[] = [pts[0]], line = (b: Pt): void => { const a = out[out.length - 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / STEP)); for (let i = 1; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]); };
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(7.5, la * 0.49, lb * 0.49);
    const s: Pt = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k], e: Pt = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    line(s); for (let q = 1; q <= 8; q++) { const t = q / 8; line([(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * p[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * p[1] + t * t * e[1]]); }
  }
  line(pts[pts.length - 1]);
  return out;
}
export const ROUTE = route();
const at = (s: number): Pt => { const f = clamp(s / STEP, 0, ROUTE.length - 1.001), i = f | 0, t = f - i; return [ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t, ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t]; };
const LENGTH = (ROUTE.length - 1) * STEP;
/** How far along the front axle is when the bus stands at the stop. */
const HALT = (() => { let b = 0, d = 1e9; for (let i = 0; i < ROUTE.length * 0.7; i++) { const q = Math.hypot(ROUTE[i][0] - (STOP.x - FRONT), ROUTE[i][1] - STOP.z); if (q < d) { d = q; b = i; } } return b * STEP; })();

/** The bus that brings guests up from town and takes them home. It bends round corners on its two axles, like a real one. */
export class Shuttle {
  state: 'away' | 'in' | 'stop' | 'out' = 'away';
  x = 0; z = 0; yaw = 0; v = 0;
  /** People still on it. */
  aboard = 0;
  /** More buses are paid for, so the next one is never far off. */
  often = false;
  /** Something has been in its way this long, seconds. */
  held = 0;
  private s = 0; private rest = 0; private door = 0; private t = 0; private call = 0;
  private bx = 0; private bz = 0;
  /** blocked: is there something in the way here? */
  constructor(private readonly blocked: (x: number, z: number, r: number) => boolean) {}
  get here(): boolean { return this.state !== 'away'; }
  get loading(): boolean { return this.state === 'stop' && this.t > 1.2; }
  clear(): void { this.state = 'away'; this.call = 0; this.rest = 0; this.v = this.held = this.aboard = 0; }
  /** Outside one of its doors. */
  outside(k: number, far = 0.5): Pt { const f = DOORS[k % 2], s = Math.sin(this.yaw), c = Math.cos(this.yaw), w = SIDE + far; return [this.x + s * f - c * w, this.z + c * f + s * w]; }

  /**
   * due: how many people want to come up. waiting: how many want to go home. off: someone steps down at a door.
   */
  update(dt: number, due: number, waiting: number, road: boolean, off: (x: number, z: number) => void): void {
    if (this.state === 'away') {
      this.rest -= dt; this.call = due > 0 || waiting > 0 ? this.call + dt * (due > 5 || waiting > 5 ? 4 : 1) : 0;
      if (!road || this.rest > 0 || this.call < (this.often ? 5 : 12)) return;
      this.state = 'in'; this.s = 0; this.v = 8; this.held = 0; this.aboard = Math.min(BUS.seats, Math.max(due, 0));
      const [x, z] = at(0), [x1, z1] = at(2), l = Math.hypot(x1 - x, z1 - z); this.bx = x - ((x1 - x) / l) * (FRONT - BACK); this.bz = z - ((z1 - z) / l) * (FRONT - BACK);
      this.settle(); return;
    }
    if (this.state === 'stop') {
      this.t += dt; this.v = 0;
      if (!this.loading) return;
      if (this.aboard > 0 && (this.door -= dt) <= 0) { this.door = 0.5; this.aboard--; const [x, z] = this.outside(this.aboard); off(x, z); }
      // it waits for the last few, but not for ever
      if (this.aboard <= 0 && this.t > 6 && (waiting <= 0 || this.t > 45)) { this.state = 'out'; this.held = 0; }
      return;
    }
    const a = Math.sin(this.yaw), b = Math.cos(this.yaw), stuck = this.blocked(this.x + a * 6.6, this.z + b * 6.6, 1.5) || this.blocked(this.x + a * 9, this.z + b * 9, 1.3);
    this.held = stuck ? this.held + dt : 0;
    // slow for corners and for the stop
    const [x0, z0] = at(this.s), [x1, z1] = at(this.s + 3), [x2, z2] = at(this.s + 7), bend = Math.abs(angDiff(Math.atan2(x2 - x1, z2 - z1), Math.atan2(x1 - x0, z1 - z0)));
    let want = stuck ? 0 : Math.max(2.8, 9 - bend * 14); const left = this.state === 'in' ? HALT - this.s : 1e9;
    want = Math.min(want, Math.sqrt(2 * 1.1 * Math.max(0, left)) + 0.05);
    this.v += clamp(want - this.v, -dt * (stuck ? 6 : 2.4), dt * 1.3);
    this.s += this.v * dt;
    if (this.state === 'in' && left < 0.12) { this.state = 'stop'; this.t = 0; this.v = 0; this.door = 0; }
    if (this.state === 'out' && this.s >= LENGTH - 1) { this.state = 'away'; this.rest = this.often ? 1 : 12; this.call = 0; return; }
    this.settle();
  }
  /** Put the front axle on the route and pull the back one after it. */
  private settle(): void {
    const [x, z] = at(this.s), L = FRONT - BACK, d = Math.hypot(x - this.bx, z - this.bz) || 1;
    this.bx = x - ((x - this.bx) / d) * L; this.bz = z - ((z - this.bz) / d) * L;
    this.yaw = Math.atan2(x - this.bx, z - this.bz);
    this.x = this.bx - Math.sin(this.yaw) * BACK; this.z = this.bz - Math.cos(this.yaw) * BACK;
  }
}

/** A parking place: where a car stands, which way it faces, and the lane it drives in by. */
export interface Place { x: number; z: number; yaw: number; lane: number }
const ROWS: [number, number, number][] = [[235.9, 242.3, 0], [248.7, 242.3, Math.PI], [254.2, 260.6, 0], [267.2, 260.6, Math.PI]];
const LAMPS = BUILDINGS.filter((b) => b.part === 'lamppost');
/** Every parking place there is now, in the order they fill. Places on strips that were added come last, so cars that are here keep theirs. */
export function places(): Place[] {
  const all: Place[] = [];
  for (const b of LOTS) {
    const rows = b === LOT ? ROWS : ([[b.z - b.d / 2 + 2.9, b.z - 0.4, 0], [b.z + b.d / 2 - 4.1, b.z - 0.4, Math.PI]] as typeof ROWS), here: Place[] = [];
    for (const [z, lane, yaw] of rows) for (let x = b.x - b.w / 2 + 4; x < b.x + b.w / 2 - 4; x += 2.95) {
      // the ends of the two middle rows stay free, so the bus can get round
      if (((z === 248.7 || z === 254.2) && (x < 71 || x > 117)) || LAMPS.some((l) => Math.abs(l.x - x) < 1.6 && Math.abs(l.z - z) < 3.2)) continue;
      here.push({ x, z, yaw: yaw + Math.PI, lane });
    }
    // filled in an order that looks unplanned
    here.sort((p, q) => Math.sin(p.x * 12.9 + p.z * 7.7) - Math.sin(q.x * 12.9 + q.z * 7.7));
    all.push(...here);
  }
  return all;
}
