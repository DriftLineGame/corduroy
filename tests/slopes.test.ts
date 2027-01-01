import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { Snowcat, Truck, Sled, type Machine } from '../src/sim/machines';
import { PATHS, nearest } from '../src/world/layout';

const v = new Vector3(), log = { add() {} }, H = 1 / 120;
const mid = (a: number[], f = 0.5) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * f)];
/** Put a machine on a run, facing so many radians off straight downhill. */
function on(m: Machine, id: 'green' | 'blue' | 'black', f: number, turn: number): void {
  const p = PATHS[id], i = Math.floor(p.n * f);
  m.place(p.x[i], p.z[i], Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) + turn); m.settle();
}
/** How deep the worst part of the tracks, tiller and blade is in the snow you can see, metres. */
function deep(m: Snowcat, snow: SnowGrid): { track: number; off: number; tiller: number; blade: number } {
  const g = m.size, T = m.tiller!, d = (x: number, y: number, z: number) => { m.body.at(x, y, z, v); return snow.height(v.x, v.z) - v.y; };
  let track = -9, off = 9, tiller = -9, blade = -9;
  for (const s of [-1.36, 1.36]) for (let z = -1.4; z <= 1.4; z += 0.2) for (const e of [-0.5, 0, 0.5]) { const q = d((s + e) * g, 0, z * g); track = Math.max(track, q); off = Math.min(off, q); }
  for (let u = -1; u <= 1; u += 0.1) {
    tiller = Math.max(tiller, d(u * T.half, (1 - T.drop) * 1.4 + (T.ride + u * T.half * T.roll) * T.drop, -3.6 * g));
    if (Math.abs(u) > 0.8) continue; // snow running off the ends is meant to be there
    m.blade.edge(m.body, u, -0.3, v); blade = Math.max(blade, snow.height(v.x, v.z) - v.y - m.blade.shown(m.body, snow) + m.blade.set);
  }
  return { track, off: -off, tiller, blade };
}

it('tracks, blade and tiller lie on the snow you can see, up, down and across every run', () => {
  const snow = new SnowGrid(terrain);
  for (const model of ['cat', 'cat3']) for (const id of ['green', 'blue', 'black'] as const) for (const turn of [0, Math.PI, Math.PI / 2, 2.3]) {
    snow.reset(2);
    const m = new Snowcat(snow, 'x', model), S: ReturnType<typeof deep>[] = [];
    for (const f of [0.25, 0.6]) {
      on(m, id, f, turn); m.hand = false; m.controls.throttle = 1; m.tiller!.on = true; m.blade.goal = m.blade.spec.down;
      for (let t = 0; t < 600; t++) { m.controls.steer = turn === Math.PI / 2 ? 0 : 0.25 * Math.sin(t / 200); m.step(H); m.work(log, -5); if (t > 120 && t % 12 === 0) S.push(deep(m, snow)); }
    }
    const at = (k: keyof (typeof S)[0], f: number) => mid(S.map((s) => s[k]), f), who = `${model} ${id} ${turn.toFixed(1)}`;
    expect(at('track', 0.5), `${who} tracks`).toBeLessThan(0.15);
    expect(at('track', 0.97), `${who} tracks at worst`).toBeLessThan(0.3);
    expect(at('tiller', 0.5), `${who} tiller`).toBeLessThan(0.07);
    expect(at('tiller', 0.97), `${who} tiller at worst`).toBeLessThan(0.2);
    expect(at('blade', 0.5), `${who} blade`).toBeLessThan(0.2);
    expect(at('off', 0.97), `${who} off the snow`).toBeLessThan(0.7);
  }
}, 60000);

it('putting a machine down on the steepest run leaves it standing on the snow, even if it was driving', () => {
  const snow = new SnowGrid(terrain); snow.reset(2);
  for (const m of [new Snowcat(snow, 'a', 'cat3'), new Truck(snow), new Sled(snow)]) for (const f of [0.2, 0.45, 0.7]) {
    on(m, 'green', 0.5, 0); m.hand = false; m.controls.throttle = 1;
    for (let t = 0; t < 120; t++) m.step(H);
    on(m, 'black', f, 0);
    const o = m.body.at(0, 0, 0, v), d = o.y - snow.height(o.x, o.z); // the middle may bridge a small hollow
    expect(Math.abs(d), m.name).toBeLessThan(0.35);
    let top = 0;
    for (let t = 0; t < 240; t++) { m.step(H); const q = m.body.at(0, 0, 0, v); top = Math.max(top, q.y - snow.height(q.x, q.z)); }
    expect(top, `${m.name} does not jump`).toBeLessThan(0.5);
    expect(m.rescued).toBe(0);
  }
});

it('a parked snowcat holds on a steep run, and slides sideways on ice', () => {
  const snow = new SnowGrid(terrain); snow.reset(1);
  const m = new Snowcat(snow), near = { d: 0, s: 0, side: 0, i: 0 };
  on(m, 'black', 0.4, 0); m.hand = true;
  const from = m.body.p.clone();
  for (let t = 0; t < 1200; t++) m.step(H);
  expect(from.distanceTo(m.body.p)).toBeLessThan(0.3);
  snow.ice.fill(255); on(m, 'black', 0.4, Math.PI / 2); m.hand = true;
  const at = m.body.p.clone();
  for (let t = 0; t < 600; t++) m.step(H);
  nearest(PATHS.black, m.body.p.x, m.body.p.z, near);
  expect(at.distanceTo(m.body.p), 'ice does not hold 7 tonnes').toBeGreaterThan(1);
});

it('a machine that ends up under the ground or off the numbers is lifted out by itself', () => {
  const snow = new SnowGrid(terrain); snow.reset(1);
  const m = new Snowcat(snow);
  on(m, 'blue', 0.5, 0); m.step(H);
  m.body.p.y -= 4; m.step(H);
  const o = m.body.at(0, 0, 0, v);
  expect(o.y - snow.height(o.x, o.z)).toBeGreaterThan(-0.3);
  m.body.v.x = NaN; m.step(H); m.step(H);
  expect(Number.isFinite(m.body.p.x + m.body.p.y + m.body.v.x)).toBe(true);
  expect(m.rescued).toBe(2);
});
