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
