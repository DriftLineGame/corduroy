import * as THREE from 'three/webgpu';
import { Btn, Input } from '../input/input';
import { Pipeline } from '../render/pipeline';
import { QUALITY, type Preset, type Quality } from '../render/quality';
import { PATHS, RUNS, nearest, type Near } from '../world/layout';
import { RunScorer, packSnow, unpackSnow } from '../world/snow';
import { Clock, temperature } from './clock';
import { FlyCam } from './flycam';
import { MachineCam } from './machinecam';
import { Obstacles } from './obstacles';
import { Perf } from './perf';
import { SLOTS, VERSION, decode, store, type SaveData, type SlotId, type SlotInfo } from './save';
import { saveSettings, type Settings } from './settings';
import { World } from './world';
import { DebugBar } from '../ui/debug';
import { Hud } from '../ui/hud';
import { HillMap, type Pin } from '../ui/map';
import { Menus, button } from '../ui/menu';
import { Wheel, type WheelItem } from '../ui/wheel';
import { dialog, pressScreen, sheet, titleScreen } from '../ui/screens';
import type { Machine } from '../sim/machines';
import type { MachineView } from '../vehicles/view';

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
  private pipe!: Pipeline;
  private readonly bar: DebugBar;
  private last = 0;
  private sinceSave = 0;
  private lost = false;
  private preset: Preset | null = null;
  private envWait = 0;
  private swap: { t: number; to: number } | null = null;
  private titleT = 0;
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
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing) { void this.autosave(); if (!this.menus.open) this.pause(); } });
    addEventListener('resize', () => this.resize());
    this.apply();
  }

  async build(say: (s: string) => void): Promise<void> {
    say('Loading the mountain');
    await this.world.build(this.renderer, this.camera, this.q);
    this.map = new HillMap(this.world);
    await this.addMachines();
    this.pipe = new Pipeline(this.renderer, this.world.scene, this.camera, this.q);
    this.resize();
    say('Warming up');
    // draw a few very different views now, so the first look around in play does not stutter
    for (const [p, l] of [[[56, 6, 196], [28, 2, 236]], [[-6, 14, 150], [-20, 60, -80]], [[190, 120, 430], [-30, 80, -90]]] as [number[], number[]][]) {
      this.camera.position.fromArray(p);
      this.camera.lookAt(l[0], l[1], l[2]);
      this.draw(0.016);
      await this.gpu();
    }
  }

  private async addMachines(): Promise<void> {}

  // ------------------------------------------------------------------ picture
  private dpr(): number { return Math.min(devicePixelRatio || 1, this.q.maxPixelRatio); }
  resize(): void {
    const r = this.renderer;
    r.setPixelRatio(this.dpr() * this.perf.scale);
    r.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }
  async gpu(): Promise<void> {
    const b = this.renderer.backend as any;
    if (b.device) await b.device.queue.onSubmittedWorkDone();
    else { const g = b.gl as WebGL2RenderingContext, px = new Uint8Array(4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }
  }
  /** Average time of one frame, waiting for the graphics chip each time. */
  async bench(frames = 24): Promise<number> {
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
    const c = this.camera, t = this.titleT * 0.012;
    c.position.set(48 + Math.sin(t) * 7, 4.6 + Math.sin(t * 0.7) * 0.6, 239 - 28 + Math.cos(t) * 2);
    c.position.y = Math.max(c.position.y, this.world.snow.height(c.position.x, c.position.z) + 1.6);
    c.up.set(0, 1, 0);
    c.lookAt(4, 16, 120);
    c.fov = 50;
    this.focus.copy(c.position);
  }

  // ------------------------------------------------------------------ flow
  async start(): Promise<void> {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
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
  protected wakeSound(): void {}

  async title(): Promise<void> {
    this.playing = false;
    this.hud.el.style.display = 'none';
    this.clock.day = 14; this.clock.hour = 8.35;
    let saves: SlotInfo[] = [];
    try { saves = await store.list(); } catch (e) { console.warn(e); }
    this.menus.clear();
    this.menus.push({ ...titleScreen(this, saves), shown: () => this.settle() });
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
      this.enter();
    };
    if (free) return go(free);
    this.menus.push(dialog('All five slots are full', 'Pick one to replace. It is only overwritten when you save.', [...SLOTS.map((s) => button(`Slot ${s}`, () => go(s))), button('Cancel', () => this.menus.pop())], () => this.menus.pop()));
  }
  private freshStart(): void { this.fly.set([56, 7, 196, -0.4, -0.06]); this.at = -1; }

  private enter(): void {
    this.menus.clear();
    this.playing = true;
    this.sinceSave = 0;
    this.hud.el.style.display = '';
    this.input.flush();
    this.timeJumped();
    this.mcam.reset();
    this.hints();
    this.hud.poke();
  }
  protected hints(): void {
    this.hud.hints([[['lstick'], 'Move'], [['rstick'], 'Look'], [['r2', 'l2'], 'Rise and sink'], [['options'], 'Tablet']]);
  }

  pause(tab?: 'Map'): void {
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
  private async reload(): Promise<void> {
    if (this.playing) { if (!(await this.save('auto'))) return; sessionStorage.setItem(RELOAD, 'game'); } else sessionStorage.setItem(RELOAD, 'title');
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
        cash: 0, stars: 0, camera: this.fly.get(), current: this.at < 0 ? 'fly' : this.machines[this.at].id, machines: this.machines.map((m) => m.save()), cleared: 0, groomed,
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
  async save(id: SlotId, quiet = false): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      await store.put(id, this.snapshot(), this.thumb());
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
    const rate = this.clock.speed;
    this.hud.setClock(this.clock.time, this.clock.date, this.temp, rate === 12 ? '' : rate === 1 ? ', real time' : `, ${rate}x`);
  }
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

  protected wheelItems(): WheelItem[] {
    return [
      { label: 'Clock speed', state: () => (this.clock.speed === 1 ? 'Real time' : `${this.clock.speed}x`), run: () => { this.clock.cycle(); this.showClock(); this.hud.poke(); } },
      { label: 'Map', run: () => this.pause('Map') },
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
    this.clock.advance(dt, this.clock.running(this.at >= 0 && Math.abs(this.machines[this.at].speed) > 0.3, this.settings.slowClock));
    this.showClock();
    if (this.at < 0) { this.hud.setGear(null); this.hud.setTask(''); }
    this.step(dt);
    this.hud.update(dt);
    if ((this.sinceSave += dt) > AUTOSAVE) { this.sinceSave = 0; void this.autosave(); }
  }

  protected step(dt: number): void { if (this.at < 0 && !this.wheel.open) this.fly.update(dt, this.input, this.settings); }
  protected place(_dt: number): void {
    this.fly.apply(this.camera);
    this.focus.copy(this.camera.position);
  }
  private fade(dt: number): void {
    const f = this.pipe.fade as any;
    if (this.swap) {
      this.swap.t += dt;
      f.value = Math.min(1, this.swap.t / 0.13);
      if (this.swap.t > 0.15) { this.at = this.swap.to; this.swap = null; this.mcam.reset(); }
    } else f.value = Math.max(0, f.value - dt / 0.22);
  }
}
