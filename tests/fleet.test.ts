import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/terrain';
import { SnowGrid } from '../src/world/snow';
import { PATHS } from '../src/world/layout';
import { makeMachine, type Machine } from '../src/sim/machines';

const terrain = new Terrain(), log = { add() {} } as any;
const go = (m: Machine, secs: number, temp = -6) => { for (let i = 0; i < secs * 120; i++) { m.step(1 / 120); m.work(log, temp); } };
const start = (model: string, x: number, z: number, h: number) => { const m = makeMachine(new SnowGrid(terrain), model, model); m.place(x, z, h); m.hand = false; return m; };
/** Straight up the steepest run from its lower part. */
const climb = (model: string) => {
  const p = PATHS.black, i = Math.round(p.n * 0.62), m = start(model, p.x[i], p.z[i], Math.atan2(p.x[i - 4] - p.x[i], p.z[i - 4] - p.z[i])), y = m.body.p.y;
  m.controls.throttle = 1; go(m, 9);
  return m.body.p.y - y;
};

describe('bigger and newer machines', () => {
  it('each rests on the snow and settles', () => {
    for (const id of ['cat', 'cat2', 'cat3', 'mulcher', 'truck', 'truck2', 'sled']) {
      const m = start(id, -20, 205, Math.PI / 2); m.hand = true; go(m, 2);
      const o = m.body.at(0, 0, 0, m.body.p.clone());
      expect(Math.abs(o.y - m.surface.snow.height(o.x, o.z)), id).toBeLessThan(0.16);
      expect(m.body.up.y, id).toBeGreaterThan(0.97);
      expect(m.body.v.length(), id).toBeLessThan(0.05);
    }
  });
  it('better snowcats are faster, and the winch cat climbs best', () => {
    const top = (id: string) => { const m = start(id, -60, 205, Math.PI / 2); m.controls.throttle = 1; go(m, 6); return m.speed; };
    const a = top('cat'), b = top('cat2'), c = top('cat3');
    console.log('>> top', a.toFixed(2), b.toFixed(2), c.toFixed(2));
    expect(b).toBeGreaterThan(a * 1.08); expect(c).toBeGreaterThan(b * 1.06);
    const up = [climb('cat'), climb('cat2'), climb('cat3'), climb('mulcher'), climb('sled')];
    console.log('>> climbed', up.map((v) => v.toFixed(1)).join(' '));
    expect(up[2]).toBeGreaterThan(up[0] * 1.25); expect(up[3]).toBeGreaterThan(4); expect(up[4]).toBeGreaterThan(8);
  });
  it('grooms wider with each size', () => {
    const wide = (id: string) => {
      const p = PATHS.green, i = Math.round(p.n * 0.4), h = Math.atan2(p.x[i + 2] - p.x[i], p.z[i + 2] - p.z[i]), m = start(id, p.x[i], p.z[i], h), s = m.surface.snow;
      m.tiller!.on = true; m.controls.throttle = 0.7; go(m, 8);
      // measured across the line it drove, half way along
      const mx = (p.x[i] + m.body.p.x) / 2, mz = (p.z[i] + m.body.p.z) / 2; let n = 0;
      for (let d = -9; d <= 9; d += 0.5) if (s.quality[s.index(mx + Math.cos(h) * d, mz - Math.sin(h) * d)] > 60) n++;
      return n / 2;
    };
    const w = [wide('cat'), wide('cat2'), wide('cat3')];
    console.log('>> widths', w.join(' '));
    expect(w[1]).toBeGreaterThan(w[0] + 0.9); expect(w[2]).toBeGreaterThan(w[1] + 0.9);
  });
  it('the snowmobile is quick, steers and stays upright', () => {
    const m = start('sled', -90, 200, Math.PI / 2); m.controls.throttle = 1; go(m, 5);
    const v = m.speed, h = m.body.heading; m.controls.steer = 0.8; m.controls.throttle = 0.1; m.controls.brake = 0.4; go(m, 1.2); m.controls.brake = 0; m.controls.throttle = 0.35; let low = 1;
    for (let i = 0; i < 20; i++) { go(m, 0.1); low = Math.min(low, m.body.up.y); }
    console.log('>> sled', v.toFixed(1), (m.body.heading - h).toFixed(2), low.toFixed(2));
    expect(v).toBeGreaterThan(12); expect(low).toBeGreaterThan(0.75); expect(m.body.heading - h).toBeLessThan(-0.9);
  });
  it('a broken machine only crawls', () => {
    const m = start('truck', -60, 205, Math.PI / 2); m.limp = true; m.controls.throttle = 1; go(m, 6);
    expect(m.speed).toBeGreaterThan(0.5); expect(m.speed).toBeLessThan(9);
  });
});
