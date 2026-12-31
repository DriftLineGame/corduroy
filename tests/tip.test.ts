import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { FineSnow } from '../src/world/finesnow';
import { makeMachine, type Machine } from '../src/sim/machines';
import { LOT } from '../src/world/layout';

const H = 1 / 120, n = new Vector3(), p = new Vector3(), log: any = { add() {} };
/** Degrees between a machine's own up and the slope it stands on. */
const lean = (m: Machine) => { m.body.axes(); m.surface.normal(m.body.p.x, m.body.p.z, n); return Math.acos(Math.min(1, m.body.up.dot(n))) * 57.3; };
/** How far the roof and upper corners are under the snow, metres. */
const sunk = (m: Machine) => {
  let d = 0; const g = m.size, k = m.kind;
  const top = k === 'truck' ? [[0.7, 1.75, -0.2], [0.9, 0.95, 1.9], [0.9, 0.95, -2.4]] : k === 'sled' ? [[0.3, 0.75, 0.9], [0.25, 0.7, -0.9]] : [[0.9, 2.4, 1], [1.3, 1.25, -1.9], [1.3, 1.1, 1.8]];
  for (const [x, y, z] of top) for (const s of [1, -1]) { m.body.at(x * g * s, y * g, z * g, p); d = Math.max(d, m.surface.height(p.x, p.z) - p.y); }
  return d;
};
/** Plow banks across the lot: ridges a metre high with steep sides, packed hard. */
const banks = (s: SnowGrid) => {
  for (let j = FineSnow.cell(LOT.z - 24); j <= FineSnow.cell(LOT.z + 24); j++) for (let i = FineSnow.cell(LOT.x - 36); i <= FineSnow.cell(LOT.x + 36); i++) {
    const x = FineSnow.pos(i), z = FineSnow.pos(j), a = Math.abs(((x + z * 0.4) % 11 + 11) % 11 - 5.5);
    if (a < 1.6) s.fine.set(i, j, (1.6 - a) * 0.62, -0.3);
  }
};

describe('staying upright', () => {
  for (const model of ['truck', 'truck2', 'cat', 'sled']) {
    it(`${model} drives flat out over plow banks without tipping over or sinking in`, () => {
      const s = new SnowGrid(terrain); banks(s);
      let worst = 0, long = 0, deep = 0;
      for (const [k, heading] of [0.4, 1.2, 2.0, 2.9, 4.1, 5.3].entries()) {
        const m = makeMachine(s, model, model); m.place(LOT.x, LOT.z, heading); m.hand = false; m.controls.throttle = 1;
        let over = 0;
        for (let i = 0; i < 7 / H; i++) {
          m.controls.steer = Math.sin(i * H * 1.3 + k) > 0 ? 1 : -1;
          if (Math.hypot(m.body.p.x - LOT.x, m.body.p.z - LOT.z) > 21) { m.place(LOT.x, LOT.z, heading + i); m.hand = false; }
          m.step(H); m.work(log, -3);
          const a = lean(m); worst = Math.max(worst, a); over = a > 35 ? over + H : 0; long = Math.max(long, over); deep = Math.max(deep, sunk(m));
        }
      }
      console.log(`${model}: worst lean ${worst.toFixed(0)} degrees, longest past 35 ${long.toFixed(1)} s, deepest corner ${(deep * 100).toFixed(0)} cm`);
      expect(worst).toBeLessThan(50); expect(long).toBeLessThan(0.6); expect(deep).toBeLessThan(0.2);
    });
    it(`${model} rolls back onto its wheels when it is put on its side or its roof`, () => {
      const s = new SnowGrid(terrain);
      for (const a of [1.5, -1.5, 3.0]) {
        const m = makeMachine(s, model, model); m.place(LOT.x - 20, 210, 1);
        m.body.q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)); m.body.p.y += 0.9 * m.size;
        let deep = 0;
        for (let i = 0; i < 4 / H; i++) { m.step(H); deep = Math.max(deep, sunk(m)); }
        expect(lean(m)).toBeLessThan(8); expect(deep).toBeLessThan(0.35);
      }
    });
  }
});
