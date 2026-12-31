import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { keepNormals, machineMaterial, type MachineLook } from '../render/materials';
import { unpack } from '../vehicles/snowcatmodel';
import { mergeStandIns, rough, shadowStandIns } from '../render/casters';
import { BUILDINGS, GARAGE, WORKSHOP } from '../world/layout';
import { GAUGE, liftLine, ropeAt, type LiftLine } from '../world/liftline';
import type { Terrain } from '../world/terrain';
import type { Wall, Post } from '../sim/machines';

/** A lamp that really lights the snow when it is one of the closest few. */
export interface YardLamp { p: THREE.Vector3; power: number }

const CHAIR_GAP = 13.5;

/** Buildings, props and the lift. Everything here is looked up by part name, so models can be replaced. */
export class BaseArea {
  readonly group = new THREE.Group();
  readonly lamps: YardLamp[] = [];
  readonly walls: Wall[] = [];
  readonly posts: Post[] = [];
  readonly line: LiftLine;
  /** 0 by day, 1 after dark. */
  readonly glow = TSL.uniform(0);
  private readonly look: MachineLook = { snow: TSL.uniform(0.16) };
  private readonly mats = new Map<string, THREE.Material>();
  private chairs: { near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; at: THREE.Matrix4[] } = { near: [], far: [], at: [] };
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly terrain: Terrain) {
    this.line = liftLine(terrain);
  }

  async build(): Promise<void> {
    const src = { garage: (await model('garage')).scene, lodge: (await model('lodge')).scene, lift: (await model('lift')).scene };
    const byPart = new Map<string, typeof BUILDINGS>();
    for (const b of BUILDINGS) byPart.set(b.part, [...(byPart.get(b.part) ?? []), b]);
    for (const [part, list] of byPart) {
      const node = src[list[0].model].getObjectByName(part);
      if (!node) throw new Error(`base model has no part called ${part}`);
      const at = list.map((b) => new THREE.Matrix4().compose(new THREE.Vector3(b.x, this.floor(b.x, b.z), b.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), new THREE.Vector3(1, 1, 1)));
      if (list.length === 1) this.single(node, at[0]);
      else this.many(node, at);
    }
    this.lift(src.lift);
    await shadowStandIns(this.group);
    mergeStandIns(this.group);
    await this.chairLods();
    this.solids();
    this.lights();
  }

  private floor(x: number, z: number): number { return this.terrain.height(x, z); }

  private material(m: THREE.MeshStandardMaterial): THREE.Material {
    let out = this.mats.get(m.name);
    if (out) return out;
    if (m.name === 'snowcap') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0xe6ecf5, roughness: 0.88 });
      out = n;
    } else if (m.name === 'icicle') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0xcfe2ee, roughness: 0.08, transparent: true, opacity: 0.6, depthWrite: false });
      n.mrtNode = keepNormals();
      out = n;
    }
    else if (m.name === 'lens_window') {
      const n = new THREE.MeshStandardNodeMaterial({ color: 0x2c3a44, roughness: 0.07, metalness: 0 });
      n.emissiveNode = TSL.vec3(1.0, 0.50, 0.17).mul(this.glow.mul(0.62));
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
    });
  }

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
    this.many(part('head'), towers.map((t) => pose(t.x, t.y, t.z, L.heading, t.pitch)));
    this.many(part('foot'), towers.map((t) => pose(t.x, t.ground, t.z, L.heading)));
    this.many(part('shaft'), towers.map((t) => pose(t.x, t.ground, t.z, L.heading, 0, new THREE.Vector3(1, t.y - t.ground - 0.35, 1))));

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

    for (let side = 1; side >= -1; side -= 2) for (let d = 9; d < L.len - 7; d += CHAIR_GAP) {
      const y = ropeAt(L, d).y;
      this.chairs.at.push(pose(s[0].x + L.ux * d + px * side * GAUGE, y, s[0].z + L.uz * d + pz * side * GAUGE, L.heading + (side > 0 ? 0 : Math.PI)));
    }
    this.chairs.near = this.many(part('chair'), this.chairs.at);
  }

  private async chairLods(): Promise<void> {
    for (const m of this.chairs.near) {
      const f = new THREE.InstancedMesh(await rough(m.geometry, 0.1), m.material as THREE.Material, this.chairs.at.length);
      f.castShadow = false;
      f.frustumCulled = m.frustumCulled = false;
      m.castShadow = false;
      const c = new THREE.InstancedMesh(f.geometry, new THREE.MeshBasicNodeMaterial(), this.chairs.at.length);
      c.count = 0;
      this.group.add(f);
      this.chairs.far.push(f);
      (m as any).local = m.instanceMatrix.array.slice();
    }
  }

  // ------------------------------------------------------------------ things to bump into
  private solids(): void {
    const box = (x: number, z: number, w: number, d: number, rot = 0) => this.walls.push({ x, z, w, d, rot });
    for (const b of BUILDINGS) {
      if (b.part === 'garage') continue;
      if (b.w < 0.6) this.posts.push({ x: b.x, z: b.z, r: 0.2 });
      else box(b.x, b.z, b.w, b.d, b.rot);
    }
    // the garage is hollow: machines can use the open bay. Local x runs west once it faces the hill.
    const g = GARAGE, wall = (lx: number, lz: number, w: number, d: number) => box(g.x - lx, g.z - lz, w, d);
    wall(0, -6.4, 22, 1.4); // back wall and the shelves on it
    wall(-10.8, 0, 0.5, 14);
    wall(5, 0, 12, 14); // the closed bays are full
    wall(-10.65, 6.9, 0.6, 0.4);
    box(WORKSHOP.x, WORKSHOP.z, WORKSHOP.w, WORKSHOP.d);
    const s = this.line.supports;
    for (const t of s.slice(1, -1)) this.posts.push({ x: t.x, z: t.z, r: 0.55 });
    box(s[0].x, s[0].z, 5, 7, this.line.heading);
    box(s[s.length - 1].x, s[s.length - 1].z, 5, 6, this.line.heading);
  }

  // ------------------------------------------------------------------ light after dark
  private lights(): void {
    const put = (x: number, y: number, z: number, power: number) => this.lamps.push({ p: new THREE.Vector3(x, this.floor(x, z) + y, z), power });
    for (const b of BUILDINGS) if (b.part === 'lamppost') put(b.x + Math.sin(b.rot) * 0.6, 5.6, b.z + Math.cos(b.rot) * 0.6, 60);
    put(33.7, 4.6, 227.5, 44); // over the open bay
    put(33.7, 4.4, 237, 34); // inside it
    put(21, 4.6, 227.5, 40);
    put(-38, 3.4, 215, 40); // lodge deck
    put(-13, 3.0, 210, 22); // ticket window
    const s = this.line.supports[0];
    put(s.x, 4.2, s.z - 3, 24);
  }

  /** Move the few real lights to the lamps nearest the camera and refresh chair detail. */
  update(camera: THREE.Vector3, pool: THREE.PointLight[]): void {
    const on = this.glow.value as number;
    if (this.last.distanceToSquared(camera) > 9) {
      this.last.copy(camera);
      const m = new THREE.Matrix4();
      for (let k = 0; k < this.chairs.near.length; k++) {
        const a = this.chairs.near[k], b = this.chairs.far[k], src = (a as any).local as Float32Array;
        let na = 0, nb = 0;
        for (let i = 0; i < this.chairs.at.length; i++) {
          m.fromArray(src, i * 16);
          const e = this.chairs.at[i].elements;
          if (this.tmp.set(e[12], e[13], e[14]).distanceToSquared(camera) < 45 * 45) a.setMatrixAt(na++, m);
          else b.setMatrixAt(nb++, m);
        }
        a.count = na; b.count = nb;
        a.visible = na > 0; b.visible = nb > 0;
        a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = true;
      }
      const by = this.lamps.map((l) => ({ l, d: l.p.distanceToSquared(camera) })).sort((p, q) => p.d - q.d);
      pool.forEach((p, i) => { p.position.copy(by[i].l.p); p.userData.power = by[i].l.power * Math.max(0, 1 - Math.sqrt(by[i].d) / 220); });
    }
    for (const p of pool) p.intensity = on * (p.userData.power ?? 0);
  }
}
