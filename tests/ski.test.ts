import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Skier, Walker, type GearKind } from '../src/sim/skier';
import { CELL, HALF, N, PATHS } from '../src/world/layout';
import { angDiff, clamp } from '../src/world/noise';

const H = 1 / 120, log = { add() {} };
type Kind = 'groomed' | 'packed' | 'powder' | 'ice';
const SNOW: Record<Kind, number[]> = { groomed: [0.35, 430, 255, 0], packed: [0.35, 420, 0, 0], powder: [0.6, 110, 0, 0], ice: [0.3, 520, 0, 255] };

/** An endless even slope that falls toward +z, about 11 degrees, covered in one kind of snow. */
function slope(kind: Kind, fall = 0.2): SnowGrid {
  const s = new SnowGrid(terrain), t = Object.create(terrain), h = new Float32Array(N * N), q = SNOW[kind];
  Object.defineProperty(t, 'h', { value: h });
  (s as any).terrain = t;
  for (let k = 0; k < N * N; k++) {
    h[k] = 500 - (((k / N) | 0) * CELL - HALF) * fall;
    s.depth[k] = q[0]; s.density[k] = q[1]; s.quality[k] = q[2]; s.ice[k] = q[3]; s.bumps[k] = 0;
    s.surface[k] = h[k] + q[0];
  }
  return s;
}
const run = (m: Skier, secs: number, temp = -8, each?: (t: number) => void) => { for (let i = 0; i < secs / H; i++) { m.step(H, temp); m.work(log); each?.(i * H); } };
const start = (s: SnowGrid, kind: GearKind, v: number) => { const m = new Skier(s, kind); m.place(0, -500, 0); m.v.set(0, -v * 0.2, v).setLength(v); return m; };
const slopes = { groomed: slope('groomed'), packed: slope('packed'), powder: slope('powder'), ice: slope('ice') };
/** Seconds to turn from straight down to nearly across the hill. */
const turnTime = (snow: Kind, kind: GearKind, v = 12) => { const m = start(slopes[snow], kind, v); m.controls.steer = 1; let t = 0; run(m, 7, -8, (now) => { if (!t && Math.abs(Math.atan2(m.v.x, m.v.z)) > 1.3) t = now; }); return t || 99; };
const topSpeed = (snow: Kind, kind: GearKind, temp = -8) => { const m = start(slopes[snow], kind, 8); run(m, 22, temp); return m.speed * 3.6; };

describe('snow underfoot', () => {
  it('names what it finds', () => {
    for (const [k, name] of [['groomed', 'Corduroy'], ['packed', 'Packed snow'], ['powder', 'Powder'], ['ice', 'Ice']] as const) { const m = start(slopes[k], 'ski', 1); run(m, 0.1); expect(m.feel.name).toBe(name); }
    const m = start(slopes.packed, 'ski', 1); run(m, 0.1, 5); expect(m.feel.name).toBe('Slush');
  });
  it('makes corduroy, powder and ice turn very differently', () => {
    for (const kind of ['ski', 'board'] as const) {
      const cord = turnTime('groomed', kind), pack = turnTime('packed', kind), pow = turnTime('powder', kind), ice = turnTime('ice', kind);
      console.log(`${kind}: seconds to turn across, corduroy ${cord.toFixed(2)}, packed ${pack.toFixed(2)}, powder ${pow.toFixed(2)}, ice ${ice.toFixed(2)}`);
      expect(cord).toBeLessThan(2); expect(pack).toBeGreaterThan(cord * 1.15); expect(pow).toBeGreaterThan(cord * 1.3); expect(ice).toBeGreaterThan(cord * 2);
    }
  });
  it('floats and slows in powder, drags in slush, and suits a board to powder and skis to speed', () => {
    const t = { cord: topSpeed('groomed', 'ski'), pow: topSpeed('powder', 'ski'), slush: topSpeed('groomed', 'ski', 5), ice: topSpeed('ice', 'ski'), boardCord: topSpeed('groomed', 'board'), boardPow: topSpeed('powder', 'board') };
    console.log('top speeds km/h', Object.entries(t).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
    expect(t.pow).toBeLessThan(t.cord * 0.75); expect(t.slush).toBeLessThan(t.cord * 0.8); expect(t.ice).toBeGreaterThanOrEqual(t.cord);
    expect(t.boardPow).toBeGreaterThan(t.pow * 1.2); expect(t.cord).toBeGreaterThan(t.boardCord);
  });
});

describe('carving', () => {
  it('holds a clean line on corduroy and slides on ice', () => {
    const slide = (snow: Kind) => { const m = start(slopes[snow], 'ski', 9); m.controls.steer = 0.7; let most = 0; run(m, 2, -8, () => { most = Math.max(most, m.skid); }); return most; };
    const c = slide('groomed'), i = slide('ice');
    console.log(`sideways slide: corduroy ${c.toFixed(2)} m/s, ice ${i.toFixed(2)} m/s`);
    expect(c).toBeLessThan(0.6); expect(i).toBeGreaterThan(1.5);
  });
  it('leans into the turn, and left is left', () => {
    const m = start(slopes.groomed, 'ski', 11);
    m.controls.steer = 1; run(m, 0.8);
    // facing +z, right is toward -x
    expect(m.lean).toBeGreaterThan(0.4); expect(m.p.x).toBeLessThan(-0.5);
    m.controls.steer = -1; run(m, 1.4);
    expect(m.lean).toBeLessThan(-0.4);
  });
  it('stops with a hockey stop and the brake, and stands still on a slope', () => {
    for (const k of ['groomed', 'packed', 'powder'] as const) {
      const m = start(slopes[k], 'ski', 12); m.controls.stop = true; run(m, 3); expect(m.speed).toBeLessThan(0.5);
      const b = start(slopes[k], 'board', 12); b.controls.brake = 1; run(b, 4.5); expect(b.speed).toBeLessThan(0.5);
      const still = start(slopes[k], 'ski', 0); still.place(0, -300, Math.PI / 2); run(still, 4); expect(Math.hypot(still.p.x, still.p.z + 300)).toBeLessThan(0.5);
    }
  });
  it('tucks to go faster and skates along the flat', () => {
    const m = start(slopes.groomed, 'ski', 15); run(m, 15); const up = m.speed; m.controls.tuck = 1; run(m, 15); expect(m.speed).toBeGreaterThan(up * 1.2);
    const s = new SnowGrid(terrain), w = new Skier(s, 'ski'); w.place(20, 212, 0); w.controls.push = -1; run(w, 4); expect(w.speed).toBeGreaterThan(2);
    // wet snow drags, but a start still gets going
    const wet = new Skier(s, 'ski'); wet.place(20, 212, 0); wet.controls.push = -1; run(wet, 3, 5); expect(wet.speed).toBeGreaterThan(1.6);
  });
  it('can follow the green run from top to bottom without falling', () => {
    const s = new SnowGrid(terrain), p = PATHS.green;
    for (const kind of ['ski', 'board'] as const) {
      const m = new Skier(s, kind); let i = 3, t = 0, crashes = 0;
      m.place(p.x[3], p.z[3], Math.atan2(p.x[6] - p.x[3], p.z[6] - p.z[3]));
      for (; t < 150 && i < p.n - 8; t += H) {
        while (i < p.n - 8 && Math.hypot(p.x[i] - m.p.x, p.z[i] - m.p.z) < 14) i++;
        m.controls.steer = clamp(-angDiff(Math.atan2(p.x[i] - m.p.x, p.z[i] - m.p.z), m.heading) * 2, -1, 1);
        m.controls.push = m.speed < 3 ? -1 : 0;
        m.step(H, -8);
        for (const e of m.events) if (e.type === 'crash') crashes++;
        m.events.length = 0;
      }
      console.log(`green run by ${kind}: ${t.toFixed(0)} s`);
      expect(i).toBeGreaterThanOrEqual(p.n - 8); expect(crashes).toBe(0);
    }
  });
});

describe('jumps and crashes', () => {
  const ollie = (kind: GearKind) => { const m = start(slopes.groomed, kind, 11); run(m, 0.2); m.controls.jump = true; run(m, 0.6); m.controls.jump = false; run(m, 2 * H); return m; };
  const land = (m: Skier) => { for (let i = 0; i < 400 && m.air; i++) m.step(H, -8); };
  it('ollies, higher on a board', () => {
    const top = (k: GearKind) => { const m = ollie(k); let hi = 0; expect(m.air).toBe(true); for (let i = 0; i < 400 && m.air; i++) { m.step(H, -8); hi = Math.max(hi, m.p.y - m['snow'].height(m.p.x, m.p.z)); } return hi; };
    const s = top('ski'), b = top('board');
    expect(s).toBeGreaterThan(0.4); expect(b).toBeGreaterThan(s); expect(b).toBeLessThan(1.5);
  });
  it('scores a clean spin with a grab and lands backwards', () => {
    const m = ollie('board'); m.controls.steer = 1; m.controls.grab = true; run(m, 0.42); m.controls.steer = 0; land(m);
    const e = m.events.find((x) => x.type === 'trick')!;
    expect(e.trick!.name).toContain('180'); expect(e.trick!.name).toContain('grab'); expect(e.trick!.clean).toBe(true); expect(m.switched).toBe(true); expect(m.down).toBe(-1);
  });
  it('flips off a big drop, and falls if it comes round only half way', () => {
    const drop = (secs: number, high: number) => { const m = start(slopes.groomed, 'ski', 12); m.p.y += high; m.air = true; m.controls.push = 1; run(m, secs); m.controls.push = 0; land(m); return m; };
    const good = drop(0.95, 5), bad = drop(0.6, 1.6);
    expect(good.events.some((e) => e.trick?.name.includes('Backflip'))).toBe(true);
    expect(bad.events.some((e) => e.type === 'crash')).toBe(true);
  });
  it('gets back up about three seconds after a crash', () => {
    const m = start(slopes.packed, 'ski', 14); m.crash(1); let up = 0;
    run(m, 4, -8, (t) => { if (!up && m.down < 0) up = t; });
    expect(up).toBeGreaterThan(2.4); expect(up).toBeLessThan(3.3); expect(m.speed).toBeLessThan(0.6);
  });
  it('rolls when it was going fast, and only tips over when it was slow, with the head always uphill', () => {
    for (const [speed, rolls] of [[3, 0], [10, 1], [18, 2]]) {
      const m = start(slopes.packed, 'ski', speed); let most = 0; m.crash(0.7);
      run(m, 4, -8, () => { most = Math.max(most, m.tumble); });
      expect(Math.round(most / (Math.PI * 2))).toBe(rolls); expect(m.down).toBe(-1);
      // facing across the slope, the side they lay on is the one the hill rises towards
      const left = [Math.cos(m.heading), -Math.sin(m.heading)], up = -(m.n.x * left[0] + m.n.z * left[1]);
      expect(Math.sign(up)).toBe(-m.lies); expect(Math.abs(up)).toBeGreaterThan(0.05);
    }
  });
  it('hits trees and walls instead of passing through', () => {
    const tree = [{ x: 0, z: -480, r: 0.4 } as any], m = start(slopes.packed, 'ski', 13); let near = 9;
    for (let i = 0; i < 360; i++) { m.step(H, -8); m.collide(tree, []); near = Math.min(near, Math.hypot(m.p.x, m.p.z + 480)); }
    expect(near).toBeGreaterThan(0.6); expect(m.events.some((e) => e.type === 'crash')).toBe(true);
    const wall = [{ x: 0, z: -470, w: 20, d: 1, rot: 0 } as any], n = start(slopes.packed, 'board', 20);
    for (let i = 0; i < 360; i++) { n.step(H, -8); n.collide([], wall); expect(n.p.z).toBeLessThan(-470); }
  });
});

describe('marks and walking', () => {
  it('leaves a trench in powder and barely touches corduroy', () => {
    const dig = (k: Kind) => { const s = slope(k), m = start(s, 'ski', 6); const y = s.height(0, -480); run(m, 6); return y - Math.min(...[-0.25, 0, 0.25].map((d) => s.height(d, -480))); };
    const pow = dig('powder'), cord = dig('groomed');
    console.log(`ski track depth: powder ${(pow * 100).toFixed(1)} cm, corduroy ${(cord * 100).toFixed(2)} cm`);
    expect(pow).toBeGreaterThan(0.02); expect(cord).toBeLessThan(0.004);
  });
  it('walks, runs, wades and is stopped by walls', () => {
    const s = slopes.packed, w = new Walker(s), go = (secs: number) => { let steps = 0; for (let i = 0; i < secs / H; i++) { w.step(H, -8); if (w.footfall) steps++; } return steps; };
    w.place(0, 0, 0); w.controls.x = 1; const steps = go(4), walk = w.speed; w.controls.run = 1; go(3);
    expect(walk).toBeGreaterThan(1.3); expect(steps).toBeGreaterThan(5); expect(w.speed).toBeGreaterThan(walk * 2); expect(w.p.y).toBeCloseTo(s.height(w.p.x, w.p.z), 1);
    const deep = new Walker(slopes.powder); deep.place(0, 0, 0); deep.controls.x = 1; for (let i = 0; i < 360; i++) deep.step(H, -8);
    expect(deep.speed).toBeLessThan(walk * 0.75); expect(deep.sunk).toBeGreaterThan(0.15);
    const wall = [{ x: 60, z: 0, w: 1, d: 30, rot: 0 } as any]; for (let i = 0; i < 1200; i++) { w.step(H, -8); w.collide([], wall); }
    expect(w.p.x).toBeLessThan(59.5);
  });
});

describe('forgiving air', () => {
  it('turns a short push of the stick into a clean half spin on any slope', () => {
    for (const snow of [slopes.packed, slope('packed', 0.05)]) for (const kind of ['ski', 'board'] as const) for (const hold of [0.1, 0.3, 0.4, 0.5]) {
      const m = start(snow, kind, 11); run(m, 0.2); m.controls.jump = true; run(m, 0.6); m.controls.jump = false; m.controls.steer = 1; m.events.length = 0;
      run(m, 2.5, -8, (t) => { if (t > hold) m.controls.steer = 0; });
      expect(m.events.some((e) => e.type === 'crash')).toBe(false);
      const trick = m.events.find((e) => e.type === 'trick')?.trick; expect(trick?.name).toBe(hold < 0.2 ? undefined : '180'); if (trick) expect(trick.clean).toBe(true);
    }
  });
  it('remembers a stop asked for in the air', () => {
    const m = start(slopes.packed, 'ski', 11); m.controls.jump = true; run(m, 0.5); m.controls.jump = false; run(m, 0.3); expect(m.air).toBe(true); m.controls.stop = true; run(m, 3.2); expect(m.speed).toBeLessThan(1);
  });
});
