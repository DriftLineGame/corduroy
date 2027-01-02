import { Quaternion, Vector3 } from 'three';
import { CELL, GARAGE, HALF, LIFT, N, PATHS, RUNS, nearest, type Near } from '../world/layout';
import type { SnowGrid } from '../world/snow';
import { BARE, FineSnow, WORKED } from '../world/finesnow';
import { Ground } from '../world/terrain';
import { Stroke } from '../render/strokes';
import { Body, type BodySpec, type Surface } from './body';
import type { Post, Wall } from '../world/solids';
import { Blade, Tiller, Trail, type Marks } from './tools';
import { BLOWERS, Blower } from './blower';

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
    const g = this.soak(x, z) + s;
    if (g <= 0) return 0;
    // never further than the snow can be pressed, so the machine stands in the rut that is drawn
    const d = this.snow.sample(this.snow.depth, x, z), now = d + this.snow.fine.height(x, z);
    return Math.max(0, Math.min(g, now - Math.max(0.012, (d * this.snow.sample(this.snow.density, x, z)) / PACKED)));
  }
  height(x: number, z: number): number {
    return this.snow.height(x, z) - this.give(x, z);
  }
  /** Squash the snow under a track or tyre, so the rut you see is the one it stands in. top is as high as the snow may stay. */
  press(x: number, z: number, top: number, lumps = false): void {
    const f = this.snow.fine, i = FineSnow.cell(x), j = FineSnow.cell(z), s = f.s(i, j);
    if (s === BARE) return;
    const px = FineSnow.pos(i), pz = FineSnow.pos(j), h = f.h(i, j);
    const surface = this.snow.sample(this.snow.surface, px, pz) + h, depth = this.snow.sample(this.snow.depth, px, pz) + h;
    let by = lumps ? 0 : this.give(px, pz);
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
  dig(x: number, z: number): number {
    const s = this.snow, d = s.depthAt(x, z);
    return Math.min(1, Math.max(0, (d - 0.03) / 0.12)) * (1 - 0.9 * (s.ice[s.index(x, z)] / 255));
  }
  grip(x: number, z: number): number {
    const s = this.snow, k = s.index(x, z), d = s.depthAt(x, z);
    if (d < 0.03) return s.terrain.ground[k] === Ground.Asphalt ? 1.7 : 1.4;
    const firm = s.fine.state(x, z) < -0.02 ? 1 : Math.min(1, Math.max(0, (s.density[k] - 120) / 230));
    return (0.78 + 0.22 * firm) * (1 - 0.72 * (s.ice[k] / 255)) + (s.quality[k] / 255) * 0.04;
  }
}

const NOTHING: Marks = { add() {} };
/** A rounded bar: two ends in model space and a thickness. */
export interface Bar { x0: number; z0: number; x1: number; z1: number; r: number; /** Forks: they slide into a pallet, and only into that. */ fork?: boolean }

/** Each machine's own id. The two old ones are 'cat' and 'truck'; bought and rented ones get a number as well. */
export type MachineId = string;
export type Kind = 'cat' | 'truck' | 'sled' | 'mulcher' | 'blower' | 'quad' | 'forklift';
export interface MachineState {
  id: MachineId; p: number[]; q: number[]; travel: number[];
  blade: { set: number; goal: number; yaw: number; load: number };
  tiller?: boolean; lights: boolean; fuel: number; view: number;
  /** Where a snow blower's chute points. */
  chute?: number;
  /** How far it throws, and how high the forks of a forklift are. */
  reach?: number; forks?: number;
}

export abstract class Machine {
  abstract readonly id: MachineId;
  abstract readonly name: string;
  abstract readonly kind: Kind;
  /** Which entry of the catalogue this is. */
  model = '';
  /** Size against the old machine it is based on. */
  size = 1;
  /** Broken down or out of fuel: it can only crawl. */
  limp = false;
  /** Holds a straight line by itself when the stick is let go. */
  steady = true;
  readonly body: Body;
  readonly surface: SnowSurface;
  readonly blade: Blade;
  readonly tiller?: Tiller;
  readonly blower?: Blower;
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

  /** Throttle after breakdowns and an empty tank. */
  protected get gas(): number { return this.controls.throttle * (this.limp ? 0.3 : 1); }
  protected abstract drive(unit: number, v: number): number;
  protected abstract control(dt: number): void;
  protected abstract tracks(marks: Marks, ds: number): void;
  /** The underside flattens whatever stands up between the wheels or tracks: x to either side, z from back to front, y high. */
  protected belly(x: number, back: number, front: number, y: number): void {
    for (let z = back; z <= front; z += 0.24) for (let u = -x; u <= x + 0.01; u += 0.24) { const p = this.body.at(u, y, z, this.a); if (this.snow.height(p.x, p.z) > p.y) this.surface.press(p.x, p.z, p.y, true); }
  }

  /** Four plain wheels: the snow under each is pressed to the shape of the tyre, and the back pair leaves the tread. */
  protected roll4(marks: Marks, ds: number, half: number, front: number, back: number, R: number, squash: number, wide: number, tl: Trail, tr: Trail): void {
    const b = this.body;
    for (let w = 0; w < 4; w++) if (b.load[w] > 0) {
      const c = b.spec.contacts[w], up = b.pen[w] - squash;
      for (let z = -0.2; z <= 0.21; z += 0.1) for (let dx = -wide * 0.8; dx <= wide; dx += wide * 0.8) { const p = b.at(c.x + dx, up + R - Math.sqrt(R * R - z * z), (w < 2 ? front : back) + z, this.a); this.surface.press(p.x, p.z, p.y); }
    }
    for (const u of [0, 1]) {
      const x = u ? -half : half, t = u ? tr : tl;
      if (b.load[2 + u] <= 0) { t.lift(); continue; }
      const p = b.at(x, 0, back, this.a), spin = Math.min(1, Math.abs(b.slip[2 + u]) / 3);
      this.snow.wear(this.snow.index(p.x, p.z), (0.015 + 0.08 * spin) * Math.min(1, Math.abs(ds) * 2));
      if (this.snow.depthAt(p.x, p.z) < 0.03) { t.lift(); continue; }
      const soft = Math.min(1, 0.35 + this.surface.sink(p.x, p.z) * 6), l = b.at(x + wide, 0, back, this.a), r = b.at(x - wide, 0, back, this.b);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.Wheel, soft, ds);
    }
  }

  /** Forget what the driver was asking for. */
  protected rest(): void {}

  place(x: number, z: number, heading: number): void {
    this.rest(); this.blade.idle();
    this.body.place(x, z, heading, this.surface);
    this.lastP.copy(this.body.p);
    this.acc = 0;
  }

  private loaded = false; private bed = NaN; private bedX = 0; private bedZ = 0;
  /** True if the snow under a parked machine has risen or melted since it stopped. It is moved with the snow, and has to settle again. */
  lifted(): boolean {
    const p = this.body.p, h = this.surface.snow.height(p.x, p.z), here = Math.hypot(p.x - this.bedX, p.z - this.bedZ) < 0.3, up = h - this.bed;
    if (here && Math.abs(up) < 0.02) return false;
    this.bed = h; this.bedX = p.x; this.bedZ = p.z;
    // saved by an older version with new snow up to its doors: lift it out, once
    if (this.loaded) {
      this.loaded = false; let in0 = 0, n = 0;
      for (const c of this.body.spec.contacts) if (c.unit >= 0) { const q = this.body.at(c.x, c.y, c.z, this.a); in0 += this.surface.snow.height(q.x, q.z) - q.y; n++; }
      if (in0 / n > 0.12) { p.y += in0 / n; this.lastP.y = p.y; return true; }
    }
    // just stopped: this is the snow it stands on
    if (!here || Number.isNaN(up)) return false;
    p.y += up; this.lastP.y += up;
    this.tracks(NOTHING, 0); // new snow is pressed down under it
    return true;
  }

  /** Put down gently: let it sink onto its suspension, so nothing hovers or drops when it is first seen. */
  settle(): void {
    const { x, z } = this.body.p, was = this.hand;
    this.rest(); this.hand = true; this.controls.throttle = this.controls.brake = this.controls.steer = 0;
    for (let i = 0; i < 150; i++) this.step(1 / 120);
    // the parking brake holds, so any slide here is only settling
    this.body.p.y += this.snow.height(x, z) - this.snow.height(this.body.p.x, this.body.p.z);
    this.body.p.x = x; this.body.p.z = z; this.hand = was; this.body.v.set(0, 0, 0); this.body.w.set(0, 0, 0);
    this.lastP.copy(this.body.p); this.acc = 0;
    this.tracks(NOTHING, 0); // the snow it stands on gives way under it
  }

  get speed(): number { return this.body.speed; }

  /** One physics step. */
  step(dt: number): void {
    this.bed = NaN;
    this.control(dt);
    this.blade.move(dt, this.blower ? 0 : this.controls.lift, this.controls.angle, this.body, this.snow);
    this.tiller?.move(dt, this.body, this.snow);
    this.blower?.move(dt, this.controls.angle, this.controls.lift);
    if (this.blade.drag > 0 && this.body.speed > 0.05) {
      const at = this.body.at(0, 0.35, this.blade.spec.z, this.a);
      this.body.axes();
      const lim = this.body.spec.mass * 5;
      this.body.push(this.fv.copy(this.body.forward).multiplyScalar(-Math.min(lim, this.blade.drag) * Math.min(1, this.body.speed / 0.4)), at);
    }
    this.body.step(dt, this.surface, (u, v) => this.drive(u, v));
    for (let u = 0; u < this.travel.length; u++) this.travel[u] += this.body.unitV[u] * dt;
    this.bump *= Math.exp(-6 * dt);
    this.rescue();
  }

  private readonly goodP = new Vector3(); private readonly goodQ = new Quaternion(); private good = false;
  /** How many times the net below has caught it. For tests and the crash notes. */
  rescued = 0; caught = '';
  /** A net under everything: whatever goes wrong, a machine is never left inside the ground or thrown off the map. */
  private rescue(): void {
    const b = this.body, p = b.p;
    if (!Number.isFinite(p.x + p.y + p.z + b.q.w + b.v.x + b.v.y + b.v.z + b.w.x) || Math.abs(p.x) > HALF - 4 || Math.abs(p.z) > HALF - 4) {
      this.rescued++;
      if (this.good) b.pose(b.at(0, 0, 0, this.a).copy(this.goodP), this.goodQ); else this.place(33, 200, Math.PI);
      this.lastP.copy(p);
      return;
    }
    const o = b.at(0, 0, 0, this.a);
    let deep = this.snow.height(o.x, o.z) - o.y;
    if (deep > 0.5) { // a ridge between the wheels is not the same as being under the snow
      let sum = 0, n = 0;
      for (const c of b.spec.contacts) if (c.unit >= 0) { const q = b.at(c.x, c.y, c.z, this.b); sum += this.snow.height(q.x, q.z) - q.y; n++; }
      deep = sum / n;
    }
    if (b.up.y > 0.5 && deep > 0.75) { this.rescued++; this.caught = `${deep.toFixed(2)} m in at ${o.x.toFixed(0)}, ${o.z.toFixed(0)}, speed ${b.v.length().toFixed(1)}, lean ${b.up.y.toFixed(2)}`; p.y += deep; if (b.v.y < 0) b.v.y = 0; this.lastP.y += deep; }
    else if (b.up.y > 0.7 && deep > -0.5) { this.goodP.copy(o); this.goodQ.copy(b.q); this.good = true; }
  }

  /** Half the width of a track or tyre, metres, for the snow it shoves aside when it slides. */
  protected tread = 0.14;
  private heaped = 0;
  /** Sliding sideways, each track or tyre shoves the snow it slides into up against its side. That ridge is what stops it. */
  private plough(): void {
    const b = this.body, r = b.ridge, d = r - this.heaped;
    if (Math.abs(r) < 0.05 || d * r <= 0) { this.heaped = Math.abs(r) < 0.05 ? 0 : r; return; }
    if (Math.abs(d) < 0.03) return;
    this.heaped = r;
    const way = Math.sign(r), F = this.snow.fine, S = this.snow, cells = this.edgeCells;
    cells.clear();
    for (let n = 0; n < b.spec.contacts.length; n++) {
      const c = b.spec.contacts[n];
      if (c.unit < 0 || c.y > 0.1 || b.load[n] <= 0) continue;
      for (let z = -0.3; z <= 0.31; z += 0.15) {
        const a = b.at(c.x + way * (this.tread - 0.06), 0, c.z + z, this.a), i = FineSnow.cell(a.x), j = FineSnow.cell(a.z), k = j * 65536 + i;
        if (cells.has(k)) continue;
        cells.add(k);
        const o = b.at(c.x + way * (this.tread + 0.24), 0, c.z + z, this.b), x = FineSnow.cell(o.x), y = FineSnow.cell(o.z);
        if (x === i && y === j) continue;
        // a thin bed is left alone: a turn must never wear a run through
        const have = S.sample(S.depth, a.x, a.z) + F.h(i, j), m = Math.min(Math.abs(d) * 0.6, have - 0.3, 0.07);
        if (m <= 0.003 || F.s(i, j) === BARE || F.s(x, y) > 0.4) continue;
        const loose = F.s(i, j) > 0, kg = m * (loose ? WORKED : S.sample(S.density, a.x, a.z)), up = kg / WORKED;
        F.set(i, j, F.h(i, j) - m, loose ? Math.max(0, F.s(i, j) - m) || -0.05 : F.s(i, j)); F.carry(i, j, -kg);
        F.set(x, y, F.h(x, y) + up, Math.max(0, F.s(x, y)) + up); F.carry(x, y, kg);
      }
    }
  }
  private readonly edgeCells = new Set<number>();

  /** Snow work, done in short steps of distance so it does not depend on the frame rate. */
  work(marks: Marks, temp: number): void {
    const p = this.body.p, bare = this.kind === 'sled' || this.kind === 'mulcher' || this.kind === 'forklift' || !!this.blower;
    this.body.axes();
    // a snowmobile is meant to carve and drift
    if (this.kind !== 'sled') this.plough();
    const ds = this.fv.copy(p).sub(this.lastP).dot(this.body.forward);
    if (Math.abs(ds) < 0.12) { if (this.tiller) this.tiller.chime = false; return; }
    this.lastP.copy(p);
    if (Math.abs(ds) > 3) return; // teleported
    if (!bare) this.blade.work(this.snow, this.body, marks, ds, temp);
    this.blower?.work(this.snow, this.body, this.blade, ds, this.body.speed);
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
      for (const w of walls) if (!(bar.fork && w.pallet)) for (let i = 0; i <= n; i++) {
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
    const s = this.blade.spec, c = Math.cos(this.blade.yaw), n = Math.sin(this.blade.yaw), h = s.half - o.r;
    const z = this.blade.ahead; o.x0 = -h * c; o.z0 = z + h * n; o.x1 = h * c; o.z1 = z - h * n;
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

  /** Put the machine down on open snow with its tools up: at a given place, or the middle of the nearest run. */
  reset(at?: { x: number; z: number }): void {
    const h = this.body.heading, s = at ? { ...at, heading: Number.isFinite(h) ? h : 0 } : safeSpot(this.body.p.x, this.body.p.z);
    this.blade.idle();
    this.blade.goal = this.blade.set = this.blade.spec.up;
    if (this.tiller) { this.tiller.on = false; this.tiller.drop = 0; }
    this.place(s.x, s.z, s.heading); this.settle();
  }

  save(): MachineState {
    const b = this.body, r = (v: number) => Math.round(v * 1e4) / 1e4;
    return {
      id: this.id, p: b.p.toArray().map(r), q: b.q.toArray().map(r), travel: Array.from(this.travel, r),
      blade: { set: r(this.blade.set), goal: r(this.blade.goal), yaw: r(this.blade.yaw), load: r(this.blade.load) },
      tiller: this.tiller?.on, lights: this.lights, fuel: r(this.fuel), view: this.view, ...(this.blower ? { chute: r(this.blower.chute), reach: r(this.blower.reach) } : {}),
    };
  }

  load(s: MachineState): void {
    const b = this.body;
    b.p.fromArray(s.p); b.q.fromArray(s.q as [number, number, number, number]).normalize();
    b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.unitV.fill(0);
    s.travel.forEach((t, i) => { if (i < this.travel.length) this.travel[i] = t; });
    Object.assign(this.blade, s.blade);
    if (this.tiller) { this.tiller.on = !!s.tiller; this.tiller.drop = s.tiller ? 1 : 0; }
    if (this.blower && Number.isFinite(s.chute)) this.blower.chute = s.chute!;
    if (this.blower && Number.isFinite(s.reach)) this.blower.reach = Math.max(0, Math.min(1, s.reach!));
    this.lights = s.lights; this.fuel = s.fuel; this.view = s.view; this.hand = true;
    this.lastP.copy(b.p); this.loaded = true; this.bed = NaN;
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

/** Corners of the body, doors and roof, mirrored, so a machine that leans rests on them instead of sinking in. */
const hull = (g: number, pts: [number, number, number][]): BodySpec['contacts'] => pts.flatMap(([x, y, z]) => [x, -x].map((q) => ({ x: q * g, y: y * g, z: z * g, unit: -1, mu: 0.35, top: true })));

/** How far the springs sit down under the machine's own weight. Contacts start this much lower, so at rest the tracks and tyres touch the snow instead of sinking into it. */
export const SQUASH_CAT = 0.045;
export const SQUASH_TRUCK = 0.10;

interface CatMake { name: string; kind: Kind; size: number; mass: number; top: number; power: number; force: number; long: number; side: number; blade: number; tiller: number; best: number }
/** Tracked machines. Widths are half widths in metres; long and side are how hard the tracks hold. */
export const CATS: Record<string, CatMake> = {
  cat: { name: 'Old snowcat', kind: 'cat', size: 1, mass: 6800, top: 5.56, power: 68000, force: 27000, long: 0.68, side: 0.36, blade: 2.78, tiller: 4.08, best: 4.7 },
  cat2: { name: 'Mid-size snowcat', kind: 'cat', size: 1.08, mass: 8600, top: 6.4, power: 115000, force: 40000, long: 0.80, side: 0.42, blade: 3.15, tiller: 5.0, best: 5.6 },
  cat3: { name: 'Winch snowcat', kind: 'cat', size: 1.16, mass: 11500, top: 7.3, power: 210000, force: 70000, long: 1.05, side: 0.52, blade: 3.6, tiller: 6.0, best: 6.6 },
  mulcher: { name: 'Forestry mulcher', kind: 'mulcher', size: 1.04, mass: 9800, top: 3.4, power: 120000, force: 56000, long: 0.95, side: 0.48, blade: 1.75, tiller: 0, best: 0 },
};

/** Snowcats and the mulcher: heavy, and steered with their tracks. Unit 0 is the left track (+x). */
export class Snowcat extends Machine {
  readonly id: MachineId;
  readonly name: string;
  readonly kind: Kind;
  private readonly make: CatMake;
  /** The mulcher's drum: turning or not, and how fast it is going, 0 to 1. */
  drum = false; spin = 0;
  override readonly bars: Bar[] = [
    { x0: 0, z0: 0, x1: 0, z1: 0, r: 0.3 }, { x0: -1, z0: -3.58, x1: 1, z1: -3.58, r: 0.52 }, // blade, tiller
    ...[1.85, 0.62, -0.62, -1.85].map((z) => ({ x0: -1.36, z0: z, x1: 1.36, z1: z, r: 0.65 })),
    { x0: -0.7, z0: 2.65, x1: 0.7, z1: 2.65, r: 0.4 }, { x0: -0.5, z0: -2.75, x1: 0.5, z1: -2.75, r: 0.4 }]; // the arms that carry them
  protected shape(): void { this.bladeBar(this.bars[0]); }
  static readonly TOP = 5.56;
  private get heft(): number { return this.body.spec.mass / 6800; }
  private cmd = 0;
  private turn = 0;
  protected override rest(): void { this.cmd = this.turn = 0; this.body?.unitV.fill(0); }
  private readonly tl = new Trail(0.7); private readonly tr = new Trail(0.7);

  constructor(snow: SnowGrid, id: MachineId = 'cat', model = 'cat') {
    const M = CATS[model], g = M.size, c: BodySpec['contacts'] = [];
    for (const u of [0, 1]) {
      const x = (u ? -1.36 : 1.36) * g;
      for (const z of [-1.42, -0.72, -0.02, 0.68, 1.36]) c.push({ x, y: -SQUASH_CAT, z: z * g, unit: u, belt: 0.35 * g, broad: 0.5 * g });
      c.push({ x, y: 0.31 * g, z: 2.1 * g, unit: u }, { x, y: 0.33 * g, z: -2.15 * g, unit: u });
    }
    c.push(...hull(g, [[1.6, 1.0, 1.7], [1.6, 1.0, -1.9], [0.95, 2.5, 1.2], [0.95, 2.4, -0.2]]));
    super(snow, {
      mass: M.mass, com: [0, 0.82 * g, -0.05], inertia: box(M.mass, 2.6 * g, 1.9 * g, 4.8 * g), contacts: c, squash: SQUASH_CAT, damping: 0.5,
      units: 2, unitMass: (1300 * M.mass) / 6800, gripLong: M.long, gripSide: M.side, sinkDrag: 0.45, roll: 0.045, level: 1.9 * g,
    }, 0.34, 470,
    new Blade({ half: M.blade, z: 3.16 * g, height: 1.12 * g, lo: -0.32, hi: 0.95, down: 0.085, up: 0.72, yaw: M.kind === 'mulcher' ? 0 : 0.42, swing: M.kind === 'mulcher' ? 0 : 0.7 * g, scrape: false, tilt: M.kind === 'mulcher' ? 0 : 0.2 }),
    M.tiller ? new Tiller(M.tiller, -3.6 * g, M.best) : undefined);
    this.id = id; this.model = model; this.make = M; this.name = M.name; this.kind = M.kind; this.size = g; this.tread = 0.6 * g;
    for (const b of this.bars) { b.x0 *= g; b.x1 *= g; b.z0 *= g; b.z1 *= g; b.r *= g; }
    const back = this.bars[1], w = M.tiller - back.r;
    if (M.tiller) { back.x0 = -w; back.x1 = w; } else { this.bars[7].x0 = -0.62 * g; this.bars[7].x1 = 0.62 * g; this.bars.splice(1, 1); this.bars[0].r = 0.62 * g; }
  }

  protected control(dt: number): void {
    const c = this.controls;
    const v = this.body.speed, speed = Math.abs(v);
    // the brake stops it first, and only then backs up; the throttle does the same the other way
    const rolling = c.brake > 0.05 && v > 0.35 ? 1 : c.throttle > 0.05 && v < -0.35 ? -1 : 0;
    const want = this.hand || rolling ? 0 : this.gas * this.make.top - c.brake * (this.limp ? 1.2 : 3.4);
    const rate = (Math.abs(want) > Math.abs(this.cmd) ? 3.2 : rolling ? 7 * Math.max(0.35, c.brake, c.throttle) : 3.6) * dt;
    this.cmd += Math.max(-rate, Math.min(rate, want - this.cmd));
    // backing up, the stick swings the tail the way you push it, the same as the truck
    const back = v < -0.3 || (this.cmd < -0.3 && v < 0.3) ? -1 : 1;
    const turn = this.hand ? 0 : c.steer * back * (0.84 - 0.24 * Math.min(1, speed / this.make.top));
    this.turn += (turn - this.turn) * Math.min(1, dt * 9);
    // tracks scrub sideways and eat most of a turn, so the machine is swung to the rate that was asked for.
    // With the stick let go it holds its line
    const b = this.body, spin = b.w.dot(b.up), T = Math.max(-90000 * this.heft, Math.min(90000 * this.heft, (-this.turn - spin) * 170000 * this.heft)) * b.grounded * Math.min(1, speed + Math.abs(this.turn) * 4) * (this.steady || Math.abs(c.steer) > 0.02 ? 1 : 0.25);
    if (!this.hand) b.torque.addScaledVector(b.up, T);
    const still = this.cmd === 0 && Math.abs(this.turn) < 0.02;
    for (let u = 0; u < 2; u++) this.body.locked[u] = still && Math.abs(this.body.unitV[u]) < 0.35 ? 1 : 0;
    const push = Math.abs(this.body.unitF[0]) + Math.abs(this.body.unitF[1]);
    const strain = Math.min(1, push / (30000 * this.heft) + (this.tiller?.on ? this.tiller.effort * 0.35 : 0) + this.spin * 0.25);
    this.strain += (strain - this.strain) * Math.min(1, dt * 5);
    const work = Math.max(Math.abs(c.throttle), Math.abs(c.brake), Math.abs(this.turn) * 0.7, this.tiller?.on || this.drum ? 0.75 : 0);
    const rpm = 0.2 + 0.68 * work - 0.16 * this.strain * work + 0.04 * (speed / this.make.top);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 3);
    this.spin += ((this.drum && !this.limp ? 1 : 0) - this.spin) * Math.min(1, dt * 1.6);
    if (this.kind === 'mulcher') this.blade.goal = this.drum ? this.blade.spec.down : this.blade.spec.up;
  }

  protected drive(unit: number, v: number): number {
    const want = this.cmd + (unit ? -this.turn : this.turn) * 1.36 * this.size;
    // the tiller takes its share of the engine
    const power = this.make.power * (1 - (this.tiller?.on ? 0.2 * this.tiller.effort : 0));
    // the inner track feeds power to the outer one, so turning does not stall the machine
    const cap = Math.min(this.make.force, (power * (1 + Math.abs(this.turn) * 2)) / Math.max(0.8, Math.abs(v)));
    return Math.max(-cap, Math.min(cap, (want - v) * 60000 * this.heft));
  }

  protected tracks(marks: Marks, ds: number): void {
    const b = this.body, hidden = !!this.tiller && this.tiller.drop > 0.95 && ds > 0, g = this.size;
    this.belly(0.72 * g, -2 * g, 2 * g, 0.36 * g);
    for (const u of [0, 1]) {
      const x = (u ? -1.36 : 1.36) * g, t = u ? this.tr : this.tl;
      if (b.load[u * 7] <= 0) { t.lift(); continue; }
      const slip = Math.min(1, Math.abs(b.slip[u * 7 + 2]) / 1.5);
      for (let z = -1.95 * g; z <= 1.95 * g; z += 0.2) for (let dx = -0.58 * g; dx <= 0.6 * g; dx += 0.193) {
        const p = b.at(x + dx, Math.abs(z) > 1.6 * g ? 0.12 : 0, z, this.a);
        this.surface.press(p.x, p.z, p.y);
      }
      for (const z of [-1.4, 0, 1.4]) for (const dx of [-0.4, 0.4]) {
        const p = b.at(x + dx, 0, z, this.a), k = this.snow.index(p.x, p.z);
        this.snow.wear(k, (0.012 + 0.10 * slip) * Math.min(1, Math.abs(ds) * 2) * (hidden ? 0.3 : 1));
      }
      if (hidden) { t.lift(); continue; }
      const l = b.at(x + 0.62 * g, 0, -1.7 * g, this.a), r = b.at(x - 0.62 * g, 0, -1.7 * g, this.b);
      const soft = Math.min(1, 0.45 + this.surface.sink(l.x, l.z) * 6);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.CatTrack, soft, ds);
    }
  }
}

/** The old 4x4 with a plow: quicker, lighter, happy on the lot and road, nervous on hills. Units: FL, FR, RL, RR. */
interface TruckMake { name: string; size: number; mass: number; force: number; power: number; top: number; blade: number; height: number }
export const TRUCKS: Record<string, TruckMake> = {
  truck: { name: 'Old plow truck', size: 1, mass: 2700, force: 4300, power: 42000, top: 23, blade: 1.18, height: 0.78 },
  truck2: { name: 'Heavy plow truck', size: 1.2, mass: 5200, force: 10500, power: 118000, top: 24, blade: 1.8, height: 0.98 },
};
export class Truck extends Machine {
  readonly id: MachineId;
  readonly name: string;
  readonly kind = 'truck' as const;
  private readonly make: TruckMake;
  override readonly bars: Bar[] = [
    { x0: 0, z0: 1.7, x1: 0, z1: -1.7, r: 1.0 }, { x0: -0.72, z0: 2.1, x1: 0.72, z1: 2.1, r: 0.3 }, { x0: -0.72, z0: -2.55, x1: 0.72, z1: -2.55, r: 0.3 },
    { x0: 0, z0: 0, x1: 0, z1: 0, r: 0.25 }];
  protected shape(): void { this.bladeBar(this.bars[3]); }
  static readonly TOP = 23;
  wheelAngle = 0;
  gear = 1;
  private readonly tl = new Trail(0.6); private readonly tr = new Trail(0.6);

  constructor(snow: SnowGrid, id: MachineId = 'truck', model = 'truck') {
    const M = TRUCKS[model], g = M.size, w = 0.405 * g;
    super(snow, {
      mass: M.mass, com: [0, 0.6 * g, 0.15], inertia: box(M.mass, 1.9 * g, 1.5 * g, 4.9 * g),
      contacts: [
        { x: 0.8 * g, y: -SQUASH_TRUCK, z: 1.62 * g, unit: 0, steer: true, mu: 0.96, wheel: w }, { x: -0.8 * g, y: -SQUASH_TRUCK, z: 1.62 * g, unit: 1, steer: true, mu: 0.96, wheel: w },
        { x: 0.8 * g, y: -SQUASH_TRUCK, z: -1.72 * g, unit: 2, wheel: w }, { x: -0.8 * g, y: -SQUASH_TRUCK, z: -1.72 * g, unit: 3, wheel: w },
        ...[[0.7, 2.4], [-0.7, 2.4], [0.7, -2.6], [-0.7, -2.6]].map(([x, z]) => ({ x: x * g, y: 0.5 * g, z: z * g, unit: -1, mu: 0.4 })),
        ...hull(g, [[0.95, 0.95, 2.0], [0.95, 0.95, 0], [0.95, 0.95, -2.45], [0.72, 1.78, 0.35], [0.72, 1.78, -0.75]]),
      ],
      squash: SQUASH_TRUCK, damping: 0.42, units: 4, unitMass: (170 * M.mass) / 2700, gripLong: 0.46, gripSide: 0.52, sinkDrag: 0.75, roll: 0.022, level: 2.4 * g,
    }, 0.62, 480,
    new Blade({ half: M.blade, z: 3.0 * g, height: M.height, lo: -0.5, hi: 0.4, down: -0.5, up: 0.3, yaw: 0.5, scrape: true, tilt: 0.12 }));
    this.id = id; this.model = model; this.make = M; this.name = M.name; this.size = g;
    for (const b of this.bars) { b.x0 *= g; b.x1 *= g; b.z0 *= g; b.z1 *= g; b.r *= g; }
  }

  protected control(dt: number): void {
    const c = this.controls, v = this.body.speed;
    // full stick asks for about as much turn as the tyres can hold at this speed
    const max = Math.min(0.62, 1.2 * Math.atan((0.5 * 9.81 * 3.34 * this.size) / Math.max(1, v * v)));
    const want = -c.steer * max, r = dt * 2.2;
    this.wheelAngle += Math.max(-r, Math.min(r, want - this.wheelAngle));
    this.body.steer = this.wheelAngle;
    const stop = this.hand || (c.throttle === 0 && c.brake === 0);
    for (let u = 0; u < 4; u++) this.body.locked[u] = (this.hand && u >= 2) || (stop && Math.abs(v) < 0.25 && Math.abs(this.body.unitV[u]) < 0.3) ? 1 : 0;
    const av = Math.abs(v), tops = [0, 5, 9.5, 15, 23];
    if (this.gear < 4 && av > tops[this.gear] * 0.93) this.gear++;
    else if (this.gear > 1 && av < tops[this.gear - 1] * 0.72) this.gear--;
    const wheel = (Math.abs(this.body.unitV[2]) + Math.abs(this.body.unitV[3])) / 2;
    const gas = Math.max(this.gas, v < 0.6 ? c.brake : 0);
    const rpm = Math.min(1, Math.max(0.18 + gas * 0.14, wheel / tops[this.gear]));
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 6);
    this.strain += (Math.min(1, gas * 0.7 + this.blade.drag / (2.1 * this.make.force)) - this.strain) * Math.min(1, dt * 6);
  }

  protected drive(unit: number, v: number): number {
    const c = this.controls, sp = this.body.speed, h = this.body.spec.mass / 2700;
    if (this.hand) return clampF(-v * 9000 * h, (unit >= 2 ? 7000 : 2500) * h);
    const fwd = this.gas, back = c.brake;
    const F = Math.min(this.make.force, this.make.power / Math.max(1, Math.abs(v)));
    let f = 0;
    if (fwd > 0) f += sp < -0.6 ? clampF(-v * 6000 * h, 4200 * h * fwd) : F * fwd * Math.max(0, 1 - (v / this.make.top) ** 2);
    if (back > 0) f += sp > 0.6 ? clampF(-v * 6000 * h, 4800 * h * back) : -F * 0.8 * back * Math.max(0, 1 - Math.abs(v) / 7.5);
    if (fwd === 0 && back === 0) f -= h * (clampF(v * 90, 350) + (Math.abs(sp) < 0.4 ? clampF(v * 3000, 1500) : 0));
    return f;
  }

  protected tracks(marks: Marks, ds: number): void {
    const b = this.body;
    this.belly(0.84 * this.size, -2.4 * this.size, 2.3 * this.size, 0.36 * this.size);
    for (let w = 0; w < 4; w++) if (b.load[w] > 0) {
      const c = b.spec.contacts[w], up = b.pen[w] - SQUASH_TRUCK, R = 0.405 * this.size;
      for (let z = -0.24; z <= 0.25; z += 0.12) for (const dx of [-0.1, 0.1]) {
        const p = b.at(c.x + dx, up + R - Math.sqrt(R * R - z * z), c.z + z, this.a);
        this.surface.press(p.x, p.z, p.y);
      }
    }
    for (const u of [0, 1]) {
      const x = (u ? -0.8 : 0.8) * this.size, a0 = -1.72 * this.size, t = u ? this.tr : this.tl;
      if (b.load[2 + u] <= 0) { t.lift(); continue; }
      const p = b.at(x, 0, a0, this.a), k = this.snow.index(p.x, p.z);
      const spin = Math.min(1, Math.abs(b.slip[2 + u]) / 3);
      this.snow.wear(k, (0.02 + 0.12 * spin) * Math.min(1, Math.abs(ds) * 2));
      if (this.snow.depthAt(p.x, p.z) < 0.03) { t.lift(); continue; }
      const soft = Math.min(1, 0.35 + this.surface.sink(p.x, p.z) * 6);
      const l = b.at(x + 0.13 * this.size, 0, a0, this.a), r = b.at(x - 0.13 * this.size, 0, a0, this.b);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.Wheel, soft, ds);
    }
  }
}
/** The snowmobile: light and quick. Unit 0 is the track; unit 1 is the skis, which slide forward freely and hold sideways. */
export class Sled extends Machine {
  readonly id: MachineId;
  readonly name = 'Snowmobile';
  readonly kind = 'sled' as const;
  override readonly bars: Bar[] = [{ x0: 0, z0: 1.2, x1: 0, z1: -1.1, r: 0.5 }];
  protected shape(): void {}
  static readonly TOP = 24;
  /** Which way the skis point, + left, and how far the rider hangs into the turn. */
  skis = 0;
  /** The rescue sled is on the hitch. */
  private readonly t = new Trail(0.5); private readonly tl = new Trail(0.5); private readonly tr = new Trail(0.5);

  constructor(snow: SnowGrid, id: MachineId = 'sled') {
    super(snow, {
      mass: 390, com: [0, 0.42, -0.1], inertia: [230, 260, 95],
      contacts: [
        ...[-1.0, -0.55, -0.1].flatMap((z) => [0.19, -0.19].map((x) => ({ x, y: -SQUASH_SLED, z, unit: 0, belt: 0.3 }))),
        { x: 0.49, y: -SQUASH_SLED, z: 1.0, unit: 1, steer: true, belt: 0.34 }, { x: -0.49, y: -SQUASH_SLED, z: 1.0, unit: 1, steer: true, belt: 0.34 },
        { x: 0.4, y: 0.35, z: 1.5, unit: -1, mu: 0.3 }, { x: -0.4, y: 0.35, z: 1.5, unit: -1, mu: 0.3 }, { x: 0, y: 0.45, z: -1.5, unit: -1, mu: 0.3 },
        ...hull(1, [[0.45, 0.4, 0.8], [0.4, 0.75, 0.5], [0.3, 0.75, -0.9]]),
      ],
      squash: SQUASH_SLED, damping: 0.55, units: 2, unitMass: 26, gripLong: 1.15, gripSide: 0.95, sinkDrag: 0.30, roll: 0.03, level: 1.1,
    }, 0.45, 460, new Blade({ half: 0.2, z: 1.2, height: 0.1, lo: 0.5, hi: 0.5, down: 0.5, up: 0.5, yaw: 0, scrape: false }));
    this.id = id; this.model = 'sled';
  }
  protected control(dt: number): void {
    const c = this.controls, b = this.body, v = b.speed, av = Math.abs(v);
    const max = Math.min(0.55, Math.atan((0.92 * 9.81 * 2.0) / Math.max(1, v * v))), want = -c.steer * max, r = dt * 3.2;
    this.skis += Math.max(-r, Math.min(r, want - this.skis));
    b.steer = this.skis;
    const stop = this.hand || (c.throttle === 0 && c.brake === 0);
    b.locked[0] = this.hand || (stop && av < 0.25 && Math.abs(b.unitV[0]) < 0.3) ? 1 : 0;
    b.locked[1] = b.locked[0];
    // light machines are ridden with the body: the rider keeps it upright and helps it round
    b.axes();
    const n = this.fv; this.surface.normal(b.p.x, b.p.z, n);
    this.a.crossVectors(b.up, n).multiplyScalar(5200 * Math.max(0.35, b.grounded)); b.torque.add(this.a);
    this.a.copy(b.w).addScaledVector(b.up, -b.w.dot(b.up)); b.torque.addScaledVector(this.a, -420 * Math.max(0.35, b.grounded));
    if (av > 0.6) b.torque.addScaledVector(b.up, ((v * Math.tan(this.skis)) / 2.0 - b.w.dot(b.up)) * 2200 * b.grounded);
    const wheel = Math.abs(b.unitV[0]) / Sled.TOP, gas = Math.max(this.gas, v < 0.6 ? c.brake : 0), rpm = Math.min(1, 0.2 + gas * 0.35 + wheel * 0.6);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 7);
    this.strain += (Math.min(1, gas * 0.9) - this.strain) * Math.min(1, dt * 8);
  }
  protected drive(unit: number, v: number): number {
    const c = this.controls, sp = this.body.speed;
    if (unit === 1) return -clampF(v * 12, 30);
    if (this.hand) return clampF(-v * 3000, 1800);
    const fwd = this.gas, F = Math.min(2300, 34000 / Math.max(1, Math.abs(v)));
    let f = fwd > 0 ? (sp < -0.6 ? clampF(-v * 2000, 1500 * fwd) : F * fwd * Math.max(0, 1 - (v / Sled.TOP) ** 2)) : 0;
    if (c.brake > 0) f += sp > 0.6 ? clampF(-v * 2500, 1700 * c.brake) : -700 * c.brake * Math.max(0, 1 - Math.abs(v) / 3);
    if (fwd === 0 && c.brake === 0) f -= clampF(v * 60, 260);
    return f;
  }
  protected tracks(marks: Marks, ds: number): void {
    const b = this.body, soft = Math.min(1, 0.3 + this.surface.sink(b.p.x, b.p.z) * 5);
    if (b.load[0] <= 0) { this.t.lift(); this.tl.lift(); this.tr.lift(); return; }
    for (let z = -1.15; z <= 0; z += 0.24) for (const x of [-0.16, 0, 0.16]) { const p = b.at(x, 0, z, this.a); this.surface.press(p.x, p.z, p.y); }
    const l = b.at(0.2, 0, -1.0, this.a), r = b.at(-0.2, 0, -1.0, this.b);
    this.t.mark(marks, l.x, l.z, r.x, r.z, Stroke.CatTrack, soft, ds);
    this.snow.wear(this.snow.index(l.x, l.z), 0.01 * Math.min(1, Math.abs(ds) * 2));
    for (const [x, t] of [[0.49, this.tl], [-0.49, this.tr]] as const) { const p = b.at(x + 0.07, 0, 1.0, this.a), q = b.at(x - 0.07, 0, 1.0, this.b); t.mark(marks, p.x, p.z, q.x, q.z, Stroke.Ski, soft * 0.8, ds); }
  }
}
const SQUASH_SLED = 0.05;
/**
 * A compact wheel loader with a snow blower on its arms. Front and back wheels turn opposite ways, so it gets round in
 * hardly more than its own length. It is heavy, sure-footed and slow, and it goes through banks a plow cannot move.
 */
export class Loader extends Machine {
  readonly id: MachineId;
  readonly name: string;
  readonly kind = 'blower' as const;
  static readonly TOP = 8.6;
  override readonly blower: Blower;
  override readonly bars: Bar[] = [
    { x0: 0, z0: 1.5, x1: 0, z1: -1.75, r: 0.86 }, { x0: -0.5, z0: -2.0, x1: 0.5, z1: -2.0, r: 0.34 }, { x0: -0.9, z0: 2.3, x1: 0.9, z1: 2.3, r: 0.26 }, { x0: -0.72, z0: 2.55, x1: 0.72, z1: 2.55, r: 0.4 }];
  protected shape(): void {}
  /** Angle of the front wheels; the back ones turn the other way. */
  wheelAngle = 0;
  private cmd = 0;
  private readonly tl = new Trail(0.6); private readonly tr = new Trail(0.6);
  constructor(snow: SnowGrid, id: MachineId = 'blower', model = 'blower') {
    const B = BLOWERS[model], g = B.size, h = B.mass / 6400;
    super(snow, {
      mass: B.mass, com: [0, 0.78 * g, 0.1 * g], inertia: box(B.mass, 1.8 * g, 2.0 * g, 4.6 * g),
      contacts: [
        ...[1, -1].map((s) => ({ x: 0.68 * s * g, y: -SQUASH_LOADER, z: 1.05 * g, unit: s > 0 ? 0 : 1, steer: true as const, wheel: 0.56 * g })),
        ...[1, -1].map((s) => ({ x: 0.68 * s * g, y: -SQUASH_LOADER, z: -1.05 * g, unit: s > 0 ? 2 : 3, steer: -1 as const, wheel: 0.56 * g })),
        ...[[0.7, 1.7], [-0.7, 1.7], [0.6, -2.1], [-0.6, -2.1]].map(([x, z]) => ({ x: x * g, y: 0.55 * g, z: z * g, unit: -1, mu: 0.35 })),
        ...hull(g, [[0.8, 1.1, 1.3], [0.8, 1.2, -1.8], [0.66, 2.45, 0.5], [0.66, 2.45, -0.6]]),
      ],
      squash: SQUASH_LOADER, damping: 0.5, units: 4, unitMass: 420 * h, gripLong: 0.62, gripSide: 0.6, sinkDrag: 0.5, roll: 0.03, level: 2.1 * g,
    }, 0.6, 500, new Blade({ half: B.half, z: 2.42 * g, height: B.height, lo: -0.5, hi: 0.5, down: -0.5, up: 0.34 * g, yaw: 0, scrape: true, tilt: 0.1 }));
    this.id = id; this.model = model; this.name = B.name; this.size = g; this.blower = new Blower(B);
    for (const b of this.bars) { b.x0 *= g; b.x1 *= g; b.z0 *= g; b.z1 *= g; b.r *= g; }
  }
  protected override rest(): void { this.cmd = 0; }
  protected control(dt: number): void {
    const c = this.controls, b = this.body, v = b.speed;
    const max = Math.min(0.5, 1.1 * Math.atan((0.42 * 9.81 * 1.05 * this.size) / Math.max(1, v * v))), want = -c.steer * max, r = dt * 1.5;
    this.wheelAngle += Math.max(-r, Math.min(r, want - this.wheelAngle));
    b.steer = this.wheelAngle;
    // one pedal each way, like any loader: it eases up to speed and stops itself when you let go
    const top = this.blower.on ? this.blower.spec.pace : Loader.TOP, go = c.brake > 0 && v > 0.4 ? 0 : this.gas * top - c.brake * 4.2, step = dt * (Math.abs(go) < Math.abs(this.cmd) ? 7 : 3.4);
    this.cmd += Math.max(-step, Math.min(step, go - this.cmd));
    if (this.hand) this.cmd = 0;
    const still = Math.abs(this.cmd) < 0.02;
    for (let u = 0; u < 4; u++) b.locked[u] = still && Math.abs(b.unitV[u]) < 0.3 ? 1 : 0;
    const B = this.blower, full = Math.min(1, B.flow / (B.spec.swallow * 0.74)), busy = Math.max(Math.abs(c.throttle), Math.abs(c.brake)), rpm = 0.2 + 0.42 * busy + 0.5 * B.spin * (1 - 0.2 * full);
    this.rpm += (Math.min(1, rpm) - this.rpm) * Math.min(1, dt * 3.2);
    this.strain += (Math.min(1, busy * 0.35 + full * 0.8 * B.spin) - this.strain) * Math.min(1, dt * 5);
    if (B.drag > 0 && v > 0.05) b.push(this.fv.copy(b.forward).multiplyScalar(-B.drag * Math.min(1, v / 0.4)), b.at(0, 0.4, 2.4 * this.size, this.a));
  }
  protected drive(_unit: number, v: number): number {
    const h = this.body.spec.mass / 6400, cap = h * Math.min(7600, 15000 / Math.max(0.8, Math.abs(v)));
    return Math.max(-cap, Math.min(cap, (this.cmd - v) * 14000 * h));
  }
  protected tracks(marks: Marks, ds: number): void {
    const b = this.body, g = this.size, R = 0.56 * g;
    this.belly(0.6 * g, -1.9 * g, 1.8 * g, 0.5 * g);
    for (let w = 0; w < 4; w++) if (b.load[w] > 0) {
      const c = b.spec.contacts[w], up = b.pen[w] - SQUASH_LOADER;
      for (let z = -0.32; z <= 0.33; z += 0.16) for (const dx of [-0.16 * g, 0, 0.16 * g]) { const p = b.at(c.x + dx, up + R - Math.sqrt(R * R - z * z), c.z + z, this.a); this.surface.press(p.x, p.z, p.y); }
    }
    for (const u of [0, 1]) {
      const x = (u ? -0.68 : 0.68) * g, t = u ? this.tr : this.tl;
      if (b.load[2 + u] <= 0) { t.lift(); continue; }
      const p = b.at(x, 0, -1.05 * g, this.a), spin = Math.min(1, Math.abs(b.slip[2 + u]) / 3);
      this.snow.wear(this.snow.index(p.x, p.z), (0.02 + 0.1 * spin) * Math.min(1, Math.abs(ds) * 2));
      if (this.snow.depthAt(p.x, p.z) < 0.03) { t.lift(); continue; }
      const soft = Math.min(1, 0.35 + this.surface.sink(p.x, p.z) * 6), l = b.at(x + 0.2 * g, 0, -1.05 * g, this.a), r = b.at(x - 0.2 * g, 0, -1.05 * g, this.b);
      t.mark(marks, l.x, l.z, r.x, r.z, Stroke.Wheel, soft, ds);
    }
  }
}
export const SQUASH_LOADER = 0.045;
export const SQUASH_QUAD = 0.07, SQUASH_LIFT = 0.04;
/**
 * A small four-wheeler with a plow. Four driven balloon tyres, a short wheelbase and not much weight: it turns on a
 * dinner plate, fits where the trucks do not, and stops dead in anything deep.
 */
export class Quad extends Machine {
  readonly id: MachineId;
  readonly name = 'Quad with plow';
  readonly kind = 'quad' as const;
  static readonly TOP = 19;
  override readonly bars: Bar[] = [{ x0: 0, z0: 0.72, x1: 0, z1: -0.72, r: 0.56 }, { x0: 0, z0: 0, x1: 0, z1: 0, r: 0.14 }];
  protected shape(): void { this.bladeBar(this.bars[1]); }
  wheelAngle = 0;
  private readonly tl = new Trail(0.5); private readonly tr = new Trail(0.5);
  constructor(snow: SnowGrid, id: MachineId = 'quad') {
    super(snow, {
      mass: 430, com: [0, 0.48, 0], inertia: [150, 170, 70],
      contacts: [
        ...[1, -1].map((q) => ({ x: 0.47 * q, y: -SQUASH_QUAD, z: 0.66, unit: q > 0 ? 0 : 1, steer: true as const, mu: 0.94, wheel: 0.32 })),
        ...[1, -1].map((q) => ({ x: 0.47 * q, y: -SQUASH_QUAD, z: -0.62, unit: q > 0 ? 2 : 3, wheel: 0.32 })),
        ...[0.35, -0.35].flatMap((x) => [1.0, -1.05].map((z) => ({ x, y: 0.42, z, unit: -1, mu: 0.3 }))),
        ...hull(1, [[0.5, 0.75, 0.7], [0.5, 0.75, -0.8], [0.35, 1.05, 0.25]]),
      ],
      squash: SQUASH_QUAD, damping: 0.5, units: 4, unitMass: 24, gripLong: 0.6, gripSide: 0.62, sinkDrag: 0.5, roll: 0.03, level: 1.2,
    }, 0.5, 460, new Blade({ half: 0.7, z: 1.33, height: 0.42, lo: -0.4, hi: 0.3, down: -0.4, up: 0.22, yaw: 0.5, scrape: true, tilt: 0.1 }));
    this.id = id; this.model = 'quad'; this.tread = 0.11;
  }
  protected control(dt: number): void {
    const c = this.controls, b = this.body, v = b.speed;
    const max = Math.min(0.62, 1.2 * Math.atan((0.55 * 9.81 * 1.28) / Math.max(0.6, v * v))), want = -c.steer * max, r = dt * 3;
    this.wheelAngle += Math.max(-r, Math.min(r, want - this.wheelAngle));
    b.steer = this.wheelAngle;
    const stop = this.hand || (c.throttle === 0 && c.brake === 0);
    for (let u = 0; u < 4; u++) b.locked[u] = (this.hand && u >= 2) || (stop && Math.abs(v) < 0.25 && Math.abs(b.unitV[u]) < 0.3) ? 1 : 0;
    // the rider hangs off the high side, which keeps something this light on its wheels
    b.axes();
    const n = this.fv; this.surface.normal(b.p.x, b.p.z, n);
    this.a.crossVectors(b.up, n).multiplyScalar(3600 * Math.max(0.35, b.grounded)); b.torque.add(this.a);
    this.a.copy(b.w).addScaledVector(b.up, -b.w.dot(b.up)); b.torque.addScaledVector(this.a, -260 * Math.max(0.35, b.grounded));
    // and leans it round, so it goes where the bars point
    if (Math.abs(v) > 0.6) b.torque.addScaledVector(b.up, ((v * Math.tan(this.wheelAngle)) / 1.28 - b.w.dot(b.up)) * 900 * b.grounded);
    const wheel = (Math.abs(b.unitV[2]) + Math.abs(b.unitV[3])) / 2, gas = Math.max(this.gas, v < 0.6 ? c.brake : 0), rpm = Math.min(1, 0.2 + gas * 0.25 + (wheel / Quad.TOP) * 0.75 + (gas * this.blade.drag) / 9000);
    this.rpm += (rpm - this.rpm) * Math.min(1, dt * 7);
    this.strain += (Math.min(1, gas * 0.6 + this.blade.drag / 3200) - this.strain) * Math.min(1, dt * 7);
  }
  protected drive(unit: number, v: number): number {
    const c = this.controls, sp = this.body.speed;
    if (this.hand) return clampF(-v * 1400, unit >= 2 ? 1100 : 400);
    // a light thumb: it eases off as soon as the tyres start to spin
    const spin = Math.max(0, Math.abs(v) - Math.abs(sp) - 0.5), F = Math.min(900, 7200 / Math.max(1, Math.abs(v))) / (1 + spin * 1.1);
    let f = 0;
    if (this.gas > 0) f += sp < -0.6 ? clampF(-v * 900, 700 * this.gas) : F * this.gas * Math.max(0, 1 - (v / Quad.TOP) ** 2);
    if (c.brake > 0) f += sp > 0.6 ? clampF(-v * 900, 760 * c.brake) : -F * 0.8 * c.brake * Math.max(0, 1 - Math.abs(v) / 5);
    if (this.gas === 0 && c.brake === 0) f -= clampF(v * 40, 170) + (Math.abs(sp) < 0.4 ? clampF(v * 500, 260) : 0);
    return f;
  }
  protected tracks(marks: Marks, ds: number): void { this.roll4(marks, ds, 0.47, 0.66, -0.62, 0.32, SQUASH_QUAD, 0.1, this.tl, this.tr); }
}
/**
 * The yard forklift. The front wheels drive and the back ones steer, so its tail swings wide. Everything it carries
 * sits ahead of the front wheels, over a mast that lifts it two and a half metres.
 */
export class Forklift extends Machine {
  readonly id: MachineId;
  readonly name = 'Forklift';
  readonly kind = 'forklift' as const;
  static readonly TOP = 5.6;
  /** How high the mast can lift, metres, how wide its forks are apart, and how far ahead they start and end. */
  static readonly HIGH = 2.4;
  static readonly HEEL = 1.16; static readonly TIP = 2.24;
  override readonly bars: Bar[] = [{ x0: 0, z0: 0.5, x1: 0, z1: -0.72, r: 0.64 }, { x0: -0.42, z0: 1.0, x1: 0.42, z1: 1.0, r: 0.16 }, { x0: 0, z0: 1.3, x1: 0, z1: 2.0, r: 0.24, fork: true }];
  protected shape(): void {}
  wheelAngle = 0;
  /** Height of the forks above where they rest, metres, and how fast they are moving. */
  forks = 0; lifting = 0;
  /** Where they are going by themselves, after one press. Moving them by hand takes over. */
  private goal = -1;
  /** One press: up to a safe height for driving, or all the way down. */
  toggle(): void { this.goal = this.forks > 0.1 ? 0 : 0.28; }
  /** Kilograms on the forks. */
  cargo = 0;
  /** With a pallet up, its sides are solid too. */
  hold(on: boolean): void { const o = this.bars[2]; o.fork = !on; o.r = on ? 0.5 : 0.24; o.x0 = on ? -0.14 : 0; o.x1 = on ? 0.14 : 0; o.z0 = on ? 1.76 : 1.3; o.z1 = on ? 1.76 : 2; }
  private cmd = 0;
  private readonly tl = new Trail(0.5); private readonly tr = new Trail(0.5);
  constructor(snow: SnowGrid, id: MachineId = 'forklift') {
    super(snow, {
      mass: 3900, com: [0, 0.55, -0.15], inertia: box(3900, 1.2, 1.7, 2.3),
      contacts: [
        ...[1, -1].map((q) => ({ x: 0.54 * q, y: -SQUASH_LIFT, z: 0.72, unit: q > 0 ? 0 : 1, wheel: 0.38 })),
        ...[1, -1].map((q) => ({ x: 0.48 * q, y: -SQUASH_LIFT, z: -0.78, unit: q > 0 ? 2 : 3, steer: -1 as const, wheel: 0.3 })),
        ...[0.5, -0.5].flatMap((x) => [0.95, -1.15].map((z) => ({ x, y: 0.4, z, unit: -1, mu: 0.35 }))),
        ...hull(1, [[0.55, 1.0, 0.5], [0.55, 1.0, -1.0], [0.5, 2.1, 0.3], [0.5, 2.1, -0.5]]),
      ],
      squash: SQUASH_LIFT, damping: 0.55, units: 4, unitMass: 260, gripLong: 0.72, gripSide: 0.66, sinkDrag: 0.3, roll: 0.03, level: 1.7,
    }, 0.3, 480, new Blade({ half: 0.2, z: 1.2, height: 0.1, lo: 0.5, hi: 0.5, down: 0.5, up: 0.5, yaw: 0, scrape: false }));
    this.id = id; this.model = 'forklift'; this.tread = 0.1;
  }
  protected override rest(): void { this.cmd = 0; }
  protected control(dt: number): void {
    const c = this.controls, b = this.body, v = b.speed;
    const max = Math.min(0.95, 1.1 * Math.atan((0.36 * 9.81 * 1.5) / Math.max(0.4, v * v))), want = -c.steer * max, r = dt * 2.2;
    this.wheelAngle += Math.max(-r, Math.min(r, want - this.wheelAngle));
    b.steer = this.wheelAngle;
    // the mast moves at the same pace loaded or empty, and eases in and out
    if (c.lift) this.goal = -1;
    const left = this.goal < 0 ? 0 : this.goal - this.forks;
    if (this.goal >= 0 && Math.abs(left) < 0.004) this.goal = -1;
    const up = (this.goal >= 0 ? Math.max(-1, Math.min(1, left * 9)) : Math.max(-1, Math.min(1, c.lift))) * 0.62, was = this.forks;
    this.lifting += (up - this.lifting) * Math.min(1, dt * 7);
    this.forks = Math.max(0, Math.min(Forklift.HIGH, this.forks + this.lifting * dt));
    if (this.forks === was) this.lifting *= Math.exp(-dt * 20);
    const load = Math.min(1, this.cargo / 800), top = Forklift.TOP * (1 - 0.35 * load) * (this.forks > 1 ? 0.55 : 1), go = c.brake > 0 && v > 0.4 ? 0 : this.gas * top - c.brake * 3.4, step = dt * (Math.abs(go) < Math.abs(this.cmd) ? 6 : 2.6);
    this.cmd += Math.max(-step, Math.min(step, go - this.cmd));
    if (this.hand) this.cmd = 0;
    const still = Math.abs(this.cmd) < 0.02;
    for (let u = 0; u < 4; u++) b.locked[u] = still && Math.abs(b.unitV[u]) < 0.3 ? 1 : 0;
    const busy = Math.max(Math.abs(c.throttle), Math.abs(c.brake)), pump = Math.min(1, Math.abs(this.lifting) * 2), rpm = 0.2 + 0.5 * busy + 0.35 * pump;
    this.rpm += (Math.min(1, rpm) - this.rpm) * Math.min(1, dt * 4);
    this.strain += (Math.min(1, busy * (0.3 + 0.35 * load) + (this.lifting > 0 ? pump * (0.3 + 0.4 * load) : 0)) - this.strain) * Math.min(1, dt * 5);
  }
  protected drive(_unit: number, v: number): number { const cap = Math.min(5200, 9000 / Math.max(0.8, Math.abs(v))); return Math.max(-cap, Math.min(cap, (this.cmd - v) * 8000)); }
  protected tracks(marks: Marks, ds: number): void { this.belly(0.5, -1.0, 0.8, 0.2); this.roll4(marks, ds, 0.54, 0.72, -0.78, 0.34, SQUASH_LIFT, 0.1, this.tl, this.tr); }
  override save(): MachineState { return { ...super.save(), forks: Math.round(this.forks * 1000) / 1000 }; }
  override load(s: MachineState): void { super.load(s); this.forks = Number.isFinite(s.forks) ? Math.max(0, Math.min(Forklift.HIGH, s.forks!)) : 0; }
}
/** Build any machine in the catalogue. */
export function makeMachine(snow: SnowGrid, id: MachineId, model: string): Machine {
  return model === 'sled' ? new Sled(snow, id) : BLOWERS[model] ? new Loader(snow, id, model) : model === 'quad' ? new Quad(snow, id) : model === 'forklift' ? new Forklift(snow, id) : TRUCKS[model] ? new Truck(snow, id, model) : new Snowcat(snow, id, CATS[model] ? model : 'cat');
}
const clampF = (f: number, m: number) => Math.max(-m, Math.min(m, f));

/** Share of the parking lot scraped down to asphalt, 0 to 100. */
export function lotCleared(snow: SnowGrid): number {
  let n = 0, c = 0;
  const { zone } = snow.terrain;
  const j0 = Math.floor((170 + HALF) / CELL), j1 = Math.ceil((280 + HALF) / CELL), i0 = Math.floor((55 + HALF) / CELL), i1 = Math.ceil((140 + HALF) / CELL);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * N + i;
    if (zone[k] !== 4) continue;
    n++;
    if (snow.depth[k] < 0.06) c++;
  }
  return (c / Math.max(1, n)) * 100;
}
void GARAGE; void LIFT;
