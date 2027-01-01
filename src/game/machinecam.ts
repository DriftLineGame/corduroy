import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { clamp, damp, angDiff } from '../world/noise';
import type { Input } from '../input/input';
import type { Machine } from '../sim/machines';
import type { MachineView } from '../vehicles/view';
import type { Obstacles } from './obstacles';
import type { Settings } from './settings';

/** Chase, cab, tool and orbit cameras for whichever machine is being driven. */
export class MachineCam {
  private yaw = 0;
  private pitch = 0;
  private idle = 0;
  private dist = 9;
  private head = 0;
  private readonly at = new Vector3();
  private readonly eye = new Vector3();
  private readonly dir = new Vector3();
  private readonly q = new Quaternion();
  private readonly look = new Matrix4();
  private readonly shake = new Vector3();
  private t = 0;
  private fresh = true;
  /** 0 sitting back, 1 leaning forward to watch the blade. */
  private lean = 0;

  constructor(private readonly ob: Obstacles) {}

  reset(): void { this.yaw = this.pitch = 0; this.fresh = true; }

  /** Extra metres back while something long is behind the truck. */
  tow = 0;
  update(dt: number, cam: PerspectiveCamera, m: Machine, v: MachineView, i: Input, s: Settings): void {
    const inv = s.invertY ? -1 : 1, view = v.views[m.view];
    const lx = i.right.x * dt * 2.3 * s.look + i.mouse.x * 0.0024 * s.look, ly = (i.right.y * dt * 1.7 * s.look + i.mouse.y * 0.0024 * s.look) * inv;
    this.yaw -= lx;
    this.pitch -= ly;
    this.idle = lx || ly ? 0 : this.idle + dt;
    this.t += dt;
    if (this.fresh) { this.head = m.body.heading; this.at.copy(m.body.p); this.dist = v.chase.dist; }
    if (view.kind === 'chase' || view.kind === 'orbit') {
      const orbit = view.kind === 'orbit';
      // look returns to centre by itself once the machine is moving
      if (!orbit && s.recentre && this.idle > 1.2 && Math.abs(m.speed) > 1) { this.yaw = damp(angDiff(this.yaw, 0), 0, 1.6, dt); this.pitch = damp(this.pitch, 0, 1.6, dt); }
      this.pitch = clamp(this.pitch, orbit ? -1.2 : -0.9, 0.42);
      if (!orbit) this.head += angDiff(m.body.heading, this.head) * (1 - Math.exp(-3.2 * dt));
      const k = 1 - Math.exp(-14 * dt);
      this.at.lerp(m.body.p, this.fresh ? 1 : k);
      // the camera also must not lag far behind when moving fast
      this.at.addScaledVector(m.body.v, dt * (1 - k));
      const h = this.head + this.yaw + Math.PI, p = -(orbit ? 0.16 : (v.chase.tip ?? 0.27)) + this.pitch;
      this.dir.set(Math.sin(h) * Math.cos(p), -Math.sin(p), Math.cos(h) * Math.cos(p));
      const base = this.eye.copy(this.at);
      base.y += v.chase.up;
      // far enough back that the fresh stripe behind a tiller is in the picture
      const aft = orbit ? 0 : (v.chase.back ?? 0) * Math.max(0, Math.cos(this.yaw));
      base.x -= Math.sin(this.head) * aft; base.z -= Math.cos(this.head) * aft; if (aft) base.y = Math.max(base.y - m.body.forward.y * aft, this.ob.floor(base.x, base.z) + 1);
      const want = (orbit ? v.chase.dist * 1.15 : v.chase.dist) * s.back + this.tow + Math.abs(m.speed) * 0.12;
      let d = 2.2;
      for (; d < want; d += 0.4) if (this.ob.blocked(base.x + this.dir.x * d, base.y + this.dir.y * d, base.z + this.dir.z * d, 0.45)) break;
      d = Math.min(want, Math.max(2.2, d - 0.4));
      this.dist = this.fresh || d < this.dist ? d : damp(this.dist, d, 2.5, dt);
      cam.position.copy(base).addScaledVector(this.dir, this.dist);
      // last resort when the machine itself is against a wall or tree
      const ground = this.ob.floor(cam.position.x, cam.position.z) + 0.5;
      if (cam.position.y < ground) cam.position.y = ground;
      cam.up.set(0, 1, 0);
      cam.lookAt(base);
      cam.fov = 52 + s.wide;
    } else {
      const lim = view.kind === 'cab' ? 2.4 : 1.2;
      this.yaw = clamp(this.yaw, -lim, lim);
      this.pitch = clamp(this.pitch, -0.9, 0.7);
      if (s.recentre && this.idle > 2.5 && Math.abs(m.speed) > 1) { this.yaw = damp(this.yaw, 0, 1.5, dt); this.pitch = damp(this.pitch, 0, 1.5, dt); }
      // with the blade down the driver leans in to see over the dash
      this.lean = damp(this.lean, view.kind === 'cab' && m.blade.isDown ? 1 : 0, this.fresh ? 1e3 : 3, dt || 1e-3);
      const [ly2, lz] = v.lean;
      m.body.at(view.at![0], view.at![1] + ly2 * this.lean, view.at![2] + lz * this.lean, cam.position);
      const h = view.yaw! + this.yaw, p = view.pitch! + this.pitch - 0.16 * this.lean;
      this.dir.set(Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p));
      this.look.lookAt(this.eye.set(0, 0, 0), this.dir, this.shake.set(0, 1, 0));
      this.q.setFromRotationMatrix(this.look);
      cam.quaternion.copy(m.body.q).multiply(this.q);
      cam.fov = view.fov! + s.wide;
      if (!s.reduceMotion) {
        // engine buzz and track clatter
        const a = (0.0012 + 0.0022 * m.strain + 0.0014 * Math.min(1, Math.abs(m.speed) / 5)) * v.rough;
        cam.position.y += Math.sin(this.t * 61) * a + Math.sin(this.t * 37) * a;
        cam.position.x += Math.sin(this.t * 47) * a * 0.6;
      }
    }
    this.fresh = false;
  }
}
