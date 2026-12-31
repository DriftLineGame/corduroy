/**
 * Calm original music, made up as it goes: slow chords from a soft reed-like voice, with single
 * plucked notes over them. It never loops, leaves long gaps, and stops altogether in a storm.
 */
const CHORDS = [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 66], [45, 57, 61, 64], [40, 55, 59, 64], [43, 50, 59, 62], [54, 57, 61, 66], [45, 52, 59, 64]];
const NEXT = [[1, 2, 4], [2, 4, 5], [0, 3, 6], [0, 1, 7], [3, 5, 7], [0, 3, 7], [1, 2], [0, 5]];
const SCALE = [62, 64, 66, 69, 71, 74, 76, 78, 81];
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export class Music {
  readonly out: GainNode;
  private readonly calm: GainNode;
  private readonly soft: BiquadFilterNode;
  private readonly echo: GainNode;
  private next = 0; private chord = 0; private at = 4; private rest = 0; private bars = 0;
  /** 1 in good weather, 0 in a storm. */
  level = 1;
  constructor(private readonly c: BaseAudioContext, to: AudioNode) {
    this.out = c.createGain(); this.out.gain.value = 0.5; this.out.connect(to);
    this.calm = c.createGain(); this.calm.connect(this.out);
    this.soft = c.createBiquadFilter(); this.soft.type = 'lowpass'; this.soft.frequency.value = 1500; this.soft.Q.value = 0.3; this.soft.connect(this.calm);
    // two crossed echoes stand in for a big quiet room
    this.echo = c.createGain(); this.echo.gain.value = 0.34;
    const a = c.createDelay(2), b = c.createDelay(2), f = c.createBiquadFilter(), g = c.createGain();
    a.delayTime.value = 0.47; b.delayTime.value = 0.71; f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0.42;
    this.echo.connect(a).connect(f).connect(b).connect(g).connect(a); f.connect(this.calm); b.connect(this.calm);
  }
  private voice(n: number, t: number, len: number, v: number): void {
    const c = this.c, g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + len * 0.35); g.gain.linearRampToValueAtTime(0, t + len);
    g.connect(this.soft); g.connect(this.echo);
    for (const [k, d, type] of [[1, -4, 'triangle'], [1, 5, 'triangle'], [2, 0, 'sine']] as [number, number, OscillatorType][]) { const o = c.createOscillator(); o.type = type; o.frequency.value = hz(n) * k; o.detune.value = d; const q = c.createGain(); q.gain.value = k === 2 ? 0.22 : 0.5; o.connect(q).connect(g); o.start(t); o.stop(t + len + 0.1); }
  }
  private pluck(n: number, t: number, v: number): void {
    const c = this.c, o = c.createOscillator(), p = c.createOscillator(), g = c.createGain(), q = c.createGain();
    o.type = 'sine'; p.type = 'sine'; o.frequency.value = hz(n); p.frequency.value = hz(n) * 3.01;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0002, t + 2.6);
    q.gain.setValueAtTime(0.16, t); q.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
    o.connect(g); p.connect(q).connect(g); g.connect(this.calm); g.connect(this.echo);
    o.start(t); p.start(t); o.stop(t + 2.7); p.stop(t + 2.7);
  }
  /** Keeps a few seconds written ahead. */
  update(): void {
    const c = this.c;
    this.calm.gain.setTargetAtTime(this.level, c.currentTime, 2.5);
    if (c.state !== 'running') return;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.3;
    while (this.next < c.currentTime + 1.5) this.bar();
  }
  private bar(): void {
    const len = 6.4, t = this.next, R = Math.random;
    this.next += len;
    if (this.rest > 0) { this.rest--; return; }
    if (this.level < 0.15) return;
    const K = CHORDS[this.chord];
    K.forEach((n, i) => this.voice(n, t + i * 0.12, len * 1.35, i ? 0.045 : 0.07));
    if (this.bars % 4) for (const q of [0, 1.6, 2.4, 3.2, 4.8, 5.6]) if (R() < 0.42) { this.at = Math.max(0, Math.min(SCALE.length - 1, this.at + Math.round((R() - 0.5) * 4.4))); this.pluck(SCALE[this.at], t + q + R() * 0.03, 0.05 + R() * 0.035); }
    const N = NEXT[this.chord]; this.chord = N[Math.floor(R() * N.length)];
    // a phrase of a minute or so, then quiet for about as long
    if (++this.bars % 10 === 0) { this.rest = 7 + Math.floor(R() * 8); this.chord = 0; }
  }
}
