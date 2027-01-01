/** What the hints go by, gathered a few times a second. */
export interface Scene {
  /** What the player is driving, or null on foot or on snow. */
  machine: string | null;
  speed: number; throttle: number;
  /** Seconds since it last pushed against something solid. */
  touched: number;
  /** 0 to 1: how much of the engine the snow in front of the blade is taking. */
  strain: number; bladeDown: boolean;
  fuel: number; lights: boolean; dark: boolean; lesson: boolean;
  /** Metres driven since the machine was taken over. */
  far: number;
}
interface Tip { id: string; /** Seconds it has to be true for. */ wait: number; /** Seconds before it may be said again. */ rest: number; on(s: Scene): boolean; say(pad: boolean): string }

/** Said only when the trouble is really there, never as a lesson in advance. The first that fits wins. */
export const TIPS: Tip[] = [
  { id: 'blocked', wait: 1.6, rest: 25, on: (s) => !!s.machine && s.throttle > 0.4 && Math.abs(s.speed) < 0.35 && s.touched < 0.4, say: (p) => `Something solid is in the way. Hold ${p ? 'L2' : 'S'} to back up` },
  { id: 'stuck', wait: 9, rest: 40, on: (s) => !!s.machine && s.throttle > 0.4 && Math.abs(s.speed) < 0.35, say: (p) => `Stuck? Hold ${p ? 'Circle' : 'Tab'} and pick Get unstuck` },
  { id: 'heavy', wait: 2.2, rest: 60, on: (s) => s.bladeDown && s.throttle > 0.6 && s.strain > 0.85 && Math.abs(s.speed) < 0.9 && s.touched > 2, say: (p) => `That is a heavy load. Press Up on ${p ? 'the D-pad' : 'the arrow keys'} to lift the blade a little` },
  { id: 'start', wait: 14, rest: 1e9, on: (s) => s.lesson && !!s.machine && s.far < 2, say: (p) => `Hold ${p ? 'R2' : 'W'} to drive, and steer with ${p ? 'the left stick' : 'A and D'}` },
  { id: 'dark', wait: 6, rest: 600, on: (s) => !!s.machine && s.dark && !s.lights && Math.abs(s.speed) > 1, say: (p) => `Hard to see? Hold ${p ? 'Circle' : 'Tab'} and pick Lights` },
  { id: 'fuel', wait: 1, rest: 240, on: (s) => !!s.machine && s.fuel < 0.12, say: () => 'Fuel is low. Fill the tank on the Garage page' },
];

export class Tips {
  private readonly held = new Map<string, number>();
  private readonly quiet = new Map<string, number>();
  /** Nothing else is said for a while after a hint, so they never pile up. */
  private hush = 0;
  reset(): void { this.held.clear(); this.quiet.clear(); this.hush = 0; }
  /** A hint to show now, or ''. */
  update(dt: number, s: Scene, pad: boolean): string {
    this.hush -= dt;
    let out = '';
    for (const t of TIPS) {
      const q = this.quiet.get(t.id) ?? 0;
      if (q > 0) { this.quiet.set(t.id, q - dt); }
      const h = t.on(s) ? (this.held.get(t.id) ?? 0) + dt : 0;
      this.held.set(t.id, h);
      if (!out && h >= t.wait && q <= 0 && this.hush <= 0) { out = t.say(pad); this.quiet.set(t.id, t.rest); this.held.set(t.id, 0); this.hush = 6; }
    }
    return out;
  }
}
