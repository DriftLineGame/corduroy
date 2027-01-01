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

/**
 * Four puffs of thrown snow on one sheet: a soft cloud with torn edges and fine grains in it.
 * Each fades out well inside its quarter, so shrinking the sheet never lets one leak into the next.
 */
export function puffTex(size = 256): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4), half = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = (x < half ? 0 : 1) + (y < half ? 0 : 2), u = ((x % half) + 0.5) / half - 0.5, v = ((y % half) + 0.5) / half - 0.5;
    const cloud = tfbm(u * 3.2 + 9 + n * 7, v * 3.2 + 9 + n * 5, 64, 5, 211 + n * 17, 0.55), r = Math.hypot(u, v) * 2.25 + (cloud - 0.5) * 1.15;
    const body = Math.max(0, Math.min(1, (1 - r) * 1.35)), rim = Math.max(0, Math.min(1, (0.98 - Math.hypot(u, v) * 2) * 6));
    const grain = Math.max(0, tfbm(u * 34 + 40, v * 34 + 40, 256, 2, 307 + n, 0.6) - 0.62) * 2.2 * Math.min(1, body * 3);
    const k = (y * size + x) * 4, a = Math.min(1, body * body * (3 - 2 * body) * (0.55 + 0.75 * cloud) + grain) * rim;
    d[k] = d[k + 1] = d[k + 2] = d[k + 3] = a * 255;
  }
  const t = finish(d, size); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 1;
  return t;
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
