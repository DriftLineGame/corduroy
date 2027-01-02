import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { Rider, stand } from '../game/rider';
import { SQUASH_QUAD, type Machine, type Quad } from '../sim/machines';
import { dress, lamps } from './snowcatmodel';
import type { CamView, MachineView } from './view';

/** Numbers shared with tools/blender/quad.py: the wheels, and the plow's arm from its hinge to the plow. */
const RADIUS = 0.32, ARM = 0.94;
const WHEELS = [['wheel_FL', 0], ['wheel_FR', 1], ['wheel_RL', 2], ['wheel_RR', 3]] as const;

/** The quad and whoever is riding it. */
export class QuadModel implements MachineView {
  readonly root: THREE.Group;
  readonly look: MachineLook = { snow: TSL.uniform(0.03) };
  readonly lamps = lamps();
  readonly views: CamView[];
  readonly lean: [number, number] = [0.05, 0.12];
  readonly chase = { dist: 5.2, up: 1.35 };
  readonly rough = 0.75;
  readonly stack: [number, number, number] = [-0.24, 0.55, -1.0];
  wipers = false;
  /** Someone sits on it while it is in use. */
  manned = false;
  private readonly pose = stand();
  private readonly node: Map<string, THREE.Object3D>;
  private readonly ride = [0, 0, 0, 0];

  private constructor(scene: THREE.Object3D, readonly rider: Rider) {
    const d = dress(scene, this.look, this.lamps, glassLook(9, [1, 0], [[0, 9]], [0, 0]));
    this.root = d.root; this.node = d.node;
    this.root.add(rider.root);
    const at = (n: string) => this.find(n).position.toArray() as [number, number, number];
    this.views = [{ name: 'Chase', kind: 'chase' }, { name: 'Rider', kind: 'cab', at: at('cam_cab'), yaw: 0, pitch: -0.2, fov: 74 }, { name: 'Plow', kind: 'tool', at: at('cam_blade'), yaw: 0.12, pitch: -0.62, fov: 74 }, { name: 'Orbit', kind: 'orbit' }];
  }
  static async create(): Promise<QuadModel> {
    const s = new QuadModel((await model('quad')).scene, await Rider.create('foot', { jacketA: 0x35524a, jacketB: 0xb98a4a, pants: 0x3a3632, helmet: 0x2b3a36, lens: 0x4a3a20, boot: 0x2a2826, bootB: 0x6a4a2c }));
    await shadowStandIns(s.root, true);  joinStandIns(s.root);
    return s;
  }
  find(n: string): THREE.Object3D { const o = this.node.get(n); if (!o) throw new Error(`quad model has no part called ${n}`); return o; }
  sync(m: Machine, dt: number, ground: number): void {
    const q = m as Quad, p = this.pose;
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    for (const [n, u] of WHEELS) {
      const o = this.find(n), up = m.body.pen[u] > 0 ? Math.max(-0.1, Math.min(0.1, m.body.pen[u] - SQUASH_QUAD)) : -0.1;
      o.rotation.set(m.travel[u] / RADIUS, u < 2 ? q.wheelAngle : 0, 0, 'YXZ');
      o.position.y = (o.userData.y0 ??= o.position.y) + (this.ride[u] += (up - this.ride[u]) * (dt ? Math.min(1, dt * 30) : 1));
    }
    this.find('bars').rotation.y = q.wheelAngle * 0.9;
    const lift = Math.asin(Math.max(-0.4, Math.min(0.5, (Math.max(m.blade.set, ground) + 0.01) / ARM)));
    this.find('plow_arm').rotation.x = -lift;
    this.find('plow').rotation.set(lift, m.blade.yaw, m.blade.tilt, 'YXZ');
    this.rider.root.visible = this.manned;
    if (this.manned) {
      p.time += dt; p.sit = 2; p.bars = q.wheelAngle * 0.9; p.lean = Math.max(-1, Math.min(1, -q.wheelAngle * Math.min(1, m.speed / 6) * 2.4)); p.look = q.wheelAngle * 0.7;
      this.rider.eyes = m.view === 1;
      this.rider.pose(p, dt);
    }
  }
}
