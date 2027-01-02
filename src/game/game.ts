import { FEATURE, shapeOf, type Design } from '../resort/park';
import * as THREE from 'three/webgpu';
import { door, gap, REACH } from './hop';
import { Btn, Input } from '../input/input';
import { Loading } from '../ui/logo';
import { Pipeline } from '../render/pipeline';
import { Guard } from '../render/guard';
import { QUALITY, type Preset, type Quality } from '../render/quality';
import type { Wall } from '../world/solids';
import { LIFT, LOT, lotGap, PARKING, PATHS, RUNS, nearest, type Near } from '../world/layout';
import { RunScorer, packSnow, unpackSnow } from '../world/snow';
import { BlackBox, faultText } from './blackbox';
import { Clock } from './clock';
import { Hill } from './hill';
import { FlyCam } from './flycam';
import { MachineCam } from './machinecam';
import { Obstacles } from './obstacles';
import { openSpot } from './unstuck';
import { ShapeView } from '../render/shapeview';
import { Perf } from './perf';
import { snowKind } from '../sim/tools';
import { SLOTS, VERSION, decode, store, type SaveData, type SlotId, type SlotInfo } from './save';
import { saveSettings, type Settings } from './settings';
import { World } from './world';
import { Film, titleSet, titleView } from './titlescene';
import { DebugBar } from '../ui/debug';
import { Hud } from '../ui/hud';
import { HillMap, type Pin } from '../ui/map';
import { about, type Contract } from '../resort/contracts';
import { Menus, button } from '../ui/menu';
import { Wheel, type WheelItem } from '../ui/wheel';
import { dialog, newGameScreen, pressScreen, sheet, titleScreen, type Tab } from '../ui/screens';
import { gunScreen, liftScreen, reportScreen, seasonScreen } from '../ui/resortpages';
import { money, type Difficulty, type Switch } from '../resort/data';
import type { DayReport, Gun, Season } from '../resort/resort';
import { GROOM_DONE, JobList, LOT_DONE, type Facts } from './jobs';
import { Forklift, Snowcat, lotCleared, type Machine } from '../sim/machines';
import { LampRig, glow } from '../vehicles/lamprig';
import { Shell } from '../vehicles/shell';
import type { MachineView } from '../vehicles/view';
import { Spray } from '../render/spray';
import { FOCUS, Photo } from './photo';
import { Living } from '../render/living';
import { SnowRoll } from '../render/roll';
import { Sound, type MachineSound, type RiderSound } from '../audio/sound';
import { Folk, PEOPLE, PERSON_NAME, type Person } from './folk';
import { RiderCam, VIEW_NAME } from './ridercam';
import type { PersonId, SkiEvent } from '../sim/skier';
import { Tips } from './tips';
import { beat, best, minutes, nextLane, type Round } from './rounds';
import { DRIFTED, HURT, MEDALS, Trial, bests, challengeOf, clockText, keepBest, medalFor, type ChallengeId } from './challenges';
import { challengesScreen, purse, resultScreen, trialMenu } from '../ui/modes';
import { PICKS } from '../resort/weather';
import { HALL, PORCH } from '../world/hallplan';
import { DOCK } from '../resort/food';
const NO_WALLS: Wall[] = [];

/** Places kept open, for when nowhere nearby is. */
const KEPT: [number, number][] = [[33, 200], [-34, 196], [24, 214.5], [33.7, 214], [60, 245], [95, 251], [...['green', 'blue', 'black'].map((r) => PATHS[r]).map((p) => [p.x[10], p.z[10]])][0] as [number, number]];
export const RELOAD = 'corduroy.reload';

/** Where Lantern opens out, past the ropes of the ski line. */
const FOOT = { x: -72, z: 181 };
/** Metres outside the parking lot, or 0 and less inside it. */
export class Game {
  readonly world = new World();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.12, 60000);
  readonly clock = new Clock();
  readonly perf = new Perf();
  readonly ob = new Obstacles(this.world);
  readonly fly = new FlyCam(this.ob);
  readonly mcam = new MachineCam(this.ob);
  readonly scores = new RunScorer(this.world.snow);
  readonly jobs = new JobList();
  readonly hill: Hill;
  readonly hud = new Hud();
  readonly wheel = new Wheel();
  readonly menus: Menus;
  readonly q: Quality;
  map!: HillMap;
  machines: Machine[] = [];
  views: MachineView[] = [];
  private readonly shells = new Map<MachineView, Shell>();
  /** What is being controlled: 0 and up is a machine, -1 the fly camera, -2 to -4 a person (on foot, skis, snowboard). */
  at = -1;
  readonly folk = new Folk(this.world);
  readonly rcam = new RiderCam(this.ob);
  playing = false;
  slot: SlotId = '1';
  name = 'Tideline';
  playSeconds = 0;
  sound: Sound | null = null;
  private readonly noise: MachineSound = { kind: 'cat', rpm: 0, strain: 0, speed: 0, tiller: 0, blade: 0, slip: 0, hydraulic: 0, inside: 0, reverse: false, fan: 0, flow: 0 };
  private readonly rush: RiderSound = { speed: 0, soft: 0, ice: 0, groomed: 0, rough: 0, cut: 0, skid: 0, air: 0, brake: 0, board: false, foot: false };
  /** A run in progress from its top, for a time at the bottom. */
  private lap = { run: '', t: 0, top: 0 };
  private readonly headlamp = new THREE.Group();
  private torch = false;
  /** The keyboard's W and S also mean tuck and brake, so in the air they only flip when pressed anew. */
  private flipLock = false;
  private rig!: LampRig;
  private spray!: Spray;
  private rolls: SnowRoll[] = [];
  private scoreWait = 0;
  private gearWait = 0;
  private scored: { id: string; percent: number; grade: string } = { id: '', percent: 0, grade: '-' };
  private readonly tmp = new THREE.Vector3();
  private readonly boxes: Wall[] = [];
  private asked = false;
  /** What to go back to from the fly camera. */
  private before = 0;
  private pipe!: Pipeline;
  private readonly bar: DebugBar;
  private last = 0;
  private sinceSave = 0;
  private lost = false;
  private preset: Preset | null = null;
  private envWait = 0;
  private swap: { t: number; to: number; then?: () => void } | null = null;
  private titleT = 0;
  /** Size and sharpness the picture was last made for. */
  private readonly shape = new THREE.Vector3();
  readonly focus = new THREE.Vector3();
  private readonly near: Near = { d: 0, s: 0, side: 0, i: 0 };
  private busy = false;
  private readonly box = new BlackBox();
  private readonly crash = BlackBox.landed();
  private stumbles = 0;

  constructor(readonly renderer: THREE.WebGPURenderer, readonly input: Input, readonly settings: Settings, ui: HTMLElement) {
    this.q = QUALITY[settings.preset ?? 'medium'];
    this.menus = new Menus(input);
    this.hill = new Hill(this);
    this.bar = new DebugBar((renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2');
    ui.append(this.hud.el, this.wheel.el, this.menus.root, this.bar.el);
    this.hud.el.style.display = 'none';
    this.hud.onHelp = () => this.pause('Help');
    input.onDevice = (d) => document.documentElement.classList.toggle('pad', d === 'pad');
    input.onLost = () => this.padLost();
    input.onFound = () => { if (this.lost) { this.lost = false; this.menus.pop(); } };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.perf.retry(); if (document.hidden && this.playing) { void this.autosave(); if (!this.menus.open) this.pause(); } });
    // the canvas itself is watched, because toolbars sliding away on a tablet can change it without a window resize
    new ResizeObserver(() => this.resize()).observe(renderer.domElement);
    addEventListener('resize', () => this.resize());
    new Guard(renderer, () => this.world.scene, () => void this.reload(false));
    this.apply();
  }

  /** say: how much of the loading is done, 0 to 1, and what is going on. */
  async build(say: (part: number, s?: string) => void): Promise<void> {
    say(0.06, 'Loading the mountain');
    await this.world.build(this.renderer, this.camera, this.q);
    say(0.34, 'Rolling out the machines');
    this.map = new HillMap(this.world, this.hill.resort);
    await this.addMachines();
    say(0.46, 'Opening the lodge');
    await this.hill.build(this.q.preset === 'low' ? 40 : this.q.preset === 'medium' ? 80 : 140);
    this.pipe = new Pipeline(this.renderer, this.world.scene, this.camera, this.q);
    this.resize();
    if (this.perf.pin < 0) return;
    say(0.54, 'Warming up');
    // draw a few very different views now, so the first look around in play does not stutter
    for (const [p, l] of [[[56, 6, 196], [28, 2, 236]], [[-6, 14, 150], [-20, 60, -80]], [[190, 120, 430], [-30, 80, -90]]] as [number[], number[]][]) {
      this.camera.position.fromArray(p);
      this.camera.lookAt(l[0], l[1], l[2]);
      this.draw(0.016);
      await this.gpu();
    }
    await this.showAll((k) => say(0.6 + 0.37 * k));
  }
  /**
   * Draw everything in the scene once, a few things at a time, also what is hidden now: every gun, guest, hat, trailer and lamp.
   * Their shaders are then ready before play, so nothing makes the picture hitch the first time it turns up.
   */
  private warming = false;
  async showAll(say: (part: number) => void = () => {}): Promise<void> {
    this.warming = this.world.sky.warming = true;
    type Any = THREE.Object3D & { isMesh?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; count: number; geometry?: THREE.InstancedBufferGeometry };
    const was: [Any, boolean, boolean, number, number][] = [], drawn: Any[] = [];
    this.world.scene.traverse((q) => {
      const o = q as Any, g = o.geometry;
      was.push([o, o.visible, o.frustumCulled, o.isInstancedMesh ? o.count : -1, g?.isInstancedBufferGeometry ? g.instanceCount : -1]);
      if (o.isMesh || o.isLine || o.isSprite) drawn.push(o);
    });
    for (const [o] of was) o.visible = true;
    // layers, not visibility, take out what is done: hiding a mesh would hide its children too
    const layers = drawn.map((o) => o.layers.mask); for (const o of drawn) o.layers.mask = 0;
    const mask = new Map(drawn.map((o, i) => [o, layers[i]])), todo = [...drawn];
    while (todo.length) {
      const now = todo.splice(0, 24);
      for (const o of now) { o.layers.mask = mask.get(o)!; o.frustumCulled = false; if (o.isInstancedMesh && !o.count) o.count = 1; if (o.geometry?.isInstancedBufferGeometry && !o.geometry.instanceCount) o.geometry.instanceCount = 1; }
      this.world.shadows?.all();
      this.draw(0);
      await this.gpu();
      for (const o of now) o.layers.mask = 0;
      say(1 - todo.length / Math.max(1, drawn.length));
      await new Promise((r) => setTimeout(r)); // let the loading screen move
    }
    drawn.forEach((o, i) => { o.layers.mask = layers[i]; });
    for (const [o, v, f, n, k] of was) { o.visible = v; o.frustumCulled = f; if (n >= 0) o.count = n; if (k >= 0) o.geometry!.instanceCount = k; }
    // and the merged copies that stand in for parked machines
    for (const v of this.views) { let c = this.shells.get(v); if (!c) this.shells.set(v, (c = new Shell(v))); c.show(true, false); v.root.traverse((o) => { o.frustumCulled = false; }); }
    this.world.shadows?.all(); this.draw(0); await this.gpu();
    for (const v of this.views) { this.shells.get(v)!.show(false); v.root.traverse((o) => { o.frustumCulled = true; }); }
    for (const [o, , f] of was) o.frustumCulled = f;
    this.world.shadows?.all();
    await this.warmHall();
    this.warming = this.world.sky.warming = false;
  }
  /** The room in the lodge once, with somebody at every table. */
  private async warmHall(): Promise<void> {
    const H = this.hill.hall, p = this.folk.all[0], c = this.camera, at = c.position.clone(), q = c.quaternion.clone(), s = p.sim.save();
    H.enter(p); this.indoors(); p.rider.root.visible = true; c.position.set(HALL.x + 1, HALL.floor + 2, HALL.z - 4.2); c.lookAt(HALL.x, HALL.floor + 1, HALL.z + 2); H.full();
    this.draw(0.016); await this.gpu(); this.draw(0.016); await this.gpu();
    H.leave(p); this.indoors(); p.sim.load(s as any); p.settle(); c.position.copy(at); c.quaternion.copy(q);
  }

  private async addMachines(): Promise<void> {
    const w = this.world, snow = w.snow;
    void snow;
    await this.hill.match();
    await this.hill.ready('sled');
    this.rig = new LampRig(this.q);
    w.scene.add(this.rig.group);
    this.spray = new Spray(w.sky);
    this.plume = new Spray(w.sky, this.q.preset === 'low' ? 170 : 720, 0.5, 7, 0.35, 16); w.scene.add(this.plume.mesh);
    this.smoke = new Spray(w.sky, this.q.preset === 'low' ? 90 : 220, 0.5, -0.32, 1.15, 14); w.scene.add(this.smoke.mesh);
    this.living = new Living(w.sky, w.forest, w.snow, this.q.preset === 'low'); w.scene.add(...this.living.meshes);
    this.living.onFall = (x, y, z) => { const c = this.camera.position, d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d < 45) this.sound?.flump(1 - d / 45); };
    this.rolls = [0, 1].map(() => new SnowRoll(w.sky, w.detail));
    w.scene.add(...this.rolls.map((r) => r.mesh), this.spray.mesh);
    this.parkAll();
    await this.folk.load();
    w.scene.add(this.headlamp);
    this.rig.attach(this.views[0]);
    this.sync(0.016);
  }
  private parkAll(): void {
    for (const m of this.machines) {
      const at = PARKING[m.id], s = at ?? this.hill.spot();
      m.place(s[0], s[1], Math.PI); m.settle();
      if (m instanceof Snowcat) { m.drum = false; m.spin = 0; }
      m.blade.load = 0; m.blade.yaw = 0; m.blade.goal = m.blade.set = m.blade.spec.up;
      if (m.tiller) { m.tiller.on = false; m.tiller.drop = 0; m.tiller.tidy = m.tiller.streak = 0; }
      m.lights = false; m.hand = true; m.view = 0; m.fuel = 0.82;
      Object.assign(m.controls, { throttle: 0, brake: 0, steer: 0, lift: 0, angle: 0 });
    }
  }
  /** What is in use, or null for the fly camera. */
  get driving(): Machine['id'] | PersonId | null { return this.me?.id ?? this.who?.id ?? null; }
  /** The person being controlled, if any. */
  get who(): Person | null { return this.at < -1 ? (this.folk.all[-2 - this.at] ?? null) : null; }
  /** The player as seen on the hill: also while the camera flies about. Nobody while driving. */
  get here(): Person | null { const k = this.at === -1 ? this.before : this.at; return k < -1 ? (this.folk.all[-2 - k] ?? null) : null; }
  private get me(): Machine | null { return this.at < 0 ? null : this.machines[this.at]; }

  // ------------------------------------------------------------------ picture
  private dpr(): number { return Math.min(devicePixelRatio || 1, this.q.maxPixelRatio); }
  /** What the camera and the world gather round. */
  get focusOn(): THREE.Vector3 { return this.me?.body.p ?? this.who?.sim.p ?? this.camera.position; }
  /** How fast the clock runs now. */
  get rate(): number { return this.clock.running(this.moving, this.settings.slowClock); }
  resize(): void {
    // measured from the canvas as it is shown, so the picture is never stretched
    const r = this.renderer, c = r.domElement, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight, k = this.dpr() * this.perf.scale;
    if (w === this.shape.x && h === this.shape.y && k === this.shape.z) return;
    this.shape.set(w, h, k);
    r.setPixelRatio(k);
    r.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  async gpu(): Promise<void> {
    const b = this.renderer.backend as any;
    if (b.device) await b.device.queue.onSubmittedWorkDone();
    else {
      // a fence tells us when the work is really finished, without disturbing three's own state
      const g = b.gl as WebGL2RenderingContext, f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      g.flush();
      while (g.clientWaitSync(f, 0, 0) === g.TIMEOUT_EXPIRED) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
      g.deleteSync(f);
    }
  }
  /** Average time of one frame, waiting for the graphics chip each time. */
  async bench(frames = 24): Promise<number> {
    this.stage();
    this.titleCam(0);
    for (let i = 0; i < 4; i++) { this.draw(0.016); await this.gpu(); }
    const t = performance.now();
    let n = 0;
    while (n < frames && performance.now() - t < 4000) { this.titleCam(0.1); this.draw(0.016); await this.gpu(); n++; }
    return (performance.now() - t) / n;
  }

  private draw(dt: number): void {
    const w = this.world;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.envWait -= dt;
    if (this.envWait <= 0 || Math.abs(w.hour - this.lens.hour(this.clock.hour)) > 0.2 || w.day !== this.clock.day) { this.envWait = 0.25; w.setTime(this.lens.hour(this.clock.hour), this.clock.day); }
    const H = this.hill.hall;
    if (H?.on) { this.renderer.toneMappingExposure = H.light() * this.settings.bright; w.idle(dt); H.frame(dt, this.camera, this.folk.all[0].sim.p); H.shine(this.renderer); this.pipe.render(); return; }
    w.calmFlash = this.settings.reduceMotion; w.sky.year = this.hill.resort.s.year;
    this.renderer.toneMappingExposure = w.sky.exposure * (1 - w.gloom * Math.min(1, Math.max(0, (w.sky.elevation + 2) / 8))) * (1 + w.flash) * this.settings.bright;
    w.update(this.renderer, this.camera, this.focus, dt);
    if (this.living && !this.warming) { const A = w.air, n = this.me; this.living.update(dt, this.camera, { wind: A.wind * 14, snow: A.snow, rain: A.rain, temp: this.temp, day: w.sky.elevation > -2 }, n ? { x: n.body.p.x, z: n.body.p.z, speed: n.speed } : null); }
    this.pipe.render();
  }
  /** Into the lodge through its front door, and out again. */
  goIn(): void { const p = this.who; if (!p?.walker || this.swap) return; this.sound?.thump(0.12); this.swap = { t: 0, to: this.at, then: () => { this.hill.hall.enter(p); this.indoors(); } }; }
  goOut(): void { const p = this.who; if (!p?.walker || this.swap) return; this.sound?.thump(0.12); this.swap = { t: 0, to: this.at, then: () => { this.hill.hall.leave(p, PORCH); this.indoors(); } }; }
  /** Point everything at the room or at the mountain. */
  private indoors(): void { const H = this.hill.hall; this.ob.hall = H.on ? H.posts : null; this.pipe.scene = H.on ? H.scene : this.world.scene; if (this.sound) this.sound.indoors = H.on; this.rcam.reset(); this.hints(); }
  /** Out of the lodge at once, before anything else moves the player. */
  private outside(): void { const H = this.hill.hall; if (!H?.on) return; H.leave(this.folk.all[0], PORCH); this.indoors(); }
  /** A delivery has reached the kitchen. */
  food(): void { if (this.settings.rumble) this.input.rumble(0.3, 0.5, 160); this.tick(); }

  private film: Film | null = null;
  /** Come up from black. */
  private cutTo(): void { (this.pipe.fade as any).value = 1; }
  private titleCam(dt: number): void {
    this.titleT += dt;
    if (this.film) { if (this.film.view(this.camera, this.clock, dt)) this.cutTo(); }
    else titleView(this.world, this.camera, this.titleT);
    this.focus.copy(this.camera.position);
    if (this.views.length) this.sync(0);
  }

  // ------------------------------------------------------------------ flow
  async start(ready: () => void = () => {}): Promise<void> {
    this.last = performance.now();
    const again = sessionStorage.getItem(RELOAD);
    sessionStorage.removeItem(RELOAD);
    this.stage();
    const film = (again === null || again === 'press') && this.settings.intro && !this.settings.reduceMotion && !matchMedia('(prefers-reduced-motion: reduce)').matches && this.perf.pin >= 0;
    if (film) this.film = new Film(this.world);
    requestAnimationFrame(this.frame);
    requestAnimationFrame(() => requestAnimationFrame(ready));
    if (film) { this.menus.root.append(this.film!.el); this.input.takeAny(); const skipped = await this.film!.over(() => this.input.takeAny()); this.film = null; this.cutTo(); this.stage(); if (skipped) { this.wakeSound(); await this.title(); return; } }
    if (again === 'game') { await this.loadSlot('auto'); if (this.playing) return; }
    if (again !== 'title') {
      const p = pressScreen();
      this.menus.root.append(p);
      this.input.takeAny();
      await new Promise<void>((ok) => { const look = () => (this.input.takeAny() ? ok() : void setTimeout(look, 16)); look(); });
      p.remove();
      this.wakeSound();
    }
    await this.title();
  }
  protected wakeSound(): void {
    if (!this.sound) {
      try { this.sound = new Sound(new AudioContext({ latencyHint: 'interactive' })); this.sound.volumes(this.settings); this.world.onThunder = (far) => { if (this.playing) this.sound?.thunder(far); }; } catch (e) { console.warn('No sound:', e); return; }
      this.menus.onMove = () => this.sound!.move();
      this.menus.onPick = () => this.sound!.pick();
      // a controller press does not always count as permission for sound, but a tap or key does
      for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, () => this.sound!.start());
    }
    this.sound.start();
  }

  async title(): Promise<void> {
    this.playing = false; this.trial = null;
    this.hud.el.style.display = 'none';
    this.stage();
    let saves: SlotInfo[] = [];
    try { saves = await store.list(); } catch (e) { console.warn(e); }
    this.menus.clear();
    this.menus.push({ ...titleScreen(this, saves), shown: () => this.settle() });
    if (this.crash && !this.told) {
      this.told = true;
      const auto = saves.find((s) => s.id === 'auto'), again = BlackBox.past().filter((c) => Date.now() - c.at < 36e5).length > 1 && this.settings.preset !== 'low';
      this.menus.push(dialog('The game closed by itself last time', `${auto ? 'Your progress was saved just before.' : 'Sorry about that.'} What happened is written down at the bottom of Settings.${again ? ' It has happened more than once today, so a lighter graphics level may help.' : ''}`, [
        ...(auto ? [button('Carry on where I was', () => void this.loadSlot('auto'), { first: true })] : []),
        ...(again ? [button(`Use ${this.settings.preset === 'high' ? 'Medium' : 'Low'} graphics`, () => { this.preset = this.settings.preset === 'high' ? 'medium' : 'low'; this.settle(); })] : []),
        button('Go to the title', () => this.menus.pop())], () => this.menus.pop()));
    }
  }

  private told = false;

  /** Dress the mountain for the title: a fresh corduroy strip with the cat at work on it. */
  private stage(): void {
    const w = this.world;
    this.outside(); this.hill.dropPallet();
    this.hill.stage();
    w.snow.reset(); w.clearMarks();
    this.clock.day = 14; this.clock.hour = 8.75;
    this.parkAll();
    this.at = 0;
    if (this.machines.length) { titleSet(w, this.machines[0]); this.rig.attach(this.views[0]); }
    void this.hill.match().then(() => { if (!this.playing) for (const m of this.machines.slice(1)) m.place(...(PARKING[m.id] ?? [24, 214.5, Math.PI])); });
    this.timeJumped();
  }

  newGame(saves: SlotInfo[]): void {
    const free = SLOTS.find((s) => !saves.some((x) => x.id === s));
    const ask = (id: SlotId) => this.menus.push(newGameScreen(this, (o) => void this.found(id, o.level, o.off, o.lesson && !o.free, undefined, o.free, o.cut)));
    if (free) return ask(free);
    this.menus.push(dialog('All five slots are full', 'Pick one to replace. It is only overwritten when you save.', [...SLOTS.map((s) => button(`Slot ${s}`, () => { this.menus.pop(); ask(s); })), button('Cancel', () => this.menus.pop())], () => this.menus.pop()));
  }
  /** Start a new hill on December 1. */
  async found(id: SlotId, level: Difficulty, off: Partial<Record<Switch, boolean>>, lesson = true, seed = Math.floor(Math.random() * 1e9), free = false, cut = false): Promise<void> {
    await this.during('Laying out your mountain', async (step) => {
    this.trial = null;
    this.slot = id;
    this.name = free ? `Free Play ${id}` : `Tideline ${id}`;
    this.playSeconds = 0;
    this.outside(); this.hill.dropPallet();
    this.hill.begin(seed, level, off, free);
    if (cut) { const T = this.hill.trails; for (const r of RUNS) for (const i of T.standing(r.id)) T.cut(i); this.world.trees.recut(); }
    this.world.snow.reset();
    this.world.clearMarks();
    this.clock.day = 0; this.clock.hour = 6.6; this.clock.speed = 12;
    await step(0.45);
    await this.hill.match();
    await step(0.85);
    this.freshStart();
    this.jobs.load();
    if (!lesson) this.jobs.skip();
    this.enter();
    });
  }
  private readonly wait = new Loading();
  /** The logo is shown while a world is being laid out. It goes as soon as the work is finished: nothing here waits for show. */
  private async during(say: string, work: (step: (part: number) => Promise<void>) => Promise<void>): Promise<void> {
    // the browser needs a moment to paint between two long pieces of work
    const paint = () => new Promise<void>((r) => { let n = 0; const ok = () => { if (!n++) r(); }; requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 60); });
    this.wait.show(document.body); this.wait.set(0.08, say);
    try { await paint(); await work((part) => { this.wait.set(part); return paint(); }); this.wait.set(1); } finally { this.wait.hide(); }
  }
  // ------------------------------------------------------------------ challenges
  /** The challenge being played, or null in an ordinary game. */
  trial: Trial | null = null;
  private ended = 0;
  /** Lay out a challenge on a mountain of its own. Nothing of it is ever saved except the best time. */
  async challenge(id: ChallengeId): Promise<void> {
    const def = challengeOf(id)!, w = this.world, R = this.hill.resort, day = 14;
    await this.during(def.name, async (step) => {
    this.playing = false; this.trial = null; this.ended = 0;
    this.outside(); this.hill.dropPallet();
    this.hill.begin(7, 'normal', { breakdowns: true, fuel: true, windHold: true, wild: true, climate: true }, true, day * 24 + def.hour);
    R.holdSky(def.sky); if (R.weather.hold) R.weather.hold = { ...PICKS[def.sky]!, t: def.temp }; R.weather.at(R.day, R.hour, R.now);
    w.snow.reset(); w.clearMarks();
    this.clock.day = day; this.clock.hour = def.hour; this.clock.speed = 12;
    const T = new Trial(def, w.snow), a = T.from;
    if (def.use === 'blower') R.s.rigs.push({ uid: 'loader', model: 'blower', cond: 1, fuel: 1, x: a.x, z: a.z, gift: true });
    if (id === 'drift') { this.drift = { id: 'drift', kind: 'drift', from: 0, until: 1e9, pay: 0, bonus: 0, ...DRIFTED }; R.board.blow(this.drift); this.drift.was = R.board.drifted(this.drift); }
    if (id === 'rescue') R.s.event = { kind: 'rescue', run: 'green', x: HURT.x, z: HURT.z, until: R.s.t + 9, prize: 0, state: 'on' };
    await step(0.5);
    await this.hill.match();
    await step(0.85);
    this.freshStart();
    this.jobs.load(); this.jobs.skip();
    if (def.use === 'ski') { const k = PEOPLE.indexOf('ski'), p = this.folk.all[k]; p.sim.place(a.x, a.z, a.yaw); p.settle(); this.at = -2 - k; } else {
      const k = this.machines.findIndex((m) => m.kind === def.use), m = this.machines[k];
      m.place(a.x, a.z, a.yaw); m.settle(); this.at = k;
      if (id === 'bay') { const t = this.hill.haul.trailer; t.behind(m); t.hitch(m); }
    }
    T.onGate = (ok) => { this.hud.flash(ok); if (ok) this.sound?.chime(1); else { this.sound?.thump(0.5); this.hud.toast('Missed the gate: 3 seconds added', 1.8); } };
    w.snow.markAll();
    this.trial = T; this.pushed = false;
    this.enter();
    });
  }
  /** Back to the title, with the list of challenges open. */
  async toChallenges(): Promise<void> { await this.title(); this.menus.push(challengesScreen(this)); }
  private drift: Contract | null = null;
  private judgeTrial(dt: number): void {
    const T = this.trial!, p = this.focusOn, R = this.hill.resort, t = this.hill.haul.trailer;
    if (!T.done) T.update(dt, { x: p.x, z: p.z, speed: this.me?.speed ?? this.who?.sim.speed ?? 0, trailer: T.def.id === 'bay' ? { x: t.p.x, z: t.p.z, yaw: t.yaw } : null, drift: T.def.id === 'drift' && this.drift ? R.board.driftClear(this.drift) : 0, hurt: !!R.s.event });
    const hope = T.hope;
    this.hud.setTrial({ name: T.def.name, time: clockText(T.t), part: T.part, medal: hope?.medal ?? '', aim: hope ? `${hope.medal[0].toUpperCase()}${hope.medal.slice(1)} under ${clockText(hope.under)}` : 'Keep going, a finish still counts' });
    this.hud.setTask(T.running ? (T.def.id === 'rescue' && this.hill.load ? 'Bring them down to the lodge, smoothly' : T.def.task) : `${T.def.task}. The clock starts when you ${T.def.use === 'ski' ? 'push off' : 'move'}`);
    if (!T.done) return;
    // a moment to see it, then the result
    if (!this.ended) { const m = medalFor(T.def, T.t); this.sound?.chime(m ? 5 - MEDALS.indexOf(m) : 1); if (this.settings.rumble) this.input.rumble(0.3, 0.6, 220); this.hud.flash(true); }
    if ((this.ended += dt) < 1.1) return;
    const was = keepBest(T.def.id, T.t);
    this.menus.push(resultScreen(this, T, was, bests()[T.def.id]!));
  }

  private freshStart(): void { this.round = null; this.tips.reset(); this.went = 0; this.fly.set([56, 7, 196, -0.4, -0.06]); this.at = this.machines.length ? 0 : -1; this.parkAll(); this.scored.id = ''; this.folk.home(); this.lap.run = ''; this.torch = false; this.photo = false; this.hud.clear(); }

  private enter(): void {
    this.menus.clear();
    this.playing = true;
    this.sinceSave = 0;
    this.hud.el.style.display = '';
    this.input.flush();
    this.timeJumped();
    this.mcam.reset();
    this.rcam.reset();
    this.wakeSound();
    this.select();
    this.sync(0.016);
    this.hints();
    if (this.sound && !this.sound.running && !this.asked) { this.asked = true; setTimeout(() => { if (!this.sound!.running) this.hud.toast('Tap the screen once to turn on sound', 6); }, 900); }
  }
  /** Lamps and sound follow the machine in use. */
  private select(): void {
    const v = this.views[this.at];
    if (v) this.rig.attach(v);
    if (v) this.machines[this.at].lights = this.world.sky.elevation < 1;
    for (const [k, o] of this.views.entries()) if ('manned' in o) (o as { manned: boolean }).manned = k === this.at;
    if (this.who) { this.rig.wear(this.headlamp); this.torch = this.world.sky.elevation < 1; }
  }
  protected hints(): void {
    this.hud.fixed = !!this.trial;
    const m = this.me, p = this.who;
    if (p?.walker && this.hill.hall.on) return this.hud.hints([[['lstick'], 'Walk'], [['r2'], 'Run'], [['rstick'], 'Look'], [['r3'], 'View'], [['triangle'], 'Use'], [['l1', 'r1'], 'Machines'], [['circle'], 'Hold for more, help']]);
    if (p?.walker) return this.hud.hints([[['lstick'], 'Walk'], [['r2'], 'Run'], [['rstick'], 'Look'], [['r3'], 'View'], [['triangle'], 'Get in, use things'], [['l3'], 'Put on skis'], [['l1', 'r1'], 'Machines'], [['circle'], 'Hold for more, help']]);
    if (p) return this.hud.hints([[['lstick'], 'Turn'], [['r2'], 'Push off, tuck'], [['l2'], 'Brake'], [['cross'], 'Hold, then let go to jump'], [['square'], 'Grab in the air'], [['circle'], 'Quick stop, hold for more'], [['r3'], 'View'], [['l3'], p.id === 'ski' ? 'Snowboard' : 'Take off snowboard'], [['l1', 'r1'], 'Machines']]);
    if (m) return this.hud.hints([[['r2'], 'Go'], [['l2'], 'Brake, reverse'], ...(m.tiller ? [[['cross'], 'Tiller'], [['square'], 'Blade'], [['dpadv'], 'Raise, lower']] : m.kind === 'mulcher' ? [[['cross'], 'Cutting drum']] : m.blower ? [[['cross'], 'Blower'], [['square'], 'Lift, lower'], [['dpadh'], 'Aim the chute'], [['dpadv'], 'Throw farther, closer']] : m.kind === 'forklift' ? [[['dpadv'], 'Forks up, down'], [['cross'], 'Lift or set down']] : m.kind === 'truck' || m.kind === 'quad' ? [[['cross'], 'Plow'], [['dpadv'], 'Raise, lower']] : []) as any, [['r3'], 'View'], [['l3'], m.kind === 'sled' || m.kind === 'quad' ? 'Get off' : 'Get out'], [['l1', 'r1'], 'Swap machine'], [['circle'], 'Hold for more, help']]);
    if (this.photo) return this.hud.hints([[['lstick'], 'Move'], [['rstick'], 'Look'], [['r2', 'l2'], 'Rise and sink'], [['dpadv'], 'Focus'], [['dpadh'], 'Time of day'], [['square'], 'Logo'], [['cross'], 'Take the picture'], [['r1'], 'Done']]);
    this.hud.hints([[['lstick'], 'Move'], [['rstick'], 'Look'], [['r2', 'l2'], 'Rise and sink'], [['r1'], 'Back to where you were']]);
  }

  pause(tab?: Tab): void {
    if (!this.playing || this.menus.open) return;
    this.wheel.hide();
    if (this.trial) { this.menus.push(trialMenu(this, this.trial)); return; }
    this.menus.push(sheet(this, undefined, tab ?? 'Overview'));
  }
  resume(): void { this.settle(); this.menus.clear(); }
  async quit(): Promise<void> {
    if (!(await this.save(this.slot))) return;
    await this.title();
  }

  private padLost(): void {
    if (this.input.device !== 'pad') return;
    this.lost = true;
    this.menus.push(dialog('Controller disconnected', 'Turn it back on and press any button. You can also carry on with the keyboard.', [button('Carry on', () => { this.lost = false; this.menus.pop(); })], () => { this.lost = false; this.menus.pop(); }));
  }

  // ------------------------------------------------------------------ settings
  changed(): void { saveSettings(this.settings); this.apply(); }
  protected apply(): void {
    document.documentElement.style.setProperty('--s', String(this.settings.textScale));
    const s = this.settings, T = this.input.tune;
    this.sound?.volumes(s);
    Object.assign(T, { dead: s.dead, quick: s.quick, hold: s.hold, swap: s.swapSticks, buzz: s.buzz });
    if (this.pipe) this.pipe.glow = s.glow;
    this.perf.cap = s.limit;
    this.hud.miles = s.miles; this.hud.amount = s.hints; this.hints();
    document.documentElement.classList.toggle('contrast', s.contrast);
    document.documentElement.classList.toggle('calm', s.reduceMotion);
  }
  wantPreset(p: Preset): void { this.preset = p; }
  /** Switching graphics level rebuilds everything, so save, reload and carry on where we were. */
  private settle(): void {
    if (!this.preset || this.preset === this.settings.preset) return;
    this.settings.preset = this.preset;
    saveSettings(this.settings);
    void this.reload();
  }
  retest(): void { this.settings.preset = null; saveSettings(this.settings); void this.reload(); }
  /** picture: also take a new thumbnail, which needs working graphics. */
  private async reload(picture = true): Promise<void> {
    if (this.playing && !this.trial) { if (!(await this.save('auto', !picture, picture)) && picture) return; sessionStorage.setItem(RELOAD, 'game'); } else sessionStorage.setItem(RELOAD, 'title');
    location.reload();
  }

  // ------------------------------------------------------------------ saves
  snapshot(): SaveData {
    const groomed: Record<string, { percent: number; grade: string }> = {};
    for (const r of RUNS) { const s = this.scores.score(r.id); groomed[r.id] = { percent: Math.round(s.percent * 10) / 10, grade: s.grade }; }
    const marks = this.world.log.pack(), more = this.hill.save();
    return {
      head: {
        format: 'corduroy', version: VERSION, name: this.name, slot: this.slot, saved: Date.now(), playSeconds: Math.round(this.playSeconds), day: this.clock.day, hour: this.clock.hour, speed: this.clock.speed,
        cash: Math.round(this.hill.resort.cash), stars: Math.round(this.hill.resort.s.stars * 10) / 10, resort: more.head, camera: this.fly.get(), current: this.driving ?? ('fly' as const), machines: this.machines.map((m) => m.save()), cleared: 0, groomed, jobs: this.jobs.save(), riders: this.folk.save(),
      },
      blocks: { ...packSnow(this.world.snow), ...more.blocks, marks: new Uint8Array(marks.buffer, marks.byteOffset, marks.byteLength) },
    };
  }
  async restore(s: SaveData): Promise<void> {
    this.trial = null;
    const hd = s.head, w = this.world;
    this.outside(); this.hill.dropPallet();
    this.hill.restore(s);
    await this.hill.match();
    if (s.blocks.depth) unpackSnow(w.snow, s.blocks); else w.snow.reset();
    w.clearMarks();
    if (s.blocks.marks) w.log.unpack(new Int16Array(s.blocks.marks.slice().buffer));
    w.stamps.invalidate();
    const t = this.hill.resort.s.t;
    this.clock.day = Math.floor(t / 24); this.clock.hour = t % 24; this.clock.speed = hd.speed;
    if (hd.resort && Math.abs(hd.day * 24 + hd.hour - t) < 0.2) { this.clock.day = hd.day; this.clock.hour = hd.hour; }
    this.name = hd.name; this.slot = hd.slot; this.playSeconds = hd.playSeconds;
    this.freshStart();
    this.jobs.load(hd.jobs);
    this.fly.set(hd.camera);
    for (const m of hd.machines) this.machines.find((x) => x.id === m.id)?.load(m);
    this.folk.restore(hd.riders);
    const who = PEOPLE.indexOf(hd.current as PersonId);
    this.at = who >= 0 ? -2 - who : this.machines.findIndex((m) => m.id === hd.current);
  }
  private thumb(): string {
    this.draw(0.001);
    const c = document.createElement('canvas');
    c.width = 384; c.height = 192;
    const v = this.renderer.domElement, k = Math.max(384 / v.width, 192 / v.height);
    c.getContext('2d')!.drawImage(v, (384 - v.width * k) / 2, (192 - v.height * k) / 2, v.width * k, v.height * k);
    return c.toDataURL('image/jpeg', 0.72);
  }
  async save(id: SlotId, quiet = false, picture = true): Promise<boolean> {
    if (this.busy || this.trial) return false;
    this.busy = true;
    try {
      await store.put(id, this.snapshot(), picture ? this.thumb() : '');
      this.sinceSave = 0;
      if (!quiet) this.hud.toast(id === 'auto' ? 'Autosaved' : `Saved in slot ${id}`);
      return true;
    } catch (e) {
      console.error(e);
      this.fail('Could not save', `${(e as Error).message} Your progress is still running. Try again, or export the game from the load screen.`);
      return false;
    } finally { this.busy = false; }
  }
  private async autosave(): Promise<void> { if (!this.busy && !this.trial) await this.save('auto', true); }
  async loadSlot(id: SlotId): Promise<void> {
    try {
      const s = await store.get(id);
      if (!s) throw new Error('That slot is empty.');
      await this.during(`Opening ${s.head.name}`, async (step) => { await step(0.3); await this.restore(s); this.enter(); });
    } catch (e) { console.error(e); this.fail('Could not load', (e as Error).message); }
  }
  async exportFile(id: SlotId): Promise<void> {
    const b = await store.file(id);
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([b as BlobPart], { type: 'application/octet-stream' }));
    a.download = `corduroy-${id === 'auto' ? 'autosave' : `slot-${id}`}.corduroy`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  async importFile(b: Uint8Array): Promise<SlotId> {
    const s = await decode(b), used = await store.list();
    const id = SLOTS.find((x) => !used.some((u) => u.id === x));
    if (!id) throw new Error('All five slots are full. Delete one first.');
    s.head.slot = id;
    await store.put(id, s, '');
    return id;
  }
  private fail(title: string, text: string): void {
    this.menus.push(dialog(title, text, [button('OK', () => this.menus.pop(), { first: true })], () => this.menus.pop()));
  }

  // ------------------------------------------------------------------ time
  timeJumped(): void { this.hill.until(this.clock.day * 24 + this.clock.hour, true); if (this.hill.live) this.hill.clearAir(); this.world.setTime(this.clock.hour, this.clock.day); this.world.tex.updateShadow(this.world.sky.lightDir.value, 1e9); this.showClock(); }
  private showClock(): void { if (this.hill.live) { const R = this.hill.resort; this.hud.setMoney(purse(this), [R.s.phase === 'season' && (R.onHill || R.today.guests) ? `${R.onHill} guest${R.onHill === 1 ? '' : 's'}` : '', this.owed()].filter(Boolean).join(', ')); }
    const rate = this.clock.running(this.moving, this.settings.slowClock);
    this.hud.setClock(this.clock.time, this.clock.date, this.temp, rate === 12 ? '' : rate === 1 ? ', real time' : `, ${rate}x`);
  }
  /** The rental that has to go back first, from the day before. */
  private owed(): string {
    const R = this.hill.resort; let who = '', left = 2;
    for (const m of [...R.s.rigs, ...R.s.guns, ...R.s.towers]) if (m.rent && m.rent.until - R.day < left) { left = m.rent.until - R.day; who = R.nameOf(m.uid); }
    return !who ? '' : `${who} ${left < 0 ? 'is late back' : left ? 'due back tomorrow' : 'due back today'}`;
  }
  private get moving(): boolean { return this.at >= 0 ? Math.abs(this.machines[this.at].speed) > 0.3 : (this.who?.sim.speed ?? 0) > 0.3; }
  get temp(): number { return (this.hill.sky ?? this.hill.resort.now).temp; }

  // ------------------------------------------------------------------ the business
  /** A line of news. Big ones stop a skip and make a sound. */
  news(text: string, big = false): void { this.hud.news(text, big); if (big) { this.alarm = true; if (!this.skipping) this.sound?.notice(); } }
  private alarm = false; private skipping = false;
  /** Let time pass at once. Stops early when something needs you. Returns whether it did. */
  skip(hours: number, stop = true): boolean {
    const end = this.clock.day * 24 + this.clock.hour + hours, R = this.hill.resort;
    this.skipping = true; this.alarm = false;
    let t = end - hours;
    while (t < end - 1e-6 && (R.s.phase === 'season' || R.s.phase === 'before')) { t = Math.min(end, t + 0.5); R.until(t); if (stop && this.alarm) break; }
    this.skipping = false;
    this.clock.day = Math.floor(t / 24); this.clock.hour = t - this.clock.day * 24;
    this.timeJumped();
    return this.alarm && t < end - 0.01;
  }
  /** Hours until the clock next shows this time. */
  hoursTo(hour: number): number { const d = hour - this.clock.hour; return d > 0.01 ? d : d + 24; }
  /** Screens that wait for a calm moment. */
  private readonly soon: (() => void)[] = [];
  onReport(r: DayReport): void { if (!this.hill.live) return; if (this.skipping) this.soon.push(() => this.menus.push(reportScreen(this, r))); else this.hud.news(`The day is done: ${r.guests} guests. The report is in the tablet`, true); }
  onSeason(s: Season): void { this.soon.push(() => { s.photo ??= this.thumb(); this.menus.clear(); this.menus.push(seasonScreen(this, s)); }); }
  onLost(): void { this.soon.push(() => { this.menus.clear(); this.menus.push(dialog('The bank has taken the hill', `Three loan payments were missed. You ran it for ${this.hill.resort.s.history.length + 1} winter${this.hill.resort.s.history.length ? 's' : ''} and welcomed ${this.hill.resort.s.total} guests.`, [button('Back to the title', () => void this.title(), { first: true })])); }); }
  gunMenu(o: Gun): void { this.wheel.hide(); this.menus.push(gunScreen(this, o)); }
  liftMenu(): void { this.wheel.hide(); this.menus.push(liftScreen(this)); }
  /** Something put the player somewhere new. */
  moved(): void { this.mcam.reset(); this.rcam.reset(); this.select(); this.hints(); }
  /** Fade out, do it, fade back. */
  jumpTo(then: () => void): void { if (!this.swap) this.swap = { t: 0, to: this.at, then: () => { then(); this.timeJumped(); } }; }
  /** A tree has come down. */
  thud(x: number, y: number, z: number, tall: number): void {
    const d = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
    this.sound?.thump(Math.min(1.2, (tall / 12) * Math.max(0, 1 - d / 120)));
    for (let i = 0; i < 16; i++) this.spray.emit(this.tmp.set(x + (Math.random() - 0.5) * 3, y + 0.2, z + (Math.random() - 0.5) * 3), (Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.35, 0.22, 1.3);
  }

  /** Carry a new design, on foot, starting where there is room for it on a run. */
  setOut(D: Design): void {
    const put = () => { const p = this.folk.all[0], q = this.hill.room(D, p.sim.p.x, p.sim.p.z, p.sim.facing); if (q) { p.sim.place(q.x, q.z, q.yaw); p.settle(); this.moved(); } this.hill.take(D.kind, '', D); };
    if (this.at === -2 && !this.hill.hall.on) return this.jumpTo(put);
    this.go(-2); const s = this.swap; if (!s) return; const first = s.then; s.then = () => { first?.(); this.outside(); put(); this.timeJumped(); };
  }

  // ------------------------------------------------------------------ summer
  private summer: { t: number } | null = null;
  /** Fifteen seconds of melting, sun and turning years, then December 1 again. */
  passSummer(): void {
    this.menus.clear();
    this.world.snow.reset(0); this.world.clearMarks();
    this.hill.sky = { ...this.hill.resort.now, temp: 14, wind: 3, cloud: 0.25, fog: 0, snow: 0, rain: 0, sky: 'clear' }; this.hill.clearAir(); this.hill.life.clear();
    this.world.flakes.mesh.visible = false;
    this.summer = { t: 0 }; this.hud.clear(); this.hud.el.classList.add('quiet');
    this.hud.toast('Summer passes', 6);
  }
  private async autumn(): Promise<void> {
    const R = this.hill.resort;
    this.summer = null; this.hud.clear(); this.hud.el.classList.remove('quiet');
    R.nextWinter();
    this.world.snow.reset(0.45); this.world.clearMarks();
    this.world.flakes.mesh.visible = true;
    this.clock.day = 0; this.clock.hour = 6.6;
    this.hill.sky = null;
    await this.hill.match();
    this.parkAll(); this.hill.haul.home();
    this.at = 0; this.folk.home();
    this.enter();
    this.news(`Winter ${R.s.year + 1}. ${R.winter.hint}`, true);
    void this.autosave();
  }
  private warm(dt: number): void {
    const S = this.summer!, c = this.camera;
    S.t += dt;
    const u = Math.min(1, S.t / 14), a = -0.5 + u * 0.9, day = 150 + u * 214;
    // four long days go by while the camera drifts round the hill
    const hour = 5.5 + ((u * 4) % 1) * 15.5;
    this.world.setTime(hour, Math.min(300, day));
    c.position.set(Math.sin(a) * 430 + 30, 150 + 40 * u, Math.cos(a) * 430 - 20);
    c.up.set(0, 1, 0); c.lookAt(-10, 40, -60); c.fov = 46;
    this.focus.set(0, 0, 0);
    if (S.t > 14 && !this.swap) { S.t = -1e9; void this.autumn(); }
  }

  // ------------------------------------------------------------------ photographs
  readonly lens = new Photo();
  get photo(): boolean { return this.lens.on; }
  set photo(on: boolean) { if (on === this.lens.on) return; if (on) this.lens.start(); else { this.lens.stop(); this.relight(); } }
  private relight(): void { this.pipe.focus(FOCUS[this.lens.focus]); this.world.setTime(this.lens.hour(this.clock.hour), this.clock.day); this.envWait = 0; }
  /** Buttons that only photo mode has. */
  private aim(i: Input): void {
    const L = this.lens, up = (i.pressed(Btn.Up) ? 1 : 0) - (i.pressed(Btn.Down) ? 1 : 0), on = (i.pressed(Btn.Right) ? 1 : 0) - (i.pressed(Btn.Left) ? 1 : 0);
    if (up) L.turn(up); if (on) L.later(on * 0.5);
    if (up || on) { this.relight(); this.hud.toast(L.say(this.clock.hour), 2.5); this.sound?.move(); }
    if (i.pressed(Btn.Square)) { L.logo = !L.logo; this.hud.toast(L.logo ? 'Logo on the picture' : 'No logo on the picture', 2.5); this.sound?.move(); }
    if (i.pressed(Btn.Cross)) this.shoot();
  }
  private shoot(): void {
    this.sound?.shutter();
    this.draw(0.001);
    const v = this.renderer.domElement, a = document.createElement('a');
    a.href = this.lens.print(v); a.download = `corduroy-winter-${this.hill.resort.s.year + 1}-${this.clock.date.replace(' ', '-').toLowerCase()}.jpg`; a.click();
    this.hill.resort.s.photo = this.thumb();
    this.flash = 1;
    this.hud.toast('Saved to your downloads, and kept for this winter', 3);
  }
  private flash = 0;

  pins(): Pin[] {
    const c = this.camera, out: Pin[] = this.machines.map((m, i) => ({ x: m.body.p.x, z: m.body.p.z, heading: m.body.heading, label: m.name.replace(/^Old (.)/, (_, c) => c.toUpperCase()), me: i === this.at }));
    const e = this.hill.resort.s.event;
    const T = this.hill.haul.trailer; if (!this.hill.haul.s.on) out.push({ x: T.p.x, z: T.p.z, heading: T.yaw, label: 'Trailer', me: false });
    if (e && (e.kind === 'rescue' || e.kind === 'tow')) out.push({ x: e.x, z: e.z, heading: Math.PI, label: e.kind === 'rescue' ? 'Hurt skier' : 'Stuck car', me: false });
    for (const c of this.hill.resort.board.s.on) { const q = c.kind === 'tow' ? null : this.hill.resort.board.place(c); if (q) out.push({ x: q.x, z: q.z, heading: Math.PI, label: q.label, me: false }); }
    for (const p of this.folk.all) if (p === this.here) out.push({ x: p.sim.p.x, z: p.sim.p.z, heading: p.sim.facing, label: PERSON_NAME[p.id], me: p === this.who });
    if (this.at === -1) { const d = c.getWorldDirection(new THREE.Vector3()); out.push({ x: c.position.x, z: c.position.z, heading: Math.atan2(d.x, d.z), label: 'Camera', me: true }); }
    return out;
  }

  /** The run under a point, or null. */
  runAt(x: number, z: number): (typeof RUNS)[number] | null {
    for (const r of RUNS) { nearest(PATHS[r.id], x, z, this.near); if (this.near.d < r.width / 2 + 3) return r; }
    return null;
  }

  private machineItems(): WheelItem[] {
    const m = this.me, v = this.views[this.at], p = this.who;
    if (p) return [
      { label: 'Headlamp', state: () => (this.torch ? 'On' : 'Off'), run: () => { this.torch = !this.torch; } },
      ...(p.ski ? [{ label: 'Back to the top', state: () => `${this.home(p).name}, 10 minutes`, run: () => this.lift(p) }] : [{ label: 'Back to the garage', state: () => 'Takes 5 minutes', run: () => this.lift(p) }]),
      { label: 'Get unstuck', state: () => 'Nearest open snow', run: () => this.unstick() },
      { label: 'Fly camera', run: () => this.go(-1) },
    ];
    if (!m) return [{ label: 'Back to where you were', run: () => this.go(this.before) }];
    return [
      { label: 'Hold this speed', state: () => (this.cruise ? 'On, touch a pedal to stop' : 'For long passes'), run: () => { this.cruise = this.cruise || this.pace < 0.8 ? 0 : this.pace; this.push = 0.4; this.eased = false; if (this.cruise) this.hud.toast('Holding this speed. Touch a pedal to take over', 3); else if (this.pace < 0.8) this.hud.toast('Get moving first', 2); } },
      ...(m.tiller && !this.trial && this.hill.haul.s.on !== m.id ? [{ label: 'Next stripe', state: () => 'Lines you up, 5 minutes', run: () => this.nextStripe(m) }] : []),
      { label: 'Lights', state: () => (m.lights ? 'On' : 'Off'), run: () => { m.lights = !m.lights; } },
      { label: 'Wipers', state: () => (v.wipers ? 'On' : 'Off'), run: () => { v.wipers = !v.wipers; } },
      { label: 'Fly camera', run: () => this.go(-1) },
      ...(m.kind === 'truck' && this.hill.haul.s.on !== m.id && this.hill.haul.near(m.body.p.x, m.body.p.z) > 12 ? [{ label: 'Fetch the trailer', state: () => 'Costs 15 minutes', run: () => this.jumpTo(() => { this.hill.haul.fetch(m); this.clock.add(0.25); }) }] : []),
      { label: 'Get unstuck', state: () => 'Nearest open snow', run: () => this.unstick() },
    ];
  }
  /** Skips the drive back and lines the snowcat up with whatever still needs grooming most. */
  nextStripe(m: Machine): void {
    const { x, z } = m.body.p, t = m.tiller!;
    let r: (typeof RUNS)[number] | null = null, d = 90;
    for (const o of RUNS) if (!this.hill.trails.brush(o.id)) { nearest(PATHS[o.id], x, z, this.near); if (this.near.d < d) { d = this.near.d; r = o; } }
    if (!r) { this.hud.toast('Drive near an open run first', 2.4); return; }
    const L = nextLane(this.world.snow, this.scores, r.id, r.width, t.half, { x, z });
    if (!L) { this.hud.toast(`${r.name} is all groomed`, 2.4); return; }
    if (this.swap) return;
    const on = t.on, name = r.name;
    this.hill.drop2();
    this.jumpTo(() => { this.clock.add(1 / 12); m.place(L.x, L.z, L.yaw); m.settle(); m.hand = true; t.on = on; this.mcam.reset(); this.hud.toast(`${name}, ${L.down ? 'going down' : 'going up'}. Drive straight along this stripe`, 3.4); });
  }
  // ------------------------------------------------------------------ rounds: one stretch of work, with a picture from before it
  private round: Round | null = null;
  private newRound(id: string, fresh: boolean): void { this.round = { id, secs: 0, metres: 0, clean: 0, before: fresh ? this.snap(id) : '', done: false }; }
  /** A picture of a run or the lot from a spot of its own, the same every time. */
  private snap(id: string): string {
    const c = this.camera, H = (x: number, z: number) => this.world.snow.height(x, z);
    if (id === 'lot') { c.position.set(146, H(146, 222) + 15, 222); c.lookAt(92, H(92, 254), 254); } else {
      const P = PATHS[id], at = (s: number) => Math.min(P.n - 1, Math.round(s * (P.n - 1))), a = at(0.42), b = at(0.5);
      c.position.set(P.x[a], H(P.x[a], P.z[a]) + 9, P.z[a]); c.lookAt(P.x[b], H(P.x[b], P.z[b]), P.z[b]);
    }
    // the close-up snow is laid out round the place in the picture, and goes back to the machine with the next frame
    const f = this.spot3.copy(this.focus); if (id !== 'lot') { const P = PATHS[id], b = Math.min(P.n - 1, Math.round(0.45 * (P.n - 1))); this.focus.set(P.x[b], 0, P.z[b]); } else this.focus.set(104, 0, 246);
    c.fov = 50; this.draw(0.001); this.focus.copy(f);
    const o = document.createElement('canvas'), v = this.renderer.domElement, k = Math.max(560 / v.width, 300 / v.height); o.width = 560; o.height = 300;
    o.getContext('2d')!.drawImage(v, (560 - v.width * k) / 2, (300 - v.height * k) / 2, v.width * k, v.height * k);
    return o.toDataURL('image/jpeg', 0.8);
  }
  /** Keeps count while a run is groomed or the lot is plowed, and sums it up when it is good enough. */
  private tally(id: string, name: string, part: number, goal: number, grade: string, dt: number, working: boolean): void {
    let r = this.round;
    if (working && (!r || r.id !== id || (r.done && part < goal * 0.6))) { if (part >= goal) return; this.newRound(id, part < 25); r = this.round; }
    if (!r || r.id !== id || r.done) return;
    if (working) { r.secs += dt; r.metres += Math.abs(this.me?.speed ?? 0) * dt; }
    if (part < goal || r.secs < 20) return;
    r.done = true;
    // a time only counts as a best when the whole job was done in one go
    const whole = !!r.before, was = best(id), record = whole && beat(id, r.secs);
    this.hud.card(`${name} is ready`, [[id === 'lot' ? 'Cleared' : 'Groomed', `${Math.floor(part)}%`], ['Work time', minutes(r.secs)], ...(whole ? [['Your best', record ? 'This one!' : was ? minutes(Math.min(was, r.secs)) : 'Set today'] as [string, string]] : []), ...(r.clean ? [['Clean passes', String(r.clean)] as [string, string]] : []), ['Driven', `${(r.metres / 1000).toFixed(1)} km`]], grade && grade !== '-' ? `Grade ${grade}` : 'Done', record || grade === 'S', whole ? [r.before, this.snap(id)] : undefined);
    this.sound?.chime(5);
  }
  private readonly tips = new Tips();
  private touched = 9; private went = 0;
  /** A hint, if something has been going wrong for a while. */
  private help(dt: number): void {
    const m = this.me;
    this.touched += dt;
    if (m) this.went += Math.abs(m.speed) * dt; else this.went = 0;
    if (!this.settings.tips || this.trial || this.wheel.open) return;
    const say = this.tips.update(dt, { machine: m?.kind ?? null, speed: m?.speed ?? 0, throttle: m?.controls.throttle ?? 0, touched: this.touched, strain: m?.strain ?? 0, bladeDown: !!m?.blade.working, fuel: this.hill.resort.s.off.fuel ? 1 : (m?.fuel ?? 1), lights: !!m?.lights, dark: this.world.sky.elevation < -4, lesson: !this.jobs.finished.has('drive'), far: this.went }, this.input.device === 'pad');
    if (say) this.hud.toast(say, 4.5);
  }
  /** The run a person is on, or the closest one they can ride. */
  private home(p: Person): (typeof RUNS)[number] {
    const { x, z } = p.sim.p;
    let best = RUNS[0], d = 1e9;
    for (const r of RUNS) { nearest(PATHS[r.id], x, z, this.near); if (this.near.d < d) { d = this.near.d; best = r; } }
    return best;
  }
  /** The quick way: no ride, just ten minutes gone. */
  private lift(p: Person): void {
    if (this.swap) return;
    this.hill.off();
    this.swap = { t: 0, to: this.at, then: () => {
      if (p.walker) { p.sim.place(20.5, 224.5, Math.PI); this.clock.add(1 / 12); } else {
        const P = PATHS[this.home(p).id], i = Math.min(P.n - 2, Math.round((14 / P.len) * (P.n - 1)));
        p.sim.place(P.x[i], P.z[i], Math.atan2(P.x[i + 1] - P.x[i], P.z[i + 1] - P.z[i]));
        this.clock.add(1 / 6);
      }
      p.settle(); this.lap.run = '';
      this.timeJumped();
    } };
  }
  private stuckAt = -1e9; private stuckTries = 0;
  /** Out of any trouble, every time: the nearest open snow, and if that did not help, a little further each time, then the base. */
  unstick(): void {
    const now = performance.now(), again = now - this.stuckAt < 45000;
    this.stuckTries = again ? this.stuckTries + 1 : 0; this.stuckAt = now;
    if (this.swap) { this.swap.then?.(); if (this.swap.to !== this.at) this.at = this.swap.to; this.swap = null; }
    if (this.hill.ride) this.hill.off();
    if (this.hill.hall.on) { this.outside(); return; }
    if (this.me instanceof Forklift) this.hill.dropPallet();
    if (this.at === -1) { this.go(this.before); return; }
    const m = this.me, p = this.who, n = this.stuckTries, H = this.hill.haul;
    const at = m ? m.body.p : p!.sim.p, r = m ? Math.max(3.4 * m.size, (m.tiller?.half ?? 0) + 0.3) : 0.6;
    const boxes: Wall[] = [];
    const spot = openSpot({
      posts: (x, z, q) => this.ob.near(x, z, q),
      boxes: (x, z) => { boxes.length = 0; this.ob.boxes(x, z, boxes); for (const o of this.machines) if (o !== m && Math.hypot(o.body.p.x - x, o.body.p.z - z) < 20) boxes.push(...o.solids()); if (!m || H.s.on !== m.id) boxes.push(...H.trailer.solids()); return boxes; },
      height: (x, z) => this.world.snow.height(x, z),
    }, n < 3 ? at.x : 33, n < 3 ? at.z : 200, r, KEPT, n < 3 ? n * 6 : 0);
    if (m) {
      if (this.hill.load) this.hill.drop2();
      H.release(m.id); m.reset(spot);
      if (H.s.on === m.id) H.trailer.behind(m);
      this.mcam.reset();
    } else { p!.sim.place(spot.x, spot.z, p!.sim.facing); p!.settle(); this.lap.run = ''; this.rcam.reset(); }
    this.hud.toast(spot.near ? 'Moved to open snow. Still stuck? Use it again' : 'Moved to a clear spot', 2.6);
  }
  /** Fade across to another machine, or to the fly camera with -1. */
  go(to: number): void {
    if (this.swap || to === this.at) return;
    const from = this.at === -1 ? this.before : this.at, put = to < -1 && to !== from ? this.spotFrom(from) : null;
    const job = to >= 0 ? this.hill.taken(to) : undefined;
    if (job) { this.hud.toast(`${this.machines[to].name}: ${this.hill.resort.hand(job.hand).name} has it until about ${this.hill.resort.clock(this.hill.resort.s.t + job.hours - job.done)}`, 3.5); return; }
    if (this.hill.load) this.hill.drop2();
    if (this.hill.ride) this.hill.off();
    const in_ = this.hill.hall.on;
    this.photo = false;
    const m = this.me;
    if (m) { m.hand = true; Object.assign(m.controls, { throttle: 0, brake: 0, steer: 0, lift: 0, angle: 0 }); }
    if (this.who) this.folk.still(this.who);
    if (to === -1) {
      const c = this.camera, e = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ');
      this.fly.set(in_ ? [PORCH[0] + 6, this.world.snow.height(PORCH[0], PORCH[1] - 14) + 3, PORCH[1] - 14, Math.PI - 0.4, -0.02] : [c.position.x, c.position.y + 0.6, c.position.z, e.y, e.x]);
    }
    this.swap = { t: 0, to, then: put || in_ ? () => { this.outside(); if (!put) return; const p = this.folk.all[-2 - to]; p.sim.place(put.x, put.z, to < -2 && from === -2 ? this.downhill(put.x, put.z, put.yaw) : put.yaw); p.settle(); this.lap.run = ''; } : undefined };
  }
  /** Where someone stands after leaving a machine or changing what is on their feet: right there. */
  private spotFrom(k: number): { x: number; z: number; yaw: number } | null {
    const m = this.machines[k];
    if (m) { const walls = this.ob.boxes(m.body.p.x, m.body.p.z, []); for (const o of this.machines) if (o !== m) walls.push(...o.solids()); const H = this.hill.haul, on = H.trailer.solids(); walls.push(...on); return door(m, (x, z) => this.ob.near(x, z, 4), walls, H.has(m.id) ? on : []); }
    const p = this.folk.all[-2 - k];
    return p ? { x: p.sim.p.x, z: p.sim.p.z, yaw: p.sim.facing } : null;
  }
  /** Which way skis point when they are put on: down the slope, or where you already face if it is flat. */
  private downhill(x: number, z: number, yaw: number): number {
    const s = this.world.snow, dx = s.height(x - 4, z) - s.height(x + 4, z), dz = s.height(x, z - 4) - s.height(x, z + 4);
    const want = Math.hypot(dx, dz) < 0.3 ? yaw : Math.atan2(dx, dz);
    // not into the machine you just climbed out of: the closest way to that with open snow ahead
    for (let k = 0; k < 13; k++) for (const side of [1, -1]) {
      const a = want + side * k * 0.25, sx = Math.sin(a), sz = Math.cos(a); let clear = true;
      for (let d = 1; d <= 7 && clear; d += 1) { const px = x + sx * d, pz = z + sz * d; for (const m of this.machines) if (gap(m, px, pz) < 0.55) { clear = false; break; } if (clear && this.ob.blocked(px, s.height(px, pz) + 0.9, pz, 0.45)) clear = false; }
      if (clear) return a;
    }
    return want;
  }
  /** Climb out, or step out of skis or bindings. Says why not when that is unsafe. */
  hopOff(): void {
    const m = this.me;
    if (this.swap || this.hill.ride) return;
    if (m && Math.abs(m.speed) > 1.2) { this.hud.toast('Stop first, then get out', 1.8); return; }
    if (!this.steady()) return;
    this.go(-2);
  }
  /** Put on skis or the snowboard, right here. */
  putOn(id: 'ski' | 'board'): void { if (this.hill.hall.on) return this.gear(); if (!this.swap && !this.hill.ride) this.go(id === 'ski' ? -3 : -4); }
  /** The closest machine within reach of someone on foot. */
  reachable(x: number, z: number): number {
    let best = -1, d = REACH;
    this.machines.forEach((m, k) => { if (this.hill.taken(k)) return; const e = gap(m, x, z); if (e < d) { d = e; best = k; } });
    return best;
  }
  /** The machine driven last, so one press on foot goes back to it. */
  private lastRig = '';
  /** Braking to a stop, to get out. */
  private leaving = false;
  /** L1 and R1: straight into the next machine nobody else is using, wherever it is. */
  cycle(by: 1 | -1): void {
    if (this.swap) return;
    if (this.hill.ride) { this.hud.toast('Get off the lift first', 1.8); return; }
    const n = this.machines.length, mine = this.machines.findIndex((m) => m.id === this.lastRig), s = this.at >= 0 ? this.at : Math.max(0, mine) - by;
    for (let i = 1; i <= n; i++) {
      const k = (((s + by * i) % n) + n) % n;
      if (k === this.at || this.hill.taken(k)) continue;
      this.go(k); this.hud.toast(this.machines[k].name, 1.6);
      return;
    }
    this.hud.toast(this.at >= 0 ? 'No other machine is free' : 'Every machine is out with the crew', 2.2);
  }
  /** L3: out of the machine, then boots, skis, snowboard and back to boots. */
  gear(): void {
    if (this.swap || this.hill.ride) return;
    if (this.hill.hall.on) { this.hud.toast('Put your skis on outside', 1.8); return; }
    const m = this.me, p = this.who;
    // a stick pushed over while moving is steering: the click was an accident
    if ((m ? Math.abs(m.speed) > 1.2 : (p?.ski?.speed ?? 0) > 2.5) && Math.hypot(this.input.left.x, this.input.left.y) > 0.5) return;
    if (m && Math.abs(m.speed) > 1.2) { this.leaving = true; m.hand = true; this.hud.toast('Stopping to get out', 1.6); return; }
    if (p?.walker) this.putOn('ski'); else if (p?.id === 'ski') { if (this.steady()) this.putOn('board'); } else this.hopOff();
  }
  /** Slow enough on skis to change them. Says so when not. */
  private steady(): boolean { const s = this.who?.ski; if (!s || !(s.air || s.down >= 0 || s.speed > 2.5)) return true; this.hud.toast('Stop first, then change', 1.8); return false; }

  protected wheelItems(): WheelItem[] {
    const c = this.trial;
    if (c) { const keep = new Set(['Lights', 'Wipers', 'Get unstuck']); return [{ label: 'Start again', run: () => void this.challenge(c.def.id) }, { label: 'Screen info', state: () => (this.hud.hidden ? 'Hidden' : 'Shown'), run: () => { this.hud.hidden = !this.hud.hidden; } }, ...this.machineItems().filter((i) => keep.has(i.label)), { label: 'Leave', run: () => this.pause() }]; }
    return [
      { label: 'Clock speed', state: () => (this.clock.speed === 1 ? 'Real time' : `${this.clock.speed}x`), run: () => { this.clock.cycle(); this.showClock(); } },
      { label: '? Help', state: () => 'About what is here', run: () => this.pause('Help') },
      { label: 'To do', run: () => this.pause('To do') },
      { label: 'Map', run: () => this.pause('Map') },
      { label: 'Screen info', state: () => (this.hud.hidden ? 'Hidden' : 'Shown'), run: () => { this.hud.hidden = !this.hud.hidden; } },
      { label: 'Take a photo', run: () => { this.go(-1); this.photo = true; this.hints(); } },
      ...this.machineItems(),
    ];
  }

  // ------------------------------------------------------------------ frame
  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const raw = now - this.last, L = this.settings.limit;
    // a limit saves battery: a screen refresh that comes too early is left alone
    if (L && raw < 1000 / L - 4) return;
    this.last = now;
    if (this.warming) return;
    try { this.turn(raw); this.stumbles = 0; if (this.playing && (this.steadyFor += raw) > 120000) { this.steadyFor = 0; sessionStorage.removeItem('corduroy.stuck'); } } catch (e) { this.steadyFor = 0; this.stumble(e); }
  };
  /** Milliseconds played without a fault. Two minutes of it, and an old one no longer counts. */
  private steadyFor = 0;
  /** One bad frame is skipped. A second of them in a row means something is stuck: save what there is and start again. */
  private stumble(e: unknown): void {
    this.box.error = faultText(e);
    if (++this.stumbles === 1) console.error(e);
    if (this.stumbles !== 60) return;
    // twice in one visit means restarting does not help, so stop and say so
    const n = Number(sessionStorage.getItem('corduroy.stuck')) + 1;
    sessionStorage.setItem('corduroy.stuck', String(n));
    if (n <= 2) void this.reload(false);
    else { this.menus.clear(); this.fail('Something in this game is stuck', `Your game was saved first. Take a picture of this and send it to whoever looks after the game: ${this.box.error}`); }
  }
  private turn(raw: number): void {
    if (raw > 0) this.perf.frame(raw);
    const dt = Math.min(0.066, Math.max(0.001, raw / 1000)), i = this.input, began = performance.now();
    i.poll(dt);
    if (this.menus.open) this.menus.update(dt);
    else if (this.summer) { this.warm(dt); this.hud.update(dt); }
    else if (this.playing) this.play(dt);
    if (this.playing && !this.swap) while (this.soon.length) this.soon.shift()!();
    this.hud.el.style.display = this.playing && !this.menus.open ? '' : 'none';
    if (this.summer) this.sync(0); else if (this.playing) { this.place(dt); this.wayTo(); } else this.titleCam(dt);
    this.hill.update(this.menus.open && this.playing ? 0 : dt);
    this.fade(dt);
    this.hear(dt);
    if (this.perf.pin >= 0) this.draw(dt);
    const P = this.perf, used = performance.now() - began; P.work += (used - P.work) * 0.05;
    if (this.settings.debug) P.clock(this.renderer, began);
    if (this.perf.adapt(dt, this.settings.dynamicRes)) this.resize();
    const info = this.renderer.info.render as any;
    this.bar.update(dt, this.settings.debug, this.perf, info.drawCalls, info.triangles, (this.dpr() * this.perf.scale).toFixed(2), this.clock.time);
    this.box.tick(dt, () => ({ preset: this.q.preset, minutes: Math.round(performance.now() / 60000), pixels: `${this.renderer.domElement.width}x${this.renderer.domElement.height}`, doing: this.playing ? (this.at >= 0 ? `driving the ${this.machines[this.at].name.toLowerCase()}` : this.who ? PERSON_NAME[this.who.id].toLowerCase() : 'flying') : 'on the title screen' }));
  }

  private play(dt: number): void {
    const i = this.input;
    this.playSeconds += dt;
    if (this.wheel.open) this.wheel.update(i, i.device === 'pad' ? Btn.Circle : Btn.Wheel);
    else if (i.pressed(Btn.Options)) return this.pause();
    else if (i.pressed(Btn.Share)) return this.pause('Help');
    else if (i.device === 'pad' ? i.heldLong(Btn.Circle) : i.pressed(Btn.Wheel)) { this.pace = this.me?.speed ?? 0; this.wheel.show(this.wheelItems()); }
    const s = this.hill.resort.s, live = (s.phase === 'season' || s.phase === 'before') && !this.trial && !s.still;
    this.help(dt);
    if (live) { this.clock.advance(dt, this.rate); this.hill.until(this.clock.day * 24 + this.clock.hour); }
    this.showClock();
    this.act(i);
    if (this.at === -1) { if (this.photo) this.hud.setScore(null); this.hud.setGear(null); this.hud.setTask(''); if (this.photo && !this.wheel.open) this.aim(i); }
    this.step(dt);
    if (this.trial) this.judgeTrial(dt); else this.hud.setTrial(null);
    this.hud.update(dt);
    if ((this.sinceSave += dt) > this.settings.autosave * 60) { this.sinceSave = 0; void this.autosave(); }
  }

  /** Triangle: whatever can be done right here. */
  private act(i: Input): void {
    const a = this.swap || this.wheel.open || (this.trial && this.trial.def.id !== 'rescue') ? null : this.hill.act;
    this.hud.setPrompt(a?.text ?? '');
    if (this.wheel.open || this.swap) return;
    if (a && (a.hold ? i.heldLong(Btn.Triangle) : i.pressed(Btn.Triangle))) a.run();
    else if (this.hill.load && this.who?.walker && i.pressed(Btn.Square)) this.hill.drop2();
  }

  // ------------------------------------------------------------------ machines
  protected step(dt: number): void {
    const i = this.input, m = this.me, free = !this.wheel.open;
    if (this.trial) { if (i.pressed(Btn.R1) || i.pressed(Btn.L1) || i.pressed(Btn.L3)) this.hud.toast('Finish the challenge first, or press Options to leave', 2); } else if (!this.swap && free) {
      const P = this.folk.all.length, n = P + this.machines.length, k = i.device === 'keys' ? i.number() : 0;
      if (this.at === -1) {
        this.fly.update(dt, i, this.settings, this.photo);
        if (i.device === 'pad' ? i.pressed(Btn.R1) || i.pressed(Btn.L1) : i.pressed(Btn.L3)) this.go(this.before); // on a controller L3 flies faster, on keys E and Q rise and sink
      } else {
        if (i.pressed(Btn.R1)) this.cycle(1); else if (i.pressed(Btn.L1)) this.cycle(-1); else if (i.pressed(Btn.L3)) this.gear();
      }
      if (k && k <= n && this.at !== -1) { if (k > P) this.go(k - 1 - P); else if (k === 1) this.hopOff(); else if (!this.me) this.putOn(k === 2 ? 'ski' : 'board'); } else if (k && k <= n) this.go(this.before);
    }
    if (m) this.operate(m, free && !this.swap);
    if (this.who) this.ride(this.who, free && !this.swap);
    this.simulate(dt);
    this.judge(dt);
  }

  /** The speed being held, metres a second, or 0. */
  private cruise = 0; private push = 0; private eased = false; private pace = 0;
  private operate(m: Machine, ok: boolean): void {
    const i = this.input, c = m.controls;
    if (!ok) { c.throttle = c.brake = c.steer = c.lift = c.angle = 0; return; }
    c.throttle = i.throttle; c.brake = i.brake; c.steer = i.left.x;
    if (this.cruise) {
      // once R2 has been let go, any pedal takes over again; until then the speed it was set at is held
      if (i.throttle < 0.1) this.eased = true;
      if (i.brake > 0.1 || m.hand || (this.eased && i.throttle > 0.1)) this.cruise = 0;
      else { const e = this.cruise - m.speed; this.push = Math.max(0, Math.min(1, this.push + e * 0.012)); c.throttle = Math.max(0, Math.min(1, this.push + e * 0.5)); }
    }
    c.lift = (i.held(Btn.Up) ? 1 : 0) - (i.held(Btn.Down) ? 1 : 0);
    c.angle = (i.held(Btn.Left) ? 1 : 0) - (i.held(Btn.Right) ? 1 : 0);
    // touching the pedals releases the brake, so nobody sits wondering why it will not move
    if (m.hand && (c.throttle > 0.1 || (c.brake > 0.1 && !this.leaving))) { m.hand = false; this.leaving = false; }
    if (this.leaving && Math.abs(m.speed) < 0.8) { this.leaving = false; this.hopOff(); return; }
    if (i.tapped(Btn.Circle)) { m.hand = !m.hand; }
    if (i.pressed(Btn.Cross)) { if (m.tiller) m.tiller.on = !m.tiller.on; else if (m.blower) m.blower.on = !m.blower.on; else if (m instanceof Snowcat) m.drum = !m.drum; else if (m instanceof Forklift) m.toggle(); else if (m.kind === 'truck' || m.kind === 'quad') m.blade.toggle(); }
    if (i.pressed(Btn.Square) && (m.tiller || m.blower)) m.blade.toggle();
    if (i.pressed(Btn.R3)) { m.view = (m.view + 1) % this.views[this.at].views.length; this.mcam.reset(); }
  }

  /** Read the controls for someone on snow or on foot. */
  private pushed = false;
  private ride(p: Person, ok: boolean): void {
    const i = this.input, pad = i.device === 'pad';
    if (!ok) return this.folk.still(p);
    if (this.hill.ride) { if (i.pressed(Btn.R3)) p.sim.view = (p.sim.view + 1) % (p.walker ? 2 : 3); return this.folk.still(p); }
    if (i.pressed(Btn.R3)) { p.sim.view = (p.sim.view + 1) % (p.walker ? 2 : 3); this.hud.toast(VIEW_NAME[this.rcam.view(p)], 1.2); }
    if (p.walker) {
      const c = p.walker.controls, s = Math.sin(this.rcam.yaw), k = Math.cos(this.rcam.yaw), f = -i.left.y, r = i.left.x;
      c.x = s * f - k * r; c.z = k * f + s * r;
      c.run = pad ? i.throttle : i.fast ? 1 : 0;
      return;
    }
    const s = p.ski!, c = s.controls;
    // a start gate holds you on the slope until you push off
    if (this.trial && !this.trial.running && !this.pushed) { if (i.throttle > 0.1 || i.left.y < -0.5) this.pushed = true; else { s.v.set(0, 0, 0); return this.folk.still(p); } }
    if (!pad && s.air && !this.wasAir) this.flipLock = true;
    this.wasAir = s.air;
    if (Math.abs(i.left.y) < 0.2) this.flipLock = false;
    c.steer = i.left.x;
    c.push = s.air && this.flipLock ? 0 : i.left.y;
    c.tuck = i.throttle; c.brake = i.brake;
    c.jump = i.held(Btn.Cross); c.grab = i.held(Btn.Square);
    if (i.tapped(Btn.Circle)) c.stop = true;
  }
  private wasAir = false;

  /** Machines parked close by, as boxes to bump into. */
  private parked(x: number, z: number, r: number): Wall[] {
    this.boxes.length = 0;
    this.ob.boxes(x, z, this.boxes);
    if (this.ob.hall) return this.boxes;
    for (const o of this.machines) if (Math.hypot(o.body.p.x - x, o.body.p.z - z) < r) this.boxes.push(...o.solids());
    if (this.hill.haul.near(x, z) < r) this.boxes.push(...this.hill.haul.solids());
    return this.boxes;
  }
  private people(n: number, h: number): void {
    const log = this.world.log;
    for (const p of this.folk.all) {
      const s = p.sim, now = p === this.who;
      if (now ? this.hill.ride : p !== this.here) continue;
      // while the camera flies off, whoever is on the hill finishes sliding, then waits
      if (!now && s.speed < 0.05 && !(p.ski && (p.ski.air || p.ski.down >= 0))) continue;
      const posts = this.ob.near(s.p.x, s.p.z, 5), walls = this.parked(s.p.x, s.p.z, 14);
      if (p.ski) { p.ski.slides = this.hill.slides; for (const o of this.hill.slides) if (Math.abs(o.o.x - s.p.x) + Math.abs(o.o.z - s.p.z) < 30) o.rest(this.world.snow); }
      for (let k = 0; k < n; k++) {
        if (!now && p.ski) p.ski.controls.brake = 1;
        s.step(h, this.temp);
        s.collide(posts, walls);
        s.work(log);
        if (now && p.walker?.footfall) this.sound?.step(p.walker.feel.soft, Math.max(0, p.walker.gait - 1), p.walker.floor !== null);
      }
      if (p.ski) { for (const e of p.ski.events) if (now) this.felt(p, e); p.ski.events.length = 0; }
      if (now && p.ski) this.carve(p, h * n);
    }
  }
  /** Bumps, landings, tricks and falls: what you hear, feel and read. */
  private felt(p: Person, e: SkiEvent): void {
    const s = p.ski!, buzz = (a: number, b: number, ms: number) => { if (this.settings.rumble) this.input.rumble(Math.min(1, a), Math.min(1, b), ms); };
    if (e.type === 'land') { this.sound?.thump(e.force * 0.7); buzz(e.force * 0.8, e.force * 0.5, 140); this.puff(s.p, 6 + e.force * 26, 0.6 + e.force * 1.6, s.v); }
    if (e.type === 'bump' && e.force > 0.35) { this.sound?.thump(e.force * 0.35); buzz(e.force * 0.4, 0.2, 90); }
    if (e.type === 'crash') { this.sound?.thump(0.8 + e.force * 0.4); buzz(0.9, 0.7, 320); this.puff(s.p, 46, 2.2, s.v); this.lap.run = ''; if (e.why) this.hud.toast(e.why, 2.2); }
    if (e.type === 'trick' && e.trick) {
      const t = e.trick;
      this.hud.toast(`${t.name}, ${t.points} points${t.clean ? ', clean landing' : ''}`, 3.2);
      if (t.clean) { this.sound?.chime(Math.min(5, 1 + Math.floor(t.points / 250))); this.landed = Math.max(this.landed, t.points); }
      if (t.points > this.folk.best.points) this.folk.best.points = t.points, this.folk.best.trick = t.name;
    }
  }
  /** Best clean trick since the game was opened. */
  private landed = 0;
  private puff(p: THREE.Vector3, n: number, up: number, v: THREE.Vector3): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.6; this.spray.emit(this.tmp.set(p.x + Math.sin(a) * 0.3, p.y + 0.1, p.z + Math.cos(a) * 0.3), Math.sin(a) * r + v.x * 0.45, up * (0.4 + Math.random()), Math.cos(a) * r + v.z * 0.45, 0.17, 0.26, 0.9); }
  }
  /** Snow thrown off the edges: a fan from a carve, smoke from powder. */
  private carve(p: Person, dt: number): void {
    const s = p.ski!, v = s.speed, F = s.feel;
    if (s.down >= 0 && s.down < 1.6 && v > 1.5) { if (Math.random() < dt * v * 5) this.puff(s.p, 2, 1.2, s.v); return; }
    if (s.air || v < 2.5) return;
    const hard = Math.max(s.cut, Math.min(1, s.skid / 4), s.wedge * 0.5), loose = (1 - 0.75 * F.ice) * (0.45 + 0.75 * F.soft + 0.25 * F.groomed), dx = s.v.x / v, dz = s.v.z / v, out = -Math.sign(s.edge || 1);
    let k = (hard * hard * v * 9 * loose + F.soft * v * 4.5) * dt;
    while (Math.random() < k) {
      k -= 1;
      // snow leaves on the outside of the turn, from under the boots back to the tails
      const back = Math.random() * 0.9, side = F.soft > 0.4 && Math.random() < 0.5 ? (Math.random() * 2 - 1) * 0.3 : out * 0.25, throwOut = hard * (1.2 + v * 0.16) * out;
      this.tmp.set(s.p.x - dx * back - dz * side * -1, s.p.y + 0.06 + s.sunk, s.p.z - dz * back + dx * side * -1);
      this.spray.emit(this.tmp, dx * v * 0.55 + dz * throwOut, 0.5 + hard * v * 0.11 + F.soft * 0.5, dz * v * 0.55 - dx * throwOut, 0.09 + 0.12 * F.soft + 0.05 * hard, 0.22 + 0.16 * F.soft, 0.55 + 0.5 * F.soft);
    }
  }

  private simulate(dt: number): void {
    const n = Math.max(1, Math.ceil(dt / (1 / 120) - 1e-6)), h = dt / n, log = this.world.log;
    if (this.me && this.hill.mulch(this.me)) this.chew(this.me, dt);
    this.machines.forEach((m, k) => {
      if (this.hill.taken(k) || this.hill.haul.has(m.id)) return;
      // parked machines sleep until something moves them
      if (k !== this.at && m.hand && m.body.v.lengthSq() < 0.0004 && m.body.w.lengthSq() < 0.0004 && Math.abs(m.blade.goal - m.blade.set) < 0.001 && !m.lifted()) return;
      const p = m.body.p, posts = this.ob.near(p.x, p.z, 7);
      this.boxes.length = 0;
      this.ob.boxes(p.x, p.z, this.boxes);
      for (const o of this.machines) if (o !== m && o.body.p.distanceToSquared(p) < 200 && !this.hill.haul.has(o.id)) this.boxes.push(...o.solids());
      const H = this.hill.haul, tows = H.s.on === m.id, W = k === this.at ? this.hill.tow : null;
      if (W) this.hill.gather(m);
      if (tows) H.gather(m); else if (H.trailer.p.distanceToSquared(p) < 300) this.boxes.push(...H.solids(m));
      let hit = 0;
      for (let s = 0; s < n; s++) {
        const was = m.speed;
        m.step(h);
        hit = Math.max(hit, m.collide(posts, this.boxes));
        if (tows) hit = Math.max(hit, H.pull(m, was, h));
        if (W) hit = Math.max(hit, W.pull(m, was, h));
        m.work(log, this.temp);
        if (m.tiller?.chime) this.clean(m.tiller.streak);
      }
      if (k === this.at) {
        if (hit > 1e-3) this.touched = 0;
        if (hit > 0.7) { this.sound?.thump(hit / 4); if (this.settings.rumble) this.input.rumble(Math.min(1, hit / 4), 0.3, 160); }
        this.shakePad(m, dt);
      }
    });
    if (this.me) this.throwSnow(this.me, dt);
    this.people(n, h);
    this.spray.update(dt); this.machines.forEach((m, k) => { if (k === this.at || this.hill.taken(k)) this.exhaust(m, this.views[k].stack, dt); }); this.smoke.update(dt); this.plume.update(dt);
  }
  private smoke!: Spray; private living?: Living;
  /** Snow flying out of a blower's chute. */
  private plume!: Spray;
  private readonly spout = new THREE.Vector3();
  /** Breath of a cold engine: white steam that hangs in hard frost and hardly shows in a thaw, in puffs as it idles and a plume as it pulls. */
  private exhaust(m: Machine, at: [number, number, number], dt: number): void {
    const P = this.tmp; m.body.at(at[0], at[1], at[2], P);
    if (P.distanceToSquared(this.camera.position) > 70 * 70) return;
    const cold = Math.min(1, Math.max(0.12, (5 - this.temp) / 15)), pull = Math.min(1, m.rpm * 0.6 + m.strain * 0.5), f = m.body.forward, A = this.world.air, up = at[1] > 1.5 ? 1 : 0.15;
    let k = (7 + 20 * pull) * dt * (m.kind === 'sled' || m.kind === 'quad' ? 0.6 : 1);
    while (Math.random() < k--) this.smoke.emit(P, -f.x * (1 - up) * 1.2 + A.wind * 1.6, (0.55 + 1.7 * pull) * up + 0.25, -f.z * (1 - up) * 1.2 + A.wind * 0.9, 0.07 + 0.06 * pull, (0.10 + 0.15 * pull) * (0.25 + 0.75 * cold), 0.9 + 1.5 * cold, 0.06);
  }
  private chewT = 0;
  /** The drum meets wood: chips fly and it all shakes. */
  private chew(m: Machine, dt: number): void {
    const b = m.body, f = b.forward;
    m.strain = 1; b.v.multiplyScalar(0.985);
    for (let i = 0; i < 9; i++) { b.at((Math.random() - 0.5) * 3, 0.5, 3.1, this.tmp); this.spray.emit(this.tmp, f.x * 3 + (Math.random() - 0.5) * 6, 2.5 + Math.random() * 3, f.z * 3 + (Math.random() - 0.5) * 6, 0.16, 0.4, 0.8); }
    if ((this.chewT -= dt) <= 0) { this.chewT = 0.12; this.sound?.thump(0.3 + Math.random() * 0.25); if (this.settings.rumble) this.input.rumble(0.55, 0.7, 150); }
  }
  private rumbleWait = 0; private knock = 0; private vy = 0;
  private shakePad(m: Machine, dt: number): void {
    const b = m.body;
    // rough ground knocks, and sliding sideways buzzes, so ice can be felt before it is seen
    this.knock = Math.max(this.knock, Math.abs(b.v.y - this.vy)); this.vy = b.v.y;
    if (!this.settings.rumble || (this.rumbleWait -= dt) > 0) return;
    this.rumbleWait = 0.18;
    const knock = Math.min(0.5, Math.max(0, this.knock - 0.07) * 1.6), slide = Math.min(0.3, Math.max(0, Math.abs(b.v.x * b.forward.z - b.v.z * b.forward.x) - 0.5) * 0.14);
    this.knock = 0;
    const load = (m.tiller?.on ? m.tiller.effort * 0.10 : 0) + (m.blade.working ? 0.14 : 0) + Math.max(0, m.strain - 0.6) * 0.2;
    if (load + knock + slide > 0.05) this.input.rumble(Math.min(1, load * 0.6 + knock), Math.min(1, load + slide + knock * 0.4), 200);
  }
  private clean(streak: number): void {
    this.sound?.chime(streak); if (this.round) this.round.clean++;
    if (this.settings.rumble) this.input.rumble(0, 0.35, 120);
    this.hud.toast(streak > 1 ? `Clean pass, ${streak} in a row` : 'Clean pass');
  }

  private throwSnow(m: Machine, dt: number): void {
    const b = m.body, v = Math.abs(m.speed), f = b.forward, P = this.tmp;
    b.axes();
    const make = (rate: number, fn: () => void) => { let k = rate * dt; while (Math.random() < k) { fn(); k -= 1; } };
    const deep = Math.min(1, m.surface.sink(b.p.x, b.p.z) * 9 + 0.15);
    if (m.tiller) {
      if (m.tiller.drop > 0.9 && v > 0.5) make(95, () => { b.at((Math.random() * 2 - 1) * m.tiller!.half * 0.97, 0, -5.15 * m.size, P); P.y = m.surface.height(P.x, P.z) + 0.17; const q = 0.5 + Math.random() * 0.8; this.spray.emit(P, -f.x * 0.9 * q, 0.35 * q, -f.z * 0.9 * q, 0.07, 0.075, 0.7, 0.25); });
      // with the tiller down, what the tracks throw lands under it
      if (m.tiller.drop < 0.5) make(v * 4 * deep, () => { b.at((Math.random() < 0.5 ? 1.4 : -1.4) * m.size, 0.35, -2.4 * m.size, P); this.spray.emit(P, -f.x * v * 0.5, 1.3, -f.z * v * 0.5, 0.22, 0.24, 0.8); });
    } else if (m.kind === 'sled') make(v * 5 * deep, () => { b.at((Math.random() - 0.5) * 0.4, 0.12, -1.3, P); this.spray.emit(P, -f.x * v * 0.35, 1.2 + v * 0.12, -f.z * v * 0.35, 0.18, 0.26, 0.9); });
    else make(v * 3 * deep, () => { const small = m.kind === 'quad' || m.kind === 'forklift'; b.at((Math.random() < 0.5 ? 0.85 : -0.85) * (small ? 0.55 : m.size), 0.15, small ? -0.85 : -2.0 * m.size, P); this.spray.emit(P, -f.x * v * 0.3, 0.9 + v * 0.08, -f.z * v * 0.3, 0.22, 0.22, 0.8); });
    if (m.blower && m.blower.flow > 15) {
      // a heavy arc of snow from the spout to where it lands, with powder drifting off the wind side
      const B = m.blower, a = b.heading + B.chute, s = Math.sin(a), c = Math.cos(a), full = Math.min(1, B.flow / (B.spec.swallow * 0.52)), A = this.world.air, n = this.q.preset === 'low' ? 0.4 : 1;
      const S = this.views[this.at].find('chute').localToWorld(this.spout.set(0, 1.0, 0.44));
      // thrown at the speed that carries it to where it lands
      const far = Math.max(2, B.far * (0.55 + 0.45 * B.spin) - 0.5), up = 5.3 * Math.sqrt(far / 15), high = Math.max(0.5, S.y - B.spot.y), air = (up + Math.sqrt(up * up + 14 * high)) / 7, out = (far * 1.28) / air, thick = Math.min(1.5, Math.sqrt(B.spec.swallow / 950));
      make((60 + 190 * full) * n * Math.min(1.5, out / 11.2), () => { const q = 0.93 + Math.random() * 0.14, t = Math.random() * 0.03; P.copy(S).addScaledVector(f, v * t); this.plume.emit(P, s * out * q + f.x * v * 0.5, up * q, c * out * q + f.z * v * 0.5, (0.13 + 0.08 * full) * thick, 0.26 + 0.30 * full, air * 1.05, 0.14); });
      make((10 + 24 * full) * n, () => { const q = Math.random() * 0.8; P.copy(S).addScaledVector(this.edgeAt.set(s, 0.35 - q * 0.4, c), 1 + q * 7); this.spray.emit(P, s * 3 + A.wind * 2.5, 0.5, c * 3 + A.wind * 1.4, 0.5, 0.09 + 0.07 * full, 1.5, 0.7); });
      make((8 + 30 * full) * n, () => { P.copy(B.spot); P.x += (Math.random() - 0.5) * 5; P.z += (Math.random() - 0.5) * 5; P.y += 0.1; this.spray.emit(P, s * 2, 0.9, c * 2, 0.4, 0.20, 0.9, 0.6); });
    }
    if (m.blade.heap > 0.04 && v > 0.4) {
      // powder and crumbs tumble down the front of the heap; dry snow smokes, wet snow hardly does
      const B = m.blade, s = B.spec, { wet, dry } = snowKind(this.temp), big = Math.min(1, B.heap / s.height), loose = (1 - 0.75 * wet) * (1 + 0.8 * dry);
      make((10 + v * 11) * (0.35 + big) * loose, () => {
        const u = Math.random() * 2 - 1, out = B.yaw > 0.06 ? 1 : B.yaw < -0.06 ? -1 : Math.sign(u);
        const edge = Math.random() < 0.35;
        B.edge(b, edge ? out * (0.85 + Math.random() * 0.3) : u, 0.25 + Math.random() * 0.8, P);
        P.y = this.world.snow.height(P.x, P.z) + 0.06;
        const side = edge ? out * v * 0.45 : u * 0.4;
        this.spray.emit(P, f.x * v * 0.9 + f.z * side, 0.35 + v * 0.14 + dry * 0.3, f.z * v * 0.9 - f.x * side, 0.12 + s.height * 0.12 + big * 0.10, 0.22, 0.6 + dry * 0.4);
      });
    }
  }

  /** Live grade for the run underneath, and the one-line task. */
  private judge(dt: number): void {
    const m = this.me;
    if (this.who) return this.follow(this.who, dt);
    if (!m) return;
    if ((this.gearWait -= dt) <= 0) this.hud.setGear({
      name: m.name, speed: m.speed * 3.6,
      tools: [...(this.cruise ? [['Holding speed', true] as [string, boolean]] : []), ...(m.tiller ? [['Tiller', m.tiller.on] as [string, boolean]] : []), ...(m.kind === 'sled' ? [] : m instanceof Forklift ? [[m.cargo ? 'Carrying a pallet' : 'Forks up', m.forks > 0.05]] as [string, boolean][] : m.kind === 'mulcher' ? [['Drum', (m as Snowcat).drum] as [string, boolean]] : m.blower ? [['Blower', m.blower.on], ['Lowered', m.blade.isDown], [`Throws ${Math.round(m.blower.far)} m`, m.blower.on]] as [string, boolean][] : [[m.tiller ? 'Blade' : 'Plow', m.blade.isDown] as [string, boolean]]), ...(m.limp ? [[m.fuel <= 0 ? 'Out of fuel' : 'Broken down', true] as [string, boolean]] : []), ...(m.hand ? [['Handbrake', true] as [string, boolean]] : []), ...(m.lights ? [['Lights', true] as [string, boolean]] : [])],
      extra: this.hill.resort.s.off.fuel ? '' : `Fuel ${Math.round(m.fuel * 100)}%`,
    });
    if (this.gearWait <= 0) this.gearWait = 0.1;
    if ((this.scoreWait -= dt) > 0) return;
    this.scoreWait = 0.5;
    if (this.trial && !m.tiller) return;
    const p = m.body.p, r = this.runAt(p.x, p.z);
    if (m.tiller && r && !this.hill.trails.brush(r.id)) {
      const s = this.scores.score(r.id), was = this.scored;
      if (was.id === r.id && was.grade !== s.grade && s.grade !== '-' && s.grade < (was.grade === '-' ? 'Z' : was.grade === 'S' ? '@' : was.grade)) this.hud.toast(`${r.name}: grade ${s.grade}`);
      this.scored = { id: r.id, percent: s.percent, grade: s.grade };
      const t = m.tiller;
      if (!this.trial) this.tally(r.id, r.name, s.percent, GROOM_DONE, s.grade, 0.5, t.on && Math.abs(m.speed) > 0.4);
      const pass = !t.on ? '' : t.fault === 'fast' ? (Math.abs(m.speed) > t.best ? 'Slow down for a better finish' : 'Rough snow, go over it again') : t.fault === 'thin' ? 'Snow is thin here, raise the blade' : t.fault === 'weave' ? 'Hold a straighter line' : t.fault === 'gap' ? 'Leaving a gap between passes' : t.fault === 'overlap' ? 'Overlapping too much' : t.tidy > 12 ? 'Clean so far' : '';
      this.hud.setScore(this.trial ? { run: 'The strip', percent: this.trial.part * 90, grade: '', pass } : { run: r.name, percent: s.percent, grade: s.grade, pass });
    }
    if ((m.kind === 'truck' || m.kind === 'quad') && !this.trial && lotGap(p.x, p.z) <= 0) this.tally('lot', 'The parking lot', lotCleared(this.world.snow), LOT_DONE, '', 0.5, m.blade.working);
    if (m.kind === 'mulcher' && r && (this.hill.trails.brush(r.id) || this.scored.id === r.id)) { const left = this.hill.trails.brush(r.id); this.scored = { id: r.id, percent: 0, grade: '-' }; this.hud.setScore({ run: r.name, percent: this.hill.trails.cleared(r.id) * 100, grade: '-', pass: left ? `${left} trees and bushes left` : 'Every tree is gone', what: 'cleared' }); }
    this.tick();
    this.hud.setTask(this.taskLine());
  }
  /** Speed and snow for whoever is on foot or on snow, a time for each full run, and the task line. */
  private follow(p: Person, dt: number): void {
    const s = p.sim, r = this.runAt(s.p.x, s.p.z), d = this.near.s, L = this.lap;
    if (p.ski) {
      if (r && d < 45 && L.run !== r.id && s.speed > 0.5) { L.run = r.id; L.t = 0; L.top = 0; }
      if (L.run) {
        L.t += dt; L.top = Math.max(L.top, s.speed * 3.6);
        if (r?.id === L.run && d > PATHS[r.id].len - 32 && L.t > 8) {
          const b = this.folk.best.runs, was = b[r.id], t = Math.round(L.t * 10) / 10, clock = `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
          if (!was || t < was) b[r.id] = t;
          this.hud.toast(`${r.name} in ${clock}${was && t < was ? ', your best' : ''}. Top speed ${Math.round(L.top)} km/h`, 6);
          this.sound?.chime(was && t < was ? 4 : 2);
          this.ran.add(r.id); L.run = '';
        }
      }
    }
    if ((this.gearWait -= dt) <= 0) { this.gearWait = 0.12; this.hud.setGear({ name: PERSON_NAME[p.id], speed: s.speed * 3.6, tools: this.torch && !this.hill.hall.on ? [['Headlamp', true]] : [], extra: this.hill.hall.on ? 'In the lodge' : s.feel.name }); }
    if ((this.scoreWait -= dt) > 0) return;
    this.scoreWait = 0.5;
    this.tick();
    this.hud.setTask(this.taskLine());
  }
  /** Runs skied or ridden from top to bottom. */
  private readonly ran = new Set<string>();
  /** A paid job is done: say so properly. */
  paid(c: Contract, v: number, fine: boolean): void {
    const B = this.hill.resort.board.s, early = c.until - this.hill.resort.s.t;
    this.hud.card(about(c).title, [['For', about(c).who], ['Pay', money(c.pay)], ['Bonus', fine ? money(c.bonus) : 'Missed'], ...(early > 0.3 ? [['Time to spare', early > 1.5 ? `${Math.round(early)} hours` : `${Math.round(early * 60)} minutes`] as [string, string]] : []), ['Jobs done', String(B.done)]], money(v), fine);
    this.sound?.chime(fine ? 5 : 3); if (this.settings.rumble) this.input.rumble(0.2, 0.5, 180);
  }
  private tick(): void { if (this.trial) return; const B = this.hill.resort.board, f = this.at === -1 ? null : this.focusOn; if (f) B.at(f.x, f.z); B.check(); for (const j of this.jobs.update(this.facts())) this.hud.toast(`Done: ${j.title}`, 4); }

  /** Trouble first, then the job in hand. */
  private taskLine(): string {
    if (this.trial) return this.trial.def.task;
    const R = this.hill.resort, e = R.s.event, left = e ? Math.max(0, Math.round((e.until - R.s.t) * 60)) : 0, L = this.hill.load;
    if (L?.kind === 'patient') return `Take the skier to the lodge, ${left} minutes left`;
    if (L?.kind === 'car') return e?.paid ? 'Pull the van to the parking lot' : 'Pull the car to the parking lot';
    const J = this.job, m0 = this.me;
    if (L?.kind === 'tower' && J?.kind === 'tower') return `${about(J).title}: ${R.board.state(J).say}`;
    if (L) return L.kind === 'gun' ? 'Yellow shows where the snow lands. It needs a hydrant inside the blue ring' : L.kind === 'hydrant' ? 'The blue ring is as far as its hoses reach' : L.kind === 'tower' ? 'The yellow ring is how far the light reaches' : L.kind in FEATURE ? 'Carry it to its place. Blue fits, yellow does not' : '';
    if (e?.kind === 'rescue') return `Someone is hurt on ${RUNS.find((r) => r.id === e.run)?.name}. Reach them on skis or the snowmobile, ${left} minutes left`;
    if (R.s.lift.fault && R.onHill) return 'The lift has stopped. Walk to the lower station and look';
    if (e?.kind === 'tow') return `A car is stuck on the access road. Tow it with the truck, ${left} minutes left`;
    if (m0 instanceof Forklift && R.s.food?.pallets.length) return this.hill.pallets.held ? 'Set the pallet down at the delivery door behind the lodge' : 'Forks all the way down, drive under the pallet, then lift it';
    if (J) return `${about(J).title}: ${R.board.state(J).say}`;
    return this.jobs.line(this.facts());
  }
  /** The paid job with the nearest deadline that can be worked on now. */
  private get job(): Contract | null { const B = this.hill.resort.board, t = this.hill.resort.s.t; let c: Contract | null = null; for (const o of B.s.on) if (o.from <= t && (!c || o.until < c.until)) c = o; return c; }
  private readonly spot3 = new THREE.Vector3();
  /** Shows the way to whoever or whatever is waiting: a hurt skier first, then the job in hand. */
  private wayTo(): void {
    const R = this.hill.resort, e = R.s.event, J = this.job, L = this.hill.load, now = this.jobs.current(this.me?.kind ?? null)?.id;
    let q: { x: number; z: number; label: string } | null = null;
    const food = this.me instanceof Forklift ? R.s.food?.pallets : undefined;
    if (food?.length) q = this.hill.pallets.held ? { x: DOCK.x, z: DOCK.z, label: 'Delivery door' } : { x: food[0].x, z: food[0].z, label: 'Food pallet' }; else if (L?.kind === 'patient') q = { x: -40, z: 207, label: 'Lodge' }; else if (L?.kind === 'car') q = { x: 96, z: 252, label: 'Parking lot' }; else if (e?.kind === 'rescue') q = { x: e.x, z: e.z, label: 'Hurt skier' }; else if (this.trial) q = this.trial.goal; else if (e?.kind === 'tow') q = { x: e.x, z: e.z, label: e.paid ? 'Van' : 'Stuck car' }; else if (J) { q = R.board.place(J); if (J.kind === 'tower' && L?.uid !== J.uid) { const o = R.s.towers.find((w) => w.uid === J.uid); if (o && Math.hypot(o.x - J.x!, o.z - J.z!) > 11) q = { x: o.x, z: o.z, label: 'Light tower' }; } }
    // in the first jobs the way to Lantern and to the lot is pointed out too, until the player is there
    if (!q && !this.trial && this.me) {
      const { x, z } = this.me.body.p;
      if ((now === 'drive' || now === 'tools' || now === 'pass' || now === 'groom') && this.me.tiller && this.runAt(x, z)?.id !== 'green') q = { ...FOOT, label: 'Lantern' };
      else if (now === 'lot' && (this.me.kind === 'truck' || this.me.kind === 'quad') && lotGap(x, z) > 0) q = { x: LOT.x, z: LOT.z, label: 'Parking lot' };
    }
    const at = this.at === -1 ? this.camera.position : this.focusOn, far = q ? Math.hypot(q.x - at.x, q.z - at.z) : 0;
    if (!q || far < 7 || this.photo || (!this.settings.markers && !this.trial)) { this.hud.point(null); return; }
    const v = this.spot3.set(q.x, this.world.snow.height(q.x, q.z) + 2.6, q.z).project(this.camera), behind = v.z > 1;
    let x = v.x * (behind ? -1 : 1), y = v.y * (behind ? -1 : 1);
    const out = behind || Math.abs(x) > 0.94 || Math.abs(y) > 0.72;
    let turn: number | null = null;
    if (out) { if (behind) y = Math.min(y, -0.2); const k = 1 / Math.max(Math.abs(x) / 0.6, Math.abs(y) / 0.6, 1e-3); turn = Math.atan2(x, y) + Math.PI; x *= k; y *= k; }
    this.hud.point({ x: (x + 1) / 2, y: (1 - y) / 2, turn, label: q.label, far: `${far < 100 ? Math.round(far) : Math.round(far / 10) * 10} m` });
  }
  /** What the job list needs to know. */
  facts(): Facts {
    const m = this.me, cat = m?.tiller ? m : this.machines[0], R = this.hill.resort, S = R.s, s = this.scores.score('green'), p = cat.body.p;
    return {
      machine: m ? m.kind : (this.who?.id ?? null), gun: S.guns.some((g) => (g.on || g.auto) && !!R.hydrantFor(g.x, g.z)), season: S.phase !== 'before' || S.year > 0, opens: R.clock(R.hours.open), shuts: R.clock(R.hours.shut), park: S.park?.items.filter((o) => shapeOf(this.world.snow, o) > 0.8).length ?? 0, peak: !!S.peak, hauled: !!S.trailer.on && S.trailer.deck.length > 0, chef: !!S.food?.chef, brought: (S.food?.brought ?? 0) > 0, pallet: !!S.food?.pallets.length, lifted: !!this.hill.pallets.held, guests: S.total, reports: S.reports.length + S.history.length, crew: S.hired.length > 0, rented: S.rigs.some((g) => !!g.rent) || S.guns.some((g) => !!g.rent) || S.towers.some((g) => !!g.rent), runs: Math.max(S.runs.filter((id) => !this.hill.trails.brush(id)).length, 1), clearing: Math.max(this.hill.trails.cleared('blue'), this.hill.trails.cleared('black')) * 100, evening: S.evening, loan: S.loan, stars: S.stars, ran: this.ran.size, onTop: this.lap.run !== '', trick: this.landed, away: Math.hypot(p.x - PARKING.cat[0], p.z - PARKING.cat[1]), tiller: !!m?.tiller?.on, blade: !!m?.blade.isDown,
      onLantern: !!m && this.runAt(m.body.p.x, m.body.p.z)?.id === 'green', streak: cat.tiller?.streak ?? 0, groomed: s.percent, grade: s.grade, lot: lotCleared(this.world.snow),
    };
  }

  private wasDark = false;
  private sync(dt: number): void {
    const dark = this.world.sky.elevation;
    // lamps come on at dusk and go off at sunrise; the quick wheel overrides until the next change
    if (this.playing && dark < 1 !== this.wasDark) { this.wasDark = dark < 1; if (this.me) this.me.lights = this.wasDark; this.torch = this.wasDark; }
    const eye = this.camera.position;
    let other = -1, close = 900;
    this.rolls.forEach((r) => { r.mesh.visible = false; });
    let merged = false;
    this.machines.forEach((m, k) => {
      const v = this.views[k], b = m.blade, s = this.world.snow, d = m.body.p.distanceToSquared(eye);
      v.root.visible = k === this.at || d < 1500 * 1500;
      if (!v.root.visible) return;
      const edge = b.shown(m.body, s);
      v.sync(m, dt, edge);
      // nobody is using it and it is not right beside the camera: draw the merged copy
      let c = this.shells.get(v);
      if (!c) this.shells.set(v, (c = new Shell(v)));
      const pose = b.set * 7 + b.yaw * 3 + (m.tiller?.drop ?? 0) + edge * 0.01;
      const busy = k === this.at || !!this.hill.taken(k) || Math.abs(m.speed) > 0.05 || Math.abs(pose - c.pose) > 0.004;
      if (busy) { c.still = 0; c.pose = pose; c.touch(); } else c.still += dt;
      const far = !busy && c.still > 0.7 && d > (c.on ? 100 : 144);
      if (!far) c.show(false);
      else { const thin = d > (c.thin ? 62 * 62 : 68 * 68), cold = c.cold(thin); if (!cold || !merged) { merged ||= cold; c.show(true, thin); } }
      const roll = k === this.at ? this.rolls[0] : k === this.before ? this.rolls[1] : null;
      if (roll && m.kind !== 'sled' && m.kind !== 'mulcher' && m.kind !== 'forklift' && m.kind !== 'blower') { roll.mesh.visible = true; roll.update(dt, b, m.body, edge); }
      glow(v, m.lights && (k === this.at || !!this.hill.taken(k)));
      if (k !== this.at && d < close) { close = d; other = k; }
      if (k === this.at || (this.at < 0 && !k)) {
        const F = this.world.fine, l = b.edge(m.body, 1, 0, this.tmp), lx = l.x, lz = l.z, r = b.edge(m.body, -1, 0, this.tmp), d = Math.hypot(lx - r.x, lz - r.z) || 1;
        F.bladeHalf.value = b.heap > 0.02 ? d / 2 : -1;
        this.world.ground.work(b.heap > 0.02 && !!this.me ? b.edge(m.body, 0, 0.3, this.edgeAt) : null);
        F.blade.value.set((lx + r.x) / 2, (lz + r.z) / 2, -(lz - r.z) / d, (lx - r.x) / d);
      }
    });
    if (this.me) this.world.trees.part(0, this.me);
    if (other >= 0) this.world.trees.part(1, this.machines[other]);
    const p = this.playing ? this.who : null, on = p ? this.torch : this.at >= 0 && this.machines[this.at].lights;
    if (p) {
      const s = p.sim.p;
      this.world.trees.person(0, s.x, s.z, p.yaw);
      this.headlamp.position.copy(p.mid); this.headlamp.quaternion.setFromAxisAngle(this.headlamp.up, p.yaw);
    }
    this.folk.sync(dt, p, this.here, this.camera.position, this.rcam.inside, this.rcam.hidden, this.playing);
    this.rig.set(on, !!p);
    this.rig.inside = !!this.me && this.views[this.at].views[this.me.view]?.kind === 'cab';
    if (on) this.rig.follow();
    (this.spray.lamp as any).value = on && dark < 2 ? 1 : 0;
  }

  private shapes: ShapeView | null = null;
  /** The solid shapes round you, when they are switched on in Settings. */
  private outline(): void {
    if (!this.settings.shapes) { if (this.shapes) this.shapes.lines.visible = false; return; }
    if (!this.shapes) { this.shapes = new ShapeView((x, z) => this.world.snow.height(x, z)); this.world.scene.add(this.shapes.lines); }
    const p = this.at === -1 ? this.camera.position : this.focusOn, me = this.me, H = this.hill.haul, near = (m: Machine) => Math.hypot(m.body.p.x - p.x, m.body.p.z - p.z) < 60;
    this.shapes.update(this.ob.near(p.x, p.z, 40), [...this.ob.boxes(p.x, p.z, []), ...H.trailer.solids()], this.machines.filter((m) => m !== me && near(m)).flatMap((m) => [...m.solids()]), me ? me.solids() : []);
  }

  protected place(dt: number): void {
    const live = !this.menus.open, m = this.me;
    this.sync(live ? dt : 0);
    this.outline();
    if (m) {
      this.mcam.tow = this.hill.haul.s.on === m.id ? 7.5 : this.hill.tow && this.hill.load?.kind !== 'gun' ? 4.5 : this.hill.tow ? 2.5 : 0;
      if (live) this.mcam.update(dt, this.camera, m, this.views[this.at], this.input, this.settings);
      this.focus.copy(m.body.p);
    } else if (this.who) {
      const p = this.who, s = p.sim.p;
      if (live) this.rcam.update(dt, this.camera, p, this.input, this.settings, this.ob.hall ? NO_WALLS : this.parked(s.x, s.z, 24));
      this.focus.copy(s);
    } else {
      this.fly.apply(this.camera);
      this.focus.copy(this.camera.position);
    }
  }
  private held = NaN;
  /** How close the lift's rope is to the listener, 0 to 1. */
  private nearLift(): number {
    const c = this.camera.position, [ax, az] = LIFT.bottom, [bx, bz] = LIFT.top, ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((c.x - ax) * ex + (c.z - az) * ez) / (ex * ex + ez * ez)));
    return Math.max(0, 1 - Math.hypot(c.x - ax - ex * t, c.z - az - ez * t) / 85) ** 2;
  }
  private readonly edgeAt = new THREE.Vector3();
  private hear(dt: number): void {
    if (this.sound) { const A = this.world.air; this.sound.storm = this.playing ? A.wind * (0.5 + A.gust * 0.5) + A.snow * 0.35 : 0; this.sound.rain = this.playing ? A.rain : 0; this.sound.hiss = this.playing ? this.hill.hiss : 0; this.sound.lift = this.playing ? this.nearLift() : 0; this.sound.turning = this.world.base.ropeSpeed; this.sound.night = this.playing && this.world.sky.elevation < -8 && A.wind < 0.4 && A.snow < 0.1 && A.rain < 0.1; this.sound.calm = 1 - Math.min(1, A.snow * 0.9 + A.wind * 0.5); }
    const m = this.playing ? this.me : null, n = this.noise;
    if (m) {
      n.kind = m.kind === 'mulcher' ? 'cat' : m.kind; n.big = m.kind === 'blower' ? m.size : 1; n.rpm = m.rpm; n.strain = m.strain; n.speed = m.speed;
      n.fan = m.blower ? m.blower.spin : 0; n.flow = m.blower ? Math.min(1, m.blower.flow / (m.blower.spec.swallow * 0.74)) * m.blower.spin : 0;
      n.tiller = m instanceof Snowcat && m.kind === 'mulcher' ? m.spin * 0.9 : m.tiller ? m.tiller.drop * (m.tiller.on ? 1 : 0) : 0;
      n.blade = m.blade.working ? Math.min(1, Math.abs(m.speed) / 3) * (0.45 + 0.55 * Math.min(1, m.blade.heap / m.blade.spec.height)) : 0;
      // cylinders are moving when the blade or tiller is on its way somewhere
      const b = m.blade, at = b.set + b.yaw + (m.tiller?.drop ?? 0) + (m instanceof Forklift ? m.forks : 0), moved = dt > 0 && !Number.isNaN(this.held) ? Math.abs(at - this.held) / dt : 0;
      this.held = at;
      n.hydraulic += (Math.min(1, moved * 5) - n.hydraulic) * Math.min(1, dt * 14);
      let slip = 0;
      for (const s of m.body.slip) slip = Math.max(slip, Math.abs(s));
      n.slip = Math.min(1, Math.max(0, slip - 0.6) / 3);
      n.inside = this.views[this.at].views[m.view].kind === 'cab' ? 1 : 0;
      n.reverse = this.settings.beeper && m.kind !== 'sled' && m.kind !== 'quad' && m.speed < -0.25;
    }
    const p = this.playing ? this.who : null, r = this.rush;
    if (p) {
      const s = p.ski, F = p.sim.feel;
      r.speed = p.sim.speed; r.soft = F.soft; r.ice = F.ice; r.groomed = F.groomed; r.rough = F.rough; r.board = p.id === 'board'; r.foot = !s;
      r.cut = s?.cut ?? 0; r.skid = Math.min(1, (s?.skid ?? 0) / 4); r.brake = s ? Math.max(s.controls.brake, s.down >= 0 ? 1 : 0) : 0; r.air = s?.air ? 1 : 0;
    }
    this.sound?.update(dt, m ? n : null, this.camera.position.y, this.menus.open, p ? r : null);
  }
  private fade(dt: number): void {
    const f = this.pipe.fade as any;
    if (this.swap) {
      this.swap.t += dt;
      f.value = Math.min(1, this.swap.t / 0.13);
      if (this.swap.t > 0.15) { const { to, then } = this.swap; if (this.at !== to && this.at !== -1) this.before = this.at; this.at = to; this.swap = null; this.held = NaN; this.leaving = false; if (to >= 0) this.lastRig = this.machines[to]?.id ?? ''; then?.(); this.mcam.reset(); this.rcam.reset(); this.select(); this.hints(); }
    } else f.value = Math.max(0, f.value - dt / 0.22);
    if (this.flash > 0) { this.flash -= dt * 3; this.pipe.fade && (f.value = Math.max(f.value, this.flash * 0.8)); }
  }
}
