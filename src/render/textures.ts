import * as THREE from 'three/webgpu';
import { hash2 } from '../world/noise';

/** Value noise that wraps every `period` cells, so textures tile. */
function tnoise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (i: number) => ((i % period) + period) % period;
  const a = hash2(w(ix), w(iy), seed), b = hash2(w(ix + 1), w(iy), seed), c = hash2(w(ix), w(iy + 1), seed), d = hash2(w(ix + 1), w(iy + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function tfbm(x: number, y: number, period: number, oct: number, seed: number, gain = 0.5): number {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++) {
    s += tnoise(x, y, period, seed + i * 13) * a;
    n += a;
    a *= gain;
    x *= 2; y *= 2; period *= 2;
  }
  return s / n;
}

/**
 * Snow surface detail, tiling. R,G: slope. B: height. A: second, softer height used for large drifts.
 */
export function snowDetail(size = 512): THREE.DataTexture {
  const h = new Float32Array(size * size), d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    // wind-packed ripples stretched across the wind, plus crumbly grain
    const warp = tfbm(u * 4, v * 4, 4, 3, 5) * 0.35;
    const rip = tfbm(u * 6 + warp, v * 18 + warp * 3, 6, 1, 9) * 0.6 + tfbm((u + warp * 0.1) * 12, v * 12, 12, 4, 21) * 0.6;
    const grain = tfbm(u * 64, v * 64, 64, 3, 33, 0.7);
    h[y * size + x] = rip * 0.55 + grain * 0.32;
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (y * size + x) * 4;
    d[k] = Math.max(0, Math.min(255, 128 + (at(x + 1, y) - at(x - 1, y)) * 900));
    d[k + 1] = Math.max(0, Math.min(255, 128 + (at(x, y + 1) - at(x, y - 1)) * 900));
    d[k + 2] = Math.max(0, Math.min(255, at(x, y) * 255));
    d[k + 3] = tfbm((x / size) * 5, (y / size) * 5, 5, 5, 71) * 255;
  }
  return finish(d, size);
}

/** Four independent fractal noises for clouds, haze and colour variation. */
export function noiseTex(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (y * size + x) * 4, u = x / size, v = y / size;
    d[k] = tfbm(u * 4, v * 4, 4, 6, 101, 0.55) * 255;
    d[k + 1] = tfbm(u * 8, v * 8, 8, 5, 131, 0.55) * 255;
    d[k + 2] = tfbm(u * 32, v * 32, 32, 3, 151, 0.6) * 255;
    d[k + 3] = hash2(x, y, 171) * 255;
  }
  return finish(d, size);
}

function finish(d: Uint8Array, size: number): THREE.DataTexture {
  const t = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
