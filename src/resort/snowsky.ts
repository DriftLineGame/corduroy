import { clamp } from '../world/noise';
import { N } from '../world/layout';
import { FRESH, type SnowGrid } from '../world/snow';
import { TILE } from '../world/finesnow';
import type { Now } from './weather';

/** Weather waiting to be laid on the hill. Mass is in kg per square metre, which is also millimetres of water. */
interface Load { snow: number; density: number; melt: number; settle: number; ice: number; thaw: number }
const none = (): Load => ({ snow: 0, density: FRESH, melt: 0, settle: 0, ice: 0, thaw: 0 });

/**
 * Lays snowfall, thaw and frost on the real snow grid. Hours of weather are added up, then swept over the
 * hill a few rows at a time, so a storm never makes a frame late. Skipping ahead sweeps everything at once.
 */
export class SnowSky {
  private wait = none();
  private now: Load | null = null;
  private row = 0;
  private tiles: number[] = [];
  /** How wet the snow is, 0 to 1. Wet snow that freezes turns to ice. */
  soaked = 0;
  /** Metres of new snow since marks in the snow were last wiped. */
  buried = 0;
  /** Set when enough new snow has fallen to hide every track. */
  onBuried?: () => void;

  constructor(readonly g: SnowGrid) {}
  reset(): void { this.wait = none(); this.now = null; this.row = 0; this.tiles.length = 0; this.soaked = this.buried = 0; }

  /** Add some hours of one kind of weather. sun is 0 to 1. */
  add(w: Now, hours: number, sun: number): void {
    const L = this.wait, warm = Math.max(0, w.temp), fall = (w.snow / 100) * hours;
    if (fall > 0) {
      // snow near freezing lands heavy, cold snow lands light
      const den = clamp(FRESH + (w.temp + 6) * 9, 75, 190), kg = fall * FRESH;
      L.density = (L.density * L.snow + den * kg) / (L.snow + kg);
      L.snow += kg; this.buried += fall;
    }
    L.melt += (warm * 0.13 + w.rain * (w.temp > 0 ? 0.22 : 0.02) + (w.temp > -2 ? sun * 0.24 * (w.temp + 2) * 0.25 : 0)) * hours;
    L.settle += (0.011 + warm * 0.012 + w.rain * 0.03 + Math.min(0.02, Math.max(0, w.wind - 8) * 0.003)) * hours;
    const wet = this.soaked;
    this.soaked = clamp(this.soaked + (warm * 0.05 + (w.temp > 0 ? w.rain * 0.25 : 0)) * hours - (w.temp < 0 ? 0.10 : 0) * hours, 0, 1);
    if (w.temp < -1.5 && wet > 0) L.ice += Math.min(wet, 0.10 * hours) * 210;
    // rain on a frozen hill glazes it
    if (w.temp <= 0 && w.rain > 0) L.ice += w.rain * 13 * hours;
    if (warm > 0) L.thaw += Math.min(1, warm * 0.06 * hours);
  }

  /** Is there enough waiting to be worth a sweep? */
  private due(): boolean { const L = this.wait; return L.snow > 0.6 || L.melt > 0.7 || L.settle > 0.05 || L.ice > 14; }
  get busy(): boolean { return !!this.now; }

  private begin(): boolean {
    if (this.now || !this.due()) return !!this.now;
    this.now = this.wait; this.wait = none(); this.row = 0;
    if (this.now.snow > 0.3) { this.g.fine.settle(); this.tiles = [...this.g.fine.tiles.keys()]; }
    return true;
  }
  /** One frame's share of the work. */
  step(rows = 48): void {
    if (!this.begin()) return;
    const L = this.now!, g = this.g, end = Math.min(N, this.row + rows);
    for (let k = this.row * N, e = end * N; k < e; k++) this.cell(k, L);
    if (this.tiles.length) this.fill(L, Math.ceil(this.tiles.length / Math.max(1, (N - this.row) / rows)));
    g.sweep(this.row, end - 1);
    this.row = end;
    if (end >= N) this.end();
  }
  private end(): void {
    this.now = null; this.g.version++;
    if (this.buried > 0.09) { this.buried = 0; this.onBuried?.(); }
  }
  /** Everything at once, after skipping time. */
  flush(): void {
    while (this.now) this.step(N);
    const L = this.wait;
    if (L.snow + L.melt + L.settle + L.ice > 0.01) { if (!this.due()) L.settle += 0.05; while (this.begin()) this.step(N); }
  }
  /** Only some cells. For fast simulations without a picture. */
  only(cells: Uint32Array): void {
    const L = this.wait; this.wait = none();
    for (let i = 0; i < cells.length; i++) this.cell(cells[i], L);
    this.g.version++; this.buried = 0;
  }

  private cell(k: number, L: Load): void {
    // it snows more and melts less high on the second mountain
    const g = this.g, D = g.depth, R = g.density, y = g.terrain.h[k], up = y > 200 ? Math.min(1, (y - 200) / 200) : 0, melt = L.melt * (1 - 0.45 * up), snow = L.snow * (1 + 0.4 * up);
    let d = D[k], den = R[k];
    if (L.settle > 0 && den < 330 && d > 0.02) {
      const nd = den + (330 - den) * Math.min(0.9, L.settle);
      d *= den / nd; den = nd;
    }
    if (melt > 0 && d > 0) {
      // dense snow holds out better than its weight alone: less air, less surface
      const kg = d * den, left = Math.max(0, kg - melt * (den > 400 ? 0.8 : 1));
      if (left < 2) { d = 0.005; den = 300; } else { den = Math.min(560, den + melt * 1.2); d = left / den; }
    }
    if (L.snow > 0) {
      const dh = snow / L.density, kg = d * den + snow, q = g.quality[k];
      d += dh; den = kg / d;
      if (q) g.quality[k] = q * (1 - Math.min(1, dh * 9));
      if (g.ice[k]) g.ice[k] = g.ice[k] * (1 - Math.min(1, dh * 14));
      if (g.bumps[k]) g.bumps[k] = g.bumps[k] * (1 - Math.min(1, dh * 3));
    }
    if (L.ice > 0) g.ice[k] = Math.min(235, g.ice[k] + L.ice);
    if (L.thaw > 0) { g.ice[k] = g.ice[k] * (1 - Math.min(0.9, L.thaw)); g.quality[k] = g.quality[k] * (1 - Math.min(0.5, L.thaw * 0.10)); }
    D[k] = d; R[k] = den; g.surface[k] = g.terrain.h[k] + d;
  }

  /** New snow fills ruts and softens piles. */
  private fill(L: Load, n: number): void {
    const F = this.g.fine, keep = Math.exp(-(L.snow / L.density) * 7), C = TILE * TILE;
    for (; n > 0 && this.tiles.length; n--) {
      const key = this.tiles.pop()!, t = F.tiles.get(key);
      if (!t) continue;
      let big = 0;
      for (let l = 0; l < C; l++) { t.h[l] *= keep; t.s[l] *= t.s[l] < 0 ? keep * keep : keep; const a = Math.abs(t.h[l]); if (a > big) big = a; }
      if (big < 0.012) F.drop(key);
    }
    F.all = true;
  }
}

/** What a day of people sliding over a run does to it. */
export function traffic(g: SnowGrid, cells: Uint32Array, riders: number, temp: number): void {
  if (riders <= 0) return;
  const q = Math.exp(-riders * 0.0011), scrape = riders * 0.000018, ice = temp < -4 ? riders * 0.022 : 0;
  let j0 = N, j1 = 0;
  for (let i = 0; i < cells.length; i++) {
    const k = cells[i], j = (k / N) | 0;
    if (j < j0) j0 = j; if (j > j1) j1 = j;
    g.quality[k] = g.quality[k] * q;
    g.bumps[k] = Math.min(210, g.bumps[k] + riders * 0.05 * (0.6 + ((k * 7919) % 100) / 125));
    if (ice) g.ice[k] = Math.min(170, g.ice[k] + ice);
    if (g.density[k] < 400) { const d = g.density[k], nd = d + (400 - d) * (1 - q); g.depth[k] *= d / nd; g.density[k] = nd; }
    g.depth[k] = Math.max(0.005, g.depth[k] - scrape);
    g.surface[k] = g.terrain.h[k] + g.depth[k];
  }
  if (cells.length) g.sweep(j0, j1);
  g.version++;
}
