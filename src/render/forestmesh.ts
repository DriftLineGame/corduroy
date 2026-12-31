import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { HALF, SIZE } from '../world/layout';
import { Forest } from '../world/forest';
import { image, model } from './assets';
import type { GridTextures } from './groundtex';

const { Fn, attribute, cameraPosition, cameraViewMatrix, atan, cos, float, floor, hash, mix, normalize, positionGeometry, sin, smoothstep, texture, uniform, varying, vec2, vec3, vertexColor, uv, max, mod, normalViewGeometry } = TSL;

const CHUNK = 288;
const CASTERS = 6000;

/** Nearby trees as meshes in two levels of detail, everything else as lit billboards. */
export class ForestMesh {
  readonly group = new THREE.Group();
  private readonly lods: THREE.InstancedMesh[][] = [];
  /** Cards turned to face the light that only cast shadows: sun and moon (layer 1), machine lamps (layer 2). */
  private readonly casters: { geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; r: number }[] = [];
  private readonly centre = uniform(new THREE.Vector2(1e9, 1e9));
  private readonly radius = uniform(70);
  private readonly clearedV = uniform(new THREE.Vector3());
  private readonly mtx = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** Bit n set means run n has been cleared of brush. */
  cleared = 0;
  private stale = true;
  near = 0;

  private constructor(private readonly forest: Forest, private readonly r0: number, private readonly r1: number) {
    this.radius.value = r1;
  }

  static async create(forest: Forest, tex: GridTextures, r0: number, r1: number, msaa: boolean, farShadow: any, lightDir: any): Promise<ForestMesh> {
    const f = new ForestMesh(forest, r0, r1);
    const [glb, col, nrm] = await Promise.all([model('trees'), image('treeColor', true), image('treeNormal', false)]);
    const src = new Map<string, THREE.Mesh>();
    glb.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) src.set(o.name, o as THREE.Mesh); });
    const map = (src.get('tree0_lod0')!.material as THREE.MeshStandardMaterial).map!;
    map.anisotropy = 8;
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    const t = texture(map, uv());
    // needles in the texture are lit as if fully exposed; vertex colour carries crown shade
    mat.colorNode = t.rgb.mul(vertexColor().r.mul(0.95).add(0.05));
    mat.opacityNode = t.a;
    mat.alphaTest = 0.42;
    if (msaa) mat.alphaToCoverage = true;
    mat.normalNode = normalViewGeometry;
    for (let v = 0; v < 5; v++) {
      const row: THREE.InstancedMesh[] = [];
      for (let l = 0; l < 2; l++) {
        const g = src.get(`tree${v}_lod${l}`)!;
        // meshopt stores positions quantised, with the scale on the node
        const geo = g.geometry.clone();
        g.updateWorldMatrix(true, false);
        for (const k of ['position', 'normal']) {
          const a = geo.getAttribute(k) as THREE.BufferAttribute, out = new Float32Array(a.count * 3);
          for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
          geo.setAttribute(k, new THREE.BufferAttribute(out, 3));
        }
        geo.applyMatrix4(g.matrixWorld);
        const m = new THREE.InstancedMesh(geo, mat, l ? 260 : 90);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.count = 0;
        m.castShadow = false;
        m.receiveShadow = true;
        m.frustumCulled = false;
        row.push(m);
        f.group.add(m);
      }
      f.lods.push(row);
    }
    f.buildImpostors(tex, col, nrm, msaa, farShadow);
    f.buildCasters(col, lightDir);
    return f;
  }

  private buildImpostors(tex: GridTextures, col: THREE.Texture, nrm: THREE.Texture, msaa: boolean, farShadow: any): void {
    const fo = this.forest;
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    const A = attribute('tA', 'vec4'), B = attribute('tB', 'vec3');
    const H = B.z.mul(1.05);
    const to = cameraPosition.sub(A.xyz);
    const flat = normalize(vec3(to.x, 0, to.z));
    const right = vec3(flat.z, 0, flat.x.negate());
    const near = A.xz.sub(this.centre).length();
    const c0 = this.clearedV, r = B.y;
    const gone = r.sub(1).abs().lessThan(0.5).select(c0.x, r.sub(2).abs().lessThan(0.5).select(c0.y, r.sub(3).abs().lessThan(0.5).select(c0.z, 0)));
    const show = near.greaterThan(this.radius).select(float(1), float(0)).mul(float(1).sub(gone));
    m.positionNode = Fn(() => {
      const g = positionGeometry;
      // lean the card back a little when seen from above so crowns keep their height
      const w = H.mul(0.5).mul(g.x).mul(show), h = H.mul(g.y).sub(0.4).mul(show);
      return A.xyz.add(right.mul(w)).add(vec3(0, h, 0));
    })();
    const az = atan(to.x, to.z).sub(A.w).div(Math.PI * 2).mul(8);
    const view = varying(mod(floor(az.add(0.5)).add(16), 8));
    const kind = varying(B.x);
    const yaw = varying(A.w);
    const st = vec2(positionGeometry.x.add(0.5).mul(0.98).add(0.01).add(floor(view.add(0.5))).div(8), float(1).sub(float(1).sub(positionGeometry.y).add(floor(kind.add(0.5))).div(5)));
    const c = texture(col, st), n = texture(nrm, st);
    const tint = varying(hash(A.x.mul(3.1).add(A.z.mul(17.7)).add(9000)));
    const shade = mix(0.42, 1.0, smoothstep(0.0, 0.6, positionGeometry.y));
    // each tree carries its own load of snow; the rest shows as dark needles, or a far forest turns to frost
    const lum = c.rgb.dot(vec3(0.3, 0.5, 0.2)), lo = tint.mul(0.24).add(0.10);
    m.colorNode = mix(vec3(0.014, 0.030, 0.023).add(c.rgb.mul(0.10)), c.rgb, smoothstep(lo, lo.add(0.36), lum)).mul(shade);
    m.opacityNode = c.a;
    m.alphaTest = 0.4;
    if (msaa) m.alphaToCoverage = true;
    // baked normals are in the tree's own frame (Blender axes)
    const e = n.xyz.mul(2).sub(1);
    const lx = e.x, ly = e.z, lz = e.y.negate();
    const cs = cos(yaw), sn = sin(yaw);
    const wn = vec3(lx.mul(cs).add(lz.mul(sn)), ly, lz.mul(cs).sub(lx.mul(sn)));
    m.normalNode = normalize(cameraViewMatrix.transformDirection(normalize(wn.add(vec3(0, 0.12, 0)))));
    const base = varying(A.xz);
    const sh = texture(tex.shadow, base.add(HALF).div(SIZE)).r;
    m.receivedShadowNode = Fn(([s]: any) => s.mul(mix(float(1), max(sh, positionGeometry.y.mul(0.55).sub(0.05)), farShadow)));

    const quad = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]);
    const cn = Math.ceil(SIZE / CHUNK);
    const lists: number[][] = Array.from({ length: cn * cn }, () => []);
    for (let i = 0; i < fo.n; i++) lists[Math.min(cn - 1, Math.floor((fo.z[i] + HALF) / CHUNK)) * cn + Math.min(cn - 1, Math.floor((fo.x[i] + HALF) / CHUNK))].push(i);
    for (const ids of lists) {
      if (!ids.length) continue;
      const a = new Float32Array(ids.length * 4), b = new Float32Array(ids.length * 3);
      const box = new THREE.Box3();
      ids.forEach((t, k) => {
        a.set([fo.x[t], fo.y[t], fo.z[t], fo.yaw[t]], k * 4);
        b.set([fo.kind[t], fo.run[t], fo.height(t)], k * 3);
        box.expandByPoint(this.p.set(fo.x[t], fo.y[t], fo.z[t]));
        box.expandByPoint(this.p.set(fo.x[t], fo.y[t] + 20, fo.z[t]));
      });
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(quad, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('tA', new THREE.InstancedBufferAttribute(a, 4));
      g.setAttribute('tB', new THREE.InstancedBufferAttribute(b, 3));
      g.instanceCount = ids.length;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.boundingBox = box;
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildCasters(col: THREE.Texture, lightDir: any): void {
    for (const [layer, r] of [[1, 210], [2, 60]] as const) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      g.setIndex([0, 1, 2, 2, 1, 3]);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(CASTERS * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(CASTERS * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage);
      b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('tA', a);
      g.setAttribute('tB', b);
      g.instanceCount = 0;
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
      const A = attribute('tA', 'vec4'), B = attribute('tB', 'vec3');
      const to = layer === 1 ? lightDir : cameraPosition.sub(A.xyz);
      const flat = normalize(vec3(to.x, 0.0001, to.z));
      const H = B.z.mul(1.05);
      m.positionNode = A.xyz.add(vec3(flat.z, 0, flat.x.negate()).mul(H.mul(0.5).mul(positionGeometry.x))).add(vec3(0, H.mul(positionGeometry.y).sub(0.4), 0));
      const view = varying(mod(floor(atan(to.x, to.z).sub(A.w).div(Math.PI * 2).mul(8).add(0.5)).add(16), 8));
      const kind = varying(B.x);
      const st = vec2(positionGeometry.x.add(0.5).mul(0.98).add(0.01).add(floor(view.add(0.5))).div(8), float(1).sub(float(1).sub(positionGeometry.y).add(floor(kind.add(0.5))).div(5)));
      m.colorNode = TSL.vec4(1, 1, 1, texture(col, st).a); // the shadow pass reads alpha from the colour
      m.alphaTest = 0.4;
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.layers.set(layer);
      this.group.add(mesh);
      this.casters.push({ geo: g, a, b, r });
    }
  }

  setCleared(mask: number): void {
    this.cleared = mask;
    this.clearedV.value.set(mask & 2 ? 1 : 0, mask & 4 ? 1 : 0, mask & 8 ? 1 : 0);
    this.stale = true;
  }

  update(cam: THREE.Vector3): void {
    const c = this.centre.value;
    if (!this.stale && Math.hypot(cam.x - c.x, cam.z - c.y) < 5) return;
    this.stale = false;
    c.set(cam.x, cam.z);
    for (const row of this.lods) for (const m of row) m.count = 0;
    const f = this.forest;
    this.near = 0;
    f.around(cam.x, cam.z, this.r1, this.cleared, (i, dx, dz) => {
      const l = dx * dx + dz * dz < this.r0 * this.r0 ? 0 : 1;
      let m = this.lods[f.kind[i]][l];
      if (m.count >= m.instanceMatrix.count) m = this.lods[f.kind[i]][1];
      if (m.count >= m.instanceMatrix.count) return;
      this.q.setFromAxisAngle(this.up, f.yaw[i]);
      this.mtx.compose(this.p.set(f.x[i], f.y[i], f.z[i]), this.q, this.s.setScalar(f.scale[i]));
      m.setMatrixAt(m.count++, this.mtx);
      this.near++;
    });
    for (const row of this.lods) for (const m of row) {
      m.instanceMatrix.needsUpdate = true;
      m.visible = m.count > 0;
    }
    for (const c of this.casters) {
      const a = c.a.array as Float32Array, b = c.b.array as Float32Array;
      let n = 0;
      f.around(cam.x, cam.z, c.r, this.cleared, (i) => {
        if (n >= CASTERS) return;
        a.set([f.x[i], f.y[i], f.z[i], f.yaw[i]], n * 4);
        b.set([f.kind[i], f.run[i], f.height(i)], n * 3);
        n++;
      });
      c.geo.instanceCount = n;
      c.a.needsUpdate = c.b.needsUpdate = true;
    }
  }
}
