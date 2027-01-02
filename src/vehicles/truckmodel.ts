import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { glassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { SQUASH_TRUCK, TRUCKS, type Machine, type Truck } from '../sim/machines';
import { Rams, Whip } from './rams';
import { Weathering, dress, lamps, turnBeacon, turnWiper } from './snowcatmodel';
import type { CamView, MachineView } from './view';

/** Numbers shared with tools/blender/truck.py. */
const RADIUS = 0.405, ARM = 0.84;

export class TruckModel implements MachineView {
  readonly root: THREE.Group;
  readonly look: MachineLook;
  private readonly size: number;
  readonly lamps = lamps();
  readonly views: CamView[];
  readonly lean: [number, number] = [0.08, 0.16];
  readonly chase: { dist: number; up: number };
  readonly rough = 0.55;
  wipers = false;
  readonly glass = glassLook(1.1, [0.834, -0.551], [[0.62, 1.345], [-0.1, 1.345]], [0.06, 0.52]);
  private readonly weather: Weathering;
  private readonly node: Map<string, THREE.Object3D>;
  private readonly wheels: [THREE.Object3D, number, boolean][];
  private readonly ride = [0, 0, 0, 0];
  private readonly dial = new THREE.Vector3(0, 0.43, -1).normalize();
  private readonly column: THREE.Vector3;
  private readonly wheel0: THREE.Quaternion;
  private readonly tmp = new THREE.Quaternion();
  private readonly rams: Rams;
  private readonly whip: Whip;
  readonly stack: [number, number, number];

  private constructor(scene: THREE.Object3D, id: string) {
    const make = TRUCKS[id], g = (this.size = make.size);
    this.look = { snow: TSL.uniform(0.06), paint: id === 'truck2' ? { from: 'teal', to: 0xc24a12 } : undefined };
    this.chase = { dist: 7.8 * g, up: 1.7 * g };
    this.weather = new Weathering(this.look, this.glass);
    const d = dress(scene, this.look, this.lamps, this.glass);
    this.root = d.root;
    this.node = d.node;
    this.wheels = [['wheel_FL', 0, true], ['wheel_FR', 1, true], ['wheel_RL', 2, false], ['wheel_RR', 3, false]].map(([n, u, s]) => [this.find(n as string), u as number, s as boolean]);
    this.column = new THREE.Vector3(0, 0.51, -0.86).normalize();
    this.wheel0 = this.find('steer_wheel').quaternion.clone();
    const at = (n: string) => this.find(n).position.toArray().map((v) => v * g) as [number, number, number];
    this.views = [
      { name: 'Chase', kind: 'chase' },
      { name: 'Cab', kind: 'cab', at: at('cam_cab'), yaw: 0, pitch: -0.10, fov: 72 },
      { name: 'Plow', kind: 'tool', at: at('cam_blade'), yaw: 0, pitch: -0.55, fov: 72 },
      { name: 'Orbit', kind: 'orbit' },
    ];
    this.stack = [-0.84 * g, 0.42 * g, -2.62 * g];
    this.rams = new Rams(this.find('body'), this.node); this.whip = new Whip(this.node.get('whip'), this.root, 1.3);
    this.root.scale.setScalar(g);
    this.find('plow').scale.x = make.blade / (1.18 * g);
  }

  static async create(id = 'truck'): Promise<TruckModel> {
    const t = new TruckModel((await model('truck')).scene, id);
    await shadowStandIns(t.root, true);  joinStandIns(t.root);
    return t;
  }

  find(n: string): THREE.Object3D {
    const o = this.node.get(n);
    if (!o) throw new Error(`truck model has no part called ${n}`);
    return o;
  }

  sync(m: Machine, dt: number, ground: number): void {
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    this.weather.update(this.root, m, this.wipers, dt);
    const steer = (m as Truck).wheelAngle;
    for (const [o, u, s] of this.wheels) {
      o.rotation.set(m.travel[u] / (RADIUS * this.size), s ? steer : 0, 0, 'YXZ');
      // each wheel rides up and down on its spring, so its tyre stays on the snow
      const up = m.body.pen[u] > 0 ? Math.max(-0.12, Math.min(0.14, m.body.pen[u] - SQUASH_TRUCK)) : -0.12;
      const y = (this.ride[u] += (up - this.ride[u]) * (dt ? Math.min(1, dt * 30) : 1));
      o.position.y = (o.userData.y0 ??= o.position.y) + y / this.size;
    }
    this.find('steer_wheel').quaternion.copy(this.wheel0).premultiply(this.tmp.setFromAxisAngle(this.column, -steer * 6));
    const lift = Math.asin(Math.max(-0.45, Math.min(0.6, (Math.max(m.blade.set, ground) + 0.01) / (ARM * this.size))));
    this.find('plow_arm').rotation.x = -lift;
    this.find('plow').rotation.set(lift, m.blade.yaw, m.blade.tilt, 'YXZ');
    // the ram lifts a lever, and the lever lifts the plow by its chain
    const lever = this.node.get('lever'), chain = this.node.get('chain');
    if (lever && chain) { const up = Math.max(-0.5, Math.min(0.95, Math.asin(Math.max(-0.99, Math.min(0.99, (0.8 * Math.sin(lift)) / 0.29))))); lever.rotation.x = -up; chain.rotation.x = up; }
    this.rams.update(); this.whip.update(dt, m.rpm * 0.05); turnBeacon(this.lamps, dt);
    const needle = (n: string, v: number) => this.find(n).quaternion.setFromAxisAngle(this.dial, 2.09 - 4.18 * Math.min(1, Math.max(0, v)));
    needle('needle_rpm', m.rpm);
    needle('needle_temp', 0.48 + m.strain * 0.08);
    needle('needle_fuel', m.fuel);
    for (const s of ['wiper_L', 'wiper_R']) turnWiper(this.find(s), 0.551, 0.834, -this.weather.sweep * 1.5);
  }
}
