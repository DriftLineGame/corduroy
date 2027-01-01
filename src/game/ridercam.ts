import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { Btn, type Input } from '../input/input';
import type { Wall } from '../world/solids';
import { angDiff, clamp, damp, smooth } from '../world/noise';
import type { Person } from './folk';
import type { Obstacles } from './obstacles';
import type { Settings } from './settings';

export type RiderView = 'first' | 'chase' | 'wide';
/** Views in the order R3 steps through them. */
export const RIDER_VIEWS: Record<'foot' | 'ride', RiderView[]> = { ride: ['first', 'chase', 'wide'], foot: ['chase', 'first'] };
export const VIEW_NAME: Record<RiderView, string> = { first: 'First person', chase: 'Third person', wide: 'Wide' };

const UP = new Vector3(0, 1, 0);

/** Eyes, chase and wide cameras for whoever is walking, skiing or riding. */
export class RiderCam {
  /** Where the camera looks on the map. Walking steers by this. */
  yaw = 0;
  private turn = 0;
  private pitch = 0;
  private idle = 9;
  private dist = 5;
  private way = 0;
  private zoom = 1;
  private roll = 0;
  private slope = 0;
  private t = 0;
  private fresh = true;
  private side = 1;
  /** 1 behind the eyes, 0 outside, and between while pulling out of a crash. */
  inside = 0;
  private readonly at = new Vector3();
  private readonly head = new Vector3();
  private readonly out = new Vector3();
  private readonly dir = new Vector3();
  private readonly base = new Vector3();
  private readonly a = new Vector3();
  private readonly up = new Vector3();
  private readonly q = new Quaternion(); private readonly q2 = new Quaternion();
  private readonly m = new Matrix4();

  constructor(private readonly ob: Obstacles) {}

  reset(): void { this.turn = this.pitch = 0; this.idle = 9; this.fresh = true; }
  view(p: Person): RiderView { const v = RIDER_VIEWS[p.walker ? 'foot' : 'ride']; return v[p.sim.view % v.length]; }
  /** Is the camera close enough to the head that the head must not be drawn? */
  get hidden(): boolean { return this.inside > 0.55; }

  update(dt: number, cam: PerspectiveCamera, p: Person, i: Input, s: Settings, boxes: readonly Wall[]): void {
    const inv = s.invertY ? -1 : 1, view = this.view(p), foot = !!p.walker, ski = p.ski, speed = p.sim.speed;
    const lx = i.right.x * dt * 2.5 * s.look + i.mouse.x * 0.0024 * s.look, ly = (i.right.y * dt * 1.7 * s.look + i.mouse.y * 0.0024 * s.look) * inv;
    this.idle = lx || ly ? 0 : this.idle + dt;
    this.t += dt;
    this.turn -= lx; this.pitch -= ly;
    const crashed = !!ski && ski.down >= 0 && ski.down < 2.75;
    if (ski) this.zoom = clamp(this.zoom * Math.exp(((i.held(Btn.Down) ? 1 : 0) - (i.held(Btn.Up) ? 1 : 0)) * dt * 1.1), 0.6, 1.9);
    if (this.fresh) { this.way = foot ? p.yaw : p.yaw; this.at.copy(p.mid); this.inside = view === 'first' ? 1 : 0; this.roll = this.slope = 0; if (foot) this.turn = p.yaw; }
    this.inside = damp(this.inside, view === 'first' && !crashed ? 1 : 0, crashed ? 7 : 4.5, dt);
    if (view === 'first' && this.inside > 0.985) this.inside = 1;
    if (this.inside < 0.015) this.inside = 0;

    // ---- which way is ahead. On foot the player turns the camera; on snow it follows the path
    if (foot) {
      if (view === 'chase' && s.recentre && this.idle > 1.1 && speed > 0.5) this.turn += angDiff(p.yaw, this.turn) * (1 - Math.exp(-0.9 * dt)) * (Math.abs(angDiff(p.yaw, this.turn)) < 2.3 ? 1 : 0);
      this.yaw = this.turn;
      this.pitch = clamp(this.pitch, -1.15, view === 'first' ? 1.1 : 0.45);
      if (view === 'first' && speed > 0.3) p.sim.heading += 0;
    } else {
      const v = p.sim.v, flat = Math.hypot(v.x, v.z), to = flat > 1.5 && !crashed ? Math.atan2(v.x, v.z) : p.yaw;
      if (!crashed) this.way += angDiff(to, this.way) * (1 - Math.exp(-(view === 'wide' ? 1.5 : 3.8) * dt));
      if (this.idle > 1.0) { this.turn = damp(angDiff(this.turn, 0), 0, 2.2, dt); this.pitch = damp(this.pitch, 0, 2.2, dt); }
      this.pitch = clamp(this.pitch, -1.1, view === 'first' ? 0.9 : 0.45);
      this.yaw = this.way + this.turn;
    }

    // ---- outside: low and behind, swinging with the turn, falling back with speed
    const wide = view === 'wide', lean = ski ? ski.lean : 0;
    const k = 1 - Math.exp(-(wide ? 9 : 16) * dt);
    this.at.lerp(p.mid, this.fresh ? 1 : k).addScaledVector(p.sim.v, this.fresh ? 0 : dt * (1 - k));
    const base = this.base.copy(this.at);
    base.y += foot ? 0.18 : wide ? 0.1 : 0.12;
    // look down the hill the rider is on, not level across it
    const fall = -Math.atan2(p.sim.v.y, Math.max(3, Math.hypot(p.sim.v.x, p.sim.v.z)));
    this.slope = damp(this.slope, clamp(fall, -0.5, 0.6), 2.4, dt);
    const want = (foot ? 3.4 : wide ? 13 : 4.0 + Math.min(4.5, speed * 0.13)) * s.back * (foot ? 1 : this.zoom);
    const h = this.yaw + Math.PI + (wide ? 0.62 * this.side : -lean * 0.24), pt = (foot ? -0.16 : wide ? -0.17 : -0.20) - this.slope * 0.55 + this.pitch;
    const dir = this.dir.set(Math.sin(h) * Math.cos(pt), -Math.sin(pt), Math.cos(h) * Math.cos(pt));
    let d = 0.9;
    for (; d < want; d += 0.3) if (this.hits(base.x + dir.x * d, base.y + dir.y * d, base.z + dir.z * d, boxes)) break;
    d = Math.min(want, Math.max(0.9, d - 0.3));
    // the wide camera looks from the other side when a tree gets in the way for long
    if (wide && d < want * 0.4 && this.idle > 1) { this.side = -this.side; }
    this.dist = this.fresh || d < this.dist ? (this.fresh ? d : damp(this.dist, d, 14, dt)) : damp(this.dist, d, 2.2, dt);
    this.out.copy(base).addScaledVector(dir, this.dist);
    const floor = this.ob.floor(this.out.x, this.out.z) + 0.38;
    if (this.out.y < floor) this.out.y = floor;
    let fov = foot ? 52 : wide ? 34 : 56 + Math.min(12, speed * 0.42);

    if (this.inside <= 0) {
      cam.position.copy(this.out);
      cam.up.set(0, 1, 0);
      this.a.copy(base); this.a.y += foot ? 0.12 : 0;
      cam.lookAt(this.a);
    } else {
      // ---- through the eyes: the head stays much steadier than the body
      const eye = p.rider.eye(this.a).applyMatrix4(p.rider.root.matrixWorld);
      this.head.lerp(eye, this.fresh ? 1 : 1 - Math.exp(-28 * dt)).addScaledVector(p.sim.v, this.fresh ? 0 : dt * Math.exp(-28 * dt));
      this.roll = damp(this.roll, s.reduceMotion ? 0 : lean * 0.34, 6, dt);
      const yaw = foot ? this.yaw : (ski!.air ? p.yaw : this.way + angDiff(p.yaw, this.way) * 0.35) + this.turn, tilt = (foot ? -0.04 : (p.id === 'board' ? -0.46 : -0.38) - this.slope * 0.5 + ski!.tuck * 0.06) + this.pitch;
      this.up.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
      this.q.setFromRotationMatrix(this.m.lookAt(this.base.set(0, 0, 0), this.up, UP));
      this.q.multiply(this.q2.setFromAxisAngle(this.base.set(0, 0, 1), -this.roll));
      // flips really turn you over, unless the player asked for less motion
      if (ski && Math.abs(ski.flip) > 1e-3 && !s.reduceMotion) this.q.multiply(this.q2.setFromAxisAngle(this.base.set(1, 0, 0), -ski.flip * (ski.switched ? -1 : 1)));
      // a touch ahead of the face, so the collar stays behind and gloves, poles and tips are in the picture
      cam.position.copy(this.head).addScaledVector(this.base.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)), foot ? 0.05 : p.id === 'board' ? 0.17 : 0.07);
      if (!foot) cam.position.y += 0.06;
      if (!s.reduceMotion) {
        const wind = ski ? smooth(8, 26, speed) * 0.010 + (ski.air ? 0 : (ski.feel.rough * 0.011 + ski.feel.ice * 0.005) * Math.min(1, speed / 9)) : 0;
        cam.position.y += (Math.sin(this.t * 47) + Math.sin(this.t * 31.3)) * wind * 0.5;
        cam.position.x += Math.sin(this.t * 39.1) * wind * 0.4;
      }
      // never through the snow, however hard the landing
      const g = this.ob.floor(cam.position.x, cam.position.z) + 0.3;
      if (cam.position.y < g) cam.position.y = g;
      cam.quaternion.copy(this.q);
      const seen = foot ? 68 : (80 + (s.reduceMotion ? 0 : smooth(6, 26, speed) * 8)) * (0.72 + 0.28 * clamp(this.zoom, 0.6, 1.25));
      if (this.inside < 1) {
        // pulling out: slide between the two
        const e = this.inside * this.inside * (3 - 2 * this.inside);
        this.a.copy(this.at); this.a.y += 0.12;
        this.q2.setFromRotationMatrix(this.m.lookAt(this.out, this.a, UP));
        cam.quaternion.slerp(this.q2, 1 - e);
        cam.position.lerp(this.out, 1 - e);
        fov += (seen - fov) * e;
      } else fov = seen;
    }
    if (this.inside <= 0) this.head.copy(p.rider.eye(this.a).applyMatrix4(p.rider.root.matrixWorld));
    cam.fov = fov + s.wide;
    this.fresh = false;
  }

  private hits(x: number, y: number, z: number, boxes: readonly Wall[]): boolean {
    if (this.ob.blocked(x, y, z, 0.3)) return true;
    for (const b of boxes) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * c - dz * s) < b.w / 2 + 0.3 && Math.abs(dx * s + dz * c) < b.d / 2 + 0.3 && y < this.ob.floor(b.x, b.z) + 3.3) return true;
    }
    return false;
  }
}
