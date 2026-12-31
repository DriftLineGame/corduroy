import { BUILDINGS, GARAGE, WORKSHOP } from './layout';
import type { LiftLine } from './liftline';

/** Something solid to bump into: a circle at x, z. */
export interface Post { x: number; z: number; r: number; /** Part of a box or rail, which riders may be on top of. */ low?: boolean }
/** A solid box standing on the ground, turned by rot about its middle. */
export interface Wall { x: number; z: number; w: number; d: number; rot: number }

/** Everything built that a machine must not pass through. Sizes were measured from the models at bumper height. */
export function baseSolids(line: LiftLine, alone = false): { posts: Post[]; walls: Wall[] } {
  const posts: Post[] = [], walls: Wall[] = [];
  const box = (x: number, z: number, w: number, d: number, rot = 0) => { walls.push({ x, z, w, d, rot }); };
  /** A box given in the local space of something standing at (x, z) and turned by rot. */
  const part = (o: { x: number; z: number; rot: number }, lx: number, lz: number, w: number, d: number) => {
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    box(o.x + lx * c + lz * s, o.z - lx * s + lz * c, w, d, o.rot);
  };
  if (!alone) for (const b of BUILDINGS) {
    if (b.part === 'garage') continue;
    if (b.w < 0.6) { posts.push({ x: b.x, z: b.z, r: 0.2 }); continue; }
    box(b.x, b.z, b.w, b.d, b.rot);
    if (b.part === 'lodge') { part(b, 0, 7.6, 14, 4.4); part(b, 0, 10.2, 4, 1.6); part(b, -9, -1, 1, 2); } // deck, steps, chimney
    if (b.part === 'hut') part(b, 0, 0.2, 4.9, 4.2);
  }
  // the garage is hollow: machines can use the open bay. Local x runs west once it faces the hill.
  const g = GARAGE, wall = (lx: number, lz: number, w: number, d: number) => { if (!alone) box(g.x - lx, g.z - lz, w, d); };
  wall(0, -6.4, 22, 1.4); // back wall and the shelves on it
  wall(-10.8, 0, 0.5, 14);
  wall(5, 0, 12, 14); // the closed bays are full
  wall(-10.65, 6.9, 1.1, 0.8);
  if (!alone) box(WORKSHOP.x, WORKSHOP.z, WORKSHOP.w, WORKSHOP.d);
  const s = line.supports, end = s[s.length - 1], low = { x: s[0].x, z: s[0].z, rot: line.heading };
  for (const t of s.slice(1, -1)) posts.push({ x: t.x, z: t.z, r: 0.6 });
  part(low, 0, 0, 5, 7);
  part(low, -4, 2.5, 3, 3); // motor shed
  part(low, 2.25, -5.25, 1.6, 2.6); // operator's stand
  box(end.x, end.z, 5, 6.4, line.heading);
  return { posts, walls };
}
