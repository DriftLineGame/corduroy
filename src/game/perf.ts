import type { Preset } from '../render/quality';

/** Frame statistics, and a resolution scale that moves to hold the frame rate. */
export class Perf {
  readonly ms = new Float32Array(120);
  private at = 0;
  private filled = 0;
  scale = 1;
  /** Fixes the scale, or stops drawing altogether below zero. Only tests use this. */
  pin = 0;
  private wait = 2;
  /** Frames slower than this many milliseconds shrink the picture; faster than the other let it grow back. */
  constructor(public target = 1000 / 60) {}

  frame(ms: number): void {
    this.ms[this.at] = ms;
    this.at = (this.at + 1) % this.ms.length;
    this.filled = Math.min(this.ms.length, this.filled + 1);
  }
  average(n = 60): number {
    const k = Math.min(n, this.filled);
    if (!k) return 0;
    let s = 0;
    for (let i = 1; i <= k; i++) s += this.ms[(this.at - i + this.ms.length) % this.ms.length];
    return s / k;
  }
  get fps(): number { const a = this.average(); return a ? 1000 / a : 0; }

  /** Returns true when the scale changed. */
  adapt(dt: number, on: boolean, min = 0.5): boolean {
    if (this.pin < 0) return false;
    if (this.pin) { const c = this.scale !== this.pin; this.scale = this.pin; return c; }
    this.wait -= dt;
    if (this.wait > 0 || this.filled < 40) return false;
    const a = this.average(40), old = this.scale;
    if (!on) this.scale = 1;
    else if (a > this.target * 1.12) this.scale = Math.max(min, Math.round(this.scale * Math.max(0.82, Math.sqrt((this.target * 1.02) / a)) * 20) / 20);
    else if (a < this.target * 1.03 && this.scale < 1) this.scale = Math.min(1, this.scale + 0.05);
    // growing back is slow, so it does not bounce
    this.wait = this.scale < old ? 1.2 : 5;
    if (this.scale !== old) this.filled = 0;
    return this.scale !== old;
  }
}

/** Pick a preset from how long one frame takes on Medium at full size. */
export function pickPreset(mediumMs: number): Preset {
  return mediumMs < 9.5 ? 'high' : mediumMs < 26 ? 'medium' : 'low';
}
