import { Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { door, gapTo } from '../src/game/hop';
import { makeMachine, type Machine } from '../src/sim/machines';
import { CARGO, HITCH, TRAILER, Trailer, newTrailer, roomFor, type TrailerState } from '../src/sim/trailer';
import { angDiff } from '../src/world/noise';
import { SnowGrid } from '../src/world/snow';
import { terrain } from './world';

const snow = new SnowGrid(terrain), H = 1 / 120, a = new Vector3();
let s: TrailerState, t: Trailer, m: Machine;
const run = (secs: number, c: Partial<Machine['controls']>, posts: { x: number; z: number; r: number }[] = []) => {
  Object.assign(m.controls, { throttle: 0, brake: 0, steer: 0 }, c); m.hand = false; let gap = 0, fold = 0;
  for (let i = 0; i < secs / H; i++) { const was = m.speed; m.step(H); if (s.on) t.pull(m, was, H, posts, []); if (i > 60) { const b = Trailer.ballOf(m, a), e = t.eye({ x: 0, z: 0 }); gap = Math.max(gap, Math.hypot(b.x - e.x, b.z - e.z)); } fold = Math.max(fold, Math.abs(angDiff(t.yaw, m.body.heading))); }
  return { gap, fold };
};
/** On the plowed lot, nose west, with room to move. */
beforeEach(() => { snow.reset(); for (let k = 0; k < snow.depth.length; k++) snow.depth[k] = Math.min(snow.depth[k], 0.05); for (let k = 0; k < snow.surface.length; k++) snow.surface[k] = terrain.h[k] + snow.depth[k]; s = newTrailer(); t = new Trailer(() => s, snow); m = makeMachine(snow, 'truck', 'truck'); m.place(110, 252, -Math.PI / 2); m.settle(); t.behind(m); });

describe('the trailer', () => {
  it('hitches only when the ball is near the coupler and the truck points the right way', () => {
    expect(t.reach(m)).toBeLessThan(0.1); t.put(s.x + 3, s.z, s.yaw); expect(t.reach(m)).toBeGreaterThan(HITCH);
    t.behind(m); t.put(s.x, s.z, s.yaw + Math.PI); expect(t.reach(m)).toBe(Infinity);
  });
  for (const id of ['truck', 'truck2']) it(`follows the ${id} and never comes off the ball`, () => {
    m = makeMachine(snow, id, id); m.place(110, 252, -Math.PI / 2); m.settle(); t.behind(m); t.hitch(m);
    const x = m.body.p.x, on = run(4, { throttle: 0.7 }); expect(x - m.body.p.x).toBeGreaterThan(8); expect(on.gap).toBeLessThan(0.05); expect(on.fold).toBeLessThan(0.05);
    const bend = run(3, { throttle: 0.35, steer: 1 }); expect(bend.gap).toBeLessThan(0.05); expect(bend.fold).toBeGreaterThan(0.1); expect(bend.fold).toBeLessThan(1.16);
    // its wheels stand on the snow
    for (const q of [-1.19, 1.19]) { const w = t.world(q, 0, 0, a); expect(Math.abs(w.y - snow.height(w.x, w.z))).toBeLessThan(0.08); }
  });
  it('turns the other way when it is backed up, and folds no further than it can', () => {
    t.hitch(m); run(1, { throttle: 0.5 }); run(1.5, { brake: 1 });
    const y0 = t.yaw, h0 = m.body.heading; run(1.4, { brake: 0.6, steer: 0.7 });
    expect(m.speed).toBeLessThan(-0.3); expect(angDiff(m.body.heading, h0) * angDiff(t.yaw, y0)).toBeLessThan(0);
    const r = run(5, { brake: 0.6, steer: 0.7 }); expect(r.fold).toBeGreaterThan(0.2); expect(r.fold).toBeLessThan(1.16);
  });
  it('makes the truck slower to start, more so when loaded', () => {
    const go = (kg: number, on: boolean) => { m.place(125, 252, -Math.PI / 2); m.settle(); s.deck = kg ? [{ uid: 'x', at: 0, len: 3, kg }] : []; t.behind(m); if (on) t.hitch(m); else t.drop(); run(3, { throttle: 1 }); return m.speed; };
    const alone = go(0, false), empty = go(0, true), full = go(1400, true); console.log('after 3 s, m/s:', alone.toFixed(1), empty.toFixed(1), full.toFixed(1));
    expect(empty).toBeLessThan(alone * 0.93); expect(full).toBeLessThan(empty * 0.85); expect(full).toBeGreaterThan(1.5);
  });
  it('does not pass through a pole', () => {
    t.hitch(m); const p = t.world(1.3, 0, 4.5, new Vector3()), post = { x: p.x - 8, z: p.z, r: 0.25 };
    run(6, { throttle: 0.8 }, [post]); const [x, z] = t.local(post.x, post.z);
    expect(Math.abs(x) > TRAILER.wide - 0.05 || z > TRAILER.front - 0.05 || z < TRAILER.back + 0.05, `${x} ${z}`).toBe(true);
  });
  it('stays put with the handbrake on', () => { t.hitch(m); m.hand = true; const x = t.p.x; for (let i = 0; i < 360; i++) { const was = m.speed; m.step(H); t.pull(m, was, H, [], []); } expect(Math.abs(t.p.x - x)).toBeLessThan(0.02); });
  it('has room for a snowmobile and a gun, or two of either, and fills gaps', () => {
    const put = (d: TrailerState['deck'], k: string) => { const at = roomFor(d, CARGO[k][0]); if (at >= 0) d.push({ uid: k + d.length, at, len: CARGO[k][0], kg: CARGO[k][1] }); return at >= 0; };
    for (const [x, y] of [['sled', 'gun'], ['sled', 'gun2'], ['sled', 'sled'], ['gun2', 'gun2']]) { const d: TrailerState['deck'] = []; expect(put(d, x) && put(d, y)).toBe(true); expect(put(d, 'sled')).toBe(false); d.shift(); expect(put(d, x)).toBe(true); }
  });
  it('lets you climb off a loaded snowmobile onto the snow, not into the deck', () => {
    const sled = makeMachine(snow, 'sled', 'sled'); sled.body.pose(t.world(0, TRAILER.deck, 1, new Vector3()), t.q);
    const d = door(sled, () => [], [...t.solids()], t.solids()); for (const o of t.solids()) expect(gapTo(o, d.x, d.z)).toBeGreaterThan(0.33);
  });
});
