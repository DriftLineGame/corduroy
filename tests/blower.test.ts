import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { CELL, LOT, PATHS } from '../src/world/layout';
import { Loader, Truck, type Machine } from '../src/sim/machines';

const H = 1 / 120, log: any = { add() {} };
const even = (depth: number, density: number) => {
  const s = new SnowGrid(terrain);
  s.depth.fill(depth); s.density.fill(density);
  for (let k = 0; k < s.surface.length; k++) s.surface[k] = terrain.h[k] + depth;
  return s;
};
const mass = (s: SnowGrid) => { let m = 0; for (let k = 0; k < s.depth.length; k++) m += s.depth[k] * s.density[k]; return m * CELL * CELL + s.fine.mass(); };
/** A bank across the lot, higher than a plow's blade. */
const bank = (s: SnowGrid, high: number) => { for (let x = LOT.x - 4; x <= LOT.x + 4; x += 2) for (let z = LOT.z - 10; z <= LOT.z + 10; z += 2) { const k = s.index(x, z); s.depth[k] = high; s.density[k] = 420; s.surface[k] = terrain.h[k] + high; } };
const drive = (m: Machine, secs: number, each?: () => boolean | void) => { let t = 0; for (; t < secs; t += H) { m.controls.throttle = 1; m.step(H); m.work(log, -6); if (each?.()) break; } return t; };
const ready = (m: Machine, x: number) => { m.place(x, LOT.z, Math.PI / 2); m.settle(); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; return m; };

describe('the snow blower', () => {
  it('throws snow to the side it is aimed at, and none is made or lost', () => {
    const s = even(0.5, 200), m = ready(new Loader(s), LOT.x - 20) as Loader, was = mass(s);
    m.blower.on = true; m.blower.chute = Math.PI / 2; drive(m, 9);
    const p = m.body.p, v = new Vector3();
    s.fine.settle();
    expect(Math.abs(mass(s) / was - 1)).toBeLessThan(1e-5);
    expect(p.x).toBeGreaterThan(LOT.x - 8);
    // the lane behind it is clear, its left side is higher, and its right side is untouched
    m.body.at(0, 0, -3, v); expect(s.depthAt(v.x, v.z)).toBeLessThan(0.1);
    let left = 0, right = 0;
    for (let d = 10; d <= 18; d += 2) { m.body.at(d, 0, -3, v); left += s.depthAt(v.x, v.z); m.body.at(-d, 0, -3, v); right += s.depthAt(v.x, v.z); }
    console.log('>> left', (left / 5).toFixed(2), 'right', (right / 5).toFixed(2), 'thrown', m.blower.thrown.toFixed(1), 't, speed', m.speed.toFixed(2));
    expect(left / 5).toBeGreaterThan(0.54); // 220 kg a metre, settled, over an oval 10 m wide
    expect(Math.abs(right / 5 - 0.5)).toBeLessThan(0.01);
  });
  it('remembers where its chute points when saved, and reads saves from before it did', () => {
    const a = new Loader(new SnowGrid(terrain)), b = new Loader(new SnowGrid(terrain)), plain = b.blower!.chute;
    a.place(LOT.x, LOT.z, 0); a.blower!.chute = -0.6;
    const s = JSON.parse(JSON.stringify(a.save())); b.load(s);
    expect(b.blower!.chute).toBeCloseTo(-0.6, 3);
    const c = new Loader(new SnowGrid(terrain)); delete s.chute; c.load(s);
    expect(c.blower!.chute).toBe(plain);
  });

  it('goes through a bank in one clean pass, which the plow truck cannot', () => {
    const run = (make: (s: SnowGrid) => Machine) => {
      const s = even(0.05, 300); bank(s, 1.5);
      const m = ready(make(s), LOT.x - 12); if (m.blower) m.blower.on = true;
      const t = drive(m, 40, () => m.body.p.x > LOT.x + 9);
      return { t, x: m.body.p.x - LOT.x, up: m.body.up.y, left: s.depthAt(LOT.x, LOT.z) };
    };
    const a = run((s) => new Loader(s)), b = run((s) => new Truck(s));
    console.log('>> bank, blower', JSON.stringify(a), 'truck', JSON.stringify(b));
    expect(a.x).toBeGreaterThan(9); expect(a.t).toBeLessThan(30); expect(a.left).toBeLessThan(0.15); expect(a.up).toBeGreaterThan(0.97);
    expect(b.x < 9 || b.left > a.left * 3).toBe(true);
  });
  it('leaves a bed on the hill, turns tightly, holds a slope and never digs when it is lifted', () => {
    const s = even(0.9, 300), m = new Loader(s), g = PATHS.green, i = Math.floor(g.n * 0.5), yaw = Math.atan2(g.x[i] - g.x[i + 1], g.z[i] - g.z[i + 1]);
    m.place(g.x[i], g.z[i], yaw); m.settle(); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.blower.on = true;
    const x0 = m.body.p.x, z0 = m.body.p.z; drive(m, 14);
    const gone = Math.hypot(m.body.p.x - x0, m.body.p.z - z0), v = m.body.at(0, 0, -2.5, new Vector3());
    console.log('>> uphill', gone.toFixed(1), 'm, left', s.depthAt(v.x, v.z).toFixed(2));
    expect(gone).toBeGreaterThan(6); expect(s.depthAt(v.x, v.z)).toBeGreaterThan(0.2);
    const f = even(0.08, 420), q = ready(new Loader(f), LOT.x) as Loader; q.blade.goal = q.blade.set = q.blade.spec.up; q.blower.on = true; q.controls.steer = 1;
    const w = mass(f); let a = Infinity, b = -Infinity; drive(q, 14, () => { a = Math.min(a, q.body.p.x); b = Math.max(b, q.body.p.x); });
    f.fine.settle();
    console.log('>> circle', (b - a).toFixed(1), 'm'); expect(b - a).toBeLessThan(9); expect(Math.abs(mass(f) / w - 1)).toBeLessThan(1e-5); expect(q.blower.thrown).toBe(0);
  });
});
