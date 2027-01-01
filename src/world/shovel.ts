import { BUILDINGS, WORKSHOP, footprint } from './layout';
import { CELL, HALF } from './layout';
import type { SnowGrid } from './snow';

/** Cells beside the buildings and signs, and the deepest snow that staff leave on each. */
let plan: { k: number[]; most: number[]; x: number[]; z: number[] } | undefined;
function planFor(snow: SnowGrid): NonNullable<typeof plan> {
  if (plan) return plan;
  const found = new Map<number, [number, number, number]>();
  for (const b of [...BUILDINGS, WORKSHOP]) {
    const big = Math.min(b.w, b.d) > 2, reach = big ? 5 : 3, r = Math.hypot(b.w, b.d) / 2 + reach;
    for (let x = b.x - r; x <= b.x + r; x += CELL / 2) for (let z = b.z - r; z <= b.z + r; z += CELL / 2) {
      if (Math.abs(x) > HALF - 4 || Math.abs(z) > HALF - 4) continue;
      const d = footprint(b, x, z); if (d > reach) continue;
      const k = snow.index(x, z), most = (big ? 0.45 : 0.6) + Math.max(0, d) * 0.3, old = found.get(k);
      if (!old || most < old[0]) found.set(k, [most, x, z]);
    }
  }
  plan = { k: [], most: [], x: [], z: [] };
  for (const [k, [m, x, z]] of found) { plan.k.push(k); plan.most.push(m); plan.x.push(x); plan.z.push(z); }
  return plan;
}

/**
 * Staff shovel around the buildings, signs and lamps, so weeks of snow never bury them. Nothing changes within sight of the
 * player's own work: now = true after a jump in time, otherwise only beyond `away` metres of (x, z). Returns the cells lowered.
 */
export function shovelRound(snow: SnowGrid, x: number, z: number, now: boolean, away = 45): number {
  const P = planFor(snow); let n = 0;
  for (let i = 0; i < P.k.length; i++) {
    const over = snow.depth[P.k[i]] - P.most[i];
    if (over < 0.03 || (!now && Math.hypot(P.x[i] - x, P.z[i] - z) < away)) continue;
    snow.cut(P.k[i], over * (now ? 1 : 0.1)); n++;
  }
  return n;
}
