import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { FINE, FineSnow, TILE } from '../world/finesnow';

const { uniform } = TSL;
const RES = 1024, STAGE = 64, GO = 80;
const half = THREE.DataUtils.toHalfFloat;

/**
 * The close-up snow around the machine, 256 m across at 25 cm. The texture wraps like a treadmill:
 * a cell always lands on the same texel, so moving only means filling in what came into view.
 * R is height above the 2 m grid; G is how loose (above 0) or pressed (below 0) the snow is.
 */
export class FineTexture {
  readonly tex: THREE.DataTexture;
  readonly centre = uniform(new THREE.Vector2(1e6, 1e6));
  /** Metres from the centre at which the close-up snow has faded out. */
  readonly reach = (RES * FINE) / 2 - GO * FINE - 1;
  readonly res = RES;
  /** The working blade: middle of its edge, and the way its face looks, on the map. */
  readonly blade = uniform(new THREE.Vector4(1e6, 1e6, 0, 1));
  /** Half its length, metres. */
  readonly bladeHalf = uniform(1);
  private readonly stage: THREE.DataTexture;
  private ci = -1e6; private cj = -1e6;
  private readonly region = new THREE.Box2();
  private readonly at = new THREE.Vector2();

  constructor(private readonly fine: FineSnow) {
    const make = (n: number) => {
      const t = new THREE.DataTexture(new Uint16Array(n * n * 2), n, n, THREE.RGFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      return t;
    };
    this.tex = make(RES);
    this.stage = make(STAGE);
  }

  private fill(): void {
    const d = this.tex.image.data as Uint16Array, i0 = this.ci - RES / 2, j0 = this.cj - RES / 2;
    d.fill(0);
    for (let b = Math.floor(j0 / TILE); b * TILE < j0 + RES; b++) for (let a = Math.floor(i0 / TILE); a * TILE < i0 + RES; a++) {
      const t = this.fine.at(a, b);
      if (!t) continue;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const i = a * TILE + x, j = b * TILE + y, l = y * TILE + x;
        if (i < i0 || j < j0 || i >= i0 + RES || j >= j0 + RES || (!t.h[l] && !t.s[l])) continue;
        const o = ((j & (RES - 1)) * RES + (i & (RES - 1))) * 2;
        d[o] = half(t.h[l]); d[o + 1] = half(t.s[l]);
      }
    }
    this.tex.needsUpdate = true;
  }

  update(renderer: THREE.WebGPURenderer, x: number, z: number): void {
    const f = this.fine, i = FineSnow.cell(x), j = FineSnow.cell(z), D = f.dirty;
    f.eye.a = i >> 5; f.eye.b = j >> 5;
    if (f.all || Math.abs(i - this.ci) > GO || Math.abs(j - this.cj) > GO) {
      this.ci = i; this.cj = j;
      this.centre.value.set(FineSnow.pos(i), FineSnow.pos(j));
      this.fill();
      f.all = false;
    } else if (D.i1 >= D.i0) {
      const i0 = Math.max(D.i0, this.ci - RES / 2), j0 = Math.max(D.j0, this.cj - RES / 2), i1 = Math.min(D.i1, this.ci + RES / 2 - 1), j1 = Math.min(D.j1, this.cj + RES / 2 - 1);
      if ((i1 - i0) * (j1 - j0) > STAGE * STAGE * 12) this.fill();
      else {
        const s = this.stage.image.data as Uint16Array, d = this.tex.image.data as Uint16Array;
        for (let b = j0, h = 0; b <= j1; b += h) {
          const v = b & (RES - 1);
          h = Math.min(STAGE, j1 - b + 1, RES - v);
          for (let a = i0, w = 0; a <= i1; a += w) {
            const u = a & (RES - 1);
            w = Math.min(STAGE, i1 - a + 1, RES - u);
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
              const o = (y * STAGE + x) * 2, p = ((v + y) * RES + u + x) * 2;
              d[p] = s[o] = half(f.h(a + x, b + y)); d[p + 1] = s[o + 1] = half(f.s(a + x, b + y));
            }
            this.stage.needsUpdate = true;
            this.region.min.set(0, 0); this.region.max.set(w, h);
            this.at.set(u, v);
            renderer.copyTextureToTexture(this.stage, this.tex, this.region, this.at);
          }
        }
      }
    }
    f.clean();
  }
}
