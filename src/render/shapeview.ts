import * as THREE from 'three/webgpu';
import type { Post, Wall } from '../world/solids';

const MOST = 9000, SIDES = 10, TALL = 1.7;
const POST = [0.2, 0.9, 1], BOX = [1, 0.85, 0.2], MACHINE = [1, 0.4, 0.15], MINE = [0.4, 1, 0.45];

/** Lines round everything that can stop you, for checking that it matches what is drawn. */
export class ShapeView {
  readonly lines: THREE.LineSegments;
  private readonly p = new Float32Array(MOST * 3); private readonly c = new Float32Array(MOST * 3);
  private n = 0;
  constructor(private readonly height: (x: number, z: number) => number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.LineBasicNodeMaterial({ vertexColors: true, toneMapped: false, depthTest: false, transparent: true, opacity: 0.9 });
    this.lines = new THREE.LineSegments(g, m);
    this.lines.frustumCulled = false; this.lines.renderOrder = 50; this.lines.visible = false;
  }
  private put(x: number, y: number, z: number, k: number[]): void {
    if (this.n >= MOST) return;
    this.p.set([x, y, z], this.n * 3); this.c.set(k, this.n * 3); this.n++;
  }
  /** A flat outline, drawn at the snow and at shoulder height, with an upright at each corner. */
  private ring(pts: [number, number][], k: number[]): void {
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], ay = this.height(ax, az) + 0.06, by = this.height(bx, bz) + 0.06;
      for (const t of [0, TALL]) { this.put(ax, ay + t, az, k); this.put(bx, by + t, bz, k); }
      if (pts.length < 6 || i % 3 === 0) { this.put(ax, ay, az, k); this.put(ax, ay + TALL, az, k); }
    }
  }
  private box(w: Wall, k: number[]): void {
    const s = Math.sin(w.rot), c = Math.cos(w.rot);
    this.ring([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = (a * w.w) / 2, z = (b * w.d) / 2; return [w.x + x * c + z * s, w.z - x * s + z * c]; }), k);
  }
  update(posts: Iterable<Post>, boxes: Iterable<Wall>, machines: Iterable<Wall>, mine: Iterable<Wall>): void {
    this.n = 0;
    for (const w of mine) this.box(w, MINE);
    for (const w of machines) this.box(w, MACHINE);
    for (const w of boxes) this.box(w, BOX);
    for (const o of posts) this.ring(Array.from({ length: SIDES }, (_, i) => { const a = (i / SIDES) * Math.PI * 2; return [o.x + Math.sin(a) * o.r, o.z + Math.cos(a) * o.r]; }), POST);
    const g = this.lines.geometry;
    g.setDrawRange(0, this.n); g.getAttribute('position').needsUpdate = true; g.getAttribute('color').needsUpdate = true;
    this.lines.visible = this.n > 0;
  }
}
