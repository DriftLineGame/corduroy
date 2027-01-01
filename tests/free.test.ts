import { expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { PICKS } from '../src/resort/weather';

const H = hill(), R = H.resort;
it('in Free Play everything is free, arrives at once, and the books still balance', () => {
  H.snow.reset(); R.fresh(7, 'normal', {}, 6.6, true);
  const was = R.cash, n = R.s.rigs.length;
  expect(R.s.loan).toBe(0);
  for (const id of ['cat3', 'mulcher', 'blower']) expect(R.buy('rig', id)).toBe('');
  expect(R.s.rigs.length).toBe(n + 3); expect(R.s.orders.length).toBe(0); expect(R.cash).toBe(was);
  expect(R.buy('gun', 'gun2')).toBe(''); expect(R.buy('lift', 'express')).toBe(''); expect(R.addHydrant(10, 20)).toBe('');
  R.until(9 * 24 + 6.6, true); // a week of bills goes by
  expect(R.cash).toBeGreaterThanOrEqual(was); expect(R.book.balanced).toBe(true); expect(R.s.phase).not.toBe('lost');
});
it('one sky can be held for days, survives a save, and lets go again', () => {
  for (const k of Object.keys(PICKS) as (keyof typeof PICKS)[]) { R.holdSky(k); expect(R.weather.day(R.day).sky, k).toBe(k); expect(R.now.sky === k || (k === 'thaw' || k === 'clear' || k === 'cloudy' || k === 'fog') || R.now.snow + R.now.rain > 0, k).toBe(true); }
  R.holdSky('blizzard'); const d = JSON.parse(JSON.stringify(R.save())); R.holdSky(undefined);
  H.trails.reset(); R.load(d); expect(R.s.free).toBe(true); expect(R.weather.day(40).sky).toBe('blizzard');
  const was = H.snow.depthAt(0, -200); R.freshSnow(20); expect(H.snow.depthAt(0, -200)).toBeGreaterThan(was + 0.1);
});
it('a career after Free Play gets its own weather, loan and bills back', () => {
  begin(H, 7, 'normal');
  expect(R.s.free).toBeUndefined(); expect(R.weather.hold).toBe(null); expect(R.s.loan).toBeGreaterThan(0);
  const was = R.cash; expect(R.addHydrant(10, 20)).toBe(''); expect(R.cash).toBeLessThan(was);
});
