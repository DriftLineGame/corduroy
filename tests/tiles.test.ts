import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid, mend, packSnow, unpackSnow } from '../src/world/snow';
import { MAX_TILES } from '../src/world/finesnow';
import { Snowcat, Truck } from '../src/sim/machines';
import { StampLog } from '../src/render/stamps';
import { N } from '../src/world/layout';
import { faultText } from '../src/game/blackbox';

/** Heap a strip of snow, tile after tile, over far more ground than the close-up snow can hold. */
const work = (g: SnowGrid, tiles: number, after?: () => void) => {
  let n = 0;
  for (let j = 1504; n < tiles; j += 32) for (let i = 1024; i < 3072 && n < tiles; i += 32) {
    for (let b = 0; b < 32; b += 2) for (let a = 0; a < 32; a += 2) { g.fine.set(i + a, j + b, 0.04 + 0.03 * Math.sin(a + n), 0.03); g.fine.carry(i + a, j + b, 0.04 * 340); }
    n++; after?.();
  }
};
const worst = (g: SnowGrid, was: Float32Array) => { let w = 0; for (let k = 0; k < was.length; k++) w = Math.max(w, Math.abs(g.depth[k] - was[k])); return w; };

describe('a long day of snow work', () => {
  it('never runs out of room for close-up snow, and loses none of it', () => {
    const g = new SnowGrid(terrain), was = g.depth.slice(), m0 = g.mass(); // tonnes, both layers
    let put = 0, most = 0;
    work(g, MAX_TILES * 2.5, () => { put += (256 * 0.04 * 340 * 0.0625) / 1000; most = Math.max(most, g.fine.tiles.size); });
    expect(most).toBeLessThanOrEqual(MAX_TILES);
    expect(worst(g, was)).toBeLessThan(0.3);
    expect(g.mass() - m0).toBeCloseTo(put, 0);
  });
  it('lets go of far snow first, without redrawing what is close', () => {
    const g = new SnowGrid(terrain), F = g.fine; let all = 0, near = 0;
    F.all = false;
    work(g, MAX_TILES * 1.5, () => { const k = [...F.tiles.keys()].at(-1)!; F.eye.a = k % 288; F.eye.b = Math.floor(k / 288); if (F.all) { all++; F.all = false; } if (!F.tiles.has(k)) near++; });
    expect([all, near]).toEqual([0, 0]);
  });
  it('keeps machines driving once it is full', () => {
    const g = new SnowGrid(terrain); work(g, MAX_TILES);
    const log = new StampLog();
    for (const m of [new Snowcat(g), new Truck(g)]) {
      m.place(66, 262, Math.PI / 2); m.settle(); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; if (m.tiller) m.tiller.on = true;
      const x = m.body.p.x;
      for (let i = 0; i < 120 * 12; i++) { m.controls.throttle = 1; m.step(1 / 120); m.work(log, -5); }
      expect(Math.abs(m.body.p.x - x)).toBeGreaterThan(20);
      expect(g.fine.tiles.size).toBeLessThanOrEqual(MAX_TILES);
    }
  });
});

describe('saves from before the fix', () => {
  it('lose the false tower of snow, and keep real piles', () => {
    const g = new SnowGrid(terrain), k = 500 * N + 600, pile = 700 * N + 620;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const q = pile + b * N + a; g.depth[q] = Math.max(0.5, 7 - 2 * Math.hypot(a, b)); g.density[q] = 400; }
    const real = g.depth[pile], by = g.depth[k + 1];
    g.depth[k] = 1403; g.density[k] = 60;
    const b = packSnow(g), h = new SnowGrid(terrain); unpackSnow(h, b);
    expect(h.depth[k]).toBeLessThan(by + 0.5); expect(h.surface[k]).toBeCloseTo(terrain.h[k] + h.depth[k], 2);
    expect(h.depth[pile]).toBeCloseTo(real, 1);
    expect(mend(h)).toBe(0);
  });
});

it('says where a fault happened, in any browser', () => {
  expect(faultText({ message: 'Too deep.', stack: 'fold@https://x/a.js:1:2\nmake@https://x/a.js:1:9\nfold@https://x/a.js:1:2' })).toBe('Too deep, in fold < make');
  expect(faultText({ message: 'Too deep', stack: 'RangeError: Too deep\n    at FineSnow.fold (https://x/a.js:1:2)\n    at async run (https://x/a.js:1:9)' })).toBe('Too deep, in fold < run');
  expect(faultText('odd')).toBe('odd');
});
