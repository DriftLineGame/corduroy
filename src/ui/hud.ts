import { h, put } from './dom';
import { glyph, type Glyph } from './icons';

export interface GearInfo {
  name: string; speed: number; tools: [string, boolean][]; extra: string;
}
export interface ScoreInfo { run: string; percent: number; grade: string; pass: string; what?: string }

/** Small and quiet: each part shows itself when it has news, then fades. */
export class Hud {
  private readonly time = h('b'); private readonly date = h('span'); private readonly temp = h('span'); private readonly cash = h('span.cash'); private readonly crowd = h('span');
  private readonly clock = h('div.clock', null, this.time, this.date, this.temp, this.cash, this.crowd);
  private readonly name = h('h2'); private readonly speed = h('b'); private readonly extra = h('span');
  private readonly tools = h('div.tools');
  private readonly gear = h('div.gear', null, this.name, h('div.big', null, h('div', null, this.speed, h('span', null, ' km/h')), this.extra), this.tools);
  private readonly grade = h('span'); private readonly pct = h('small'); private readonly bar = h('i'); private readonly pass = h('div.pass'); private readonly run = h('div');
  private readonly score = h('div.score.calm', null, this.run, h('div.grade', null, this.grade, this.pct), h('div.bar', null, this.bar), this.pass);
  private readonly task = h('div.task');
  private readonly note = h('div.toast', { role: 'status' });
  private readonly keys = h('div.controls');
  private readonly feed = h('div.news', { role: 'log' });
  private readonly prompt = h('div.prompt'); private readonly promptText = h('span');
  private lines: { e: HTMLElement; t: number }[] = [];
  readonly el = h('div.hud', null, this.clock, this.gear, this.score, this.task, this.note, this.keys, this.feed, this.prompt);
  private readonly wake = { clock: 8, gear: 8, score: 0, task: 8, keys: 12 };
  private noteFor = 0;
  always = false;
  private last = { gear: '', score: '', task: '', speed: 0 };

  hints(list: [Glyph[], string][]): void {
    this.keys.replaceChildren(...list.map(([g, t]) => h('span', null, t, ...g.map((k) => glyph(k)))));
    this.wake.keys = 11;
  }
  toast(text: string, secs = 2.6): void { put(this.note, text); this.noteFor = secs; this.note.classList.add('on'); }
  /** News from the hill, newest at the bottom, gone after a while. */
  news(text: string, big = false): void {
    const same = this.lines.find((l) => l.e.textContent === text);
    if (same) { same.t = 9; return; }
    const e = h(`p${big ? '.big' : ''}`, null, text);
    this.feed.append(e); this.lines.push({ e, t: big ? 13 : 8 });
    while (this.lines.length > 4) this.lines.shift()!.e.remove();
  }
  clear(): void { for (const l of this.lines) l.e.remove(); this.lines = []; this.setPrompt(''); }
  setPrompt(t: string): void { if (!this.prompt.firstChild) this.prompt.append(glyph('triangle'), this.promptText); this.prompt.classList.toggle('on', !!t); if (t) put(this.promptText, t); }
  setMoney(cash: string, crowd: string): void { if (put(this.cash, cash) || put(this.crowd, crowd)) this.wake.clock = Math.max(this.wake.clock, 4); }
  poke(): void { this.wake.clock = this.wake.gear = this.wake.task = 6; }

  setClock(time: string, date: string, temp: number, rate: string): void {
    put(this.time, time); put(this.date, `${date}${rate}`); put(this.temp, `${Math.round(temp)} °C`);
  }
  setGear(g: GearInfo | null): void {
    this.gear.style.display = g ? '' : 'none';
    if (!g) return;
    put(this.name, g.name); put(this.speed, String(Math.abs(Math.round(g.speed)))); put(this.extra, g.extra);
    const key = g.tools.map((t) => t.join()).join('|') + g.name + g.extra;
    if (key !== this.last.gear) {
      this.last.gear = key;
      this.tools.replaceChildren(...g.tools.map(([t, on]) => h(`span.${on ? 'on' : 'off'}`, null, t)));
      this.wake.gear = 6;
    }
    // a big change of pace brings the speed back for a moment
    if (Math.abs(g.speed - this.last.speed) > 6) { this.last.speed = g.speed; this.wake.gear = Math.max(this.wake.gear, 3); }
  }
  setScore(s: ScoreInfo | null): void {
    if (!s) return;
    put(this.run, s.run); put(this.grade, s.grade === '-' ? '' : s.grade); put(this.pct, `${s.percent.toFixed(s.percent < 10 ? 1 : 0)}% ${s.what ?? 'groomed'}`); put(this.pass, s.pass);
    const w = `${s.percent.toFixed(1)}%`;
    if (this.bar.style.width !== w) this.bar.style.width = w;
    const key = s.run + s.grade + s.pass + Math.floor(s.percent);
    if (key !== this.last.score) { this.last.score = key; this.wake.score = 7; }
  }
  setTask(t: string): void { if (t !== this.last.task) { this.last.task = t; put(this.task, t); this.wake.task = 9; } }

  update(dt: number): void {
    for (const [k, e] of [['clock', this.clock], ['gear', this.gear], ['score', this.score], ['task', this.task], ['keys', this.keys]] as const) {
      this.wake[k] -= dt;
      const calm = this.wake[k] <= 0 && !(this.always && k !== 'keys');
      if ((e as any)._calm !== calm) { (e as any)._calm = calm; e.classList.toggle('calm', calm); }
    }
    for (const l of [...this.lines]) { l.t -= dt; if (l.t < 0.6) l.e.classList.add('out'); if (l.t <= 0) { l.e.remove(); this.lines.splice(this.lines.indexOf(l), 1); } }
    if (this.noteFor > 0 && (this.noteFor -= dt) <= 0) this.note.classList.remove('on');
  }
}
