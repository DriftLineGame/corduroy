import type { Settings } from '../game/settings';

export interface MachineSound {
  kind: 'cat' | 'truck';
  rpm: number; strain: number;
  /** Metres a second over the ground. */
  speed: number;
  /** 0 to 1: tiller spinning, blade cutting, wheels or tracks slipping. */
  tiller: number; blade: number; slip: number;
  /** 1 inside the cab. */
  inside: number;
}
/** Everything that makes one engine sound unlike another. */
const ENGINES = {
  // six slow diesel cylinders: 750 to 2100 rpm
  cat: { idle: 37, top: 104, wave: [1, 0.72, 0.55, 0.60, 0.34, 0.40, 0.22, 0.26, 0.15, 0.18, 0.1, 0.1], lump: 1 / 3, lumpiness: 0.34, bright: 1500, clatter: 0.20, level: 0.40 },
  // a tired V8 with a leaky exhaust: 700 to 3600 rpm
  truck: { idle: 46, top: 215, wave: [1, 0.5, 0.62, 0.28, 0.32, 0.16, 0.2, 0.1, 0.08, 0.06], lump: 1 / 4, lumpiness: 0.22, bright: 1300, clatter: 0.07, level: 0.33 },
};

/** All game sound, synthesized. Nothing plays until start() is called from a button press. */
export class Sound {
  private readonly master: GainNode;
  private readonly machines: GainNode;
  private readonly ambience: GainNode;
  private readonly ui: GainNode;
  private readonly cab: BiquadFilterNode;
  private readonly noise: AudioBuffer;
  private engine!: { osc: OscillatorNode; sub: OscillatorNode; lump: OscillatorNode; lumpG: GainNode; tone: BiquadFilterNode; out: GainNode; clatter: GainNode; kind: 'cat' | 'truck' };
  private readonly waves: Record<'cat' | 'truck', PeriodicWave>;
  private readonly rumble: { g: GainNode; f: BiquadFilterNode };
  private readonly links: { g: GainNode; am: OscillatorNode; f: BiquadFilterNode };
  private readonly scrape: { g: GainNode; f: BiquadFilterNode };
  private readonly whine: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; n: GainNode };
  private readonly wind: { g: GainNode; f: BiquadFilterNode };
  private t = 0;

  constructor(readonly ctx: BaseAudioContext) {
    const c = ctx, gain = (v: number, to: AudioNode | AudioParam) => { const g = c.createGain(); g.gain.value = v; g.connect(to as AudioNode); return g; };
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -9; limit.ratio.value = 5; limit.attack.value = 0.005; limit.release.value = 0.2;
    limit.connect(c.destination);
    this.master = gain(0.9, limit);
    this.cab = c.createBiquadFilter();
    this.cab.type = 'lowpass'; this.cab.frequency.value = 12000; this.cab.Q.value = 0.3;
    this.cab.connect(this.master);
    this.machines = gain(0.8, this.cab);
    this.ambience = gain(0.7, this.master);
    this.ui = gain(0.7, this.master);

    // two seconds of soft noise that loops cleanly
    const n = c.sampleRate * 2;
    this.noise = c.createBuffer(1, n, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    const hiss = (type: BiquadFilterType, f: number, q: number, to: AudioNode, rate = 1) => {
      const b = c.createBufferSource(), flt = c.createBiquadFilter(), g = gain(0, to);
      b.buffer = this.noise; b.loop = true; b.playbackRate.value = rate;
      flt.type = type; flt.frequency.value = f; flt.Q.value = q;
      b.connect(flt).connect(g);
      b.start();
      return { g, f: flt };
    };
    const osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };

    const wave = (h: number[]) => c.createPeriodicWave(new Float32Array(h.length + 1), Float32Array.from([0, ...h]));
    this.waves = { cat: wave(ENGINES.cat.wave), truck: wave(ENGINES.truck.wave) };
    const out = gain(0, this.machines), drive = c.createWaveShaper(), tone = c.createBiquadFilter();
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.1) * 0.8 + Math.tanh(x * 7) * 0.12; }
    drive.curve = curve;
    tone.type = 'lowpass'; tone.frequency.value = 500; tone.Q.value = 0.8;
    const mix = gain(0.62, drive);
    drive.connect(tone).connect(out);
    const main = osc('sine', 40), sub = osc('triangle', 20);
    main.setPeriodicWave(this.waves.cat);
    main.connect(mix); sub.connect(gain(0.42, mix));
    // cylinders are never quite equal, which is what makes an old engine lope
    const lump = osc('sine', 13), lumpG = gain(0.3, mix.gain);
    lump.connect(lumpG);
    const cl = hiss('bandpass', 2100, 1.1, out);
    const clAm = c.createGain(); clAm.gain.value = 0;
    main.connect(gain(0.6, clAm.gain));
    cl.g.disconnect(); cl.g.connect(clAm); clAm.connect(out);
    this.engine = { osc: main, sub, lump, lumpG, tone, out, clatter: cl.g, kind: 'cat' };

    this.rumble = hiss('lowpass', 160, 0.5, this.machines, 0.6);
    const lk = hiss('bandpass', 1250, 1.6, this.machines, 0.9), am = osc('sawtooth', 8), chop = c.createGain();
    chop.gain.value = 0.35;
    am.connect(gain(0.35, chop.gain));
    lk.g.disconnect(); lk.g.connect(chop); chop.connect(this.machines);
    this.links = { ...lk, am };
    this.scrape = hiss('bandpass', 420, 0.6, this.machines, 0.8);
    const wg = gain(0, this.machines), wf = c.createBiquadFilter();
    wf.type = 'lowpass'; wf.frequency.value = 1100; wf.connect(wg);
    const o1 = osc('sawtooth', 150), o2 = osc('sawtooth', 151.5);
    o1.connect(wf); o2.connect(wf);
    this.whine = { o: o1, o2, g: wg, n: hiss('bandpass', 700, 0.8, this.machines).g };
    this.wind = hiss('lowpass', 420, 0.7, this.ambience, 0.5);
  }

  start(): void { const c = this.ctx as AudioContext; if (c.state !== 'running') void c.resume?.().catch(() => {}); }
  get running(): boolean { return this.ctx.state === 'running'; }

  volumes(s: Settings): void {
    this.to(this.machines.gain, s.machines); this.to(this.ambience.gain, s.ambience); this.to(this.ui.gain, s.interface);
  }
  private to(p: AudioParam, v: number, time = 0.06): void { p.setTargetAtTime(v, this.ctx.currentTime, time); }

  /** Called every frame. m is null when no machine is running nearby; quiet dims everything in menus. */
  update(dt: number, m: MachineSound | null, height: number, quiet: boolean): void {
    this.t += dt;
    const e = this.engine;
    this.to(this.master.gain, quiet ? 0.28 : 0.9, 0.12);
    if (m) {
      const E = ENGINES[m.kind];
      if (e.kind !== m.kind) { e.kind = m.kind; e.osc.setPeriodicWave(this.waves[m.kind]); }
      // slow hunting at idle
      const hunt = 1 + Math.sin(this.t * 1.7) * 0.012 + Math.sin(this.t * 5.3) * 0.006;
      const f = (E.idle + (E.top - E.idle) * Math.max(0, (m.rpm - 0.18) / 0.82)) * hunt;
      this.to(e.osc.frequency, f); this.to(e.sub.frequency, f / 2); this.to(e.lump.frequency, f * E.lump);
      this.to(e.lumpG.gain, E.lumpiness * (0.55 + 0.45 * (1 - m.rpm)));
      this.to(e.tone.frequency, 260 + m.rpm * E.bright * 0.6 + m.strain * E.bright);
      this.to(e.out.gain, E.level * (0.42 + 0.30 * m.rpm + 0.42 * m.strain));
      this.to(e.clatter.gain, E.clatter * (0.5 + m.strain));
      const v = Math.abs(m.speed), cat = m.kind === 'cat';
      this.to(this.rumble.g.gain, Math.min(1, v / (cat ? 5 : 14)) * (cat ? 0.75 : 0.5));
      this.to(this.links.g.gain, cat ? Math.min(1, v / 5) * 0.32 : m.slip * 0.12);
      this.to(this.links.am.frequency, Math.max(2, v / 0.185));
      this.to(this.scrape.g.gain, m.blade * 0.55 + m.slip * 0.3, 0.1);
      this.to(this.scrape.f.frequency, (cat ? 380 : 900) + v * 40);
      const w = m.tiller * (0.75 + 0.25 * m.strain);
      this.to(this.whine.g.gain, w * 0.075, 0.15); this.to(this.whine.n.gain, w * 0.20, 0.15);
      this.to(this.whine.o.frequency, 96 + w * 120 * (0.6 + m.rpm * 0.6), 0.2); this.to(this.whine.o2.frequency, 97.3 + w * 121 * (0.6 + m.rpm * 0.6), 0.2);
      this.to(this.cab.frequency, m.inside ? 850 : 12000, 0.08);
    } else {
      for (const g of [e.out, e.clatter, this.rumble.g, this.links.g, this.scrape.g, this.whine.g, this.whine.n]) this.to(g.gain, 0, 0.25);
      this.to(this.cab.frequency, 12000, 0.08);
    }
    // gusts, and more wind higher up
    const gust = 0.5 + 0.28 * Math.sin(this.t * 0.31) + 0.22 * Math.sin(this.t * 0.83 + 1.3);
    this.to(this.wind.g.gain, (0.05 + Math.min(1, Math.max(0, height) / 220) * 0.16) * (0.5 + gust) * (m?.inside ? 0.35 : 1), 0.4);
    this.to(this.wind.f.frequency, 280 + gust * 420, 0.5);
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
