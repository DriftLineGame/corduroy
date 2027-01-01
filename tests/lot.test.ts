import { afterAll, describe, expect, it } from 'vitest';
import { ANNEX, LOT, LOTS, N, PATHS, lotArea, lotGap, nearest } from '../src/world/layout';
import { lotCleared } from '../src/sim/machines';
import { Ground } from '../src/world/terrain';
import { begin, hill } from './helpers';

const H = hill(), R = H.resort, t = H.terrain, g = H.snow, h0 = t.h.slice(), z0 = t.zone.slice(), g0 = t.ground.slice();
const put = (d: number) => { for (let k = 0; k < g.depth.length; k++) if (t.zone[k] === 4) { g.depth[k] = d; g.density[k] = 150; g.touch(k); } };
afterAll(() => { begin(H, 1, 'normal'); });
describe('a bigger parking lot', () => {
  it('paves flat ground you can park on, one strip for each one bought', () => {
    begin(H, 3, 'normal'); R.book.put(0, 'Loan', 200000); let last = R.parking(), area = lotArea();
    for (const b of ANNEX) {
      expect(lotGap(b.x, b.z)).toBeGreaterThan(0);
      expect(R.buy('extra', 'lot')).toBe('');
      expect(lotGap(b.x, b.z)).toBeLessThan(0); expect(lotArea()).toBe((area += b.w * b.d));
      for (const u of [-0.45, 0, 0.45]) for (const v of [-0.4, 0, 0.4]) { const k = g.index(b.x + u * b.w, b.z + v * b.d); expect(t.ground[k]).toBe(Ground.Asphalt); expect(t.zone[k]).toBe(4); expect(t.h[k]).toBeCloseTo(-0.35, 1); expect(g.depth[k]).toBeLessThanOrEqual(0.051); expect(g.surface[k]).toBeCloseTo(t.h[k] + g.depth[k], 4); }
      expect(R.parking()).toBeGreaterThan(last); last = R.parking();
    }
    // nothing is left standing on it, and it stays clear of the run beside it
    for (let i = 0; i < H.forest.n; i++) if (!H.forest.gone[i]) expect(lotGap(H.forest.x[i], H.forest.z[i])).toBeGreaterThan(4.9);
    const near = { d: 0, s: 0, side: 0, i: 0 }; for (let k = 0; k < t.zone.length; k++) if (z0[k] && z0[k] !== 4) expect(t.zone[k]).toBe(z0[k]);
    for (const b of ANNEX) { nearest(PATHS.blue, b.x - b.w / 2, b.z - b.d / 2, near); expect(near.d).toBeGreaterThan(12); }
  });
  it('has to be plowed as well, and takes crew longer', () => {
    begin(H, 3, 'normal'); R.book.put(0, 'Loan', 200000); R.until(20); put(0.3); const q = R.quote('plow', '', 'bram', 'truck'); R.buy('extra', 'lot'); put(0.3);
    expect(lotCleared(g)).toBe(0); expect(R.parking()).toBe(0); const p = R.quote('plow', '', 'bram', 'truck'); expect(p.hours).toBeGreaterThan(q.hours * 1.4);
    for (let k = 0; k < g.depth.length; k++) if (t.zone[k] === 4 && Math.floor(k / N) * 2 - 1152 > LOT.z - LOT.d / 2) { g.depth[k] = 0.03; }
    expect(lotCleared(g)).toBeGreaterThan(50); expect(lotCleared(g)).toBeLessThan(80);
  });
  it('comes back from a save, and is gone in a new game', () => {
    begin(H, 3, 'normal'); R.book.put(0, 'Loan', 200000); R.buy('extra', 'lot'); R.buy('extra', 'lot');
    const s = JSON.parse(JSON.stringify(R.save())), h = t.h.slice(); begin(H, 9, 'normal');
    expect(LOTS).toEqual([LOT]); expect(t.h).toEqual(h0); expect(t.zone).toEqual(z0); expect(t.ground).toEqual(g0);
    H.trails.reset(); R.load(s); expect(t.h).toEqual(h); expect(LOTS.length).toBe(3);
  });
});
