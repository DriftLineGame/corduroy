import { CELL, HALF, N, PATHS, RUNS, nearest } from '../world/layout';
import { clamp } from '../world/noise';
import type { SnowGrid } from '../world/snow';

export type FeatureKind = 'small' | 'big' | 'box' | 'rail' | 'kink';
/** A jump is only a marked place: its shape is whatever snow really stands there. x, z is its lip, or the middle of a box or rail. */
export interface Feature { uid: string; kind: FeatureKind; x: number; z: number; yaw: number; /** Boxes and rails: how well it still stands, 0 to 1. */ set: number }
export interface Park { run: string; items: Feature[] }

export interface FeatureSpec { name: string; buy: number; note: string; fun: number; wide: number; /** Metres before and after its own point. */ up: number; down: number; high: number; /** Deck height above the snow along its length, from 0 to 1. */ deck?: [number, number][] }
export const PARK = { buy: 12000, most: 12, contest: { items: 4, shape: 0.8 } };
export const FEATURE: Record<FeatureKind, FeatureSpec> = {
  small: { name: 'Small jump', buy: 900, note: '1.3 m high, built from your own snow', fun: 0.16, wide: 6, up: 8, down: 3.5, high: 1.3 },
  big: { name: 'Big jump', buy: 1900, note: '2.2 m high. It takes about four times the snow', fun: 0.3, wide: 8, up: 12, down: 5, high: 2.2 },
  box: { name: 'Box', buy: 1500, note: '6 m long and wide enough for beginners', fun: 0.16, wide: 0.6, up: 3, down: 3, high: 0.4, deck: [[0, 0.4], [1, 0.4]] },
  rail: { name: 'Flat rail', buy: 2800, note: '8 m of round steel', fun: 0.22, wide: 0.24, up: 4, down: 4, high: 0.5, deck: [[0, 0.5], [1, 0.5]] },
  kink: { name: 'Kinked rail', buy: 5000, note: '12 m, with a rise in the middle', fun: 0.32, wide: 0.24, up: 6, down: 6, high: 1, deck: [[0, 0.45], [0.33, 0.45], [0.6, 1], [1, 0.45]] },
};
export const isJump = (k: FeatureKind): boolean => k === 'small' || k === 'big';
const near = { d: 0, s: 0, side: 0, i: 0 };

/** Deck height above the snow, t from 0 at the start to 1 at the end. */
export function deckAt(kind: FeatureKind, t: number): number {
  const D = FEATURE[kind].deck!;
  for (let i = 1; i < D.length; i++) if (t <= D[i][0]) { const [a, y] = D[i - 1], [b, z] = D[i]; return y + ((z - y) * (t - a)) / (b - a); }
  return D[D.length - 1][1];
}
/** Height a jump should stand above the run, s metres past the lip and w metres off its middle. */
export function wanted(kind: FeatureKind, s: number, w: number): number {
  const F = FEATURE[kind], side = clamp((F.wide / 2 + 1.6 - Math.abs(w)) / 1.6, 0, 1);
  if (s <= -F.up || s >= F.down) return 0;
  return F.high * side * (s <= 0 ? Math.pow((s + F.up) / F.up, 1.8) : 1 - s / F.down);
}
interface Spot { k: number; want: number }
/** Grid points of a jump and of the run beside it, where its snow comes from. */
function spots(o: Feature): { body: Spot[]; round: number[] } {
  const F = FEATURE[o.kind], a = Math.sin(o.yaw), b = Math.cos(o.yaw), R = Math.max(F.up, F.down) + 14, body: Spot[] = [], round: number[] = [];
  const i0 = Math.ceil((o.x - R + HALF) / CELL), i1 = Math.floor((o.x + R + HALF) / CELL), j0 = Math.ceil((o.z - R + HALF) / CELL), j1 = Math.floor((o.z + R + HALF) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = i * CELL - HALF - o.x, dz = j * CELL - HALF - o.z, s = dx * a + dz * b, w = dx * b - dz * a, want = wanted(o.kind, s, w);
    if (want > 0.02) body.push({ k: j * N + i, want });
    else if (s > -F.up - 7 && s < F.down + 11 && Math.abs(w) < F.wide / 2 + 12 && (Math.abs(w) > F.wide / 2 + 2.4 || s < -F.up - 1 || s > F.down + 1)) round.push(j * N + i);
  }
  return { body, round };
}
const mean = (g: SnowGrid, r: number[]) => { let d = 0; for (const k of r) d += g.depth[k]; return r.length ? d / r.length : 0; };

/** 0 to 1: how close the real snow is to the jump it should be. Boxes and rails report how well they stand. */
export function shapeOf(g: SnowGrid, o: Feature): number {
  if (!isJump(o.kind)) return o.set;
  const { body, round } = spots(o), base = mean(g, round);
  let off = 0, all = 0;
  for (const q of body) { const have = g.depth[q.k] + g.fine.height((q.k % N) * CELL - HALF, Math.floor(q.k / N) * CELL - HALF) - base; off += Math.abs(have - q.want); all += q.want; }
  return clamp(1 - off / all, 0, 1);
}
/** Push the snow round a jump towards its shape. Every kilo comes from beside it, and never digs the run thin. Returns the share that could be done. */
export function shape(g: SnowGrid, o: Feature, by = 1): number {
  if (!isJump(o.kind)) { o.set = 1; return 1; }
  const { body, round } = spots(o), P = 440, A = CELL * CELL, KEEP = 0.3;
  for (const q of [...body.map((b) => b.k), ...round]) g.fine.fold(q);
  // Lowering the run beside it also lowers what the jump is measured from. t is the share of the spare snow beside it that is
  // used, or below zero the metres of snow left over. Look for the t where the snow needed is just the snow there is.
  const base = mean(g, round), spare = (k: number) => Math.max(0, g.depth[k] - KEEP);
  let has = 0, drop = 0;
  for (const k of round) { has += spare(k) * g.density[k] * A; drop += spare(k) / round.length; }
  const level = (t: number) => (t > 0 ? base - t * drop : base - t), supply = (t: number) => (t > 0 ? t * has : t * round.length * P * A);
  const lacks = (t: number) => { const y = level(t); let m = -supply(t); for (const q of body) { const d = y + q.want - g.depth[q.k]; m += d * A * (d > 0 ? P : g.density[q.k]); } return m; };
  let lo = -1, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (lacks(m) > 0) lo = m; else hi = m; }
  const t = (lo + hi) / 2, y = level(t);
  let kg = 0, room = 0;
  for (const q of body) { const over = g.depth[q.k] - y - q.want; if (over > 0) kg += g.cut(q.k, over * by); else room += -over * P * A * by; }
  if (t > 0) for (const k of round) kg += g.cut(k, spare(k) * t * by);
  const f = room > 0 ? Math.min(1, kg / room) : 1;
  for (const q of body) { const lack = y + q.want - g.depth[q.k]; if (lack > 0) { const m = lack * P * A * by * f; g.add(q.k, m, P); kg -= m; } }
  if (kg > 0.01 && round.length) for (const k of round) g.add(k, kg / round.length, P);
  for (const q of body) { g.quality[q.k] = 150; g.ice[q.k] = g.ice[q.k] * 0.3; g.bumps[q.k] = 0; g.touch(q.k); }
  return f;
}
/** Riders scrape the take-off away and drop it past the lip. Boxes and rails are knocked loose. */
export function wearPark(g: SnowGrid, p: Park, riders: number): void {
  for (const o of p.items) {
    if (!isJump(o.kind)) { o.set = Math.max(0, o.set - riders * 0.0011); continue; }
    const { body, round } = spots(o), f = Math.min(0.3, riders * 0.0013); let kg = 0;
    for (const q of body) if (q.want > FEATURE[o.kind].high * 0.3) kg += g.cut(q.k, q.want * f);
    if (round.length) for (const k of round) g.add(k, kg / round.length, 420);
  }
}
/** What the park is worth to someone who came for it, 0 to about 1.3. More kinds are better than more of one kind, and worn ones count for little. */
export function parkFun(g: SnowGrid, p: Park): number {
  const seen = new Map<FeatureKind, number>(); let v = 0;
  for (const o of p.items) { const n = seen.get(o.kind) ?? 0; seen.set(o.kind, n + 1); v += FEATURE[o.kind].fun * Math.pow(0.6, n) * clamp((shapeOf(g, o) - 0.35) / 0.5, 0, 1); }
  return v;
}
/** Where along the park run something would stand, and why it may not. */
export function placeFor(p: Park, kind: FeatureKind, x: number, z: number, uid = ''): { why: string; yaw: number } {
  const R = RUNS.find((r) => r.id === p.run)!, P = PATHS[p.run], F = FEATURE[kind];
  nearest(P, x, z, near);
  const i = near.i, i2 = Math.min(P.n - 1, i + 4), yaw = Math.atan2(P.x[i2] - P.x[i], P.z[i2] - P.z[i]), s = near.s;
  if (near.d > R.width / 2 - F.wide / 2 - 1) return { why: `It has to stand on ${R.name}`, yaw };
  if (s < F.up + 14 || s > P.len - F.down - 26) return { why: 'Too close to the end of the run', yaw };
  for (const o of p.items) {
    if (o.uid === uid) continue;
    const G = FEATURE[o.kind], a = Math.sin(o.yaw), b = Math.cos(o.yaw), along = (x - o.x) * a + (z - o.z) * b, off = Math.abs((x - o.x) * b - (z - o.z) * a);
    if (off < (F.wide + G.wide) / 2 + 2.6 && along < G.down + F.up + 9 && along > -(G.up + F.down + 9)) return { why: `Too close to the ${G.name.toLowerCase()}`, yaw };
  }
  return { why: '', yaw };
}
