import { expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid, RunScorer } from '../src/world/snow';
import { Snowcat, type Machine } from '../src/sim/machines';
import { follow } from '../src/sim/autopilot';
import { PATHS } from '../src/world/layout';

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
  expect(s.percent).toBeGreaterThan(95); // grooming must stay as satisfying as it was: an S in three passes
  expect(s.grade).toBe('S');
}, 60000);
