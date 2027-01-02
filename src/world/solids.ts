import { BUILDINGS, GARAGE, WORKSHOP } from './layout';
import type { LiftLine } from './liftline';
import { liftThings } from './liftside';

/** How wide each sign is, metres. */
const SIGN: Record<string, number> = { sign_line: 2.3, sign_wait: 0.86, sign_load: 0.86, sign_unload: 1.05, sign_tips: 1.35, sign_slow: 1.5 };

/** Something solid to bump into: a circle at x, z. */
export interface Post { x: number; z: number; r: number; /** Part of a box or rail, which riders may be on top of. */ low?: boolean }
/** A solid box standing on the ground, turned by rot about its middle. */
export interface Wall { x: number; z: number; w: number; d: number; rot: number; /** Forks can go in. */ pallet?: boolean }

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
    if (b.part === 'lodge') {
      part(b, 0, 7.75, 16.75, 4.9); part(b, 0, 11.0, 3.8, 1.75); // deck and steps
      part(b, -8.62, -0.8, 1.65, 1.65); part(b, 11.75, -1.2, 7.55, 6.6); part(b, 13.95, 2.45, 1.6, 0.7); part(b, 9, 2.3, 1, 0.65); // chimney, rentals wing, its step and its ski rack
      const c = Math.cos(b.rot), s = Math.sin(b.rot); posts.push({ x: b.x - 7 * c + 11 * s, z: b.z + 7 * s + 11 * c, r: 0.06 }); // flag pole
    }
    if (b.part === 'booth') { part(b, 0, 1.95, 5.0, 0.28); part(b, 1.52, -1.85, 1.64, 0.72); } // the counter, and the wood stack behind
    if (b.part === 'booth') for (const x of [-2.82, 2.82]) { const c = Math.cos(b.rot), s = Math.sin(b.rot); posts.push({ x: b.x + x * c + 2.87 * s, z: b.z - x * s + 2.87 * c, r: 0.19 }); } // the porch posts
  }
  // the garage is hollow: machines can use the open bay. Local x runs west once it faces the hill.
  const g = GARAGE, wall = (lx: number, lz: number, w: number, d: number) => { if (!alone) box(g.x - lx, g.z - lz, w, d); };
  wall(0, -6.4, 22, 1.4); // back wall and the shelves on it
  wall(-10.8, 0, 0.5, 14);
  wall(5, 0, 12, 14); // the closed bays are full
  wall(-10.65, 6.9, 1.1, 0.8);
  if (!alone) box(WORKSHOP.x, WORKSHOP.z, WORKSHOP.w, WORKSHOP.d);
  if (!alone) box(46.45, 240.55, 1.35, 1.35); // the stack of pallets
  const s = line.supports, end = s[s.length - 1], low = { x: s[0].x, z: s[0].z, rot: line.heading };
  for (const t of s.slice(1, -1)) posts.push({ x: t.x, z: t.z, r: 0.6 });
  const top = { x: end.x, z: end.z, rot: line.heading + Math.PI };
  for (const o of [low, top]) for (const f of [-2.55, 2.6, 6.6]) posts.push({ x: o.x + Math.sin(o.rot) * f, z: o.z + Math.cos(o.rot) * f, r: 0.55 }); // three legs each
  part(low, -4.7, 4.6, 2.3, 2.5); part(top, 4.7, 4.2, 2.3, 2.5); // the operators' cabins
  for (const t of liftThings(line, !alone).things) {
    if (t.part === 'fence') box(t.x, t.z, 3, 0.12, t.yaw);
    else if (t.part === 'post') posts.push({ x: t.x, z: t.z, r: 0.1 });
    else if (t.part === 'bin') posts.push({ x: t.x, z: t.z, r: 0.3 });
    else if (t.part === 'sign_line') for (const s of [-1.03, 1.03]) posts.push({ x: t.x + s * Math.cos(t.yaw), z: t.z - s * Math.sin(t.yaw), r: 0.12 }); // people walk in under this one
    else if (t.part.startsWith('sign_')) box(t.x, t.z, SIGN[t.part], 0.14, t.yaw);
  }
  return { posts, walls };
}
