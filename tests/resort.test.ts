import { beforeEach, describe, expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { Ledger } from '../src/resort/ledger';
import { SAY } from '../src/resort/guests';
import { MODEL } from '../src/resort/data';
import { rollWinter, makeDays, wetBulb, type WinterType } from '../src/resort/weather';
import { MIN_DEPTH } from '../src/resort/trails';

const H = hill(), R = H.resort;
beforeEach(() => begin(H, 7, 'normal'));
const cover = (d: number, den = 420) => { for (const k of H.scores.list('green')) { H.snow.depth[k] = d; H.snow.density[k] = den; H.snow.surface[k] = H.terrain.h[k] + d; } H.snow.version++; };

describe('weather', () => {
  it('gives every kind of winter its own character', () => {
    const tot: Record<string, { n: number; fall: number; t: number }> = {};
    for (let seed = 1; seed < 60; seed++) for (let y = 1; y < 4; y++) {
      const w = rollWinter(seed, y, { climate: false, kind: false }), D = makeDays(seed, y, w).slice(0, 130), o = (tot[w.type] ??= { n: 0, fall: 0, t: 0 });
      o.n++; o.fall += D.reduce((a, d) => a + (d.t < 1 ? d.fall : 0), 0); o.t += D.reduce((a, d) => a + d.t, 0) / D.length;
    }
    const f = (t: WinterType) => tot[t].fall / tot[t].n, c = (t: WinterType) => tot[t].t / tot[t].n;
    expect(Object.keys(tot)).toHaveLength(5);
    expect(f('monster')).toBeGreaterThan(f('ordinary') * 1.4);
    expect(f('drought')).toBeLessThan(f('ordinary') * 0.5);
    expect(c('warm')).toBeGreaterThan(c('ordinary') + 1.5);
  });
  it('never gives two harsh winters in a row on the easier levels, and starts with an ordinary one', () => {
    for (let seed = 1; seed < 80; seed++) {
      let last = rollWinter(seed, 0, { climate: true, kind: true }).type;
      expect(last).toBe('ordinary');
      for (let y = 1; y < 8; y++) { const t = rollWinter(seed, y, { climate: true, kind: true, last }).type, harsh = (x: string) => x === 'warm' || x === 'drought'; expect(harsh(t) && harsh(last)).toBe(false); last = t; }
    }
  });
  it('knows that dry air makes snow at a higher temperature', () => { expect(wetBulb(0, 40)).toBeLessThan(-3); expect(wetBulb(0, 95)).toBeGreaterThan(-1); });
  it('is surer about tomorrow than about next week', () => {
    let near = 0, far = 0;
    for (let d = 5; d < 105; d++) { near += +(R.weather.guess(d, 1).sky === R.weather.day(d + 1).sky); far += +(R.weather.guess(d, 5).sky === R.weather.day(d + 5).sky); }
    expect(near).toBe(100); expect(far).toBeGreaterThan(35); expect(far).toBeLessThan(85);
  });
});

describe('snow on the hill', () => {
  const day = (over: object, hours = 8) => { cover(0.5); const w = { temp: -8, wet: -9, wind: 2, cloud: 1, fog: 0, hum: 80, snow: 0, rain: 0, sky: 'cloudy', ...over } as any; R.sky.reset(); R.sky.add(w, hours, 0); R.sky.flush(); return H.scores.list('green')[400]; };
  it('buries grooming under a snowfall', () => {
    H.trails.groom('green', 0, 1, 0.95); const was = H.scores.score('green').percent;
    const w = { temp: -8, wet: -9, wind: 12, cloud: 1, fog: 0, hum: 90, snow: 3, rain: 0, sky: 'blizzard' } as any;
    const k = H.scores.list('green')[400], d = H.snow.depth[k];
    R.sky.add(w, 12, 0); R.sky.flush();
    expect(was).toBeGreaterThan(80);
    expect(H.scores.score('green').percent).toBeLessThan(15);
    expect(H.snow.depth[k]).toBeGreaterThan(d + 0.2);
  });
  it('melts in a thaw, faster with rain, and turns wet snow to ice in a frost', () => {
    const cold = H.snow.depth[day({})], warm = H.snow.depth[day({ temp: 6 }, 24)], wet = H.snow.depth[day({ temp: 6, rain: 2 }, 24)];
    expect(cold).toBeGreaterThan(0.48); expect(warm).toBeLessThan(cold - 0.02); expect(wet).toBeLessThan(warm - 0.01);
    const k = H.scores.list('green')[400];
    for (let i = 0; i < 12; i++) R.sky.add({ temp: -9, wet: -10, wind: 1, cloud: 0, fog: 0, hum: 60, snow: 0, rain: 0, sky: 'clear' }, 1, 0);
    R.sky.flush();
    expect(H.snow.ice[k]).toBeGreaterThan(60);
  });
  it('gives the same hill in one sweep or a few rows at a time', () => {
    const w = { temp: -5, wet: -6, wind: 4, cloud: 1, fog: 0, hum: 90, snow: 2, rain: 0, sky: 'snow' } as any;
    R.sky.reset(); H.snow.reset(); R.sky.add(w, 5, 0); R.sky.flush(); const a = H.snow.depth.slice();
    R.sky.reset(); H.snow.reset(); R.sky.add(w, 5, 0); for (let i = 0; i < 80; i++) R.sky.step(48);
    let worst = 0; for (let k = 0; k < a.length; k += 7) worst = Math.max(worst, Math.abs(a[k] - H.snow.depth[k]));
    expect(worst).toBe(0);
  });
});

describe('snowmaking', () => {
  it('makes no snow when it is warm, more the colder it gets, and what it makes really lands', () => {
    const g = R.s.guns[0];
    expect(R.gunRate(g, 0)).toBe(0); expect(R.gunRate(g, -5)).toBeGreaterThan(0); expect(R.gunRate(g, -10)).toBeGreaterThan(R.gunRate(g, -5));
    const mass = () => { let kg = 0; for (let k = 0; k < H.snow.depth.length; k++) kg += H.snow.depth[k] * H.snow.density[k] * 4; return kg; };
    const was = mass();
    for (const { k, w } of R.plume(g)) H.snow.add(k, 100 * w * 420, 420);
    expect(mass() - was).toBeGreaterThan(41000); expect(mass() - was).toBeLessThan(43000);
  });
  it('covers the green run in the cold nights before the season', () => {
    for (let k = 0; k < H.snow.depth.length; k++) { H.snow.depth[k] *= 0.45; } H.snow.version++;
    const start = H.trails.condition('green').depth;
    let day = 0;
    for (; day < 24 && H.trails.condition('green').depth < MIN_DEPTH; day++) { const c = H.trails.condition('green'), s = [...c.segs].sort((a, b) => a.depth - b.depth)[0], g = R.s.guns[0]; g.x = s.x; g.z = s.z; R.s.hydrants[0] = [s.x, s.z]; g.on = true; R.until((day + 1) * 24 + 6); R.spread('green', 0.8); }
    expect(start).toBeLessThan(0.3);
    expect(H.trails.condition('green').depth).toBeGreaterThanOrEqual(MIN_DEPTH);
    expect(R.cash).toBeGreaterThan(40000);
  });
});

describe('money', () => {
  it('always adds up', () => {
    const b = new Ledger(); b.start(1000); b.put(0, 'Day passes', 45); b.put(0, 'Fuel', -12.337); b.put(1, 'Staff', -100.1);
    expect(b.cash).toBe(932.56); expect(b.balanced).toBe(true); expect(Ledger.sum(b.days[0])).toBe(32.66);
  });
  it('rents a machine for free returns on time, and charges one and a half days for each late day', () => {
    const cash = R.cash, rate = MODEL.sled.rent;
    expect(R.rent('rig', 'sled', 3)).toBe('');
    expect(R.cash).toBe(cash - rate * 3);
    const m = R.s.rigs[R.s.rigs.length - 1];
    expect(R.giveBack(m.uid)).toMatch(/garage/i);
    R.until(3 * 24 + 12); m.x = 34; m.z = 220;
    const before = R.book.all.Fees ?? 0;
    expect(before).toBe(0);
    expect(R.giveBack(m.uid)).toBe(''); expect(R.book.all.Fees ?? 0).toBe(0);
    R.rent('rig', 'sled', 1); R.until(6 * 24 + 12);
    expect(R.book.all.Fees).toBe(-1.5 * rate * 2);
    expect(R.book.balanced).toBe(true);
  });
  it('will not spend money that is not there', () => { R.book.start(60000); expect(R.buy('rig', 'cat3')).toMatch(/costs/); expect(R.s.orders).toHaveLength(0); });
});

describe('crew', () => {
  it('grooms a run while you do something else, is paid once, and nobody can use the machine meanwhile', () => {
    cover(0.6); const cash = R.cash;
    const q = R.quote('groom', 'green', 'nell', 'cat');
    expect(q.why).toBe('');
    expect(R.assign('groom', 'green', 'nell', 'cat')).toBe('');
    expect(R.assign('groom', 'green', 'bram', 'cat')).toMatch(/in use/);
    expect(R.assign('plow', '', 'nell', 'truck')).toMatch(/already/);
    expect(R.sell('cat')).toMatch(/job/);
    R.until(R.s.t + q.hours + 0.2);
    expect(R.s.jobs).toHaveLength(0);
    expect(R.book.all['Crew jobs']).toBe(-q.pay - q.parts);
    expect(R.cash).toBeLessThan(cash);
    expect(H.scores.score('green').percent).toBeGreaterThan(70);
    R.until(R.s.t + 5);
    expect(R.book.all['Crew jobs']).toBe(-q.pay - q.parts);
  });
  it('is paid only for the time worked when stopped early', () => {
    cover(0.6); R.assign('groom', 'green', 'nell', 'cat'); const j = R.s.jobs[0]; R.until(R.s.t + j.hours / 2); R.cancel(j.id);
    expect(-R.book.all['Crew jobs']!).toBeGreaterThan(j.pay * 0.3); expect(-R.book.all['Crew jobs']!).toBeLessThan(j.pay * 0.7); expect(R.s.rigs[0].busy).toBeUndefined();
  });
});

describe('opening', () => {
  it('shows how deep and how bare a run is, and advises against opening it', () => {
    cover(0.5); H.trails.groom('green', 0, 1, 0.9);
    expect(R.advice().runs).toContain('green');
    const L = H.scores.list('green');
    for (let i = 900; i < 940; i++) for (const o of [0, 1]) H.snow.depth[L[i] + o] = 0;
    const c = H.trails.condition('green');
    expect(c.gap).toBeGreaterThan(3); expect(c.bareAt).not.toBeNull(); expect(R.advice().runs).not.toContain('green');
    cover(0.2);
    expect(R.offers().find((o) => o.run === 'green')).toMatchObject({ can: true, ok: false });
  });
  it('writes reviews about things that really happened, on a run that was open', () => {
    cover(0.6); H.trails.groom('green', 0, 1, 0.9); R.s.runs = ['green']; R.s.stars = 2.5; R.startSeason();
    for (let d = 1; d < 8; d++) { R.until(d * 24 + 8); if (H.trails.condition('green').depth < 0.4) cover(0.6); H.trails.groom('green', 0, 1, 0.9); R.until(d * 24 + 17); }
    expect(R.s.reviews.length).toBeGreaterThan(10);
    for (const v of R.s.reviews) { expect(SAY[v.cause]).toBeDefined(); expect(['green', '']).toContain(v.run); expect(v.text).not.toMatch(/[{}]|undefined/); }
    expect(R.s.reviews.some((v) => v.cause === 'dark')).toBe(false);
    expect(R.book.balanced).toBe(true);
  });
  it('blames bare ground only when there is some', () => {
    const go = (bare: boolean) => { begin(H, 7, 'normal'); cover(0.6); H.trails.groom('green', 0, 1, 0.9); R.s.stars = 3; R.startSeason(); for (let d = 1; d < 5; d++) { R.until(d * 24 + 8.8); cover(0.6); if (bare) { const L = H.scores.list('green'); for (let i = 800; i < 1400; i++) if (i % 3) { H.snow.depth[L[i]] = 0; } } R.until(d * 24 + 17); } return R.s.reviews.filter((v) => v.cause === 'bare').length; };
    expect(go(false)).toBe(0); expect(go(true)).toBeGreaterThan(3);
  });
});

describe('the snowmobile that comes with the hill', () => {
  it('is there from the first day, takes no garage place, and stays', () => {
    const sled = R.s.rigs.find((m) => m.gift)!;
    expect(sled.model).toBe('sled');
    expect(R.parked()).toBe(R.s.rigs.length - 2); // nor does the forklift
    expect(R.sell('forklift')).toMatch(/hill/);
    R.s.rigs.push({ uid: 'sled-9', model: 'sled', cond: 1, fuel: 1, x: 0, z: 0 });
    expect(R.sell(sled.uid)).toMatch(/hill/);
    expect(R.sell('sled-9')).toBe('');
  });
  it('comes with the second mountain too, once', () => {
    R.book.cash = R.book.opening = 5e6;
    expect(R.buyPeak()).toBe('');
    expect(R.s.rigs.filter((m) => m.gift).map((m) => m.uid)).toEqual(['sled', 'forklift', 'sled-peak']);
    H.trails.reset();
  });
});

describe('saving the resort', () => {
  it('carries on exactly where it was', () => {
    cover(0.6); R.s.stars = 3; R.startSeason(); R.rent('rig', 'sled', 5); R.assign('plow', '', 'nell', 'truck');
    R.until(2 * 24 + 11);
    const d = JSON.parse(JSON.stringify(R.save()));
    const cash = R.cash, n = R.guests.length, rigs = R.s.rigs.map((m) => m.uid);
    begin(H, 99, 'hard'); H.trails.reset(); R.load(d);
    expect(R.cash).toBe(cash); expect(R.guests.length).toBe(n); expect(R.s.rigs.map((m) => m.uid)).toEqual(rigs);
    R.until(4 * 24); expect(R.book.balanced).toBe(true);
  });
});
