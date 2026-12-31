import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { SLICES, type Blade } from '../sim/tools';
import type { Body } from '../sim/body';
import type { Sky } from './sky';
import { clamp, damp, lerp, smooth } from '../world/noise';

const { attribute, cameraViewMatrix, clamp: sat, dot, float, mix, normalWorldGeometry, normalize, texture, vec3 } = TSL;
const NU = 84;
/** Folds round the roll. */
const FOLDS = 4;
/** Rows are laid along each fold, closest together at its lip, so lips are clean curves. */
const CUT = [0, 0.035, 0.09, 0.17, 0.30, 0.48, 0.68, 0.86, 0.965], SPAN = 7, NV = CUT.length * SPAN - 1, ONE = (Math.PI * 2) / FOLDS;
/** Angles the snow covers: from low on the blade, over the top, to under the front. */
const A0 = 3.6, A1 = -1.35;

/**
 * The wave of snow in front of a blade. Heights on a grid cannot overhang, so this draws the part that does:
 * snow climbs the blade, folds over the top in soft sheets and tumbles down the front. Its size at every point along
 * the blade is the real snow standing there, and it turns exactly as far as the machine has driven.
 */
export class SnowRoll {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array((NU + 1) * (NV + 1) * 3);
  /** Fold shade (0 in a crease, 1 on a crown), and where on the sheet this is, for its grain. */
  private readonly info = new Float32Array((NU + 1) * (NV + 1) * 3);
  private readonly size = new Float32Array(SLICES);
  private readonly soft = new Float32Array(SLICES);
  private phase = 0;
  private last = 0;
  private slip = 0;
  /** Drawn, at no size, for the first frames so the graphics chip is ready before any snow moves. */
  private warm = 5;
  private readonly at = new THREE.Vector3(); private readonly q = new THREE.Quaternion();

  constructor(sky: Sky, detail: THREE.Texture) {
    const g = new THREE.BufferGeometry(), idx: number[] = [], W = NU + 1;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    for (const [name, a] of [['position', this.pos], ['fold', this.info]] as const) { const b = new THREE.BufferAttribute(a, 3); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); }
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.pos.length), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.9, side: THREE.DoubleSide });
    const f = attribute('fold', 'vec3'), a = texture(detail, f.yz.mul(0.8)), b = texture(detail, f.yz.mul(2.6).add(0.37));
    // a soft grain that travels with the snow, so the eye can follow it round
    const grain = a.rg.sub(0.5).mul(1.0).add(b.rg.sub(0.5).mul(0.8)), n = normalize(normalWorldGeometry.add(vec3(grain.x, 0, grain.y)));
    m.normalNode = normalize(cameraViewMatrix.transformDirection(n));
    m.colorNode = vec3(0.905, 0.93, 0.965).mul(mix(vec3(0.58, 0.66, 0.78), vec3(1.02), f.x)).mul(mix(float(0.94), float(1.03), a.b));
    const L = sky.lightDir;
    m.emissiveNode = sky.sunColor.mul(vec3(0.45, 0.72, 1)).mul(sat(dot(n, L).add(0.35).div(1.35), 0, 1).sub(sat(dot(n, L), 0, 1)).max(0)).mul(0.052);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'roll';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = this.mesh.castShadow = true;
    this.mesh.layers.mask = 0b111;
    this.mesh.visible = false;
  }

  /** Smooth normals, straight from the arrays: three's own version is several times slower. */
  private normals(): void {
    const g = this.mesh.geometry, P = this.pos, N = (g.attributes.normal as THREE.BufferAttribute).array as Float32Array, W = (NU + 1) * 3;
    N.fill(0);
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      // the two diagonals of each small square give its face
      const a = j * W + i * 3, b = a + 3, c = a + W, d = c + 3;
      const ux = P[d] - P[a], uy = P[d + 1] - P[a + 1], uz = P[d + 2] - P[a + 2], vx = P[b] - P[c], vy = P[b + 1] - P[c + 1], vz = P[b + 2] - P[c + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z;
      N[c] += x; N[c + 1] += y; N[c + 2] += z; N[d] += x; N[d + 1] += y; N[d + 2] += z;
    }
    for (let k = 0; k < N.length; k += 3) { const l = Math.sqrt(N[k] * N[k] + N[k + 1] * N[k + 1] + N[k + 2] * N[k + 2]); if (l > 1e-12) { N[k] /= l; N[k + 1] /= l; N[k + 2] /= l; } else N[k + 1] = 1; }
    g.attributes.normal.needsUpdate = true;
  }

  /** edge is how high the blade is drawn. */
  update(dt: number, b: Blade, body: Body, edge: number): void {
    const S = this.size, T = this.soft, top = b.spec.height * 0.62; // taller heaps are real snow, which this folds in behind
    // slices narrower than a snow cell can come up empty: take the tallest near each, then even them out
    for (let c = 0; c < SLICES; c++) { let y = 0; for (let k = Math.max(0, c - 2); k <= Math.min(SLICES - 1, c + 2); k++) y = Math.max(y, b.roll[k]); T[c] = y; }
    let most = 0;
    for (let c = 0; c < SLICES; c++) {
      let y = 0, w = 0;
      for (let k = Math.max(0, c - 3); k <= Math.min(SLICES - 1, c + 3); k++) { const u = 4 - Math.abs(k - c); y += T[k] * u; w += u; }
      S[c] = damp(S[c], Math.min(top, y / w) * smooth(0.05, 0.16, y / w), 9, dt);
      most = Math.max(most, S[c]);
    }
    const seen = most > 0.06;
    this.mesh.visible = seen || --this.warm > 0;
    const went = b.rolled - this.last;
    this.last = b.rolled;
    if (!seen) return;
    // the work step moves in jumps, so the turn is eased toward it
    this.slip += went > 0 && went < 3 ? went : 0;
    const step = this.slip * (1 - Math.exp(-9 * dt));
    this.slip -= step;
    this.phase += step / Math.max(0.16, most * 0.55);

    b.edge(body, 0, 0, this.at);
    this.mesh.position.copy(this.at).addScaledVector(body.up, edge - b.set);
    this.mesh.quaternion.copy(body.q).multiply(this.q.setFromAxisAngle(UP, b.yaw));

    const first = Math.floor((A1 + this.phase) / ONE) - 2;
    const half = b.spec.half, P = this.pos, I = this.info, lead = clamp(b.yaw / 0.4, -1, 1);
    // snow runs off the end the blade is turned toward, so the roll reaches past it
    const far = 1.05 + 0.42 * Math.max(0, lead), near = -1.05 - 0.42 * Math.max(0, -lead);
    for (let i = 0; i <= NU; i++) {
      const u = lerp(near, far, i / NU), e = clamp((clamp(u, -1, 1) * 0.5 + 0.5) * SLICES - 0.5, 0, SLICES - 1), c = Math.floor(e), k = e - c;
      const taper = Math.pow(smooth(0, 0.5, Math.min(u - near, far - u)), 0.7), x = u * half;
      const wave = 0.05 * Math.sin(x * 2.3 + this.phase * 0.7) + 0.035 * Math.sin(x * 5.1 - this.phase * 0.4), H = Math.max(0.002, (S[c] * (1 - k) + S[Math.min(SLICES - 1, c + 1)] * k) * (1 + wave) * taper), R = H * 0.53;
      // each fold runs a little ahead here and behind there, and is dragged toward the open end
      const skew = 0.34 * Math.sin(x * 1.7 + 0.8) + 0.16 * Math.sin(x * 4.3 + this.phase * 0.25) - lead * u * 0.4;
      // lips are ragged, the way a sheet of snow tears
      const rag = 0.13 * Math.sin(x * 5.3 + this.phase * 0.5) + 0.07 * Math.sin(x * 11.7 - this.phase * 0.8);
      let was = NaN;
      for (let j = 0; j <= NV; j++) {
        // counted from the front so rows run from the blade forward
        const row = NV - j, t0 = CUT[row % CUT.length], raw = (first + Math.floor(row / CUT.length) + t0) * ONE - this.phase - skew - rag, ang = clamp(raw, A1, A0), mat = ang + this.phase + skew;
        const q = (j * (NU + 1) + i) * 3;
        if (ang === was) { // rows squeezed together at either end
          const p = q - (NU + 1) * 3;
          P[q] = P[p]; P[q + 1] = P[p + 1]; P[q + 2] = P[p + 2]; I[q] = I[p]; I[q + 1] = I[p + 1]; I[q + 2] = I[p + 2];
          continue;
        }
        was = ang;
        const s = (mat + rag) / ONE, t = ang === raw ? t0 : s - Math.floor(s);
        // a sheet swells slowly, then drops off its lip onto the next one
        const lip = smooth(0, 0.11, t), fold = lip * (1 - t) ** 1.3, r = R * (0.90 + 0.21 * fold), w = ang - 0.17 * lip * (1 - t);
        const up = Math.sin(w), out = Math.cos(w);
        P[q] = x;
        // flatten against the blade behind, bulge forward in front
        P[q + 1] = R * 0.94 + r * up;
        P[q + 2] = 0.10 + R * 0.92 + r * out * (out > 0 ? 1.12 : 0.96);
        I[q] = clamp(0.05 + fold * 1.25 + 0.55 * smooth(0.5, 1, t) * (1 - smooth(0.93, 1, t)), 0, 1) * lerp(0.75, 1, smooth(-1.2, 0.2, w)); I[q + 1] = x; I[q + 2] = mat * Math.max(0.2, most * 0.5);
      }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = g.attributes.fold.needsUpdate = true;
    this.normals();
  }
}
const UP = new THREE.Vector3(0, 1, 0);
