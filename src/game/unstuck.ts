import { HALF } from '../world/layout';
import type { Post, Wall } from '../world/solids';
import { gapTo } from './hop';

/** What the search needs to know about the world. */
export interface Around {
  posts(x: number, z: number, r: number): Iterable<Post>;
  /** Buildings, fences, cars, and every machine but the one being moved. */
  boxes(x: number, z: number): readonly Wall[];
  height(x: number, z: number): number;
}
/** Steepest ground to be put down on, rise over run. */
const STEEP = 0.5;

/** Can something r metres round stand here, clear of everything and not on a cliff? */
export function clear(w: Around, x: number, z: number, r: number): boolean {
  if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return false;
  const y = w.height(x, z);
  if (!Number.isFinite(y) || y < 1) return false; // not in the sea
  const d = Math.max(1, r), sx = (w.height(x + d, z) - w.height(x - d, z)) / (2 * d), sz = (w.height(x, z + d) - w.height(x, z - d)) / (2 * d);
  if (Math.hypot(sx, sz) > STEEP) return false;
  for (const o of w.posts(x, z, r + 2)) if (Math.hypot(o.x - x, o.z - z) < o.r + r) return false;
  for (const o of w.boxes(x, z)) if (gapTo(o, x, z) < r) return false;
  return true;
}

/**
 * The nearest open place. It looks in wider and wider rings, then tries places that are kept open, nearest first.
 * It always answers: if even those are taken, the last of them is given anyway.
 */
export function openSpot(w: Around, x: number, z: number, r: number, kept: readonly (readonly [number, number])[], from = 0, far = 45): { x: number; z: number; near: boolean } {
  if (Number.isFinite(x + z)) for (let d = from; d <= far; d += Math.max(0.8, r * 0.35)) {
    const n = d ? Math.max(6, Math.ceil((Math.PI * 2 * d) / Math.max(0.9, r * 0.5))) : 1;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; if (clear(w, px, pz, r)) return { x: px, z: pz, near: true }; }
  }
  const by = [...kept].sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z));
  for (const [kx, kz] of by) for (let d = 0; d <= 24; d += 3) for (let i = 0; i < (d ? 8 : 1); i++) { const a = (i / 8) * Math.PI * 2, px = kx + Math.sin(a) * d, pz = kz + Math.cos(a) * d; if (clear(w, px, pz, r)) return { x: px, z: pz, near: false }; }
  const [lx, lz] = by[0] ?? [33, 200];
  return { x: lx, z: lz, near: false };
}
