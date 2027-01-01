import { expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, makeMachine } from '../src/sim/machines';
import { clear, openSpot, type Around } from '../src/game/unstuck';
import { gap } from '../src/game/hop';
import type { Wall } from '../src/world/solids';

const H = 1 / 120;
const world = (snow: SnowGrid, posts: { x: number; z: number; r: number }[] = [], walls: Wall[] = []): Around => ({ posts: () => posts, boxes: () => walls, height: (x, z) => snow.height(x, z) });

it('a machine fits through any gap wider than it looks, and no narrower one', () => {
  const snow = new SnowGrid(terrain); snow.reset(0.6);
  // the lot is flat; two posts stand across the way with a gap between them
  for (const [model, wide] of [['truck', 2.36], ['cat', 8.16], ['sled', 1.0]] as const) for (const [room, through] of [[0.3, true], [-0.35, false]] as const) {
    const m = makeMachine(snow, 'x', model), half = (wide + room) / 2, r = 0.3, posts = [{ x: 96 - half - r, z: 250, r }, { x: 96 + half + r, z: 250, r }];
    m.place(96, 238, 0); m.settle(); m.hand = false; m.controls.throttle = 0.5;
    for (let t = 0; t < 120 * 14 && m.body.p.z < 262; t++) { m.step(H); m.collide(posts, []); }
    expect(m.body.p.z > 256, `${model} with ${room} m to spare`).toBe(through);
  }
}, 30000);

it('getting unstuck finds clear ground from anywhere', () => {
  const snow = new SnowGrid(terrain); snow.reset(1);
  const wall: Wall = { x: 30, z: 236, w: 22, d: 14, rot: 0.2 }, w = world(snow, [{ x: 40, z: 210, r: 0.5 }], [wall]);
  for (const [x, z] of [[30, 236], [22, 240], [40, 210], [5000, -5000], [NaN, 0], [-400, -300], [0, 0]]) for (const r of [0.6, 4.4]) {
    const s = openSpot(w, x, z, r, [[33, 200], [96, 250]]);
    expect(clear(w, s.x, s.z, r), `from ${x}, ${z}`).toBe(true);
  }
});

it('a machine set free stands still, upright, and outside what held it', () => {
  const snow = new SnowGrid(terrain); snow.reset(1);
  const wall: Wall = { x: 30, z: 236, w: 22, d: 14, rot: 0 };
  for (const m of [new Snowcat(snow), new Truck(snow)]) {
    m.place(30, 236, 1); m.body.v.set(3, 9, 2); m.body.q.set(0, 0, 1, 0); m.step(H);
    m.reset(openSpot(world(snow, [], [wall]), m.body.p.x, m.body.p.z, 4.5, [[33, 200]]));
    for (let t = 0; t < 240; t++) m.step(H);
    expect(m.body.v.length()).toBeLessThan(0.2); expect(m.body.up.y).toBeGreaterThan(0.9);
    expect(Math.abs(m.body.p.z - 236) > 7 || Math.abs(m.body.p.x - 30) > 11).toBe(true); expect(gap(m, 30, 236)).toBeGreaterThan(3);
  }
});
