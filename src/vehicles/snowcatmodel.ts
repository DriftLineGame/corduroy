import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassMaterial, lampMaterial, machineMaterial, type MachineLook } from '../render/materials';
import { shadowStandIns } from '../render/casters';
import { TrackBelts } from './tracks';

/** Numbers shared with tools/blender/snowcat.py. */
export const CAT = {
  trackX: 1.36, trackW: 1.25, pitch: 0.185,
  wheels: [[-1.42, 0.41, 0.35], [-0.72, 0.41, 0.35], [-0.02, 0.41, 0.35], [0.68, 0.41, 0.35], [1.36, 0.43, 0.35]] as [number, number, number][],
  idler: [2.02, 0.63, 0.32] as [number, number, number],
  sprocket: [-2.1, 0.66, 0.33] as [number, number, number],
  blade: { half: 2.78, f: 3.16 },
  tiller: { half: 4.08, f: -3.6 },
};

export type Lamps = Record<'head' | 'work' | 'tail' | 'beacon' | 'dash', { material: THREE.Material; on: { value: number } }>;

export function lamps(): Lamps {
  return {
    head: lampMaterial(0xfff0d2, 9), work: lampMaterial(0xfff0d2, 11), tail: lampMaterial(0xd01a10, 2.2), beacon: lampMaterial(0xff8a10, 6), dash: lampMaterial(0xffb35a, 0.9),
  };
}

/** Clone a glTF scene, swapping in live materials. Returns nodes by name. */
export function dress(scene: THREE.Object3D, look: MachineLook, L: Lamps): { root: THREE.Group; node: Map<string, THREE.Object3D> } {
  const root = new THREE.Group();
  root.add(scene.clone(true));
  const node = new Map<string, THREE.Object3D>();
  const made = new Map<string, THREE.Material>();
  root.traverse((o) => {
    if (o.name) node.set(o.name, o);
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    let mat = made.get(src.name);
    if (!mat) {
      if (src.name.startsWith('glass')) mat = glassMaterial();
      else if (src.name.startsWith('lens_')) mat = L[src.name.slice(5) as keyof Lamps]?.material ?? L.head.material;
      else mat = machineMaterial(src, look);
      made.set(src.name, mat);
    }
    m.material = mat;
    m.castShadow = !src.name.startsWith('glass');
    m.receiveShadow = true;
    if (src.name.startsWith('glass')) m.renderOrder = 5;
  });
  return { root, node };
}

export class SnowcatModel {
  readonly root: THREE.Group;
  readonly look: MachineLook = { snow: TSL.uniform(0.0) };
  readonly lamps = lamps();
  private readonly node: Map<string, THREE.Object3D>;
  private readonly belts: TrackBelts;
  private readonly spin: [THREE.Object3D, number, number][] = [];
  private readonly rest = new Map<string, THREE.Euler>();
  private wipe = 0;

  private constructor(scene: THREE.Object3D) {
    const d = dress(scene, this.look, this.lamps);
    this.root = d.root;
    this.node = d.node;
    const link = this.find('link') as THREE.Mesh;
    const geo = link.geometry.clone();
    link.updateWorldMatrix(true, false);
    unpack(geo, link.matrixWorld);
    this.belts = new TrackBelts(geo, link.material as THREE.Material, [...CAT.wheels.map(([f, z, r]) => [f, z, r + 0.018] as [number, number, number]), [CAT.idler[0], CAT.idler[1], CAT.idler[2] + 0.018], [CAT.sprocket[0], CAT.sprocket[1], CAT.sprocket[2] + 0.03]], CAT.trackX, CAT.pitch, CAT.trackW);
    link.parent!.remove(link);
    this.find('body').add(this.belts.mesh);
    for (const s of ['L', 'R']) {
      const side = s === 'L' ? 0 : 1;
      for (let i = 0; i < 5; i++) this.spin.push([this.find(`wheel_${s}${i}`), side, CAT.wheels[i][2]]);
      this.spin.push([this.find(`idler_${s}`), side, CAT.idler[2]], [this.find(`sprocket_${s}`), side, CAT.sprocket[2]]);
    }
    for (const [k, o] of this.node) this.rest.set(k, o.rotation.clone());
  }

  static async create(): Promise<SnowcatModel> {
    const c = new SnowcatModel((await model('snowcat')).scene);
    await shadowStandIns(c.root);
    return c;
  }

  find(n: string): THREE.Object3D {
    const o = this.node.get(n);
    if (!o) throw new Error(`snowcat model has no part called ${n}`);
    return o;
  }

  /** Everything that moves, set from the simulation each frame. */
  pose(p: {
    left: number; right: number; bladeLift: number; bladeYaw: number; bladePitch: number; tillerLift: number; rotor: number;
    steer: number; throttle: number; rpm: number; temp: number; fuel: number; wipers: boolean; dt: number;
  }): void {
    this.belts.update(p.left, p.right);
    for (const [o, side, r] of this.spin) o.rotation.x = (side ? p.right : p.left) / r;
    const arm = this.find('blade_arm'), blade = this.find('blade');
    arm.rotation.x = -p.bladeLift;
    blade.rotation.set(p.bladeLift + p.bladePitch, p.bladeYaw, 0, 'YXZ');
    this.find('tiller_arm').rotation.x = p.tillerLift;
    this.find('tiller').rotation.x = -p.tillerLift * 0.55;
    this.find('flap').rotation.x = p.tillerLift * 0.4;
    this.find('rotor').rotation.x = p.rotor;
    this.find('stick_L').rotation.x = 0.16 * (p.throttle + p.steer);
    this.find('stick_R').rotation.x = 0.16 * (p.throttle - p.steer);
    this.find('joystick').rotation.x = p.bladeLift * 0.3;
    const needle = (n: string, v: number) => { this.find(n).rotation.z = 2.09 - 4.18 * Math.min(1, Math.max(0, v)); };
    needle('needle_rpm', p.rpm);
    needle('needle_temp', p.temp);
    needle('needle_fuel', p.fuel);
    this.wipe += p.wipers ? p.dt * 3.4 : 0;
    if (!p.wipers) this.wipe += (Math.ceil(this.wipe / Math.PI) * Math.PI - this.wipe) * Math.min(1, p.dt * 6);
    const w = (1 - Math.cos(this.wipe * 2)) * 0.36 - 0.12;
    for (const s of ['wiper_L', 'wiper_R']) this.find(s).rotation.z = -w;
  }
}

/** Bake a quantised, node-scaled geometry into plain float metres. */
export function unpack(geo: THREE.BufferGeometry, m: THREE.Matrix4): void {
  for (const k of ['position', 'normal']) {
    const a = geo.getAttribute(k) as THREE.BufferAttribute, out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
    geo.setAttribute(k, new THREE.BufferAttribute(out, 3));
  }
  geo.applyMatrix4(m);
}
