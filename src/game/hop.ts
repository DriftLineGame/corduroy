import type { Machine } from '../sim/machines';
import type { Post, Wall } from '../world/solids';

/** Close enough to a machine's side to climb in, metres. */
export const REACH = 1.7;
/** Room a person needs to stand. */
const BODY = 0.34;

/** How far a point is from the edge of a box; negative inside it. */
export function gapTo(o: Wall, x: number, z: number): number {
  const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z, u = Math.abs(dx * c - dz * s) - o.w / 2, v = Math.abs(dx * s + dz * c) - o.d / 2;
  return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
}
/** Distance from a point to the nearest part of a machine. */
export function gap(m: Machine, x: number, z: number): number { let d = 1e9; for (const o of m.solids()) d = Math.min(d, gapTo(o, x, z)); return d; }

/** Where to stand after climbing out: by the driver's door when there is room, else the other side, the back or the front. */
export function door(m: Machine, posts: (x: number, z: number) => Iterable<Post>, walls: Iterable<Wall>, /** What it stands on, such as a trailer. */ on: readonly Wall[] = []): { x: number; z: number; yaw: number } {
  const b = m.body, h = b.heading, s = Math.sin(h), c = Math.cos(h), all = [...walls];
  const near = (x: number, z: number) => { let d = gap(m, x, z); for (const o of on) d = Math.min(d, gapTo(o, x, z)); return d; };
  const free = (x: number, z: number) => gap(m, x, z) > BODY && !all.some((o) => gapTo(o, x, z) < BODY) && ![...posts(x, z)].some((o) => Math.hypot(o.x - x, o.z - z) < o.r + BODY);
  let first: { x: number; z: number; yaw: number } | null = null;
  for (const [side, ahead] of [[1, 0.4], [-1, 0.4], [1, -0.8], [-1, -0.8], [0, -1], [0, 1]] as const) {
    // walk outwards until clear of the machine itself
    for (let d = 0.6; d < 9; d += 0.15) {
      const u = side * d, v = side ? ahead * m.size : ahead * d, x = b.p.x + c * u + s * v, z = b.p.z - s * u + c * v;
      if (near(x, z) < BODY + 0.12) continue;
      // face the machine, so getting back in is one step away
      const o = { x, z, yaw: Math.atan2(b.p.x - x, b.p.z - z) };
      first ??= o;
      if (free(x, z)) return o;
      break;
    }
  }
  return first ?? { x: b.p.x, z: b.p.z, yaw: h };
}
