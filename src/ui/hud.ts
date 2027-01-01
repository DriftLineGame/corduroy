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
  private readonly name = h('h2'); private readonly speed = h('b'); private readonly unit = h('span', null, ' km/h'); private readonly extra = h('span');
  private readonly tools = h('div.tools');
  private readonly gear = h('div.gear', null, this.name, h('div.big', null, h('div', null, this.speed, this.unit), this.extra), this.tools);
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
  private readonly markName = h('b'); private readonly markFar = h('small');
  private readonly mark = h('div.mark', { 'aria-hidden': 'true' }, h('i'), this.markName, this.markFar);
  private readonly cards = h('div.cards', { role: 'status' });
  private queue: { title: string; rows: [string, string][]; big: string; star: boolean; pics?: [string, string] }[] = [];
  private cardFor = 0;
  private readonly trialTime = h('b'); private readonly trialAim = h('span'); private readonly trialBar = h('i'); private readonly trialName = h('small');
  private readonly trial = h('div.trial', null, this.trialName, this.trialTime, h('div.bar', null, this.trialBar), this.trialAim);
  readonly el = h('div.hud', null, this.clock, this.gear, this.score, this.task, this.note, this.keys, this.feed, this.prompt, this.ask, this.mark, this.cards, this.trial);
  /** Seconds the grade stays up after leaving a run. */
  private graded = 0;
  private noteFor = 0;
  private last = { gear: '', task: '' };
  private away = false;
  /** Put away by the player. Prompts, news and messages still show. */
  get hidden(): boolean { return this.away; }
  set hidden(v: boolean) { this.away = v; this.el.classList.toggle('away', v); }

  /** In a challenge there is no changing machines, so those buttons are not offered. */
  fixed = false;
  miles = false;
  /** Every button, only the less obvious ones, or none. */
  amount = 'all';
  hints(list: [Glyph[], string][]): void {
    if (this.amount === 'none') list = []; else if (this.amount === 'few') list = list.filter(([g]) => !['lstick', 'rstick', 'r2', 'l2', 'r3'].includes(g[0]));
    if (this.fixed) list = list.filter(([g]) => !g.includes('l1') && !g.includes('l3'));
    this.keys.replaceChildren(...list.map(([g, t]) => h('span', null, t, ...g.map((k) => glyph(k)))));
  }
  toast(text: string, secs = 2.6): void { this.measure(); put(this.note, text); this.noteFor = secs; this.note.classList.add('on'); }
  /** News from the hill, newest at the bottom, gone after a while. */
  news(text: string, big = false): void {
    const same = this.lines.find((l) => l.e.textContent === text);
    if (same) { same.t = 9; return; }
    const e = h(`p${big ? '.big' : ''}`, null, text);
    this.feed.append(e); this.lines.push({ e, t: big ? 13 : 8 });
    while (this.lines.length > 4) this.lines.shift()!.e.remove();
  }
  clear(): void { this.queue = []; this.cardFor = 0; this.cards.replaceChildren(); this.point(null); for (const l of this.lines) l.e.remove(); this.lines = []; this.setPrompt(''); }
  setPrompt(t: string): void { if (!this.prompt.firstChild) this.prompt.append(glyph('triangle'), this.promptText); this.prompt.classList.toggle('on', !!t); if (t) put(this.promptText, t); }
  /** Points the way: where it is on the screen (0 to 1 both ways), or at the edge with an arrow when it is out of view. */
  point(m: { x: number; y: number; turn: number | null; label: string; far: string } | null): void {
    this.mark.classList.toggle('on', !!m);
    if (!m) return;
    const mid = Math.abs(m.x - 0.5) * innerWidth < this.half, y = mid && this.under ? Math.max(m.y * innerHeight, this.under + 74) : m.y * innerHeight;
    this.mark.style.transform = `translate(${(m.x * innerWidth).toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    this.mark.classList.toggle('edge', m.turn !== null);
    (this.mark.firstChild as HTMLElement).style.transform = m.turn === null ? '' : `rotate(${m.turn.toFixed(2)}rad)`;
    put(this.markName, m.label); put(this.markFar, m.far);
  }
  /** The end of a job: what it was, how it went, what it paid. One at a time. */
  card(title: string, rows: [string, string][], big: string, star = false, pics?: [string, string]): void { this.queue.push({ title, rows, big, star, pics }); }
  /** The clock of a challenge, with how far along it is and the medal still in reach. */
  setTrial(t: { name: string; time: string; aim: string; medal: string; part: number } | null): void {
    this.el.classList.toggle('timed', !!t);
    if (!t) return;
    put(this.trialName, t.name); put(this.trialTime, t.time); put(this.trialAim, t.aim);
    this.trial.dataset.medal = t.medal; this.trialBar.style.width = `${(t.part * 100).toFixed(1)}%`;
  }
  /** A quick flash of the challenge clock: good or bad. */
  flash(ok: boolean): void { this.trial.classList.remove('hit', 'miss'); void this.trial.offsetWidth; this.trial.classList.add(ok ? 'hit' : 'miss'); }
  setMoney(cash: string, crowd: string): void { put(this.cash, cash); put(this.crowd, crowd); }

  setClock(time: string, date: string, temp: number, rate: string): void {
    put(this.time, time); put(this.date, `${date}${rate}`); put(this.temp, `${Math.round(temp)} °C`);
  }
  setGear(g: GearInfo | null): void {
    this.gear.style.display = g ? '' : 'none';
    if (!g) return;
    put(this.name, g.name); put(this.speed, String(Math.abs(Math.round(g.speed * (this.miles ? 0.621371 : 1))))); put(this.unit, this.miles ? ' mph' : ' km/h'); put(this.extra, g.extra);
    const key = g.tools.map((t) => t.join()).join('|') + g.name + g.extra;
    if (key !== this.last.gear) {
      this.last.gear = key;
      this.tools.replaceChildren(...g.tools.map(([t, on]) => h(`span.${on ? 'on' : 'off'}`, null, t)));
    }
  }
  setScore(s: ScoreInfo | null): void {
    if (!s) { this.graded = 0; this.score.classList.add('calm'); return; }
    put(this.run, s.run); put(this.grade, s.grade === '-' ? '' : s.grade); put(this.pct, `${s.percent.toFixed(s.percent < 10 ? 1 : 0)}% ${s.what ?? 'groomed'}`); put(this.pass, s.pass);
    const w = `${s.percent.toFixed(1)}%`;
    if (this.bar.style.width !== w) this.bar.style.width = w;
    this.graded = 4;
    this.score.classList.remove('calm');
  }
  setTask(t: string): void { if (t !== this.last.task) { this.last.task = t; put(this.task, t); this.measure(); } }
  /** How far down the task line reaches, so the marker and messages stay clear of it. Read only when it changes. */
  private under = 0; private half = 0;
  private measure(): void {
    const r = this.task.getBoundingClientRect(), top = this.el.getBoundingClientRect().top;
    this.under = r.bottom; this.half = r.width / 2 + 60;
    this.note.style.top = r.height ? `max(13%, ${(r.bottom - top + 8).toFixed(0)}px)` : '';
  }

  update(dt: number): void {
    if (this.cardFor > 0) { this.cardFor -= dt; if (this.cardFor < 0.5) this.cards.firstElementChild?.classList.add('out'); if (this.cardFor <= 0) this.cards.replaceChildren(); } else if (this.queue.length) {
      const c = this.queue.shift()!;
      this.cards.replaceChildren(h(`div.card${c.star ? '.star' : ''}`, null, c.pics ? h('div.wipe', null, h('img', { src: c.pics[0], alt: 'Before' }), h('img.after', { src: c.pics[1], alt: 'After' }), h('i'), h('span', null, 'Before'), h('span.r', null, 'After')) : null, h('h2', null, c.title), h('dl', null, ...c.rows.flatMap(([a, b]) => [h('dt', null, a), h('dd', null, b)])), h('strong', null, c.big)));
      this.cardFor = c.pics ? 11 : 6.5;
    }
    if (this.graded > 0 && (this.graded -= dt) <= 0) this.score.classList.add('calm');
    for (const l of [...this.lines]) { l.t -= dt; if (l.t < 0.6) l.e.classList.add('out'); if (l.t <= 0) { l.e.remove(); this.lines.splice(this.lines.indexOf(l), 1); } }
    if (this.noteFor > 0 && (this.noteFor -= dt) <= 0) this.note.classList.remove('on');
  }
}
