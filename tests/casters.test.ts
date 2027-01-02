import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { joinStandIns } from '../src/render/casters';

it('joins the shadows of a machine into one that follows every moving part', () => {
  const root = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4)), blade = new THREE.Mesh(new THREE.BoxGeometry(3, 0.6, 0.1)), box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  root.position.set(50, 3, -20); root.rotation.y = 0.7; blade.position.z = 3; body.add(blade); root.add(body, box);
  for (const m of [body, blade, box]) { const c = new THREE.Mesh(m.geometry, new THREE.MeshBasicNodeMaterial()); c.name = 'x_shadow'; m.add(c); }
  joinStandIns(root);
  const all: THREE.SkinnedMesh[] = []; root.traverse((o) => { if (o.name.endsWith('_shadow')) all.push(o as THREE.SkinnedMesh); });
  expect(all.length).toBe(1); const j = all[0];
  blade.position.y = 1.4; blade.rotation.x = 0.5; box.visible = false; root.position.x = 61; root.updateMatrixWorld(true); j.skeleton.update();
  const at = new THREE.Vector3(), want = new THREE.Vector3(), bone = j.geometry.getAttribute('skinIndex'); let n = 0;
  for (let i = 0; i < bone.count; i++) {
    j.getVertexPosition(i, at).applyMatrix4(j.matrixWorld); const part = [blade, body, box][bone.getX(i)];
    if (part === box) { expect(at.length()).toBeLessThan(1e-3); continue; }
    want.fromBufferAttribute(j.geometry.getAttribute('position') as THREE.BufferAttribute, i).applyMatrix4(part.matrixWorld); expect(at.distanceTo(want)).toBeLessThan(1e-3); n++;
  }
  expect(n).toBe(48);
});
