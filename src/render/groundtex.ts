import * as THREE from 'three/webgpu';
import { CELL, HALF, N } from '../world/layout';
import type { SnowGrid } from '../world/snow';
import { Ground, type Terrain } from '../world/terrain';
import { Forest } from '../world/forest';
import { clamp, fbm, vnoise } from '../world/noise';

const STAGE = 64;

/**
 * Mirrors the snow grid into GPU textures. Only the patch that changed is copied,
 * through a small staging texture, so driving never re-uploads the whole mountain.
 */
export class GridTextures {
  /** R is the height of the 2 m grid. G is the average height of the piles on top of it. */
  readonly height: THREE.DataTexture;
  readonly surf: THREE.DataTexture;
  /** RG is the smoothed slope. BA is the step up to the next grid point in x and z, for lighting heaps as they are drawn. */
  readonly slope: THREE.DataTexture;
  readonly ground: THREE.DataTexture;
  readonly shadow: THREE.DataTexture;
  private readonly sh: THREE.DataTexture;
  private readonly ss: THREE.DataTexture;
  private readonly sl: THREE.DataTexture;
  /** Full-width staging strips: height, surface, slope. */
  private readonly long: THREE.DataTexture[];
  private readonly region = new THREE.Box2();
  private readonly at = new THREE.Vector2();
  private first = true;
  private readonly occl: Float32Array;
  private shadowRow = -1;
  private readonly shadowDir = new THREE.Vector3(0, -1, 0);
  private readonly SN = Forest.CN;

  constructor(private readonly snow: SnowGrid, terrain: Terrain, forest: Forest) {
    const f = (d: any, w: number, fmt: any, type: any, filter: any, h = w) => {
      const t = new THREE.DataTexture(d, w, h, fmt, type);
      t.minFilter = t.magFilter = filter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    this.height = f(new Float32Array(N * N * 2), N, THREE.RGFormat, THREE.FloatType, THREE.NearestFilter);
    this.surf = f(new Uint8Array(N * N * 4), N, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    this.slope = f(new Uint16Array(N * N * 4), N, THREE.RGBAFormat, THREE.HalfFloatType, THREE.LinearFilter);
    this.sh = f(new Float32Array(STAGE * STAGE * 2), STAGE, THREE.RGFormat, THREE.FloatType, THREE.NearestFilter);
    this.ss = f(new Uint8Array(STAGE * STAGE * 4), STAGE, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    this.sl = f(new Uint16Array(STAGE * STAGE * 4), STAGE, THREE.RGBAFormat, THREE.HalfFloatType, THREE.LinearFilter);

    this.long = [f(new Float32Array(N * STAGE * 2), N, THREE.RGFormat, THREE.FloatType, THREE.NearestFilter, STAGE), f(new Uint8Array(N * STAGE * 4), N, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter, STAGE), f(new Uint16Array(N * STAGE * 4), N, THREE.RGBAFormat, THREE.HalfFloatType, THREE.LinearFilter, STAGE)];

    // what shows where the snow is thin: heath, rock, asphalt, gravel; alpha is forest shade
    const g = new Uint8Array(N * N * 4);
    this.bare = (i0, j0, i1, j1) => {
    const pal = { [Ground.Grass]: [72, 64, 40], [Ground.Asphalt]: [46, 47, 50], [Ground.Gravel]: [92, 86, 78], [Ground.Rock]: [84, 82, 82] } as Record<number, number[]>;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * N + i, c = pal[terrain.ground[k]];
      const x = i * CELL - HALF, z = j * CELL - HALF;
      const v = 0.72 + 0.5 * vnoise(x / 3.1, z / 3.1, 401) + fbm(x / 17, z / 17, 2, 403) * 0.25;
      const ci = clamp((i * CELL) / Forest.CG - 0.5, 0, Forest.CN - 1.001), cj = clamp((j * CELL) / Forest.CG - 0.5, 0, Forest.CN - 1.001);
      const a = ci | 0, b = cj | 0, u = ci - a, w = cj - b, cn = Forest.CN, ca = forest.canopy;
      const can = (ca[b * cn + a] * (1 - u) + ca[b * cn + a + 1] * u) * (1 - w) + (ca[(b + 1) * cn + a] * (1 - u) + ca[(b + 1) * cn + a + 1] * u) * w;
      g[k * 4] = clamp(c[0] * v, 0, 255); g[k * 4 + 1] = clamp(c[1] * v, 0, 255); g[k * 4 + 2] = clamp(c[2] * v, 0, 255);
      g[k * 4 + 3] = clamp(can / 16, 0, 1) * 255;
    }
    };
    this.bare(0, 0, N - 1, N - 1);
    this.ground = f(g, N, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter);

    this.occl = new Float32Array(this.SN * this.SN);
    for (let j = 0; j < this.SN; j++) for (let i = 0; i < this.SN; i++) this.occl[j * this.SN + i] = terrain.h[Math.min(N - 1, j * 4 + 2) * N + Math.min(N - 1, i * 4 + 2)];
    this.shadow = f(new Uint8Array(this.SN * this.SN * 2).map((_, i) => (i & 1 ? 0 : 255)), this.SN, THREE.RGFormat, THREE.UnsignedByteType, THREE.LinearFilter);
    this.canopy = forest.canopy;
  }
  private readonly canopy: Float32Array;
  private readonly bare: (i0: number, j0: number, i1: number, j1: number) => void;
  /** Some ground was paved or dug up: paint it again. */
  repave(i0: number, j0: number, i1: number, j1: number): void { this.bare(i0, j0, i1, j1); this.ground.needsUpdate = true; }
  /** Told how high the snow stands at every point that changes. */
  tall: ((i: number, j: number, y: number) => void) | null = null;

  private cell(k: number, i: number, j: number, h: Float32Array, s: Uint8Array, l: Uint16Array, o: number): void {
    const g = this.snow, sf = g.surface;
    h[o * 2] = sf[k]; h[o * 2 + 1] = g.fine.mean(i, j);
    this.tall?.(i, j, sf[k] + h[o * 2 + 1] + 2);
    s[o * 4] = g.quality[k];
    s[o * 4 + 1] = g.ice[k];
    s[o * 4 + 2] = g.bumps[k];
    s[o * 4 + 3] = clamp(g.depth[k] / 2, 0, 1) * 255;
    const a = i > 0 ? k - 1 : k, b = i < N - 1 ? k + 1 : k, c = j > 0 ? k - N : k, d = j < N - 1 ? k + N : k;
    l[o * 4] = THREE.DataUtils.toHalfFloat((sf[b] - sf[a]) / ((b - a) * CELL));
    l[o * 4 + 1] = THREE.DataUtils.toHalfFloat((sf[d] - sf[c]) / (((d - c) / N) * CELL));
    l[o * 4 + 2] = THREE.DataUtils.toHalfFloat(sf[b] - sf[k]); l[o * 4 + 3] = THREE.DataUtils.toHalfFloat(sf[d] - sf[k]);
  }

  /** One band of rows a frame after weather, so a storm over the whole hill never stalls the picture. */
  private strip(renderer: THREE.WebGPURenderer): void {
    const b = this.snow.bands.indexOf(1);
    if (b < 0) return;
    this.snow.bands[b] = 0;
    const j0 = b * STAGE, n = Math.min(STAGE, N - j0), H = this.height.image.data as Float32Array, S = this.surf.image.data as Uint8Array, L = this.slope.image.data as Uint16Array;
    for (let j = j0; j < j0 + n; j++) for (let i = 0; i < N; i++) this.cell(j * N + i, i, j, H, S, L, j * N + i);
    const [h, s, l] = this.long;
    (h.image.data as Float32Array).set(H.subarray(j0 * N * 2, (j0 + n) * N * 2)); (s.image.data as Uint8Array).set(S.subarray(j0 * N * 4, (j0 + n) * N * 4)); (l.image.data as Uint16Array).set(L.subarray(j0 * N * 4, (j0 + n) * N * 4));
    h.needsUpdate = s.needsUpdate = l.needsUpdate = true;
    this.region.min.set(0, 0); this.region.max.set(N, n); this.at.set(0, j0);
    renderer.copyTextureToTexture(h, this.height, this.region, this.at);
    renderer.copyTextureToTexture(s, this.surf, this.region, this.at);
    renderer.copyTextureToTexture(l, this.slope, this.region, this.at);
  }

  update(renderer: THREE.WebGPURenderer): void {
    if (!this.first) this.strip(renderer);
    const d = this.snow.dirty, q = this.snow.fine.dirty;
    // the average height of the piles is kept here too, so they stand at any distance
    if (q.i1 >= q.i0) { d.i0 = Math.min(d.i0, Math.max(0, (q.i0 >> 3) - 1)); d.j0 = Math.min(d.j0, Math.max(0, (q.j0 >> 3) - 1)); d.i1 = Math.max(d.i1, Math.min(N - 1, (q.i1 >> 3) + 2)); d.j1 = Math.max(d.j1, Math.min(N - 1, (q.j1 >> 3) + 2)); }
    if (d.i1 < 0) return;
    const i0 = Math.max(0, d.i0 - 1), j0 = Math.max(0, d.j0 - 1), i1 = Math.min(N - 1, d.i1 + 1), j1 = Math.min(N - 1, d.j1 + 1);
    const big = this.first || (i1 - i0 + 1) * (j1 - j0 + 1) > STAGE * STAGE * 6;
    const H = this.height.image.data as Float32Array, S = this.surf.image.data as Uint8Array, L = this.slope.image.data as Uint16Array;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cell(j * N + i, i, j, H, S, L, j * N + i);
    if (big) {
      this.height.needsUpdate = this.surf.needsUpdate = this.slope.needsUpdate = true;
      if (j1 - j0 >= N - 1) this.snow.bands.fill(0);
      this.first = false;
    } else {
      const sh = this.sh.image.data as Float32Array, ss = this.ss.image.data as Uint8Array, sl = this.sl.image.data as Uint16Array;
      for (let bj = j0; bj <= j1; bj += STAGE) for (let bi = i0; bi <= i1; bi += STAGE) {
        const w = Math.min(STAGE, i1 - bi + 1), hh = Math.min(STAGE, j1 - bj + 1);
        for (let j = 0; j < hh; j++) {
          const from = (bj + j) * N + bi, to = j * STAGE;
          sh.set(H.subarray(from * 2, (from + w) * 2), to * 2);
          ss.set(S.subarray(from * 4, (from + w) * 4), to * 4);
          sl.set(L.subarray(from * 4, (from + w) * 4), to * 4);
        }
        this.sh.needsUpdate = this.ss.needsUpdate = this.sl.needsUpdate = true;
        this.region.min.set(0, 0);
        this.region.max.set(w, hh);
        this.at.set(bi, bj);
        renderer.copyTextureToTexture(this.sh, this.height, this.region, this.at);
        renderer.copyTextureToTexture(this.ss, this.surf, this.region, this.at);
        renderer.copyTextureToTexture(this.sl, this.slope, this.region, this.at);
      }
    }
    d.i0 = d.j0 = N;
    d.i1 = d.j1 = -1;
  }

  /** Light towers shine on the snow through this map, so any number of them costs nothing. */
  setLights(list: readonly { x: number; z: number; r: number }[]): void {
    const n = this.SN, out = this.shadow.image.data as Uint8Array, g = Forest.CG;
    for (let k = 1; k < out.length; k += 2) out[k] = 0;
    for (const t of list) {
      const R = Math.ceil((t.r * 1.5) / g), ci = (t.x + HALF) / g - 0.5, cj = (t.z + HALF) / g - 0.5;
      for (let j = Math.max(0, Math.floor(cj) - R); j <= Math.min(n - 1, cj + R); j++) for (let i = Math.max(0, Math.floor(ci) - R); i <= Math.min(n - 1, ci + R); i++) {
        const d = (Math.hypot(i - ci, j - cj) * g) / (t.r * 1.35), v = d < 1 ? (1 - d * d) ** 1.4 : 0, k = (j * n + i) * 2 + 1;
        out[k] = Math.min(255, out[k] + v * 235);
      }
    }
    this.shadow.needsUpdate = true;
  }

  /**
   * Long shadows from ridges and forest, marched on the CPU a few rows at a time.
   * Real shadow maps only reach a couple of hundred metres.
   */
  updateShadow(dir: THREE.Vector3, rows = 24): void {
    const n = this.SN;
    if (this.shadowRow < 0) {
      if (this.shadowDir.distanceToSquared(dir) < 0.0004) return;
      this.shadowDir.copy(dir);
      this.shadowRow = 0;
    }
    const D = this.shadowDir, g = Forest.CG;
    const hl = Math.hypot(D.x, D.z) || 1e-3, dx = D.x / hl, dz = D.z / hl, rise = (Math.max(0.01, D.y) / hl) * g;
    const out = this.shadow.image.data as Uint8Array;
    const end = Math.min(n, this.shadowRow + rows);
    for (let j = this.shadowRow; j < end; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let lit = 1, y = this.occl[k] + 1.2;
      const steps = Math.min(46, Math.ceil(420 / rise));
      for (let s = 1; s <= steps; s++) {
        y += rise;
        const a = Math.round(i + dx * s), b = Math.round(j + dz * s);
        if (a < 0 || b < 0 || a >= n || b >= n) break;
        const q = b * n + a, gnd = this.occl[q], can = this.canopy[q];
        const over = gnd + can * 1.1 - y;
        if (over > 0) {
          // forest lets some light through, ground does not
          lit = Math.min(lit, y < gnd ? 0.02 : 1 - 0.78 * clamp(over / 4, 0, 1));
          if (lit < 0.1) break;
        }
      }
      out[k * 2] = lit * 255;
    }
    this.shadowRow = end >= n ? -1 : end;
    if (end >= n) this.shadow.needsUpdate = true;
  }
}
