import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { SHOTS } from '../src/game/titlescene';

describe('the opening film', () => {
  it('is short, and its camera never goes under the snow or stops looking anywhere', () => {
    const w = { snow: new SnowGrid(terrain) } as any;
    expect(SHOTS.reduce((n, s) => n + s.secs, 0)).toBeLessThan(16);
    for (const s of SHOTS) for (let u = 0; u <= 1; u += 0.05) {
      const a = s.from(w), b = s.to(w), l = s.look(w), m = s.lookTo(w), p = a.map((v, i) => v + (b[i] - v) * u), q = l.map((v, i) => v + (m[i] - v) * u);
      expect(p[1]).toBeGreaterThan(w.snow.height(p[0], p[2]) + 0.4); expect(Math.hypot(q[0] - p[0], q[2] - p[2])).toBeGreaterThan(10);
    }
  });
});
