import type { World } from '../game/world';
import { CELL, HALF, LIFT, N, PATHS, RUNS } from '../world/layout';
import { GROOMED_AT } from '../world/snow';
import { decodeDir } from '../world/snow';

const X0 = -330, X1 = 300, Z0 = -350, Z1 = 330, K = 2; // metres shown, pixels per metre
export interface Pin { x: number; z: number; heading: number; label: string; me: boolean }

/** A plan of the hill drawn from the real terrain and snow grid. */
export class HillMap {
  readonly el = document.createElement('canvas');
  private readonly back = document.createElement('canvas');
  constructor(private readonly w: World) {
    this.el.className = 'map';
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', 'Map of the hill');
    this.el.width = this.back.width = (X1 - X0) * K;
    this.el.height = this.back.height = (Z1 - Z0) * K;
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

  draw(pins: Pin[]): void {
    const c = this.el.getContext('2d')!, X = (x: number) => (x - X0) * K, Z = (z: number) => (z - Z0) * K;
    c.drawImage(this.back, 0, 0);
    // groomed snow: warm tint plus little strokes along the groom direction, so it reads without colour
    const s = this.w.snow, q0 = GROOMED_AT * 255;
    c.lineWidth = 1.2;
    for (let z = Z0; z < Z1; z += CELL) for (let x = X0; x < X1; x += CELL) {
      const k = s.index(x, z), q = s.quality[k];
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
    const label = (t: string, x: number, z: number, fill = '#0d1627') => {
      c.lineWidth = 9; c.strokeStyle = 'rgba(255,255,255,.92)'; c.strokeText(t, x, z); c.fillStyle = fill; c.fillText(t, x, z);
    };
    c.strokeStyle = '#26364f'; c.lineWidth = 2.5; c.setLineDash([9, 7]);
    c.beginPath(); c.moveTo(X(LIFT.bottom[0]), Z(LIFT.bottom[1])); c.lineTo(X(LIFT.top[0]), Z(LIFT.top[1])); c.stroke();
    c.setLineDash([]);
    c.textAlign = 'center';
    for (const r of RUNS) {
      const p = PATHS[r.id], m = Math.floor(p.n * (r.id === 'green' ? 0.42 : r.id === 'blue' ? 0.5 : 0.62));
      const x = X(p.x[m]), z = Z(p.z[m]);
      c.fillStyle = r.id === 'green' ? '#157a3c' : r.id === 'blue' ? '#1c57c9' : '#101318';
      c.strokeStyle = '#fff'; c.lineWidth = 4;
      c.beginPath();
      if (r.id === 'green') c.arc(x, z, 20, 0, 7); else if (r.id === 'blue') c.rect(x - 18, z - 18, 36, 36); else { c.moveTo(x, z - 24); c.lineTo(x + 24, z); c.lineTo(x, z + 24); c.lineTo(x - 24, z); c.closePath(); }
      c.stroke(); c.fill();
      label(r.name, x, z + 64);
    }
    label('Lift', X(LIFT.bottom[0]) - 60, Z(LIFT.bottom[1]));
    label('Lodge', X(-50), Z(262)); label('Garage', X(26), Z(276)); label('Lot', X(104), Z(268));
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
      label(p.label, X(p.x) + 6, Z(p.z) - 46, p.me ? '#9a3412' : '#26364f');
    }
  }
}
const SIZE8 = 2304 / 8;
