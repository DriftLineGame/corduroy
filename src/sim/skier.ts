import { Vector3 } from 'three';
import { HALF } from '../world/layout';
import type { SnowGrid } from '../world/snow';
import type { Post, Wall } from '../world/solids';
import { angDiff, clamp, damp, lerp, smooth } from '../world/noise';
import { Stroke } from '../render/strokes';
import { SnowSurface } from './machines';
import type { Slide } from './slide';
import { Trail, snowKind, type Marks } from './tools';

const G = 9.81, PI = Math.PI;

// ---------------------------------------------------------------- how the snow feels

export type SnowName = 'Corduroy' | 'Packed snow' | 'Powder' | 'Ice' | 'Slush' | 'Bare ground';
export interface Feel {
  name: SnowName;
  /** Hold across the edges, in g. */
  grip: number;
  /** Sliding friction along the skis. */
  drag: number;
  /** 0 to 1 shares, for sound, spray and pose. */
  soft: number; ice: number; groomed: number;
  /** 0 smooth to 1 rough. */
  rough: number;
  depth: number;
}
const MIX: [SnowName, number, number][] = [['Packed snow', 0.86, 0.045], ['Corduroy', 1.25, 0.030], ['Powder', 0.60, 0.072], ['Slush', 0.74, 0.135], ['Ice', 0.32, 0.010], ['Bare ground', 0.9, 0.62]];
const share = new Float32Array(6);

/** What is underfoot. Every number comes from the snow grid and the temperature, never from where you are on the map. */
export function feel(s: SnowGrid, x: number, z: number, temp: number, out: Feel): Feel {
  const depth = s.depthAt(x, z), groomed = s.sample(s.quality, x, z) / 255, ice = s.sample(s.ice, x, z) / 255, den = s.sample(s.density, x, z), heap = s.fine.state(x, z);
  const soft = Math.max(smooth(330, 190, den) * smooth(0.06, 0.32, depth) * (heap < -0.02 ? 0.35 : 1), smooth(0.02, 0.18, heap)) * (1 - groomed) * (1 - ice);
  // each layer covers part of what is under it
  share.fill(0); share[0] = 1;
  const cover = (k: number, v: number) => { for (let i = 0; i < 6; i++) share[i] *= 1 - v; share[k] += v; };
  cover(1, smooth(0.15, 0.55, groomed)); cover(2, soft); cover(3, snowKind(temp).wet * 0.85); cover(4, smooth(0.12, 0.6, ice)); cover(5, smooth(0.05, 0.02, depth));
  let grip = 0, drag = 0, best = 0;
  for (let i = 0; i < 6; i++) { grip += share[i] * MIX[i][1]; drag += share[i] * MIX[i][2]; if (share[i] > share[best]) best = i; }
  out.name = MIX[best][0]; out.grip = grip; out.drag = drag; out.soft = share[2]; out.ice = share[4]; out.groomed = share[1]; out.depth = depth;
  out.rough = clamp((s.sample(s.bumps, x, z) / 255) * (1 - 0.8 * soft) + share[4] * 0.25, 0, 1) * (1 - share[1]);
  return out;
}

// ---------------------------------------------------------------- skis and snowboard

export type GearKind = 'ski' | 'board';
interface GearSpec {
  /** Tightest carve at full lean, metres. */
  radius: number;
  /** How quickly a turn builds, per second. */
  quick: number;
  /** Air drag standing up, per metre. */
  air: number;
  /** Share of deep snow it sinks into, and share of powder drag it feels. */
  sink: number; plow: number;
  pop: number; spin: number;
  /** Shakes loose above this speed when turned hard, m/s. */
  wild: number;
}
export const GEAR: Record<GearKind, GearSpec> = {
  ski: { radius: 11.5, quick: 5.2, air: 0.0060, sink: 0.42, plow: 1, pop: 2.3, spin: 7.0, wild: 27 },
  board: { radius: 9.5, quick: 4.2, air: 0.0070, sink: 0.24, plow: 0.55, pop: 2.7, spin: 8.2, wild: 23 },
};

export interface SkiControls {
  /** -1 left to 1 right; in the air this spins. */
  steer: number;
  /** Stick up and down, -1 up. Skates when slow; in the air this flips. */
  push: number;
  tuck: number; brake: number;
  /** Held to crouch, let go to jump. */
  jump: boolean;
  grab: boolean;
  /** One press: a hockey stop. */
  stop: boolean;
}
export interface Trick { name: string; points: number; clean: boolean; air: number }
export interface SkiEvent { type: 'jump' | 'land' | 'trick' | 'crash' | 'up' | 'bump'; force: number; trick?: Trick; why?: string }

/**
 * A skier or snowboarder on the real snow surface. Gravity pulls down the hill, edges bend the path as hard as the
 * snow can hold, and whatever the snow cannot hold turns into a skid.
 */
const NONE: readonly Slide[] = [];
export class Skier {
  readonly p = new Vector3();
  readonly v = new Vector3();
  /** The way the skis point on the map, always close to the way they travel. */
  heading = 0;
  /** Riding backwards. */
  switched = false;
  /** Eased steering, -1 to 1: how far the skis are on edge. */
  edge = 0;
  /** Lean of the whole body from the snow's normal, + to the right, and + forward. */
  lean = 0; tip = 0;
  crouch = 0;
  charge = 0;
  tuck = 0; wedge = 0;
  /** 0 to 1: a skating push, and where in the stride it is. */
  skate = 0; stride = 0;
  readonly n = new Vector3(0, 1, 0);
  air = false; airT = 0;
  /** Turned so far in the air, radians. */
  spin = 0; flip = 0;
  private spinV = 0; private flipV = 0;
  grab = 0; private grabT = 0;
  /** Seconds since a crash began, or -1. */
  down = -1;
  tumble = 0;
  /** Which way the head lies after a fall: 1 is to the left of the way faced. Always uphill. */
  lies = 1;
  /** Getting up again, 0 to 1. */
  rise = 0;
  private rolls = 0;
  /** Sideways slide, m/s, and how hard the snow is being cut, 0 to 1. */
  skid = 0; cut = 0;
  readonly feel: Feel = { name: 'Packed snow', grip: 1, drag: 0.04, soft: 0, ice: 0, groomed: 0, rough: 0, depth: 0 };
  readonly controls: SkiControls = { steer: 0, push: 0, tuck: 0, brake: 0, jump: false, grab: false, stop: false };
  readonly events: SkiEvent[] = [];
  /** 0 to 1, legs squeezed by a landing or bump. */
  squash = 0;
  view = 0;
  /** A hockey stop in progress: which way the skis are thrown across, or 0. */
  private halt = 0;
  /** Seconds a stop asked for in the air is remembered, so it happens on landing. */
  private asked = 0;
  private backT = 0;
  sunk = 0;
  /** 0 to 1: gliding through powder nobody has touched. */
  private fresh = 0;
  readonly spec: GearSpec;
  /** Boxes and rails that can be ridden, and the one being ridden now. */
  slides: readonly Slide[] = NONE;
  on: Slide | null = null; private slid = 0; private slidFar = 0;
  private readonly surface: SnowSurface;
  private readonly f = new Vector3(); private readonly r = new Vector3(); private readonly a = new Vector3(); private readonly was = new Vector3();
  private readonly trails = [new Trail(1.3), new Trail(1.3)];

  constructor(private readonly snow: SnowGrid, readonly kind: GearKind) {
    this.spec = GEAR[kind];
    this.surface = new SnowSurface(snow, this.spec.sink, 420, 0.02);
  }

  get speed(): number { return this.v.length(); }
  /** Where the rider faces on the map. */
  get facing(): number { return this.heading + (this.switched ? PI : 0); }

  place(x: number, z: number, heading: number): void {
    this.p.set(x, 0, z); this.v.set(0, 0, 0);
    this.heading = heading; this.switched = false;
    this.edge = this.lean = this.tip = this.crouch = this.charge = this.tuck = this.wedge = this.skate = this.squash = this.spin = this.flip = this.spinV = this.flipV = this.grab = this.grabT = this.skid = this.cut = this.halt = 0;
    this.air = false; this.airT = 0; this.down = -1; this.tumble = 0; this.events.length = 0; this.on = null; this.slid = 0;
    this.trails[0].lift(); this.trails[1].lift();
    this.fresh = 0;
    this.soak(1);
    this.p.y = this.ground(x, z);
    this.normal(1);
  }

  /** Snow height under the whole length of the skis, so single lumps do not kick. */
  private ground(x: number, z: number): number {
    const s = this.snow, fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    // in untouched powder the skis ride at one depth, and must not climb out of the trench they are making
    const even = this.fresh > 0.01 ? s.sample(s.surface, x, z) : 0;
    const real = (s.height(x, z) * 2 + s.height(x + fx * 0.7, z + fz * 0.7) + s.height(x - fx * 0.7, z - fz * 0.7) + s.height(x + fz * 0.3, z - fx * 0.3) + s.height(x - fz * 0.3, z + fx * 0.3)) / 6;
    return lerp(real, even, this.fresh) - this.sunk;
  }
  private normal(k: number): void {
    const { x, z } = this.p, e = 0.8, n = this.a.set(this.ground(x - e, z) - this.ground(x + e, z), 2 * e, this.ground(x, z - e) - this.ground(x, z + e)).normalize();
    this.n.lerp(n, k).normalize();
  }
  /** Powder: slow skis sink, fast ones plane up. */
  private soak(k: number): void {
    const want = Math.min(0.32, this.feel.soft * this.feel.depth * this.spec.sink) * (1 - 0.65 * smooth(3, 12, this.speed));
    this.sunk += (want - this.sunk) * k;
  }
  private axes(): void {
    this.f.set(Math.sin(this.heading), 0, Math.cos(this.heading)).addScaledVector(this.n, -(Math.sin(this.heading) * this.n.x + Math.cos(this.heading) * this.n.z)).normalize();
    this.r.crossVectors(this.f, this.n);
  }

  step(dt: number, temp: number): void {
    const c = this.controls;
    if (c.stop) this.asked = 0.7;
    this.was.copy(this.v);
    // felt at the tips, which reach fresh snow first; under the boots it is already pressed
    const ahead = Math.min(1.1, this.speed * 0.4);
    feel(this.snow, this.p.x + Math.sin(this.heading) * ahead, this.p.z + Math.cos(this.heading) * ahead, temp, this.feel);
    this.fresh = damp(this.fresh, this.snow.fine.state(this.p.x + Math.sin(this.heading) * ahead, this.p.z + Math.cos(this.heading) * ahead) > 0.02 ? 0 : this.feel.soft, 8, dt);
    this.soak(Math.min(1, dt * 5));
    this.squash = damp(this.squash, 0, 5, dt);
    if (this.down >= 0) this.fallen(dt);
    else if (this.on) this.grind(dt);
    else if (this.air) this.fly(dt);
    else this.ride(dt);
    // stay on the map
    const lim = HALF - 70;
    if (Math.abs(this.p.x) > lim) { this.p.x = Math.sign(this.p.x) * lim; this.v.x = 0; }
    if (Math.abs(this.p.z) > lim) { this.p.z = Math.sign(this.p.z) * lim; this.v.z = 0; }
    if (this.down < 0) this.posture(dt);
    this.asked = Math.max(0, this.asked - dt);
    c.stop = false;
  }

  private ride(dt: number): void {
    const c = this.controls, S = this.spec, F = this.feel, v = this.v;
    this.normal(Math.min(1, dt * 22));
    this.axes();
    const { f, r, n } = this;
    const speed = v.length(), idle = Math.abs(c.steer) < 0.05;
    this.tuck = damp(this.tuck, speed > 3 ? c.tuck : 0, 6, dt);
    this.edge += (c.steer * (1 - 0.45 * this.tuck) - this.edge) * Math.min(1, dt * S.quick);

    // ---- gravity along the slope
    v.x += G * n.y * n.x * dt; v.y += G * (n.y * n.y - 1) * dt; v.z += G * n.y * n.z * dt;

    // ---- turning. A carve follows the shape of the skis; slow skis can also be twisted on the spot
    const e = Math.abs(this.edge), carve = (speed * e) / S.radius, twist = e * 2.1 * (1 - smooth(1.5, 7, speed)), hold = F.grip * G;
    let turn = Math.max(carve, twist);
    // asked for more than the snow holds, the skis turn a bit further than the path and skid
    // until they sit a little across it. Slick snow lets them swing further round
    const way = Math.atan2(v.x, v.z), side = -Math.sign(this.edge);
    if (speed > 2) turn = clamp(hold / speed + (lerp(0.42, 0.16, clamp(F.grip, 0, 1)) * e - angDiff(this.heading, way) * side) * 5, 0, turn);
    turn *= side;
    if (this.asked > 0 && speed > 1.5) this.halt = this.halt || (Math.abs(this.edge) > 0.1 ? Math.sign(this.edge) : 1);
    if (this.halt) {
      this.asked = 0;
      turn = clamp(angDiff(way - this.halt * 1.42, this.heading) * 9, -6.5, 6.5);
      if (speed < 0.6 || (!idle && speed < 2.5) || c.push < -0.4) this.halt = 0;
    }
    const dh = turn * dt;
    this.heading += dh;

    // ---- edges: first they bend the path, then they stop any sideways slide, as far as the snow holds
    let budget = hold * dt;
    this.axes();
    let vf = v.dot(f), vs = v.dot(r);
    if (!this.halt && Math.abs(vf) > 0.5) {
      const bend = Math.min(Math.abs(dh), budget / Math.max(0.5, speed)) * Math.sign(dh);
      budget = Math.sqrt(Math.max(0, budget * budget - (bend * speed) ** 2));
      v.applyAxisAngle(n, bend);
      vf = v.dot(f); vs = v.dot(r);
    }
    const dig = 0.35 + 0.65 * Math.max(e, this.halt ? 1 : 0, c.brake * 0.6, idle ? 0.75 : 0);
    const stop = clamp(-vs * Math.min(1, dt * 14), -budget * dig, budget * dig);
    v.addScaledVector(r, stop);
    this.skid = Math.abs(vs);

    // ---- along the skis: snow friction, air, brakes and skating
    let slow = F.drag * G * (F.soft > 0 ? 1 - F.soft * (1 - S.plow) * 0.6 : 1) + this.sunk * (2.2 + 0.36 * speed) * S.plow + S.air * (1 - 0.52 * this.tuck) * speed * speed;
    this.wedge = damp(this.wedge, c.brake * (1 - smooth(7, 12, speed)), 7, dt);
    if (c.brake > 0) slow += c.brake * (0.09 + F.grip * 0.5) * G;
    slow += F.rough * 0.012 * G * Math.min(1, speed / 8);
    const s1 = v.length();
    if (s1 > 1e-4) v.multiplyScalar(Math.max(0, s1 - slow * dt) / s1);
    const want = Math.max(-c.push, speed < 4.5 ? c.tuck * 0.8 : 0), skating = want > 0.15 && speed < 5.5 && c.brake < 0.1 && !this.halt;
    this.skate = damp(this.skate, skating ? 1 : 0, 6, dt);
    if (skating) {
      this.stride += dt * 1.15;
      // slow snow takes a harder push, or a start in slush would hardly move
      v.addScaledVector(f, want * (2.7 + Math.min(1.6, F.drag * G) * 0.9) * (1 - speed / 6.2) * (0.6 + 0.4 * Math.abs(Math.sin(this.stride * PI))) * (F.soft > 0.5 ? 0.75 : 1) * dt);
    }
    // standing still stays still: edges hold you on the hill
    if (v.length() < 0.25 && !skating && (c.brake > 0.1 || Math.abs(f.y) < F.drag + 0.05)) v.multiplyScalar(Math.exp(-14 * dt));

    // ---- which end goes first
    vf = v.dot(f);
    if (vf < -0.6 && !this.halt) { this.heading += PI; this.switched = !this.switched; this.edge = -this.edge; }
    // skiers hop back round to face forward; a snowboard is happy either way
    this.backT = this.switched && this.kind === 'ski' && idle ? this.backT + dt : 0;
    if (this.backT > 1.3) { this.switched = false; this.backT = 0; }

    this.cut = clamp((Math.abs(turn) * speed) / 14 + this.skid / 5, 0, 1) * smooth(1, 5, speed);
    // too fast and turned too hard: the skis start to slap and let go
    if (speed > S.wild && Math.abs(c.steer) > 0.92 && F.grip > 0.5 && carve * speed > hold * 1.6) this.wobble += dt * (speed - S.wild) * 0.5; else this.wobble = Math.max(0, this.wobble - dt);
    if (this.wobble > 2.2) { this.crash(0.7, 'Caught an edge'); return; }

    // ---- move, and stay on the snow unless it drops away
    this.p.addScaledVector(v, dt);
    if (speed > 2.5 && this.mount(false)) return;
    const g = this.ground(this.p.x, this.p.z), gap = this.p.y - g;
    this.charge = c.jump ? Math.min(1, this.charge + dt / 0.55) : this.charge;
    if (!c.jump && this.charge > 0) return this.leap();
    const before = v.dot(n);
    this.normal(1);
    const into = v.dot(this.n);
    // the ground falls away faster than legs can follow: a natural lip
    if (gap > 0.004 && into - Math.min(0, before) > 1.15 + 0.5 * this.crouch && speed > 5) { this.lift(); return; }
    if (gap > 0.16) { this.lift(); return; }
    // a longer curve, like a built jump: a body falling freely would by now be further above the snow than legs can reach
    this.free = Math.max(0, this.free + Math.max(-1, into - G * this.n.y * dt)); this.reach = this.free > 0 ? this.reach + this.free * dt : 0;
    if (this.reach > 0.06 && speed > 5) { v.addScaledVector(this.n, this.free - into); this.lift(); return; }
    if (into < -0.8) { this.squash = Math.min(1, this.squash + -into / 7); if (into < -2) this.events.push({ type: 'bump', force: -into / 6 }); }
    v.addScaledVector(this.n, -into);
    this.p.y = g;
  }
  private wobble = 0; private free = 0; private reach = 0;

  private lift(): void { this.air = true; this.free = this.reach = 0; this.airT = 0; this.spin = this.flip = this.spinV = this.flipV = this.grabT = 0; this.trails[0].lift(); this.trails[1].lift(); }
  private leap(): void {
    const up = this.spec.pop * (0.55 + 0.75 * this.charge) * (1 - 0.35 * this.feel.soft);
    this.v.addScaledVector(this.n, up * 0.4); this.v.y += up * 0.75;
    this.charge = 0;
    this.p.y += 0.02;
    this.lift();
    // a stick already held over winds up the spin before take-off
    this.spinV = -this.controls.steer * this.spec.spin * 0.5;
    this.events.push({ type: 'jump', force: up / 4 });
  }

  private fly(dt: number): void {
    const c = this.controls, v = this.v, S = this.spec;
    this.airT += dt;
    v.y -= G * dt;
    v.multiplyScalar(1 - S.air * 0.7 * v.length() * dt);
    this.p.addScaledVector(v, dt);
    // spin and flip with the stick; let go and the body unwinds to the nearest clean landing
    const near = (a: number, unit: number) => Math.round(a / unit) * unit - a;
    if (Math.abs(c.steer) > 0.25) this.spinV = damp(this.spinV, -c.steer * S.spin, 6, dt);
    else this.spinV += (near(this.spin, PI) * 95 - this.spinV * 17) * dt;
    if (Math.abs(c.push) > 0.45) this.flipV = damp(this.flipV, -c.push * 7.8, 8, dt);
    else this.flipV += (near(this.flip, 2 * PI) * 40 - this.flipV * 10) * dt;
    this.spin += this.spinV * dt; this.flip += this.flipV * dt;
    this.grab = damp(this.grab, c.grab && this.airT > 0.12 ? 1 : 0, 9, dt);
    if (this.grab > 0.6) this.grabT += dt;
    this.charge = 0; this.cut = 0; this.skid = 0; this.skate = damp(this.skate, 0, 8, dt); this.wedge = damp(this.wedge, 0, 8, dt);
    this.edge = damp(this.edge, 0, 4, dt);
    if (v.y < 0.5 && this.mount(true)) return;
    const g = this.ground(this.p.x, this.p.z);
    if (this.p.y > g) return;
    this.p.y = g;
    this.normal(1);
    this.land();
  }

  /** Get onto a box or rail: slide on at its start, or come down on it from above. */
  private mount(air: boolean): boolean {
    const { p, v } = this, flat = Math.hypot(v.x, v.z);
    for (const o of this.slides) {
      const s = o.along(p.x, p.z), w = Math.abs(o.off(p.x, p.z));
      if (s < -0.3 || s > o.len - 0.4 || w > o.half + (air ? 0.4 : 0.55)) continue;
      const straight = (v.x * o.ux + v.z * o.uz) / Math.max(flat, 0.1), top = o.top(s);
      if (straight < 0.8 || (air ? p.y > top + 0.08 || p.y < top - 0.45 : s > 0.9)) continue;
      if (air) {
        const over = Math.abs(this.flip - Math.round(this.flip / (2 * PI)) * 2 * PI);
        if (over > 1.2) continue;
        this.heading += this.spin; this.slidFar += Math.abs(Math.round(this.spin / PI)); this.spin = this.flip = 0; this.air = false; this.airT = 0;
      }
      this.on = o; this.slid = 0; this.squash = Math.max(this.squash, 0.35); this.charge = 0; this.halt = 0;
      const go = v.x * o.ux + v.z * o.uz; v.set(o.ux * go, 0, o.uz * go);
      this.trails[0].lift(); this.trails[1].lift();
      this.events.push({ type: 'land', force: 0.45 });
      return true;
    }
    return false;
  }
  /** Sliding along a box or rail. Turn the stick to slide it sideways, Cross to pop off. */
  private grind(dt: number): void {
    const o = this.on!, { p, v, n } = this, c = this.controls, way = Math.atan2(o.ux, o.uz);
    let go = v.x * o.ux + v.z * o.uz;
    const s0 = o.along(p.x, p.z), hill = (o.top(s0 + 0.4) - o.top(s0 - 0.4)) / 0.8;
    go += (-G * hill - Math.sign(go) * 0.5) * dt;
    const s = s0 + go * dt, w = o.off(p.x, p.z) * Math.exp(-6 * dt);
    this.slid += dt;
    p.x = o.o.x + o.ux * (s - o.len / 2) + o.uz * w; p.z = o.o.z + o.uz * (s - o.len / 2) - o.ux * w; p.y = o.top(s);
    v.set(o.ux * go, 0, o.uz * go);
    // skis turn across the rail with the stick, and come straight again when it is let go
    const back = Math.abs(angDiff(this.heading, way)) > PI / 2 ? PI : 0;
    this.heading += clamp(angDiff(way + back - c.steer * 1.45, this.heading) * 8, -7, 7) * dt;
    n.set(-o.ux * hill, 1, -o.uz * hill).normalize();
    this.edge = damp(this.edge, 0, 6, dt); this.cut = 0; this.skid = 0; this.skate = this.wedge = 0;
    this.charge = c.jump ? Math.min(1, this.charge + dt / 0.55) : this.charge;
    const pop = !c.jump && this.charge > 0, end = s >= o.len;
    if (!pop && !end && go > 0.6) return;
    this.on = null;
    const across = Math.abs(Math.sin(angDiff(this.heading, way))) > 0.6, points = Math.round((40 + s * 9 + (across ? 60 : 0) + this.slidFar * 70) / 10) * 10;
    if (s > o.len * 0.5) this.events.push({ type: 'trick', force: 0, trick: { name: `${across ? 'Boardslide' : 'Slide'} on the ${o.o.kind === 'box' ? 'box' : 'rail'}`, points, clean: end || pop, air: this.slid } });
    this.slidFar = 0;
    v.y = go * hill;
    if (go <= 0.6 && !end) { p.x += o.uz * (o.half + 0.5); p.z -= o.ux * (o.half + 0.5); }
    if (pop) { this.leap(); return; }
    this.lift();
    // the board swings straight again before it touches down
    const off = angDiff(way + back, this.heading); this.heading += off; this.spin = -off;
  }

  private land(): void {
    const v = this.v, hit = -v.dot(this.n), flat = Math.hypot(v.x, v.z);
    this.air = false;
    const flips = Math.round(this.flip / (2 * PI)), over = Math.abs(this.flip - flips * 2 * PI);
    // where the skis point against where they are going; either end may lead
    const point = this.heading + this.spin, off = flat > 2 ? angDiff(point, Math.atan2(v.x, v.z)) : 0, side = Math.abs(off) > PI / 2 ? PI - Math.abs(off) : Math.abs(off);
    const turns = Math.round(this.spin / PI), air = this.airT, grabbed = this.grabT;
    v.addScaledVector(this.n, Math.max(0, hit));
    this.squash = Math.min(1, hit / 5.5);
    this.grab = 0;
    this.events.push({ type: 'land', force: Math.min(1, hit / 7) });
    this.heading = point;
    if (Math.abs(off) > PI / 2) { this.heading += PI; this.switched = !this.switched; }
    if (over > 1.2 || side > 1.25 || hit > 13) { this.spin = this.flip = 0; return this.crash(Math.min(1, 0.5 + hit / 12), over > 1.2 ? 'Did not come all the way round' : side > 1.25 ? 'Landed sideways' : 'Landed too hard'); }
    const clean = over < 0.4 && side < 0.35 && hit < 8.5;
    if (!clean) v.multiplyScalar(0.82);
    this.trick(turns, flips, grabbed, air, clean);
    this.spin = this.flip = 0;
  }

  private trick(turns: number, flips: number, grabbed: number, air: number, clean: boolean): void {
    const T = Math.abs(turns), n = Math.abs(flips), held = grabbed > 0.18, parts: string[] = [];
    if (n) parts.push(`${n > 1 ? 'Double ' : ''}${flips < 0 ? 'backflip' : 'front flip'}`);
    if (T) parts.push(String(T * 180));
    if (held) parts.push('grab');
    if (!parts.length && air < 0.95) return;
    if (!parts.length) parts.push('Big air');
    const points = T * 60 + T * T * 15 + n * 260 + (held ? 60 + Math.round(grabbed * 90) : 0) + Math.round(air * 40);
    const name = parts.join(' + ');
    this.events.push({ type: 'trick', force: 0, trick: { name: name[0].toUpperCase() + name.slice(1), points: Math.round((points * (clean ? 1.5 : 0.7)) / 10) * 10, clean, air } });
  }

  crash(force: number, why = 'Fell'): void {
    if (this.down >= 0) return;
    const flat = Math.hypot(this.v.x, this.v.z);
    // slow falls tip over onto a hip; fast ones go over and over
    this.rolls = flat > 15 ? 2 : flat > 7.5 || (flat > 4 && force > 0.8) ? 1 : 0;
    this.down = 0; this.tumble = this.rise = 0; this.air = false; this.halt = this.charge = this.wobble = this.grab = this.spin = this.flip = 0;
    if (this.switched) { this.heading += PI; this.switched = false; }
    this.normal(0.3);
    const a = this.across(), up = -(this.n.x * Math.cos(a) - this.n.z * Math.sin(a));
    this.lies = this.n.y < 0.9985 ? (up > 0 ? -1 : 1) : this.edge > 0 ? 1 : -1;
    this.v.multiplyScalar(0.72);
    this.v.y += 0.5 + this.rolls * 0.7 * force;
    this.p.y += 0.03;
    this.events.push({ type: 'crash', force, why });
  }
  /** The heading across the slope that is nearest the way they face now. */
  private across(): number {
    if (this.n.y > 0.9985) return this.heading;
    const a = Math.atan2(this.n.x, this.n.z);
    return a + Math.sign(angDiff(this.heading, a) || 1) * PI * 0.5;
  }
  /** Go down, roll if it was fast, slide to a stop on one side with the skis swinging below, and get up across the hill. */
  private fallen(dt: number): void {
    const v = this.v;
    this.down += dt;
    v.y -= G * dt;
    this.p.addScaledVector(v, dt);
    const g = this.ground(this.p.x, this.p.z), long = 0.45 + 0.4 * this.rolls, t = Math.min(1, Math.max(0, this.down - 0.08) / long);
    this.tumble = this.rolls * 2 * PI * t * (1.6 - 0.6 * t);
    if (this.p.y <= g) {
      this.p.y = g; this.normal(0.3);
      const into = v.dot(this.n);
      if (into < 0) v.addScaledVector(this.n, -into);
      const s = v.length();
      v.multiplyScalar(Math.max(0, s - (this.feel.ice > 0.5 ? 3.5 : 6.5) * (1 + this.rise * 2) * dt) / Math.max(s, 1e-6));
    }
    if (t >= 1 || !this.rolls) { const d = angDiff(this.across(), this.heading); this.heading += Math.sign(d) * Math.min(Math.abs(d), 2.6 * dt); }
    if (this.down > 1.6 && (v.length() < 1.2 || this.down > 2.2)) this.rise = Math.min(1, this.rise + dt / 0.95);
    if (this.rise < 1) return;
    this.down = -1; this.tumble = this.rise = 0; this.v.set(0, 0, 0); this.heading = this.across();
    this.p.y = this.ground(this.p.x, this.p.z);
    this.events.push({ type: 'up', force: 0 });
  }

  /** The body balances against what it feels: gravity plus the push of the turn. */
  private posture(dt: number): void {
    const { f, r, n } = this;
    this.axes();
    const a = this.a.copy(this.v).sub(this.was).divideScalar(dt);
    if (this.air) { this.lean = damp(this.lean, 0, 4, dt); this.tip = damp(this.tip, 0, 4, dt); } else {
      a.y += G;
      const up = Math.max(4, a.dot(n));
      this.lean = damp(this.lean, clamp(Math.atan2(a.dot(r), up), -1.05, 1.05), 9, dt);
      this.tip = damp(this.tip, clamp(Math.atan2(a.dot(f), up), -0.5, 0.5), 5, dt);
    }
    const c = this.controls, busy = Math.min(1, this.speed / 14);
    this.crouch = damp(this.crouch, clamp(0.16 + busy * 0.22 + this.charge * 0.62 + this.tuck * 0.35 + this.wedge * 0.18 + this.squash * 0.6 + (this.air ? 0.12 + this.grab * 0.5 : 0) + c.brake * 0.1, 0, 1), 11, dt);
  }

  /** Leave tracks. Call after stepping; ds-based, so it does not depend on the frame rate. */
  work(marks: Marks): void {
    if (this.air || this.on || this.down >= 0) return;
    const { p, r } = this, v = this.speed;
    const ds = Math.hypot(p.x - this.px, p.z - this.pz);
    if (ds < 0.18) return;
    this.px = p.x; this.pz = p.z;
    if (ds > 2) { this.trails[0].lift(); this.trails[1].lift(); return; }
    this.axes();
    const board = this.kind === 'board', deep = Math.min(1, 0.35 + this.cut * 0.5 + this.feel.soft * 0.4) * (1 - 0.7 * this.feel.ice);
    // a skidding ski scrapes a wider mark
    const wide = (board ? 0.12 : 0.055) + Math.min(0.55, (this.skid / Math.max(2, v)) * 0.8);
    for (let k = 0; k < (board ? 1 : 2); k++) {
      const o = board ? 0 : k ? 0.17 : -0.17, x = p.x + r.x * o, z = p.z + r.z * o;
      this.trails[k].mark(marks, x - r.x * wide, z - r.z * wide, x + r.x * wide, z + r.z * wide, Stroke.Ski, deep, ds);
    }
    // powder keeps a real trench, joined up at any speed; groomed snow only loses a little of its finish
    if (this.feel.soft > 0.12) for (let d = 0; d < ds; d += 0.2) {
      const x = p.x - (this.v.x / Math.max(v, 0.1)) * d, z = p.z - (this.v.z / Math.max(v, 0.1)) * d, y = this.snow.height(x, z) - Math.max(0.03, this.sunk);
      if (board) this.surface.press(x, z, y); else { this.surface.press(x + r.x * 0.13, z + r.z * 0.13, y); this.surface.press(x - r.x * 0.13, z - r.z * 0.13, y); }
    }
    this.snow.wear(this.snow.index(p.x, p.z), 0.0015 + 0.005 * this.cut);
  }
  private px = 0; private pz = 0;

  /** Trees, poles, buildings and parked machines. */
  collide(posts: readonly Post[], walls: readonly Wall[]): void {
    const p = this.p, R = 0.28;
    let nx = 0, nz = 0, depth = 0;
    if (this.on) return;
    for (const o of posts) {
      if (o.low && this.air) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), min = R + o.r;
      if (d < min && min - d > depth) { depth = min - d; nx = d > 1e-4 ? dx / d : 1; nz = d > 1e-4 ? dz / d : 0; }
    }
    for (const w of walls) {
      const c = Math.cos(w.rot), s = Math.sin(w.rot), dx = p.x - w.x, dz = p.z - w.z, lx = dx * c - dz * s, lz = dx * s + dz * c, ox = w.w / 2 + R - Math.abs(lx), oz = w.d / 2 + R - Math.abs(lz);
      if (ox <= 0 || oz <= 0 || Math.min(ox, oz) <= depth) continue;
      const qx = ox < oz ? Math.sign(lx) || 1 : 0, qz = ox < oz ? 0 : Math.sign(lz) || 1;
      depth = Math.min(ox, oz); nx = qx * c + qz * s; nz = -qx * s + qz * c;
    }
    if (!depth) return;
    p.x += nx * depth; p.z += nz * depth;
    const vn = this.v.x * nx + this.v.z * nz;
    if (vn >= 0) return;
    const hard = -vn > 6 && this.down < 0;
    this.v.x -= nx * vn * (hard ? 1.35 : 1); this.v.z -= nz * vn * (hard ? 1.35 : 1);
    if (hard) this.crash(Math.min(1, -vn / 14), 'Hit something solid'); else if (-vn > 1) this.events.push({ type: 'bump', force: -vn / 6 });
  }

  save(): PersonState { return { id: this.kind, p: [this.p.x, this.p.z].map((v) => Math.round(v * 100) / 100), heading: Math.round(this.facing * 1e4) / 1e4, view: this.view }; }
  load(s: PersonState): void { this.place(s.p[0], s.p[1], s.heading); this.view = s.view; }
}

export type PersonId = 'foot' | GearKind;
export interface PersonState { id: PersonId; p: number[]; heading: number; view: number }

// ---------------------------------------------------------------- on foot

/** The same person in boots. Walks and runs, sinks into deep snow, and leaves footprints. */
export class Walker {
  readonly p = new Vector3();
  readonly v = new Vector3();
  heading = 0;
  /** Where in the stride, in half steps. Whole numbers are footfalls. */
  phase = 0;
  /** 0 standing, 1 walking, 2 running. */
  gait = 0;
  sunk = 0;
  view = 0;
  /** Height of the boards underfoot, or null out on the snow. */
  floor: number | null = null;
  /** Set each time a foot lands: 1 left, -1 right. */
  footfall = 0;
  readonly feel: Feel = { name: 'Packed snow', grip: 1, drag: 0.04, soft: 0, ice: 0, groomed: 0, rough: 0, depth: 0 };
  /** Where to go on the map and how fast, 0 to 1, and whether to run. */
  readonly controls = { x: 0, z: 0, run: 0 };

  constructor(private readonly snow: SnowGrid) {}
  get speed(): number { return Math.hypot(this.v.x, this.v.z); }
  get facing(): number { return this.heading; }

  place(x: number, z: number, heading: number): void {
    this.p.set(x, 0, z); this.v.set(0, 0, 0); this.heading = heading; this.gait = 0; this.phase = 0; this.footfall = 0;
    this.sunk = this.floor === null ? this.deep(x, z) : 0;
    this.p.y = this.floor ?? this.snow.height(x, z) - this.sunk;
  }
  /** Boots go through loose snow until it packs under them. */
  private deep(x: number, z: number): number { return Math.min(0.34, this.feel.soft * this.snow.depthAt(x, z) * 0.5); }

  step(dt: number, temp: number): void {
    const c = this.controls, m = Math.min(1, Math.hypot(c.x, c.z)), s = this.snow, F = feel(s, this.p.x, this.p.z, temp, this.feel), flat = this.floor !== null;
    this.sunk = flat ? 0 : damp(this.sunk, this.deep(this.p.x, this.p.z), 7, dt);
    // climbing and wading are slow work
    const e = 0.6, dx = m ? c.x / Math.hypot(c.x, c.z) : 0, dz = m ? c.z / Math.hypot(c.x, c.z) : 0;
    const climb = m && !flat ? (s.height(this.p.x + dx * e, this.p.z + dz * e) - s.height(this.p.x - dx * e, this.p.z - dz * e)) / (2 * e) : 0;
    const pace = m * lerp(1.7, flat ? 2.6 : 4.4, c.run) * (1 - Math.min(0.5, this.sunk * 1.5)) * clamp(1 - Math.max(0, climb) * 1.25 - Math.max(0, -climb - 0.35) * 0.6, 0.25, 1);
    const k = 1 - Math.exp(-dt * (F.ice > 0.5 && !flat ? 1.6 : 9));
    this.v.x += (dx * pace - this.v.x) * k; this.v.z += (dz * pace - this.v.z) * k;
    this.p.x = clamp(this.p.x + this.v.x * dt, -HALF + 70, HALF - 70); this.p.z = clamp(this.p.z + this.v.z * dt, -HALF + 70, HALF - 70);
    this.p.y = flat ? this.floor! : damp(this.p.y, s.height(this.p.x, this.p.z) - this.sunk, 18, dt);
    if (m > 0.05) this.heading += angDiff(Math.atan2(c.x, c.z), this.heading) * (1 - Math.exp(-10 * dt));
    const v = this.speed;
    this.gait = damp(this.gait, v < 0.12 ? 0 : 1 + smooth(2.0, 3.4, v), 8, dt);
    this.footfall = 0;
    if (v < 0.12) return;
    const old = Math.floor(this.phase);
    this.phase += (v * dt) / lerp(0.72, 1.25, smooth(1.4, 4, v));
    if (Math.floor(this.phase) !== old) this.footfall = Math.floor(this.phase) % 2 ? 1 : -1;
  }
  work(marks: Marks): void {
    if (!this.footfall || this.floor !== null) return;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading), x = this.p.x + fz * 0.11 * this.footfall, z = this.p.z - fx * 0.11 * this.footfall, w = 0.055, l = 0.15;
    marks.add(x + fz * w - fx * l, z - fx * w - fz * l, x - fz * w - fx * l, z + fx * w - fz * l, x + fz * w + fx * l, z - fx * w + fz * l, x - fz * w + fx * l, z + fx * w + fz * l, Stroke.Ski, 0.9, 0, 0.3);
  }
  collide(posts: readonly Post[], walls: readonly Wall[]): void {
    const p = this.p, R = 0.3;
    const out = (nx: number, nz: number, d: number) => { p.x += nx * d; p.z += nz * d; const vn = this.v.x * nx + this.v.z * nz; if (vn < 0) { this.v.x -= nx * vn; this.v.z -= nz * vn; } };
    for (const o of posts) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), min = R + o.r; if (d < min && d > 1e-4) out(dx / d, dz / d, min - d); }
    for (const w of walls) {
      const c = Math.cos(w.rot), s = Math.sin(w.rot), dx = p.x - w.x, dz = p.z - w.z, lx = dx * c - dz * s, lz = dx * s + dz * c, ox = w.w / 2 + R - Math.abs(lx), oz = w.d / 2 + R - Math.abs(lz);
      if (ox <= 0 || oz <= 0) continue;
      const qx = ox < oz ? Math.sign(lx) || 1 : 0, qz = ox < oz ? 0 : Math.sign(lz) || 1;
      out(qx * c + qz * s, -qx * s + qz * c, Math.min(ox, oz));
    }
  }
  /** Where to stand when a game saved indoors is opened again. */
  out: [number, number] = [0, 0];
  save(): PersonState { return { id: 'foot', p: (this.floor === null ? [this.p.x, this.p.z] : this.out).map((v) => Math.round(v * 100) / 100), heading: Math.round(this.heading * 1e4) / 1e4, view: this.view }; }
  load(s: PersonState): void { this.place(s.p[0], s.p[1], s.heading); this.view = s.view; }
}
