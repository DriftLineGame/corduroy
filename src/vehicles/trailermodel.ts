import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { machineMaterial, type MachineLook } from '../render/materials';
import type { Trailer } from '../sim/trailer';

/** The flat trailer, and the tow bars the trucks carry for it. */
export class TrailerModel {
  readonly root = new THREE.Group();
  /** Red lamps, 0 to 1. */
  readonly brake = TSL.uniform(0);
  private readonly look: MachineLook = { snow: TSL.uniform(0.1) };
  private readonly mats = new Map<string, THREE.Material>();
  private ramp!: THREE.Object3D;
  private bar!: THREE.Object3D;
  /** 0 up, 1 down on the snow. */
  open = 0;

  static async create(): Promise<TrailerModel> {
    const t = new TrailerModel(), src = (await model('yard')).scene;
    const take = (n: string) => { const o = src.getObjectByName(n); if (!o) throw new Error(`yard model has no part called ${n}`); const c = o.clone(); c.traverse((m) => { const k = m as THREE.Mesh; if (k.isMesh) { k.material = t.material(k.material as THREE.MeshStandardMaterial); k.castShadow = k.receiveShadow = true; } }); return c; };
    const body = take('trailer');
    body.position.set(0, 0, 0);
    t.root.add(body);
    t.ramp = body.getObjectByName('ramp')!;
    t.bar = take('hitch'); t.bar.position.set(0, 0, 0);
    await shadowStandIns(t.root);  joinStandIns(t.root);
    return t;
  }
  private material(m: THREE.MeshStandardMaterial): THREE.Material {
    let o = this.mats.get(m.name);
    if (!o) {
      if (m.name === 'lens_red') { const n = new THREE.MeshStandardNodeMaterial({ color: 0x7a1512, roughness: 0.25 }); n.emissiveNode = TSL.vec3(1, 0.05, 0.03).mul(this.brake); o = n; } else o = machineMaterial(m, this.look, { snowScale: 0.7 });
      this.mats.set(m.name, o);
    }
    return o;
  }
  /** Give a truck its tow bar, once. */
  fit(truck: THREE.Object3D): void {
    if (truck.userData.bar) return;
    const b = this.bar.clone(); b.position.set(0, 0.46, -2.92); truck.userData.bar = b; truck.add(b);
  }
  sync(t: Trailer): void {
    this.root.position.copy(t.p); this.root.quaternion.copy(t.q);
    // the hinge is 0.6 m up and the ramp 1.75 m long, so it meets the snow at about 110 degrees
    this.ramp.rotation.x = -this.open * 1.92;
  }
}
