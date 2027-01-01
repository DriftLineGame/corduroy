import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { makeMachine } from '../src/sim/machines';
import { AHEAD, TOWED, hookOf, type Towed } from '../src/sim/trailer';
import { Tow } from '../src/game/tow';
import { angDiff } from '../src/world/noise';

const snow = new SnowGrid(terrain), H = 1 / 120, a = new Vector3(), b = new Vector3();
const off = (T: Tow, m: ReturnType<typeof makeMachine>) => T.at(0, T.cart.T.eyeHigh, T.cart.T.eye - AHEAD[T.kind], a).sub(hookOf(m, b)).setY(T.cart.T.free ? 0 : a.y).length(); // a car keeps its wheels down and its bar tips instead

describe('towing', () => {
  for (const [id, kind] of [['truck', 'tower'], ['cat', 'tower'], ['sled', 'tower'], ['truck', 'gun'], ['sled', 'gun2'], ['cat3', 'gun2'], ['truck2', 'car'], ['sled', 'toboggan']] as [string, Towed][]) it(`a ${id} pulls a ${kind} by its coupler, on its own wheels`, () => {
    const m = makeMachine(snow, id, id); m.place(110, 252, -Math.PI / 2); m.settle();
    const h = hookOf(m, a), T = new Tow(kind, snow, h.x + 3.2, h.z + 1.4, -1.1), was = { x: 0, z: 0, yaw: 0 };
    // it rolls to the hook smoothly, and the machine waits
    let clicks = 0, leap = 0; T.place(was);
    for (let i = 0; i < 60; i++) { const p = { ...was }; if (T.hook(m, 1 / 30)) clicks++; T.place(was); leap = Math.max(leap, Math.hypot(was.x - p.x, was.z - p.z)); }
    expect(clicks).toBe(1); expect(leap).toBeLessThan(0.5); expect(off(T, m)).toBeLessThan(0.03);
    m.hand = false; const x = m.body.p.x; let gap = 0, fold = 0;
    for (let i = 0; i < 120 * 5; i++) { const v = m.speed; m.controls.throttle = 0.7; m.controls.steer = i > 300 ? 0.6 : 0; m.step(H); T.pull(m, v, H); if (i % 4 === 0) T.hook(m, H * 4); gap = Math.max(gap, Math.hypot(T.cart.eye({ x: 0, z: 0 }).x - hookOf(m, b).x, T.cart.eye({ x: 0, z: 0 }).z - b.z)); fold = Math.max(fold, Math.abs(angDiff(m.body.heading, T.cart.yaw))); }
    expect(Math.abs(m.body.p.x - x)).toBeGreaterThan(6); expect(gap).toBeLessThan(0.05); expect(fold).toBeLessThan(1.16); expect(off(T, m)).toBeLessThan(0.2);
    for (const q of [-1, 1]) { const w = T.cart.world(q * T.cart.T.track, 0, 0, a); expect(Math.abs(w.y - snow.height(w.x, w.z))).toBeLessThan(0.1); }
    T.place(was); expect(Math.hypot(was.x - T.cart.p.x, was.z - T.cart.p.z)).toBeCloseTo(AHEAD[kind], 5);
  });
  it('someone on foot holds it at arm\'s length and turns it with them', () => {
    const T = new Tow('tower', snow, 100, 250, 0.4); for (let i = 0; i < 60; i++) T.push(98, 250, 1, 1 / 30);
    const e = T.cart.eye({ x: 0, z: 0 }); expect(Math.hypot(e.x - 98, e.z - 250)).toBeCloseTo(0.52, 1); expect(Math.abs(angDiff(T.cart.yaw, 1 + Math.PI))).toBeLessThan(0.02);
    expect(T.cart.world(0, TOWED.tower.eyeHigh, TOWED.tower.eye, a).y - snow.height(e.x, e.z)).toBeCloseTo(0.74, 1);
  });
  it('cannot be pushed through a wall or a pole', () => {
    const T = new Tow('gun', snow, 100, 250, 0); T.posts.push({ x: T.cart.p.x + 0.5, z: T.cart.p.z, r: 0.2 }); const d = { x: 0, z: 0 };
    expect(T.clear(d)).toBe(true); expect(d.x).toBeLessThan(0); T.posts.length = 0; expect(T.clear(d)).toBe(false);
    T.walls.push({ x: T.cart.p.x, z: T.cart.p.z + 1, w: 6, d: 1, rot: 0.3 }); expect(T.clear(d)).toBe(true); T.cart.p.x += d.x; T.cart.p.z += d.z; T.clear(d); expect(Math.hypot(d.x, d.z)).toBeLessThan(0.02);
  });
});
