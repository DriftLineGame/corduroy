import { CELL, HALF, N, PATHS, RUNS, nearest } from '../world/layout';
import { clamp } from '../world/noise';
import type { SnowGrid } from '../world/snow';

/** What something is made of and how it is laid out. Snow: a jump, a tabletop, a roller or a banked turn. Steel: a box or a rail. */
export type FeatureKind = 'small' | 'big' | 'table' | 'roller' | 'bank' | 'box' | 'rail' | 'kink';
/** Measures in metres. `up` is the way in, `top` the flat part and `down` the landing. `kick` is how much the take-off curves. Steel uses `up` and `down` for its two halves, and `high`, `mid` and `end` for its height along the way. */
export interface Dims { high: number; up: number; top: number; down: number; wide: number; kick: number; mid: number; end: number; /** 1 for a smooth arc through the middle. */ arc: number; /** Banked turns: which side is high, -1 or 1. */ side: number }
export interface Design { name: string; kind: FeatureKind; d: Dims }
/** A jump is only a marked place: its shape is whatever snow really stands there. x, z is its lip, or the middle of a box or rail. */
export interface Feature { uid: string; kind: FeatureKind; x: number; z: number; yaw: number; /** Boxes and rails: how well it still stands, 0 to 1. */ set: number; /** Its own measures, if it was designed. */ d?: Dims; name?: string; /** The run it stands on. */ run?: string }
export interface Park { run: string; items: Feature[] }

export interface FeatureSpec extends Dims { kind: FeatureKind; name: string; buy: number; note: string; fun: number; /** Snow it takes, in cubic metres. */ snow: number; /** Metres after its own point, flat part and landing together. */ past: number; /** Deck height above the snow along its length, from 0 to 1. */ deck?: [number, number][] }
export const PARK = { buy: 1500, most: 24, saved: 12, build: 60, contest: { items: 4, shape: 0.8 } };
const snow = (high: number, up: number, top: number, down: number, wide: number, kick = 1.8, side = 0): Dims => ({ high, up, top, down, wide, kick, mid: 0, end: 0, arc: 0, side });
const steel = (len: number, high: number, mid: number, end: number, wide: number, arc = 0): Dims => ({ high, up: len / 2, top: 0, down: len / 2, wide, kick: 1, mid, end, arc, side: 0 });
const SHAPES: Record<FeatureKind, { name: string; note: string; d: Dims }> = {
  small: { name: 'Small jump', note: '1.3 m high, built from your own snow', d: snow(1.3, 8, 0, 3.5, 6) },
  big: { name: 'Big jump', note: '2.2 m high. It takes about three times the snow', d: snow(2.2, 12, 0, 5, 8) },
  table: { name: 'Tabletop', note: 'A flat top between the take-off and a long landing, kind to beginners', d: snow(1.5, 8, 6, 8, 7, 2.3) },
  roller: { name: 'Roller', note: 'A smooth bump to pump over or pop off', d: snow(0.9, 6, 0, 6, 8) },
  bank: { name: 'Banked turn', note: 'A wall of snow down one side to ride round', d: snow(1.6, 7, 0, 7, 8, 1, 1) },
  box: { name: 'Box', note: '6 m long and wide enough for beginners', d: steel(6, 0.4, 0.4, 0.4, 0.6) },
  rail: { name: 'Flat rail', note: '8 m of round steel', d: steel(8, 0.5, 0.5, 0.5, 0.24) },
  kink: { name: 'Kinked rail', note: '12 m, with a rise in the middle', d: steel(12, 0.45, 1, 0.45, 0.24) },
};
export const KINDS = Object.keys(SHAPES) as FeatureKind[];
/** Everything that is piled up from snow. */
export const isJump = (k: FeatureKind): boolean => k !== 'box' && k !== 'rail' && k !== 'kink';
/** Least, most and step for each measure. The snow is a 2 m grid, so nothing narrower than that can hold its shape. */
export const LIMITS: Record<'snow' | 'box' | 'rail', Partial<Record<keyof Dims, [number, number, number]>>> = {
  snow: { high: [0.5, 3.6, 0.1], up: [4, 18, 1], top: [0, 14, 1], down: [3, 18, 1], wide: [4, 14, 1], kick: [1, 2.6, 0.1] },
  box: { high: [0.2, 1.2, 0.1], mid: [0.2, 1.6, 0.1], end: [0.2, 1.2, 0.1], wide: [0.4, 1.6, 0.1] },
  rail: { high: [0.2, 1.2, 0.1], mid: [0.2, 1.6, 0.1], end: [0.2, 1.2, 0.1] },
};
export const limitsOf = (k: FeatureKind) => LIMITS[isJump(k) ? 'snow' : k === 'box' ? 'box' : 'rail'];
/** The same design with every measure inside what can be built. */
export function fit(k: FeatureKind, d: Dims): Dims {
  const o = { ...SHAPES[k].d, ...d }, L = limitsOf(k);
  for (const q in L) { const [a, b] = L[q as keyof Dims]!, v = o[q as keyof Dims]; o[q as keyof Dims] = Number.isFinite(v) ? Math.round(clamp(v, a, b) * 100) / 100 : SHAPES[k].d[q as keyof Dims]; }
  if (!isJump(k)) { const n = Math.round(clamp(Number.isFinite(o.up + o.down) ? o.up + o.down : 8, 3, 20)) / 2; o.up = o.down = n; if (k !== 'box') o.wide = 0.24; }
  o.side = k === 'bank' ? (o.side < 0 ? -1 : 1) : 0; o.arc = o.arc ? 1 : 0;
  for (const q in o) if (!(q in L) && q !== 'up' && q !== 'down' && q !== 'side' && q !== 'arc' && q !== 'wide') o[q as keyof Dims] = SHAPES[k].d[q as keyof Dims];
  return o;
}
const near = { d: 0, s: 0, side: 0, i: 0 };

/** Height of a pile above the run, s metres past its own point and w metres off its middle. */
function pile(F: FeatureSpec, s: number, w: number): number {
  if (s <= -F.up || s >= F.past) return 0;
  const side = clamp((F.wide / 2 + 1.6 - Math.abs(w)) / 1.6, 0, 1);
  if (F.kind === 'bank') { const u = clamp(w / F.wide * F.side + 0.5, 0, 1); return F.high * side * u * u * clamp((s + F.up) / 4, 0, 1) * clamp((F.past - s) / 4, 0, 1); }
  const r = F.kind === 'roller', e = (t: number) => (r ? 0.5 - 0.5 * Math.cos(Math.PI * t) : t);
  // the lip stands a little proud of a flat top, or a 2 m grid would round it off and nobody would leave the ground
  const flat = F.top && !r ? 0.8 : 1;
  return F.high * side * (s <= 0 ? r ? e((s + F.up) / F.up) : Math.pow((s + F.up) / F.up, F.kick) : s <= F.top ? 1 - (1 - flat) * Math.min(1, s / 2) : flat * e(1 - (s - F.top) / F.down));
}
function specFor(kind: FeatureKind, d: Dims, name?: string): FeatureSpec {
  const S = SHAPES[kind], j = isJump(kind), F: FeatureSpec = { ...d, kind, name: name ?? S.name, note: S.note, buy: 0, fun: 0, snow: 0, past: d.top + d.down }, len = d.up + d.down;
  if (j) {
    for (let s = -d.up + 0.25; s < F.past; s += 0.5) for (let w = -d.wide / 2 - 1.4; w < d.wide / 2 + 1.6; w += 0.5) F.snow += pile(F, s, w) * 0.25;
    F.buy = Math.round((60 + F.snow * 3.5) / 10) * 10; F.fun = clamp(0.155 * d.high - 0.04 + d.top * 0.008, 0.06, 0.42) * (kind === 'roller' ? 0.7 : kind === 'bank' ? 0.6 : 1);
  } else {
    const arc = (t: number) => d.high + (d.end - d.high) * t + (d.mid - (d.high + d.end) / 2) * 4 * t * (1 - t);
    F.deck = d.arc ? Array.from({ length: 13 }, (_, i): [number, number] => [i / 12, arc(i / 12)]) : d.mid === d.high && d.end === d.high ? [[0, d.high], [1, d.high]] : [[0, d.high], [0.33, d.high], [0.6, d.mid], [1, d.end]];
    const bend = Math.abs(d.mid - d.high) + Math.abs(d.mid - d.end); F.buy = Math.round((60 + len * (kind === 'box' ? 22 + d.wide * 22 : 42) + bend * 110) / 10) * 10;
    F.fun = clamp((kind === 'box' ? 0.16 : 0.22) + (len - (kind === 'box' ? 6 : 8)) * 0.01 + bend * 0.06, 0.08, 0.4);
  }
  return F;
}
export const FEATURE = Object.fromEntries(KINDS.map((k) => [k, specFor(k, SHAPES[k].d)])) as Record<FeatureKind, FeatureSpec>;
const made = new WeakMap<Dims, FeatureSpec>();
/** Everything about one feature, with its own measures if it has any. */
export function spec(o: { kind: FeatureKind; d?: Dims; name?: string }): FeatureSpec {
  if (!o.d) return FEATURE[o.kind];
  let F = made.get(o.d); if (!F || F.kind !== o.kind || F.name !== (o.name ?? SHAPES[o.kind].name)) made.set(o.d, (F = specFor(o.kind, o.d, o.name))); return F;
}
export const dimsOf = (k: FeatureKind): Dims => ({ ...SHAPES[k].d });
const design = (name: string, kind: FeatureKind, d: Partial<Dims>): Design => ({ name, kind, d: fit(kind, { ...SHAPES[kind].d, ...d }) });
const long = (n: number) => ({ up: n / 2, down: n / 2 });
/** Ready-made designs, easy ones first. */
export const PRESETS: Design[] = [
  design('Roller', 'roller', {}), design('Wide box', 'box', { ...long(5), wide: 1.2, high: 0.3, mid: 0.3, end: 0.3 }), design('Small jump', 'small', {}), design('Small tabletop', 'table', { high: 1.3, up: 6, top: 4, down: 7 }), design('Box', 'box', {}), design('Banked turn', 'bank', {}),
  design('Flat rail', 'rail', {}), design('Rainbow box', 'box', { ...long(7), high: 0.3, mid: 1.2, end: 0.3, arc: 1 }), design('Tabletop', 'table', {}), design('Big jump', 'big', {}), design('Kinked rail', 'kink', {}), design('Down rail', 'rail', { ...long(10), high: 1, mid: 0.7, end: 0.4, arc: 1 }),
  design('Kicker', 'big', { high: 2, up: 7, down: 6, wide: 5, kick: 2.3 }), design('Rainbow rail', 'kink', { ...long(10), high: 0.3, mid: 1.3, end: 0.3, arc: 1 }), design('Big tabletop', 'table', { high: 2.4, up: 13, top: 10, down: 13, wide: 9 }), design('Huge jump', 'big', { high: 3.4, up: 17, down: 12, wide: 10 }),
];
/** Its name inside a sentence: "the big jump", or "my jump 2". */
export const called = (name: string): string => (name.startsWith('My ') ? '' : 'the ') + name.toLowerCase();
/** What to call how hard something is. */
export const LEVELS = ['Easy', 'Medium', 'Hard', 'Expert'];
/** Whole parks, in the order they stand down the run. */
export const LINES: { id: string; name: string; note: string; of: string[] }[] = [
  { id: 'first', name: 'First park', note: 'Gentle and wide, for people trying it out', of: ['Roller', 'Wide box', 'Small jump', 'Small tabletop'] },
  { id: 'rails', name: 'Rail garden', note: 'Steel all the way down. It needs almost no snow', of: ['Wide box', 'Flat rail', 'Rainbow box', 'Kinked rail', 'Down rail'] },
  { id: 'jumps', name: 'Jump line', note: 'Each jump bigger than the last', of: ['Small tabletop', 'Tabletop', 'Big jump'] },
  { id: 'slope', name: 'Slopestyle', note: 'Rails first, then jumps. Good for contests', of: ['Box', 'Kinked rail', 'Roller', 'Tabletop', 'Big jump'] },
];
export const LINE_PART = (name: string): Design => PRESETS.find((p) => p.name === name)!;

/** Deck height above the snow, t from 0 at the start to 1 at the end. */
export function deckAt(F: FeatureSpec, t: number): number {
  const D = F.deck!;
  for (let i = 1; i < D.length; i++) if (t <= D[i][0]) { const [a, y] = D[i - 1], [b, z] = D[i]; return y + ((z - y) * (t - a)) / (b - a); }
  return D[D.length - 1][1];
}
/** Height something made of snow should stand above the run, s metres past the lip and w metres off its middle. */
export const wanted = (o: { kind: FeatureKind; d?: Dims }, s: number, w: number): number => pile(spec(o), s, w);
/** The angle riders leave a lip at, as the 2 m grid lets it stand. */
export const lipOf = (F: FeatureSpec): number => (F.kind === 'roller' ? 0.1 : Math.atan((F.high * (1 - Math.pow(Math.max(0, F.up - 2) / F.up, F.kick))) / 2));
/** What riding it is like: the speed that just reaches the landing, the time in the air and how hard it is, from 0 to 3. Slope is that of a middling run. */
export function ride(F: FeatureSpec): { /** At the lip, and before the take-off. */ v: number; from: number; air: number; level: number } {
  if (!isJump(F.kind)) { const bend = Math.abs(F.mid - F.high) + Math.abs(F.mid - F.end); return { v: 5, from: 5, air: 0, level: clamp(Math.floor((F.kind === 'box' ? 0 : 1) + bend * 0.7 + (F.up + F.down) / 24 - (F.wide > 1 ? 0.5 : 0) + 0.25), 0, 3) }; }
  if (F.kind === 'bank') return { v: 6, from: 6, air: 0, level: F.high > 2.2 ? 1 : 0 };
  const g = 9.8 * Math.cos(0.21), th = lipOf(F), L = F.top ? F.top + F.down * 0.75 : F.down + 2, rise = F.high + L * Math.tan(th) - pile(F, L, 0), v = L * Math.sqrt(g / (2 * Math.max(0.05, rise))) / Math.cos(th);
  // climbing the take-off costs speed, and the hill gives some back
  return { v, from: Math.sqrt(v * v + 19.6 * Math.max(0, F.high - 0.2 * F.up)), air: L / (v * Math.cos(th)), level: clamp(Math.floor(F.high * 0.9 + F.top * 0.07 + Math.max(0, F.kick - 1.9) - 0.75 - (F.kind === 'roller' ? 0.8 : 0) + (F.top ? 0 : 0.2)), 0, 3) };
}
interface Spot { k: number; want: number }
/** Grid points of a jump and of the run beside it, where its snow comes from. */
function spots(o: Feature): { body: Spot[]; round: number[] } {
  const F = spec(o), a = Math.sin(o.yaw), b = Math.cos(o.yaw), R = Math.hypot(Math.max(F.up, F.past) + 11, F.wide / 2 + 12), body: Spot[] = [], round: number[] = [];
  const i0 = Math.ceil((o.x - R + HALF) / CELL), i1 = Math.floor((o.x + R + HALF) / CELL), j0 = Math.ceil((o.z - R + HALF) / CELL), j1 = Math.floor((o.z + R + HALF) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = i * CELL - HALF - o.x, dz = j * CELL - HALF - o.z, s = dx * a + dz * b, w = dx * b - dz * a, want = pile(F, s, w);
    if (want > 0.02) body.push({ k: j * N + i, want });
    else if (s > -F.up - 7 && s < F.past + 11 && Math.abs(w) < F.wide / 2 + 12 && (Math.abs(w) > F.wide / 2 + 2.4 || s < -F.up - 1 || s > F.past + 1)) round.push(j * N + i);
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
export function wearPark(g: SnowGrid, p: Park, riders: number, run?: string): void {
  for (const o of p.items) {
    if (run && (o.run ?? p.run) !== run) continue;
    if (!isJump(o.kind)) { o.set = Math.max(0, o.set - riders * 0.0011); continue; }
    const { body, round } = spots(o), f = Math.min(0.3, riders * 0.0013); let kg = 0;
    for (const q of body) if (q.want > spec(o).high * 0.3) kg += g.cut(q.k, q.want * f);
    if (round.length) for (const k of round) g.add(k, kg / round.length, 420);
  }
}
/** What the park is worth to someone who came for it, 0 to about 1.3. More kinds are better than more of one kind, and worn ones count for little. */
export function parkFun(g: SnowGrid, p: Park, run?: string): number {
  const seen = new Map<FeatureKind, number>(); let v = 0;
  for (const o of p.items) { if (run && (o.run ?? p.run) !== run) continue; const n = seen.get(o.kind) ?? 0; seen.set(o.kind, n + 1); v += spec(o).fun * Math.pow(0.6, n) * clamp((shapeOf(g, o) - 0.35) / 0.5, 0, 1); }
  return v;
}
/** Where something would stand, which way it would face and on which run, and why it may not. Anything can stand on any run that is free of trees. */
export function placeFor(p: Park, what: { kind: FeatureKind; d?: Dims }, x: number, z: number, uid = '', runs: readonly { id: string; name: string; width: number }[] = RUNS): { why: string; yaw: number; run: string } {
  let R = runs[0], best = Infinity; const F = spec(what);
  for (const r of runs) { nearest(PATHS[r.id], x, z, near); const over = near.d - r.width / 2; if (over < best) { best = over; R = r; } }
  if (!R) return { why: 'There is no run to put it on', yaw: 0, run: '' };
  const P = PATHS[R.id]; nearest(P, x, z, near);
  const i = near.i, i2 = Math.min(P.n - 1, i + 4), yaw = Math.atan2(P.x[i2] - P.x[i], P.z[i2] - P.z[i]), s = near.s, no = (why: string) => ({ why, yaw, run: R.id });
  if (near.d > R.width / 2 - F.wide / 2 - 1) return no(`It has to stand on a run. ${R.name} is the nearest`);
  if (s < F.up + 14 || s > P.len - F.past - 26) return no('Too close to the end of the run');
  for (const o of p.items) {
    if (o.uid === uid) continue;
    const G = spec(o), a = Math.sin(o.yaw), b = Math.cos(o.yaw), along = (x - o.x) * a + (z - o.z) * b, off = Math.abs((x - o.x) * b - (z - o.z) * a);
    if (off < (F.wide + G.wide) / 2 + 2.6 && along < G.past + F.up + 9 && along > -(G.up + F.past + 9)) return no(`Too close to ${called(G.name)}`);
  }
  return no('');
}
/** Places for a whole line down one run, from the top, or as much of it as there is room for. */
export function placeLine(p: Park, run: { id: string; name: string; width: number }, of: string[]): Feature[] {
  const P = PATHS[run.id], got: Feature[] = [], all: Park = { run: p.run, items: [...p.items] }; let s = 16;
  for (const name of of) {
    const D = LINE_PART(name), F = spec(D);
    for (let q = s + F.up; q < P.len - F.past - 26; q += 3) {
      let i = 0; while (i < P.n - 1 && P.s[i] < q) i++;
      const x = Math.round(P.x[i] * 100) / 100, z = Math.round(P.z[i] * 100) / 100, w = placeFor(all, D, x, z, '', [run]);
      if (w.why) continue;
      const o: Feature = { uid: '', kind: D.kind, x, z, yaw: w.yaw, set: 1, d: D.d, name: D.name, run: run.id }; got.push(o); all.items.push(o); s = q + F.past + 12; break;
    }
  }
  return got;
}
