import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { keepNormals, machineMaterial, type MachineLook } from '../render/materials';
import { unpack } from '../vehicles/snowcatmodel';
import { mergeStandIns, rough, shadowStandIns, LEAN_AT, LEAN_OFF, lean } from '../render/casters';
import { hallBehind, roomBehind } from '../render/rooms';
import { BUILDINGS, LIFT } from '../world/layout';
import type { SnowGrid } from '../world/snow';
import { rest } from './tow';
import { GAUGE, liftLine, ropeAt, type LiftLine, type LiftPlace } from '../world/liftline';
import type { Terrain } from '../world/terrain';
import { baseSolids, type Post, type Wall } from '../world/solids';
import { LiftSide } from './liftside';

/** A lamp that really lights the snow when it is one of the closest few. */
export interface YardLamp { p: THREE.Vector3; power: number }

const CHAIR_GAP = 13.5, UP = new THREE.Vector3(0, 1, 0);
export interface Chair { p: THREE.Vector3; yaw: number; d: number; side: number }

const SEAT = { p: new THREE.Vector3(), q: new THREE.Quaternion(), k: new THREE.Vector3(), m: new THREE.Matrix4(), one: new THREE.Vector3(1, 1, 1) };
/** Buildings, props and the lift. Everything here is looked up by part name, so models can be replaced. */
export class BaseArea {
  readonly group = new THREE.Group();
  readonly lamps: YardLamp[] = [];
  /** Light towers, and how brightly they burn. */
  towers: YardLamp[] = []; towerGlow = 0;
  readonly walls: Wall[];
  readonly posts: Post[];
  readonly line: LiftLine;
  /** Signs, fences and the roped line. They stand on the snow, so they are kept apart from the buildings. */
  readonly side: LiftSide;
  /** 0 by day, 1 after dark. */
  readonly glow = TSL.uniform(0);
  private readonly look: MachineLook = { snow: TSL.uniform(0.16) };
  private readonly mats = new Map<string, THREE.Material>();
  private readonly heavy: THREE.InstancedMesh[] = [];
  private chairs: { near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; at: THREE.Matrix4[] } = { near: [], far: [], at: [] };
  /** Metres the rope has gone round, and its speed now. */
  private rope = 0; ropeSpeed = 0;
  private loop = 0;
  /** Chairs are wider on the bigger lifts. */
  wide = 1;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly tmp = new THREE.Vector3();

  /** alone: only the lift, for the second mountain. */
  constructor(private readonly terrain: Terrain, at: LiftPlace = LIFT, private readonly alone = false) {
    this.line = liftLine(terrain, at);
    this.side = new LiftSide(this.line, !alone);
    ({ posts: this.posts, walls: this.walls } = baseSolids(this.line, alone));
  }

  async build(): Promise<void> {
    await this.side.build();
    if (this.alone) { this.lift((await model('lift')).scene); await shadowStandIns(this.group); mergeStandIns(this.group); await this.chairLods(); this.group.add(this.side.group); return; }
    const src = { garage: (await model('garage')).scene, lodge: (await model('lodge')).scene, signs: (await model('signs')).scene, lift: (await model('lift')).scene, yard: (await model('yard')).scene };
    const byPart = new Map<string, typeof BUILDINGS>();
    for (const b of BUILDINGS) byPart.set(b.part, [...(byPart.get(b.part) ?? []), b]);
    for (const [part, list] of byPart) {
      const node = src[list[0].model].getObjectByName(part);
      if (!node) throw new Error(`base model has no part called ${part}`);
      const at = list.map((b) => new THREE.Matrix4().compose(new THREE.Vector3(b.x, this.floor(b.x, b.z), b.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), new THREE.Vector3(1, 1, 1)));
      if (list.length === 1) this.single(node, at[0]);
      else if (part === 'rack' || part === 'bench') this.loose.push({ list, half: part === 'rack' ? 1.5 : 0.7, long: part === 'rack' ? 0.35 : 0.6, was: list.map(() => new THREE.Vector3(1e9, 0, 0)), meshes: this.many(node, at) }), this.loose[this.loose.length - 1].meshes.forEach((m) => { m.boundingSphere!.radius += 4; });
      else this.many(node, at);
    }
    this.lift(src.lift);
    await shadowStandIns(this.group);
    mergeStandIns(this.group);
    await this.chairLods();
    // repeated parts cast a rough copy too: a shadow does not show every bolt, and the lift has thousands
    for (const m of this.heavy) if (m.castShadow) {
      const c = new THREE.InstancedMesh(await rough(m.geometry, 0.14, 0.12), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), m.count);
      c.instanceMatrix = m.instanceMatrix; c.boundingSphere = m.boundingSphere; c.castShadow = true; c.layers.mask = 0b110; m.castShadow = false;
      this.group.add(c);
    }
    this.heavy.length = 0;
    for (const o of this.big) {
      const f = new THREE.Mesh(await lean(o.near.geometry, 0.03 / o.near.matrix.getMaxScaleOnAxis()), o.near.material);
      f.matrixAutoUpdate = false; f.matrix.copy(o.near.matrix); f.castShadow = false; f.receiveShadow = true; f.visible = false; o.far = f; this.group.add(f);
    }
    this.group.add(this.side.group);
    this.lights();
  }

  /** Furniture nobody bolted down. It stands on the snow, not on the ground under it. */
  private readonly loose: { list: typeof BUILDINGS; half: number; long: number; was: THREE.Vector3[]; meshes: THREE.InstancedMesh[] }[] = [];
  private looseWait = 0;
  /** Set racks and picnic tables on top of the snow as it gets deeper or melts. */
  seat(dt: number, snow: SnowGrid): void {
    if ((this.looseWait -= dt) > 0) return;
    this.looseWait = 0.8;
    const p = SEAT.p, q = SEAT.q;
    for (const L of this.loose) L.list.forEach((b, i) => {
      rest(snow, b.x, b.z, b.rot, L.half, L.long, 0, p, q); p.y -= 0.03;
      const key = SEAT.k.set(p.y, q.x, q.z); if (key.distanceTo(L.was[i]) < 0.01) return;
      L.was[i].copy(key); SEAT.m.compose(p, q, SEAT.one); for (const m of L.meshes) { m.setMatrixAt(i, SEAT.m); m.instanceMatrix.needsUpdate = true; }
    });
  }
  private floor(x: number, z: number): number { return this.terrain.height(x, z); }

  private material(m: THREE.MeshStandardMaterial): THREE.Material {
    let out = this.mats.get(m.name);
    if (out) return out;
    if (m.name === 'snowcap') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0xe6ecf5, roughness: 0.88 });
      out = n;
    } else if (m.name === 'lettering') out = new THREE.MeshStandardNodeMaterial({ color: 0xe9e0ca, roughness: 0.6 });
    else if (m.name === 'icicle') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0xcfe2ee, roughness: 0.08, transparent: true, opacity: 0.6, depthWrite: false });
      n.mrtNode = keepNormals();
      out = n;
    }
    else if (m.name === 'lens_window' || m.name === 'lens_hall') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0x1b2329, roughness: 0.06, metalness: 0 });
      n.emissiveNode = m.name === 'lens_hall' ? hallBehind(this.glow, [-38, this.floor(-38, 223) + 1.04, 0]) : roomBehind(this.glow);
      out = n;
    } else if (m.name.startsWith('lens_')) {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0xd8d2c4, roughness: 0.2 });
      n.emissiveNode = TSL.vec3(1.0, 0.80, 0.52).mul(this.glow.mul(7));
      out = n;
    } else out = machineMaterial(m, this.look, { snowScale: 0.4 });
    this.mats.set(m.name, out);
    return out;
  }

  private each(node: THREE.Object3D, fn: (m: THREE.Mesh, local: THREE.Matrix4) => void): void {
    node.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4();
    node.traverse((o) => {
      const m = o as THREE.Mesh;
      // parts sit at the origin of their file, so world matrices are already part space
      if (m.isMesh) fn(m, inv.copy(m.matrixWorld).clone());
    });
  }

  private single(node: THREE.Object3D, at: THREE.Matrix4): void {
    this.each(node, (m, local) => {
      const c = new THREE.Mesh(m.geometry, this.material(m.material as THREE.MeshStandardMaterial));
      c.matrixAutoUpdate = false;
      c.matrix.multiplyMatrices(at, local);
      this.shade(c, (m.material as THREE.Material).name);
      this.group.add(c);
      if (m.geometry.index && m.geometry.index.count > 60000) this.big.push({ near: c, far: null, x: at.elements[12], z: at.elements[14] });
    });
  }
  /** Buildings with a great many parts, and the lighter copy drawn from so far off that nobody can tell. */
  private readonly big: { near: THREE.Mesh; far: THREE.Mesh | null; x: number; z: number }[] = [];

  private many(node: THREE.Object3D, at: THREE.Matrix4[]): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    this.each(node, (m, local) => {
      // quantised files carry a scale; bake it in so instance matrices stay plain
      const geo = m.geometry.clone();
      unpack(geo, local);
      geo.computeBoundingSphere();
      const c = new THREE.InstancedMesh(geo, this.material(m.material as THREE.MeshStandardMaterial), at.length);
      at.forEach((a, i) => c.setMatrixAt(i, a));
      this.shade(c, (m.material as THREE.Material).name);
      c.computeBoundingSphere();
      this.group.add(c);
      out.push(c);
      if (c.castShadow && geo.index && geo.index.count > 600) this.heavy.push(c);
    });
    return out;
  }

  private shade(c: THREE.Mesh, name: string): void {
    c.castShadow = !name.startsWith('lens_') && name !== 'icicle';
    c.receiveShadow = true;
    if (name === 'icicle') c.renderOrder = 4;
  }

  // ------------------------------------------------------------------ lift
  private lift(src: THREE.Object3D): void {
    const L = this.line, s = L.supports, n = s.length;
    const part = (k: string) => {
      const o = src.getObjectByName(k);
      if (!o) throw new Error(`lift model has no part called ${k}`);
      return o;
    };
    const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    const pose = (x: number, y: number, z: number, yaw: number, pitch = 0, sc = one) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(-pitch, yaw, 0, 'YXZ')), sc);
    this.single(part('drive'), pose(s[0].x, s[0].y, s[0].z, L.heading));
    this.single(part('return'), pose(s[n - 1].x, s[n - 1].y, s[n - 1].z, L.heading + Math.PI));
    const towers = s.slice(1, -1);
    this.many(part('head'), towers.map((t) => pose(t.x, t.y, t.z, L.heading)));
    const side = (t: (typeof towers)[number], k: number) => pose(t.x + L.uz * GAUGE * k, t.y, t.z - L.ux * GAUGE * k, L.heading + (k < 0 ? Math.PI : 0), t.pitch * k);
    this.many(part('train'), towers.flatMap((t) => [side(t, 1), side(t, -1)]));
    this.many(part('rung'), towers.flatMap((t) => Array.from({ length: Math.max(0, Math.floor(t.y - t.ground - 2.4)) }, (_, i) => pose(t.x, t.y - 0.6 - i - 1, t.z, L.heading))));
    for (const e of [s[0], s[n - 1]]) { const w = new THREE.Group(); w.position.set(e.x, e.y, e.z); this.each(part('bull'), (m, local) => { const c = new THREE.Mesh(m.geometry, this.material(m.material as THREE.MeshStandardMaterial)); c.matrixAutoUpdate = false; c.matrix.copy(local); c.receiveShadow = true; w.add(c); }); this.wheels.push(w); this.group.add(w); }
    this.many(part('foot'), towers.map((t) => pose(t.x, t.ground, t.z, L.heading)));
    this.many(part('shaft'), towers.map((t) => pose(t.x, t.ground, t.z, L.heading, 0, new THREE.Vector3(1, t.y - t.ground - 1.1, 1))));

    // ropes: one ribbon-thin tube each side
    const px = L.uz, pz = -L.ux; // the line's left, matching the models' +x
    const pts: number[] = [], idx: number[] = [], nor: number[] = [], SEG = 5, R = 0.024;
    for (const side of [1, -1]) {
      const from = pts.length / 3, steps = Math.ceil(L.len / 3);
      for (let i = 0; i <= steps; i++) {
        const d = (i / steps) * L.len, y = ropeAt(L, d).y;
        for (let k = 0; k < SEG; k++) {
          const a = (k / SEG) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
          pts.push(s[0].x + L.ux * d + px * (side * GAUGE + c * R), y + sn * R, s[0].z + L.uz * d + pz * (side * GAUGE + c * R));
          nor.push(px * c, sn, pz * c);
          if (i < steps) { const a0 = from + i * SEG + k, a1 = from + i * SEG + ((k + 1) % SEG); idx.push(a0, a1, a0 + SEG, a1, a1 + SEG, a0 + SEG); }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.group.add(new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: 0x3a3c3f, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide })));

    this.loop = 2 * (L.len + Math.PI * GAUGE);
    const n2 = Math.floor(this.loop / CHAIR_GAP);
    for (let i = 0; i < n2; i++) this.chairs.at.push(new THREE.Matrix4());
    this.hang();
    this.chairs.near = this.many(part('chair'), this.chairs.at);
  }

  get chairCount(): number { return this.chairs.at.length; }
  /** Where chair i is: distance along the line, which side (1 going up, -1 coming down), or on a wheel (0). */
  chair(i: number, out: Chair): Chair {
    const L = this.line, n = this.chairs.at.length, u = (((this.rope + (i / n) * this.loop) % this.loop) + this.loop) % this.loop, half = this.loop / 2, down = u >= half, v = down ? u - half : u;
    let d: number, across: number, turn = 0;
    if (v < L.len) { d = down ? L.len - v : v; across = down ? -1 : 1; } else { const a = (v - L.len) / GAUGE; d = down ? -Math.sin(a) * GAUGE : L.len + Math.sin(a) * GAUGE; across = (down ? -1 : 1) * Math.cos(a); turn = a; }
    out.d = d; out.side = turn ? 0 : down ? -1 : 1;
    const y = ropeAt(L, Math.max(0, Math.min(L.len, d))).y;
    out.p.set(L.supports[0].x + L.ux * d + L.uz * across * GAUGE, y, L.supports[0].z + L.uz * d - L.ux * across * GAUGE);
    // it swings round with the wheel; + is anticlockwise from above
    out.yaw = L.heading + (down ? Math.PI : 0) - turn;
    return out;
  }
  private readonly spot: Chair = { p: new THREE.Vector3(), yaw: 0, d: 0, side: 1 };
  private readonly cq = new THREE.Quaternion(); private readonly cs = new THREE.Vector3(1, 1, 1);
  private hang(): void {
    this.cs.x = this.wide;
    for (let i = 0; i < this.chairs.at.length; i++) { const c = this.chair(i, this.spot); this.chairs.at[i].compose(c.p, this.cq.setFromAxisAngle(UP, c.yaw), this.cs); }
  }
  /** Turn the lift. want is the speed it should run at, metres a second. */
  run(dt: number, want: number): void {
    this.ropeSpeed += Math.max(-dt * 0.9, Math.min(dt * 0.7, want - this.ropeSpeed));
    if (Math.abs(this.ropeSpeed) < 1e-4) { this.ropeSpeed = 0; return; }
    this.rope = (this.rope + this.ropeSpeed * dt) % this.loop;
    this.hang();
    for (const w of this.wheels) w.rotation.y = -this.rope / GAUGE;
    this.moved = true;
  }
  /** The big wheels at both ends. */
  private readonly wheels: THREE.Group[] = [];
  private moved = false; private lampsWere: YardLamp[] = [];

  private async chairLods(): Promise<void> {
    for (const m of this.chairs.near) {
      const f = new THREE.InstancedMesh(await lean(m.geometry, LEAN_OFF), m.material as THREE.Material, this.chairs.at.length);
      f.castShadow = false;
      f.frustumCulled = m.frustumCulled = false;
      m.castShadow = false;
      const c = new THREE.InstancedMesh(f.geometry, new THREE.MeshBasicNodeMaterial(), this.chairs.at.length);
      c.count = 0;
      this.group.add(f);
      this.chairs.far.push(f);
    }
  }

  // ------------------------------------------------------------------ light after dark
  private lights(): void {
    const put = (x: number, y: number, z: number, power: number) => this.lamps.push({ p: new THREE.Vector3(x, this.floor(x, z) + y, z), power });
    for (const b of BUILDINGS) if (b.part === 'lamppost') put(b.x + Math.sin(b.rot) * 0.6, 5.6, b.z + Math.cos(b.rot) * 0.6, 60);
    put(33.7, 4.6, 227.5, 44); // over the open bay
    put(33.7, 4.4, 237, 34); // inside it
    put(21, 4.6, 227.5, 40);
    put(-38, 4.5, 213.4, 17); // lodge deck
    put(-13, 2.7, 210.4, 26); // over the ticket windows
    const s = this.line.supports[0];
    put(s.x - 1, 3.9, s.z - 3.4, 34);
  }

  /** Move the few real lights to the lamps nearest the camera and refresh chair detail. */
  update(camera: THREE.Vector3, pool: THREE.PointLight[]): void {
    const on = this.glow.value as number;
    const far = this.last.distanceToSquared(camera) > 9 || this.lampsWere !== this.towers;
    if (far || this.moved) {
      this.moved = false;
      for (let k = 0; k < this.chairs.near.length; k++) {
        const a = this.chairs.near[k], b = this.chairs.far[k];
        let na = 0, nb = 0;
        for (let i = 0; i < this.chairs.at.length; i++) {
          const m = this.chairs.at[i], e = m.elements;
          if (this.tmp.set(e[12], e[13], e[14]).distanceToSquared(camera) < LEAN_AT * LEAN_AT) a.setMatrixAt(na++, m);
          else b.setMatrixAt(nb++, m);
        }
        a.count = na; b.count = nb;
        a.visible = na > 0; b.visible = nb > 0;
        a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = true;
      }
    }
    if (far) {
      for (const o of this.big) if (o.far) { const d = Math.hypot(camera.x - o.x, camera.z - o.z) - 12 > 62; o.far.visible = d; o.near.visible = !d; }
      this.last.copy(camera); this.lampsWere = this.towers;
      const by = [...this.lamps.map((l) => ({ l, t: 0, d: l.p.distanceToSquared(camera) })), ...this.towers.map((l) => ({ l, t: 1, d: l.p.distanceToSquared(camera) + 60 }))].sort((p, q) => p.d - q.d);
      pool.forEach((p, i) => { p.position.copy(by[i].l.p); p.userData.tower = by[i].t; p.userData.power = by[i].l.power * Math.max(0, 1 - Math.sqrt(by[i].d) / 220); });
    }
    for (const p of pool) p.intensity = (p.userData.tower ? this.towerGlow : on) * (p.userData.power ?? 0);
  }
}
