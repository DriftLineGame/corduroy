import { describe, expect, it } from 'vitest';
import { ROWS, fit } from '../src/render/outline';

const at = (w: number[], y: number) => { let k = 0; while (k < ROWS.length - 2 && y > ROWS[k + 1]) k++; const u = (y - ROWS[k]) / (ROWS[k + 1] - ROWS[k]); return w[k] * (1 - u) + w[k + 1] * u; };
describe('tree cards', () => {
  it('hold every painted point of a tree, and are much smaller than the full card', () => {
    // widths measured from the real trees: narrow, broad at the foot, bare trunk below, and a bushy one
    for (const s of [[0.26, 0.39, 0.45, 0.38, 0.36, 0.31, 0.27, 0.23, 0.18, 0.13, 0.11, 0.07], [0.63, 0.62, 0.58, 0.53, 0.46, 0.42, 0.36, 0.33, 0.23, 0.26, 0.3, 0.12], [0.09, 0.07, 0.37, 0.31, 0.3, 0.27, 0.23, 0.19, 0.15, 0.1, 0.1, 0.06]]) {
      const w = fit(s); let area = 0;
      s.forEach((v, i) => { const y = (i + 0.5) / s.length; expect(at(w, y)).toBeGreaterThan(v + 0.05); area += at(w, y) / s.length; });
      expect(area).toBeLessThan(0.62);
    }
  });
});
