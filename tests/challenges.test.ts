import { beforeEach, describe, expect, it } from 'vitest';
import { terrain } from './world';
import { RunScorer, SnowGrid } from '../src/world/snow';
import { Sled, Snowcat, Truck, type Machine } from '../src/sim/machines';
import { Skier } from '../src/sim/skier';
import { follow } from '../src/sim/autopilot';
import { PATHS } from '../src/world/layout';
import { BAY, CHALLENGES, bests, challengeOf, clockText, keepBest, medalFor, MISS, Trial, type ChallengeId } from '../src/game/challenges';

const H = 1 / 120, log: any = { add() {} }, turnTo = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), clamp = (v: number, n = 1) => Math.max(-n, Math.min(n, v));
const make = (id: ChallengeId) => { const s = new SnowGrid(terrain); return { s, T: new Trial(challengeOf(id)!, s) }; };
const sight = (m: Machine) => ({ x: m.body.p.x, z: m.body.p.z, speed: m.speed });
const ready = (m: Machine, T: Trial) => { m.place(T.from.x, T.from.z, T.from.yaw); m.settle(); m.hand = false; return m; };

describe('challenges', () => {
  it('gives the right medal, and its three times are in order', () => {
    for (const c of CHALLENGES) { const [g, s, b] = c.times; expect(g).toBeLessThan(s); expect(s).toBeLessThan(b); expect(medalFor(c, g)).toBe('gold'); expect(medalFor(c, g + 0.1)).toBe('silver'); expect(medalFor(c, b + 0.1)).toBe(null); }
    expect(clockText(0)).toBe('0:00.0'); expect(clockText(59.99)).toBe('0:59.9'); expect(clockText(83.4)).toBe('1:23.4');
  });
  it('waits for the player to move before the clock starts', () => {
    const { T } = make('bay');
    for (let i = 0; i < 100; i++) T.update(0.1, { x: T.from.x, z: T.from.z, speed: 0 });
    expect(T.t).toBe(0); T.update(0.1, { x: T.from.x, z: T.from.z, speed: 1 }); expect(T.t).toBeCloseTo(0.1);
  });
  it('the sled climbs through every gate inside the gold time, and the gates stand on the run', () => {
    const { s, T } = make('climb'), m = ready(new Sled(s), T);
    for (let t = 0; t < 200 && !T.done; t += H) {
      const g = T.gates[T.next]; if (!g) break;
      const e = turnTo(Math.atan2(g.x - m.body.p.x, g.z - m.body.p.z), m.body.heading);
      m.controls.steer = clamp(-e * 2); m.controls.throttle = Math.abs(e) > 0.25 && m.speed > 9 ? 0 : 1; // lift off for the bends
      m.step(H); T.update(H, sight(m));
    }
    console.log('>> climb', T.t.toFixed(1), 'missed', T.missed, 'gates', T.gates.length);
    expect(T.done).toBe(true); expect(T.missed).toBe(0); expect(medalFor(T.def, T.t)).toBe('gold'); expect(T.flags.length).toBeLessThanOrEqual(48);
  });
  it('the slalom can be skied clean, and a missed gate costs three seconds', () => {
    const { s, T } = make('slalom'), m = new Skier(s, 'ski'); let falls = 0;
    m.place(T.from.x, T.from.z, T.from.yaw);
    for (let t = 0; t < 200 && !T.done; t += H) {
      const g = T.gates[T.next]; if (!g) break;
      m.controls.steer = clamp(-turnTo(Math.atan2(g.x - m.p.x, g.z - m.p.z), m.heading) * 2); m.controls.push = m.speed < 4 ? -1 : 0; m.controls.tuck = m.speed < 13 ? 1 : 0;
      m.step(H, -8); for (const e of m.events) if (e.type === 'crash') falls++; m.events.length = 0;
      T.update(H, { x: m.p.x, z: m.p.z, speed: m.speed });
    }
    console.log('>> slalom', T.t.toFixed(1), 'missed', T.missed, 'falls', falls, 'gates', T.gates.length);
    expect(T.done).toBe(true); expect(T.missed).toBeLessThan(2); expect(T.flags.length).toBeLessThanOrEqual(48);
    const b = make('slalom').T, g = b.gates[0], x = (d: number, off: number) => ({ x: g.x + Math.sin(g.yaw) * d + Math.cos(g.yaw) * off, z: g.z + Math.cos(g.yaw) * d - Math.sin(g.yaw) * off, speed: 5 });
    b.update(0.1, x(-1, 6)); b.update(0.1, x(1, 6)); expect(b.missed).toBe(1); expect(b.next).toBe(1); expect(b.t).toBeCloseTo(0.2 + MISS);
  });
  it('three careful passes finish the strip, and nothing counts before them', () => {
    const { s, T } = make('strip'), m = ready(new Snowcat(s), T), P = PATHS.green;
    T.update(1, { x: 0, z: 0, speed: 1 }); expect(T.part).toBe(0); T.t = 0;
    for (const off of [8, 0, -8]) {
      const i = Math.round((44 / P.len) * (P.n - 1)), yaw = Math.atan2(P.x[i + 1] - P.x[i], P.z[i + 1] - P.z[i]);
      m.place(P.x[i] + Math.cos(yaw) * off, P.z[i] - Math.sin(yaw) * off, yaw); m.settle(); m.hand = false; m.tiller!.on = true; m.blade.goal = m.blade.set = m.blade.spec.down;
      for (let k = 0; k < 120 * 120 && !T.done; k++) { if (k % 6 === 0 && follow(m, P, -off, 1) > 190) break; m.step(H); if (k % 3 === 0) m.work(log, -5); T.update(H, sight(m)); }
    }
    console.log('>> strip', T.t.toFixed(1), 's of passes, done', T.done, T.part.toFixed(2), new RunScorer(s).score('green').percent.toFixed(1));
    expect(T.done).toBe(true); expect(T.t + 45).toBeLessThan(T.def.times[0]); // with time to turn round twice
  });
  it('the corner of the lot can be plowed in time', () => {
    const { s, T } = make('lot'), m = ready(new Truck(s), T); let turns = 0;
    const x0 = T.from.x;
    for (let lane = 0; lane < 16 && !T.done; lane++) {
      m.place(x0 + lane * 2, T.from.z, Math.PI); m.settle(); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.blade.yaw = -0.5; turns++;
      for (let t = 0; t < 30 && m.body.p.z > T.from.z - 42 && !T.done; t += H) { m.controls.throttle = 1; m.controls.steer = clamp(-turnTo(Math.PI, m.body.heading) * 2 + (m.body.p.x - x0 - lane * 2) * -0.15); m.step(H); m.work(log, -5); T.update(H, sight(m)); }
    }
    console.log('>> lot', T.t.toFixed(1), 's of passes, lanes', turns, T.part.toFixed(2));
    expect(T.done).toBe(true); expect(T.t + turns * 7).toBeLessThan(T.def.times[0]); // with seven seconds to back up after each lane
  });
  it('the trailer has to be in the bay, straight and stopped', () => {
    const go = (t: { x: number; z: number; yaw: number }, speed: number) => { const { T } = make('bay'); T.running = true; for (let i = 0; i < 10; i++) T.update(0.1, { x: 0, z: 0, speed, trailer: t }); return T.done; };
    expect(go(BAY, 0)).toBe(true); expect(go(BAY, 1)).toBe(false); expect(go({ ...BAY, x: BAY.x + 1.2 }, 0)).toBe(false); expect(go({ ...BAY, yaw: BAY.yaw + 0.3 }, 0)).toBe(false);
  });
});

describe('best times', () => {
  const box = new Map<string, string>();
  beforeEach(() => { box.clear(); (globalThis as any).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }; });
  it('keeps the faster one and survives rubbish', () => {
    expect(keepBest('climb', 90)).toBeUndefined(); expect(keepBest('climb', 95)).toBe(90); expect(bests().climb).toBe(90); expect(keepBest('climb', 80.04)).toBe(90); expect(bests().climb).toBe(80);
    box.set('corduroy.medals', '{"climb":"x","nope":3,"bay":41}'); expect(bests()).toEqual({ bay: 41 }); box.set('corduroy.medals', '{{'); expect(bests()).toEqual({});
  });
});
