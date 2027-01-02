import * as THREE from 'three/webgpu';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

/** Triangles a stand-in keeps, as a share of the original. */
const KEEP = 0.14;
const cache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** A cheap version of a mesh keeping about this share of its triangles, or more if that would bend it by over 'error' of its size. */
export async function rough(src: THREE.BufferGeometry, keep: number, error = 0.05): Promise<THREE.BufferGeometry> {
  await MeshoptSimplifier.ready;
  const p = src.getAttribute('position') as THREE.BufferAttribute;
  const xyz = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) xyz.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
  const idx = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  const want = Math.max(36, Math.floor((idx.length * keep) / 3) * 3);
  let out = idx.length <= want ? idx : MeshoptSimplifier.simplifySloppy(idx, xyz, 3, null, want, error)[0];
  if (out.length < 12) out = idx;
  const g = new THREE.BufferGeometry();
  for (const k in src.attributes) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(new THREE.BufferAttribute(out, 1));
  g.boundingSphere = src.boundingSphere;
  g.boundingBox = src.boundingBox;
  return g;
}

/** A lighter copy whose surface is nowhere more than 'off' metres from the real one. Past the distance where that is under a pixel, the change cannot be seen. */
export async function lean(src: THREE.BufferGeometry, off: number): Promise<THREE.BufferGeometry> {
  await MeshoptSimplifier.ready;
  const p = src.getAttribute('position') as THREE.BufferAttribute, nn = src.getAttribute('normal') as THREE.BufferAttribute, xyz = new Float32Array(p.count * 3), nor = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { xyz.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3); nor.set([nn.getX(i), nn.getY(i), nn.getZ(i)], i * 3); }
  const idx = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
  let out = MeshoptSimplifier.simplifyWithAttributes(idx, xyz, 3, nor, 3, [0.01, 0.01, 0.01], null, 36, off, ['ErrorAbsolute', 'Prune'])[0];
  if (out.length < 12) out = idx;
  const g = new THREE.BufferGeometry();
  for (const k in src.attributes) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(new THREE.BufferAttribute(out, 1)); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
  return g;
}

/**
 * Shadows do not need every bolt. Give each solid mesh under root a rough copy that only the
 * shadow cameras see (layers 1 and 2), and stop the full mesh from casting.
 * Works on any model, so swapped-in ones need nothing extra.
 */
/** Lighter copies of a machine's parts, for when it stands far off. */
export const LEAN = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** The distance past which nobody can tell a lean copy, and how far off its surface may be. */
export const LEAN_AT = 56, LEAN_OFF = 0.02;

export async function shadowStandIns(root: THREE.Object3D, leaner = false): Promise<void> {
  root.updateWorldMatrix(true, true);
  const todo: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.castShadow && !(m as any).isInstancedMesh) todo.push(m); });
  for (const m of todo) {
    const src = m.geometry;
    if (leaner && !LEAN.has(src)) LEAN.set(src, await lean(src, LEAN_OFF / m.matrixWorld.getMaxScaleOnAxis()));
    let g = cache.get(src);
    if (!g) {
      g = await rough(src, KEEP);
      cache.set(src, g);
    }
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    let c: THREE.Mesh;
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
      const s = new THREE.SkinnedMesh(g, mat);
      s.bind((m as THREE.SkinnedMesh).skeleton, (m as THREE.SkinnedMesh).bindMatrix);
      c = s;
    } else c = new THREE.Mesh(g, mat);
    c.name = m.name + '_shadow';
    c.castShadow = true;
    c.frustumCulled = m.frustumCulled;
    c.layers.mask = 0b110;
    c.receiveShadow = false;
    m.castShadow = false;
    m.add(c); // a child, so it follows moving parts
  }
}

/** Bones that copy where the parts of a model are. A hidden part shrinks to nothing. */
class Parts extends THREE.Skeleton {
  constructor(private readonly root: THREE.Object3D, private readonly from: THREE.Object3D[]) { super(from.map(() => new THREE.Bone()), from.map(() => new THREE.Matrix4())); }
  override update(): void {
    if (!this.from) return; // the parent class calls this while it is being made
    for (let i = 0; i < this.from.length; i++) {
      let o: THREE.Object3D | null = this.from[i], seen = true;
      while (o && o !== this.root) { if (!o.visible) { seen = false; break; } o = o.parent; }
      const m = this.bones[i].matrixWorld; if (seen) m.copy(this.from[i].matrixWorld); else m.makeScale(0, 0, 0);
    }
    super.update();
  }
}

/** Join the stand-ins of a model with moving parts into one mesh. Every part still goes where the real one does, and its shadow costs one draw instead of twenty. */
export function joinStandIns(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const old: THREE.Mesh[] = [];
  root.traverse((o) => { const c = o as THREE.Mesh; if (c.isMesh && !(c as THREE.SkinnedMesh).isSkinnedMesh && c.name.endsWith('_shadow')) old.push(c); });
  if (old.length < 2) return;
  const pos: number[] = [], bone: number[] = [], index: number[] = [], v = new THREE.Vector3(), box = new THREE.Box3(), inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  old.forEach((c, k) => {
    const p = c.geometry.getAttribute('position') as THREE.BufferAttribute, idx = c.geometry.index, at = new Map<number, number>(); m.multiplyMatrices(inv, c.matrixWorld);
    for (let i = 0, n = idx ? idx.count : p.count; i < n; i++) {
      const j = idx ? idx.getX(i) : i; let to = at.get(j);
      if (to === undefined) { at.set(j, (to = pos.length / 3)); v.fromBufferAttribute(p, j); pos.push(v.x, v.y, v.z); bone.push(k, 0, 0, 0); box.expandByPoint(v.applyMatrix4(m)); }
      index.push(to);
    }
  });
  const g = new THREE.BufferGeometry(), w = new Float32Array(bone.length); for (let i = 0; i < w.length; i += 4) w[i] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bone, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); g.setIndex(index);
  const all = new THREE.SkinnedMesh(g, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
  all.bind(new Parts(root, old.map((c) => c.parent!)), new THREE.Matrix4());
  // room for a raised blade or mast, so it is never left out too early
  all.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); all.boundingSphere.radius += 2.5; g.boundingSphere = all.boundingSphere; g.boundingBox = box;
  all.name = 'joined_shadow'; all.castShadow = true; all.layers.mask = 0b110; all.userData.joined = true;
  for (const c of old) c.removeFromParent();
  root.add(all);
}

/** Join every stand-in under a group that never moves into one mesh, so shadows cost one draw instead of dozens. */
export function mergeStandIns(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const pos: number[] = [], old: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, at: THREE.Matrix4) => {
    const p = g.getAttribute('position'), idx = g.index;
    for (let i = 0, n = idx ? idx.count : p.count; i < n; i++) { v.fromBufferAttribute(p as THREE.BufferAttribute, idx ? idx.getX(i) : i).applyMatrix4(at); pos.push(v.x, v.y, v.z); }
  };
  group.traverse((o) => { const c = o as THREE.Mesh; if (c.isMesh && c.name.endsWith('_shadow')) { add(c.geometry, m.multiplyMatrices(inv, c.matrixWorld)); old.push(c); } });
  for (const c of old) c.removeFromParent();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const all = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
  all.name = 'shadows';
  all.castShadow = true;
  all.layers.mask = 0b110;
  group.add(all);
}
