import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, damp } from '../world/noise';
import { HALF } from '../world/layout';
import type { Input } from '../input/input';
import { Btn } from '../input/input';
import type { Obstacles } from './obstacles';
import type { Settings } from './settings';

/** A camera you fly yourself. It slides along snow, buildings and trees and never enters them. */
export class FlyCam {
  readonly p = new Vector3(56, 7, 196);
  yaw = -0.5;
  pitch = -0.05;
  private readonly v = new Vector3();
  private readonly want = new Vector3();

  constructor(private readonly ob: Obstacles) {}

  set(s: number[]): void { this.p.set(s[0], s[1], s[2]); this.yaw = s[3]; this.pitch = s[4]; this.v.set(0, 0, 0); }
  get(): number[] { return [this.p.x, this.p.y, this.p.z, this.yaw, this.pitch].map((n) => Math.round(n * 1000) / 1000); }

  /** calm: slow and steady, for framing a picture. */
  update(dt: number, i: Input, s: Settings, calm = false): void {
    const inv = s.invertY ? -1 : 1;
    this.yaw -= i.right.x * dt * (calm ? 1 : 2.1) * s.look + i.mouse.x * 0.0022 * s.look;
    this.pitch = clamp(this.pitch - (i.right.y * dt * (calm ? 0.8 : 1.6) * s.look + i.mouse.y * 0.0022 * s.look) * inv, -1.45, 1.45);
    const fast = i.held(Btn.L3) || i.fast || (!calm && i.held(Btn.Cross));
    const sp = calm ? (fast ? 24 : 5) : fast ? 75 : 20;
    const pad = i.device === 'pad';
    const rise = pad ? i.throttle - i.brake : i.up;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = Math.cos(this.pitch);
    const f = -i.left.y, r = i.left.x;
    this.want.set(-sy * cp * f + cy * r, Math.sin(this.pitch) * f + rise * 0.8, -cy * cp * f - sy * r).multiplyScalar(sp);
    this.v.x = damp(this.v.x, this.want.x, 5, dt); this.v.y = damp(this.v.y, this.want.y, 5, dt); this.v.z = damp(this.v.z, this.want.z, 5, dt);
    const n = Math.max(1, Math.ceil((this.v.length() * dt) / 0.6)), h = dt / n;
    for (let k = 0; k < n; k++) {
      // one axis at a time, so it slides along things instead of sticking to them
      for (const a of ['x', 'z', 'y'] as const) {
        const old = this.p[a];
        this.p[a] += this.v[a] * h;
        if (this.ob.blocked(this.p.x, this.p.y, this.p.z, 0.6)) {
          this.p[a] = old;
          if (a !== 'y') {
            this.p[a] += this.v[a] * h; this.p.y += Math.abs(this.v[a]) * h * 1.2; // ride up slopes
            if (this.ob.blocked(this.p.x, this.p.y, this.p.z, 0.6)) { this.p[a] = old; this.p.y -= Math.abs(this.v[a]) * h * 1.2; this.v[a] *= 0.5; }
          } else this.v.y = Math.max(0, this.v.y);
        }
      }
    }
    this.p.x = clamp(this.p.x, -HALF + 30, HALF - 30);
    this.p.z = clamp(this.p.z, -HALF + 30, HALF - 30);
    this.p.y = clamp(this.p.y, -50, 520);
  }

  apply(c: PerspectiveCamera): void {
    c.position.copy(this.p);
    c.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    c.fov = 58;
  }
}
