import * as THREE from 'three/webgpu';
import { float, fract, fwidth, mix, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { deckAt, isJump, spec, wanted, type Dims, type FeatureKind, type FeatureSpec } from '../resort/park';
import { keepNormals } from './materials';

const C = { sheet: 0xd3dadc, edge: 0x8b9092, paint: 0xd4551f, teal: 0x157f86, frame: 0x24272a };
const tint = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
function painted(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new Float32Array(n * 3); tint.set(color); for (let i = 0; i < n; i++) tint.toArray(c, i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.deleteAttribute('uv'); return q;
}
const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, color: number, sides = 12): THREE.BufferGeometry => {
  const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), sides); return painted(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), color);
};
const ball = (p: THREE.Vector3, r: number, color: number) => painted(new THREE.SphereGeometry(r, 12, 8).translate(p.x, p.y, p.z), color);
const slab = (w: number, t: number, a: THREE.Vector3, b: THREE.Vector3, color: number, drop = 0): THREE.BufferGeometry => { const d = b.clone().sub(a); return painted(new THREE.BoxGeometry(w, t, d.length() + 0.004).rotateX(-Math.atan2(d.y, d.z)).translate((a.x + b.x) / 2, (a.y + b.y) / 2 - t / 2 - drop, (a.z + b.z) / 2), color); };

/** A box or rail of any size, standing on y = 0 with its middle at the origin. The tops match what riders slide on. */
export function steelGeometry(F: FeatureSpec): THREE.BufferGeometry {
  const len = F.up + F.down, parts: THREE.BufferGeometry[] = [], box = F.kind === 'box', V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const at = (t: number) => V(0, deckAt(F, t), (t - 0.5) * len), pts = F.deck!.map(([t]) => at(t)), paint = box || F.kind === 'kink' ? C.paint : C.teal;
  const edge = F.wide / 2;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (!box) { const r = 0.06, p = a.clone().setY(a.y - r), q = b.clone().setY(b.y - r); parts.push(bar(p, q, r, C.edge, 16), ball(q, r, C.edge)); if (i === 1) parts.push(ball(p, r, C.edge)); continue; }
    parts.push(slab(F.wide - 0.06, 0.024, a, b, C.sheet));
    for (const s of [-1, 1]) { const o = V(s * (edge - 0.02), -0.026, 0); parts.push(bar(a.clone().add(o), b.clone().add(o), 0.026, C.edge), ball(b.clone().add(o), 0.026, C.edge)); parts.push(slab(0.03, 0.24, a.clone().setX(s * (edge - 0.045)), b.clone().setX(s * (edge - 0.045)), paint, 0.045)); }
  }
  const ends = [[pts[0], -1], [pts[pts.length - 1], 1]] as const;
  if (box) for (const [p, s] of ends) { parts.push(painted(new THREE.BoxGeometry(F.wide - 0.06, 0.24, 0.03).translate(0, p.y - 0.165, p.z - s * 0.015), paint)); }
  // a rail turns down into the snow at both ends, so nobody can run into it
  else for (const [p, s] of ends) { const r = 0.06, a = V(0, p.y - r, p.z), b = V(0, p.y - r - 0.07, p.z + s * 0.2), c = V(0, p.y - 0.36, p.z + s * 0.33), d = V(0, -0.4, p.z + s * 0.34); parts.push(bar(a, b, r, C.edge, 16), ball(b, r, C.edge), bar(b, c, r, C.edge, 16), ball(c, r, C.edge)); if (c.y > -0.3) parts.push(bar(c, d, r, C.edge, 16)); }
  const n = Math.max(2, Math.round(len / 1.9)) + 1; let last: THREE.Vector3 | null = null;
  for (let i = 0; i < n; i++) {
    const t = (0.6 + ((len - 1.2) * i) / (n - 1)) / len, p = at(t);
    if (box) { const x = edge - 0.08; for (const s of [-1, 1]) parts.push(painted(new THREE.BoxGeometry(0.06, p.y + 0.3, 0.06).translate(s * x, (p.y - 0.36) / 2, p.z), C.frame)); parts.push(painted(new THREE.BoxGeometry(F.wide - 0.1, 0.06, 0.06).translate(0, p.y - 0.28, p.z), C.frame)); continue; }
    const y = p.y - 0.1, k = Math.min(1, 0.5 / Math.max(0.3, p.y)); for (const s of [-1, 1]) parts.push(bar(V(s * (0.34 + (1 - k) * 0.2), -0.35, p.z), V(s * 0.05, y, p.z), 0.03, paint, 10));
    parts.push(bar(V(-0.22, 0.02, p.z), V(0.22, 0.02, p.z), 0.022, paint, 8)); const f = V(0, 0.05, p.z); if (last) parts.push(bar(last, f, 0.018, paint, 8)); last = f;
  }
  return mergeGeometries(parts)!;
}

/** Everything of steel that was designed by the player, in one mesh, and one more for what is being carried. */
export class Built {
  readonly group = new THREE.Group();
  private readonly mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25 });
  private readonly all = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); private readonly held = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  private key = ''; private heldOf: Dims | null = null; private heldKind = '';
  readonly ghost = new Ghost();
  constructor() {
    for (const m of [this.all, this.held]) { m.geometry = steelGeometry(spec({ kind: 'rail' })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.visible = false; this.group.add(m); }
    this.group.add(this.ghost.mesh);
  }
  /** Stand everything on the snow as it is now. */
  place(items: readonly { uid: string; kind: FeatureKind; x: number; z: number; yaw: number; d?: Dims; name?: string }[], skip: string | undefined, y: (x: number, z: number) => number): void {
    const own = items.filter((o) => o.d && !isJump(o.kind) && o.uid !== skip), ends = (o: (typeof own)[number]) => { const F = spec(o), a = Math.sin(o.yaw), b = Math.cos(o.yaw); return [y(o.x - a * F.up, o.z - b * F.up), y(o.x + a * F.down, o.z + b * F.down)]; };
    const key = own.map((o) => `${o.uid}${o.kind}${JSON.stringify(o.d)}${o.x},${o.z},${ends(o).map((v) => v.toFixed(2))}`).join();
    if (key === this.key) return; this.key = key; this.all.visible = own.length > 0; if (!own.length) return;
    this.all.geometry.dispose();
    this.all.geometry = mergeGeometries(own.map((o) => { const F = spec(o), [y0, y1] = ends(o); return steelGeometry(F).applyMatrix4(new THREE.Matrix4().makeRotationY(o.yaw).multiply(new THREE.Matrix4().makeRotationX(Math.atan2(y0 - y1, F.up + F.down))).setPosition(o.x, (y0 + y1) / 2, o.z)); }))!;
  }
  /** Something designed that is being carried to its place. */
  carry(o: { kind: FeatureKind; d?: Dims; x: number; z: number; yaw: number } | null, y: (x: number, z: number) => number): void {
    if (!o?.d || isJump(o.kind)) { this.held.visible = false; return; }
    const F = spec(o), a = Math.sin(o.yaw), b = Math.cos(o.yaw);
    if (this.heldOf !== o.d || this.heldKind !== o.kind) { this.heldOf = o.d; this.heldKind = o.kind; this.held.geometry.dispose(); this.held.geometry = steelGeometry(F); }
    const y0 = y(o.x - a * F.up, o.z - b * F.up), y1 = y(o.x + a * F.down, o.z + b * F.down); this.held.visible = true; this.held.position.set(o.x, (y0 + y1) / 2, o.z); this.held.rotation.set(Math.atan2(y0 - y1, F.up + F.down), o.yaw, 0, 'YXZ');
  }
}

/** The shape a pile of snow should get, as a see-through sheet over the run. Where the real snow is already high enough, the sheet is under it. */
export class Ghost {
  static readonly L = 32; static readonly W = 14;
  readonly mesh: THREE.Mesh; private readonly p: THREE.BufferAttribute; private readonly bad = uniform(0);
  constructor() {
    const { L, W } = Ghost, g = new THREE.PlaneGeometry(1, 1, W, L), m = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this.p = g.attributes.position as THREE.BufferAttribute; this.p.setUsage(THREE.DynamicDrawUsage);
    const t: any = uv().mul(vec3(W / 2, L / 2, 0).xy), f: any = fract(t.sub(0.5)).sub(0.5).abs(), w: any = fwidth(t).max(0.001), line = smoothstep(w.x.mul(1.6), w.x.mul(0.5), f.x).max(smoothstep(w.y.mul(1.6), w.y.mul(0.5), f.y));
    m.colorNode = mix(vec3(0.20, 0.62, 1.0), vec3(1.0, 0.32, 0.10), this.bad).mul(mix(float(0.75), float(1.5), line)); m.opacityNode = mix(float(0.26), float(0.85), line); m.mrtNode = keepNormals();
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 4;
  }
  show(o: { kind: FeatureKind; d?: Dims; x: number; z: number; yaw: number }, bad: boolean, y: (x: number, z: number) => number): void {
    const F = spec(o), { L, W } = Ghost, a = Math.sin(o.yaw), b = Math.cos(o.yaw), half = F.wide / 2 + 1.6, far = half + 2.2;
    for (let j = 0; j <= L; j++) {
      const s = -F.up + ((F.up + F.past) * j) / L, cx = o.x + a * s, cz = o.z + b * s, l = y(cx - b * far, cz + a * far), r = y(cx + b * far, cz - a * far);
      for (let i = 0; i <= W; i++) { const w = ((i / W) * 2 - 1) * half, h = wanted(o, s, w); this.p.setXYZ(j * (W + 1) + i, cx + b * w, l + ((r - l) * (w + far)) / (far * 2) + h + 0.05, cz - a * w); }
    }
    this.p.needsUpdate = true; this.bad.value = bad ? 1 : 0; this.mesh.visible = true;
  }
  hide(): void { this.mesh.visible = false; }
}
