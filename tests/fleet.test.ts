import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { CELL, LOT, PATHS } from '../src/world/layout';
import { Forklift, Loader, Quad, makeMachine, type Machine } from '../src/sim/machines';

const H = 1 / 120, log: any = { add() {} }, v = new Vector3();
const even = (depth: number, density: number) => {
  const s = new SnowGrid(terrain); s.depth.fill(depth); s.density.fill(density);
  for (let k = 0; k < s.surface.length; k++) s.surface[k] = terrain.h[k] + depth;
  return s;
};
const mass = (s: SnowGrid) => { let m = 0; for (let k = 0; k < s.depth.length; k++) m += s.depth[k] * s.density[k]; return m * CELL * CELL + s.fine.mass(); };
const drive = (m: Machine, secs: number, each?: () => void) => { for (let t = 0; t < secs; t += H) { m.step(H); m.work(log, -6); each?.(); } };
const go = (m: Machine, x = LOT.x - 24, z = LOT.z, yaw = Math.PI / 2) => { m.place(x, z, yaw); m.settle(); m.hand = false; return m; };
/** Where thrown snow came down: how far from the machine on average, metres. */
const lands = (model: string, reach: number) => {
  const s = even(0.5, 200), m = go(makeMachine(s, 'b', model)) as Loader, was = mass(s);
  m.blade.goal = m.blade.set = m.blade.spec.down; m.blower.on = true; m.blower.reach = reach; m.blower.chute = Math.PI / 2; m.controls.throttle = 1; drive(m, 9);
  s.fine.settle(); const a = Math.abs(mass(s) / was - 1); let sum = 0, all = 0;
  for (let d = 5; d < 48; d += 1) { m.body.at(d, 0, -3, v); const e = Math.max(0, s.depthAt(v.x, v.z) - 0.51); sum += e * d; all += e; }
  return { at: sum / all, kept: a, tonnes: m.blower.thrown, x: m.body.p.x };
};

describe('blowers with a throw you control', () => {
  it('puts the snow where it is set to, near or far, and loses none', () => {
    const near = lands('blower', 0.3), far = lands('blower', 1), big = lands('blower2', 1);
    console.log('>> lands at', near.at.toFixed(1), far.at.toFixed(1), 'big', big.at.toFixed(1), 'tonnes', far.tonnes.toFixed(1), big.tonnes.toFixed(1));
    for (const r of [near, far, big]) expect(r.kept).toBeLessThan(1e-5);
    expect(near.at).toBeGreaterThan(6.5); expect(near.at).toBeLessThan(11); expect(Math.abs(far.at - 17.5)).toBeLessThan(2.5); expect(Math.abs(big.at - 31)).toBeLessThan(3.5);
    expect(big.tonnes).toBeGreaterThan(far.tonnes * 1.2);
  });
  it('up and down on the pad change the throw, not the height of the blower, and it is saved', () => {
    const s = even(0.3, 300), m = go(new Loader(s)) as Loader, set = m.blade.set, was = m.blower.far;
    m.controls.lift = 1; drive(m, 2); expect(m.blower.far).toBeGreaterThan(was + 1); m.controls.lift = -1; drive(m, 4); expect(m.blower.far).toBeLessThan(6); expect(Math.abs(m.blade.set - set)).toBeLessThan(0.05);
    const n = new Loader(s); n.load(JSON.parse(JSON.stringify(m.save()))); expect(n.blower.far).toBeCloseTo(m.blower.far, 2);
    const o = JSON.parse(JSON.stringify(m.save())); delete o.reach; const p = new Loader(s); p.load(o); expect(p.blower.far).toBeCloseTo(15, 0);
  });
  it('the big one drives, turns and stands upright on a run', () => {
    const s = even(0.9, 380), g = PATHS.green, i = Math.floor(g.n * 0.5), m = go(makeMachine(s, 'b', 'blower2'), g.x[i], g.z[i], Math.atan2(g.x[i] - g.x[i + 1], g.z[i] - g.z[i + 1]));
    m.controls.throttle = 1; const y = m.body.p.y; drive(m, 8); console.log('>> big uphill', m.speed.toFixed(1), (m.body.p.y - y).toFixed(1)); expect(m.body.p.y).toBeGreaterThan(y + 1); expect(m.body.up.y).toBeGreaterThan(0.9);
    m.controls.throttle = 0; drive(m, 2); const q = m.body.p.clone(); drive(m, 5); expect(m.body.p.distanceTo(q)).toBeLessThan(0.15);
  });
});

describe('the quad', () => {
  it('is quick on a packed lot, stops, and turns in a small circle without tipping', () => {
    const s = even(0.05, 450), m = go(new Quad(s), LOT.x - 28) as Quad; m.controls.throttle = 1; drive(m, 3.2); const top = m.speed;
    m.controls.throttle = 0; m.controls.brake = 1; let t = 0; for (; t < 8 && m.speed > 0.3; t += H) m.step(H);
    m.controls.brake = 0; m.controls.steer = 1; const slow = () => { m.controls.throttle = m.speed < 2.2 ? 0.3 : 0; }; drive(m, 2, slow); let lo = 1e9, hi = -1e9, up = 1; drive(m, 9, () => { slow(); lo = Math.min(lo, m.body.p.z); hi = Math.max(hi, m.body.p.z); up = Math.min(up, m.body.up.y); });
    console.log('>> quad', (top * 3.6).toFixed(0), 'km/h, stops in', t.toFixed(1), 's, circle', (hi - lo).toFixed(1), 'm, upright', up.toFixed(3));
    expect(top * 3.6).toBeGreaterThan(22); expect(t).toBeLessThan(5); expect(hi - lo).toBeLessThan(9); expect(up).toBeGreaterThan(0.93);
  });
  it('plows light snow to one side and never sinks to its axles', () => {
    const s = even(0.14, 220), was = mass(s), m = go(new Quad(s)) as Quad; m.blade.goal = m.blade.set = m.blade.spec.down; m.blade.yaw = 0.45; m.controls.throttle = 1; let deep = 0;
    drive(m, 7, () => { const p = m.body.at(0, 0, 0, v); deep = Math.max(deep, s.height(p.x, p.z) - p.y); });
    m.body.at(0, 0, -1.5, v); const lane = s.depthAt(v.x, v.z); s.fine.settle(); console.log('>> quad plow', (m.speed * 3.6).toFixed(0), 'km/h, went', (m.body.p.x - LOT.x + 24).toFixed(0), 'm, lane', lane.toFixed(3), 'sunk', deep.toFixed(2));
    expect(m.body.p.x).toBeGreaterThan(LOT.x - 8); expect(lane).toBeLessThan(0.06); expect(Math.abs(mass(s) / was - 1)).toBeLessThan(1e-5); expect(deep).toBeLessThan(0.16);
  });
  it('climbs the green run and waits on it without sliding', () => {
    const s = even(0.9, 400), g = PATHS.green, i = Math.floor(g.n * 0.5), m = go(new Quad(s), g.x[i], g.z[i], Math.atan2(g.x[i] - g.x[i + 1], g.z[i] - g.z[i + 1])), y = m.body.p.y;
    m.controls.throttle = 1; drive(m, 6); expect(m.body.p.y).toBeGreaterThan(y + 2); m.controls.throttle = 0; m.controls.brake = 1; for (let t = 0; t < 8 && m.speed > 0.15; t += H) m.step(H); m.controls.brake = 0; drive(m, 2); const q = m.body.p.clone(); drive(m, 6); expect(m.body.p.distanceTo(q)).toBeLessThan(0.15);
  });
});

describe('the forklift', () => {
  it('steers with its back wheels, so the tail swings out', () => {
    const s = even(0.06, 450), m = go(new Forklift(s)) as Forklift, tail = m.body.at(0, 0, -1, v).clone(); m.controls.throttle = 0.5; m.controls.steer = -1; const h = m.body.heading; drive(m, 1.6);
    const now = m.body.at(0, 0, -1, v); expect(m.body.heading).toBeGreaterThan(h + 0.2); console.log('>> forklift turned', (m.body.heading - h).toFixed(2), 'tail moved', (now.z - tail.z).toFixed(2)); expect(now.z - tail.z).toBeGreaterThan(0.05);
  });
  it('lifts and lowers its forks smoothly, by hand or with one press, and keeps them there when saved', () => {
    const s = even(0.06, 450), m = go(new Forklift(s)) as Forklift; let most = 0, was = 0; m.controls.lift = 1; drive(m, 6, () => { most = Math.max(most, Math.abs(m.forks - was)); was = m.forks; }); expect(m.forks).toBeCloseTo(Forklift.HIGH, 2); expect(most).toBeLessThan(0.007);
    m.controls.lift = 0; drive(m, 1); expect(m.forks).toBeGreaterThan(Forklift.HIGH - 0.1); const n = new Forklift(s); n.load(JSON.parse(JSON.stringify(m.save()))); expect(n.forks).toBeCloseTo(m.forks, 2);
    m.toggle(); drive(m, 6); expect(m.forks).toBeLessThan(0.01); m.toggle(); drive(m, 2); expect(m.forks).toBeCloseTo(0.28, 1);
  });
  it('slides its forks into a pallet but not into a wall, and its body stops at both', () => {
    for (const pallet of [true, false]) { const s = even(0.06, 450), m = go(new Forklift(s)) as Forklift, x = m.body.p.x + 7, w = { x, z: LOT.z, w: 1, d: 1.2, rot: 0, pallet }; m.controls.throttle = 0.5; for (let t = 0; t < 7; t += H) { m.step(H); m.collide([], [w]); } const face = x - 0.5 - m.body.p.x; console.log('>> gap to the', pallet ? 'pallet' : 'wall', face.toFixed(2)); expect(face).toBeGreaterThan(pallet ? 1.05 : 2.1); expect(face).toBeLessThan(pallet ? 1.35 : 2.5); }
  });
  it('crosses soft snow round the base without getting stuck', () => {
    const s = even(0.35, 240), m = go(new Forklift(s), -10, 236, Math.PI / 2); m.controls.throttle = 1; drive(m, 8); console.log('>> forklift in soft snow', m.speed.toFixed(1)); expect(m.body.p.x).toBeGreaterThan(5);
  });
});
