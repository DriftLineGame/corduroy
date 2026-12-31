import { CELL, HALF, LINK_PATH, N, PATHS, PEAK, ROAD_PATH, RUNS, addRun, makePath, nearest, ratingOf, resetRuns, type Near, type Rating, type RunDef, type RunId } from '../world/layout';
import { Forest } from '../world/forest';
import { zoneOf } from '../world/terrain';
import type { RunScorer, SnowGrid } from '../world/snow';
import { decodeDir } from '../world/snow';

/** About 20 m of a run, as a guest or a report sees it. */
export interface Seg { x: number; z: number; depth: number; bare: number; groomed: number; ice: number; bumps: number; fresh: number; light: number; slope: number }
export interface Condition { depth: number; /** Widest bare patch, metres. */ gap: number; bareAt: [number, number] | null; groomed: number; ice: number; fresh: number; light: number; dark: [number, number] | null; segs: Seg[]; pct: number }
export const MIN_DEPTH = 0.3, MIN_GAP = 3, SEG = 20;
export interface Light { x: number; z: number; r: number }

export interface Plan { ok: boolean; why: string; len: number; drop: number; grade: number; steep: number; rating: Rating; trees: number; cost: number }

/** Everything about the runs that the resort needs to know. */
export class Trails {
  constructor(readonly snow: SnowGrid, readonly forest: Forest, readonly scores: RunScorer) {}

  condition(id: RunId, lights: Light[] = []): Condition {
    const g = this.snow, cells = this.scores.list(id), s = this.scores.metres(id), p = PATHS[id], h = g.terrain.h, n = Math.max(1, Math.ceil(p.len / SEG));
    const segs: Seg[] = [], count = new Uint32Array(n);
    for (let i = 0; i < n; i++) { const j = Math.min(p.n - 1, Math.round(((i + 0.5) / n) * (p.n - 1))), a = Math.max(0, j - 4), b = Math.min(p.n - 1, j + 4), at = (q: number) => g.terrain.height(p.x[q], p.z[q]);
      segs.push({ x: p.x[j], z: p.z[j], depth: 0, bare: 0, groomed: 0, ice: 0, bumps: 0, fresh: 0, light: 0, slope: (at(a) - at(b)) / Math.max(1, p.s[b] - p.s[a]) }); }
    let depth = 0, wide = 0, at: number = -1, done = 0;
    for (let i = 0; i < cells.length; i++) {
      const k = cells[i], q = Math.min(n - 1, (s[i] / p.len * n) | 0), S = segs[q], d = g.depth[k];
      count[q]++; depth += d; S.depth += d;
      if (d < 0.05) { S.bare++; const w = d < 0.05 && g.depth[k + 1] < 0.05 && g.depth[k + N] < 0.05 && g.depth[k + N + 1] < 0.05 ? 4 : 2; if (w > wide) { wide = w; at = k; } }
      if (g.quality[k] >= 128) { S.groomed++; done++; }
      S.ice += g.ice[k]; S.bumps += g.bumps[k]; if (g.density[k] < 210) S.fresh += Math.min(0.6, d * (1 - (g.density[k] - 90) / 150));
    }
    const out: Condition = { depth: depth / Math.max(1, cells.length), gap: wide, bareAt: at < 0 ? null : [(at % N) * CELL - HALF, Math.floor(at / N) * CELL - HALF], groomed: done / Math.max(1, cells.length), ice: 0, fresh: 0, light: 0, dark: null, segs, pct: (done / Math.max(1, cells.length)) * 100 };
    let low = 2;
    segs.forEach((S, i) => {
      const c = Math.max(1, count[i]);
      S.depth /= c; S.bare /= c; S.groomed /= c; S.ice /= c * 255; S.bumps /= c * 255; S.fresh /= c;
      for (const l of lights) { const d = Math.hypot(l.x - S.x, l.z - S.z); if (d < l.r) S.light = Math.max(S.light, Math.min(1, 1.35 * (1 - d / l.r) + 0.15)); }
      out.ice += S.ice / n; out.fresh += S.fresh / n; out.light += S.light / n;
      if (S.light < low) { low = S.light; out.dark = [S.x, S.z]; }
    });
    void h;
    return out;
  }

  /** Every tree that ever stood on a run, from the top down. */
  private readonly start = new Map<RunId, number[]>();
  private trees(id: RunId): number[] {
    let all = this.start.get(id);
    if (all) return all;
    const z = zoneOf(id), f = this.forest, p = PATHS[id], near: Near = { d: 0, s: 0, side: 0, i: 0 }, list: [number, number][] = [];
    for (let i = 0; i < f.n; i++) if (f.run[i] === z) { nearest(p, f.x[i], f.z[i], near); list.push([i, near.s]); }
    all = list.sort((a, b) => a[1] - b[1]).map((v) => v[0]);
    this.start.set(id, all);
    return all;
  }
  /** Trees still standing on a run. */
  brush(id: RunId): number { let n = 0; const g = this.forest.gone; for (const i of this.trees(id)) if (!g[i]) n++; return n; }
  standing(id: RunId): number[] { const g = this.forest.gone; return this.trees(id).filter((i) => !g[i]); }
  /** Share of a run's brush already gone, 0 to 1. */
  cleared(id: RunId): number { const n = this.trees(id).length; return n ? 1 - this.brush(id) / n : 1; }
  cut(i: number): void {
    const f = this.forest;
    if (f.gone[i]) return;
    f.gone[i] = 1;
    if (f.x[i] !== undefined) { const c = Math.floor((f.z[i] + HALF) / Forest.CG) * Forest.CN + Math.floor((f.x[i] + HALF) / Forest.CG); f.canopy[c] = Math.max(0, f.canopy[c] - f.height(i) * 0.42); }
  }

  /** What a run drawn on the map would cost and be like. */
  plan(pts: [number, number][], width: number, tops: [number, number][], ends: [number, number][]): Plan {
    const bad = (why: string): Plan => ({ ok: false, why, len: 0, drop: 0, grade: 0, steep: 0, rating: 'green', trees: 0, cost: 0 });
    if (pts.length < 2) return bad('Add at least one more point');
    const p = makePath(pts), t = this.snow.terrain, y = (i: number) => t.height(p.x[i], p.z[i]), drop = y(0) - y(p.n - 1), grade = drop / p.len;
    let steep = 0, up = 0;
    for (let i = 0; i + 8 < p.n; i += 4) { const g = (y(i) - y(i + 8)) / (p.s[i + 8] - p.s[i]); steep = Math.max(steep, g); if (g < -0.04) up++; }
    const near: Near = { d: 0, s: 0, side: 0, i: 0 }, f = this.forest;
    let trees = 0;
    for (let i = 0; i < f.n; i++) if (!f.gone[i] && !f.run[i]) { if (Math.abs(f.x[i] - p.x[p.n >> 1]) > p.len || Math.abs(f.z[i] - p.z[p.n >> 1]) > p.len) continue; nearest(p, f.x[i], f.z[i], near); if (near.d < width / 2 + 1) trees++; }
    const rating: Rating = steep > 0.5 || grade > 0.38 ? 'black' : steep > 0.32 || grade > 0.25 ? 'blue' : 'green';
    const out: Plan = { ok: false, why: '', len: p.len, drop, grade, steep, rating, trees, cost: Math.round((4000 + p.len * width * 0.9) / 100) * 100 };
    const by = (list: [number, number][], x: number, z: number, r: number) => list.some(([a, b]) => Math.hypot(a - x, b - z) < r);
    if (!by(tops, p.x[0], p.z[0], 46)) out.why = 'Start at the top of a lift';
    else if (p.len < 180) out.why = 'Too short. A run needs at least 180 m';
    else if (!by(ends, p.x[p.n - 1], p.z[p.n - 1], 46) && !this.joins(p.x[p.n - 1], p.z[p.n - 1])) out.why = 'End at the base, or on another run';
    else if (up > 1) out.why = 'Part of it goes uphill';
    else if (steep > 0.95) out.why = 'Part of it is a cliff';
    else { for (let i = 0; i < p.n; i += 6) if (p.z[i] > 200 && Math.abs(p.x[i]) < 160) { out.why = 'It runs into the base area'; return out; } nearest(ROAD_PATH, p.x[p.n - 1], p.z[p.n - 1], near); out.ok = true; }
    return out;
  }
  private joins(x: number, z: number): boolean { const near: Near = { d: 0, s: 0, side: 0, i: 0 }; return RUNS.some((r) => { nearest(PATHS[r.id], x, z, near); return near.d < r.width && near.s > 30; }); }

  /** Put a new run on the mountain. Its trees still have to be cleared. */
  add(r: RunDef): void {
    addRun({ ...r, own: true, overgrown: !r.peak });
    const p = PATHS[r.id], z = zoneOf(r.id), f = this.forest, near: Near = { d: 0, s: 0, side: 0, i: 0 }, zone = this.snow.terrain.zone;
    const seen = new Set<number>();
    for (let i = 0; i < p.n; i++) {
      const R = Math.ceil(r.width / 2 / CELL) + 1, ci = Math.round((p.x[i] + HALF) / CELL), cj = Math.round((p.z[i] + HALF) / CELL);
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const k = (cj + b) * N + ci + a; if (!seen.has(k)) seen.add(k); }
    }
    for (const k of seen) { if (zone[k]) continue; nearest(p, (k % N) * CELL - HALF, Math.floor(k / N) * CELL - HALF, near); if (near.d <= r.width / 2) zone[k] = z; }
    for (let i = 0; i < f.n; i++) if (!f.run[i]) { nearest(p, f.x[i], f.z[i], near); if (near.d < r.width / 2 + 1) f.run[i] = z; }
    this.scores.measure(RUNS[RUNS.length - 1]);
    this.start.delete(r.id);
  }
  /** Open up the second mountain: fell what stands on its runs, under its lift and on the way across. Returns the trees. */
  openPeak(): number[] {
    const f = this.forest, near: Near = { d: 0, s: 0, side: 0, i: 0 }, zones = PEAK.runs.map((r) => zoneOf(r.id)), cut: number[] = [], [bx, bz] = PEAK.lift.bottom, [tx, tz] = PEAK.lift.top, lx = tx - bx, lz = tz - bz;
    for (let i = 0; i < f.n; i++) {
      const x = f.x[i], z = f.z[i]; if (f.gone[i] || x > 10 || z > -240) continue;
      nearest(LINK_PATH, x, z, near);
      const u = Math.max(-0.02, Math.min(1.02, ((x - bx) * lx + (z - bz) * lz) / (lx * lx + lz * lz)));
      if (zones.includes(f.run[i]) || near.d < 9 || Math.hypot(x - bx - lx * u, z - bz - lz * u) < PEAK.lift.corridor || Math.hypot(x - bx, z - bz) < 20 || Math.hypot(x - tx, z - tz) < 24) { this.cut(i); cut.push(i); }
    }
    return cut;
  }
  /** Take out everything the player added, before a new game or a load. */
  reset(): void {
    const zone = this.snow.terrain.zone, f = this.forest;
    for (let k = 0; k < zone.length; k++) if (zone[k] >= 10) zone[k] = 0;
    for (let i = 0; i < f.n; i++) { if (f.gone[i]) f.gone[i] = 0; if (f.run[i] >= 10) f.run[i] = 0; }
    f.shade();
    resetRuns(); this.scores.prune(); this.start.clear();
  }

  /** Lay a finished groom, plow or push on some cells. */
  groom(id: RunId, from: number, to: number, quality: number): void {
    const c = this.scores.list(id), h = this.scores.heads(id), g = this.snow, a = Math.floor(from * c.length), b = Math.min(c.length, Math.ceil(to * c.length));
    // smoothed a few metres at a time, the way a blade does it
    for (let i = a; i < b; i += 48) { const e = Math.min(b, i + 48); if (e - i > 6) g.level(Array.from(c.subarray(i, e)), 0.35, 0.17); }
    for (let i = a; i < b; i++) if (g.depth[c[i]] > 0.05) g.till(c[i], 1, quality * (g.depth[c[i]] < 0.15 ? 0.7 : 1), h[i]);
  }
  /** Which way a cell was groomed, for lines on the map. */
  dir(k: number): number { return decodeDir(this.snow.dir[k]); }
}
export const RATING_NAME: Record<Rating, string> = { green: 'Easy', blue: 'More difficult', black: 'Most difficult' };
export { ratingOf };
