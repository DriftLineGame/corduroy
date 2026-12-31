import { Vector3 } from 'three';
import { CELL } from '../world/layout';
import { SnowGrid, groomQuality } from '../world/snow';
import { Stroke } from '../render/strokes';
import type { Body } from './body';

const AREA = CELL * CELL;
/** Density of snow rolled up in front of a blade. */
const WORKED = 340;

/** Where tool marks go. The renderer's stamp log fits this; tests can pass a stub. */
export interface Marks {
  add(lx0: number, lz0: number, rx0: number, rz0: number, lx1: number, lz1: number, rx1: number, rz1: number, type: Stroke, strength: number, a0: number, a1: number): void;
}

/** Remembers where a tool's two ends were so marks join up. Left is +x in model space. */
class Trail {
  private lx = 0; private lz = 0; private rx = 0; private rz = 0;
  private on = false;
  along = 0;
  private from = 0;
  constructor(private readonly gap: number) {}
  lift(): void { this.on = false; }
  mark(m: Marks, lx: number, lz: number, rx: number, rz: number, type: Stroke, strength: number, ds: number): void {
    this.along += Math.abs(ds);
    if (!this.on) {
      this.lx = lx; this.lz = lz; this.rx = rx; this.rz = rz;
      this.on = true; this.from = this.along;
      return;
    }
    if (this.along - this.from < this.gap) return;
    m.add(this.lx, this.lz, this.rx, this.rz, lx, lz, rx, rz, type, strength, this.from, this.along);
    this.lx = lx; this.lz = lz; this.rx = rx; this.rz = rz;
    this.from = this.along;
  }
}

export interface BladeSpec { half: number; z: number; height: number; lo: number; hi: number; down: number; up: number; yaw: number; scrape: boolean }

/** A blade or plow: cuts high snow, carries it, fills hollows and spills the rest off its ends. */
export class Blade {
  /** Height of the edge against the machine's own ground plane, metres. */
  set: number;
  goal: number;
  yaw = 0;
  /** Snow carried, kg. */
  load = 0;
  /** Push back on the machine, newtons. */
  drag = 0;
  working = false;
  private readonly a = new Vector3(); private readonly b = new Vector3(); private readonly c = new Vector3();
  private readonly cut = new Trail(0.5); private readonly bermL = new Trail(0.6); private readonly bermR = new Trail(0.6);
  private bermAmt = [0, 0];

  constructor(readonly spec: BladeSpec) { this.set = this.goal = spec.up; }

  get capacity(): number { return 0.55 * this.spec.height ** 2 * this.spec.half * 2 * WORKED; }
  get isDown(): boolean { return this.goal < (this.spec.up + this.spec.down) / 2; }
  toggle(): void { this.goal = this.isDown ? this.spec.up : this.spec.down; }

  move(dt: number, lift: number, angle: number): void {
    const s = this.spec;
    if (lift) this.goal = Math.min(s.hi, Math.max(s.lo, this.goal + lift * dt * 0.42));
    const step = dt * 0.9;
    this.set += Math.max(-step, Math.min(step, this.goal - this.set));
    this.yaw = Math.min(s.yaw, Math.max(-s.yaw, this.yaw + angle * dt * 0.5));
  }

  /** Model-space point along the edge, u from -1 (right, -x) to 1 (left, +x). */
  edge(body: Body, u: number, ahead: number, out: Vector3): Vector3 {
    const x = u * this.spec.half, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return body.at(x * c + ahead * s, this.set, this.spec.z - x * s + ahead * c, out);
  }

  work(snow: SnowGrid, body: Body, marks: Marks, ds: number): void {
    const s = this.spec, n = Math.max(4, Math.ceil((2 * s.half) / 0.5));
    const per = (2 * s.half) / n;
    const area = (per * Math.min(0.6, Math.abs(ds)) * (s.scrape ? 2.4 : 1.5)) / AREA;
    let touch = 0, moved = 0;
    if (ds > 0) {
      for (let i = 0; i < n; i++) {
        const p = this.edge(body, ((i + 0.5) / n) * 2 - 1, 0, this.a);
        const k = snow.index(p.x, p.z), surf = snow.height(p.x, p.z), ground = surf - snow.sample(snow.depth, p.x, p.z);
        const y = s.scrape || p.y < ground ? Math.max(p.y, ground + 0.012) : p.y;
        const dh = surf - y;
        if (dh > -0.03) touch++;
        if (dh > 0) {
          const kg = snow.cut(k, dh * area);
          this.load += kg; moved += kg;
        } else if (this.load > 0 && dh > -0.8) {
          const kg = Math.min(this.load, -dh * area * AREA * WORKED);
          snow.add(k, kg, WORKED);
          this.load -= kg;
        }
      }
      this.spill(snow, body, marks, ds);
    } else if (this.load > 0 && ds < 0) this.drop(snow, body);
    if (this.set > 0.35 && this.load > 0) this.drop(snow, body);
    this.working = touch > n * 0.35 && ds > 0;
    const l = this.edge(body, 1, 0, this.a), r = this.edge(body, -1, 0, this.b);
    if (this.working) this.cut.mark(marks, l.x, l.z, r.x, r.z, Stroke.Blade, 1, ds);
    else this.cut.lift();
    this.drag = this.load * 9.81 * 0.6 + (ds > 0 ? (moved / Math.max(0.02, ds)) * 9 : 0);
  }

  private spill(snow: SnowGrid, body: Body, marks: Marks, ds: number): void {
    const over = Math.max(0, this.load - this.capacity);
    const lean = Math.sin(this.yaw);
    // yaw > 0 swings the left end back, so snow runs off to the left
    const run = Math.min(this.load, (this.load * Math.abs(lean) * 2.2 * ds) / this.spec.half);
    const base = this.load * 0.035 * ds * (Math.abs(lean) > 0.1 ? 0 : 1);
    const share: [number, number] = [over * (lean > 0.05 ? 0.9 : lean < -0.05 ? 0.1 : 0.5) + (lean > 0 ? run : 0) + base / 2, 0];
    share[1] = over + run + base - share[0];
    for (let e = 0; e < 2; e++) {
      const kg = Math.min(this.load, share[e]);
      const u = e ? -1 : 1, t = e ? this.bermR : this.bermL;
      this.bermAmt[e] += (kg / Math.max(0.02, ds) - this.bermAmt[e]) * Math.min(1, ds * 2);
      const p = this.edge(body, u * (1 + 0.55 / this.spec.half), -0.1, this.c);
      if (kg > 0) { snow.add(snow.index(p.x, p.z), kg, WORKED); this.load -= kg; }
      if (this.bermAmt[e] > 4) {
        const a = this.edge(body, u * (1 + 1.0 / this.spec.half), -0.1, this.a), b = this.edge(body, u, -0.1, this.b);
        const h = Math.min(0.26, 0.055 * Math.sqrt(this.bermAmt[e] / 12));
        if (e) t.mark(marks, b.x, b.z, a.x, a.z, Stroke.Berm, h, ds);
        else t.mark(marks, a.x, a.z, b.x, b.z, Stroke.Berm, h, ds);
      } else t.lift();
    }
  }

  /** Leave the load where it is, spread along the edge. */
  drop(snow: SnowGrid, body: Body): void {
    const n = Math.max(3, Math.ceil(this.spec.half));
    const kg = this.load / n;
    for (let i = 0; i < n; i++) {
      const p = this.edge(body, ((i + 0.5) / n) * 2 - 1, 0.5, this.a);
      snow.add(snow.index(p.x, p.z), kg, WORKED);
    }
    this.load = 0;
  }
}

export interface PassInfo { quality: number; overlap: number; clean: boolean }

/** The tiller: chews and presses snow into corduroy, and judges how tidy the pass is. */
export class Tiller {
  /** 0 lifted, 1 on the snow. */
  drop = 0;
  on = false;
  /** Power it takes from the engine, 0 to 1. */
  effort = 0;
  quality = 0;
  /** Metres of tidy grooming in a row, and how many clean passes that has earned. */
  tidy = 0;
  streak = 0;
  overlap = 0;
  /** Set for one step when a clean pass is earned. */
  chime = false;
  /** Why the current pass is not tidy. */
  fault: '' | 'fast' | 'weave' | 'gap' | 'overlap' | 'thin' = '';
  private readonly a = new Vector3(); private readonly b = new Vector3(); private readonly c = new Vector3();
  private readonly trail = new Trail(0.8);
  private lastHead = 0;
  private bend = 0;

  constructor(readonly half: number, readonly z: number, readonly best: number) {}

  move(dt: number): void {
    this.drop = Math.min(1, Math.max(0, this.drop + (this.on ? dt : -dt) * 1.3));
  }

  work(snow: SnowGrid, body: Body, marks: Marks, ds: number, speed: number, temp: number): void {
    this.chime = false;
    if (this.drop < 0.95 || ds <= 0) {
      this.trail.lift();
      this.effort *= 0.9;
      if (!this.on) { this.tidy = 0; this.streak = 0; this.fault = ''; }
      return;
    }
    const l = body.at(this.half, 0, this.z, this.a), r = body.at(-this.half, 0, this.z, this.b);
    const head = Math.atan2(l.z - r.z, r.x - l.x) + Math.PI; // heading of travel, from the tool's own line
    const n = Math.ceil((2 * this.half) / 0.5), share = Math.min(0.9, ((0.5 * ds) / AREA) * 3.4);
    let q = 0, thin = 0, first = -1, last = -1, done = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = r.x + (l.x - r.x) * u, z = r.z + (l.z - r.z) * u;
      const k = snow.index(x, z);
      const d = snow.depth[k];
      const f = body.at(-this.half + 2 * this.half * u, 0, this.z + 3.2, this.c);
      // judge the overlap ahead of the tiller, before this pass covers the evidence
      if (snow.quality[snow.index(f.x, f.z)] > 120) { done++; if (first < 0) first = i; last = i; }
      const g = groomQuality(speed, d, snow.density[k], temp, this.best);
      q += g;
      if (d < 0.12) thin++;
      snow.till(k, share, g, body.heading);
    }
    q /= n + 1;
    this.quality += (q - this.quality) * Math.min(1, ds * 1.5);
    this.effort = Math.min(1, 0.45 + Math.abs(speed) * 0.09);
    // sign of the along-slope heading alternates the sheen between passes up and down
    const sheen = Math.cos(head) + 0.35 * Math.sin(head) >= 0 ? 1 : -1;
    this.trail.mark(marks, l.x, l.z, r.x, r.z, Stroke.Tiller, sheen * Math.max(0.1, q), ds);

    const h = body.heading;
    let dh = h - this.lastHead;
    if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    this.lastHead = h;
    this.bend += (Math.min(1, Math.abs(dh) / Math.max(0.02, ds)) - this.bend) * Math.min(1, ds * 0.7);
    const m = (done / (n + 1)) * 2 * this.half;
    const atEdge = done === 0 || first === 0 || last === n;
    this.overlap = done === 0 ? 0 : m;
    this.fault = this.bend > 0.055 ? 'weave' : q < 0.72 ? (thin > n / 3 ? 'thin' : 'fast') : !atEdge ? 'gap' : m > this.half * 1.0 && m < this.half * 1.9 ? 'overlap' : '';
    if (this.fault) this.tidy = Math.max(0, this.tidy - ds * 4);
    else this.tidy += ds;
    if (this.tidy > 90) { this.tidy = 0; this.streak++; this.chime = true; }
  }
}
export { Trail };
