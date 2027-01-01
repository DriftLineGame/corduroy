import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/terrain';
import { RunScorer, SnowGrid } from '../src/world/snow';
import { CELL, HALF, N, PATHS, RUNS, nearest } from '../src/world/layout';
import { nextLane } from '../src/game/rounds';
import { Tips, type Scene } from '../src/game/tips';

const snow = new SnowGrid(new Terrain()); snow.reset();
const scorer = new RunScorer(snow), run = RUNS.find((r) => r.id === 'green')!, half = 4, P = PATHS.green;
const groom = (off: number) => { for (const k of scorer.list('green')) { const q = nearest(P, (k % N) * CELL - HALF, Math.floor(k / N) * CELL - HALF); if (Math.abs(q.d * q.side - off) <= half) snow.quality[k] = 230; } };

describe('next stripe', () => {
  it('covers the whole run in a few stripes, never the same one twice, and then says it is done', () => {
    const at = { x: P.x[2], z: P.z[2] }, offs: number[] = [];
    for (let i = 0; i < 9; i++) {
      const L = nextLane(snow, scorer, 'green', run.width, half, at); if (!L) break;
      // it starts on the run, on open snow, pointing along it
      const q = nearest(P, L.x, L.z); expect(q.d).toBeLessThan(run.width / 2); expect(L.down).toBe(true);
      offs.push(L.off); groom(L.off);
    }
    console.log(offs.map((o) => o.toFixed(1)).join(' ')); expect(scorer.score('green').percent).toBeGreaterThan(95); expect(offs.length).toBeLessThanOrEqual(5);
    expect(nextLane(snow, scorer, 'green', run.width, half, at)).toBeNull();
  });
  it('starts at the end you are at', () => {
    snow.quality.fill(0);
    const low = { x: P.x[P.n - 20], z: P.z[P.n - 20] }, L = nextLane(snow, scorer, 'green', run.width, half, low)!;
    expect(L.down).toBe(false); expect(Math.hypot(L.x - low.x, L.z - low.z)).toBeLessThan(60);
  });
});

describe('hints', () => {
  const calm: Scene = { machine: 'cat', speed: 3, throttle: 1, touched: 9, strain: 0.3, bladeDown: true, fuel: 0.8, lights: true, dark: false, lesson: false, far: 50 };
  const play = (t: Tips, s: Partial<Scene>, secs: number) => { const out: string[] = []; for (let i = 0; i < secs * 30; i++) { const q = t.update(1 / 30, { ...calm, ...s }, true); if (q) out.push(q); } return out; };
  it('says nothing while all is well', () => { expect(play(new Tips(), {}, 600)).toEqual([]); });
  it('helps when something solid is in the way, and not every second', () => {
    const t = new Tips(), out = play(t, { speed: 0, touched: 0 }, 20); expect(out[0]).toMatch(/solid.*L2/); expect(out.length).toBeLessThanOrEqual(2); expect(out[1]).toMatch(/Get unstuck/);
  });
  it('tells a new player how to drive only if they wait', () => { const t = new Tips(); expect(play(t, { lesson: true, far: 0, speed: 0, throttle: 0 }, 13)).toEqual([]); expect(play(t, { lesson: true, far: 0, speed: 0, throttle: 0 }, 60).length).toBe(1); });
  it('mentions the dark, low fuel and a heavy load', () => {
    expect(play(new Tips(), { dark: true, lights: false }, 8)[0]).toMatch(/Lights/); expect(play(new Tips(), { fuel: 0.1 }, 8)[0]).toMatch(/Fuel/); expect(play(new Tips(), { strain: 1, speed: 0.5 }, 8)[0]).toMatch(/blade/);
  });
});
