import { Quaternion, Vector3 } from 'three';
import type { SnowGrid } from '../world/snow';
import type { Post, Wall } from '../world/solids';
import { angDiff, clamp } from '../world/noise';
import type { Machine } from './machines';

/** What the save keeps. on is the truck it is hitched to; deck lists what is on it and where, metres back from its front edge. */
export interface TrailerState { x: number; z: number; yaw: number; on: string; deck: { uid: string; at: number; len: number; kg: number }[] }
/** Sizes shared with tools/blender/yard.py. Its own point is on the ground between the wheels, +z towards the truck. */
export const TRAILER = { eye: 4.75, eyeHigh: 0.48, deck: 0.637, front: 3.05, back: -3.4, half: 1.02, wide: 1.36, kg: 620, ramp: 1.75, foot: -4.95 };
/** Where it waits in a new game: beside the garage, tongue to the open yard. */
export const TRAILER_HOME: [number, number, number] = [9.5, 226, Math.PI];
/** Metres of deck and weight. A snowcat is far too wide. */
export const CARGO: Record<string, [number, number]> = { sled: [3.2, 300], gun: [2.45, 420], gun2: [2.95, 700] };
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
  constructor(readonly s: () => TrailerState, private readonly snow: SnowGrid) {}

  get kg(): number { let m = TRAILER.kg; for (const d of this.s().deck) m += d.kg; return m; }
  static ballOf(m: Machine, out: Vector3): Vector3 { return m.body.at(0, 0.46 * m.size, -2.92 * m.size, out); }
  /** Coupler on the map. */
  eye(out: { x: number; z: number }): { x: number; z: number } { out.x = this.p.x + Math.sin(this.yaw) * TRAILER.eye; out.z = this.p.z + Math.cos(this.yaw) * TRAILER.eye; return out; }
  /** Into its own space: x left, z ahead. */
  local(x: number, z: number): [number, number] { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), dx = x - this.p.x, dz = z - this.p.z; return [dx * c - dz * s, dx * s + dz * c]; }
  world(lx: number, ly: number, lz: number, out: Vector3): Vector3 { return out.set(lx, ly, lz).applyQuaternion(this.q).add(this.p); }

  /** Read the saved place. */
  load(): void { const s = this.s(); this.p.set(s.x, 0, s.z); this.yaw = s.yaw; this.slip.set(0, 0, 0); this.lie(null, 1); }
  put(x: number, z: number, yaw: number): void { Object.assign(this.s(), { x, z, yaw }); this.load(); }
  /** Straight out behind a truck. */
  behind(m: Machine): void { const h = m.body.heading, b = Trailer.ballOf(m, this.ball); this.put(b.x - Math.sin(h) * TRAILER.eye, b.z - Math.cos(h) * TRAILER.eye, h); this.lie(m, 1); }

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
    if (Math.hypot(hx - this.p.x, hz - this.p.z) > TRAILER.eye + 3) { this.behind(m); return 0; }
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
  private follow(hx: number, hz: number, heading: number): void {
    const x = this.p.x, z = this.p.z, was = this.yaw;
    let y = Math.atan2(hx - x, hz - z);
    const bend = angDiff(y, heading);
    if (Math.abs(bend) > FOLD) y = heading + Math.sign(bend) * FOLD;
    this.yaw = y;
    this.p.x = hx - Math.sin(y) * TRAILER.eye; this.p.z = hz - Math.cos(y) * TRAILER.eye;
    this.rolled += (this.p.x - x) * Math.sin(was) + (this.p.z - z) * Math.cos(was);
  }
  /** Sides against things. Along its length it holds the truck back, sideways it swings about the ball. */
  private bump(m: Machine, posts: readonly Post[], walls: readonly Wall[]): number {
    let hit = 0;
    const push = (px: number, pz: number, nx: number, nz: number, deep: number) => {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), along = nx * s + nz * c, side = nx * c - nz * s, back = (this.p.x - px) * s + (this.p.z - pz) * c + TRAILER.eye;
      const b = m.body, d = deep * along;
      b.p.x += s * d; b.p.z += c * d; this.p.x += s * d; this.p.z += c * d;
      const v = b.v.x * s + b.v.z * c;
      if (v * along < 0) { hit = Math.max(hit, Math.abs(v * along)); b.v.x -= s * v * Math.abs(along); b.v.z -= c * v * Math.abs(along); }
      // the part of the push across it turns it
      if (back > 1) { const turn = clamp((-deep * side) / back, -0.05, 0.05), ex = this.p.x + s * TRAILER.eye, ez = this.p.z + c * TRAILER.eye; this.yaw += turn; this.p.x = ex - Math.sin(this.yaw) * TRAILER.eye; this.p.z = ez - Math.cos(this.yaw) * TRAILER.eye; }
    };
    const T = TRAILER, mid = (T.front + T.back) / 2, half = (T.front - T.back) / 2;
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
  lie(m: Machine | null, k: number): void {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), g = (x: number, z: number) => this.snow.height(this.p.x + x * c + z * s, this.p.z - x * s + z * c);
    const l = (g(1.19, 0.44) + g(1.19, -0.44)) / 2, r = (g(-1.19, 0.44) + g(-1.19, -0.44)) / 2, y = (l + r) / 2 - 0.015;
    const e = m ? Trailer.ballOf(m, this.ball).y - TRAILER.eyeHigh : g(0, 3.62) - 0.01, pitch = Math.atan2(e - y, m ? TRAILER.eye : 3.62), roll = Math.atan2(l - r, 2.38);
    this.p.y = k >= 1 ? y : this.p.y + (y - this.p.y) * k;
    this.pitch = k >= 1 ? pitch : this.pitch + (pitch - this.pitch) * k; this.roll = k >= 1 ? roll : this.roll + (roll - this.roll) * k;
    this.q.setFromAxisAngle(this.u.set(0, 1, 0), this.yaw).multiply(TMP.setFromAxisAngle(this.r.set(1, 0, 0), -this.pitch)).multiply(TMP.setFromAxisAngle(this.t.set(0, 0, 1), this.roll));
  }
  /** Its tyres press the same ruts a truck does. */
  private press(m: Machine): void {
    if (Math.abs(this.rolled - this.pressed) < 0.12) return;
    this.pressed = this.rolled;
    for (const x of [-1.19, 1.19]) for (const z of [-0.44, 0.44]) for (const dx of [-0.08, 0.08]) { const w = this.world(x + dx, 0, z, this.t); m.surface.press(w.x, w.z, w.y); }
  }

  private readonly box: Wall[] = [{ x: 0, z: 0, w: TRAILER.wide * 2, d: TRAILER.front - TRAILER.back, rot: 0 }, { x: 0, z: 0, w: 0.5, d: 1.15, rot: 0 }];
  /** The deck and the tongue as boxes. The last half metre of tongue stays free, so a truck can back up to it. */
  solids(): readonly Wall[] {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), [a, b] = this.box, m = (TRAILER.front + TRAILER.back) / 2;
    a.x = this.p.x + s * m; a.z = this.p.z + c * m; a.rot = this.yaw; b.x = this.p.x + s * 3.62; b.z = this.p.z + c * 3.62; b.rot = this.yaw;
    return this.box;
  }
}
const TMP = new Quaternion();
