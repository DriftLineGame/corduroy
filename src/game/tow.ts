import * as THREE from 'three/webgpu';
import type { Machine } from '../sim/machines';
import type { SnowGrid } from '../world/snow';
import { AHEAD, TOWED, Trailer, type Towed, type TrailerState } from '../sim/trailer';
import { angDiff, clamp } from '../world/noise';
import type { Post, Wall } from '../world/solids';

const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
/** Seconds to roll a thing to the hook by hand. */
const SWING = 1.15;
/** How near the hook has to be to a coupler, metres. */
export const HOOK = 4.6;
/** How someone on foot holds a tongue: ahead of them and above the ground. */
const GRIP = 0.52, HELD = 0.74;

/** One thing on the move: a snow gun, a light tower, a car or the rescue sled, behind a machine or in someone's hands. */
export class Tow {
  readonly cart: Trailer;
  private readonly s: TrailerState;
  private readonly from: { x: number; z: number; yaw: number };
  private t = 0;
  readonly posts: Post[] = []; readonly walls: Wall[] = [];
  private readonly v = new THREE.Vector3();
  /** yaw is the way its coupler points. */
  constructor(readonly kind: Towed, snow: SnowGrid, x: number, z: number, yaw: number) {
    const a = AHEAD[kind];
    this.s = { x: x - Math.sin(yaw) * a, z: z - Math.cos(yaw) * a, yaw, on: '', deck: [] };
    this.from = { x: this.s.x, z: this.s.z, yaw };
    this.cart = new Trailer(() => this.s, snow, TOWED[kind]);
    this.cart.load();
  }
  /** Still being rolled to the hook, so the machine has to wait. */
  get hooking(): boolean { return this.t < 1; }
  /** Where the thing itself is, rather than its wheels. */
  place(out: { x: number; z: number; yaw: number }): void { const a = AHEAD[this.kind], c = this.cart; out.x = c.p.x + Math.sin(c.yaw) * a; out.z = c.p.z + Math.cos(c.yaw) * a; out.yaw = c.yaw; }
  /** A point of the thing in the world. It leans about its hitch, so the coupler stays on the hook over ruts. */
  at(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 { const c = this.cart, s = c.T.eyeHigh * Math.sin(c.roll); c.world(x, y, z + AHEAD[this.kind], out); out.x += Math.cos(c.yaw) * s; out.z -= Math.sin(c.yaw) * s; return out; }

  /** Once a frame behind a machine. Returns true at the moment it clicks on. */
  hook(m: Machine, dt: number): boolean {
    if (!this.hooking) { if (m.hand && Math.abs(m.speed) < 0.02) this.cart.settle(m, Math.min(1, dt * 8)); return false; }
    m.body.v.set(0, 0, 0); m.hand = true;
    this.t = Math.min(1, this.t + dt / SWING);
    this.cart.swing(m, this.from, this.t);
    if (this.hooking) return false;
    this.cart.hitch(m);
    return true;
  }
  /** Once a frame in someone's hands. They push it ahead of them, so they can see where it goes. */
  push(x: number, z: number, facing: number, dt: number): void {
    this.t = Math.min(1, this.t + dt / 0.5);
    const k = 1 - Math.exp(-dt * (4 + this.t * 10)), c = this.cart, hx = x + Math.sin(facing) * GRIP, hz = z + Math.cos(facing) * GRIP, E = c.arm;
    const yaw = c.yaw + angDiff(facing + Math.PI, c.yaw) * k, ex = c.p.x + Math.sin(c.yaw) * E, ez = c.p.z + Math.cos(c.yaw) * E, nx = ex + (hx - ex) * k, nz = ez + (hz - ez) * k;
    c.yaw = yaw; c.p.x = nx - Math.sin(yaw) * E; c.p.z = nz - Math.cos(yaw) * E;
    c.hold(HELD, k);
    Object.assign(this.s, { x: c.p.x, z: c.p.z, yaw });
  }
  /** Once a frame behind a skier, held by its handles. */
  trail(x: number, y: number, z: number, heading: number, dt: number): void {
    const b = this.v.set(x - Math.sin(heading) * 0.55, y + 0.62, z - Math.cos(heading) * 0.55), c = this.cart;
    if (!this.hooking) { c.drag(b, heading, 1 - Math.exp(-dt * 14)); return; }
    this.t = Math.min(1, this.t + dt / SWING); const e = this.t * this.t * (3 - 2 * this.t), x0 = this.from.x + Math.sin(this.from.yaw) * c.T.eye, z0 = this.from.z + Math.cos(this.from.yaw) * c.T.eye;
    b.x = x0 + (b.x - x0) * e; b.z = z0 + (b.z - z0) * e; c.drag(b, heading, 0.3);
  }
  /** Keep what is being pushed out of walls and posts. Gives back how far the person has to step away. */
  clear(out: { x: number; z: number }): boolean {
    const c = this.cart.p, r = this.cart.T.wide * 0.95; let hit = false; out.x = out.z = 0;
    for (const o of this.posts) { const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz) || 1, deep = r + o.r - d; if (deep > 0) { out.x += (dx / d) * deep; out.z += (dz / d) * deep; hit = true; } }
    for (const w of this.walls) {
      const a = Math.cos(w.rot), b = Math.sin(w.rot), dx = c.x - w.x, dz = c.z - w.z, lx = dx * a - dz * b, lz = dx * b + dz * a, qx = clamp(lx, -w.w / 2, w.w / 2), qz = clamp(lz, -w.d / 2, w.d / 2);
      let nx = lx - qx, nz = lz - qz, d = Math.hypot(nx, nz), deep = r - d;
      if (d < 1e-4) { const ex = w.w / 2 - Math.abs(lx), ez = w.d / 2 - Math.abs(lz); if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; deep = r + ex; } else { nx = 0; nz = Math.sign(lz) || 1; deep = r + ez; } d = 1; }
      if (deep > 0) { nx /= d; nz /= d; out.x += (nx * a + nz * b) * deep; out.z += (-nx * b + nz * a) * deep; hit = true; }
    }
    return hit;
  }
  /** After each step of its machine. Returns how hard it was bumped. */
  pull(m: Machine, was: number, h: number): number { return this.hooking ? 0 : this.cart.pull(m, was, h, this.posts, this.walls); }

  /** Its turn in the world, for drawing. */
  get q(): THREE.Quaternion { return this.cart.q; }
  /** Where the bar from the hook meets a car. */
  bar(out: THREE.Vector3): THREE.Vector3 { return this.at(0, 0.46, 1.9, out); }
}

/** How something with wheels stands on uneven snow: its height and its turn, from the snow under its four corners. */
export function rest(snow: SnowGrid, x: number, z: number, yaw: number, half: number, long: number, ahead: number, p: THREE.Vector3, q: THREE.Quaternion, level = 0): void {
  const s = Math.sin(yaw), c = Math.cos(yaw), g = (a: number, b: number) => snow.height(x + a * c + b * s, z - a * s + b * c);
  const fl = g(half, ahead + long), fr = g(-half, ahead + long), bl = g(half, ahead - long), br = g(-half, ahead - long), k = 1 - level;
  p.set(x, (fl + fr + bl + br) / 4, z);
  const pitch = Math.atan2(fl + fr - bl - br, long * 4) * k, roll = Math.atan2(fl + bl - fr - br, half * 4) * k;
  q.setFromAxisAngle(UP, yaw).multiply(Q.setFromAxisAngle(X, -pitch)).multiply(Q.setFromAxisAngle(Z, roll));
  p.y -= Math.sin(pitch) * ahead;
}
const Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
