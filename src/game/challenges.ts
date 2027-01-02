import { CELL, HALF, LOT, N, PATHS, ROAD_PATH, nearest, type Near } from '../world/layout';
import { GROOMED_AT, type SnowGrid } from '../world/snow';
import type { Sky } from '../resort/weather';

/** Short tests of skill, each with its own piece of mountain, its own machine and three medals. Nothing here touches a saved hill. */
export type ChallengeId = 'strip' | 'lot' | 'climb' | 'slalom' | 'drift' | 'bay' | 'rescue';
export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDALS: Medal[] = ['gold', 'silver', 'bronze'];
export interface Challenge {
  id: ChallengeId; name: string; /** What the player drives or wears. */ use: 'cat' | 'truck' | 'sled' | 'blower' | 'ski';
  task: string; how: string; hour: number; sky: Sky; temp: number;
  /** Seconds for gold, silver and bronze. */
  times: [number, number, number];
}
export const CHALLENGES: Challenge[] = [
  { id: 'strip', name: 'First tracks', use: 'cat', task: 'Groom 90% of a 120 m strip at first light', how: 'Turn the tiller on, keep to a walking pace, and let each pass just touch the last one', hour: 7.9, sky: 'clear', temp: -9, times: [150, 200, 280] },
  { id: 'lot', name: 'Opening rush', use: 'truck', task: 'Clear 85% of the marked corner of the lot', how: 'Angle the plow and push each lane past the flags, not into the next lane', hour: 7.4, sky: 'flurries', temp: -5, times: [190, 240, 320] },
  { id: 'climb', name: 'Milk run', use: 'sled', task: 'Ride through every gate to the top of Lantern', how: 'Hold R2 and look two gates ahead. A missed gate adds 3 seconds', hour: 15.3, sky: 'clear', temp: -7, times: [72, 88, 115] },
  { id: 'drift', name: 'Cut through', use: 'blower', task: 'Clear 90% of the drift on the access road', how: 'Lower the head, turn the blower on, aim the chute off the road and go slowly', hour: 9.4, sky: 'cloudy', temp: -8, times: [150, 200, 280] },
  { id: 'bay', name: 'Back it in', use: 'truck', task: 'Back the trailer into the bay between the flags and stop', how: 'Turn the wheel the wrong way first: steer left to send the trailer right', hour: 12.5, sky: 'clear', temp: -4, times: [40, 60, 100] },
  { id: 'rescue', name: 'Golden hour', use: 'sled', task: 'Find the hurt skier and bring them down to the lodge', how: 'Stop beside them and press Triangle. Ride down smoothly with the toboggan behind you', hour: 16.2, sky: 'snow', temp: -6, times: [90, 115, 160] },
  { id: 'slalom', name: 'Lantern slalom', use: 'ski', task: 'Ski through every gate down Lantern', how: 'Start each turn before the gate. A missed gate adds 3 seconds', hour: 10.5, sky: 'clear', temp: -8, times: [78, 92, 120] },
];
export const challengeOf = (id: string): Challenge | undefined => CHALLENGES.find((c) => c.id === id);
export const medalFor = (c: Challenge, t: number): Medal | null => MEDALS[c.times.findIndex((v) => t <= v)] ?? null;
export const clockText = (t: number): string => `${Math.floor(t / 60)}:${(Math.floor(t * 10 + 1e-6) / 10 % 60).toFixed(1).padStart(4, '0')}`;

/** Best times, kept apart from saved hills so one never changes the other. */
const KEY = 'corduroy.medals';
export function bests(): Partial<Record<ChallengeId, number>> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'), out: Partial<Record<ChallengeId, number>> = {};
    for (const c of CHALLENGES) if (typeof v?.[c.id] === 'number' && v[c.id] > 0) out[c.id] = v[c.id];
    return out;
  } catch { return {}; }
}
/** Keeps a time if it beats the old one. Returns the old one. */
export function keepBest(id: ChallengeId, t: number): number | undefined {
  const b = bests(), was = b[id];
  if (was === undefined || t < was) { b[id] = Math.round(t * 10) / 10; try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* private browsing: kept for nobody */ } }
  return was;
}

export interface Gate { x: number; z: number; /** The way through it. */ yaw: number; half: number }
export interface Place { x: number; z: number; yaw: number }
/** What a run needs to see of the game. */
export interface Sight { x: number; z: number; speed: number; trailer?: Place | null; drift?: number; hurt?: boolean }

const STRIP: [number, number] = [56, 176];
/** The corner of the lot that has to be cleared: half width and half depth. */
const CORNER = { x: LOT.x + 6, z: LOT.z, w: 14, d: 15 };
export const BAY: Place = { x: LOT.x + 18, z: LOT.z + 14, yaw: Math.PI };
export const MISS = 3;
/** Where the drift lies. */
export const DRIFTED = { x: ROAD_PATH.x[24], z: ROAD_PATH.z[24] };
export const HURT = along(430, 4);

/** A point on Lantern: metres from the top, metres to its left. */
function along(s: number, side = 0): Place {
  const p = PATHS.green, i = Math.min(p.n - 2, Math.max(0, Math.round((s / p.len) * (p.n - 1)))), yaw = Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]);
  return { x: p.x[i] + Math.cos(yaw) * side, z: p.z[i] - Math.sin(yaw) * side, yaw };
}

export class Trial {
  /** Seconds on the clock. It starts when the player first moves. */
  t = 0;
  running = false;
  missed = 0;
  /** How much of it is done, 0 to 1. */
  part = 0;
  done = false;
  next = 0;
  readonly gates: Gate[] = [];
  readonly cells: number[] = [];
  private still = 0;
  private side = 0;
  private wait = 0;
  private readonly start: Place;

  constructor(readonly def: Challenge, private readonly snow: SnowGrid) {
    this.start = this.begin();
    if (def.id === 'climb') for (let s = 800; s > 30; s -= 64) { const a = along(s, Math.sin(s * 0.031) * 4); this.gates.push({ x: a.x, z: a.z, yaw: a.yaw + Math.PI, half: 4.2 }); }
    if (def.id === 'slalom') for (let s = 60, k = 0; s < 850; s += 40, k++) { const a = along(s, k % 2 ? 3.5 : -3.5); this.gates.push({ x: a.x, z: a.z, yaw: a.yaw, half: 3.5 }); }
    this.lay(); this.plant();
  }

  /** Where the player starts, and which way they face. */
  get from(): Place { return this.start; }
  private begin(): Place {
    switch (this.def.id) {
      case 'strip': return along(STRIP[0] - 9, 8);
      case 'lot': return { x: CORNER.x - CORNER.w + 1.5, z: CORNER.z + CORNER.d + 6, yaw: Math.PI };
      case 'climb': { const a = along(840); return { ...a, yaw: a.yaw + Math.PI }; }
      case 'slalom': return along(24);
      case 'drift': { const p = ROAD_PATH; let i = 24; while (i > 0 && Math.hypot(p.x[i] - DRIFTED.x, p.z[i] - DRIFTED.z) < 24) i--; return { x: p.x[i], z: p.z[i], yaw: Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) }; }
      case 'bay': return { x: BAY.x - 9, z: BAY.z - 17, yaw: BAY.yaw };
      case 'rescue': return { x: -18, z: 196, yaw: -Math.PI / 2 };
    }
  }
  /** Snow and the cells that count. */
  private lay(): void {
    const g = this.snow, z = g.terrain.zone;
    if (this.def.id === 'strip') {
      const near: Near = { d: 0, s: 0, side: 0, i: 0 };
      for (let k = 0; k < z.length; k++) if (z[k] === 1) { nearest(PATHS.green, (k % N) * CELL - HALF, Math.floor(k / N) * CELL - HALF, near); if (near.d < 11 && near.s > STRIP[0] && near.s < STRIP[1]) this.cells.push(k); }
    }
    if (this.def.id === 'lot' || this.def.id === 'bay') {
      const C = CORNER;
      for (let k = 0; k < z.length; k++) if (z[k] === 4) {
        const x = (k % N) * CELL - HALF, w = Math.floor(k / N) * CELL - HALF, want = this.def.id === 'bay' ? 0.04 : 0.26;
        if (want > g.depth[k]) g.add(k, (want - g.depth[k]) * CELL * CELL * 130, 130); else g.cut(k, g.depth[k] - want);
        if (this.def.id === 'lot' && Math.abs(x - C.x) < C.w && Math.abs(w - C.z) < C.d) this.cells.push(k);
      }
    }
  }
  /** Flags to stand in the snow: pairs for gates, corners for an area. */
  readonly flags: { x: number; z: number; yaw: number; blue: boolean }[] = [];
  private plant(): void {
    const out = this.flags;
    // the cloth hangs away from the gap, and the gates take turns red and blue
    this.gates.forEach((g, k) => { for (const q of [-1, 1]) out.push({ x: g.x + Math.cos(g.yaw) * g.half * q, z: g.z - Math.sin(g.yaw) * g.half * q, yaw: q > 0 ? g.yaw : g.yaw + Math.PI, blue: k % 2 === 1 }); });
    const box = (x: number, z: number, w: number, d: number) => { for (const a of [-1, 1]) for (const b of [-1, 1]) out.push({ x: x + a * w, z: z + b * d, yaw: a > 0 ? 0 : Math.PI, blue: false }); };
    if (this.def.id === 'lot') box(CORNER.x, CORNER.z, CORNER.w + 1, CORNER.d + 1);
    if (this.def.id === 'bay') { box(BAY.x, BAY.z, 1.9, 3.9); }
    if (this.def.id === 'strip') for (const s of STRIP) for (const q of [-12.5, 12.5]) { const a = along(s, q); out.push({ ...a, yaw: q > 0 ? a.yaw : a.yaw + Math.PI, blue: false }); }
  }
  /** Where to point the marker, if anywhere. */
  get goal(): { x: number; z: number; label: string } | null {
    const g = this.gates[this.next];
    if (g) return { x: g.x, z: g.z, label: `Gate ${this.next + 1} of ${this.gates.length}` };
    if (this.def.id === 'bay') return { x: BAY.x, z: BAY.z, label: 'The bay' };
    return null;
  }

  update(dt: number, s: Sight): void {
    if (this.done) return;
    if (!this.running) { this.side = this.across(s); if (Math.abs(s.speed) < 0.35) return; this.running = true; }
    this.t += dt;
    switch (this.def.id) {
      case 'strip': case 'lot': {
        if ((this.wait -= dt) > 0) return;
        this.wait = 0.25;
        const g = this.snow, groom = this.def.id === 'strip';
        let n = 0;
        for (const k of this.cells) if (groom ? g.quality[k] / 255 >= GROOMED_AT : g.depth[k] < 0.12) n++;
        this.part = Math.min(1, n / Math.max(1, this.cells.length) / (groom ? 0.9 : 0.85));
        break;
      }
      case 'climb': case 'slalom': {
        const g = this.gates[this.next], now = this.across(s);
        // crossing the line between the flags, or the line beyond them
        if (this.side < 0 && now >= 0) {
          const off = Math.abs((s.x - g.x) * Math.cos(g.yaw) - (s.z - g.z) * Math.sin(g.yaw));
          if (off < 24) { if (off > g.half + 0.3) { this.missed++; this.t += MISS; this.onGate?.(false); } else this.onGate?.(true); this.next++; }
        }
        this.part = this.next / this.gates.length;
        this.side = this.part < 1 ? this.across(s) : 0;
        break;
      }
      case 'drift': this.part = Math.min(1, (s.drift ?? 0) / 90); break;
      case 'bay': {
        const T = s.trailer;
        if (!T) break;
        const x = Math.abs(T.x - BAY.x), z = Math.abs(T.z - BAY.z), turn = Math.abs(Math.atan2(Math.sin(T.yaw - BAY.yaw), Math.cos(T.yaw - BAY.yaw)));
        const fit = x < 0.75 && z < 1.1 && turn < 0.16;
        this.still = fit && Math.abs(s.speed) < 0.15 ? this.still + dt : 0;
        this.part = this.still > 0.4 ? 1 : Math.max(0, Math.min(0.95, 1 - (Math.hypot(x, z) + turn * 4) / 24));
        break;
      }
      case 'rescue': if (!s.hurt) this.part = 1; break;
    }
    if (this.part >= 1) this.done = true;
  }
  onGate?: (ok: boolean) => void;
  /** Metres past the line of the next gate; negative is before it. */
  private across(s: Sight): number { const g = this.gates[this.next]; return g ? (s.x - g.x) * Math.sin(g.yaw) + (s.z - g.z) * Math.cos(g.yaw) : 0; }

  /** The medal still in reach, and the time it needs. */
  get hope(): { medal: Medal; under: number } | null { const m = medalFor(this.def, this.t); return m ? { medal: m, under: this.def.times[MEDALS.indexOf(m)] } : null; }
}
