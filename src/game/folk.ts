import * as THREE from 'three/webgpu';
import { Skier, Walker, type PersonId, type PersonState, type SkiEvent } from '../sim/skier';
import { angDiff, clamp, damp, smooth } from '../world/noise';
import type { World } from './world';
import { Rider, stand, type Outfit, type Pose } from './rider';

export const PEOPLE: PersonId[] = ['foot', 'ski', 'board'];
export const PERSON_NAME: Record<PersonId, string> = { foot: 'On foot', ski: 'Skis', board: 'Snowboard' };
/** Where each kit starts in a new game: x, z, heading. It moves to wherever the player is when it is put on. */
export const STANDS: Record<PersonId, [number, number, number]> = { foot: [20.5, 224.5, Math.PI], ski: [-34, -299, -1.45], board: [-32, -295.5, -1.45] };
const STAFF: Outfit = { jacketA: 0x35524a, jacketB: 0xb98a4a, pants: 0x3a3632, helmet: 0x2b3a36, lens: 0x4a3a20, boot: 0x2a2826, bootB: 0x6a4a2c };
/** Further away than this a waiting person is not drawn. */
const FAR = 170;

const UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);

/** One person: the simulation, the figure, and everything between the two. */
export class Person {
  readonly pose: Pose = stand();
  /** Body turned on the snow, without lean: used by the cameras. */
  readonly q = new THREE.Quaternion();
  /** Direction faced on the map, eased through hops and landings. */
  yaw = 0;
  /** 0 to 1, how far down in the snow after a crash. */
  fallen = 0;
  readonly mid = new THREE.Vector3();
  private off = 0;
  private last = NaN;
  private plantT = 0; private plantSide = 1; private wasEdge = 0;
  private t = 0;
  private lies = 1; private turned = 0; private sunk = 0;
  private readonly n = new THREE.Vector3(0, 1, 0);
  private readonly f = new THREE.Vector3(); private readonly r = new THREE.Vector3(); private readonly c = new THREE.Vector3();
  private readonly m = new THREE.Matrix4(); private readonly t1 = new THREE.Quaternion();

  constructor(readonly id: PersonId, readonly sim: Skier | Walker, readonly rider: Rider, private readonly w: World) {}

  get ski(): Skier | null { return this.id === 'foot' ? null : (this.sim as Skier); }
  get walker(): Walker | null { return this.id === 'foot' ? (this.sim as Walker) : null; }
  /** Forget easing, after being put somewhere else. */
  settle(): void { this.sat = 0; this.pose.sit = 0; this.off = 0; this.last = NaN; this.fallen = this.turned = this.sunk = this.pose.loose = 0; this.rider.change(0); }

  /** On the chairlift: 0 not, up to 1 when settled in the seat. */
  private sat = 0;
  seat(yaw: number, k: number): void { this.sat = k; const s = this.sim as { heading: number; v?: THREE.Vector3 }; s.heading = yaw; s.v?.set(0, 0, 0); }

  /** Dress the figure in what the simulation says. fp: 0 to 1, seen through its own eyes. */
  show(dt: number, fp: number): void {
    const p = this.pose;
    this.t += dt;
    p.time = this.t;
    p.fp = fp;
    if (this.sat > 0) {
      const root = this.rider.root, y = (this.sim as { heading: number }).heading;
      Object.assign(p, { sit: this.sat, lean: 0, tip: 0, crouch: 0.1, tuck: 0, wedge: 0, skate: 0, plant: 0, air: 0, grab: 0, twist: 0, gait: 0, left: 0, right: 0, fallen: 0, back: 0 });
      this.yaw = y; this.q.setFromAxisAngle(UP, y); root.quaternion.setFromAxisAngle(UP, y - (this.id === 'board' ? Math.PI / 2 : 0)); root.position.copy(this.sim.p); this.mid.set(this.sim.p.x, this.sim.p.y + 1.1, this.sim.p.z);
    } else if (this.walker) this.afoot(this.walker, dt); else this.riding(this.ski!, dt);
    this.rider.pose(p, dt);
    this.rider.root.updateMatrixWorld(true);
    // after a fall the body rests on the snow: no arm, hip or helmet under it, and no gap beneath
    if (this.fallen > 1e-3) {
      const gap = this.rider.clear(this.w.snow), to = gap < 0 ? -gap : -gap * this.fallen * (1 - p.loose);
      this.sunk = damp(this.sunk, to, gap + this.sunk < 0 ? 40 : 14, dt);
      this.rider.root.position.y += this.sunk; this.mid.y += this.sunk * 0.5;
      this.rider.root.updateMatrixWorld(true);
    } else this.sunk = 0;
  }

  private afoot(s: Walker, dt: number): void {
    const p = this.pose, snow = this.w.snow, root = this.rider.root, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    p.gait = s.gait; p.phase = s.phase;
    p.crouch = 0.1 + s.sunk * 0.8;
    p.tip = 0;
    const k = 1 - Math.exp(-14 * dt), h = (side: number) => s.floor !== null ? 0 : clamp(snow.height(s.p.x + fz * 0.12 * side, s.p.z - fx * 0.12 * side) - s.sunk - s.p.y, -0.25, 0.25);
    p.left += (h(1) - p.left) * k; p.right += (h(-1) - p.right) * k;
    this.yaw = s.heading;
    this.q.setFromAxisAngle(UP, s.heading);
    root.quaternion.copy(this.q);
    root.position.copy(s.p);
    this.mid.set(s.p.x, s.p.y + 1.25, s.p.z);
  }

  private riding(s: Skier, dt: number): void {
    const p = this.pose, board = this.id === 'board', way = s.switched ? -1 : 1, root = this.rider.root, down = s.down;
    // hops round, landings and getting up change the heading at once; the figure eases across
    const aim = s.facing + s.spin;
    if (!Number.isNaN(this.last)) { const d = angDiff(aim, this.last); if (Math.abs(d) > 0.9) this.off = angDiff(this.last + this.off, aim); }
    this.last = aim;
    this.off *= Math.exp(-dt * 9);
    this.yaw = aim + this.off;

    p.lean = s.lean * way; p.tip = s.tip * way; p.crouch = s.crouch; p.tuck = s.tuck;
    p.wedge = board ? 0 : s.wedge; p.skate = s.skate; p.stride = s.stride;
    // a board brakes by sliding on its heels
    if (board && s.wedge > 0.02) p.lean = p.lean * (1 - s.wedge * 0.5) - s.wedge * 0.28;
    p.air = damp(p.air, s.air ? 1 : 0, 8, dt); p.grab = s.grab;
    p.twist = damp(p.twist, s.air ? clamp(-s.controls.steer * 0.8, -1, 1) : clamp(s.charge * -s.controls.steer, -1, 1) * 0.8, 7, dt);
    p.look = damp(p.look, clamp(-s.controls.steer * 0.45, -0.6, 0.6), 4, dt);
    p.back = damp(p.back, s.switched ? 1 : 0, 6, dt);
    // touch a pole down each time the skis change edges
    if (!board) {
      if (Math.sign(s.edge) !== Math.sign(this.wasEdge) && Math.abs(s.controls.steer) > 0.25 && s.speed > 4 && !s.air) { this.plantT = 0.42; this.plantSide = Math.sign(s.controls.steer); }
      if (Math.abs(s.edge) > 0.02) this.wasEdge = s.edge;
      this.plantT = Math.max(0, this.plantT - dt);
      p.plant = this.plantSide * Math.sin(Math.min(1, this.plantT / 0.42) * Math.PI);
    }

    // ---- crash: down onto the uphill side, over and over if it was fast, then knees under and up
    const rolling = down >= 0 && s.tumble > 0 ? Math.min(1, Math.max(0, (this.turned === s.tumble ? 0 : (s.tumble - this.turned) / Math.max(dt, 1e-3)) / 7)) : 0;
    this.turned = down >= 0 ? s.tumble : 0;
    this.fallen = down < 0 ? damp(this.fallen, 0, 9, dt) : smooth(0, 0.3, down) * (1 - smooth(0.12, 0.92, s.rise));
    p.fallen = this.fallen; p.tumble = s.tumble;
    p.loose = damp(p.loose, rolling, 10, dt);
    if (down >= 0) p.crouch = Math.max(p.crouch * (1 - this.fallen), 0.95 * Math.sin(Math.PI * smooth(0.05, 1, s.rise)));

    // ---- stand it on the snow
    const n = this.n.lerp(s.n, s.air ? 1 - Math.exp(-3 * dt) : 1 - Math.exp(-20 * dt)).normalize();
    const f = this.f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    f.addScaledVector(n, -f.dot(n)).normalize();
    this.r.crossVectors(n, f);
    this.q.setFromRotationMatrix(this.m.makeBasis(this.r, n, f));
    const rq = root.quaternion.copy(this.q);
    // over the front for a front flip, whichever end leads
    if (Math.abs(s.flip) > 1e-3) rq.multiply(this.t1.setFromAxisAngle(LEFT, s.flip * way));
    if (this.fallen > 1e-3) {
      if (down >= 0) this.lies = s.lies;
      // tip over sideways, then turn about the length of the body: forwards while rolling, settled back on a hip at the end
      rq.multiply(this.t1.setFromAxisAngle(FWD, this.fallen * this.lies * 1.34)).multiply(this.t1.setFromAxisAngle(UP, this.lies * ((board ? 0.12 : 0.55) * this.fallen - s.tumble)));
    }
    // turn about the middle of the body, and lay it on the snow rather than through it
    const flat = this.fallen > 0 ? Math.abs(this.c.set(0, 1, 0).applyQuaternion(rq).dot(n)) : 1;
    const h = 0.82 * flat + 0.27 * (1 - flat);
    this.mid.copy(s.p).addScaledVector(n, h);
    root.position.copy(this.mid).addScaledVector(this.c.set(0, 1, 0).applyQuaternion(rq), -0.82);
    root.position.addScaledVector(n, 0.062);
    this.mid.addScaledVector(n, 0.22);
    // the model of the snowboarder stands sideways, left foot first
    if (board) rq.multiply(this.t1.setFromAxisAngle(UP, -Math.PI / 2));

    // ---- each leg follows its own patch of snow
    const snow = this.w.snow, on = s.air || down >= 0 ? 0 : 1, k = 1 - Math.exp(-(on ? 26 : 10) * dt), sx = board ? f.x * 0.25 : this.r.x * 0.17, sz = board ? f.z * 0.25 : this.r.z * 0.17;
    const mid = snow.height(s.p.x, s.p.z), slope = board ? -(n.x * sx + n.z * sz) / n.y : -(n.x * sx + n.z * sz) / n.y;
    const a = on * clamp(snow.height(s.p.x + sx, s.p.z + sz) - mid - slope, -0.14, 0.14), b = on * clamp(snow.height(s.p.x - sx, s.p.z - sz) - mid + slope, -0.14, 0.14);
    p.left += (a - p.left) * k; p.right += (b - p.right) * k;
  }
}

/** One player in three kits: boots, skis and snowboard. Only the one in use is on the hill. */
export class Folk {
  readonly all: Person[] = [];
  /** Best trick so far, and best time down each run, seconds. */
  best: { trick: string; points: number; runs: Record<string, number> } = { trick: '', points: 0, runs: {} };

  constructor(private readonly w: World) {}

  async load(): Promise<void> {
    const snow = this.w.snow;
    this.all.push(new Person('foot', new Walker(snow), await Rider.create('foot', STAFF), this.w));
    for (const id of ['ski', 'board'] as const) this.all.push(new Person(id, new Skier(snow, id), await Rider.create(id), this.w));
    this.w.scene.add(...this.all.map((p) => p.rider.root));
    this.home();
  }
  home(): void {
    for (const p of this.all) { p.sim.place(...STANDS[p.id]); p.sim.view = 0; p.settle(); }
    this.best = { trick: '', points: 0, runs: {} };
  }
  still(p: Person): void {
    if (p.walker) { const c = p.walker.controls; c.x = c.z = c.run = 0; } else Object.assign(p.ski!.controls, { steer: 0, push: 0, tuck: 0, brake: 0, jump: false, grab: false, stop: false });
  }
  /** Pose everyone near enough to see. inside: the one whose eyes the camera is in. */
  sync(dt: number, now: Person | null, here: Person | null, eye: THREE.Vector3, fp: number, inside: boolean, playing: boolean): void {
    for (const p of this.all) {
      const near = playing && p === here && (p === now || p.sim.p.distanceToSquared(eye) < FAR * FAR);
      p.rider.root.visible = near;
      if (!near) continue;
      p.rider.eyes = p === now && inside;
      p.show(dt, p === now ? fp : 0);
    }
  }
  save(): { people: PersonState[]; best: Folk['best'] } { return { people: this.all.map((p) => p.sim.save()), best: this.best }; }
  restore(s?: { people?: PersonState[]; best?: Partial<Folk['best']> }): void {
    for (const o of s?.people ?? []) { const p = this.all.find((x) => x.id === o.id); if (p && Array.isArray(o.p) && o.p.every(Number.isFinite) && Number.isFinite(o.heading)) { p.sim.load({ ...o, view: Math.max(0, Math.min(p.walker ? 1 : 2, o.view | 0)) }); p.settle(); } }
    if (s?.best) this.best = { trick: String(s.best.trick ?? ''), points: Number(s.best.points) || 0, runs: { ...(s.best.runs ?? {}) } };
  }
}
export type { SkiEvent, PersonId };
