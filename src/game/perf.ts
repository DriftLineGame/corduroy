import type { Preset } from '../render/quality';

/** Frame statistics, and a resolution scale that moves to hold the frame rate. */
export class Perf {
  readonly ms = new Float32Array(120);
  private at = 0;
  private filled = 0;
  scale = 1;
  /** Milliseconds a frame takes the processor, and roughly the graphics chip. Zero until measured. */
  work = 0; draw = 0;
  private asked = 0;
  /** How long the graphics chip needs for what it was just given, looked at twice a second. */
  clock(renderer: unknown, now: number): void {
    const q = (renderer as { backend?: { device?: { queue?: { onSubmittedWorkDone?: () => Promise<void> } } } }).backend?.device?.queue;
    if (!q?.onSubmittedWorkDone || now - this.asked < 500) return;
    this.asked = now; const t = performance.now();
    q.onSubmittedWorkDone().then(() => { const ms = performance.now() - t; this.draw = this.draw ? this.draw + (ms - this.draw) * 0.3 : ms; }, () => {});
  }
  /** Fixes the scale, or stops drawing altogether below zero. Only tests use this. */
  pin = 0;
  private wait = 2;
  /** Frame time before the picture was first shrunk. */
  private before = 0;
  /** A sharpness that turned out too slow is not tried again for a while: every change rebuilds hundreds of megabytes of screen buffers. */
  private top = 1; private hold = 60; private until = 0; private now = 0; private grew = -99;
  /** Frames slower than target, in milliseconds, shrink the picture. The game never limits the frame rate itself. */
  constructor(public target = 1000 / 60) {}
  /**
   * Low Power Mode and some screens hold every page to 30 frames a second. That looks like a slow game,
   * but a smaller picture does not help, so aim for 30 and give the sharpness back.
   */
  get held(): boolean { return this.target > 20; }
  /** Aim for 60 again, for instance when the player comes back to the page. */
  private most = 0;
  /** The player's own limit on frames a second, or 0. */
  set cap(v: number) { if (v === this.most) return; this.most = v; this.retry(); }
  retry(): void { this.target = 1000 / (this.most ? Math.min(60, this.most) : 60); this.before = 0; this.top = 1; }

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
    this.wait -= dt; this.now += dt;
    if (this.now > this.until) this.top = 1;
    if (this.wait > 0 || this.filled < 40) return false;
    const a = this.average(40), old = this.scale;
    if (!on) this.scale = 1;
    else if (this.held && a < 24) this.retry();
    else if (!this.held && this.before && this.scale <= 0.75 && a > 30 && a < 36 && a > this.before * 0.93) { this.target = 1000 / 30; this.top = 1; }
    else if (a > this.target * 1.12) { this.before ||= a; this.scale = Math.max(min, Math.round(this.scale * Math.max(0.82, Math.sqrt((this.target * 1.02) / a)) * 20) / 20); if (this.now - this.grew < 14) { this.top = this.scale; this.until = this.now + this.hold; this.hold = Math.min(900, this.hold * 2); } }
    else if (a < this.target * 1.03 && this.scale < this.top) { this.scale = Math.min(this.top, this.scale + 0.1); this.grew = this.now; }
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
