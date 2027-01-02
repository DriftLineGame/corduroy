import { describe, expect, it } from 'vitest';
import { hill, begin } from './helpers';
import { Weather, makeDays, rollWinter, addWild, skyName } from '../src/resort/weather';

/** A hill with plenty of snow everywhere, open for the winter at 6:00 on a mild, calm day. */
function ready(runs = ['green', 'blue']) {
  const h = hill(); begin(h, 7, 'normal'); const R = h.resort, g = h.snow;
  for (const id of ['green', 'blue', 'black']) for (const i of h.trails.standing(id)) h.trails.cut(i);
  for (const id of ['green', 'blue', 'black']) for (const k of h.trails.scores.list(id)) { g.depth[k] = 0.8; g.density[k] = 430; g.surface[k] = g.terrain.h[k] + 0.8; }
  for (const d of R.weather.days) Object.assign(d, { t: -5, swing: 2, fall: 0, wind: 1, cloud: 0.1, fog: 0, sky: 'clear', wild: undefined });
  R.s.off.breakdowns = true; R.s.stars = 3; R.s.runs = runs; R.until(5 * 24 + 6); R.startSeason();
  return { h, R, at: (t: number) => R.until(5 * 24 + t) };
}

describe('opening hours', () => {
  it('lets guests line up before the first chair, and starts and stops the lift at the set times', () => {
    const { R, at } = ready();
    at(8); expect(R.onHill).toBe(0);
    at(8.9); expect(R.waiting).toBe(true); expect(R.lifts).toBe(false); expect(R.line).toBeGreaterThan(10); expect(R.guests.every((g) => g.at === 'queue' && g.waited === 0)).toBe(true); expect(R.open).toHaveLength(0);
    at(9.1); expect(R.lifts).toBe(true); expect(R.guests.some((g) => g.at === 'lift')).toBe(true);
    at(15.4); expect(R.lifts).toBe(true); at(15.55); expect(R.lifts).toBe(false); at(15.9); expect(R.onHill).toBe(0); expect(R.open).toHaveLength(0);
  });
  it('follows hours the player has moved, and keeps them in order', () => {
    const { R, at } = ready();
    R.setHours('open', 10.5); R.setHours('shut', 13.5);
    at(9.5); expect(R.onHill).toBe(0); at(10.4); expect(R.waiting && !R.lifts && R.onHill > 0).toBe(true); at(10.6); expect(R.lifts).toBe(true); at(13.6); expect(R.lifts).toBe(false);
    R.setHours('shut', 9); expect(R.hours.shut).toBe(13.5); R.setHours('shut', 18); expect(R.hours.night).toBeGreaterThanOrEqual(18); expect(R.hours.end).toBeGreaterThan(R.hours.night);
    // a longer day sells more and costs more
    const a = ready(), b = ready(); b.R.setHours('shut', 12); expect(b.R.demand()).toBeLessThan(a.R.demand());
  });
});

describe('closing runs', () => {
  it('sends nobody down a run that was closed, and nobody complains about it', () => {
    const { h, R, at } = ready();
    for (const k of h.trails.scores.list('blue')) { h.snow.depth[k] = 0.13; } // thin and poor
    at(11); expect(R.guests.some((g) => g.run === 'blue')).toBe(true); const wrote = R.today.reviews.length;
    expect(R.setRun('blue', false, false)).toBe(''); expect(R.open.map((o) => o.id)).toEqual(['green']);
    const on = new Set(R.guests.filter((g) => g.at === 'ski' && g.run === 'blue'));
    for (let t = 11.05; t < 15.4; t += 0.05) { at(t); for (const g of R.guests) if (g.at === 'ski' && g.run === 'blue') expect(on.has(g)).toBe(true); }
    at(23.9); const later = R.s.reviews.slice(0, R.s.reviews.length - wrote); expect(later.length).toBeGreaterThan(3);
    for (const v of later) { expect(v.run).not.toBe('blue'); expect(v.text).not.toMatch(/Saltwind/); }
    at(24 + 12); expect(R.open.map((o) => o.id)).toEqual(['green']);
    expect(R.setRun('blue', false, true)).toBe(''); expect(R.open.map((o) => o.id).sort()).toEqual(['blue', 'green']);
  });
  it('sends everyone home with their money when nothing is left open, without a single review', () => {
    const { R, at } = ready(['green']);
    at(9.6); const cash = R.cash, wrote = R.s.reviews.length; expect(R.onHill).toBeGreaterThan(10);
    R.setRun('green', false, false); expect(R.lifts).toBe(false); expect(R.cash).toBeLessThan(cash);
    at(10.5); expect(R.onHill).toBe(0); at(20); expect(R.s.reviews.length).toBe(wrote);
  });
});

describe('night skiing', () => {
  it('opens only the runs picked for the night, at the night hours', () => {
    const { R, at } = ready(['green', 'blue']);
    expect(R.setRun('green', true, true)).toMatch(/light tower/);
    for (let i = 0; i < 14; i++) { const c = R.offers().find((o) => o.run === 'green')!.c.segs, q = c[Math.round((i / 13) * (c.length - 1))]; R.s.towers.push({ uid: `t${i}`, x: q.x, z: q.z }); }
    expect(R.setRun('green', true, true)).toBe(''); expect(R.nights).toEqual(['green']);
    R.setHours('night', 17); R.setHours('end', 20);
    at(12); expect(R.open).toHaveLength(2); at(16.9); expect(R.lifts).toBe(false); expect(R.waiting).toBe(true);
    at(17.2); expect(R.lifts).toBe(true); expect(R.open.map((o) => o.id)).toEqual(['green']); at(19); expect(R.guests.length).toBeGreaterThan(5); expect(R.guests.every((g) => g.run !== 'blue')).toBe(true);
    at(20.1); expect(R.lifts).toBe(false); at(20.5); expect(R.onHill).toBe(0); expect(R.s.reports[0].guests).toBeGreaterThan(20);
    // closed by day, open at night
    R.setRun('green', false, false); R.setRun('blue', false, false); at(24 + 12); expect(R.lifts).toBe(false); at(24 + 18); expect(R.lifts).toBe(true);
  });
  it('comes back from a save in the middle of waiting', () => {
    const { R, at } = ready(); at(8.8); const d = JSON.parse(JSON.stringify(R.save())), b = hill(); b.resort.load(d); expect(b.resort.waiting).toBe(true); expect(b.resort.ready).toHaveLength(2); expect(b.resort.onHill).toBe(R.onHill);
  });
});

describe('money', () => {
  it('starts with enough to choose, and gives worlds from before that one grant, once', () => {
    const { R } = ready(); expect(hill().resort.cash).toBe(250000); R.until(6 * 24 + 7);
    const d = JSON.parse(JSON.stringify(R.save())); delete d.s.grant; const cash = R.cash, b = hill().resort; b.load(d); expect(b.cash).toBe(cash + 200000); expect(b.book.balanced).toBe(true);
    const c = hill().resort; c.load(JSON.parse(JSON.stringify(b.save()))); expect(c.cash).toBe(b.cash); // and not again
  });
});

describe('weather and temperature agree', () => {
  it('never rains below -1, never snows above 2, and the forecast says the same', () => {
    for (let seed = 1; seed < 40; seed++) {
      const year = seed % 4, W = new Weather(), w = rollWinter(seed, year, { climate: true, kind: false }); W.set(seed, year, w, 0);
      for (let d = 0; d < 150; d++) {
        for (let h = 0; h < 24; h += 0.5) {
          const n = W.at(d, h), why = `${seed} ${d} ${h} ${n.temp}`;
          if (n.temp <= -1) expect(n.rain, why).toBe(0);
          if (n.temp >= 2) expect(n.snow, why).toBe(0);
          if (n.sky === 'rain') { expect(n.temp, why).toBeGreaterThan(-1); if (n.temp < 0.5) expect(skyName(n)).toBe('Freezing rain'); }
          if (n.sky === 'snow' || n.sky === 'flurries' || n.sky === 'blizzard') expect(n.temp, why).toBeLessThan(1.7);
          if (n.sky === 'thaw') expect(n.temp, why).toBeGreaterThanOrEqual(0.5);
        }
        for (let k = 0; k < 6; k++) { const q = W.guess(d, k); if (q.sky === 'rain' && q.wild !== 'ice') expect(q.hi).toBeGreaterThan(1); if (q.sky === 'snow') expect(q.t).toBeLessThan(1); }
      }
    }
    void makeDays; void addWild;
  });
});
