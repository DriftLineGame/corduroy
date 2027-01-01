/** Buttons, named after the controller. The keyboard maps onto the same ones, so game code never cares which is used. */
export enum Btn { Cross, Circle, Square, Triangle, L1, R1, L2, R2, Share, Options, L3, R3, Up, Down, Left, Right, Wheel }
const COUNT = 17;

const KEYS: Record<string, Btn> = {
  KeyF: Btn.Cross, Space: Btn.Circle, KeyG: Btn.Square, KeyT: Btn.Triangle, KeyQ: Btn.L1, KeyE: Btn.R1,
  KeyS: Btn.L2, KeyW: Btn.R2, Escape: Btn.Options, KeyP: Btn.Options, KeyC: Btn.R3, KeyV: Btn.R3, KeyX: Btn.L3,
  ArrowUp: Btn.Up, ArrowDown: Btn.Down, ArrowLeft: Btn.Left, ArrowRight: Btn.Right, Tab: Btn.Wheel, KeyH: Btn.Share, Slash: Btn.Share,
};
export const DEAD = 0.12;
export const HOLD = 0.32;

/** Removes the dead zone and softens the middle of a stick, keeping the full range. */
export function shape(x: number, y: number, out: { x: number; y: number }, dead = DEAD, soft = 0.45): void {
  const m = Math.hypot(x, y);
  if (m < dead) { out.x = out.y = 0; return; }
  const k = Math.min(1, (m - dead) / (0.97 - dead));
  const s = ((1 - soft) * k + soft * k * k * k) / m;
  out.x = x * s; out.y = y * s;
}

export class Input {
  readonly left = { x: 0, y: 0 };
  readonly right = { x: 0, y: 0 };
  throttle = 0;
  brake = 0;
  /** Set from the player's settings. quick runs from 0, gentle round the middle, to 1, straight through. */
  readonly tune = { dead: DEAD, quick: 0.5, hold: HOLD, swap: false, buzz: 1 };
  /** Mouse movement since the last frame, in pixels, while looking around. */
  readonly mouse = { x: 0, y: 0, wheel: 0 };
  readonly axis = { x: 0, y: 0 };
  up = 0;
  fast = false;
  private readonly now = new Uint8Array(COUNT);
  private readonly was = new Uint8Array(COUNT);
  private readonly keys = new Set<string>();
  private readonly t = new Float32Array(COUNT);
  private readonly spent = new Uint8Array(COUNT);
  private readonly taps = new Uint8Array(COUNT);
  /** Presses that started and ended between two frames still count. */
  private readonly quick = new Uint8Array(COUNT);
  padIndex = -1;
  /** Which device was used last, for the button hints. */
  device: 'pad' | 'keys' = 'keys';
  any = false;
  onDevice?: (d: 'pad' | 'keys') => void;
  onLost?: () => void;
  onFound?: () => void;
  private steerKey = 0;
  private mx = 0; private my = 0; private mw = 0;

  constructor(private readonly target: HTMLElement) {
    addEventListener('keydown', (e) => {
      const el = e.target as HTMLElement;
      if (el instanceof HTMLInputElement && el.type === 'text') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code in KEYS || e.code === 'Enter') e.preventDefault();
      if (!e.repeat) { this.keys.add(e.code); this.any = true; if (e.code in KEYS) this.quick[KEYS[e.code]] = 1; }
      this.use('keys');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('pointerdown', (e) => {
      this.any = true;
      if (e.target === this.target && e.pointerType === 'mouse') this.target.requestPointerLock?.()?.catch?.(() => {});
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.target || e.buttons & 1) { this.mx += e.movementX; this.my += e.movementY; }
    });
    addEventListener('wheel', (e) => { this.mw += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('gamepadconnected', (e) => { if (this.padIndex < 0) this.take((e as GamepadEvent).gamepad.index); });
    addEventListener('gamepaddisconnected', (e) => {
      if ((e as GamepadEvent).gamepad.index !== this.padIndex) return;
      this.padIndex = -1;
      this.onLost?.();
    });
  }

  private take(i: number): void {
    this.padIndex = i;
    this.onFound?.();
  }

  private use(d: 'pad' | 'keys'): void {
    if (this.device === d) return;
    this.device = d;
    this.onDevice?.(d);
  }

  freeMouse(): void { if (document.pointerLockElement) document.exitPointerLock(); }

  poll(dt: number): void {
    this.was.set(this.now);
    this.now.fill(0);
    this.any = this.any || this.quick.some((q) => q > 0);
    const K = this.keys;
    for (const k of K) if (k in KEYS) this.now[KEYS[k]] = 1;
    for (let i = 0; i < COUNT; i++) if (this.quick[i]) { this.now[i] = 1; this.quick[i] = 0; }
    this.axis.x = this.axis.y = 0;
    this.left.x = this.left.y = this.right.x = this.right.y = 0;
    this.throttle = this.now[Btn.R2]; this.brake = this.now[Btn.L2];
    // keys ease in so the keyboard is not all or nothing
    const want = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0);
    this.steerKey += Math.max(-dt * 5, Math.min(dt * 5, want - this.steerKey));
    this.left.x = this.steerKey;
    this.left.y = (K.has('KeyS') ? 1 : 0) - (K.has('KeyW') ? 1 : 0);
    this.up = (K.has('KeyE') ? 1 : 0) - (K.has('KeyQ') ? 1 : 0);
    this.fast = K.has('ShiftLeft') || K.has('ShiftRight');

    const pads = navigator.getGamepads?.() ?? [];
    let p = this.padIndex >= 0 ? pads[this.padIndex] : null;
    if (!p) for (const g of pads) if (g?.connected) { this.take(g.index); p = g; break; }
    if (p) {
      let used = false;
      for (let i = 0; i < 16 && i < p.buttons.length; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.5) { this.now[i] = 1; used = true; if (!this.was[i]) this.any = true; }
      const s = this.axis, T = this.tune, a = T.swap ? 2 : 0;
      shape(p.axes[a] ?? 0, p.axes[a + 1] ?? 0, s, T.dead, 0.9 * (1 - T.quick));
      if (s.x || s.y) { this.left.x = s.x; this.left.y = s.y; used = true; }
      shape(p.axes[2 - a] ?? 0, p.axes[3 - a] ?? 0, s, T.dead);
      if (s.x || s.y) { this.right.x = s.x; this.right.y = s.y; used = true; }
      // a worn trigger that never quite lets go must not creep the machine forward
      const pull = (v: number) => Math.max(0, Math.min(1, (v - 0.05) / 0.92));
      this.throttle = Math.max(this.throttle, pull(p.buttons[7]?.value ?? 0));
      this.brake = Math.max(this.brake, pull(p.buttons[6]?.value ?? 0));
      if (used) this.use('pad');
    }
    this.mouse.x = this.mx; this.mouse.y = this.my; this.mouse.wheel = this.mw;
    this.mx = this.my = this.mw = 0;
    for (let i = 0; i < COUNT; i++) {
      this.taps[i] = 0;
      if (this.now[i]) this.t[i] += dt;
      else {
        if (this.was[i] && this.t[i] < this.tune.hold && !this.spent[i]) this.taps[i] = 1;
        this.t[i] = 0;
        this.spent[i] = 0;
      }
    }
  }

  pressed(b: Btn): boolean { return this.now[b] === 1 && this.was[b] === 0; }
  held(b: Btn): boolean { return this.now[b] === 1; }
  released(b: Btn): boolean { return this.now[b] === 0 && this.was[b] === 1; }
  /** A short press, reported when the button comes up. */
  tapped(b: Btn): boolean { return this.taps[b] === 1; }
  /** True once, when a button has been down long enough. */
  heldLong(b: Btn): boolean {
    if (this.now[b] && this.t[b] >= this.tune.hold && !this.spent[b]) { this.spent[b] = 1; return true; }
    return false;
  }
  /** 1 to 9 on the keyboard, or 0. */
  number(): number { for (const k of this.keys) if (/^Digit[1-9]$/.test(k)) return Number(k[5]); return 0; }
  enter(): boolean { const k = this.keys.has('Enter'); if (k) this.keys.delete('Enter'); return k; }
  takeAny(): boolean { const a = this.any; this.any = false; return a; }
  /** Forget current presses, so closing a menu does not also press something in the game. */
  flush(): void { this.was.fill(1); this.spent.fill(1); this.now.fill(1); this.any = false; }

  private felt = 0; private feltUntil = 0;
  rumble(strong: number, weak: number, ms: number): void {
    // a hard knock is felt to its end; the steady hum of work does not cut it short
    const now = performance.now(), f = strong + weak;
    if (now < this.feltUntil && f < this.felt) return;
    this.felt = f; this.feltUntil = now + ms * 0.9;
    const p = this.padIndex >= 0 ? navigator.getGamepads?.()[this.padIndex] : null;
    const a = p?.vibrationActuator as any;
    a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * this.tune.buzz), weakMagnitude: Math.min(1, weak * this.tune.buzz) })?.catch?.(() => {});
  }
}
