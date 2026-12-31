import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { HALF } from '../world/layout';

const { Fn, attribute, float, floor, fract, mix, positionGeometry, sin, smoothstep, step, uniform, varying, vec4, abs, max, hash, vec3, select } = TSL;

import { Stroke } from './strokes';
export { Stroke };

/** Floats per logged segment: left/right edges at both ends (8), type, strength, along0, along1. */
const F = 12;

/**
 * Everything drawn into the snow surface: corduroy, tracks, blade cuts and berms.
 * The log keeps the exact path of each tool, so detail can be redrawn when you drive back
 * to a place or load a save. It is only the fine picture; the snow grid is still the truth.
 */
export class StampLog {
  readonly cap = 60000;
  data = new Float32Array(this.cap * F);
  count = 0;
  /** Next slot when the log wraps. */
  head = 0;
  /** Segments added since the renderer last drew. */
  fresh: number[] = [];

  add(lx0: number, lz0: number, rx0: number, rz0: number, lx1: number, lz1: number, rx1: number, rz1: number, type: Stroke, strength: number, a0: number, a1: number): void {
    const i = this.head, d = this.data, o = i * F;
    d[o] = lx0; d[o + 1] = lz0; d[o + 2] = rx0; d[o + 3] = rz0;
    d[o + 4] = lx1; d[o + 5] = lz1; d[o + 6] = rx1; d[o + 7] = rz1;
    d[o + 8] = type; d[o + 9] = strength; d[o + 10] = a0; d[o + 11] = a1;
    this.head = (i + 1) % this.cap;
    this.count = Math.min(this.cap, this.count + 1);
    this.fresh.push(i);
  }

  clear(): void {
    this.count = this.head = 0;
    this.fresh.length = 0;
  }

  /** Compact copy for saving, centimetre precision. */
  pack(): Int16Array {
    const n = this.count, out = new Int16Array(n * F);
    const start = this.count === this.cap ? this.head : 0;
    for (let i = 0; i < n; i++) {
      const o = ((start + i) % this.cap) * F;
      for (let k = 0; k < 8; k++) out[i * F + k] = Math.round((this.data[o + k] / HALF) * 32000);
      out[i * F + 8] = this.data[o + 8];
      out[i * F + 9] = Math.round(this.data[o + 9] * 1000);
      out[i * F + 10] = Math.round((this.data[o + 10] % 300) * 100);
      out[i * F + 11] = out[i * F + 10] + Math.round((this.data[o + 11] - this.data[o + 10]) * 100);
    }
    return out;
  }

  unpack(p: Int16Array): void {
    this.clear();
    const n = Math.min(this.cap, Math.floor(p.length / F));
    for (let i = 0; i < n; i++) {
      const o = i * F;
      for (let k = 0; k < 8; k++) this.data[o + k] = (p[o + k] / 32000) * HALF;
      this.data[o + 8] = p[o + 8];
      this.data[o + 9] = p[o + 9] / 1000;
      this.data[o + 10] = p[o + 10] / 100;
      this.data[o + 11] = p[o + 11] / 100;
    }
    this.count = n;
    this.head = n % this.cap;
  }
}

const BATCH = 2048;

/** One top-down render target that stamps are drawn into. */
class Layer {
  readonly rt: THREE.RenderTarget;
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
  readonly centre = uniform(new THREE.Vector2(1e9, 1e9));
  readonly span = uniform(1);
  stale = true;

  constructor(readonly res: number, span: number) {
    this.rt = new THREE.RenderTarget(res, res, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false });
    this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter;
    this.span.value = span;
  }

  place(x: number, z: number): void {
    const s = this.span.value / 2;
    this.centre.value.set(x, z);
    this.cam.left = -s; this.cam.right = s; this.cam.top = s; this.cam.bottom = -s;
    this.cam.position.set(x, 5, z);
    this.cam.up.set(0, 0, -1);
    this.cam.lookAt(x, 0, z);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.stale = true;
  }
}

/**
 * Channels: R height offset (m), G position across the tool (m, for ridge phase), B corduroy strength, A tone (-1 dark to 1 light).
 */
export class Stamps {
  readonly near: Layer;
  readonly far: Layer;
  private readonly scene = new THREE.Scene();
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly a: THREE.InstancedBufferAttribute;
  private readonly b: THREE.InstancedBufferAttribute;
  private readonly c: THREE.InstancedBufferAttribute;
  private readonly mesh: THREE.Mesh;
  private readonly clear = new THREE.Color(0, 0, 0);

  constructor(readonly log: StampLog, nearRes: number, nearSpan: number, farRes: number) {
    this.near = new Layer(nearRes, nearSpan);
    this.far = new Layer(farRes, 720);
    this.far.place(-20, -20);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const mk = (n: string) => {
      const at = new THREE.InstancedBufferAttribute(new Float32Array(BATCH * 4), 4);
      at.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, at);
      return at;
    };
    this.a = mk('sA'); this.b = mk('sB'); this.c = mk('sC');
    const m = new THREE.NodeMaterial();
    m.depthTest = m.depthWrite = false;
    m.side = THREE.DoubleSide;
    m.fog = false;
    const A = attribute('sA', 'vec4') as any, B = attribute('sB', 'vec4') as any, C = attribute('sC', 'vec4') as any;
    const p = positionGeometry;
    const l = mix(A.xy, B.xy, p.y), r = mix(A.zw, B.zw, p.y);
    const q = mix(l, r, p.x);
    m.positionNode = Fn(() => vec3(q.x, 0, q.y))() as any;
    const wid = varying(mix(A.xy.sub(A.zw).length(), B.xy.sub(B.zw).length(), p.y));
    const u = varying(p.x);
    const along = varying(mix(C.z, C.w, p.y));
    const type = varying(C.x), str = varying(C.y);
    m.fragmentNode = Fn(() => {
      const across = u.mul(wid);
      const s = u.mul(2).sub(1).toVar();
      const edge = smoothstep(1, 0.86, abs(s));
      const crumb = hash(floor(across.mul(14)).add(floor(along.mul(14)).mul(57.3)));
      // tiller: flat, with ridge phase; the sign of the heading gives alternate passes a different sheen
      const till = vec4(crumb.sub(0.5).mul(0.004), across, max(str.abs(), 0.02), str.sign().mul(0.5));
      // cat track: a bar every 18.5 cm. The trench itself is real snow, pressed by the simulation
      const bar = smoothstep(0.30, 0.42, abs(fract(along.div(0.185)).sub(0.5)).mul(1));
      const belt = smoothstep(0.55, 0.62, abs(fract(u.mul(4)).sub(0.5)).mul(2));
      const cat = vec4(float(-0.004).sub(bar.mul(0.034)).add(belt.mul(0.014)).add(crumb.mul(0.010)).mul(edge).mul(str), 0, 0, bar.mul(-0.5).sub(0.32).mul(str));
      // wheel: narrower, chevron tread
      const chev = step(0.5, fract(along.mul(7).add(abs(s).mul(0.9))));
      const wheel = vec4(float(-0.004).sub(chev.mul(0.018)).add(crumb.mul(0.01)).mul(edge).mul(str), 0, 0, float(-0.38).sub(chev.mul(0.22)).mul(str));
      // blade: scraped smooth with fine drag lines
      const lines = hash(floor(across.mul(22))).mul(0.6).add(hash(floor(across.mul(6))).mul(0.4));
      const blade = vec4(lines.sub(0.5).mul(0.026), 0, 0, lines.mul(0.3).sub(0.32));
      // berm: a rounded, lumpy row left at the blade's end
      const hump = float(1).sub(s.mul(s)).max(0);
      const lump = sin(along.mul(9.7)).mul(0.25).add(sin(along.mul(23.1).add(2)).mul(0.18)).add(crumb.mul(0.5)).add(0.6);
      const berm = vec4(hump.mul(lump).mul(str), 0, 0, crumb.sub(0.55).mul(0.5));
      const ski = vec4(float(-0.03).mul(edge).mul(str), 0, 0, float(-0.22).mul(str));
      return select(type.lessThan(0.5), till, select(type.lessThan(1.5), cat, select(type.lessThan(2.5), wheel, select(type.lessThan(3.5), blade, select(type.lessThan(4.5), berm, ski)))));
    })() as any;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  private draw(renderer: THREE.WebGPURenderer, layer: Layer, ids: Iterable<number>, wipe: boolean): void {
    const d = this.log.data, A = this.a.array as Float32Array, B = this.b.array as Float32Array, C = this.c.array as Float32Array;
    const s = layer.span.value / 2 + 5, cx = layer.centre.value.x, cz = layer.centre.value.y;
    const oldRT = renderer.getRenderTarget(), auto = renderer.autoClear, tm = renderer.toneMapping;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(OLD as any);
    renderer.setRenderTarget(layer.rt);
    renderer.toneMapping = THREE.NoToneMapping;
    if (wipe) {
      renderer.setClearColor(this.clear, 0);
      renderer.clear();
    }
    renderer.autoClear = false;
    let n = 0;
    const flush = () => {
      if (!n) return;
      this.geo.instanceCount = n;
      this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
      renderer.render(this.scene, layer.cam);
      n = 0;
    };
    for (const i of ids) {
      const o = i * F;
      if (Math.abs(d[o] - cx) > s || Math.abs(d[o + 1] - cz) > s) continue;
      A.set(d.subarray(o, o + 4), n * 4);
      B.set(d.subarray(o + 4, o + 8), n * 4);
      C.set(d.subarray(o + 8, o + 12), n * 4);
      if (++n === BATCH) flush();
    }
    flush();
    renderer.autoClear = auto;
    renderer.toneMapping = tm;
    renderer.setClearColor(OLD, alpha);
    renderer.setRenderTarget(oldRT);
  }

  private *all(): Iterable<number> {
    const { count, cap, head } = this.log, start = count === cap ? head : 0;
    for (let i = 0; i < count; i++) yield (start + i) % cap;
  }

  /** Redraw everything on the next update, for example after loading. */
  invalidate(): void {
    this.near.stale = this.far.stale = true;
  }

  update(renderer: THREE.WebGPURenderer, fx: number, fz: number): void {
    const step_ = this.near.span.value / 6;
    const c = this.near.centre.value;
    if (Math.abs(fx - c.x) > step_ || Math.abs(fz - c.y) > step_) {
      const q = this.near.span.value / this.near.res;
      this.near.place(Math.round(fx / q) * q, Math.round(fz / q) * q);
    }
    for (const l of [this.near, this.far]) {
      if (l.stale) this.draw(renderer, l, this.all(), true);
      else if (this.log.fresh.length) this.draw(renderer, l, this.log.fresh, false);
      l.stale = false;
    }
    this.log.fresh.length = 0;
  }
}
const OLD = new THREE.Color();
