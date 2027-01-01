import { ANNEX, CELL, HALF, LOT, LOTS, N, type Box } from '../world/layout';
import { lerp, smooth } from '../world/noise';
import { Ground } from '../world/terrain';
import { FineSnow } from '../world/finesnow';
import type { SnowGrid } from '../world/snow';
import type { Trails } from './trails';

const gapTo = (b: Box, x: number, z: number): number => Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(z - b.z) - b.d / 2);
/** Grid bounds of everything that could ever be paved, with its edges. */
export const PAVED = { i0: Math.floor((52 + HALF) / CELL), j0: Math.floor((162 + HALF) / CELL), i1: Math.ceil((142 + HALF) / CELL), j1: Math.ceil((242 + HALF) / CELL) };

/** Levels and paves the ground north of the parking lot, a strip for every time the lot was made bigger, and puts the hill back for a new game. */
export class Paving {
  private readonly was: { h: number; zone: number; ground: number }[] = [];
  n = 0;
  constructor(private readonly snow: SnowGrid, private readonly trails: Trails) {
    const t = snow.terrain;
    this.each((k) => this.was.push({ h: t.h[k], zone: t.zone[k], ground: t.ground[k] }));
  }
  private each(f: (k: number, x: number, z: number, q: number) => void): void {
    let q = 0;
    for (let j = PAVED.j0; j <= PAVED.j1; j++) for (let i = PAVED.i0; i <= PAVED.i1; i++) f(j * N + i, i * CELL - HALF, j * CELL - HALF, q++);
  }
  /** Lay so many strips. Ones just built are handed over plowed. Returns the trees that had to go. */
  lay(n: number, plowed = false): number[] {
    const t = this.snow.terrain, g = this.snow, from = this.n, now = ANNEX.slice(0, n), cut: number[] = [];
    this.n = now.length; LOTS.length = 0; LOTS.push(LOT, ...now);
    if (!from && !this.n) return cut;
    this.each((k, x, z, q) => {
      const w = this.was[q], d = now.reduce((a, b) => Math.min(a, gapTo(b, x, z)), 1e9);
      // runs the player cut may come near, and keep their own number
      const own = t.zone[k] >= 10 ? t.zone[k] : w.zone;
      t.h[k] = d < 9 ? lerp(w.h, -0.35, smooth(9, 1.5, d)) : w.h;
      t.zone[k] = d < 0 && !own ? 4 : own;
      t.ground[k] = d < 0 ? Ground.Asphalt : d < 2 && w.ground !== Ground.Asphalt ? Ground.Gravel : w.ground;
      if (plowed && d < 1 && now.some((b, i) => i >= from && gapTo(b, x, z) < 1)) { g.depth[k] = Math.min(g.depth[k], 0.05); g.density[k] = Math.max(g.density[k], 420); g.quality[k] = 0; }
      g.touch(k);
    });
    // piles that stood there go too
    if (plowed) for (const b of now.slice(from)) for (let j = FineSnow.cell(b.z - b.d / 2 - 1); j <= FineSnow.cell(b.z + b.d / 2 + 1); j++) for (let i = FineSnow.cell(b.x - b.w / 2 - 1); i <= FineSnow.cell(b.x + b.w / 2 + 1); i++) if (g.fine.h(i, j) || g.fine.s(i, j)) g.fine.set(i, j, 0, 0);
    const f = this.trails.forest;
    for (let i = 0; i < f.n; i++) if (!f.gone[i] && now.some((b) => gapTo(b, f.x[i], f.z[i]) < 5)) { this.trails.cut(i); cut.push(i); }
    return cut;
  }
}

