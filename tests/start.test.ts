import { describe, expect, it } from 'vitest';
import { nearest, PATHS, RUNS } from '../src/world/layout';
import { hill } from './helpers';

describe('a new resort', () => {
  it('owns three snow guns that all reach water and put snow on Lantern', () => {
    const { resort: R } = hill(), s = R.s, out = { i: 0, d: 0, s: 0 } as any;
    expect(s.guns.filter((g) => !g.rent).length).toBe(3);
    for (const g of s.guns) {
      expect(R.hydrantFor(g.x, g.z), g.uid).not.toBeNull();
      nearest(PATHS.green, g.x, g.z, out); expect(out.d, `${g.uid} is clear of the run`).toBeGreaterThan(RUNS[0].width / 2 + 1);
      let on = 0;
      for (const { k, w } of R.plume(g, 0)) { nearest(PATHS.green, (k % 1153) * 2 - 1152, Math.floor(k / 1153) * 2 - 1152, out); if (out.d < RUNS[0].width / 2 + 2) on += w; }
      expect(on, g.uid).toBeGreaterThan(0.6);
    }
  });
});
