import { challengesScreen } from './modes';
import { wordmark } from './logo';
import type { Game } from '../game/game';
import { SLOTS, store, type SlotId, type SlotInfo } from '../game/save';
import { dateText, timeText } from '../game/clock';
import { BlackBox } from '../game/blackbox';
import { JOBS, LATER, type Job } from '../game/jobs';
import { PEAK, RUNS, ratingOf } from '../world/layout';
import { jobsPage, badge, buildPage, crewPage, garagePage, lodgePage, moneyPage, overviewPage, reviewsPage, runsPage, weatherPage } from './resortpages';
export { newGameScreen } from './resortpages';
import { h } from './dom';
import { glyph, type Glyph } from './icons';
import { button, choice, slider, toggle, type Screen } from './menu';
import { DIFFICULTY, SWITCHES, type Difficulty } from '../resort/data';
import { helpPage } from './help';
import { splashMark } from './splash';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const by = () => h('span.by', null, splashMark(), 'Powered by SCODE');
const hint = (g: Glyph, t: string, key?: string) => h('span', null, glyph(g, key), t);
const menuHints = (...more: HTMLElement[]) => h('div.hints', null, ...more, hint('cross', 'Choose', 'Enter'), hint('circle', 'Back', 'Esc'));
const played = (s: number) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min played` : `${(s / 3600).toFixed(1)} h played`);

export function titleScreen(g: Game, saves: SlotInfo[]): Screen {
  const newest = saves.slice().sort((a, b) => b.head.saved - a.head.saved)[0];
  const list = h('div.list', null,
    newest ? button('Continue', () => g.loadSlot(newest.id), { first: true, note: `${newest.head.name}, ${dateText(newest.head.day)}` }) : null,
    button('New game', () => g.newGame(saves), { first: !newest }),
    button('Challenges', () => g.menus.push(challengesScreen(g))),
    saves.length ? button('Load game', () => g.menus.push(slotsScreen(g, 'load'))) : button('Import a save', () => g.menus.push(slotsScreen(g, 'load'))),
    button('Settings', () => g.menus.push(sheet(g, ['Settings']))),
    button('Controls', () => g.menus.push(sheet(g, ['Controls']))));
  return {
    el: h('div.screen.title-screen', null,
      h('div', null, h('h1.wordmark', null, wordmark()), h('p.place', null, 'Tideline Mountain, British Columbia')),
      list,
      h('div.foot', null, by(), h('span', null, `Version ${__VERSION__}`))),
  };
}

export function pressScreen(): HTMLElement {
  return h('div.screen.title-screen', null,
    h('div', null, h('h1.wordmark', null, wordmark()), h('p.place', null, 'Tideline Mountain, British Columbia')),
    h('p.pressany', null, 'Press any button'),
    h('div.foot', null, by(), h('span', null, `Version ${__VERSION__}`)));
}

export function dialog(title: string, text: string, buttons: HTMLElement[], back?: () => void): Screen {
  return { el: h('div.screen.dialog', null, h('div', { role: 'dialog', 'aria-label': title }, h('h2', null, title), h('p', null, text), h('div.list', { style: 'padding-left:.95rem' }, ...buttons))), back };
}

export type Tab = 'Overview' | 'To do' | 'Jobs' | 'Map' | 'Weather' | 'Runs' | 'Crew' | 'Garage' | 'Lodge' | 'Money' | 'Reviews' | 'Build' | 'Help' | 'Settings' | 'Controls';
/** The management tablet. The same sheet, with fewer tabs, serves the title screen. */
export function sheet(g: Game, tabs: Tab[] = ['Overview', 'To do', 'Jobs', 'Map', 'Weather', 'Runs', 'Crew', 'Garage', 'Lodge', 'Money', 'Reviews', 'Build', 'Help', 'Settings', 'Controls'], start: Tab = tabs[0]): Screen {
  let at = tabs.indexOf(start);
  const page = h('div.page');
  const bar = h('div.tabs');
  const top = () => { g.menus.first(); page.scrollTop = 0; };
  const go = (t: Tab) => { at = tabs.indexOf(t); draw(); top(); };
  const pages: Record<Tab, () => HTMLElement> = {
    Overview: () => overviewPage(g, go, () => g.menus.push(slotsScreen(g, 'save')), () => g.menus.push(slotsScreen(g, 'load'))), 'To do': () => todoPage(g), Jobs: () => jobsPage(g), Map: () => mapPage(g), Weather: () => weatherPage(g), Runs: () => runsPage(g), Crew: () => crewPage(g),
    Garage: () => garagePage(g), Lodge: () => lodgePage(g), Money: () => moneyPage(g), Reviews: () => reviewsPage(g), Build: () => buildPage(g), Help: () => helpPage(g), Settings: () => settingsPage(g), Controls: () => controlsPage(g) };
  const draw = () => {
    bar.replaceChildren(
      ...(tabs.length > 1 ? [glyph('l1'), ...tabs.map((t, i) => h(`button${i === at ? '.on' : ''}`, { type: 'button', onclick: () => go(t) }, t)), glyph('r1')] : [h('button.on', { type: 'button' }, tabs[0])]));
    page.replaceChildren(pages[tabs[at]]());
    page.scrollTop = 0;
  };
  draw();
  const s: Screen = {
    el: h('div.screen.tablet', null, h('div.sheet', null, bar, page, h('div.foot', null, by(), menuHints()))),
    back: () => (g.playing && g.menus.top === s ? g.resume() : g.menus.pop()),
    tab: tabs.length > 1 ? (d) => { at = (at + d + tabs.length) % tabs.length; draw(); top(); } : undefined,
  };
  return s;
}

/** The checklist. Choosing a job puts it on the screen while driving. */
function todoPage(g: Game): HTMLElement {
  const box = h('div.two');
  const row = (j: Job) => {
    const done = g.jobs.finished.has(j.id), now = g.jobs.current(g.facts().machine)?.id === j.id, fill = done ? 0 : Math.min(100, j.progress?.(g.facts()) ?? 0);
    const inside = [h('span.tick', { 'aria-hidden': 'true' }, done ? '✓' : ''), h('div', null, h('b', null, j.title), done ? h('small', null, 'Done') : now ? h('small.now', null, 'On screen now') : null,
      ...(done ? [] : j.how.map(([gl, t]) => h('p', null, ...gl.map((x) => glyph(x)), h('span', null, t)))), fill > 0 ? h('div.bar', { role: 'img', 'aria-label': `${Math.floor(fill)}% there` }, h('i', { style: `width:${fill.toFixed(0)}%` })) : null)];
    return done ? h('div.job.done', null, ...inside)
      : h('button.job', { type: 'button', 'data-f': j.id, 'data-first': now, onclick: () => { g.jobs.pick(j.id); draw(j.id); } }, ...inside);
  };
  const draw = (focus?: string) => {
    const main = JOBS.filter((j) => !j.extra), left = main.filter((j) => !g.jobs.finished.has(j.id)).length;
    box.replaceChildren(
      h('div', null, h('h2', null, left ? `To do: ${main.length - left} of ${main.length} done` : 'All jobs done'), ...main.map(row)),
      h('div', null, h('h2', null, 'Extra goals'), ...JOBS.filter((j) => j.extra).map(row),
        h('h2', { style: 'margin-top:1.4rem' }, 'Coming later'),
        ...LATER.map(([t, d]) => h('div.job.later', null, h('span.tick', { 'aria-hidden': 'true' }, '–'), h('div', null, h('b', null, t), h('p', null, h('span', null, d))))),
        h('div.list', { style: 'padding:1rem 0 0 .95rem' }, button('Back to the hill', () => g.resume(), { first: !left }))));
    if (focus) g.menus.refocus(focus);
  };
  draw();
  return box;
}

function mapPage(g: Game): HTMLElement {
  const words = { groomed: 'Amber with stripes is groomed snow. The stripes show which way the machine went.', depth: 'Red is bare, orange is under 30 cm, pale blue is enough to open, and deep blue is over a metre.', guns: 'Blue circles are how far each hydrant reaches. Yellow is where each snow gun throws today.', light: 'Yellow circles are lit by towers. The runs need light all the way down to open in the evening.' };
  const say = h('p.quiet0', null, words[g.map.layer]);
  const draw = () => { g.map.draw(g.pins()); say.textContent = words[g.map.layer]; };
  draw();
  return h('div.two', null, h('div.mapbox', null, g.map.el), h('div', null,
    ...(g.hill.resort.s.peak ? [choice('Mountain', [[false, 'Tideline'], [true, PEAK.name]] as [boolean, string][], g.map.far, (v) => { g.map.far = v; draw(); })] : []),
    choice('Show', [['groomed', 'Grooming'], ['depth', 'Snow depth'], ['guns', 'Snowmaking'], ['light', 'Light']] as [typeof g.map.layer, string][], g.map.layer, (v) => { g.map.layer = v; draw(); }), say,
    h('table.runs', { style: 'margin-top:1rem' }, h('tr', null, h('th', null, 'Run'), h('th', null, 'Groomed'), h('th', null, 'Grade'), h('th', null, 'Snow')),
      ...RUNS.map((r) => { const n = g.hill.trails.brush(r.id), s = g.scores.score(r.id); return h('tr', null, h('td', null, badge(ratingOf(r)), ` ${r.name}`), ...(n ? [h('td', { colSpan: 2 }, `${n} trees left`)] : [h('td', null, `${s.percent.toFixed(0)}%`), h('td', null, s.grade === '-' ? 'None' : s.grade)]), h('td', null, `${Math.round(s.depth * 100)} cm`)); })),
    h('div.list', { style: 'padding:1rem 0 0 .95rem' }, button('Back to the hill', () => g.resume(), { first: true }))));
}

const SECTIONS = ['Play', 'Controls', 'Camera', 'Picture', 'Sound', 'Screen'] as const;
type Section = (typeof SECTIONS)[number];
let section: Section = 'Play';
function settingsPage(g: Game): HTMLElement {
  const s = g.settings, now = () => settingsPage(g), on = <K extends keyof typeof s>(k: K) => (v: (typeof s)[K]) => { s[k] = v; g.changed(); };
  const R = g.hill.resort, live = g.playing && !g.trial, real = (k: 'breakdowns' | 'fuel' | 'cold' | 'windHold') => toggle(SWITCHES[k][0], !R.s.off[k], (v) => { R.s.off[k] = !v; }, SWITCHES[k][1]);
  const parts: Record<Section, () => (HTMLElement | null)[]> = {
    Play: () => [
      toggle('Help with driving', s.steady, on('steady'), 'The snowcat holds its line when you let go of the stick'),
      toggle('Hold the clock to 12x while operating a machine', s.slowClock, on('slowClock')),
      toggle('Point the way to jobs', s.markers, on('markers'), 'The marker with a name and a distance'),
      toggle('Hints', s.tips, on('tips'), 'A line of help, only when something is going wrong'),
      choice('Save by itself', [[1, 'Every minute'], [2, 'Every 2 min'], [5, 'Every 5 min'], [10, 'Every 10 min']] as [number, string][], s.autosave, on('autosave')),
      toggle('Opening film', s.intro, on('intro'), 'Any button skips it'),
      ...(live ? [h('h3', null, 'How real this hill is'), real('breakdowns'), real('fuel'), real('cold'), real('windHold'), choice('Difficulty', (Object.keys(DIFFICULTY) as Difficulty[]).map((k) => [k, DIFFICULTY[k].name] as [Difficulty, string]), R.s.level, (v) => { R.s.level = v; }, 'Changes guests and the bank from now on, not the money you have')] : []),
      ...(g.playing ? [h('h3', null, 'If something goes wrong'), h('div.list.inset', null, button('Get unstuck', () => { g.resume(); g.unstick(); }, { note: 'Puts you, or what you are driving, on the nearest open snow' }))] : []),
    ],
    Controls: () => [
      slider('Steering', s.quick, 0, 1, 0.05, (v) => (v < 0.3 ? 'Gentle' : v < 0.7 ? 'Normal' : 'Quick'), on('quick')),
      slider('Stick dead zone', s.dead, 0.02, 0.4, 0.02, pct, on('dead')),
      slider('Look speed', s.look, 0.3, 2, 0.1, (v) => `${v.toFixed(1)}x`, on('look')),
      toggle('Invert up and down', s.invertY, on('invertY')),
      toggle('Swap the two sticks', s.swapSticks, on('swapSticks'), 'Steer with the right, look with the left'),
      slider('Long press', s.hold, 0.2, 0.8, 0.05, (v) => `${v.toFixed(2)} s`, on('hold')),
      toggle('Rumble', s.rumble, (v) => { on('rumble')(v); if (v) g.input.rumble(0.4, 0.6, 220); }, 'If the controller and browser support it'),
      slider('Rumble strength', s.buzz, 0.2, 1.5, 0.1, pct, (v) => { on('buzz')(v); if (s.rumble) g.input.rumble(0.4, 0.6, 160); }),
      h('p.quiet', { style: 'padding-left:.9rem' }, 'To rest your finger on a long pass, hold Circle and pick "Hold this speed".'),
    ],
    Camera: () => [
      slider('Distance behind', s.back, 0.7, 1.7, 0.05, pct, on('back')),
      slider('Width of view', s.wide, -10, 20, 1, (v) => (v ? `${v > 0 ? '+' : ''}${v}°` : 'Normal'), on('wide')),
      toggle('Look ahead again by itself', s.recentre, on('recentre'), 'The camera swings back behind you once you drive on'),
      toggle('Reduce camera motion', s.reduceMotion, on('reduceMotion'), 'No shaking, rolling or sudden flashes'),
    ],
    Picture: () => [
      choice('Graphics', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as [typeof s.preset, string][], s.preset, (v) => { g.wantPreset(v!); }, 'Applied when you leave this screen. The game saves and reloads.'),
      toggle('Lower the resolution to keep it smooth', s.dynamicRes, on('dynamicRes')),
      choice('Most frames a second', [[0, 'No limit'], [60, '60'], [30, '30, saves battery']] as [number, string][], s.limit, on('limit')),
      slider('Brightness', s.bright, 0.7, 1.4, 0.05, pct, on('bright')),
      g.q.bloom ? slider('Glow round lights', s.glow, 0, 2, 0.1, pct, on('glow')) : null,
      h('div.list.inset', null, button('Test this device again', () => g.retest(), { note: 'Picks the graphics level for you' })),
      toggle('Performance readout', s.debug, on('debug')),
      toggle('Show solid shapes', s.shapes, on('shapes'), 'Draws a line round everything that can stop you'),
    ],
    Sound: () => [
      slider('Everything', s.master, 0, 1, 0.05, pct, on('master')),
      slider('Machines', s.machines, 0, 1, 0.05, pct, on('machines')),
      toggle('Reversing beeper', s.beeper, on('beeper'), 'Warning beeps when a machine backs up'),
      slider('Wind and snow', s.ambience, 0, 1, 0.05, pct, on('ambience')),
      slider('Music', s.music, 0, 1, 0.05, pct, on('music')),
      slider('Menus and chimes', s.interface, 0, 1, 0.05, pct, on('interface')),
    ],
    Screen: () => [
      slider('Text size', s.textScale, 0.8, 1.4, 0.05, pct, on('textScale')),
      toggle('Solid panels behind text', s.contrast, on('contrast'), 'Easier to read over bright snow'),
      choice('Button hints', [['all', 'All'], ['few', 'Fewer'], ['none', 'None']] as [string, string][], s.hints, on('hints')),
      choice('Speed in', [[false, 'km/h'], [true, 'mph']] as [boolean, string][], s.miles, on('miles')),
      toggle('Show speed, info and buttons', !g.hud.hidden, (v) => { g.hud.hidden = !v; }, 'Turning this off lasts until the game is next opened. The quick wheel has it too'),
    ],
  };
  const box = h('div.settings', null,
    h('div.sections', null, ...SECTIONS.map((k) => h(`button${k === section ? '.on' : ''}`, { type: 'button', 'data-f': `s-${k}`, 'data-first': k === section, onclick: () => { section = k; box.replaceWith(now()); g.menus.refocus(`s-${k}`); } }, k))),
    h('div', null, ...parts[section]()),
    ...(BlackBox.past().length ? [h('h3', null, 'If the game closed by itself'), h('p.quiet', { style: 'line-height:1.5' }, 'Send this to whoever looks after the game:'), ...BlackBox.past().slice(0, 3).map((c) => h('p.quiet', { style: 'line-height:1.5' }, BlackBox.text(c)))] : []));
  return box;
}

function controlsPage(g: Game): HTMLElement {
  const k = (gl: Glyph[], t: string, key?: string) => [h('div', null, ...gl.map((x) => glyph(x, key))), h('div', null, t)];
  const drive = g.machines.length ? [h('div', null, h('h2', null, 'Driving'), h('div.keys', null,
    ...k(['r2'], 'Go'), ...k(['l2'], 'Brake, then reverse'), ...k(['lstick'], 'Steer'), ...k(['rstick'], 'Look around'),
    ...k(['cross'], 'Main tool: tiller, or plow on the truck'), ...k(['square'], 'Blade down or up (snowcat)'),
    ...k(['dpadv'], 'Raise or lower the blade'), ...k(['dpadh'], 'Angle the blade'), ...k(['circle'], 'Tap for the handbrake'),
    ...k(['circle'], 'Hold for the quick wheel: help, clock, map, lights, wipers, fly camera, reset', 'Tab'), ...k(['r3'], 'Next camera view'), ...k(['l1', 'r1'], 'Swap to another machine'), ...k(['l3'], 'Click the left stick: get out, then change boots, skis, snowboard'), ...k(['triangle'], 'Whatever the prompt says: fuel, tow, fix, ride, open'), ...k(['options'], 'Tablet and pause')))] : [];
  const ride = h('div', null, h('h2', null, 'Skis and snowboard'), h('div.keys', null,
    ...k(['lstick'], 'Turn. In the air: spin, and up or down to flip'), ...k(['r2'], 'Push off, then tuck to go faster'), ...k(['l2'], 'Brake'),
    ...k(['cross'], 'Hold, then let go to jump'), ...k(['square'], 'Grab in the air'), ...k(['circle'], 'Tap for a quick stop'), ...k(['circle'], 'Hold for the quick wheel: back to the top, headlamp', 'Tab'),
    ...k(['dpadv'], 'Zoom'), ...k(['l3'], 'Next gear: skis, snowboard, boots'), ...k(['l1', 'r1'], 'Back to a machine'), ...k(['r3'], 'First person, third person, wide')),
    h('h2', { style: 'margin-top:1.4rem' }, 'On foot'), h('div.keys', null, ...k(['lstick'], 'Walk', 'W A S D'), ...k(['r2'], 'Run', 'Shift'), ...k(['rstick'], 'Look'), ...k(['triangle'], 'Get in a machine, or use what is in front of you'), ...k(['l3'], 'Put on skis. Click again for the snowboard'), ...k(['l1', 'r1'], 'Back to a machine'), ...k(['r3'], 'Third person, first person')));
  return h('div.two', null, ...drive, ride, h('div', null, h('h2', null, 'Fly camera'), h('div.keys', null,
    ...k(['lstick'], 'Move', 'W A S D'), ...k(['rstick'], 'Look'), ...k(['r2', 'l2'], 'Rise and sink', 'E Q'), ...k(['cross'], 'Hold to go faster', 'Shift'), ...(g.machines.length ? k(['r1'], 'Back to where you were', 'X') : []), ...k(['circle'], 'Hold for the quick wheel', 'Tab'), ...k(['options'], 'Tablet and pause')),
    h('p', { style: 'margin-top:1.4rem;color:var(--mist);line-height:1.45' }, 'Pair a PS4 controller over Bluetooth, then press any button on it. Keyboard and mouse always work too. Click the picture to look around with the mouse.')));
}

export function slotsScreen(g: Game, mode: 'load' | 'save'): Screen {
  const page = h('div.page');
  const msg = h('p', { style: 'color:var(--warn);min-height:1.4em;margin-top:.8rem', role: 'status' });
  const file = h('input', { type: 'file', accept: '.corduroy,application/octet-stream', style: 'display:none' }) as HTMLInputElement;
  const draw = async (focus?: string) => {
    let list: SlotInfo[] = [];
    try { list = await store.list(); } catch (e) { msg.textContent = (e as Error).message; }
    const ids: SlotId[] = mode === 'save' ? [...SLOTS] : [...SLOTS, 'auto'];
    const cards = ids.map((id) => {
      const s = list.find((x) => x.id === id);
      const name = id === 'auto' ? 'Autosave' : `Slot ${id}`;
      return h('button.slot', { type: 'button', 'data-f': id, disabled: mode === 'load' && !s, onclick: () => (mode === 'load' ? pick(id, s!) : write(id, s)) },
        s?.thumb ? h('img', { src: s.thumb, alt: '' }) : h('div.none', null, s ? 'No picture' : 'Empty'),
        h('b', null, name),
        s ? h('small', null, `${s.head.name}, ${dateText(s.head.day)} ${timeText(s.head.hour)}`) : h('small', null, ' '),
        s ? h('small', null, `${played(s.head.playSeconds)}, saved ${new Date(s.head.saved).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`) : h('small', null, ' '));
    });
    page.replaceChildren(h('h2', null, mode === 'load' ? 'Load game' : 'Choose a slot to save in'), h('div.slots', null, ...cards),
      mode === 'load' ? h('div.list', { style: 'padding:1rem 0 0 .95rem' }, button('Import a save file', () => choose(), { key: 'import' })) : h('span'), msg, file);
    g.menus.refocus(focus);
  };
  const choose = () => {
    // browsers only open a file window for a real tap, click or key
    if (navigator.userActivation && !navigator.userActivation.isActive) { msg.textContent = 'Tap or click the import button for this one. Browsers do not let a controller open files.'; return; }
    file.click();
  };
  file.onchange = async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const id = await g.importFile(new Uint8Array(await f.arrayBuffer()));
      msg.textContent = `Imported into slot ${id}.`;
      await draw(id);
    } catch (e) { msg.textContent = (e as Error).message; }
    file.value = '';
  };
  const pick = (id: SlotId, s: SlotInfo) => {
    const name = id === 'auto' ? 'Autosave' : `Slot ${id}`;
    g.menus.push(dialog(name, `${s.head.name}, ${dateText(s.head.day)} at ${timeText(s.head.hour)}.`, [
      button('Load', () => g.loadSlot(id), { first: true }),
      button('Export as a file', async () => { await g.exportFile(id); g.menus.pop(); msg.textContent = 'Exported. Check your downloads.'; }),
      button('Delete', () => g.menus.push(dialog(`Delete ${name.toLowerCase()}?`, 'This save will be gone for good.', [
        button('Keep it', () => g.menus.pop(), { first: true }),
        button('Delete', async () => { await store.remove(id); g.menus.pop(); g.menus.pop(); await draw(); })], () => g.menus.pop()))),
    ], () => g.menus.pop()));
  };
  const write = (id: SlotId, s?: SlotInfo) => {
    const go = async () => { g.slot = id; const ok = await g.save(id); if (ok) await draw(id); };
    if (!s || id === g.slot) return void go();
    g.menus.push(dialog(`Replace slot ${id}?`, `It holds ${s.head.name}, ${dateText(s.head.day)}.`, [button('Keep it', () => g.menus.pop(), { first: true }), button('Replace', async () => { g.menus.pop(); await go(); })], () => g.menus.pop()));
  };
  void draw();
  return { el: h('div.screen.tablet', null, h('div.sheet', null, h('div.tabs', null, h('button.on', { type: 'button' }, 'Saves')), page, h('div.foot', null, by(), menuHints()))), back: () => g.menus.pop(), shown: () => {} };
}
