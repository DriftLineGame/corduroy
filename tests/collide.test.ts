import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Forest } from '../src/world/forest';
import { Snowcat, Truck, type Machine } from '../src/sim/machines';
import { baseSolids, type Post, type Wall } from '../src/world/solids';
import { PARKING } from '../src/world/layout';
import { liftLine } from '../src/world/liftline';
import { BENDS, Obstacles } from '../src/game/obstacles';

const H = 1 / 120, snow = new SnowGrid(terrain), base = baseSolids(liftLine(terrain));
const v = new Vector3();

/** Points around the parts you can see: hull, blade edge and tiller. Taken from the models, not from the collision shape. */
function outline(m: Machine): [number, number][] {
  const out: [number, number][] = [], cat = m.id === 'cat', w = cat ? 1.95 : 0.98, f = cat ? 2.4 : 2.35, b = cat ? -2.4 : -2.8;
  const line = (x0: number, z0: number, x1: number, z1: number) => { for (let i = 0; i <= 24; i++) { m.body.at(x0 + ((x1 - x0) * i) / 24, 0.6, z0 + ((z1 - z0) * i) / 24, v); out.push([v.x, v.z]); } };
  line(-w, f, w, f); line(-w, b, w, b); line(-w, b, -w, f); line(w, b, w, f);
  for (let i = -12; i <= 12; i++) { m.blade.edge(m.body, i / 12, 0, v); out.push([v.x, v.z]); }
  if (cat) line(-4.08, -3.75, 4.08, -3.75);
  return out;
}
const inPost = (p: Post, x: number, z: number) => p.r - Math.hypot(p.x - x, p.z - z);
const inWall = (w: Wall, x: number, z: number) => {
  const c = Math.cos(w.rot), s = Math.sin(w.rot), dx = x - w.x, dz = z - w.z;
  return Math.min(w.w / 2 - Math.abs(dx * c - dz * s), w.d / 2 - Math.abs(dx * s + dz * c));
};
/** Drive at a target from 'from' metres away at top speed, and return how deep anything visible ever got, and whether it hit. */
function ram(m: Machine, x: number, z: number, from: number, angle: number, side: number, back: boolean, posts: Post[], walls: Wall[]) {
  const hx = Math.sin(angle), hz = Math.cos(angle);
  m.place(x - hx * from + hz * side, z - hz * from - hx * side, back ? angle + Math.PI : angle);
  m.hand = false; m.controls.steer = 0; m.controls.throttle = back ? 0 : 1; m.controls.brake = back ? 1 : 0;
  m.body.v.set(hx * 7, 0, hz * 7); m.body.unitV.fill(back ? -7 : 7);
  let deep = 0, hit = 0;
  for (let i = 0; i < 210; i++) {
    m.step(H); hit = Math.max(hit, m.collide(posts, walls));
    if (i % 3) continue;
    for (const [px, pz] of outline(m)) {
      for (const p of posts) deep = Math.max(deep, inPost(p, px, pz));
      for (const w of walls) deep = Math.max(deep, inWall(w, px, pz));
    }
  }
  return { deep, hit };
}

describe('nothing drives through anything', () => {
  for (const M of [Snowcat, Truck]) {
    it(`${M.name} is stopped by every lamp post and lift tower, whichever part reaches it`, () => {
      const m = new M(snow), wide = m.id === 'cat' ? [0, 1.2, 2.5] : [0, 1.0];
      expect(base.posts.length).toBeGreaterThan(12);
      for (const p of base.posts) for (const side of wide) for (const back of [false, true]) {
        const r = ram(m, p.x, p.z, 8, 0.6 + side, side, back, [p], []);
        if (side <= 1.2) expect(r.hit, `${p.x.toFixed(0)},${p.z.toFixed(0)} side ${side} back ${back}`).toBeGreaterThan(0.2);
        expect(r.deep, `${p.x.toFixed(0)},${p.z.toFixed(0)} side ${side} back ${back}`).toBeLessThan(0.1);
      }
    }, 30000);
    it(`${M.name} is stopped by every building and by parked machines`, () => {
      const m = new M(snow);
      for (const w of base.walls) for (const a of [0, 1]) {
        const angle = w.rot + (a * Math.PI) / 2, half = (a ? w.w : w.d) / 2;
        const r = ram(m, w.x, w.z, half + 7, angle, 0, false, [], [w]);
        expect(r.hit, `wall ${w.x.toFixed(0)},${w.z.toFixed(0)}`).toBeGreaterThan(0.2);
        expect(r.deep, `wall ${w.x.toFixed(0)},${w.z.toFixed(0)}`).toBeLessThan(0.12);
      }
      const o = new (M === Snowcat ? Truck : Snowcat)(snow);
      o.place(0, 180, 0.4);
      for (let a = 0; a < 6.2; a += 0.7) {
        const r = ram(m, 0, 180, 9, a, 0, false, [], o.solids() as Wall[]);
        expect(r.hit, `angle ${a}`).toBeGreaterThan(0.2);
        expect(r.deep, `angle ${a}`).toBeLessThan(0.12);
      }
    }, 30000);
  }

  it('there is room to park, and to drive out of the garage', () => {
    for (const M of [Snowcat, Truck]) {
      const m = new M(snow), p = PARKING[m.id];
      m.place(p[0], p[1], p[2]);
      for (let i = 0; i < 120; i++) m.step(H);
      expect(m.collide(base.posts, base.walls)).toBeLessThan(0.05);
      const was = m.body.p.clone();
      m.collide(base.posts, base.walls);
      expect(m.body.p.distanceTo(was)).toBeLessThan(0.02);
      m.hand = false; m.controls.throttle = 0.6;
      let hit = 0;
      for (let i = 0; i < 120 * 6; i++) { m.step(H); hit = Math.max(hit, m.collide(base.posts, base.walls)); }
      console.log(m.id, 'left its parking spot', m.body.p.distanceTo(was).toFixed(1), 'm, bump', hit.toFixed(2));
      expect(m.body.p.distanceTo(was)).toBeGreaterThan(6);
    }
  });

  it('every tree either blocks or is small enough to bend', () => {
    const forest = new Forest(terrain), ob = new Obstacles({ forest, base, snow, terrain } as any);
    let block = 0, bend = 0;
    for (let i = 0; i < forest.x.length; i += 997) {
      const solid = ob.near(forest.x[i], forest.z[i], 0.4).some((p) => Math.hypot(p.x - forest.x[i], p.z - forest.z[i]) < 0.01);
      expect(solid).toBe(forest.height(i) >= BENDS);
      if (solid) block++; else bend++;
    }
    expect(block).toBeGreaterThan(20); expect(bend).toBeGreaterThan(0);
    const m = new Snowcat(snow);
    let done = 0;
    for (let i = 0; i < forest.x.length && done < 6; i += 7919) {
      if (forest.height(i) < BENDS || Math.abs(forest.x[i]) > 900 || Math.abs(forest.z[i]) > 900) continue;
      const p = ob.near(forest.x[i], forest.z[i], 0.4).filter((q) => Math.hypot(q.x - forest.x[i], q.z - forest.z[i]) < 0.01).map((q) => ({ ...q }));
      const r = ram(m, forest.x[i], forest.z[i], 7, Math.PI, 2, false, p, []);
      expect(r.deep).toBeLessThan(0.1); done++;
    }
    expect(done).toBe(6);
  }, 30000);
});
