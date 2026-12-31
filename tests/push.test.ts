import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { LOT } from '../src/world/layout';

const H = 1 / 120, log: any = { add() {} }, v = new Vector3();
/** Snow of one depth and density everywhere, so only the blade makes a difference. */
const even = (depth: number, density: number) => {
  const s = new SnowGrid(terrain);
  s.depth.fill(depth); s.density.fill(density);
  for (let k = 0; k < s.surface.length; k++) s.surface[k] = terrain.h[k] + depth;
  return s;
};
const START: [number, number, number] = [LOT.x - 26, LOT.z, Math.PI / 2];
const push = (m: Machine, secs: number, temp: number, each?: (t: number) => void) => {
  for (let i = 0; i < secs / H; i++) { m.step(H); m.work(log, temp); if (each && i % 12 === 0) each(i * H); }
};
const setup = (M: typeof Snowcat | typeof Truck, s: SnowGrid, below = 0.1, yaw = 0) => {
  const m = new M(s) as Machine;
  m.place(...START); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down - below; m.blade.yaw = yaw; m.controls.throttle = 1;
  return m;
};
/** Snow depth beside or ahead of the blade: u across (1 is the left end), ahead in metres. */
const at = (s: SnowGrid, m: Machine, u: number, ahead: number) => { m.blade.edge(m.body, u, ahead, v); return s.depthAt(v.x, v.z); };

describe('pushing snow', () => {
  for (const [name, M] of [['snowcat', Snowcat], ['truck', Truck]] as const) {
    it(`${name}: snow heaps up at the blade as soon as it touches, and rolls along with it`, () => {
      const s = even(0.4, 260), m = setup(M, s), x0 = m.body.p.x;
      let first = -1, held = 0, seen = 0;
      push(m, 6, -6, (t) => {
        const heap = Math.max(at(s, m, 0, 0.25), at(s, m, 0, 0.5)) - 0.4, gone = m.body.p.x - x0;
        if (first < 0 && heap > 0.08) first = gone;
        // the snow well ahead has not moved yet, so nothing happens before the blade arrives
        expect(Math.abs(at(s, m, 0, 5) - 0.4)).toBeLessThan(0.02);
        if (t > 3) { seen++; if (heap > 0.1) held++; }
      });
      console.log(name, 'heap after', first.toFixed(2), 'm, riding in front', held, 'of', seen, 'height', m.blade.heap.toFixed(2));
      expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(1.6);
      expect(held / seen).toBeGreaterThan(0.9);
      expect(at(s, m, 0, -0.9)).toBeLessThan(0.33); // and lower behind it
    });

    it(`${name}: snow spills off the ends in rows, more to the side the blade is turned`, () => {
      const row = (yaw: number, side: number) => {
        const s = even(0.4, 260), m = setup(M, s, 0.1, yaw);
        push(m, 7, -6);
        let best = 0;
        for (let d = 0.1; d < 1.6; d += 0.15) best = Math.max(best, at(s, m, side * (1 + d / m.blade.spec.half), -1.2));
        return best - 0.4;
      };
      const l = row(0, 1), r = row(0, -1), tl = row(0.4, 1), tr = row(0.4, -1);
      console.log(name, 'rows: straight', l.toFixed(2), r.toFixed(2), 'turned left', tl.toFixed(2), tr.toFixed(2));
      expect(l).toBeGreaterThan(0.06); expect(r).toBeGreaterThan(0.06);
      expect(tl).toBeGreaterThan(0.1); expect(tl).toBeGreaterThan(Math.max(0.03, tr) * 1.5);
    });
  }

  it('the machine slows as the load grows', () => {
    const run = (M: typeof Snowcat | typeof Truck, below: number) => { const s = M === Truck ? even(0.35, 270) : even(0.5, 300), m = setup(M, s, below); let v = 0, n = 0; push(m, 9, -6, (t) => { if (t > 4) { v += m.speed; n++; } }); return { v: v / n, load: m.blade.load, drag: m.blade.drag }; };
    for (const M of [Snowcat, Truck]) {
      const up = run(M, -0.6), down = run(M, 0.16);
      console.log(M.name, 'free', (up.v * 3.6).toFixed(0), 'km/h, pushing', (down.v * 3.6).toFixed(0), 'km/h with', down.load.toFixed(0), 'kg');
      expect(up.load).toBeLessThan(down.load * 0.1);
      expect(down.v).toBeLessThan(up.v * 0.85);
      expect(down.v).toBeGreaterThan(1.2); // but it never just stops
    }
    const s = even(0.5, 300), m = setup(Snowcat, s, 0.16), drags: number[] = [];
    push(m, 5, -6, () => drags.push(m.blade.drag));
    expect(drags[drags.length - 1]).toBeGreaterThan(drags[8] * 1.5);
  });

  it('wet, dry and packed snow behave differently', () => {
    const run = (temp: number, density: number) => {
      const s = even(0.45, density), m = setup(Snowcat, s, 0.14);
      push(m, 2.5, temp);
      const early = m.blade.load;
      let v = 0, heap = 0, n = 0;
      push(m, 5.5, temp, (t) => { if (t > 2) { v += m.speed * 3.6; heap += m.blade.heap; n++; } });
      return { early, heap: heap / n, v: v / n };
    };
    const wet = run(1, 300), dry = run(-16, 300), packed = run(-6, 540), plain = run(-6, 300);
    console.log('wet', wet, 'dry', dry, 'packed', packed, 'plain', plain);
    expect(wet.heap).toBeGreaterThan(dry.heap * 1.2); // sticks and stands up
    expect(wet.v).toBeLessThan(dry.v - 1.5); // and is heavy
    expect(packed.early).toBeLessThan(plain.early * 0.75); // only shaved
  });

  it('the plow keeps its snow together in front, and leaves a thin skin and not bare ground', () => {
    const s = even(0.25, 220), m = setup(Truck, s, 0), x0 = m.body.p.x, pass = (metres: number) => { const x = m.body.p.x; for (let i = 0; i < 12 / H && m.body.p.x - x < metres; i++) { m.step(H); m.work(log, -5); } };
    const strip = () => { let d = 0, n = 0, bare = 0; for (let x = x0 + 10; x < x0 + 34; x += 0.5) for (let z = -0.75; z <= 0.76; z += 0.25) { const h = s.depthAt(x, m.body.p.z + z); d += h; n++; if (h < 0.015) bare++; } return { d: d / n, bare: bare / n }; };
    pass(45);
    const swept = m.blade.spec.half * 2 * 45 * 0.25 * 220, first = strip();
    console.log(`plow carries ${m.blade.load.toFixed(0)} kg, ${((100 * m.blade.load) / swept).toFixed(0)}% of what it met; leaves ${(first.d * 100).toFixed(1)} cm`);
    expect(m.blade.load / swept).toBeGreaterThan(0.18); // it was 8% before
    expect(first.d).toBeGreaterThan(0.02); expect(first.d).toBeLessThan(0.09); expect(first.bare).toBeLessThan(0.1);
    m.blade.idle(); m.place(x0, START[1], START[2]); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.controls.throttle = 1; pass(45);
    const again = strip();
    console.log(`second pass leaves ${(again.d * 100).toFixed(1)} cm`);
    expect(again.d).toBeLessThan(first.d * 0.75);
  });
});
