import * as THREE from 'three/webgpu';
import { LEAN_AT, LEAN_OFF, lean, rough } from '../render/casters';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { machineMaterial } from '../render/materials';
import { unpack } from '../vehicles/snowcatmodel';
import type { LiftLine } from '../world/liftline';
import { liftThings, type Thing } from '../world/liftside';
import type { SnowGrid } from '../world/snow';

const SEG = 7, SIDES = 5, R = 0.016, HIGH = 0.945;
/** Signs, fences and rope posts round a lift, in one mesh. Crews lift them as snow piles up, so each stands on the snow that is there. */
export class LiftSide {
  readonly group = new THREE.Group();
  private readonly things: Thing[]; private readonly ropes: number[][];
  private readonly y: Float32Array; private readonly from: number[] = [];
  private pos!: THREE.BufferAttribute; private rope: THREE.BufferAttribute | null = null; private shape!: Float32Array;
  private wait = 0;

  constructor(line: LiftLine, main: boolean) { ({ things: this.things, ropes: this.ropes } = liftThings(line, main)); this.y = new Float32Array(this.things.length).fill(-1e6); }
  private shade!: THREE.Mesh; private main!: THREE.Mesh; private full!: THREE.BufferGeometry; private thin!: THREE.BufferGeometry;

  async build(): Promise<void> {
    const src = (await model('yard')).scene, geos = new Map<string, THREE.BufferGeometry>();
    let mat: THREE.Material | null = null;
    src.updateWorldMatrix(true, true);
    for (const part of new Set(this.things.map((t) => t.part))) {
      const node = src.getObjectByName(part);
      if (!node) throw new Error(`yard model has no part called ${part}`);
      const inv = node.matrixWorld.clone().invert();
      for (const o of node.getObjectsByProperty('isMesh', true) as THREE.Mesh[]) {
        const m = o.material as THREE.MeshStandardMaterial;
        if (!m.map) continue;
        const g = o.geometry.clone(); unpack(g, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); g.computeBoundingSphere();
        // the strands of the net are too thin to hold their own paint, so they borrow the post's
        if (part === 'fence') { const p = g.getAttribute('position'), u = g.getAttribute('uv'), w = new Float32Array(p.count * 2); let k = 0, best = 1e9; for (let i = 0; i < p.count; i++) { const e = Math.abs(p.getY(i) - 0.6) + Math.abs(Math.abs(p.getX(i)) - 1.52) * 9; if (e < best && Math.abs(p.getZ(i)) < 0.02) { best = e; k = i; } } for (let i = 0; i < p.count; i++) { const j = Math.abs(p.getX(i)) < 1.46 ? k : i; w[i * 2] = u.getX(j); w[i * 2 + 1] = u.getY(j); } g.setAttribute('uv', new THREE.BufferAttribute(w, 2)); }
        geos.set(part, g); mat ??= machineMaterial(m, { snow: TSL.uniform(0.14) }, { snowScale: 0.8 });
      }
    }
    // one mesh for all of it
    let nv = 0, ni = 0; for (const t of this.things) { const g = geos.get(t.part)!; nv += g.getAttribute('position').count; ni += g.index!.count; }
    const P = (this.shape = new Float32Array(nv * 3)), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni);
    let v = 0, q = 0;
    for (const t of this.things) {
      const g = geos.get(t.part)!, p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'), s = Math.sin(t.yaw), c = Math.cos(t.yaw);
      this.from.push(v);
      for (let i = 0; i < g.index!.count; i++) I[q++] = g.index!.getX(i) + v;
      for (let i = 0; i < p.count; i++, v++) {
        const x = p.getX(i), z = p.getZ(i), a = n.getX(i), b = n.getZ(i);
        P[v * 3] = t.x + x * c + z * s; P[v * 3 + 1] = p.getY(i); P[v * 3 + 2] = t.z - x * s + z * c;
        N[v * 3] = a * c + b * s; N[v * 3 + 1] = n.getY(i); N[v * 3 + 2] = -a * s + b * c;
        U[v * 2] = u.getX(i); U[v * 2 + 1] = u.getY(i);
      }
    }
    this.from.push(v);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', (this.pos = new THREE.BufferAttribute(P.slice(), 3))); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1));
    const m = (this.main = new THREE.Mesh(g, mat!)); this.full = g; m.receiveShadow = true; m.frustumCulled = false; this.group.add(m);
    // the shadow uses the same points with far fewer triangles, so it moves with the snow at no extra cost
    const lite = new Map<string, ArrayLike<number>>(), J: number[] = [], K: number[] = [];
    for (const [part, q] of geos) lite.set(part, (await lean(q, LEAN_OFF)).index!.array);
    this.things.forEach((t, k) => { const a = lite.get(t.part)!; for (let i = 0; i < a.length; i++) K.push(a[i] + this.from[k]); });
    this.thin = new THREE.BufferGeometry(); for (const n in g.attributes) this.thin.setAttribute(n, g.getAttribute(n)); this.thin.setIndex(K);
    for (const [part, q] of geos) lite.set(part, (await rough(q, 0.12, 0.05)).index!.array);
    this.things.forEach((t, k) => { const a = lite.get(t.part)!; for (let i = 0; i < a.length; i++) J.push(a[i] + this.from[k]); });
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', this.pos); sg.setIndex(J);
    const c = new THREE.Mesh(sg, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })); c.castShadow = true; c.frustumCulled = false; c.layers.mask = 0b110; this.shade = c;
    if (this.ropes.length) {
      const n = this.ropes.length, r = new THREE.BufferGeometry(), idx: number[] = [], nor = new Float32Array(n * (SEG + 1) * SIDES * 3);
      this.ropes.forEach(([a, b], k) => { const A = this.things[a], B = this.things[b], l = Math.hypot(B.x - A.x, B.z - A.z), sx = -(B.z - A.z) / l, sz = (B.x - A.x) / l; for (let i = 0; i <= SEG; i++) for (let j = 0; j < SIDES; j++) { const o = (k * (SEG + 1) + i) * SIDES + j, w = (j / SIDES) * Math.PI * 2; nor[o * 3] = sx * Math.cos(w); nor[o * 3 + 1] = Math.sin(w); nor[o * 3 + 2] = sz * Math.cos(w); if (i < SEG) { const e = (k * (SEG + 1) + i) * SIDES + ((j + 1) % SIDES); idx.push(o, e, o + SIDES, e, e + SIDES, o + SIDES); } } });
      r.setAttribute('position', (this.rope = new THREE.BufferAttribute(new Float32Array(nor.length), 3))); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setIndex(idx);
      const c = new THREE.Mesh(r, new THREE.MeshStandardNodeMaterial({ color: 0xd9651c, roughness: 0.75, side: THREE.DoubleSide })); c.frustumCulled = false; c.receiveShadow = true; this.group.add(c);
    }
    this.group.add(this.shade);
  }

  /** Lift anything the snow has moved under. now: straight away, after a jump in time. */
  update(dt: number, snow: SnowGrid, eye: THREE.Vector3, now = false): void {
    let d = 1e9; for (const t of this.things) d = Math.min(d, (t.x - eye.x) ** 2 + (t.z - eye.z) ** 2);
    this.group.visible = d < 1100 * 1100;
    this.main.geometry = d < LEAN_AT * LEAN_AT ? this.full : this.thin;
    if (!this.group.visible && !now) return;
    if ((this.wait -= dt) > 0 && !now) return;
    this.wait = 0.7;
    let any = false;
    const p = this.pos.array as Float32Array, S = this.shape;
    this.things.forEach((t, k) => { const h = snow.height(t.x, t.z) - 0.02; if (Math.abs(h - this.y[k]) < 0.015) return; any = true; this.y[k] = h; for (let i = this.from[k]; i < this.from[k + 1]; i++) p[i * 3 + 1] = S[i * 3 + 1] + h; });
    if (!any) return;
    this.pos.needsUpdate = true;
    const r = this.rope?.array as Float32Array | undefined, n = this.rope && ((this.group.children[1] as THREE.Mesh).geometry.getAttribute('normal').array as Float32Array);
    if (!r || !n) return;
    this.ropes.forEach(([a, b], k) => { const A = this.things[a], B = this.things[b]; for (let i = 0; i <= SEG; i++) { const u = i / SEG, x = A.x + (B.x - A.x) * u, z = A.z + (B.z - A.z) * u, y = this.y[a] + (this.y[b] - this.y[a]) * u + HIGH - 0.44 * u * (1 - u); for (let j = 0; j < SIDES; j++) { const o = ((k * (SEG + 1) + i) * SIDES + j) * 3; r[o] = x + n[o] * R; r[o + 1] = y + n[o + 1] * R; r[o + 2] = z + n[o + 2] * R; } } });
    this.rope!.needsUpdate = true;
  }
}
