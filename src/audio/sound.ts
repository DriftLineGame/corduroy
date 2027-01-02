import type { Settings } from '../game/settings';

import { Music } from './music';
import { Loop, STEP_SLOT, loadLoops, loadSteps, type LoopName } from './loops';

export interface MachineSound {
  kind: 'cat' | 'truck' | 'sled' | 'blower' | 'quad' | 'forklift'; /** A heavier build of the same machine sounds lower. */ big?: number;
  rpm: number; strain: number;
  /** Metres a second over the ground. */
  speed: number;
  /** 0 to 1: tiller spinning, blade cutting, wheels or tracks slipping. */
  tiller: number; blade: number; slip: number;
  /** 0 to 1: how hard the hydraulics are working. */
  hydraulic: number;
  /** 1 inside the cab. */
  inside: number;
  /** Backing up, with the reversing beeper on. */
  reverse: boolean;
  /** A snow blower: fan speed, and how much snow is going through it, 0 to 1. */
  fan: number; flow: number;
}
/** Someone on skis, a board or in boots. All 0 to 1 except speed. */
export interface RiderSound { speed: number; soft: number; ice: number; groomed: number; rough: number; cut: number; skid: number; air: number; brake: number; board: boolean; foot: boolean }
type Kind = 'cat' | 'truck';
/**
 * How each engine is mixed. idle and top are firing notes in Hz at tick-over and flat out;
 * the numbers beside each layer are the note it was recorded at and its loudness.
 */
const ENGINES = {
  // a big slow diesel: bright clatter over a low note
  cat: { idle: 37, top: 104, low: [42.6, 0.95], load: [79, 1.25], high: [103, 0.8], bright: [2600, 4200], level: 0.95 },
  // a tired V8 with a leaky exhaust: a deep burble that opens into a roar
  truck: { idle: 46, top: 215, low: [63, 1.15], load: [163, 1.1], high: [126, 1.0], bright: [1000, 4600], level: 1.0 },
  // the loader's smaller diesel: the same family as the snowcat's, quicker and drier, with a whistle from its turbo
  blower: { idle: 56, top: 158, low: [42.6, 0.8], load: [79, 1.1], high: [103, 1.0], bright: [3000, 5200], level: 0.88 },
  // one big cylinder: a slow, thudding tick-over that turns into a hard, flat bark
  quad: { idle: 31, top: 148, low: [63, 1.0], load: [163, 1.2], high: [126, 0.85], bright: [1500, 3800], level: 0.86 },
  // a small industrial diesel held at a steady hum
  forklift: { idle: 66, top: 112, low: [42.6, 0.62], load: [79, 0.85], high: [103, 0.7], bright: [2000, 3000], level: 0.7 },
  // a small, eager engine: the truck's recordings wound up high, thin and buzzy
  sled: { idle: 98, top: 330, low: [63, 0.55], load: [163, 1.05], high: [126, 1.15], bright: [3200, 6500], level: 0.85 },
};
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** All game sound: recorded machines, and synthesized wind, chimes and menu clicks. Nothing plays until start() is called from a button press. */
export class Sound {
  private readonly master: GainNode;
  private readonly machines: GainNode;
  private readonly ambience: GainNode;
  private readonly ui: GainNode;
  private readonly cab: BiquadFilterNode;
  private readonly noise: AudioBuffer;
  private readonly tone: Record<Kind, BiquadFilterNode>;
  private readonly scrapeTone: BiquadFilterNode;
  private readonly edgeTone: BiquadFilterNode;
  private readonly glideTone: BiquadFilterNode;
  private steps: AudioBuffer[] = [];
  private lastStep = 0;
  readonly music: Music;
  private readonly jet: { g: GainNode; f: BiquadFilterNode };
  private readonly wind: { g: GainNode; f: BiquadFilterNode };
  private readonly drops: { g: GainNode; f: BiquadFilterNode };
  /** How hard it is raining, 0 to 1. */
  rain = 0;
  private readonly loops = new Map<LoopName, Loop>();
  /** Settles once the recordings are in. */
  readonly ready: Promise<void>;
  private t = 0;

  constructor(readonly ctx: BaseAudioContext) {
    const c = ctx, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -9; limit.ratio.value = 5; limit.attack.value = 0.005; limit.release.value = 0.2;
    limit.connect(c.destination);
    this.master = gain(0.9, limit);
    this.cab = filter('lowpass', 12000, 0.3, this.master);
    this.machines = gain(0.8, this.cab);
    this.ambience = gain(0.7, this.master);
    this.ui = gain(0.7, this.master);
    this.tone = { cat: filter('lowpass', 4000, 0.4, this.machines), truck: filter('lowpass', 1500, 0.4, this.machines) };
    this.scrapeTone = filter('lowpass', 1200, 0.4, this.machines);
    this.edgeTone = filter('lowpass', 6000, 0.5, this.machines);
    this.glideTone = filter('lowpass', 3000, 0.4, this.machines);

    // two seconds of soft noise that loops cleanly
    const n = c.sampleRate * 2;
    this.noise = c.createBuffer(1, n, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    const b = c.createBufferSource(), g = gain(0, this.ambience), f = filter('lowpass', 420, 0.7, g);
    b.buffer = this.noise; b.loop = true; b.playbackRate.value = 0.5; b.connect(f); b.start();
    this.wind = { g, f };
    // rain: a wide hiss, and drumming on a roof when you sit inside
    const rg = gain(0, this.ambience), rf = filter('bandpass', 3400, 0.3, rg), rs = c.createBufferSource(); rs.buffer = this.noise; rs.loop = true; rs.playbackRate.value = 0.83; rs.connect(rf); rs.start();
    this.drops = { g: rg, f: rf };
    // a snow gun: a hard roar of air and water
    const jg = gain(0, this.machines), jf = filter('bandpass', 2100, 0.45, jg), js = c.createBufferSource(); js.buffer = this.noise; js.loop = true; js.connect(jf); js.start();
    this.jet = { g: jg, f: jf };
    this.music = new Music(c, this.master);

    loadSteps(c).then((b) => { this.steps = b; }, (e) => console.warn('Footsteps are missing:', e));
    this.ready = loadLoops(c).then((all) => {
      for (const [name, buffer] of all) {
        const engine = /^(cat|truck)-(idle|load|high)$/.exec(name);
        this.loops.set(name, new Loop(c, buffer, engine ? this.tone[engine[1] as Kind] : name === 'snow-scrape' ? this.scrapeTone : name === 'ski-carve' ? this.edgeTone : name === 'ski-glide' ? this.glideTone : this.machines));
      }
    });
  }

  /** Thunder after a flash: a crack if it is close, then a long rumble that rolls away. far is 0 to 1. */
  thunder(far: number): void {
    const c = this.ctx, t = c.currentTime + 0.25 + far * 4.2, len = 4.5 + far * 3.5, loud = 0.95 - far * 0.55;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.32 + Math.random() * 0.1; f.type = 'lowpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(900 - far * 650, t); f.frequency.exponentialRampToValueAtTime(70, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.04 + far * 0.4);
    // it rolls: several swells, each softer than the last
    let at = t + 0.3 + far * 0.4, v = loud; while (at < t + len - 0.6) { v *= 0.62 + Math.random() * 0.26; g.gain.linearRampToValueAtTime(v * 0.35, at + 0.12); g.gain.linearRampToValueAtTime(v, at + 0.3 + Math.random() * 0.2); at += 0.5 + Math.random() * 0.5; }
    g.gain.linearRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(this.ambience); s.start(t, Math.random()); s.stop(t + len + 0.05);
    if (far > 0.35) return;
    const k = c.createBufferSource(), kf = c.createBiquadFilter(), kg = c.createGain(); k.buffer = this.noise; k.loop = true; kf.type = 'highpass'; kf.frequency.value = 700;
    kg.gain.setValueAtTime(0, t); kg.gain.linearRampToValueAtTime(0.4 * (1 - far * 2), t + 0.008); kg.gain.exponentialRampToValueAtTime(0.001, t + 0.34); k.connect(kf).connect(kg).connect(this.ambience); k.start(t, Math.random()); k.stop(t + 0.4);
  }

  /** One boot in the snow. */
  /** Inside the lodge: the weather and the machines are far away. */
  indoors = false;
  step(soft: number, run: number, wood = false): void {
    if (wood) return this.board(run);
    const b = this.steps[soft > 0.35 ? 1 : 0];
    if (!b) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    this.lastStep = (this.lastStep + 1 + Math.floor(Math.random() * 6)) % 8;
    s.buffer = b; s.playbackRate.value = 0.92 + Math.random() * 0.16 + run * 0.06; g.gain.value = (0.55 + run * 0.35) * (0.85 + Math.random() * 0.3);
    s.connect(g).connect(this.machines);
    s.start(c.currentTime, this.lastStep * STEP_SLOT, STEP_SLOT);
  }

  /** A boot on floor boards: a dull knock and a little creak of the plank. */
  private board(run: number): void {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), k = 0.9 + Math.random() * 0.25;
    o.type = 'triangle'; o.frequency.setValueAtTime(165 * k, t); o.frequency.exponentialRampToValueAtTime(72 * k, t + 0.07);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.20 + run * 0.1, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    o.connect(g).connect(this.machines); o.start(t); o.stop(t + 0.15);
  }
  start(): void { const c = this.ctx as AudioContext; if (c.state !== 'running') void c.resume?.().catch(() => {}); }
  get running(): boolean { return this.ctx.state === 'running'; }

  volumes(s: Settings): void {
    const k = s.master; this.to(this.machines.gain, s.machines * k); this.to(this.ambience.gain, s.ambience * k); this.to(this.ui.gain, s.interface * k); this.to(this.music.out.gain, s.music * 1.1 * k);
  }
  private to(p: AudioParam, v: number, time = 0.06): void { p.setTargetAtTime(v, this.ctx.currentTime, time); }

  /** Set one recording's loudness and speed. */
  private play(name: LoopName, level: number, rate = 1, time = 0.07): void {
    const l = this.loops.get(name);
    if (!l) return;
    this.to(l.gain.gain, level, time);
    if (level > 0) this.to(l.rate!, Math.min(2.2, Math.max(0.4, rate)), time);
  }
  private engine(k: Kind, m: MachineSound | null): void {
    const diesel = m?.kind === 'cat' || m?.kind === 'blower' || m?.kind === 'forklift', E = ENGINES[m && diesel === (k === 'cat') ? m.kind : k], deep = m?.big ?? 1;
    if (!m || diesel !== (k === 'cat')) { for (const l of ['idle', 'load', 'high'] as const) this.play(`${k}-${l}`, 0, 1, 0.2); return; }
    // an old engine hunts a little when it has nothing to do
    const r = Math.min(1, Math.max(0, (m.rpm - 0.18) / 0.82)), s = Math.min(1, Math.max(0, m.strain)), idle = 1 - smooth(0.06, 0.42, r);
    const f = ((E.idle + (E.top - E.idle) * r) / Math.sqrt(deep)) * (1 + (Math.sin(this.t * 1.7) * 0.014 + Math.sin(this.t * 5.3) * 0.008) * (0.3 + idle));
    // three recordings share the engine: ticking over, pulling hard, and spinning fast
    let a = idle, b = (0.30 + 0.70 * s) * smooth(0.03, 0.30, r), c = smooth(0.25, 0.75, r) * (1 - 0.55 * s);
    const even = 1 / Math.max(0.35, Math.hypot(a, b, c)), loud = E.level * (0.50 + 0.22 * r + 0.42 * s) * even;
    this.play(`${k}-idle`, a * loud * E.low[1], f / E.low[0]);
    this.play(`${k}-load`, b * loud * E.load[1], f / E.load[0]);
    this.play(`${k}-high`, c * loud * E.high[1], f / E.high[0]);
    this.to(this.tone[k].frequency, E.bright[0] + E.bright[1] * (0.35 * r + 0.65 * s));
  }

  /** Storm outside, 0 to about 1.5. */
  storm = 0;
  /** Snow gun close by, 0 to 1. */
  hiss = 0;
  /** How settled the weather is, 0 to 1. Music needs calm. */
  calm = 1;
  /** Called every frame. m is null when no machine is running nearby; quiet dims everything in menus. */
  update(dt: number, m: MachineSound | null, height: number, quiet: boolean, p: RiderSound | null = null): void {
    this.t += dt;
    this.to(this.master.gain, quiet ? 0.28 : 0.9, 0.12);
    this.engine('cat', m); this.engine('truck', m);
    const v = m ? Math.abs(m.speed) : 0, cat = m?.kind === 'cat', truck = m?.kind === 'truck' || m?.kind === 'blower' || m?.kind === 'quad' || m?.kind === 'forklift', lift = m?.kind === 'forklift', blower = m?.kind === 'blower', sled = m?.kind === 'sled', slip = m?.slip ?? 0;
    // steel tracks clank faster with speed; tyres hiss and rumble, and howl when they spin
    this.play('cat-tracks', cat ? Math.min(1, v / 4.5) * 0.62 + slip * 0.2 : 0, 0.55 + v * 0.10);
    this.play('truck-tires', truck ? Math.min(1, v / 11) * 0.75 + slip * 0.45 : 0, 0.7 + v * 0.035 + slip * 0.5);
    this.play('ski-glide', sled ? Math.min(1, v / 14) * 0.5 : 0, 0.8 + v * 0.02, 0.08);
    // a blower's fan howls up as it spins, and drops to a heavy roar when snow goes through it
    const fan = m?.fan ?? 0, flow = m?.flow ?? 0, near = blower ? fan * (0.13 + 0.25 * flow) : 0;
    this.to(this.jet.g.gain, Math.max(this.hiss * 0.32, near), 0.15); this.to(this.jet.f.frequency, near > this.hiss * 0.32 ? 500 + 1100 * fan - 520 * flow : 1900 + Math.sin(this.t * 2.3) * 160);
    this.music.level = this.calm; this.music.update();
    // the snowcat's pumps whine all the time it drives, and louder when a cylinder moves; the plow has its own electric pump
    const h = m?.hydraulic ?? 0;
    this.play('cat-hydraulic', cat ? Math.min(1, v / 5) * 0.09 + h * 0.5 : lift ? h * 0.55 : 0, 0.72 + (m?.rpm ?? 0) * 0.45 + h * 0.08, 0.1);
    this.play('truck-pump', truck && !lift ? h * 0.55 : 0, 1, 0.05);
    const w = m ? m.tiller * (0.75 + 0.25 * m.strain) : 0;
    this.play('cat-tiller', cat ? w * 0.36 : blower ? fan * (0.16 + 0.3 * flow) : 0, blower ? 0.95 + fan * 0.55 - flow * 0.3 : 0.55 + w * 0.5, 0.16);
    const push = m?.blade ?? 0;
    // the reversing beeper, one a second; after a while it drops back, as the good ones do
    if (m?.reverse && !quiet) { this.backT -= dt; if (this.backT <= 0) { this.backT = 1; this.backN++; this.beep(m.kind === 'truck' ? 1320 : 1130, this.backN > 5 ? 0.035 : 0.07); } } else { this.backT = 0.15; this.backN = Math.max(0, this.backN - dt * 2); }
    // skis: a soft hiss while gliding, a tearing edge in a hard turn, a rattle on ice, and a hush in powder
    const s = p && !p.foot ? p : null, go = s ? Math.min(1, s.speed / 16) * (1 - s.air) : 0, firm = s ? 1 - s.soft : 0, edge = s ? Math.max(s.cut, s.brake * Math.min(1, s.speed / 6)) * go : 0;
    if (!sled) this.play('ski-glide', s ? go * (0.20 + 0.30 * go) * (0.35 + 0.65 * firm) * (1 + s.rough * 0.6) : 0, 0.70 + (s?.speed ?? 0) * 0.018 - (s?.board ? 0.1 : 0), 0.08);
    this.to(this.glideTone.frequency, sled ? 2400 : s ? 900 + s.speed * 190 * firm + s.ice * 2500 : 900);
    this.play('ski-carve', s ? edge * (0.75 * firm + s.ice * 0.35) : 0, (s?.board ? 0.72 : 0.92) + (s ? s.ice * 0.35 + s.speed * 0.008 : 0), 0.05);
    this.to(this.edgeTone.frequency, s ? 1500 + 3200 * s.groomed + 6500 * s.ice + s.skid * 1500 : 3000);
    this.play('snow-spray', flow * 0.5 + w * 0.26 + push * (cat ? 0.10 : 0.16) + (s ? s.soft * go * (0.22 + 0.35 * edge) : 0), (s ? 0.62 : 0.8) + (s ? s.speed * 0.012 : v * 0.03), 0.12);
    // the snowcat shoves a dull heap; the plow's steel edge rings on asphalt
    this.play('snow-scrape', push * (cat ? 0.55 : 0.85) + (s ? s.ice * go * (0.12 + 0.5 * edge) : 0), (s ? 1.35 : cat ? 0.6 : 1.0) + v * 0.03, 0.1);
    this.to(this.scrapeTone.frequency, s ? 5200 : cat ? 900 + v * 60 : 3200 + v * 200);
    this.to(this.cab.frequency, m?.inside ? 850 : 12000, 0.08);
    // gusts, and more wind higher up
    const gust = 0.5 + 0.28 * Math.sin(this.t * 0.31) + 0.22 * Math.sin(this.t * 0.83 + 1.3);
    // and the rush past your ears when you go fast
    const rush = p ? Math.min(1, p.speed / 24) ** 1.6 : 0;
    this.to(this.wind.g.gain, (0.05 + Math.min(1, Math.max(0, height) / 220) * 0.16 + this.storm * 0.30) * (0.5 + gust * (1 + this.storm * 0.4)) * (m?.inside ? 0.35 : this.indoors ? 0.22 : 1) + rush * 0.42, rush > 0.02 ? 0.15 : 0.4);
    this.to(this.drops.g.gain, this.rain * (m?.inside || this.indoors ? 0.20 : 0.15) * (0.85 + gust * 0.3), 0.6); this.to(this.drops.f.frequency, m?.inside || this.indoors ? 900 : 3400, 0.2);
    this.hill(dt, m?.inside ? 0.3 : this.indoors ? 0.12 : 1);
    if (this.indoors && (this.spark -= dt) < 0) { this.spark = 0.05 + Math.random() ** 2 * 0.7; this.tick(0, 900 + Math.random() * 2600, 0.02 + Math.random() ** 3 * 0.12); } // the fire
    this.to(this.wind.f.frequency, 280 + gust * 420 + rush * 900 + this.storm * 260, 0.3);
  }

  /** How close the chairlift is, 0 to 1, how fast its rope runs, and whether it is a still night. */
  lift = 0; turning = 0; night = false;
  private spark = 0; private hum: GainNode | null = null; private rattle = 2; private owl = 25;
  /** The lift's drive humming, chair grips rattling over the tower wheels, and an owl on quiet nights. All made here from tones and noise. */
  private hill(dt: number, open: number): void {
    const c = this.ctx;
    if (!this.hum) {
      const g = (this.hum = c.createGain()), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 210; f.connect(g); g.connect(this.ambience);
      for (const [hz, v] of [[49, 0.5], [98.4, 0.35], [147, 0.12]]) { const o = c.createOscillator(), q = c.createGain(); o.type = 'triangle'; o.frequency.value = hz; q.gain.value = v; o.connect(q).connect(f); o.start(); }
    }
    const run = Math.min(1, Math.abs(this.turning) / 2);
    this.to(this.hum.gain, this.lift * run * 0.16 * open, 0.4);
    if (run > 0.3 && this.lift > 0.03 && (this.rattle -= dt) < 0) {
      this.rattle = (4.5 + Math.random() * 2.5) / run;
      for (let i = 0; i < 7; i++) this.tick(i * 0.055 / run, 750 + Math.random() * 500, this.lift * 0.10 * open * (1 - Math.abs(i - 3) * 0.16));
    }
    if (!this.night) this.owl = Math.max(this.owl, 15); else if ((this.owl -= dt) < 0) {
      this.owl = 50 + Math.random() * 90;
      const k = 0.94 + Math.random() * 0.1, v = (0.012 + Math.random() * 0.014) * open;
      for (const [at, len] of [[0, 0.3], [0.52, 0.14], [0.72, 0.14], [1.18, 0.42], [1.9, 0.42]]) this.hoot(at, len, 335 * k, v);
    }
  }
  private tick(at: number, hz: number, level: number): void {
    const c = this.ctx, b = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
    b.buffer = this.noise; q.type = 'bandpass'; q.frequency.value = hz; q.Q.value = 5;
    g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.05); b.connect(q).connect(g).connect(this.ambience); b.start(t, Math.random()); b.stop(t + 0.06);
  }
  private hoot(at: number, len: number, hz: number, level: number): void {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.frequency.setValueAtTime(hz * 0.95, t); o.frequency.linearRampToValueAtTime(hz, t + len * 0.3); o.frequency.linearRampToValueAtTime(hz * 0.93, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + len * 0.25); g.gain.linearRampToValueAtTime(level * 0.8, t + len * 0.7); g.gain.linearRampToValueAtTime(0, t + len + 0.08);
    o.connect(g).connect(this.ambience); o.start(t); o.stop(t + len + 0.1);
  }
  /** A load of snow landing under a tree. near is 0 to 1. */
  flump(near: number): void {
    const c = this.ctx, b = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + 0.5;
    b.buffer = this.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(140, t + 0.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(near * 0.22, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    b.connect(f).connect(g).connect(this.ambience); b.start(t, Math.random()); b.stop(t + 0.8);
  }

  private backT = 0; private backN = 0;
  private beep(f: number, level: number): void {
    const c = this.ctx, o = c.createOscillator(), q = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    o.type = 'square'; o.frequency.value = f; q.type = 'bandpass'; q.frequency.value = f * 1.4; q.Q.value = 0.8;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.01); g.gain.setValueAtTime(level, t + 0.42); g.gain.linearRampToValueAtTime(0, t + 0.45);
    o.connect(q).connect(g).connect(this.machines); o.start(t); o.stop(t + 0.5);
  }
  private note(freq: number, at: number, len: number, level: number, type: OscillatorType = 'sine'): void {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.ui);
    o.start(t); o.stop(t + len + 0.05);
  }
  /** Something on the hill needs you. */
  notice(): void { this.note(587, 0, 0.5, 0.06); this.note(440, 0.18, 0.8, 0.06); }
  shutter(): void { const c = this.ctx, t = c.currentTime; for (const [at, f] of [[0, 3200], [0.09, 2200]]) { const b = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); b.buffer = this.noise; q.type = 'bandpass'; q.frequency.value = f; g.gain.setValueAtTime(0.25, t + at); g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.05); b.connect(q).connect(g).connect(this.ui); b.start(t + at); b.stop(t + at + 0.06); } }
  move(): void { this.note(660, 0, 0.05, 0.05, 'triangle'); }
  pick(): void { this.note(520, 0, 0.08, 0.08, 'triangle'); this.note(780, 0.045, 0.1, 0.06, 'triangle'); }
  /** A clean pass: two soft bells a fifth apart, a little higher with each one in a row. */
  chime(streak = 1): void {
    const k = 2 ** ((Math.min(5, streak) - 1) * 2 / 12);
    for (const [f, a] of [[523.25, 0], [784, 0.16]]) { this.note(f * k, a, 1.7, 0.10); this.note(f * k * 2.76, a, 0.5, 0.02); this.note(f * k * 2, a, 1.0, 0.03); }
  }
  thump(force: number): void {
    const c = this.ctx, b = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    b.buffer = this.noise; f.type = 'lowpass'; f.frequency.value = 180;
    g.gain.setValueAtTime(Math.min(1, force) * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    b.connect(f).connect(g).connect(this.machines);
    b.start(t); b.stop(t + 0.4);
  }
}
