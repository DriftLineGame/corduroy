import { describe, expect, it } from 'vitest';
import { LIFT, PEAK } from '../src/world/layout';
import { GAUGE, liftLine, ropeAt } from '../src/world/liftline';
import { BOOTH, ENTRY, LINE, LOAD, OFF, PAD_SNOW, beside, lengthOf, liftThings, type Pt } from '../src/world/liftside';
import { baseSolids } from '../src/world/solids';
import { gapTo } from '../src/game/hop';
import { terrain } from './world';

const SEAT = 3.35;
describe.each([['the main lift', LIFT, true], ['the summit lift', PEAK.lift, false]] as const)('%s', (_n, at, main) => {
  const l = liftLine(terrain, at), solid = baseSolids(l, !main);
  it('brings its seats through at knee height where people get on and off', () => {
    for (const [a, b] of [[-1.5, 6.5], [l.len - 6.5, l.len + 1.5]]) for (let d = a; d <= b; d += 0.5) {
      const [x, z] = beside(l, d, GAUGE), up = ropeAt(l, Math.min(l.len, Math.max(0, d))).y - SEAT - terrain.height(x, z) - PAD_SNOW;
      expect(up, `${d.toFixed(1)} m`).toBeGreaterThan(0.3); expect(up, `${d.toFixed(1)} m`).toBeLessThan(0.62);
    }
  });
  it('lifts people clear of the snow, soon and all the way', () => {
    let low = 99; for (let d = 0; d <= l.len; d += 1) for (const s of [1, -1]) { const [x, z] = beside(l, d, s * GAUGE), up = ropeAt(l, d).y - 4 - terrain.height(x, z); expect(up, `at ${d} m`).toBeGreaterThan(d < 10.5 || d > l.len - 10.5 ? 0.2 : 0.7); if (d > 30 && d < l.len - 30) low = Math.min(low, up); }
    expect(low).toBeGreaterThan(2.5);
  });
  it('keeps the rope smooth from end to end', () => { for (let d = 0.5; d < l.len; d += 0.5) expect(Math.abs(ropeAt(l, d).y - ropeAt(l, d - 0.5).y)).toBeLessThan(0.55); });
  it('puts nothing solid where people get on, get off or swing past', () => {
    for (const [a, b] of [[-3, 14], [l.len - 14, l.len + 1]]) for (let d = a; d <= b; d += 0.25) for (const s of [1, -1]) {
      const [x, z] = beside(l, d, s * GAUGE); for (const p of solid.posts) expect(Math.hypot(p.x - x, p.z - z) - p.r, `post at ${d}`).toBeGreaterThan(0.7); for (const w of solid.walls) expect(gapTo(w, x, z), `wall at ${d}`).toBeGreaterThan(0.7);
    }
    void OFF; void LOAD;
  });
});
describe('the line and the ticket booth', () => {
  const l = liftLine(terrain), { things, ropes } = liftThings(l, true), solid = baseSolids(l);
  const walk = (p: readonly Pt[], keep: number) => { for (let i = 1; i < p.length; i++) { const n = Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 0.25); for (let k = 0; k <= n; k++) { const x = p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / n, z = p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / n; for (const o of solid.posts) expect(Math.hypot(o.x - x, o.z - z) - o.r, `${x},${z}`).toBeGreaterThan(keep); for (const w of solid.walls) expect(gapTo(w, x, z), `${x},${z}`).toBeGreaterThan(keep); } } };
  it('leaves the lanes between the ropes free from the gate to the front', () => { walk(LINE, 0.7); expect(ENTRY).toBeGreaterThan(40); expect(lengthOf(LINE)).toBeGreaterThan(ENTRY + 20); });
  it('ropes every post to another, never across a lane', () => {
    const posts = things.filter((t) => t.part === 'post').length; expect(posts).toBeGreaterThan(20);
    for (const [a, b] of ropes) { const A = things[a], B = things[b]; for (let u = 0; u <= 1; u += 0.1) { const x = A.x + (B.x - A.x) * u, z = A.z + (B.z - A.z) * u; for (let i = 1; i < 7; i++) { const [p, q] = [LINE[i - 1], LINE[i]], len = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / (len * len))); expect(Math.hypot(x - p[0] - (q[0] - p[0]) * t, z - p[1] - (q[1] - p[1]) * t)).toBeGreaterThan(0.75); } } }
  });
  it('gives people room to stand at both ticket windows', () => { for (const [x, z] of BOOTH.windows) walk([[x, z], [x, z - BOOTH.step * 8]], 0.12); });
});
