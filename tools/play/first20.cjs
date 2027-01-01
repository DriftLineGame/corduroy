// The first 20 minutes as a new player: the real new-game screen, then a driver that only presses the controller, run faster than real time.
// node first20.cjs OUT PRESET minutes
const fs = require('fs');
(async () => {
  const [out, preset = 'high', mins = '20'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', preset, size: process.env.SIZE || '1180x820' });
  let n = 0; const shot = async (name) => { await g.lite(1); await g.frames(3); await g.lite(); await g.shot(`${out}/${String(n++).padStart(2, '0')}-${name}.jpg`); };
  await g.toTitle(); await g.tap('cross'); await g.p.waitForTimeout(300); await g.p.screenshot({ path: `${out}/${String(n++).padStart(2, '0')}-new.jpg`, type: 'jpeg', quality: 80 });
  await g.ev(() => { Math.random = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7); });
  for (let i = 0; i < 12 && !(await g.ev('game.playing')); i++) { await g.ev(() => [...document.querySelectorAll('button[data-f]')].find((b) => b.offsetParent && /Slot 1|Start the winter|Empty/i.test(b.textContent))?.click()); await g.p.waitForTimeout(400); }
  await g.p.waitForFunction('game.playing', null, { timeout: 60000 }); await g.frames(5); await shot('start');
  await g.ev(() => {
    game.thumb = () => ''; game.autosave = async () => {}; // drawing a picture takes seconds here
    const B = pad.buttons, press = (i, v) => { B[i].pressed = v > 0.1; B[i].value = v; }, w = { t: 0, log: [], jobs: 0 }; window.W = w;
    const tap = (i) => { press(i, 1); step(); press(i, 0); step(); };
    const step = () => { game.input.poll(1 / 30); game.play(1 / 30); game.place(1 / 30); w.t += 1 / 30; for (const j of game.jobs.finished) if (!w.seen?.[j]) { (w.seen ??= {})[j] = 1; w.log.push(`${(w.t / 60).toFixed(1)} min: ${j}`); } };
    w.tap = tap; w.step = step; w.press = press;
    // drive toward points, pressing R2 and the stick
    w.to = (pts, pace = 1, near = 6, most = 240) => { const end = w.t + most; for (const [x, z] of pts) for (;;) { const m = game.machines[game.at], p = m.body.p, d = Math.hypot(x - p.x, z - p.z); if (d < near || w.t > end) break;
      let e = Math.atan2(x - p.x, z - p.z) - m.body.heading; e = Math.atan2(Math.sin(e), Math.cos(e)); pad.axes[0] = Math.max(-1, Math.min(1, -e * 2)); press(7, pace * (Math.abs(e) > 0.9 ? 0.5 : 1)); step(); } pad.axes[0] = 0; press(7, 0); return w.t; };
    w.run = (from, to, off) => { const P = window.LAN, pts = []; const s = Math.sign(to - from); for (let i = from; s > 0 ? i <= to : i >= to; i += s * 5) { const a = Math.max(0, i - 1), b = Math.min(P.n - 1, i + 1), dx = P.x[b] - P.x[a], dz = P.z[b] - P.z[a], l = Math.hypot(dx, dz); pts.push([P.x[i] - (dz / l) * off, P.z[i] + (dx / l) * off]); } return pts; };
  });
  await g.ev(async () => { const L = await import('/src/world/layout.ts'); window.LAN = L.PATHS.green; const F = (await import('/src/sim/autopilot.ts')).follow;
    // steer by the same rule as a hired driver, but through the stick and the trigger
    W.lane = (off, dir, to, pace = 1) => { const end = W.t + 420; for (;;) { const m = game.machines[game.at], s = F(m, LAN, off, pace, dir); if (dir > 0 ? s > to : s < to) break; if (W.t > end) { W.log.push(`stuck at ${s.toFixed(0)} m, lane ${off}`); break; } pad.axes[0] = m.controls.steer; W.press(7, m.controls.throttle); W.step(); } pad.axes[0] = 0; W.press(7, 0); }; });
  const say = async (t) => console.log(t, JSON.stringify(await g.ev(() => ({ min: +(W.t / 60).toFixed(1), at: [Math.round(game.machines[game.at]?.body.p.x), Math.round(game.machines[game.at]?.body.p.z)], clock: +game.clock.hour.toFixed(1), groom: +(game.scores.score('green').percent), task: document.querySelector('.task')?.textContent }))));
  await say('start');
  await g.ev(() => { W.to([[14, 205], [-20, 200], [-52, 184], [-72, 182]], 1); }); await say('at Lantern'); await shot('lantern');
  await g.ev(() => { W.tap(2); W.tap(0); W.lane(-7, -1, 700); }); await say('first stripe'); await shot('stripe');
  await g.ev(() => W.lane(-7, -1, 420)); await shot('uphill'); await say('uphill');
  await g.ev(() => W.lane(-7, -1, 14)); await say('top'); await shot('top');
  // the quick wheel's "Next stripe" between passes
  for (let k = 0; k < 7; k++) {
    await g.ev(() => { game.nextStripe(game.me); }); await g.frames(4); await g.p.waitForFunction('!game.swap'); await g.ev(() => { for (let i = 0; i < 8; i++) W.step(); }); if (!k) await shot('next');
    const more = await g.ev(() => { const m = game.machines[game.at], P = LAN, p = m.body.p; let b = 1e9, i0 = 0; for (let i = 0; i < P.n; i++) { const d = Math.hypot(P.x[i] - p.x, P.z[i] - p.z); if (d < b) { b = d; i0 = i; } }
      const dx = P.x[Math.min(P.n - 1, i0 + 1)] - P.x[Math.max(0, i0 - 1)], dz = P.z[Math.min(P.n - 1, i0 + 1)] - P.z[Math.max(0, i0 - 1)], l = Math.hypot(dx, dz), off = ((p.x - P.x[i0]) * -dz + (p.z - P.z[i0]) * dx) / l, down = Math.cos(m.body.heading - Math.atan2(dx, dz)) > 0;
      W.why = [i0, +off.toFixed(1), down, document.querySelector('.note')?.textContent, !!game.swap, +m.body.heading.toFixed(2)].join(); if (i0 / P.n > 0.1 && i0 / P.n < 0.9) return false; W.lane(off, down ? 1 : -1, down ? 860 : 14); return true; });
    await say(`next ${k + 1}`);  if (!more || (await g.ev(() => game.round?.done))) break;
  }
  await g.ev(() => { for (let i = 0; i < 8; i++) W.step(); }); await g.p.waitForTimeout(6500); await shot('summary');
  console.log((await g.ev('W.log')).join('\n')); await shot('end'); console.log(g.logs.slice(0, 4).join('\n') || 'no errors'); await g.close(); process.exit(0);
})().catch((e) => { console.error('ERR', e.stack.slice(0, 600)); process.exit(1); });
