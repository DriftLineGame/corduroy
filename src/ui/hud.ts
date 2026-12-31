import { h, put } from './dom';
import { glyph, type Glyph } from './icons';

export interface GearInfo {
  name: string; speed: number; tools: [string, boolean][]; extra: string;
}
export interface ScoreInfo { run: string; percent: number; grade: string; pass: string; what?: string }

/** Clock, money, speed, job and buttons stay on screen. The player can put them away for a while; they come back on the next load. */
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
  /** Tap the question mark for help with whatever is close by. */
  onHelp: () => void = () => {};
  private readonly ask = h('button.ask', { type: 'button', 'aria-label': 'Help', tabindex: -1, onclick: () => this.onHelp() }, '?');
  private readonly feed = h('div.news', { role: 'log' });
  private readonly prompt = h('div.prompt'); private readonly promptText = h('span');
  private lines: { e: HTMLElement; t: number }[] = [];
  readonly el = h('div.hud', null, this.clock, this.gear, this.score, this.task, this.note, this.keys, this.feed, this.prompt, this.ask);
  /** Seconds the grade stays up after leaving a run. */
  private graded = 0;
  private noteFor = 0;
  private last = { gear: '', task: '' };
  private away = false;
  /** Put away by the player. Prompts, news and messages still show. */
  get hidden(): boolean { return this.away; }
  set hidden(v: boolean) { this.away = v; this.el.classList.toggle('away', v); }

  hints(list: [Glyph[], string][]): void {
    this.keys.replaceChildren(...list.map(([g, t]) => h('span', null, t, ...g.map((k) => glyph(k)))));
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
  setMoney(cash: string, crowd: string): void { put(this.cash, cash); put(this.crowd, crowd); }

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
    }
  }
  setScore(s: ScoreInfo | null): void {
    if (!s) return;
    put(this.run, s.run); put(this.grade, s.grade === '-' ? '' : s.grade); put(this.pct, `${s.percent.toFixed(s.percent < 10 ? 1 : 0)}% ${s.what ?? 'groomed'}`); put(this.pass, s.pass);
    const w = `${s.percent.toFixed(1)}%`;
    if (this.bar.style.width !== w) this.bar.style.width = w;
    this.graded = 4;
    this.score.classList.remove('calm');
  }
  setTask(t: string): void { if (t !== this.last.task) { this.last.task = t; put(this.task, t); } }

  update(dt: number): void {
    if (this.graded > 0 && (this.graded -= dt) <= 0) this.score.classList.add('calm');
    for (const l of [...this.lines]) { l.t -= dt; if (l.t < 0.6) l.e.classList.add('out'); if (l.t <= 0) { l.e.remove(); this.lines.splice(this.lines.indexOf(l), 1); } }
    if (this.noteFor > 0 && (this.noteFor -= dt) <= 0) this.note.classList.remove('on');
  }
}
