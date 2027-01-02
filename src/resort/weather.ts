import { clamp, lerp, smooth } from '../world/noise';
import { SEASON_MAX } from './data';
import { bell, rng, roll } from './rng';

export type WinterType = 'ordinary' | 'drought' | 'monster' | 'warm' | 'late';
export const WINTER: Record<WinterType, { name: string; hint: string; harsh: boolean }> = {
  ordinary: { name: 'Ordinary winter', hint: 'Close to average', harsh: false },
  drought: { name: 'Snow drought', hint: 'Leaning cold and dry', harsh: true },
  monster: { name: 'Monster winter', hint: 'Leaning cold and very snowy', harsh: false },
  warm: { name: 'Warm, wet winter', hint: 'Leaning warm and wet', harsh: true },
  late: { name: 'Late starter', hint: 'A slow start, then snow', harsh: false },
};
export type Sky = 'clear' | 'cloudy' | 'flurries' | 'snow' | 'blizzard' | 'fog' | 'rain' | 'thaw';
export const SKY: Record<Sky, string> = { clear: 'Clear', cloudy: 'Cloudy', flurries: 'Flurries', snow: 'Snow', blizzard: 'Blizzard', fog: 'Fog', rain: 'Rain', thaw: 'Thaw' };

/** What to call the sky at this temperature. */
export const skyName = (w: { sky: Sky; temp: number }): string => (w.sky === 'rain' && w.temp < 0.5 ? 'Freezing rain' : SKY[w.sky]);

/** Weather a hill sees once or twice a winter, if that. */
export type Wild = 'rainstorm' | 'heat' | 'ice' | 'gale' | 'freeze' | 'bigsnow';
/** close: most hills would stay shut. demand: how many still want to come. */
export const WILD: Record<Wild, { name: string; close: boolean; demand: number; about: string; before: string; now: string }> = {
  rainstorm: { name: 'Rain storm', close: true, demand: 0.2, about: 'Hours of heavy rain, with lightning', before: 'Push snow into deep piles, because thin snow washes away first. The lift stops whenever lightning is close', now: 'The lift stops while lightning is close' },
  heat: { name: 'Heat wave', close: false, demand: 1.1, about: 'Several days of sun, far above freezing', before: 'Spread extra snow on thin spots now. Groom before sunrise, when it is coolest', now: 'People love the sun, but thin snow will not last. Groom before sunrise' },
  ice: { name: 'Ice storm', close: true, demand: 0.25, about: 'Rain that freezes on everything it touches', before: 'The lift will freeze up and the runs will turn to ice. Plan to till every run afterwards', now: 'Ice has stopped the lift. Till the runs once it passes, and knock the ice off at the lower station' },
  gale: { name: 'Gale', close: true, demand: 0.35, about: 'Wind strong enough to stop every lift', before: 'No lift can run in it. Keep the hill closed, and put machines beside the garage', now: 'The lift cannot run until the wind drops' },
  freeze: { name: 'Deep freeze', close: false, demand: 0.55, about: 'Days of bitter, dry cold', before: 'The best snowmaking of the year. Get every gun ready. The lift stops in the coldest hours', now: 'Run every snow gun you have. The lift stops below -27 °C' },
  bigsnow: { name: 'Giant snowstorm', close: true, demand: 0.15, about: 'Two days of very heavy snow and wind', before: 'The road and lot will be buried. Park the truck by the garage, with the plow on', now: 'Stay off the hill until it eases, then plow the lot first. Powder lovers will come afterwards' },
};
export interface Winter { type: WinterType; base: number; start: number; snow: number; storms: number; rain: number; spells: number; spring: number; hint: string }
/** One day: mean temperature, daily swing, what falls (as centimetres of snow) and when, wind in m/s, cloud 0 to 1. */
export interface Day { t: number; swing: number; fall: number; from: number; to: number; wind: number; cloud: number; fog: number; hum: number; sky: Sky; /** Part of a rare event, and which day of it. */ wild?: Wild; nth?: number }
export interface Now { temp: number; wet: number; wind: number; cloud: number; fog: number; hum: number; /** Centimetres of new snow an hour. */ snow: number; /** Millimetres of rain an hour. */ rain: number; sky: Sky; wild?: Wild; /** Lightning close by, 0 or 1. */ thunder?: number }
export interface Guess extends Day { sure: number; lo: number; hi: number }

const K: Record<WinterType, Omit<Winter, 'type' | 'hint'>> = {
  ordinary: { base: -6.4, start: 12, snow: 1, storms: 1, rain: 0.6, spells: 1, spring: 108 },
  drought: { base: -8.4, start: 12, snow: 0.34, storms: 0.3, rain: 0.25, spells: 0.6, spring: 112 },
  monster: { base: -6.8, start: 7, snow: 1.75, storms: 1.9, rain: 0.3, spells: 0.5, spring: 128 },
  warm: { base: -3.3, start: 17, snow: 0.95, storms: 0.8, rain: 1.6, spells: 1.8, spring: 86 },
  late: { base: -6.8, start: 24, snow: 1.25, storms: 1.25, rain: 0.6, spells: 0.8, spring: 122 },
};

/** Skies to choose from in Free Play. Each lasts until another is picked. */
const held = (sky: Sky, t: number, more: Partial<Day> = {}): Day => ({ t, swing: 3, fall: 0, from: 0, to: 24, wind: 2, cloud: 0.1, fog: 0, hum: 70, sky, ...more });
export const PICKS: Partial<Record<Sky, Day>> = {
  clear: held('clear', -9), cloudy: held('cloudy', -6, { cloud: 0.8 }), flurries: held('flurries', -7, { fall: 6, cloud: 0.7 }), snow: held('snow', -7, { fall: 26, cloud: 1, wind: 4, hum: 90 }),
  blizzard: held('blizzard', -10, { fall: 60, cloud: 1, wind: 15, hum: 94 }), fog: held('fog', -3, { fog: 0.9, cloud: 0.9, hum: 98, wind: 0.6, swing: 1 }), rain: held('rain', 4, { fall: 18, cloud: 1, wind: 5, hum: 96 }), thaw: held('thaw', 6, { cloud: 0.3, hum: 60 }),
};

/** What kind of winter this will be. Year 0 is always ordinary; easier games never get two bad ones running. */
export function rollWinter(seed: number, year: number, opt: { climate: boolean; kind: boolean; last?: WinterType }): Winter {
  const r = rng(Math.imul(seed ^ 0x51ab, 31) + year * 7919), warmth = opt.climate ? Math.min(1.5, year * 0.15) : 0;
  const odds: [WinterType, number][] = [['ordinary', 0.34 - warmth * 0.05], ['drought', 0.15], ['monster', 0.17 - warmth * 0.03], ['warm', 0.17 + warmth * 0.09], ['late', 0.17 + warmth * 0.02]];
  let type: WinterType = 'ordinary';
  if (year > 0) for (let tries = 0; tries < 20; tries++) {
    let x = r() * odds.reduce((a, o) => a + o[1], 0);
    type = odds[odds.length - 1][0];
    for (const [t, w] of odds) { if ((x -= w) <= 0) { type = t; break; } }
    if (!(opt.kind && WINTER[type].harsh && opt.last && WINTER[opt.last].harsh)) break;
  }
  const b = K[type], v = year ? 1 : 0.35, w = (s: number) => 1 + bell(r) * s * v;
  // the outlook is a hint, and one time in four it is simply wrong
  const said = r() < 0.75 ? type : (['ordinary', 'drought', 'monster', 'warm', 'late'] as WinterType[])[Math.floor(r() * 5)];
  return {
    type, base: b.base + warmth + bell(r) * 0.8 * v, start: Math.max(5, Math.round(b.start * w(0.2) + warmth * 2)), snow: Math.max(0.2, b.snow * w(0.16)), storms: b.storms * w(0.2),
    rain: b.rain * w(0.25) + warmth * 0.25, spells: b.spells * w(0.25), spring: Math.round(b.spring + bell(r) * 6 * v - warmth * 5), hint: `${WINTER[said].hint}, low confidence`,
  };
}

/** Every day of one winter, worked out from its seed, so nothing about it needs saving. */
export function makeDays(seed: number, year: number, w: Winter): Day[] {
  const r = rng(Math.imul(seed, 131) + year * 104729), out: Day[] = [];
  let sky: Sky = 'cloudy', left = 1, drift = 0, since = 0, spell = 0;
  for (let d = 0; d < SEASON_MAX + 6; d++) {
    if (--left <= 0) {
      since++;
      const warm = d > w.start && r() < 0.045 * w.spells;
      if (warm) spell = 2 + Math.floor(r() * 3);
      const x = r(), early = d < w.start ? 0.55 : 1;
      const storm = d > w.start * 0.8 && since > 5 && x < 0.13 * w.storms;
      if (storm) { sky = 'blizzard'; left = r() < 0.45 ? 2 : 1; since = 0; } else {
        const y = r(), s = 0.24 * Math.min(1.5, w.snow) * early, f = s + 0.17, n = f + 0.05 + 0.07 * w.rain, g = n + 0.05, c = g + 0.2;
        sky = y < s ? 'snow' : y < f ? 'flurries' : y < n ? 'rain' : y < g ? 'fog' : y < c ? 'cloudy' : 'clear';
        left = sky === 'clear' ? 1 + Math.floor(r() * 3 + (w.snow < 0.5 ? 2 : 0)) : sky === 'cloudy' ? 1 + Math.floor(r() * 2) : 1;
      }
    }
    drift = drift * 0.72 + bell(r) * 1.7;
    const warmStart = 9.2 * Math.sqrt(clamp(1 - d / (w.start + 4), 0, 1)), late = Math.max(0, d - w.spring), spring = late * 0.24 + 5.5 * smooth(w.spring - 26, w.spring, d) * 0.45;
    let t = w.base + 1.5 * Math.cos(((d - 48) / 75) * Math.PI) * -1 + warmStart + spring + drift;
    if (spell > 0) { spell--; t += 6.5; }
    if (sky === 'clear') t -= 1.6;
    if (sky === 'blizzard') t = Math.min(t, -2.5);
    if (sky === 'snow') t = Math.min(t, 0.8);
    if (sky === 'rain') t = Math.max(t + 3.6, 1.6);
    let show: Sky = sky;
    if (t > 2.2 && (sky === 'clear' || sky === 'cloudy' || sky === 'fog')) show = 'thaw';
    const fall = sky === 'blizzard' ? 30 + r() * 38 : sky === 'snow' ? (7 + r() * 15) * Math.min(1.35, 0.5 + 0.5 * w.snow) : sky === 'flurries' ? 1 + r() * 3 : sky === 'rain' ? 6 + r() * 10 : 0;
    const len = sky === 'blizzard' ? 18 + r() * 6 : 6 + r() * 10, from = Math.max(0, r() * (24 - len));
    out.push({ t, swing: sky === 'clear' ? 4.6 : sky === 'cloudy' ? 3 : 1.8, fall, from, to: Math.min(24, from + len), wind: sky === 'blizzard' ? 15 + r() * 7 : sky === 'snow' ? 4 + r() * 6 : sky === 'rain' ? 5 + r() * 7 : 1 + r() * r() * 11, cloud: sky === 'clear' ? 0.12 + r() * 0.25 : sky === 'flurries' ? 0.7 : sky === 'fog' ? 0.8 : sky === 'cloudy' ? 0.75 : 1, fog: sky === 'fog' ? 0.8 + r() * 0.2 : 0, hum: sky === 'clear' ? 52 + r() * 18 : sky === 'cloudy' ? 70 + r() * 12 : 88 + r() * 8, sky: show });
  }
  return out;
}

/** Lay one or two rare events over a winter. Nothing starts before day from, so a winter that is already under way is not changed under anyone's feet. */
export function addWild(seed: number, year: number, w: Winter, days: Day[], from = 0): void {
  const r = rng(Math.imul(seed ^ 0x2f6e2b1, 57) + year * 15485863), n = r() < 0.5 ? 2 : 1, lo = Math.max(24, w.start + 12), hi = Math.max(lo + 40, Math.min(112, w.spring + 6)), used: Wild[] = [];
  for (let e = 0; e < n; e++) {
    // one in each half of the winter when there are two
    const d0 = Math.floor(lo + ((e + r() * 0.8) / n) * (hi - lo)), mid = d0 > 35 && d0 < 80, odds: [Wild, number][] = [['rainstorm', 1 + w.rain * 0.4], ['heat', d0 > 50 ? 1.5 : 0.7], ['ice', 0.9], ['gale', 1], ['freeze', mid || d0 < 45 ? 1.2 : 0.2], ['bigsnow', 0.5 + w.storms * 0.6]];
    let x = r() * odds.reduce((a, o) => a + (used.includes(o[0]) ? 0 : o[1]), 0), kind: Wild = 'gale';
    for (const [k, v] of odds) { if (used.includes(k)) continue; kind = k; if ((x -= v) <= 0) break; }
    used.push(kind);
    const len = kind === 'heat' ? 3 + Math.floor(r() * 2) : kind === 'freeze' ? 3 : kind === 'bigsnow' ? 2 : 1, q = [r(), r(), r()];
    if (d0 < from || d0 + len > days.length) continue;
    for (let i = 0; i < len; i++) {
      const o = days[d0 + i], edge = i === 0 || i === len - 1 ? 1 : 0;
      Object.assign(o, kind === 'rainstorm' ? { t: 4.2 + q[0] * 1.6, swing: 1.2, fall: 44 + q[1] * 24, from: 3 + q[2] * 3, to: 24, wind: 11 + q[0] * 5, cloud: 1, fog: 0.25, hum: 97, sky: 'rain' }
        : kind === 'heat' ? { t: 8 + q[0] * 3 - edge * 2, swing: 5, fall: 0, wind: 1.5 + q[1] * 2, cloud: 0.04, fog: 0, hum: 42, sky: 'clear' }
        : kind === 'ice' ? { t: -0.25, swing: 0.2, fall: 16 + q[0] * 10, from: 4, to: 13 + q[1] * 4, wind: 4 + q[2] * 3, cloud: 1, fog: 0.3, hum: 96, sky: 'rain' }
        : kind === 'gale' ? { t: Math.min(o.t, -2), swing: 2, fall: 0, wind: 25 + q[0] * 6, cloud: 0.55, fog: 0, hum: 68, sky: 'cloudy' }
        : kind === 'freeze' ? { t: -22 - q[0] * 4 + edge * 2, swing: 5, fall: 0, wind: 1.5 + q[1] * 2.5, cloud: 0.06, fog: 0, hum: 58, sky: 'clear' }
        : { t: -6 - q[0] * 2, swing: 1.5, fall: i ? 32 + q[1] * 14 : 62 + q[2] * 26, from: i ? 0 : 5, to: i ? 15 : 24, wind: i ? 15 : 20 + q[0] * 4, cloud: 1, fog: 0, hum: 92, sky: 'blizzard' });
      o.wild = kind; o.nth = i;
    }
  }
}

/** Wet-bulb temperature from temperature and humidity (Stull 2011). Snow guns care about this, not the thermometer. */
export function wetBulb(t: number, h: number): number {
  return t * Math.atan(0.151977 * Math.sqrt(h + 8.313659)) + Math.atan(t + h) - Math.atan(h - 1.676331) + 0.00391838 * h ** 1.5 * Math.atan(0.023101 * h) - 4.686035;
}

const CALM: Day = { t: 8, swing: 4, fall: 0, from: 0, to: 1, wind: 2, cloud: 0.3, fog: 0, hum: 60, sky: 'thaw' };
export class Weather {
  days: Day[] = [];
  winter!: Winter;
  seed = 1; year = 0;
  /** wild is the first day a rare event may start, or -1 for none this winter. */
  set(seed: number, year: number, w: Winter, wild = -1): void { this.seed = seed; this.year = year; this.winter = w; this.days = makeDays(seed, year, w); if (wild >= 0) addWild(seed, year, w, this.days, wild); }
  /** In Free Play the player can hold one kind of weather. */
  hold: Day | null = null;
  day(d: number): Day { return this.hold ?? this.days[d] ?? CALM; }
  /** The weather at a moment. Days blend into each other around midnight. */
  at(d: number, h: number, out: Now = {} as Now): Now {
    const a = this.day(d), b = h < 4 ? this.day(d - 1 < 0 ? 0 : d - 1) : h > 20 ? this.day(d + 1) : a, m = h < 4 ? 0.5 * (1 - h / 4) : h > 20 ? 0.5 * ((h - 20) / 4) : 0;
    const temp = lerp(a.t, b.t, m) + Math.cos(((h - 14) / 24) * Math.PI * 2) * lerp(a.swing, b.swing, m);
    const on = a.fall > 0 && h >= a.from && h < a.to, len = Math.max(1, a.to - a.from), rate = on ? (a.fall / len) * (1 + 0.45 * Math.sin(h * 2.1 + d)) : 0;
    const gust = 1 + 0.25 * Math.sin(h * 3.7 + d * 1.3) + 0.12 * Math.sin(h * 11.3 + d);
    // in an ice storm it falls as rain through warmer air above, and freezes where it lands
    // below -1 it is always snow, whatever the day was going to bring
    const cold = a.wild === 'ice' ? smooth(-0.5, -1, temp) : smooth(1.6, 0.2, temp);
    out.temp = temp; out.hum = lerp(a.hum, b.hum, m); out.wet = wetBulb(temp, out.hum);
    out.wind = lerp(a.wind, b.wind, m) * gust; out.cloud = on ? Math.max(0.85, a.cloud) : lerp(a.cloud, b.cloud, m); out.fog = lerp(a.fog, b.fog, m) * smooth(17, 10, h);
    out.snow = rate * cold; out.rain = rate * (1 - cold) * 0.9;
    out.sky = on ? (out.rain > out.snow ? 'rain' : a.sky === 'rain' ? 'snow' : a.sky) : a.sky === 'blizzard' || a.sky === 'snow' || a.sky === 'flurries' || a.sky === 'rain' ? 'cloudy' : a.sky === 'thaw' && temp < 0.5 ? (out.cloud < 0.5 ? 'clear' : 'cloudy') : a.sky;
    out.wild = a.wild; out.thunder = on && a.wild === 'rainstorm' && Math.sin(h * 1.05 + d * 2.3) > -0.1 ? 1 : 0;
    return out;
  }
  /** What the forecast made on day d says about k days later. Less sure the further out. */
  guess(d: number, k: number): Guess {
    const real = this.day(d + k), q = roll(this.seed, this.year, d, k), q2 = roll(this.seed, d, k, 5), sure = [0.97, 0.9, 0.8, 0.68, 0.56, 0.46][k] ?? 0.4;
    const off = (q - 0.5) * 2 * k * 0.8, miss = real.wild ? k > 3 && q2 > 0.5 : k > 2 && real.sky !== 'blizzard' ? q2 > sure + 0.18 : k > 2 && q2 > sure + 0.12;
    const sky: Sky = miss ? (real.fall > 4 ? 'cloudy' : real.t + off < 0 ? 'snow' : 'rain') : real.sky, fall = miss ? (real.fall > 4 ? 0 : 6 + q * 8) : real.fall * (1 + (q - 0.5) * 0.24 * k);
    // the sky and the thermometer always tell the same story
    const swing = real.swing, u = real.t + off, t = miss || !real.wild ? (sky === 'rain' ? Math.max(u, 1.6) : sky === 'snow' || sky === 'flurries' ? Math.min(u, 0.8) : sky === 'thaw' ? Math.max(u, 2.2) : sky === 'blizzard' ? Math.min(u, -1) : u) : real.wild === 'ice' ? real.t : u;
    return { ...real, wild: miss ? undefined : real.wild, t, sky, fall, sure, lo: t - swing, hi: t + swing };
  }
  /** Hours cold enough for guns in the coming night (18:00 to 8:00), by the forecast. */
  gunHours(d: number, k: number): number {
    const g = this.guess(d, k);
    let n = 0;
    for (let h = 18; h < 32; h++) if (wetBulb(g.t + Math.cos((((h % 24) - 14) / 24) * Math.PI * 2) * g.swing, g.hum) < -2) n++;
    return n;
  }
}
