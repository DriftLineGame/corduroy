import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { Rider, stand } from '../game/rider';
import type { Machine, Sled } from '../sim/machines';
import { dress, lamps } from './snowcatmodel';
import type { CamView, MachineView } from './view';

/** The snowmobile, whoever is riding it, and the rescue sled it can pull. */
export class SledModel implements MachineView {
  readonly root: THREE.Group;
  readonly look: MachineLook = { snow: TSL.uniform(0.02) };
  readonly lamps = lamps();
  readonly views: CamView[];
  readonly lean: [number, number] = [0, 0];
  readonly chase = { dist: 5.6, up: 1.35 };
  readonly rough = 0.7;
  readonly stack: [number, number, number] = [-0.3, 0.28, 0.75];
  wipers = false;
  /** Someone sits on it while it is in use. */
  manned = false;
  /** The rescue sled, in the world and not on the machine, so it can swing behind. */
  readonly toboggan: THREE.Object3D;
  private readonly pose = stand();
  private readonly node: Map<string, THREE.Object3D>;
  private readonly hitch = new THREE.Vector3(); private readonly up = new THREE.Vector3(0, 1, 0);
  private swing = NaN;

  private constructor(scene: THREE.Object3D, readonly rider: Rider) {
    const d = dress(scene, this.look, this.lamps, glassLook(9, [1, 0], [[0, 9]], [0, 0]));
    this.root = d.root; this.node = d.node;
    this.toboggan = this.find('toboggan');
    this.toboggan.removeFromParent();
    this.toboggan.visible = false;
    this.root.add(rider.root);
    const at = (n: string) => this.find(n).position.toArray() as [number, number, number];
    this.views = [{ name: 'Chase', kind: 'chase' }, { name: 'Rider', kind: 'cab', at: at('cam_cab'), yaw: 0, pitch: -0.16, fov: 74 }, { name: 'Orbit', kind: 'orbit' }];
  }
  static async create(): Promise<SledModel> {
    const s = new SledModel((await model('sled')).scene, await Rider.create('foot', { jacketA: 0x35524a, jacketB: 0xb98a4a, pants: 0x3a3632, helmet: 0x2b3a36, lens: 0x4a3a20, boot: 0x2a2826, bootB: 0x6a4a2c }));
    await shadowStandIns(s.root, true);  joinStandIns(s.root); await shadowStandIns(s.toboggan); joinStandIns(s.toboggan);
    return s;
  }
  find(n: string): THREE.Object3D {
    const o = this.node.get(n);
    if (!o) throw new Error(`snowmobile model has no part called ${n}`);
    return o;
  }
  sync(m: Machine, dt: number, _ground: number): void {
    const s = m as Sled, p = this.pose;
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    this.find('ski_L').rotation.y = this.find('ski_R').rotation.y = s.skis;
    // each ski rides on the snow it touches, on its own springs
    for (const [n, x] of SKIS) {
      const k = this.find(n), y0 = (k.userData.y0 ??= k.position.y) as number, at = m.body.at(x, 0, 1.1, this.hitch), up = Math.max(-0.05, Math.min(0.13, m.surface.snow.height(at.x, at.z) - at.y - 0.008));
      k.position.y += (y0 + up - k.position.y) * Math.min(1, dt > 0 ? dt * 22 : 1);
    }
    this.find('bars').rotation.y = s.skis * 0.9;
    // lugs run round by repeating the same small step
    this.find('lugs').position.z = -((((m.travel[0] % 0.063) + 0.063) % 0.063) - 0.03) * 0.35;
    this.rider.root.visible = this.manned;
    if (this.manned) {
      p.time += dt; p.sit = 2; p.bars = s.skis * 0.9; p.lean = Math.max(-1, Math.min(1, -s.skis * Math.min(1, m.speed / 8) * 4)); p.look = s.skis * 0.8;
      this.rider.eyes = m.view === 1;
      this.rider.pose(p, dt);
    }
    if (this.toboggan.visible) {
      // the tongue follows the hitch, and the load trails behind it on whatever snow is there
      const t = this.toboggan, h = m.body.at(0, 0, -1.64, this.hitch);
      if (Number.isNaN(this.swing)) { this.swing = m.body.heading; t.position.copy(h); }
      const bx = t.position.x - Math.sin(this.swing) * 1.6, bz = t.position.z - Math.cos(this.swing) * 1.6;
      if (h.distanceToSquared(t.position) > 1e-6) this.swing = Math.atan2(h.x - bx, h.z - bz);
      t.position.copy(h);
      const y = m.surface.snow.height(h.x - Math.sin(this.swing) * 1.8, h.z - Math.cos(this.swing) * 1.8);
      t.quaternion.setFromAxisAngle(this.up, this.swing).multiply(TILT.setFromAxisAngle(SIDE, Math.atan2(y - h.y, 1.8)));
    } else this.swing = NaN;
  }
}
const SKIS = [['ski_L', 0.49], ['ski_R', -0.49]] as const;
const TILT = new THREE.Quaternion(), SIDE = new THREE.Vector3(1, 0, 0);
