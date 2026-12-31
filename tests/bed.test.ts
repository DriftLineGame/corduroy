import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { PATHS } from '../src/world/layout';

const H = 1 / 120, log: any = { add() {} }, v = new Vector3();

describe('driving packs the snow and never digs it away', () => {
  for (const [name, M] of [['snowcat', Snowcat], ['truck', Truck]] as const) for (const [what, depth, density, least] of [['groomed', 0.3, 480, 0.24], ['fresh', 0.45, 180, 0.12]] as const)
    it(`${name}: ${what} run keeps its snow after six passes and a tight turn`, () => {
      const s = new SnowGrid(terrain), m = new M(s) as Machine, p = PATHS.green, i0 = Math.floor(p.n * 0.45);
      for (let k = 0; k < s.depth.length; k++) { s.surface[k] += depth - s.depth[k]; s.depth[k] = depth; s.density[k] = density; }
      const kg = () => { let t = 0; for (let k = 0; k < s.depth.length; k++) t += s.depth[k] * s.density[k]; return t * 4 + s.fine.mass(); }, before = kg();
      let lo = 9;
      for (let q = 0; q < 7; q++) {
        m.place(p.x[i0], p.z[i0], Math.atan2(p.x[i0 + 1] - p.x[i0], p.z[i0 + 1] - p.z[i0]) + (q % 2 ? Math.PI : 0));
        m.hand = false; m.controls.throttle = q === 6 ? 0.3 : 1; m.controls.steer = q === 6 ? 1 : 0;
        for (let i = 0; i < 6 / H; i++) {
          m.step(H); m.work(log, -6);
          if (i < 120 || i % 20) continue;
          const w = name === 'truck' ? 0.8 : 1.36;
          for (const x of [-w, w]) for (let z = -1.7; z < 0; z += 0.4) { m.body.at(x, 0, z, v); lo = Math.min(lo, s.depthAt(v.x, v.z)); }
        }
      }
      console.log(name, what, 'thinnest under the tracks', (lo * 100).toFixed(1), 'cm, snow lost', (before - kg()).toFixed(2), 'kg');
      expect(lo).toBeGreaterThan(least);
      expect(Math.abs(before - kg())).toBeLessThan(before * 1e-5);
    });
});
