import { deckAt, isJump, spec } from '../resort/park';
import * as THREE from 'three/webgpu';
import { CELL, HALF, N, PATHS, PEAK, ROAD_PATH, RUNS, nearest, ratingOf, type Path as RunPath } from '../world/layout';
import { GAUGE, ropeAt } from '../world/liftline';
import type { Wall } from '../world/solids';
import { BOOTH, ENTRY, HANG, LINE, LOAD, OFF, SIT, beside, type Pt } from '../world/liftside';
import { angDiff, clamp } from '../world/noise';
import { Crowd, POSES, STAFF, STRIDE, outfit, type Figure } from '../render/crowd';
import { parts } from './rider';
import type { Gear, Prop } from '../render/gear';
import type { RiderKind } from './rider';
import type { World } from './world';
import type { Resort } from '../resort/resort';
import type { Chair } from './base';
import { rest } from './tow';
import { BUS, SHELTER, Shuttle, places, type Place } from './shuttle';

type State = 'path' | 'tickets' | 'line' | 'load' | 'wait' | 'chair' | 'ski' | 'stand' | 'bus' | 'gone';
interface One {
  kind: RiderKind; rides: 'ski' | 'board'; state: State; x: number; z: number; y: number; yaw: number; v: number;
  seed: number; skill: number;
  path: Pt[]; at: number; then: () => void;
  run: string; s: number; lat: number; wave: number; ph: number; lean: number; shy: number;
  /** Riding the lift back down, because nothing is open at the top. */ down: boolean;
  chair: number; seat: number; t: number; walked: number; leaving: boolean;
  /** On the lift of the second mountain, and the run they mean to ride there. */
  up: boolean; goal: string;
  /** Place in whatever they wait in: when they joined, which window, and metres from the front. */
  q: number; win: number; back: number;
  /** Where they stood when the chair picked them up. */
  bx: number; bz: number;
}
interface Car { slot: number; kind: Prop; color: THREE.Color; path: Pt[]; at: number; x: number; z: number; yaw: number; state: 'in' | 'parked' | 'out'; /** Its people are back. */ full?: boolean }

export { LOAD, OFF };
/** Metres between pairs in the lift line. */
const PAIR = 1.5;
/** Where people who ride down step off, metres from the lower end. */
const OFF_LOW = 7;
const FROM_LOT: Pt[] = [[64, 240], [58, 214], [12, 202]];
const TOP: Pt[] = [[-19, -268], [-13, -277]];
const LODGE: Pt = [-40, 205];
const B2 = PEAK.lift.bottom, U2 = (() => { const [a, b] = PEAK.lift.top, l = Math.hypot(a - B2[0], b - B2[1]); return [(a - B2[0]) / l, (b - B2[1]) / l]; })();
const PAINT = [0x2f5d7c, 0x8e2f28, 0xd9dcdc, 0x23272b, 0x5c6b4a, 0xb8bcc0, 0xc98a2b, 0x3b3f63, 0x7a3b52, 0xe7e3d6].map((c) => new THREE.Color(c).multiplyScalar(1.9));
/** Points along one side of the road, from far off down to the lot. */
const roadSide = (o: number): Pt[] => { const P: Pt[] = []; for (let i = 46; i >= 4; i -= 6) { const k = Math.min(ROAD_PATH.n - 2, i), dx = ROAD_PATH.x[k + 1] - ROAD_PATH.x[k], dz = ROAD_PATH.z[k + 1] - ROAD_PATH.z[k], l = Math.hypot(dx, dz); P.push([ROAD_PATH.x[k] + (dz / l) * o, ROAD_PATH.z[k] - (dx / l) * o]); } return P; };
const ease = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const SKIS = parts('skis'), BOARD = parts('board'), HELD: Record<string, number> = { phone: parts('phone'), sip: parts('cup'), drink: parts('cup') };
const IDLES: readonly (readonly [string, string])[] = [['stand', 'look'], ['phone', 'phone'], ['sip', 'drink'], ['pockets', 'pockets'], ['talk', 'talk2'], ['hips', 'hips'], ['cold', 'cold'], ['wave', 'wave2'], ['talk2', 'talk'], ['pockets', 'pockets']];
const WAITS = ['stand', 'look', 'lean', 'back', 'stand'];
const pick = (seed: number, k: number, n: number) => { const x = Math.sin(seed * 311.7 + k * 12.9898) * 43758.5453; return Math.floor((x - Math.floor(x)) * n); };
const row = (() => { const out = {} as Record<RiderKind, Record<string, number>>; for (const k of ['ski', 'board', 'foot'] as const) out[k] = Object.fromEntries(POSES[k].map((n, i) => [n, i])); return out; })();
const along = (p: RunPath, s: number) => { const f = clamp(s / p.len, 0, 1) * (p.n - 1), i = Math.min(p.n - 2, f | 0), t = f - i, dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz) || 1; return { x: p.x[i] + dx * t, z: p.z[i] + dz * t, dx: dx / l, dz: dz / l }; };
const spot = (list: readonly Pt[], d: number): Pt => { for (let i = 1; i < list.length; i++) { const a = list[i - 1], b = list[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= l) return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]; d -= l; } return list[list.length - 1]; };

/**
 * The people and cars you can see. The resort decides how many there are and which runs are open;
 * here each one rides, waits and skis at a natural pace, however fast the clock runs.
 */
/** How big each kind of car is: width and length. */
const CAR: Partial<Record<Prop, [number, number]>> = { car_a: [1.82, 4.5], car_b: [1.72, 3.8], car_c: [1.92, 4.7] };
export class Life {
  readonly people: One[] = [];
  readonly cars: Car[] = [];
  /** Chairs that you are sitting on. */
  readonly taken = new Set<number>(); readonly taken2 = new Set<number>();
  /** Which chair each filled seat is on, so nobody sits on a lap. */
  private readonly seats = new Set<number>();
  private wait = 0; private carWait = 0;
  private readonly prev: number[] = [];
  private readonly c: Chair = { p: new THREE.Vector3(), yaw: 0, d: 0, side: 1 };
  private readonly fig: Figure = { kind: 'ski', x: 0, y: 0, z: 0, yaw: 0, a: 0, b: 0, t: 0, seed: 0, gx: 0, gz: 0, held: 0 };
  private readonly slots: Place[] = [];

  constructor(private readonly w: World, private readonly r: Resort, readonly crowd: Crowd, private readonly gear: Gear, private readonly most: number) {
    this.bus = new Shuttle((x, z, r) => this.inWay(x, z, r) || (this.bus.held < 6 && this.cars.some((c) => c.state !== 'parked' && Math.hypot(c.x - x, c.z - z) < r + 1)));
    this.mark();
  }
  readonly bus: Shuttle;
  /** Mark out the parking places. Strips that were added come last, so cars that are here keep theirs. */
  mark(): void {
    this.slots.length = 0; this.slots.push(...places());
    for (let i = this.cars.length - 1; i >= 0; i--) if (this.cars[i].slot >= this.slots.length) this.cars.splice(i, 1);
  }

  /** Forget everyone; after a jump in time the hill fills straight away. */
  clear(): void { this.bus.clear(); this.people.length = 0; this.cars.length = 0; this.seats.clear(); this.jump = true; }
  private jump = true; private due = 0;
  /** Is a machine, or you, within r metres of this point? */
  inWay: (x: number, z: number, r: number) => boolean = () => false;
  /** Guests' cars near a place, as boxes to bump into. */
  solids(x: number, z: number, out: Wall[]): void {
    const b = this.bus; if (b.here && Math.abs(b.x - x) < 24 && Math.abs(b.z - z) < 24) out.push({ x: b.x, z: b.z, w: BUS.w, d: BUS.d, rot: b.yaw });
    for (const c of this.cars) if (Math.abs(c.x - x) < 16 && Math.abs(c.z - z) < 16) { const [w, d] = CAR[c.kind]!; out.push({ x: c.x, z: c.z, w, d, rot: c.yaw }); }
  }

  /** A run to ride, or nothing. After closing time the last chair still has the runs that were open. */
  private open(skill: number, peak = false): string {
    const all = this.r.open.length ? this.r.open : RUNS.filter((q) => this.r.last.includes(q.id)).map((q) => ({ id: q.id, rating: ratingOf(q), peak: q.peak }));
    const O = peak ? all.filter((o) => o.peak) : this.r.high || !this.w.base2 ? all.filter((o) => !o.peak) : all;
    if (!O.length) return '';
    const like = O.filter((o) => (skill === 0 ? o.rating === 'green' : skill === 1 ? o.rating !== 'black' : true));
    const L = like.length ? like : O;
    return L[Math.floor(Math.random() * L.length)].id;
  }
  private make(): One {
    const seed = Math.random(), x = Math.random(), skill = x < 0.42 ? 0 : x < 0.78 ? 1 : 2, rides = Math.random() < 0.3 ? 'board' : 'ski';
    return { kind: 'foot', rides, state: 'gone', x: 64, z: 240, y: 0, yaw: 0, v: 0, seed, skill, path: [], at: 0, then: () => {}, run: '', s: 0, lat: 0, wave: 1, ph: Math.random() * 6, lean: 0, shy: 0, chair: -1, seat: 0, down: false, t: 0, walked: Math.random() * 3, leaving: false, up: false, goal: '', q: 0, win: 0, back: 0, bx: 0, bz: 0 };
  }
  private go(o: One, path: Pt[], then: () => void): void { o.state = 'path'; o.path = path; o.at = 0; o.then = then; }
  private joined = 0;
  /** Which way the line runs at a distance from its front, as a unit step towards the front. */
  private ahead(d: number): Pt { const a = spot(LINE, Math.max(0, d - 0.5)), b = spot(LINE, d + 0.5), l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [(a[0] - b[0]) / l, (a[1] - b[1]) / l]; }
  private inLine(back: number, right: boolean): Pt { const [x, z] = spot(LINE, back), [ax, az] = this.ahead(back), s = right ? 0.4 : -0.4; return [x - az * s, z + ax * s]; }
  /** Skis on, and in through the gate at the back of the ropes. */
  private toLine(o: One, from: Pt[] = []): void {
    let n = 0; for (const p of this.people) if (p.state === 'line') n++;
    const back = Math.max(ENTRY, (n >> 1) * PAIR + 1);
    this.go(o, [...from, [-31.6 + (o.seed - 0.5) * 2, 194], spot(LINE, back)], () => { o.kind = o.rides; o.t = 0; o.state = 'line'; o.q = ++this.joined; o.back = back; });
  }
  /** Buy a ticket first. People with a season pass go straight to the lift. */
  private arrive(o: One): void {
    if (o.seed < 0.3 || !(this.r.open.length || this.r.waiting)) return this.toLine(o, [[-22, 203.5]]);
    const n = [0, 0]; for (const p of this.people) if (p.state === 'tickets') n[p.win]++;
    o.win = n[0] < n[1] || (n[0] === n[1] && o.seed > 0.65) ? 0 : 1; o.state = 'tickets'; o.q = ++this.joined; o.t = 0;
  }
  private tickets(dt: number): void {
    for (const w of [0, 1]) {
      const list = this.people.filter((o) => o.state === 'tickets' && o.win === w).sort((a, b) => a.q - b.q), [x, z] = BOOTH.windows[w];
      list.forEach((o, k) => {
        const left = this.step(o, x + (k ? Math.sin(o.seed * 40) * 0.12 : 0), z - k * BOOTH.step, 1.45, dt);
        if (left > 0.3) return;
        o.yaw += angDiff(0, o.yaw) * Math.min(1, dt * 5); o.t += dt;
        if (k === 0 && left < 0.1) { o.back += dt; if (o.back > 1.6 + o.seed * 1.3) { o.back = 0; const s = w ? 1 : -1; this.go(o, [[x + s * 1.5, z - 0.9], [x + s * 1.9, z - 6], [-19 + o.seed * 2, 203.6]], () => this.toLine(o)); } }
      });
    }
  }
  /** Someone at the controls is getting on themselves, so guests hold back. */
  hold = false;
  private lineUp(dt: number): void {
    const base = this.w.base, line = this.people.filter((o) => o.state === 'line').sort((a, b) => a.q - b.q);
    let busy = this.hold || !this.r.lifts || Math.abs(base.ropeSpeed) < 0.3;
    // the next pair goes once the chair in front has cleared the loading spot
    for (let i = 0; i < base.chairCount && !busy; i++) { const c = base.chair(i, this.c); if (c.side >= 0 && c.d > -GAUGE && c.d < LOAD + 1.3) busy = true; }
    const set = this.people.some((o) => o.state === 'load');
    line.forEach((o, k) => {
      const to = (k >> 1) * PAIR, top = o.kind === 'foot' ? 1.4 : 2.3;
      if (!busy && !set && k < 2 && o.back < 0.25) { o.state = 'load'; o.seat = k; o.t = 0; return; }
      const v = Math.min(top, Math.max(0, o.back - to) * 1.8); o.v += clamp(v - o.v, -dt * 5, dt * 2); o.back = Math.max(to, o.back - o.v * dt); o.walked += o.v * dt;
      const [x, z] = this.inLine(o.back, k % 2 === 1), [ax, az] = this.ahead(o.back), e = Math.min(1, dt * 5), f = Math.min(1, ((o.v + 1.2) * dt) / Math.max(Math.hypot(x - o.x, z - o.z), 1e-6));
      o.x += (x - o.x) * f; o.z += (z - o.z) * f; o.yaw += angDiff(Math.atan2(ax, az), o.yaw) * e; o.t += dt;
    });
    const brisk = Math.max(1.7, Math.abs(base.ropeSpeed) * 0.75);
    for (const o of this.people) if (o.state === 'load') { const [x, z] = beside(base.line, LOAD, GAUGE), h = base.line.heading, s = o.seat ? 0.29 : -0.29; if (this.step(o, x + Math.cos(h) * s, z - Math.sin(h) * s, brisk, dt) < 0.45) o.yaw += angDiff(h, o.yaw) * Math.min(1, dt * 6); o.t += dt; }
  }
  /** Join the few waiting for the chair up the second mountain. */
  private toPeak(o: One, run: string, path: Pt[]): void { o.goal = run; this.go(o, [...path, [B2[0] + U2[1] * 1.8 + (Math.random() - 0.5) * 2 - U2[0] * 2, B2[1] - U2[0] * 1.8 - U2[1] * 2]], () => { o.state = 'wait'; o.t = 0; }); }
  private peakLift(dt: number): void {
    const base = this.w.base2;
    if (!base?.group.visible) return;
    const first = this.people.filter((o) => o.state === 'wait');
    for (let i = 0; i < base.chairCount; i++) {
      const c = base.chair(i, this.c), was = this.prev2[i] ?? c.d;
      if (c.side === 1 && was < LOAD && c.d >= LOAD && !this.taken2.has(i)) for (const seat of [0, 1]) { const o = first.shift(); if (!o) break; o.bx = o.x; o.bz = o.z; o.state = 'chair'; o.up = true; o.chair = i; o.seat = seat; o.t = 0; }
      this.prev2[i] = c.side === 1 ? c.d : 0;
    }
    for (const o of this.people) if (o.state === 'wait') { o.v = 0; o.t += dt; const a = Math.atan2(U2[0], U2[1]); o.yaw += angDiff(a, o.yaw) * Math.min(1, dt * 3); if (this.r.high && o.t > 20) this.toLantern(o); }
  }
  private readonly prev2: number[] = [];
  /** Off the second mountain: across to Lantern and down. */
  private toLantern(o: One): void { o.up = false; this.go(o, [[-176, -302], [-194, -262]], () => { this.start(o, 'green'); o.s = nearest(PATHS.green, o.x, o.z).s; }); }
  private toLodge(o: One): void { this.go(o, [[LODGE[0] + (Math.random() - 0.5) * 9, LODGE[1] + (Math.random() - 0.5) * 3]], () => { o.state = 'stand'; o.t = 20 + Math.random() * 50; }); }
  private home(o: One): void { o.leaving = true; o.kind = 'foot'; this.go(o, [[-14, 199], ...[...FROM_LOT].reverse()], () => this.away(o)); }
  /** Back at the lot: into a parked car, or over to the bus. */
  private away(o: One): void {
    const c = o.seed < 0.5 ? this.cars.find((q) => q.state === 'parked' && !q.full) : undefined;
    if (c) { if (o.seed < 0.25) c.full = true; const S = this.slots[c.slot], side = S.lane > S.z ? -1.6 : 1.6; this.go(o, [[c.x + 1.5, S.lane + side], [c.x + 1.35, c.z]], () => { o.state = 'gone'; }); return; }
    const k = Math.floor(o.seed * 14); this.go(o, [[SHELTER[0] - 4 + k * 0.8, SHELTER[1] - (k % 2) * 0.9]], () => { o.state = 'bus'; o.t = 120; });
  }
  /** Someone who has just come, by bus or by car, walks over to the tickets. */
  private come(x: number, z: number, lane: number): void {
    const o = this.make(); o.x = x; o.z = z; this.people.push(o);
    this.go(o, [[x, lane], [66, lane], ...FROM_LOT].map(([a, b], i) => [a + (i > 1 ? (Math.random() - 0.5) * 3 : 0), b + (i > 1 ? (Math.random() - 0.5) * 3 : 0)]), () => this.arrive(o));
  }
  private start(o: One, run: string): void {
    const p = PATHS[run], w = this.r.open.find((q) => q.id === run);
    void w;
    o.state = 'ski'; o.run = run; o.s = 1; o.lean = 0; o.shy = 0;
    o.lat = (o.skill === 0 ? 5.5 : o.skill === 1 ? 4 : 2.4) * (0.7 + Math.random() * 0.6); o.wave = (o.skill === 0 ? 34 : o.skill === 1 ? 30 : 24) * (0.85 + Math.random() * 0.3); o.ph = Math.random() * 6.28;
    void p;
  }

  update(dt: number, eye: THREE.Vector3, player: THREE.Vector3 | null): void {
    const R = this.r, want = Math.min(this.most, R.onHill), P = this.people;
    // ---- how many should be here
    if (this.jump) { this.jump = false; this.fill(want); }
    let here = 0; for (const o of P) if (!o.leaving) here++;
    this.wait -= dt;
    // they come by bus and in their own cars. Only if neither can get through does anyone walk up the road
    const due = (this.due = want - here), going = P.reduce((n, o) => n + (o.state === 'bus' ? 1 : 0), 0);
    this.bus.often = !!R.s.extras.bus; this.bus.update(dt, due, going, R.roadOpen(), (x, z) => { if (this.due-- > 0) this.come(x, z, x < 78 ? 239.6 : 239.2); });
    if (this.bus.loading && going) P.forEach((o, i) => { if (o.state === 'bus') this.go(o, [this.bus.outside(i, 0.2)], () => { o.state = 'gone'; }); });
    if (due > 0 && this.wait <= 0 && (this.bus.held > 30 || !R.roadOpen())) { this.wait = 0.75; this.come(66 + Math.random() * 4, 240, 240); }
    if (here > want && this.wait <= 0) { const o = P.find((q) => !q.leaving && q.state === 'stand') ?? P.filter((q) => !q.leaving && q.state === 'line').sort((a, b) => b.q - a.q)[0]; if (o) { this.wait = 0.4; this.home(o); } }
    // ---- the lift
    const base = this.w.base, n = base.chairCount, off = base.line.len - OFF;
    for (let i = 0; i < n; i++) {
      const c = base.chair(i, this.c), was = this.prev[i] ?? c.d;
      if (c.side === 1 && was < LOAD && c.d >= LOAD && !this.taken.has(i)) { const [x, z] = beside(base.line, LOAD, GAUGE); for (const o of P) if (o.state === 'load' && Math.hypot(o.x - x, o.z - z) < 1.1) { o.bx = o.x; o.bz = o.z; o.state = 'chair'; o.chair = i; o.t = 0; } }
      this.prev[i] = c.side === 1 ? c.d : 0;
    }
    this.peakLift(dt);
    this.tickets(dt);
    this.lineUp(dt);
    // ---- everyone else
    for (let k = P.length - 1; k >= 0; k--) {
      const o = P[k];
      if (o.state === 'gone') { P.splice(k, 1); continue; }
      if (o.state === 'path') {
        const [x, z] = o.path[o.at], foot = o.kind === 'foot';
        // give each other room
        for (const q of P) { if (q === o || (q.state !== 'path' && q.state !== 'stand')) continue; const dx = o.x - q.x, dz = o.z - q.z, d = dx * dx + dz * dz, r = foot ? 0.9 : 1.5; if (d < r * r) { const l = Math.sqrt(d) || 1, m = ((r - l) * dt * 1.4) / l; o.x += (d ? dx : o.seed - q.seed) * m; o.z += dz * m; } }
        if (this.step(o, x, z, foot ? 1.45 : o.at === o.path.length - 1 ? 3 : 5.5, dt) < (foot ? 0.6 : 1.6) && ++o.at >= o.path.length) o.then();
      } else if (o.state === 'stand') { o.v = 0; if ((o.t -= dt) <= 0) { if (R.open.length || R.waiting) this.toLine(o); else this.home(o); } } else if (o.state === 'bus') { o.v = 0; o.yaw += angDiff(0, o.yaw) * Math.min(1, dt * 3); if ((o.t -= dt) <= 0) o.state = 'gone'; } else if (o.state === 'chair') {
        if (o.up) {
          const b = this.w.base2!, c = b.chair(o.chair, this.c); o.t += dt; o.v = 0; o.x = c.p.x; o.z = c.p.z; o.yaw = c.yaw;
          if (c.side !== 1 || c.d > b.line.len - OFF) { const run = (PATHS[o.goal] && o.goal) || this.open(o.skill, true) || 'peak1'; o.chair = -1; this.go(o, [[PATHS[run].x[2], PATHS[run].z[2]]], () => this.start(o, run)); }
          continue;
        }
        const c = base.chair(o.chair, this.c); o.t += dt;
        o.v = 0; o.x = c.p.x; o.z = c.p.z; o.yaw = c.yaw;
        if (c.side !== 1 || c.d > off) { const run = o.down ? '' : this.open(o.skill); if (!run) { o.down = true; if (c.side < 0 && c.d < OFF_LOW) { o.down = false; o.chair = -1; o.kind = o.rides; this.go(o, [[c.p.x + 2, c.p.z + 5]], () => { if (R.open.length) this.toLine(o); else this.home(o); }); } continue; } o.chair = -1; if (this.r.open.find((q) => q.id === run)?.peak) this.toPeak(o, run, [...TOP, ...PEAK.link.slice(1, 4)]); else this.go(o, [...TOP, [PATHS[run].x[2], PATHS[run].z[2]]], () => this.start(o, run)); o.v = Math.min(3, Math.abs(base.ropeSpeed)); const s = (o.seat ? 0.29 : -0.29) * base.wide; o.x += Math.cos(c.yaw) * s; o.z -= Math.sin(c.yaw) * s; }
      } else if (o.state === 'ski') this.ski(o, dt, player);
    }
    this.drive(dt);
    this.aside(dt);
    if (!this.indoors) this.draw(eye);
  }

  /** People on their feet get out of the way of machines, and of you. */
  private aside(dt: number): void {
    for (const o of this.people) {
      if (o.state === 'chair' || o.state === 'load' || o.state === 'gone' || !this.inWay(o.x, o.z, 0.45)) continue;
      // whichever way leads out soonest
      let bx = 0, bz = 0, k = o.seed * 6.28;
      for (let i = 0; i < 8; i++, k += Math.PI / 4) { const x = Math.sin(k), z = Math.cos(k); for (const d of [0.5, 1.2, 2.4]) if (!this.inWay(o.x + x * d, o.z + z * d, 0.45)) { const w = 1 / d; if (w > Math.hypot(bx, bz)) { bx = x * w; bz = z * w; } break; } }
      const l = Math.hypot(bx, bz) || 1, v = 3.2 * dt;
      o.x += (bx / l) * v; o.z += (bz / l) * v; o.walked += v;
    }
  }

  /** Move towards a point at up to this speed. Returns how far is left. */
  private step(o: One, x: number, z: number, top: number, dt: number): number {
    const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), want = Math.min(top, d * 2.5);
    o.v += clamp(want - o.v, -dt * 6, dt * 2.5);
    if (d < 0.04) { o.v = 0; return d; }
    const m = Math.min(d, o.v * dt);
    o.x += (dx / d) * m; o.z += (dz / d) * m; o.walked += m;
    if (d > 0.25) o.yaw += angDiff(Math.atan2(dx, dz), o.yaw) * Math.min(1, dt * 5);
    return d - m;
  }
  private ski(o: One, dt: number, player: THREE.Vector3 | null): void {
    const p = PATHS[o.run];
    if (!p) { o.state = 'gone'; return; }
    const slope = (this.w.terrain.height(o.x, o.z) - this.w.terrain.height(o.x + Math.sin(o.yaw) * 4, o.z + Math.cos(o.yaw) * 4)) / 4;
    const top = (o.skill === 0 ? 4.4 : o.skill === 1 ? 7.6 : 11.5) * (0.85 + o.seed * 0.3) * clamp(0.6 + slope * 2.4, 0.45, 1.35);
    o.v += clamp(top - o.v, -dt * 4, dt * 1.8);
    // they see machines coming and swing round them
    let shy = 0;
    const A = along(p, o.s);
    for (const q of this.people) { if (q === o || q.state !== 'ski') continue; const dx = o.x - q.x, dz = o.z - q.z, d2 = dx * dx + dz * dz; if (d2 < 20) { const w = dx * -A.dz + dz * A.dx; shy += (w > 0 || (w === 0 && o.seed > q.seed) ? 1 : -1) * (1 - Math.sqrt(d2 / 20)) * 3.2; } }
    shy = clamp(shy, -3.5, 3.5);
    if (player) { const dx = o.x - player.x, dz = o.z - player.z; if (dx * dx + dz * dz < 196) shy = (dx * -A.dz + dz * A.dx > 0 ? 1 : -1) * 5; }
    o.shy += (shy - o.shy) * Math.min(1, dt * 1.6);
    const k = (Math.PI * 2) / o.wave;
    o.ph += o.v * k * dt; o.s += (o.v * dt) / Math.sqrt(1 + (o.lat * k * Math.cos(o.ph)) ** 2);
    const lat = clamp(o.lat * Math.sin(o.ph) + o.shy + (o.seed - 0.5) * 7, -10, 10), B = along(p, o.s), x = B.x - B.dz * lat, z = B.z + B.dx * lat;
    if (Math.hypot(x - o.x, z - o.z) > 0.004) o.yaw += angDiff(Math.atan2(x - o.x, z - o.z), o.yaw) * Math.min(1, dt * 7);
    // easing in from wherever the last bit of travel ended
    const ex = x - o.x, ez = z - o.z, far = Math.hypot(ex, ez), e = far > 40 ? 1 : Math.min(1, (Math.max(3, o.v * 1.5) * dt) / Math.max(far, 1e-6)); o.x += ex * e; o.z += ez * e;
    o.lean = clamp(o.lat * k * k * Math.sin(o.ph) * o.v * o.v * 0.12, -1, 1);
    if (o.s >= p.len - 3 && this.r.open.find((q) => q.id === o.run)?.peak) { const again = !this.r.high && Math.random() < 0.6 ? this.open(o.skill, true) : ''; if (again) this.toPeak(o, again, []); else this.toLantern(o); return; }
    if (o.s >= p.len - 3) {
      const end: Pt[] = p.z[p.n - 1] < 150 ? [[12, 158], [-6, 190]] : [[-18, 197]];
      const stop = !this.r.open.length || Math.random() < 0.12;
      this.go(o, stop ? [...end, [-30, 202]] : [...end, [-27, 199]], () => { if (stop) this.toLodge(o); else this.toLine(o); });
    }
  }

  /** Straight after loading or skipping time: everyone is already somewhere. */
  private fill(want: number): void {
    const base = this.w.base, up: number[] = [];
    for (let i = 0; i < base.chairCount; i++) if (base.chair(i, this.c).side === 1 && this.c.d > LOAD && this.c.d < base.line.len - OFF) up.push(i);
    const idle = !this.r.lifts, queue = idle ? Math.min(Math.round(want * 0.7), 44) : Math.min(this.r.line, Math.round(want * 0.4)), lift = idle ? 0 : Math.min(up.length * 2, Math.round((want - queue) * 0.42));
    const buying = this.r.waiting || (this.r.open.length && this.r.hour < 14) ? Math.min(9, Math.round(want * 0.12)) : 0;
    for (let k = 0; k < want; k++) {
      const o = this.make(); o.kind = o.rides; this.people.push(o);
      if (k >= want - buying) { const j = k - want + buying, [x, z] = BOOTH.windows[j % 2]; o.kind = 'foot'; o.state = 'tickets'; o.win = j % 2; o.q = ++this.joined; o.x = x; o.z = z - (j >> 1) * BOOTH.step; continue; }
      if (k < queue) { o.back = (k >> 1) * PAIR; [o.x, o.z] = this.inLine(o.back, k % 2 === 1); const [ax, az] = this.ahead(o.back); o.yaw = Math.atan2(ax, az); o.state = 'line'; o.q = ++this.joined; } else if (k < queue + lift) { const j = k - queue; o.state = 'chair'; o.chair = up[Math.floor((j / lift) * up.length)]; o.seat = j % 2; o.t = 9; } else {
        const run = idle ? '' : this.open(o.skill);
        if (!run) { o.x = LODGE[0] + (Math.random() - 0.5) * 10; o.z = LODGE[1]; o.kind = 'foot'; o.state = 'stand'; o.t = Math.random() * 40; o.yaw = Math.random() * 6; continue; }
        this.start(o, run); o.s = Math.random() * (PATHS[run].len - 10) + 4; const A = along(PATHS[run], o.s); o.x = A.x; o.z = A.z; o.yaw = Math.atan2(A.dx, A.dz); o.v = 5;
      }
    }
    const need = this.need();
    for (let i = 0; i < need; i++) { const s = this.free(); if (s < 0) break; const S = this.slots[s]; this.cars.push({ ...this.car(s), state: 'parked', x: S.x, z: S.z, yaw: S.yaw }); }
  }

  // ------------------------------------------------------------------ cars
  private need(): number { return Math.min(this.slots.length, Math.ceil(this.r.onHill / 2.6)); }
  private free(): number {
    const g = this.w.snow;
    for (let i = 0; i < this.slots.length; i++) { if (this.cars.some((c) => c.slot === i)) continue; const S = this.slots[i], k = Math.round((S.z + HALF) / CELL) * N + Math.round((S.x + HALF) / CELL); if (g.depth[k] < 0.2 || g.density[k] > 390) return i; }
    return -1;
  }
  private car(slot: number): Car {
    const S = this.slots[slot], path: Pt[] = [...roadSide(1.6), [127.6, 258], [127.6, S.lane], [S.x + 3, S.lane], [S.x, S.z]];
    return { slot, kind: (['car_a', 'car_b', 'car_c'] as Prop[])[Math.floor(Math.random() * 3)], color: PAINT[Math.floor(Math.random() * PAINT.length)], path, at: 1, x: path[0][0], z: path[0][1], yaw: 0, state: 'in' };
  }
  private drive(dt: number): void {
    const need = this.need(), here = this.cars.filter((c) => c.state !== 'out').length;
    if ((this.carWait -= dt) <= 0) {
      this.carWait = 1.6;
      if (here < need && this.r.roadOpen()) { const s = this.free(); if (s >= 0) this.cars.push(this.car(s)); }
      if (here > need) { const c = this.cars.find((q) => q.state === 'parked' && q.full) ?? this.cars.find((q) => q.state === 'parked'); if (c) { const S = this.slots[c.slot]; c.state = 'out'; c.path = [[S.x, S.z], [S.x + 3, S.lane], [124.2, S.lane], ...(S.lane < 250 ? [[124.4, 257] as Pt] : []), ...roadSide(-1.6).reverse()]; c.at = 1; } }
    }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i];
      if (c.state === 'parked') continue;
      const [x, z] = c.path[c.at], dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), slow = c.at > c.path.length - 3 || (c.state === 'out' && c.at < 3), v = slow ? 3 : 7.5;
      // leave a gap to whoever is in front
      if (this.cars.some((o) => o !== c && o.state !== 'parked' && Math.hypot(o.x - c.x - Math.sin(c.yaw) * 6, o.z - c.z - Math.cos(c.yaw) * 6) < 3.4 && this.cars.indexOf(o) < i)) continue;
      // and never drive into a machine or a person
      const a = Math.sin(c.yaw), b = Math.cos(c.yaw);
      const B = this.bus;
      // the bus pulls out first: cars coming up wait on the road until it has gone
      if (c.state === 'in' && B.state === 'out' && B.x > 84 && B.x < 150 && B.z > 250 && c.x > 139 && c.x < 148) continue;
      if (B.here && B.v > 0.3 && Math.hypot(B.x - c.x, B.z - c.z) < 14 && [3.6, 5.5].some((q) => { const x = c.x + a * q - B.x, z = c.z + b * q - B.z, s = Math.sin(B.yaw), k = Math.cos(B.yaw); return Math.abs(x * k - z * s) < 2.3 && Math.abs(x * s + z * k) < 6.3; })) continue;
      if (this.inWay(c.x + a * 3.4, c.z + b * 3.4, 1.5) || this.inWay(c.x + a * 5.2, c.z + b * 5.2, 1.2)) continue;
      c.x += (dx / d) * Math.min(d, v * dt); c.z += (dz / d) * Math.min(d, v * dt);
      if (d > 0.4) c.yaw += angDiff(Math.atan2(dx, dz), c.yaw) * Math.min(1, dt * (slow ? 2.6 : 4));
      if (d < 0.5 && ++c.at >= c.path.length) { if (c.state === 'in') { c.state = 'parked'; c.x = this.slots[c.slot].x; c.z = this.slots[c.slot].z; for (let n = 1 + Math.floor(Math.random() * 3); n > 0 && this.due > 0; n--, this.due--) { const S = this.slots[c.slot]; this.come(S.x + (n % 2 ? 1.35 : -1.35), S.z + n * 0.4 - 0.8, S.lane + (S.lane > S.z ? -1.6 : 1.6)); } } else this.cars.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ drawing
  readonly eye = new THREE.Vector3(); private readonly looks = { mask: 0, pattern: 0, size: 1, wide: 1, head: 1, kid: false };
  /** Standing about: every few seconds something else to do. */
  private idle(o: One, K: Record<string, number>): void {
    const f = this.fig, w = -o.t * 0.13 + o.seed * 40, k = Math.floor(w), e = ease(clamp((w - k) * 6, 0, 1)), was = IDLES[pick(o.seed, k - 1, IDLES.length)], now = IDLES[pick(o.seed, k, IDLES.length)];
    f.a = K[was[0]]; f.b = K[now[0]]; f.t = e;
    // what they hold appears and goes away while the hand is down, and busy hands keep moving
    if (e >= 1) { f.a = K[now[0]]; f.b = K[now[1]]; f.t = 0.5 - 0.5 * Math.cos(((w - k) - 1 / 6) * 6 * Math.PI); f.held = HELD[now[0]] ?? 0; } else f.held = e < 0.5 ? HELD[was[0]] ?? 0 : HELD[now[0]] ?? 0;
  }
  /** While the player is inside the lodge, the crowd is drawn there and not out here. */
  indoors = false;
  /** One person, posed from what they are doing. */
  figure(kind: RiderKind, x: number, y: number, z: number, yaw: number, pose: string, seed: number, gx = 0, gz = 0): void {
    const f = this.fig; f.kind = kind; f.x = x; f.y = y; f.z = z; f.yaw = yaw; f.a = f.b = row[kind][pose] ?? 0; f.t = 0; f.seed = seed; f.gx = clamp(gx, -0.8, 0.8); f.gz = clamp(gz, -0.8, 0.8); f.held = HELD[pose] ?? (/^s(\d|kis)/.test(pose) ? SKIS : /^b(\d|oard)/.test(pose) ? BOARD : 0);
    this.crowd.put(f, (x - this.eye.x) ** 2 + (z - this.eye.z) ** 2);
  }
  /** Riders slide along boxes and rails, and fly a little off jumps that are in shape. */
  private hop(o: One): number {
    const P = this.r.s.park;
    if (!P || o.state !== 'ski') return 0;
    for (const q of P.items) {
      if ((q.run ?? P.run) !== o.run) continue;
      const F = spec(q), a = Math.sin(q.yaw), b = Math.cos(q.yaw), dx = o.x - q.x, dz = o.z - q.z, s = dx * a + dz * b, w = Math.abs(dx * b - dz * a), fly = !isJump(q.kind) ? 0 : q.kind === 'bank' || q.kind === 'roller' ? 0.01 : 9 + F.top;
      if (s < -F.up - 1 || s > (fly ? fly : F.down) + 1) continue;
      const g = this.w.snow;
      if (!fly) { if (w > F.wide / 2 + 0.5) continue; const l = (F.up + F.down) / 2, y0 = g.height(q.x - a * l, q.z - b * l), y1 = g.height(q.x + a * l, q.z + b * l), t = clamp((s + l) / (2 * l), 0, 1), edge = Math.min(1, s + F.up + 1, F.down + 1 - s); return Math.max(0, (y0 + (y1 - y0) * t + deckAt(F, t) - g.height(o.x, o.z)) * edge); }
      if (w > F.wide / 2 || s < 0 || s > fly || o.v < 5) continue;
      const u = s / fly, y0 = g.height(q.x, q.z), y1 = g.height(q.x + a * fly, q.z + b * fly);
      return Math.max(0, y0 + (y1 - y0) * u + 2.6 * u * (1 - u) - g.height(o.x, o.z));
    }
    return 0;
  }
  /** The boards in front of the ticket windows. */
  private porch(x: number, z: number): number { return Math.abs(x - BOOTH.x) < 2.95 && z > BOOTH.z - 3.2 && z < BOOTH.z + 1.6 ? this.w.terrain.height(BOOTH.x, BOOTH.z) + (z > BOOTH.z - 1.5 ? 0.22 : 0.14) : -1e9; }
  /** Whoever sells the tickets and runs the lift while the hill is open. */
  private staff(): void {
    if (!this.r.open.length && !this.r.waiting && !this.people.some((o) => o.state === 'chair')) return;
    const g = this.w.snow;
    for (const [k, [x, z]] of BOOTH.clerks.entries()) this.figure('foot', x, this.porch(x, z), z, Math.PI, this.r.hour % 0.5 < 0.25 === !k ? 'talk' : 'stand', STAFF + 0.13 + k * 0.4);
    for (const b of [this.w.base, this.w.base2]) {
      if (!b?.group.visible) continue;
      for (const [d, lat, turn, seed] of [[5.7, GAUGE + 1.5, 0.75, 0.47], [b.line.len - 6.6, GAUGE + 1.5, 0.75, 0.86]]) { const [x, z] = beside(b.line, d, lat); this.figure('foot', x, g.height(x, z), z, b.line.heading + Math.PI + turn, 'look', STAFF + seed); }
    }
  }
  private draw(eye: THREE.Vector3): void {
    this.eye.copy(eye);
    const f = this.fig, g = this.w.snow, base = this.w.base, wide = base.wide;
    for (const o of this.people) {
      const dx = o.x - eye.x, dz = o.z - eye.z, d2 = dx * dx + dz * dz;
      if (d2 > 1500 * 1500) continue;
      const K = row[o.kind];
      f.kind = o.kind; f.x = o.x; f.z = o.z; f.seed = o.seed; f.gx = f.gz = f.t = f.held = 0; const size = outfit(o.seed, this.looks).size;
      if (o.state === 'chair') {
        const c = (o.up ? this.w.base2! : base).chair(o.chair, this.c), k = Math.min(1, o.t / 0.7), s = (o.seat ? 0.29 : -0.29) * (o.up ? 1 : wide), y = c.p.y - HANG - 0.45, ground = g.height(c.p.x, c.p.z);
        f.x = c.p.x + Math.cos(c.yaw) * s - Math.sin(c.yaw) * SIT; f.z = c.p.z - Math.sin(c.yaw) * s - Math.cos(c.yaw) * SIT; if (k < 1 && o.bx) { f.x = o.bx + (f.x - o.bx) * k; f.z = o.bz + (f.z - o.bz) * k; } f.y = ground + (y + 0.5 * (1 - size) - ground) * k; f.yaw = c.yaw; f.a = K.stand; f.b = K.chair; f.t = k;
      } else {
        // the drawn snow stands a little proud of the grid, so boards and skis ride just above it
        f.y = g.height(o.x, o.z) + this.hop(o) + (o.kind === 'board' ? 0.065 : o.kind === 'ski' ? 0.05 : 0);
        if (o.kind === 'foot') f.y = Math.max(f.y, this.porch(o.x, o.z));
        // skis and boots follow the slope; the board model stands sideways
        { const e = 0.7, gx = (g.height(o.x + e, o.z) - g.height(o.x - e, o.z)) / (2 * e), gz = (g.height(o.x, o.z + e) - g.height(o.x, o.z - e)) / (2 * e); f.gx = clamp(gx, -0.8, 0.8); f.gz = clamp(gz, -0.8, 0.8); }
        f.yaw = o.yaw - (o.kind === 'board' ? Math.PI / 2 : 0);
        // skis go on the shoulder and boards under the arm, unless they were left on the rack
        const free = o.state === 'stand' || (o.state === 'bus' && !(o.seed > 0.6)) || (o.seed * 53) % 1 < 0.2, held = free ? 0 : o.rides === 'board' ? BOARD : SKIS;
        if (o.kind === 'foot') {
          f.held = held;
          if (o.v > 0.1) {
            const u = (((o.walked / (1.44 * size)) % 1) + 1) % 1 * STRIDE, k = u | 0, at = held === SKIS ? K.s0 : held === BOARD ? K.b0 : K.w0;
            f.a = at + k; f.b = at + ((k + 1) % STRIDE); f.t = u - k;
            // the last steps shorten into a stand
            if (o.v < 0.5) { const e = o.v / 0.5; if (e < 0.5) { f.b = f.a; f.a = held === SKIS ? K.skis : held === BOARD ? K.board : K.stand; f.t = e * 2; } }
          } else if (held) { f.a = f.b = held === SKIS ? K.skis : K.board; } else this.idle(o, K);
        } else if (o.state === 'ski') { const rest = o.skill === 0 ? K.wedge : K.glide; f.a = rest; f.b = o.lean > 0 ? K.left : K.right; f.t = Math.min(1, Math.abs(o.lean) * (o.skill ? 1 : 0.6)); } else if (o.state === 'line' && o.t < 0.9) { f.a = K.tuck; f.b = K.stand; f.t = ease(o.t / 0.9); } else if (o.v > 0.2) { f.a = K.stand; f.b = K.glide; f.t = Math.min(1, o.v); } else {
          // waiting: shift about, look round, lean on the poles
          const w = o.t * 0.16 + o.seed * 30, k = Math.floor(w), e = ease(clamp((w - k) * 5, 0, 1)), L = WAITS, was = L[pick(o.seed, k - 1, L.length)], now = L[pick(o.seed, k, L.length)]; f.a = K[was]; f.b = K[now]; f.t = e;
        }
      }
      this.crowd.put(f, d2);
    }
    this.staff();
    const B = this.bus; if (B.here) { rest(g, B.x, B.z, B.yaw, 1.05, 2.64, 0, this.at, this.q); this.at.y += 0.005; this.gear.set('bus', this.at, this.q); }
    for (const c of this.cars) { rest(g, c.x, c.z, c.yaw, 0.74, 1.3, 0, this.at, this.q); this.at.y += 0.005; this.gear.set(c.kind, this.at, this.q, c.color); }
  }
  private readonly at = new THREE.Vector3(); private readonly q = new THREE.Quaternion();
  /** Height of the rope at a chair, for sound and signs. */
  rope(d: number): number { return ropeAt(this.w.base.line, d).y; }
}
