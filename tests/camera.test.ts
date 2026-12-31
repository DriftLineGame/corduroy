import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { Forest } from '../src/world/forest';
import { SnowGrid } from '../src/world/snow';
import { Obstacles } from '../src/game/obstacles';
import { MachineCam } from '../src/game/machinecam';
import { FlyCam } from '../src/game/flycam';
import { DEFAULTS } from '../src/game/settings';
import { Snowcat, Truck } from '../src/sim/machines';
import { PATHS } from '../src/world/layout';

const snow = new SnowGrid(terrain), forest = new Forest(terrain);
const ob = new Obstacles({ snow, terrain, forest, base: { walls: [], posts: [] } } as any);
const input: any = { right: { x: 0, y: 0 }, left: { x: 0, y: -1 }, mouse: { x: 0, y: 0, wheel: 0 }, device: 'pad', throttle: 0, brake: 0, up: 0, fast: false, held: () => false };
const V = (kind: string) => ({ views: [{ name: 'x', kind }], chase: { dist: 11.6, up: 2.9 }, rough: 0 }) as any;

describe('cameras', () => {
  it('chase and orbit stay out of snow and trees while looking around on every run', () => {
    let tight = 0, n = 0;
    for (const [M, id] of [[Snowcat, 'green'], [Truck, 'green'], [Snowcat, 'blue'], [Snowcat, 'black']] as const) for (const kind of ['chase', 'orbit']) {
      const m = new M(snow), cam = new PerspectiveCamera(), mc = new MachineCam(ob), p = PATHS[id];
      for (let i = 10; i < p.n - 10; i += 9) {
        m.place(p.x[i] + (i % 3 - 1) * 9, p.z[i], Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]));
        mc.reset();
        input.right.x = Math.sin(i); input.right.y = Math.cos(i * 1.3) * 0.6;
        for (let k = 0; k < 20; k++) {
          mc.update(1 / 30, cam, m, V(kind), input, DEFAULTS);
          const c = cam.position;
          expect(c.y).toBeGreaterThan(snow.height(c.x, c.z) + 0.3);
          n++;
          if (ob.blocked(c.x, c.y, c.z, 0.1) && c.distanceTo(m.body.p) > 4.6) tight++;
        }
      }
    }
    expect(tight / n).toBeLessThan(0.002);
  });

  it('the fly camera cannot be pushed into the hill or a tree', () => {
    const f = new FlyCam(ob);
    for (let t = 0; t < 12; t++) {
      f.set([-60 + t * 22, terrain.height(-60 + t * 22, 120) + 4, 120, t * 0.4, -0.5]);
      if (ob.blocked(f.p.x, f.p.y, f.p.z, 0.6)) continue;
      input.left.y = -1;
      for (let k = 0; k < 150; k++) { f.update(1 / 30, input, DEFAULTS); expect(ob.blocked(f.p.x, f.p.y, f.p.z, 0.4)).toBe(false); }
    }
  });
});
