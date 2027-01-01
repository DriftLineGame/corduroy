import { Btn, type Input } from '../input/input';
import { h } from './dom';

export interface Screen {
  el: HTMLElement;
  /** Circle or Escape. Leave out when there is nowhere to go back to. */
  back?: () => void;
  /** L1 and R1. */
  tab?: (dir: number) => void;
  shown?: () => void;
  hidden?: () => void;
  /** Takes the controller itself, for drawing on the map. */
  drive?: (i: Input, dt: number) => boolean;
}

/** One stack of screens, all driven by D-pad, stick, keyboard or mouse. */
export class Menus {
  readonly root = h('div.menus');
  private stack: Screen[] = [];
  private focus: HTMLElement | null = null;
  /** What was chosen on each screen, so going back lands on it. */
  private readonly came = new WeakMap<Screen, string | undefined>();
  private repeat = 0;
  private last = '';
  onMove?: () => void;
  onPick?: () => void;

  constructor(private readonly input: Input) {
    this.root.addEventListener('pointermove', (e) => {
      const f = (e.target as HTMLElement).closest?.('[data-f]') as HTMLElement | null;
      if (f && f !== this.focus && (e.movementX || e.movementY)) this.set(f, false);
    });
    this.root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest?.('button')) this.onPick?.(); });
  }

  get open(): boolean { return this.stack.length > 0; }
  get top(): Screen | undefined { return this.stack[this.stack.length - 1]; }

  push(s: Screen): void {
    if (this.top) { this.top.el.style.display = 'none'; this.came.set(this.top, this.focus?.dataset.f); this.top.hidden?.(); }
    this.stack.push(s);
    this.root.append(s.el);
    s.shown?.();
    this.first();
    this.input.flush();
    this.input.freeMouse();
  }
  pop(): void {
    const s = this.stack.pop(); s?.hidden?.(); s?.el.remove();
    if (this.top) { this.top.el.style.display = ''; this.top.shown?.(); this.refocus(this.came.get(this.top)); }
    this.input.flush();
  }
  clear(): void {
    for (const s of this.stack) { s.hidden?.(); s.el.remove(); }
    this.stack.length = 0;
    this.focus = null;
    this.input.flush();
  }

  private items(): HTMLElement[] {
    return [...(this.top?.el.querySelectorAll<HTMLElement>('[data-f]') ?? [])].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);
  }
  first(): void {
    const all = this.items();
    this.set(all.find((e) => e.hasAttribute('data-first')) ?? all[0] ?? null, false);
  }
  /** Keep focus sensible after a screen redraws itself. */
  refocus(key?: string): void {
    const all = this.items();
    this.set((key ? all.find((e) => e.dataset.f === key) : undefined) ?? all[0] ?? null, false);
  }
  private set(e: HTMLElement | null, sound = true): void {
    this.focus?.classList.remove('focus');
    this.focus = e;
    if (!e) return;
    e.classList.add('focus');
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest' });
    if (sound) this.onMove?.();
  }

  private move(dx: number, dy: number): void {
    const f = this.focus;
    if (!f?.isConnected) return this.first();
    if (dx && f instanceof HTMLInputElement && f.type === 'range') {
      f.value = String(Number(f.value) + dx * Number(f.step || 1));
      f.dispatchEvent(new Event('input', { bubbles: true }));
      this.onMove?.();
      return;
    }
    if (dx && f.dataset.cycle) { f.dispatchEvent(new CustomEvent('cycle', { detail: dx })); this.onMove?.(); return; }
    // a slider counts as its whole row, so going down never skips one
    const box = (e: HTMLElement) => (e.closest('label.row') ?? e).getBoundingClientRect();
    const a = box(f), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best: HTMLElement | null = null, score = Infinity;
    for (const e of this.items()) {
      if (e === f) continue;
      const b = box(e), x = b.left + b.width / 2 - ax, y = b.top + b.height / 2 - ay;
      const along = dx * x + dy * y;
      // gaps between edges matter more than centres, so wide rows line up with narrow buttons
      const off = dx ? Math.max(0, Math.abs(y) - (a.height + b.height) / 2) : Math.max(0, Math.abs(x) - (a.width + b.width) / 2);
      if (along < 6 || (dx && off > 0)) continue;
      const s = along + off * 2.5 + (dx ? Math.abs(y) : Math.abs(x)) * 0.05;
      if (s < score) { score = s; best = e; }
    }
    if (best) this.set(best);
  }

  update(dt: number): void {
    const s = this.top, i = this.input;
    if (!s || s.drive?.(i, dt)) return;
    const x = (i.pressed(Btn.Right) || i.held(Btn.Right) ? 1 : 0) - (i.held(Btn.Left) ? 1 : 0) || (i.device === 'pad' && Math.abs(i.left.x) > 0.4 && Math.abs(i.left.x) > Math.abs(i.left.y) ? Math.sign(i.left.x) : 0);
    const y = (i.held(Btn.Down) ? 1 : 0) - (i.held(Btn.Up) ? 1 : 0) || (i.device === 'pad' && Math.abs(i.left.y) > 0.4 && Math.abs(i.left.y) >= Math.abs(i.left.x) ? Math.sign(i.left.y) : 0);
    const dir = `${x},${y}`;
    this.repeat -= dt;
    if (!x && !y) this.last = '';
    else if (dir !== this.last || this.repeat <= 0) {
      this.repeat = dir !== this.last ? 0.38 : 0.11;
      this.last = dir;
      this.move(y ? 0 : x, y);
    }
    if ((i.pressed(Btn.Cross) && i.device === 'pad') || i.enter() || (i.device === 'keys' && i.pressed(Btn.Circle))) {
      const f = this.focus;
      if (f?.isConnected) { if (f.dataset.cycle) { f.dispatchEvent(new CustomEvent('cycle', { detail: 1 })); this.onPick?.(); } else f.click(); }
    } else if ((i.pressed(Btn.Circle) && i.device === 'pad') || i.pressed(Btn.Options)) { if (s.back) { this.onPick?.(); s.back(); } } else if (i.pressed(Btn.L1)) s.tab?.(-1);
    else if (i.pressed(Btn.R1)) s.tab?.(1);
  }
}

// ---------------------------------------------------------------- building blocks
export const button = (label: string, onclick: () => void, opt: { key?: string; first?: boolean; note?: string; disabled?: boolean; cls?: string } = {}) =>
  h(`button.item${opt.cls ? '.' + opt.cls : ''}`, { 'data-f': opt.key ?? label, 'data-first': opt.first, onclick, disabled: opt.disabled, type: 'button' }, h('span', null, label), opt.note ? h('small', null, opt.note) : null);

export function slider(label: string, value: number, min: number, max: number, step: number, text: (v: number) => string, on: (v: number) => void): HTMLElement {
  const out = h('output', null, text(value));
  const inp = h('input', { type: 'range', min, max, step, value, 'data-f': label, 'aria-label': label }) as HTMLInputElement;
  inp.oninput = () => { const v = Number(inp.value); out.textContent = text(v); on(v); };
  return h('label.row', null, h('span', null, label), inp, out);
}
export function choice<T>(label: string, options: [T, string][], value: T, on: (v: T) => void, note?: string): HTMLElement {
  let i = Math.max(0, options.findIndex((o) => o[0] === value));
  const out = h('b', null, options[i][1]);
  const e = h('button.row.cycle', { 'data-f': label, 'data-cycle': 1, type: 'button' }, h('span', null, label, note ? h('small', null, note) : null), h('i', null, '‹'), out, h('i', null, '›'));
  const step = (d: number) => { i = (i + d + options.length) % options.length; out.textContent = options[i][1]; on(options[i][0]); };
  e.addEventListener('cycle', (ev) => step((ev as CustomEvent).detail));
  e.addEventListener('click', (ev) => { if (ev.isTrusted && (ev as PointerEvent).pointerType) step((ev.target as HTMLElement).textContent === '‹' ? -1 : 1); });
  return e;
}
export const toggle = (label: string, value: boolean, on: (v: boolean) => void, note?: string) => choice(label, [[false, 'Off'], [true, 'On']], value, on, note);
