import * as THREE from 'three/webgpu';
import type { MachineView } from './view';
import { LEAN } from '../render/casters';

/**
 * A parked machine as a few merged meshes, one for each material. Same shape, paint and pose as the real model,
 * and costs about a sixth of the draw calls. The real parts stay in the scene, on no layer, so lamps fixed to them never leave it.
 */
export class Shell {
  private readonly group = new THREE.Group();
  private parts: { o: THREE.Object3D; mask: number }[] = [];
  private stale = true;
  /** Made of lighter parts. */
  thin = false;
  on = false;
  /** The tools' pose it was last seen in, and how long since anything changed. */
  pose = 0; still = 0;

  constructor(private readonly v: MachineView) { this.group.visible = false; v.root.add(this.group); }

  /** The pose has changed, so the merged copy no longer fits. */
  touch(): void { this.stale = true; }

  /** Whether turning it on now means merging again, which is worth doing for only one machine a frame. */
  cold(thin: boolean): boolean { return this.stale || thin !== this.thin; }

  /** thin: from lighter parts, for far away. */
  show(on: boolean, thin = this.thin): void {
    if (on && this.cold(thin)) { this.thin = thin; if (this.on) this.show(false); this.make(); }
    if (on === this.on) return;
    this.on = on;
    this.group.visible = on;
    for (const p of this.parts) p.o.layers.mask = on ? 0 : p.mask;
  }

  private make(): void {
    this.drop();
    const root = this.v.root, inv = new THREE.Matrix4(), sets = new Map<string, THREE.Mesh[]>();
    root.updateWorldMatrix(true, true);
    inv.copy(root.matrixWorld).invert();
    this.parts = [];
    root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || o.layers.mask === 0 || o.userData.joined) return;
      // shapes that only cast a shadow are all alike, whatever their material
      const g = m.geometry, key = (o.layers.mask & 1) === 0 ? `shadow${o.layers.mask}` : [m.material.uuid, m.castShadow, m.layers.mask, m.renderOrder, Object.keys(g.attributes).sort().map((n) => n + g.attributes[n].itemSize).join()].join('|');
      let s = sets.get(key);
      if (!s) sets.set(key, (s = []));
      s.push(m); this.parts.push({ o, mask: o.layers.mask });
    });
    for (const list of sets.values()) {
      const a = list[0], m = new THREE.Mesh(merge(list, inv, this.thin), a.material);
      m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.renderOrder = a.renderOrder; m.layers.mask = a.layers.mask;
      this.group.add(m);
    }
    this.stale = false;
  }

  private drop(): void {
    for (const c of this.group.children) (c as THREE.Mesh).geometry.dispose();
    this.group.clear();
  }
  dispose(): void { this.show(false); this.drop(); this.group.removeFromParent(); }
}

/** One geometry from many, in the space of `inv`. Packed attributes come out as plain numbers. */
export function merge(list: THREE.Mesh[], inv: THREE.Matrix4, thin = false): THREE.BufferGeometry {
  const idx = (m: THREE.Mesh) => (thin && LEAN.get(m.geometry)?.index) || m.geometry.index;
  const out = new THREE.BufferGeometry(), names = Object.keys(list[0].geometry.attributes).filter((n) => list.every((m) => m.geometry.attributes[n]?.itemSize === list[0].geometry.attributes[n].itemSize)), V = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  let verts = 0, ends = 0;
  for (const m of list) { const g = m.geometry; verts += g.attributes.position.count; ends += idx(m) ? idx(m)!.count : g.attributes.position.count; }
  const index = new Uint32Array(ends), data = names.map((n) => new Float32Array(verts * list[0].geometry.attributes[n].itemSize));
  let v = 0, e = 0;
  for (const m of list) {
    const g = m.geometry, count = g.attributes.position.count;
    M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    const flip = M.determinant() < 0; // a mirrored part winds the other way
    names.forEach((n, k) => {
      const a = g.attributes[n], d = data[k], s = a.itemSize;
      for (let i = 0; i < count; i++) {
        const at = (v + i) * s;
        if (n === 'position' || n === 'normal' || n === 'tangent') {
          V.set(a.getX(i), a.getY(i), a.getZ(i));
          if (n === 'position') V.applyMatrix4(M); else if (n === 'normal') V.applyMatrix3(N).normalize(); else V.transformDirection(M);
          d[at] = V.x; d[at + 1] = V.y; d[at + 2] = V.z;
          if (s > 3) d[at + 3] = a.getW(i) * (flip ? -1 : 1);
        } else for (let c = 0; c < s; c++) d[at + c] = a.getComponent(i, c);
      }
    });
    const I = idx(m), n = I ? I.count : count;
    for (let i = 0; i < n; i++) { const j = flip ? i - (i % 3) + (2 - (i % 3)) : i; index[e + i] = v + (I ? I.getX(j) : j); }
    v += count; e += n;
  }
  names.forEach((n, k) => out.setAttribute(n, new THREE.BufferAttribute(data[k], list[0].geometry.attributes[n].itemSize)));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  return out;
}
