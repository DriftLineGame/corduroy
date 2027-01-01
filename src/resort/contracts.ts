import { CELL, HALF, LIFT, N, PATHS, ROAD_PATH, RUNS, ratingOf } from '../world/layout';
import { lotCleared } from '../sim/machines';
import { roll } from './rng';
import { money } from './data';
import type { Resort } from './resort';

/**
 * Paid jobs from outside the hill. Each has one clear thing to do, a deadline, a price and a bonus for doing it
 * very well or early. Whether it is done is always measured on the real snow, the real clock and the real machines.
 */
export type ContractKind = 'lot' | 'drift' | 'road' | 'groom' | 'race' | 'tow' | 'tower' | 'pile' | 'snow' | 'parcel';
export interface Contract {
  id: string; kind: ContractKind; run?: string; x?: number; z?: number;
  /** Work only counts from here on, and has to be done by until. Hours since December 1. */
  from: number; until: number;
  pay: number; bonus: number;
  /** For jobs where the bonus is for speed: done before this. */
  early?: number;
  /** What was already there, or already made, when it began. */
  was?: number; uid?: string; /** The parcel has been picked up. */ got?: boolean;
  /** It was ready once, so that is only said once. */ told?: boolean;
}
export interface Contracts { day: number; offers: Contract[]; on: Contract[]; done: number; perfect: number; missed: number; earned: number }
export const emptyBoard = (): Contracts => ({ day: -1, offers: [], on: [], done: 0, perfect: 0, missed: 0, earned: 0 });
export const MOST = 2;
/** Where the children's tubing hill goes, and how wide the heap may be. */
export const TUBING: [number, number, number] = [62, 196, 9];
/** Where the county leaves its snow blower, beside the road into the lot. */
export const LENT: [number, number] = [151, 257];
export const PARCEL: [number, number] = [-40, 205];
const NEED = { lot: 90, lotFine: 97, road: 92, roadFine: 99, groom: 90, race: 95, pile: 30, pileFine: 42, snow: 600, snowFine: 900, drift: 90, driftFine: 98 };
/** How far a wind drift lies over the road from its middle, and how deep it is, metres. */
export const DRIFT = { r: 13, deep: 1.7 };

const name = (run?: string) => RUNS.find((r) => r.id === run)?.name ?? 'the run';
export interface Look { title: string; who: string; task: string; how: string; bonus: string }
/** Everything the player reads about a job. */
export function about(c: Contract): Look {
  switch (c.kind) {
    case 'lot': return { title: 'Clear the parking lot', who: 'Strait Coach Lines', task: `Clear ${NEED.lot}% of the lot before the buses come`, how: 'Use a plow truck. Push the snow right off the edges, and overlap your passes', bonus: `${NEED.lotFine}% clear` };
    case 'road': return { title: 'Plow the access road', who: 'The county', task: `The county plow is broken. Clear ${NEED.road}% of the road`, how: 'Use a plow truck. Angle the plow and go down one side, then back up the other', bonus: `${NEED.roadFine}% clear` };
    case 'drift': return { title: 'Cut through a wind drift', who: 'The county', task: `A drift ${DRIFT.deep} m deep has shut the access road. Clear ${NEED.drift}% of it`, how: 'The county lends you a snow blower, parked by the lot. Lower it, start it, aim the chute off the road and drive in', bonus: `${NEED.driftFine}% clear` };
    case 'groom': return { title: `Groom ${name(c.run)} overnight`, who: 'Comox ski school', task: `${NEED.groom}% of ${name(c.run)} at grade A or better, groomed after the hill shuts`, how: 'Use a snowcat. Go slowly with the tiller on and overlap your last stripe a little', bonus: 'Grade S' };
    case 'race': return { title: `Race course on ${name(c.run)}`, who: 'Strathcona racers', task: `${NEED.race}% of ${name(c.run)} at grade A or better by race morning`, how: 'Groom it the night before. Fresh snow after that spoils it, so watch the weather', bonus: 'Grade S' };
    case 'tow': return { title: 'Rescue a delivery van', who: 'Bakery van driver', task: 'Tow the van from the access road to the parking lot', how: 'Back a truck up to the van, press Triangle to hook it up, then pull gently', bonus: 'Done early' };
    case 'tower': return { title: 'Light for a film crew', who: 'Northlight Films', task: 'Bring their light tower from the garage to the marked spot on Lantern', how: 'Hook it behind a snowcat or a truck. Put it down inside the ring with Triangle', bonus: 'Done early' };
    case 'pile': return { title: 'Build the tubing hill', who: 'Cedar Bay school', task: `Push ${NEED.pile} m³ of packed snow into the ring past the garage`, how: 'Use a snowcat. Press D-pad down to dig the blade in, push about 30 metres of snow into the ring, then back out. Six pushes or so will do it', bonus: `${NEED.pileFine} m³` };
    case 'snow': return { title: 'Make snow for the cup', who: 'Island snow series', task: `Make ${NEED.snow} m³ of snow with your guns`, how: 'Walk to each snow gun and set it to When it is cold. Each needs a hydrant close by', bonus: `${NEED.snowFine} m³` };
    case 'parcel': return { title: 'Medicine for the top hut', who: 'Ski patrol', task: c.got ? 'Take it to the top of the lift' : 'Pick it up in front of the lodge, then take it to the top of the lift', how: 'The snowmobile is the quickest way. Lantern is the easy way up', bonus: 'Done early' };
  }
}

export class Board {
  private cells: number[] = [];
  private road: number[] = [];
  /** True while something is hooked up or being carried, so nothing is taken out of someone's hands. */
  held: (uid: string) => boolean = () => false;
  constructor(private readonly R: Resort) {
    const g = R.snow, z = g.terrain.zone;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - HALF, w = j * CELL - HALF, k = j * N + i;
      if (Math.hypot(x - TUBING[0], w - TUBING[1]) < TUBING[2]) this.cells.push(k);
      // the last stretch of the road, which is what a truck can reach from the base
      if (z[k] === 5 && w < 300 && w > 205) this.road.push(k);
    }
  }
  get s(): Contracts { return (this.R.s.work ??= emptyBoard()); }

  /** Packed snow standing in the ring, in cubic metres. Pressing it down changes nothing. */
  heap(): number { const g = this.R.snow; let kg = 0; for (const k of this.cells) kg += g.depth[k] * g.density[k]; return (kg * CELL * CELL) / 450; }
  roadClear(): number { const g = this.R.snow; let n = 0; for (const k of this.road) if (g.depth[k] < 0.11 || g.density[k] > 400) n++; return (n / Math.max(1, this.road.length)) * 100; }
  /** The road under a drift, as grid points. */
  private under(c: Contract): number[] { return this.road.filter((k) => Math.hypot((k % N) * CELL - HALF - c.x!, Math.floor(k / N) * CELL - HALF - c.z!) < DRIFT.r); }
  private drifted(c: Contract): number { const g = this.R.snow; let m = 0; for (const k of this.under(c)) m += Math.max(0, g.depth[k] - 0.1); return m; }
  /** How much of the drift is off the road, 0 to 100. */
  driftClear(c: Contract): number { return Math.max(0, 1 - this.drifted(c) / Math.max(0.01, c.was ?? 1)) * 100; }
  /** The wind has laid a long, smooth hump of packed snow across the road. */
  private blow(c: Contract): void {
    const g = this.R.snow, i0 = Math.round((c.x! + HALF) / CELL), j0 = Math.round((c.z! + HALF) / CELL);
    g.fine.settle();
    for (let j = j0 - 9; j <= j0 + 9; j++) for (let i = i0 - 9; i <= i0 + 9; i++) {
      const d = Math.hypot(i * CELL - HALF - c.x!, j * CELL - HALF - c.z!) / (DRIFT.r + 3), q = Math.max(0, 1 - d * d), want = DRIFT.deep * Math.min(1, q * 1.7), k = j * N + i;
      if (want > g.depth[k] + 0.05) g.add(k, (want - g.depth[k]) * CELL * CELL * 380, 380);
    }
  }
  private made(): number { return this.R.s.guns.reduce((a, g) => a + g.made, 0); }

  /** New offers each morning, from the day's own number so a loaded game sees the same ones. */
  morning(): void {
    const R = this.R, s = this.s, d = R.day;
    if (s.day === d) return;
    s.day = d;
    const Q = (n: number) => roll(R.s.seed, R.s.year + 77, d, n), t0 = d * 24, rich = 0.85 + Q(0) * 0.4, list: Contract[] = [];
    const add = (kind: ContractKind, until: number, pay: number, bonus: number, more: Partial<Contract> = {}) => { if (!s.on.some((c) => c.kind === kind)) list.push({ id: `${R.s.year}-${d}-${kind}`, kind, from: 0, until, pay: Math.round((pay * rich) / 50) * 50, bonus: Math.round((bonus * rich) / 50) * 50, ...more }); };
    const W = R.weather, tonight = W.guess(d, 0), next = W.guess(d, 1), cold = W.gunHours(d, 0), ready = RUNS.filter((r) => !R.trails.brush(r.id)), dump = Math.max(tonight.t < 1 ? tonight.fall : 0, next.t < 1 ? next.fall : 0);
    if (lotCleared(R.snow) < 70) add('lot', t0 + 33, 900, 400);
    if ((this.roadClear() < 70 || dump > 12) && !s.on.some((c) => c.kind === 'drift')) add('road', t0 + 30, 1300, 500);
    if (Q(5) < 0.3 && !s.on.some((c) => c.kind === 'road')) add('drift', t0 + 36, 1900, 700, { x: ROAD_PATH.x[24], z: ROAD_PATH.z[24] });
    const r = ready[Math.floor(Q(1) * ready.length)];
    if (r && !R.s.event) add('groom', t0 + 32.5, ratingOf(r) === 'green' ? 1700 : 2300, 800, { run: r.id, from: t0 + 15.6 });
    if (r && d % 3 === 1 && !R.s.event) add('race', t0 + 24 * (2 + Math.floor(Q(2) * 2)) + 8.5, ratingOf(r) === 'green' ? 2600 : ratingOf(r) === 'blue' ? 3400 : 4600, 1400, { run: r.id, from: t0 + 24 });
    if (!R.s.event && tonight.fall + W.guess(Math.max(0, d - 1), 0).fall > 5) { const i = 20 + Math.floor(Q(3) * 30); add('tow', t0 + 15, 700, 300, { x: ROAD_PATH.x[i] + 2.2, z: ROAD_PATH.z[i] + 1.4, early: t0 + 11.5 }); }
    { const P = PATHS.green, i = Math.floor(P.x.length * (0.3 + Q(4) * 0.4)); add('tower', t0 + 42, 1100, 450, { x: P.x[i], z: P.z[i], early: t0 + 20 }); }
    add('pile', t0 + 24 * 2 + 15, 1500, 700);
    if (cold > 5 && R.s.guns.length > 1) add('snow', t0 + 24 * 2 + 9, 1600, 700);
    add('parcel', t0 + 20, 450, 350);
    // three of them, best matched to the day first: weather jobs, then the rest in a random order
    const rank = (c: Contract) => (c.kind === 'lot' || c.kind === 'road' || c.kind === 'tow' || c.kind === 'drift' ? 2 : c.kind === 'snow' ? 1 : 0) + roll(R.s.seed, d, c.kind.charCodeAt(0), c.kind.charCodeAt(1)) * 1.6;
    s.offers = list.sort((a, b) => rank(b) - rank(a)).slice(0, 3);
  }

  /** Empty when it worked, otherwise why not. */
  take(id: string): string {
    const R = this.R, s = this.s, c = s.offers.find((o) => o.id === id);
    if (!c) return 'Someone else took that one';
    if (s.on.length >= MOST) return `You have ${MOST} jobs on already. Finish one first`;
    if (c.until - R.s.t < 1) return 'It is too late for that one';
    if (c.kind === 'tow') { if (R.s.event) return 'Deal with what is happening on the hill first'; R.s.event = { kind: 'tow', run: '', x: c.x!, z: c.z!, until: c.until, prize: 0, state: 'on', paid: true }; }
    if (c.kind === 'tower') { c.uid = `film-${R.s.next++}`; R.s.towers.push({ uid: c.uid, x: 50, z: 205 }); R.onOrder?.('tower', c.uid); }
    if (c.kind === 'drift') { s.offers = s.offers.filter((o) => o.kind !== 'road'); this.blow(c); c.was = this.drifted(c); c.uid = `county-${R.s.next++}`; R.s.rigs.push({ uid: c.uid, model: 'blower', cond: 1, fuel: 1, x: LENT[0], z: LENT[1], gift: true, lent: true }); R.onOrder?.('blower', c.uid); }
    if (c.kind === 'road') s.offers = s.offers.filter((o) => o.kind !== 'drift');
    if (c.kind === 'pile') c.was = this.heap();
    if (c.kind === 'snow') c.was = this.made();
    // speed bonuses run from when it is taken, so taking it late is not a trap
    if (c.kind === 'parcel') { c.until = Math.min(c.until, R.s.t + 2); c.early = R.s.t + 0.6; } else if (c.early) c.early = Math.max(c.early, Math.min(c.until - 0.5, R.s.t + 2.5));
    s.offers = s.offers.filter((o) => o !== c); s.on.push(c);
    return '';
  }

  /** How far along it is: 0 to 1, whether that earns the pay and the bonus, and the same in words. */
  state(c: Contract): { part: number; met: boolean; fine: boolean; say: string } {
    const R = this.R, t = R.s.t, of = (v: number, need: number, top: number, unit: string) => ({ part: Math.min(1, Math.max(0, v / need)), met: v >= need, fine: v >= top, say: `${Math.floor(Math.max(0, v))}${unit} of ${need}${unit}` });
    if (c.from > t) return { part: 0, met: false, fine: false, say: `Starts at ${R.clock(c.from)}` };
    switch (c.kind) {
      case 'lot': return of(lotCleared(R.snow), NEED.lot, NEED.lotFine, '%');
      case 'road': return of(this.roadClear(), NEED.road, NEED.roadFine, '%');
      case 'drift': return of(this.driftClear(c), NEED.drift, NEED.driftFine, '%');
      case 'groom': case 'race': {
        const g = R.trails.scores.score(c.run!), need = c.kind === 'race' ? NEED.race : NEED.groom, good = g.grade === 'A' || g.grade === 'S';
        return { part: Math.min(1, g.percent / need) * (good || g.percent < 20 ? 1 : 0.9), met: g.percent >= need && good, fine: g.percent >= need && g.grade === 'S', say: `${Math.floor(g.percent)}% of ${need}%${g.percent > 5 ? `, grade ${g.grade === '-' ? 'none' : g.grade}` : ''}` };
      }
      case 'pile': return of(this.heap() - (c.was ?? 0), NEED.pile, NEED.pileFine, ' m³');
      case 'snow': return of(this.made() - (c.was ?? 0), NEED.snow, NEED.snowFine, ' m³');
      case 'tower': { const o = R.s.towers.find((q) => q.uid === c.uid), d = o ? Math.hypot(o.x - c.x!, o.z - c.z!) : 999, near = d < 11; return { part: near ? 1 : Math.max(0, 1 - d / 420), met: near && !this.held(c.uid!), fine: near && !this.held(c.uid!) && t <= (c.early ?? 0), say: near ? 'Put it down here' : `${Math.round(d)} m to go` }; }
      case 'tow': case 'parcel': return { part: c.got ? 0.5 : 0, met: false, fine: false, say: c.got ? 'You have it' : c.kind === 'tow' ? 'Waiting on the road' : 'Waiting at the lodge' };
    }
  }

  /** Looks at every job in hand. Called on the resort's own steps and often while playing. */
  check(): void {
    if (this.s.day < 0) this.morning(); // a new winter, or a game saved before there were jobs
    for (const c of [...this.s.on]) {
      const q = this.state(c), late = this.R.s.t >= c.until - 1e-6;
      if (q.fine) this.end(c, true);
      else if (q.met && (late || c.kind === 'tower')) this.end(c, false);
      else if (late) this.fail(c);
      else if (q.met && !c.told) { c.told = true; this.R.onNews?.(`${about(c).title}: good enough to hand in. Keep going for the bonus: ${about(c).bonus.toLowerCase()}`, true); }
    }
  }
  handIn(id: string): string { const c = this.s.on.find((o) => o.id === id); if (!c || !this.state(c).met) return 'It is not finished yet'; this.end(c, false); return ''; }
  /** The van is in the lot. */
  towed(): void { const c = this.s.on.find((o) => o.kind === 'tow'); if (c) this.end(c, this.R.s.t <= (c.early ?? 0)); }
  /** Someone walked, rode or drove to this place. */
  at(x: number, z: number): void {
    const c = this.s.on.find((o) => o.kind === 'parcel'); if (!c) return;
    if (!c.got) { if (Math.hypot(x - PARCEL[0], z - PARCEL[1]) < 9) { c.got = true; this.R.onNews?.('You have the medicine. Take it to the top of the lift', true); } } else if (Math.hypot(x - LIFT.top[0], z - LIFT.top[1]) < 16) this.end(c, this.R.s.t <= (c.early ?? 0));
  }
  drop(id: string): void { const c = this.s.on.find((o) => o.id === id); if (c) this.fail(c, true); }
  /** Where to go for it, if it is one place. */
  place(c: Contract): { x: number; z: number; r: number; label: string } | null {
    if (c.from > this.R.s.t) return null;
    if (c.kind === 'tower') return { x: c.x!, z: c.z!, r: 11, label: 'Film crew' };
    if (c.kind === 'drift') return { x: c.x!, z: c.z!, r: DRIFT.r, label: 'Wind drift' };
    if (c.kind === 'pile') return { x: TUBING[0], z: TUBING[1], r: TUBING[2], label: 'Tubing hill' };
    if (c.kind === 'parcel') return c.got ? { x: LIFT.top[0], z: LIFT.top[1], r: 16, label: 'Top hut' } : { x: PARCEL[0], z: PARCEL[1], r: 9, label: 'Medicine' };
    if (c.kind === 'tow') { const e = this.R.s.event; return e?.kind === 'tow' ? { x: e.x, z: e.z, r: 6, label: 'Van' } : null; }
    return null;
  }

  private gone(c: Contract): void { this.s.on = this.s.on.filter((o) => o !== c); if (c.uid && c.kind !== 'drift') this.R.forget(c.uid); }
  /** A lent machine goes home once its job is over and nobody is near it. busy says whether someone is. */
  tidy(busy: (r: { uid: string; x: number; z: number }) => boolean): void { for (const r of [...this.R.s.rigs]) if (r.lent && !this.s.on.some((c) => c.uid === r.uid) && !busy(r)) this.R.forget(r.uid); }
  /** What just happened, for the summary on the screen. */
  onEnd?: (c: Contract, paid: number, fine: boolean) => void;
  private end(c: Contract, fine: boolean): void {
    const R = this.R, s = this.s, v = c.pay + (fine ? c.bonus : 0);
    this.gone(c); s.done++; if (fine) s.perfect++; s.earned += v;
    R.pay('Contracts', v); R.note(`${about(c).title}: ${money(v)}`);
    if (R.s.phase === 'season') R.rateHill(fine ? 5 : 4, fine ? 6 : 4);
    R.tell(`${about(c).who} paid ${money(v)}${fine ? ', bonus and all' : ''}`); this.onEnd?.(c, v, fine);
  }
  private fail(c: Contract, quit = false): void {
    const R = this.R; this.gone(c); this.s.missed++;
    if (c.kind === 'tow' && R.s.event?.paid) R.s.event = null;
    if (R.s.phase === 'season' && !quit) R.rateHill(2, 4);
    R.tell(quit ? `You gave up a job: ${about(c).title.toLowerCase()}` : `Out of time: ${about(c).title.toLowerCase()}. No pay for that one`, true); R.note(`Missed a job: ${about(c).title.toLowerCase()}`);
  }
}
