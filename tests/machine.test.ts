import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, safeSpot } from '../src/sim/machines';
import type { Post, Wall } from '../src/world/solids';
import { follow } from '../src/sim/autopilot';
import { PATHS, PARKING, BUILDINGS, footprint } from '../src/world/layout';
import { GAUGE, liftLine, ropeAt } from '../src/world/liftline';
import { Clock } from '../src/game/clock';

const snow = new SnowGrid(terrain), log: any = { add() {} }, H = 1 / 120;
const start = (m: Snowcat | Truck, s: number, off = 0) => {
  const p = PATHS.green, i = Math.floor((s / p.len) * (p.n - 1)), h = Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]);
  m.place(p.x[i] - Math.cos(h) * -off, p.z[i] - Math.sin(h) * off, h);
};

describe('machines', () => {
  it('save and load put everything back', () => {
    const a = new Snowcat(snow), b = new Snowcat(snow);
    start(a, 300); a.hand = false; a.tiller!.on = true; a.blade.toggle(); a.blade.yaw = 0.2; a.lights = true; a.view = 3; a.fuel = 0.4;
    a.controls.throttle = 0.6;
    for (let i = 0; i < 600; i++) { a.step(H); a.work(log, -6); }
    const s = JSON.parse(JSON.stringify(a.save()));
    b.load(s);
    expect(b.body.p.distanceTo(a.body.p)).toBeLessThan(0.001);
    expect(b.save()).toEqual(s);
    expect(b.hand).toBe(true);
    for (let i = 0; i < 600; i++) b.step(H);
    expect(b.body.p.distanceTo(a.body.p)).toBeLessThan(0.15); // it stays where it was left
    expect(b.body.up.y).toBeGreaterThan(0.8);
  });

  it('reset always lands clear of trees and buildings, upright', () => {
    for (const M of [Snowcat, Truck]) for (const [x, z] of [[0, 0], [PARKING.cat[0], PARKING.cat[1]], [-60, -200], [90, 60], [31, 238], [-300, 300]] as const) {
      const m = new M(snow);
      m.place(x, z, 1); m.body.q.set(1, 0, 0, 0); // on its roof
      m.reset();
      for (let i = 0; i < 240; i++) m.step(H);
      expect(m.body.up.y).toBeGreaterThan(0.75);
      for (const b of BUILDINGS) expect(footprint(b, m.body.p.x, m.body.p.z)).toBeGreaterThan(1.5);
      expect(safeSpot(x, z)).toBeTruthy();
    }
  });

  it('trees, walls and other machines are solid and never launch it', () => {
    for (const M of [Snowcat, Truck]) {
      const m = new M(snow);
      start(m, 300);
      m.body.axes();
      const p = m.body.p.clone(), d = m.body.forward.clone();
      const posts: Post[] = [{ x: p.x + d.x * 22 + d.z * 0.7, z: p.z + d.z * 22 - d.x * 0.7, r: 0.3 } as Post];
      const walls: Wall[] = [{ x: p.x + d.x * 40, z: p.z + d.z * 40, w: 30, d: 3, rot: m.body.heading } as Wall];
      m.hand = false; m.controls.throttle = 1;
      let hit = 0, vy = 0;
      const right = new Vector3(d.z, 0, -d.x), at = new Vector3();
      let through = false, was = 0;
      for (let i = 0; i < 1800; i++) {
        at.copy(m.body.p).sub(p);
        const along = at.dot(d), side = at.dot(right);
        // crossing the wall's middle is only possible past its ends
        if (was < 40 && along >= 40 && Math.abs(side) < 15) through = true;
        was = along;
        m.step(H); hit = Math.max(hit, m.collide(posts, walls)); vy = Math.max(vy, Math.abs(m.body.v.y)); }
      expect(hit).toBeGreaterThan(1);
      expect(vy).toBeLessThan(4);
      expect(through).toBe(false);
      expect(m.body.up.y).toBeGreaterThan(0.8);
    }
  });

  it('a clean pass chimes, a wobbly one does not', () => {
    const run = (wobble: number) => {
      const m = new Snowcat(new SnowGrid(terrain));
      start(m, 100); m.hand = false; m.tiller!.on = true; m.blade.goal = m.blade.set = m.blade.spec.down;
      let n = 0;
      for (let i = 0; i < 120 * 50; i++) {
        if (i % 6 === 0) follow(m, PATHS.green, 0, 0.8, 1);
        if (wobble) m.controls.steer += Math.sin(i * 0.012) * wobble;
        m.step(H); m.work(log, -6);
        if (m.tiller!.chime) n++;
      }
      return n;
    };
    expect(run(0)).toBeGreaterThan(0);
    expect(run(0.9)).toBe(0);
  });

  it('works the same at 30 and 120 frames a second', () => {
    const go = (every: number) => {
      const g = new SnowGrid(terrain), m = new Snowcat(g);
      start(m, 100); m.hand = false; m.tiller!.on = true; m.blade.goal = m.blade.set = m.blade.spec.down; m.controls.throttle = 0.8;
      for (let i = 0; i < 1800; i++) { m.step(H); if (i % every === 0) m.work(log, -6); }
      let q = 0; for (const v of g.quality) q += v;
      return { p: m.body.p.clone(), q };
    };
    const a = go(1), b = go(4);
    expect(a.p.distanceTo(b.p)).toBeLessThan(0.5);
    expect(Math.abs(a.q - b.q) / a.q).toBeLessThan(0.05);
  });

  it('lift chairs clear the snow all the way up', () => {
    // the skis of someone on a chair hang four metres under the rope
    const l = liftLine(terrain), a = l.supports[0], fresh = new SnowGrid(terrain);
    let low = 99;
    for (let d = 20; d < l.len - 20; d += 1) for (const side of [-GAUGE, GAUGE]) {
      const x = a.x + l.ux * d - l.uz * side, z = a.z + l.uz * d + l.ux * side;
      low = Math.min(low, ropeAt(l, d).y - 4 - fresh.height(x, z));
    }
    expect(low).toBeGreaterThan(1.5);
  });

  it('clock is held to 12x only while working', () => {
    const c = new Clock(); c.speed = 288;
    expect(c.running(true, true)).toBe(12); expect(c.running(false, true)).toBe(288); expect(c.running(true, false)).toBe(288);
    c.speed = 1; expect(c.running(true, true)).toBe(1);
  });
});
