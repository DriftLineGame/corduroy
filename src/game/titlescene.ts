import type { PerspectiveCamera } from 'three';
import type { Machine } from '../sim/machines';
import { Stroke } from '../render/strokes';
import { PATHS } from '../world/layout';
import { groomQuality } from '../world/snow';
import type { World } from './world';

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
