import { LIFT } from './layout';
import type { Terrain } from './terrain';

export interface LiftPlace { bottom: [number, number]; top: [number, number]; corridor: number; towers: number }

export interface Support { x: number; z: number; ground: number; y: number; pitch: number }
export interface LiftLine { supports: Support[]; heading: number; ux: number; uz: number; len: number; sag: number[] }
export const GAUGE = 1.8;
export const STATION_ROPE = 4.4;

/** Works out tower heights so the rope and chairs clear the ground. First and last supports are the stations. */
export function liftLine(t: Terrain, at0: LiftPlace = LIFT): LiftLine {
  const [bx, bz] = at0.bottom, [tx, tz] = at0.top;
  const len = Math.hypot(tx - bx, tz - bz), ux = (tx - bx) / len, uz = (tz - bz) / len;
  const at = [0];
  // short first and last spans, even ones between
  for (let i = 0; i < at0.towers; i++) at.push(16 + ((len - 32) * i) / (at0.towers - 1));
  at.push(len);
  const s: Support[] = at.map((d, i) => {
    const x = bx + ux * d, z = bz + uz * d, ground = t.height(x, z);
    const end = i === 0 || i === at.length - 1;
    return { x, z, ground, y: ground + (end ? STATION_ROPE : i === 1 || i === at.length - 2 ? 6.4 : 8.6), pitch: 0 };
  });
  const sag = at.slice(1).map((d, i) => (d - at[i]) * 0.012);
  // raise towers until every span clears snow by six and a half metres (chairs hang three)
  for (let pass = 0; pass < 30; pass++) {
    let ok = true;
    for (let i = 0; i < s.length - 1; i++) for (let u = 0.1; u < 0.95; u += 0.1) {
      const x = s[i].x + (s[i + 1].x - s[i].x) * u, z = s[i].z + (s[i + 1].z - s[i].z) * u;
      const y = s[i].y + (s[i + 1].y - s[i].y) * u - sag[i] * 4 * u * (1 - u);
      const need = (i === 0 || i === s.length - 2 ? 4.1 : 6.5) - (y - t.height(x, z));
      if (need > 0) {
        ok = false;
        if (i > 0) s[i].y += need * 0.5;
        if (i + 1 < s.length - 1) s[i + 1].y += need * 0.5;
      }
    }
    if (ok) break;
  }
  for (let i = 0; i < s.length; i++) {
    const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
    s[i].pitch = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
  }
  return { supports: s, heading: Math.atan2(ux, uz), ux, uz, len, sag };
}

/** Rope height at a distance along the line. */
export function ropeAt(l: LiftLine, d: number): { y: number; slope: number } {
  const s = l.supports;
  let i = 0, start = 0;
  for (; i < s.length - 2; i++) {
    const w = Math.hypot(s[i + 1].x - s[i].x, s[i + 1].z - s[i].z);
    if (d < start + w) break;
    start += w;
  }
  const w = Math.hypot(s[i + 1].x - s[i].x, s[i + 1].z - s[i].z), u = Math.min(1, Math.max(0, (d - start) / w));
  return { y: s[i].y + (s[i + 1].y - s[i].y) * u - l.sag[i] * 4 * u * (1 - u), slope: (s[i + 1].y - s[i].y - l.sag[i] * 4 * (1 - 2 * u)) / w };
}
