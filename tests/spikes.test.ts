import { expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { CELL, HALF, LOT, N } from '../src/world/layout';

it('a winter of crew plowing leaves rounded banks, not points, and loses no snow', () => {
  const H = hill(), R = H.resort, g = H.snow; begin(H, 3, 'normal');
  const at = (x: number, z: number) => Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL), q = g.surface;
  const worst = () => { let m = 0, h = 0; for (let z = LOT.z - 34; z <= LOT.z + 34; z += CELL) for (let x = LOT.x - 40; x <= LOT.x + 30; x += CELL) { const k = at(x, z); m = Math.max(m, q[k] - (q[k - 1] + q[k + 1] + q[k - N] + q[k + N]) / 4); h = Math.max(h, g.depth[k]); } return [m, h]; };
  const mass = () => { let m = 0; for (let k = 0; k < g.depth.length; k++) m += g.depth[k] * g.density[k] * CELL * CELL; return m; };
  const was = worst()[0]; let low = mass();
  for (let d = 0; d < 40; d++) { const kg = 45000; (R as any).bank(kg); const now = mass(); expect(Math.abs(now - low - kg) / kg).toBeLessThan(0.02); low = now; }
  const [m, h] = worst(); expect(h).toBeGreaterThan(1.5); expect(m).toBeLessThan(Math.max(was, 0.45) + 0.05);
});
