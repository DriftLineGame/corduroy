import { expect, it } from 'vitest';
import { begin, hill, playWinter } from './helpers';

it('pays for about one big upgrade in the first ordinary winter, and loses money if nobody works', () => {
  const H = hill(), R = H.resort;
  begin(H, 3, 'normal'); R.book.start(60000); playWinter(H); // judged from a small purse, so that the work has to pay
  const bought = R.s.rigs.filter((m) => m.model === 'cat2').length * 95000;
  expect(R.s.history[0].type).toBe('ordinary');
  expect(R.cash + bought).toBeGreaterThan(60000 + 60000); expect(R.cash).toBeLessThan(320000);
  begin(H, 3, 'normal'); R.book.start(60000);
  for (let d = 0; d < 170 && (R.s.phase === 'before' || R.s.phase === 'season'); d++) {
    R.until(d * 24 + 6); const A = R.advice(); R.s.runs = ['green']; if (R.s.phase === 'before' && A.runs.length) R.startSeason();
    R.until(d * 24 + 20); if (R.s.lift.fault) R.fixLift(R.s.lift.fault.id);
  }
  expect(R.cash).toBeLessThan(30000); expect(R.book.balanced).toBe(true);
}, 60000);
