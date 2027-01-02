import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { BLOWERS } from '../sim/blower';
import { SQUASH_LOADER, type Loader, type Machine } from '../sim/machines';
import { Rams, Whip } from './rams';
import { Weathering, dress, lamps, turnBeacon, turnWiper } from './snowcatmodel';
import type { CamView, MachineView } from './view';

/** Numbers shared with tools/blender/loader.py: the wheels, and the arms from their hinge to the blower. */
const RADIUS = 0.56, DOWN = -0.49, OUT = 0.68, ARM = Math.hypot(OUT, DOWN), REST = Math.atan2(DOWN, OUT);

export class LoaderModel implements MachineView {
  readonly root: THREE.Group;
  readonly look: MachineLook;
  private readonly size: number;
  readonly lamps = lamps();
  readonly views: CamView[];
  readonly lean: [number, number] = [0.05, 0.1];
  readonly chase: { dist: number; up: number };
  readonly rough = 0.7;
  wipers = false;
  readonly glass = glassLook(0.72, [0.997, -0.08], [[0, 1.24]], [0.2, 0.84]);
  readonly stack: [number, number, number];
  private readonly weather: Weathering;
  private readonly node: Map<string, THREE.Object3D>;
  private readonly wheels: THREE.Object3D[];
  private readonly ride = [0, 0, 0, 0];
  private readonly dial = new THREE.Vector3(0, 0.224, -0.975).normalize();
  private readonly column = new THREE.Vector3(0, 0.86, -0.5).normalize();
  private readonly wheel0: THREE.Quaternion;
  private readonly tmp = new THREE.Quaternion();
  private readonly rams: Rams;
  private readonly whip: Whip;

  private constructor(scene: THREE.Object3D, id: string) {
    const B = BLOWERS[id], g = (this.size = B.size);
    this.look = { snow: TSL.uniform(0.06), paint: id === 'blower2' ? { from: 'red', to: 0xd8a012 } : undefined };
    this.chase = { dist: 8.4 * g, up: 2.1 * g }; this.stack = [-0.34 * g, 2.26 * g, -1.18 * g];
    this.weather = new Weathering(this.look, this.glass);
    const d = dress(scene, this.look, this.lamps, this.glass);
    this.root = d.root; this.node = d.node;
    this.wheels = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].map((n) => this.find(n));
    this.wheel0 = this.find('steer_wheel').quaternion.clone();
    const at = (n: string) => this.find(n).position.toArray().map((v) => v * g) as [number, number, number];
    this.views = [
      { name: 'Chase', kind: 'chase' },
      { name: 'Cab', kind: 'cab', at: at('cam_cab'), yaw: 0, pitch: -0.16, fov: 74 },
      { name: 'Blower', kind: 'tool', at: at('cam_blade'), yaw: 0, pitch: -0.5, fov: 76 },
      { name: 'Orbit', kind: 'orbit' },
    ];
    this.rams = new Rams(this.find('body'), this.node); this.whip = new Whip(this.node.get('whip'), this.root, 1.1);
    this.root.scale.setScalar(g); this.find('head').scale.x = B.half / (1.1 * g);
  }
  static async create(id = 'blower'): Promise<LoaderModel> {
    const t = new LoaderModel((await model('loader')).scene, id);
    await shadowStandIns(t.root, true);  joinStandIns(t.root);
    return t;
  }
  find(n: string): THREE.Object3D { const o = this.node.get(n); if (!o) throw new Error(`loader model has no part called ${n}`); return o; }

  sync(m: Machine, dt: number, ground: number): void {
    const L = m as Loader, B = L.blower;
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    this.weather.update(this.root, m, this.wipers, dt);
    this.wheels.forEach((o, u) => {
      o.rotation.set(m.travel[u] / (RADIUS * this.size), u < 2 ? L.wheelAngle : -L.wheelAngle, 0, 'YXZ');
      const up = m.body.pen[u] > 0 ? Math.max(-0.1, Math.min(0.12, m.body.pen[u] - SQUASH_LOADER)) : -0.1, y = (this.ride[u] += (up - this.ride[u]) * (dt ? Math.min(1, dt * 30) : 1));
      o.position.y = (o.userData.y0 ??= o.position.y) + y / this.size;
    });
    this.find('steer_wheel').quaternion.copy(this.wheel0).premultiply(this.tmp.setFromAxisAngle(this.column, -L.wheelAngle * 7));
    // the arms swing up about their hinge, and the blower hangs level from them
    const lift = Math.asin(Math.max(-0.98, Math.min(0.6, (DOWN + (Math.max(m.blade.set, ground) + 0.01) / this.size) / ARM))) - REST;
    this.find('arm').rotation.x = -lift;
    this.find('head').rotation.set(lift, 0, m.blade.tilt);
    this.find('auger').rotation.x = B.turn; this.find('chute').rotation.y = B.chute;
    this.rams.update(); this.whip.update(dt, m.rpm * 0.05 + B.spin * 0.04); turnBeacon(this.lamps, dt);
    const needle = (n: string, v: number) => this.find(n).quaternion.setFromAxisAngle(this.dial, 2.09 - 4.18 * Math.min(1, Math.max(0, v)));
    needle('needle_rpm', m.rpm); needle('needle_temp', 0.48 + m.strain * 0.08); needle('needle_fuel', m.fuel);
    turnWiper(this.find('wiper'), 0.08, 0.997, -(this.weather.sweep - 0.5) * 1.5);
  }
}
