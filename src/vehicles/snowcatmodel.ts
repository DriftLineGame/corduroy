import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { type Paint, glassLook, glassMaterial, lampMaterial, machineMaterial, type GlassLook, type MachineLook } from '../render/materials';
import { joinStandIns, shadowStandIns } from '../render/casters';
import { TrackBelts } from './tracks';
import { Rams, Whip } from './rams';
import type { CamView, MachineView } from './view';
import { CATS, SQUASH_CAT, type Machine, type Snowcat } from '../sim/machines';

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

/** Too small, or too well hidden, to be worth a shadow. */
const NO_SHADOW = /^hyd|whip|chain|needle|wiper|stick|steer|idler|sprocket|wheel_[LR]\d/;

/** Clone a glTF scene, swapping in live materials. Returns nodes by name. */
export function dress(scene: THREE.Object3D, look: MachineLook, L: Lamps, glass?: GlassLook): { root: THREE.Group; node: Map<string, THREE.Object3D> } {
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
      if (src.name.startsWith('glass')) mat = glassMaterial(glass);
      else if (src.name.startsWith('lens_')) mat = L[src.name.slice(5) as keyof Lamps]?.material ?? L.head.material;
      else mat = machineMaterial(src, look);
      made.set(src.name, mat);
    }
    m.material = mat;
    m.castShadow = !/^(glass|lens)/.test(src.name) && !NO_SHADOW.test(m.name + (m.parent?.name ?? ''));
    m.receiveShadow = true;
    if (src.name.startsWith('glass')) m.renderOrder = 5;
  });
  return { root, node };
}

/** Shared by both machines: snow settling on glass and body, and wipers clearing it. */
export class Weathering {
  wipe = 0;
  /** Angle of the wipers, 0 parked to 1 across. */
  sweep = 0;
  /** How hard it is snowing on machines right now, 0 to 1. Zero under a roof. */
  static falling = 0;
  /** Snow lying on the body, 0 to 1. */
  cover = 0;
  constructor(readonly look: MachineLook, readonly glass: GlassLook) {}
  update(root: THREE.Object3D, m: Machine, wipers: boolean, dt: number): void {
    // powder thrown up by the blade and tracks lands on the windows
    const throwUp = Math.min(1, Math.abs(m.speed) / 6) * (0.2 + (m.blade.working ? 0.8 : 0) + Math.min(0.6, m.surface.sink(m.body.p.x, m.body.p.z) * 5));
    const s = this.glass.snow as { value: number }, w = this.glass.wiped as { value: number };
    const roof = Math.abs(m.body.p.x - 33.7) < 3 && Math.abs(m.body.p.z - 236) < 7 ? 0 : 1, fall = Weathering.falling * roof;
    // work cakes the machine too: thrown powder settles on the decks, freezes on the sides, and shakes off at speed
    this.cover = Math.min(0.85, Math.max(0, this.cover + dt * (fall * 0.006 + throwUp * roof * 0.0022 * (1 - this.cover) - Math.abs(m.speed) * 0.0012 * this.cover - (roof ? 0 : 0.01))));
    (this.look.snow as { value: number }).value = this.cover;
    s.value = Math.min(0.62 + this.cover * 0.3, Math.max(0.16, s.value + dt * (throwUp * 0.012 + fall * 0.010 - 0.0016)));
    if (wipers) { this.wipe += dt * 3.4; w.value = Math.min(1, w.value + dt * 0.9); } else {
      this.wipe += (Math.ceil(this.wipe / Math.PI) * Math.PI - this.wipe) * Math.min(1, dt * 6);
      w.value = Math.max(0, w.value - dt * (0.004 + throwUp * 0.03 + fall * 0.04));
    }
    this.sweep = (1 - Math.cos(this.wipe * 2)) / 2;
    root.updateMatrixWorld();
    this.glass.inv.value.copy(root.matrixWorld).invert();
  }
}
const at3 = (x: number, y: number, z: number, g: number): [number, number, number] => [x * g, y * g, z * g];
let spun = 0;
/** The amber lamp turns: a bright sweep past you about once every two seconds, and a dim glow between. */
export function turnBeacon(L: Lamps, dt: number): void { if (L.beacon.on.value <= 0) return; spun = (spun + dt * 3.1) % (Math.PI * 2); L.beacon.on.value = 0.25 + 1.9 * Math.max(0, Math.sin(spun)) ** 6; }
const AXIS = new THREE.Vector3();
/** Turn a wiper about the line that sticks straight out of its windscreen. */
export const turnWiper = (o: THREE.Object3D, up: number, fwd: number, a: number) => o.quaternion.setFromAxisAngle(AXIS.set(0, up, fwd).normalize(), a);

/** How each tracked machine differs from the old snowcat's model. */
const DRESS: Record<string, { paint?: Paint; part?: 'winch' | 'drum' }> = {
  cat: {}, cat2: { paint: { from: 'red', to: 0x1c4f9c } }, cat3: { paint: { from: 'red', to: 0xd99a10 }, part: 'winch' }, mulcher: { paint: { from: 'red', to: 0x2f6b34 }, part: 'drum' },
};

export class SnowcatModel implements MachineView {
  readonly views: CamView[];
  readonly lean: [number, number] = [0.16, 0.34];
  readonly chase: { dist: number; up: number; tip: number; back: number };
  private readonly size: number;
  /** The mulcher's head, in place of a blade. */
  private drum: THREE.Object3D | null = null;
  private drumRotor: THREE.Object3D | null = null;
  readonly rough = 1;
  wipers = false;
  private rotor = 0;
  readonly glass = glassLook(1.93, [0.915, -0.404], [[-0.42, 1.7], [0.42, 1.7]], [0.14, 0.68]);
  readonly weather: Weathering;
  readonly root: THREE.Group;
  readonly look: MachineLook;
  readonly lamps = lamps();
  private readonly node: Map<string, THREE.Object3D>;
  private readonly belts: TrackBelts;
  private readonly spin: [THREE.Object3D, number, number][] = [];
  private readonly rams: Rams;
  private readonly whip: Whip;
  readonly stack: [number, number, number];

  private constructor(scene: THREE.Object3D, id: string, parts?: THREE.Object3D) {
    const make = CATS[id], g = (this.size = make.size), D = DRESS[id];
    this.look = { snow: TSL.uniform(0.0), paint: D.paint };
    this.chase = { dist: 11.6 * (0.3 + 0.7 * g) + (make.tiller > 4.1 ? 1.2 : 0), up: 2.9 * g, tip: 0.34, back: make.tiller > 0 ? 2.6 * g : 0 };
    this.weather = new Weathering(this.look, this.glass);
    const d = dress(scene, this.look, this.lamps, this.glass);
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
    for (const s of ['L', 'R']) for (let i = 0; i < 5; i++) this.road.push(this.find(`wheel_${s}${i}`));
    const at = (n: string) => this.find(n).position.toArray().map((v) => v * g) as [number, number, number];
    // the driver sits left of the middle, so the post between the windows is not in the way
    const seat = at('cam_cab'); seat[0] += 0.3 * g;
    this.views = [
      { name: 'Chase', kind: 'chase' },
      { name: 'Cab', kind: 'cab', at: seat, yaw: 0, pitch: -0.17, fov: 72 },
      { name: 'Blade', kind: 'tool', at: at('cam_blade'), yaw: 0, pitch: -0.72, fov: 78 },
      ...(make.tiller ? [{ name: 'Tiller', kind: 'tool' as const, at: at('cam_tiller'), yaw: Math.PI, pitch: -0.56, fov: 74 }] : []),
      { name: 'Orbit', kind: 'orbit' },
    ];
    this.stack = at3(0.74, 2.74, -0.66, g);
    this.rams = new Rams(this.find('body'), this.node); this.whip = new Whip(this.node.get('whip'), this.root);
    this.root.scale.setScalar(g);
    if (make.tiller) { // wider tools on the bigger machines
      this.find('blade').scale.x = make.blade / (2.78 * g);
      this.find('tiller').scale.x = make.tiller / (4.08 * g);
    } else { for (const n of ['blade_arm', 'tiller_arm']) this.find(n).visible = false; this.rams.hide(); }
    if (D.part && parts) {
      const p = dress(parts, this.look, this.lamps).node, o = p.get(D.part)!;
      if (D.part === 'drum') {
        this.drum = o; this.drumRotor = p.get('drum_rotor')!;
        if (this.drumRotor.parent !== o) o.attach(this.drumRotor);
        o.position.set(0, 0, 2.95);
      } else o.position.set(0, 0, 0);
      this.root.add(o);
    }
  }

  static async create(id = 'cat'): Promise<SnowcatModel> {
    const c = new SnowcatModel((await model('snowcat')).scene, id, DRESS[id].part ? (await model('props')).scene : undefined);
    await shadowStandIns(c.root, true);  joinStandIns(c.root);
    return c;
  }

  find(n: string): THREE.Object3D {
    const o = this.node.get(n);
    if (!o) throw new Error(`snowcat model has no part called ${n}`);
    return o;
  }

  /** Everything that moves, set from the simulation each frame. */
  pose(p: {
    left: number; right: number; bladeLift: number; bladeYaw: number; bladePitch: number; bladeTilt: number; tillerLift: number; tillerTip: number; tillerRoll: number; rotor: number;
    steer: number; throttle: number; rpm: number; temp: number; fuel: number; wipers: number; dt: number;
  }): void {
    this.belts.update(p.left, p.right, this.sag);
    for (const [o, side, r] of this.spin) o.rotation.x = (side ? p.right : p.left) / r;
    for (let i = 0; i < 10; i++) { const o = this.road[i]; o.position.y = (o.userData.y0 ??= o.position.y) + this.ride[i]; }
    const arm = this.find('blade_arm'), blade = this.find('blade');
    arm.rotation.x = -p.bladeLift;
    blade.rotation.set(p.bladeLift + p.bladePitch, p.bladeYaw, p.bladeTilt, 'YXZ');
    // the tongue slides out as the blade turns, as the physics does
    const tongue = this.node.get('tongue'), out = 0.7 * Math.abs(p.bladeYaw);
    for (const o of [blade, tongue]) if (o) o.position.z = (o.userData.z0 ??= o.position.z) + out;
    this.find('tiller_arm').rotation.x = p.tillerLift;
    this.find('tiller').rotation.set(p.tillerTip, 0, p.tillerRoll);
    this.find('flap').rotation.x = Math.max(0, p.tillerLift) * 0.4;
    this.find('rotor').rotation.x = p.rotor;
    this.find('stick_L').rotation.x = 0.16 * (p.throttle + p.steer);
    this.find('stick_R').rotation.x = 0.16 * (p.throttle - p.steer);
    this.find('joystick').rotation.x = p.bladeLift * 0.3;
    const needle = (n: string, v: number) => { this.find(n).rotation.z = -2.09 + 4.18 * Math.min(1, Math.max(0, v)); };
    needle('needle_rpm', p.rpm);
    needle('needle_temp', p.temp);
    needle('needle_fuel', p.fuel);
    // parked they lie low along the bottom of the glass, out of the driver's view
    turnWiper(this.find('wiper_L'), 0.404, 0.915, 1.18 - p.wipers * 1.8); // side by side, so they never cross
    turnWiper(this.find('wiper_R'), 0.404, 0.915, 1.12 - p.wipers * 1.8);
  }

  /** Road wheels, model left first, and how far each has swung up on its arm, metres. */
  private readonly road: THREE.Object3D[] = [];
  private readonly ride = new Float32Array(10);
  private readonly sag = (side: number, f: number): number => {
    const W = CAT.wheels, r = this.ride, o = side * 5;
    if (f <= W[0][0]) return r[o] * Math.max(0, 1 - (W[0][0] - f) / 0.6);
    for (let i = 1; i < 5; i++) if (f <= W[i][0]) { const t = (f - W[i - 1][0]) / (W[i][0] - W[i - 1][0]), s = t * t * (3 - 2 * t); return r[o + i - 1] * (1 - s) + r[o + i] * s; }
    return r[o + 4] * Math.max(0, 1 - (f - W[4][0]) / 0.6);
  };

  sync(m: Machine, dt: number, ground: number): void {
    const c = m.controls, b = m.blade, t = m.tiller, g = this.size;
    m.body.at(0, 0, 0, this.root.position);
    this.root.quaternion.copy(m.body.q);
    this.weather.update(this.root, m, this.wipers, dt);
    // every road wheel hangs on its own sprung arm, so the belt lies in the hollows and over the humps
    const k = dt ? Math.min(1, dt * 22) : 1;
    for (let i = 0; i < 10; i++) {
      const pen = m.body.pen[(i < 5 ? 7 : 0) + (i % 5)], up = pen > 0 ? Math.max(-0.09, Math.min(0.1, pen - SQUASH_CAT)) : -0.09;
      this.ride[i] += (up / g - this.ride[i]) * k;
    }
    this.rotor -= dt * (t?.drop ?? 0) * 26 * (0.35 + m.rpm);
    if (this.drum) { this.drum.position.y = Math.max(b.set, ground) / g + 0.02; this.drumRotor!.rotation.x += dt * (m as Snowcat).spin * 38; }
    const lift = Math.max(b.set, ground), drop = t?.drop ?? 0, tip = (t?.pitch ?? 0) * -drop;
    // the arm swings until the bar sits at the height it floats at; the bar then turns on the hitch to lie on the snow
    const arm = (1 - drop) * 0.42 + Math.asin(Math.max(-0.75, Math.min(0.85, ((t?.ride ?? 0) * drop) / g - 0.55 * Math.sin(tip))));
    // -x is the machine's right, so the right track drives the belt the model calls left
    this.pose({
      left: m.travel[1] / g, right: m.travel[0] / g, bladeLift: Math.asin(Math.max(-0.5, Math.min(0.85, (lift / g + 0.02) / 1.2))), bladeYaw: b.yaw, bladePitch: 0, bladeTilt: b.tilt,
      tillerLift: arm, tillerTip: tip - arm * (0.55 + 0.45 * drop), tillerRoll: (t?.roll ?? 0) * drop, rotor: this.rotor, steer: -c.steer, throttle: c.throttle - c.brake, rpm: m.rpm, temp: 0.46 + m.strain * 0.12, fuel: m.fuel, wipers: this.weather.sweep, dt,
    });
    if (!this.drum) this.rams.update();
    this.whip.update(dt, m.rpm * 0.05); turnBeacon(this.lamps, dt);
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
