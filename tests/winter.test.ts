import { expect, it } from 'vitest';
import { begin, hill, playWinter } from './helpers';

it('plays two whole winters that differ, with a balanced ledger', () => {
  const H = hill(), R = H.resort;
  begin(H, 4, 'normal');
  playWinter(H); const a = R.s.history[0];
  expect(R.book.balanced).toBe(true); expect(a.days).toBeGreaterThan(50); expect(a.guests).toBeGreaterThan(3000);
  R.nextWinter(); H.snow.reset(0.45); playWinter(H); const b = R.s.history[1];
  expect(R.book.balanced).toBe(true); expect(R.s.year).toBe(1);
  expect(Math.abs(a.snow - b.snow) + Math.abs(a.days - b.days)).toBeGreaterThan(20);
}, 60000);
