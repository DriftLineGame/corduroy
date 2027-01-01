import { GROOMED_AT, type RunScorer, type SnowGrid } from '../world/snow';
import { CELL, HALF, N, PATHS, nearest, type Near, type RunId } from '../world/layout';

/** Where the next stripe should go: metres to the side of the middle of the run, and which way to drive it. */
export interface Lane { off: number; down: boolean; x: number; z: number; yaw: number; /** Share of it that still needs grooming. */ left: number }

/** The stripe with the most left to groom, from whichever end of the run is closer. */
export function nextLane(snow: SnowGrid, scorer: RunScorer, id: RunId, width: number, half: number, from: { x: number; z: number }): Lane | null {
  const p = PATHS[id], cells = scorer.list(id), near: Near = { d: 0, s: 0, side: 0, i: 0 }, edge = Math.max(0, width / 2 - half), steps = Math.max(1, Math.round(edge * 2)), need = new Float32Array(steps + 1), all = new Float32Array(steps + 1);
  for (let n = 0; n < cells.length; n++) {
    const k = cells[n], x = (k % N) * CELL - HALF, z = Math.floor(k / N) * CELL - HALF;
    nearest(p, x, z, near);
    const o = near.d * near.side, todo = snow.quality[k] / 255 < GROOMED_AT ? 1 : 0;
    for (let i = 0; i <= steps; i++) if (Math.abs(o - (-edge + (i / steps) * edge * 2)) <= half) { all[i]++; need[i] += todo; }
  }
  // an edge lane is worth a little more: it leaves no thin strip over
  let best = -1, v = 0;
  for (let i = 0; i <= steps; i++) { const w = need[i] * (1 + 0.04 * Math.abs((i / steps) * 2 - 1)); if (w > v) { v = w; best = i; } }
  if (best < 0 || need[best] / Math.max(1, all[best]) < 0.04) return null;
  nearest(p, from.x, from.z, near);
  const down = near.s < p.len / 2, off = -edge + (best / steps) * edge * 2;
  // the foot of Lantern runs past the ski line, so a pass up starts where the run is open
  const s = down ? 12 : p.len - 40, i = Math.min(p.n - 2, Math.max(0, Math.round((s / p.len) * (p.n - 1)))), dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz);
  return { off, down, x: p.x[i] - (dz / l) * off, z: p.z[i] + (dx / l) * off, yaw: Math.atan2(dx, dz) + (down ? 0 : Math.PI), left: need[best] / Math.max(1, all[best]) };
}

/** One stretch of work on a run or the lot, for the summary at the end. */
export interface Round { id: string; secs: number; metres: number; clean: number; before: string; done: boolean }
const KEY = 'corduroy.bests';
export function best(id: string): number { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')[id]; return Number.isFinite(v) ? v : 0; } catch { return 0; } }
/** Keeps a time if it is the fastest. Returns true when it beat an older one. */
export function beat(id: string, secs: number): boolean {
  const was = best(id);
  if (was && was <= secs) return false;
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), [id]: Math.round(secs) })); } catch { /* private browsing */ }
  return was > 0;
}
export const minutes = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
