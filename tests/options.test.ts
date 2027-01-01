import { describe, expect, it } from 'vitest';
import { DEFAULTS, parseSettings } from '../src/game/settings';
import { shape } from '../src/input/input';
import { Perf } from '../src/game/perf';

describe('options', () => {
  it('old settings keep their values and get the new ones at their usual setting', () => {
    const s = parseSettings('{"look":1.4,"invertY":true,"preset":"high","dead":"lots","limit":30,"hints":"few","wide":null}');
    expect(s).toEqual({ ...DEFAULTS, look: 1.4, invertY: true, preset: 'high', limit: 30, hints: 'few' });
  });
  it('a stick at rest does nothing, all the way over is full, and the middle follows the setting', () => {
    const o = { x: 0, y: 0 }, at = (x: number, dead: number, soft: number) => { shape(x, 0, o, dead, soft); return o.x; };
    for (const dead of [0.02, 0.12, 0.4]) for (const soft of [0, 0.45, 0.9]) {
      expect(at(dead * 0.95, dead, soft)).toBe(0); expect(at(1, dead, soft)).toBeCloseTo(1); expect(at(-1, dead, soft)).toBeCloseTo(-1);
      let was = 0; for (let x = 0; x <= 1; x += 0.02) { const v = at(x, dead, soft); expect(v).toBeGreaterThanOrEqual(was - 1e-9); expect(v - was).toBeLessThan(0.12); was = v; }
    }
    expect(at(0.5, 0.12, 0)).toBeGreaterThan(at(0.5, 0.12, 0.45)); expect(at(0.5, 0.12, 0.45)).toBeGreaterThan(at(0.5, 0.12, 0.9));
    // as it has always felt, unless it is changed
    const a = at(0.6, 0.12, 0.45); shape(0.6, 0, o); expect(o.x).toBe(a);
  });
  it('a limit of 30 is never mistaken for a slow device', () => {
    const p = new Perf(); p.cap = 30;
    for (let i = 0; i < 1200; i++) { p.frame(33.4); p.adapt(0.0334, true); }
    expect(p.scale).toBe(1); p.cap = 0; expect(p.target).toBeCloseTo(1000 / 60);
  });
});
