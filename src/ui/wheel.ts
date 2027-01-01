import { Btn, type Input } from '../input/input';
import { h, put } from './dom';
import { glyph } from './icons';

export interface WheelItem { label: string; state?: () => string; run: () => void }

/** Hold Circle, point with a stick, let go. Cross picks without closing, for flipping through clock speeds. */
export class Wheel {
  readonly el = h('div.wheel');
  open = false;
  private items: { it: WheelItem; e: HTMLElement; s: HTMLElement; a: number }[] = [];
  private at = -1;
  private used = false;
  private x = 0; private y = 0;
  private readonly mid = h('div.mid');

  show(items: WheelItem[]): void {
    const ring = h('div.ring', null, this.mid);
    this.mid.replaceChildren(h('span', null, 'Point, then let go'), h('span', null, glyph('cross', 'F'), ' choose and stay'));
    // down the right side, then back up the left, bulging in the middle, so no two boxes ever touch
    const n = items.length, R = Math.ceil(n / 2);
    this.items = items.map((it, i) => {
      const right = i < R, count = right ? R : n - R, k = right ? i : n - 1 - i, v = count < 2 ? 0 : (k / (count - 1)) * 2 - 1, x = (right ? 1 : -1) * (23 + 17 * Math.sqrt(Math.max(0, 1 - v * v))), y = v * 41;
      const a = Math.atan2(x * 1.36, -y);
      const s = h('small'), e = h('div.opt', { style: `left:${(50 + x).toFixed(2)}%;top:${(50 + y).toFixed(2)}%` }, it.label, s);
      ring.append(e);
      return { it, e, s, a };
    });
    this.el.replaceChildren(ring);
    this.at = -1; this.used = false; this.open = true; this.x = this.y = 0;
    this.label();
    this.el.classList.add('on');
  }
  private label(): void { for (const o of this.items) put(o.s, o.it.state?.() ?? ''); }
  private point(i: number): void {
    if (i === this.at) return;
    this.items[this.at]?.e.classList.remove('focus');
    this.at = i;
    this.items[i]?.e.classList.add('focus');
  }
  hide(): void { this.open = false; this.el.classList.remove('on'); }

  /** Returns true while the wheel is up. */
  update(i: Input, button: Btn): boolean {
    if (!this.open) return false;
    this.x += i.mouse.x; this.y += i.mouse.y;
    const m = Math.hypot(this.x, this.y);
    if (m > 90) { this.x *= 90 / m; this.y *= 90 / m; }
    const sx = i.device === 'pad' ? (Math.hypot(i.left.x, i.left.y) > 0.3 ? i.left.x : i.right.x) : this.x / 60, sy = i.device === 'pad' ? (Math.hypot(i.left.x, i.left.y) > 0.3 ? i.left.y : i.right.y) : this.y / 60;
    if (Math.hypot(sx, sy) > 0.3) {
      // whichever is closest to where the stick points
      const a = Math.atan2(sx, -sy);
      let best = 0, d = 9;
      this.items.forEach((o, k) => { const q = Math.abs(Math.atan2(Math.sin(a - o.a), Math.cos(a - o.a))); if (q < d) { d = q; best = k; } });
      this.point(best);
    }
    const step = (i.pressed(Btn.Right) || i.pressed(Btn.Down) ? 1 : 0) - (i.pressed(Btn.Left) || i.pressed(Btn.Up) ? 1 : 0);
    if (step) { this.point((Math.max(0, this.at) + (this.at < 0 ? 0 : step) + this.items.length) % this.items.length); }
    if (i.pressed(Btn.Cross) && this.at >= 0) { this.items[this.at].it.run(); this.used = true; this.label(); }
    if (!i.held(button)) {
      this.hide();
      if (this.at >= 0 && !this.used) this.items[this.at].it.run();
    }
    return true;
  }
}
