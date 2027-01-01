import { follow } from '../src/sim/autopilot';
import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { FINE, FineSnow } from '../src/world/finesnow';
import { SQUASH_TRUCK, Snowcat, Truck, type Machine } from '../src/sim/machines';
import { LOT, PATHS } from '../src/world/layout';

const H = 1 / 120, v = new Vector3(), log: any = { add() {} };

/** Lumps and holes 15 to 45 cm high, the kind a plow leaves, dropped on the snow in front of a machine. */
function rough(snow: SnowGrid, x: number, z: number, half: number): void {
  const f = snow.fine;
  for (let j = FineSnow.cell(z - half); j <= FineSnow.cell(z + half); j++) for (let i = FineSnow.cell(x - half); i <= FineSnow.cell(x + half); i++) {
    const a = i * FINE, b = j * FINE;
    const h = 0.22 * Math.sin(a * 1.1) * Math.sin(b * 0.9) + 0.10 * Math.sin(a * 2.3 + b * 1.7);
    f.set(i, j, h, -0.3); // packed hard, so it cannot just squash flat
  }
}
/** How far the drawn tyre or track is inside the drawn snow, and how far it floats above, metres. */
function fit(m: Machine, snow: SnowGrid): { deep: number; gap: number } {
  let deep = 0, gap = 0;
  const probe = (x: number, y: number, z: number) => { m.body.at(x, y, z, v); return snow.height(v.x, v.z) - v.y; };
  if (m.id === 'truck') for (let w = 0; w < 4; w++) {
    const c = m.body.spec.contacts[w], up = m.body.pen[w] > 0 ? Math.max(-0.12, Math.min(0.14, m.body.pen[w] - SQUASH_TRUCK)) : -0.12;
    let low = -9;
    for (let a = -1; a <= 1.01; a += 0.2) low = Math.max(low, probe(c.x, up + 0.405 - 0.405 * Math.cos(a), c.z + 0.405 * Math.sin(a)));
    deep = Math.max(deep, low); gap = Math.max(gap, -low);
  } else for (const x of [-1.36, 1.36]) {
    let low = -9;
    for (let z = -1.5; z <= 1.5; z += 0.25) low = Math.max(low, probe(x, 0, z));
    deep = Math.max(deep, low); gap = Math.max(gap, -low);
  }
  return { deep, gap };
}

describe('wheels and tracks stay on the snow you can see', () => {
  for (const [name, M] of [['snowcat', Snowcat], ['truck', Truck]] as const) for (const where of ['fresh snow', 'rough snow', 'the run', 'deep powder']) it(`${name} on ${where}`, () => {
    const snow = new SnowGrid(terrain), m = new M(snow), p = PATHS.green;
    if (where === 'deep powder') for (let k = 0; k < snow.depth.length; k++) { snow.surface[k] += 0.8 - snow.depth[k]; snow.depth[k] = 0.8; snow.density[k] = 110; }
    if (where === 'the run') m.place(p.x[60], p.z[60], Math.atan2(p.x[61] - p.x[60], p.z[61] - p.z[60]));
    else { if (where === 'rough snow') rough(snow, LOT.x - 5, LOT.z, 24); m.place(LOT.x - 26, LOT.z, Math.PI / 2); }
    m.hand = false; m.controls.throttle = 0.45;
    let worst = 0, sum = 0, n = 0, air = 0;
    for (let i = 0; i < 120 * 8; i++) {
      if (where === 'the run' && i % 6 === 0) follow(m, p, 0, 0.45);
      m.step(H); m.work(log, -6);
      if (i < 120 || i % 4) continue;
      const f = fit(m, snow);
      worst = Math.max(worst, f.deep); sum += f.deep; air += f.gap; n++;
    }
    console.log(name, where, 'deepest', (worst * 100).toFixed(1), 'cm, usually', ((sum / n) * 100).toFixed(1), 'cm, gap', ((air / n) * 100).toFixed(1), 'cm');
    expect(worst).toBeLessThan(where === 'rough snow' ? 0.16 : where === 'deep powder' ? 0.22 : 0.09); // a tyre is 81 cm tall: never close to half
    expect(sum / n).toBeLessThan(where === 'deep powder' ? 0.12 : 0.06);
    expect(air / n).toBeLessThan(0.06);
  });
});

describe('parked machines and new snow', () => {
  /** What the game does for a parked machine in each frame. */
  const park = (m: Machine, frames = 400) => { m.hand = true; m.controls.throttle = 0; for (let i = 0; i < frames; i++) if (m.body.v.lengthSq() >= 0.0004 || m.body.w.lengthSq() >= 0.0004 || m.lifted()) { m.step(H); m.step(H); } };
  const fall = (snow: SnowGrid, d: number) => { for (let k = 0; k < snow.depth.length; k++) { snow.depth[k] += d; snow.surface[k] += d; } };
  for (const [name, M] of [['snowcat', Snowcat], ['truck', Truck]] as const) it(`${name} stays on top when it snows, and comes down when it melts`, () => {
    const snow = new SnowGrid(terrain), m = new M(snow); fall(snow, 0.3); m.place(LOT.x, LOT.z, 0.4); m.settle(); park(m);
    const y = m.body.p.y;
    // how deep one that is parked on the same snow right now would sit
    const fresh = () => { const q = new M(snow); q.place(LOT.x - 14, LOT.z, 0.4); q.settle(); park(q); return fit(q, snow).deep; };
    for (let i = 0; i < 10; i++) { fall(snow, 0.05); park(m, 60); }
    expect(m.body.p.y - y).toBeGreaterThan(0.4); expect(fit(m, snow).deep).toBeLessThan(fresh() + 0.04);
    for (let i = 0; i < 10; i++) { fall(snow, -0.04); park(m, 60); }
    expect(m.body.p.y - y).toBeLessThan(0.2); expect(fit(m, snow).gap).toBeLessThan(0.08);
    // the same spot again after a drive keeps it where the wheels put it
    const s = m.save(); m.step(H); park(m); const y2 = m.body.p.y; park(m); expect(Math.abs(m.body.p.y - y2)).toBeLessThan(0.01);
    // and a save from before this, with the machine buried
    fall(snow, 0.5); const q = new M(snow); q.load(s); park(q); expect(fit(q, snow).deep).toBeLessThan(fresh() + 0.04);
  });
});
