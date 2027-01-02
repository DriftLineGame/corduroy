import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { model } from './assets';
import { keepNormals, machineMaterial, type MachineLook } from './materials';
import { LEAN_AT, LEAN_OFF, lean, rough } from './casters';
import { unpack } from '../vehicles/snowcatmodel';

const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);

/** Many copies of one part, drawn in full unless they are so far away that nobody could tell. Only what is in view is drawn; shadows come from a light version. */
class Stock {
  private readonly near: THREE.InstancedMesh[] = [];
  private readonly far: THREE.InstancedMesh[] = [];
  private readonly cast: THREE.InstancedMesh;
  private n = 0; private f = 0; private all = 0;
  /** Middle and size of one copy, to tell whether it is in view. */
  private readonly ball = new THREE.Sphere(); private readonly b = new THREE.Sphere();
  constructor(readonly max: number, parts: { geo: THREE.BufferGeometry; lite: THREE.BufferGeometry; cast: THREE.BufferGeometry; mat: THREE.Material; solid: boolean }[], group: THREE.Group, private readonly tint: boolean) {
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, like?: THREE.InstancedMesh) => {
      const c = new THREE.InstancedMesh(g, m, max);
      if (like) { c.instanceMatrix = like.instanceMatrix; c.instanceColor = like.instanceColor; } else { c.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (tint) { c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); c.instanceColor.setUsage(THREE.DynamicDrawUsage); } }
      c.count = 0; c.frustumCulled = false; c.receiveShadow = true; c.visible = false;
      group.add(c);
      return c;
    };
    for (const p of parts) { if (this.ball.radius <= 0) this.ball.copy(p.geo.boundingSphere!); else this.ball.union(p.geo.boundingSphere!); }
    for (const p of parts) { this.near.push(mk(p.geo, p.mat, this.near[0])); if (p.solid) this.far.push(mk(p.lite, p.mat, this.far[0])); }
    this.cast = mk(parts[0].cast, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
    this.cast.instanceColor = null; this.cast.castShadow = true; this.cast.receiveShadow = false; this.cast.layers.mask = 0b110;
  }
  put(m: THREE.Matrix4, eye: THREE.Vector3, view: THREE.Frustum, color?: THREE.Color): void {
    if (this.all >= this.max) return;
    this.cast.setMatrixAt(this.all++, m);
    const b = this.b.copy(this.ball).applyMatrix4(m), close = b.center.distanceTo(eye) - b.radius < LEAN_AT;
    if (!view.intersectsSphere(b)) return;
    const a = close ? this.near[0] : this.far[0], i = close ? this.n++ : this.f++;
    a.setMatrixAt(i, m);
    if (this.tint && color) a.instanceColor!.setXYZ(i, color.r, color.g, color.b);
  }
  done(): void {
    const set = (l: THREE.InstancedMesh[], n: number) => { for (const m of l) { m.count = n; m.visible = n > 0; } if (n) { l[0].instanceMatrix.needsUpdate = true; if (l[0].instanceColor) l[0].instanceColor.needsUpdate = true; } };
    set(this.near, this.n); set(this.far, this.f); set([this.cast], this.all);
    this.n = this.f = this.all = 0;
  }
}

/** A race gate's marker: a springy pole with a cloth panel on its outer side, the way ski clubs set them. Model +X is the side the cloth hangs on. */
function gateFlag(color: number): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [], c = new THREE.Color(color), pale = new THREE.Color(0xe9edf2), dark = new THREE.Color(0x23262b);
  const pole = (y0: number, y1: number, r: number, k: THREE.Color) => parts.push([new THREE.CylinderGeometry(r, r, y1 - y0, 12, 1).translate(0, (y0 + y1) / 2, 0), k]);
  pole(-0.5, 0.34, 0.021, dark); pole(0.34, 1.86, 0.017, c); parts.push([new THREE.SphereGeometry(0.02, 12, 8).translate(0, 1.86, 0), pale]);
  // the cloth, a little slack between its two seams
  const w = 0.62, hi = 0.52, cloth = new THREE.PlaneGeometry(w, hi, 14, 8), p = cloth.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getY(i) / hi + 0.5; p.setXYZ(i, 0.015 + u * w, 1.24 + v * hi - u * u * 0.05, Math.sin(u * 7 + v * 1.6) * 0.022 * u); }
  cloth.computeVertexNormals(); parts.push([cloth, c]);
  const band = new THREE.PlaneGeometry(w, 0.1, 14, 1), b = band.getAttribute('position');
  for (let i = 0; i < b.count; i++) { const u = b.getX(i) / w + 0.5, v = (b.getY(i) + 0.05 + 0.21) / hi; b.setXYZ(i, 0.015 + u * w, 1.24 + v * hi - u * u * 0.05, Math.sin(u * 7 + v * 1.6) * 0.022 * u + 0.004); }
  band.computeVertexNormals(); const back = band.clone(); { const q = back.getAttribute('position'); for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) - 0.008); }
  parts.push([band, pale], [back, pale]);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  for (const [g, k] of parts) { const at = pos.length / 3; pos.push(...(g.getAttribute('position').array as Float32Array)); nor.push(...(g.getAttribute('normal').array as Float32Array)); for (let i = 0; i < g.getAttribute('position').count; i++) col.push(k.r, k.g, k.b); for (const i of g.index!.array) idx.push(at + i); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.setIndex(idx); out.scale(1.2, 1.2, 1.2); out.computeBoundingSphere();
  return out;
}
let cloth: THREE.Material | null = null;
const flagCloth = (): THREE.Material => (cloth ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }));

/** A band laid over the snow that shows where something reaches, while you carry it. */
class Halo {
  readonly mesh: THREE.Mesh;
  private readonly p: THREE.BufferAttribute;
  static readonly SEG = 96;
  constructor(color: number) {
    const N = Halo.SEG, g = new THREE.BufferGeometry(), idx: number[] = [];
    g.setAttribute('position', (this.p = new THREE.BufferAttribute(new Float32Array((N + 1) * 6), 3)));
    for (let i = 0; i < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const m = new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, fog: false });
    m.mrtNode = keepNormals();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 5;
  }
  /** An ellipse: middle, half length along yaw, half width. */
  show(x: number, z: number, L: number, W: number, yaw: number, floor: (x: number, z: number) => number): void {
    const N = Halo.SEG, a = Math.sin(yaw), b = Math.cos(yaw);
    for (let i = 0; i <= N; i++) for (const k of [0, 1]) {
      const t = (i / N) * Math.PI * 2, f = Math.cos(t) * (L - k * 0.45), s = Math.sin(t) * (W - k * 0.45), px = x + a * f + b * s, pz = z + b * f - a * s;
      this.p.setXYZ(i * 2 + k, px, floor(px, pz) + 0.09, pz);
    }
    this.p.needsUpdate = true; this.mesh.visible = true;
  }
  hide(): void { this.mesh.visible = false; }
}

export type Prop = 'gun' | 'gun_head' | 'gun_legs' | 'gun2' | 'gun2_head' | 'gun2_legs' | 'hydrant' | 'tower' | 'tower_jack' | 'tower_legs' | 'tower_m0' | 'tower_m1' | 'tower_m2' | 'tower_head' | 'towbar' | 'car_a' | 'car_b' | 'car_c' | 'bus' | 'pallet' | 'dock' | 'toboggan' | 'box' | 'rail' | 'kink' | 'pole' | 'flag_a' | 'flag_b';
const MOST: Record<Prop, number> = { bus: 1, pallet: 8, dock: 1, gun: 6, gun_head: 6, gun_legs: 6, gun2: 20, gun2_head: 20, gun2_legs: 20, hydrant: 40, tower: 60, tower_jack: 60, tower_legs: 60, tower_m0: 60, tower_m1: 60, tower_m2: 60, tower_head: 60, towbar: 2, car_a: 40, car_b: 40, car_c: 40, toboggan: 2, box: 12, rail: 12, kink: 12, pole: 48, flag_a: 24, flag_b: 24 };
/** Where each gun's head turns, metres up. */
export const PIVOT: Record<string, number> = { gun: 1.426, gun2: 1.736 };
/** The light tower's mast: the pin it folds on (up, ahead), how long a section is, how much of it stays inside the last when down, and where the lamps sit. */
export const MAST = { y: 1.36, z: 0.53, long: 1.72, down: 0.10, head: 1.86 };

/** Everything that stands about on the hill in numbers: snow guns, hydrants, light towers and guests' cars. */
export class Gear {
  readonly group = new THREE.Group();
  /** Light towers on, 0 to 1. */
  readonly lit = TSL.uniform(0);
  /** Headlights of cars, 0 to 1. */
  readonly head = TSL.uniform(0);
  readonly halos = [new Halo(0xffb84a), new Halo(0x6fd0ff), new Halo(0x6fd0ff)];
  private readonly stock = {} as Record<Prop, Stock>;
  private readonly m = new THREE.Matrix4(); private readonly q = new THREE.Quaternion(); private readonly q2 = new THREE.Quaternion(); private readonly p = new THREE.Vector3();

  async build(): Promise<void> {
    const look: MachineLook = { snow: TSL.uniform(0.12) }, mats = new Map<string, THREE.Material>();
    const props = (await model('props')).scene, sled = (await model('sled')).scene, park = (await model('park')).scene, fleet = (await model('fleet')).scene;
    const material = (src: THREE.MeshStandardMaterial, k: Prop): THREE.Material => {
      const key = src.name.startsWith('lens_lamp') ? (k.startsWith('tower') ? 'tower' : 'lamp') : src.name + (k.startsWith('car') ? '+paint' : '');
      let m = mats.get(key);
      if (m) return m;
      if (src.name === 'glass') m = new THREE.MeshStandardNodeMaterial({ color: 0x10171d, roughness: 0.08, metalness: 0.1 });
      else if (src.name === 'lens_red') { const n = new THREE.MeshStandardNodeMaterial({ color: 0x7a1512, roughness: 0.25 }); n.emissiveNode = TSL.vec3(1, 0.05, 0.03).mul(this.head.mul(1.4)); m = n; }
      else if (src.name.startsWith('lens_')) { const n = new THREE.MeshStandardNodeMaterial({ color: 0xd8d2c4, roughness: 0.2 }); n.emissiveNode = TSL.vec3(1, 0.86, 0.62).mul(key === 'tower' ? this.lit.mul(16) : this.head.mul(3)); m = n; }
      else m = machineMaterial(src, look, { snowScale: 0.7, paint: k.startsWith('car') });
      mats.set(key, m);
      return m;
    };
    for (const k of Object.keys(MOST) as Prop[]) {
      if (k === 'towbar') { // a plain steel bar one metre long, stretched to fit
        const geo = new THREE.CylinderGeometry(0.032, 0.032, 1, 14, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5); geo.computeBoundingSphere();
        this.stock[k] = new Stock(MOST[k], [{ geo, lite: geo, cast: geo, mat: new THREE.MeshStandardNodeMaterial({ color: 0x3b3e42, roughness: 0.45, metalness: 0.7 }), solid: true }], this.group, false); continue;
      }
      if (k === 'flag_a' || k === 'flag_b') { const g = gateFlag(k === 'flag_a' ? 0xc8271f : 0x1d4fa8); this.stock[k] = new Stock(MOST[k], [{ geo: g, lite: g, cast: g, mat: flagCloth(), solid: true }], this.group, false); continue; }
      const node = (k === 'toboggan' ? sled : k === 'bus' || k === 'pallet' || k === 'dock' ? fleet : k === 'box' || k === 'rail' || k === 'kink' || k === 'pole' ? park : props).getObjectByName(k);
      if (!node) throw new Error(`props model has no part called ${k}`);
      node.updateWorldMatrix(true, true);
      const inv = node.matrixWorld.clone().invert(), parts: ConstructorParameters<typeof Stock>[1] = [], heads = new Set<THREE.Object3D>();
      if (!k.endsWith('_head')) node.traverse((o) => { if (o !== node && /_head$/.test(o.name)) o.traverse((c) => heads.add(c)); });
      const list: THREE.Mesh[] = [];
      node.traverse((o) => { if ((o as THREE.Mesh).isMesh && !heads.has(o) && !o.name.endsWith('_shadow')) list.push(o as THREE.Mesh); });
      for (const m of list) {
        const geo = m.geometry.clone();
        unpack(geo, new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
        geo.computeBoundingSphere();
        parts.push({ geo, lite: await lean(geo, LEAN_OFF), cast: await rough(geo, k.startsWith('car') ? 0.09 : 0.16), mat: material(m.material as THREE.MeshStandardMaterial, k), solid: true });
      }
      parts.sort((a, b) => b.geo.index!.count - a.geo.index!.count);
      this.stock[k] = new Stock(MOST[k], parts, this.group, k.startsWith('car'));
    }
    this.group.add(...this.halos.map((h) => h.mesh));
  }

  private readonly eye = new THREE.Vector3(); private readonly view = new THREE.Frustum(); private readonly one = new THREE.Vector3(1, 1, 1);
  /** What the camera sees. Call before putting anything. */
  look(camera: THREE.PerspectiveCamera): void { this.eye.setFromMatrixPosition(camera.matrixWorld); this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth); }
  /** One copy at a place and turn, stretched along itself if asked. */
  set(k: Prop, p: THREE.Vector3, q: THREE.Quaternion, color?: THREE.Color, long = 1): void { this.stock[k].put(this.m.compose(p, q, this.one.set(1, 1, long)), this.eye, this.view, color); }
  put(k: Prop, x: number, y: number, z: number, yaw: number, tilt = 0, color?: THREE.Color): void {
    this.q.setFromAxisAngle(UP, yaw);
    if (tilt) this.q.multiply(this.q2.setFromAxisAngle(this.p.set(1, 0, 0), tilt));
    this.stock[k].put(this.m.compose(this.p.set(x, y, z), this.q, ONE), this.eye, this.view, color);
  }
  done(): void { for (const k in this.stock) this.stock[k as Prop].done(); }
}
