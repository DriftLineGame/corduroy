import { nearest, type Near, type Path } from '../world/layout';
import { angDiff, clamp } from '../world/noise';
import type { Machine } from './machines';

/** Steers a machine along a path at a sideways offset. Used by tests now and by hired crew later. dir -1 drives it backwards. */
export function follow(m: Machine, path: Path, offset: number, pace: number, dir = 1): number {
  const near: Near = { d: 0, s: 0, side: 0, i: 0 };
  const h = m.body.heading, reach = 4 + Math.abs(m.speed) * 0.8;
  const ax = m.body.p.x, az = m.body.p.z;
  nearest(path, ax, az, near);
  // lean further out than asked when drifting off the line
  const drift = near.d * near.side - offset;
  const s = clamp(near.s + dir * reach, 0, path.len);
  const f = (s / path.len) * (path.n - 1), i = Math.min(path.n - 2, Math.floor(f)), t = f - i;
  const ex = path.x[i + 1] - path.x[i], ez = path.z[i + 1] - path.z[i], l = Math.hypot(ex, ez);
  const tx = path.x[i] + ex * t - (ez / l) * (offset - drift * 0.8), tz = path.z[i] + ez * t + (ex / l) * (offset - drift * 0.8);
  const err = angDiff(Math.atan2(tx - ax, tz - az), h);
  m.hand = false;
  m.controls.steer = clamp(-err * 2.2, -1, 1);
  m.controls.throttle = pace * (Math.abs(err) > 0.8 ? 0.35 : 1);
  m.controls.brake = 0;
  return near.s;
}
