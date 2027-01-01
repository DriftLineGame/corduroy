import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { model } from './assets';
import { Rider, stand, type Pose, type RiderKind } from '../game/rider';

const { Fn, attribute, cameraViewMatrix, clamp, cos, float, hash, int, ivec2, mix, normalize, sin, textureLoad, uniformArray, uv, varying, vec3, vertexIndex } = TSL;

/** Poses each kind can be drawn in, by name. Moving between two of them is a blend on the graphics chip. */
export const POSES: Record<RiderKind, string[]> = {
  ski: ['glide', 'left', 'right', 'wedge', 'stand', 'chair', 'tuck', 'look', 'lie'],
  board: ['glide', 'left', 'right', 'wedge', 'stand', 'chair', 'tuck', 'look'],
  foot: ['w0', 'w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'stand', 'look', 'lie'],
};
const shape = (kind: RiderKind, name: string): Pose => {
  const p = stand(), S = (o: Partial<Pose>) => Object.assign(p, o);
  if (name[0] === 'w' && name.length === 2) return S({ gait: 1, phase: (Number(name[1]) / 8) * 2, time: 1 });
  if (name === 'glide') return S({ crouch: 0.35 });
  if (name === 'left') return S({ lean: kind === 'board' ? -0.5 : -0.52, crouch: 0.42, twist: -0.2 });
  if (name === 'right') return S({ lean: kind === 'board' ? 0.5 : 0.52, crouch: 0.42, twist: 0.2 });
  if (name === 'wedge') return S(kind === 'board' ? { lean: -0.3, crouch: 0.4 } : { wedge: 0.9, crouch: 0.3 });
  if (name === 'chair') return S({ sit: 1, time: 2 });
  if (name === 'tuck') return S({ tuck: 0.8, crouch: 0.6 });
  if (name === 'lie') return S({ fallen: 0.35, crouch: 0.1 });
  if (name === 'look') return S({ look: 0.9, crouch: 0.2, time: 5 });
  return S({ crouch: 0.12 });
};

const JACKETS = [0x1f6480, 0x96382f, 0x3f7a4c, 0xd08a1e, 0x4a3f78, 0xc9c3b4, 0x23262d, 0xb5466e, 0x2f8fa0, 0x7a5a34, 0xd9d14a, 0x51617a];
const TRIMS = [0xd9a433, 0x2b3642, 0xe2ded2, 0x17191c, 0xc9641f, 0x6d8a9c];
const PANTS = [0x262b33, 0x857557, 0x3a3f36, 0x51463c, 0x1c2f44, 0x6a2f2a];
const HATS = [0xe4e1da, 0x2c3036, 0xb8371f, 0x28566e, 0xd6a93c, 0x5d7a52];
const REST = [0xb98568, 0, 0, 0, 0x15171a, 0x24262a, 0, 0xc9641f, 0x17191c, 0x33373d, 0x4a4038, 0xa9adb1, 0xb8371f, 0xe8e4da, 0x141517, 0x1a1b1d];
const colors = (list: number[]) => uniformArray(list.map((c) => new THREE.Color(c)));

/** One place in the crowd for this frame. */
export interface Figure {
  kind: RiderKind; x: number; y: number; z: number; yaw: number;
  /** Two poses and how far between them. */
  a: number; b: number; t: number;
  /** Decides clothes, 0 to 1, and height. */
  seed: number;
  /** How the snow slopes here, so feet follow it. */
  gx: number; gz: number;
}

class Troop {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh | null = null;
  n = 0;
  private readonly A: THREE.InstancedBufferAttribute; private readonly B: THREE.InstancedBufferAttribute; private readonly C: THREE.InstancedBufferAttribute;
  constructor(src: THREE.BufferGeometry, tex: { p: THREE.DataTexture; n: THREE.DataTexture }, readonly max: number, casts: { geo: THREE.BufferGeometry; tex: { p: THREE.DataTexture; n: THREE.DataTexture } } | null) {
    this.A = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.B = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
    for (const a of [this.A, this.B, this.C]) a.setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(this.geo(src), Troop.look(tex, true));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    if (casts) {
      this.shadow = new THREE.Mesh(this.geo(casts.geo), Troop.look(casts.tex, false));
      this.shadow.castShadow = true; this.shadow.frustumCulled = false; this.shadow.layers.mask = 0b110; this.shadow.visible = false;
    }
  }
  private geo(src: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', src.getAttribute('position'));
    if (src.getAttribute('normal')) g.setAttribute('normal', src.getAttribute('normal'));
    g.setAttribute('uv', src.getAttribute('uv1') ?? src.getAttribute('uv'));
    g.setIndex(src.index);
    g.setAttribute('cA', this.A); g.setAttribute('cB', this.B); g.setAttribute('cC', this.C);
    g.instanceCount = 0;
    return g;
  }
  private static look(tex: { p: THREE.DataTexture; n: THREE.DataTexture }, full: boolean): THREE.Material {
    const A = attribute('cA', 'vec4'), B = attribute('cB', 'vec4'), C = attribute('cC', 'vec2');
    const at = (t: THREE.Texture, row: any) => textureLoad(t, ivec2(int(vertexIndex), int(row.add(0.5))), int(0)).xyz;
    const turn = (v: any) => { const c = cos(A.w), s = sin(A.w); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
    const m = full ? new THREE.MeshStandardNodeMaterial({ metalness: 0 }) : new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => {
      const p = turn(mix(at(tex.p, B.x), at(tex.p, B.y), B.z)).mul(hash(B.w.mul(977)).mul(0.16).add(0.88)).toVar();
      p.y.addAssign(p.x.mul(C.x).add(p.z.mul(C.y)));
      return p.add(A.xyz);
    })();
    if (!full) return m;
    const s = m as THREE.MeshStandardNodeMaterial;
    s.normalNode = normalize(cameraViewMatrix.transformDirection(varying(turn(mix(at(tex.n, B.x), at(tex.n, B.y), B.z)))));
    const seed = varying(B.w), slot = int(uv().x.mul(16)), pick = (list: number[], k: number) => colors(list).element(int(hash(seed.mul(1000).add(k)).mul(list.length - 0.01)));
    const is = (k: number) => slot.equal(k);
    s.colorNode = is(1).select(pick(JACKETS, 1), is(2).select(pick(TRIMS, 2), is(3).select(pick(PANTS, 3), is(6).select(pick(HATS, 4), is(12).select(pick(JACKETS, 5), is(13).select(pick(TRIMS, 6), colors(REST).element(slot)))))));
    s.roughnessNode = is(7).select(float(0.12), is(6).select(float(0.34), float(0.66)));
    void clamp;
    return s;
  }
  put(f: Figure): void {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.A.setXYZW(i, f.x, f.y, f.z, f.yaw); this.B.setXYZW(i, f.a, f.b, f.t, f.seed); this.C.setXY(i, f.gx, f.gz);
  }
  done(): void {
    for (const m of [this.mesh, this.shadow]) if (m) { m.visible = this.n > 0; (m.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; }
    if (this.n) this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
    this.n = 0;
  }
}

/** Dozens of guests in a handful of draws: every pose is worked out once, kept in a texture, and played back per figure. */
export class Crowd {
  readonly group = new THREE.Group();
  private readonly near = {} as Record<RiderKind, Troop>;
  private readonly far = {} as Record<RiderKind, Troop>;
  private constructor() {}

  static async create(most: number): Promise<Crowd> {
    const c = new Crowd(), ski = (await model('crowdSki')).scene, board = (await model('crowdBoard')).scene;
    for (const kind of ['ski', 'board', 'foot'] as const) {
      const r = Rider.raw(kind === 'board' ? board : ski, kind), meshes: THREE.SkinnedMesh[] = [];
      r.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
      meshes.sort((a, b) => b.geometry.getAttribute('position').count - a.geometry.getAttribute('position').count);
      if (meshes.length < 2) throw new Error('crowd model needs a near and a far mesh');
      const tex = meshes.map((m) => bake(r, m, POSES[kind].map((n) => shape(kind, n))));
      const geo = meshes.map((m) => (kind === 'foot' ? r.bare(m) : m.geometry));
      c.near[kind] = new Troop(geo[0], tex[0], 26, { geo: geo[1], tex: tex[1] });
      c.far[kind] = new Troop(geo[1], tex[1], most, null);
      c.group.add(c.near[kind].mesh, c.near[kind].shadow!, c.far[kind].mesh);
    }
    return c;
  }
  /** Show one figure this frame. */
  put(f: Figure, close: boolean): void { const n = this.near[f.kind]; (close && n.n < n.max ? n : this.far[f.kind]).put(f); }
  done(): void { for (const k of ['ski', 'board', 'foot'] as const) { this.near[k].done(); this.far[k].done(); } }
}

/** Skin a mesh in every pose, one row of the texture for each. */
function bake(r: Rider, m: THREE.SkinnedMesh, poses: Pose[]): { p: THREE.DataTexture; n: THREE.DataTexture } {
  const g = m.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), n = P.count, H = THREE.DataUtils.toHalfFloat;
  const out = [new Uint16Array(n * poses.length * 4), new Uint16Array(n * poses.length * 4)], b = m.skeleton.bones.map(() => new THREE.Matrix4()), M = new THREE.Matrix4(), v = new THREE.Vector3(), a = new THREE.Vector3(), q = new THREE.Vector3();
  poses.forEach((pose, row) => {
    r.root.position.set(0, 0, 0); r.root.quaternion.identity();
    r.pose(pose);
    if (pose.fallen) { r.root.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); r.root.position.set(0, 0.16, 0.9); } r.root.updateMatrixWorld(true);
    m.skeleton.bones.forEach((o, k) => b[k].multiplyMatrices(o.matrixWorld, m.skeleton.boneInverses[k]));
    for (let i = 0; i < n; i++) {
      a.set(0, 0, 0); q.set(0, 0, 0);
      for (let k = 0; k < 4; k++) {
        const w = W.getComponent(i, k);
        if (!w) continue;
        M.copy(b[I.getComponent(i, k)]);
        a.addScaledVector(v.fromBufferAttribute(P as THREE.BufferAttribute, i).applyMatrix4(m.bindMatrix).applyMatrix4(M), w);
        q.addScaledVector(v.fromBufferAttribute(N as THREE.BufferAttribute, i).transformDirection(M), w);
      }
      q.normalize();
      const o = (row * n + i) * 4;
      out[0][o] = H(a.x); out[0][o + 1] = H(a.y); out[0][o + 2] = H(a.z); out[0][o + 3] = H(1);
      out[1][o] = H(q.x); out[1][o + 1] = H(q.y); out[1][o + 2] = H(q.z); out[1][o + 3] = H(1);
    }
  });
  const [p, nn] = out.map((d) => { const t = new THREE.DataTexture(d, n, poses.length, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; });
  return { p, n: nn };
}
