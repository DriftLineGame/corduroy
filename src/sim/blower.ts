import { Vector3 } from 'three';
import type { SnowGrid } from '../world/snow';
import { BARE, FINE, FineSnow, WORKED } from '../world/finesnow';
import { Ground } from '../world/terrain';
import type { Body } from './body';
import type { Blade } from './tools';

export interface BlowerSpec { name: string; /** Size against the loader it is built on. */ size: number; mass: number; /** Half the width of its mouth, and how high the mouth is, metres. */ half: number; height: number;
  /** How fast it can swallow snow with its fan at full speed, kg a second. */ swallow: number; /** Shortest and longest throw, metres. */ near: number; far: number; /** Top speed with the fan on, metres a second. */ pace: number }
export const BLOWERS: Record<string, BlowerSpec> = {
  blower: { name: 'Snow blower', size: 1, mass: 6400, half: 1.1, height: 0.95, swallow: 950, near: 5, far: 18, pace: 3.2 },
  blower2: { name: 'Big rotary blower', size: 1.34, mass: 13500, half: 1.48, height: 1.28, swallow: 2100, near: 8, far: 32, pace: 3.8 },
};
/** What it leaves on asphalt, and on the hill so it never digs to the dirt, metres. */
const SKIN = 0.03, BED = 0.3;
/** How far the chute turns to either side, radians. */
export const CHUTE = 1.9;

/**
 * The snow blower on the front of the loader. An auger chews into whatever stands in front of it, even a bank taller
 * than its mouth, and a fan throws it out of a chute that turns. The snow lands where it is aimed: none is made or lost.
 */
export class Blower {
  on = false;
  /** Fan speed, 0 to 1. */
  spin = 0;
  /** Where the chute points against the machine, radians, + left. */
  chute = Math.PI / 2;
  /** How far it throws, 0 for just over the bank to 1 for as far as it can. */
  reach = 0.77;
  /** Metres to where the snow lands with the fan at full speed. */
  get far(): number { return this.spec.near + (this.spec.far - this.spec.near) * this.reach; }
  constructor(readonly spec: BlowerSpec = BLOWERS.blower) {}
  /** Snow going through, kg a second, smoothed for sound and spray. */
  flow = 0;
  /** Tonnes thrown since it was made. */
  thrown = 0;
  /** Push back on the machine, newtons. */
  drag = 0;
  /** Turns of the auger and the fan, radians. */
  turn = 0;
  /** Where the snow is landing. */
  readonly spot = new Vector3();
  private readonly l = new Vector3(); private readonly r = new Vector3();
  private idle = 0;

  move(dt: number, aim: number, lift = 0): void {
    this.reach = Math.max(0, Math.min(1, this.reach + lift * dt * 0.45));
    this.spin += ((this.on ? 1 : 0) - this.spin) * Math.min(1, dt * (this.on ? 1.1 : 0.7));
    this.turn += this.spin * dt * 9;
    this.chute = Math.max(-CHUTE, Math.min(CHUTE, this.chute + aim * dt * 1.1));
    // no snow for a moment: the plume stops
    if ((this.idle += dt) > 0.35) { this.flow *= Math.exp(-dt * 6); this.drag *= Math.exp(-dt * 8); }
  }

  /** Eat what the mouth has just been pushed through. ds is how far it moved, dt how long that took. */
  work(snow: SnowGrid, body: Body, head: Blade, ds: number, speed: number): void {
    if (ds <= 0 || this.spin < 0.3 || head.stowed) return;
    const fine = snow.fine, l = head.edge(body, 1, 0, this.l), r = head.edge(body, -1, 0, this.r), len = Math.hypot(l.x - r.x, l.z - r.z), half = len / 2;
    const ex = (l.x - r.x) / len, ez = (l.z - r.z) / len, nx = -ez, nz = ex, mx = (l.x + r.x) / 2, mz = (l.z + r.z) / 2, my = (l.y + r.y) / 2, dy = (l.y - r.y) / len;
    const dt = ds / Math.max(0.15, speed), room = this.spec.swallow * this.spin * dt, reach = 0.75;
    const ci = FineSnow.cell(mx), cj = FineSnow.cell(mz), R = Math.ceil((half + reach + ds) / FINE) + 1;
    // first see how much is there, then take the share the fan can swallow
    let want = 0, took = 0;
    for (let pass = 0; pass < 2; pass++) {
      const share = want > room ? room / want : 1;
      if (pass && want <= 0) break;
      for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
        const x = FineSnow.pos(i), z = FineSnow.pos(j), u = (x - mx) * ex + (z - mz) * ez, a = (x - mx) * nx + (z - mz) * nz;
        if (Math.abs(u) > half + 0.06 || a > reach || a < -ds - 0.3) continue;
        const k = snow.index(x, z), base = snow.sample(snow.surface, x, z), ground = base - snow.sample(snow.depth, x, z), h = fine.h(i, j), s = fine.s(i, j), top = base + h;
        const low = Math.max(my + dy * u, ground + (snow.terrain.ground[k] === Ground.Asphalt || snow.terrain.ground[k] === Ground.Gravel ? SKIN : BED));
        // the auger bites at the front of its mouth first: the full depth is only reached at the back of it
        const y = a <= 0 ? low : low + (top - low) * (a / reach) * 0.85, over = top - y;
        if (over <= 0.004) continue;
        const loose = Math.min(over, Math.max(0, s)), kg = loose * WORKED + (over - loose) * snow.density[k];
        if (!pass) { want += kg * FINE * FINE; continue; }
        // what is already at the back of the mouth has to go, whatever is still waiting in front
        const cut = over * (a <= 0.06 ? 1 : share), now = Math.min(cut, loose), m = now * WORKED + (cut - now) * snow.density[k];
        fine.set(i, j, h - cut, top - cut <= ground + 0.035 ? BARE : s > cut ? s - cut : -0.1);
        fine.carry(i, j, -m); took += m * FINE * FINE;
      }
    }
    this.idle = 0;
    const q = Math.min(1, ds * 2.5);
    this.flow += (took / dt - this.flow) * q;
    // a full mouth pushes back hard, so it slows to the pace the fan can manage
    this.drag += (Math.min(30000, (took / Math.max(0.05, ds)) * 1.6 + Math.max(0, want - room) / Math.max(0.05, ds) * 26) - this.drag) * q;
    if (took > 0) this.land(snow, body, took);
    const f = body.forward;
    fine.settle((x, z) => { const b = (x - mx) * f.x + (z - mz) * f.z; return b < -2.6 || b > 9 || Math.abs((x - mx) * f.z - (z - mz) * f.x) > 9; });
  }

  /** The thrown snow comes down in a soft oval, as broken, settled snow. */
  private land(snow: SnowGrid, body: Body, kg: number): void {
    this.thrown += kg / 1000;
    const from = this.aim(snow, body), fx = from.fx, fz = from.fz, far = from.far, s = from.s, c = from.c, wide = 0.7 + far / 40;
    const W = [0.1, 0.24, 0.32, 0.22, 0.12];
    for (let e = 0; e < 5; e++) for (const o of [-1.2, 0, 1.2]) {
      const d = far + (e - 2) * 2.1 * wide, x = fx + s * d + c * o * wide, z = fz + c * d - s * o * wide;
      snow.add(snow.index(x, z), kg * W[e] * (o ? 0.27 : 0.46), 360);
    }
  }
  private readonly line = { fx: 0, fz: 0, s: 0, c: 0, far: 0 };
  /** Work out where snow would land now, whether or not any is flying. */
  aim(snow: SnowGrid, body: Body): { fx: number; fz: number; s: number; c: number; far: number } {
    const a = body.heading + this.chute, L = this.line, from = body.at(0, 0, 1.9 * this.spec.size, this.spot);
    L.s = Math.sin(a); L.c = Math.cos(a); L.fx = from.x; L.fz = from.z; L.far = this.far * (0.55 + 0.45 * this.spin);
    this.spot.set(L.fx + L.s * L.far, 0, L.fz + L.c * L.far); this.spot.y = snow.height(this.spot.x, this.spot.z);
    return L;
  }
}
