import type { PerspectiveCamera } from 'three';
import type { Machine } from '../sim/machines';
import { Stroke } from '../render/strokes';
import { PATHS } from '../world/layout';
import { groomQuality } from '../world/snow';
import type { World } from './world';
import type { Clock } from './clock';
import { h } from '../ui/dom';
import { wordmark } from '../ui/logo';

/** A point on the green run: metres along, metres to the side. */
export function onGreen(s: number, off: number): { x: number; z: number; h: number; nx: number; nz: number } {
  const p = PATHS.green, f = (s / p.len) * (p.n - 1), i = Math.min(p.n - 2, Math.floor(f)), t = f - i;
  const dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz);
  return { x: p.x[i] + dx * t - (dz / l) * off, z: p.z[i] + dz * t + (dx / l) * off, h: Math.atan2(dx, dz), nx: -dz / l, nz: dx / l };
}

/** Groom straight strips with real grid edits and real marks: [offset, from, to, sheen]. */
export function strips(w: World, list: [number, number, number, number][]): void {
  const H = 4.08;
  for (const [off, from, to, sign] of list) {
    let a = onGreen(from, off);
    for (let s = from + 1; s < to; s++) {
      const c = onGreen(s, off);
      w.log.add(a.x + a.nx * -H, a.z + a.nz * -H, a.x + a.nx * H, a.z + a.nz * H, c.x + c.nx * -H, c.z + c.nz * -H, c.x + c.nx * H, c.z + c.nz * H, Stroke.Tiller, 0.95 * sign, s - 1, s);
      for (let u = -4; u <= 4; u += 0.5) for (const ds of [0, 0.5]) {
        const e = onGreen(s + ds, off + u);
        w.snow.till(w.snow.index(e.x, e.z), 0.5, groomQuality(3.8, 0.4, 260, -5), e.h);
      }
      a = c;
    }
  }
}

export function titleSet(w: World, cat: Machine): void {
  strips(w, [[-8, 60, 330, 1], [-0.6, 60, 330, -1], [6.8, 60, 196, 1]]);
  const c = onGreen(200, 6.8);
  cat.place(c.x, c.z, c.h);
  cat.lights = true;
  if (cat.tiller) { cat.tiller.on = true; cat.tiller.drop = 1; }
  cat.blade.goal = cat.blade.set = cat.blade.spec.down;
}

export function titleView(w: World, c: PerspectiveCamera, t: number): void {
  const e = onGreen(224 + Math.sin(t * 0.07) * 1.5, 1 + Math.sin(t * 0.05) * 2), l = onGreen(203, 10.5);
  c.position.set(e.x, w.snow.height(e.x, e.z) + 2.3, e.z);
  c.up.set(0, 1, 0);
  c.lookAt(l.x, w.snow.height(l.x, l.z) + 2.6, l.z);
  c.fov = 46;
}

/** One shot of the opening film: how long, the hour it begins and ends at, the camera's path and what it looks at, and the lens. */
interface Shot { secs: number; hour: [number, number]; from: (w: World) => number[]; to: (w: World) => number[]; look: (w: World) => number[]; lookTo: (w: World) => number[]; fov: [number, number] }
const above = (w: World, x: number, z: number, h: number) => [x, w.snow.height(x, z) + h, z];
const strip = (w: World, s: number, off: number, h: number) => { const p = onGreen(s, off); return above(w, p.x, p.z, h); };
export const SHOTS: Shot[] = [
  // first light over the sea, from high on the mountain
  { secs: 4.6, hour: [7.42, 7.66], from: (w) => above(w, -6, -196, 34), to: (w) => above(w, 26, -150, 27), look: (w) => above(w, 300, 130, 74), lookTo: (w) => above(w, 300, 150, 52), fov: [52, 47] },
  // low over fresh corduroy toward the cat that made it
  { secs: 4.4, hour: [15.42, 15.5], from: (w) => strip(w, 128, -1, 0.9), to: (w) => strip(w, 158, -2.4, 1.5), look: (w) => strip(w, 190, 0, 0.6), lookTo: (w) => strip(w, 202, 4, 2.2), fov: [60, 54] },
  // the base with its lamps on, and the hill behind it
  { secs: 5.4, hour: [17.0, 17.2], from: (w) => above(w, -25, 186, 2.6), to: (w) => above(w, -22, 181, 5.2), look: (w) => above(w, -36, 217, 3.6), lookTo: (w) => above(w, -29, 218, 4.4), fov: [46, 52] },
];

/** The opening film: the mountain from first light to lamps on. Any press ends it. */
export class Film {
  readonly el = h('div.film', null, h('p', null, 'SCODE presents'), wordmark(), h('small', null, 'Press any button to skip'));
  private at = 0;
  private t = 0;
  private last = 0;
  /** Follow the clock on the wall. Off in tests, which step it by hand. */
  paced = true;
  private done = false;
  private readonly p = [0, 0, 0];
  constructor(private readonly w: World) {}
  /** Moves the camera and the sun. True when a new shot begins. */
  view(c: PerspectiveCamera, clock: Clock, dt: number): boolean {
    const s = SHOTS[this.at], w = this.w, fresh = this.t === 0;
    // real time, so a slow start never stretches it
    const now = performance.now(), real = Math.min(0.4, (now - (this.last || now)) / 1000); this.last = now;
    this.t += (this.paced ? real : dt) || 1e-6;
    const u = Math.min(1, this.t / s.secs), e = u * u * (3 - 2 * u) * 0.5 + u * 0.5;
    clock.hour = s.hour[0] + (s.hour[1] - s.hour[0]) * u;
    const mix = (a: number[], b: number[]) => { for (let i = 0; i < 3; i++) this.p[i] = a[i] + (b[i] - a[i]) * e; return this.p; };
    const q = mix(s.from(w), s.to(w)); c.position.set(q[0], Math.max(q[1], w.snow.height(q[0], q[2]) + 0.7), q[2]);
    const l = mix(s.look(w), s.lookTo(w)); c.up.set(0, 1, 0); c.lookAt(l[0], l[1], l[2]);
    c.fov = s.fov[0] + (s.fov[1] - s.fov[0]) * e;
    (this.el.children[0] as HTMLElement).classList.toggle('on', this.at === 0 && this.t > 0.7 && u < 0.8);
    this.el.children[1].classList.toggle('on', this.at === SHOTS.length - 1 && this.t > 1);
    if (u >= 1) { if (this.at < SHOTS.length - 1) { this.at++; this.t = 0; } else this.done = true; }
    return fresh;
  }
  /** Settles when the film ends, or sooner on any press; true if it was skipped. */
  over(press: () => boolean): Promise<boolean> {
    return new Promise((ok) => { const look = () => { const skip = press(); if (!skip && !this.done) return void setTimeout(look, 16); this.el.classList.add('out'); this.el.querySelectorAll('.on').forEach((e) => e.classList.remove('on')); this.el.querySelector('small')?.remove(); setTimeout(() => this.el.remove(), 900); ok(skip); }; look(); });
  }
}
