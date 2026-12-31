import { follow } from '../sim/autopilot';
import { PATHS, type RunId } from '../world/layout';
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
export { Sound } from '../audio/sound';
