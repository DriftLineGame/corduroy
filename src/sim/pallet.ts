import type { Forklift } from './machines';
import type { Wall } from '../world/solids';

/** Half a pallet, across its stringers and along them, and how high the forks go in. */
export const PALLET = { w: 1.2, d: 1.0, slot: 0.06, kg: 620 };
const near = (a: number): number => a - Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
interface Spot { id: string; x: number; z: number; yaw: number }

/** A forklift and the pallets it can pick up. Forks slide in low, and whatever is over them goes up with them. */
export class PalletWork {
  held = '';
  /** Where the held one sits on the forks, in the forklift's own directions, and how high its underside is above the snow. */
  side = 0; ahead = 0; private turn = 0; up = 0;
  /** Are the forks under this pallet? */
  under(f: Forklift, p: Spot): boolean {
    const a = Math.sin(f.body.heading), b = Math.cos(f.body.heading), dx = p.x - f.body.p.x, dz = p.z - f.body.p.z, s = dx * b - dz * a, z = dx * a + dz * b;
    return Math.abs(s) < 0.3 && z > 1.25 && z < 2.1 && Math.abs(near(p.yaw - f.body.heading)) < 0.28;
  }
  /** One frame. Returns what happened, if anything. */
  update(f: Forklift, list: Spot[], ground: (x: number, z: number) => number): 'up' | 'down' | '' {
    const h = f.body.heading, a = Math.sin(h), b = Math.cos(h), q = f.body.p;
    if (this.held) {
      const p = list.find((o) => o.id === this.held);
      if (!p) { this.drop(f); return ''; }
      // it settles square against the mast
      this.side *= 0.97; this.turn *= 0.97;
      p.x = q.x + b * this.side + a * this.ahead; p.z = q.z - a * this.side + b * this.ahead; p.yaw = h + this.turn;
      this.up = Math.max(0, q.y + f.forks - PALLET.slot - ground(p.x, p.z));
      if (f.forks < 0.045) { this.drop(f); return 'down'; }
      return '';
    }
    for (const p of list) if (f.forks > PALLET.slot + 0.02 && f.forks < 0.34 && f.lifting > 0 && this.under(f, p)) {
      const dx = p.x - q.x, dz = p.z - q.z; this.held = p.id; this.side = dx * b - dz * a; this.ahead = dx * a + dz * b; const t = Math.round((p.yaw - h) / (Math.PI / 2)) * (Math.PI / 2); this.turn = p.yaw - h - t; p.yaw -= t; f.cargo = PALLET.kg; f.hold(true);
      return 'up';
    }
    return '';
  }
  /** Let go of whatever is on the forks. It stands where it is. */
  drop(f: Forklift): void { this.held = ''; this.up = 0; f.cargo = 0; f.hold(false); }
  /** What a pallet is to anything else: a solid box. Low forks may go into it, and stay in it while they start to lift. */
  wall(p: Spot, f: Forklift | null): Wall { const low = !!f && (f.forks < 0.055 || (f.forks < 0.34 && this.under(f, p))); return { x: p.x, z: p.z, w: PALLET.w, d: PALLET.d, rot: p.yaw, pallet: low }; }
}
