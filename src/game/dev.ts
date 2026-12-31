import { follow } from '../sim/autopilot';
import { PATHS, nearest, type RunId } from '../world/layout';
import type { Game } from './game';

/**
 * Helpers for the test scripts in tools/play. Only loaded in development or with ?test in the address.
 * Drives the current machine along a run faster than real time, through the same physics the player uses.
 */
export function drive(g: Game, run: RunId, secs: number, offset = 0, pace = 1, dir = 1): number {
  const m = g.machines[g.at], h = 1 / 120;
  let s = 0;
  for (let i = 0; i < secs / h; i++) {
    if (i % 6 === 0) { s = follow(m, PATHS[run], offset, pace, dir); if (dir > 0 && s > PATHS[run].len - 5) break; }
    m.step(h);
    if (i % 3 === 0) { const p = m.body.p; m.collide(g.ob.near(p.x, p.z, 7), g.ob.walls); }
    m.work(g.world.log, g.temp);
  }
  g.playSeconds += secs;
  return s;
}
/** Stand the current machine on a run, s metres from the top. */
export function put(g: Game, run: RunId, s: number, offset = 0, up = false): void {
  const p = PATHS[run], i = Math.min(p.n - 2, Math.floor((s / p.len) * (p.n - 1)));
  const dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz);
  g.machines[g.at].place(p.x[i] - (dz / l) * offset, p.z[i] + (dx / l) * offset, Math.atan2(dx, dz) + (up ? Math.PI : 0));
  g.mcam.reset();
}
/** Put the current skier or snowboarder on a run, s metres from the top, at a speed in m/s. */
export function stand(g: Game, run: RunId, s: number, speed = 0, offset = 0): void {
  const p = PATHS[run], i = Math.min(p.n - 2, Math.floor((s / p.len) * (p.n - 1))), who = g.who!, dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz);
  who.sim.place(p.x[i] - (dz / l) * offset, p.z[i] + (dx / l) * offset, Math.atan2(dx, dz));
  const n = who.ski!.n;
  who.sim.v.set((dx / l) * speed, 0, (dz / l) * speed); who.sim.v.addScaledVector(n, -who.sim.v.dot(n));
  who.settle(); g.rcam.reset();
}
/** Ski linked turns down a run through the game's own step, so camera, pose, spray and tracks all run. Returns metres down. */
export function turns(g: Game, run: RunId, secs: number, o: { wide?: number; beat?: number; tuck?: number; brake?: number; each?: (t: number) => void } = {}): number {
  const p = PATHS[run], k = g.who!.ski!, h = 1 / 60, near = { d: 0, s: 0, side: 0, i: 0 }, live = g as any;
  for (let t = 0; t < secs; t += h) {
    nearest(p, k.p.x, k.p.z, near);
    const i = Math.min(p.n - 2, Math.floor(((near.s + 6) / p.len) * (p.n - 1))), to = Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]);
    const want = to + Math.sin((t * Math.PI) / (o.beat ?? 1.7)) * (o.wide ?? 0.75) + Math.max(-0.5, Math.min(0.5, near.side * 0.05)), d = Math.atan2(Math.sin(want - k.facing), Math.cos(want - k.facing));
    Object.assign(k.controls, { steer: Math.max(-1, Math.min(1, -d * 2.2)), push: k.speed < 4 ? -1 : 0, tuck: o.tuck ?? 0, brake: o.brake ?? 0 });
    o.each?.(t);
    live.simulate(h); live.judge(h); live.place(h);
  }
  return near.s;
}
export { Sound } from '../audio/sound';
