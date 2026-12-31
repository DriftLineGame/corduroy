import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { angDiff } from '../src/world/noise';

const H = 1 / 120, log: any = { add() {} };
const go = (m: Machine, secs: number, each?: (t: number) => void) => { for (let i = 0; i < secs / H; i++) { m.step(H); if (i % 3 === 0) m.work(log, -7); each?.(i * H); } };
const make = (M: typeof Snowcat | typeof Truck) => { const m = new M(new SnowGrid(terrain)) as Machine; m.place(-20, 205, Math.PI / 2); m.hand = false; go(m, 0.3); return m; };
/** Average turn over two seconds of full right stick, degrees a second. Right is negative. */
const turn = (m: Machine, throttle: number, brake: number) => { Object.assign(m.controls, { throttle, brake }); go(m, 3.5); let h = m.body.heading, sum = 0; m.controls.steer = 1; go(m, 2, () => { sum += angDiff(m.body.heading, h); h = m.body.heading; }); m.controls.steer = 0; return (sum * 180) / Math.PI / 2; };

describe('how the machines answer the controls', () => {
  it('the snowcat turns briskly at any speed, on the spot too', () => {
    const r = [turn(make(Snowcat), 0, 0), turn(make(Snowcat), 0.4, 0), turn(make(Snowcat), 1, 0)];
    console.log('snowcat turns', r.map((v) => v.toFixed(0)).join(', '), 'degrees a second');
    for (const v of r) { expect(v).toBeLessThan(-24); expect(v).toBeGreaterThan(-60); }
  });
  it('both machines steer the same way backing up', () => {
    expect(turn(make(Snowcat), 0, 1)).toBeGreaterThan(15);
    expect(turn(make(Truck), 0, 1)).toBeGreaterThan(15);
  });
  it('the snowcat holds its line with the stick let go', () => {
    const m = make(Snowcat); m.controls.throttle = 1; go(m, 1); const h = m.body.heading; go(m, 4); expect(Math.abs(angDiff(m.body.heading, h))).toBeLessThan(0.03);
  });
  it('the brake stops the snowcat before it backs up', () => {
    const m = make(Snowcat); m.controls.throttle = 1; go(m, 4); m.controls.throttle = 0; m.controls.brake = 1; let stop = 0; go(m, 3, (t) => { if (!stop && m.speed < 0.2) stop = t; });
    expect(stop).toBeGreaterThan(0.3); expect(stop).toBeLessThan(1.6); expect(m.speed).toBeLessThan(-1);
  });
  it('the truck is quick, on the open lot and with the plow down', () => {
    const m = make(Truck); m.controls.throttle = 1; go(m, 7); const open = m.speed * 3.6;
    const p = make(Truck); p.blade.goal = p.blade.set = p.blade.spec.down; p.controls.throttle = 1; go(p, 7); const plow = p.speed * 3.6;
    console.log(`truck ${open.toFixed(0)} km/h, plowing ${plow.toFixed(0)} km/h`);
    expect(open).toBeGreaterThan(45); expect(plow).toBeGreaterThan(25); expect(plow).toBeLessThan(open);
  });
});

describe('snow rolling in front of a blade', () => {
  it('stands along the whole blade, smooth from slice to slice, and rolls as far as the machine drives', () => {
    const m = make(Snowcat), b = m.blade; b.goal = b.set = b.spec.down; m.controls.throttle = 0.6; go(m, 5);
    const r = Array.from(b.roll).slice(4, -4), was = b.rolled, x = m.body.p.x;
    expect(Math.max(...r)).toBeGreaterThan(0.15);
    go(m, 2);
    expect(b.rolled - was).toBeCloseTo(m.body.p.x - x, 0);
    b.idle(); expect(Math.max(...b.roll)).toBe(0);
  });
  it('a heap has no jagged steps', () => {
    const s = new SnowGrid(terrain), m = new Snowcat(s); m.place(-20, 205, Math.PI / 2); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.controls.throttle = 0.6; go(m, 5);
    // compare each spot with the average of its neighbours: lumps stand out, smooth slopes do not
    let rough = 0, n = 0;
    for (let a = 0.8; a < 2.6; a += 0.25) for (let u = -0.7; u <= 0.7; u += 0.1) { const p = m.blade.edge(m.body, u, a, m.body.p.clone()), y = s.height(p.x, p.z); rough += Math.abs(y - (s.height(p.x + 0.25, p.z) + s.height(p.x - 0.25, p.z) + s.height(p.x, p.z + 0.25) + s.height(p.x, p.z - 0.25)) / 4); n++; }
    console.log('heap roughness', ((rough / n) * 100).toFixed(2), 'cm');
    expect(rough / n).toBeLessThan(0.012);
  });
  it('a raised blade never scoops the run', () => {
    const s = new SnowGrid(terrain), m = new Truck(s); m.place(-20, 205, Math.PI / 2); m.hand = false; m.controls.throttle = 1; go(m, 1);
    m.blade.set = -0.4; go(m, 0.2); expect(m.blade.load).toBe(0); expect(m.blade.stowed).toBe(true);
  });
});
