import { describe, expect, it } from 'vitest';
import { door, gap, gapTo, REACH } from '../src/game/hop';
import { makeMachine } from '../src/sim/machines';
import { SnowGrid } from '../src/world/snow';
import { Terrain } from '../src/world/terrain';

const snow = new SnowGrid(new Terrain()), none = () => [];
describe('getting in and out', () => {
  for (const id of ['cat', 'cat2', 'cat3', 'mulcher', 'truck', 'truck2', 'sled']) it(`leaves you beside the ${id}, clear of it and close enough to get back in`, () => {
    for (const yaw of [0, 1.1, -2.4]) {
      const m = makeMachine(snow, id, id); m.place(90, 250, yaw);
      const d = door(m, none, []), g = gap(m, d.x, d.z);
      expect(g).toBeGreaterThan(0.33);
      expect(g).toBeLessThan(REACH - 0.4);
      // the driver's side: model +X is left
      expect((d.x - 90) * Math.cos(yaw) - (d.z - 250) * Math.sin(yaw)).toBeGreaterThan(0);
    }
  });
  it('uses the other door when a wall or a post is in the way', () => {
    const m = makeMachine(snow, 'truck', 'truck'); m.place(90, 250, 0);
    const wall = { x: 92.2, z: 250, w: 1, d: 12, rot: 0 };
    const d = door(m, none, [wall]);
    expect(d.x).toBeLessThan(90);
    expect(gapTo(wall, d.x, d.z)).toBeGreaterThan(0.34);
    const free = door(m, none, []), e = door(m, () => [{ x: free.x, z: free.z, r: 0.3 }], []);
    expect(Math.hypot(e.x - free.x, e.z - free.z)).toBeGreaterThan(0.6);
  });
});
