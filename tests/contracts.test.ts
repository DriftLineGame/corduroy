import { beforeEach, describe, expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { PARCEL, TUBING, about, type Contract, type ContractKind } from '../src/resort/contracts';
import { CELL, HALF, LIFT, LOT, N, PATHS, ROAD_PATH } from '../src/world/layout';

import { Loader } from '../src/sim/machines';

const KINDS: ContractKind[] = ['lot', 'road', 'groom', 'race', 'tow', 'tower', 'pile', 'snow', 'parcel', 'drift'];
const H = hill(), R = H.resort, g = H.snow, terrain = H.terrain;
beforeEach(() => { begin(H, 7, 'normal'); R.board.held = () => false; R.board.check(); });
const give = (c: Partial<Contract> & { kind: ContractKind }): Contract => { const o: Contract = { id: `t-${c.kind}`, from: 0, until: R.s.t + 20, pay: 1000, bonus: 300, ...c }; R.board.s.offers.push(o); expect(R.board.take(o.id)).toBe(''); return o; };
const clear = (keep: (x: number, z: number) => boolean, zone: number) => { for (let k = 0; k < N * N; k++) if (terrain.zone[k] === zone && keep((k % N) * CELL - HALF, Math.floor(k / N) * CELL - HALF)) { g.depth[k] = 0.03; g.density[k] = 450; } };

describe('paid jobs', () => {
  it('offers three different jobs, every one of them possible, and the same ones after a reload', () => {
    const a = R.board.s.offers;
    expect(a.length).toBe(3); expect(new Set(a.map((c) => c.kind)).size).toBe(3);
    for (const c of a) { expect(c.until).toBeGreaterThan(R.s.t + 2); expect(c.pay).toBeGreaterThan(300); expect(about(c).how.length).toBeGreaterThan(20); }
    begin(H, 7, 'normal'); R.board.check(); expect(R.board.s.offers).toEqual(a);
  });
  it('over a winter every kind turns up, and no more than two can be taken', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) { R.until(d * 24 + 7.2, true); for (const c of R.board.s.offers) seen.add(c.kind); }
    for (const k of KINDS) expect(seen, k).toContain(k);
    give({ kind: 'pile' }); give({ kind: 'parcel' });
    R.board.s.offers.push({ id: 'x', kind: 'lot', from: 0, until: R.s.t + 20, pay: 1, bonus: 1 });
    expect(R.board.take('x')).toMatch(/2 jobs/);
  });
  it('pays for the lot when it is really clear, with the bonus for doing it well', () => {
    give({ kind: 'lot' }); R.board.check(); const was = R.cash;
    expect(R.board.s.on.length).toBe(1);
    clear((x) => x > LOT.x - LOT.w / 2 + 3, 4); R.board.check(); // most of it
    expect(R.board.s.on.length).toBe(1); expect(R.cash).toBe(was);
    expect(R.board.handIn('t-lot')).toBe(''); expect(R.cash).toBe(was + 1000);
    give({ kind: 'lot' }); clear(() => true, 4); R.board.check();
    expect(R.cash).toBe(was + 1000 + 1300); expect(R.board.s.perfect).toBe(1);
  });
  it('takes the road job off the county, and pays nothing if it is late', () => {
    const c = give({ kind: 'road', until: R.s.t + 3 }), was = R.book.days;
    void was; R.until(c.until + 0.1, true);
    expect(R.board.s.on.length).toBe(0); expect(R.board.s.missed).toBe(1); expect(R.board.s.earned).toBe(0);
  });
  it('only counts grooming after the hill shuts', () => {
    const c = give({ kind: 'groom', run: 'green', from: R.s.t + 5 });
    for (const k of R.trails.scores.list('green')) { g.quality[k] = 255; g.density[k] = 480; g.depth[k] = Math.max(g.depth[k], 0.4); } g.version++;
    expect(R.board.state(c).met).toBe(false); R.s.t += 5.1; expect(R.board.state(c).met).toBe(true);
  });
  it('builds the tubing hill out of snow, and pressing the snow down does not count', () => {
    const c = give({ kind: 'pile' }), k = Math.round((TUBING[1] + HALF) / CELL) * N + Math.round((TUBING[0] + HALF) / CELL);
    expect(R.board.state(c).part).toBe(0);
    g.density[k] *= 2; g.depth[k] /= 2; expect(R.board.state(c).part).toBeLessThan(0.01);
    for (const q of [k, k + 1, k - 1, k + N, k - N]) { g.depth[q] += 2.2; g.density[q] = 450; }
    R.board.check(); expect(R.board.s.perfect).toBe(1);
  });
  it('lends the light tower, waits until it is put down, then takes it back', () => {
    const P = PATHS.green, n = R.s.towers.length, c = give({ kind: 'tower', x: P.x[40], z: P.z[40], early: R.s.t + 1 });
    expect(R.s.towers.length).toBe(n + 1); const t = R.s.towers.find((o) => o.uid === c.uid)!;
    t.x = c.x!; t.z = c.z!; let held = true; R.board.held = () => held;
    R.board.check(); expect(R.board.s.on.length).toBe(1);
    held = false; R.board.check(); expect(R.board.s.perfect).toBe(1); expect(R.s.towers.length).toBe(n);
  });
  it('tows the van and carries the medicine', () => {
    give({ kind: 'tow', x: 60, z: 290, early: R.s.t + 5 }); expect(R.s.event?.kind).toBe('tow');
    R.helped(); expect(R.s.event).toBeNull(); expect(R.board.s.perfect).toBe(1);
    give({ kind: 'parcel' }); R.board.at(...LIFT.top); expect(R.board.s.on.length).toBe(1);
    R.board.at(...PARCEL); R.board.at(...LIFT.top); expect(R.board.s.perfect).toBe(2);
    give({ kind: 'tow', x: 60, z: 290 }); R.board.drop('t-tow'); expect(R.s.event).toBeNull(); expect(R.board.s.missed).toBe(1);
  });
  it('survives a save, and old saves without jobs get some', () => {
    give({ kind: 'parcel' }); const d = JSON.parse(JSON.stringify(R.save())), q = R;
    begin(H, 9, 'normal'); q.load(d); expect(q.board.s.on[0].kind).toBe('parcel');
    delete d.s.work; q.load(d); q.board.check(); expect(q.board.s.offers.length).toBeGreaterThan(0);
  });
});

describe('the wind drift', () => {
  it('shuts the road, lends a snow blower, can be cleared with it in a few minutes, and the blower goes home', () => {
    const h = H, B = R.board;
    const was = R.s.rigs.length;
    B.s.offers.push({ id: 'd', kind: 'drift', from: 0, until: R.s.t + 30, pay: 1900, bonus: 700, x: ROAD_PATH.x[24], z: ROAD_PATH.z[24] });
    expect(B.take('d')).toBe('');
    const c = B.s.on[0], rig = R.s.rigs.find((r) => r.uid === c.uid)!;
    expect(rig.model).toBe('blower'); expect(B.driftClear(c)).toBeLessThan(25);
    B.tidy(() => false); expect(R.s.rigs.length).toBe(was + 1); // still wanted
    const m = new Loader(h.snow), P = ROAD_PATH, log = { add() {} } as any, dt = 1 / 120; let secs = 0;
    for (const lane of [-3.1, -1.1, 0.9, 2.9, 4.0, -4.0]) {
      if (B.state(c).fine) break;
      const at = (i: number) => { const dx = P.x[i + 1] - P.x[i], dz = P.z[i + 1] - P.z[i], l = Math.hypot(dx, dz); return [P.x[i] - (dz / l) * lane, P.z[i] + (dx / l) * lane, Math.atan2(dx, dz)]; };
      let i = 12; const [x, z, yaw] = at(i); m.place(x, z, yaw); m.settle(); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.blower.on = true; m.blower.chute = lane < 0 ? 1.6 : -1.6;
      for (let t = 0; t < 90 && i < 36; t += dt) {
        const q = at(i + 2); if (Math.hypot(q[0] - m.body.p.x, q[1] - m.body.p.z) < 4) i++;
        const want = Math.atan2(q[0] - m.body.p.x, q[1] - m.body.p.z), d = Math.atan2(Math.sin(want - m.body.heading), Math.cos(want - m.body.heading));
        m.controls.throttle = 1; m.controls.steer = Math.max(-1, Math.min(1, -d * 3)); m.step(dt); m.work(log, -5); secs += dt;
      }
      secs += 12; h.snow.fine.settle(); console.log('>> lane', lane, 'clear', B.driftClear(c).toFixed(0), 'seconds', secs.toFixed(0));
    }
    expect(B.state(c).met).toBe(true); expect(secs).toBeLessThan(420);
    B.check(); if (B.s.on.length) B.handIn('d');
    expect(B.s.done).toBe(1);
    B.tidy((r) => r.uid === c.uid); expect(R.s.rigs.length).toBe(was + 1); // someone is sitting in it
    B.tidy(() => false); expect(R.s.rigs.length).toBe(was);
  });
});
