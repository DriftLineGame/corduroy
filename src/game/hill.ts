import { shovelRound } from '../world/shovel';
import { FEATURE, isJump, placeFor, called, shapeOf, spec, type Design, type Dims, type Feature, type FeatureKind } from '../resort/park';
import { Built } from '../render/built';
import { slidesOf, type Slide } from '../sim/slide';
import * as THREE from 'three/webgpu';
import { CELL, LIFT, PEAK, PATHS, RUNS, nearest, type Near } from '../world/layout';
import { angDiff, clamp, smooth } from '../world/noise';
import type { Post } from '../world/solids';
import { Crowd } from '../render/crowd';
import { Gear, MAST, PIVOT } from '../render/gear';
import { Spray } from '../render/spray';
import { GUNS, HYDRANT, SUMMIT_LIFT, LIFTMODEL, MODEL, TOWER, money, type Difficulty, type Switch } from '../resort/data';
import { FAULTS, Resort, type Gun, type Job, type Rig, type Tower } from '../resort/resort';
import { Trails } from '../resort/trails';
import type { Now } from '../resort/weather';
import { Snowcat, makeMachine, type Machine } from '../sim/machines';
import { LoaderModel } from '../vehicles/loadermodel';
import { QuadModel } from '../vehicles/quadmodel';
import { ForkliftModel } from '../vehicles/forkliftmodel';
import { SledModel } from '../vehicles/sledmodel';
import { SnowcatModel } from '../vehicles/snowcatmodel';
import { TruckModel } from '../vehicles/truckmodel';
import type { MachineView } from '../vehicles/view';
import { LOAD, Life, OFF } from './life';
import { HANG, PAD_SNOW, SIT, beside } from '../world/liftside';
import { GAUGE } from '../world/liftline';
import { Haul } from './haul';
import { AHEAD, TOWED, TRAILER, hookOf, type Towed } from '../sim/trailer';
import { HOOK, Tow, rest } from './tow';
import { Hall } from './hall';
import { PORCH } from '../world/hallplan';
import { PalletWork, PALLET } from '../sim/pallet';
import { Forklift } from '../sim/machines';
import { DOCK, type Pallet } from '../resort/food';
import type { Game } from './game';
import type { Person } from './folk';
import type { Chair } from './base';
import { gap } from './hop';
import type { SaveData } from './save';

/** Open places on the garage apron to leave a machine: x, z. */
const SPOTS: [number, number][] = [[33.7, 214], [24, 214.5], [43.6, 213], [52.6, 212], [14.4, 213], [33.7, 203], [24, 203], [43.6, 202.5], [14.4, 202], [52.6, 202]];
const COMPUTER: [number, number] = [31, 227.5], TICKETS: [number, number] = [-13, 210], DOOR: [number, number] = [-40, 207];
/** Weather for the title picture and for tests of the look. */
const CALM: Now = { temp: -6, wet: -8, wind: 3, cloud: 0.32, fog: 0, hum: 0.6, snow: 0, rain: 0, sky: 'clear' } as Now;

/** Something you can do right here with Triangle. */
export interface Act { text: string; run: () => void; hold?: boolean }
/** What is being moved by hand or pulled behind a machine. */
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), STUCK = new THREE.Color(0xc98a2b);
const capital = (t: string) => t[0].toUpperCase() + t.slice(1);
export type Load = { kind: 'gun' | 'tower' | 'hydrant' | FeatureKind; uid: string; x: number; z: number; yaw: number; /** Something of the player's own design. */ d?: Dims; name?: string } | { kind: 'patient' | 'car'; uid: ''; x: number; z: number; yaw: number };

/** Ties the business to the mountain you can see: time and weather, machines, gear, people and everything Triangle does. */
export class Hill {
  readonly trails: Trails;
  readonly resort: Resort;
  readonly gear = new Gear(); readonly built = new Built();
  life!: Life;
  readonly haul: Haul;
  hall!: Hall;
  /** The forklift's work, and which forklift has the pallet. */
  readonly pallets = new PalletWork(); private lifter: Forklift | null = null;
  mist!: Spray;
  load: Load | null = null;
  act: Act | null = null;
  /** On the chairlift: which chair, and seconds since sitting down. */
  ride: { chair: number; t: number; /** On the second mountain. */ up?: boolean } | null = null;
  /** Off while the title is showing. */
  live = false;
  /** Overrides the weather, for the title and for pictures. */
  sky: Now | null = CALM;
  private readonly spare = new Map<string, MachineView[]>();
  private readonly posts: Post[] = [];
  private readonly near: Near = { d: 0, s: 0, side: 0, i: 0 };
  private actWait = 0; private useT = 0; private gearT = 0; private tick = 0; stale = true;
  private readonly tmp = new THREE.Vector3();
  private readonly c: Chair = { p: new THREE.Vector3(), yaw: 0, d: 0, side: 1 };
  private readonly nags = new Set<string>();
  /** Volume of the nearest snow gun, 0 to 1. */
  hiss = 0;
  private matching: Promise<void> | null = null; private again = false;

  constructor(private readonly g: Game) {
    this.haul = new Haul(g);
    this.trails = new Trails(g.world.snow, g.world.forest, g.scores);
    const R = (this.resort = new Resort(g.world.snow, this.trails));
    R.sky.onBuried = () => g.world.clearMarks();
    R.onNews = (t, big) => { if (this.live) g.news(t, big); };
    R.onCut = (ids) => { g.world.trees.recut(ids); this.nags.delete('map'); };
    R.onOrder = (what, uid) => { if (what === 'rig') { const m = this.rig(uid)!, s = this.spot(); m.x = s[0]; m.z = s[1]; } this.stale = true; void this.match(); };
    R.onPave = () => { g.world.repave(); g.map?.reshade(); this.life?.mark(); };
    R.onGone = () => { this.stale = true; void this.match(); };
    R.onRuns = () => { g.map?.reshade(); this.fit(); };
    R.onReport = (r) => g.onReport(r);
    R.board.held = (uid) => this.load?.uid === uid || this.haul.has(uid);
    R.board.onEnd = (c, paid, fine) => { if (this.live) g.paid(c, paid, fine); };
    R.onSeason = (s) => g.onSeason(s);
    R.onLost = () => g.onLost();
    R.onPeak = () => { this.stale = true; void this.match(); };
  }

  async build(most: number): Promise<void> {
    const w = this.g.world;
    await this.gear.build(); await this.haul.build();
    const crowd = await Crowd.create(most);
    this.life = new Life(w, this.resort, crowd, this.gear, most);
    this.mist = new Spray(w.sky, this.g.q.preset === 'low' ? 260 : 620, 1.15, 0.75, 0.85, 70);
    w.scene.add(this.gear.group, this.built.group, crowd.group, this.mist.mesh);
    this.hall = await Hall.create(w, this.resort, this.life);
    this.g.ob.more = () => this.posts;
    const g0 = this.g;
    this.g.ob.cars = (x, z, out) => {
      this.life.solids(x, z, out);
      const f = g0.machines[g0.at], low = f instanceof Forklift ? f : null; for (const p of this.food) if (p.id !== this.pallets.held && Math.abs(p.x - x) + Math.abs(p.z - z) < 24) out.push(this.pallets.wall(p, low));
      const e = this.resort.s.event; // the one stuck in the snowbank
      if (e?.kind === 'tow' && this.load?.kind !== 'car' && Math.hypot(e.x - x, e.z - z) < 20) out.push({ x: e.x, z: e.z, w: 1.72, d: 3.8, rot: e.yaw ?? 1.9 });
    };
    this.life.inWay = (x, z, r) => (!!this.g.who && Math.hypot(this.g.focusOn.x - x, this.g.focusOn.z - z) < r + 0.3) || this.g.machines.some((m) => m.body.p.x < x + 12 && m.body.p.x > x - 12 && Math.abs(m.body.p.z - z) < 12 && gap(m, x, z) < r);
  }

  // ------------------------------------------------------------------ starting and saving
  /** A calm hill with nobody on it, behind the title. */
  stage(): void { this.live = false; this.sky = CALM; this.trails.reset(); this.g.world.trees.recut(); this.resort.fresh(1, 'normal'); this.settle(); }
  begin(seed: number, level: Difficulty, off: Partial<Record<Switch, boolean>>, free = false, t = 6.6): void { this.trails.reset(); this.g.world.trees.recut(); this.resort.fresh(seed, level, off, t, free); this.live = true; this.sky = null; this.settle(); }
  private settle(): void {
    this.load = null; this.tow = null; this.masts.clear(); this.ride = null; this.act = null; this.haul.load(); this.nags.clear(); this.stale = true; this.life?.taken.clear(); this.life?.taken2.clear(); this.life?.clear(); this.fit(); this.weather(true); this.pads(true); this.g.map?.reshade();
  }
  save(): { head: object; blocks: Record<string, Uint8Array> } {
    const gone = this.g.world.forest.gone, b = new Uint8Array(Math.ceil(gone.length / 8));
    for (let i = 0; i < gone.length; i++) if (gone[i]) b[i >> 3] |= 1 << (i & 7);
    return { head: this.resort.save(), blocks: { gone: b } };
  }
  restore(s: SaveData): void {
    this.trails.reset();
    if (s.head.resort) this.resort.load(s.head.resort); else this.resort.fresh(Math.floor(s.head.saved / 1000) % 1e9 || 7, 'normal', {}, Math.min(s.head.day, 40) * 24 + s.head.hour);
    const b = s.blocks.gone, f = this.g.world.forest;
    if (b) { for (let i = 0; i < f.n; i++) if (b[i >> 3] & (1 << (i & 7))) f.gone[i] = 1; f.shade(); }
    this.g.world.trees.recut();
    this.live = true; this.sky = null;
    this.settle();
  }

  // ------------------------------------------------------------------ time
  /** Bring everything up to the clock. After a skip the hill is laid out afresh. */
  until(t: number, skipping = false): void {
    if (!this.live) return;
    this.resort.until(t, skipping);
    if (skipping) { this.pads(true); shovelRound(this.g.world.snow, 0, 0, true); }
    if (skipping) { this.resort.sky.flush(); this.life.clear(); this.stale = true; }
  }
  private weather(now = false): void { this.g.world.setWeather(this.sky ?? this.resort.now, now); this.tick = 0; }
  /** Put the visible air straight to what it should be. */
  clearAir(): void { this.weather(true); }
  /** The lift itself can look different after an upgrade. */
  private fit(): void { this.g.world.base.wide = this.resort.s.lift.model === 'double' ? 1 : 1.75; void this.g.world.peak(!!this.resort.s.peak).then(() => { this.stale = true; }); if (this.g.map) this.g.map.far = this.g.map.far && !!this.resort.s.peak; }

  // ------------------------------------------------------------------ machines
  rig(uid: string): Rig | undefined { return this.resort.s.rigs.find((r) => r.uid === uid); }
  /** Someone else is using it. */
  taken(k: number): Job | undefined { const r = this.rig(this.g.machines[k]?.id ?? ''); return r?.busy ? this.resort.s.jobs.find((j) => j.id === r.busy) : undefined; }
  spot(): [number, number] { const M = this.g.machines; return SPOTS.find(([x, z]) => !M.some((m) => Math.hypot(m.body.p.x - x, m.body.p.z - z) < 6.5) && !this.resort.s.rigs.some((r) => Math.hypot(r.x - x, r.z - z) < 4)) ?? SPOTS[SPOTS.length - 1]; }
  /** Make the machines on the hill match the ones the resort has. */
  match(): Promise<void> {
    if (this.matching) { this.again = true; return this.matching; }
    return (this.matching = (async () => { do { this.again = false; await this.fleet(); } while (this.again); })().finally(() => { this.matching = null; }));
  }
  private async fleet(): Promise<void> {
    const g = this.g, R = this.resort.s.rigs;
    for (let k = g.machines.length - 1; k >= 0; k--) if (!R.some((r) => r.uid === g.machines[k].id)) this.drop(k);
    for (const r of [...R]) {
      if (g.machines.some((m) => m.id === r.uid)) continue;
      const v = this.spare.get(r.model)?.pop() ?? (await Hill.view(r.model));
      if (!this.resort.s.rigs.includes(r) || g.machines.some((m) => m.id === r.uid)) { this.keep(r.model, v); continue; }
      const m = makeMachine(g.world.snow, r.uid, r.model);
      m.place(r.x, r.z, Math.PI); m.settle(); m.fuel = r.fuel; m.blade.goal = m.blade.set = m.blade.spec.up;
      g.machines.push(m); g.views.push(v);
      v.root.visible = true;
      if (!v.root.parent) g.world.scene.add(v.root);
      if (v instanceof SledModel) { v.toboggan.visible = false; }
    }
    // in the order they are listed, so L1 and R1 always go round the same way
    const at = g.at >= 0 ? g.machines[g.at]?.id : null, order = g.machines.map((m, i) => [R.findIndex((r) => r.uid === m.id), i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), M = order.map((i) => g.machines[i]), V = order.map((i) => g.views[i]);
    g.machines.splice(0, 99, ...M); g.views.splice(0, 99, ...V);
    if (at) g.at = g.machines.findIndex((m) => m.id === at);
  }
  static view(model: string): Promise<MachineView> { const k = MODEL[model].kind; return k === 'sled' ? SledModel.create() : k === 'blower' ? LoaderModel.create(model) : k === 'quad' ? QuadModel.create() : k === 'forklift' ? ForkliftModel.create() : k === 'truck' ? TruckModel.create(model) : SnowcatModel.create(model); }
  /** Load a model before it is needed, so that it is warmed up with the rest. */
  async ready(model: string): Promise<void> { if (this.g.machines.some((m) => m.model === model) || this.spare.get(model)?.length) return; const v = await Hill.view(model); this.keep(model, v); this.g.world.scene.add(v.root); }
  private keep(model: string, v: MachineView): void { v.root.visible = false; this.spare.set(model, [...(this.spare.get(model) ?? []), v]); }
  private drop(k: number): void {
    const g = this.g, m = g.machines[k];
    this.keep(m.model, g.views[k]);
    g.machines.splice(k, 1); g.views.splice(k, 1);
    if (g.at === k) { g.at = -2; g.folk.all[0].sim.place(28, 222, Math.PI); g.folk.all[0].settle(); g.moved(); } else if (g.at > k) g.at--;
  }

  /** What each machine costs to run, and where the crew have got to. */
  private work(dt: number): void {
    const g = this.g, R = this.resort, rate = g.rate;
    this.useT += dt;
    const settle = this.useT > 1;
    g.machines.forEach((m, k) => {
      const r = this.rig(m.id);
      if (!r) return;
      const j = this.taken(k);
      if (j) this.crewDrive(m, r, j, dt);
      else {
        r.x = m.body.p.x; r.z = m.body.p.z;
        if (settle && k === g.at) { const w = Math.min(1, m.strain * 0.8 + (Math.abs(m.speed) > 0.5 ? 0.15 : 0)); R.use(m.id, (this.useT * rate) / 3600, w); this.warn(r); }
      }
      m.steady = g.settings.steady; m.fuel = r.fuel; m.limp = !!r.broken || (r.fuel <= 0 && !R.s.off.fuel);
    });
    if (settle) { this.useT = 0; const p = g.focusOn, me = g.at >= 0 ? g.machines[g.at]?.id : ''; R.board.tidy((r) => r.uid === me || Math.hypot(r.x - p.x, r.z - p.z) < 45); }
  }
  private warn(r: Rig): void {
    const k = r.uid + (r.fuel <= 0 ? 'empty' : r.fuel < 0.12 ? 'low' : ''), n = MODEL[r.model].name.toLowerCase();
    if (r.fuel > 0.3) { this.nags.delete(r.uid + 'low'); this.nags.delete(r.uid + 'empty'); }
    if (r.fuel < 0.12 && !this.nags.has(k) && !this.resort.s.off.fuel) { this.nags.add(k); this.g.news(r.fuel <= 0 ? `The ${n} is out of fuel. It can crawl back to the garage` : `The ${n} is low on fuel. Fill up at the garage`, true); }
  }
  private readonly from = new Map<string, number>();
  /** Crew machines move smoothly between the resort's three-minute steps. */
  private crewDrive(m: Machine, r: Rig, j: Job, dt: number): void {
    const g = this.g, b = m.body, R = this.resort, late = Math.min(0.05, Math.max(0, this.g.clock.day * 24 + this.g.clock.hour - R.s.t)), u = clamp((j.done + (j.held ? 0 : late)) / j.hours, 0, 1);
    let x = r.x, z = r.z, yaw = b.heading, tool = !j.held;
    if ((j.task === 'groom' || j.task === 'spread') && PATHS[j.target]) {
      const p = PATHS[j.target], run = RUNS.find((q) => q.id === j.target)!, q = (u * 3) % 2, f = q > 1 ? 2 - q : q, n = Math.min(p.n - 2, f * (p.n - 1)), i = Math.max(0, Math.floor(n)), t = n - i, dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz) || 1, lane = (Math.min(2, Math.floor(u * 3)) - 1) * run.width * 0.3;
      x = p.x[i] + dx * t - (dz / l) * lane; z = p.z[i] + dz * t + (dx / l) * lane; yaw = Math.atan2(dx, dz) + (q > 1 ? Math.PI : 0);
    } else if (j.task === 'plow') { const q = (u * 9) % 2, f = q > 1 ? 2 - q : q; x = 96 - 27 + f * 54; z = 252 - 15 + Math.min(8, Math.floor(u * 9)) * 3.75; yaw = q > 1 ? -Math.PI / 2 : Math.PI / 2; } else {
      const d = Math.hypot(r.x - b.p.x, r.z - b.p.z), k = Math.min(1, (dt * 1.6) / Math.max(0.01, d)); x = b.p.x + (r.x - b.p.x) * k; z = b.p.z + (r.z - b.p.z) * k; if (d > 1) yaw = Math.atan2(r.x - b.p.x, r.z - b.p.z);
    }
    const was = this.from.get(m.id) ?? b.heading, jump = Math.hypot(x - b.p.x, z - b.p.z) > 25, dist = jump ? 0 : Math.hypot(x - b.p.x, z - b.p.z), turn = jump ? yaw : was + angDiff(yaw, was) * Math.min(1, dt * 2.2);
    this.from.set(m.id, turn);
    if (dist < 0.002 && Math.abs(angDiff(turn, was)) < 1e-4 && !jump) tool = tool && j.task === 'clear';
    m.place(x, z, turn);
    for (let i = 0; i < m.travel.length; i++) m.travel[i] += dist;
    m.lights = R.dark; m.hand = true;
    b.feel(m.surface);
    if (m.tiller) { m.tiller.on = tool; m.tiller.move(dt, b, g.world.snow); }
    const S = m.blade.spec; m.blade.goal = tool ? S.down : S.up; m.blade.move(dt, 0, 0, b, g.world.snow); m.blade.load = 0; m.blade.yaw = j.task === 'plow' && tool ? 0.3 : 0;
    if (m instanceof Snowcat) { m.drum = tool && m.kind === 'mulcher'; m.spin += ((m.drum ? 1 : 0) - m.spin) * Math.min(1, dt * 2); }
    m.rpm = tool ? 0.75 : 0.25;
  }
  /** A machine comes home when its job ends. */
  private home(): void {
    for (const uid of [...this.from.keys()]) {
      const r = this.rig(uid), k = this.g.machines.findIndex((m) => m.id === uid);
      if (r?.busy) continue;
      this.from.delete(uid);
      if (!r || k < 0) continue;
      const m = this.g.machines[k], [x, z] = this.spot();
      m.place(x, z, Math.PI); m.settle(); r.x = x; r.z = z;
      if (m.tiller) { m.tiller.on = false; m.tiller.drop = 0; } if (m instanceof Snowcat) m.drum = false;
      m.blade.goal = m.blade.set = m.blade.spec.up; m.blade.yaw = 0; m.lights = false;
    }
  }

  /** The mulcher's drum takes trees that stand on a marked run. Returns true when it bit something. */
  mulch(m: Machine): boolean {
    if (!(m instanceof Snowcat) || m.kind !== 'mulcher' || m.spin < 0.55) return false;
    const w = this.g.world, f = w.forest, b = m.body, h = b.heading, s = Math.sin(h), c = Math.cos(h), cut: number[] = [];
    let kept = false;
    f.around(b.p.x + s * 3, b.p.z + c * 3, 3.6, (i) => {
      const x = f.x[i] - b.p.x, z = f.z[i] - b.p.z, ahead = x * s + z * c, side = x * c - z * s;
      if (ahead < 1.4 || ahead > 4.1 || Math.abs(side) > 1.95) return;
      if (f.run[i]) cut.push(i); else kept = true;
    });
    if (kept && !cut.length) this.nag('forest', 'These trees are protected. Only trees on a marked run can be cut');
    if (!cut.length) return false;
    for (const i of cut) { const id = RUNS.find((r) => { nearest(PATHS[r.id], f.x[i], f.z[i], this.near); return this.near.d < r.width / 2 + 2; }); this.trails.cut(i); if (f.height(i) > 1.2) w.trees.fell(i, s, c); if (id && !this.trails.brush(id.id)) this.g.news(`${id.name} is clear. It needs snow and a groom before it can open`, true); }
    w.trees.recut(cut);
    return true;
  }
  private warned = -1;
  /** Warm snow never sets into good corduroy. Say so once a night, while someone is trying. */
  private warmth(): void {
    const m = this.g.at >= 0 ? this.g.machines[this.g.at] : null, night = Math.floor(this.resort.s.t / 24 - 0.5);
    if (!m?.tiller?.on || Math.abs(m.speed) < 1 || this.resort.now.temp < 1.5 || this.warned === night) return;
    this.warned = night; this.g.news(`It is ${Math.round(this.resort.now.temp)} °C. Snow this warm grooms badly. Wait for a colder hour if you can`);
  }
  private nag(k: string, t: string): void { if (!this.nags.has(k)) { this.nags.add(k); this.g.news(t); setTimeout(() => this.nags.delete(k), 20000); } }

  // ------------------------------------------------------------------ every frame
  /** Lift crews shovel, so the seat always meets people at the same height. now: all at once, after a jump in time. */
  pads(now = false): void {
    const G = this.g.world.snow;
    for (const b of [this.g.world.base, this.g.world.base2]) if (b) for (const end of [0, 1]) {
      const L = b.line, seen = new Set<number>();
      for (let d = -3; d <= 9; d++) for (let lat = -3; lat <= 3; lat++) {
        const [x, z] = beside(L, end ? L.len - d : d, lat), k = G.index(x, z);
        if (seen.has(k)) continue; seen.add(k);
        const off = PAD_SNOW - G.depth[k];
        if (Math.abs(off) < 0.02) continue;
        const go = off * (now ? 1 : 0.2);
        if (go > 0) G.add(k, go * 430 * CELL * CELL, 430); else G.cut(k, -go);
      }
    }
  }
  update(dt: number): void {
    const g = this.g, w = g.world, R = this.resort, s = R.s, eye = g.camera.position;
    if ((this.tick -= dt) <= 0) { if (this.live) this.warmth(); this.weather(); if (this.live) { this.pads(); shovelRound(w.snow, eye.x, eye.z, false); } this.tick = 0.5; }
    if (this.live) { R.sky.step(g.q.preset === 'low' ? 24 : 40); this.work(dt); this.home(); }
    // ---- the lift
    const L = LIFTMODEL[s.lift.model], h = R.hour, near = this.live && g.who && (this.ride || Math.hypot(g.who.sim.p.x - LIFT.bottom[0], g.who.sim.p.z - LIFT.bottom[1]) < 45), shift = R.spin;
    w.base.run(dt, this.live && !s.lift.fault && !s.lift.hold && (shift || near || this.life.people.some((o) => o.state === 'chair')) ? L.speed : 0);
    const b2 = w.base2, at = g.focusOn;
    if (b2 && s.peak) b2.run(dt, this.live && !R.high && (shift || this.ride?.up || (g.who && Math.hypot(at.x - PEAK.lift.bottom[0], at.z - PEAK.lift.bottom[1]) < 60) || this.life.people.some((o) => o.up && o.state === 'chair')) ? SUMMIT_LIFT.speed : 0);
    this.life.hold = !!this.ride && !this.ride.up && this.ride.chair < 0;
    this.life.update(dt, eye, g.at === -1 ? null : g.focusOn);
    if (this.ride) this.riding(dt);
    this.step = dt;
    this.carry(dt);
    this.haul.update(dt); this.forks();
    this.draw(eye);
    this.blow(dt, eye);
    // ---- light towers
    const lit = R.lit(h) || (R.dark && this.load?.kind === 'tower') ? 1 : 0, now = w.ground.towers.value as number;
    w.ground.towers.value = now + (lit - now) * Math.min(1, dt * 1.5); this.gear.lit.value = w.ground.towers.value; this.gear.head.value = R.dark ? 1 : 0;
    w.trees.topple(dt, (x, y, z, tall) => { g.thud(x, y, z, tall); });
    if ((this.actWait -= dt) <= 0) { this.actWait = 0.15; this.act = this.live ? this.look() : null; }
  }
  private draw(eye: THREE.Vector3): void {
    const G = this.gear, w = this.g.world, s = this.resort.s, y = (x: number, z: number) => w.snow.height(x, z);
    G.look(this.g.camera); this.life.crowd.from(this.g.camera);
    // both hands on the bar while rolling something by hand
    const me = this.g.folk.all[0]; if (me) me.pose.act = this.tow && this.g.who === me && this.tow.kind !== 'car' ? 'push' : '';
    G.put('dock', DOCK.x, w.terrain.height(DOCK.x, 229), 228.4, 0);
    for (const p of this.food) { const f = this.lifter; if (f && p.id === this.pallets.held) { f.body.at(this.pallets.side, f.forks - PALLET.slot + 0.004, this.pallets.ahead, this.at); this.turn.setFromAxisAngle(UP, p.yaw - f.body.heading).premultiply(f.body.q); } else rest(w.snow, p.x, p.z, p.yaw, 0.6, 0.5, 0, this.at, this.turn); G.set('pallet', this.at, this.turn); }
    const L = this.load, e = s.event, W = this.tow, P = this.at, Q = this.turn, H = this.up, hauled = (uid: string) => !!W && L?.uid === uid;
    for (const o of s.guns) {
      const T = this.haul.has(o.uid) ? this.haul.trailer : null, k = o.model as 'gun' | 'gun2', yaw = o.at ?? o.yaw;
      if (T) { T.world(0, TRAILER.deck, T.local(o.x, o.z)[1], P); Q.copy(T.q); } else if (hauled(o.uid)) { W!.at(0, 0, 0, P); Q.copy(W!.q); } else rest(w.snow, o.x, o.z, yaw, TOWED[k].track, TOWED[k].jack / 2, TOWED[k].jack / 2 - AHEAD[k], P, Q);
      G.set(k, P, Q); if (!hauled(o.uid)) G.set(`${k}_legs`, P, Q);
      G.set(`${k}_head`, H.set(0, PIVOT[k], 0).applyQuaternion(Q).add(P), Q.multiply(this.q2.setFromAxisAngle(UP, angDiff(o.yaw, yaw))));
    }
    for (const [x, z] of s.hydrants) G.put('hydrant', x, y(x, z), z, 0.6);
    for (const t of s.towers) this.mast(t, hauled(t.uid) ? W : null);
    const feature = (o: { kind: FeatureKind; d?: Dims; x: number; z: number; yaw: number }) => {
      const { kind: k, x, z, yaw } = o, F = spec(o), a = Math.sin(yaw), b = Math.cos(yaw);
      if (!isJump(k) && o.d) return;
      if (isJump(k)) { for (const [f, d] of [[-F.up, 0.3], [0, 0.7], [F.past, 0.3]]) for (const q of [-1, 1]) { const px = x + a * f + b * q * (F.wide / 2 + d), pz = z + b * f - a * q * (F.wide / 2 + d); G.put('pole', px, y(px, pz), pz, yaw + q); } return; }
      const l = (F.up + F.down) / 2, y0 = y(x - a * l, z - b * l), y1 = y(x + a * l, z + b * l); G.put(k as 'box', x, (y0 + y1) / 2, z, yaw, Math.atan2(y0 - y1, l * 2));
    };
    for (const f of this.g.trial?.flags ?? []) G.put(f.blue ? 'flag_b' : 'flag_a', f.x, y(f.x, f.z), f.z, f.yaw);
    for (const o of s.park?.items ?? []) if (o.uid !== L?.uid) feature(o);
    if (L && L.kind in FEATURE) feature(L as Load & { kind: FeatureKind });
    this.built.carry(L && L.kind in FEATURE ? (L as Load & { kind: FeatureKind }) : null, y);
    if (L?.kind === 'hydrant') G.put('hydrant', L.x, y(L.x, L.z), L.z, L.yaw);
    if (L?.kind === 'patient') { if (W) { G.set('toboggan', W.at(0, 0, 1.4, P), W.q); const n = H.set(0, 1, 0).applyQuaternion(W.q); W.at(0, 0.3, 0, P); this.life.figure('foot', P.x, P.y, P.z, L.yaw, 'lie', 0.31, -n.x / n.y, -n.z / n.y); } }
    if (e?.kind === 'rescue' && L?.kind !== 'patient') this.life.figure('foot', e.x, y(e.x, e.z), e.z, 0.7, 'lie', 0.31, (y(e.x + 0.8, e.z) - y(e.x - 0.8, e.z)) / 1.6, (y(e.x, e.z + 0.8) - y(e.x, e.z - 0.8)) / 1.6);
    if (L?.kind === 'car' && W) { G.set('car_b', W.at(0, 0, 0, P), W.q, STUCK); } else if (e?.kind === 'tow') {
      // nose up in the snowbank it slid into
      rest(w.snow, e.x, e.z, e.yaw ?? 1.9, 0.74, 1.3, 0, P, Q); P.y -= 0.12; G.set('car_b', P, Q.multiply(this.q2.setFromAxisAngle(X, 0.1)), STUCK);
    }
    // a bar where the hook is not on the machine itself: to a car, and out under a snowcat's tiller
    const puller = this.g.at >= 0 ? this.g.machines[this.g.at] : null;
    if (W && puller && !W.hooking && (W.kind === 'car' || puller.tiller)) { const g = puller.size, a = puller.tiller ? puller.body.at(0, 0.5 * g, -2.3 * g, H) : hookOf(puller, H), to = (W.kind === 'car' ? W.bar(this.tmp) : hookOf(puller, this.tmp)).sub(a), l = to.length(); G.set('towbar', a, Q.setFromUnitVectors(Z, to.normalize()), undefined, l); }
    G.done(); this.life.crowd.done();
    if (this.stale) {
      this.stale = false; this.posts.length = 0;
      const held = this.load?.uid;
      for (const o of s.guns) if (!this.haul.has(o.uid) && o.uid !== held) this.posts.push({ x: o.x, z: o.z, r: 0.55 });
      for (const [x, z] of s.hydrants) this.posts.push({ x, z, r: 0.22 });
      for (const t of s.towers) if (t.uid !== held) this.posts.push({ x: t.x, z: t.z, r: 0.75 });
      this.built.place(s.park?.items ?? [], held, (px, pz) => w.snow.height(px, pz)); this.slides = slidesOf((s.park?.items ?? []).filter((o) => o.uid !== held)); for (const o of this.slides) { o.rest(w.snow); this.posts.push(...o.posts()); }
      if (s.peak && w.base2) this.posts.push(...w.base2.posts);
      w.tex.setLights(this.resort.lights());
      w.base.towers = s.towers.filter((t) => (this.masts.get(t.uid) ?? 1) > 0.99).map((t) => { const a = this.aim(t); return { p: new THREE.Vector3(t.x + Math.sin(a) * 1.5, y(t.x, t.z) + 6.3, t.z + Math.cos(a) * 1.5), power: 220 }; });
    }
  }
  /** Lamps look at the middle of the nearest run. */
  private aim(t: Tower): number { let b = 1e9, a = 0; for (const r of RUNS) { const p = PATHS[r.id]; nearest(p, t.x, t.z, this.near); if (this.near.d < b) { b = this.near.d; const i = this.near.i; a = b < 2 ? Math.atan2(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) : Math.atan2(p.x[i] - t.x, p.z[i] - t.z); } } return a; }
  private readonly at = new THREE.Vector3(); private readonly up = new THREE.Vector3(); private readonly turn = new THREE.Quaternion(); private readonly q2 = new THREE.Quaternion(); private readonly q3 = new THREE.Quaternion();
  /** What is behind a machine or in someone's hands. */
  tow: Tow | null = null;
  /** How far each light tower's mast is up: 0 folded for the road, 1 standing. */
  private readonly masts = new Map<string, number>();
  private step = 0;
  private mast(t: Tower, W: Tow | null): void {
    const G = this.gear, P = this.at, Q = this.turn, H = this.up, want = W ? 0 : 1, was = this.masts.get(t.uid) ?? want, u = was + Math.sign(want - was) * Math.min(Math.abs(want - was), this.step / 2.6), aim = this.aim(t), yaw = t.at ?? aim;
    this.masts.set(t.uid, u);
    if (u !== was && (u === 1 || was === 1)) this.stale = true;
    if (W) { W.at(0, 0, 0, P); Q.copy(W.q); } else rest(this.g.world.snow, t.x, t.z, yaw, 1.2, 0.78, -0.12, P, Q, 0.5);
    G.set('tower', P, Q);
    // the legs slide in and the jack winds up before it rolls
    if (u > 0.5) { const l = 1 - clamp((u - 0.5) * 3, 0, 1); G.set('tower_legs', H.set(0, l * 0.22, 0).applyQuaternion(Q).add(P), Q); }
    G.set('tower_jack', H.set(0, W && !W.hooking ? 0.30 : 0, 0).applyQuaternion(Q).add(P), Q);
    // upright, whatever the slope, once it stands
    const fold = 1 - smooth(0, 0.45, u), out = smooth(0.35, 1, u), pin = H.set(0, MAST.y, MAST.z).applyQuaternion(Q).add(P), B = this.q3.setFromAxisAngle(UP, yaw).slerp(Q, fold).multiply(this.q2.setFromAxisAngle(X, (-Math.PI / 2) * fold)), up = this.tmp;
    const sec = (d: number) => up.set(0, d, 0).applyQuaternion(B).add(pin), a = 0.06 + out * 1.64, b = 0.12 + out * 3.34;
    G.set('tower_m0', pin, B); G.set('tower_m1', sec(a), B); G.set('tower_m2', sec(b), B);
    G.set('tower_head', sec(b + MAST.head), B.multiply(this.q2.setFromAxisAngle(UP, angDiff(aim, yaw) * smooth(0.6, 1, u))));
  }
  private blow(dt: number, eye: THREE.Vector3): void {
    const R = this.resort, w = this.g.world, P = this.tmp;
    this.hiss = 0;
    for (const o of R.s.guns) {
      if (!this.live || !(o.on || o.auto) || !R.hydrantFor(o.x, o.z)) continue;
      const rate = R.gunRate(o), d = Math.hypot(o.x - eye.x, o.z - eye.z), M = GUNS[o.model];
      if (rate <= 0 || d > 420) continue;
      this.hiss = Math.max(this.hiss, clamp(1 - d / 95, 0, 1) ** 2);
      let n = (d < 160 ? 95 : 45) * dt * (0.5 + rate / M.m3 / 2);
      const a = Math.sin(o.yaw), b = Math.cos(o.yaw), y = w.snow.height(o.x, o.z) + PIVOT[o.model] + 0.45;
      while (Math.random() < n) { n--; const v = M.reach * (0.55 + Math.random() * 0.35), s = (Math.random() - 0.5) * v * M.spread * 0.7; P.set(o.x + a * 0.7, y, o.z + b * 0.7); this.mist.emit(P, a * v + b * s + w.air.wind * 3, 4.4 + Math.random() * 2, b * v - a * s + w.air.wind * 1.4, 0.34, 0.15, 2.6); if (d < 90) this.mist.emit(P, a * v * 1.1 + b * s * 0.7, 3.6 + Math.random() * 1.6, b * v * 1.1 - a * s * 0.7, 0.16, 0.42, 0.55); }
    }
    this.mist.update(dt);
  }

  // ------------------------------------------------------------------ the chairlift
  private riding(dt: number): void {
    const p = this.g.who, r = this.ride!, base = r.up ? this.g.world.base2 : this.g.world.base, taken = r.up ? this.life.taken2 : this.life.taken;
    if (!base) { this.off(); return; }
    if (!p) { this.off(); return; }
    r.t += dt;
    if (r.chair < 0) { // wait for the next one
      for (let i = 0; i < base.chairCount; i++) { const c = base.chair(i, this.c); if (c.side === 1 && c.d > LOAD - 0.6 && c.d < LOAD + 1.2 && !this.life.people.some((o) => o.chair === i && o.up === !!r.up)) { r.chair = i; r.t = 0; taken.add(i); this.g.hud.toast('Hold on. Hold Triangle to skip the ride', 4); break; } }
      return;
    }
    const c = base.chair(r.chair, this.c);
    if (c.side !== 1 || c.d > base.line.len - OFF) return this.top();
    const k = Math.min(1, r.t / 0.6), s = p.sim, w = this.g.world, x = c.p.x + Math.cos(c.yaw) * 0.29 * base.wide - Math.sin(c.yaw) * SIT, z = c.p.z - Math.sin(c.yaw) * 0.29 * base.wide - Math.cos(c.yaw) * SIT, y = c.p.y - HANG - 0.45, g = w.snow.height(x, z);
    s.p.set(x, g + (y - g) * k, z); p.seat(c.yaw, k);
  }
  /** Step off at the top. */
  top(): void {
    const p = this.g.who, up = this.ride?.up; this.off();
    if (p) { if (up) p.sim.place(-651, -681, -1.2); else p.sim.place(p.walker ? -9 : 2, p.walker ? -276 : -288, -1.4); p.settle(); }
    this.g.moved();
  }
  off(): void { if (this.ride && this.ride.chair >= 0) (this.ride.up ? this.life.taken2 : this.life.taken).delete(this.ride.chair); this.ride = null; this.g.who?.settle(); }

  // ------------------------------------------------------------------ moving things about
  private item(L: Load): { x: number; z: number; yaw?: number } | null { return L.kind === 'gun' ? this.resort.s.guns.find((o) => o.uid === L.uid) ?? null : L.kind === 'tower' ? this.resort.s.towers.find((o) => o.uid === L.uid) ?? null : L; }
  take(kind: 'gun' | 'tower' | 'hydrant' | FeatureKind, uid = '', D?: Design): void { const p = this.g.focusOn, o = kind in FEATURE ? this.resort.s.park?.items.find((x) => x.uid === uid) ?? p : kind === 'gun' ? this.resort.s.guns.find((x) => x.uid === uid) : kind === 'tower' ? this.resort.s.towers.find((x) => x.uid === uid) : p; if (!o) return; this.load = { kind, uid, x: o.x, z: o.z, yaw: (o as Gun).at ?? (o as Gun).yaw ?? (kind === 'tower' ? this.aim(o as Tower) : 0) }; const own = D ?? (uid && kind in FEATURE ? (o as Design) : null); if (own?.d) { this.load.d = own.d; this.load.name = own.name; } this.actWait = 0; this.stale = true; if (kind === 'gun' || kind === 'tower') this.rig2(kind === 'gun' ? ((o as Gun).model as Towed) : 'tower'); }
  private rig2(kind: Towed): void { const L = this.load!; this.tow = new Tow(kind, this.g.world.snow, L.x, L.z, L.yaw); }
  get food(): Pallet[] { return this.resort.s.food?.pallets ?? []; }
  /** Pallets go up and down with the forks, and the kitchen takes them in at the delivery door. */
  private forks(): void {
    const g = this.g, W = this.pallets, m = g.at >= 0 ? g.machines[g.at] : null, f = W.held ? this.lifter : m instanceof Forklift ? m : null;
    if (!f || !g.machines.includes(f)) { if (W.held) { W.held = ''; this.lifter = null; } return; }
    const was = W.held, did = W.update(f, this.food, (x, z) => g.world.snow.height(x, z)); this.lifter = W.held ? f : null;
    if (did === 'up') g.hud.toast('Lifted. Drive it to the delivery door behind the lodge', 3);
    if (did === 'down') { g.sound?.thump(0.3); if (this.resort.food.take(was)) { g.sound?.chime(4); g.food(); } else if (Math.hypot(f.body.p.x - DOCK.x, f.body.p.z - DOCK.z) < 9) g.hud.toast('A little closer to the delivery door', 2); }
  }
  /** Let go of a pallet, so nothing is left hanging when the forklift is moved by other means. */
  dropPallet(): void { if (this.lifter) this.pallets.drop(this.lifter); this.lifter = null; }
  private readonly nudge = { x: 0, z: 0 };
  /** Things round what is being towed, looked up once a frame. */
  gather(m?: Machine): void {
    const W = this.tow!, g = this.g, p = W.cart.p;
    W.posts.length = W.walls.length = 0;
    for (const o of g.ob.near(p.x, p.z, 6)) W.posts.push({ ...o });
    g.ob.boxes(p.x, p.z, W.walls);
    for (const o of g.machines) if (o !== m && !this.haul.has(o.id) && o.body.p.distanceToSquared(p) < 180) W.walls.push(...o.solids().map((b) => ({ ...b })));
    if (this.haul.trailer.p.distanceToSquared(p) < 180) W.walls.push(...this.haul.trailer.solids().map((b) => ({ ...b })));
  }
  /** Close enough to roll a thing to a machine's hook by hand. */
  private nearHook(m: Machine, kind: Towed, x: number, z: number, yaw: number): boolean { const h = hookOf(m, this.tmp), e = TOWED[kind].eye + AHEAD[kind] * -1; return Math.hypot(x + Math.sin(yaw) * e - h.x, z + Math.cos(yaw) * e - h.z) < HOOK || Math.hypot(x - h.x, z - h.z) < HOOK; }
  private carry(dt: number): void {
    const L = this.load, g = this.g, H = this.gear.halos, R = this.resort, floor = (x: number, z: number) => g.world.snow.height(x, z);
    for (const h of H) h.hide();
    const fork = g.at >= 0 && g.machines[g.at] instanceof Forklift;
    if (this.pallets.held && fork) H[1].show(DOCK.x, DOCK.z, 1.5, 1.5, 0, floor); else if (fork && this.food.length) { const p = this.food[0]; H[0].show(p.x, p.z, 1.25, 1.25, 0, floor); }
    const c = this.haul.target(); if (c && !L) H[c.ready ? 1 : 0].show(c.x, c.z, 0.62, 0.62, 0, floor);
    const own = g.at >= 0 ? g.machines[g.at] : null; if (own?.blower && own.blower.spin > 0.2) { const B = own.blower, w = 0.7 + B.far / 40; if (B.flow < 15) B.aim(g.world.snow, own.body); H[0].show(B.spot.x, B.spot.z, 2.2 * w, 2.2 * w, 0, floor); }
    for (const c of R.board.s.on) { const q = c.kind === 'tower' || c.kind === 'pile' ? R.board.place(c) : null; if (q && (!L || L.kind === 'tower') && Math.hypot(q.x - g.focus.x, q.z - g.focus.z) < 160) { H[1].show(q.x, q.z, q.r, q.r, 0, floor); break; } }
    if (!L) { this.outline(floor); return; }
    this.built.ghost.hide();
    const it = this.item(L);
    if (!it) { this.load = null; this.tow = null; return; }
    const m = g.at >= 0 ? g.machines[g.at] : null, p = g.who;
    if (g.at === -1) { this.drop2(); return; }
    if (m) {
      if (this.tow) { if (this.tow.hook(m, dt)) { g.sound?.thump(0.4); if (L.kind !== 'patient') g.news(L.kind === 'tower' ? 'Hitched. The mast folds down for the road' : 'Hitched', false); } this.tow.place(L); } else {
      const back = m.kind === 'sled' ? 2.5 : m.kind === 'quad' || m.kind === 'forklift' ? 2 : m.tiller ? 5.4 * m.size : 4.4 * m.size, h = m.body.heading, tx = m.body.p.x - Math.sin(h) * back, tz = m.body.p.z - Math.cos(h) * back, a = Math.atan2(m.body.p.x - Math.sin(h) * 1.5 - L.x, m.body.p.z - Math.cos(h) * 1.5 - L.z), far = Math.hypot(tx - L.x, tz - L.z);
      const k = far > 12 ? 1 : Math.min(1, dt * 7);
      L.x += (tx - L.x) * k; L.z += (tz - L.z) * k; L.yaw += angDiff(a, L.yaw) * Math.min(1, dt * 5); }
    } else if (p && this.tow && L.kind === 'patient') { this.tow.trail(p.sim.p.x, p.sim.p.y, p.sim.p.z, p.sim.facing, dt); this.tow.place(L);
    } else if (p && this.tow) {
      const W = this.tow, d = this.nudge; W.push(p.sim.p.x, p.sim.p.z, p.sim.facing, dt); this.gather(); if (W.clear(d)) { p.sim.p.x += d.x; p.sim.p.z += d.z; W.push(p.sim.p.x, p.sim.p.z, p.sim.facing, 0.1); } W.place(L);
    } else if (p) {
      const y = p.walker ? p.sim.facing : p.sim.facing, d = L.kind === 'hydrant' ? 1.3 : L.kind in FEATURE ? spec(L as Load & { kind: FeatureKind }).past + 1.4 : 1.9, tx = p.sim.p.x + Math.sin(y) * d, tz = p.sim.p.z + Math.cos(y) * d, k = Math.min(1, dt * 10);
      L.x += (tx - L.x) * k; L.z += (tz - L.z) * k; L.yaw += angDiff(y, L.yaw) * k;
    }
    it.x = L.x; it.z = L.z; if (L.kind === 'gun' || L.kind === 'tower') (it as Gun | Tower).at = L.yaw; if (L.kind === 'gun') it.yaw = L.yaw + Math.PI; // the barrel points away from the tongue
    this.stale ||= (this.gearT += dt) > 0.4; if (this.stale) this.gearT = 0;
    if (L.kind === 'gun') { const o = it as Gun, e = R.reach(o), y = R.hydrantFor(o.x, o.z), all = R.s.hydrants.map((q) => [Math.hypot(q[0] - o.x, q[1] - o.z), q] as const).sort((a, b) => a[0] - b[0])[0]; H[0].show(e.x, e.z, e.L, e.W, o.yaw, floor); const q = y ?? all?.[1]; if (q) H[1].show(q[0], q[1], HYDRANT.reach, HYDRANT.reach, 0, floor); }
    if (L.kind === 'hydrant') H[1].show(L.x, L.z, HYDRANT.reach, HYDRANT.reach, 0, floor);
    if (L.kind in FEATURE) { const o = L as Load & { kind: FeatureKind }, F = spec(o), q = placeFor(R.s.park!, o, L.x, L.z, L.uid, R.free()), a = Math.sin(q.yaw), b = Math.cos(q.yaw), m = (F.past - F.up) / 2; if (isJump(o.kind)) this.built.ghost.show(o, !!q.why, floor); L.yaw += angDiff(q.yaw, L.yaw) * Math.min(1, dt * 6); H[q.why ? 0 : 1].show(L.x + a * m, L.z + b * m, (F.up + F.past) / 2 + 0.6, F.wide / 2 + 0.9, q.yaw, floor); }
    if (L.kind === 'tower') H[0].show(L.x, L.z, TOWER.reach, TOWER.reach, 0, floor);
    const e = R.s.event;
    if (L.kind === 'patient' && Math.hypot(L.x - DOOR[0], L.z - DOOR[1]) < 24) { this.load = null; this.tow = null; R.helped(); }
    else if (L.kind === 'car' && (Math.hypot(L.x - 96, L.z - 252) < 42)) { this.load = null; this.tow = null; R.helped(); }
    else if ((L.kind === 'patient' && e?.kind !== 'rescue') || (L.kind === 'car' && e?.kind !== 'tow')) { this.load = null; this.tow = null; }
  }
  /** Where to stand to put a design down: nowhere new if it fits right here, or else the first open place on the main park run. */
  room(D: Design, x: number, z: number, yaw: number): { x: number; z: number; yaw: number } | null {
    const R = this.resort, p = R.s.park!, d = spec(D).past + 1.4, free = R.free(), ok = (a: number, b: number) => placeFor(p, D, a, b, '', free);
    if (!ok(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d).why) return null;
    for (const r of [...free].sort((a, b) => Number(b.id === p.run) - Number(a.id === p.run))) { const P = PATHS[r.id]; for (let s = 20, i = 0; s < P.len - 20; s += 4) { while (i < P.n - 1 && P.s[i] < s) i++; const q = ok(P.x[i], P.z[i]); if (!q.why && q.run === r.id) return { x: P.x[i] - Math.sin(q.yaw) * d, z: P.z[i] - Math.cos(q.yaw) * d, yaw: q.yaw }; } }
    return null;
  }
  /** From the snowcat, the nearest pile that is not finished shows the shape it should get. */
  private near0: Feature | null = null; private nearT = 0;
  private outline(floor: (x: number, z: number) => number): void {
    const m = this.g.at >= 0 ? this.g.machines[this.g.at] : null, G = this.built.ghost, I = this.resort.s.park?.items;
    if (!m?.tiller || !I?.length || this.g.photo) { G.hide(); this.near0 = null; this.nearT = 0; return; }
    if (--this.nearT > 0) return; this.nearT = 12; this.near0 = null; let best = 34;
    for (const o of I) if (isJump(o.kind)) { const d = Math.hypot(o.x - m.body.p.x, o.z - m.body.p.z) - spec(o).up; if (d < best && shapeOf(this.g.world.snow, o) < 0.95) { best = d; this.near0 = o; } }
    if (this.near0) G.show(this.near0, false, floor); else G.hide();
  }
  /** Boxes and rails that can be ridden. */
  slides: Slide[] = [];
  drop2(): void {
    const L = this.load; if (!L) return;
    this.load = null; this.tow = null; this.stale = true; this.actWait = 0;
    const R = this.resort, e = R.s.event;
    if (L.kind === 'patient' || L.kind === 'car') { if (e) { e.x = L.x; e.z = L.z; if (L.kind === 'car') e.yaw = L.yaw; } return; }
    if (L.kind in FEATURE) { const o = L as Load & { kind: FeatureKind }, k = o.kind, no = L.uid ? R.moveFeature(L.uid, L.x, L.z) : R.addFeature({ kind: k, d: o.d, name: o.name }, L.x, L.z); if (no) { this.g.news(no); if (this.g.at !== -1) this.load = L; } else this.g.news(isJump(k) ? 'Marked out. Park the snowcat beside it and press Triangle to shape it' : `${capital(called(spec(o).name))} is in`); return; }
    if (L.kind === 'hydrant') { const no = R.addHydrant(L.x, L.z); this.g.news(no || 'The hydrant is in. Guns within 45 metres can use it'); return; }
    if (L.kind === 'gun') this.g.news(R.hydrantFor(L.x, L.z) ? 'The gun is connected to water' : 'No water here. Guns need a hydrant within 45 metres', false);
  }

  // ------------------------------------------------------------------ Triangle
  private look(): Act | null {
    const g = this.g, R = this.resort, s = R.s, p = g.who, m = g.at >= 0 ? g.machines[g.at] : null, at = g.at === -1 ? null : g.focusOn;
    if (!at) return null;
    const x = at.x, z = at.z, e = s.event, by = (a: number, b: number, r: number) => Math.hypot(a - x, b - z) < r;
    if (this.hall.on) { const w = p ? this.hall.near(p) : ''; return w === 'door' ? { text: 'Go outside', run: () => g.goOut() } : w === 'counter' ? { text: this.resort.food.chef ? 'Food court: menu, prices and orders' : 'Food court: find a chef', run: () => g.pause('Lodge') } : null; }
    if (this.ride) return this.ride.chair < 0 ? { text: 'Step out of the line', run: () => this.off() } : { text: 'Hold to skip the ride', hold: true, run: () => { g.clock.add((((this.ride?.up ? g.world.base2! : g.world.base).line.len - this.c.d) / (this.ride?.up ? SUMMIT_LIFT.speed : LIFTMODEL[s.lift.model].speed)) * 12 / 3600); g.jumpTo(() => this.top()); } };
    if (this.load) {
      const up = this.load.kind === 'gun' ? this.haul.gunAct(this.item(this.load) as Gun) : null;
      if (up) return up;
      const L = this.load, what = L.kind === 'gun' ? 'the snow gun' : L.kind === 'tower' ? 'the light tower' : L.kind === 'hydrant' ? `a hydrant here, ${money(HYDRANT.buy)}` : L.kind in FEATURE ? `${called(spec(L as Load & { kind: FeatureKind }).name)} here${L.uid ? '' : `, ${money(spec(L as Load & { kind: FeatureKind }).buy)}`}` : L.kind === 'car' ? 'Unhook the car' : `${m ? 'Unhook' : 'Let go of'} the rescue sled`;
      return { text: L.kind === 'car' || L.kind === 'patient' ? what : L.kind === 'hydrant' || L.kind in FEATURE ? `Put ${what}` : m ? `Unhook ${what}` : `Put down ${what}`, run: () => this.drop2() };
    }
    if (e?.kind === 'rescue' && by(e.x, e.z, m ? 9 : 5) && (p?.ski || m?.kind === 'sled')) return { text: 'Load the hurt skier', run: () => { this.load = { kind: 'patient', uid: '', x: e.x, z: e.z, yaw: 0.7 }; this.rig2('toboggan'); g.news('Gently now. Bring them to the lodge', true); } };
    if (e?.kind === 'tow' && by(e.x, e.z, 11) && m?.kind === 'truck' && this.haul.s.on !== m.id) return this.nearHook(m, 'car', e.x, e.z, e.yaw ?? 1.9) ? { text: 'Hook up the car', run: () => { this.load = { kind: 'car', uid: '', x: e.x, z: e.z, yaw: e.yaw ?? 1.9 }; this.rig2('car'); g.news('Pull it to the parking lot', true); } } : { text: 'Back up closer to the car', run: () => {} };
    const F0 = s.park?.items.filter((o) => by(o.x, o.z, spec(o).up + (m ? 7 : 1.5))).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (F0 && ((m?.tiller && Math.abs(m.speed) < 0.6) || p?.walker)) {
      const name = called(spec(F0).name), v = shapeOf(g.world.snow, F0);
      if (isJump(F0.kind) ? m && v < 0.975 : v < 0.93) return { text: `${isJump(F0.kind) ? 'Shape' : 'Reset'} ${name}, ${Math.round(v * 100)}% done`, run: () => { const no = R.reshape(F0.uid, isJump(F0.kind) && v < 0.7 ? 0.5 : 1); g.clock.add(isJump(F0.kind) ? 0.12 : 0.05); if (m) R.use(m.id, 0.12, 0.8); this.stale = true; this.actWait = 0; if (no) g.news(no); else g.hud.toast(`${spec(F0).name}: ${Math.round(shapeOf(g.world.snow, F0) * 100)}% in shape`, 2.4); } };
      if (p?.walker && by(F0.x, F0.z, spec(F0).up * 0.6 + 1.5)) return { text: `Move ${name}`, run: () => this.take(F0.kind, F0.uid) };
    }
    const gun = s.guns.find((o) => !this.haul.has(o.uid) && by(o.x, o.z, m ? 8.5 : 3.4)), tower = s.towers.find((o) => by(o.x, o.z, m ? 8 : 3.2));
    if (m) {
      const r = this.rig(m.id)!, still = Math.abs(m.speed) < 0.6;
      if (still && R.atGarage(x, z) && !(gun && r.fuel > 0.9)) {
        const c = R.refuelCost(m.id);
        if (r.broken) return { text: `Repair it, ${money(R.fixCost(r))}`, run: () => { g.news(R.repair(m.id) || 'Good as new', true); this.actWait = 0; } };
        if (r.fuel < 0.6 && !s.off.fuel) return { text: `Fill the tank, ${money(c)}`, run: () => { R.refuel(m.id); g.news(`Tank full. ${money(c)}`); this.actWait = 0; } };
        if (r.rent && r.rent.until <= R.day) return { text: 'Return this rental', run: () => { const no = R.giveBack(m.id); if (no) g.news(no); } };
        if (r.cond < 0.55) return { text: `Service it, ${money(R.fixCost(r))}`, run: () => { g.news(R.repair(m.id) || 'Good as new', true); this.actWait = 0; } };
      }
      const haul = this.haul.act();
      if (haul) return haul;
      if (still && this.haul.s.on !== m.id) {
        const near = (k: Towed, o: Gun | Tower) => this.nearHook(m, k, o.x, o.z, o.at ?? (k === 'tower' ? this.aim(o) : (o as Gun).yaw));
        if (gun && near(gun.model as Towed, gun)) return { text: 'Hook up the snow gun', run: () => this.take('gun', gun.uid) };
        if (tower && near('tower', tower)) return { text: 'Hook up the light tower', run: () => this.take('tower', tower.uid) };
        if ((gun || tower) && !m.hand) return { text: `Back up closer to the ${gun ? 'snow gun' : 'light tower'}`, run: () => {} };
      }
      // the button hints already name L3 for this, so Triangle does it too without a sign across the picture
      return still && m.hand ? { text: '', run: () => g.hopOff() } : null;
    }
    if (!p) return null;
    const ride = p.walker ? g.reachable(x, z) : -1;
    if (ride >= 0) return { text: `${g.machines[ride].kind === 'sled' ? 'Get on' : 'Get in'} the ${g.machines[ride].name.toLowerCase()}`, run: () => g.go(ride) };
    if (p.walker && by(PORCH[0], PORCH[1], 3.2)) return { text: 'Go into the lodge', run: () => g.goIn() };
    const haul = p.walker ? this.haul.act() : null;
    if (haul) return haul;
    if (gun && p.walker) return { text: `Snow gun: ${this.gunState(gun)}`, run: () => g.gunMenu(gun) };
    if (tower && p.walker) return { text: 'Move the light tower', run: () => this.take('tower', tower.uid) };
    const [lx, lz] = LIFT.bottom, [ux, uz] = PEAK.lift.bottom;
    if (s.peak && g.world.base2 && by(ux, uz, 14)) return R.high ? { text: 'The summit lift is on wind hold', run: () => {} } : { text: `Ride the lift to ${PEAK.name}`, run: () => { const L = g.world.base2!.line; this.ride = { chair: -1, t: 0, up: true }; p.sim.place(...beside(L, LOAD, GAUGE), L.heading); this.g.folk.still(p); } };
    if (by(lx, lz, 13) && s.lift.iced && !(R.now.rain > 0.1)) return { text: 'Knock the ice off the lift (30 minutes)', run: () => { g.skip(0.5); R.deice(); } };
    if (by(lx, lz, 13) && s.lift.fault && s.phase === 'season') return { text: 'Find out why the lift stopped', run: () => g.liftMenu() };
    if (by(lx - 4, lz + 2, 11)) return s.lift.hold ? { text: R.holdText, run: () => {} } : { text: 'Ride the lift', run: () => { this.ride = { chair: -1, t: 0 }; const L = g.world.base.line; p.sim.place(...beside(L, LOAD, GAUGE), L.heading); this.g.folk.still(p); } };
    if (by(COMPUTER[0], COMPUTER[1], 7) && p.walker) return { text: 'Use the garage computer', run: () => g.pause('Garage') };
    if (by(TICKETS[0], TICKETS[1], 5.5)) return { text: s.phase === 'before' ? 'Open the hill for the winter' : 'Ticket window: runs and prices', run: () => g.pause('Runs') };
    return null;
  }
  gunState(o: Gun): string { const R = this.resort; return this.haul.has(o.uid) ? 'on the trailer' : !R.hydrantFor(o.x, o.z) ? 'no water here' : !(o.on || o.auto) ? 'off' : R.gunRate(o) > 0 ? `making ${Math.round(R.gunRate(o))} m³ an hour` : 'waiting for the cold'; }
  /** The clue for what stopped the lift. */
  get fault(): (typeof FAULTS)[number] | null { const f = this.resort.s.lift.fault; return f ? FAULTS[f.id] : null; }
  person(): Person | null { return this.g.who; }
}
