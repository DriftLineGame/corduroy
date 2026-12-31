import { Vector3 } from 'three';
import { CELL, GARAGE, HALF, LIFT, N, PATHS, RUNS, nearest, type Near } from '../world/layout';
import type { SnowGrid } from '../world/snow';
import { BARE, FineSnow, WORKED } from '../world/finesnow';
import { Ground } from '../world/terrain';
import { Stroke } from '../render/strokes';
import { Body, type BodySpec, type Surface } from './body';
import type { Post, Wall } from '../world/solids';
import { Blade, Tiller, Trail, type Marks } from './tools';

export interface Controls {
  throttle: number; brake: number;
  /** -1 left to 1 right. */
  steer: number;
  lift: number; angle: number;
}
export const IDLE: Controls = { throttle: 0, brake: 0, steer: 0, lift: 0, angle: 0 };

/** Snow under tracks or tyres packs no denser than this, kg per cubic metre. */
const PACKED = 540;

/** The snow grid as something to drive on. soft is how far this machine sinks into loose snow. */
export class SnowSurface implements Surface {
  constructor(readonly snow: SnowGrid, private readonly soft: number, private readonly ref: number, private readonly crush = 0.12) {}
  /** How far tracks have to push through the snow, for drag. */
  sink(x: number, z: number): number {
    const s = this.snow.fine.state(x, z);
    return s === BARE ? 0 : s > 0 ? Math.min(0.4, s) : this.soak(x, z);
  }
  private soak(x: number, z: number): number {
    const d = this.snow.sample(this.snow.depth, x, z);
    if (d < 0.02) return 0;
    const den = this.snow.sample(this.snow.density, x, z);
    return Math.min(d - 0.01, 0.2, d * Math.max(0, 1 - den / this.ref) * this.soft);
  }
  /** How much further the snow here will give under this machine. Pressed and scraped snow holds. */
  give(x: number, z: number): number {
    const s = this.snow.fine.state(x, z);
    if (s === BARE) return 0;
    if (s > 0) return Math.min(0.3, s * 0.5);
    return Math.max(0, this.soak(x, z) + s);
  }
  height(x: number, z: number): number {
    return this.snow.height(x, z) - this.give(x, z);
  }
  /** Squash the snow under a track or tyre, so the rut you see is the one it stands in. top is as high as the snow may stay. */
  press(x: number, z: number, top: number): void {
    const f = this.snow.fine, i = FineSnow.cell(x), j = FineSnow.cell(z), s = f.s(i, j);
    if (s === BARE) return;
    const px = FineSnow.pos(i), pz = FineSnow.pos(j), h = f.h(i, j);
    const surface = this.snow.sample(this.snow.surface, px, pz) + h, depth = this.snow.sample(this.snow.depth, px, pz) + h;
    let by = this.give(px, pz);
    // lumps that stick up through the belt or tyre are crushed as well
    // Pressing packs snow, it never takes any away: it stops where this much snow is as dense as a machine can make it.
    // Without that stop, every pass digs the bed a little deeper until the tracks run on bare ground.
    const den = this.snow.sample(this.snow.density, px, pz), mass = s > 0 ? den * Math.max(0, depth - s) + WORKED * s : den * (depth - s);
    by = Math.min(Math.max(by, Math.min(this.crush, surface - top)), depth - Math.max(0.012, mass / PACKED));
    if (by < 0.002) return;
    f.set(i, j, h - by, s > 0 ? -0.06 : s - by);
  }
  normal(x: number, z: number, out: Vector3): void {
    const s = this.snow, e = 1;
    out.set(s.height(x - e, z) - s.height(x + e, z), 2 * e, s.height(x, z - e) - s.height(x, z + e)).normalize();
  }
  grip(x: number, z: number): number {
    const s = this.snow, k = s.index(x, z), d = s.depthAt(x, z);
    if (d < 0.03) return s.terrain.ground[k] === Ground.Asphalt ? 1.7 : 1.4;
    const firm = s.fine.state(x, z) < -0.02 ? 1 : Math.min(1, Math.max(0, (s.density[k] - 120) / 230));
    return (0.78 + 0.22 * firm) * (1 - 0.72 * (s.ice[k] / 255)) + (s.quality[k] / 255) * 0.04;
  }
}

/** A rounded bar: two ends in model space and a thickness. */
export interface Bar { x0: number; z0: number; x1: number; z1: number; r: number }

export type MachineId = 'cat' | 'truck';
export interface MachineState {
  id: MachineId; p: number[]; q: number[]; travel: number[];
  blade: { set: number; goal: number; yaw: number; load: number };
  tiller?: boolean; lights: boolean; fuel: number; view: number;
}

export abstract class Machine {
  abstract readonly id: MachineId;
  abstract readonly name: string;
  readonly body: Body;
  readonly surface: SnowSurface;
  readonly blade: Blade;
  readonly tiller?: Tiller;
  readonly controls: Controls = { ...IDLE };
  lights = false;
  hand = true;
  /** Engine speed and load, 0 to 1, for sound and gauges. */
  rpm = 0.2;
  strain = 0;
  fuel = 0.82;
  view = 0;
  bump = 0;
  /** Distance each track or wheel has rolled. */
  readonly travel: Float64Array;
  protected acc = 0;
  /** Everything solid about the machine: rounded bars from (x0, z0) to (x1, z1) in model space. */
  readonly bars: Bar[] = [];
  protected abstract shape(): void;
  protected readonly a = new Vector3(); protected readonly b = new Vector3(); protected readonly fv = new Vector3();
  private readonly lastP = new Vector3();

  constructor(protected readonly snow: SnowGrid, spec: BodySpec, soft: number, ref: number, blade: Blade, tiller?: Tiller) {
    this.body = new Body(spec);
    this.surface = new SnowSurface(snow, soft, ref, tiller ? 0.25 : 0.12);
    this.blade = blade;
    this.tiller = tiller;
    this.travel = new Float64Array(spec.units);
  }

  protected abstract drive(unit: number, v: number): number;
  protected abstract control(dt: number): void;
  protected abstract tracks(marks: Marks, ds: number): void;

  place(x: number, z: number, heading: number): void {
    this.body.place(x, z, heading, this.surface);
    this.lastP.copy(this.body.p);
    this.acc = 0;
  }

  get speed(): number { return this.body.speed; }

  /** One physics step. */
  step(dt: number): void {
    this.control(dt);
    this.blade.move(dt, this.controls.lift, this.controls.angle, this.body, this.snow);
    this.tiller?.move(dt);
    if (this.blade.drag > 0 && this.body.speed > 0.05) {
      const at = this.body.at(0, 0.35, this.blade.spec.z, this.a);
      this.body.axes();
      const lim = this.body.spec.mass * 5;
      this.body.push(this.fv.copy(this.body.forward).multiplyScalar(-Math.min(lim, this.blade.drag) * Math.min(1, this.body.speed / 0.4)), at);
    }
    this.body.step(dt, this.surface, (u, v) => this.drive(u, v));
    for (let u = 0; u < this.travel.length; u++) this.travel[u] += this.body.unitV[u] * dt;
    this.bump *= Math.exp(-6 * dt);
  }

  /** Snow work, done in short steps of distance so it does not depend on the frame rate. */
  work(marks: Marks, temp: number): void {
    const p = this.body.p;
    this.body.axes();
    const ds = this.fv.copy(p).sub(this.lastP).dot(this.body.forward);
    if (Math.abs(ds) < 0.12) { if (this.tiller) this.tiller.chime = false; return; }
    this.lastP.copy(p);
    if (Math.abs(ds) > 3) return; // teleported
    this.blade.work(this.snow, this.body, marks, ds, temp);
    this.tracks(marks, ds);
    this.tiller?.work(this.snow, this.body, marks, ds, this.body.speed, temp);
  }

  /** Push out of posts and walls, losing speed into them. Returns the bump speed. */
  collide(posts: Post[], walls: Wall[]): number {
    let hit = 0;
    if (!posts.length && !walls.length) return 0;
    this.shape();
    for (const bar of this.bars) {
      const bx = bar.x1 - bar.x0, bz = bar.z1 - bar.z0, l2 = bx * bx + bz * bz;
      for (const o of posts) {
        const A = this.body.at(bar.x0, 0.6, bar.z0, this.a), B = this.body.at(bar.x1, 0.6, bar.z1, this.b);
        const ex = B.x - A.x, ez = B.z - A.z, t = Math.min(1, Math.max(0, ((o.x - A.x) * ex + (o.z - A.z) * ez) / (ex * ex + ez * ez || 1)));
        const px = A.x + ex * t, pz = A.z + ez * t, dx = px - o.x, dz = pz - o.z, d = Math.hypot(dx, dz), min = bar.r + o.r;
        if (d < min && d > 1e-4) hit = Math.max(hit, this.shove(px, pz, dx / d, dz / d, min - d));
      }
      const n = Math.max(1, Math.ceil(Math.sqrt(l2) / 0.9));
      for (const w of walls) for (let i = 0; i <= n; i++) {
        const c = this.body.at(bar.x0 + (bx * i) / n, 0.6, bar.z0 + (bz * i) / n, this.a);
        const cs = Math.cos(w.rot), sn = Math.sin(w.rot), dx = c.x - w.x, dz = c.z - w.z;
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        const qx = Math.max(-w.w / 2, Math.min(w.w / 2, lx)), qz = Math.max(-w.d / 2, Math.min(w.d / 2, lz));
        let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), depth: number;
        if (d > bar.r) continue;
        if (d < 1e-4) {
          // inside: leave by the nearest side
          const sx = w.w / 2 - Math.abs(lx), sz = w.d / 2 - Math.abs(lz);
          if (sx < sz) { ex = Math.sign(lx) || 1; ez = 0; depth = sx + bar.r; } else { ex = 0; ez = Math.sign(lz) || 1; depth = sz + bar.r; }
          d = 1;
        } else depth = bar.r - d;
        ex /= d; ez /= d;
        hit = Math.max(hit, this.shove(c.x, c.z, ex * cs + ez * sn, -ex * sn + ez * cs, depth));
      }
    }
    this.bump = Math.max(this.bump, hit);
    return hit;
  }
  /** Something solid touches at (x, z) and pushes along n. */
  private shove(x: number, z: number, nx: number, nz: number, depth: number): number {
    const b = this.body, rx = x - b.p.x, rz = z - b.p.z;
    b.p.x += nx * depth; b.p.z += nz * depth;
    const vn = (b.v.x + b.w.y * rz) * nx + (b.v.z - b.w.y * rx) * nz;
    if (vn >= 0) return 0;
    const rn = rz * nx - rx * nz;
    const j = (-vn * 1.05) / (1 / b.spec.mass + (rn * rn) / b.spec.inertia[1]);
    b.v.x += (nx * j) / b.spec.mass; b.v.z += (nz * j) / b.spec.mass;
    b.w.y += (rn * j) / b.spec.inertia[1];
    for (let u = 0; u < b.unitV.length; u++) b.unitV[u] *= 0.6;
    return -vn;
  }
  /** The bar along a blade, wherever it is swung to. */
  protected bladeBar(o: Bar): void {
    const s = this.blade.spec, c = Math.cos(this.blade.yaw), n = Math.sin(this.blade.yaw), h = s.half - o.r * 0.5;
    o.x0 = -h * c; o.z0 = s.z + h * n; o.x1 = h * c; o.z1 = s.z - h * n;
  }

  private readonly boxes: Wall[] = [];
  /** This machine as boxes other machines can bump into: hull, blade and tiller. */
  solids(): readonly Wall[] {
    this.shape();
    const h = this.body.heading;
    this.bars.forEach((o, i) => {
      const w = (this.boxes[i] ??= { x: 0, z: 0, w: 0, d: 0, rot: 0 }), c = this.body.at((o.x0 + o.x1) / 2, 0.6, (o.z0 + o.z1) / 2, this.a);
      w.x = c.x; w.z = c.z;
      w.w = Math.hypot(o.x1 - o.x0, o.z1 - o.z0) + o.r * 2; w.d = o.r * 2;
      w.rot = h - Math.atan2(o.z1 - o.z0, o.x1 - o.x0);
    });
    return this.boxes;
  }

  /** Put the machine back on safe, open snow nearby. */
  reset(): void {
    const s = safeSpot(this.body.p.x, this.body.p.z);
    this.blade.idle();
    this.blade.goal = this.blade.set = this.blade.spec.up;
    if (this.tiller) { this.tiller.on = false; this.tiller.drop = 0; }
    this.place(s.x, s.z, s.heading);
  }

  save(): MachineState {
    const b = this.body, r = (v: number) => Math.round(v * 1e4) / 1e4;
    return {
      id: this.id, p: b.p.toArray().map(r), q: b.q.toArray().map(r), travel: Array.from(this.travel, r),
      blade: { set: r(this.blade.set), goal: r(this.blade.goal), yaw: r(this.blade.yaw), load: r(this.blade.load) },
      tiller: this.tiller?.on, lights: this.lights, fuel: r(this.fuel), view: this.view,
    };
  }

  load(s: MachineState): void {
    const b = this.body;
    b.p.fromArray(s.p); b.q.fromArray(s.q as [number, number, number, number]).normalize();
    b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.unitV.fill(0);
    s.travel.forEach((t, i) => { if (i < this.travel.length) this.travel[i] = t; });
    Object.assign(this.blade, s.blade);
    if (this.tiller) { this.tiller.on = !!s.tiller; this.tiller.drop = s.tiller ? 1 : 0; }
    this.lights = s.lights; this.fuel = s.fuel; this.view = s.view; this.hand = true;
    this.lastP.copy(b.p);
  }
}

/** Nearest open place to stand a machine: a run's middle, or the base. */
export function safeSpot(x: number, z: number): { x: number; z: number; heading: number } {
  if (z > 190) return { x: x < -5 ? -34 : 33, z: 200, heading: Math.PI };
  const near: Near = { d: 0, s: 0, side: 0, i: 0 };
  let best = Infinity, out = { x: 33, z: 200, heading: Math.PI };
  for (const r of RUNS) {
    if (r.overgrown) continue;
    const p = PATHS[r.id];
    nearest(p, x, z, near);
    if (near.d < best) {
      best = near.d;
      const i = Math.min(p.n - 2, Math.max(1, near.i));
      out = { x: p.x[i], z: p.z[i], heading: Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) };
    }
  }
  return out;
}

const box = (m: number, w: number, h: number, l: number): [number, number, number] => [(m * (h * h + l * l)) / 12, (m * (w * w + l * l)) / 12, (m * (w * w + h * h)) / 12];

/** How far the springs sit down under the machine's own weight. Contacts start this much lower, so at rest the tracks and tyres touch the snow instead of sinking into it. */
const SQUASH_CAT = 0.045;
export const SQUASH_TRUCK = 0.10;

/** The old snowcat: heavy, loud, 20 km/h, steers with its tracks. Unit 0 is the left track (+x). */
export class Snowcat extends Machine {
  readonly id = 'cat' as const;
  readonly name = 'Old snowcat';
  override readonly bars: Bar[] = [
    { x0: -1.05, z0: 1.55, x1: 1.05, z1: 1.55, r: 0.95 }, { x0: -1.05, z0: 0, x1: 1.05, z1: 0, r: 0.95 }, { x0: -1.05, z0: -1.55, x1: 1.05, z1: -1.55, r: 0.95 },
    { x0: 0, z0: 0, x1: 0, z1: 0, r: 0.3 }, { x0: -3.95, z0: -3.75, x1: 3.95, z1: -3.75, r: 0.4 }];
  protected shape(): void { this.bladeBar(this.bars[3]); }
  static readonly TOP = 5.56;
  private cmd = 0;
  private turn = 0;
  private readonly tl = new Trail(0.7); private readonly tr = new Trail(0.7);

  constructor(snow: SnowGrid) {
    const c: BodySpec['contacts'] = [];
    for (const u of [0, 1]) {
      const x = u ? -1.36 : 1.36;
      for (const z of [-1.42, -0.72, -0.02, 0.68, 1.36]) c.push({ x, y: -SQUASH_CAT, z, unit: u, belt: 0.35 });
      c.push({ x, y: 0.31, z: 2.1, unit: u }, { x, y: 0.33, z: -2.15, unit: u });
    }
    super(snow, {
      mass: 6800, com: [0, 0.82, -0.05], inertia: box(6800, 2.6, 1.9, 4.8), contacts: c, squash: SQUASH_CAT, damping: 0.5,
      units: 2, unitMass: 1300, gripLong: 0.68, gripSide: 0.36, sinkDrag: 0.45, roll: 0.045,
    }, 0.34, 470,
    new Blade({ half: 2.78, z: 3.16, height: 1.12, lo: -0.32, hi: 0.95, down: 0.085, up: 0.72, yaw: 0.42, scrape: false }),
    new Tiller(4.08, -3.6, 4.7));
  }

  protected control(dt: number): void {
    const c = this.controls;
    const v = this.body.speed, speed = Math.abs(v);
    // the brake stops it first, and only then backs up; the throttle does the same the other way
    const rolling = c.brake > 0.05 && v > 0.35 ? 1 : c.throttle > 0.05 && v < -0.35 ? -1 : 0;
    const want = this.hand || rolling ? 0 : c.throttle * Snowcat.TOP - c.brake * 3.4;
    const rate = (Math.abs(want) > Math.abs(this.cmd) ? 3.2 : rolling ? 7 * Math.max(0.35, c.brake, c.throttle) : 3.6) * dt;
    this.cmd += Math.max(-rate, Math.min(rate, want - this.cmd));
    // backing up, the stick swings the tail the way you push it, the same as the truck
    const back = v < -0.3 || (this.cmd < -0.3 && v < 0.3) ? -1 : 1;
    const turn = this.hand ? 0 : c.steer * back * (0.84 - 0.24 * Math.min(1, speed / Snowcat.TOP));
    this.turn += (turn - this.turn) * Math.min(1, dt * 9);
    // tracks scrub sideways and eat most of a turn, so the machine is swung to the rate that was asked for.
    // With the stick let go it holds its line
    const b = this.body, spin = b.w.dot(b.up), T = Math.max(-90000, Math.min(90000, (-this.turn - spin) * 170000)) * b.grounded * Math.min(1, speed + Math.abs(this.turn) * 4);
    if (!this.hand) b.torque.addScaledVector(b.up, T);
    const still = this.cmd === 0 && Math.abs(this.turn) < 0.02;
    for (let u = 0; u < 2; u++) this.body.locked[u] = still && Math.abs(this.body.unitV[u]) < 0.35 ? 1 : 0;
    const push = Math.abs(this.body.unitF[0]) + Math.abs(this.body.unitF[1]);
    const strain = Math.min(1, push / 30000 + (this.tiller!.on ? this.tiller!.effort * 0.35 : 0));
    this.strain += (strain - this.strain) * Math.min(1, dt * 5);
    const work = Math.max(Math.abs(c.throttle), Math.abs(c.brake), Math.abs(this.turn) * 0.7, this.tiller!.on ? 0.75 : 0);
    const rpm = 0.2 + 0.68 * work - 0.16 * this.strain * work + 0.04 * (speed / Snowcat.TOP);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 3);
    this.fuel = Math.max(0.05, this.fuel - dt * (0.4 + this.strain) * 3e-5);
  }

  protected drive(unit: number, v: number): number {
    const want = this.cmd + (unit ? -this.turn : this.turn) * 1.36;
    // the tiller takes its share of the engine
    const power = 68000 * (1 - (this.tiller!.on ? 0.2 * this.tiller!.effort : 0));
    // the inner track feeds power to the outer one, so turning does not stall the machine
    const cap = Math.min(27000, (power * (1 + Math.abs(this.turn) * 2)) / Math.max(0.8, Math.abs(v)));
    return Math.max(-cap, Math.min(cap, (want - v) * 60000));
  }

  protected tracks(marks: Marks, ds: number): void {
    const b = this.body, hidden = this.tiller!.drop > 0.95 && ds > 0;
    for (const u of [0, 1]) {
      const x = u ? -1.36 : 1.36, t = u ? this.tr : this.tl;
      if (b.load[u * 7] <= 0) { t.lift(); continue; }
      const slip = Math.min(1, Math.abs(b.slip[u * 7 + 2]) / 1.5);
      for (let z = -1.95; z <= 1.95; z += 0.2) for (let dx = -0.58; dx <= 0.6; dx += 0.193) {
        const p = b.at(x + dx, Math.abs(z) > 1.6 ? 0.12 : 0, z, this.a);
        this.surface.press(p.x, p.z, p.y);
      }
      for (const z of [-1.4, 0, 1.4]) for (const dx of [-0.4, 0.4]) {
        const p = b.at(x + dx, 0, z, this.a), k = this.snow.index(p.x, p.z);
        this.snow.wear(k, (0.012 + 0.10 * slip) * Math.min(1, Math.abs(ds) * 2) * (hidden ? 0.3 : 1));
      }
      if (hidden) { t.lift(); continue; }
      const l = b.at(x + 0.62, 0, -1.7, this.a), r = b.at(x - 0.62, 0, -1.7, this.b);
      const soft = Math.min(1, 0.45 + this.surface.sink(l.x, l.z) * 6);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.CatTrack, soft, ds);
    }
  }
}

/** The old 4x4 with a plow: quicker, lighter, happy on the lot and road, nervous on hills. Units: FL, FR, RL, RR. */
export class Truck extends Machine {
  readonly id = 'truck' as const;
  readonly name = 'Old plow truck';
  override readonly bars: Bar[] = [
    { x0: 0, z0: 1.7, x1: 0, z1: -1.7, r: 1.0 }, { x0: -0.72, z0: 2.1, x1: 0.72, z1: 2.1, r: 0.3 }, { x0: -0.72, z0: -2.55, x1: 0.72, z1: -2.55, r: 0.3 },
    { x0: 0, z0: 0, x1: 0, z1: 0, r: 0.25 }];
  protected shape(): void { this.bladeBar(this.bars[3]); }
  static readonly TOP = 23;
  wheelAngle = 0;
  gear = 1;
  private readonly tl = new Trail(0.6); private readonly tr = new Trail(0.6);

  constructor(snow: SnowGrid) {
    super(snow, {
      mass: 2700, com: [0, 0.72, 0.15], inertia: box(2700, 1.9, 1.5, 4.9),
      contacts: [
        { x: 0.8, y: -SQUASH_TRUCK, z: 1.62, unit: 0, steer: true, mu: 0.96, wheel: 0.405 }, { x: -0.8, y: -SQUASH_TRUCK, z: 1.62, unit: 1, steer: true, mu: 0.96, wheel: 0.405 },
        { x: 0.8, y: -SQUASH_TRUCK, z: -1.72, unit: 2, wheel: 0.405 }, { x: -0.8, y: -SQUASH_TRUCK, z: -1.72, unit: 3, wheel: 0.405 },
        { x: 0.7, y: 0.5, z: 2.4, unit: -1, mu: 0.4 }, { x: -0.7, y: 0.5, z: 2.4, unit: -1, mu: 0.4 }, { x: 0.7, y: 0.5, z: -2.6, unit: -1, mu: 0.4 }, { x: -0.7, y: 0.5, z: -2.6, unit: -1, mu: 0.4 },
      ],
      squash: SQUASH_TRUCK, damping: 0.42, units: 4, unitMass: 170, gripLong: 0.46, gripSide: 0.52, sinkDrag: 0.75, roll: 0.022,
    }, 0.62, 480,
    new Blade({ half: 1.18, z: 3.0, height: 0.78, lo: -0.5, hi: 0.4, down: -0.5, up: 0.3, yaw: 0.5, scrape: true }));
  }

  protected control(dt: number): void {
    const c = this.controls, v = this.body.speed;
    // full stick asks for about as much turn as the tyres can hold at this speed
    const max = Math.min(0.62, 1.2 * Math.atan((0.5 * 9.81 * 3.34) / Math.max(1, v * v)));
    const want = -c.steer * max, r = dt * 2.2;
    this.wheelAngle += Math.max(-r, Math.min(r, want - this.wheelAngle));
    this.body.steer = this.wheelAngle;
    const stop = this.hand || (c.throttle === 0 && c.brake === 0);
    for (let u = 0; u < 4; u++) this.body.locked[u] = (this.hand && u >= 2) || (stop && Math.abs(v) < 0.25 && Math.abs(this.body.unitV[u]) < 0.3) ? 1 : 0;
    const av = Math.abs(v), tops = [0, 5, 9.5, 15, 23];
    if (this.gear < 4 && av > tops[this.gear] * 0.93) this.gear++;
    else if (this.gear > 1 && av < tops[this.gear - 1] * 0.72) this.gear--;
    const wheel = (Math.abs(this.body.unitV[2]) + Math.abs(this.body.unitV[3])) / 2;
    const gas = Math.max(c.throttle, v < 0.6 ? c.brake : 0);
    const rpm = Math.min(1, Math.max(0.18 + gas * 0.14, wheel / tops[this.gear]));
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 6);
    this.strain += (Math.min(1, gas * 0.7 + this.blade.drag / 9000) - this.strain) * Math.min(1, dt * 6);
    this.fuel = Math.max(0.05, this.fuel - dt * (0.2 + this.strain) * 2e-5);
  }

  protected drive(unit: number, v: number): number {
    const c = this.controls, sp = this.body.speed;
    if (this.hand) return clampF(-v * 9000, unit >= 2 ? 7000 : 2500);
    const fwd = c.throttle, back = c.brake;
    const F = Math.min(4300, 42000 / Math.max(1, Math.abs(v)));
    let f = 0;
    if (fwd > 0) f += sp < -0.6 ? clampF(-v * 6000, 4200 * fwd) : F * fwd * Math.max(0, 1 - (v / Truck.TOP) ** 2);
    if (back > 0) f += sp > 0.6 ? clampF(-v * 6000, 4800 * back) : -F * 0.8 * back * Math.max(0, 1 - Math.abs(v) / 7.5);
    if (fwd === 0 && back === 0) f -= clampF(v * 90, 350) + (Math.abs(sp) < 0.4 ? clampF(v * 3000, 1500) : 0);
    return f;
  }

  protected tracks(marks: Marks, ds: number): void {
    const b = this.body;
    for (let w = 0; w < 4; w++) if (b.load[w] > 0) {
      const c = b.spec.contacts[w], up = b.pen[w] - SQUASH_TRUCK;
      for (let z = -0.24; z <= 0.25; z += 0.12) for (const dx of [-0.1, 0.1]) {
        const p = b.at(c.x + dx, up + 0.405 - Math.sqrt(0.405 ** 2 - z * z), c.z + z, this.a);
        this.surface.press(p.x, p.z, p.y);
      }
    }
    for (const u of [0, 1]) {
      const x = u ? -0.8 : 0.8, t = u ? this.tr : this.tl;
      if (b.load[2 + u] <= 0) { t.lift(); continue; }
      const p = b.at(x, 0, -1.72, this.a), k = this.snow.index(p.x, p.z);
      const spin = Math.min(1, Math.abs(b.slip[2 + u]) / 3);
      this.snow.wear(k, (0.02 + 0.12 * spin) * Math.min(1, Math.abs(ds) * 2));
      if (this.snow.depthAt(p.x, p.z) < 0.03) { t.lift(); continue; }
      const soft = Math.min(1, 0.35 + this.surface.sink(p.x, p.z) * 6);
      const l = b.at(x + 0.13, 0, -1.72, this.a), r = b.at(x - 0.13, 0, -1.72, this.b);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.Wheel, soft, ds);
    }
  }
}
const clampF = (f: number, m: number) => Math.max(-m, Math.min(m, f));

/** Share of the parking lot scraped down to asphalt, 0 to 100. */
export function lotCleared(snow: SnowGrid): number {
  let n = 0, c = 0;
  const { zone } = snow.terrain;
  const j0 = Math.floor((225 + HALF) / CELL), j1 = Math.ceil((280 + HALF) / CELL), i0 = Math.floor((55 + HALF) / CELL), i1 = Math.ceil((140 + HALF) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i;
    if (zone[k] !== 4) continue;
    n++;
    if (snow.depth[k] < 0.06) c++;
  }
  return (c / Math.max(1, n)) * 100;
}
void GARAGE; void LIFT;
