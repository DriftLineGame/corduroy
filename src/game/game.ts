import * as THREE from 'three/webgpu';
import { Btn, Input } from '../input/input';
import { Pipeline } from '../render/pipeline';
import { Guard } from '../render/guard';
import { QUALITY, type Preset, type Quality } from '../render/quality';
import type { Wall } from '../world/solids';
import { PARKING, PATHS, RUNS, nearest, type Near } from '../world/layout';
import { RunScorer, packSnow, unpackSnow } from '../world/snow';
import { Clock, temperature } from './clock';
import { FlyCam } from './flycam';
import { MachineCam } from './machinecam';
import { Obstacles } from './obstacles';
import { Perf } from './perf';
import { snowKind } from '../sim/tools';
import { SLOTS, VERSION, decode, store, type SaveData, type SlotId, type SlotInfo } from './save';
import { saveSettings, type Settings } from './settings';
import { World } from './world';
import { titleSet, titleView } from './titlescene';
import { DebugBar } from '../ui/debug';
import { Hud } from '../ui/hud';
import { HillMap, type Pin } from '../ui/map';
import { Menus, button } from '../ui/menu';
import { Wheel, type WheelItem } from '../ui/wheel';
import { dialog, pressScreen, sheet, titleScreen, type Tab } from '../ui/screens';
import { JobList, type Facts } from './jobs';
import { Snowcat, Truck, lotCleared, type Machine } from '../sim/machines';
import { SnowcatModel } from '../vehicles/snowcatmodel';
import { TruckModel } from '../vehicles/truckmodel';
import { LampRig, glow } from '../vehicles/lamprig';
import type { MachineView } from '../vehicles/view';
import { Spray } from '../render/spray';
import { SnowRoll } from '../render/roll';
import { Sound, type MachineSound } from '../audio/sound';

const AUTOSAVE = 180;
export const RELOAD = 'corduroy.reload';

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
  readonly hud = new Hud();
  readonly wheel = new Wheel();
  readonly menus: Menus;
  readonly q: Quality;
  map!: HillMap;
  machines: Machine[] = [];
  views: MachineView[] = [];
  /** Index of the machine being driven, or -1 for the fly camera. */
  at = -1;
  playing = false;
  slot: SlotId = '1';
  name = 'Tideline';
  playSeconds = 0;
  sound: Sound | null = null;
  private readonly noise: MachineSound = { kind: 'cat', rpm: 0, strain: 0, speed: 0, tiller: 0, blade: 0, slip: 0, hydraulic: 0, inside: 0 };
  private rig!: LampRig;
  private spray!: Spray;
  private rolls: SnowRoll[] = [];
  private scoreWait = 0;
  private gearWait = 0;
  private scored: { id: string; percent: number; grade: string } = { id: '', percent: 0, grade: '-' };
  private readonly tmp = new THREE.Vector3();
  private readonly boxes: Wall[] = [];
  private asked = false;
  private pipe!: Pipeline;
  private readonly bar: DebugBar;
  private last = 0;
  private sinceSave = 0;
  private lost = false;
  private preset: Preset | null = null;
  private envWait = 0;
  private swap: { t: number; to: number } | null = null;
  private titleT = 0;
  /** Size and sharpness the picture was last made for. */
  private readonly shape = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly near: Near = { d: 0, s: 0, side: 0, i: 0 };
  private busy = false;

  constructor(readonly renderer: THREE.WebGPURenderer, readonly input: Input, readonly settings: Settings, ui: HTMLElement) {
    this.q = QUALITY[settings.preset ?? 'medium'];
    this.menus = new Menus(input);
    this.bar = new DebugBar((renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2');
    ui.append(this.hud.el, this.wheel.el, this.menus.root, this.bar.el);
    this.hud.el.style.display = 'none';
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

  async build(say: (s: string) => void): Promise<void> {
    say('Loading the mountain');
    await this.world.build(this.renderer, this.camera, this.q);
    this.map = new HillMap(this.world);
    await this.addMachines();
    this.pipe = new Pipeline(this.renderer, this.world.scene, this.camera, this.q);
    this.resize();
    if (this.perf.pin < 0) return;
    say('Warming up');
    // draw a few very different views now, so the first look around in play does not stutter
    for (const [p, l] of [[[56, 6, 196], [28, 2, 236]], [[-6, 14, 150], [-20, 60, -80]], [[190, 120, 430], [-30, 80, -90]]] as [number[], number[]][]) {
      this.camera.position.fromArray(p);
      this.camera.lookAt(l[0], l[1], l[2]);
      this.draw(0.016);
      await this.gpu();
    }
  }

  private async addMachines(): Promise<void> {
    const w = this.world, snow = w.snow;
    this.machines = [new Snowcat(snow), new Truck(snow)];
    this.views = [await SnowcatModel.create(), await TruckModel.create()];
    this.rig = new LampRig(this.q);
    this.spray = new Spray(w.sky);
    this.rolls = this.machines.map(() => new SnowRoll(w.sky, w.detail));
    w.scene.add(...this.views.map((v) => v.root), ...this.rolls.map((r) => r.mesh), this.spray.mesh);
    this.parkAll();
    this.rig.attach(this.views[0]);
    this.sync(0.016);
  }
  private parkAll(): void {
    for (const m of this.machines) {
      m.place(...PARKING[m.id]);
      m.blade.load = 0; m.blade.yaw = 0; m.blade.goal = m.blade.set = m.blade.spec.up;
      if (m.tiller) { m.tiller.on = false; m.tiller.drop = 0; m.tiller.tidy = m.tiller.streak = 0; }
      m.lights = false; m.hand = true; m.view = 0; m.fuel = 0.82;
      Object.assign(m.controls, { throttle: 0, brake: 0, steer: 0, lift: 0, angle: 0 });
    }
  }
  get driving(): Machine['id'] | null { return this.me?.id ?? null; }
  private get me(): Machine | null { return this.at < 0 ? null : this.machines[this.at]; }

  // ------------------------------------------------------------------ picture
  private dpr(): number { return Math.min(devicePixelRatio || 1, this.q.maxPixelRatio); }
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
    if (this.envWait <= 0 || Math.abs(w.hour - this.clock.hour) > 0.2 || w.day !== this.clock.day) { this.envWait = 0.25; w.setTime(this.clock.hour, this.clock.day); }
    this.renderer.toneMappingExposure = w.sky.exposure;
    w.update(this.renderer, this.camera, this.focus, dt);
    this.pipe.render();
  }

  private titleCam(dt: number): void {
    this.titleT += dt;
    titleView(this.world, this.camera, this.titleT);
    this.focus.copy(this.camera.position);
    if (this.views.length) this.sync(0);
  }

  // ------------------------------------------------------------------ flow
  async start(): Promise<void> {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
    this.stage();
    const again = sessionStorage.getItem(RELOAD);
    sessionStorage.removeItem(RELOAD);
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
      try { this.sound = new Sound(new AudioContext({ latencyHint: 'interactive' })); this.sound.volumes(this.settings); } catch (e) { console.warn('No sound:', e); return; }
      this.menus.onMove = () => this.sound!.move();
      this.menus.onPick = () => this.sound!.pick();
      // a controller press does not always count as permission for sound, but a tap or key does
      for (const k of ['pointerdown', 'keydown', 'touchend']) addEventListener(k, () => this.sound!.start());
    }
    this.sound.start();
  }

  async title(): Promise<void> {
    this.playing = false;
    this.hud.el.style.display = 'none';
    this.stage();
    let saves: SlotInfo[] = [];
    try { saves = await store.list(); } catch (e) { console.warn(e); }
    this.menus.clear();
    this.menus.push({ ...titleScreen(this, saves), shown: () => this.settle() });
  }

  /** Dress the mountain for the title: a fresh corduroy strip with the cat at work on it. */
  private stage(): void {
    const w = this.world;
    w.snow.reset(); w.clearMarks();
    this.clock.day = 14; this.clock.hour = 8.75;
    this.parkAll();
    this.at = 0;
    titleSet(w, this.machines[0]);
    this.rig.attach(this.views[0]);
    this.timeJumped();
  }

  newGame(saves: SlotInfo[]): void {
    const free = SLOTS.find((s) => !saves.some((x) => x.id === s));
    const go = (id: SlotId) => {
      this.slot = id;
      this.name = `Tideline ${id}`;
      this.playSeconds = 0;
      this.world.snow.reset();
      this.world.clearMarks();
      this.clock.day = 14; this.clock.hour = 6.6; this.clock.speed = 12;
      this.freshStart();
      this.jobs.load();
      this.enter();
    };
    if (free) return go(free);
    this.menus.push(dialog('All five slots are full', 'Pick one to replace. It is only overwritten when you save.', [...SLOTS.map((s) => button(`Slot ${s}`, () => go(s))), button('Cancel', () => this.menus.pop())], () => this.menus.pop()));
  }
  private freshStart(): void { this.fly.set([56, 7, 196, -0.4, -0.06]); this.at = this.machines.length ? 0 : -1; this.parkAll(); this.scored.id = ''; }

  private enter(): void {
    this.menus.clear();
    this.playing = true;
    this.sinceSave = 0;
    this.hud.el.style.display = '';
    this.input.flush();
    this.timeJumped();
    this.mcam.reset();
    this.wakeSound();
    this.select();
    this.sync(0.016);
    this.hints();
    this.hud.poke();
    if (this.sound && !this.sound.running && !this.asked) { this.asked = true; setTimeout(() => { if (!this.sound!.running) this.hud.toast('Tap the screen once to turn on sound', 6); }, 900); }
  }
  /** Lamps and sound follow the machine in use. */
  private select(): void {
    const v = this.views[this.at];
    if (v) this.rig.attach(v);
    if (v) this.machines[this.at].lights = this.world.sky.elevation < 1;
  }
  protected hints(): void {
    const m = this.me;
    if (m) return this.hud.hints([[['r2'], 'Go'], [['l2'], 'Brake, reverse'], ...(m.tiller ? [[['cross'], 'Tiller'], [['square'], 'Blade']] : [[['cross'], 'Plow']]) as any, [['dpadv'], 'Raise, lower'], [['r3'], 'View'], [['r1'], 'Next machine'], [['circle'], 'Hold for more']]);
    this.hud.hints([[['lstick'], 'Move'], [['rstick'], 'Look'], [['r2', 'l2'], 'Rise and sink'], [['r1'], 'Back to a machine']]);
  }

  pause(tab?: Tab): void {
    if (!this.playing || this.menus.open) return;
    this.wheel.hide();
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
    this.hud.always = this.settings.hud === 'always';
    this.sound?.volumes(this.settings);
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
    if (this.playing) { if (!(await this.save('auto', !picture, picture)) && picture) return; sessionStorage.setItem(RELOAD, 'game'); } else sessionStorage.setItem(RELOAD, 'title');
    location.reload();
  }

  // ------------------------------------------------------------------ saves
  snapshot(): SaveData {
    const groomed: Record<string, { percent: number; grade: string }> = {};
    for (const r of RUNS) { const s = this.scores.score(r.id); groomed[r.id] = { percent: Math.round(s.percent * 10) / 10, grade: s.grade }; }
    const marks = this.world.log.pack();
    return {
      head: {
        format: 'corduroy', version: VERSION, name: this.name, slot: this.slot, saved: Date.now(), playSeconds: Math.round(this.playSeconds), day: this.clock.day, hour: this.clock.hour, speed: this.clock.speed,
        cash: 0, stars: 0, camera: this.fly.get(), current: this.at < 0 ? 'fly' as const : this.machines[this.at].id, machines: this.machines.map((m) => m.save()), cleared: 0, groomed, jobs: this.jobs.save(),
      },
      blocks: { ...packSnow(this.world.snow), marks: new Uint8Array(marks.buffer, marks.byteOffset, marks.byteLength) },
    };
  }
  restore(s: SaveData): void {
    const hd = s.head, w = this.world;
    if (s.blocks.depth) unpackSnow(w.snow, s.blocks); else w.snow.reset();
    w.clearMarks();
    if (s.blocks.marks) w.log.unpack(new Int16Array(s.blocks.marks.slice().buffer));
    w.stamps.invalidate();
    this.clock.day = hd.day; this.clock.hour = hd.hour; this.clock.speed = hd.speed;
    this.name = hd.name; this.slot = hd.slot; this.playSeconds = hd.playSeconds;
    this.freshStart();
    this.jobs.load(hd.jobs);
    this.fly.set(hd.camera);
    for (const m of hd.machines) this.machines.find((x) => x.id === m.id)?.load(m);
    this.at = this.machines.length ? this.machines.findIndex((m) => m.id === hd.current) : -1;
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
    if (this.busy) return false;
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
  private async autosave(): Promise<void> { if (!this.busy) await this.save('auto', true); }
  async loadSlot(id: SlotId): Promise<void> {
    try {
      const s = await store.get(id);
      if (!s) throw new Error('That slot is empty.');
      this.restore(s);
      this.enter();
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
  timeJumped(): void { this.world.setTime(this.clock.hour, this.clock.day); this.world.tex.updateShadow(this.world.sky.lightDir.value, 1e9); this.showClock(); }
  private showClock(): void {
    const rate = this.clock.running(this.moving, this.settings.slowClock);
    this.hud.setClock(this.clock.time, this.clock.date, this.temp, rate === 12 ? '' : rate === 1 ? ', real time' : `, ${rate}x`);
  }
  private get moving(): boolean { return this.at >= 0 && Math.abs(this.machines[this.at].speed) > 0.3; }
  get temp(): number { return temperature(this.clock.day, this.clock.hour); }

  pins(): Pin[] {
    const c = this.camera, out: Pin[] = this.machines.map((m, i) => ({ x: m.body.p.x, z: m.body.p.z, heading: m.body.heading, label: m.name.replace('Old ', ''), me: i === this.at }));
    if (this.at < 0) { const d = c.getWorldDirection(new THREE.Vector3()); out.push({ x: c.position.x, z: c.position.z, heading: Math.atan2(d.x, d.z), label: 'Camera', me: true }); }
    return out;
  }

  /** The run under a point, or null. */
  runAt(x: number, z: number): (typeof RUNS)[number] | null {
    for (const r of RUNS) { nearest(PATHS[r.id], x, z, this.near); if (this.near.d < r.width / 2 + 3) return r; }
    return null;
  }

  private machineItems(): WheelItem[] {
    const m = this.me, v = this.views[this.at];
    if (!m) return [{ label: 'Back to a machine', run: () => this.go(0) }];
    return [
      { label: 'Lights', state: () => (m.lights ? 'On' : 'Off'), run: () => { m.lights = !m.lights; } },
      { label: 'Wipers', state: () => (v.wipers ? 'On' : 'Off'), run: () => { v.wipers = !v.wipers; } },
      { label: 'Fly camera', run: () => this.go(-1) },
      { label: 'Reset vehicle', state: () => 'Costs 10 minutes', run: () => this.unstick() },
    ];
  }
  private unstick(): void {
    this.me!.reset();
    this.clock.add(1 / 6);
    this.timeJumped();
    this.mcam.reset();
    this.hud.toast('Back on open snow. 10 minutes passed.');
  }
  /** Fade across to another machine, or to the fly camera with -1. */
  go(to: number): void {
    if (this.swap || to === this.at) return;
    const m = this.me;
    if (m) { m.hand = true; Object.assign(m.controls, { throttle: 0, brake: 0, steer: 0, lift: 0, angle: 0 }); }
    if (to < 0) {
      const c = this.camera, e = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ');
      this.fly.set([c.position.x, c.position.y + 0.6, c.position.z, e.y, e.x]);
    }
    this.swap = { t: 0, to };
  }

  protected wheelItems(): WheelItem[] {
    return [
      { label: 'Clock speed', state: () => (this.clock.speed === 1 ? 'Real time' : `${this.clock.speed}x`), run: () => { this.clock.cycle(); this.showClock(); this.hud.poke(); } },
      { label: 'To do', run: () => this.pause('To do') },
      { label: 'Map', run: () => this.pause('Map') },
      ...this.machineItems(),
    ];
  }

  // ------------------------------------------------------------------ frame
  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const raw = now - this.last;
    this.last = now;
    if (raw > 0) this.perf.frame(raw);
    const dt = Math.min(0.066, Math.max(0.001, raw / 1000)), i = this.input;
    i.poll(dt);
    if (this.menus.open) this.menus.update(dt);
    else if (this.playing) this.play(dt);
    this.hud.el.style.display = this.playing && !this.menus.open ? '' : 'none';
    if (this.playing) this.place(dt); else this.titleCam(dt);
    this.fade(dt);
    this.hear(dt);
    if (this.perf.pin >= 0) this.draw(dt);
    if (this.perf.adapt(dt, this.settings.dynamicRes)) this.resize();
    const info = this.renderer.info.render as any;
    this.bar.update(dt, this.settings.debug, this.perf, info.drawCalls, info.triangles, (this.dpr() * this.perf.scale).toFixed(2), this.clock.time);
  };

  private play(dt: number): void {
    const i = this.input;
    this.playSeconds += dt;
    if (this.wheel.open) this.wheel.update(i, i.device === 'pad' ? Btn.Circle : Btn.Wheel);
    else if (i.pressed(Btn.Options)) return this.pause();
    else if (i.device === 'pad' ? i.heldLong(Btn.Circle) : i.pressed(Btn.Wheel)) this.wheel.show(this.wheelItems());
    this.clock.advance(dt, this.clock.running(this.moving, this.settings.slowClock));
    this.showClock();
    if (this.at < 0) { this.hud.setGear(null); this.hud.setTask(''); }
    this.step(dt);
    this.hud.update(dt);
    if ((this.sinceSave += dt) > AUTOSAVE) { this.sinceSave = 0; void this.autosave(); }
  }

  // ------------------------------------------------------------------ machines
  protected step(dt: number): void {
    const i = this.input, m = this.me, free = !this.wheel.open;
    if (!this.swap && free) {
      if (this.at < 0) {
        this.fly.update(dt, i, this.settings);
        if (i.device === 'pad' ? i.pressed(Btn.R1) || i.pressed(Btn.L1) : i.number()) this.go(i.device === 'pad' ? 0 : i.number() - 1);
      } else {
        const n = this.machines.length;
        if (i.pressed(Btn.R1)) this.go((this.at + 1) % n);
        else if (i.pressed(Btn.L1)) this.go((this.at + n - 1) % n);
      }
    }
    if (m) this.operate(m, free && !this.swap);
    this.simulate(dt);
    this.judge(dt);
  }

  private operate(m: Machine, ok: boolean): void {
    const i = this.input, c = m.controls;
    if (!ok) { c.throttle = c.brake = c.steer = c.lift = c.angle = 0; return; }
    c.throttle = i.throttle; c.brake = i.brake; c.steer = i.left.x;
    c.lift = (i.held(Btn.Up) ? 1 : 0) - (i.held(Btn.Down) ? 1 : 0);
    c.angle = (i.held(Btn.Left) ? 1 : 0) - (i.held(Btn.Right) ? 1 : 0);
    // touching the pedals releases the brake, so nobody sits wondering why it will not move
    if (m.hand && (c.throttle > 0.1 || c.brake > 0.1)) m.hand = false;
    if (i.tapped(Btn.Circle)) { m.hand = !m.hand; this.hud.poke(); }
    if (i.pressed(Btn.Cross)) { if (m.tiller) m.tiller.on = !m.tiller.on; else m.blade.toggle(); }
    if (i.pressed(Btn.Square) && m.tiller) m.blade.toggle();
    if (i.pressed(Btn.R3)) { m.view = (m.view + 1) % this.views[this.at].views.length; this.mcam.reset(); }
  }

  private simulate(dt: number): void {
    const n = Math.max(1, Math.ceil(dt / (1 / 120) - 1e-6)), h = dt / n, log = this.world.log;
    this.machines.forEach((m, k) => {
      // parked machines sleep until something moves them
      if (k !== this.at && m.hand && m.body.v.lengthSq() < 0.0004 && m.body.w.lengthSq() < 0.0004 && Math.abs(m.blade.goal - m.blade.set) < 0.001) return;
      const p = m.body.p, posts = this.ob.near(p.x, p.z, 7);
      this.boxes.length = 0;
      for (const w of this.ob.walls) if (Math.hypot(w.x - p.x, w.z - p.z) < 26) this.boxes.push(w);
      for (const o of this.machines) if (o !== m && o.body.p.distanceToSquared(p) < 200) this.boxes.push(...o.solids());
      let hit = 0;
      for (let s = 0; s < n; s++) {
        m.step(h);
        hit = Math.max(hit, m.collide(posts, this.boxes));
        m.work(log, this.temp);
        if (m.tiller?.chime) this.clean(m.tiller.streak);
      }
      if (k === this.at) {
        if (hit > 0.7) { this.sound?.thump(hit / 4); if (this.settings.rumble) this.input.rumble(Math.min(1, hit / 4), 0.3, 160); }
        this.shakePad(m, dt);
      }
    });
    if (this.me) this.throwSnow(this.me, dt);
    this.spray.update(dt);
  }
  private rumbleWait = 0;
  private shakePad(m: Machine, dt: number): void {
    if (!this.settings.rumble || (this.rumbleWait -= dt) > 0) return;
    this.rumbleWait = 0.18;
    const load = (m.tiller?.on ? m.tiller.effort * 0.10 : 0) + (m.blade.working ? 0.14 : 0) + Math.max(0, m.strain - 0.6) * 0.2;
    if (load > 0.05) this.input.rumble(load * 0.6, load, 200);
  }
  private clean(streak: number): void {
    this.sound?.chime(streak);
    if (this.settings.rumble) this.input.rumble(0, 0.35, 120);
    this.hud.toast(streak > 1 ? `Clean pass, ${streak} in a row` : 'Clean pass');
  }

  private throwSnow(m: Machine, dt: number): void {
    const b = m.body, v = Math.abs(m.speed), f = b.forward, P = this.tmp;
    b.axes();
    const make = (rate: number, fn: () => void) => { let k = rate * dt; while (Math.random() < k) { fn(); k -= 1; } };
    const deep = Math.min(1, m.surface.sink(b.p.x, b.p.z) * 9 + 0.15);
    if (m.tiller) {
      if (m.tiller.drop > 0.9 && v > 0.5) make(26, () => { b.at((Math.random() * 2 - 1) * m.tiller!.half * 0.95, 0.25, -4.3, P); this.spray.emit(P, -f.x * 1.2, 0.8, -f.z * 1.2, 0.30, 0.17, 0.9); });
      make(v * 4 * deep, () => { b.at(Math.random() < 0.5 ? 1.4 : -1.4, 0.35, -2.4, P); this.spray.emit(P, -f.x * v * 0.5, 1.3, -f.z * v * 0.5, 0.22, 0.24, 0.8); });
    } else make(v * 3 * deep, () => { b.at(Math.random() < 0.5 ? 0.85 : -0.85, 0.15, -2.0, P); this.spray.emit(P, -f.x * v * 0.3, 0.9 + v * 0.08, -f.z * v * 0.3, 0.22, 0.22, 0.8); });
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
    if (!m) return;
    if ((this.gearWait -= dt) <= 0) this.hud.setGear({
      name: m.name, speed: m.speed * 3.6,
      tools: [...(m.tiller ? [['Tiller', m.tiller.on] as [string, boolean]] : []), [m.tiller ? 'Blade' : 'Plow', m.blade.isDown], ...(m.hand ? [['Handbrake', true] as [string, boolean]] : []), ...(m.lights ? [['Lights', true] as [string, boolean]] : [])],
      extra: '',
    });
    if (this.gearWait <= 0) this.gearWait = 0.1;
    if ((this.scoreWait -= dt) > 0) return;
    this.scoreWait = 0.5;
    const p = m.body.p, r = this.runAt(p.x, p.z);
    if (m.tiller && r && !r.overgrown) {
      const s = this.scores.score(r.id), was = this.scored;
      if (was.id === r.id && was.grade !== s.grade && s.grade !== '-' && s.grade < (was.grade === '-' ? 'Z' : was.grade === 'S' ? '@' : was.grade)) this.hud.toast(`${r.name}: grade ${s.grade}`);
      this.scored = { id: r.id, percent: s.percent, grade: s.grade };
      const t = m.tiller;
      const pass = !t.on ? '' : t.fault === 'fast' ? (Math.abs(m.speed) > t.best ? 'Slow down for a better finish' : 'Rough snow, go over it again') : t.fault === 'thin' ? 'Snow is thin here, raise the blade' : t.fault === 'weave' ? 'Hold a straighter line' : t.fault === 'gap' ? 'Leaving a gap between passes' : t.fault === 'overlap' ? 'Overlapping too much' : t.tidy > 12 ? 'Clean so far' : '';
      this.hud.setScore({ run: r.name, percent: s.percent, grade: s.grade, pass });
    }
    const f = this.facts();
    for (const j of this.jobs.update(f)) this.hud.toast(`Done: ${j.title}`, 4);
    this.hud.setTask(r?.overgrown ? `${r.name} is overgrown. Clearing it is coming later` : this.jobs.line(f));
  }
  /** What the job list needs to know. */
  facts(): Facts {
    const cat = this.machines[0], m = this.me, s = this.scores.score('green'), p = cat.body.p;
    return {
      machine: m?.id ?? null, away: Math.hypot(p.x - PARKING.cat[0], p.z - PARKING.cat[1]), tiller: !!m?.tiller?.on, blade: !!m?.blade.isDown,
      onLantern: !!m && this.runAt(m.body.p.x, m.body.p.z)?.id === 'green', streak: cat.tiller?.streak ?? 0, groomed: s.percent, grade: s.grade, lot: lotCleared(this.world.snow),
    };
  }

  private wasDark = false;
  private sync(dt: number): void {
    const dark = this.world.sky.elevation;
    // lamps come on at dusk and go off at sunrise; the quick wheel overrides until the next change
    if (this.playing && dark < 1 !== this.wasDark) { this.wasDark = dark < 1; if (this.me) this.me.lights = this.wasDark; }
    this.machines.forEach((m, k) => {
      const v = this.views[k], b = m.blade, s = this.world.snow;
      const edge = b.shown(m.body, s);
      v.sync(m, dt, edge);
      this.rolls[k].update(dt, b, m.body, edge);
      glow(v, k === this.at && m.lights);
      this.world.trees.part(k, m);
      if (k === this.at || (this.at < 0 && !k)) {
        const F = this.world.fine, l = b.edge(m.body, 1, 0, this.tmp), lx = l.x, lz = l.z, r = b.edge(m.body, -1, 0, this.tmp), d = Math.hypot(lx - r.x, lz - r.z) || 1;
        F.bladeHalf.value = b.heap > 0.02 ? d / 2 : -1;
        F.blade.value.set((lx + r.x) / 2, (lz + r.z) / 2, -(lz - r.z) / d, (lx - r.x) / d);
      }
    });
    const on = this.at >= 0 && this.machines[this.at].lights;
    this.rig.set(on);
    (this.spray.lamp as any).value = on && dark < 2 ? 1 : 0;
  }

  protected place(dt: number): void {
    const live = !this.menus.open, m = this.me;
    this.sync(live ? dt : 0);
    if (m) {
      if (live) this.mcam.update(dt, this.camera, m, this.views[this.at], this.input, this.settings);
      this.focus.copy(m.body.p);
    } else {
      this.fly.apply(this.camera);
      this.focus.copy(this.camera.position);
    }
  }
  private held = NaN;
  private hear(dt: number): void {
    const m = this.playing ? this.me : null, n = this.noise;
    if (m) {
      n.kind = m.id; n.rpm = m.rpm; n.strain = m.strain; n.speed = m.speed;
      n.tiller = m.tiller ? m.tiller.drop * (m.tiller.on ? 1 : 0) : 0;
      n.blade = m.blade.working ? Math.min(1, Math.abs(m.speed) / 3) * (0.45 + 0.55 * Math.min(1, m.blade.heap / m.blade.spec.height)) : 0;
      // cylinders are moving when the blade or tiller is on its way somewhere
      const b = m.blade, at = b.set + b.yaw + (m.tiller?.drop ?? 0), moved = dt > 0 && !Number.isNaN(this.held) ? Math.abs(at - this.held) / dt : 0;
      this.held = at;
      n.hydraulic += (Math.min(1, moved * 5) - n.hydraulic) * Math.min(1, dt * 14);
      let slip = 0;
      for (const s of m.body.slip) slip = Math.max(slip, Math.abs(s));
      n.slip = Math.min(1, Math.max(0, slip - 0.6) / 3);
      n.inside = this.views[this.at].views[m.view].kind === 'cab' ? 1 : 0;
    }
    this.sound?.update(dt, m ? n : null, this.camera.position.y, this.menus.open);
  }
  private fade(dt: number): void {
    const f = this.pipe.fade as any;
    if (this.swap) {
      this.swap.t += dt;
      f.value = Math.min(1, this.swap.t / 0.13);
      if (this.swap.t > 0.15) { this.at = this.swap.to; this.swap = null; this.held = NaN; this.mcam.reset(); this.select(); this.hints(); this.hud.poke(); }
    } else f.value = Math.max(0, f.value - dt / 0.22);
  }
}
