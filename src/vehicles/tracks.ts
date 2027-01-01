import * as THREE from 'three/webgpu';

/** Closed belt around a set of wheels (forward, up, radius): the convex hull of their circles. */
export function beltPath(wheels: [number, number, number][]): { f: Float64Array; z: Float64Array; s: Float64Array; len: number; n: number } {
  const pts: [number, number][] = [];
  for (const [f, z, r] of wheels) for (let k = 0; k < 72; k++) {
    const a = (2 * Math.PI * k) / 72;
    pts.push([f + r * Math.cos(a), z + r * Math.sin(a)]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (ps: [number, number][]) => {
    const h: [number, number][] = [];
    for (const p of ps) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(p);
    }
    return h;
  };
  const lo = half(pts), up = half(pts.slice().reverse());
  const ring = [...lo.slice(0, -1), ...up.slice(0, -1)];
  ring.push(ring[0]);
  const n = ring.length, f = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
  ring.forEach((p, i) => {
    f[i] = p[0]; z[i] = p[1];
    if (i) s[i] = s[i - 1] + Math.hypot(f[i] - f[i - 1], z[i] - z[i - 1]);
  });
  return { f, z, s, len: s[n - 1], n };
}

/** Two belts of repeating links that really travel around the wheels. */
export class TrackBelts {
  readonly mesh: THREE.InstancedMesh;
  private readonly path;
  readonly links: number;
  private readonly m = new THREE.Matrix4();
  private readonly pos: THREE.Vector3 = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly X = new THREE.Vector3(1, 0, 0);

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, wheels: [number, number, number][], private readonly trackX: number, pitch: number, width: number) {
    this.path = beltPath(wheels);
    this.links = Math.round(this.path.len / pitch);
    this.mesh = new THREE.InstancedMesh(geo, mat, this.links * 2);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    // plain slabs stand in for the links in the shadow passes
    const slab = new THREE.InstancedMesh(new THREE.BoxGeometry(width, 0.05, pitch), new THREE.MeshBasicNodeMaterial(), this.links * 2);
    slab.instanceMatrix = this.mesh.instanceMatrix;
    slab.castShadow = true;
    slab.frustumCulled = false;
    slab.layers.mask = 0b110;
    this.mesh.add(slab);
    this.update(0, 0);
  }

  /** Distances the left and right belts have run, metres. */
  update(left: number, right: number, sag?: (side: number, f: number) => number): void {
    const p = this.path, step = p.len / this.links;
    for (let side = 0; side < 2; side++) {
      const travel = side ? right : left;
      // rolling forward carries the ground run backward, against the hull's direction
      let d = (((-travel % step) + step) % step);
      let k = 0;
      for (let i = 0; i < this.links; i++, d += step) {
        while (k < p.n - 2 && p.s[k + 1] < d) k++;
        const t = (d - p.s[k]) / (p.s[k + 1] - p.s[k] || 1);
        const f = p.f[k] + (p.f[k + 1] - p.f[k]) * t, z0 = p.z[k] + (p.z[k + 1] - p.z[k]) * t;
        // the run on the snow bends with the wheels that press it down
        const low = sag ? Math.max(0, Math.min(1, (0.42 - z0) / 0.3)) : 0, z = low ? z0 + sag!(side, f) * low : z0;
        const a = Math.atan2(p.z[k + 1] - p.z[k] + (low ? (sag!(side, p.f[k + 1]) - sag!(side, p.f[k])) * low : 0), p.f[k + 1] - p.f[k]);
        // link +Y must point away from the wheels; hull runs counter-clockwise seen from +X... outward is down on the ground run
        this.q.setFromAxisAngle(this.X, -(a + Math.PI));
        this.m.compose(this.pos.set(side ? this.trackX : -this.trackX, z, f), this.q, this.one);
        this.mesh.setMatrixAt(side * this.links + i, this.m);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
