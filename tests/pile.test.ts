import { describe, expect, it } from 'vitest';
import { begin, hill } from './helpers';
import { Snowcat } from '../src/sim/machines';
import { TUBING } from '../src/resort/contracts';
const H = 1 / 120;
describe('the tubing hill', () => {
  it('can be built by pushing snow into the ring with the old snowcat in a few minutes', () => {
    const h = hill(); begin(h, 7, 'normal');
    const R = h.resort, m = new Snowcat(h.snow), B = R.board, log = { add() {} } as any;
    B.check(); B.s.offers.push({ id: 'p', kind: 'pile', from: 0, until: R.s.t + 40, pay: 1, bonus: 1 }); B.take('p');
    const c = B.s.on[0], out: string[] = []; let secs = 0, n = 0;
    for (; n < 14 && !B.state(c).met; n++) {
      const a = Math.PI + (n - 3) * 0.42, far = 30; // blade dug in as the job says; from the open yard side, a little further round each time
      const x0 = TUBING[0] - Math.sin(a) * far, z0 = TUBING[1] - Math.cos(a) * far;
      m.place(x0, z0, a); m.settle(); m.hand = false; m.blade.goal = m.blade.set = -0.08; m.blade.yaw = 0;
      for (let i = 0; i < 120 * 30; i++) {
        m.controls.throttle = 1; m.controls.steer = 0; m.step(H); m.work(log, -6); secs += H;
        if (Math.hypot(m.body.p.x - TUBING[0], m.body.p.z - TUBING[1]) < 5.5 || (i > 400 && Math.abs(m.speed) < 0.1)) break;
      }
      secs += 14; out.push((B.heap() - c.was!).toFixed(0));
    }
    console.log('>> pile', out.join(' '), 'passes', n, 'seconds', secs.toFixed(0));
    expect(B.state(c).met).toBe(true); expect(n).toBeLessThan(10);
  });
});
