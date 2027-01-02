import { deckAt, isJump, spec, type Feature, type FeatureSpec } from '../resort/park';
import type { SnowGrid } from '../world/snow';
import type { Post } from '../world/solids';

/** A box or rail standing on the snow, ready to be ridden. */
export class Slide {
  readonly ux: number; readonly uz: number; readonly len: number; readonly half: number;
  /** Snow height under its two ends. */
  y0 = 0; y1 = 0;
  private readonly F: FeatureSpec;
  constructor(readonly o: Feature) { const F = (this.F = spec(o)); this.ux = Math.sin(o.yaw); this.uz = Math.cos(o.yaw); this.len = F.up + F.down; this.half = F.wide / 2; }
  /** Metres from its start. */
  along(x: number, z: number): number { return (x - this.o.x) * this.ux + (z - this.o.z) * this.uz + this.len / 2; }
  /** Metres off its middle. */
  off(x: number, z: number): number { return (x - this.o.x) * this.uz - (z - this.o.z) * this.ux; }
  rest(g: SnowGrid): void { const L = this.len / 2; this.y0 = g.height(this.o.x - this.ux * L, this.o.z - this.uz * L); this.y1 = g.height(this.o.x + this.ux * L, this.o.z + this.uz * L); }
  top(s: number): number { const t = Math.max(0, Math.min(1, s / this.len)); return this.y0 + (this.y1 - this.y0) * t + deckAt(this.F, t); }
  /** Its legs, for machines and anyone who comes at it from the side. */
  posts(): Post[] { const p: Post[] = []; for (let s = 0.9; s <= this.len - 0.5; s += 1.1) p.push({ x: this.o.x + this.ux * (s - this.len / 2), z: this.o.z + this.uz * (s - this.len / 2), r: Math.max(0.18, this.half), low: true }); return p; }
}
export const slidesOf = (items: readonly Feature[]): Slide[] => items.filter((o) => !isJump(o.kind)).map((o) => new Slide(o));
