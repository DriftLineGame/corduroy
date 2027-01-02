import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { model } from './assets';
import { lean } from './casters';
import { PARTS, Rider, parts, piece, stand, type Act, type Part, type Pose, type RiderKind } from '../game/rider';

const { Fn, attribute, cameraViewMatrix, clamp, cos, float, fwidth, hash, int, ivec2, mix, mx_noise_float, normalize, sin, smoothstep, textureLoad, uniformArray, varying, vec3, vec4, vertexIndex } = TSL;

/** Frames in one full stride, left and right. */
export const STRIDE = 12;
const gait = (k: string) => Array.from({ length: STRIDE }, (_, i) => `${k}${i}`);
/** Poses each kind can be drawn in, by name. Moving between two of them is a blend on the graphics chip. w, s and b are walking, with skis on the shoulder, and with a board under the arm. */
export const POSES: Record<RiderKind, string[]> = {
  ski: ['glide', 'left', 'right', 'wedge', 'stand', 'chair', 'tuck', 'look', 'lie', 'back', 'lean'],
  board: ['glide', 'left', 'right', 'wedge', 'stand', 'chair', 'tuck', 'look', 'back', 'lean'],
  foot: [...gait('w'), ...gait('s'), ...gait('b'), 'stand', 'look', 'lie', 'skis', 'board', 'phone', 'sip', 'drink', 'pockets', 'wave', 'wave2', 'talk', 'talk2', 'hips', 'cold', 'table', 'table2', 'table3', 'cup', 'cup2'],
};
const ACTS: Record<string, [Act, number]> = { skis: ['skis', 2], board: ['board', 2], phone: ['phone', 3], sip: ['sip', 0], drink: ['sip', 1.57], pockets: ['pockets', 2], wave: ['wave', 1.57], wave2: ['wave', -1.57], talk: ['talk', 0.5], talk2: ['talk', 3.4], hips: ['hips', 5], cold: ['cold', 1] };
const shape = (kind: RiderKind, name: string): Pose => {
  const p = stand(), S = (o: Partial<Pose>) => Object.assign(p, o), step = /^([wsb])(\d+)$/.exec(name);
  if (step) return S({ crouch: 0, gait: 1, phase: (Number(step[2]) / STRIDE) * 2, time: 1, act: step[1] === 's' ? 'skis' : step[1] === 'b' ? 'board' : '' });
  if (ACTS[name]) return S({ crouch: 0.03, act: ACTS[name][0], time: ACTS[name][1], look: name.startsWith('talk') ? 0.35 : 0 });
  if (name === 'glide') return S({ crouch: 0.35 });
  if (name === 'left') return S({ lean: kind === 'board' ? -0.5 : -0.52, crouch: 0.42, twist: -0.2 });
  if (name === 'right') return S({ lean: kind === 'board' ? 0.5 : 0.52, crouch: 0.42, twist: 0.2 });
  if (name === 'wedge') return S(kind === 'board' ? { lean: -0.3, crouch: 0.4 } : { wedge: 0.9, crouch: 0.3 });
  if (name === 'chair') return S({ sit: 1, time: 2 });
  if (name.startsWith('table')) return S({ sit: 4, look: name === 'table2' ? 0.55 : name === 'table3' ? -0.5 : 0.05 });
  if (name.startsWith('cup')) return S({ sit: 4, act: 'sip', time: name === 'cup' ? 0.08 : 1, look: 0.1 });
  if (name === 'tuck') return S({ tuck: 0.8, crouch: 0.6 });
  if (name === 'lie') return S({ fallen: 0.35, crouch: 0.1 });
  if (name === 'look') return S({ look: 0.9, crouch: kind === 'foot' ? 0.03 : 0.2, time: 5 });
  if (name === 'back') return S({ look: -1.1, crouch: 0.16, twist: 0.35, time: 3 });
  if (name === 'lean') return S({ crouch: 0.1, tip: 0.35, look: 0.25, time: 2 });
  return S({ crouch: kind === 'foot' ? 0.02 : 0.12 });
};

const JACKETS = [0x1f6480, 0x96382f, 0x3f7a4c, 0xd08a1e, 0x4a3f78, 0xc9c3b4, 0x23262d, 0xb5466e, 0x2f8fa0, 0x7a5a34, 0xd9d14a, 0x51617a, 0xe06a3a, 0x8fb7c9, 0x6b2440, 0x9aa64e, 0xe9e4d8, 0x2b4a3a];
const TRIMS = [0xd9a433, 0x2b3642, 0xe2ded2, 0x17191c, 0xc9641f, 0x6d8a9c, 0xb8371f, 0x3f8f86, 0xe7b7c2];
const PANTS = [0x262b33, 0x857557, 0x3a3f36, 0x51463c, 0x1c2f44, 0x6a2f2a, 0x17181b, 0x6f7a80, 0xb9ae98, 0x7c2b3f];
const HATS = [0xe4e1da, 0x2c3036, 0xb8371f, 0x28566e, 0xd6a93c, 0x5d7a52, 0x17191c, 0x9a5b8c, 0xd9742f];
/** Neck warmers, worn up over the nose. */
const WARMERS = [0x2c3a48, 0x1d2228, 0x7d2f2a, 0xe4e0d6, 0x3f6f6a, 0x2f6f8f, 0x5a4a72, 0x8fa9b5];
const HAIR = [0x2a1c14, 0x17120f, 0x5a3a22, 0xa87a42, 0x8a4322, 0xc9a66a, 0x8d8a86];
const GEAR = [0xb8371f, 0x1f4f7a, 0xe0b23a, 0x23262d, 0x2f8f6a, 0xe8e4da, 0x7a3f8a, 0xe06a3a];
const LENS = [0xc9641f, 0x2f6f8f, 0x3a3326, 0x8a5fa0, 0x6f8f3a];
const REST = [0xb98568, 0, 0, 0, 0x15171a, 0x24262a, 0, 0xc9641f, 0x17191c, 0x33373d, 0x4a4038, 0xa9adb1, 0xb8371f, 0xe8e4da, 0x141517, 0x1a1b1d, 0, 0, 0, 0xe6e3db];
/** Every colour in one list, because a graphics chip allows only a few lists in one shader. */
const LISTS = [REST, JACKETS, TRIMS, PANTS, HATS, WARMERS, HAIR, GEAR, LENS], START = LISTS.map((_, i) => LISTS.slice(0, i).reduce((n, l) => n + l.length, 0)), ALL = LISTS.flat().map((c) => new THREE.Color(c));
/** Lift and ticket staff all wear the same. */
const CREW = { jacket: 0xb3261e, trim: 0xf0ece2, pants: 0x1d2126 };

const roll = (seed: number, k: number) => { const x = Math.sin(seed * 917.3 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
/** Seeds past this are staff. */
export const STAFF = 1;
/** And past this they work in the kitchen, in a plain hat. */
export const COOK = 2;
export interface Look { mask: number; pattern: number; size: number; wide: number; head: number; kid: boolean }
/** What someone wears, worked out from one number, so it stays the same all day. */
export function outfit(seed: number, out: Look): Look {
  const crew = seed >= STAFF, r = (k: number) => roll(seed, k), kid = (out.kid = !crew && r(1) < 0.13), h = r(2), add = (...p: Part[]) => { out.mask |= parts(...p); };
  out.mask = 1; out.size = kid ? 0.66 + r(3) * 0.17 : 0.90 + r(3) * 0.13; out.wide = kid ? 1.05 : 0.93 + r(4) * 0.19; out.head = kid ? 1.24 : 1 + (1 - out.size) * 0.4; out.pattern = crew ? 2 : Math.floor(r(5) * 9);
  if (seed >= COOK) add('beanie', 'goggles'); else if (!crew && (kid || h < 0.62)) add('helmet', 'goggles'); else { add('beanie', 'goggles'); if (r(6) < 0.5) add('pom'); }
  if (r(7) < 0.36) add('braids');
  if (!crew && !kid && r(9) < 0.32) add('pack');
  if (!kid && seed < COOK && r(10) < 0.27) add('coat');
  return out;
}

/** One place in the crowd for this frame. */
export interface Figure {
  kind: RiderKind; x: number; y: number; z: number; yaw: number;
  /** Two poses and how far between them. */
  a: number; b: number; t: number;
  /** Decides clothes and height, 0 to 1, or past 1 for staff. */
  seed: number;
  /** How the snow slopes here, so feet follow it. */
  gx: number; gz: number;
  /** Things in the hands, as a mask of parts. */
  held: number;
}
interface Baked { geo: THREE.BufferGeometry; p: THREE.DataTexture; n: THREE.DataTexture; wide: number; rows: number; count: number }

class Troop {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh | null = null;
  n = 0;
  private readonly at: THREE.InstancedBufferAttribute[];
  constructor(b: Baked, index: THREE.BufferAttribute, readonly max: number, casts: THREE.BufferAttribute | null) {
    this.at = Array.from({ length: 4 }, () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; });
    this.mesh = new THREE.Mesh(this.geo(b, index, true), Troop.look(b, true));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    if (casts) {
      this.shadow = new THREE.Mesh(this.geo(b, casts, false), Troop.look(b, false));
      this.shadow.castShadow = true; this.shadow.frustumCulled = false; this.shadow.layers.mask = 0b110; this.shadow.visible = false;
    }
  }
  private geo(b: Baked, index: THREE.BufferAttribute, full: boolean): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const k of full ? ['position', 'normal', 'cs'] : ['position', 'cs']) g.setAttribute(k, b.geo.getAttribute(k));
    g.setIndex(index);
    this.at.forEach((a, i) => g.setAttribute(`c${i}`, a));
    g.instanceCount = 0;
    return g;
  }
  private static look(b: Baked, full: boolean): THREE.Material {
    const A = attribute('c0', 'vec4'), B = attribute('c1', 'vec4'), C = attribute('c2', 'vec4'), D = attribute('c3', 'vec4'), S = attribute('cs', 'vec3');
    const cell = (i: any, row: any) => ivec2(i.mod(int(b.wide)), int(row.add(0.5)).mul(int(b.rows)).add(i.div(int(b.wide)))), vi = int(vertexIndex);
    const at = (t: THREE.Texture, row: any) => textureLoad(t, cell(vi, row), int(0));
    const turn = (v: any) => { const c = cos(A.w), s = sin(A.w); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
    const m = full ? new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }) : new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.positionNode = Fn(() => {
      const q = mix(at(b.p, B.x), at(b.p, B.y), B.z).toVar(), head = mix(textureLoad(b.p, cell(int(b.count), B.x), int(0)), textureLoad(b.p, cell(int(b.count), B.y), int(0)), B.z).xyz;
      // children have bigger heads for their height
      const v = q.xyz.add(q.xyz.sub(head).mul(D.z.sub(1).mul(q.w))), p = turn(v.mul(vec3(D.y, 1, D.y))).mul(D.x).toVar();
      p.y.addAssign(p.x.mul(C.x).add(p.z.mul(C.y)));
      // what this person is not wearing shrinks to nothing
      const on = int(C.z.add(0.5)).shiftRight(int(S.z.add(0.5))).bitAnd(int(1)).equal(int(1));
      return on.select(p, vec3(0)).add(A.xyz);
    })();
    if (!full) return m;
    const s = m as THREE.MeshStandardNodeMaterial;
    s.normalNode = normalize(cameraViewMatrix.transformDirection(varying(turn(mix(at(b.n, B.x), at(b.n, B.y), B.z).xyz)))).mul(TSL.faceDirection);
    // colours are chosen once a corner, never in between, so nothing speckles
    const slot = int(S.y.add(0.5)), is = (k: number) => slot.equal(int(k)), crew = B.w.greaterThanEqual(STAFF), all = uniformArray(ALL), pick = (list: number[], k: number) => all.element(int(hash(B.w.mul(1000).add(k)).mul(list.length - 0.01)).add(int(START[LISTS.indexOf(list)])));
    const col = (c: number) => { const q = new THREE.Color(c); return vec3(q.r, q.g, q.b); };
    const jacket = crew.select(col(CREW.jacket), pick(JACKETS, 1)), trim = crew.select(col(CREW.trim), pick(TRIMS, 2)), pants = crew.select(col(CREW.pants), pick(PANTS, 3));
    let c: any = all.element(slot);
    for (const [k, v] of [[0, pick(WARMERS, 7)], [1, jacket], [2, trim], [3, pants], [6, pick(HATS, 4)], [7, pick(LENS, 8)], [12, pick(GEAR, 5)], [13, pick(TRIMS, 6)], [16, pick(HAIR, 9)], [17, pick(JACKETS, 10)], [18, pick(GEAR, 11)]] as [number, any][]) c = is(k).select(v, c);
    const base = varying(c), other = varying(is(3).select(pants.mul(0.55), trim)), up = varying(pick(JACKETS, 12)), P = varying(attribute('position', 'vec3')), pat = varying(C.w), cloth = varying(is(1).select(float(1), is(2).select(float(2), float(0)))), shade = varying(S.x), gloss = varying(is(7).select(float(0.1), is(6).select(float(0.36), is(12).select(float(0.3), is(11).select(float(0.35), float(0.72))))));
    s.colorNode = Fn(() => {
      const n = pat.add(0.5).floor(), body = P.x.abs().lessThan(0.215), edge = (v: any, w = 0) => { const f = fwidth(v).max(0.0008); return smoothstep(f.negate(), f, v.sub(w)); };
      const band = (v: any, a: number, b2: number) => edge(v, a).mul(edge(v, b2).oneMinus());
      const on1 = cloth.greaterThan(0.5).and(cloth.lessThan(1.5)), on2 = cloth.greaterThan(1.5), o = vec3(base).toVar();
      const zig = P.x.abs().mul(-0.42).add(P.y);
      const k1 = n.equal(1).select(band(P.y, 1.10, 1.17), n.equal(3).select(edge(P.y, 1.06).oneMinus(), n.equal(4).select(body.select(float(0), float(1)), n.equal(5).select(body.select(edge(P.y.add(P.x.mul(0.55)), 1.12), float(0)), n.equal(6).select(body.select(band(zig, 1.03, 1.08).add(band(zig, 1.11, 1.13)), float(0)), n.equal(7).select(edge(mx_noise_float(P.mul(11)), 0.12), float(0)))))));
      o.assign(on1.select(mix(o, vec3(other), k1), o));
      // some jackets are one colour all over, and some add a third
      const whole = n.equal(0).or(n.equal(7)).or(n.equal(8));
      o.assign(on2.select(whole.select(n.equal(8).select(vec3(up), o.mul(0.0).add(vec3(varying(jacket)))), o), o));
      return o.mul(mix(float(0.6), float(1.05), shade));
    })();
    s.roughnessNode = gloss;
    void clamp; void vec4;
    return s;
  }
  put(f: Figure, l: Look): void {
    if (this.n >= this.max) return;
    const i = this.n++, [A, B, C, D] = this.at;
    A.setXYZW(i, f.x, f.y, f.z, f.yaw); B.setXYZW(i, f.a, f.b, f.t, f.seed); C.setXYZW(i, f.gx, f.gz, (l.mask | f.held | BOOTS), l.pattern); D.setXYZW(i, l.size, l.wide, l.head, 0);
  }
  done(): void {
    for (const m of [this.mesh, this.shadow]) if (m) { m.visible = this.n > 0; (m.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; }
    if (this.n) for (const a of this.at) a.needsUpdate = true;
    this.n = 0;
  }
}
const BOOTS = parts('boots');

/** Up to where the closest copy is drawn, and the middle one, metres. Each is swapped only where it is less than a pixel different. */
const NEAR = 20, MID = 56;
/** Dozens of guests in a handful of draws: every pose is worked out once, kept in a texture, and played back per figure. */
export class Crowd {
  readonly group = new THREE.Group();
  private readonly troops = {} as Record<RiderKind, Troop[]>;
  private readonly view = new THREE.Frustum(); private readonly m = new THREE.Matrix4(); private readonly ball = new THREE.Sphere(new THREE.Vector3(), 3.5);
  private readonly look = { mask: 0, pattern: 0, size: 1, wide: 1, head: 1, kid: false };
  private constructor() {}

  static async create(most: number): Promise<Crowd> {
    const c = new Crowd();
    for (const kind of ['ski', 'board', 'foot'] as const) {
      const src = (await model(kind === 'board' ? 'crowdBoard' : 'crowdSki')).scene, r = Rider.raw(src, kind), body = r.mesh, more = await r.extras();
      // hands hold skis only on foot, and ski boots come off there
      const all = PARTS.filter((p) => p !== 'helmet' && p !== 'goggles' && p !== 'body' && (kind === 'foot' || !['skis', 'board', 'phone', 'cup', 'boots'].includes(p)));
      more.geometry = piece(more.geometry, parts(...all));
      if (kind === 'foot') body.geometry = r.bare(body);
      const b = bake(r, [body, more], POSES[kind].map((n) => shape(kind, n))), near = await lean(b.geo, 0.003), mid = await lean(b.geo, 0.012), far = await lean(b.geo, 0.035);
      c.troops[kind] = [new Troop(b, near.index!, 48, far.index!), new Troop(b, mid.index!, most, null), new Troop(b, far.index!, most, null)];
      for (const t of c.troops[kind]) { c.group.add(t.mesh); if (t.shadow) c.group.add(t.shadow); }
    }
    return c;
  }
  /** Where the camera looks, so nobody behind it is drawn. */
  from(camera: THREE.Camera): void { this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), (camera as any).coordinateSystem ?? THREE.WebGPUCoordinateSystem); }
  /** Show one figure this frame, d2 metres away squared. */
  put(f: Figure, d2: number): void {
    this.ball.center.set(f.x, f.y + 1, f.z);
    if (!this.view.intersectsSphere(this.ball)) return;
    const T = this.troops[f.kind], i = d2 < NEAR * NEAR && T[0].n < T[0].max ? 0 : d2 < MID * MID ? 1 : 2;
    T[i].put(f, outfit(f.seed, this.look));
  }
  done(): void { for (const k of ['ski', 'board', 'foot'] as const) for (const t of this.troops[k]) t.done(); }
}

/** Skin the body and everything worn in every pose. One strip of the texture for each pose, with where the head turns in the last place. */
function bake(r: Rider, meshes: THREE.SkinnedMesh[], poses: Pose[]): Baked {
  const H = THREE.DataUtils.toHalfFloat, M = new THREE.Matrix4(), v = new THREE.Vector3(), a = new THREE.Vector3(), q = new THREE.Vector3(), hp = new THREE.Vector3();
  // only the corners that are used
  const used = meshes.map((m) => { const at = new Map<number, number>(), idx = m.geometry.index!; for (let i = 0; i < idx.count; i++) { const k = idx.getX(i); if (!at.has(k)) at.set(k, at.size); } return at; });
  const n = used[0].size + used[1].size, wide = 2048, rows = Math.ceil((n + 1) / wide), high = rows * poses.length;
  const out = [new Uint16Array(wide * high * 4), new Uint16Array(wide * high * 4)], rest = new Float32Array(n * 3), up = new Float32Array(n * 3), cs = new Float32Array(n * 3), index: number[] = [];
  const skin = (m: THREE.SkinnedMesh, b: THREE.Matrix4[], i: number): number => {
    const g = m.geometry, P = g.getAttribute('position') as THREE.BufferAttribute, N = g.getAttribute('normal') as THREE.BufferAttribute, I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'); let head = 0, sum = 0;
    a.set(0, 0, 0); q.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k);
      if (!w) continue;
      const j = I.getComponent(i, k); M.copy(b[j]); sum += w;
      a.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(M), w);
      q.addScaledVector(v.fromBufferAttribute(N, i).transformDirection(M), w);
      if (m.skeleton.bones[j].name === 'head') head += w;
    }
    a.divideScalar(sum); q.normalize(); return head / sum;
  };
  const bones = (m: THREE.SkinnedMesh) => m.skeleton.bones.map((o, k) => new THREE.Matrix4().multiplyMatrices(o.matrixWorld, m.skeleton.boneInverses[k]));
  r.root.position.set(0, 0, 0); r.root.quaternion.identity(); r.root.updateMatrixWorld(true);
  meshes.forEach((m, e) => {
    const g = m.geometry, B = bones(m), off = e ? used[0].size : 0, uv = g.getAttribute('uv'), uv1 = g.getAttribute('uv1'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), idx = g.index!;
    for (const [i, k] of used[e]) {
      skin(m, B, i); rest.set([a.x, a.y, a.z], (k + off) * 3); up.set([q.x, q.y, q.z], (k + off) * 3);
      if (e) { cs.set([1, Math.floor(uv.getX(i) * 32), Math.floor(uv.getY(i) * 32)], (k + off) * 3); continue; }
      let best = 0; for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, best)) best = j;
      const slot = Math.min(15, Math.floor(uv1.getX(i) * 16)), head = m.skeleton.bones[si.getComponent(i, best)].name === 'head';
      cs.set([uv.getX(i), slot, !head ? 0 : slot === 6 || slot === 14 ? 1 : slot === 7 || slot === 8 || slot === 4 ? 2 : 0], (k + off) * 3);
    }
    for (let i = 0; i < idx.count; i++) index.push(used[e].get(idx.getX(i))! + off);
  });
  poses.forEach((pose, row) => {
    r.root.position.set(0, 0, 0); r.root.quaternion.identity();
    r.pose(pose);
    if (pose.fallen) { r.root.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2); r.root.position.set(0, 0.16, 0.9); } r.root.updateMatrixWorld(true);
    const write = (i: number, w: number) => { const o = (row * rows * wide + i) * 4; out[0][o] = H(a.x); out[0][o + 1] = H(a.y); out[0][o + 2] = H(a.z); out[0][o + 3] = H(w); out[1][o] = H(q.x); out[1][o + 1] = H(q.y); out[1][o + 2] = H(q.z); out[1][o + 3] = H(1); };
    meshes.forEach((m, e) => { const B = bones(m); for (const [i, k] of used[e]) write(k + (e ? used[0].size : 0), skin(m, B, i)); });
    a.copy(r.bone('head').getWorldPosition(hp)); write(n, 1);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(rest, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3)); geo.setAttribute('cs', new THREE.BufferAttribute(cs, 3)); geo.setIndex(index);
  const [p, nn] = out.map((d) => { const t = new THREE.DataTexture(d, wide, high, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; });
  return { geo, p, n: nn, wide, rows, count: n };
}
