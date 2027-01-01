import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { HALF, SIZE } from '../world/layout';
import { Forest } from '../world/forest';
import { image, model } from './assets';
import { keepNormals } from './materials';
import { ROWS, outlines } from './outline';
import type { GridTextures } from './groundtex';
import type { Machine } from '../sim/machines';

const { Fn, If, attribute, dFdx, dFdy, fract, fwidth, cameraPosition, cameraViewMatrix, atan, cos, float, floor, hash, mix, normalize, positionGeometry, sin, smoothstep, texture, uniform, varying, vec2, vec3, vertexColor, uv, max, mod, normalViewGeometry } = TSL;

const CHUNK = 288;
const CASTERS = 6000;
/** How far the view can turn, in radians, before the trees near its edges are picked again. */
const ROOM = 0.3;
/**
 * One version of a tree hands over to the next in two halves of this many metres. Coming closer, the better one first fades in over
 * the plain one, then the plain one fades out behind it. So a tree never switches, and is never see-through.
 */
const SOFT0 = 5, SOFT1 = 11;
/** How far the camera moves before trees are picked again. */
const STEP = 2;

/** Nearby trees as meshes in two levels of detail, everything else as lit billboards. */
export class ForestMesh {
  readonly group = new THREE.Group();
  private readonly lods: THREE.InstancedMesh[][] = [];
  /** The same shapes while they fade in or out. */
  private readonly fades: THREE.InstancedMesh[][] = [];
  /** Cards on their way out as the real tree takes over. */
  private ghosts!: { geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute };
  /** Cards turned to face the light that only cast shadows: sun and moon (layer 1), machine lamps (layer 2). */
  private readonly casters: { geo: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; r: number }[] = [];
  private readonly centre = new THREE.Vector2(1e9, 1e9);
  /** Where each tree sits in the billboard buffers, so it can be taken out. */
  private readonly spot: { b: THREE.InstancedBufferAttribute; k: number }[] = [];
  /** Each machine's place (x, z, heading cos and sin) and size (half width, front, back, way it is going). */
  private readonly at = [0, 1].map(() => uniform(new THREE.Vector4(1e6, 1e6, 1, 0)));
  private readonly size = [0, 1].map(() => uniform(new THREE.Vector4(1, 1, 1, 1)));
  private readonly wide = [0, 1].map(() => uniform(new THREE.Vector4(1, 1, 0, 0)));
  private readonly mtx = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private stale = true;
  /** The way the detailed trees were picked for, and the far trees in blocks. */
  private readonly look = new THREE.Vector3();
  private readonly from = new THREE.Vector2(1e9, 1e9);
  private readonly dir = new THREE.Vector3();
  private readonly far: THREE.Mesh[] = [];
  near = 0;

  private constructor(private readonly forest: Forest, private readonly r0: number, private readonly r1: number) {}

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
    mat.positionNode = f.bend();
    // By its real distance this frame, each instance is drawn solid, drawn fading, or folded away to nothing.
    const away = (attribute('aBase', 'vec4') as any).xz.sub(cameraPosition.xz).length(), bent = mat.positionNode as any, within = (a: number, b: number) => away.greaterThanEqual(a).and(away.lessThan(b));
    const version = (shown: any, fade: any): THREE.MeshStandardNodeMaterial => {
      const q = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
      q.colorNode = mat.colorNode; q.normalNode = mat.normalNode; q.positionNode = shown.select(bent, vec3(0, -1e4, 0));
      if (!fade) { q.opacityNode = t.a; q.alphaTest = 0.42; q.alphaToCoverage = msaa; return q; }
      q.opacityNode = smoothstep(0.42, float(0.42).add(fwidth(t.a).max(0.02)), t.a).mul(varying(fade)); q.transparent = q.forceSinglePass = true; q.alphaTest = 0.004; q.mrtNode = keepNormals();
      return q;
    };
    const mats = [version(within(0, r0 - SOFT0), null), version(within(r0 - 2 * SOFT0, r1 - SOFT1).and(away.greaterThanEqual(r0 - SOFT0)), null)];
    const soft = [version(within(r0 - SOFT0, r0), smoothstep(r0, r0 - SOFT0, away)), version(within(r0 - 2 * SOFT0, r0 - SOFT0).or(within(r1 - SOFT1, r1)), away.lessThan(r0).select(smoothstep(r0 - 2 * SOFT0, r0 - SOFT0, away), smoothstep(r1, r1 - SOFT1, away)))];
    for (let v = 0; v < 5; v++) {
      const row: THREE.InstancedMesh[] = [], ghost: THREE.InstancedMesh[] = [];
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
        for (const fading of [false, true]) {
          const most = l ? (fading ? 260 : 460) : 160, own = geo.clone(), base = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
          for (const k in geo.attributes) own.setAttribute(k, geo.getAttribute(k));
          own.setIndex(geo.index);
          base.setUsage(THREE.DynamicDrawUsage);
          own.setAttribute('aBase', base);
          const m = new THREE.InstancedMesh(own, (fading ? soft : mats)[l], most);
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          m.count = 0;
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          m.renderOrder = 1;
          (fading ? ghost : row).push(m);
          f.group.add(m);
        }
      }
      f.lods.push(row); f.fades.push(ghost);
    }
    f.buildImpostors(tex, col, nrm, msaa, farShadow);
    f.buildCasters(col, lightDir);
    return f;
  }

  /** Saplings are pressed flat under a machine and spring back behind it; branches of bigger trees are pushed aside. */
  private bend(): any {
    return Fn(() => {
      const base = attribute('aBase', 'vec4') as any, p = (TSL.positionLocal as any).toVar();
      for (let k = 0; k < 2; k++) {
        const M = this.at[k] as any, S = this.size[k] as any, W = this.wide[k] as any;
        const local = (x: any, z: any) => { const dx = x.sub(M.x), dz = z.sub(M.y); return vec2(dx.mul(M.z).sub(dz.mul(M.w)), dx.mul(M.w).add(dz.mul(M.z))); };
        // sapling: is its foot under the hull, the blade or the tiller?
        const b = local(base.x, base.z).toVar(), hy = max(p.y.sub(base.y), 0).toVar();
        const half = b.y.greaterThan(S.y.sub(0.9)).select(W.x, b.y.lessThan(S.z.negate().add(1.2)).select(W.y, S.x));
        const gone = smoothstep(half.add(0.7), half, b.x.abs()).mul(smoothstep(S.y.add(0.5), S.y.sub(0.1), b.y)).mul(smoothstep(S.z.add(2.6).negate(), S.z.negate(), b.y)).mul(base.w.lessThan(3.1).select(float(1), float(0))).toVar();
        const lie = hy.mul(gone).mul(0.8).mul(S.w);
        p.assign(vec3(p.x.add(M.w.mul(lie)), p.y.sub(hy.mul(gone).mul(0.94)), p.z.add(M.z.mul(lie))));
        // branch: slide out sideways to the edge of the body
        const q = local(p.x, p.z).toVar();
        const inZ = smoothstep(S.y.add(0.4), S.y.sub(0.4), q.y).mul(smoothstep(S.z.add(0.4).negate(), S.z.negate().add(0.4), q.y));
        const out = max(S.x.sub(q.x.abs()), 0).mul(inZ).mul(smoothstep(3.6, 3.0, p.y.sub(base.y))).mul(base.w.greaterThan(3.1).select(float(1), float(0))).mul(b.x.greaterThan(0).select(float(1), float(-1)));
        const push = out;
        p.assign(vec3(p.x.add(M.z.mul(push)), p.y, p.z.sub(M.w.mul(push))));
      }
      return p;
    })();
  }

  /** Someone on skis or on foot takes the place of the machine furthest away. */
  person(k: number, x: number, z: number, heading: number): void {
    this.at[k].value.set(x, z, Math.cos(heading), Math.sin(heading));
    this.size[k].value.set(0.30, 0.75, 0.55, 1);
    this.wide[k].value.set(0.35, 0.35, 0, 0);
  }

  /** Tell the trees where a machine is. */
  part(k: number, m: Machine): void {
    const b = m.body, h = b.heading, c = Math.cos(h), s = Math.sin(h), cat = m.kind === 'cat' || m.kind === 'mulcher', small = m.kind === 'sled' || m.kind === 'quad' || m.kind === 'forklift', g = m.size;
    this.at[k].value.set(b.p.x, b.p.z, c, s);
    this.size[k].value.set((cat ? 2.05 : small ? 0.62 : 1.1) * g, (cat ? 3.5 : small ? 1.7 : 3.2) * g, (cat ? 4.3 : small ? 1.6 : m.kind === 'blower' ? 2.5 : 2.9) * g, m.speed < -0.2 ? -1 : 1);
    this.wide[k].value.set(cat ? Math.max(2.05 * g, m.blade.spec.half + 0.07) : small ? 0.62 : 1.25 * g, cat ? (m.tiller ? m.tiller.half + 0.07 : 2.1) : small ? 0.5 : 1.1 * g, 0, 0);
  }

  private buildImpostors(tex: GridTextures, col: THREE.Texture, nrm: THREE.Texture, msaa: boolean, farShadow: any): void {
    const fo = this.forest;
    for (const fading of [false, true]) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    const A = attribute('tA', 'vec4'), B = attribute('tB', 'vec3');
    const H = B.z.mul(1.05);
    // most of a square card would be empty, and still cost as much to draw, so each is cut to the shape of its tree
    const wide = TSL.uniformArray(outlines(col.image as CanvasImageSource, 5, 8).flat(), 'float');
    const cutX = positionGeometry.x.mul(wide.element(TSL.int(B.x.add(0.5)).mul(ROWS.length).add(TSL.int(positionGeometry.z.add(0.5)))));
    const to = cameraPosition.sub(A.xyz);
    const flat = normalize(vec3(to.x, 0, to.z));
    const right = vec3(flat.z, 0, flat.x.negate());
    const near = A.xz.sub(cameraPosition.xz).length(), r1 = this.r1;
    const show = (fading ? near.lessThan(r1 - SOFT1).and(near.greaterThan(r1 - 2 * SOFT1)) : near.greaterThanEqual(r1 - SOFT1)).select(float(1), float(0)).mul(float(1).sub(B.y));
    m.positionNode = Fn(() => {
      const g = positionGeometry;
      // lean the card back a little when seen from above so crowns keep their height
      const w = H.mul(0.5).mul(cutX).mul(show), h = H.mul(g.y).sub(0.4).mul(show);
      return A.xyz.add(right.mul(w)).add(vec3(0, h, 0));
    })();
    const az = atan(to.x, to.z).sub(A.w).div(Math.PI * 2).mul(8);
    // one of eight pictures of it, melting into the next as the camera moves round
    const turn = varying(az).add(0.5), part = fract(turn), view = mod(floor(turn).add(16), 8), next = mod(floor(turn).add(part.greaterThan(0.5).select(17, 15)), 8), melt = max(smoothstep(0.78, 1, part), smoothstep(0.22, 0, part)).mul(0.5);
    const kind = varying(B.x);
    const yaw = varying(A.w);
    const st = vec2(varying(cutX).add(0.5).mul(0.98).add(0.01).add(floor(view.add(0.5))).div(8), float(1).sub(float(1).sub(positionGeometry.y).add(floor(kind.add(0.5))).div(5)));
    const s2 = vec2(st.x.add(next.sub(view).div(8)), st.y), gx = dFdx(st), gy = dFdy(st);
    const both = (map: THREE.Texture) => Fn(() => { const v = texture(map, st).toVar(); If(melt.greaterThan(0.002), () => { v.assign(mix(v, (texture(map, s2) as any).grad(gx, gy), melt)); }); return v; })();
    const c = both(col), n = both(nrm);
    const tint = varying(hash(A.x.mul(3.1).add(A.z.mul(17.7)).add(9000)));
    const shade = mix(0.42, 1.0, smoothstep(0.0, 0.6, positionGeometry.y));
    // each tree carries its own load of snow; the rest shows as dark needles, or a far forest turns to frost
    const lum = c.rgb.dot(vec3(0.3, 0.5, 0.2)), lo = tint.mul(0.24).add(0.10);
    m.colorNode = mix(vec3(0.014, 0.030, 0.023).add(c.rgb.mul(0.10)), c.rgb, smoothstep(lo, lo.add(0.36), lum)).mul(shade);
    if (fading) { m.opacityNode = smoothstep(0.4, float(0.4).add(fwidth(c.a).max(0.02)), c.a).mul(varying(smoothstep(r1 - 2 * SOFT1, r1 - SOFT1, near))); m.transparent = m.forceSinglePass = true; m.alphaTest = 0.004; m.mrtNode = keepNormals(); } else { m.opacityNode = c.a; m.alphaTest = 0.4; if (msaa) m.alphaToCoverage = true; }
    // baked normals are in the tree's own frame (Blender axes)
    const e = n.xyz.mul(2).sub(1);
    const lx = e.x, ly = e.z, lz = e.y.negate();
    const cs = cos(yaw), sn = sin(yaw);
    const wn = vec3(lx.mul(cs).add(lz.mul(sn)), ly, lz.mul(cs).sub(lx.mul(sn)));
    m.normalNode = normalize(cameraViewMatrix.transformDirection(normalize(wn.add(vec3(0, 0.12, 0)))));
    const base = varying(A.xz);
    const sh = texture(tex.shadow, base.add(HALF).div(SIZE)).r;
    m.receivedShadowNode = Fn(([s]: any) => s.mul(mix(float(1), max(sh, positionGeometry.y.mul(0.55).sub(0.05)), farShadow)));

    // two corners at each row; z holds the row's number
    const card = new Float32Array(ROWS.flatMap((y, k) => [-0.5, y, k, 0.5, y, k])), face = new Float32Array(ROWS.flatMap(() => [0, 0, 1, 0, 0, 1])), tris = ROWS.slice(1).flatMap((_, k) => [k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3]);
    if (fading) {
      const g = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(900 * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(900 * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', new THREE.BufferAttribute(card, 3)); g.setAttribute('normal', new THREE.BufferAttribute(face, 3)); g.setIndex(tris); g.setAttribute('tA', a); g.setAttribute('tB', b); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.renderOrder = 1; this.group.add(mesh);
      this.ghosts = { geo: g, a, b }; continue;
    }
    const cn = Math.ceil(SIZE / CHUNK);
    const lists: number[][] = Array.from({ length: cn * cn }, () => []);
    for (let i = 0; i < fo.n; i++) lists[Math.min(cn - 1, Math.floor((fo.z[i] + HALF) / CHUNK)) * cn + Math.min(cn - 1, Math.floor((fo.x[i] + HALF) / CHUNK))].push(i);
    for (const ids of lists) {
      if (!ids.length) continue;
      const a = new Float32Array(ids.length * 4), b = new Float32Array(ids.length * 3);
      const box = new THREE.Box3();
      ids.forEach((t, k) => {
        a.set([fo.x[t], fo.y[t], fo.z[t], fo.yaw[t]], k * 4);
        b.set([fo.kind[t], fo.gone[t], fo.height(t)], k * 3);
        box.expandByPoint(this.p.set(fo.x[t], fo.y[t], fo.z[t]));
        box.expandByPoint(this.p.set(fo.x[t], fo.y[t] + 20, fo.z[t]));
      });
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(card, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(face, 3));
      g.setIndex(tris);
      g.setAttribute('tA', new THREE.InstancedBufferAttribute(a, 4));
      const tb = new THREE.InstancedBufferAttribute(b, 3);
      tb.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('tB', tb);
      ids.forEach((t, k) => { this.spot[t] = { b: tb, k }; });
      g.instanceCount = ids.length;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      g.boundingBox = box;
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.far.push(mesh);
    }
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

  /** Trees on their way down, one small mesh each. */
  private readonly falling: { m: THREE.Mesh; t: number; yaw: number; dir: THREE.Vector3; h: number }[] = [];
  /** A tree comes down away from the machine that cut it. */
  fell(i: number, dx: number, dz: number): void {
    if (this.falling.length > 9) return;
    const f = this.forest, src = this.lods[f.kind[i]][0], was = src.material as THREE.MeshStandardNodeMaterial;
    if (!this.plain) { const m = (this.plain = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide })); m.colorNode = was.colorNode; m.opacityNode = was.opacityNode; m.alphaTest = 0.42; m.normalNode = normalViewGeometry; }
    const m = new THREE.Mesh(src.geometry, this.plain), l = Math.hypot(dx, dz) || 1;
    m.position.set(f.x[i], f.y[i], f.z[i]); m.scale.setScalar(f.scale[i]); m.frustumCulled = false; m.receiveShadow = true;
    this.group.add(m);
    this.falling.push({ m, t: 0, yaw: f.yaw[i], dir: new THREE.Vector3(dz / l, 0, -dx / l), h: f.height(i) });
  }
  private plain: THREE.MeshStandardNodeMaterial | null = null;
  /** Returns true for each tree that hits the snow this frame. */
  topple(dt: number, thud: (x: number, y: number, z: number, h: number) => void): void {
    for (let k = this.falling.length - 1; k >= 0; k--) {
      const o = this.falling[k], was = o.t;
      o.t += dt / (0.5 + Math.sqrt(o.h) * 0.36);
      const a = Math.min(1, o.t) ** 2.4 * 1.52;
      o.m.quaternion.setFromAxisAngle(o.dir, a).multiply(this.q.setFromAxisAngle(this.up, o.yaw));
      if (was < 1 && o.t >= 1) thud(o.m.position.x + -o.dir.z * o.h * 0.5, o.m.position.y, o.m.position.z + o.dir.x * o.h * 0.5, o.h);
      if (o.t > 1.15) o.m.position.y -= dt * 0.7; // chewed up and pressed in
      if (o.t > 2.6) { this.group.remove(o.m); this.falling.splice(k, 1); }
    }
  }

  /** Some trees were cut, or a save put them back. Leave ids out to look at every tree. */
  recut(ids?: Iterable<number>): void {
    const f = this.forest, set = (t: number) => { const s = this.spot[t]; if (s && s.b.getY(s.k) !== f.gone[t]) { s.b.setY(s.k, f.gone[t]); s.b.needsUpdate = true; } };
    if (ids) for (const t of ids) set(t); else for (let t = 0; t < f.n; t++) set(t);
    this.stale = true;
  }

  update(camera: THREE.PerspectiveCamera): void {
    const cam = camera.position, c = this.centre, D = camera.getWorldDirection(this.dir), moved = this.stale || Math.hypot(cam.x - c.x, cam.z - c.y) >= 5, went = Math.hypot(cam.x - this.from.x, cam.z - this.from.y) > STEP;
    // Detailed trees are only kept where the camera looks, with room to turn a little before they are picked again.
    const flat = Math.hypot(D.x, D.z), steep = flat < 0.5, turned = this.look.dot(D) < Math.cos(ROOM * 0.6);
    if (!moved && !turned && !went) return;
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(1, camera.aspect)) / Math.max(0.5, flat) + ROOM, least = steep || half > 1.5 ? -2 : Math.cos(half), lx = D.x / (flat || 1), lz = D.z / (flat || 1);
    this.look.copy(D); this.from.set(cam.x, cam.z); this.stale = false;
    if (moved) { c.set(cam.x, cam.z); for (const m of this.far) { const o = m.geometry.boundingSphere!.center; m.renderOrder = 2 + Math.min(1, Math.hypot(o.x - cam.x, o.z - cam.z) / 4000); } }
    for (const row of [...this.lods, ...this.fades]) for (const m of row) m.count = 0;
    const f = this.forest;
    this.near = 0;
    const more = STEP + 0.5, { r0, r1 } = this, G = this.ghosts, ga = G.a.array as Float32Array, gb = G.b.array as Float32Array;
    let ghosts = 0;
    f.around(cam.x, cam.z, this.r1 + more, (i, ex, ez) => {
      const e2 = ex * ex + ez * ez;
      if (e2 > 400 && ex * lx + ez * lz < least * Math.sqrt(e2)) return;
      this.q.setFromAxisAngle(this.up, f.yaw[i]);
      this.mtx.compose(this.p.set(f.x[i], f.y[i], f.z[i]), this.q, this.s.setScalar(f.scale[i]));
      // whatever it could be drawn as before trees are picked again; the graphics chip decides which
      const d = Math.sqrt(e2), k = f.kind[i], put = (m: THREE.InstancedMesh, a: number, b: number) => {
        if (d < a - more || d > b + more || m.count >= m.instanceMatrix.count) return;
        (m.geometry.getAttribute('aBase') as THREE.BufferAttribute).setXYZW(m.count, f.x[i], f.y[i], f.z[i], f.height(i));
        m.setMatrixAt(m.count++, this.mtx);
      };
      put(this.lods[k][0], 0, r0 - SOFT0); put(this.lods[k][1], r0 - SOFT0, r1 - SOFT1); put(this.fades[k][0], r0 - SOFT0, r0);
      if (d < r0 + more) put(this.fades[k][1], r0 - 2 * SOFT0, r0 - SOFT0); else put(this.fades[k][1], r1 - SOFT1, r1);
      if (d > r1 - 2 * SOFT1 - more && d < r1 - SOFT1 + more && ghosts < 900) { ga.set([f.x[i], f.y[i], f.z[i], f.yaw[i]], ghosts * 4); gb.set([k, f.gone[i], f.height(i)], ghosts++ * 3); }
      this.near++;
    });
    G.geo.instanceCount = ghosts;
    for (const [a, n] of [[G.a, 4], [G.b, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, ghosts * n); a.needsUpdate = ghosts > 0; }
    for (const row of [...this.lods, ...this.fades]) for (const m of row) {
      const b = m.geometry.getAttribute('aBase') as THREE.BufferAttribute;
      for (const [a, n] of [[m.instanceMatrix, 16], [b, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * n); a.needsUpdate = m.count > 0; }
      m.visible = m.count > 0;
    }
    if (moved) for (const c of this.casters) {
      const a = c.a.array as Float32Array, b = c.b.array as Float32Array;
      let n = 0;
      f.around(cam.x, cam.z, c.r, (i) => {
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
