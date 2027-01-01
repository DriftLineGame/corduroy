import type { World } from '../game/world';
import { CELL, HALF, LIFT, N, PATHS, PEAK, RUNS, ratingOf, type Rating } from '../world/layout';
import { HYDRANT, TOWER } from '../resort/data';
import type { Resort } from '../resort/resort';
import { GROOMED_AT } from '../world/snow';
import { decodeDir } from '../world/snow';

/** West, north, metres across, metres down. Both pictures are the same size on the page. */
const HERE = [-330, -350, 630, 680] as const, FAR = [-860, -800, 740, 798] as const, PX = 1260, PY = 1360;
let X0: number = HERE[0], X1 = X0 + HERE[2], Z0: number = HERE[1], Z1 = Z0 + HERE[3], K = PX / HERE[2]; // pixels per metre
export type Layer = 'groomed' | 'depth' | 'guns' | 'light';
export interface Sketch { pts: [number, number][]; cursor: { x: number; z: number }; width: number; rating: Rating; ok: boolean }
const INK: Record<Rating, string> = { green: '#157a3c', blue: '#1c57c9', black: '#101318' };
export interface Pin { x: number; z: number; heading: number; label: string; me: boolean }

/** A plan of the hill drawn from the real terrain and snow grid. */
export class HillMap {
  readonly el = document.createElement('canvas');
  layer: Layer = 'groomed';
  private away = false;
  /** Showing the second mountain. */
  get far(): boolean { return this.away; }
  set far(on: boolean) { if (on === this.away) return; this.away = on; const B = on ? FAR : HERE; X0 = B[0]; Z0 = B[1]; X1 = X0 + B[2]; Z1 = Z0 + B[3]; K = PX / B[2]; this.stale = true; }
  /** Keep a point on the picture. */
  hold(c: { x: number; z: number }): void { c.x = Math.max(X0 + 20, Math.min(X1 - 20, c.x)); c.z = Math.max(Z0 + 20, Math.min(Z1 - 20, c.z)); }
  private stale = false;
  /** Trees or runs changed; the picture is drawn again when next looked at. */
  reshade(): void { this.stale = true; }
  /** Which place on the mountain is under this point of the screen. */
  at(px: number, py: number): { x: number; z: number } | null {
    const b = this.el.getBoundingClientRect(), k = Math.min(b.width / this.el.width, b.height / this.el.height), u = (px - b.left - (b.width - this.el.width * k) / 2) / k, v = (py - b.top - (b.height - this.el.height * k) / 2) / k;
    return u < 0 || v < 0 || u > this.el.width || v > this.el.height ? null : { x: X0 + u / K, z: Z0 + v / K };
  }
  private readonly back = document.createElement('canvas');
  constructor(private readonly w: World, private readonly resort?: Resort) {
    this.el.className = 'map';
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', 'Map of the hill');
    this.el.width = this.back.width = PX;
    this.el.height = this.back.height = PY;
    this.shade();
  }

  private shade(): void {
    const c = this.back.getContext('2d')!, W = (X1 - X0) / 2, H = (Z1 - Z0) / 2;
    const im = new ImageData(W, H), t = this.w.terrain, f = this.w.forest;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = X0 + i * 2, z = Z0 + j * 2, k = Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL);
      const sx = (t.h[k + 1] - t.h[k - 1]) / 4, sz = (t.h[k + N] - t.h[k - N]) / 4;
      const light = 0.80 + (sx * 0.7 + sz * 0.45) * 0.55;
      const line = Math.abs(((t.h[k] % 20) + 20) % 20) < Math.hypot(sx, sz) * 1.4 ? 0.90 : 1;
      const zn = t.zone[k];
      // canopy is stored per 8 m; blend it so the woods have soft edges
      const u = (x + HALF) / 8 - 0.5, w = (z + HALF) / 8 - 0.5, a = Math.floor(u), b0 = Math.floor(w), fu = u - a, fw = w - b0, C = f.canopy;
      const tall = (C[b0 * SIZE8 + a] * (1 - fu) + C[b0 * SIZE8 + a + 1] * fu) * (1 - fw) + (C[(b0 + 1) * SIZE8 + a] * (1 - fu) + C[(b0 + 1) * SIZE8 + a + 1] * fu) * fw;
      const wood = zn === 0 ? Math.min(1, Math.max(0, (tall - 0.8) / 5)) : 0;
      const v = Math.max(0.2, Math.min(1.1, light)) * line, o = (j * W + i) * 4;
      const open = zn === 5 ? [178, 184, 196] : [230, 239, 250];
      const r = open[0] + (96 - open[0]) * wood, g = open[1] + (130 - open[1]) * wood, b = open[2] + (138 - open[2]) * wood;
      im.data[o] = r * v; im.data[o + 1] = g * v; im.data[o + 2] = b * v; im.data[o + 3] = 255;
    }
    const s = document.createElement('canvas');
    s.width = W; s.height = H;
    s.getContext('2d')!.putImageData(im, 0, 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(s, 0, 0, this.back.width, this.back.height);
  }

  draw(pins: Pin[], sketch?: Sketch): void {
    if (this.stale) { this.stale = false; this.shade(); }
    const c = this.el.getContext('2d')!, X = (x: number) => (x - X0) * K, Z = (z: number) => (z - Z0) * K;
    c.drawImage(this.back, 0, 0);
    // groomed snow: warm tint plus little strokes along the groom direction, so it reads without colour
    const s = this.w.snow, q0 = GROOMED_AT * 255;
    c.lineWidth = 1.2;
    for (let z = Z0; z < Z1; z += CELL) for (let x = X0; x < X1; x += CELL) {
      const k = s.index(x, z), q = s.quality[k];
      if (this.layer === 'depth') { if (!s.terrain.zone[k]) continue; const d = s.depth[k]; c.fillStyle = d < 0.04 ? 'rgba(190,42,30,.85)' : d < 0.3 ? 'rgba(240,140,50,.75)' : d < 1 ? 'rgba(130,190,245,.6)' : 'rgba(35,90,200,.65)'; c.fillRect(X(x) - K, Z(z) - K, CELL * K, CELL * K); continue; }
      if (this.layer !== 'groomed') break;
      if (q < q0) continue;
      c.fillStyle = `rgba(255, 184, 77, ${0.25 + (q / 255) * 0.45})`;
      c.fillRect(X(x) - K, Z(z) - K, CELL * K, CELL * K);
      if ((x / 2 + z / 2) % 4 === 0) {
        const d = decodeDir(s.dir[k]), dx = Math.sin(d) * 5, dz = Math.cos(d) * 5;
        c.strokeStyle = 'rgba(92, 52, 8, .75)';
        c.beginPath(); c.moveTo(X(x) - dx, Z(z) - dz); c.lineTo(X(x) + dx, Z(z) + dz); c.stroke();
      }
    }
    c.font = '600 44px "Barlow Semi Condensed", sans-serif';
    c.lineJoin = 'round';
    const put: [number, number, number][] = [];
    const label = (t: string, x: number, z: number, fill = '#0d1627') => {
      put.push([x, z, c.measureText(t).width / 2]);
      c.lineWidth = 9; c.strokeStyle = 'rgba(255,255,255,.92)'; c.strokeText(t, x, z); c.fillStyle = fill; c.fillText(t, x, z);
    };
    const R = this.resort, oval = (x: number, z: number, L: number, W: number, yaw: number, fill: string, edge: string) => { c.beginPath(); c.ellipse(X(x), Z(z), L * K, W * K, Math.PI / 2 - yaw, 0, 7); c.fillStyle = fill; c.fill(); c.strokeStyle = edge; c.lineWidth = 4; c.stroke(); };
    if (R && this.layer === 'guns') {
      for (const [x, z] of R.s.hydrants) { oval(x, z, HYDRANT.reach, HYDRANT.reach, 0, 'rgba(90,170,240,.22)', '#2a78c4'); c.fillStyle = '#b3261e'; c.fillRect(X(x) - 7, Z(z) - 7, 14, 14); }
      for (const g of R.s.guns) { const o = R.reach(g); oval(o.x, o.z, o.L, o.W, g.yaw, 'rgba(255,205,70,.38)', '#a86f00'); }
    }
    if (R && this.layer === 'light') for (const t of R.s.towers) oval(t.x, t.z, TOWER.reach, TOWER.reach, 0, 'rgba(255,214,90,.42)', '#a86f00');
    c.strokeStyle = '#26364f'; c.lineWidth = 2.5; c.setLineDash([9, 7]);
    c.beginPath(); c.moveTo(X(LIFT.bottom[0]), Z(LIFT.bottom[1])); c.lineTo(X(LIFT.top[0]), Z(LIFT.top[1])); c.stroke();
    if (R?.s.peak) { c.beginPath(); c.moveTo(X(PEAK.lift.bottom[0]), Z(PEAK.lift.bottom[1])); c.lineTo(X(PEAK.lift.top[0]), Z(PEAK.lift.top[1])); c.stroke(); c.textAlign = 'center'; label('Summit lift', X(PEAK.lift.bottom[0]) + 20, Z(PEAK.lift.bottom[1]) + 60); }
    c.setLineDash([]);
    c.textAlign = 'center';
    for (const r of RUNS) {
      const p = PATHS[r.id], w = ratingOf(r), m = Math.floor(p.n * (r.id === 'green' ? 0.42 : r.id === 'black' ? 0.62 : 0.5));
      const x = X(p.x[m]), z = Z(p.z[m]);
      c.fillStyle = INK[w];
      c.strokeStyle = '#fff'; c.lineWidth = 4;
      c.beginPath();
      if (w === 'green') c.arc(x, z, 20, 0, 7); else if (w === 'blue') c.rect(x - 18, z - 18, 36, 36); else { c.moveTo(x, z - 24); c.lineTo(x + 24, z); c.lineTo(x, z + 24); c.lineTo(x - 24, z); c.closePath(); }
      c.stroke(); c.fill();
      label(r.name, x, z + 64);
    }
    label('Lift', X(LIFT.bottom[0]) - 60, Z(LIFT.bottom[1]));
    label('Lodge', X(-50), Z(262)); label('Garage', X(26), Z(276)); label('Lot', X(104), Z(268));
    if (sketch) {
      const all = [...sketch.pts, [sketch.cursor.x, sketch.cursor.z] as [number, number]];
      const trace = (n: number) => { c.beginPath(); all.slice(0, n).forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z)))); };
      c.lineCap = 'round';
      c.globalAlpha = 0.45; c.strokeStyle = INK[sketch.rating]; c.lineWidth = sketch.width * K; trace(all.length); c.stroke(); c.globalAlpha = 1;
      c.strokeStyle = '#fff'; c.lineWidth = 5; c.setLineDash([14, 12]); trace(all.length); c.stroke(); c.setLineDash([]); c.lineCap = 'butt';
      for (const [x, z] of sketch.pts) { c.beginPath(); c.arc(X(x), Z(z), 11, 0, 7); c.fillStyle = INK[sketch.rating]; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); }
      const x = X(sketch.cursor.x), z = Z(sketch.cursor.z); c.strokeStyle = '#c2410c'; c.lineWidth = 7; c.beginPath(); c.arc(x, z, 24, 0, 7); c.moveTo(x - 38, z); c.lineTo(x + 38, z); c.moveTo(x, z - 38); c.lineTo(x, z + 38); c.stroke();
    }
    for (const p of pins) {
      c.save();
      c.translate(X(p.x), Z(p.z));
      c.save();
      c.rotate(-p.heading + Math.PI);
      c.beginPath(); c.moveTo(0, -34); c.lineTo(22, 24); c.lineTo(0, 12); c.lineTo(-22, 24); c.closePath();
      c.lineWidth = 8; c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = p.me ? '#c2410c' : '#26364f'; c.fill();
      c.restore();
      c.restore();
    }
    // names of machines parked side by side stack up instead of printing over each other
    for (const p of [...pins].sort((a, b) => Number(b.me ?? false) - Number(a.me ?? false) || b.z - a.z)) {
      const x = X(p.x) + 6, half = c.measureText(p.label).width / 2; let z = Z(p.z) - 46;
      for (let n = 0; n < 12 && put.some(([a, b, w]) => Math.abs(a - x) < w + half && Math.abs(b - z) < 44); n++) z -= 22;
      label(p.label, x, z, p.me ? '#9a3412' : '#26364f');
    }
  }
}
const SIZE8 = 2304 / 8;
