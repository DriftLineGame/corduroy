import type { Game } from '../game/game';
import { CHALLENGES, MEDALS, bests, clockText, medalFor, type Challenge, type Medal, type Trial } from '../game/challenges';
import { money } from '../resort/data';
import { PICKS, SKY, type Sky } from '../resort/weather';
import { glyph } from './icons';
import { h, svg } from './dom';
import { button, choice, toggle, type Screen } from './menu';
import { dialog, sheet } from './screens';
import { splashMark } from './splash';

const METAL: Record<Medal, [string, string, string]> = { gold: ['#fff0b8', '#f0b43c', '#9c6510'], silver: ['#ffffff', '#b9c6d6', '#65748a'], bronze: ['#ffd9b4', '#c9783c', '#70370f'] };
let made = 0;
/** A pressed metal disc with corduroy lines on it, on a folded ribbon. Without one it is an empty ring. */
export function medal(m: Medal | null, size = 3): HTMLElement {
  const e = h('span.medal', { role: 'img', 'aria-label': m ? `${m} medal` : 'No medal yet', style: `width:${size}rem;height:${size * 1.25}rem` }), id = `md${made++}`;
  if (!m) { e.append(svg('<svg viewBox="0 0 40 50"><circle cx="20" cy="32" r="14" fill="none" stroke="currentColor" stroke-opacity=".34" stroke-width="2" stroke-dasharray="4 4"/></svg>')); return e; }
  const [a, b, c] = METAL[m];
  e.append(svg(`<svg viewBox="0 0 40 50"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient><clipPath id="${id}c"><circle cx="20" cy="32" r="10.500"/></clipPath></defs>
    <path d="M9 0h9l5 19-7 3Z" fill="#35558c"/><path d="M31 0h-9l-5 19 7 3Z" fill="#5b82bd"/><circle cx="20" cy="32" r="14.500" fill="${c}"/><circle cx="20" cy="31.400" r="14" fill="url(#${id})"/><circle cx="20" cy="31.800" r="11" fill="${b}" stroke="${c}" stroke-opacity=".55"/>
    <g clip-path="url(#${id}c)" fill="none" stroke="${a}" stroke-width="1.500"><path d="M6 44C14 34 22 32 34 31M9 48C17 38 25 36 37 35M4 39C11 30 20 28 31 27M14 51C21 42 29 40 40 39"/></g><path d="M12 24a11.500 11.500 0 0 1 11-3.500" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.600" stroke-linecap="round"/></svg>`));
  return e;
}
const page = (g: Game, title: string, body: HTMLElement, back: () => void): Screen => ({
  el: h('div.screen.tablet', null, h('div.sheet', null, h('div.tabs', null, h('button.on', { type: 'button' }, title)), h('div.page', null, body), h('div.foot', null, h('span.by', null, splashMark(), 'Powered by SCODE'), h('div.hints', null, h('span', null, glyph('cross', 'Enter'), 'Choose'), h('span', null, glyph('circle', 'Esc'), 'Back'))))), back });

const RIDE: Record<Challenge['use'], string> = { cat: 'Snowcat', truck: 'Plow truck', sled: 'Snowmobile', blower: 'Snow blower', ski: 'Skis' };
const times = (c: Challenge) => h('span.times', null, ...MEDALS.map((m, i) => h('span', null, medal(m, 1), clockText(c.times[i]).replace(/\.0$/, ''))));

/** Pick a challenge. */
export function challengesScreen(g: Game): Screen {
  const best = bests(), won = CHALLENGES.filter((c) => best[c.id] !== undefined && medalFor(c, best[c.id]!)).length, gold = CHALLENGES.filter((c) => best[c.id] !== undefined && medalFor(c, best[c.id]!) === 'gold').length;
  let going = false;
  return page(g, 'Challenges', h('div', null,
    h('h2', null, won ? `${won} of ${CHALLENGES.length} medals, ${gold} gold` : 'A few minutes each. The clock starts when you move.'),
    h('div.trials', null, ...CHALLENGES.map((c, i) => { const b = best[c.id], m = b === undefined ? null : medalFor(c, b);
      return h('button.trialcard', { type: 'button', 'data-f': c.id, 'data-first': !i, onclick: () => { if (going) return; going = true; void g.challenge(c.id); } },
        medal(m, 3.2), h('span.what', null, h('b', null, c.name), h('small', null, RIDE[c.use]), h('span', null, c.task), h('span.best', null, b === undefined ? 'Not finished yet' : `Your best: ${clockText(b)}`), times(c))); })),
    h('p.quiet', null, 'Challenges have their own mountain, so your saved hills are never touched.')), () => g.menus.pop());
}
/** Paused in the middle of one. */
export function trialMenu(g: Game, T: Trial): Screen {
  return dialog(T.def.name, `${T.def.task}. ${T.def.how}.`, [
    button('Carry on', () => g.resume(), { first: true }), button('Start again', () => void g.challenge(T.def.id)),
    button('Settings', () => g.menus.push(sheet(g, ['Settings']))), button('Controls', () => g.menus.push(sheet(g, ['Controls']))),
    button('Leave the challenge', () => void g.toChallenges())], () => g.resume());
}
/** How it went. was is the best time before this one. */
export function resultScreen(g: Game, T: Trial, was: number | undefined, best: number): Screen {
  const c = T.def, m = medalFor(c, T.t), up = m === 'gold' ? null : MEDALS[m ? MEDALS.indexOf(m) - 1 : 2], next = CHALLENGES[(CHALLENGES.indexOf(c) + 1) % CHALLENGES.length], better = was !== undefined && T.t < was;
  return { el: h('div.screen.dialog.result', null, h('div', { role: 'dialog', 'aria-label': 'Result' },
    h('div.won', null, medal(m, 6.4), h('div', null, h('h2', null, m ? `${m[0].toUpperCase()}${m.slice(1)}` : 'Finished'), h('b.time', null, clockText(T.t)), h('p', null, [c.name, T.missed ? `${T.missed} gate${T.missed > 1 ? 's' : ''} missed` : ''].filter(Boolean).join('. ')))),
    h('p', null, was === undefined ? 'Your first time on the board.' : better ? `A new best, ${(was - T.t).toFixed(1)} seconds faster.` : `Your best is ${clockText(best)}.`, up ? ` ${up[0].toUpperCase()}${up.slice(1)} needs ${clockText(c.times[MEDALS.indexOf(up)])}.` : ''),
    h('div.list', { style: 'padding-left:.95rem' }, button(m === 'gold' ? `Next: ${next.name}` : 'Try again', () => void g.challenge(m === 'gold' ? next.id : c.id), { first: true }), button(m === 'gold' ? 'Play it again' : `Next: ${next.name}`, () => void g.challenge(m === 'gold' ? c.id : next.id)), button('All challenges', () => void g.toChallenges())))),
    back: () => void g.toChallenges() };
}

/** What the player can change at any moment in Free Play. */
export function freePanel(g: Game, redraw: (key: string) => void): HTMLElement {
  const R = g.hill.resort, s = R.s;
  const jump = (to: number) => { g.skip(g.hoursTo(to), false); redraw(`at${to}`); };
  return h('div.freeplay', null, h('h2', null, 'Free Play'),
    choice('Weather', [[undefined, 'As it comes'], ...(Object.keys(PICKS) as Sky[]).map((k) => [k, SKY[k]] as [Sky, string])] as [Sky | undefined, string][], s.sky, (v) => { R.holdSky(v); if (!v) delete s.sky; g.hill.clearAir(); redraw('Weather'); }, 'Stays until you pick another'),
    toggle('Stop the clock', !!s.still, (v) => { s.still = v; }, 'The light stays as it is for as long as you like'),
    h('div.list.inset2', null, button('20 cm of fresh snow, now', () => { R.freshSnow(20); g.hill.stale = true; g.hud.toast('Fresh snow', 2); redraw('fresh'); }, { key: 'fresh' })),
    h('div.jumps', null, ...([[7.9, 'First light'], [12, 'Midday'], [16.1, 'Sunset'], [22, 'Night']] as [number, string][]).map(([t, n]) => button(n, () => jump(t), { key: `at${t}` }))));
}
export const purse = (g: Game): string => (g.hill.resort.s.free ? 'Free Play' : money(g.hill.resort.cash));
