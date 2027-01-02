import type { Post, Wall } from './solids';

/**
 * Inside the lodge. Plan numbers are metres from the middle of the room, x to the right as you come in and f towards the front door,
 * and are the same ones tools/blender/hall.py builds from. The room stands where the lodge does, so the map never jumps.
 */
export const HALL = { x: -38, z: 223, floor: 0.95, w: 7.7, d: 4.9, top: 7.9, eave: 3.2 };
/** A spot in the room, on the map. */
export const spot = (x: number, f: number): [number, number] => [HALL.x - x, HALL.z - f];
export const TABLES: [number, number][] = [[-5.9, 3.35], [-3.1, 3.35], [-2.9, 0.75], [3.0, 3.35], [5.9, 3.35], [3.0, 0.75], [5.7, 0.75]];
/** Every chair: where it stands, 1 if it faces the door, and the aisle behind it. */
export const CHAIRS: { x: number; f: number; s: number; aisle: number }[] = TABLES.flatMap(([x, f]) => [-0.45, 0.45].flatMap((dx) => [1, -1].map((s) => ({ x: x + dx, f: f - s * 0.68, s, aisle: f > 2 ? (s > 0 ? 2.08 : 4.52) : s > 0 ? -0.72 : 2.08 }))));
export const COUNTER = { x0: -3.5, x1: 4.5, f: -2.0, back: -2.8, till: 3.9 };
/** Where you come in, where people line up, and where the staff stand. */
export const DOOR_IN = { x: 0, f: 3.9 }; export const LINE = (i: number): [number, number] => [3.55 - i * 0.78, -1.25 + (i % 2) * 0.06]; export const CLERK: [number, number] = [3.75, -3.15]; export const STOVE: [number, number] = [-0.3, -3.62];
/** Outside the front door. */
export const PORCH: [number, number] = [-38, 210.2];
/** Shelves in the store room, for cases of food: x, f, height. */
export const SHELVES: [number, number, number][] = [0.14, 0.74, 1.34].flatMap((y) => [0, 1, 2, 3].flatMap((i) => [0, 1].map((k) => [7.34, -4.24 + i * 0.45, y + k * 0.275] as [number, number, number])));

/** Everything in the room that stops you. */
export const hallSolids = (() => {
  const walls: Wall[] = [], posts: Post[] = [], { w, d } = HALL, box = (x: number, f: number, wide: number, deep: number) => { const [a, b] = spot(x, f); walls.push({ x: a, z: b, w: wide, d: deep, rot: 0 }); }, post = (x: number, f: number, r: number) => { const [a, b] = spot(x, f); posts.push({ x: a, z: b, r }); };
  box(0, d + 1, 2 * w + 4, 2); box(0, -d - 1, 2 * w + 4, 2); box(-w - 1, 0, 2, 2 * d + 4); box(w + 1, 0, 2, 2 * d + 4);
  box((COUNTER.x0 + COUNTER.x1) / 2, -2.4, COUNTER.x1 - COUNTER.x0, 0.84); box(0.55, -4.48, 8.5, 0.8); box(5.0, -4.05, 0.14, 1.74); box(7.34, -3.55, 0.66, 1.8); // counter, stoves, store room
  box(-7.1, -0.8, 1.3, 2.9); box(-7.3, 1.28, 0.72, 0.62); box(-5.9, -4.68, 1.5, 0.4); box(-7.35, -3.3, 0.46, 1.4); // hearth, wood, bench, bins
  for (const [x, f] of TABLES) box(x, f, 1.88, 0.86);
  for (const c of CHAIRS) post(c.x, c.f - c.s * 0.05, 0.2);
  post(-5.0, 0.45, 0.42); post(-5.0, -2.05, 0.42); post(-5.55, -0.8, 0.4); post(-7.1, 4.3, 0.24); post(7.1, 1.95, 0.24);
  return { walls, posts };
})();
/** In the room, with room to spare. */
export const inHall = (x: number, z: number): boolean => Math.abs(x - HALL.x) < HALL.w + 0.5 && Math.abs(z - HALL.z) < HALL.d + 0.5;
/** Height of the roof over a place. */
export const ceiling = (x: number): number => HALL.floor + HALL.top - (Math.abs(x - HALL.x) * (HALL.top - HALL.eave)) / HALL.w;
