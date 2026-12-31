import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { shadowStandIns } from '../render/casters';
import { clamp, lerp, smooth } from '../world/noise';
import { model } from '../render/assets';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

/** Palette slots, in the order tools/blender/rider.py writes them. */
export const SLOTS = ['skin', 'jacketA', 'jacketB', 'pants', 'trim', 'glove', 'helmet', 'lens', 'frame', 'boot', 'bootB', 'metal', 'gearA', 'gearB', 'dark', 'base'] as const;
export type Outfit = Partial<Record<(typeof SLOTS)[number], number>>;
const BASE: Record<(typeof SLOTS)[number], number> = {
  skin: 0xb98568, jacketA: 0x1f6480, jacketB: 0xd9a433, pants: 0x262b33, trim: 0x15171a, glove: 0x24262a, helmet: 0xe4e1da, lens: 0xc9641f, frame: 0x17191c, boot: 0x33373d, bootB: 0xb23c22, metal: 0xa9adb1, gearA: 0xb8371f, gearB: 0xe8e4da, dark: 0x141517, base: 0x1a1b1d,
};
const BOARD: Outfit = { jacketA: 0x96382f, jacketB: 0x2b3642, pants: 0x857557, helmet: 0x2c3036, lens: 0x2f8f96, boot: 0x4a4038, bootB: 0x20201f, gearA: 0xd6a93c, gearB: 0x285560 };
const ROUGH = [0.55, 0.66, 0.66, 0.76, 0.5, 0.6, 0.3, 0.07, 0.4, 0.36, 0.4, 0.3, 0.24, 0.26, 0.6, 0.3];

export type RiderKind = 'foot' | 'ski' | 'board';

/** Everything a pose depends on. The simulation fills it in every frame. */
export interface Pose {
  /** Whole-body lean from the snow's normal, radians, + to the right of travel, and + forward. */
  lean: number; tip: number;
  /** 0 standing, 1 deep. */
  crouch: number;
  tuck: number;
  /** Snowplow, 0 to 1. */
  wedge: number;
  /** Skating on the flat: amount, and where in the stride. */
  skate: number; stride: number;
  /** Pole plant, -1 left to 1 right. */
  plant: number;
  /** In the air, holding a grab, and how hard the body is winding a spin. */
  air: number; grab: number; twist: number;
  /** Snow height under each foot, from the middle, metres. */
  left: number; right: number;
  /** Turn the head, + left. */
  look: number;
  /** Riding backwards (snowboard): the head looks over the other shoulder. */
  back: number;
  /** Lying after a fall, 0 to 1, and how far round it has tumbled. */
  fallen: number; tumble: number;
  /** On foot: 0 standing, 1 walking, 2 running, and half steps taken. */
  gait: number; phase: number;
  /** First person: hold the hands up where the eyes can see them. */
  fp: number;
  time: number;
  /** Sitting: 0 not, 1 on the chairlift, 2 astride the snowmobile, with the handlebar turned by bars. */
  sit: number; bars: number;
}
export const stand = (): Pose => ({ lean: 0, tip: 0, crouch: 0.15, tuck: 0, wedge: 0, skate: 0, stride: 0, plant: 0, air: 0, grab: 0, twist: 0, left: 0, right: 0, look: 0, back: 0, fallen: 0, tumble: 0, gait: 0, phase: 0, fp: 0, time: 0, sit: 0, bars: 0 });

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1), RIGHT = new THREE.Vector3(1, 0, 0);
// scratch space, handed out in turn, so posing never makes garbage
const VS = Array.from({ length: 256 }, V), QS = Array.from({ length: 64 }, () => new THREE.Quaternion());
let vi = 0, qi = 0;
const v3 = (x = 0, y = 0, z = 0) => VS[vi++ & 255].set(x, y, z);
const cp = (a: THREE.Vector3) => VS[vi++ & 255].copy(a);
const q4 = () => QS[qi++ & 63];

/** Boot sole height above the running surface. */
const SOLE = 0.062;
interface Side { x: number; i: number; shoulder: string; upperarm: string; forearm: string; hand: string; thigh: string; shin: string; foot: string; arm1: number; arm2: number; leg1: number; leg2: number }

/**
 * A skinned skier, snowboarder or walker posed by inverse kinematics, so legs can follow snow and turns
 * instead of playing canned clips. Model space: +Z is the way they face, feet at the origin.
 */
export class Rider {
  readonly root = new THREE.Group();
  private readonly bones = new Map<string, THREE.Bone>();
  private readonly restQ = new Map<string, THREE.Quaternion>();
  private readonly restI = new Map<string, THREE.Quaternion>();
  private readonly restP = new Map<string, THREE.Vector3>();
  private readonly dir = new Map<string, THREE.Vector3>();
  private readonly world = new Map<string, THREE.Quaternion>();
  private readonly palette: THREE.Color[];
  private readonly t3 = V(); private readonly t4 = V(); private readonly t5 = V();
  private readonly q1 = new THREE.Quaternion(); private readonly q2 = new THREE.Quaternion();
  private readonly mA = new THREE.Matrix4(); private readonly mB = new THREE.Matrix4();
  private readonly sides: Side[];
  /** Where each hand goes from its shoulder, which way it points, and where the elbow hangs. */
  private readonly hands = [0, 1].map(() => ({ off: V(), dir: V(), front: V(), pole: V() }));
  private readonly feet = [V(), V()];
  private readonly turn = [new THREE.Quaternion(), new THREE.Quaternion()];
  private readonly hipP = V(); private readonly headP = V();
  /** A pose being faded out: every bone as it was. */
  private readonly old: { b: THREE.Bone; q: THREE.Quaternion }[] = [];
  private readonly oldHip = V();
  private fade = 0;
  private skin: THREE.SkinnedMesh | null = null;
  private whole: THREE.BufferGeometry | null = null;
  private headless: THREE.BufferGeometry | null = null;

  private constructor(scene: THREE.Object3D, readonly kind: RiderKind, outfit: Outfit) {
    const s = clone(scene);
    this.root.add(s);
    const look = { ...BASE, ...(kind === 'board' ? BOARD : {}), ...outfit };
    this.palette = SLOTS.map((k) => new THREE.Color(look[k]));
    s.updateMatrixWorld(true);
    s.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone, q = b.getWorldQuaternion(new THREE.Quaternion());
        this.bones.set(b.name, b);
        this.restQ.set(b.name, q); this.restI.set(b.name, q.clone().invert());
        this.restP.set(b.name, b.getWorldPosition(V()));
        this.world.set(b.name, q.clone());
        this.old.push({ b, q: new THREE.Quaternion() });
      }
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.material = this.material(m.material as THREE.MeshStandardMaterial);
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        this.skin = m;
      }
    });
    for (const [n, q] of this.restQ) this.dir.set(n, V().set(0, 1, 0).applyQuaternion(q));
    this.sides = (['L', 'R'] as const).map((k, i) => {
      const n = (b: string) => this.key(`${b}.${k}`);
      return { x: i ? -1 : 1, i, shoulder: n('shoulder'), upperarm: n('upperarm'), forearm: n('forearm'), hand: n('hand'), thigh: n('thigh'), shin: n('shin'), foot: n('foot'), arm1: this.len(n('upperarm'), n('forearm')), arm2: this.len(n('forearm'), n('hand')), leg1: this.len(n('thigh'), n('shin')), leg2: this.len(n('shin'), n('foot')) };
    });
    const m = this.skin!;
    if (kind === 'foot') m.geometry = this.without(m, 'gear');
    this.whole = m.geometry;
    this.headless = this.without(m, 'head');
  }

  /** A mesh of this figure without skis, poles and bindings. */
  bare(m: THREE.SkinnedMesh): THREE.BufferGeometry { return this.without(m, 'gear'); }
  /** Without shadow stand-ins, for posing the crowd. */
  static raw(scene: THREE.Object3D, kind: RiderKind): Rider { return new Rider(scene, kind, {}); }
  get mesh(): THREE.SkinnedMesh { return this.skin!; }

  static async create(kind: RiderKind, outfit: Outfit = {}): Promise<Rider> {
    const r = new Rider((await model(kind === 'board' ? 'boarder' : 'skier')).scene, kind, outfit);
    await shadowStandIns(r.root);
    return r;
  }

  /** First person leaves out the head and collar, which would fill the view. The shadow keeps them. */
  set eyes(on: boolean) { this.skin!.geometry = on ? this.headless! : this.whole!; }

  /** The same mesh with some whole pieces left out: skis, poles and bindings, or the head and collar. */
  private without(m: THREE.SkinnedMesh, what: 'gear' | 'head'): THREE.BufferGeometry {
    const g = m.geometry, idx = g.index!, pos = g.getAttribute('position'), sl = g.getAttribute('uv1'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), names = m.skeleton.bones.map((b) => b.name);
    // join corners that share a place, then find the separate pieces
    const n = pos.count, up = new Int32Array(n).map((_, i) => i), at = new Map<string, number>(), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    const p = V(), y = new Float32Array(n), z = new Float32Array(n);
    m.updateMatrixWorld(true);
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos as THREE.BufferAttribute, i);
      const k = `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`, o = at.get(k);
      if (o === undefined) at.set(k, i); else up[root(i)] = root(o);
      m.getVertexPosition(i, p); p.applyMatrix4(m.matrixWorld); y[i] = p.y; z[i] = p.z;
    }
    for (let i = 0; i < idx.count; i += 3) { const a = root(idx.getX(i)); up[root(idx.getX(i + 1))] = a; up[root(idx.getX(i + 2))] = a; }
    const low = new Map<number, number>(), front = new Map<number, [number, number]>();
    for (let i = 0; i < n; i++) { const r = root(i), f = front.get(r) ?? [9, -9]; low.set(r, Math.min(low.get(r) ?? 9, y[i])); f[0] = Math.min(f[0], z[i]); f[1] = Math.max(f[1], z[i]); front.set(r, f); }
    const main = (i: number) => { let b = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, b)) b = k; return names[si.getComponent(i, b)]; };
    const slot = (i: number) => SLOTS[Math.min(15, Math.floor(sl.getX(i) * 16))];
    const collar = this.restP.get('neck')!.y - 0.03;
    const drop = (i: number) => {
      const b = main(i), s = slot(i);
      if (what === 'head') return b === 'head' || b === 'neck' || (b === 'chest' && y[i] > collar);
      if (s === 'gearA' || s === 'base') return true;
      if (b.startsWith('hand')) return s === 'gearB' || s === 'dark' || s === 'metal';
      if (!b.startsWith('foot') || s === 'boot' || s === 'bootB' || s === 'pants') return false;
      const r = root(i), f = front.get(r)!;
      return low.get(r)! < -0.012 || f[0] > 0.17 || f[1] < -0.10;
    };
    const keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (!drop(a) && !(what === 'head' && (drop(b) || drop(c)))) keep.push(a, b, c); }
    const out = new THREE.BufferGeometry();
    for (const k in g.attributes) out.setAttribute(k, g.getAttribute(k));
    out.setIndex(keep);
    out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
    return out;
  }

  private material(src: THREE.MeshStandardMaterial): THREE.Material {
    const { uv, uniformArray, int, texture, normalMap, float, mix, vec3, smoothstep, normalWorldGeometry } = TSL;
    const m = new THREE.MeshStandardNodeMaterial();
    const cols = uniformArray(this.palette), ro = uniformArray(ROUGH);
    const slot = int(uv(1).x.mul(16));
    const orm = src.roughnessMap ? texture(src.roughnessMap, uv()) : vec3(1, 0.5, 0);
    const c = cols.element(slot);
    // cloth creases collect shade, and light catches the raised folds
    m.colorNode = c.mul(mix(float(0.62), float(1.06), orm.r));
    m.roughnessNode = ro.element(slot).add(orm.g.sub(0.5).mul(0.15)).clamp(0.04, 1);
    m.metalnessNode = slot.equal(11).select(float(0.85), slot.equal(7).select(float(0.35), float(0)));
    m.aoNode = orm.r;
    if (src.normalMap) m.normalNode = normalMap(texture(src.normalMap, uv()), 1.35);
    void smoothstep; void normalWorldGeometry;
    return m;
  }

  bone(n: string): THREE.Bone {
    const b = this.bones.get(n) ?? this.bones.get(n.replace('.', ''));
    if (!b) throw new Error(`rider has no bone ${n}`);
    return b;
  }
  private key(n: string): string { return this.bones.has(n) ? n : n.replace('.', ''); }
  private len(a: string, b: string): number { return this.restP.get(a)!.distanceTo(this.restP.get(b)!); }

  /** Eyes, in model space, after the last pose. */
  eye(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0.10, 0.10).applyQuaternion(this.q1.copy(this.world.get('head')!).multiply(this.restI.get('head')!)).add(this.headP);
  }

  private basis(m: THREE.Matrix4, y: THREE.Vector3, z: THREE.Vector3): void {
    const yy = this.t3.copy(y).normalize(), x = this.t4.crossVectors(yy, z).normalize(), zz = this.t5.crossVectors(x, yy);
    m.makeBasis(x, yy, zz);
  }
  /** Point a bone along d, keeping its front (rest +Z) as close as possible to f. */
  private aim(k: string, d: THREE.Vector3, f: THREE.Vector3): void {
    this.basis(this.mA, this.dir.get(k)!, FWD);
    this.q1.setFromRotationMatrix(this.mA).invert();
    this.basis(this.mB, d, f);
    this.q2.setFromRotationMatrix(this.mB).multiply(this.q1);
    this.set(k, this.q2.multiply(this.restQ.get(k)!));
  }
  /** Give a bone a model-space rotation. Parents must be set first. */
  private set(k: string, q: THREE.Quaternion): void {
    const b = this.bones.get(k)!, w = this.world.get(k)!.copy(q), p = b.parent && this.world.get(b.parent.name);
    if (p) b.quaternion.copy(p).invert().multiply(w); else b.quaternion.copy(w);
  }
  /** Two-bone reach: upper joint at a, target c, bend toward pole. */
  private reach(upper: string, lower: string, a: THREE.Vector3, c: THREE.Vector3, pole: THREE.Vector3, front: THREE.Vector3, l1: number, l2: number): void {
    const d = cp(c).sub(a), L = clamp(d.length(), 0.12, (l1 + l2) * 0.999);
    d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const p = cp(pole).addScaledVector(d, -pole.dot(d)).normalize(), mid = cp(a).addScaledVector(d, x).addScaledVector(p, h);
    this.aim(upper, cp(mid).sub(a), front);
    this.aim(lower, cp(a).addScaledVector(d, L).sub(mid), front);
  }
  /** Where a child joint ends up after its parent has been posed. */
  private joint(pk: string, at: THREE.Vector3, ck: string): THREE.Vector3 {
    return cp(this.restP.get(ck)!).sub(this.restP.get(pk)!).applyQuaternion(this.restI.get(pk)!).applyQuaternion(this.world.get(pk)!).add(at);
  }

  /** Set the hips, spine and head. Returns where the chest is. */
  private torso(hips: THREE.Vector3, spine: THREE.Vector3, front: THREE.Vector3, headFront: THREE.Vector3, up = UP, headUp = 0.6): THREE.Vector3 {
    this.hipP.copy(hips);
    this.bones.get('hips')!.position.copy(hips).sub(this.restP.get('root')!).applyQuaternion(this.restI.get('root')!);
    this.aim('hips', cp(spine).lerp(up, 0.35).normalize(), front);
    const sp = this.joint('hips', hips, 'spine');
    this.aim('spine', spine, front);
    const ch = this.joint('spine', sp, 'chest'), cd = cp(spine).addScaledVector(front, 0.16).normalize();
    this.aim('chest', cd, front);
    const nk = this.joint('chest', ch, 'neck'), nd = cp(cd).lerp(up, 0.55).normalize();
    this.aim('neck', nd, headFront);
    this.headP.copy(this.joint('neck', nk, 'head'));
    this.aim('head', nd.lerp(up, headUp).normalize(), headFront);
    return ch;
  }
  private arms(chest: THREE.Vector3, front: THREE.Vector3): void {
    for (const s of this.sides) {
      const h = this.hands[s.i], cq = q4().copy(this.world.get('chest')!).multiply(this.restI.get('chest')!);
      this.set(s.shoulder, cq.multiply(this.restQ.get(s.shoulder)!));
      const up = this.joint(s.shoulder, this.joint('chest', chest, s.shoulder), s.upperarm);
      this.reach(s.upperarm, s.forearm, up, cp(up).add(h.off), h.pole, front, s.arm1, s.arm2);
      this.aim(s.hand, h.dir, h.front);
    }
  }
  private legs(hips: THREE.Vector3, bend: (s: Side) => THREE.Vector3, stiff = false): void {
    for (const s of this.sides) {
      this.reach(s.thigh, s.shin, this.joint('hips', hips, s.thigh), this.feet[s.i], bend(s), FWD, s.leg1, s.leg2);
      if (stiff) {
        // ski boots hardly bend: the foot may only be so far from square to the shin
        const up = v3(0, 1, 0).applyQuaternion(this.turn[s.i]), sh = v3(0, -1, 0).applyQuaternion(q4().copy(this.world.get(s.shin)!).multiply(this.restI.get(s.shin)!)).negate(), a = up.angleTo(sh);
        if (a > 0.24) this.turn[s.i].premultiply(q4().setFromUnitVectors(up, sh).slerp(q4().identity(), 0.24 / a));
      }
      this.set(s.foot, q4().copy(this.turn[s.i]).multiply(this.restQ.get(s.foot)!));
    }
  }

  /** Fade from whatever is showing now into the poses that follow. */
  change(secs = 0.25): void {
    for (const o of this.old) o.q.copy(o.b.quaternion);
    this.oldHip.copy(this.bones.get('hips')!.position);
    this.fade = secs;
  }

  pose(p: Pose, dt = 0): void {
    vi = qi = 0;
    if (p.sit) this.seat(p); else if (this.kind === 'foot') this.walk(p); else if (this.kind === 'board') this.ride(p); else this.ski(p);
    if (this.fade > 0) {
      this.fade = Math.max(0, this.fade - dt);
      const k = smooth(0, 0.25, this.fade);
      for (const o of this.old) o.b.quaternion.slerp(o.q, k);
      this.bones.get('hips')!.position.lerp(this.oldHip, k);
    }
  }

  private ski(p: Pose): void {
    const f = p.fallen, t = p.time, sway = Math.sin(t * 1.7) * 0.008 * (1 - p.air);
    const lean = clamp(p.lean, -0.98, 0.98) * (1 - f), th = Math.abs(lean), sg = lean < 0 ? -1 : 1;
    const crouch = clamp(p.crouch + p.tuck * 0.35 + th * 0.22 + p.grab * 0.35 + f * 0.35, 0, 1), wide = 0.155 + p.wedge * 0.10 + th * 0.03, edge = lean * 1.1;
    const sk = Math.sin(p.stride * Math.PI) * p.skate;
    for (const s of this.sides) {
      const x = s.x, inside = x * sg < 0 ? 1 : 0, push = Math.max(0, sk * x), rest = this.restP.get(s.foot)!, foot = this.feet[s.i], eq = this.turn[s.i];
      // tips together in a wedge, tips apart to skate, one tail kicked across to grab
      const yaw = x * (p.skate * (0.20 + push * 0.22) - p.wedge * 0.34) + p.grab * -0.35 + f * Math.sin(p.tumble * 1.3 + x) * 0.5;
      eq.setFromAxisAngle(FWD, edge + x * p.wedge * 0.22 + x * push * 0.5).multiply(q4().setFromAxisAngle(UP, yaw)).multiply(q4().setFromAxisAngle(RIGHT, p.air * -0.10 + p.grab * 0.16 + f * Math.sin(p.tumble + x * 1.5) * 0.4));
      foot.set(0, rest.y + SOLE, 0).applyQuaternion(eq);
      foot.x += x * wide * (1 - th * 0.12) + x * push * 0.15;
      foot.y += -SOLE + inside * th * 0.16 + (x > 0 ? p.left : p.right) + (p.skate - Math.abs(sk)) * 0 + Math.max(0, -sk * x) * 0.05 + p.grab * 0.12 + f * (0.12 + 0.1 * Math.sin(p.tumble * 1.7 + x));
      foot.z = rest.z + (inside ? 0.16 : -0.06) * th * 1.3 - push * 0.16;
    }
    const L = this.feet[0], R = this.feet[1], h = 0.86 - crouch * 0.33 + sway - p.skate * 0.05, inc = lean * 0.90;
    const hips = v3((L.x + R.x) / 2 - Math.sin(inc) * h - sk * 0.13, Math.max(0.30, (L.y + R.y) / 2 - 0.09 + Math.cos(inc) * h), (L.z + R.z) / 2 - 0.10 - crouch * 0.15 + p.tip * 0.35);
    // the body bends back over the skis while the hips drop inside the turn, and the chest faces downhill
    const ang = -inc * 0.38 + sk * 0.10, fwd = 0.30 + crouch * 0.42 + p.tuck * 0.52 + p.tip * 0.4 + p.skate * 0.15 - p.air * 0.08 - p.fp * 0.16 + f * 0.3;
    const front = v3(sg * th * 0.30 - p.twist * 0.55, 0, 1).normalize(), spine = v3(Math.sin(ang), Math.cos(ang) * Math.cos(fwd), Math.sin(fwd)).normalize();
    const chest = this.torso(hips, spine, front, v3(sg * th * 0.1 + Math.sin(p.look), -0.05 - p.grab * 0.3, Math.cos(p.look)).normalize());
    this.legs(hips, (s) => v3(-Math.sin(edge) * 1.1 + s.x * (0.05 - p.wedge * 0.35), 0.1, 1));
    for (const s of this.sides) {
      const x = s.x, H = this.hands[s.i], pl = Math.max(0, -p.plant * x), wave = f * Math.sin(p.tumble * 2 + x * 2) * 0.28, drive = p.skate * Math.cos(p.stride * Math.PI * 2);
      H.off.set(x * (0.27 - p.tuck * 0.17 + p.air * 0.13 - p.fp * 0.05), -0.36 - pl * 0.06 + p.tuck * 0.14 + th * 0.09 * -x * sg + p.air * 0.10 + p.fp * 0.33 + wave - drive * 0.06, 0.34 + pl * 0.16 + p.tuck * 0.14 + p.fp * 0.26 - drive * 0.22);
      H.dir.set(x * (-0.10 + p.air * 0.3), -0.62 + p.tuck * 0.56 - pl * 0.25 + p.fp * 0.10, 0.78 - pl * 0.35).normalize();
      if (p.grab > 0 && x < 0) { // right hand to the outside of the ski
        H.off.lerp(v3(-0.16, -0.62, 0.20), p.grab * 0.9); H.dir.lerp(v3(0.1, -1, 0.1), p.grab).normalize();
      }
      H.front.set(0, 0.8, 0.6); H.pole.set(x * 0.9, -0.55, -0.35);
    }
    this.arms(chest, front);
  }

  private ride(p: Pose): void {
    // the board points along +X (left foot forward); the toe edge tips the rider toward +Z, their front, on the right of travel
    const f = p.fallen, lean = clamp(p.lean, -0.95, 0.95) * (1 - f), th = Math.abs(lean), heel = Math.max(0, -lean), toe = Math.max(0, lean);
    const crouch = clamp(p.crouch + th * 0.25 + p.grab * 0.42 + p.tuck * 0.25 + f * 0.35, 0, 1), eq = this.turn[0], lift = p.air * 0.06 + p.grab * 0.16;
    eq.setFromAxisAngle(FWD, p.grab * 0.22 + clamp((p.left - p.right) / 0.5, -0.3, 0.3) + f * Math.sin(p.tumble) * 0.3).multiply(q4().setFromAxisAngle(RIGHT, lean * 1.02 + f * 0.4 * Math.sin(p.tumble * 1.4)));
    this.turn[1].copy(eq);
    for (const s of this.sides) {
      const rest = this.restP.get(s.foot)!, foot = this.feet[s.i].set(s.x * 0.25, rest.y + SOLE, rest.z - 0.018).applyQuaternion(eq);
      foot.y += -SOLE + lift + (p.left + p.right) / 2;
    }
    const h = 0.84 - crouch * 0.36 + Math.sin(p.time * 1.6) * 0.008 * (1 - p.air), inc = lean * 0.90;
    // toe side: knees and hips push over the edge. Heel side: sit back into a chair
    const hips = v3(0.02 + p.tip * 0.3 - p.twist * 0.03, Math.max(0.30, Math.cos(inc) * h + 0.02 + lift * 0.6), Math.sin(inc) * h - 0.05 - crouch * (0.05 + heel * 0.22) + toe * 0.05);
    const open = 0.42 + p.tuck * 0.3 - p.back * 0.7, front = v3(open - p.twist * 0.6, 0, 1).normalize(), fwd = 0.20 + crouch * 0.44 - toe * 0.52 + heel * 0.42 + p.grab * 0.22 + p.tuck * 0.2 - p.fp * 0.12;
    const spine = v3(0.10 + p.tip * 0.3 - p.back * 0.2, Math.cos(fwd), Math.sin(fwd)).normalize();
    const side = lerp(1.5, -1.5, p.back), chest = this.torso(hips, spine, front, v3(side * Math.cos(p.look) + Math.sin(p.look), -0.08, 0.75).normalize());
    this.legs(hips, (s) => v3(s.x * 0.42, 0.1, 1));
    if (this.bones.has('board')) this.set('board', q4().copy(eq).multiply(this.restQ.get('board')!));
    if (this.bones.has('board')) this.bones.get('board')!.position.y = this.restP.get('board')!.y - this.restP.get('root')!.y + lift + (p.left + p.right) / 2;
    for (const s of this.sides) {
      const x = s.x, H = this.hands[s.i], wave = f * Math.sin(p.tumble * 2 + x * 2) * 0.3;
      if (x > 0) H.off.set(0.40 + p.air * 0.06 + p.fp * 0.08, -0.20 - lean * 0.06 + p.air * 0.16 + wave + p.fp * 0.17, 0.14 + heel * 0.16 + p.fp * 0.05); else H.off.set(-0.36 - p.air * 0.05, -0.24 + th * 0.12 + p.air * 0.20 + wave, 0.02 + heel * 0.22 - toe * 0.10);
      H.dir.copy(H.off).add(v3(x * 0.1, 0.02, 0.12)).normalize();
      if (p.grab > 0 && x < 0) { H.off.lerp(v3(-0.02, -0.66, 0.16), p.grab * 0.92); H.dir.lerp(v3(0.1, -1, 0), p.grab).normalize(); }
      H.front.set(0, 0.5, 1); H.pole.set(x * 0.1, -1, -0.5);
    }
    this.arms(chest, front);
  }

  /** Sitting down. On the chair the seat is at y 0.45 and skis hang; on the snowmobile hands hold the bar. */
  private seat(p: Pose): void {
    const sled = p.sit === 2, t = p.time, lean = sled ? p.lean * 0.35 : 0, sway = Math.sin(t * 1.1) * 0.05;
    for (const s of this.sides) {
      const rest = this.restP.get(s.foot)!;
      this.turn[s.i].setFromAxisAngle(RIGHT, sled ? 0.05 : 0.22 + sway * (s.x > 0 ? 1 : -0.7)).premultiply(q4().setFromAxisAngle(UP, this.kind === 'board' ? 0 : s.x * 0.06));
      if (sled) this.feet[s.i].set(s.x * 0.34, 0.31 + rest.y, 0.12); else this.feet[s.i].set(s.x * (this.kind === 'board' ? 0.25 : 0.13), rest.y + 0.02 + sway * 0.2 * s.x, 0.52 + sway * 0.4 * s.x);
    }
    if (this.kind === 'board') this.turn[1].copy(this.turn[0]);
    const hips = sled ? v3(Math.sin(lean) * 0.35, 0.90, -0.40) : v3(0, 0.56, 0.06), fwd = sled ? 0.34 : -0.06, front = v3(sled ? p.bars * 0.25 : 0, 0, 1).normalize();
    const chest = this.torso(hips, v3(Math.sin(lean), Math.cos(fwd), Math.sin(fwd)).normalize(), front, v3(Math.sin(p.look), sled ? -0.06 : -0.02, Math.cos(p.look)).normalize());
    this.legs(hips, (s) => v3(s.x * (sled ? 0.5 : 0.1), 0.6, 1));
    if (this.bones.has('board')) { this.set('board', q4().copy(this.turn[0]).multiply(this.restQ.get('board')!)); this.bones.get('board')!.position.set(this.bones.get('board')!.position.x, this.restP.get('board')!.y - this.restP.get('root')!.y, 0.5); }
    for (const s of this.sides) {
      const H = this.hands[s.i], up = this.joint(s.shoulder, this.joint('chest', chest, s.shoulder), s.upperarm);
      if (sled) { const a = p.bars * 0.6; H.off.set(s.x * 0.33 * Math.cos(a) - 0.12 * Math.sin(a), 1.12, 0.14 - s.x * 0.33 * Math.sin(a)).sub(up); H.dir.set(-s.x * 0.15, -0.1, 1).normalize(); H.pole.set(s.x, -0.6, -0.2); } else { H.off.set(s.x * 0.10, -0.33, 0.33); H.dir.set(-s.x * 0.5, -0.25, 0.8).normalize(); H.pole.set(s.x * 0.8, -0.5, -0.4); }
      H.front.set(0, 0.8, 0.6);
    }
    this.arms(chest, front);
  }

  private walk(p: Pose): void {
    const g = Math.min(1, p.gait), run = clamp(p.gait - 1, 0, 1), t = p.time, half = lerp(0.72, 1.25, run), stance = lerp(0.62, 0.38, run);
    for (const s of this.sides) {
      const rest = this.restP.get(s.foot)!, u = (((p.phase / 2 + (s.x > 0 ? 0.5 : 0)) % 1) + 1) % 1, foot = this.feet[s.i];
      // planted: slides back under the body at walking pace. Swinging: lifted and thrown forward, clumsy in stiff boots
      const reach = 2 * half * stance, on = u < stance, w = on ? u / stance : (u - stance) / (1 - stance);
      const z = on ? lerp(0.5, -0.5, w) * reach : lerp(-0.5, 0.5, w * w * (3 - 2 * w)) * reach, up = on ? 0 : Math.sin(w * Math.PI) * lerp(0.13, 0.22, run);
      const roll = on ? lerp(-0.22, 0.30, w * w) : lerp(0.42, -0.22, w);
      this.turn[s.i].setFromAxisAngle(RIGHT, roll * g).premultiply(q4().setFromAxisAngle(UP, s.x * 0.14));
      foot.set(s.x * lerp(0.13, 0.10, g), rest.y + (up + Math.max(0, roll) * 0.10) * g + (s.x > 0 ? p.left : p.right), rest.z + z * g * 0.96);
    }
    const c = Math.cos(p.phase * Math.PI * 2), side = Math.sin(p.phase * Math.PI), shift = (1 - g) * Math.sin(t * 0.45);
    const hips = v3(side * 0.028 * g + shift * 0.025, 0.862 - g * (0.035 + 0.02 * c) - run * 0.055 - p.crouch * 0.25 + (1 - g) * Math.sin(t * 1.5) * 0.004, -0.02 + run * 0.05);
    const twist = Math.sin(p.phase * Math.PI + 0.3) * 0.18 * g, front = v3(twist, 0, 1).normalize(), fwd = 0.05 + g * 0.05 + run * 0.16 + p.tip * 0.4;
    const chest = this.torso(hips, v3(-side * 0.03 * g, Math.cos(fwd), Math.sin(fwd)).normalize(), front, v3(Math.sin(p.look) + (1 - g) * Math.sin(t * 0.31) * 0.25, -0.04, Math.cos(p.look)).normalize());
    this.legs(hips, (s) => v3(s.x * 0.12, 0.1, 1), true);
    for (const s of this.sides) {
      const H = this.hands[s.i], sw = -Math.cos(p.phase * Math.PI + (s.x > 0 ? Math.PI : 0)) * g, bent = run * 0.20;
      H.off.set(s.x * (0.13 - run * 0.02), -0.50 + bent + Math.max(0, sw) * 0.07 + (1 - g) * Math.sin(t * 1.5) * 0.004, 0.05 + sw * lerp(0.20, 0.28, run) + bent * 0.6);
      H.dir.set(s.x * -0.06, -0.92 + run * 0.7, 0.30 + sw * 0.3 + run * 0.5).normalize();
      H.front.set(0, 0.3, 1); H.pole.set(s.x * 0.35, -0.2, -1);
    }
    this.arms(chest, front);
  }
}
