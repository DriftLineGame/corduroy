import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { Spray } from './spray';
import { keepNormals } from './materials';
import type { Sky } from './sky';
import { Forest } from '../world/forest';
import { BUILDINGS, HALF } from '../world/layout';

const { attribute, positionGeometry, sin, cos, uniform, vec3, normalGeometry } = TSL;

export interface Air { wind: number; snow: number; rain: number; temp: number; day: boolean }
interface Ground { height(x: number, z: number): number }
const BIRDS = 7;

/** A raven seen from far off: body, tail and two wings in a few triangles. x across, z ahead. */
function raven(): THREE.BufferGeometry {
  const p = [
    0, 0.05, 0.42, -0.09, 0, 0.1, 0.09, 0, 0.1, // head and neck
    -0.09, 0, 0.1, 0, 0.02, -0.38, 0.09, 0, 0.1, // back
    0, 0.02, -0.34, -0.13, 0, -0.62, 0.13, 0, -0.62, // wedge tail
  ];
  for (const s of [-1, 1]) p.push(s * 0.06, 0.01, 0.16, s * 0.06, 0.01, -0.16, s * 0.42, 0.01, 0.2, s * 0.42, 0.01, 0.2, s * 0.06, 0.01, -0.16, s * 0.44, 0.01, -0.13, s * 0.42, 0.01, 0.2, s * 0.44, 0.01, -0.13, s * 0.86, 0.01, -0.12);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The small things a mountain does by itself: smoke from the lodge, ravens, snow sliding off branches, and plumes blowing off the ridges. */
export class Living {
  readonly smoke: Spray; readonly fall: Spray; readonly plume: Spray;
  readonly birds: THREE.Mesh;
  private readonly B: THREE.InstancedBufferAttribute;
  private readonly t = uniform(0);
  private readonly path: { x: number; z: number; h: number; r: number; w: number; a: number; bob: number }[] = [];
  private readonly ridge: THREE.Vector3[] = [];
  private readonly P = new THREE.Vector3(); private readonly F = new THREE.Vector3();
  private puff = 0; private drop = 3; private gust = 0;
  /** Counts loads of snow that have come off a tree, for tests and for the sound of them. */
  falls = 0;
  onFall?: (x: number, y: number, z: number) => void;

  constructor(sky: Sky, private readonly trees: Forest, private readonly ground: Ground, low: boolean) {
    this.smoke = new Spray(sky, low ? 40 : 70, 0.42, -0.16, 0.45, 3);
    this.fall = new Spray(sky, low ? 50 : 110, 0.5, 3.4, 1.1, 9);
    this.plume = new Spray(sky, low ? 30 : 60, 2.6, 0.12, 0.08, 2.5);
    for (const s of [this.smoke, this.fall, this.plume]) s.mesh.renderOrder = 5;
    const g = new THREE.InstancedBufferGeometry(), b = raven(); g.attributes = b.attributes; g.instanceCount = BIRDS;
    // x, height, z, heading; then flap speed and how far the wings beat
    this.B = new THREE.InstancedBufferAttribute(new Float32Array(BIRDS * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const seed = new THREE.InstancedBufferAttribute(Float32Array.from({ length: BIRDS }, (_, i) => (i * 0.37) % 1), 1);
    g.setAttribute('at', this.B); g.setAttribute('seed', seed);
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x0b0c10, roughness: 0.6, side: THREE.DoubleSide });
    const at: any = attribute('at', 'vec4'), sd: any = attribute('seed', 'float'), q: any = positionGeometry, c: any = cos(at.w), s: any = sin(at.w);
    // a few beats, then a glide with the wings held a little up
    const beat: any = sin(this.t.mul(0.55).add(sd.mul(20))).mul(0.5).add(0.5).smoothstep(0.35, 0.7), up = q.x.abs().mul(sin(this.t.mul(13).add(sd.mul(40))).mul(0.62).mul(beat).add(0.16));
    const turn = (v: any) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
    m.positionNode = turn(vec3(q.x, q.y.add(up), q.z).mul(1.25)).add(at.xyz);
    m.normalNode = (TSL as any).transformNormalToView(turn(normalGeometry as any));
    m.mrtNode = keepNormals();
    this.birds = new THREE.Mesh(g, m); this.birds.frustumCulled = false; this.birds.castShadow = false;
    for (let i = 0; i < BIRDS; i++) this.path.push({ x: i < 4 ? -20 : -130, z: i < 4 ? 150 : 20, h: 42 + i * 5, r: 34 + i * 9, w: (i % 2 ? -1 : 1) * (0.15 + i * 0.008), a: i * 1.9, bob: i });
    this.crest();
  }
  get meshes(): THREE.Object3D[] { return [this.smoke.mesh, this.fall.mesh, this.plume.mesh, this.birds]; }

  /** Points higher than everything near them, where the wind lifts snow off the mountain. */
  private crest(): void {
    const all: [number, number, number][] = [];
    for (let z = -HALF + 90; z < HALF - 90; z += 30) for (let x = -HALF + 90; x < HALF - 90; x += 30) {
      const y = this.ground.height(x, z); let top = true;
      for (let a = 0; a < 8 && top; a++) if (this.ground.height(x + Math.cos(a * 0.785) * 70, z + Math.sin(a * 0.785) * 70) > y + 1) top = false;
      if (top) all.push([x, y, z]);
    }
    all.sort((a, b) => b[1] - a[1]);
    for (const [x, y, z] of all.slice(0, 14)) this.ridge.push(new THREE.Vector3(x, y, z));
  }

  /** A load of snow slides off a tree: a soft burst from the branches, and powder that follows it down. */
  shake(i: number, much = 1): void {
    const T = this.trees, h = T.height(i), n = Math.round(22 * much);
    for (let k = 0; k < n; k++) {
      const up = 0.35 + Math.random() * 0.4, a = Math.random() * 6.28, r = (1 - up) * h * 0.34;
      this.P.set(T.x[i] + Math.cos(a) * r, T.y[i] + h * up, T.z[i] + Math.sin(a) * r);
      this.fall.emit(this.P, 0, -1.2 - Math.random() * 1.5, 0, 0.34 + Math.random() * 0.4, 0.5, 2.3, 0.6);
    }
    this.falls++; this.onFall?.(T.x[i], T.y[i] + h * 0.4, T.z[i]);
  }

  /** near is a machine at work, which shakes the trees it passes. */
  update(dt: number, cam: THREE.Camera, air: Air, near: { x: number; z: number; speed: number } | null): void {
    this.t.value += dt;
    const C = cam.position, L = BUILDINGS.find((b) => b.part === 'lodge')!;
    // the lodge's stove burns from autumn to spring, harder in the cold
    const cold = Math.min(1, Math.max(0, (9 - air.temp) / 16));
    if (cold > 0 && Math.hypot(C.x - L.x, C.z - L.z) < 420 && (this.puff -= dt) < 0) {
      this.puff = 0.24 - cold * 0.08;
      const c = Math.cos(L.rot), s = Math.sin(L.rot), lx = -8.62, lz = -0.8 + (Math.random() < 0.5 ? -0.28 : 0.28);
      this.P.set(L.x + lx * c + lz * s, this.ground.height(L.x, L.z) + 11.4, L.z - lx * s + lz * c);
      this.smoke.emit(this.P, air.wind * 0.5, 1.1, air.wind * 0.28, 0.24, 0.15 + cold * 0.13, 8, 0.12);
    }
    // wind and warmth bring snow down; so does a heavy machine close by
    if ((this.drop -= dt) < 0) {
      this.drop = 0.5;
      cam.getWorldDirection(this.F);
      const x = C.x + this.F.x * (16 + Math.random() * 40) + (Math.random() - 0.5) * 40, z = C.z + this.F.z * (16 + Math.random() * 40) + (Math.random() - 0.5) * 40;
      const odds = 0.05 + Math.min(0.3, air.wind * 0.02) + (air.temp > 1 ? 0.14 : 0);
      if (Math.random() < odds) { const i = this.nearest(x, z, 14); if (i >= 0) this.shake(i); }
      if (near && Math.abs(near.speed) > 1 && Math.random() < 0.35) { const i = this.nearest(near.x, near.z, 9); if (i >= 0) this.shake(i, 0.7); }
    }
    // dry snow streams off the crests in a strong wind
    if (air.wind > 5 && air.temp < 0 && air.rain === 0 && this.ridge.length && (this.gust -= dt) < 0) {
      this.gust = 0.5 / Math.min(4, air.wind / 5);
      const p = this.ridge[Math.floor(Math.random() * this.ridge.length)];
      if (p.distanceToSquared(C) > 120 ** 2) { this.P.copy(p); this.P.y += 2; this.plume.emit(this.P, air.wind * 0.75, 0.4, air.wind * 0.45, 6, Math.min(0.3, air.wind * 0.02), 8, 10); }
    }
    this.smoke.update(dt); this.fall.update(dt); this.plume.update(dt);
    // ravens sit out the night and the storms
    const out = air.day && air.wind < 11 && air.snow < 0.4 && air.rain < 0.3;
    this.birds.visible = out;
    if (!out) return;
    const a = this.B.array as Float32Array;
    for (let i = 0; i < BIRDS; i++) {
      const p = this.path[i]; p.a += p.w * dt;
      const x = p.x + Math.cos(p.a) * p.r, z = p.z + Math.sin(p.a) * p.r * 1.5, s = Math.sign(p.w);
      a[i * 4] = x; a[i * 4 + 1] = this.ground.height(p.x, p.z) + p.h + Math.sin(p.a * 1.7 + p.bob) * 5; a[i * 4 + 2] = z;
      a[i * 4 + 3] = Math.atan2(-Math.sin(p.a) * s, Math.cos(p.a) * 1.5 * s);
    }
    this.B.needsUpdate = true;
  }

  /** The closest standing tree to a point, within reach. */
  private nearest(x: number, z: number, reach: number): number {
    const T = this.trees, G = Forest.BG, n = Forest.BN; let best = -1, d = reach * reach;
    const i0 = Math.max(0, Math.floor((x - reach + HALF) / G)), i1 = Math.min(n - 1, Math.floor((x + reach + HALF) / G)), j0 = Math.max(0, Math.floor((z - reach + HALF) / G)), j1 = Math.min(n - 1, Math.floor((z + reach + HALF) / G));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const b = j * n + i; for (let k = T.bucketStart[b]; k < T.bucketStart[b + 1]; k++) { const t = T.bucketItems[k]; if (T.gone[t] || T.height(t) < 6) continue; const q = (T.x[t] - x) ** 2 + (T.z[t] - z) ** 2; if (q < d) { d = q; best = t; } } }
    return best;
  }
}
