import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { Rider, stand } from '../game/rider';
import { Forklift, SQUASH_LIFT, type Machine } from '../sim/machines';
import { Rams } from './rams';
import { dress, lamps, turnBeacon } from './snowcatmodel';
import type { CamView, MachineView } from './view';

/** Numbers shared with tools/blender/forklift.py. */
const WHEELS = [['wheel_FL', 0, 0.38], ['wheel_FR', 1, 0.38], ['wheel_RL', 2, 0.3], ['wheel_RR', 3, 0.3]] as const;

/** The forklift, its mast and whoever drives it. */
export class ForkliftModel implements MachineView {
  readonly root: THREE.Group;
  readonly look: MachineLook = { snow: TSL.uniform(0.03) };
  readonly lamps = lamps();
  readonly views: CamView[];
  readonly lean: [number, number] = [0.02, 0.1];
  readonly chase = { dist: 6.2, up: 1.5 };
  readonly rough = 0.5;
  readonly stack: [number, number, number] = [-0.28, 1.0, -1.2];
  wipers = false;
  manned = false;
  private readonly pose = stand();
  private readonly node: Map<string, THREE.Object3D>;
  private readonly ride = [0, 0, 0, 0];
  private readonly rams: Rams;
  private readonly column = new THREE.Vector3(0, 0.91, -0.42).normalize();
  private readonly wheel0: THREE.Quaternion;
  private readonly tmp = new THREE.Quaternion();
  private readonly low: [number, number];

  private constructor(scene: THREE.Object3D, readonly rider: Rider) {
    const d = dress(scene, this.look, this.lamps, glassLook(9, [1, 0], [[0, 9]], [0, 0]));
    this.root = d.root; this.node = d.node;
    this.root.add(rider.root);
    this.wheel0 = this.find('steer_wheel').quaternion.clone();
    this.low = [this.find('mast_in').position.y, this.find('carriage').position.y];
    const at = (n: string) => this.find(n).position.toArray() as [number, number, number];
    this.views = [{ name: 'Chase', kind: 'chase' }, { name: 'Seat', kind: 'cab', at: at('cam_cab'), yaw: 0, pitch: -0.24, fov: 74 }, { name: 'Forks', kind: 'tool', at: at('cam_blade'), yaw: 0.2, pitch: -0.62, fov: 76 }, { name: 'Orbit', kind: 'orbit' }];
    this.rams = new Rams(this.find('body'), this.node);
  }
  static async create(): Promise<ForkliftModel> {
    const s = new ForkliftModel((await model('forklift')).scene, await Rider.create('foot', { jacketA: 0xc25a1c, jacketB: 0x2f3336, pants: 0x3a3632, helmet: 0xd9b23a, lens: 0x4a3a20, boot: 0x2a2826, bootB: 0x6a4a2c }));
    await shadowStandIns(s.root, true);  joinStandIns(s.root);
    return s;
  }
  find(n: string): THREE.Object3D { const o = this.node.get(n); if (!o) throw new Error(`forklift model has no part called ${n}`); return o; }
  sync(m: Machine, dt: number, _ground: number): void {
    const f = m as Forklift, p = this.pose;
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    for (const [n, u, R] of WHEELS) {
      const o = this.find(n), up = m.body.pen[u] > 0 ? Math.max(-0.05, Math.min(0.06, m.body.pen[u] - SQUASH_LIFT)) : -0.05;
      o.rotation.set(m.travel[u] / R, u < 2 ? 0 : -f.wheelAngle, 0, 'YXZ');
      o.position.y = (o.userData.y0 ??= o.position.y) + (this.ride[u] += (up - this.ride[u]) * (dt ? Math.min(1, dt * 30) : 1));
    }
    this.find('steer_wheel').quaternion.copy(this.wheel0).premultiply(this.tmp.setFromAxisAngle(this.column, -f.wheelAngle * 4));
    // the chains pull the forks up twice as fast as the inner mast rises
    const top = Math.max(0, f.forks - 0.35) * 0.56;
    this.find('mast').rotation.x = -0.05 * Math.min(1, f.forks * 4);
    this.find('mast_in').position.y = this.low[0] + top; this.find('carriage').position.y = this.low[1] + f.forks;
    this.rams.update(); turnBeacon(this.lamps, dt);
    this.rider.root.visible = this.manned;
    if (this.manned) {
      p.time += dt; p.sit = 3; p.bars = f.wheelAngle * 1.4; p.look = m.speed < -0.3 ? 2.2 : -f.wheelAngle * 0.3;
      this.rider.eyes = m.view === 1;
      this.rider.pose(p, dt);
    }
  }
}
