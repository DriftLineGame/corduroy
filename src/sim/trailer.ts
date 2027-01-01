import { Quaternion, Vector3 } from 'three';
import type { SnowGrid } from '../world/snow';
import type { Post, Wall } from '../world/solids';
import { angDiff, clamp } from '../world/noise';
import type { Machine } from './machines';

/** What the save keeps. on is the truck it is hitched to; deck lists what is on it and where, metres back from its front edge. */
export interface TrailerState { x: number; z: number; yaw: number; on: string; deck: { uid: string; at: number; len: number; kg: number }[] }
/** Sizes shared with tools/blender/yard.py. Its own point is on the ground between the wheels, +z towards the truck. */
export interface TowShape {
  /** Coupler: ahead of the wheels, and above the ground. */ eye: number; eyeHigh: number;
  /** Where its box starts and ends along its length, and half its width. */ front: number; back: number; wide: number;
  kg: number; /** Half the distance between its wheels. */ track: number; /** Each axle, ahead of its own point. */ axles: readonly number[]; /** Half a tyre's width. */ tyre: number;
  /** Where it stands on its jack when nothing holds it. */ jack: number;
  /** Stands on its own four wheels, so a bar to it tips and it does not. */ free?: boolean;
}
export const TRAILER = { eye: 4.75, eyeHigh: 0.48, deck: 0.637, front: 3.05, back: -3.4, half: 1.02, wide: 1.36, kg: 620, ramp: 1.75, foot: -4.95, track: 1.19, axles: [0.44, -0.44], tyre: 0.08, jack: 3.62 };
/** Where it waits in a new game: beside the garage, tongue to the open yard. */
export const TRAILER_HOME: [number, number, number] = [9.5, 226, Math.PI];
/** Metres of deck and weight. A snowcat is far too wide. */
export const CARGO: Record<string, [number, number]> = { sled: [3.2, 300], quad: [2.75, 320], gun: [2.45, 420], gun2: [2.95, 700] };
/** Everything else that goes behind a machine, measured from its wheels. Sizes shared with tools/blender/props.py. */
export const TOWED = {
  gun: { eye: 1.757, eyeHigh: 0.368, front: 0.9, back: -0.72, wide: 0.72, kg: 420, track: 0.644, axles: [0], tyre: 0.06, jack: 1.26 },
  gun2: { eye: 2.139, eyeHigh: 0.448, front: 1.1, back: -0.88, wide: 0.9, kg: 700, track: 0.784, axles: [0], tyre: 0.07, jack: 1.53 },
  tower: { eye: 2.1, eyeHigh: 0.46, front: 1.0, back: -0.84, wide: 0.9, kg: 850, track: 0.76, axles: [0], tyre: 0.07, jack: 1.53 },
  toboggan: { eye: 1.4, eyeHigh: 0.34, front: 0.7, back: -1.25, wide: 0.4, kg: 110, track: 0.22, axles: [0.3, -0.9], tyre: 0.05, jack: 1.3 },
  car: { eye: 3.75, eyeHigh: 0.46, front: 3.1, back: -0.68, wide: 0.88, kg: 1150, track: 0.74, axles: [0, 2.38], tyre: 0.07, jack: 2.38, free: true },
} as const satisfies Record<string, TowShape>;
/** How far each thing's own origin is ahead of its wheels. */
export const AHEAD = { gun: 0.23, gun2: 0.28, tower: 0.15, toboggan: 0, car: 1.2 } as const;
export type Towed = keyof typeof TOWED;
/** The ball or hook at the back of a machine, in its own space. */
export function hookOf(m: Machine, out: Vector3): Vector3 {
  const g = m.size;
  return m.kind === 'truck' ? m.body.at(0, 0.46 * g, -2.92 * g, out) : m.kind === 'sled' ? m.body.at(0, 0.44, -1.72, out) : m.kind === 'blower' ? m.body.at(0, 0.6 * g, -2.5 * g, out) : m.kind === 'quad' ? m.body.at(0, 0.4, -1.12, out) : m.kind === 'forklift' ? m.body.at(0, 0.44, -1.3, out) : m.kind === 'mulcher' ? m.body.at(0, 0.62 * g, -2.75 * g, out) : m.body.at(0, 0.48 * g, -4.72 * g, out);
}
/** As far as it can fold against the truck. */
const FOLD = 1.15;
/** Reach for hitching, ball to coupler, metres. */
export const HITCH = 1.3;

export const newTrailer = (): TrailerState => ({ x: TRAILER_HOME[0], z: TRAILER_HOME[1], yaw: TRAILER_HOME[2], on: '', deck: [] });

/** The first gap on the deck that is long enough, as metres back from the front edge, or -1. */
export function roomFor(deck: TrailerState['deck'], len: number): number {
  const all = TRAILER.front - TRAILER.back, D = [...deck].sort((a, b) => a.at - b.at);
  let at = 0;
  for (const d of D) { if (d.at - at >= len - 1e-6) return at; at = d.at + d.len; }
  return all - at >= len - 1e-6 ? at : -1;
}

/** Follows the truck's ball the way a real trailer does: its wheels only roll, so it cuts corners and folds when it is pushed back. */
export class Trailer {
  readonly p = new Vector3(); yaw = 0; pitch = 0; roll = 0;
  readonly q = new Quaternion();
  /** Metres the wheels have rolled. */
  rolled = 0;
  private readonly slip = new Vector3();
  private readonly ball = new Vector3(); private readonly t = new Vector3(); private readonly f = new Vector3(); private readonly r = new Vector3(); private readonly u = new Vector3();
  private pressed = 0;
  constructor(readonly s: () => TrailerState, private readonly snow: SnowGrid, readonly T: TowShape = TRAILER) {
    this.box = [{ x: 0, z: 0, w: T.wide * 2, d: T.front - T.back, rot: 0 }, { x: 0, z: 0, w: 0.5, d: 1.15, rot: 0 }];
  }

  get kg(): number { let m: number = this.T.kg; for (const d of this.s().deck) m += d.kg; return m; }
  static ballOf(m: Machine, out: Vector3): Vector3 { return hookOf(m, out); }
  /** Wheels to coupler on the flat. Tipping its nose up brings the coupler a little closer. */
  get arm(): number { return this.T.eye * Math.cos(this.pitch) - this.T.eyeHigh * Math.sin(this.pitch); }
  private seat(b: Vector3): void { this.p.x = b.x - Math.sin(this.yaw) * this.arm; this.p.z = b.z - Math.cos(this.yaw) * this.arm; Object.assign(this.s(), { x: this.p.x, z: this.p.z }); }
  /** Coupler on the map. */
  eye(out: { x: number; z: number }): { x: number; z: number } { out.x = this.p.x + Math.sin(this.yaw) * this.arm; out.z = this.p.z + Math.cos(this.yaw) * this.arm; return out; }
  /** Into its own space: x left, z ahead. */
  local(x: number, z: number): [number, number] { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = x - this.p.x, dz = z - this.p.z; return [dx * c - dz * s, dx * s + dz * c]; }
  world(lx: number, ly: number, lz: number, out: Vector3): Vector3 { return out.set(lx, ly, lz).applyQuaternion(this.q).add(this.p); }

  /** Read the saved place. */
  load(): void { const s = this.s(); this.p.set(s.x, 0, s.z); this.yaw = s.yaw; this.slip.set(0, 0, 0); this.lie(null, 1); }
  put(x: number, z: number, yaw: number): void { Object.assign(this.s(), { x, z, yaw }); this.load(); }
  /** Swing round to the hook by hand over about a second, from where it stood. k runs from 0 to 1. */
  swing(m: Machine, from: { x: number; z: number; yaw: number }, k: number): void {
    const b = Trailer.ballOf(m, this.ball), e = k * k * (3 - 2 * k), y0 = from.yaw, ex = from.x + Math.sin(y0) * this.arm, ez = from.z + Math.cos(y0) * this.arm;
    // straight behind is best, but a short turn is enough when it already stands close to that
    const off = angDiff(m.body.heading, y0), want = m.body.heading - clamp(off, -FOLD * 0.6, FOLD * 0.6), yaw = y0 + angDiff(want, y0) * e, x = ex + (b.x - ex) * e, z = ez + (b.z - ez) * e;
    this.yaw = yaw; this.p.x = x - Math.sin(yaw) * this.arm; this.p.z = z - Math.cos(yaw) * this.arm; this.slip.set(0, 0, 0);
    Object.assign(this.s(), { x: this.p.x, z: this.p.z, yaw });
    this.lie(k >= 1 ? m : null, k >= 1 ? 1 : 0.4);
    if (k >= 1) this.seat(b);
  }
  /** Straight out behind a truck. */
  behind(m: Machine): void { const h = m.body.heading, b = Trailer.ballOf(m, this.ball); this.put(b.x - Math.sin(h) * this.arm, b.z - Math.cos(h) * this.arm, h); this.lie(m, 1); this.seat(b); }

  /** How far a truck's ball is from the coupler, or Infinity when it points the wrong way. */
  reach(m: Machine): number {
    const b = Trailer.ballOf(m, this.ball), e = this.eye({ x: 0, z: 0 });
    return Math.abs(angDiff(m.body.heading, this.yaw)) > 1 ? Infinity : Math.hypot(b.x - e.x, b.z - e.z);
  }
  hitch(m: Machine): void { const b = Trailer.ballOf(m, this.ball), e = this.eye({ x: 0, z: 0 }); this.slip.set(e.x - b.x, 0, e.z - b.z); this.s().on = m.id; }
  drop(): void { this.s().on = ''; this.slip.set(0, 0, 0); }

  /** One step behind the truck. was is the truck's speed before it moved. */
  pull(m: Machine, was: number, h: number, posts: readonly Post[], walls: readonly Wall[]): number {
    const b = Trailer.ballOf(m, this.ball), s = this.s();
    this.slip.multiplyScalar(Math.max(0, 1 - h * 4));
    const hx = b.x + this.slip.x, hz = b.z + this.slip.z;
    if (Math.hypot(hx - this.p.x, hz - this.p.z) > this.arm + 3) { this.behind(m); return 0; }
    this.follow(hx, hz, m.body.heading);
    // ---- what it does to the truck: its weight speeds up and slows down more slowly, hills pull on it, wheels drag in soft snow
    const M = m.body.spec.mass, T = this.kg, v = m.body.speed, f = this.f.set(Math.sin(m.body.heading), 0, Math.cos(m.body.heading));
    if (Math.abs(v) > 0.05 || Math.abs(was) > 0.05) {
      const soft = Math.min(0.3, m.surface.sink(this.p.x, this.p.z)), hill = Math.sin(this.pitch) * 9.81, roll = Math.sign(v) * Math.min(Math.abs(v) / h, 9.81 * (0.02 + soft * 0.9));
      let dv = -(v - was) * (T / (M + T)) - (T / (M + T)) * (m.hand ? 0 : hill + roll) * h;
      if (m.hand && Math.sign(v + dv) !== Math.sign(v)) dv = -v;
      m.body.v.addScaledVector(f, dv);
    }
    const hit = this.bump(m, posts, walls);
    s.x = this.p.x; s.z = this.p.z; s.yaw = this.yaw;
    this.lie(m, 1 - Math.exp(-h * 14));
    this.press(m);
    return hit;
  }
  /** Drawn along by someone's hands at a point, with nothing pushing back. */
  drag(b: Vector3, heading: number, k: number): void { this.follow(b.x, b.z, heading); this.rest(b.y, k); this.seat(b); this.s().yaw = this.yaw; }
  private follow(hx: number, hz: number, heading: number): void {
    const x = this.p.x, z = this.p.z, was = this.yaw;
    let y = Math.atan2(hx - x, hz - z);
    const bend = angDiff(y, heading);
    if (Math.abs(bend) > FOLD) y = heading + Math.sign(bend) * FOLD;
    this.yaw = y;
    this.p.x = hx - Math.sin(y) * this.arm; this.p.z = hz - Math.cos(y) * this.arm;
    this.rolled += (this.p.x - x) * Math.sin(was) + (this.p.z - z) * Math.cos(was);
  }
  /** Sides against things. Along its length it holds the truck back, sideways it swings about the ball. */
  private bump(m: Machine, posts: readonly Post[], walls: readonly Wall[]): number {
    let hit = 0;
    const push = (px: number, pz: number, nx: number, nz: number, deep: number) => {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), along = nx * s + nz * c, side = nx * c - nz * s, back = (this.p.x - px) * s + (this.p.z - pz) * c + this.arm;
      const b = m.body, d = deep * along;
      b.p.x += s * d; b.p.z += c * d; this.p.x += s * d; this.p.z += c * d;
      const v = b.v.x * s + b.v.z * c;
      if (v * along < 0) { hit = Math.max(hit, Math.abs(v * along)); b.v.x -= s * v * Math.abs(along); b.v.z -= c * v * Math.abs(along); }
      // the part of the push across it turns it
      if (back > 1) { const turn = clamp((-deep * side) / back, -0.05, 0.05), ex = this.p.x + s * this.arm, ez = this.p.z + c * this.arm; this.yaw += turn; this.p.x = ex - Math.sin(this.yaw) * this.arm; this.p.z = ez - Math.cos(this.yaw) * this.arm; }
    };
    const T = this.T, mid = (T.front + T.back) / 2, half = (T.front - T.back) / 2;
    for (const o of posts) {
      const [x, z] = this.local(o.x, o.z), qx = clamp(x, -T.wide, T.wide), qz = clamp(z - mid, -half, half) + mid, dx = qx - x, dz = qz - z, d = Math.hypot(dx, dz);
      if (d >= o.r) continue;
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      let nx: number, nz: number, deep: number;
      if (d > 1e-4) { nx = dx / d; nz = dz / d; deep = o.r - d; } else { const ex = T.wide - Math.abs(x), ez = half - Math.abs(z - mid); if (ex < ez) { nx = -Math.sign(x) || 1; nz = 0; deep = ex + o.r; } else { nx = 0; nz = -Math.sign(z - mid) || 1; deep = ez + o.r; } }
      push(o.x, o.z, nx * c + nz * s, -nx * s + nz * c, Math.min(deep, 0.3));
    }
    for (const w of walls) for (const lx of [-T.wide, T.wide]) for (let i = 0; i <= 4; i++) {
      const lz = T.back + ((T.front - T.back) * i) / 4, s = Math.sin(this.yaw), c = Math.cos(this.yaw), x = this.p.x + lx * c + lz * s, z = this.p.z - lx * s + lz * c;
      const wc = Math.cos(w.rot), ws = Math.sin(w.rot), dx = x - w.x, dz = z - w.z, ax = dx * wc - dz * ws, az = dx * ws + dz * wc, ex = w.w / 2 - Math.abs(ax), ez = w.d / 2 - Math.abs(az);
      if (ex <= 0 || ez <= 0) continue;
      const nx = ex < ez ? Math.sign(ax) || 1 : 0, nz = ex < ez ? 0 : Math.sign(az) || 1;
      push(x, z, nx * wc + nz * ws, -nx * ws + nz * wc, Math.min(0.3, Math.min(ex, ez)));
    }
    return hit;
  }
  /** Stand it on the snow: wheels on the ground, tongue on the ball or on its jack. */
  lie(m: Machine | null, k: number): void { this.rest(m ? Trailer.ballOf(m, this.ball).y : null, k); }
  /** Stand still on a machine's hook. */
  settle(m: Machine, k: number): void { this.lie(m, k); this.seat(Trailer.ballOf(m, this.ball)); }
  /** Its tongue held this far above the snow under it. */
  hold(high: number, k: number): void { const x = this.p.x + Math.sin(this.yaw) * this.arm, z = this.p.z + Math.cos(this.yaw) * this.arm; this.rest(this.snow.height(x, z) + high, k); }
  private rest(eye: number | null, k: number): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), g = (x: number, z: number) => this.snow.height(this.p.x + x * c + z * s, this.p.z - x * s + z * c);
    const K = this.T, a = K.axles[0], b = K.axles[K.axles.length - 1], l = (g(K.track, a) + g(K.track, b)) / 2, r = (g(-K.track, a) + g(-K.track, b)) / 2, y = (l + r) / 2 - 0.015;
    const e = eye !== null ? eye - this.T.eyeHigh : g(0, K.jack) - 0.01, mid = (a + b) / 2, pitch = K.free ? Math.atan2((g(K.track, b) + g(-K.track, b) - g(K.track, a) - g(-K.track, a)) / 2, b - a) : Math.atan2(e - y, (eye !== null ? K.eye : K.jack) - mid), roll = Math.atan2(l - r, K.track * 2);
    const base = y - Math.sin(pitch) * mid;
    this.p.y = k >= 1 ? base : this.p.y + (base - this.p.y) * k;
    this.pitch = k >= 1 ? pitch : this.pitch + (pitch - this.pitch) * k; this.roll = k >= 1 ? roll : this.roll + (roll - this.roll) * k;
    this.q.setFromAxisAngle(this.u.set(0, 1, 0), this.yaw).multiply(TMP.setFromAxisAngle(this.r.set(1, 0, 0), -this.pitch)).multiply(TMP.setFromAxisAngle(this.t.set(0, 0, 1), this.roll));
  }
  /** Its tyres press the same ruts a truck does. */
  private press(m: Machine): void {
    if (Math.abs(this.rolled - this.pressed) < 0.12) return;
    this.pressed = this.rolled;
    const K = this.T;
    for (const x of [-K.track, K.track]) for (const z of K.axles) for (const dx of [-K.tyre, K.tyre]) { const w = this.world(x + dx, 0, z, this.t); m.surface.press(w.x, w.z, w.y); }
  }

  private readonly box: Wall[];
  /** The deck and the tongue as boxes. The last half metre of tongue stays free, so a truck can back up to it. */
  solids(): readonly Wall[] {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), [a, b] = this.box, m = (this.T.front + this.T.back) / 2;
    a.x = this.p.x + s * m; a.z = this.p.z + c * m; a.rot = this.yaw; b.x = this.p.x + s * 3.62; b.z = this.p.z + c * 3.62; b.rot = this.yaw;
    return this.box;
  }
}
const TMP = new Quaternion();
