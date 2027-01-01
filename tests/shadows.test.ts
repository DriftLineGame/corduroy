import { PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { ShadowTurns } from '../src/render/shadows';

const setup = () => {
  const rings = [0, 1, 2].map(() => ({ shadow: { autoUpdate: true, needsUpdate: false } })), cam = new PerspectiveCamera(), t = new ShadowTurns({ lights: rings });
  cam.updateMatrixWorld();
  const step = () => { rings.forEach((r) => (r.shadow.needsUpdate = false)); cam.updateMatrixWorld(); t.update(cam); return rings.map((r) => r.shadow.needsUpdate); };
  return { cam, step, t };
};
describe('shadow rings', () => {
  it('draws all of them first, then takes turns, with the near one always fresh', () => {
    const { step } = setup();
    expect(step()).toEqual([true, true, true]);
    const n = [0, 0, 0];
    for (let i = 0; i < 60; i++) step().forEach((d, k) => { if (d) n[k]++; });
    expect(n).toEqual([60, 30, 20]);
  });
  it('does not wait when the view swings round or jumps, or time does', () => {
    const { cam, step, t } = setup();
    for (let i = 0; i < 5; i++) step();
    cam.rotation.y += 0.3; expect(step()).toEqual([true, true, true]);
    cam.position.x += 20; expect(step()).toEqual([true, true, true]);
    t.all(); expect(step()).toEqual([true, true, true]);
  });
});
