import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { shadowStandIns } from '../render/casters';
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

export interface SkiPose {
  /** Turn lean in radians, + to the rider's right. */
  lean: number;
  /** 0 standing, 1 deep. */
  crouch: number;
  /** How far the inside ski leads, 0 to 1. */
  lead: number;
  /** Pole plant, -1 left, 1 right, 0 none. */
  plant: number;
  /** Tuck, 0 to 1. */
  tuck: number;
  /** Snowboard only: heel (-1) to toe (1) edge. */
  edge: number;
  time: number;
}

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * A skinned skier or snowboarder posed by inverse kinematics, so legs can follow snow and turns
 * instead of playing canned clips. Model space: +Z forward, feet at the origin.
 */
export class Rider {
  readonly root = new THREE.Group();
  readonly board: boolean;
  private readonly bones = new Map<string, THREE.Bone>();
  private readonly restQ = new Map<string, THREE.Quaternion>();
  private readonly restP = new Map<string, THREE.Vector3>();
  private readonly dir = new Map<string, THREE.Vector3>();
  private readonly world = new Map<string, THREE.Quaternion>();
  private readonly palette: THREE.Color[];
  private readonly t3 = V(); private readonly t4 = V(); private readonly t5 = V();
  private readonly q1 = new THREE.Quaternion(); private readonly q2 = new THREE.Quaternion();
  private readonly mA = new THREE.Matrix4(); private readonly mB = new THREE.Matrix4();

  private constructor(scene: THREE.Object3D, board: boolean, outfit: Outfit) {
    this.board = board;
    const s = clone(scene);
    this.root.add(s);
    const look = { ...BASE, ...(board ? BOARD : {}), ...outfit };
    this.palette = SLOTS.map((k) => new THREE.Color(look[k]));
    s.updateMatrixWorld(true);
    s.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        const b = o as THREE.Bone;
        this.bones.set(b.name, b);
        this.restQ.set(b.name, b.getWorldQuaternion(new THREE.Quaternion()));
        this.restP.set(b.name, b.getWorldPosition(V()));
      }
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.material = this.material(m.material as THREE.MeshStandardMaterial);
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
      }
    });
    for (const [n, q] of this.restQ) this.dir.set(n, V().set(0, 1, 0).applyQuaternion(q));
  }

  static async create(board: boolean, outfit: Outfit = {}): Promise<Rider> {
    const r = new Rider((await model(board ? 'boarder' : 'skier')).scene, board, outfit);
    await shadowStandIns(r.root);
    return r;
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
  private key(n: string): string {
    return this.bones.has(n) ? n : n.replace('.', '');
  }

  /** Point a bone along d, keeping its front (rest +Z) as close as possible to f. */
  private aim(name: string, d: THREE.Vector3, f: THREE.Vector3, restF?: THREE.Vector3): void {
    const k = this.key(name);
    const basis = (m: THREE.Matrix4, y: THREE.Vector3, z: THREE.Vector3) => {
      const yy = this.t3.copy(y).normalize();
      const x = this.t4.crossVectors(yy, z).normalize();
      const zz = this.t5.crossVectors(x, yy);
      m.makeBasis(x, yy, zz);
    };
    basis(this.mA, this.dir.get(k)!, restF ?? FWD);
    this.q1.setFromRotationMatrix(this.mA).invert();
    basis(this.mB, d, f);
    this.q2.setFromRotationMatrix(this.mB).multiply(this.q1);
    this.set(k, this.q2.multiply(this.restQ.get(k)!));
  }

  /** Give a bone a model-space rotation. Parents must be set first. */
  private set(k: string, q: THREE.Quaternion): void {
    const b = this.bones.get(k)!;
    const w = this.world.get(k) ?? new THREE.Quaternion();
    w.copy(q);
    this.world.set(k, w);
    const p = b.parent && this.bones.has(b.parent.name) ? this.world.get(b.parent.name) ?? this.restQ.get(b.parent.name)! : null;
    if (p) b.quaternion.copy(p).invert().multiply(w);
    else b.quaternion.copy(w);
  }

  /** Two-bone reach: upper joint at a, target c, bend toward pole. */
  private reach(upper: string, lower: string, a: THREE.Vector3, c: THREE.Vector3, pole: THREE.Vector3, front: THREE.Vector3, l1: number, l2: number, mid: THREE.Vector3): void {
    const d = c.clone().sub(a);
    let L = d.length();
    L = Math.min(L, (l1 + l2) * 0.999);
    d.normalize();
    const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    mid.copy(a).addScaledVector(d, x).addScaledVector(p, h);
    this.aim(upper, mid.clone().sub(a), front);
    this.aim(lower, c.clone().sub(mid), front);
  }

  private len(a: string, b: string): number {
    return this.restP.get(this.key(a))!.distanceTo(this.restP.get(this.key(b))!);
  }

  pose(p: SkiPose): void {
    if (this.board) this.poseBoard(p);
    else this.poseSki(p);
  }

  private place(hips: THREE.Vector3): void {
    const b = this.bone('hips'), r = this.bone('root');
    // hips hang off root, whose rest rotation is baked in
    b.position.copy(hips).sub(this.restP.get('root')!).applyQuaternion(this.restQ.get('root')!.clone().invert());
    this.world.set('root', this.restQ.get('root')!);
    void r;
  }

  /** Where a child joint ends up after its parent has been posed. */
  private joint(parent: string, parentPos: THREE.Vector3, child: string): THREE.Vector3 {
    const pk = this.key(parent), ck = this.key(child);
    const off = this.restP.get(ck)!.clone().sub(this.restP.get(pk)!);
    off.applyQuaternion(this.restQ.get(pk)!.clone().invert()).applyQuaternion(this.world.get(pk)!);
    return off.add(parentPos);
  }

  private upper(hips: THREE.Vector3, spineDir: THREE.Vector3, front: THREE.Vector3, headFront: THREE.Vector3): { chest: THREE.Vector3 } {
    const hd = spineDir.clone().lerp(UP, 0.35).normalize();
    this.aim('hips', hd, front);
    const sp = this.joint('hips', hips, 'spine');
    this.aim('spine', spineDir, front);
    const ch = this.joint('spine', sp, 'chest');
    const cd = spineDir.clone().addScaledVector(front, 0.16).normalize();
    this.aim('chest', cd, front);
    const nk = this.joint('chest', ch, 'neck');
    const nd = cd.clone().lerp(UP, 0.55).normalize();
    this.aim('neck', nd, headFront);
    this.joint('neck', nk, 'head');
    this.aim('head', nd.lerp(UP, 0.6).normalize(), headFront);
    return { chest: ch };
  }

  private arms(chest: THREE.Vector3, front: THREE.Vector3, hand: (s: number, shoulder: THREE.Vector3) => { at: THREE.Vector3; dir: THREE.Vector3; front: THREE.Vector3; pole: THREE.Vector3 }): void {
    for (const [s, x] of [['L', 1], ['R', -1]] as [string, number][]) {
      const cq = this.world.get('chest')!.clone().multiply(this.restQ.get('chest')!.clone().invert());
      const k = this.key(`shoulder.${s}`);
      this.set(k, cq.multiply(this.restQ.get(k)!));
      const shp = this.joint('chest', chest, `shoulder.${s}`);
      const up = this.joint(`shoulder.${s}`, shp, `upperarm.${s}`);
      const h = hand(x, up);
      this.reach(`upperarm.${s}`, `forearm.${s}`, up, h.at, h.pole, front, this.len(`upperarm.${s}`, `forearm.${s}`), this.len(`forearm.${s}`, `hand.${s}`), V());
      this.aim(`hand.${s}`, h.dir, h.front);
    }
  }

  private poseSki(p: SkiPose): void {
    const sway = Math.sin(p.time * 1.7) * 0.008;
    const lean = p.lean, th = Math.abs(lean), sg = Math.sign(lean) || 1;
    const crouch = Math.min(1, p.crouch + p.tuck * 0.55 + th * 0.25);
    const wide = 0.155;
    const edge = lean * 1.12;
    const feet: Record<string, THREE.Vector3> = {};
    const eq = new THREE.Quaternion().setFromAxisAngle(FWD, -edge);
    for (const [s, x] of [['L', 1], ['R', -1]] as [string, number][]) {
      const inside = x * sg < 0 ? 1 : 0; // model +X is the rider's left
      const rest = this.restP.get(this.key(`foot.${s}`))!;
      const f = V().set(0, rest.y + 0.062, 0).applyQuaternion(eq);
      f.x += x * wide * (1 - th * 0.12);
      f.y -= 0.062;
      f.z = rest.z + (inside ? 0.10 : -0.05) * p.lead * th * 1.6;
      // inside ski sits higher on the slope the edges cut
      f.y += inside * th * 0.10;
      feet[s] = f;
    }
    const mid = feet.L.clone().add(feet.R).multiplyScalar(0.5);
    const h = 0.86 - crouch * 0.27 + sway;
    const inc = lean * 0.86;
    const hips = V().set(mid.x - Math.sin(inc) * h, mid.y + Math.cos(inc) * h, mid.z - 0.10 - crouch * 0.14);
    this.place(hips);
    // shoulders stay level and face down the hill while the hips drop inside
    const ang = -inc * 0.30;
    const fwd = 0.30 + crouch * 0.45 + p.tuck * 0.45;
    const front = V().set(sg * th * 0.28, 0, 1).normalize();
    const spine = V().set(Math.sin(ang), Math.cos(ang) * Math.cos(fwd), Math.sin(fwd)).normalize();
    const { chest } = this.upper(hips, spine, front, V().set(sg * th * 0.1, -0.05, 1).normalize());
    for (const [s, x] of [['L', 1], ['R', -1]] as [string, number][]) {
      const hip = this.joint('hips', hips, `thigh.${s}`);
      const pole = V().set(-Math.sin(edge) * 1.1 + x * 0.05, 0.1, 1);
      this.reach(`thigh.${s}`, `shin.${s}`, hip, feet[s], pole, FWD, this.len(`thigh.${s}`, `shin.${s}`), this.len(`shin.${s}`, `foot.${s}`), V());
      const k = this.key(`foot.${s}`);
      this.set(k, eq.clone().multiply(this.restQ.get(k)!));
    }
    this.arms(chest, front, (x, sh) => {
      const pl = Math.max(0, p.plant * -x);
      const at = sh.clone().add(V().set(x * (0.26 - p.tuck * 0.16), -0.36 - pl * 0.06 + p.tuck * 0.12 + th * 0.05 * -x * sg, 0.34 + pl * 0.14 + p.tuck * 0.1));
      return { at, dir: V().set(x * -0.10 + 0, -0.62 + p.tuck * 0.5, 0.78).normalize(), front: V().set(0, 0.8, 0.6), pole: V().set(x * 0.9, -0.55, -0.35) };
    });
  }

  private poseBoard(p: SkiPose): void {
    // the board points along +X (left foot forward); toe edge tips the rider toward +Z, their front
    const e = p.edge, th = Math.abs(e);
    const crouch = Math.min(1, p.crouch + th * 0.3);
    const eq = new THREE.Quaternion().setFromAxisAngle(V().set(1, 0, 0), e * 0.62);
    const feet: Record<string, THREE.Vector3> = {};
    for (const [s, x] of [['L', 1], ['R', -1]] as [string, number][]) {
      const rest = this.restP.get(this.key(`foot.${s}`))!;
      feet[s] = V().set(x * 0.25, rest.y + 0.062, rest.z - 0.018).applyQuaternion(eq);
      feet[s].y -= 0.062;
    }
    const h = 0.84 - crouch * 0.30 + Math.sin(p.time * 1.6) * 0.008;
    // toe side: knees and hips push forward over the edge; heel side: sit back
    const hips = V().set(0.02, Math.cos(e * 0.6) * h + 0.02, Math.sin(e * 0.62) * h - 0.05 - crouch * (e < 0 ? 0.10 : 0.02));
    this.place(hips);
    const front = V().set(0.42, 0, 1).normalize();
    const fwd = 0.22 + crouch * 0.42 - e * 0.22;
    const spine = V().set(0.10, Math.cos(fwd), Math.sin(fwd)).normalize();
    const { chest } = this.upper(hips, spine, front, V().set(1.5, -0.08, 0.75).normalize());
    for (const [s, x] of [['L', 1], ['R', -1]] as [string, number][]) {
      const hip = this.joint('hips', hips, `thigh.${s}`);
      this.reach(`thigh.${s}`, `shin.${s}`, hip, feet[s], V().set(x * 0.42, 0.1, 1), FWD, this.len(`thigh.${s}`, `shin.${s}`), this.len(`shin.${s}`, `foot.${s}`), V());
      const k = this.key(`foot.${s}`);
      this.set(k, eq.clone().multiply(this.restQ.get(k)!));
    }
    const bk = this.bones.get('board');
    if (bk) this.set('board', eq.clone().multiply(this.restQ.get('board')!));
    this.arms(chest, front, (x, sh) => {
      const at = sh.clone().add(x > 0 ? V().set(0.40, -0.20 - e * 0.05, 0.14) : V().set(-0.34, -0.26 + th * 0.10, 0.02 - e * 0.14));
      return { at, dir: at.clone().sub(sh).add(V().set(x * 0.1, 0.02, 0.12)).normalize(), front: V().set(0, 0.5, 1), pole: V().set(x * 0.1, -1, -0.5) };
    });
  }
}
const FWD = new THREE.Vector3(0, 0, 1);
