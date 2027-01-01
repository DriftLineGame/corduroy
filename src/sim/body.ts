import { Quaternion, Vector3 } from 'three';

/** One spot where a machine touches the snow. unit picks the track or wheel that drives it, -1 for bare hull. */
export interface Contact { x: number; y: number; z: number; unit: number; /** Turns with the wheel. -1: turns the other way, as the back wheels of a loader do. */ steer?: boolean | -1; mu?: number;
  /** Wheel radius: the ground is felt under the whole tyre, not just its lowest point. */
  wheel?: number;
  /** Half the length of stiff track this spot stands for: it bridges hollows and rides on the highest snow under it. */
  belt?: number;
  /** Half the width of the track: its whole width carries it, not just the middle. */
  broad?: number;
  /** Part of the roof or upper sides: only felt once the machine leans. */
  top?: boolean }

export interface BodySpec {
  mass: number;
  com: [number, number, number];
  inertia: [number, number, number]; // about x (pitch), y (yaw), z (roll)
  contacts: Contact[];
  /** Static spring squash, metres, and damping ratio. */
  squash: number;
  damping: number;
  units: number;
  unitMass: number;
  /** Grip along and across, multiplied by the surface's grip. */
  gripLong: number;
  gripSide: number;
  /** Drag per metre of sinkage and base rolling drag. */
  sinkDrag: number;
  roll: number;
  /** How hard it stays level with the slope under it, in machine weights times metres. */
  level: number;
}

export interface Surface {
  /** Height the machine rides on, after sinking in. */
  height(x: number, z: number): number;
  /** Upward surface normal. */
  normal(x: number, z: number, out: Vector3): void;
  sink(x: number, z: number): number;
  /** 1 is packed snow; ice is far less, bare asphalt more. */
  grip(x: number, z: number): number;
  /** How well an edge can dig in against a sideways slide, 0 on ice or bare ground to 1 in a good bed of snow. */
  dig?(x: number, z: number): number;
}

const G = 9.81;

/**
 * A rigid body riding on springs over the snow. Every contact has a bristle that
 * bends before it slips, so machines hold still on a slope and slide when grip runs out.
 */
export class Body {
  readonly p = new Vector3();
  readonly q = new Quaternion();
  readonly v = new Vector3();
  readonly w = new Vector3();
  readonly unitV: Float64Array;
  /** Net push from the ground on each track or wheel in the last step, newtons. */
  readonly unitF: Float64Array;
  /** Per contact: normal load, squash, slip speed. */
  readonly load: Float64Array;
  readonly pen: Float64Array;
  readonly slip: Float64Array;
  private readonly bf: Float64Array;
  private readonly bs: Float64Array;
  readonly force = new Vector3();
  readonly torque = new Vector3();
  steer = 0;
  /** How far it has slid sideways into the snow beside it, metres, and how hard that ridge holds, 0 to 1. Rolling on leaves the ridge behind. */
  ridge = 0; bite = 0;
  /** Set for a track or wheel whose brake is holding it still. */
  readonly locked: Uint8Array;
  /** Share of contacts on the ground, 0 to 1. */
  grounded = 0;
  private readonly r = new Vector3(); private readonly P = new Vector3(); private readonly n = new Vector3();
  private readonly f = new Vector3(); private readonly s = new Vector3(); private readonly vp = new Vector3();
  private readonly F = new Vector3(); private readonly t = new Vector3(); private readonly qi = new Quaternion();
  private readonly com = new Vector3();
  private readonly dq = new Quaternion();
  readonly forward = new Vector3(); readonly up = new Vector3();

  constructor(readonly spec: BodySpec) {
    const n = spec.contacts.length;
    this.unitV = new Float64Array(spec.units);
    this.unitF = new Float64Array(spec.units);
    this.locked = new Uint8Array(spec.units);
    this.load = new Float64Array(n); this.pen = new Float64Array(n); this.slip = new Float64Array(n);
    this.bf = new Float64Array(n); this.bs = new Float64Array(n);
    this.com.fromArray(spec.com);
  }

  /** Set the model origin (track bottom, middle of the machine) and heading, resting on the snow. */
  place(x: number, z: number, heading: number, s: Surface): void {
    const n = this.n, m = this.spec.contacts;
    let hi = -Infinity;
    s.normal(x, z, n);
    const f = this.f.set(Math.sin(heading), 0, Math.cos(heading));
    f.addScaledVector(n, -f.dot(n)).normalize();
    this.setAxes(n, f);
    for (const c of m) {
      if (c.unit < 0) continue;
      this.r.set(c.x, c.y, c.z).applyQuaternion(this.q);
      hi = Math.max(hi, s.height(x + this.r.x, z + this.r.z) - this.r.y);
    }
    this.p.set(x, hi, z).add(this.t.copy(this.com).applyQuaternion(this.q));
    this.v.set(0, 0, 0); this.w.set(0, 0, 0);
    this.unitV.fill(0); this.bf.fill(0); this.bs.fill(0); this.ridge = this.bite = 0;
  }

  /** Hold it still in an exact place: its model origin at p, turned by q. */
  pose(p: Vector3, q: Quaternion): void {
    this.q.copy(q); this.p.copy(p).add(this.t.copy(this.com).applyQuaternion(this.q));
    this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.unitV.fill(0); this.bf.fill(0); this.bs.fill(0);
  }

  private setAxes(up: Vector3, fwd: Vector3): void {
    const x = this.t.crossVectors(up, fwd);
    const m00 = x.x, m10 = x.y, m20 = x.z, m01 = up.x, m11 = up.y, m21 = up.z, m02 = fwd.x, m12 = fwd.y, m22 = fwd.z;
    const tr = m00 + m11 + m22;
    if (tr > 0) { const k = 0.5 / Math.sqrt(tr + 1); this.q.set((m21 - m12) * k, (m02 - m20) * k, (m10 - m01) * k, 0.25 / k); }
    else if (m00 > m11 && m00 > m22) { const k = 2 * Math.sqrt(1 + m00 - m11 - m22); this.q.set(0.25 * k, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k); }
    else if (m11 > m22) { const k = 2 * Math.sqrt(1 + m11 - m00 - m22); this.q.set((m01 + m10) / k, 0.25 * k, (m12 + m21) / k, (m02 - m20) / k); }
    else { const k = 2 * Math.sqrt(1 + m22 - m00 - m11); this.q.set((m02 + m20) / k, (m12 + m21) / k, 0.25 * k, (m10 - m01) / k); }
    this.q.normalize();
  }

  /** World position of a point given in model space. */
  at(x: number, y: number, z: number, out: Vector3): Vector3 {
    return out.set(x, y, z).sub(this.com).applyQuaternion(this.q).add(this.p);
  }

  get heading(): number {
    this.axes();
    return Math.atan2(this.forward.x, this.forward.z);
  }

  /** Speed along the machine's nose. */
  get speed(): number {
    this.axes();
    return this.v.dot(this.forward);
  }

  axes(): void {
    this.forward.set(0, 0, 1).applyQuaternion(this.q);
    this.up.set(0, 1, 0).applyQuaternion(this.q);
  }

  /** Add an outside force (blade load, collisions) at a world point for the next step. */
  push(f: Vector3, at: Vector3): void {
    this.force.add(f);
    this.torque.add(this.t.copy(at).sub(this.p).cross(f));
  }

  /**
   * Suspension, weight and a careful driver, all in one: past a small lean the machine is pushed back in line with the slope it is on.
   * Small bumps still rock it freely. On its side or roof it rolls back onto its wheels.
   */
  private level(s: Surface, T: Vector3, touched: number): void {
    const sp = this.spec, f = this.forward, up = this.up, n = this.n, a = this.s, g = this.t.set(0, 0, 0);
    for (const [d, e] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) { s.normal(this.p.x + d, this.p.z + e, n); g.add(n); }
    g.normalize();
    a.crossVectors(up, g);
    const c = up.dot(g), sin = a.length(), lean = Math.atan2(sin, c);
    if (lean < 0.12) return;
    if (sin < 0.05) a.copy(f); else a.divideScalar(sin);
    const roll = a.dot(f), push = sp.mass * G * sp.level * Math.min(1, (lean - 0.12) * 1.9) * (touched ? 1 : 0.25);
    // rolling over is held far harder than nosing up a bank
    T.addScaledVector(a, push * 0.35).addScaledVector(f, push * 0.65 * roll);
    const w = this.w.dot(f);
    T.addScaledVector(f, -w * sp.inertia[2] * 5 * Math.min(1, (lean - 0.12) * 4));
  }

  /** Measure how deep every contact is without moving, for a machine that is carried along a path. */
  feel(s: Surface): void {
    this.spec.contacts.forEach((c, i) => { const p = this.at(c.x, c.y, c.z, this.P); this.pen[i] = c.top ? 0 : s.height(p.x, p.z) - p.y; });
  }

  step(dt: number, s: Surface, drive: (unit: number, v: number) => number): void {
    const sp = this.spec, cs = sp.contacts, n = cs.length;
    this.axes();
    const F = this.F.set(0, -sp.mass * G, 0).add(this.force);
    const T = this.torque;
    const wheels = cs.reduce((a, c) => a + (c.unit >= 0 && c.y < 0.1 ? 1 : 0), 0);
    const k = (sp.mass * G) / (wheels * sp.squash), c = 2 * sp.damping * Math.sqrt(k * (sp.mass / wheels));
    const kb = (sp.mass / wheels) * 260, cb = (sp.mass / wheels) * 22;
    this.unitF.fill(0);
    let touching = 0, touched = 0;
    const cSt = Math.cos(this.steer), sSt = Math.sin(this.steer);
    const side = this.s;
    // a sideways slide shoves up snow beside the tracks or tyres: it gives a little, then catches
    const vs0 = this.v.dot(side.crossVectors(this.up, this.forward)), vf0 = Math.abs(this.v.dot(this.forward));
    this.ridge = Math.max(-0.5, Math.min(0.5, (this.ridge + vs0 * dt) * Math.exp(-(vf0 * dt) / 2.2)));
    const packed = Math.min(1, Math.abs(this.ridge) / 0.22);
    this.bite = this.grounded ? packed * packed * (3 - 2 * packed) : 0;
    for (let i = 0; i < n; i++) {
      const ct = cs[i];
      const r = this.r.set(ct.x, ct.y, ct.z).sub(this.com).applyQuaternion(this.q);
      const P = this.P.copy(this.p).add(r);
      let h = s.height(P.x, P.z);
      if (ct.wheel) {
        const hx = this.forward.x, hz = this.forward.z, R = ct.wheel;
        for (let e = -2; e <= 2; e++) if (e) {
          const d = e * R * 0.36, y = s.height(P.x + hx * d, P.z + hz * d) - (R - Math.sqrt(R * R - d * d));
          if (y > h) h = y;
        }
      }
      if (ct.belt) {
        const f = this.forward, slope = f.y / Math.max(0.2, Math.hypot(f.x, f.z));
        for (let e = -2; e <= 2; e++) if (e) {
          const d = (e * ct.belt) / 2, y = s.height(P.x + f.x * d, P.z + f.z * d) - slope * d;
          if (y > h) h = y;
        }
        if (ct.broad) {
          // the high side of a cross slope or a ridge under one edge of the belt
          const L = this.s.crossVectors(this.up, f), tilt = L.y / Math.max(0.2, Math.hypot(L.x, L.z));
          for (const d of [-ct.broad, ct.broad]) { const y = s.height(P.x + L.x * d, P.z + L.z * d) - tilt * d; if (y > h) h += (y - h) * 0.7; }
        }
      }
      s.normal(P.x, P.z, this.n);
      const pen = (h - P.y) * this.n.y;
      this.pen[i] = pen;
      if (pen <= 0 || (ct.top && this.up.y > 0.85)) { this.load[i] = 0; this.bf[i] = this.bs[i] = 0; this.slip[i] = 0; continue; }
      const vp = this.vp.copy(this.w).cross(r).add(this.v);
      const vn = vp.dot(this.n);
      const N = Math.min(sp.mass * G * 1.5, Math.max(0, k * pen - c * vn));
      this.load[i] = N;
      touched++;
      if (ct.unit >= 0) touching++;
      const f = this.f.copy(this.forward);
      side.crossVectors(this.up, this.forward);
      if (ct.steer) f.multiplyScalar(cSt).addScaledVector(side, ct.steer === -1 ? -sSt : sSt);
      f.addScaledVector(this.n, -f.dot(this.n)).normalize();
      side.crossVectors(this.n, f);
      const vf = vp.dot(f), vs = vp.dot(side);
      const u = ct.unit;
      const slipF = u >= 0 ? vf - this.unitV[u] : vf;
      this.slip[i] = slipF;
      this.bf[i] += slipF * dt;
      this.bs[i] += vs * dt;
      const g = s.grip(P.x, P.z) * (ct.mu ?? 1);
      let ff = -(kb * this.bf[i] + cb * slipF), fs = -(kb * this.bs[i] + cb * vs);
      // what is not sliding holds better than what is
      const hold = 1 + 0.35 * Math.max(0, 1 - Math.hypot(slipF, vs) / 0.12);
      const lf = Math.max(1, N * g * sp.gripLong * hold), ls = Math.max(1, N * (g * sp.gripSide * hold + (u >= 0 && vs0 * this.ridge >= 0 ? this.bite * Math.max(0, 0.98 - sp.gripSide) * (s.dig?.(P.x, P.z) ?? 0) : 0)));
      const over = Math.hypot(ff / lf, fs / ls);
      if (over > 1) {
        ff /= over; fs /= over;
        // the bristle keeps only what grip can hold
        this.bf[i] = Math.max(-lf / kb, Math.min(lf / kb, -ff / kb));
        this.bs[i] = Math.max(-ls / kb, Math.min(ls / kb, -fs / kb));
      }
      if (u >= 0) this.unitF[u] += ff;
      const drag = -N * (sp.roll + s.sink(P.x, P.z) * sp.sinkDrag) * Math.max(-1, Math.min(1, vf / 0.5));
      const fx = f.x * (ff + drag) + side.x * fs + this.n.x * N, fy = f.y * (ff + drag) + side.y * fs + this.n.y * N, fz = f.z * (ff + drag) + side.z * fs + this.n.z * N;
      F.x += fx; F.y += fy; F.z += fz;
      T.x += r.y * fz - r.z * fy; T.y += r.z * fx - r.x * fz; T.z += r.x * fy - r.y * fx;
    }
    this.grounded = touching / Math.max(1, wheels);
    this.level(s, T, touched);
    for (let u = 0; u < sp.units; u++) {
      if (this.locked[u]) { this.unitV[u] = 0; continue; }
      this.unitV[u] += ((drive(u, this.unitV[u]) - this.unitF[u]) * dt) / sp.unitMass;
    }
    this.v.addScaledVector(F, dt / sp.mass);
    const tl = T.applyQuaternion(this.qi.copy(this.q).conjugate());
    const wl = this.w.applyQuaternion(this.qi);
    wl.x += (tl.x / sp.inertia[0]) * dt; wl.y += (tl.y / sp.inertia[1]) * dt; wl.z += (tl.z / sp.inertia[2]) * dt;
    wl.multiplyScalar(Math.exp(-0.5 * dt)).applyQuaternion(this.q);
    this.p.addScaledVector(this.v, dt);
    const h = dt / 2;
    this.dq.set(this.w.x * h, this.w.y * h, this.w.z * h, 0).multiply(this.q);
    this.q.set(this.q.x + this.dq.x, this.q.y + this.dq.y, this.q.z + this.dq.z, this.q.w + this.dq.w).normalize();
    this.force.set(0, 0, 0);
    this.torque.set(0, 0, 0);
  }
}
