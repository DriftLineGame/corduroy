import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid, RunScorer } from '../src/world/snow';
import { Snowcat, Truck, lotCleared, type Machine } from '../src/sim/machines';
import { follow } from '../src/sim/autopilot';
import { LOT, PARKING, PATHS } from '../src/world/layout';

const marks = { n: 0, add() { this.n++; } };
const DT = 1 / 120;
const run = (m: Machine, secs: number, each?: (t: number) => void | boolean) => {
  for (let i = 0; i < secs / DT; i++) {
    if (each && i % 6 === 0 && each(i * DT) === false) return i * DT;
    m.step(DT);
    if (i % 3 === 0) m.work(marks, -5);
  }
  return secs;
};
const onRun = (id: 'green' | 'blue' | 'black', s: number, up = false) => {
  const p = PATHS[id], i = Math.floor((s / p.len) * (p.n - 1));
  return [p.x[i], p.z[i], Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) + (up ? Math.PI : 0)] as const;
};

describe('machines', () => {
  it('stand still with the brake on, even on the black run', () => {
    for (const M of [Snowcat, Truck]) {
      const m = new M(new SnowGrid(terrain));
      m.place(...onRun(M === Snowcat ? 'black' : 'green', 200));
      run(m, 2);
      const a = m.body.p.clone();
      run(m, 5);
      expect(a.distanceTo(m.body.p)).toBeLessThan(0.05);
      expect(m.body.up.y).toBeGreaterThan(0.85);
    }
  });

  it('snowcat reaches about 20 km/h, steers right on right stick, and backs up', () => {
    const m = new Snowcat(new SnowGrid(terrain));
    m.place(...PARKING.cat);
    m.hand = false;
    m.controls.throttle = 1;
    run(m, 5);
    expect(m.speed * 3.6).toBeGreaterThan(17);
    expect(m.speed * 3.6).toBeLessThan(21);
    const h = m.body.heading;
    m.controls.steer = 1;
    run(m, 1.5);
    // heading grows toward +x (left when facing +z), so a right turn makes it smaller
    let d = m.body.heading - h; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    expect(d).toBeLessThan(-0.3);
    m.controls.steer = 0; m.controls.throttle = 0; m.controls.brake = 1;
    run(m, 4);
    expect(m.speed).toBeLessThan(-2);
  });

  it('snowcat climbs green and blue, and struggles on black', () => {
    const v: Record<string, number> = {};
    for (const id of ['green', 'blue', 'black'] as const) {
      const m = new Snowcat(new SnowGrid(terrain));
      m.place(...onRun(id, PATHS[id].len * 0.6, true));
      run(m, 1);
      m.controls.throttle = 1;
      let sum = 0, n = 0;
      run(m, 10, (t) => { follow(m, PATHS[id], 0, 1, -1); if (t > 5) { sum += m.speed; n++; } });
      v[id] = (sum / n) * 3.6;
    }
    console.log('climb km/h', v);
    expect(v.green).toBeGreaterThan(12);
    expect(v.blue).toBeGreaterThan(7);
    expect(v.black).toBeLessThan(v.blue * 0.8);
  });

  it('truck drives, turns right and stops', () => {
    const m = new Truck(new SnowGrid(terrain));
    m.place(66, 252, Math.PI / 2);
    m.hand = false;
    m.controls.throttle = 1;
    run(m, 3);
    expect(m.speed).toBeGreaterThan(4);
    m.controls.throttle = 0.3; m.controls.steer = 1;
    const h = m.body.heading;
    run(m, 1);
    expect(m.body.heading).toBeLessThan(h - 0.15);
    m.controls.steer = 0; m.controls.throttle = 0; m.controls.brake = 1;
    const t = run(m, 6, () => m.speed > 0.3);
    expect(t).toBeLessThan(5);
  });
});

describe('snow work', () => {
  it('blade and plow move snow without making or losing any', () => {
    for (const M of [Snowcat, Truck]) {
      const snow = new SnowGrid(terrain);
      const m = new M(snow);
      m.place(LOT.x - 26, LOT.z, Math.PI / 2);
      run(m, 1);
      const before = snow.mass();
      m.hand = false;
      m.blade.goal = m.blade.set = -0.02;
      m.blade.yaw = 0.3;
      m.controls.throttle = 0.6;
      run(m, 9);
      expect(m.blade.load).toBeGreaterThan(5);
      const after = snow.mass() + m.blade.load / 1000;
      expect(Math.abs(after - before)).toBeLessThan(0.05);
    }
  });

  it('plowing back and forth clears the lot', () => {
    const snow = new SnowGrid(terrain), m = new Truck(snow);
    expect(lotCleared(snow)).toBeLessThan(2);
    let secs = 0;
    for (let i = 0; i < 6; i++) {
      m.place(LOT.x - LOT.w / 2 - 4, LOT.z - LOT.d / 2 + 2 + i * 1.8, Math.PI / 2);
      m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.blade.yaw = -0.35;
      m.controls.throttle = 0.7;
      secs += run(m, 30, () => m.body.p.x < LOT.x + LOT.w / 2 + 2);
    }
    const c = lotCleared(snow);
    console.log('lot cleared', c.toFixed(1), '% in', secs.toFixed(0), 's');
    expect(c).toBeGreaterThan(17);
  });

  it('three passes groom the green run in about eight minutes for a good grade', () => {
    const snow = new SnowGrid(terrain), m = new Snowcat(snow), p = PATHS.green;
    const score = new RunScorer(snow);
    let secs = 0, chimes = 0;
    for (const off of [-8, 0, 8]) {
      const [x, z, h] = onRun('green', 4);
      m.place(x - Math.cos(h) * off, z + Math.sin(h) * off, h);
      m.hand = false; m.tiller!.on = true; m.blade.goal = m.blade.set = m.blade.spec.down;
      secs += run(m, 400, () => { if (m.tiller!.chime) chimes++; return follow(m, p, off, 1) < p.len - 5; });
    }
    const s = score.score('green');
    console.log('green', (secs / 60).toFixed(1), 'min', s, 'chimes', chimes);
    expect(secs / 60).toBeGreaterThan(6.5);
    expect(secs / 60).toBeLessThan(10);
    expect(s.percent).toBeGreaterThan(85);
    expect(['A', 'S']).toContain(s.grade);
  }, 60000);
});
