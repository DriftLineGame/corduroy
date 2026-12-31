import { BoxGeometry, Group, Mesh, MeshBasicMaterial, SpotLight, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { merge, Shell } from '../src/vehicles/shell';

const box = (mat: MeshBasicMaterial, x: number, flip = 1) => { const m = new Mesh(new BoxGeometry(1, 2, 3), mat); m.position.x = x; m.scale.x = flip; return m; };
/** Volume by signed triangles: negative if any part is inside out. */
const volume = (g: ReturnType<typeof merge>) => {
  const p = g.attributes.position, i = g.index!, a = new Vector3(), b = new Vector3(), c = new Vector3();
  let v = 0;
  for (let k = 0; k < i.count; k += 3) { a.fromBufferAttribute(p, i.getX(k)); b.fromBufferAttribute(p, i.getX(k + 1)); c.fromBufferAttribute(p, i.getX(k + 2)); v += a.dot(b.cross(c)) / 6; }
  return v;
};

describe('parked machines', () => {
  it('merge into the same shape, mirrored parts included', () => {
    const root = new Group(), m = new MeshBasicMaterial(), list = [box(m, -4), box(m, 4, -1)];
    root.add(...list); root.updateMatrixWorld(true);
    const g = merge(list as any, root.matrixWorld);
    expect(volume(g)).toBeCloseTo(12, 4);
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeCloseTo(-4.5); expect(g.boundingBox!.max.x).toBeCloseTo(4.5);
  });
  it('draw as one mesh for each material, keep lamps in the scene, and come back whole', () => {
    const root = new Group(), a = new MeshBasicMaterial(), b = new MeshBasicMaterial(), parts = [box(a, 0), box(a, 3), box(b, 6)], lamp = new SpotLight();
    root.add(...parts); parts[1].add(lamp);
    const s = new Shell({ root } as any), drawn = () => { let n = 0; root.traverseVisible((o) => { if ((o as Mesh).isMesh && o.layers.mask) n++; }); return n; };
    s.show(true); expect(drawn()).toBe(2);
    let lit = false; root.traverseVisible((o) => { if (o === lamp) lit = true; }); expect(lit).toBe(true); expect(lamp.layers.mask).toBe(1);
    s.show(false); expect(drawn()).toBe(3);
    // moved while whole: the next copy follows
    parts[2].position.x = 20; s.touch(); s.show(true); expect(drawn()).toBe(2);
    let far = 0; root.traverseVisible((o) => { const m = o as Mesh; if (m.isMesh && m.layers.mask) { m.geometry.computeBoundingBox(); far = Math.max(far, m.geometry.boundingBox!.max.x); } });
    expect(far).toBeCloseTo(20.5);
  });
});
