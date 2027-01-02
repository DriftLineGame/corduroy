import { expect, it } from 'vitest';
import { LINK_PATH, PATHS, PEAK, RUNS, nearest } from '../src/world/layout';
import { liftLine } from '../src/world/liftline';
import { SUMMIT_LIFT } from '../src/resort/data';
import { begin, hill } from './helpers';

const H = hill(), R = H.resort;
const grades = (p: { n: number; x: Float64Array; z: Float64Array; s: Float64Array }, m = 12) => { const o: number[] = [], k = Math.round(m / 2); for (let i = 0; i + k < p.n; i += k) o.push((H.terrain.height(p.x[i], p.z[i]) - H.terrain.height(p.x[i + k], p.z[i + k])) / (p.s[i + k] - p.s[i])); return o; };

it('lets you buy the second mountain once, with money', () => {
  begin(H, 5, 'normal');
  expect(R.buyPeak()).not.toBe(''); expect(RUNS.length).toBe(3);
  const had = R.cash; R.book.put(0, 'Loan', 800000); expect(R.buyPeak()).toBe(''); expect(R.buyPeak()).not.toBe('');
  expect(RUNS.length).toBe(5); expect(R.book.balanced).toBe(true); expect(R.cash).toBe(had + 800000 - SUMMIT_LIFT.buy);
});
it('has runs that always fall, without cliffs, and no trees in the way', () => {
  for (const [name, p, most] of [['Skyline', PATHS.peak1, 0.55], ['Gale', PATHS.peak2, 0.8], ['the way across', LINK_PATH, 0.4]] as const) {
    const g = grades(p); console.log(name, Math.round(p.len), 'm, steepest', Math.max(...g).toFixed(2), 'flattest', Math.min(...g).toFixed(2));
    expect(Math.max(...g)).toBeLessThan(most); expect(Math.min(...g)).toBeGreaterThan(-0.06);
    const f = H.forest, near = { d: 0, s: 0, side: 0, i: 0 }; let n = 0;
    for (let i = 0; i < f.n; i++) if (!f.gone[i]) { nearest(p, f.x[i], f.z[i], near); if (near.d < 7) n++; }
    expect(n).toBe(0);
  }
});
it('hangs its lift clear of the ground', () => {
  const L = liftLine(H.terrain, PEAK.lift), s = L.supports;
  console.log('towers', s.map((t) => (t.y - t.ground).toFixed(0)).join(' '));
  for (const t of s.slice(1, -1)) { expect(t.y - t.ground).toBeGreaterThan(5); expect(t.y - t.ground).toBeLessThan(28); }
});
it('sends good skiers up there, except in wind, and keeps it in the save', () => {
  for (const id of ['green', 'peak1', 'peak2']) for (const k of H.scores.list(id)) H.snow.add(k, 420, 420);
  R.s.stars = 3; R.until(9 * 24 + 8); R.s.runs = ['green', 'peak1', 'peak2']; R.startSeason();
  let best = 0; for (let t = 9 * 24 + 8; t < 13 * 24 + 15; t += 0.25) { R.until(t); best = Math.max(best, R.guests.filter((g) => g.up).length); }
  console.log('up there', best, R.guests.length, R.s.phase, R.s.reports.map((r) => r.guests + r.weather).join(), R.offers().map((o) => o.run + o.can + o.why).join());
  expect(best).toBeGreaterThan(8);
  const d = JSON.parse(JSON.stringify(R.save())); H.trails.reset(); R.fresh(1, 'normal'); expect(RUNS.length).toBe(3);
  R.load(d); expect(RUNS.map((r) => r.id)).toEqual(['green', 'blue', 'black', 'peak1', 'peak2']); expect(R.tops().length).toBe(2);
  H.trails.reset();
}, 60000);
