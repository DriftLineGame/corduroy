import { describe, expect, it } from 'vitest';
import { BUILDINGS, LOT, ROAD_PATH, nearest } from '../src/world/layout';
import { BUS, ROUTE, STOP, Shuttle, places } from '../src/game/shuttle';

/** Metres between a point and the sides of the bus, less than nothing inside it. */
const gap = (b: Shuttle, x: number, z: number): number => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = x - b.x, dz = z - b.z; return Math.max(Math.abs(dx * c - dz * s) - BUS.w / 2, Math.abs(dx * s + dz * c) - BUS.d / 2); };
const ride = (due: number, waiting: number, blocked = (_x: number, _z: number, _t: number) => false, each: (b: Shuttle, t: number) => void = () => {}) => {
  const off: [number, number][] = []; let t = 0; const b = new Shuttle((x, z) => blocked(x, z, t)); let was = b.state; const log: string[] = [];
  for (; t < 400; t += 1 / 30) { b.update(1 / 30, Math.max(0, due - off.length), b.state === 'out' ? 0 : waiting, true, (x, z) => off.push([x, z])); if (b.state !== was) log.push(`${b.state}@${t.toFixed(0)}`); if (b.here) each(b, t); if (was === 'out' && b.state === 'away') break; was = b.state; }
  return { off, t, log };
};
describe('the guest bus', () => {
  it('comes up the road, lets everyone off beside the path, and goes home', () => {
    const r = ride(24, 0); console.log(r.log.join(' ')); expect(r.off.length).toBe(24); expect(r.t).toBeLessThan(150);
    for (const [x, z] of r.off) { expect(Math.abs(x - STOP.x)).toBeLessThan(6); expect(z).toBeLessThan(STOP.z - 1.3); expect(z).toBeGreaterThan(239.5); }
  });
  it('never touches a parked car, a lamp or the snow beyond the gravel, and never slides sideways', () => {
    const P = places(), near = { d: 0, s: 0, side: 0, i: 0 }; let at = ''; let car = 9, lamp = 9, off = -9, turn = 0, yaw = NaN, x = 0, z = 0, skid = 0;
    ride(10, 0, undefined, (b) => {
      for (const p of P) for (const [u, v] of [[-0.95, -2.35], [0.95, -2.35], [-0.95, 2.35], [0.95, 2.35], [-0.95, 0], [0.95, 0]]) car = Math.min(car, gap(b, p.x + u, p.z + v));
      for (const l of BUILDINGS) if (l.solid) lamp = Math.min(lamp, gap(b, l.x, l.z) - 0.2);
      for (const u of [-1.25, 1.25]) for (const v of [2.72, -2.55]) { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), a = b.x + s * v + c * u, q = b.z + c * v - s * u; nearest(ROAD_PATH, a, q, near); if (Math.min(near.d - 4, Math.max(Math.abs(a - LOT.x) - LOT.w / 2, Math.abs(q - LOT.z) - LOT.d / 2)) > off) at = `${a.toFixed(1)},${q.toFixed(1)}`; off = Math.max(off, Math.min(near.d - 4, Math.max(Math.abs(a - LOT.x) - LOT.w / 2, Math.abs(q - LOT.z) - LOT.d / 2))); }
      if (!Number.isNaN(yaw)) { const d = b.yaw - yaw; turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); const rx = b.x - Math.sin(b.yaw) * 2.55 - x, rz = b.z - Math.cos(b.yaw) * 2.55 - z; skid = Math.max(skid, Math.abs(rx * Math.cos(b.yaw) - rz * Math.sin(b.yaw))); }
      yaw = b.yaw; x = b.x - Math.sin(yaw) * 2.55; z = b.z - Math.cos(yaw) * 2.55;
    });
    console.log('nearest car', car.toFixed(2), 'post', lamp.toFixed(2), 'wheels past the edge', off.toFixed(2), at, 'turn', turn.toFixed(3), 'skid', skid.toFixed(4));
    expect(car).toBeGreaterThan(0.25); expect(lamp).toBeGreaterThan(0.3); expect(off).toBeLessThan(1.5); expect(turn).toBeLessThan(0.06); expect(skid).toBeLessThan(0.02);
  });
  it('waits for whatever stands in the way, and for people going home', () => {
    const open = ride(5, 0), shut = ride(5, 0, (x, z, t) => t < 60 && Math.hypot(x - 100, z - 242.3) < 3); expect(shut.off.length).toBe(5); expect(shut.t).toBeGreaterThan(open.t + 15);
    const home = ride(0, 6); expect(home.off.length).toBe(0); expect(home.log.length).toBeGreaterThan(2); expect(home.t).toBeGreaterThan(open.t + 20);
  });
  it('has a smooth route', () => { for (let i = 2; i < ROUTE.length; i++) { const a = Math.atan2(ROUTE[i][0] - ROUTE[i - 1][0], ROUTE[i][1] - ROUTE[i - 1][1]), b = Math.atan2(ROUTE[i - 1][0] - ROUTE[i - 2][0], ROUTE[i - 1][1] - ROUTE[i - 2][1]), d = Math.atan2(Math.sin(a - b), Math.cos(a - b)); expect(Math.abs(d)).toBeLessThan(0.35); } });
  it('leaves most places free for cars', () => { const P = places(); expect(P.length).toBeGreaterThan(60); });
});
