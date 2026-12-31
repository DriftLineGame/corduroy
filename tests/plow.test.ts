import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { FineSnow } from '../src/world/finesnow';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { LOT } from '../src/world/layout';

const H = 1 / 120, log: any = { add() {} }, e = new Vector3(), a = new Vector3();
/** Where each pass starts on the lot and which way it goes. Later ones cross the rows left by earlier ones. */
const PASSES = [[-26, -6, Math.PI / 2], [-26, -2, Math.PI / 2], [-14, 14, Math.PI], [-20, -12, 0.9]] as const;

describe('plowing the lot', () => {
  for (const [name, M] of [['snowcat', Snowcat], ['truck', Truck]] as const) {
    it(`${name}: the blade you see stays steady, and heaps end in slopes instead of cliffs`, () => {
      const s = new SnowGrid(terrain), m = new M(s) as Machine, b = m.blade;
      const y = (i: number, j: number) => s.height(FineSnow.pos(i), FineSnow.pos(j));
      let jump = 0, travel = 0, cliff = 0, heap = 0, frames = 0;
      for (const [x, z, heading] of PASSES) {
        b.idle(); m.place(LOT.x + x, LOT.z + z, heading); m.hand = false; b.yaw = 0;
        b.goal = b.set = b.spec.down - (m.tiller ? 0.2 : 0); m.controls.throttle = 1; m.controls.brake = 0;
        let was = NaN;
        for (let i = 0; i < 5 / H; i++) {
          m.step(H); m.work(log, -3);
          if (i < 120 || i % 2) continue;
          // height of the drawn edge over the ground beneath it, frame by frame
          b.edge(m.body, 0, 0, e);
          const up = e.y - b.set + b.shown(m.body, s) - (s.sample(s.surface, e.x, e.z) - s.sample(s.depth, e.x, e.z));
          if (was === was) { jump = Math.max(jump, Math.abs(up - was)); travel += Math.abs(up - was); frames++; }
          was = up; heap = Math.max(heap, b.heap);
          if (i % 40) continue;
          const f = m.body.forward, c = b.edge(m.body, 0, 2, a), I = FineSnow.cell(c.x), J = FineSnow.cell(c.z);
          for (let p = I - 18; p < I + 18; p++) for (let q = J - 18; q < J + 18; q++) {
            if ((FineSnow.pos(p) - e.x) * f.x + (FineSnow.pos(q) - e.z) * f.z < 0.6 || s.fine.s(p, q) <= 0) continue;
            const h = y(p, q);
            cliff = Math.max(cliff, h - y(p + 1, q), h - y(p - 1, q), h - y(p, q + 1), h - y(p, q - 1));
          }
        }
        // back off, which takes the wall away from the heap
        m.controls.throttle = 0; m.controls.brake = 1;
        for (let i = 0; i < 3 / H; i++) { m.step(H); m.work(log, -3); }
      }
      console.log(name, `worst jump ${(jump * 100).toFixed(1)} cm a frame, average ${((travel / frames) * 100).toFixed(2)}, steepest step ${cliff.toFixed(2)} m, heap ${heap.toFixed(2)} m`);
      expect(heap).toBeGreaterThan(0.4); // it is really pushing something
      expect(jump).toBeLessThan(0.02);
      expect(travel / frames).toBeLessThan(0.003);
      expect(cliff).toBeLessThan(0.4); // over 25 cm
    });
  }
});
