import { describe, expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { WILD, Weather, makeDays, rollWinter, type Wild } from '../src/resort/weather';
import { SnowSky } from '../src/resort/snowsky';
import { SnowGrid } from '../src/world/snow';
import { terrain } from './world';

const winter = (seed: number, year: number, from = 0) => { const w = new Weather(); w.set(seed, year, rollWinter(seed, year, { climate: true, kind: true }), from); return w; };
const starts = (w: Weather) => w.days.map((d, i) => [d.wild, d.nth, i] as const).filter((d) => d[0] && d[1] === 0);

describe('rare weather', () => {
  it('comes once or twice a winter, never in the first weeks, and every kind turns up', () => {
    const seen = new Map<Wild, number>();
    for (let s = 1; s <= 150; s++) for (const y of [0, 1]) {
      const e = starts(winter(s, y)); expect(e.length).toBeGreaterThanOrEqual(1); expect(e.length).toBeLessThanOrEqual(2);
      for (const [k, , d] of e) { expect(d).toBeGreaterThanOrEqual(24); seen.set(k!, (seen.get(k!) ?? 0) + 1); }
      if (e.length === 2) { expect(e[1][2] - e[0][2]).toBeGreaterThan(4); expect(e[0][0]).not.toBe(e[1][0]); }
    }
    for (const k of Object.keys(WILD) as Wild[]) expect(seen.get(k) ?? 0).toBeGreaterThan(20);
  });
  it('leaves every other day as it was, and can be switched off', () => {
    const w = rollWinter(5, 1, { climate: true, kind: true }), plain = makeDays(5, 1, w), got = winter(5, 1).days;
    got.forEach((d, i) => { if (!d.wild) expect(d).toEqual(plain[i]); });
    const off = new Weather(); off.set(5, 1, w); expect(off.days).toEqual(plain);
  });
  it('never starts in the past of a winter that is already under way', () => { for (let s = 1; s < 60; s++) { const d = 50, e = starts(winter(s, 0, d)); for (const q of e) expect(q[2]).toBeGreaterThanOrEqual(d); } });
  it('is always in the forecast for the next three days', () => { const w = winter(9, 0), [[k, , d]] = starts(w); for (const a of [1, 2, 3]) expect(w.guess(d - a, a).wild).toBe(k); });
});

/** Snow left at one place after a day of this weather, and how icy it is. */
const day = (kind: Wild, nth = 0) => {
  let w: Weather, d = -1; for (let s = 1; ; s++) { w = winter(s, 0); d = w.days.findIndex((q) => q.wild === kind && q.nth === nth); if (d >= 0) break; }
  const g = new SnowGrid(terrain), sky = new SnowSky(g), k = g.index?.(0, 0) ?? 600 * 1153 + 560; g.depth[k] = 0.6; g.density[k] = 420; g.ice[k] = 0; g.surface[k] = g.terrain.h[k] + 0.6;
  let thunder = 0, wind = 0, low = 99, rain = 0; for (let h = 0; h < 24; h += 0.25) { const n = w.at(d, h); sky.add(n, 0.25, 0.4); thunder += n.thunder ?? 0; wind = Math.max(wind, n.wind); low = Math.min(low, n.temp); rain += n.rain * 0.25; }
  sky.flush(); return { kg: g.depth[k] * g.density[k], ice: g.ice[k], depth: g.depth[k], thunder, wind, low, rain };
};
describe('what it does to the hill', () => {
  const was = 0.6 * 420;
  it('a rain storm washes snow away, with lightning', () => { const q = day('rainstorm'); expect(q.rain).toBeGreaterThan(30); expect(q.kg).toBeLessThan(was - 12); expect(q.kg).toBeGreaterThan(was * 0.5); expect(q.thunder).toBeGreaterThan(10); });
  it('a heat wave melts it day by day', () => { const q = day('heat', 1); expect(q.kg).toBeLessThan(was - 15); expect(q.kg).toBeGreaterThan(was * 0.6); });
  it('an ice storm glazes it without melting it', () => { const q = day('ice'); expect(q.ice).toBeGreaterThan(110); expect(q.kg).toBeGreaterThan(was - 8); });
  it('a gale is too strong for any lift', () => expect(day('gale').wind).toBeGreaterThan(24));
  it('a deep freeze is bitter', () => expect(day('freeze', 1).low).toBeLessThan(-24));
  it('a giant snowstorm buries it', () => expect(day('bigsnow').depth).toBeGreaterThan(1));
});

describe('opening or staying closed', () => {
  const on = (kind: Wild) => {
    const H = hill(), R = H.resort; begin(H, 3, 'normal'); H.snow.reset(2.4); R.startSeason();
    const d = R.day + 2, D = R.weather.days[d]; for (const q of R.weather.days) { delete q.wild; } Object.assign(D, { wild: kind, nth: 0, t: 5, swing: 1, fall: 50, from: 0, to: 24, wind: 12, cloud: 1, sky: 'rain' }); R.s.stars = 3; R.s.weight = 700;
    return { H, R, d };
  };
  it('staying closed earns a little goodwill and sells nothing', () => {
    const { R, d } = on('rainstorm'); R.until(d * 24 + 6); expect(R.shutDay).toBe(d); R.keepShut(true); const s = R.s.stars; R.until(d * 24 + 8.9); R.until(d * 24 + 16.5);
    expect(R.today.guests).toBe(0); expect(R.open.length).toBe(0); expect(R.s.stars).toBeGreaterThan(s); R.until((d + 1) * 24 + 12); expect(R.open.length).toBeGreaterThan(0);
  });
  it('opening anyway stops the lift, and the passes are paid back', () => {
    const { R, d } = on('rainstorm'); R.until(d * 24 + 8); const s = R.s.stars; R.until(d * 24 + 16.5);
    expect(R.today.guests).toBeGreaterThan(0); expect(R.today.held).toBeGreaterThan(2); expect(R.s.stars).toBeLessThan(s); expect(R.book.balanced).toBe(true); expect(R.today.notes.join()).toMatch(/paid back/);
  });
  it('ice keeps the lift still until someone knocks it off', () => {
    const { R, d } = on('ice'); Object.assign(R.weather.days[d], { t: -0.3, to: 9 }); R.until(d * 24 + 9.5); expect(R.s.lift.hold).toBe(true); expect(R.holdText).toMatch(/ice/); R.deice(); R.until(d * 24 + 10.5); expect(R.s.lift.hold).toBe(false);
  });
});
