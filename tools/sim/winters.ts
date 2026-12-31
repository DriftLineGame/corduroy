// Plays winters without graphics, as a sensible player would, and prints how they went.
// npm run winters -- LEVEL FIRSTSEED RESORTS WINTERS [idle]   (idle: opens the hill and does no other work)
import { begin, hill, playWinter } from '../../tests/helpers';
import type { Difficulty } from '../../src/resort/data';

const [level = 'normal', first = '1', resorts = '3', winters = '5', idle = ''] = process.argv.slice(2), H = hill(), R = H.resort;
for (let k = 0; k < +resorts; k++) {
  begin(H, +first + k, level as Difficulty);
  for (let y = 0; y < +winters; y++) {
    if (idle) {
      for (let d = 0; d < 170 && (R.s.phase === 'before' || R.s.phase === 'season'); d++) {
        R.until(d * 24 + 6); const A = R.advice(); R.s.runs = ['green']; if (R.s.phase === 'before' && A.runs.length) R.startSeason();
        R.until(d * 24 + 20); if (R.s.lift.fault) R.fixLift(R.s.lift.fault.id);
      }
      if (R.s.phase === 'season') R.endSeason();
    } else playWinter(H);
    const q = R.s.history[R.s.history.length - 1], over = R.s.phase === 'lost', L = over ? 'LOST' : '';
    console.log([level, +first + k, y + 1, q?.type, q?.days, q?.guests, Math.round(q?.stars * 100) / 100, Math.round(q?.snow), Math.round(R.cash), Math.round(R.s.loan), R.s.rigs.length + '/' + R.s.lift.model, R.book.balanced ? 'ok' : 'BOOKS', L].join('\t'));
    if (over || !q) break;
    if (y + 1 < +winters) { R.nextWinter(); H.snow.reset(0.45); }
  }
}
