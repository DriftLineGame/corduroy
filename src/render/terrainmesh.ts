import * as THREE from 'three/webgpu';
import { TSL, type Node } from './tsl';
import { BASE_ALT, HALF, N, SIZE } from '../world/layout';
import type { Terrain } from '../world/terrain';
import type { GridTextures } from './groundtex';
import type { Stamps } from './stamps';
import type { FineTexture } from './finetex';
import type { Sky } from './sky';

const { Fn, If, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dot, float, floor, fract, fwidth, int, ivec2, max, min, mix, normalize, vec4, positionGeometry, positionWorld, pow, smoothstep, step, texture, textureLoad, uniform, varyingProperty, vec2, vec3, hash, sin } = TSL;

const GRID = 16; // quads along a patch
const ROOT = 256;
const LEVELS = 8; // patches of 2, 4, ... 256 m
/** How many of its own sizes away each patch is used, finest first. The middle ones reach further, so banks keep their edges a long way off. */
const RANGE = [3.6, 3.6, 3.8, 5, 6.2, 5.4, 4.6, 4];
const MAXP = 1600;
/** The blade counts as this much further away than it is, so only the snow right round it gets the smallest triangles. */
const TOOL = 3;
/** How far the front of a blade is from the line of its edge. */
const FACE = 0.1;
const BC = 16; // cell of the height bounds used for culling

export interface GroundOptions { minLevel: number; sparkle: boolean; micro: boolean }

/** Shared snow shading: takes world position, returns slope, colour, roughness and sparkle. */
export class Ground {
  readonly mesh: THREE.Mesh;
  readonly outer: THREE.Mesh;
  readonly ocean: THREE.Mesh;
  readonly material: THREE.MeshStandardNodeMaterial;
  private readonly inst: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;
  private readonly eye = uniform(new THREE.Vector3());
  /** A second place that needs small triangles: the blade at work. */
  private readonly tool = uniform(new THREE.Vector3(0, 1e6, 0));
  /** Seconds, for drifting snow. */
  readonly time = uniform(0);
  /** How strongly the long-distance shadow map applies; zero at night so lamps are not dimmed. */
  readonly farShadow = uniform(1);
  /** Light towers switched on, 0 to 1. */
  readonly towers = uniform(0);
  private readonly lo: Float32Array;
  private readonly hi: Float32Array;
  private readonly bn = SIZE / BC;
  private readonly frustum = new THREE.Frustum();
  private readonly pm = new THREE.Matrix4();
  private readonly box = new THREE.Box3();
  patches = 0;

  /** Snow piled up at a grid point: the part of the hill it stands on has to count as that tall, or it is left out of the picture. */
  raise(i: number, j: number, y: number): void {
    const bn = this.bn, k = Math.min(bn - 1, j >> 3) * bn + Math.min(bn - 1, i >> 3);
    if (y > this.hi[k]) this.hi[k] = y;
    if (y - 2.6 < this.lo[k]) this.lo[k] = y - 2.6; // ground that was dug out
  }

  constructor(terrain: Terrain, tex: GridTextures, stamps: Stamps, fine: FineTexture, detail: THREE.Texture, noise: THREE.Texture, sky: Sky, private readonly opt: GroundOptions) {
    // height bounds
    const bn = this.bn;
    this.lo = new Float32Array(bn * bn).fill(1e9);
    this.hi = new Float32Array(bn * bn).fill(-1e9);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = terrain.h[j * N + i];
      const a = Math.min(bn - 1, i >> 3), b = Math.min(bn - 1, j >> 3), k = b * bn + a;
      this.lo[k] = Math.min(this.lo[k], h - 0.3);
      this.hi[k] = Math.max(this.hi[k], h + 3);
    }

    const g = (this.geo = new THREE.InstancedBufferGeometry());
    const pos = new Float32Array((GRID + 1) ** 2 * 3), idx: number[] = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) pos.set([i, 0, j], (j * (GRID + 1) + i) * 3);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const a = j * (GRID + 1) + i, b = a + 1, c = a + GRID + 1, d = c + 1;
      // flip diagonals in a checker so slopes do not all lean one way
      if ((i + j) & 1) idx.push(a, c, b, b, c, d);
      else idx.push(a, c, d, a, d, b);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 4), 4);
    this.inst.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPatch', this.inst);

    const nearC = stamps.near.centre, nearS = stamps.near.span, nearT = stamps.near.rt.texture;
    const farC = stamps.far.centre, farS = stamps.far.span, farT = stamps.far.rt.texture;
    const nUV = (xz: Node) => { const p = xz.sub(nearC).div(nearS); return vec2(p.x.add(0.5), p.y.add(0.5)); };
    const fUV = (xz: Node) => { const p = xz.sub(farC).div(farS); return vec2(p.x.add(0.5), p.y.add(0.5)); };
    const inside = (uv: Node, m: number) => smoothstep(0, m, min(min(uv.x, uv.y), min(float(1).sub(uv.x), float(1).sub(uv.y))));

    /** Bilinear height by hand: 32-bit float textures cannot be filtered everywhere. */
    const heightAt = (xz: Node): Node => {
      const gp = clamp(xz.add(HALF).div(2), 0, N - 1.001);
      const f = floor(gp), t = gp.sub(f);
      const ix = int(f.x), iz = int(f.y);
      const L = (a: number, b: number) => textureLoad(tex.height, ivec2(ix.add(a), iz.add(b)), int(0)).rg;
      const p = L(0, 0).toVar(), q = L(1, 0).toVar(), r = L(0, 1).toVar(), s = L(1, 1).toVar(), m = mix(mix(p, q, t.x), mix(r, s, t.x), t.y);
      // height, height of the piles on it evened out over two metres, and the slope of those
      return vec4(m.x, m.y, mix(q.y.sub(p.y), s.y.sub(r.y), t.y).div(2), mix(r.y.sub(p.y), s.y.sub(q.y), t.x).div(2));
    };

    // piles, windrows and ruts: real snow from the simulation, 25 cm cells
    const pUV = (xz: Node) => xz.add(HALF).div(0.25).add(0.5).div(fine.res);
    const close = (xz: Node) => { const p = xz.sub(fine.centre).abs(); return smoothstep(fine.reach, fine.reach - 24, max(p.x, p.y)); };
    // a blade is a clean edge that 25 cm cells cannot follow: beside it, read the snow a little further from the face
    const beside = (xz: Node, front: Node) => {
      const p = xz.sub(fine.blade.xy), n = fine.blade.zw, a = dot(p, n), u = p.x.mul(n.y).sub(p.y.mul(n.x)).abs();
      const move = a.greaterThan(FACE + 0.01).or(front.greaterThan(0.12).and(a.greaterThan(-0.5))).select(max(float(0.34).sub(a), 0), a.greaterThan(-0.44).select(float(-0.44).sub(a), 0));
      return xz.add(n.mul(move).mul(step(u, fine.bladeHalf)));
    };
    /**
     * The same snow through a soft cubic filter. Straight lines between 25 cm cells show as facets on a bank;
     * this rounds them. The 2 m grid goes through it too, so what the two share still cancels.
     */
    const soft = (xz: Node, shown: Node): Node => {
      const g = xz.add(HALF).div(0.25), i = floor(g), t = g.sub(i), t2 = t.mul(t), t3 = t2.mul(t);
      const w0 = float(1).sub(t).pow(3).div(6), w1 = t3.mul(3).sub(t2.mul(6)).add(4).div(6), w3 = t3.div(6), w2 = float(1).sub(w0).sub(w1).sub(w3);
      const ga = w0.add(w1).toVar(), gb = w2.add(w3).toVar(), pa = i.sub(1).add(w1.div(ga)).mul(0.25).sub(HALF).toVar(), pb = i.add(1).add(w3.div(gb)).mul(0.25).sub(HALF).toVar();
      const at = (x: Node, z: Node) => { const q = vec2(x, z), hh = heightAt(q); return vec3(hh.x, texture(fine.tex, pUV(q)).level(0).rg.mul(shown)); };
      return mix(mix(at(pb.x, pb.y), at(pa.x, pb.y), ga.x), mix(at(pb.x, pa.y), at(pa.x, pa.y), ga.x), ga.y);
    };
    // 1 on the heap in front of the blade, 0 behind it
    const heapSide = varyingProperty('float', 'vHeapSide');
    // slope of the piles further off, where they are drawn from the 2 m average
    const banks = varyingProperty('vec2', 'vBanks');
    const LUMP = 1 / 1.3;
    const m = (this.material = new THREE.MeshStandardNodeMaterial({ metalness: 0, name: 'snow' }));
    const P = attribute('aPatch', 'vec4');
    const reach = TSL.uniformArray(RANGE, 'float'), from = TSL.uniformArray(RANGE.map((r, i) => ((RANGE[Math.max(0, i - 1)] / 2 + Math.SQRT2) / r) + 0.003), 'float');
    m.positionNode = Fn(() => {
      const size = P.z;
      const cell = size.div(GRID);
      const gi = positionGeometry.xz;
      const w0 = P.xy.add(gi.mul(cell));
      const h0 = heightAt(w0).x;
      const at0 = vec3(w0.x, h0, w0.y), dist = min(at0.sub(this.eye).length(), at0.sub(this.tool).length().add(TOOL));
      const range = size.mul(reach.element(int(P.w.add(0.5))));
      // A finer patch can reach a little way into this one's range. Morphing any earlier would pull their shared edge apart.
      const k = smoothstep(range.mul(from.element(int(P.w.add(0.5)))), range.mul(0.995), dist);
      const snap = fract(gi.mul(0.5)).mul(2);
      const w1 = P.xy.add(gi.sub(snap.mul(k)).mul(cell)).toVar();
      // Triangles cannot follow a blade that lies across them, and leave teeth. So the points nearest its face move onto it.
      const wide = cell.mul(k.add(1));
      const bp = w1.sub(fine.blade.xy), bn_ = fine.blade.zw, ba = bp.dot(bn_).sub(FACE).toVar(), bu = bp.x.mul(bn_.y).sub(bp.y.mul(bn_.x)).abs();
      const pull = step(bu, fine.bladeHalf).mul(step(ba.abs(), wide.mul(0.72))).mul(step(wide, 0.6)).toVar();
      const w = w1.sub(bn_.mul(ba.mul(pull))).toVar();
      heapSide.assign(max(pull, step(0, ba)));
      const hm = heightAt(w).toVar(), h = hm.x.toVar();
      banks.assign(hm.zw);
      const uv = nUV(w);
      // detail fades with how far this vertex has morphed, so it matches the coarser patch next door exactly and no crack opens
      const d = texture(nearT, uv).level(0).r.mul(inside(uv, 0.03)).mul(smoothstep(1.2, 0.3, wide));
      const shown = close(w).mul(smoothstep(4.2, 1.6, wide)).toVar();
      const f = texture(fine.tex, pUV(beside(w, heapSide))).level(0).rg.mul(shown).toVar();
      // rounded everywhere but right beside a blade, whose clean edge must stay
      const clearOf = max(smoothstep(0.7, 1.1, ba.abs()), smoothstep(0.1, 0.5, bu.sub(fine.bladeHalf))).mul(smoothstep(0.9, 0.5, wide)).toVar();
      If(shown.mul(clearOf).greaterThan(0.01), () => {
        const o = soft(w, shown);
        h.assign(mix(h, o.x, clearOf)); f.assign(mix(f, o.yz, clearOf));
      });
      // turned snow is soft, with only a little unevenness
      const lump = texture(detail, w.mul(LUMP)).level(1).b.sub(0.45).mul(smoothstep(0.05, 0.35, f.g)).mul(0.07);
      return vec3(w.x, h.add(d.mul(smoothstep(0.12, 0.02, f.g))).add(f.r).add(hm.y.mul(float(1).sub(shown))).add(lump), w.y);
    })();

    const xz = positionWorld.xz;
    const gridUV = xz.add(HALF).div(2).add(0.5).div(N);
    const surf = texture(tex.surf, gridUV);
    const slope = texture(tex.slope, gridUV).rg;
    const under = texture(tex.ground, gridUV);
    const dist = positionWorld.sub(cameraPosition).length();
    const LAMBDA = 0.102;

    // plain expressions: three keeps any node that is used twice in one temporary
    const q = surf.r, ice = surf.g, bump = surf.b;
    const shut = close(xz);
    const near = beside(xz, heapSide);
    const f1 = texture(fine.tex, pUV(near)).rg.mul(shut);
    const loose = smoothstep(0.015, 0.12, f1.g), scraped = smoothstep(-0.45, -0.95, f1.g.add(texture(detail, xz.mul(1 / 1.7)).b.sub(0.5).mul(0.9)));
    // the map only counts to 2 m, so beside a tall pile there is no telling: call it snow unless it was scraped
    const deep = smoothstep(0.94, 0.99, surf.a);
    // pressing only packs snow, so a thin layer under a track still covers the ground
    const pressed = f1.g.negate().clamp(0, 0.3).mul(float(1).sub(scraped));
    const depth = max(surf.a.mul(2).add(f1.r).add(pressed), deep.mul(0.5));
    const uv = nUV(xz);
    const nearIn = inside(uv, 0.03);
    const s0 = texture(nearT, uv);
    const f0 = texture(farT, fUV(xz)).mul(inside(fUV(xz), 0.01));
    const st = mix(f0, s0, nearIn);

    // ---- slope from the macro grid, drifts, ripples and stamped detail
    let sl = slope;
    const nearFade = smoothstep(90, 12, dist);
    const wild = max(float(1).sub(smoothstep(0.1, 0.7, max(q, st.b))).mul(mix(float(1), 0.35, smoothstep(-0.03, -0.12, f1.g))), loose);
    const d1 = texture(detail, xz.mul(1 / 11).add(vec2(0.13, 0.7)));
    const d2 = texture(detail, xz.mul(1 / 2.3));
    const mid = d1.rg.sub(0.5).mul(smoothstep(320, 60, dist));
    sl = sl.add(mid.mul(wild.mul(0.42).add(0.03)));
    sl = sl.add(d2.rg.sub(0.5).mul(nearFade).mul(wild.mul(0.46).add(0.05)));
    // skied-in bumps
    sl = sl.add(vec2(cos(xz.x.mul(1.9).add(d1.a.mul(9))), sin(xz.y.mul(1.7).add(d1.b.mul(7)))).mul(bump.mul(0.10)).mul(smoothstep(160, 30, dist)));

    // shape of piles and ruts, and the chunks they are made of
    const fx = vec2(1 / fine.res, 0), fz = vec2(0, 1 / fine.res), fu = pUV(near);
    const pp = texture(fine.tex, fu.add(fx).add(fz)).r, pm = texture(fine.tex, fu.add(fx).sub(fz)).r, mp = texture(fine.tex, fu.sub(fx).add(fz)).r, mm = texture(fine.tex, fu.sub(fx).sub(fz)).r;
    const fd = vec2(pp.add(pm).sub(mp).sub(mm), pp.add(mp).sub(pm).sub(mm)).mul(shut);
    // A heap is drawn as the 2 m grid plus the close-up layer, so it has to be lit by the slope of those two together.
    // The smoothed slope used for open snow would leave triangles of light and shade on it.
    const heaped = smoothstep(0.002, 0.02, f1.r.abs().add(fd.length().mul(0.2))).mul(smoothstep(110, 80, dist));
    sl = sl.add(Fn(() => {
      const add = vec2(0).toVar();
      If(heaped.greaterThan(0.01), () => {
        // Measured over the same half metre as the close-up layer. Measured at a point, it would jump at every grid line and draw the grid.
        // Read from the slope map, not the height map: this shader is already at the limit of 16 textures.
        const gp = clamp(xz.add(HALF).div(2), 0.13, N - 2.13), c = floor(gp.sub(0.125)), ix = int(c.x), iz = int(c.y);
        const L = (a: number, b: number) => textureLoad(tex.slope, ivec2(ix.add(a), iz.add(b)), int(0)).ba;
        const a0 = L(0, 0).toVar(), a1 = L(0, 1).toVar(), x10 = L(1, 0).x, x11 = L(1, 1).x, x02 = L(0, 2).x.toVar(), x12 = L(1, 2).x;
        const row = (o: Node, p: Node, q2: Node) => vec3(o, o.add(p), o.add(p).add(q2));
        const r0 = row(float(0), a0.x, x10).toVar(), r1 = row(a0.y, a1.x, x11).toVar(), r2 = row(a0.y.add(a1.y), x02, x12).toVar();
        const tent = (v: Node) => vec3(float(1).sub(v).max(0), float(1).sub(v.sub(1).abs()).max(0), v.sub(1).max(0));
        const t = gp.sub(c), xa = tent(t.x.sub(0.125)).toVar(), xb = tent(t.x.add(0.125)).toVar(), za = tent(t.y.sub(0.125)).toVar(), zb = tent(t.y.add(0.125)).toVar();
        const h = (x: Node, z: Node) => dot(z, vec3(dot(r0, x), dot(r1, x), dot(r2, x)));
        const naa = h(xa, za).toVar(), nba = h(xb, za).toVar(), nab = h(xa, zb).toVar(), nbb = h(xb, zb).toVar();
        add.assign(vec2(nba.add(nbb).sub(naa).sub(nab), nab.add(nbb).sub(naa).sub(nba)).sub(slope).mul(heaped));
      });
      return add;
    })());
    const clear = smoothstep(110, 80, dist);
    sl = sl.add(fd.clamp(-1.6, 1.6).mul(clear)).add(banks.mul(float(1).sub(clear.mul(shut))));
    const c1 = texture(detail, xz.mul(LUMP)), c2 = texture(detail, xz.mul(1 / 0.47).add(0.37));
    sl = sl.add(c1.rg.sub(0.5).mul(0.75).add(c2.rg.sub(0.5).mul(0.45)).mul(loose).mul(smoothstep(60, 20, dist)));

    const e = nearS.div(stamps.near.res);
    const ex = vec2(1 / stamps.near.res, 0), ez = vec2(0, 1 / stamps.near.res);
    const xp = texture(nearT, uv.add(ex)), xm = texture(nearT, uv.sub(ex)), zp = texture(nearT, uv.add(ez)), zm = texture(nearT, uv.sub(ez));
    const dh = vec2(xp.r.sub(xm.r), zp.r.sub(zm.r)).div(e.mul(2)).clamp(-1.4, 1.4);
    sl = sl.add(dh.mul(nearIn).mul(float(1).sub(loose)).mul(smoothstep(110, 25, dist)));

    // ---- corduroy: ridge direction comes from how the cross-tool distance changes on the ground
    const du = vec2(xp.g.sub(xm.g), zp.g.sub(zm.g)).div(e.mul(2));
    const okd = step(du.length(), 1.35).mul(step(0.4, du.length()));
    const ph = s0.g.mul(Math.PI * 2 / LAMBDA);
    const fw = fwidth(s0.g).div(LAMBDA);
    const crisp = smoothstep(0.55, 0.12, fw).mul(okd).mul(nearIn);
    const ridge = s0.b.mul(smoothstep(0.05, 0.6, q)).mul(float(1).sub(loose));
    const rs = sin(ph).add(sin(ph.mul(2)).mul(0.28));
    sl = sl.add(du.mul(rs.negate()).mul(ridge).mul(crisp).mul(0.50));
    const valley = cos(ph).mul(0.5).add(0.5);

    // ---- colour
    let col = vec3(0.905, 0.93, 0.965);
    const drift = d1.a.mul(0.6).add(texture(detail, xz.mul(1 / 190)).a.mul(0.4));
    col = col.mul(mix(0.90, 1.03, drift));
    col = col.mul(mix(float(1), d2.b.mul(0.22).add(0.88), nearFade.mul(wild.mul(0.8).add(0.2))));
    // hollows between the chunks of turned snow
    col = col.mul(mix(float(1), c1.b.mul(0.30).add(c2.b.mul(0.18)).add(0.76).clamp(0.8, 1.04), loose));
    const groomed = smoothstep(0.08, 0.6, q).mul(float(1).sub(loose));
    col = col.mul(mix(vec3(1), vec3(0.955, 0.97, 0.985), groomed));
    // pressed ridges: shaded valleys up close, a soft average far away
    col = col.mul(float(1).sub(float(1).sub(valley).mul(0.17).mul(ridge).mul(crisp)));
    // every other pass leans the ridges the other way, which reads as wide light and dark stripes
    const tone = st.a.mul(float(1).sub(loose)).mul(mix(float(1), smoothstep(0.05, 0.5, q), step(0.02, st.b)));
    const stripe = mix(tone.mul(0.30), tone.mul(0.105), step(0.02, st.b));
    col = col.mul(float(1).add(stripe));
    const uF = texture(farT, fUV(xz)).g, wF = fwidth(uF);
    const seam = smoothstep(0.6, 3.0, wF.div(max(fwidth(xz.x).add(fwidth(xz.y)), 0.0005))).mul(groomed).mul(smoothstep(30, 80, dist));
    col = col.mul(float(1).sub(seam.mul(0.10)));
    col = mix(col, vec3(0.60, 0.72, 0.80), ice.mul(0.75));
    // under the trees: needles, shade and hollows
    col = col.mul(mix(vec3(1), vec3(0.60, 0.66, 0.76), under.a.mul(0.72).mul(wild)));

    // ---- bare ground where snow is thin, broken up by the fine texture
    const lip = d2.b.mul(0.10).add(d1.b.mul(0.06));
    const bare = max(smoothstep(0.09, 0.02, depth.add(lip).sub(0.085)), scraped.mul(max(smoothstep(0.10, 0.05, depth), deep.mul(smoothstep(-1.6, -1.9, f1.r)))));
    col = mix(col, pow(under.rgb, vec3(2.2)).mul(d2.b.mul(0.8).add(0.6)), bare);

    let rough = mix(mix(float(0.86), float(0.60), groomed), 0.18, ice.mul(0.8));
    rough = mix(rough, 0.92, bare);
    const n = normalize(vec3(sl.x.negate(), 1, sl.y.negate()));

    const R = { n, col, rough, bare };
    m.colorNode = R.col;
    m.roughnessNode = R.rough;
    m.normalNode = normalize(cameraViewMatrix.transformDirection(R.n));

    const farMap = texture(tex.shadow, xz.add(HALF).div(SIZE)), farSh = farMap.r;
    m.receivedShadowNode = Fn(([s]: any) => s.mul(mix(float(1), farSh, smoothstep(55, 130, dist).mul(this.farShadow))));

    // light bleeding through snow: shadows and grazing slopes keep a cold inner glow
    const L = sky.lightDir;
    const wrap = clamp(dot(R.n, L).add(0.35).div(1.35), 0, 1).sub(clamp(dot(R.n, L), 0, 1)).max(0);
    let emis = sky.sunColor.mul(vec3(0.45, 0.72, 1)).mul(wrap).mul(0.052).mul(float(1).sub(R.bare)).mul(mix(float(1), farSh, this.farShadow));
    if (opt.sparkle) {
      const glint = Fn(() => {
        const s = max(dist.mul(0.0042), 0.012);
        const lv = pow(2, floor(TSL.log2(s)));
        const c = floor(xz.div(lv));
        const r1 = hash(c.x.mul(127.1).add(c.y.mul(311.7)).add(1000)), r2 = hash(c.x.mul(269.5).add(c.y.mul(183.3)).add(3000));
        const V = normalize(cameraPosition.sub(positionWorld));
        const H = normalize(V.add(L));
        const jn = normalize(R.n.add(vec3(r1.sub(0.5), 0, r2.sub(0.5)).mul(1.5)));
        const dotc = fract(xz.div(lv)).sub(0.5).length();
        return pow(max(dot(jn, H), 0), 420).mul(smoothstep(0.5, 0.12, dotc)).mul(smoothstep(70, 6, dist)).mul(float(1).sub(R.bare));
      })();
      emis = emis.add(sky.sunColor.mul(glint).mul(5.5).mul(mix(float(1), farSh, this.farShadow)));
    }
    // light towers: warm pools on the snow, a little stronger on slopes that face up
    emis = emis.add(R.col.mul(vec3(1.0, 0.84, 0.60)).mul(farMap.g.mul(this.towers)).mul(R.n.y.mul(0.5).add(0.1)).mul(0.95));
    m.emissiveNode = emis;

    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;

    this.outer = this.buildOuter(terrain, noise, detail);
    this.ocean = this.buildOcean(noise);
  }

  private buildOuter(t: Terrain, noise: THREE.Texture, detail: THREE.Texture): THREE.Mesh {
    // coordinates that start at the map edge and stretch out to 30 km
    const cs: number[] = [];
    const inner = 24;
    for (let i = 0; i <= inner; i++) cs.push(-HALF + 24 + ((SIZE - 48) * i) / inner);
    let s = 44, p = HALF - 24;
    const outs: number[] = [];
    while (p < 30000) { p += s; s *= 1.045; outs.push(p); }
    const axis = [...outs.map((v) => -v).reverse(), ...cs, ...outs];
    const n = axis.length, pos = new Float32Array(n * n * 3), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = axis[i], z = axis[j];
      const edge = Math.max(Math.abs(x), Math.abs(z));
      pos.set([x, t.outer(x, z) - (edge < HALF ? 3.5 : 0), z], (j * n + i) * 3);
    }
    const o = outs.length;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      if (i >= o && i < o + inner && j >= o && j < o + inner) continue;
      const a = j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    const w = positionWorld;
    const nrm = TSL.normalWorldGeometry;
    const n1 = texture(noise, w.xz.mul(1 / 1400)), n2 = texture(noise, w.xz.mul(1 / 260)), n3 = texture(detail, w.xz.mul(1 / 90));
    // gullies and buttresses the mesh is too coarse to carry
    const relief = (s: number, amp: number) => {
      const e = s / 128, u = w.xz.div(s);
      const at = (dx: number, dz: number) => texture(noise, u.add(vec2(dx / 128, dz / 128))).r;
      return vec2(at(1, 0).sub(at(-1, 0)), at(0, 1).sub(at(0, -1))).mul(amp / (2 * e));
    };
    const high = smoothstep(120, 460, w.y);
    const rel = relief(1900, 170).add(relief(520, 34)).mul(high.mul(0.85).add(0.15));
    const nd = normalize(vec3(nrm.x.sub(rel.x), nrm.y, nrm.z.sub(rel.y)));
    const alt = w.y.add(n1.r.sub(0.5).mul(260)).add(n2.g.sub(0.5).mul(90));
    const steep = float(1).sub(nd.y);
    const snow = vec3(0.86, 0.90, 0.96);
    const forest = mix(vec3(0.026, 0.046, 0.040), vec3(0.20, 0.25, 0.30), smoothstep(-500, 160, alt).mul(n3.a.mul(0.5).add(n2.b.mul(0.5)).add(0.1)).clamp(0, 0.8));
    const rock = mix(vec3(0.085, 0.088, 0.10), vec3(0.23, 0.225, 0.225), n3.b);
    const treeCover = smoothstep(330, 200, alt).mul(smoothstep(0.46, 0.24, steep));
    let c = mix(snow, rock, smoothstep(0.20, 0.34, steep.add(n3.a.sub(0.5).mul(0.22)).add(n2.r.sub(0.5).mul(0.12))));
    c = mix(c, forest, treeCover.mul(smoothstep(0.26, 0.42, n2.r.mul(0.6).add(n1.g.mul(0.4)))));
    m.colorNode = c;
    m.normalNode = normalize(cameraViewMatrix.transformDirection(nd));
    m.roughnessNode = float(0.92);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  private buildOcean(noise: THREE.Texture): THREE.Mesh {
    const g = new THREE.RingGeometry(1500, 52000, 64, 12);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    const w = positionWorld.xz;
    const a = texture(noise, w.mul(1 / 5200)).r, b = texture(noise, w.mul(1 / 900)).g;
    m.colorNode = mix(vec3(0.010, 0.030, 0.050), vec3(0.022, 0.055, 0.080), a);
    m.roughnessNode = mix(float(0.24), float(0.42), b);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = -BASE_ALT;
    mesh.frustumCulled = false;
    return mesh;
  }

  private bounds(x: number, z: number, s: number): void {
    const bn = this.bn;
    const i0 = Math.max(0, Math.floor((x + HALF) / BC)), j0 = Math.max(0, Math.floor((z + HALF) / BC));
    const i1 = Math.min(bn - 1, Math.floor((x + s + HALF - 0.01) / BC)), j1 = Math.min(bn - 1, Math.floor((z + s + HALF - 0.01) / BC));
    let lo = 1e9, hi = -1e9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * bn + i;
      if (this.lo[k] < lo) lo = this.lo[k];
      if (this.hi[k] > hi) hi = this.hi[k];
    }
    this.box.min.set(x, lo, z);
    this.box.max.set(x + s, hi, z + s);
  }

  private visit(x: number, z: number, s: number, level: number, cull: boolean): void {
    this.bounds(x, z, s);
    if (cull) {
      if (!this.frustum.intersectsBox(this.box)) return;
    }
    const e = this.eye.value;
    if (level > this.opt.minLevel) {
      const c = s / 2;
      if (Math.min(this.box.distanceToPoint(e), this.box.distanceToPoint(this.tool.value) + TOOL) < c * RANGE[level - 1]) {
        this.visit(x, z, c, level - 1, cull);
        this.visit(x + c, z, c, level - 1, cull);
        this.visit(x, z + c, c, level - 1, cull);
        this.visit(x + c, z + c, c, level - 1, cull);
        return;
      }
    }
    if (this.patches >= MAXP) return;
    const a = this.inst.array as Float32Array, o = this.patches * 4;
    a[o] = x; a[o + 1] = z; a[o + 2] = s; a[o + 3] = level;
    this.patches++;
  }

  /** Where a blade is pushing snow, or null. */
  work(at: THREE.Vector3 | null): void { if (at) this.tool.value.copy(at); else this.tool.value.set(0, 1e6, 0); }

  update(camera: THREE.PerspectiveCamera): void {
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm, camera.coordinateSystem);
    this.patches = 0;
    for (let z = -HALF; z < HALF; z += ROOT) for (let x = -HALF; x < HALF; x += ROOT) this.visit(x, z, ROOT, LEVELS - 1, true);
    this.geo.instanceCount = this.patches;
    this.inst.needsUpdate = true;
  }
}
