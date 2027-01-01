import { h, put } from './dom';
import type { Perf } from '../game/perf';

export class DebugBar {
  readonly el = h('div.debug');
  private wait = 0;
  constructor(readonly backend: string) { this.el.style.display = 'none'; }
  update(dt: number, on: boolean, p: Perf, calls: number, tris: number, scale: string, time: string): void {
    this.el.style.display = on ? '' : 'none';
    if (!on || (this.wait -= dt) > 0) return;
    this.wait = 0.4;
    put(this.el, `${p.fps.toFixed(0)} fps   ${p.average().toFixed(1)} ms (game ${p.work.toFixed(0)}${p.draw ? `, graphics ${p.draw.toFixed(0)}` : ''})   ${calls} draws   ${(tris / 1e6).toFixed(2)}M triangles   scale ${scale}   ${p.held ? 'held at 30 by this device (Low Power Mode?)   ' : ''}${time}   ${this.backend}`);
  }
}
