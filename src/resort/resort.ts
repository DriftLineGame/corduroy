import { newTrailer, type TrailerState } from '../sim/trailer';
import { ANNEX, CELL, HALF, LIFT, PEAK, LOT, lotArea, lotTop, N, PATHS, ROAD_PATH, RUNS, nearest, ratingOf, type Near, type RunDef } from '../world/layout';
import { clamp, lerp } from '../world/noise';
import type { SnowGrid } from '../world/snow';
import { gradeOf } from '../world/snow';
import { Board, type Contracts } from './contracts';
import { Food, FORKLIFT, type Kitchen } from './food';
import { SUMMIT_LIFT, CLEARING, DIFFICULTY, EXTRAS, FOOD, FUEL_PRICE, GRANT, GUNS, HANDS, HYDRANT, LIFTMODEL, LIFTS, LOAN, LOCALS, MODEL, RUNNING, SEASON_MAX, TOWER, money, type Difficulty, type Extra, type Hand, type Switch } from './data';
import { choose, descend, feel, rate, write, type Guest, type OpenRun, type Review, type Scene } from './guests';
import { Ledger, type Heading, type Sums } from './ledger';
import { Paving } from './lot';
import { LINES, PARK, fit, isJump, parkFun, placeFor, placeLine, shape, shapeOf, spec, wearPark, type Design, type Dims, type Feature, type FeatureKind, type Park } from './park';
import { rng, roll } from './rng';
import { SnowSky, traffic } from './snowsky';
import { MIN_DEPTH, MIN_GAP, type Condition, type Light, type Trails } from './trails';
import { PICKS, WILD, WINTER, Weather, rollWinter, type Sky, type Wild, type Now, type Winter, type WinterType } from './weather';

const cap = (t: string): string => t[0].toUpperCase() + t.slice(1);
export const STEP = 0.05;
/** When the lift starts and stops, by day and in the evening. The player can move all four. */
export interface Hours { open: number; shut: number; night: number; end: number }
export const HOURS: Hours = { open: 9, shut: 15.5, night: 16, end: 21 };
/** Guests may turn up this many hours before the first chair, and wait in line. */
export const EARLY = 0.75;
/** How far a day has come. */
const DAWN = 0, GATES = 1, DAY = 2, BETWEEN = 3, EVENING = 4, DONE = 5;
export interface Rig { uid: string; model: string; cond: number; fuel: number; x: number; z: number; rent?: { until: number; rate: number }; busy?: number; broken?: boolean; /** Came with the hill: takes no place in the garage, and is never sold. */ gift?: boolean; /** Lent for a paid job. It goes home when nobody is in it. */ lent?: boolean }
export interface Gun { uid: string; /** Which way its tongue points, when the barrel has been turned from it. */ at?: number; model: string; x: number; z: number; yaw: number; on: boolean; auto: boolean; made: number; rent?: { until: number; rate: number } }
export interface Tower { uid: string; x: number; z: number; /** Which way its tongue points, once it has been moved. */ at?: number; rent?: { until: number; rate: number } }
export type Task = 'groom' | 'plow' | 'clear' | 'lift' | 'fix' | 'spread' | 'park';
export const TASK: Record<Task, string> = { groom: 'Groom', plow: 'Plow the lot', clear: 'Clear', lift: 'Service the lift', fix: 'Repair', spread: 'Spread piles on', park: 'Reshape the park' };
export interface Job { id: number; task: Task; target: string; hand: string; rig: string; start: number; hours: number; done: number; pay: number; quality: number; held: string }
export interface PlanRow { task: Task; target: string; hand: string; rig: string }
export interface Happening { kind: 'race' | 'rescue' | 'tow' | 'contest'; run: string; x: number; z: number; until: number; prize: number; state: 'offered' | 'on'; carried?: boolean; /** It is a paid job, settled by the contract. */ paid?: boolean; /** Which way a stuck car points, once it has been moved. */ yaw?: number }
export interface Goal { id: string; text: string; reward: number; done: boolean; aim: number }
export interface DayReport { day: number; guests: number; turned: number; passes: number; sums: Sums; net: number; stars: number; was: number; weather: string; wild?: Wild; high: number; low: number; snow: number; reviews: Review[]; notes: string[]; best: string }
export interface Season { year: number; type: WinterType; days: number; length: number; snow: number; bestDay: number; bestDate: number; stars: number; profit: number; guests: number; photo?: string; payout: number; goals: string[] }
export interface Fault { id: number; since: number }
export const FAULTS: { clue: string; fix: string }[] = [
  { clue: 'The motor hums, but the big wheel does not turn', fix: 'Release the stuck brake' },
  { clue: 'A red light blinks on the gate by the loading line', fix: 'Reset the safety gate' },
  { clue: 'The rope sits crooked on the first tower wheel', fix: 'Set the rope back in its wheel' },
  { clue: 'The control box is dead and smells warm', fix: 'Change the blown fuse' },
];

/** What is said when the weather stops the lift, and what goes in the day's report. */
/** A sentence used in the middle of another one. */
const low = (t: string) => t[0].toLowerCase() + t.slice(1);
const HOLD: Record<string, [string, string]> = { wind: ['The lift is on wind hold', 'Wind stopped the lift'], lightning: ['Lightning is close. The lift has to wait', 'Lightning stopped the lift'], ice: ['The lift is coated in ice and cannot run', 'Ice stopped the lift'], cold: ['It is too cold to run the lift safely', 'The cold stopped the lift'] };
interface State {
  seed: number; year: number; level: Difficulty; off: Partial<Record<Switch, boolean>>; t: number; phase: 'before' | 'season' | 'over' | 'lost';
  runs: string[]; limit: number; price: number; evePrice: number; evening: boolean; openDay: number; daysOpen: number;
  loan: number; missed: number; stars: number; weight: number; reviews: Review[]; lift: { model: string; health: number; fault: Fault | null; hold: boolean; /** Hours until the ice on it melts. */ iced?: number };
  /** Opening hours, and which runs open in the evening. Missing means the usual ones. */ hours?: Hours; night?: string[];
  /** The day the hill is being kept shut, and the first day rare weather may start this winter. */
  shut?: number; wildFrom?: number;
  rigs: Rig[]; guns: Gun[]; hydrants: [number, number][]; towers: Tower[]; extras: Partial<Record<string, number>>; orders: { what: string; id: string; day: number }[];
  /** Paid jobs from outside. */ work?: Contracts;
  /** The food court in the lodge. */ food?: Kitchen;
  /** Free Play: everything costs nothing and arrives at once. The sky can be held, and the clock stopped. */
  free?: boolean; /** It began with the larger purse, or has been given the difference. */ grant?: boolean; sky?: Sky; still?: boolean;
  park?: Park; /** Designs the player saved. */ designs?: Design[]; jobs: Job[]; plan: PlanRow[]; planOn: boolean; next: number; hired: string[]; event: Happening | null; quiet: number; goals: Goal[]; picks: Goal[]; insured: boolean; history: Season[]; reports: DayReport[]; fell: number; bestDay: [number, number]; total: number; radio: { t: number; text: string }[]; lost: string[]; photo?: string; last?: WinterType; own: RunDef[]; trailer: TrailerState; /** The second mountain is yours. */ peak?: boolean; ignored: number; dayFell: number; starsAm: number;
}
export interface Offer { run: string; name: string; ok: boolean; can: boolean; why: string; c: Condition }
export interface Forecast { ok: string }
const HOLIDAYS: [number, number, string][] = [[23, 32, 'Christmas holidays'], [75, 77, 'the February long weekend'], [102, 110, 'spring break']];
const START_VALUE: Record<string, number> = { cat: 30000, truck: 12000 };
export const POPULAR: [number, number][] = [[1, 22], [1.5, 40], [2, 120], [3, 300], [4, 600], [5, 1000]];

/** The snowmobile that comes with a hill, for quick trips and rescues. Each mountain has its own. */
export const GIFT = { home: { uid: 'sled', x: 43.6, z: 213 }, peak: { uid: 'sled-peak', x: -136, z: -326 } };
/** The forklift stands between the lodge and the garage, for the food that comes on pallets. */
export const giftLift = (): Rig => ({ ...FORKLIFT, model: 'forklift', cond: 0.85, fuel: 1, gift: true });
export const giftSled = (at: 'home' | 'peak'): Rig => ({ ...GIFT[at], model: 'sled', cond: 0.8, fuel: 1, gift: true });

/** What every new resort owns for making snow: three guns along the lower half of Lantern, off the edge where they are out of the snowcat's way, each beside its own water. */
export const STARTER: { guns: Gun[]; hydrants: [number, number][] } = {
  guns: [
    { uid: 'gun1', model: 'gun', x: -98, z: 190.5, yaw: -2.2, on: false, auto: false, made: 0 },
    { uid: 'gunB', model: 'gun', x: -143.4, z: 122.5, yaw: -2.6, on: false, auto: false, made: 0 },
    { uid: 'gunC', model: 'gun', x: -119.3, z: 33.5, yaw: 2.34, on: false, auto: false, made: 0 },
  ],
  hydrants: [[-104, 196], [-138.9, 122.5], [-123.6, 32.3]],
};

/**
 * The business and the living hill. It only ever moves in steps of three minutes, so skipping a night
 * and playing through it run exactly the same code. Snow is never copied: guests, advice and crew all
 * read and change the one snow grid.
 */
export class Resort {
  readonly weather = new Weather();
  readonly sky: SnowSky;
  readonly book = new Ledger();
  readonly board: Board;
  readonly food = new Food(this);
  s!: State;
  winter!: Winter;
  now: Now;
  guests: Guest[] = [];
  /** Today so far. */
  today: { guests: number; turned: number; passes: number; reviews: Review[]; notes: string[]; due: number; sold: number; eveDue: number; eveSold: number; high: number; low: number; best: string; /** Hours rare weather kept the lift still with guests waiting. */ held?: number; /** How far the day has come. */ stage: number; /** There will be evening skiing. */ eve?: boolean; counted?: boolean } = { guests: 0, turned: 0, passes: 0, reviews: [] as Review[], notes: [] as string[], due: 0, sold: 0, eveDue: 0, eveSold: 0, high: -99, low: 99, best: '', stage: DAWN };
  /** Runs open right now with their snow. */
  open: OpenRun[] = [];
  /** Runs that open next, while guests wait for the first chair. */
  ready: OpenRun[] = [];
  /** Runs that were open until closing time. Whoever caught the last chair still skis down them. */
  last: string[] = [];
  private r: () => number = rng(1);
  private look = 0;
  private slid: Record<string, number> = {};
  /** Only the runs, for quick simulations. */
  fast = false;
  skipping = false;
  /** Short messages for the screen. */
  onNews?: (text: string, big?: boolean) => void;
  onReport?: (r: DayReport) => void;
  /** Trees that crew took down. */
  onCut?: (ids: number[]) => void;
  onOrder?: (what: string, id: string) => void;
  onGone?: (uid: string) => void;
  onSeason?: (s: Season) => void;
  onLost?: () => void;
  onRuns?: () => void;
  /** The ground under the parking lot changed: redraw it. */
  onPave?: () => void;
  private every!: Uint32Array;
  private readonly lot: number[] = [];
  private readonly paving: Paving;
  private readonly road: number[] = [];

  constructor(readonly snow: SnowGrid, readonly trails: Trails) {
    this.sky = new SnowSky(snow);
    this.paving = new Paving(snow, trails);
    this.survey();
    this.now = {} as Now;
    this.board = new Board(this);
    this.fresh(1, 'normal');
  }

  /** Which grid cells are lot and road. */
  private survey(): void {
    const z = this.snow.terrain.zone, all: number[] = []; this.lot.length = this.road.length = 0;
    for (let k = 0; k < z.length; k++) { if (z[k] === 4) this.lot.push(k); else if (z[k] === 5 && (k % N) * CELL - HALF < 210) this.road.push(k); }
    for (const r of RUNS) for (const k of this.trails.scores.list(r.id)) all.push(k);
    this.every = Uint32Array.from([...new Set([...all, ...this.lot, ...this.road])]);
  }
  /** Make the ground match how big a lot has been paid for. */
  private pave(plowed = false): void {
    const n = Math.min(ANNEX.length, this.s.extras.lot ?? 0);
    if (n === this.paving.n && !plowed) return;
    const cut = this.paving.lay(n, plowed); this.survey();
    if (cut.length) this.onCut?.(cut);
    this.onPave?.();
  }

  // ------------------------------------------------------------------ starting out
  fresh(seed: number, level: Difficulty, off: State['off'] = {}, t = 6.6, free = false): void {
    const D = DIFFICULTY[level];
    this.s = {
      seed, year: 0, level, off, t, phase: 'before', runs: ['green'], limit: 0, price: 45, evePrice: 28, evening: false, openDay: -1, daysOpen: 0, loan: LOAN.start, missed: 0, stars: 1.5, weight: 700, reviews: [],
      lift: { model: 'double', health: 0.8, fault: null, hold: false }, rigs: [{ uid: 'cat', model: 'cat', cond: 0.72, fuel: 0.82, x: 33.7, z: 214 }, { uid: 'truck', model: 'truck', cond: 0.7, fuel: 0.82, x: 24, z: 214.5 }, giftSled('home'), giftLift()],
      guns: STARTER.guns.map((g) => ({ ...g })), hydrants: STARTER.hydrants.map(([x, z]) => [x, z]), towers: [], extras: {}, orders: [], jobs: [], plan: [], planOn: false, next: 1, hired: [], event: null, quiet: 6, goals: [], picks: [], insured: false, history: [], reports: [], fell: 0, bestDay: [0, 0], total: 0, radio: [], lost: [], own: [], trailer: newTrailer(), ignored: 0, dayFell: 0, starsAm: 1.5,
    };
    this.s.grant = true;
    this.pave();
    if (free) { this.s.free = true; this.s.loan = 0; }
    this.book.start(free ? 1e6 : D.cash);
    this.holdSky();
    this.from = { loan: this.s.loan, runs: 1, total: 0 }; this.slid = {}; this.fun = 0;
    this.begin();
  }
  /** Roll the coming winter. Nothing about it is shown except a vague hint. */
  private begin(): void {
    const s = this.s, w = (this.winter = rollWinter(s.seed, s.year, { climate: !s.off.climate, kind: s.level !== 'hard', last: s.last }));
    s.wildFrom = 0; s.shut = -1;
    this.weather.set(s.seed, s.year, w, s.off.wild ? -1 : 0);
    this.r = rng(Math.imul(s.seed, 97) + s.year * 31337 + Math.round(s.t * 20));
    s.picks = this.offerGoals();
    this.sky.reset(); this.guests.length = 0; this.open = []; this.ready = []; this.last = []; this.dawn();
    this.weather.at(this.day, this.hour, this.now);
    if (s.work) { s.work.on = []; s.work.offers = []; s.work.day = -1; s.towers = s.towers.filter((t) => !t.uid.startsWith('film-')); }
  }
  private dawn(): void { this.today = { guests: 0, turned: 0, passes: 0, reviews: [], notes: [], due: 0, sold: 0, eveDue: 0, eveSold: 0, high: -99, low: 99, best: '', stage: DAWN }; this.s.starsAm = this.s.stars; this.s.dayFell = 0; }

  get day(): number { return Math.floor(this.s.t / 24 + 1e-7); }
  get hour(): number { return this.s.t - this.day * 24; }
  get cash(): number { return this.book.cash; }
  get rules() { return DIFFICULTY[this.s.level]; }
  /** 0 Monday to 6 Sunday. December 1 falls on a different weekday each year. */
  weekday(day = this.day): number { return (day + 1 + this.s.year * 2) % 7; }
  holiday(day = this.day): string { return HOLIDAYS.find(([a, b]) => day >= a && day <= b)?.[2] ?? ''; }
  get dark(): boolean { return this.hour > 16.4 || this.hour < 7.4; }
  /** In Free Play nothing costs anything. */
  pay(h: Heading, v: number): void { if (!this.s.free || v > 0) this.write(h, v); }
  /** Free Play: hold one sky, or let the winter have its way again. */
  holdSky(k: Sky | undefined = this.s.sky): void { if (k) this.s.sky = k; else delete this.s.sky; this.weather.hold = (this.s.free && k && PICKS[k]) || null; this.weather.at(this.day, this.hour, this.now); }
  /** Free Play: a fall of new snow, all at once. */
  freshSnow(cm: number): void { this.sky.add({ ...this.now, temp: -8, rain: 0, snow: cm }, 1, 0); this.sky.flush(); }
  private write(h: Heading, v: number): void { this.book.put(this.day, h, v); }
  /** Spend on something that can wait. Returns why not, or nothing when paid. */
  spend(h: Heading, v: number): string { if (this.cash < v) return `That costs ${money(v)}, and you have ${money(this.cash)}`; this.pay(h, -v); return ''; }
  tell(text: string, big = false): void { if (this.s.free && text.endsWith('arrives tomorrow at 7:00')) return; this.s.radio.unshift({ t: this.s.t, text }); this.s.radio.length = Math.min(30, this.s.radio.length); this.onNews?.(text, big); }
  note(text: string): void { if (!this.today.notes.includes(text)) this.today.notes.push(text); }

  // ------------------------------------------------------------------ time
  /** Catch up with the clock. Skips and play take the same steps. */
  until(t: number, skipping = false): void {
    this.skipping = skipping;
    while (this.s.t + STEP <= t + 1e-9 && this.s.phase !== 'over' && this.s.phase !== 'lost') this.tick();
    if (this.s.phase === 'over' || this.s.phase === 'lost') this.s.t = Math.max(this.s.t, t - STEP);
    if (skipping || this.fast) this.settle();
    this.skipping = false;
  }
  private settle(): void { if (this.fast) this.sky.only(this.every); else if (this.skipping) this.sky.flush(); }

  private tick(): void {
    const s = this.s, d = this.day, h = this.hour, H = STEP, w = this.weather.at(d, h, this.now), next = h + H, cross = (x: number) => h < x - 1e-6 && next >= x - 1e-6;
    this.today.high = Math.max(this.today.high, w.temp); this.today.low = Math.min(this.today.low, w.temp);
    const sun = Math.max(0, Math.sin(((h - 7.7) / 9) * Math.PI)) * (h > 7.7 && h < 16.7 ? 1 : 0) * (1 - w.cloud * 0.85) * (0.55 + d / 160);
    this.sky.add(w, H, sun); s.fell += w.snow * H; s.dayFell += w.snow * H;
    this.guns(H);
    this.storm(H, w);
    this.crew(H);
    this.lift(H, w, h);
    if (s.phase === 'season' && this.today.stage > DAWN && (this.today.stage < DONE || this.guests.length)) this.people(H, h);
    if (cross(6.5)) this.countyPlow();
    if (cross(7)) this.morning();
    if (cross(12) && this.today.due > 0) this.countyPlow();
    if (s.phase === 'season') this.stages(next + 1e-6);
    s.t = Math.round((s.t + H) * 1000) / 1000;
    this.board.check();
    if (s.event && s.t > s.event.until) this.eventOver();
    if (this.day !== d) this.midnight(d);
  }

  /** Shared-out weather damage, and fuel for lights. */
  private storm(H: number, w: Now): void {
    if (w.snow > 1.2 && w.wind > 10) for (const m of this.s.rigs) if (!m.busy && !this.sheltered(m)) m.cond = Math.max(0.05, m.cond - 0.0035 * H * 4);
    for (const t of this.s.towers) if (t && this.lit(this.hour)) this.pay('Lights', -1.6 * H);
  }
  lit(h: number): boolean { const t = this.hours; return this.s.evening && this.s.phase === 'season' && h > t.night - 0.4 && h < t.end + 0.3; }
  sheltered(m: Rig): boolean { return Math.abs(m.x - 34) < 24 + (this.s.extras.bay ?? 0) * 7 && m.z > 198 && m.z < 250; }

  private morning(): void {
    const s = this.s, day = this.day;
    for (const o of s.orders.filter((x) => x.day <= day)) { this.arrive(o.what, o.id); }
    s.orders = s.orders.filter((x) => x.day > day);
    for (const m of [...s.rigs, ...s.guns, ...s.towers]) if (m.rent) {
      const left = m.rent.until - day, name = this.nameOf(m.uid);
      if (left === 1) this.tell(`${name} is due back tomorrow`);
      if (left === 0) this.tell(`${name} is due back today. Park it by the garage, then return it on the computer`);
      if (left < 0) { this.pay('Fees', -1.5 * m.rent.rate); this.note(`${name} is late: ${money(1.5 * m.rent.rate)} a day`); this.tell(`${name} is ${-left} day${left < -1 ? 's' : ''} late. Late fee ${money(1.5 * m.rent.rate)}`); }
    }
    for (const k of [0, 1, 3]) { const q = this.weather.day(day + k); if (!q.wild || q.nth) continue; const W = WILD[q.wild]; this.tell(k === 3 ? `Early warning: ${W.name.toLowerCase()} possible in three days. ${W.about}` : k ? `${W.name} warning for tomorrow. ${W.before}` : `${W.name}. ${W.now}${W.close ? '. Most hills would stay closed today' : ''}`, true); }
    for (const k of [1, 2]) if (!this.weather.day(day + k).wild && this.weather.day(day + k).sky === 'blizzard' && this.weather.day(day + k - 1).sky !== 'blizzard') this.tell(k === 1 ? 'Storm warning: a blizzard is due tomorrow. Get machines under cover' : 'A big storm may arrive in two days', true);
    const g = this.weather.guess(day, 1);
    if (!g.wild && g.t > 2 && this.now.temp < 2 && s.phase === 'season') this.tell('A warm spell is on the way. Thin runs will suffer');
    if (this.holiday(day + 3) && !this.holiday(day + 2)) this.tell(`${this.holiday(day + 3)[0].toUpperCase() + this.holiday(day + 3).slice(1)} start in three days. Expect a crowd`, true);
    this.happen();
    this.board.morning();
    this.food.morning();
    if (s.phase === 'season' && day >= SEASON_MAX) this.endSeason('The last possible day of the season has come');
    if (s.phase === 'season' && day > 60 && !this.offers().some((o) => o.can) && this.weather.gunHours(day, 0) < 4) this.endSeason('There is no longer enough snow to open any run');
  }
  /** The county clears the public road, but never in the middle of a blizzard. The lot is yours. */
  private countyPlow(): void {
    if (this.board.s.on.some((c) => c.kind === 'road' || c.kind === 'drift')) return; // someone else has the job
    if (this.now.sky === 'blizzard' && this.now.snow > 1) return;
    const g = this.snow;
    let deep = 0;
    for (const k of this.road) deep = Math.max(deep, g.density[k] < 350 || g.depth[k] > 0.4 ? g.depth[k] : 0);
    if (deep < 0.14) return;
    this.settle();
    for (const k of this.road) if (g.depth[k] > 0.09) { g.depth[k] = 0.08; g.density[k] = 420; g.surface[k] = g.terrain.h[k] + 0.08; }
    if (!this.fast) for (const k of this.road) g.touch(k);
  }

  private midnight(day: number): void {
    const s = this.s, wk = (this.day % 7) === 6;
    if (!s.reports.some((r) => r.day === day) && (this.today.guests || s.phase === 'season')) this.report();
    if (s.phase === 'season' || s.phase === 'before') {
      if (wk) this.payday();
      if (wk) this.pay('Overheads', -this.weekly());
      if (wk) this.food.weekEnd();
    }
    s.lift.health = Math.max(0.02, s.lift.health - 0.002);
    this.dawn();
    for (const g of s.goals) if (!g.done && this.reached(g)) this.won(g);
  }
  weekly(): number { return Math.round((RUNNING.weekly + LIFTMODEL[this.s.lift.model].weekly + (this.s.peak ? SUMMIT_LIFT.weekly : 0)) * (this.s.phase === 'season' ? 1 : 0.6)); }
  private payday(): void {
    const s = this.s;
    if (s.loan <= 0) return;
    const interest = (s.loan * LOAN.rate) / 52, due = Math.min(LOAN.weekly, s.loan + interest);
    if (this.cash >= due) { this.pay('Interest', -interest); this.pay('Loan', -(due - interest)); s.loan = Math.max(0, Math.round((s.loan - (due - interest)) * 100) / 100); if (s.missed) s.missed = 0; if (s.loan === 0) this.tell('The loan is paid off. The hill is all yours', true); return; }
    s.loan = Math.round((s.loan + interest) * 100) / 100;
    s.missed++;
    this.note('A loan payment was missed');
    if (s.level === 'relaxed') { this.tell('You could not make the loan payment. The bank gave you another week', true); s.missed = 0; return; }
    if (s.missed < 3) { this.tell(`Loan payment missed, ${s.missed} of 3. ${s.level === 'hard' ? 'A third one closes the hill for good' : 'After a third one the bank sells a machine'}`, true); return; }
    if (s.level === 'hard') { s.phase = 'lost'; this.tell('Three payments missed. The bank has taken the hill', true); this.onLost?.(); return; }
    const best = s.rigs.filter((m) => !m.rent && !m.gift && !m.busy && MODEL[m.model].buy > 0).sort((a, b) => MODEL[b.model].buy - MODEL[a.model].buy)[0];
    s.missed = 0;
    if (best) { const v = this.worth(best.uid); this.remove(best.uid); s.loan = Math.max(0, s.loan - v); this.tell(`The bank sold your ${MODEL[best.model].name.toLowerCase()} for ${money(v)} and took it off the loan`, true); } else { s.loan += 4000; this.tell('The bank found nothing to sell, so it added $4,000 to the loan and started again', true); }
  }
  /** Bills in the next days, so trouble is never a surprise. */
  bills(days = 8): { day: number; what: string; amount: number }[] {
    const out: { day: number; what: string; amount: number }[] = [], s = this.s;
    for (let d = this.day; d < this.day + days; d++) if ((d + 1) % 7 === 6) { if (s.loan > 0) out.push({ day: d, what: 'Loan payment', amount: Math.min(LOAN.weekly, s.loan) }); out.push({ day: d, what: 'Weekly overheads', amount: this.weekly() }); const c = this.food.chef; if (c && s.phase === 'season') out.push({ day: d, what: `${c.name}'s wages`, amount: c.pay }); }
    for (const m of [...s.rigs, ...s.guns, ...s.towers]) if (m.rent && m.rent.until < this.day + days) out.push({ day: m.rent.until, what: `${this.nameOf(m.uid)} due back`, amount: 0 });
    return out.sort((a, b) => a.day - b.day);
  }
  payLoan(v: number): string { const p = Math.min(v, this.s.loan), no = this.spend('Loan', p); if (!no) { this.s.loan = Math.round((this.s.loan - p) * 100) / 100; if (this.s.loan === 0) this.tell('The loan is paid off. The hill is all yours', true); } return no; }

  // ------------------------------------------------------------------ opening
  lights(): Light[] { return this.s.towers.map((t) => ({ x: t.x, z: t.z, r: TOWER.reach })); }
  offers(): Offer[] {
    return RUNS.map((r) => {
      const c = this.trails.condition(r.id, this.lights()), brush = this.trails.brush(r.id), all = this.trails.cleared(r.id), cm = Math.round(c.depth * 100);
      const can = brush === 0 && c.depth >= 0.12;
      const why = brush ? `Overgrown, ${Math.floor(all * 100)}% cleared` : c.depth < 0.12 ? `Only ${cm} cm of snow. It cannot open` : c.depth < MIN_DEPTH ? `Thin: ${cm} cm. It should have 30` : c.gap > MIN_GAP ? 'There is a bare patch wider than 3 metres' : c.ice > 0.45 ? 'Icy. Groom it before opening' : c.fresh < 0.05 && c.groomed < 0.35 ? 'Rough. It needs grooming' : `Ready, ${cm} cm`;
      return { run: r.id, name: r.name, can, ok: can && c.depth >= MIN_DEPTH && c.gap <= MIN_GAP, why, c };
    });
  }
  /** What the ski patrol would do today. */
  advice(): { runs: string[]; limit: number; text: string; offers: Offer[] } {
    const O = this.offers(), runs = O.filter((o) => o.ok).map((o) => o.run), room = this.parking(), lift = Math.round(LIFTMODEL[this.s.lift.model].perHour * 0.34), snow = O.filter((o) => o.ok).reduce((a, o) => a + PATHS[o.run].len * 0.34, 0);
    const limit = Math.max(10, Math.floor(Math.min(room, lift, snow) / 10) * 10), thin = O.filter((o) => o.can && !o.ok);
    const why = limit >= room - 10 ? 'the lot is the tightest spot' : limit >= lift - 10 ? 'the lift is the tightest spot' : 'the runs are the tightest spot';
    const text = !runs.length ? (thin.length ? `${thin.map((o) => o.name).join(' and ')}: ${low(thin[0].why)}. Better to stay closed and make snow` : 'Nothing is ready to open') : `Open ${runs.map((r) => RUNS.find((x) => x.id === r)!.name).join(', ')} and sell up to ${limit} passes, because ${why}.${thin.length ? ` Leave ${thin.map((o) => o.name).join(' and ')} shut` : ''}`;
    return { runs, limit, text, offers: O };
  }
  /** People that fit: cleared parking times 2.6 to a car, plus the shuttle. */
  parking(): number {
    const g = this.snow;
    let ok = 0;
    for (const k of this.lot) if (g.depth[k] < 0.2 || g.density[k] > 390) ok++;
    return Math.round((60 + 40 * (this.s.extras.lot ?? 0)) * 2.6 * (ok / this.lot.length)) + (this.s.extras.bus ?? 0) * 260;
  }
  roadOpen(): boolean { const g = this.snow; let d = 0; for (const k of this.road) d += g.density[k] < 330 ? g.depth[k] : 0; return d / Math.max(1, this.road.length) < 0.3; }
  /** Guests who would like to come today at this price. */
  demand(price = this.s.price, evening = false): number {
    const s = this.s, D = this.weather.day(this.day), P = POPULAR;
    let i = 0; while (i < P.length - 2 && P[i + 1][0] < s.stars) i++;
    const H = this.hours, long = clamp(Math.sqrt(evening ? (H.end - H.night) / 5 : (H.shut - H.open) / 6.5), 0.65, 1.2), want = long * lerp(P[i][1], P[i + 1][1], clamp((s.stars - P[i][0]) / (P[i + 1][0] - P[i][0]), 0, 1)), wd = this.weekday(), n = (evening ? this.nights : s.runs).filter((id) => PATHS[id]).length;
    const sky = D.wild ? WILD[D.wild].demand : D.sky === 'clear' ? 1.15 : D.sky === 'blizzard' ? 0.3 : D.sky === 'rain' ? 0.5 : D.sky === 'thaw' ? 0.8 : D.sky === 'fog' ? 0.85 : 1;
    const y = this.weather.day(this.day - 1), powder = this.day > 0 && y.fall > 24 && y.t < 0 && D.sky !== 'blizzard' ? 1.45 : 1, hol = this.holiday() ? 1.6 : 1, fair = this.fair();
    const v = want * sky * powder * hol * (wd > 4 ? 1.35 : 0.75) * clamp((price / (evening ? fair * 0.62 : fair)) ** -1.35, 0.05, 1.6) * (0.85 + 0.08 * Math.min(4, n) + (s.peak ? 0.15 : 0) + 0.14 * Math.min(1.3, this.fun)) * this.rules.guests * (evening ? 0.38 : 1) * (0.92 + 0.16 * roll(s.seed, s.year, this.day, 77));
    return Math.max(0, Math.round(this.roadOpen() ? v : v * 0.08));
  }
  fair(): number { const s = this.s; return 26 + 9 * s.stars + 5 * Math.min(5, s.runs.length) + (s.peak ? 6 : 0); }

  // ------------------------------------------------------------------ opening hours
  get hours(): Hours { return this.s.hours ?? HOURS; }
  /** Is the lift taking guests right now? */
  get lifts(): boolean { const k = this.today.stage; return this.s.phase === 'season' && ((k === DAY && this.hour < this.hours.shut) || (k === EVENING && this.hour < this.hours.end)) && this.open.length > 0; }
  /** The rope turns: with guests, and for a last check before the first chair. */
  get spin(): boolean { return this.lifts || (this.waiting && this.hour > (this.today.stage === GATES ? this.hours.open : this.hours.night) - 0.25); }
  /** Guests are here, waiting for the first chair. */
  get waiting(): boolean { const k = this.today.stage; return this.s.phase === 'season' && (k === GATES || k === BETWEEN) && this.ready.length > 0; }
  /** Which runs are meant to open in the evening. */
  get nights(): string[] { return this.s.night ?? this.s.runs; }
  /** Move one of the times, in half hours. The others give way, so the day always makes sense. */
  setHours(k: keyof Hours, v: number): void {
    const t = { ...this.hours, [k]: Math.round(v * 2) / 2 };
    t.open = clamp(t.open, 8, 12); t.shut = clamp(t.shut, t.open + 3, 18); t.night = clamp(t.night, t.shut, 20); t.end = clamp(t.end, t.night + 1.5, 23);
    this.s.hours = t;
    for (const g of this.guests) g.leave = Math.min(g.leave, g.evening ? t.end : t.shut);
  }
  /** Why a run may not open in the evening, or nothing. */
  nightWhy(o: Offer): string { return !this.s.towers.length ? 'Needs a light tower beside it' : o.c.light < 0.04 ? 'No light tower reaches it' : !o.can ? o.why : ''; }
  private able(ids: string[], night: boolean, O: Offer[]): string[] { return ids.filter((id) => { const o = O.find((x) => x.run === id); return !!o?.can && (!night || !this.nightWhy(o)); }); }
  /** Open or close one run, by day or in the evening. It happens at once. Returns why not. */
  setRun(id: string, night: boolean, on: boolean): string {
    const s = this.s, list = (night ? (s.evening ? [...this.nights] : []) : s.runs).filter((x) => x !== id);
    if (!night) s.night ??= [...s.runs];
    if (on) { const o = this.offers().find((x) => x.run === id)!, why = night ? this.nightWhy(o) : o.can ? '' : o.why; if (why) return why; list.push(id); }
    if (night) { s.night = list; if (on) s.evening = true; else if (!list.length) s.evening = false; } else s.runs = list;
    this.follow();
    return '';
  }
  /** Bring the open runs in line with what the player wants, in the middle of a day. */
  private follow(): void {
    const k = this.today.stage, night = k >= BETWEEN;
    if (this.s.phase !== 'season' || k === DAWN || k === DONE || (night && !this.today.eve)) return;
    this.settle();
    const O = this.offers(), ids = this.able(night ? this.nights : this.s.runs, night, O), now = k === DAY || k === EVENING ? this.open : this.ready, name = (id: string) => RUNS.find((r) => r.id === id)?.name ?? id;
    const gone = now.filter((o) => !ids.includes(o.id)), come = ids.filter((id) => !now.some((o) => o.id === id));
    if (!gone.length && !come.length) return;
    // nobody is asked what they thought of a run that is shut
    for (const g of this.guests) for (const [c, f] of g.felt) if (f.v < 0 && gone.some((o) => o.id === f.run)) g.felt.delete(c);
    if (k === DAY || k === EVENING) { for (const o of gone) this.tell(`${o.name} is closed. The last skiers on it finish their run`); for (const id of come) this.tell(`${name(id)} is open`); }
    if (!ids.length) return this.sendHome();
    if (k === DAY || k === EVENING) this.refresh(ids, O); else this.ready = this.list(ids, O);
    if (k === DAY && !this.today.sold) this.invite(ids, O);
  }
  /** Nothing is open any more. Anyone who has hardly skied gets the money back, and nobody complains. */
  private sendHome(): void {
    let back = 0;
    for (const g of this.guests) { if (g.laps < 2) back += g.pass; g.quiet = true; g.leave = 0; }
    this.open = []; this.ready = []; this.last = []; this.today.due = 0; this.today.eveDue = 0;
    if (back) { this.pay('Day passes', -back); this.note(`You closed every run and paid back ${money(back)}`); this.tell(`Every run is closed. Guests who had just come got ${money(back)} back`); }
  }
  /** Gates, first chair, last chair, and the same again in the evening. */
  private stages(t: number): void {
    const T = this.today, H = this.hours;
    if (T.stage === DAWN && t >= H.open - EARLY) { if (t > H.shut - 2.5) T.stage = DONE; else { T.stage = GATES; this.gates(); } }
    if (T.stage === GATES && t >= H.open) { T.stage = DAY; this.openUp(); }
    if (T.stage === DAY && t >= H.shut) { if (this.open.length && !this.last.length) { this.last = this.open.map((o) => o.id); this.tell(`Last chair. The hill is closed${this.s.evening ? ` until ${this.clock(H.night)}` : ' for today'}`); } this.wearRuns(); for (const g of this.guests) g.leave = Math.min(g.leave, H.shut); if (t >= H.shut + 0.2) { T.stage = BETWEEN; this.close(); } }
    if (T.stage === BETWEEN && t >= H.night) { T.stage = T.eve ? EVENING : DONE; if (T.eve) this.openUp(); }
    if (T.stage === EVENING && t >= H.end + 0.2) { this.last = this.open.map((o) => o.id); T.stage = DONE; this.report(); this.open = []; }
  }

  /** People start to arrive. The lift does not run yet. */
  private gates(): void {
    const s = this.s;
    if (s.shut === this.day) {
      const W = this.now.wild && WILD[this.now.wild]; this.open = []; this.today.stage = DONE; this.note(W ? `Kept closed for the ${W.name.toLowerCase()}` : 'You kept the hill closed');
      if (W?.close) { this.rateHill(4.5, 6); this.tell('People are glad you put safety first'); }
      return;
    }
    this.settle();
    const O = this.offers(), use = this.able(s.runs, false, O);
    for (const id of s.runs) if (!use.includes(id)) { const o = O.find((x) => x.run === id); if (o) { this.tell(`${o.name} cannot open: ${low(o.why)}`); this.note(`${o.name} stayed shut: ${o.why.toLowerCase()}`); } }
    if (!use.length) { this.open = []; if (!s.evening || s.runs.length) this.note('No run could open today'); return; }
    this.ready = this.list(use, O);
    this.invite(use, O);
  }
  /** Sell the day's passes. */
  private invite(use: string[], O: Offer[]): void {
    const s = this.s, H = this.hours, want = Math.round(this.demand() * clamp((H.shut - this.hour) / (H.shut - H.open), 0, 1)), room = this.parking(), cap = s.limit > 0 ? Math.min(s.limit, room) : room, come = Math.min(want, cap);
    this.today.due = come; this.today.sold = come; this.today.turned = want - come;
    if (want > cap) this.note(room < (s.limit || 1e9) ? `${want - cap} people turned away because the lot was full` : `${want - cap} people turned away by your guest limit`);
    if (!this.roadOpen()) this.note('Snow on the road kept nearly everyone away');
    if (use.some((id) => !O.find((o) => o.run === id)!.ok)) s.ignored++;
    this.count();
    this.locals(come);
  }
  private count(): void { if (!this.today.counted) { this.today.counted = true; this.s.daysOpen++; } }
  /** The first chair. */
  private openUp(): void {
    const s = this.s, night = this.today.stage === EVENING;
    this.settle();
    const O = this.offers(), use = this.able(night ? this.nights : s.runs, night, O), had = this.ready.length;
    this.ready = []; this.last = [];
    if (!use.length) { if (had) this.sendHome(); this.open = []; return; }
    this.open = []; this.refresh(use, O); this.count();
    this.tell(`${night ? 'Night skiing has started' : 'First chair. The hill is open'} until ${this.clock(night ? this.hours.end : this.hours.shut)}`);
  }
  private list(ids: string[], O?: Offer[]): OpenRun[] {
    const L = this.lights(), was = this.open;
    return ids.map((id) => { const r = RUNS.find((x) => x.id === id)!; return { id, name: r.name, rating: ratingOf(r), len: PATHS[id].len, c: O?.find((o) => o.run === id)?.c ?? this.trails.condition(id, L), riders: was.find((x) => x.id === id)?.riders ?? 0, peak: r.peak, fun: this.funs[id] ?? 0 }; });
  }
  private refresh(ids: string[], O?: Offer[]): void { this.open = this.list(ids, O); this.look = 1; }
  /** It is too windy for the lift on the second mountain. */
  get high(): boolean { return !!this.holdWhy || (!this.s.off.windHold && this.now.wind > SUMMIT_LIFT.wind); }
  private scene(): Scene { return { runs: this.high && this.open.some((o) => o.peak) ? this.open.filter((o) => !o.peak) : this.open, dark: this.dark, crowdAt: 0.13 }; }

  /** Your regulars come most days, unless they have had enough. */
  private locals(come: number): void {
    const s = this.s;
    if (come < 5) return;
    for (const l of LOCALS) {
      const sour = s.reviews.filter((x) => x.local === l.id).slice(0, 2);
      if (sour.length === 2 && sour.every((x) => x.stars <= 2) && !s.lost.includes(l.id)) { s.lost.push(l.id); this.tell(`${l.name}, ${l.what}, has stopped coming. The last visits went badly`, true); }
      if (s.lost.includes(l.id)) { if (s.stars > 2.4 && this.r() < 0.12) { s.lost = s.lost.filter((x) => x !== l.id); this.tell(`${l.name} is back. Word is that things have improved`); } else continue; }
      if (this.r() < 0.62 && this.today.due > 0) { this.today.due--; this.arriveGuest(false, l.id); }
    }
  }

  private arriveGuest(evening: boolean, local = ''): void {
    const s = this.s, r = this.r, L = LOCALS.find((x) => x.id === local), x = r(), h = this.hour;
    const skill = L ? (L.run === 'green' ? 0 : L.run === 'blue' ? 1 : 2) : x < 0.46 ? 0 : x < 0.8 ? 1 : 2;
    const S = this.hours, runs = this.open.length ? this.open : this.ready;
    const g: Guest = { skill, at: 'queue', t: 0, waited: 0, run: '', laps: 0, leave: evening ? Math.min(S.end, Math.max(h, S.night) + 1.8 + r() * 2) : Math.min(S.shut, Math.max(h, S.open) + 2.4 + r() * 3.4), felt: new Map(), local, evening, pass: evening ? s.evePrice : s.price, young: r() < 0.24, first: true };
    const price = g.pass, fair = this.fair() * (evening ? 0.62 : 1);
    if (!local) this.pay(evening ? 'Evening passes' : 'Day passes', price); else this.pay(evening ? 'Evening passes' : 'Day passes', price * 0.7);
    this.today.passes += local ? price * 0.7 : price; this.today.guests++; s.total++;
    if (price > fair * 1.08) feel(g, 'price', -0.7 * (price / fair - 1), '', -1, runs.length); else if (price < fair * 0.78) feel(g, 'bargain', 0.25);
    if (this.parking() < this.guests.length) feel(g, 'parking', -0.35);
    const w = this.now;
    if (w.temp < -19) feel(g, 'freeze', -0.3); else if (w.temp < -16) feel(g, 'cold', -0.2);
    if (w.wild === 'heat') feel(g, 'heat', 0.3);
    if (w.cloud < 0.35 && !evening) feel(g, 'sun', 0.25);
    if (w.sky === 'blizzard') feel(g, 'storm', -0.35);
    if (w.rain > 0.2) feel(g, 'rain', -0.45);
    if (runs.length > 2) feel(g, 'choice', 0.12 * (runs.length - 1));
    if (skill === 0 && !runs.some((o) => o.rating === 'green')) feel(g, 'hard', -0.6, runs[0]?.id ?? '');
    if (this.r() < 0.3 || s.extras.cafe) feel(g, 'lodge', s.extras.cafe ? 0.22 : 0.08);
    this.guests.push(g);
  }

  /** A visit to the food court, and what the guest thinks of it. */
  private eat(g: Guest): void {
    g.ate = true; const q = this.food.serve(this.r), k = this.food.chef!.skill;
    if (!q.got) { if (!this.food.open) feel(g, 'hungry', -0.25); return; }
    if (q.ratio > 1.3 + k * 0.2) feel(g, 'foodprice', -0.5 * (q.ratio - 1.1 - k * 0.2)); else feel(g, 'food', 0.08 + 0.26 * k + (this.s.extras.cafe ? 0.06 : 0));
  }
  /** Guests inside the lodge right now. */
  get indoors(): number { let n = 0; for (const g of this.guests) if (g.at === 'lodge') n++; return n; }
  private queue = 0;
  get line(): number { return this.queue; }
  /** Why the lift is standing still, if the weather stopped it. */
  holdWhy = '';
  get holdText(): string { return HOLD[this.holdWhy]?.[0] ?? 'The lift is stopped'; }
  /** Someone with a mallet at the lower station. */
  deice(): void { this.s.lift.iced = 0; this.holdWhy = ''; this.s.lift.hold = false; this.tell('The ice is off. The lift can run'); }
  /** The next day with rare weather that the hill could still stay shut for: today until opening time, or tomorrow. -1 if there is none. Nobody can be sent home half way. */
  get shutDay(): number { for (const d of this.today.stage === DAWN ? [this.day, this.day + 1] : [this.day + 1]) if (this.weather.day(d).wild) return d; return -1; }
  keepShut(on: boolean): void { this.s.shut = on ? this.shutDay : -1; }
  get waitMinutes(): number { return this.s.lift.fault || this.s.lift.hold ? 99 : Math.round((this.queue / LIFTMODEL[this.s.lift.model].perHour) * 60); }
  get onHill(): number { return this.guests.length; }

  private people(H: number, h: number): void {
    const s = this.s, r = this.r, T = this.today, S = this.scene();
    // arrivals: most in the first two hours
    const O = this.hours;
    if (T.due > 0 && h < O.open + 4.5) { const f = h < O.open ? 0.045 : h < O.open + 2 ? 0.075 : 0.05; let n = T.due * f; while (n > 0 && T.due > 0) { if (r() < n) { T.due--; this.arriveGuest(false); } n--; } }
    if (T.eveDue > 0 && h >= O.night - 0.5) { let n = T.eveDue * 0.12; while (n > 0 && T.eveDue > 0) { if (r() < n) { T.eveDue--; this.arriveGuest(true); } n--; } }
    if (!this.guests.length) { this.queue = 0; return; }
    if ((this.look -= H) <= 0 && this.open.length) { this.wearRuns(); this.settle(); this.refresh(this.open.map((o) => o.id)); }
    const L = LIFTMODEL[s.lift.model], stopped = !!s.lift.fault || s.lift.hold, going = this.lifts;
    let seats = stopped || !going ? 0 : L.perHour * H, line = 0;
    for (const o of this.open) o.riders = 0;
    for (const g of this.guests) if (g.at === 'ski') { const o = this.open.find((x) => x.id === g.run); if (o) o.riders++; }
    const crossTime = 430 / L.speed / 3600, peakTime = 605 / SUMMIT_LIFT.speed / 3600, high = this.high; let seats2 = high ? 0 : SUMMIT_LIFT.perHour * H;
    for (const g of this.guests) {
      if (h > g.leave && g.at !== 'lift') { g.t = -9; continue; }
      if (this.food.chef && !g.ate && g.at === 'queue' && r() < this.food.hunger(h, this.now.temp) * H) { this.eat(g); g.at = 'lodge'; g.t = 0.25 + r() * 0.35; continue; }
      if (g.at === 'queue') {
        if (seats >= 1) { seats--; g.at = 'lift'; g.t = crossTime; const m = g.waited * 60; if (m > 9) feel(g, 'line', -0.07 * (m / 9), '', -1, Math.round(m)); g.waited = 0; } else if (!going) line++; else { g.waited += H; line++; if (stopped && r() < 0.05) feel(g, s.lift.hold ? 'wind' : 'stopped', -0.16); if (g.waited > 0.9 && r() < 0.1) { feel(g, s.lift.fault ? 'stopped' : s.lift.hold ? 'wind' : 'line', -0.4, '', -1, Math.round(g.waited * 60)); g.t = -9; } }
      } else if ((g.t -= H) <= 0) {
        if (g.at === 'lift') { if (g.up && seats2 < 1) { g.t = 0; if (high) { g.up = false; g.at = 'ski'; g.t = 0.05; feel(g, 'wind', -0.2); } continue; } const o = choose(g, g.up ? { ...S, runs: S.runs.filter((x) => x.peak) } : S, r); if (g.up) seats2--; if (!o) { g.t = -9; continue; } g.run = o.id; g.at = 'ski'; g.t = o.len / (4.2 + g.skill * 2.8) / 3600 * (1 + r() * 0.5) + (o.peak ? g.up ? 0 : peakTime + 0.05 : 0); g.up = o.peak; this.slid[o.id] = (this.slid[o.id] ?? 0) + 1; if (g.young && s.park?.run === o.id && s.park.items.length > 1) { if (this.fun > 0.25) feel(g, 'park', 0.3 * Math.min(1.3, this.fun), o.id); else if (r() < 0.4) feel(g, 'worn', -0.15, o.id); } if (descend(g, o, S, r)) this.hurt(o, g); } else if (g.at === 'ski' && g.up && !high && r() < 0.62) { g.at = 'lift'; g.t = peakTime; } else if (g.at === 'ski' || g.at === 'lodge') { g.up = false; g.at = g.at === 'ski' && r() < 0.13 ? 'lodge' : 'queue'; g.t = g.at === 'lodge' ? 0.3 + r() * 0.4 : 0; if (g.at === 'lodge') { if (!this.food.chef) this.pay('Food and rentals', FOOD * (s.extras.cafe ? 0.9 : 0.6)); else if (!g.ate) this.eat(g); } }
      }
    }
    this.queue = line;
    if (line < 6 && !stopped) for (const g of this.guests) if (g.laps === 3 && g.at === 'queue' && r() < 0.2) feel(g, 'quick', 0.15);
    const stay: Guest[] = [];
    for (const g of this.guests) if (g.t === -9) this.leave(g, S); else stay.push(g);
    this.guests = stay;
  }
  private wearRuns(): void { for (const id in this.slid) { if (this.slid[id] && this.trails.scores.list(id)) traffic(this.snow, this.trails.scores.list(id), this.slid[id], this.now.temp); if (this.slid[id] && this.funs[id] !== undefined) { wearPark(this.snow, this.s.park!, this.slid[id] * 0.16, id); this.rank(); } this.slid[id] = 0; } }

  /** What the place itself is worth to a guest, before the day begins. */
  base(): number {
    const s = this.s, n = this.open.length || 1;
    return 1.5 + 0.26 * (Math.min(6, n) - 1) + (s.lift.model === 'express' ? 0.65 : s.lift.model === 'quad' ? 0.35 : 0) + (s.extras.cafe ? 0.2 : 0) + (s.extras.sign ? 0.1 : 0) + 0.3 * Math.min(1, this.fun) + (s.towers.length > 3 ? 0.15 : 0) + (s.peak && this.open.some((o) => o.peak) ? 0.3 : 0) - this.rules.picky;
  }
  private leave(g: Guest, S: Scene): void {
    const s = this.s, T = this.today;
    if (g.quiet) return;
    // with a chef the food court earns by itself, and this is only the rentals
    this.pay('Food and rentals', FOOD * (g.first && !g.local ? 0.75 : 0.3) * (this.food.chef ? 0.6 : s.extras.cafe ? 1.5 : 1));
    const score = rate(g, this.base()), every = Math.max(6, T.sold / 22);
    if (!g.local && this.r() > 1 / every) return;
    const v = write(g, score, this.day, S, this.r, LOCALS.find((l) => l.id === g.local));
    // the shown stars are whole; the hill's rating uses the exact feeling
    this.rateHill(score, 0.35);
    s.reviews.unshift(v); s.reviews.length = Math.min(120, s.reviews.length); T.reviews.push(v);
  }
  rateHill(score: number, w: number): void { const s = this.s, keep = Math.min(1300, s.weight); s.stars = clamp((s.stars * keep + score * w) / (keep + w), 1, 5); s.weight = Math.min(1300, keep + w); }

  private close(): void {
    const s = this.s, T = this.today;
    if (s.phase !== 'season') return;
    this.wearRuns();
    T.due = 0;
    if (s.evening) {
      this.settle(); const O = this.offers(), ids = this.able(this.nights, true, O);
      for (const g of this.guests) this.leave(g, this.scene());
      this.guests.length = 0; this.queue = 0; this.open = [];
      for (const id of this.nights) if (!ids.includes(id)) { const o = O.find((x) => x.run === id); if (o) this.tell(`${o.name} cannot open tonight: ${low(this.nightWhy(o))}`); }
      if (ids.length) { T.eve = true; this.ready = this.list(ids, O); T.eveDue = T.eveSold = Math.min(this.demand(s.evePrice, true), s.limit || 1e9, this.parking()); } else this.report();
    } else this.report();
    this.open = [];
    if (s.planOn) for (const p of s.plan) this.assign(p.task, p.target, p.hand, p.rig, true);
  }

  report(): DayReport {
    const s = this.s, T = this.today, day = this.day, D = this.weather.day(day), first = !s.reports.some((r) => r.day === day);
    if (first && s.phase === 'season') {
      const S = this.hours, long = S.shut - S.open;
      if (T.sold || T.eveSold) this.pay('Staff', -((RUNNING.day * (0.5 + long / 13) + RUNNING.liftHour * long) * (T.sold ? 1 : 0) + RUNNING.guest * T.guests + RUNNING.crowd * T.guests * Math.min(RUNNING.big, T.guests) + (T.eveSold ? RUNNING.eveningHour * (S.end - S.night) : 0))); else this.pay('Staff', -RUNNING.shut);
    }
    // passes sold into weather that stopped the lift have to be paid back
    if (first && (T.held ?? 0) > 2.5 && T.passes > 0 && this.now.wild) { const back = Math.round(T.passes * Math.min(0.8, T.held! / 6.5)); this.pay('Day passes', -back); this.rateHill(1.5, 12); this.note(`The lift stood still for ${Math.round(T.held!)} hours. You paid back ${money(back)} in passes`); }
    for (const g of [...this.guests]) if (this.hour >= this.hours.shut - 0.1) { this.leave(g, this.scene()); }
    if (this.hour >= this.hours.shut - 0.1) { this.guests.length = 0; this.queue = 0; }
    if (T.guests > s.bestDay[0]) s.bestDay = [T.guests, day];
    const sums = { ...(this.book.days[day] ?? {}) }, rep: DayReport = { day, guests: T.guests, turned: T.turned, passes: T.passes, sums, net: Ledger.sum(sums), stars: s.stars, was: s.starsAm, weather: D.sky, wild: D.wild, high: Math.round(T.high), low: Math.round(T.low), snow: Math.round(s.dayFell), reviews: T.reviews.slice(0, 12), notes: T.notes.slice(), best: '' };
    if (first) { s.reports.unshift(rep); s.reports.length = Math.min(14, s.reports.length); this.onReport?.(rep); }
    return rep;
  }

  // ------------------------------------------------------------------ lift
  private lift(H: number, w: Now, h: number): void {
    const s = this.s, L = LIFTMODEL[s.lift.model], on = this.guests.length > 0 && this.lifts;
    if (w.rain > 0.1 && w.temp <= 0) s.lift.iced = 5; else if (s.lift.iced) s.lift.iced = Math.max(0, s.lift.iced - H * (w.temp > 0 ? 2.5 : 1));
    const was = this.holdWhy, gust = !s.off.windHold && w.wind > L.wind + (s.lift.hold ? -1.5 : 0);
    this.holdWhy = s.lift.iced ? 'ice' : w.thunder ? 'lightning' : gust ? 'wind' : w.wild === 'freeze' && w.temp < -27 ? 'cold' : '';
    const hold = !!this.holdWhy;
    if (on && this.holdWhy !== was) { this.tell(hold ? HOLD[this.holdWhy][0] : was ? 'The lift is running again' : ''); if (hold) this.note(HOLD[this.holdWhy][1]); }
    if (on && hold && w.wild) this.today.held = (this.today.held ?? 0) + H;
    s.lift.hold = hold;
    if (!on) return;
    s.lift.health = Math.max(0.02, s.lift.health - 0.0052 * L.wear * H);
    if (s.lift.fault) {
      // left alone, a mechanic from town sorts it out in the end
      if (s.t - s.lift.fault.since > 1.8) { s.lift.fault = null; this.pay('Repairs', -480); s.lift.health = Math.min(1, s.lift.health + 0.05); this.note('A mechanic from town had to restart the lift, $480'); this.tell('A mechanic from town restarted the lift. That cost $480'); }
      return;
    }
    if (!s.off.breakdowns && this.r() < H * L.wear * (0.018 + 0.19 * (1 - s.lift.health) ** 2)) {
      s.lift.fault = { id: Math.floor(this.r() * FAULTS.length), since: s.t };
      this.tell('The lift has stopped. Go to the lower station and find out why', true); this.note('The lift broke down');
    }
  }
  /** Try a fix at the station. Returns true when it was the right one. */
  fixLift(id: number): boolean {
    const f = this.s.lift.fault;
    if (!f) return true;
    if (f.id !== id) return false;
    this.s.lift.fault = null; this.s.lift.health = Math.min(1, this.s.lift.health + 0.04);
    this.tell('The lift is running again');
    return true;
  }
  serviceCost(): number { return Math.round(((1 - this.s.lift.health) * 5200 + 180) / 10) * 10; }

  // ------------------------------------------------------------------ snowmaking
  gunModel(g: Gun) { return GUNS[g.model]; }
  hydrantFor(x: number, z: number): [number, number] | null { let b: [number, number] | null = null, d = HYDRANT.reach; for (const y of this.s.hydrants) { const e = Math.hypot(y[0] - x, y[1] - z); if (e < d) { d = e; b = y; } } return b; }
  /** Cubic metres of snow an hour right now, 0 when it is too warm. */
  gunRate(g: Gun, wet = this.now.wet): number { if (this.s.trailer.deck.some((d) => d.uid === g.uid)) return 0; const M = GUNS[g.model], cold = this.s.off.cold ? 7 : -2 - wet; return cold <= 0 ? 0 : M.m3 * clamp(0.25 + cold / 8, 0, 1.15); }
  /** The oval a gun covers: middle, half length and half width. */
  reach(g: { x: number; z: number; yaw: number; model: string }, wind = this.now.wind): { x: number; z: number; L: number; W: number } { const M = GUNS[g.model], d = Math.min(9, wind * 0.55); return { x: g.x + Math.sin(g.yaw) * M.reach * 0.56 + d * 0.8, z: g.z + Math.cos(g.yaw) * M.reach * 0.56 + d * 0.35, L: M.reach * 0.54, W: M.reach * M.spread * 0.92 }; }
  /** Cells a gun covers with its aim and the wind now, with shares that add up to 1. */
  plume(g: { x: number; z: number; yaw: number; model: string }, wind = this.now.wind): { k: number; w: number }[] {
    const M = GUNS[g.model], out: { k: number; w: number }[] = [], a = Math.sin(g.yaw), b = Math.cos(g.yaw), drift = Math.min(9, wind * 0.55), cx = g.x + a * M.reach * 0.56 + drift * 0.8, cz = g.z + b * M.reach * 0.56 + drift * 0.35, L = M.reach * 0.54, W = M.reach * M.spread * 0.92, R = Math.ceil(M.reach / CELL) + 1;
    const ci = Math.round((cx + HALF) / CELL), cj = Math.round((cz + HALF) / CELL);
    let sum = 0;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const x = (ci + i) * CELL - HALF - cx, z = (cj + j) * CELL - HALF - cz, f = (x * a + z * b) / L, s = (x * b - z * a) / W, d = f * f + s * s;
      if (d >= 1) continue;
      const w = (1 - d) ** 1.5; sum += w; out.push({ k: (cj + j) * N + ci + i, w });
    }
    for (const o of out) o.w /= sum;
    return out;
  }
  private guns(H: number): void {
    const s = this.s;
    for (const g of s.guns) {
      const want = g.on || g.auto;
      if (!want || !this.hydrantFor(g.x, g.z)) continue;
      const m3 = this.gunRate(g) * H;
      if (g.on && m3 <= 0 && this.now.wet > -1) { g.on = false; g.auto = true; this.tell('Too warm to make snow. The gun waits for the cold'); }
      if (m3 <= 0) continue;
      this.pay('Snowmaking', -GUNS[g.model].cost * H);
      g.made += m3;
      if (this.s.phase === 'over') continue;
      for (const { k, w } of this.plume(g)) this.pour(k, m3 * w * 420);
    }
  }
  /** New snow rolls down the side of a pile that is already steep, so guns build long whalebacks and not spikes. */
  private pour(k: number, kg: number): void {
    const S = this.snow.surface;
    for (let i = 0; i < 24; i++) {
      let to = k, low = S[k] - 0.8;
      for (const d of [-1, 1, -N, N]) if (S[k + d] < low) { low = S[k + d]; to = k + d; }
      if (to === k) break;
      // on natural slopes it stays where it lands
      const h = this.snow.terrain.h; if (h[k] - h[to] > 0.7 && this.snow.depth[k] < 1.2) break;
      k = to;
    }
    this.snow.add(k, kg, 420);
  }

  // ------------------------------------------------------------------ crew
  hand(id: string): Hand { return HANDS.find((x) => x.id === id)!; }
  busy(hand: string): Job | undefined { return this.s.jobs.find((j) => j.hand === hand); }
  needs(task: Task): string[] { return task === 'groom' || task === 'spread' || task === 'park' ? ['cat'] : task === 'plow' ? ['truck', 'quad'] : task === 'clear' ? ['mulcher'] : []; }
  /** How long and how much, before saying yes. */
  quote(task: Task, target: string, hand: string, rig: string): { hours: number; pay: number; parts: number; why: string } {
    const s = this.s, H = this.hand(hand), m = s.rigs.find((x) => x.uid === rig), M = m && MODEL[m.model], no = (why: string) => ({ hours: 0, pay: 0, parts: 0, why });
    const need = this.needs(task);
    if (need.length && (!m || !need.includes(M!.kind))) return no(`This needs a ${need[0] === 'cat' ? 'snowcat' : need[0] === 'truck' ? 'plow truck' : 'mulcher'}`);
    if (m?.broken) return no(`The ${M!.name.toLowerCase()} is broken down`);
    let hours = 1, parts = 0;
    const slow = 1.45 - 0.5 * H.skill;
    if (task === 'groom' || task === 'spread') { const r = RUNS.find((x) => x.id === target); if (!r) return no('Pick a run'); if (this.trails.brush(target)) return no(`${r.name} is still overgrown`); hours = ((PATHS[target].len * r.width) / (M!.width * 0.86 * M!.pace) / 3600) * slow * 3.1 * (ratingOf(r) === 'black' && m!.model !== 'cat3' ? 1.5 : 1) * (task === 'spread' ? 1.6 : 1); }
    if (task === 'park') { const n = s.park?.items.length ?? 0; if (!n) return no('There is nothing in the park yet'); hours = 0.35 * n * slow; }
    if (task === 'plow') hours = (lotArea() / (M!.width * M!.pace) / 3600) * slow * (10 + 30 * clamp(this.lotDeep(), 0, 1));
    if (task === 'clear') { const n = this.trails.brush(target); if (!n) return no('Nothing left to clear there'); hours = (n / 150) * slow; }
    if (task === 'lift') { hours = 1.2 * slow; parts = this.serviceCost(); if (s.lift.health > 0.97) return no('The lift is in top shape'); }
    if (task === 'fix') { const t = s.rigs.find((x) => x.uid === target); if (!t) return no('Pick a machine'); if (t.cond > 0.97) return no('Nothing to fix'); hours = (0.6 + (1 - t.cond) * 2) * slow; parts = this.fixCost(t) * 0.55; }
    return { hours: Math.max(0.2, Math.round(hours * 20) / 20), pay: Math.round(hours * H.rate + 30), parts: Math.round(parts), why: '' };
  }
  lotDeep(): number { let d = 0; for (const k of this.lot) d += this.snow.depth[k]; return d / this.lot.length; }
  assign(task: Task, target: string, hand: string, rig = '', plan = false): string {
    const s = this.s, m = s.rigs.find((x) => x.uid === rig), say = (t: string) => { if (plan) { this.tell(`${this.hand(hand).name.split(' ')[0]} could not start: ${t[0].toLowerCase() + t.slice(1)}`); } return t; };
    if (plan) { const wait = this.busy(hand) || (m && m.busy); if (wait) { const j = this.quote(task, target, hand, rig); if (j.why) return say(j.why); s.jobs.push(this.job(task, target, hand, rig, j, 'waiting')); return ''; } }
    if (this.busy(hand)) return say(`${this.hand(hand).name} is already on a job`);
    if (m?.busy) return say('That machine is in use');
    const q = this.quote(task, target, hand, rig);
    if (q.why) return say(q.why);
    if (this.cash < q.pay + q.parts) return say(`That needs ${money(q.pay + q.parts)}`);
    const j = this.job(task, target, hand, rig, q, '');
    s.jobs.push(j); if (m) m.busy = j.id;
    if (!s.hired.includes(hand)) s.hired.push(hand);
    this.tell(`${this.hand(hand).name.split(' ')[0]}: on it. ${cap(this.jobName(j))}, done about ${this.clock(s.t + j.hours)}`);
    return '';
  }
  private job(task: Task, target: string, hand: string, rig: string, q: { hours: number; pay: number; parts: number }, held: string): Job { return { id: this.s.next++, task, target, hand, rig, start: this.s.t, hours: q.hours, done: 0, pay: q.pay + q.parts, quality: 0.5 + 0.46 * this.hand(hand).skill, held }; }
  clock(t: number): string { const h = ((t % 24) + 24) % 24, m = Math.floor(h * 60 + 0.01); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; }
  jobName(j: { task: Task; target: string }): string { return j.task === 'fix' ? `repair the ${this.nameOf(j.target).toLowerCase()}` : j.task === 'groom' || j.task === 'clear' || j.task === 'spread' ? `${TASK[j.task].toLowerCase()} ${RUNS.find((r) => r.id === j.target)?.name ?? 'a run'}` : TASK[j.task].toLowerCase(); }
  /** Stop a job. Only the time worked is paid. */
  cancel(id: number): void { const j = this.s.jobs.find((x) => x.id === id); if (!j) return; if (!j.held || j.done) this.pay('Crew jobs', -Math.round(j.pay * (j.done / j.hours))); this.drop(j); this.tell(`Stopped: ${cap(this.jobName(j))}`); }
  private drop(j: Job): void { this.s.jobs = this.s.jobs.filter((x) => x !== j); const m = this.s.rigs.find((x) => x.busy === j.id); if (m) delete m.busy; }

  private crew(H: number): void {
    const s = this.s;
    for (const j of [...s.jobs]) {
      const m = s.rigs.find((x) => x.uid === j.rig);
      if (j.held === 'waiting') {
        if (s.jobs.some((o) => o !== j && o.held !== 'waiting' && (o.hand === j.hand || (j.rig && o.rig === j.rig))) || (m?.busy && m.busy !== j.id)) continue;
        if (this.cash < j.pay) { this.tell(`Not enough money for ${this.jobName(j)}`); this.drop(j); continue; }
        if (this.needs(j.task).length && !m) { this.drop(j); continue; }
        j.held = ''; if (m) m.busy = j.id;
      }
      if (this.needs(j.task).length && !m) { this.tell(`${this.hand(j.hand).name.split(' ')[0]} had to stop: the machine is gone`); this.pay('Crew jobs', -Math.round(j.pay * (j.done / j.hours))); this.drop(j); continue; }
      // nobody works a steep run in a full blizzard, and guests must be off a run before it is groomed
      const wild = this.now.sky === 'blizzard' && this.now.wind > 15 && j.task !== 'fix' && j.task !== 'plow', full = (j.task === 'groom' || j.task === 'spread' || j.task === 'park') && this.guests.length > 0 && this.open.some((o) => o.id === (j.task === 'park' ? s.park?.run : j.target));
      const why = wild ? 'the storm' : full ? 'guests on the run' : m?.broken ? 'a breakdown' : '';
      if (why !== j.held) { if (why) this.tell(`${this.hand(j.hand).name.split(' ')[0]} is waiting for ${why === 'a breakdown' ? 'a repair' : why === 'the storm' ? 'the storm to pass' : 'guests to clear the run'}`); j.held = why; }
      if (why === 'a breakdown' && j.rig) { // they patch it up themselves, slowly
        m!.cond = Math.min(1, m!.cond + 0.10 * H); if (m!.cond > 0.42) { m!.broken = false; this.pay('Repairs', -260); }
        continue;
      }
      if (why) continue;
      const from = j.done / j.hours;
      j.done = Math.min(j.hours, j.done + H);
      this.labour(j, from, j.done / j.hours);
      if (m) this.use(m.uid, H, 0.7, true);
      if (j.done >= j.hours - 1e-6) this.finish(j);
    }
  }
  /** The part of a job done in this step really changes the hill. */
  private labour(j: Job, a: number, b: number): void {
    const g = this.snow, m = this.s.rigs.find((x) => x.uid === j.rig);
    const at = (p: { x: Float64Array; z: Float64Array; n: number }) => { if (!m) return; const u = b * 3 % 2, f = u > 1 ? 2 - u : u, i = Math.min(p.n - 1, Math.round(f * (p.n - 1))); m.x = p.x[i]; m.z = p.z[i]; };
    if (j.task === 'groom') { this.trails.groom(j.target, a, b, j.quality); at(PATHS[j.target]); }
    if (j.task === 'park') { const I = this.s.park?.items ?? []; for (let i = Math.floor(a * I.length + 1e-6); i < Math.floor(b * I.length + 1e-6); i++) { shape(g, I[i], j.quality); if (m) { m.x = I[i].x; m.z = I[i].z; } } this.rank(); }
    if (j.task === 'spread') { this.spread(j.target, b); at(PATHS[j.target]); }
    if (j.task === 'plow') { const L = this.lot, i0 = Math.floor(a * L.length), i1 = Math.ceil(b * L.length); let kg = 0; for (let i = i0; i < i1; i++) { const k = L[i], d = g.depth[k]; if (d > 0.05) { kg += (d - 0.04) * g.density[k] * CELL * CELL; g.depth[k] = 0.04; g.touch(k); } } if (kg > 0) this.bank(kg); if (m) { const k = L[Math.min(L.length - 1, i1)]; m.x = (k % N) * CELL - HALF; m.z = Math.floor(k / N) * CELL - HALF; } }
    if (j.task === 'clear') { const T = this.trails.standing(j.target), left = Math.ceil(T.length * (1 - (b - a) / Math.max(1e-6, 1 - a))), ids = T.slice(0, T.length - left); for (const i of ids) this.trails.cut(i); if (ids.length) { this.onCut?.(ids); if (m) { m.x = this.trails.forest.x[ids[ids.length - 1]]; m.z = this.trails.forest.z[ids[ids.length - 1]]; } } }
  }
  /** Plowed snow goes in banks along the two long sides of the lot. */
  /** Pile plowed snow beside the lot: a rounded bank that tapers off at both ends, and slumps where it would stand up in points. */
  private bank(kg: number): void {
    const g = this.snow, top = lotTop(), n = Math.floor(LOT.w / CELL), rows = [0.55, 1, 1, 0.55, 0.2], at: number[] = [], w: number[] = []; let sum = 0;
    for (let i = 0; i < n; i++) for (const side of [-1, 1]) for (let q = 0; q < rows.length; q++) { const v = rows[q] * Math.sin(((i + 0.5) / n) * Math.PI) ** 0.6; at.push(g.index(LOT.x - LOT.w / 2 + i * CELL, side < 0 ? top - 3 - q * CELL : LOT.z + LOT.d / 2 + 3 + q * CELL)); w.push(v); sum += v; }
    at.forEach((k, i) => g.add(k, (kg * w[i]) / sum, 420));
    g.slump(at, 0.3); g.slump(at, 0.3);
  }
  /** Move snow from the deepest parts of a run to its thinnest. */
  spread(id: string, to = 1): void {
    const g = this.snow, c = this.trails.scores.list(id); let sum = 0;
    for (const k of c) sum += g.depth[k];
    const mean = sum / c.length, f = 0.16 * to;
    let kg = 0, room = 0;
    for (const k of c) if (g.depth[k] > mean * 1.25) kg += g.cut(k, (g.depth[k] - mean * 1.25) * f);
    for (const k of c) room += Math.max(0, mean - g.depth[k]);
    if (kg > 0 && room > 0) for (const k of c) { const r = Math.max(0, mean - g.depth[k]); if (r) g.add(k, (kg * r) / room, 440); }
  }
  private finish(j: Job): void {
    const s = this.s, who = this.hand(j.hand).name.split(' ')[0];
    this.pay('Crew jobs', -j.pay);
    if (j.task === 'lift') { s.lift.health = 1; s.lift.fault = null; }
    if (j.task === 'fix') { const t = s.rigs.find((x) => x.uid === j.target); if (t) { t.cond = 1 - (1 - this.hand(j.hand).skill) * 0.12; t.broken = false; } }
    this.drop(j);
    const g = j.task === 'groom' ? this.trails.scores.score(j.target) : null;
    this.tell(`${who}: ${cap(this.jobName(j))}, done${g ? `, grade ${gradeOf(g.percent, g.quality)}` : ''}. ${money(j.pay)}`);
  }

  // ------------------------------------------------------------------ garage
  nameOf(uid: string): string { const s = this.s, m = s.rigs.find((x) => x.uid === uid); if (m) return MODEL[m.model].name; const g = s.guns.find((x) => x.uid === uid); if (g) return GUNS[g.model].name; return s.towers.some((t) => t.uid === uid) ? 'Light tower' : uid; }
  /** Machine time and wear. load is 0 to 1. */
  use(uid: string, hours: number, load: number, crew = false): void {
    const s = this.s, m = s.rigs.find((x) => x.uid === uid);
    if (!m) return;
    const M = MODEL[m.model];
    if (!s.off.fuel) { m.fuel = Math.max(0, m.fuel - (M.burn * (0.25 + 0.75 * load) * hours) / M.tank); if (crew && m.fuel < 0.12) this.refuel(uid); }
    if (s.off.breakdowns) return;
    m.cond = Math.max(0.03, m.cond - 0.0085 * M.wear * (0.3 + load) * hours);
    if (!m.broken && m.cond < 0.5 && this.r() < hours * 0.16 * (0.5 - m.cond) * M.wear) { m.broken = true; this.tell(`The ${M.name.toLowerCase()} has broken down. It can only crawl until it is repaired`, true); }
  }
  refuelCost(uid: string): number { const m = this.s.rigs.find((x) => x.uid === uid); return m ? Math.round((1 - m.fuel) * MODEL[m.model].tank * FUEL_PRICE) : 0; }
  refuel(uid: string): string { const m = this.s.rigs.find((x) => x.uid === uid), c = this.refuelCost(uid); if (!m || !c) return ''; this.pay('Fuel', -c); m.fuel = 1; return ''; }
  fixCost(m: Rig): number { return Math.round((((1 - m.cond) * (MODEL[m.model].buy || START_VALUE[m.model]) * 0.055 + (m.broken ? 350 : 60)) / 10)) * 10; }
  repair(uid: string): string { const m = this.s.rigs.find((x) => x.uid === uid); if (!m) return 'No such machine'; if (m.busy) return 'It is out on a job'; const no = this.spend('Repairs', this.fixCost(m)); if (!no) { m.cond = 1; m.broken = false; } return no; }
  worth(uid: string): number { const m = this.s.rigs.find((x) => x.uid === uid); return m ? Math.round(((MODEL[m.model].buy || START_VALUE[m.model] * 0.4) * (0.35 + 0.3 * m.cond)) / 100) * 100 : 0; }
  /** Garage places in use. Snowmobiles that came with a mountain do not count. */
  parked(): number { return this.s.rigs.filter((m) => !m.gift).length; }
  bays(): number { return 4 + (this.s.extras.bay ?? 0); }
  buy(what: 'rig' | 'gun' | 'tower' | 'hydrant' | 'extra' | 'lift', id: string): string {
    const no = this.order(what, id);
    // no waiting for deliveries in Free Play
    if (!no && this.s.free) { const all = this.s.orders; this.s.orders = []; for (const o of all) this.arrive(o.what, o.id); }
    return no;
  }
  private order(what: string, id: string): string {
    const s = this.s, late = this.day + 1;
    if (what === 'rig') { if (this.parked() + s.orders.filter((o) => o.what === 'rig').length >= this.bays() + 2) return 'No bay left for it. Buy another garage bay first'; const no = this.spend('Machines', MODEL[id].buy); if (!no) { s.orders.push({ what, id, day: late }); this.tell(`${MODEL[id].name} ordered. It arrives tomorrow at 7:00`); } return no; }
    if (what === 'gun') { const no = this.spend('Machines', GUNS[id].buy); if (!no) { s.orders.push({ what, id, day: late }); this.tell('Snow gun ordered. It arrives tomorrow at 7:00'); } return no; }
    if (what === 'tower') { const no = this.spend('Machines', TOWER.buy); if (!no) { s.orders.push({ what, id: 'tower', day: late }); this.tell('Light tower ordered. It arrives tomorrow at 7:00'); } return no; }
    if (what === 'extra') { const E = EXTRAS[id as Extra], no = this.spend('Building', E.buy); if (!no) { s.extras[id as Extra] = (s.extras[id as Extra] ?? 0) + 1; this.tell(`${E.name}: done`); if (id === 'lot') this.pave(true); } return no; }
    if (what === 'lift') { const i = LIFTS.findIndex((l) => l.id === id); if (i <= LIFTS.findIndex((l) => l.id === s.lift.model)) return 'You already have a better lift'; const no = this.spend('Building', LIFTS[i].buy); if (!no) { s.lift = { model: id, health: 1, fault: null, hold: false }; this.tell(`The ${LIFTS[i].name.toLowerCase()} is ready`, true); this.onRuns?.(); } return no; }
    return 'Unknown item';
  }
  addHydrant(x: number, z: number): string { const no = this.spend('Machines', HYDRANT.buy); if (!no) this.s.hydrants.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]); return no; }
  rentalPrice(what: 'rig' | 'gun' | 'tower', id: string): number { return what === 'rig' ? MODEL[id].rent : what === 'gun' ? GUNS[id].rent : TOWER.rent; }
  rent(what: 'rig' | 'gun' | 'tower', id: string, days: number): string {
    const n = clamp(Math.round(days), 1, 14), rate = this.rentalPrice(what, id);
    if (!rate) return 'That one cannot be rented';
    const no = this.spend('Machine rentals', rate * n);
    if (no) return no;
    this.arrive(what, id, { until: this.day + n, rate });
    this.tell(`Rented for ${n} day${n > 1 ? 's' : ''}. It waits outside the garage`);
    return '';
  }
  private arrive(what: string, id: string, rent?: { until: number; rate: number }): void {
    const s = this.s, uid = `${id}-${s.next++}`;
    if (what === 'rig') s.rigs.push({ uid, model: id, cond: 1, fuel: 1, x: 0, z: 0, rent });
    if (what === 'gun') s.guns.push({ uid, model: id, x: 56 + (s.guns.length % 4) * 4, z: 216, yaw: Math.PI, on: false, auto: false, made: 0, rent });
    if (what === 'tower') s.towers.push({ uid, x: 50 - (s.towers.length % 5) * 4, z: 206, rent });
    this.onOrder?.(what, uid);
    if (!rent) this.tell(`${this.nameOf(uid)} has arrived at the garage`);
  }
  /** Something that was only lent goes back to its owner. */
  forget(uid: string): void { this.remove(uid); }
  private remove(uid: string): void { const s = this.s; s.rigs = s.rigs.filter((x) => x.uid !== uid); s.guns = s.guns.filter((x) => x.uid !== uid); s.towers = s.towers.filter((x) => x.uid !== uid); this.onGone?.(uid); }
  sell(uid: string): string { const s = this.s, m = s.rigs.find((x) => x.uid === uid); if (!m) return 'No such machine'; if (m.rent) return 'It is rented. Return it instead'; if (m.gift) return 'It belongs to the hill'; if (m.busy) return 'It is out on a job'; if (s.rigs.filter((x) => MODEL[x.model].kind === MODEL[m.model].kind && !x.rent).length < 2) return 'You need at least one of these'; this.pay('Sales', this.worth(uid)); this.remove(uid); return ''; }
  atGarage(x: number, z: number): boolean { return Math.abs(x - 34) < 32 && Math.abs(z - 222) < 28; }
  /** Late days are charged each morning, so there is nothing more to pay here. */
  giveBack(uid: string): string {
    const s = this.s, o = [...s.rigs, ...s.guns, ...s.towers].find((x) => x.uid === uid);
    if (!o?.rent) return 'That is not rented';
    if ((o as Rig).busy) return 'It is out on a job';
    if (!this.atGarage(o.x, o.z)) return 'Bring it to the garage first';
    const name = this.nameOf(uid);
    this.remove(uid); this.tell(`${name} returned. Nothing more to pay`);
    return '';
  }

  // ------------------------------------------------------------------ new runs
  tops(): [number, number][] { return this.s.peak ? [LIFT.top, PEAK.lift.top] : [LIFT.top]; }
  ends(): [number, number][] { return this.s.peak ? [LIFT.bottom, [20, 190], PEAK.lift.bottom] : [LIFT.bottom, [20, 190]]; }
  onPeak?: () => void;
  /** Lease the second mountain. Its lift and two runs come with it. */
  // ------------------------------------------------------------------ terrain park
  /** How good the park is right now, from the real shape of everything in it. */
  fun = 0;
  /** The same, for each run that has something on it. */
  funs: Record<string, number> = {};
  private rank(): void { const p = this.s.park; this.fun = p ? parkFun(this.snow, p) : 0; this.funs = {}; if (p) for (const o of p.items) { const r = o.run ?? p.run; this.funs[r] ??= parkFun(this.snow, p, r); } }
  /** Runs that are clear of trees, where things can be built. */
  free(): RunDef[] { return RUNS.filter((r) => !this.trails.brush(r.id)); }
  /** Start a park, or make another run its main one. Contests are held there. */
  buyPark(run: string): string {
    const s = this.s, r = RUNS.find((x) => x.id === run);
    if (!r) return 'Pick a run';
    if (s.park) { for (const o of s.park.items) o.run ??= s.park.run; s.park.run = run; this.tell(`${r.name} is the main park run now`); return ''; }
    const no = this.spend('Building', PARK.buy); if (no) return no;
    s.park = { run, items: [] }; this.tell(`The park crew is ready. ${r.name} is the main park run. Add jumps, boxes and rails`, true); return '';
  }
  addFeature(what: FeatureKind | { kind: FeatureKind; d?: Dims; name?: string }, x: number, z: number): string {
    const p = this.s.park; if (!p) return 'Start a park first';
    if (p.items.length >= PARK.most) return `A park holds ${PARK.most} things`;
    const D = typeof what === 'string' ? { kind: what } : what, q = placeFor(p, D, x, z, '', this.free()); if (q.why) return q.why;
    const no = this.spend('Building', spec(D).buy); if (no) return no;
    p.items.push({ uid: `f${this.s.next++}`, kind: D.kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, yaw: q.yaw, set: 1, run: q.run, ...(D.d ? { d: { ...D.d }, name: D.name } : {}) });
    this.rank(); return '';
  }
  /** What a whole line would cost here, and how much of it fits. */
  lineFor(id: string, run: string): { items: Feature[]; cost: number; all: number } { const L = LINES.find((l) => l.id === id)!, R = this.free().find((r) => r.id === run), p = this.s.park, items = R && p ? placeLine(p, R, L.of).slice(0, PARK.most - p.items.length) : []; return { items, cost: items.reduce((a, o) => a + spec(o).buy, 0), all: L.of.length }; }
  addLine(id: string, run: string): string {
    const p = this.s.park; if (!p) return 'Start a park first';
    const { items, cost } = this.lineFor(id, run); if (!items.length) return 'There is no room for it on that run';
    const no = this.spend('Building', cost); if (no) return no;
    for (const o of items) p.items.push({ ...o, d: { ...o.d! }, uid: `f${this.s.next++}` });
    this.rank(); this.tell(`${LINES.find((l) => l.id === id)!.name}: ${items.length} things are marked out on ${RUNS.find((r) => r.id === run)!.name}`); return '';
  }
  /** Change something that already stands. A dearer design costs the difference. */
  editFeature(uid: string, D: Design): string {
    const p = this.s.park, o = p?.items.find((q) => q.uid === uid); if (!p || !o) return 'It is gone';
    const q = placeFor(p, D, o.x, o.z, uid, this.free()); if (q.why) return q.why;
    const more = spec(D).buy - spec(o).buy, no = more > 0 ? this.spend('Building', more) : ''; if (no) return no;
    o.kind = D.kind; o.d = { ...D.d }; o.name = D.name; o.set = 1; this.rank(); return '';
  }
  moveFeature(uid: string, x: number, z: number): string { const p = this.s.park, o = p?.items.find((q) => q.uid === uid); if (!p || !o) return 'It is gone'; const q = placeFor(p, o, x, z, uid, this.free()); if (q.why) return q.why; o.x = x; o.z = z; o.yaw = q.yaw; o.run = q.run; o.set = Math.min(o.set, 0.95); this.rank(); return ''; }
  /** Half its price comes back for steel; a jump is only snow. */
  dropFeature(uid: string): void { const p = this.s.park, o = p?.items.find((q) => q.uid === uid); if (!p || !o) return; p.items = p.items.filter((q) => q !== o); if (!isJump(o.kind)) this.pay('Sales', Math.round(spec(o).buy / 2)); this.rank(); }
  /** Things that are not in shape yet, and what the park crew asks to finish them all. */
  rough(): { items: Feature[]; cost: number } { const items = (this.s.park?.items ?? []).filter((o) => shapeOf(this.snow, o) < 0.93); return { items, cost: items.length * PARK.build }; }
  /** The park crew shapes everything at once. They use the snow that is there, like you would. */
  buildAll(): string {
    const { items, cost } = this.rough(); if (!items.length) return 'Everything is in shape';
    const no = this.spend('Crew jobs', cost); if (no) return no;
    // one jump may take a little snow from the next, so go round until all of them stand
    const all = this.s.park!.items; for (let n = 0; n < 4; n++) for (const o of all) for (let i = 0; i < 3 && shapeOf(this.snow, o) < 0.97; i++) shape(this.snow, o);
    const short = items.filter((o) => shapeOf(this.snow, o) < 0.9).length; this.rank();
    return short ? `${short} of ${items.length} need more snow near them before they can be finished` : '';
  }
  /** Keep a design for later. Returns why not, if it cannot be kept. */
  saveDesign(D: Design): string { const L = (this.s.designs ??= []), at = L.findIndex((q) => q.name === D.name); if (at < 0 && L.length >= PARK.saved) return `You can keep ${PARK.saved} designs. Delete one first`; const o = { name: D.name, kind: D.kind, d: { ...D.d } }; if (at < 0) L.push(o); else L[at] = o; return ''; }
  dropDesign(name: string): void { this.s.designs = this.s.designs?.filter((q) => q.name !== name); }
  reshape(uid: string, by = 1): string { const p = this.s.park, o = p?.items.find((q) => q.uid === uid); if (!p || !o) return 'It is gone'; const f = shape(this.snow, o, by); this.rank(); return f < 0.9 ? `There is too little snow beside it to go past ${Math.round(shapeOf(this.snow, o) * 100)}%. Push more here with the blade, or make some` : ''; }

  buyPeak(): string {
    const s = this.s;
    if (s.peak) return 'It is already yours';
    const no = this.spend('Building', SUMMIT_LIFT.buy);
    if (no) return no;
    s.peak = true;
    for (const r of PEAK.runs) { s.own.push(r); this.trails.add(r); s.runs.push(r.id); }
    const cut = this.trails.openPeak(); this.onCut?.(cut); this.onRuns?.();
    if (!s.rigs.some((m) => m.uid === GIFT.peak.uid)) s.rigs.push(giftSled('peak'));
    this.onPeak?.();
    this.tell(`${PEAK.name} is yours. Its lift runs when the wind allows`, true);
    return '';
  }
  addRunPlan(name: string, pts: [number, number][], width: number): string {
    const p = this.trails.plan(pts, width, this.tops(), this.ends());
    if (!p.ok) return p.why;
    const no = this.spend('Building', p.cost);
    if (no) return no;
    const r: RunDef = { id: `own${this.s.next++}`, name, width, grade: p.grade, overgrown: true, rating: p.rating, own: true, pts };
    this.s.own.push(r); this.trails.add(r); this.onRuns?.();
    this.tell(`${name} is marked out. ${p.trees} trees to clear`);
    return '';
  }

  // ------------------------------------------------------------------ events
  private happen(): void {
    const s = this.s, r = this.r;
    if (s.event || s.phase !== 'season') return;
    if (--s.quiet > 0) return;
    const y = this.weather.day(this.day - 1), D = this.weather.day(this.day);
    if (y.fall > 15 && r() < 0.5) {
      const i = 20 + Math.floor(r() * 30); s.event = { kind: 'tow', run: '', x: ROAD_PATH.x[i] + 2.2, z: ROAD_PATH.z[i] + 1.4, until: s.t + 5, prize: 180, state: 'on' };
      s.quiet = 5; this.tell('A car has slid off the access road. Tow it out with the truck before noon', true); return;
    }
    if (s.park && s.park.items.length >= PARK.contest.items && r() < 0.28 && D.sky !== 'blizzard' && this.day < 100 && this.offers().some((o) => o.run === s.park!.run && o.can)) {
      const n = 2 + Math.floor(r() * 3), P = PATHS[s.park.run];
      s.event = { kind: 'contest', run: s.park.run, x: P.x[4], z: P.z[4], until: (this.day + n) * 24 + this.hours.open, prize: Math.round((1800 + 900 * s.stars) * (0.6 + this.fun) / 100) * 100, state: 'offered' }; s.quiet = 8;
      this.tell(`Riders want a contest in your park in ${n} days. Look under Events`, true); return;
    }
    const ready = this.offers().filter((o) => o.can);
    if (r() < 0.3 && ready.length && D.sky !== 'blizzard' && this.day < 100) {
      const o = ready[Math.floor(r() * ready.length)], n = 3 + Math.floor(r() * 3), hard = ratingOf(RUNS.find((x) => x.id === o.run)!) === 'black' ? 2 : ratingOf(RUNS.find((x) => x.id === o.run)!) === 'blue' ? 1.4 : 1;
      s.event = { kind: 'race', run: o.run, x: o.c.segs[0].x, z: o.c.segs[0].z, until: (this.day + n) * 24 + this.hours.open, prize: Math.round((2600 + 1400 * s.stars) * hard / 100) * 100, state: 'offered' }; s.quiet = 8;
      this.tell(`The ski club wants to race on ${o.name} in ${n} days. Look under Events`, true);
    }
  }
  private hurt(o: OpenRun, g: Guest): void {
    const s = this.s;
    if (s.event || s.quiet > 2 || g.felt.get('fall')!.seg < 0) return;
    const q = o.c.segs[Math.min(o.c.segs.length - 1, g.felt.get('fall')!.seg)];
    s.event = { kind: 'rescue', run: o.id, x: q.x, z: q.z, until: s.t + 1.6, prize: 0, state: 'on' }; s.quiet = 5;
    this.tell(`Someone is hurt on ${o.name}. Reach them on skis or the snowmobile, then bring them to the lodge`, true);
  }
  private contestReady(): { n: number; shape: number } { const p = this.s.park, I = p?.items ?? []; return { n: I.length, shape: I.length ? I.reduce((a, o) => a + shapeOf(this.snow, o), 0) / I.length : 0 }; }
  accept(yes: boolean): void { const e = this.s.event; if (!e || e.state !== 'offered') return; if (yes) e.state = 'on'; else this.s.event = null; }
  private eventOver(): void {
    const s = this.s, e = s.event!;
    s.event = null;
    if (e.paid) return;
    if (e.kind === 'race') {
      if (e.state !== 'on') return;
      const g = this.trails.scores.score(e.run), c = this.trails.condition(e.run), name = RUNS.find((r) => r.id === e.run)?.name;
      if (g.percent >= 95 && (g.grade === 'A' || g.grade === 'S') && c.depth >= MIN_DEPTH) { this.pay('Prizes', e.prize); this.rateHill(5, 24); this.tell(`The race on ${name} went perfectly. Prize money: ${money(e.prize)}`, true); this.note(`Race on ${name}: ${money(e.prize)}`); } else { this.rateHill(2, 8); this.tell(`The race on ${name} was called off. It was ${Math.floor(g.percent)}% groomed, grade ${g.grade === '-' ? 'none' : g.grade}${c.depth < MIN_DEPTH ? ', and thin' : ''}. They needed 95% at grade A`, true); }
    } else if (e.kind === 'contest') {
      if (e.state !== 'on') return;
      const c = this.contestReady(), good = c.n >= PARK.contest.items && c.shape >= PARK.contest.shape && this.offers().some((o) => o.run === e.run && o.can);
      if (good) { this.pay('Prizes', e.prize); this.rateHill(5, 20); this.tell(`The contest was a hit. You earned ${money(e.prize)}`, true); this.note(`Park contest: ${money(e.prize)}`); } else { this.rateHill(2, 8); this.tell(`The contest was called off. ${c.n < PARK.contest.items ? `The park has ${c.n} things to ride and they needed ${PARK.contest.items}` : c.shape < PARK.contest.shape ? `The park was ${Math.round(c.shape * 100)}% in shape and they needed 80%` : 'The run could not open'}`, true); }
    } else if (e.kind === 'rescue') { this.rateHill(1, 24); this.note('An injured skier waited too long for help'); this.tell('Patrol from the next valley had to bring the skier down. People will talk', true); } else { this.rateHill(1.5, 8); this.tell('A tow truck from town pulled the car out. The driver was not impressed'); }
  }
  /** Someone was brought in, or a car towed. */
  helped(): void { const s = this.s, e = s.event; if (!e || e.kind === 'race' || e.kind === 'contest') return; s.event = null; if (e.paid) { this.board.towed(); return; } if (e.kind === 'tow') { this.pay('Prizes', e.prize); this.rateHill(4.5, 8); this.tell(`The car is free. The driver paid ${money(e.prize)}`); } else { this.rateHill(5, 16); this.tell('Safe at the lodge. Everyone heard how fast you were', true); } }

  // ------------------------------------------------------------------ goals, insurance, end of winter
  private offerGoals(): Goal[] {
    const s = this.s, k = Math.floor(s.stars + 1), list: Goal[] = [
      { id: 'stars', text: `Finish the winter at ${Math.min(5, k)} stars`, reward: 9000 + 4000 * k, aim: Math.min(4.8, k), done: false }, { id: 'loan', text: 'Pay $40,000 off the loan', reward: 9000, aim: 40000, done: false }, { id: 'run', text: 'Open a run that is not open yet', reward: 12000, aim: 1, done: false },
      { id: 'days', text: 'Stay open for 100 days', reward: 11000, aim: 100, done: false }, { id: 'guests', text: `Welcome ${(s.year + 1) * 3000} guests`, reward: 10000, aim: (s.year + 1) * 3000, done: false }, { id: 'full', text: `Have ${s.stars > 3 ? 500 : 200} guests in one day`, reward: 8000, aim: s.stars > 3 ? 500 : 200, done: false },
    ];
    const r = rng(s.seed * 13 + s.year);
    return list.filter((g) => g.id !== 'loan' || s.loan >= 40000).map((g) => [r(), g] as const).sort((a, b) => a[0] - b[0]).slice(0, 5).map((x) => x[1]);
  }
  private from = { loan: LOAN.start, runs: 1, total: 0 };
  pickGoal(id: string): void { const s = this.s, g = s.picks.find((x) => x.id === id); if (!g) return; if (s.goals.some((x) => x.id === id)) s.goals = s.goals.filter((x) => x.id !== id); else if (s.goals.length < 3) s.goals.push({ ...g }); }
  progress(g: Goal): number { const s = this.s; return g.id === 'stars' ? s.stars / g.aim : g.id === 'loan' ? (this.from.loan - s.loan) / g.aim : g.id === 'run' ? (new Set([...s.runs, ...this.open.map((o) => o.id)]).size > this.from.runs && s.daysOpen ? 1 : 0) : g.id === 'days' ? s.daysOpen / g.aim : g.id === 'guests' ? (s.total - this.from.total) / g.aim : s.bestDay[0] / g.aim; }
  private reached(g: Goal): boolean { return g.id !== 'stars' && this.progress(g) >= 1; }
  private won(g: Goal): void { g.done = true; this.pay('Prizes', g.reward); this.tell(`Season goal reached: ${g.text.toLowerCase()}. ${money(g.reward)}`, true); }
  insurance() { return { cost: 7500, days: 80, snow: 380, pays: 42000 }; }
  insure(): string { const s = this.s; if (s.insured) return 'You already have it'; if (s.phase !== 'before') return 'It can only be bought before the season opens'; const no = this.spend('Insurance', this.insurance().cost); if (!no) s.insured = true; return no; }

  /** Turn the sign round. From now on the hill opens every morning. */
  startSeason(): string { const s = this.s; if (s.phase !== 'before') return ''; if (!s.runs.length && !(s.evening && this.nights.length)) return 'Pick at least one run'; const H = this.hours, now = this.hour; s.phase = 'season'; s.openDay = this.day; this.today.stage = DAWN; if (now > H.open - EARLY) this.stages(now); if (!this.lifts) this.tell(`The hill opens at ${this.clock(H.open)}${now > H.open ? ' tomorrow' : ''}`, true); return ''; }
  endSeason(why = ''): Season {
    const s = this.s, I = this.insurance();
    if (this.guests.length || (this.today.guests && !s.reports.some((r) => r.day === this.day))) this.report();
    let payout = 0;
    if (s.insured && (s.daysOpen < I.days || s.fell < I.snow)) { payout = I.pays; this.pay('Insurance', payout); }
    for (const g of s.goals) if (!g.done && this.progress(g) >= 1) this.won(g);
    const out: Season = { year: s.year, type: this.winter.type, days: s.daysOpen, length: this.day, snow: Math.round(s.fell), bestDay: s.bestDay[0], bestDate: s.bestDay[1], stars: Math.round(s.stars * 10) / 10, profit: Math.round(Ledger.sum(this.book.winter) - (this.book.winter.Grant ?? 0)), guests: s.total - this.from.total, payout, goals: s.goals.filter((g) => g.done).map((g) => g.text) };
    if (s.photo) { out.photo = s.photo; delete s.photo; }
    s.history.push(out); s.phase = 'over'; s.jobs.length = 0; for (const m of s.rigs) delete m.busy; s.event = null;
    if (why) this.tell(why, true);
    this.onSeason?.(out);
    return out;
  }
  /** Summer passes. Land, machines and money stay; snow does not. */
  nextWinter(): void {
    const s = this.s;
    s.last = this.winter.type; s.year++; s.t = 6.6; s.phase = 'before'; s.daysOpen = 0; s.fell = 0; s.bestDay = [0, 0]; s.goals = []; s.insured = false; s.reports = []; s.openDay = -1; s.missed = 0; s.quiet = 6;
    // rentals went back over the summer, and everything had a service
    for (const o of [...s.rigs, ...s.guns, ...s.towers]) if (o.rent) this.remove(o.uid);
    for (const o of s.orders) this.arrive(o.what, o.id);
    s.orders = [];
    for (const m of s.rigs) { m.broken = false; m.cond = Math.max(m.cond, 0.75); }
    for (const g of s.guns) { g.on = g.auto = false; g.made = 0; }
    s.lift.health = Math.max(s.lift.health, 0.8); s.lift.fault = null;
    this.book.newWinter();
    this.from = { loan: s.loan, runs: s.runs.length, total: s.total };
    this.begin();
  }

  // ------------------------------------------------------------------ saving
  save(): object { return { s: this.s, book: this.book.save(), today: this.today, from: this.from, slid: this.slid, soaked: this.sky.soaked, guests: this.guests.map((g) => ({ ...g, felt: [...g.felt] })), open: this.open.map((o) => o.id), ready: this.ready.map((o) => o.id), queue: this.queue }; }
  /** Put back a saved resort. The mountain's own runs must already be reset. */
  load(d: any): void {
    this.s = JSON.parse(JSON.stringify(d.s)); this.book.load(d.book); this.from = d.from ?? this.from;
    const s = this.s;
    for (const r of s.own) this.trails.add(r);
    this.pave();
    this.winter = rollWinter(s.seed, s.year, { climate: !s.off.climate, kind: s.level !== 'hard', last: s.last });
    // a winter that began before rare weather existed gets it from a few days ahead
    s.wildFrom ??= this.day + 5; s.shut ??= -1;
    this.weather.set(s.seed, s.year, this.winter, s.off.wild ? -1 : s.wildFrom); this.weather.at(this.day, this.hour, this.now);
    this.r = rng(Math.imul(s.seed, 97) + s.year * 31337 + Math.round(s.t * 20));
    this.holdSky();
    this.sky.reset(); this.sky.soaked = d.soaked ?? 0;
    this.today = { ...this.today, ...d.today }; this.slid = d.slid ?? {}; this.queue = d.queue ?? 0;
    this.guests = (d.guests ?? []).map((g: any) => ({ ...g, felt: new Map(g.felt) }));
    for (const o of s.park?.items ?? []) if (o.d) o.d = fit(o.kind, o.d); s.designs = s.designs?.map((q) => ({ ...q, d: fit(q.kind, q.d) }));
    this.rank();
    this.open = []; this.ready = []; this.last = []; if (d.open?.length) this.refresh(d.open.filter((id: string) => PATHS[id]));
    if (d.ready?.length) this.ready = this.list(d.ready.filter((id: string) => PATHS[id]));
    if (!s.rigs.some((m) => m.uid === FORKLIFT.uid)) { const m = giftLift(); for (const [x, z] of [[m.x, m.z], [-22, 226], [-24, 220], [-8, 220]]) if (!s.rigs.some((o) => Math.hypot(o.x - x, o.z - z) < 4)) { m.x = x; m.z = z; break; } s.rigs.push(m); }
    if (!s.grant) { s.grant = true; if (!s.free && s.phase !== 'lost') { this.write('Grant', GRANT); this.tell(`The province gave your hill a grant of ${money(GRANT)}`, true); } }
    // a save from before the hours could be moved
    if (d.today?.stage === undefined) { const h = this.hour, H = this.hours; this.today.stage = h < H.open - EARLY ? DAWN : h < H.shut ? DAY : s.evening && this.today.eveSold && h < H.end ? (h < H.night ? BETWEEN : EVENING) : DONE; this.today.eve = this.today.stage === BETWEEN || this.today.stage === EVENING; if (this.today.stage === DONE || this.today.stage === BETWEEN) { if (this.today.stage === BETWEEN) this.ready = this.open; this.open = []; } this.today.counted = true; }
  }
  /** Winter names for the season report. */
  static type(t: WinterType): string { return WINTER[t].name; }
}
void nearest; void ({} as Near); void CLEARING;
