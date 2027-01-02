import type { World } from './world';
import { GARAGE } from '../world/layout';
import type { Post, Wall } from '../world/solids';
import { HALL, ceiling, hallSolids } from '../world/hallplan';

/** Saplings under this height bend out of the way; anything taller stops a machine. */
export const BENDS = 3.1;

/** How high buildings count as solid for the camera. */
const ROOF = 7.5;

/** Everything a camera or machine can bump into, looked up near a point. */
export class Obstacles {
  readonly posts: Post[] = [];
  private pool: Post[] = [];
  constructor(private readonly w: World) {}
  /** People in the way indoors, while the player is inside the lodge. Nothing of the mountain counts there. */
  hall: Post[] | null = null;
  /** Guns, hydrants and light towers standing about. */
  more: () => Post[] = () => [];

  /** Tree trunks and lift towers within r metres. Saplings bend instead. */
  near(x: number, z: number, r: number): Post[] {
    const out = this.posts, f = this.w.forest;
    out.length = 0;
    if (this.hall) { out.push(...hallSolids.posts, ...this.hall); return out; }
    let n = 0;
    f.around(x, z, r, (i) => {
      const h = f.height(i);
      if (h < BENDS) return;
      const p = (this.pool[n] ??= { x: 0, z: 0, r: 0 });
      n++;
      p.x = f.x[i]; p.z = f.z[i]; p.r = 0.06 + 0.0145 * h; // the trunk as it is drawn; the boughs bend out of the way
      out.push(p);
    });
    for (const p of this.w.base.posts) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p);
    for (const p of this.more()) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p);
    return out;
  }

  get walls(): Wall[] { return this.w.base.walls; }
  /** Guests' cars, and anything else with sides that comes and goes. */
  cars: (x: number, z: number, out: Wall[]) => void = () => {};

  /** Every box near a place, added to out: buildings, fences, cabins at both lifts, and cars. */
  boxes(x: number, z: number, out: Wall[]): Wall[] {
    if (this.hall) { out.push(...hallSolids.walls); return out; }
    for (const b of [this.w.base, this.w.base2]) if (b) for (const w of b.walls) if (Math.hypot(w.x - x, w.z - z) < 26) out.push(w);
    this.cars(x, z, out);
    return out;
  }

  floor(x: number, z: number): number { return this.hall ? HALL.floor : this.w.snow.height(x, z); }

  /** Is this point inside something a camera must not enter? */
  blocked(x: number, y: number, z: number, pad = 0.35): boolean {
    if (this.hall) return y < HALL.floor + 0.2 || y > ceiling(x) - 0.45 || Math.abs(x - HALL.x) > HALL.w - pad || Math.abs(z - HALL.z) > HALL.d - pad || (x > HALL.x + 6.3 - pad && Math.abs(z - HALL.z - 0.8) < 1.5 + pad);
    if (y < this.w.snow.height(x, z) + pad) return true;
    const base = this.w.terrain.height(x, z);
    if (z > 140 || z < -240) for (const b of this.walls) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx * c - dz * s) < b.w / 2 + pad && Math.abs(dx * s + dz * c) < b.d / 2 + pad && y < base + ROOF) return true;
    }
    // under the garage roof there is a header and rafters
    if (Math.abs(x - GARAGE.x) < GARAGE.w / 2 + 1 && Math.abs(z - GARAGE.z) < GARAGE.d / 2 + 1 && y > base + 3.7 && y < base + ROOF) return true;
    let hit = false;
    const f = this.w.forest;
    f.around(x, z, 3.2, (i, dx, dz) => {
      if (hit) return;
      const h = f.height(i), up = (y - f.y[i]) / h;
      if (up < 1 && Math.hypot(dx, dz) < Math.max(0.3, h * 0.15 * (1 - up)) + pad) hit = true;
    });
    return hit;
  }
}
