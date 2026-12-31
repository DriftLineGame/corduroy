import { GAUGE, type LiftLine } from './liftline';

export type Pt = readonly [number, number];
/** Where the chair picks people up and lets them off, metres along the line. */
export const LOAD = 4.5, OFF = 4;
/** Top of the chair's seat below the rope, for people sitting on it. */
export const HANG = 3.39;
/** How far behind the hanger's line they sit, so their backs rest on the pad. */
export const SIT = 0.2;
/** Snow is kept this deep where people get on and off, so the seat always meets them at knee height. */
export const PAD_SNOW = 0.55;

/** The line for the lift at the base, from the front to the back. It is roped as far as ENTRY. */
export const LINE: Pt[] = [[-26, 165.4], [-26.4, 167.2], [-26.4, 184], [-29, 184], [-29, 170], [-31.6, 170], [-31.6, 188.6], [-31.6, 203], [-46, 203]];
const ROPES: Pt[][] = [[[-25.1, 167.8], [-25.1, 185.4], [-30.3, 185.4], [-30.3, 171.4]], [[-30.3, 185.4], [-30.3, 188.4]], [[-27.7, 182.4], [-27.7, 168.6], [-32.9, 168.6], [-32.9, 188.4]]];
export const lengthOf = (l: readonly Pt[]): number => { let d = 0; for (let i = 1; i < l.length; i++) d += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return d; };
/** Metres from the front to the gate. */
export const ENTRY = lengthOf(LINE.slice(0, 7));

/** The two ticket windows: where a guest stands, facing the clerk, and where the clerk stands. */
export const BOOTH = { x: -13, z: 213, windows: [[-14.32, 210.75], [-11.68, 210.75]] as Pt[], clerks: [[-14.5, 212.5], [-11.5, 212.5]] as Pt[], step: 0.9 };

export interface Thing { part: string; x: number; z: number; yaw: number }
/** A point beside a lift: d metres along the line, lat metres to the side that goes up. */
export const beside = (l: LiftLine, d: number, lat: number): Pt => [l.supports[0].x + l.ux * d + l.uz * lat, l.supports[0].z + l.uz * d - l.ux * lat];

/** Signs, fences and boards at both ends of a lift. main adds the roped line at the base. */
export function liftThings(l: LiftLine, main: boolean): { things: Thing[]; ropes: number[][] } {
  const things: Thing[] = [], ropes: number[][] = [], back = l.heading + Math.PI;
  const at = (part: string, d: number, lat: number, yaw: number) => { const [x, z] = beside(l, d, lat); things.push({ part, x, z, yaw }); };
  // what riders read as they come up to it faces down the line
  at('sign_load', 6.9, GAUGE + 1.75, back);
  at('sign_tips', l.len - 10, GAUGE + 1.9, back); at('sign_unload', l.len - OFF - 1.2, GAUGE + 1.8, back);
  for (const s of [1, -1]) for (let k = 0; k < 3; k++) at('fence', 10.4 + k * 3, s * 3.9, l.heading + Math.PI / 2);
  for (let k = -1; k <= 1; k++) at('fence', l.len + 6.2, k * 3 - 2, l.heading);
  if (!main) { at('sign_wait', 1.6, GAUGE + 3.4, back); at('line_board', 1.4, GAUGE + 1.9, back); return { things, ropes }; }
  things.push({ part: 'sign_wait', x: -27.6, z: 164.6, yaw: 0 }, { part: 'line_board', x: -26, z: 164.6, yaw: 0 }, { part: 'sign_line', x: -31.6, z: 189, yaw: 0 }, { part: 'sign_slow', x: -10, z: 186, yaw: Math.PI }, { part: 'bin', x: -17.4, z: 208.6, yaw: Math.PI }, { part: 'bin', x: -33.9, z: 191, yaw: 0 });
  for (const r of ROPES) {
    let last = -1;
    for (let i = 1; i < r.length; i++) {
      const [ax, az] = r[i - 1], [bx, bz] = r[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.9));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n;
        let id = things.findIndex((t) => t.part === 'post' && Math.hypot(t.x - x, t.z - z) < 0.1);
        if (id < 0) { id = things.length; things.push({ part: 'post', x, z, yaw: 0 }); }
        if (last >= 0) ropes.push([last, id]);
        last = id;
      }
    }
  }
  return { things, ropes };
}
