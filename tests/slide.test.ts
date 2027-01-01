import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { HALF, SIZE } from '../src/world/layout';
import { Ground } from '../src/render/terrainmesh';

const H = 1 / 120, log: any = { add() {} };
const go = (m: Machine, secs: number, each?: () => void) => { for (let i = 0; i < secs / H; i++) { m.step(H); if (i % 3 === 0) m.work(log, -7); each?.(); } };
/** An even slope of about this many degrees, big enough to stand on, and the way straight down it. */
function slope(deg: number) {
  const g = new SnowGrid(terrain); let best = 9, at = { x: 0, z: 0 };
  for (let z = -400; z < 150; z += 9) for (let x = -400; x < 400; x += 9) {
    let w = 0;
    for (const d of [-6, 0, 6]) for (const e of [-6, 0, 6]) w = Math.max(w, Math.abs(Math.atan2(Math.hypot(g.height(x + d + 1, z + e) - g.height(x + d - 1, z + e), g.height(x + d, z + e + 1) - g.height(x + d, z + e - 1)), 2) * 57.3 - deg));
    if (w < best) { best = w; at = { x, z }; }
  }
  const gx = g.height(at.x + 1, at.z) - g.height(at.x - 1, at.z), gz = g.height(at.x, at.z + 1) - g.height(at.x, at.z - 1), l = Math.hypot(gx, gz);
  return { ...at, dx: -gx / l, dz: -gz / l };
}

describe('sliding sideways', () => {
  for (const M of [Snowcat, Truck]) it(`${M.name} digs in and catches across a 25 degree slope`, () => {
    const s = slope(25), m = new M(new SnowGrid(terrain)) as Machine; m.place(s.x, s.z, Math.atan2(s.dz, -s.dx)); m.hand = false;
    const x = m.body.p.x, z = m.body.p.z, down = () => (m.body.p.x - x) * s.dx + (m.body.p.z - z) * s.dz;
    go(m, 3); const parked = down(); m.controls.throttle = 0.5; go(m, 3);
    console.log(`${M.name}: slid ${(parked * 100).toFixed(0)} cm parked, ${(down() * 100).toFixed(0)} cm driving`);
    expect(parked).toBeLessThan(0.3); expect(down()).toBeLessThan(1);
  });
  it('a shove sideways moves it a little, heaps snow beside the tracks, then stops it', () => {
    const g = new SnowGrid(terrain); for (let k = 0; k < g.depth.length; k++) if (g.depth[k] < 0.4) { g.depth[k] = 0.4; g.touch(k); }
    const m = new Snowcat(g); m.place(-20, 205, Math.PI / 2); m.hand = false; go(m, 0.5);
    const z = m.body.p.z, mass = () => { let t = 0; for (let k = 0; k < g.depth.length; k++) t += g.depth[k] * g.density[k] * 4; return t + g.fine.mass(); }, before = mass();
    m.body.v.z = 2.2; go(m, 2);
    const slid = Math.abs(m.body.p.z - z); let tall = 0;
    for (let a = -1.2; a <= 1.2; a += 0.2) for (let u = 0.5; u < 2.8; u += 0.1) tall = Math.max(tall, g.fine.state(m.body.p.x + a, m.body.p.z + u));
    console.log(`slid ${(slid * 100).toFixed(0)} cm, ridge ${(tall * 100).toFixed(0)} cm`);
    expect(slid).toBeGreaterThan(0.08); expect(slid).toBeLessThan(0.8); expect(tall).toBeGreaterThan(0.04); expect(Math.abs(m.body.v.z)).toBeLessThan(0.05);
    expect(Math.abs(mass() - before)).toBeLessThan(before * 1e-6 + 30);
  });
  it('ice gives the tracks nothing to dig into', () => {
    const ice = (v: number) => { const g = new SnowGrid(terrain); g.ice.fill(v); const m = new Snowcat(g); m.place(-20, 205, Math.PI / 2); m.hand = false; go(m, 0.3); const z = m.body.p.z; m.body.v.z = 2.5; go(m, 2); return Math.abs(m.body.p.z - z); };
    expect(ice(255)).toBeGreaterThan(ice(0) * 1.5);
  });
});

it('a tall pile is never left out of the picture', () => {
  const G: any = Object.create(Ground.prototype), bn = (G.bn = SIZE / 16); G.lo = new Float32Array(bn * bn); G.hi = new Float32Array(bn * bn).fill(3); G.box = { min: { set() {} }, max: { set(_: number, y: number) { G.top = y; } } };
  const top = () => { G.bounds(32 - HALF, 16 - HALF, 16); return G.top; };
  G.raise(17, 9, 7.5); expect(top()).toBe(7.5); G.raise(17, 9, 5); expect(top()).toBe(7.5);
});
