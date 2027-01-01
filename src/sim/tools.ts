import { Vector3 } from 'three';
import { CELL } from '../world/layout';
import { GROOMED, SnowGrid, groomQuality } from '../world/snow';
import { BARE, FINE, FineSnow, WORKED } from '../world/finesnow';
import { smooth } from '../world/noise';
import { Stroke } from '../render/strokes';
import type { Body } from './body';

const AREA = CELL * CELL;

/** Where tool marks go. The renderer's stamp log fits this; tests can pass a stub. */
export interface Marks {
  add(lx0: number, lz0: number, rx0: number, rz0: number, lx1: number, lz1: number, rx1: number, rz1: number, type: Stroke, strength: number, a0: number, a1: number): void;
}

/** Remembers where a tool's two ends were so marks join up. Left is +x in model space. */
class Trail {
  private lx = 0; private lz = 0; private rx = 0; private rz = 0;
  private on = false;
  along = 0;
  private from = 0;
  constructor(private readonly gap: number) {}
  lift(): void { this.on = false; }
  mark(m: Marks, lx: number, lz: number, rx: number, rz: number, type: Stroke, strength: number, ds: number): void {
    this.along += Math.abs(ds);
    if (!this.on) {
      this.lx = lx; this.lz = lz; this.rx = rx; this.rz = rz;
      this.on = true; this.from = this.along;
      return;
    }
    if (this.along - this.from < this.gap) return;
    m.add(this.lx, this.lz, this.rx, this.rz, lx, lz, rx, rz, type, strength, this.from, this.along);
    this.lx = lx; this.lz = lz; this.rx = rx; this.rz = rz;
    this.from = this.along;
  }
}

export interface BladeSpec { half: number; z: number; height: number; lo: number; hi: number; down: number; up: number; yaw: number; scrape: boolean; /** How far it can tilt sideways, radians. */ tilt?: number; /** How far it slides forward as it turns, metres a radian, so its end clears the tracks. */ swing?: number }

/** Below this setting the snowcat's blade is working and levels itself. */
const LEVEL = 0.4;
/** Depth of groomed snow the blade leaves at its normal setting, metres. */
const KEEP = 0.235;
/** How much the blade takes off the top at its normal setting, metres. */
const SKIM = 0.02;

/** How the snow handles today. 0 to 1 each: wet near freezing, dry in deep cold. */
export function snowKind(temp: number): { wet: number; dry: number } {
  return { wet: smooth(-2.5, 1.5, temp), dry: smooth(-7, -15, temp) };
}

/** Work area for snow around a blade: fine cells in a square that always covers it. */
const W = 60;
const wH = new Float32Array(W * W), wS = new Float32Array(W * W), wB = new Float32Array(W * W), wU = new Float32Array(W * W), wA = new Float32Array(W * W), wOH = new Float32Array(W * W), wOS = new Float32Array(W * W);
const act = new Int32Array(W * W), wM = new Float32Array(W * W), wF = new Float32Array(W * W), wG = new Float32Array(W * W);
const NEAR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const NEAR8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;
/** Steepest a heap of worked snow stands. It drifts slowly from place to place, so heaps are soft shapes and not perfect cones. */
const steep = (i: number, j: number) => 0.66 + 0.07 * Math.sin(i * 0.31 + j * 0.17) * Math.cos(j * 0.27 - i * 0.11);
/** Slices along a blade, for drawing the snow that rolls in front of it. */
export const SLICES = 24;

/**
 * A blade or plow. It moves real snow in the fine layer: whatever stands above the edge is shoved to the
 * front of the blade, where it heaps up, slumps to its own angle, fills hollows, and runs off the ends in rows.
 */
export class Blade {
  /** How far ahead of the machine its middle is now. */
  get ahead(): number { return this.spec.z + (this.spec.swing ?? 0) * Math.abs(this.yaw); }
  /** Height of the edge against the machine's own ground plane, metres. */
  set: number;
  goal: number;
  yaw = 0;
  /** Side tilt, radians: the left end (+x) up. The edge lies along the ground even when the machine rocks. */
  tilt = 0;
  /** Snow in front of the blade, kg. */
  load = 0;
  /** Push back on the machine, newtons. */
  drag = 0;
  /** Height of the heap against the blade, metres. */
  heap = 0;
  working = false;
  /** Snow standing against each slice of the blade, metres above its edge, from u = -1 to 1. */
  readonly roll = new Float32Array(SLICES);
  private readonly tall = new Float32Array(SLICES);
  /** How far snow has rolled over the blade, metres, so the drawn folds move with it. */
  rolled = 0;
  private readonly a = new Vector3(); private readonly b = new Vector3();
  private readonly cut = new Trail(0.5);

  constructor(readonly spec: BladeSpec) { this.set = this.goal = spec.up; }

  get isDown(): boolean { return this.goal < (this.spec.up + this.spec.down) / 2; }
  /** Raised all the way for driving. It bounces over bumps then instead of scooping holes in the run. */
  get stowed(): boolean { return this.goal > this.spec.up - 0.02 && this.goal < this.spec.up + 0.02; }
  toggle(): void { this.goal = this.isDown ? this.spec.up : this.spec.down; }

  /** Average snow depth just ahead, which the levelled blade works to. Below 0: not measured yet. */
  private bed = -1;

  move(dt: number, lift: number, angle: number, body: Body, snow: SnowGrid): void {
    const s = this.spec;
    if (lift) this.goal = Math.min(s.hi, Math.max(s.lo, this.goal + lift * dt * 0.42));
    let want = this.goal, rate = 0.9;
    if (!s.scrape && this.goal < LEVEL) {
      // The snowcat's blade levels itself. It holds its height over the ground under the snow, so the machine
      // tipping over a hump does not make it dig, drop a hump of its own, and leave a washboard.
      const p = this.edge(body, 0, 3.4, this.a);
      let d = 0;
      const ax = Math.cos(body.heading), az = -Math.sin(body.heading);
      for (let e = -2; e <= 2; e++) d += snow.depthAt(p.x + ax * e * 1.2, p.z + az * e * 1.2) / 5;
      this.bed = this.bed < 0 ? d : this.bed + (d - this.bed) * Math.min(1, (Math.abs(body.speed) * dt) / 7);
      const c = this.edge(body, 0, 0, this.b);
      const floor = snow.sample(snow.surface, c.x, c.z) - snow.sample(snow.depth, c.x, c.z);
      want = Math.min(s.hi, Math.max(-0.6, this.set + (floor + Math.max(0.02, this.bed - SKIM + this.goal - s.down) - c.y)));
      rate = 2.2;
    } else this.bed = -1;
    // the edge floats to lie along the ground under the snow, left to right
    let lean = 0;
    if (s.tilt && this.goal < (s.up + s.down) / 2) {
      const l = this.edge(body, 0.85, 0, this.a), fl = snow.floor(l.x, l.z) - l.y, r = this.edge(body, -0.85, 0, this.b), fr = snow.floor(r.x, r.z) - r.y;
      lean = Math.max(-s.tilt, Math.min(s.tilt, this.tilt + (fl - fr) / (1.7 * s.half)));
    }
    this.tilt += (lean - this.tilt) * Math.min(1, dt * 7);
    const step = dt * rate;
    this.set += Math.max(-step, Math.min(step, want - this.set));
    this.yaw = Math.min(s.yaw, Math.max(-s.yaw, this.yaw + angle * dt * 0.5));
  }

  /** Model-space point along the edge, u from -1 (right, -x) to 1 (left, +x). */
  edge(body: Body, u: number, ahead: number, out: Vector3): Vector3 {
    const x = u * this.spec.half, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return body.at(x * c + ahead * s, this.set + x * Math.tan(this.tilt), this.ahead - x * s + ahead * c, out);
  }

  /**
   * How high the blade is drawn: where it is held, but never below the ground. The snow piled on it must not count,
   * or the blade would be lifted onto its own heap and jump every time the heap changes.
   */
  shown(body: Body, snow: SnowGrid): number {
    let up = 0;
    for (let u = -1; u <= 1; u += 0.5) { const e = this.edge(body, u, 0, this.a); up = Math.max(up, snow.floor(e.x, e.z) + 0.02 - e.y); }
    return this.set + up;
  }

  /** Forget the heap, after a reset or when parked. The snow itself stays where it is. */
  idle(): void { this.roll.fill(0); this.bed = -1; this.load = this.drag = this.heap = 0; this.working = false; this.cut.lift(); }

  work(snow: SnowGrid, body: Body, marks: Marks, ds: number, temp: number): void {
    const s = this.spec, fine = snow.fine;
    const l = this.edge(body, 1, 0, this.a), r = this.edge(body, -1, 0, this.b);
    const mx = (l.x + r.x) / 2, mz = (l.z + r.z) / 2;
    const free = Math.max(l.y, r.y) - snow.height(mx, mz) > 0.75, cutting = ds > 0 && !free && !this.stowed;
    if (!cutting) { this.drag = 0; this.working = false; this.cut.lift(); }
    // backing away or lifting off leaves the heap without its wall, so it falls to its own angle
    if (cutting || this.heap > 0.01) {
      // edge direction and the way the face looks, flat on the map
      const len = Math.hypot(l.x - r.x, l.z - r.z), ex = (l.x - r.x) / len, ez = (l.z - r.z) / len, nx = -ez, nz = ex;
      const half = len / 2, dy = (l.y - r.y) / len, my = (l.y + r.y) / 2;
      // the square sits a little ahead of the blade, where the heap is
      const i0 = FineSnow.cell(mx + nx * 1.2) - W / 2, j0 = FineSnow.cell(mz + nz * 1.2) - W / 2;
      const gap = 0.16, back = -(ds + 0.36), reach = 4.4, wide = half + 2.6; // far enough that a big heap always ends by itself
      // each strip is cut at the height the edge had when it passed over it, which matters on a slope
      const floor = (x: number, z: number) => snow.sample(snow.surface, x, z) - snow.sample(snow.depth, x, z);
      const bed = floor(mx, mz), grade = Math.max(-0.7, Math.min(0.7, (bed - floor(mx - nx, mz - nz))));
      let touch = 0, moved = 0, n = 0;
      for (let q = 0; q < W * W; q++) {
        const i = i0 + (q % W), j = j0 + ((q / W) | 0), x = FineSnow.pos(i), z = FineSnow.pos(j);
        const u = (wU[q] = (x - mx) * ex + (z - mz) * ez), a = (wA[q] = (x - mx) * nx + (z - mz) * nz);
        if (a < -1.3 || a > reach || u < -wide || u > wide) { wB[q] = NaN; continue; }
        const base = snow.sample(snow.surface, x, z);
        wB[q] = base; wM[q] = 0; act[n++] = q;
        wOH[q] = fine.h(i, j); wOS[q] = wS[q] = fine.s(i, j);
        wH[q] = base + wOH[q];
      }
      // ---- cut: everything above the edge in the strip the face just swept goes to its front
      // wet snow sticks together: it stands steep, stays on the blade and weighs more. Dry snow runs out like sugar.
      // 0 while the snowcat's blade skims for grooming, 1 when it is lowered to dig and shove, and always 1 for a plow
      const dig = s.scrape ? 1 : smooth(0.02, 0.08, s.down - this.goal);
      const { wet, dry } = snowKind(temp), stand = (s.scrape ? 0.8 : 1 - 0.1 * dig) * (1 + 0.75 * wet - 0.3 * dry);
      // pushed snow holds together: a straight blade keeps its heap, and only turning the blade lets it run off that end
      const hold = dig * Math.max(0, 1 - Math.abs(this.yaw) / 0.3) * (1 - 0.7 * dry) * (1 - 0.85 * smooth(0.6, 1.2, this.load / (s.half * s.height * 1800)));
      const lean = Math.sin(this.yaw), slide = lean * ds * (s.scrape ? 3.2 : 1.8) * (1 - 0.35 * wet + 0.35 * dry);
      let bite = 0, thrown = 0;
      const full = dig * smooth(0.5 + 0.35 * wet, 1.05 + 0.35 * wet, this.heap / s.height);
      // left at its normal setting the blade never takes the bed thinner than a good groom needs; lower it to dig
      const keep = s.scrape || !(this.goal < LEVEL) ? 0 : KEEP * Math.max(0, 1 - Math.max(0, s.down - this.goal) / 0.12);
      if (cutting) for (let e = 0; e < n; e++) {
        const q = act[e], base = wB[q], a = wA[q], u = wU[q];
        if (a > gap * 0.5 || a < back || Math.abs(u) > half + (dig ? 0.2 : 0.08)) continue;
        const i = i0 + (q % W), j = j0 + ((q / W) | 0), x = FineSnow.pos(i), z = FineSnow.pos(j);
        const depth = snow.sample(snow.depth, x, z), ground = base - depth, edge = my + dy * u + grade * Math.min(0, a);
        const k = snow.index(x, z), loose = Math.max(0, wS[q]);
        // packed snow is hard to cut: the edge rides up and only shaves it
        const hard = smooth(400, 560, snow.density[k]) * 0.9;
        let y = Math.max(edge, ground + Math.max(s.scrape ? this.skin(i, j, wH[q] - ground, loose, ds) : 0.012, keep * (GROOMED / Math.max(150, snow.density[k])))), over = wH[q] - y;
        // the ends of the edge cover part of a cell, so the side of the cut is a clean line and not a row of steps
        if (dig && Math.abs(u) > half - 0.05) y = Math.max(y, ground + depth * Math.min(1, (Math.abs(u) - half + 0.05) * 4)), over = wH[q] - y;
        if (a > -0.3 && over > -0.03) touch++;
        if (over <= 0.002) continue;
        if (!s.scrape && over > loose) { y += (over - loose) * Math.pow(hard, ds / (ds + 0.44)); over = wH[q] - y; }
        const fresh = Math.max(0, over - loose);
        // worked snow is denser, so firm powder takes less room once it is rolled
        const put = Math.min(over, loose) + (fresh * snow.density[k]) / WORKED;
        wH[q] = y;
        wS[q] = y <= ground + 0.014 && s.scrape ? BARE : loose > over ? loose - over : -0.12;
        moved += put; thrown += Math.max(0, put - loose); wM[q] -= fresh * snow.density[k];
        bite += fresh * (0.5 + smooth(180, 520, snow.density[k]) * 3);
        // land just ahead of the face, pushed along the blade when it is angled, part of it rolling further out
        const du = slide * (0.6 + 0.8 * steep(j, i));
        // as the heap nears the top of the blade, new snow rolls over its crest and down the front, so the mound grows forward and not over the blade
        const dice = Math.sin(i * 12.9898 + j * 78.233 + Math.floor(this.rolled * 3) * 37.7) * 43758.5453, out = full * (0.1 + 1.9 * (dice - Math.floor(dice)));
        this.put(q, i0, j0, x + nx * (gap + 0.12 + out - a) + ex * du, z + nz * (gap + 0.12 + out - a) + ez * du, put * (0.65 - 0.25 * dig));
        this.put(q, i0, j0, x + nx * (gap + 0.42 + out * 1.5 - a) + ex * du, z + nz * (gap + 0.42 + out * 1.5 - a) + ez * du, put * 0.35);
        if (dig) this.put(q, i0, j0, x + nx * (gap + 0.7 + out * 0.7 - a) + ex * du, z + nz * (gap + 0.7 + out * 0.7 - a) + ez * du, put * 0.25 * dig);
      }
      // ---- cling: snow that has crept past the ends is dragged along with the heap and drawn back in front
      if (moved > 0 && hold > 0) for (let e = 0; e < n; e++) {
        const q = act[e], u = Math.abs(wU[q]), a = wA[q];
        if (wS[q] < 0.03 || u < half || u > half + 0.6 || a < 0 || a > 2.2) continue;
        const i = i0 + (q % W), j = j0 + ((q / W) | 0), m = wS[q] * Math.min(1, (ds / FINE) * 0.9) * hold, side = Math.sign(wU[q]) * (u - half + 0.3) * 0.5;
        wH[q] -= m; wS[q] = Math.max(0, wS[q] - m) || -0.05;
        this.put(q, i0, j0, FineSnow.pos(i) + nx * FINE - ex * side, FineSnow.pos(j) + nz * FINE - ez * side, m);
      }
      // ---- slump: loose snow runs downhill until it stands at its own angle; the blade is a wall
      const top = Math.max(my, bed) + s.height * 1.3;
      const rounds = moved > 0 || !cutting ? (dig ? 8 : 6) : 1;
      for (let t = 0; t < rounds; t++) for (let e = 0; e < n; e++) {
        const q = act[t & 1 ? n - 1 - e : e];
        if (wS[q] < 0.004) continue;
        const col = q % W, row = (q / W) | 0;
        if (col === 0 || row === 0 || col === W - 1 || row === W - 1) continue;
        const lim = steep(i0 + col, j0 + row) * stand * FINE, front = wA[q] > 0, inU = Math.abs(wU[q]) < half;
        let best = 0, to = -1;
        for (const [di, dj, d] of NEAR8) {
          const p = q + dj * W + di;
          if (wB[p] !== wB[p]) continue;
          // snow only passes the blade round its ends, or over its top once the heap has settled
          if (!free && inU && wA[p] > 0 !== front && Math.abs(wU[p]) < half && (t < rounds - 1 || wH[q] < top)) continue;
          const over = wH[q] - wH[p] - lim * d * (inU && front && Math.abs(wU[p]) >= half ? 1 + 0.9 * hold : 1);
          if (over > best) { best = over; to = p; }
        }
        if (to < 0) continue;
        const m = Math.min(wS[q], best * 0.5);
        wH[q] -= m; wS[q] = Math.max(0, wS[q] - m) || -0.05;
        wH[to] += m; wS[to] = Math.max(0, wS[to]) + m;
      }
      // ---- spill: a plow only holds so much. What stands well over its top runs off both ends and is left in rows
      if (s.scrape && moved > 0) for (let e = 0; e < n; e++) {
        const q = act[e], u = wU[q], a = wA[q];
        if (a < 0 || Math.abs(u) > half || wS[q] < 0.01) continue;
        const over = wH[q] - (wB[q] + s.height * (1.05 + 0.15 * wet));
        if (over <= 0) continue;
        const m = Math.min(wS[q], over * 0.6), side = u < 0 ? -1 : 1, to = side * (half + 0.72 + Math.min(0.5, over)) - u, back2 = -0.25 - 0.3 * a;
        wH[q] -= m; wS[q] = Math.max(0, wS[q] - m) || -0.05;
        this.put(q, i0, j0, FineSnow.pos(i0 + (q % W)) + ex * to + nx * back2, FineSnow.pos(j0 + ((q / W) | 0)) + ez * to + nz * back2, m);
      }
      // ---- flow: moving snow behaves like a thick liquid. Neighbours even out, which rounds off every ridge and corner
      const thin = 0.17 * (1 - 0.6 * wet + 0.25 * dry);
      if (moved > 0) {
        for (let e = 0; e < n; e++) {
          const q = act[e];
          wF[q] = 0;
          // only the snow being pushed flows; rows already left behind stand still
          if (wS[q] < 0.01 || wA[q] < 0 || Math.abs(wU[q]) > half + 0.3) continue;
          const col = q % W, row = (q / W) | 0;
          if (col === 0 || row === 0 || col === W - 1 || row === W - 1) continue;
          const front = wA[q] > 0, inU = Math.abs(wU[q]) < half + 0.1;
          for (const [di, dj] of NEAR4) {
            const p = q + dj * W + di;
            if (wB[p] !== wB[p] || (inU && wA[p] > 0 !== front) || (hold > 0.3 && inU && Math.abs(wU[p]) >= half)) continue;
            // the slope of the hill itself is left alone
            const over = wH[q] - wB[q] - (wH[p] - wB[p]);
            if (over > 0) { const m = Math.min(wS[q] * 0.2, over * thin); wF[q] -= m; wG[p] += m; }
          }
          // a mound has a round back: whatever stands above its neighbours all round settles into them
          const tip = wH[q] - (wH[q - 1] + wH[q + 1] + wH[q - W] + wH[q + W]) / 4;
          if (dig && tip > 0.004 && wA[q] > 0.35 && wB[q - 1] === wB[q - 1] && wB[q + 1] === wB[q + 1] && wB[q - W] === wB[q - W] && wB[q + W] === wB[q + W]) { const m = Math.min(wS[q] * 0.1, tip * 0.22); wF[q] -= m * 4; for (const p of [q - 1, q + 1, q - W, q + W]) wG[p] += m; }
        }
        for (let e = 0; e < n; e++) {
          const q = act[e], d = wF[q] + wG[q];
          wG[q] = 0;
          if (!d) continue;
          wH[q] += d; wS[q] = d > 0 ? Math.max(0, wS[q]) + d : Math.max(0, wS[q] + d) || -0.05;
        }
      }
      // ---- keep it, and see how much is riding in front
      let heap = 0, load = 0, cols = 0;
      for (let e = 0; e < n; e++) {
        const q = act[e], h = wH[q] - wB[q];
        if (Math.abs(h - wOH[q]) > 1e-5 || wS[q] !== wOS[q]) {
          const i = i0 + (q % W), j = j0 + ((q / W) | 0);
          fine.set(i, j, h, wS[q]);
          const kg = wM[q] + (Math.max(0, wS[q]) - Math.max(0, wOS[q])) * WORKED;
          if (Math.abs(kg) > 0.01) fine.carry(i, j, kg);
        }
        if (wA[q] > 0 && Math.abs(wU[q]) < half && wS[q] > 0) {
          load += wS[q];
          if (wA[q] < 0.5) { heap += wS[q]; cols++; }
          if (wA[q] < 0.75) { const c = Math.min(SLICES - 1, Math.max(0, Math.floor((wU[q] / half + 1) * 0.5 * SLICES))), y = wH[q] - (my + dy * wU[q]); this.tall[c] = Math.max(this.tall[c], y); }
        }
      }
      const k = cutting ? Math.min(1, ds * 3) : 0.2;
      if (!cutting) heap = load = 0;
      if (cutting) this.rolled += ds;
      for (let c = 0; c < SLICES; c++) {
        const y = cutting ? this.tall[c] : 0;
        this.roll[c] += (y - this.roll[c]) * (cutting ? Math.min(1, ds * 4) : 0.25);
        this.tall[c] = 0;
      }
      this.heap += ((cols ? heap / cols : 0) - this.heap) * k;
      this.load += (load * FINE * FINE * WORKED - this.load) * k;
      this.working = cutting && touch > (len / FINE) * 0.3;
      if (cutting) {
      // dragging the heap, cutting, and throwing the cut snow up to speed, which is what stops a truck charging through deep snow
      const v = Math.max(0, body.speed), flow = (thrown * FINE * FINE * WORKED) / Math.max(0.02, ds);
      const push = this.load * 9.81 * (s.scrape ? 0.32 : 1.5) * (1 + (0.7 + 0.5 * dig) * wet - (0.35 + 0.15 * dig) * dry) + ((bite * FINE * FINE * 290) / Math.max(0.02, ds)) * 9 + flow * v * v * (s.scrape ? 0.16 : 0.3);
      this.drag += (push - this.drag) * Math.min(1, ds * 3);
      if (this.working) this.cut.mark(marks, l.x, l.z, r.x, r.z, Stroke.Blade, 1, ds);
      else this.cut.lift();
      }
    }
    // finished snow goes back into the grid once the blade has left it
    const f = body.forward;
    fine.settle((x, z) => { const a = (x - mx) * f.x + (z - mz) * f.z; return a < -2.6 || a > 9 || Math.abs((x - mx) * f.z - (z - mz) * f.x) > 9; });
  }

  /**
   * What a plow leaves on the ground, metres. Its edge rides over the asphalt, so the first pass leaves a thin, patchy
   * skin of packed snow, and going over it again takes off most of that.
   */
  private skin(i: number, j: number, now: number, loose: number, ds: number): number {
    const first = 0.050 + 0.020 * Math.sin(i * 0.37 + Math.sin(j * 0.21) * 2) * Math.cos(j * 0.43 - i * 0.13) + 0.014 * Math.sin(i * 1.9 + j * 1.3), under = now - loose;
    if (under > first) return first;
    // the heap riding in front has just been lifted off: shave what an earlier pass left under it
    return Math.max(0.008, loose > 0.01 ? under * 0.5 : now * Math.exp(-ds));
  }

  private put(from: number, i0: number, j0: number, x: number, z: number, h: number): void {
    const c = FineSnow.cell(x) - i0, d = FineSnow.cell(z) - j0;
    let q = d * W + c;
    if (c < 0 || d < 0 || c >= W || d >= W || wB[q] !== wB[q]) q = from;
    wH[q] += h;
    wS[q] = Math.max(0, wS[q]) + h;
  }
}

export interface PassInfo { quality: number; overlap: number; clean: boolean }

/** How far the snow stands above the machine's plane under the bar. */
const TD = new Float32Array(18);
/** The tiller: chews and presses snow into corduroy, and judges how tidy the pass is. */
export class Tiller {
  /** 0 lifted, 1 on the snow. */
  drop = 0;
  on = false;
  /** Power it takes from the engine, 0 to 1. */
  effort = 0;
  quality = 0;
  /** Metres of tidy grooming in a row, and how many clean passes that has earned. */
  tidy = 0;
  streak = 0;
  overlap = 0;
  /** Set for one step when a clean pass is earned. */
  chime = false;
  /** Why the current pass is not tidy. */
  fault: '' | 'fast' | 'weave' | 'gap' | 'overlap' | 'thin' = '';
  private readonly a = new Vector3(); private readonly b = new Vector3(); private readonly c = new Vector3();
  private readonly trail = new Trail(0.8);
  private lastHead = 0;
  private bend = 0;

  constructor(readonly half: number, readonly z: number, readonly best: number) {}

  /** Where the bar floats against the machine's own ground plane: height in metres, side tilt and nose-up tilt in radians. */
  ride = 0; roll = 0; pitch = 0;

  move(dt: number, body: Body, snow: SnowGrid): void {
    this.drop = Math.min(1, Math.max(0, this.drop + (this.on ? dt : -dt) * 1.3));
    const k = Math.min(1, dt * 10);
    if (!this.drop) { this.ride = this.roll = this.pitch = 0; return; }
    // the bar hangs on a hitch that lets it lie on the snow whatever the machine in front of it is doing
    let m = 0, sx = 0, sz = 0;
    for (let i = -4; i <= 4; i++) for (const e of [-0.4, 0.4]) {
      const x = (i / 4) * this.half, p = body.at(x, 0, this.z + e, this.a), d = (TD[(i + 4) * 2 + (e > 0 ? 1 : 0)] = snow.height(p.x, p.z) - p.y);
      m += d / 18; sx += d * x; sz += d * e;
    }
    const roll = sx / (7.5 * this.half * this.half), pitch = sz / (18 * 0.16);
    let hi = 0;
    for (let i = -4; i <= 4; i++) for (const e of [0, 1]) hi = Math.max(hi, TD[(i + 4) * 2 + e] - m - (i / 4) * this.half * roll);
    // it is heavy and cuts the top off a bump, but rides up over most of it
    this.ride += (Math.max(-0.7, Math.min(0.9, m + hi * 0.6)) - this.ride) * k;
    this.roll += (Math.max(-0.3, Math.min(0.3, roll)) - this.roll) * k;
    this.pitch += (Math.max(-0.35, Math.min(0.35, pitch)) - this.pitch) * k;
  }

  work(snow: SnowGrid, body: Body, marks: Marks, ds: number, speed: number, temp: number): void {
    this.chime = false;
    if (this.drop < 0.95 || ds <= 0) {
      this.trail.lift();
      this.effort *= 0.9;
      if (!this.on) { this.tidy = 0; this.streak = 0; this.fault = ''; }
      return;
    }
    const l = body.at(this.half, 0, this.z, this.a), r = body.at(-this.half, 0, this.z, this.b);
    const head = Math.atan2(l.z - r.z, r.x - l.x) + Math.PI; // heading of travel, from the tool's own line
    const n = Math.ceil((2 * this.half) / 0.5), share = Math.min(0.9, ((0.5 * ds) / AREA) * 3.4);
    let q = 0, thin = 0, first = -1, last = -1, done = 0;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = r.x + (l.x - r.x) * u, z = r.z + (l.z - r.z) * u;
      const k = snow.index(x, z);
      // judged by how thick the bed will be once it is chewed up, not by how flat the tracks pressed it
      const d = snow.depth[k] * Math.max(1, snow.density[k] / GROOMED);
      const f = body.at(-this.half + 2 * this.half * u, 0, this.z + 3.2, this.c);
      // judge the overlap ahead of the tiller, before this pass covers the evidence
      if (snow.quality[snow.index(f.x, f.z)] > 120) { done++; if (first < 0) first = i; last = i; }
      const g = groomQuality(speed, d, snow.density[k], temp, this.best);
      q += g;
      if (d < 0.12) thin++;
      snow.till(k, share, g, body.heading);
    }
    this.flatten(snow, l, r, ds);
    q /= n + 1;
    this.quality += (q - this.quality) * Math.min(1, ds * 1.5);
    this.effort = Math.min(1, 0.45 + Math.abs(speed) * 0.09);
    // sign of the along-slope heading alternates the sheen between passes up and down
    const sheen = Math.cos(head) + 0.35 * Math.sin(head) >= 0 ? 1 : -1;
    this.trail.mark(marks, l.x, l.z, r.x, r.z, Stroke.Tiller, sheen * Math.max(0.1, q), ds);

    const h = body.heading;
    let dh = h - this.lastHead;
    if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    this.lastHead = h;
    this.bend += (Math.min(1, Math.abs(dh) / Math.max(0.02, ds)) - this.bend) * Math.min(1, ds * 0.7);
    const m = (done / (n + 1)) * 2 * this.half;
    const atEdge = done === 0 || first === 0 || last === n;
    this.overlap = done === 0 ? 0 : m;
    this.fault = this.bend > 0.055 ? 'weave' : q < 0.72 ? (thin > n / 3 ? 'thin' : 'fast') : !atEdge ? 'gap' : m > this.half * 1.0 && m < this.half * 1.9 ? 'overlap' : '';
    if (this.fault) this.tidy = Math.max(0, this.tidy - ds * 4);
    else this.tidy += ds;
    if (this.tidy > 90) { this.tidy = 0; this.streak++; this.chime = true; }
  }

  /** Chew ruts and lumps under the bar down to a smooth, firm bed. */
  private flatten(snow: SnowGrid, l: Vector3, r: Vector3, ds: number): void {
    const f = snow.fine, len = Math.hypot(l.x - r.x, l.z - r.z), ex = (l.x - r.x) / len, ez = (l.z - r.z) / len;
    const across = Math.ceil(len / 0.2), deep = Math.ceil((ds + 0.2) / 0.2);
    for (let d = 0; d <= deep; d++) for (let a = 0; a <= across; a++) {
      const i = FineSnow.cell(r.x + ex * a * 0.2 + ez * d * 0.2), j = FineSnow.cell(r.z + ez * a * 0.2 - ex * d * 0.2);
      const h = f.h(i, j), s = f.s(i, j);
      if (h !== 0 || s !== 0) f.set(i, j, Math.abs(h) < 0.004 ? 0 : h * 0.55, s === BARE ? BARE : -0.4);
    }
  }
}
export { Trail };
