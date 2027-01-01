import { wordmark, LOGO_WIDE } from '../ui/logo';

/** Places the lens can focus, metres away. 0 keeps everything sharp. */
export const FOCUS = [0, 3, 5, 8, 12, 18, 28, 45, 80] as const;

/** The choices in photo mode. They only change the picture: the resort's own clock stays where it is. */
export class Photo {
  on = false; focus = 0; logo = true;
  /** Hours the light is moved by. */
  shift = 0;
  private mark: HTMLImageElement | null = null;

  start(): void {
    this.on = true; this.focus = 0; this.shift = 0;
    if (!this.mark) { const s = wordmark(); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', String((LOGO_WIDE + 4) * 2)); s.setAttribute('height', '216'); this.mark = new Image(); this.mark.src = `data:image/svg+xml,${encodeURIComponent(s.outerHTML)}`; }
  }
  stop(): void { this.on = false; this.focus = 0; this.shift = 0; }
  turn(by: number): void { this.focus = Math.max(0, Math.min(FOCUS.length - 1, this.focus + by)); }
  later(by: number): void { this.shift = ((this.shift + by + 36) % 24) - 12; }
  hour(now: number): number { return (now + this.shift + 24) % 24; }
  say(now: number): string {
    const h = this.hour(now), m = Math.floor((h % 1) * 60 + 1e-6);
    return `Focus ${this.focus ? `${FOCUS[this.focus]} m` : 'everywhere'}. Light at ${Math.floor(h)}:${String(m).padStart(2, '0')}`;
  }

  /** The finished picture, with the game's logo in the corner if wanted. */
  print(view: HTMLCanvasElement): string {
    if (!this.logo || !this.mark?.naturalWidth) return view.toDataURL('image/jpeg', 0.93);
    const c = document.createElement('canvas'); c.width = view.width; c.height = view.height;
    const g = c.getContext('2d')!, w = c.width * 0.2, h = (w * this.mark.naturalHeight) / this.mark.naturalWidth, edge = c.width * 0.026;
    g.drawImage(view, 0, 0);
    g.shadowColor = 'rgba(8,14,34,.6)'; g.shadowBlur = c.width * 0.008; g.globalAlpha = 0.94;
    g.drawImage(this.mark, c.width - w - edge, c.height - h - edge, w, h);
    return c.toDataURL('image/jpeg', 0.93);
  }
}
