import { LINES, PARK, PRESETS, isJump, shapeOf, spec } from '../resort/park';
import { designScreen } from './designer';
import type { Game } from '../game/game';
import { MOST, about, type Contract } from '../resort/contracts';
import type { Tab } from './screens';
import { PEAK, PATHS, RUNS, ratingOf, type Rating } from '../world/layout';
import { SPEEDS, dateText } from '../game/clock';
import { SUMMIT_LIFT, DIFFICULTY, EXTRAS, GUNS, HANDS, HYDRANT, LIFTMODEL, LIFTS, LOAN, LOCALS, MODEL, MODELS, SWITCHES, TOWER, money, type Difficulty, type Extra, type Switch } from '../resort/data';
import { FAULTS, TASK, type DayReport, type Gun, type Rig, type Season, type Task } from '../resort/resort';
import { HEADINGS, Ledger, type Sums } from '../resort/ledger';
import { SKY, WILD, WINTER, skyName, type Guess } from '../resort/weather';
import { RATING_NAME } from '../resort/trails';
import type { Review } from '../resort/guests';
import { CHEFS, DISH, DISHES, DROP, STUFF, STUFFS } from '../resort/food';
import { Btn } from '../input/input';
import { h } from './dom';
import { glyph } from './icons';
import { button, choice, slider, toggle, type Screen } from './menu';
import { splashMark } from './splash';
import { freePanel } from './modes';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const deg = (v: number) => `${Math.round(v) || 0}°`;
const stars = (v: number) => h('span.stars', { role: 'img', 'aria-label': `${v.toFixed(1)} stars out of 5` }, h('i', { style: `width:${(v / 5) * 100}%` }, '★★★★★'), '★★★★★');
export const badge = (r: Rating) => h(`span.badge.${r}`, { role: 'img', 'aria-label': RATING_NAME[r] });
const list = (...k: (HTMLElement | null | false)[]) => h('div.list.inset2', null, ...k);
const quiet = (t: string) => h('p.quiet', null, t);
const who = (id: string) => HANDS.find((x) => x.id === id)!.name;
/** The highlight starts here when the page opens. */
const firstly = (e: HTMLElement) => { e.setAttribute('data-first', ''); return e; };
const small = (t: string) => t.toLowerCase();

/** A page that redraws itself after a choice and keeps the highlight where it was. */
function live(g: Game, tag: string, make: () => (HTMLElement | null | false)[]): HTMLElement {
  const box = h(tag) as HTMLElement & { redraw: (key?: string) => void };
  box.redraw = (key) => {
    const page = box.closest('.page'), y = page?.scrollTop ?? 0;
    box.replaceChildren(...(make().filter(Boolean) as HTMLElement[]));
    if (key !== undefined) g.menus.refocus(key);
    if (page) page.scrollTop = y;
  };
  box.redraw();
  return box;
}
const redo = (e: HTMLElement, key?: string) => (e as unknown as { redraw: (k?: string) => void }).redraw(key);
/** The full-size tablet frame around one page. */
export function frame(g: Game, title: string, body: HTMLElement, back?: () => void, extra: Partial<Screen> = {}): Screen {
  return { el: h('div.screen.tablet', null, h('div.sheet', null, h('div.tabs', null, h('button.on', { type: 'button' }, title)), h('div.page', null, body), h('div.foot', null, h('span.by', null, splashMark(), 'Powered by SCODE'), h('div.hints', null, h('span', null, glyph('cross', 'Enter'), 'Choose'), back ? h('span', null, glyph('circle', 'Esc'), 'Back') : null)))), back: back && (() => back()), ...extra };
}

// ------------------------------------------------------------------ overview
export interface Alert { text: string; tab?: Tab; act?: [string, () => void] }
/** Everything that needs a decision, worst first. */
export function alerts(g: Game): Alert[] {
  const R = g.hill.resort, s = R.s, out: Alert[] = [], e = s.event, cash = R.cash;
  if (e?.kind === 'race' && e.state === 'offered') out.push({ text: `The ski club wants to race on ${RUNS.find((r) => r.id === e.run)?.name} on ${dateText(Math.floor(e.until / 24))}. It must be 95% groomed at grade A by ${R.clock(e.until)}. Prize ${money(e.prize)}`, act: ['Accept the race', () => R.accept(true)] });
  if (e?.kind === 'contest' && e.state === 'offered') out.push({ text: `Riders want a contest in your park on ${dateText(Math.floor(e.until / 24))}. It needs four things to ride, 80% in shape at ${R.clock(e.until)}. You earn ${money(e.prize)}`, act: ['Hold the contest', () => R.accept(true)] });
  if (e?.kind === 'contest' && e.state === 'on') out.push({ text: `Park contest at ${R.clock(e.until)} on ${dateText(Math.floor(e.until / 24))}. Have four things to ride, 80% in shape` });
  if (e?.kind === 'race' && e.state === 'on') out.push({ text: `Race on ${RUNS.find((r) => r.id === e.run)?.name} at ${R.clock(e.until)} on ${dateText(Math.floor(e.until / 24))}. Groom it to 95% at grade A the night before` });
  if (e?.kind === 'rescue') out.push({ text: `Someone is hurt on ${RUNS.find((r) => r.id === e.run)?.name}. Reach them on skis or the snowmobile`, tab: 'Map' });
  if (e?.kind === 'tow') out.push({ text: 'A car is stuck on the access road. Tow it with the truck', tab: 'Map' });
  if (s.food?.list) out.push({ text: `${R.food.chef?.name ?? 'The chef'} sent this week's food list: ${money(R.food.cost(s.food.list.cases))}`, tab: 'Lodge' });
  if (s.food?.pallets.length) out.push({ text: 'A pallet of food is outside. Bring it to the delivery door behind the lodge with the forklift', tab: 'Lodge' });
  // rare weather: today's, or what is due tomorrow
  const due0 = R.shutDay, W = due0 < 0 ? undefined : R.weather.day(due0).wild;
  if (W && s.phase === 'season') { const q = WILD[W], kept = s.shut === due0, when = due0 === R.day ? 'today' : 'tomorrow'; out.push({ text: `${q.name} ${when}. ${due0 === R.day ? q.now : q.before}${kept ? `. The hill stays closed ${when}` : q.close ? '. Most hills would stay closed, and passes are paid back if the lift cannot run' : ''}`, act: kept ? [`Open ${when} after all`, () => R.keepShut(false)] : [`Stay closed ${when}`, () => R.keepShut(true)] }); }
  if (s.lift.iced) out.push({ text: 'The lift is coated in ice. Once the rain stops, walk to the lower station and knock it off' });
  if (s.lift.fault) out.push({ text: 'The lift has stopped. Walk to the lower station and look' });
  if (s.phase === 'before') out.push({ text: R.offers().some((o) => o.ok) ? 'There is enough snow to open. Pick runs and open for the winter' : 'The hill is shut until there is enough snow. Make some on a cold night, or wait for a storm', tab: R.offers().some((o) => o.ok) ? 'Runs' : 'Weather' });
  const soon = R.bills(8).filter((b) => b.amount > 0), due = soon.reduce((a, b) => a + b.amount, 0);
  if (due > cash) out.push({ text: `Bills of ${money(due)} are due by ${dateText(soon[soon.length - 1].day)}, and you have ${money(cash)}`, tab: 'Money' });
  if (s.missed) out.push({ text: `${s.missed} loan payment${s.missed > 1 ? 's' : ''} missed. ${s.level === 'relaxed' ? 'The bank is patient' : 'After three, the bank acts'}`, tab: 'Money' });
  for (const m of [...s.rigs, ...s.guns, ...s.towers]) if (m.rent && m.rent.until <= R.day) out.push({ text: `${R.nameOf(m.uid)} is due back${m.rent.until < R.day ? ', and late fees are running' : ' today'}. Bring it to the garage`, tab: 'Garage' });
  for (const m of s.rigs) if (m.broken) out.push({ text: `The ${small(MODEL[m.model].name)} has broken down`, tab: 'Garage' }); else if (m.cond < 0.35 && !s.off.breakdowns) out.push({ text: `The ${small(MODEL[m.model].name)} is worn out and may break down`, tab: 'Garage' });
  if (s.lift.health < 0.45 && !s.off.breakdowns) out.push({ text: `The lift is worn. A service costs ${money(R.serviceCost())} plus wages`, tab: 'Crew' });
  for (const id in s.off.fuel ? {} : Object.fromEntries(s.rigs.map((r) => [r.uid, 1]))) { const m = s.rigs.find((r) => r.uid === id)!; if (m.fuel < 0.12) out.push({ text: `The ${small(MODEL[m.model].name)} is nearly out of fuel`, tab: 'Garage' }); }
  if (s.phase === 'season') { const lot = R.parking() / (60 + 40 * (s.extras.lot ?? 0)) / 2.6; if (lot < 0.6) out.push({ text: `Only ${Math.max(0, Math.round(lot * 100))}% of the parking lot is clear. That limits how many can come`, tab: 'Crew' }); if (!R.roadOpen()) out.push({ text: 'The access road is buried. Nobody can reach the hill until it is plowed' }); }
  return out;
}
export function overviewPage(g: Game, go: (t: Tab) => void, saves: () => void, load: () => void): HTMLElement {
  const R = g.hill.resort;
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, w = R.now, A = alerts(g), T = R.today, open = R.open.length;
    const state = s.phase === 'before' ? 'Not open yet' : R.lifts ? `Open until ${R.clock(R.today.stage === 4 ? R.hours.end : R.hours.shut)}` : R.waiting ? `Guests are lining up. First chair at ${R.clock(R.today.stage === 1 ? R.hours.open : R.hours.night)}` : `Shut until ${R.clock(R.hours.open)}`; void open;
    const skip = (label: string, hours: () => number, note?: string) => button(label, () => { const cut = g.skip(hours()); redo(box, label); if (cut) g.menus.first(); }, { note });
    const fact = (k: string, v: string | HTMLElement) => [h('dt', null, k), h('dd', null, v)];
    return [
      h('div', null,
        h('h2', null, `${DAYS[R.weekday()]} ${g.clock.date}, ${g.clock.time}`),
        h('dl.facts', null, ...fact('Hill', state), ...fact('Weather', `${w.wild ? WILD[w.wild].name : skyName(w)}, ${deg(w.temp)}, wind ${Math.round(w.wind * 3.6)} km/h`), ...fact('Cash', money(R.cash)), ...fact('Rating', h('span', null, stars(s.stars), ` ${s.stars.toFixed(1)}`)),
          ...fact('Guests', s.phase === 'season' ? `${R.onHill} here now, ${T.guests} today${R.line > 20 ? `, ${R.waitMinutes} min line` : ''}` : 'None yet'), ...(R.holiday() ? fact('Holiday', `It is ${R.holiday()}. Expect a crowd`) : [])),
        list(button('Back to the hill', () => g.resume(), { first: true }), skip('Skip one hour', () => 1),
          skip('Skip to the evening', () => g.hoursTo(R.s.evening ? R.hours.night : 16), R.clock(R.s.evening ? R.hours.night : 16)), skip('Skip to early morning', () => g.hoursTo(6.5), '6:30'), skip('Skip to opening', () => g.hoursTo(R.hours.open), R.clock(R.hours.open)), skip('Skip a whole day', () => 24),
          button('Save', () => g.save(g.slot).then(() => g.menus.refocus('Save')), { note: `Slot ${g.slot}` }), button('Save to another slot', saves), button('Load game', load), button('Save and quit to title', () => g.quit()))),
      h('div', null,
        choice('Clock speed', SPEEDS.map((q) => [q, q === 1 ? 'Real time' : `${q}x`] as [typeof q, string]), g.clock.speed, (v) => { g.clock.speed = v; }, 'Machines and people always move in real time'),
        h('h2', { style: 'margin-top:1rem' }, A.length ? 'Needs you' : 'Nothing needs you right now'),
        ...A.map((a) => h('div.alert', null, h('p', null, a.text), a.act ? button(a.act[0], () => { a.act![1](); redo(box, ''); }) : a.tab ? button(`Open ${a.tab}`, () => go(a.tab!), { key: `${a.tab}${a.text.slice(0, 20)}` }) : null)),
        s.goals.length ? h('h3', null, 'Season goals') : null, ...s.goals.map((q) => goal(g, q)),
        h('h3', null, 'Radio'), ...(s.radio.length ? s.radio.slice(0, 7).map((q) => h('p.radio', null, h('small', null, `${dateText(Math.floor(q.t / 24))} ${R.clock(q.t)}`), q.text)) : [quiet('Quiet so far')])),
    ];
  });
  return box;
}
function goal(g: Game, q: { id: string; text: string; reward: number; done: boolean; aim: number }): HTMLElement {
  const p = Math.max(0, Math.min(1, g.hill.resort.progress(q)));
  return h('div.goal', null, h('p', null, `${q.done ? 'Done: ' : ''}${q.text}`, h('small', null, money(q.reward))), h('div.bar', { role: 'img', 'aria-label': `${Math.floor(p * 100)}%` }, h('i', { style: `width:${q.done ? 100 : p * 100}%` })));
}

// ------------------------------------------------------------------ weather
export function weatherPage(g: Game): HTMLElement {
  const R = g.hill.resort, W = R.weather, d = R.day, w = R.now, days = [0, 1, 2, 3, 4, 5].map((k) => W.guess(d, k)), fall = (q: Guess) => (q.fall < 0.5 ? 'Dry' : q.sky === 'rain' || q.t > 1.5 ? `${Math.round(q.fall)} mm rain` : `${Math.round(q.fall)} cm`);
  const night = W.gunHours(d, 0);
  const box: HTMLElement = h('div', null,
    ...(R.s.free ? [freePanel(g, (k) => { const n = weatherPage(g); box.replaceWith(n); g.menus.refocus(k); })] : []),
    h('div.nowsky', null, sky(w.wild ?? w.sky), h('div', null, h('h2', null, `${w.wild ? WILD[w.wild].name : skyName(w)}, ${deg(w.temp)}`), h('p', null, `Wind ${Math.round(w.wind * 3.6)} km/h. Humidity ${Math.round(w.hum)}%. ${R.s.off.cold ? 'Snow guns work in any weather on this hill.' : w.wet < -2 ? `Cold enough for snow guns (${deg(w.wet)} in damp air).` : `Too warm for snow guns. They need -2° in damp air, and it is ${deg(w.wet)}.`}`), h('p.quiet0', null, `This winter: ${R.winter.hint.toLowerCase()}. ${Math.round(R.s.fell)} cm has fallen so far.`))),
    h('div.days', null, ...days.map((q, k) => h(q.wild ? 'div.day.wild' : 'div.day', null, h('b', null, k ? `${DAYS[R.weekday(d + k)]} ${dateText(d + k)}` : 'Today'), sky(q.wild ?? q.sky), h('span', null, q.wild ? WILD[q.wild].name : SKY[q.sky]), h('span.temps', null, `${deg(q.hi)}`, h('small', null, deg(q.lo))), h('span', null, fall(q)), h('small', null, `Wind ${Math.round(q.wind * 3.6)} km/h`), R.s.off.cold ? null : h('small', null, `Guns: ${W.gunHours(d, k)} h tonight`), h('small', null, k ? `${Math.round(q.sure * 100)}% sure` : 'Certain')))),
    ...days.flatMap((q, k) => (q.wild && (!k || q.nth === 0) ? [h('p.rare', null, h('b', null, `${WILD[q.wild].name}${k ? `, ${DAYS[R.weekday(d + k)]}` : ' today'}. `), `${WILD[q.wild].about}. ${k ? WILD[q.wild].before : WILD[q.wild].now}.`)] : [])),
    h('p.quiet', { style: 'margin-top:1rem' }, `${night > 5 ? 'Tonight is a good night to make snow.' : night ? 'Tonight has a short cold spell.' : 'No snowmaking tonight.'} Storms bury your grooming but fill the runs. After heavy snow, plow the lot before opening. Rain and thaws eat thin snow first.`),
    list(button('Back to the hill', () => g.resume(), { first: true })));
  return box;
}
/** Small drawn pictures, so the weather reads without colour. */
function sky(k: string): HTMLElement {
  const cloud = '<path d="M14 34h21a8 8 0 0 0 1-15.9A12 12 0 0 0 13.500 17 8.600 8.600 0 0 0 14 34Z" fill="#c6d3e4"/>', sun = '<circle cx="24" cy="24" r="8.500" fill="#ffc364"/><g stroke="#ffc364" stroke-width="2.600" stroke-linecap="round"><path d="M24 8v4M24 36v4M8 24h4M36 24h4M12.700 12.700l2.800 2.800M32.500 32.500l2.800 2.800M12.700 35.300l2.800-2.800M32.500 15.500l2.800-2.800"/></g>';
  const flake = (x: number, y: number) => `<path d="M${x} ${y - 3}v6M${x - 2.6} ${y - 1.5}l5.200 3M${x - 2.6} ${y + 1.5}l5.200-3" stroke="#f2f6fb" stroke-width="1.500" stroke-linecap="round"/>`, drop = (x: number) => `<path d="M${x} 37l-2 6" stroke="#8fc3f2" stroke-width="2.400" stroke-linecap="round"/>`;
  const P: Record<string, string> = { clear: sun, cloudy: cloud, flurries: cloud + flake(24, 41), snow: cloud + flake(16, 41) + flake(24, 43) + flake(32, 41), blizzard: cloud + flake(14, 41) + flake(24, 43) + flake(34, 41) + '<path d="M6 11h13M4 6h9" stroke="#f2f6fb" stroke-width="2" stroke-linecap="round"/>', fog: '<g stroke="#c6d3e4" stroke-width="3" stroke-linecap="round"><path d="M9 16h28M13 23h26M8 30h26M14 37h22"/></g>', rain: cloud + drop(17) + drop(25) + drop(33), rainstorm: cloud + drop(14) + drop(36) + '<path d="M26 33l-5 7h5l-3 6 8-8h-5l3-5Z" fill="#ffc364"/>', heat: sun + '<path d="M10 43q4-3 8 0t8 0 8 0 6-1" fill="none" stroke="#ff9a5c" stroke-width="2.600" stroke-linecap="round"/>', ice: cloud + '<path d="M14 35h4l-2 9ZM22 35h4l-2 11ZM30 35h4l-2 8Z" fill="#bfe6ff"/>', gale: '<g fill="none" stroke="#c6d3e4" stroke-width="3" stroke-linecap="round"><path d="M7 18h24a5 5 0 1 0-5-5M5 25h34a5 5 0 1 1-5 5M10 32h16a4 4 0 1 1-4 4"/></g>', freeze: '<path d="M20 7a4 4 0 0 1 8 0v20a9 9 0 1 1-8 0Z" fill="none" stroke="#bfe6ff" stroke-width="2.600"/><circle cx="24" cy="35" r="5" fill="#8fc3f2"/>' + flake(38, 15) + flake(9, 20), bigsnow: cloud + flake(12, 40) + flake(20, 43) + flake(28, 40) + flake(36, 43) + flake(8, 9) + flake(40, 8), thaw: sun + '<path d="M36 34c3 4 4 5.500 4 7.500a4 4 0 0 1-8 0c0-2 1-3.500 4-7.500Z" fill="#8fc3f2"/>' };
  const e = h('span.sky', { 'aria-hidden': 'true' }); e.innerHTML = `<svg viewBox="0 0 48 48">${P[k] ?? cloud}</svg>`; return e;
}

// ------------------------------------------------------------------ runs, prices and opening
export function runsPage(g: Game): HTMLElement {
  const R = g.hill.resort;
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, A = R.advice(), before = s.phase === 'before', fair = R.fair(), H = R.hours, night = s.evening ? R.nights : [];
    const flip = (id: string, dark: boolean, on: boolean) => button(dark ? 'Night' : 'Day', () => { const no = R.setRun(id, dark, !on); if (no) g.hud.toast(no, 3); redo(box, `${id}${dark ? 'n' : 'd'}`); }, { key: `${id}${dark ? 'n' : 'd'}`, note: on ? 'Open' : 'Closed' });
    const time = (label: string, k: keyof typeof H, lo: number, hi: number) => slider(label, H[k], lo, hi, 0.5, (v) => R.clock(v), (v) => { R.setHours(k, v); });
    // what goes against the advice, said once
    const odd = s.runs.filter((id) => !A.runs.includes(id)).map((id) => { const o = A.offers.find((q) => q.run === id); return o ? `${o.name}: ${small(o.why)}` : ''; }).filter(Boolean);
    const over = s.limit > A.limit + 5;
    const open = () => {
      const start = () => { const no = R.startSeason(); if (no) g.hud.toast(no, 3); else { g.menus.clear(); g.resume(); } };
      if (![...s.runs, ...night].some((id) => A.offers.find((q) => q.run === id)?.can)) return void g.menus.push(note(g, 'Nothing can open yet', `${A.text}. Pick a run with at least 12 cm of snow and no trees.`));
      if (odd.length || over) g.menus.push({ ...dialogBox('The ski patrol is not sure', [...odd, over ? `${s.limit} passes is more than the ${A.limit} they suggest` : ''].filter(Boolean).join('. ') + '. Guests may be unhappy.', [button('Wait', () => g.menus.pop(), { first: true }), button('Open anyway', start)]), back: () => g.menus.pop() }); else start();
    };
    return [
      h('div', null, h('h2', null, 'Open and close runs'), h('p.quiet0', null, before ? 'Pick what opens by day and at night. Nothing opens until you open for the winter.' : 'Changes happen right away, even with guests here. Nobody new can ski a closed run.'),
        ...RUNS.map((r) => { const o = A.offers.find((q) => q.run === r.id)!, sc = g.scores.score(r.id), brush = R.trails.brush(r.id), day = s.runs.includes(r.id), eve = night.includes(r.id), no = R.nightWhy(o), lit = Math.round(o.c.light * 100);
          const wait = day && !o.can;
          const row = h(`div.runrow${day || eve ? '.open' : ''}`, null, badge(ratingOf(r)), h('div', null, h('b', null, r.name), h('small', null, `${Math.round(PATHS[r.id].len)} m, ${RATING_NAME[ratingOf(r)].toLowerCase()}`), h('p', null, brush ? `${o.why}, ${brush} trees left` : `${o.why}. ${Math.round(sc.percent)}% groomed${sc.grade === '-' ? '' : `, grade ${sc.grade}`}${s.towers.length ? `. ${no && !brush ? no : `${lit}% lit`}` : ''}`), wait ? h('p', null, 'It opens by day as soon as it has enough snow.') : null),
            h('div.acts', null, flip(r.id, false, day), flip(r.id, true, eve)));
          for (const [i, on] of [[0, day], [1, eve]] as [number, boolean][]) { const b = row.querySelectorAll('.acts button')[i]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
          return row; }),
        h('h2', { style: 'margin-top:1.2rem' }, 'Opening hours'), time('First chair', 'open', 8, 12), time('Last chair', 'shut', 11, 18),
        ...(s.towers.length || s.evening ? [time('Night skiing starts', 'night', 11, 20), time('Night skiing ends', 'end', 15, 23)] : []),
        quiet(`Guests start to arrive at ${R.clock(H.open - 0.75)} and wait in line until the first chair. Longer hours bring more people and cost more in wages. It gets dark at about 16:30.${s.towers.length ? '' : ' Night skiing needs light towers beside a run. Find them in the garage.'}`)),
      h('div', null, h('h2', null, 'What the ski patrol says'), h('p.advice', null, `${A.text.replace(/\.+$/, '')}.`), before ? null : h('p.quiet0', null, 'A run left on opens each morning if it safely can.'),
        slider('Day pass', s.price, 10, 150, 1, (v) => money(v), (v) => { s.price = v; }), quiet(`Guests think about ${money(fair)} is fair for this hill today. Fewer come when it costs more.`),
        slider('Passes to sell each day', s.limit || A.limit, 10, 1500, 10, (v) => String(v), (v) => { s.limit = Math.abs(v - A.limit) < 5 ? 0 : v; }), quiet(s.limit ? `You set this. The patrol suggests ${A.limit}` : `Following the patrol's advice, ${A.limit} today`),
        s.limit ? list(button('Follow the advice again', () => { s.limit = 0; redo(box, 'Passes to sell each day'); })) : null,
        s.evening ? slider('Night pass', s.evePrice, 5, 100, 1, (v) => money(v), (v) => { s.evePrice = v; }) : null,
        list(before ? button('Open for the winter', open, { first: true, note: `Opens every day at ${R.clock(H.open)}` }) : button('Back to the hill', () => g.resume(), { first: true }), !before && R.day > 80 ? button('Close for the winter', () => g.menus.push({ ...dialogBox('Close for the winter?', 'The season ends today and summer begins. The next winter starts on December 1.', [button('Keep going', () => g.menus.pop(), { first: true }), button('Close', () => { g.menus.clear(); R.endSeason('The season is over'); })]), back: () => g.menus.pop() })) : null)),
    ];
  });
  return box;
}
const dialogBox = (title: string, text: string, buttons: HTMLElement[]): Screen => ({ el: h('div.screen.dialog', null, h('div', { role: 'dialog', 'aria-label': title }, h('h2', null, title), h('p', null, text), h('div.list', { style: 'padding-left:.95rem' }, ...buttons))) });
const note = (g: Game, title: string, text: string): Screen => ({ ...dialogBox(title, text, [button('Got it', () => g.menus.pop(), { first: true })]), back: () => g.menus.pop() });

// ------------------------------------------------------------------ crew
/** What was last picked, so ordering the same job again is quick. */
const pick = { task: 'groom' as Task, target: '', hand: 'nell', rig: '' };
export function crewPage(g: Game): HTMLElement {
  const R = g.hill.resort;
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, P = pick, targets: [string, string][] = P.task === 'groom' || P.task === 'spread' ? RUNS.filter((r) => !R.trails.brush(r.id)).map((r) => [r.id, r.name]) : P.task === 'clear' ? RUNS.filter((r) => R.trails.brush(r.id)).map((r) => [r.id, r.name]) : P.task === 'fix' ? s.rigs.map((r) => [r.uid, MODEL[r.model].name]) : [['', P.task === 'lift' ? 'Chairlift' : P.task === 'park' ? 'Terrain park' : 'Parking lot']];
    if (!targets.some(([id]) => id === P.target)) P.target = targets[0]?.[0] ?? '';
    const need = R.needs(P.task), rigs = s.rigs.filter((r) => need.includes(MODEL[r.model].kind));
    if (!rigs.some((r) => r.uid === P.rig)) P.rig = rigs.find((r) => !r.busy)?.uid ?? rigs[0]?.uid ?? '';
    const H = R.hand(P.hand), q = need.length && !rigs.length ? { hours: 0, pay: 0, parts: 0, why: `You need a ${need[0] === 'mulcher' ? 'mulcher. Buy or rent one in the garage' : need[0]}` } : !targets.length ? { hours: 0, pay: 0, parts: 0, why: 'Nothing to clear' } : R.quote(P.task, P.target, P.hand, P.rig), m = s.rigs.find((r) => r.uid === P.rig), driving = m && g.at >= 0 && g.machines[g.at]?.id === m.uid;
    const say = (no: string) => { if (no) g.hud.toast(no, 3.5); redo(box, no ? 'Start now' : ''); };
    return [
      h('div', null, h('h2', null, 'Give someone a job'),
        choice('Job', (Object.keys(TASK) as Task[]).map((t) => [t, TASK[t]]), P.task, (v) => { P.task = v; P.target = ''; P.rig = ''; redo(box, 'Job'); }),
        targets.length ? choice('Where', targets, P.target, (v) => { P.target = v; redo(box, 'Where'); }) : null,
        rigs.length ? choice('Machine', rigs.map((r) => [r.uid, MODEL[r.model].name]), P.rig, (v) => { P.rig = v; redo(box, 'Machine'); }) : null,
        choice('Who', HANDS.map((x) => [x.id, x.name]), P.hand, (v) => { P.hand = v; redo(box, 'Who'); }, `${H.note}. Skill ${Math.round(H.skill * 100)}%, ${money(H.rate)} an hour`),
        h('p.advice', null, q.why ? `${q.why}.` : driving ? 'You are using that machine. Step out of it first.' : `About ${q.hours < 1 ? `${Math.round(q.hours * 60)} minutes` : `${q.hours.toFixed(1)} hours`}, for ${money(q.pay + q.parts)}${q.parts ? ` with ${money(q.parts)} of parts` : ''}. Paid when it is done.`),
        list(button('Start now', () => say(driving ? 'Step out of that machine first' : R.assign(P.task, P.target, P.hand, P.rig)), { disabled: !!q.why, first: true }), button('Add to the night plan', () => { s.plan.push({ ...P }); s.planOn = true; redo(box, 'Add to the night plan'); }, { disabled: !!q.why }))),
      h('div', null, h('h2', null, s.jobs.length ? 'Working now' : 'Nobody is working'),
        ...s.jobs.map((j) => h('div.jobrow', null, h('p', null, h('b', null, who(j.hand)), ` ${R.jobName(j)}`, h('small', null, j.held ? ` ${j.held === 'waiting' ? 'waiting for the machine' : j.held}` : ` done about ${R.clock(s.t + j.hours - j.done)}`)), h('div.bar', null, h('i', { style: `width:${(j.done / j.hours) * 100}%` })), button('Stop this job', () => { R.cancel(j.id); redo(box, ''); }, { key: `stop${j.id}`, note: 'Pays for the time worked' }))),
        h('h2', { style: 'margin-top:1.2rem' }, 'Night plan'), quiet(`These start by themselves when the day ends at ${R.clock(R.hours.shut)}, one after another.`),
        toggle('Run the plan every night', s.planOn, (v) => { s.planOn = v; }),
        ...s.plan.map((p, i) => h('div.jobrow', null, h('p', null, h('b', null, who(p.hand)), ` ${R.jobName(p)}`), button('Remove', () => { s.plan.splice(i, 1); redo(box, ''); }, { key: `rm${i}` }))), s.plan.length ? null : quiet('Empty. Pick a job on the left and add it.')),
    ];
  });
  return box;
}

// ------------------------------------------------------------------ the lodge and its food court
export function lodgePage(g: Game): HTMLElement {
  const R = g.hill.resort, F = R.food, n1 = (v: number, one: string, more = `${one}s`) => `${v} ${v === 1 ? one : more}`;
  const box: HTMLElement = live(g, 'div.two', () => {
    const k = F.k, c = F.chef, use = F.use(), W = k.week, L = k.last, held = g.hill.pallets.held;
    const say = (no: string, key?: string) => { if (no) g.hud.toast(no, 3); redo(box, key); };
    const list1 = k.list, cost = list1 ? F.cost(list1.cases) : 0, left = (u: (typeof STUFFS)[number]) => (use[u] > 0 ? k.stock[u] / (use[u] / 7) : 99);
    const chefs = (): HTMLElement[] => [
        h('h2', { style: 'margin-top:1rem' }, 'Chef'),
        ...CHEFS.map((o) => h(`div.jobrow${o === c ? '.on' : ''}`, null, h('p', null, h('b', null, o.name), h('small', null, ` ${o.note}. Skill ${Math.round(o.skill * 100)}%, ${money(o.pay)} a week`)),
          o === c ? button('Let go', () => { F.letGo(); say('', `chef${o.id}`); }, { key: `chef${o.id}` }) : button(c ? 'Hire instead' : 'Hire', () => say(F.hire(o.id), `chef${o.id}`), { key: `chef${o.id}`, first: !c && o === CHEFS[0] }))),
    ], order = (): HTMLElement[] => [
        h('h2', { style: 'margin-top:1.2rem' }, 'Food order'),
        ...(list1 ? [h('p.quiet0', null, `${c?.name ?? 'The chef'} needs this for the week. Change the cases if you want to.`),
          ...STUFFS.map((u) => h('div.stock', null, h('span', null, STUFF[u].name), h('small', null, `${Math.round(k.stock[u])} portions left`), button('−', () => { F.change(u, -1); say('', `less${u}`); }, { key: `less${u}`, disabled: !list1.cases[u] }), h('output', null, String(list1.cases[u] ?? 0)), button('+', () => { F.change(u, 1); say('', `more${u}`); }, { key: `more${u}` }))),
          list(button(`Order it all, ${money(cost)}`, () => say(F.order(), 'ask'), { first: true, key: 'order', disabled: !cost }))]
          : [h('p.quiet0', null, k.coming.length ? `Ordered. A pallet comes ${k.coming[0].day <= R.day + 1 ? 'tomorrow at 7:00' : `on ${dateText(k.coming[0].day)}`}.` : c ? 'The next list comes when the week ends on Saturday.' : 'A chef sends a list of what the kitchen needs every week.'),
            c ? list(button('Ask for a list now', () => say(F.ask() ? '' : 'The kitchen has enough for the week', 'order'), { key: 'ask' })) : null].filter(Boolean) as HTMLElement[]),
        ...(k.pallets.length ? [h('p.advice', null, `${n1(k.pallets.length, 'pallet')} waiting outside. Drive the forklift up with the forks down, lift it, and set it down at the delivery door behind the lodge.`),
          list(held ? null : button('Put it back at the drop-off', () => { k.pallets.forEach((p, i) => { p.x = DROP.x; p.z = DROP.z + i * 2.2; p.yaw = DROP.yaw; }); say('The pallet is back at the drop-off', 'back'); }, { key: 'back', note: 'If it is stuck' }))] : []),
    ];
    return [
      h('div', null, h('h2', null, 'Food court'), h('p.advice', null, `${F.state}.`),
        ...(c ? [...order(), ...chefs()] : [...chefs(), ...order()])),
      h('div', null, h('h2', null, 'Menu and prices'), h('p.quiet0', null, 'Guests grumble when a price is well above what they expect. A better chef can ask more.'),
        ...DISHES.map((d) => { const D = DISH[d], on = k.menu[d].on, can = F.can(d), price = h('output', null, `$${k.menu[d].price.toFixed(2)}`);
          const step = (v: number, key: string) => { F.price(d, k.menu[d].price + v); say('', key); };
          return h(`div.dish${on && can ? '' : '.off'}`, null, button(!can ? '–' : on ? 'On' : 'Off', () => { k.menu[d].on = !on; say('', `on${d}`); }, { key: `on${d}`, disabled: !can }), h('div', null, h('b', null, D.name), h('small', null, !can ? 'Needs the better kitchen, on the Build page' : on && !F.ready(d) && c ? `Out of ${D.uses.filter((u) => k.stock[u] <= 0).map((u) => small(STUFF[u].name)).join(', ')}` : `Guests expect about $${D.fair.toFixed(2)}`)),
            button('−', () => step(-0.5, `dn${d}`), { key: `dn${d}`, disabled: !can }), price, button('+', () => step(0.5, `up${d}`), { key: `up${d}`, disabled: !can })); }),
        h('h2', { style: 'margin-top:1.2rem' }, 'In the store room'),
        h('div.larder', null, ...STUFFS.map((u) => { const days = left(u), v = Math.min(1, days / 7); return h('div', null, h('span', null, STUFF[u].name), h('i', null, h('b', { style: `width:${Math.round(v * 100)}%`, class: days < 1 ? 'low' : '' })), h('small', null, k.stock[u] <= 0 ? 'None' : days > 50 ? 'Plenty' : `${days < 1 ? 'Under a day' : n1(Math.round(days), 'day')}`)); })),
        h('h2', { style: 'margin-top:1.2rem' }, 'This week'),
        h('p.quiet0', null, `${money(W.took)} from ${n1(W.served, 'guest')}${W.spent ? `, ${money(W.spent)} spent on food` : ''}.${W.empty ? ` ${n1(W.empty, 'guest')} found nothing to eat.` : ''}${L ? ` Last week: ${money(L.took)} in, ${money(L.spent)} on food.` : ''}`)),
    ];
  });
  return box;
}

// ------------------------------------------------------------------ paid jobs
/** How long is left, in words. */
const left = (h: number) => (h >= 36 ? `${Math.round(h / 24)} days` : h >= 1.5 ? `${Math.round(h)} hours` : `${Math.max(1, Math.round(h * 60))} minutes`);
export function jobsPage(g: Game): HTMLElement {
  const R = g.hill.resort, B = R.board;
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = B.s, t = R.s.t, say = (no: string, key = '') => { if (no) g.hud.toast(no, 3.5); redo(box, key); };
    const when = (c: Contract) => `${dateText(Math.floor(c.until / 24))}, ${R.clock(c.until)}`;
    const card = (c: Contract, mine: boolean) => {
      const a = about(c), q = mine ? B.state(c) : null, fast = c.early ? (mine ? ` by ${R.clock(c.early)}` : '') : '';
      return h(`div.gig${mine ? '.mine' : ''}`, null,
        h('div.gigtop', null, h('h3', null, a.title), h('b', null, money(c.pay))), h('p.gigwho', null, a.who), h('p', null, `${a.task}.`), h('p.quiet0', null, `${a.how}.`),
        h('dl.gigfacts', null, h('dt', null, 'Finish by'), h('dd', null, `${when(c)}`, h('small', null, ` ${left(c.until - t)} left`)), h('dt', null, 'Bonus'), h('dd', null, `${money(c.bonus)} for ${a.bonus.toLowerCase().replace('grade s', 'grade S')}${fast}`)),
        q ? h('div.giggo', null, h('div.bar', null, h('i', { style: `width:${q.part * 100}%` })), h('span', null, q.say)) : null,
        h('div.acts', null, ...(mine ? [q!.met ? button('Hand it in now', () => say(B.handIn(c.id)), { key: `in${c.id}`, note: money(c.pay) }) : null, B.place(c) ? button('Show on the map', () => g.pause('Map'), { key: `map${c.id}` }) : null, button('Give up this job', () => { B.drop(c.id); redo(box, ''); }, { key: `drop${c.id}` })].filter(Boolean) as HTMLElement[] : [button('Take the job', () => say(B.take(c.id)), { key: `take${c.id}`, first: c === s.offers[0] && !s.on.length })])));
    };
    return [
      h('div', null, h('h2', null, s.on.length ? 'Your jobs' : 'No job on right now'), ...s.on.map((c) => card(c, true)),
        s.on.length ? null : quiet('Take one from the list. Jobs pay when they are done, even before the hill opens.'),
        h('h3', null, 'So far'), h('dl.facts', null, h('dt', null, 'Done'), h('dd', null, String(s.done)), h('dt', null, 'With the bonus'), h('dd', null, String(s.perfect)), h('dt', null, 'Missed'), h('dd', null, String(s.missed)), h('dt', null, 'Earned'), h('dd', null, money(s.earned))),
        list(button('Back to the hill', () => g.resume(), { first: !s.offers.length || !!s.on.length }))),
      h('div', null, h('h2', null, s.offers.length ? 'On offer today' : 'Nothing more today'), ...s.offers.map((c) => card(c, false)), quiet(`New jobs come every morning at 7:00. You can have ${MOST} on at once, and crew can help with grooming and plowing.`)),
    ];
  });
  return box;
}

// ------------------------------------------------------------------ garage
export function garagePage(g: Game): HTMLElement {
  const R = g.hill.resort, days = { n: 3 };
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, say = (no: string, key: string) => { if (no) g.hud.toast(no, 3.5); redo(box, key); };
    const rig = (m: Rig) => {
      const M = MODEL[m.model], here = R.atGarage(m.x, m.z), acts: HTMLElement[] = [];
      if (!m.busy) {
        if (m.cond < 0.97 && here) acts.push(button(m.broken ? 'Repair' : 'Service', () => say(R.repair(m.uid), `fix${m.uid}`), { key: `fix${m.uid}`, note: money(R.fixCost(m)) }));
        if (m.fuel < 0.95 && here && !s.off.fuel) acts.push(button('Fill the tank', () => say(R.refuel(m.uid), `fuel${m.uid}`), { key: `fuel${m.uid}`, note: money(R.refuelCost(m.uid)) }));
        if (m.rent) acts.push(button('Return it', () => say(R.giveBack(m.uid), ''), { key: `ret${m.uid}` }));
        else if (M.buy && !m.gift) acts.push(button('Sell', () => g.menus.push({ ...dialogBox(`Sell the ${small(M.name)}?`, `You get ${money(R.worth(m.uid))} for it.`, [button('Keep it', () => g.menus.pop(), { first: true }), button('Sell', () => { g.menus.pop(); say(R.sell(m.uid), ''); })]), back: () => g.menus.pop() }), { key: `sell${m.uid}`, note: money(R.worth(m.uid)) }));
      }
      return h('div.kit', null, h('p', null, h('b', null, M.name), h('small', null, m.rent ? `Rented until ${dateText(m.rent.until)}${m.rent.until < R.day ? ', late' : ''}` : m.gift ? 'Comes with the hill' : 'Yours', m.busy ? ', out with crew' : here ? '' : ', out on the hill')), meter('Condition', m.cond, m.broken ? 'Broken down' : ''), s.off.fuel ? null : meter('Fuel', m.fuel), acts.length ? h('div.acts', null, ...acts) : null);
    };
    const thing = (o: { uid: string; x: number; z: number; rent?: { until: number } }, sub: string) => h('div.kit', null, h('p', null, h('b', null, R.nameOf(o.uid)), h('small', null, `${o.rent ? `Rented until ${dateText(o.rent.until)}. ` : ''}${sub}`)), o.rent ? h('div.acts', null, button('Return it', () => say(R.giveBack(o.uid), ''), { key: `ret${o.uid}` })) : null);
    const shop = (name: string, sub: string, what: 'rig' | 'gun' | 'tower', id: string, buy: number, rent: number) => h('div.kit', null, h('p', null, h('b', null, name), h('small', null, sub)), h('div.acts', null, button('Buy', () => say(R.buy(what, id), `buy${id}`), { key: `buy${id}`, note: money(buy), disabled: R.cash < buy }), button(`Rent ${days.n} day${days.n > 1 ? 's' : ''}`, () => say(R.rent(what, id, days.n), `rent${id}`), { key: `rent${id}`, note: money(rent * days.n), disabled: R.cash < rent * days.n })));
    return [
      h('div', null, h('h2', null, `Your equipment, ${R.parked()} of ${R.bays() + 2} places used`), ...s.rigs.map(rig), ...s.guns.map((o) => thing(o, `${g.hill.gunState(o)[0].toUpperCase()}${g.hill.gunState(o).slice(1)}`)), ...s.towers.map((o) => thing(o, R.atGarage(o.x, o.z) ? 'By the garage' : 'Out on the hill')),
        ...(s.orders.length ? [h('h3', null, 'On its way'), ...s.orders.map((o) => quiet(`${o.what === 'rig' ? MODEL[o.id].name : o.what === 'gun' ? GUNS[o.id].name : 'Light tower'} arrives ${dateText(o.day)} at 7:00`))] : [])),
      h('div', null, h('h2', null, `Buy or rent. You have ${money(R.cash)}`),
        slider('Days to rent for', days.n, 1, 14, 1, (v) => `${v}`, (v) => { days.n = v; clearTimeout((days as any).t); (days as any).t = setTimeout(() => redo(box, 'Days to rent for'), 250); }), quiet('Return rentals by the garage. The day they are due is free. After that each day costs one and a half times the rate.'),
        ...MODELS.filter((M) => M.buy).map((M) => shop(M.name, M.note, 'rig', M.id, M.buy, M.rent)), shop(GUNS.gun2.name, `Makes ${GUNS.gun2.m3} m³ an hour when it is cold. The old one makes ${GUNS.gun.m3}`, 'gun', 'gun2', GUNS.gun2.buy, GUNS.gun2.rent), shop('Light tower', `Lights a circle ${TOWER.reach * 2} m wide, for night skiing`, 'tower', 'tower', TOWER.buy, TOWER.rent),
        list(button('Back to the hill', () => g.resume()))),
    ];
  });
  return box;
}
const meter = (name: string, v: number, word = '') => h('div.meter', null, h('span', null, name), h(`div.bar${v < 0.25 ? '.low' : ''}`, { role: 'img', 'aria-label': `${name} ${Math.round(v * 100)}%` }, h('i', { style: `width:${v * 100}%` })), h('small', null, word || `${Math.round(v * 100)}%`));

// ------------------------------------------------------------------ money
const sums = (s: Sums | undefined) => HEADINGS.filter((k) => s?.[k]).map((k) => h('tr', null, h('td', null, k), h('td', null, money(s![k]!))));
export function moneyPage(g: Game): HTMLElement {
  const R = g.hill.resort, D = { back: 0 };
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, I = R.insurance(), day = R.day - D.back, sheet = R.book.days[day], say = (no: string, key: string) => { if (no) g.hud.toast(no, 3); redo(box, key); };
    return [
      h('div', null, h('h2', null, `Cash: ${money(R.cash)}`),
        h('h3', null, 'Coming up'), h('table.runs', null, ...R.bills(9).map((b) => h('tr', null, h('td', null, `${DAYS[R.weekday(b.day)]} ${dateText(b.day)}`), h('td', null, b.what), h('td', null, b.amount ? money(b.amount) : '')))),
        h('h3', null, 'Loan'), quiet(s.loan ? `You owe ${money(s.loan)}. ${money(Math.min(s.loan, LOAN.weekly))} goes out every Saturday, plus interest.` : 'Paid off. The hill is all yours.'),
        s.loan ? list(...[5000, 20000].map((v) => button(`Pay ${money(v)} extra`, () => say(R.payLoan(v), `Pay ${money(v)} extra`), { disabled: R.cash < v }))) : null,
        h('h3', null, 'Snow insurance'), quiet(s.insured ? `Bought. It pays ${money(I.pays)} if you are open fewer than ${I.days} days, or less than ${I.snow} cm falls.` : s.phase === 'before' ? `${money(I.cost)} for the winter. It pays ${money(I.pays)} if you are open fewer than ${I.days} days, or less than ${I.snow} cm falls.` : 'It can only be bought before the season opens.'),
        !s.insured && s.phase === 'before' ? list(button('Buy insurance', () => say(R.insure(), ''), { note: money(I.cost) })) : null,
        h('h3', null, 'Season goals'), ...s.goals.map((q) => goal(g, q)), ...(s.goals.length < 3 && s.phase === 'before' ? [quiet('Pick up to three for this winter.'), list(...s.picks.filter((q) => !s.goals.some((x) => x.id === q.id)).map((q) => button(q.text, () => { R.pickGoal(q.id); redo(box, ''); }, { note: money(q.reward) })))] : s.goals.length ? [] : [quiet('Goals can be picked before the season opens.')])),
      h('div', null, h('h2', null, 'Day by day'),
        firstly(choice('Day', Array.from({ length: Math.min(15, R.day + 1) }, (_, i) => [i, i ? dateText(R.day - i) : 'Today']), D.back, (v) => { D.back = v; redo(box, 'Day'); })),
        h('table.runs.money', null, ...sums(sheet), h('tr.total', null, h('td', null, 'Total'), h('td', null, money(Ledger.sum(sheet))))),
        h('h2', { style: 'margin-top:1.3rem' }, 'This winter'), h('table.runs.money', null, ...sums(R.book.winter), h('tr.total', null, h('td', null, 'Total'), h('td', null, money(Ledger.sum(R.book.winter))))),
        list(button('Back to the hill', () => g.resume()))),
    ];
  });
  return box;
}

// ------------------------------------------------------------------ reviews
const review = (g: Game, r: Review) => h('button.review', { type: 'button', 'data-f': `${r.day}${r.who}${r.text}`, onclick: () => { if (!r.run) return; g.menus.push(mapScreen(g, r)); } }, stars(r.stars), h('p', null, r.text), h('small', null, `${r.who}, ${dateText(r.day)}${r.run ? '. Show where' : ''}`));
export function reviewsPage(g: Game): HTMLElement {
  const R = g.hill.resort, s = R.s, told = new Map<string, { n: number; bad: number }>();
  for (const r of s.reviews) { const q = told.get(r.cause) ?? { n: 0, bad: 0 }; q.n++; if (r.stars < 3) q.bad++; told.set(r.cause, q); }
  return h('div.two', null,
    h('div', null, h('h2', null, h('span', null, stars(s.stars), ` ${s.stars.toFixed(1)} of 5`)), quiet('Every review comes from something that guest really met on the hill. Choose one to see where.'), ...(s.reviews.length ? s.reviews.slice(0, 24).map((r) => review(g, r)) : [quiet('No reviews yet. They start once you open.')])),
    h('div', null, h('h2', null, 'The regulars'), ...LOCALS.map((l) => { const gone = s.lost.includes(l.id), last = s.reviews.find((r) => r.local === l.id); return h('div.local', null, h('b', null, l.name), h('small', null, gone ? 'Stopped coming' : l.what), last ? h('p', null, `“${last.text}”`) : null); }),
      R.s.history.length ? h('h2', { style: 'margin-top:1.3rem' }, 'Past winters') : null, ...R.s.history.slice().reverse().map((q) => seasonCard(q)),
      list(button('Back to the hill', () => g.resume()))));
}
export function mapScreen(g: Game, r?: Review): Screen {
  g.map.layer = 'groomed'; g.map.draw([...g.pins().filter((p) => p.me), ...(r ? [{ x: r.x, z: r.z, heading: Math.PI, label: 'Here', me: true }] : [])]);
  return frame(g, r ? 'Where it happened' : 'Map', h('div.two', null, h('div.mapbox', null, g.map.el), h('div', null, h('h2', null, r ? `“${r.text}”` : ''), r ? h('p.quiet0', null, `${r.who} on ${dateText(r.day)}, ${RUNS.find((q) => q.id === r.run)?.name ?? ''}`) : null, list(button('Back', () => g.menus.pop(), { first: true })))), () => g.menus.pop());
}

// ------------------------------------------------------------------ build
export function buildPage(g: Game): HTMLElement {
  const R = g.hill.resort;
  const box: HTMLElement = live(g, 'div.two', () => {
    const s = R.s, say = (no: string, key: string) => { if (no) g.hud.toast(no, 3.5); redo(box, key); }, now = LIFTS.findIndex((l) => l.id === s.lift.model);
    const item = (name: string, sub: string, btn: string, cost: number, on: () => void, off = false) => h('div.kit', null, h('p', null, h('b', null, name), h('small', null, sub)), h('div.acts', null, button(btn, on, { key: name, note: cost ? money(cost) : undefined, disabled: off || R.cash < cost })));
    return [
      h('div', null, h('h2', null, 'New runs'), item('Plan a run', 'Draw it on the map from the top of the lift. You see the slope, the trees and the price before you pay', 'Draw a run', 0, () => { g.map.far = false; g.menus.push(planScreen(g)); }),
        s.peak ? item(`Plan a run on ${PEAK.name}`, 'From the top of the summit lift. It has to end at that lift, or on another run', 'Draw it', 0, () => { g.map.far = true; g.menus.push(planScreen(g)); }) : null,
        h('h2', { style: 'margin-top:1.2rem' }, 'Jumps and parks'), ...(!s.park ? [quiet(`Design your own jumps, boxes and rails, or start from a ready-made one, and put them on any run. They bring younger guests, who want them kept in shape.`), item('Start a park', 'Comes once, for the whole mountain. Then you can build as much as you like', 'Start it', PARK.buy, () => say(R.buyPark((R.free()[0] ?? RUNS[0]).id), 'Design something'))] : [
          item('Design something', `Your own jump, box, rail or banked turn, or one of ${PRESETS.length} ready-made ones. From ${money(Math.min(...PRESETS.map((p) => spec(p).buy)))}`, 'Open the designer', 0, () => g.menus.push(designScreen(g)), !!g.hill.load),
          item('Ready-made park', 'A whole line at once, from the top of a run to the bottom', 'See the lines', 0, () => g.menus.push(lineScreen(g)), s.park.items.length >= PARK.most),
          (() => { const q = R.rough(); return q.items.length ? item('Park crew', `Shapes all ${q.items.length} unfinished things now, from the snow beside them. You can also do it yourself with the snowcat`, 'Shape everything', q.cost, () => say(R.buildAll(), 'Park crew')) : null; })(),
          quiet(`${s.park.items.length} of ${PARK.most} places used. Contests are held on the main park run.`), choice('Main park run', R.free().map((r) => [r.id, r.name] as [string, string]), s.park.run, (v) => { R.buyPark(v); }),
          ...s.park.items.map((o) => { const v = shapeOf(g.world.snow, o), F = spec(o); return h('div.kit', null, h('p', null, h('b', null, F.name), h('small', null, `${RUNS.find((r) => r.id === (o.run ?? s.park!.run))?.name}. ${Math.round(v * 100)}% in shape`)), h('div.acts', null, button('Change', () => g.menus.push(designScreen(g, o)), { key: `c${o.uid}` }), button('Take it down', () => { R.dropFeature(o.uid); g.hill.stale = true; redo(box, 'Design something'); }, { key: o.uid, note: isJump(o.kind) ? undefined : `${money(Math.round(F.buy / 2))} back` }))); })]),
        h('h2', { style: 'margin-top:1.2rem' }, 'Snowmaking and light'), item('Water hydrant', `Snow guns within ${HYDRANT.reach} m can use it. Carry it to its place, then press Triangle`, 'Place one', HYDRANT.buy, () => { g.resume(); if (g.at !== -2) g.go(-2); g.hill.take('hydrant'); }, !!g.hill.load),
        quiet(`Portable snow guns and light towers are in the garage. The map shows what they reach.`),
        h('h2', { style: 'margin-top:1.2rem' }, 'The base'), ...(Object.keys(EXTRAS) as Extra[]).map((id) => { const E = EXTRAS[id], n = s.extras[id] ?? 0, max = id === 'lot' || id === 'bay' ? 3 : 1; return item(E.name, n >= max ? 'Built' : `${E.note}${n ? `. You have ${n}` : ''}`, n >= max ? 'Built' : 'Build', n >= max ? 0 : E.buy, () => say(R.buy('extra', id), E.name), n >= max); })),
      h('div', null, h('h2', null, 'Chairlift'), h('p.quiet0', null, `You have the ${small(LIFTMODEL[s.lift.model].name)}. It carries ${LIFTMODEL[s.lift.model].perHour} people an hour, and is in ${s.lift.health > 0.75 ? 'good' : s.lift.health > 0.45 ? 'fair' : 'poor'} shape.`),
        ...LIFTS.slice(now + 1).map((l) => item(l.name, `${l.perHour} people an hour. ${l.note}. ${money(l.weekly)} more each week`, 'Build it', l.buy, () => g.menus.push({ ...dialogBox(`Build the ${small(l.name)}?`, `It costs ${money(l.buy)}, and ${money(l.weekly)} more every week to run.`, [button('Not now', () => g.menus.pop(), { first: true }), button('Build it', () => { g.menus.pop(); say(R.buy('lift', l.id), l.name); })]), back: () => g.menus.pop() }))),
        now === LIFTS.length - 1 ? quiet('There is no better lift.') : null, h('h2', { style: 'margin-top:1.2rem' }, 'The second mountain'),
        s.peak ? quiet(`${PEAK.name} is yours. It snows more up there, and the wind stops its lift sooner.`) : item(PEAK.name, `The peak behind yours, above the trees. The lease comes with a lift and two runs. More snow, more wind, and ${money(SUMMIT_LIFT.weekly)} more each week`, 'Lease it', SUMMIT_LIFT.buy, () => g.menus.push({ ...dialogBox(`Lease ${PEAK.name}?`, `It costs ${money(SUMMIT_LIFT.buy)}, and ${money(SUMMIT_LIFT.weekly)} more every week to run.`, [button('Not now', () => g.menus.pop(), { first: true }), button('Lease it', () => { const no = R.buyPeak(); g.menus.pop(); say(no, PEAK.name); })]), back: () => g.menus.pop() })), list(button('Back to the hill', () => g.resume()))),
    ];
  });
  return box;
}

const NAMES = ['Driftwood', 'Kelp Line', 'Heron', 'Barnacle', 'Longshore', 'Riptide', 'Sou’wester', 'Lighthouse', 'Eagle Ledge', 'Fogbound', 'Spindrift', 'Undertow'];
/** Draw a run on the map with the stick: Cross adds a point, Square takes the last one back. */
/** Ready-made lines: pick one and a run, and see what it costs there. */
function lineScreen(g: Game): Screen {
  const R = g.hill.resort; let run = R.s.park!.run; if (!R.free().some((r) => r.id === run)) run = R.free()[0]?.id ?? run;
  const box = live(g, 'div', () => [h('h2', null, 'Ready-made parks'), quiet('Everything is marked out at once. You can move, change or take down each thing afterwards.'), choice('Run', R.free().map((r) => [r.id, r.name] as [string, string]), run, (v) => { run = v; redo(box, 'Run'); }),
    ...LINES.map((l) => { const q = R.lineFor(l.id, run), n = q.items.length; return h('div.kit', null, h('p', null, h('b', null, l.name), h('small', null, `${l.note}. ${l.of.join(', ')}.${n < q.all ? n ? ` Only ${n} of ${q.all} fit here.` : ' There is no room for it here.' : ''}`)), h('div.acts', null, button('Mark it out', () => { const no = R.addLine(l.id, run); if (no) { g.hud.toast(no, 3.5); return; } g.hill.stale = true; g.menus.clear(); g.pause('Build'); g.hud.toast(`${l.name} is marked out`, 3); }, { key: l.id, note: n ? money(q.cost) : undefined, disabled: !n || R.cash < q.cost }))); })]);
  return frame(g, 'Ready-made parks', h('div.two', null, box, h('div', null, h('h2', null, 'What happens next'), h('p.quiet0', null, 'Boxes and rails are ready at once. Jumps, rollers and banked turns start as marked places, and have to be shaped from real snow.'), h('p.quiet0', { style: 'margin-top:.8rem' }, 'Shape them with the snowcat: park beside one and press Triangle three times. Or pay the park crew on the Build page, and they do it right away.'), h('p.quiet0', { style: 'margin-top:.8rem' }, 'Thin snow makes half a jump. Make or push more snow there first.'))), () => g.menus.pop());
}
export function planScreen(g: Game): Screen {
  const R = g.hill.resort, T = R.tops()[g.map.far ? 1 : 0], C = { x: T[0], z: T[1] + 30 }, pts: [number, number][] = [[T[0] + (T[0] < 0 ? -12 : 12), T[1] - 6]];
  let width = 28, dirty = 0;
  const name = () => NAMES.find((n) => !RUNS.some((r) => r.name === n)) ?? `Run ${RUNS.length + 1}`;
  const info = h('div');
  const buy = button('Mark it out', () => {
    const title = name(), no = R.addRunPlan(title, pts, width);
    if (no) return g.hud.toast(no, 3.5);
    g.menus.pop(); g.menus.push(note(g, `${title} is marked out`, 'Clear its trees with the mulcher, yourself or with crew. Then it needs 30 cm of snow and a groom before it opens.'));
  }, { key: 'buy' });
  const draw = () => {
    const all = [...pts, [C.x, C.z] as [number, number]], fixed = pts.length > 1 ? R.trails.plan(pts, width, R.tops(), R.ends()) : null, next = R.trails.plan(all, width, R.tops(), R.ends()), p = fixed?.ok ? fixed : next;
    g.map.layer = 'groomed'; g.map.draw([], { pts, cursor: C, width, rating: p.rating, ok: p.ok });
    info.replaceChildren(h('h2', null, name()), h('dl.facts', null, h('dt', null, 'Rating'), h('dd', null, badge(p.rating), ` ${RATING_NAME[p.rating]}`), h('dt', null, 'Length'), h('dd', null, `${Math.round(p.len)} m, ${Math.round(p.drop)} m down`), h('dt', null, 'Steepest'), h('dd', null, `${Math.round(p.steep * 100)}%`), h('dt', null, 'Trees'), h('dd', null, `${p.trees} to clear`), h('dt', null, 'Price'), h('dd', null, `${money(p.cost)} of your ${money(R.cash)}`)), h('p.advice', null, fixed?.ok ? 'This works. Mark it out when you are happy.' : pts.length > 1 && fixed ? `${fixed.why}.` : 'Add points down the hill to the base or another run.'));
    (buy as HTMLButtonElement).disabled = !fixed?.ok || R.cash < fixed.cost;
  };
  const add = () => { const l = pts[pts.length - 1]; if (Math.hypot(C.x - l[0], C.z - l[1]) > 18) { pts.push([Math.round(C.x), Math.round(C.z)]); draw(); } };
  const undo = () => { if (pts.length > 1) pts.pop(); draw(); };
  const wide = (d: number) => { width = Math.max(16, Math.min(44, width + d * 2)); draw(); };
  const el = g.map.el; let off = () => {};
  const tap = (e: PointerEvent) => { const p = g.map.at(e.clientX, e.clientY); if (!p) return; C.x = p.x; C.z = p.z; add(); };
  const s = frame(g, 'Plan a run', h('div.two', null, h('div.mapbox', null, el), h('div', null, info, h('div.keys', { style: 'margin:1rem 0' }, h('div', null, glyph('lstick')), h('div', null, 'Move the pointer, or tap the map'), h('div', null, glyph('cross')), h('div', null, 'Add a point'), h('div', null, glyph('square')), h('div', null, 'Take back the last point'), h('div', null, glyph('dpadh')), h('div', null, 'Wider or narrower'), h('div', null, glyph('triangle')), h('div', null, 'Mark it out')), list(buy))), () => g.menus.pop(), {
    shown: () => { draw(); el.addEventListener('pointerdown', tap); off = () => el.removeEventListener('pointerdown', tap); }, hidden: () => off(),
    drive: (i, dt) => {
      const pad = i.left, x = pad.x, y = pad.y, m = Math.hypot(x, y);
      if (m > 0.05) { C.x += x * 150 * dt; C.z += y * 150 * dt; g.map.hold(C); if ((dirty -= dt) < 0) { dirty = 0.08; draw(); } }
      if (i.pressed(Btn.Cross)) add(); if (i.pressed(Btn.Square)) undo(); if (i.pressed(Btn.Left)) wide(-1); if (i.pressed(Btn.Right)) wide(1);
      if (i.pressed(Btn.Triangle) && !(buy as HTMLButtonElement).disabled) buy.click();
      if (i.pressed(Btn.Circle) || i.pressed(Btn.Options)) g.menus.pop();
      return true;
    },
  });
  return s;
}

// ------------------------------------------------------------------ small windows
export function gunScreen(g: Game, o: Gun): Screen {
  const M = GUNS[o.model];
  const box = live(g, 'div.list', () => { const mode = o.on ? 'on' : o.auto ? 'auto' : 'off', set = (v: string) => { o.on = v === 'on'; o.auto = v === 'auto'; redo(box, 'Snow gun'); };
    return [h('h2', null, M.name), h('p', null, `Now: ${g.hill.gunState(o)}. It uses ${money(M.cost)} of water and power an hour${o.made > 1 ? `, and has made ${Math.round(o.made)} m³` : ''}.`),
      firstly(choice('Snow gun', [['off', 'Off'], ['on', 'On'], ['auto', 'When it is cold']], mode, set, 'It needs about -2° in damp air')), slider('Turn it', Math.round((((o.yaw * 180) / Math.PI) % 360 + 360) % 360), 0, 355, 5, (v) => ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'][Math.round(v / 45) % 8], (v) => { o.yaw = (v * Math.PI) / 180; }),
      button('Move it', () => { g.menus.clear(); g.resume(); g.hill.take('gun', o.uid); }, { note: 'By hand, or behind a machine' }), button('Done', () => { g.menus.clear(); g.resume(); })]; });
  return { el: h('div.screen.dialog', null, h('div.wide', { role: 'dialog', 'aria-label': M.name }, box)), back: () => { g.menus.clear(); g.resume(); } };
}
export function liftScreen(g: Game): Screen {
  const R = g.hill.resort, f = g.hill.fault, done = () => { g.menus.clear(); g.resume(); };
  if (!f) return note(g, 'The lift', 'It is running.');
  const order = FAULTS.map((_, i) => i).sort((a, b) => Math.sin(a * 9.1 + R.day) - Math.sin(b * 9.1 + R.day));
  return { ...dialogBox('Why did it stop?', `${f.clue}.`, [...order.map((i) => button(FAULTS[i].fix, () => { if (R.fixLift(i)) { g.sound?.chime(2); done(); } else { g.clock.add(0.1); g.hill.until(g.clock.day * 24 + g.clock.hour); g.menus.pop(); g.menus.push(note(g, 'That was not it', `Six minutes lost. ${f.clue}. Try something else.`)); } })), button('Leave it for the mechanic', done, { note: '$480, and nearly two hours' })]), back: done };
}
export function reportScreen(g: Game, r: DayReport): Screen {
  const up = r.stars - r.was, back = () => { g.menus.pop(); };
  return frame(g, `${dateText(r.day)}: the day's report`, h('div.two', null,
    h('div', null, h('h2', null, r.guests ? `${r.guests} guests, ${r.net >= 0 ? `${money(r.net)} earned` : `${money(-r.net)} lost`}` : 'Closed today'), h('dl.facts', null, h('dt', null, 'Weather'), h('dd', null, `${r.wild ? WILD[r.wild].name : SKY[r.weather as keyof typeof SKY]}, ${deg(r.low)} to ${deg(r.high)}${r.snow ? `, ${r.snow} cm of new snow` : ''}`), h('dt', null, 'Rating'), h('dd', null, stars(r.stars), ` ${r.stars.toFixed(2)}, ${Math.abs(up) < 0.005 ? 'no change' : `${up > 0 ? 'up' : 'down'} ${Math.abs(up).toFixed(2)}`}`), ...(r.turned ? [h('dt', null, 'Turned away'), h('dd', null, `${r.turned}, because you sold out`)] : [])),
      h('table.runs.money', null, ...sums(r.sums), h('tr.total', null, h('td', null, 'Total'), h('td', null, money(r.net)))), list(button('Carry on', back, { first: true }))),
    h('div', null, ...(r.notes.length ? [h('h2', null, 'What happened'), ...r.notes.map((n) => h('p.radio', null, n))] : []), h('h2', null, 'What people said'), ...(r.reviews.length ? r.reviews.slice(0, 8).map((q) => review(g, q)) : [quiet('Nobody wrote anything.')]))), back);
}
const seasonCard = (q: Season) => h('div.season', null, q.photo ? h('img', { src: q.photo, alt: `The hill in winter ${q.year + 1}` }) : null, h('div', null, h('b', null, `Winter ${q.year + 1}: ${WINTER[q.type].name.toLowerCase()}`), h('small', null, `${q.days} days open, ${q.guests.toLocaleString('en-CA')} guests, ${q.snow} cm of snow. ${q.profit >= 0 ? `${money(q.profit)} made` : `${money(-q.profit)} lost`}, ${q.stars.toFixed(1)} stars`)));
export function seasonScreen(g: Game, q: Season): Screen {
  const R = g.hill.resort;
  return frame(g, `Winter ${q.year + 1} is over`, h('div.two', null,
    h('div', null, h('h2', null, `It was ${/^[aeiou]/i.test(WINTER[q.type].name) ? 'an' : 'a'} ${WINTER[q.type].name.toLowerCase()}`), h('dl.facts', null, h('dt', null, 'Open'), h('dd', null, `${q.days} days`), h('dt', null, 'Snow'), h('dd', null, `${q.snow} cm`), h('dt', null, 'Guests'), h('dd', null, q.guests.toLocaleString('en-CA')), h('dt', null, 'Best day'), h('dd', null, q.bestDay ? `${q.bestDay} guests on ${dateText(q.bestDate)}` : 'None'), h('dt', null, 'Rating'), h('dd', null, stars(q.stars), ` ${q.stars.toFixed(1)}`), h('dt', null, q.profit >= 0 ? 'Made' : 'Lost'), h('dd', null, money(Math.abs(q.profit))), h('dt', null, 'Cash'), h('dd', null, money(R.cash)), ...(q.payout ? [h('dt', null, 'Insurance paid'), h('dd', null, money(q.payout))] : [])),
      ...q.goals.map((t) => h('p.radio', null, `Goal reached: ${t.toLowerCase()}`)), quiet('Your runs, machines, lift and money stay. The snow does not.'), list(button('On to the next winter', () => g.passSummer(), { first: true }))),
    h('div', null, h('h2', null, 'Your winters'), ...R.s.history.slice().reverse().map(seasonCard))));
}
export interface NewGame { free: boolean; level: Difficulty; off: Partial<Record<Switch, boolean>>; lesson: boolean; cut: boolean }
export function newGameScreen(g: Game, start: (o: NewGame) => void): Screen {
  const S: NewGame = { free: false, level: 'normal', off: {}, lesson: true, cut: true };
  const box: HTMLElement = live(g, 'div.newgame', () => [h('h2', null, S.free ? 'The whole mountain, no bills, and any weather you like.' : 'It is December 1. The hill is yours, and so is the loan.'),
    choice('Mode', [[false, 'Career'], [true, 'Free Play']] as [boolean, string][], S.free, (v) => { S.free = v; S.off = v ? { breakdowns: true, fuel: true, cold: true, windHold: true, wild: true } : {}; redo(box, 'Mode'); }, S.free ? 'Everything is free and arrives at once. Pick the sky and the time of day on the Weather page' : 'Start small, pay off the loan, and grow the hill winter by winter'),
    ...(S.free ? [toggle('All three runs already cleared', S.cut, (v) => { S.cut = v; }, 'Or clear them yourself with the mulcher')] : [
    choice('Difficulty', (Object.keys(DIFFICULTY) as Difficulty[]).map((k) => [k, DIFFICULTY[k].name]), S.level, (v) => { S.level = v; redo(box, 'Difficulty'); }, DIFFICULTY[S.level].note),
    toggle('Step-by-step first jobs', S.lesson, (v) => { S.lesson = v; }, 'About an hour, and you can leave the path at any time')]),
    list(button(S.free ? 'Start playing' : 'Start the winter', () => start(S), { first: true })),
    h('h3', null, 'How real should it be?'), ...(Object.keys(SWITCHES) as Switch[]).map((k) => toggle(SWITCHES[k][0], !S.off[k], (v) => { S.off[k] = !v; }, SWITCHES[k][1])),
  ]);
  return frame(g, 'New game', box, () => g.menus.pop());
}
