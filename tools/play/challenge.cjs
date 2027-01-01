// Plays a challenge from the title with the controller. node challenge.cjs OUT climb|rescue|slalom|drift|bay|strip|lot [look]
const play = require('./pad.cjs');
(async () => {
  const [out, id, look] = process.argv.slice(2), g = await play({ query: 'webgl&test&lite' }), bad = [];
  const ok = (v, t) => { console.log(v ? 'ok   ' : 'FAIL ', t); if (!v) bad.push(t); };
  await g.toTitle();
  const before = await g.ev(() => JSON.stringify(Object.keys(localStorage)));
  // walk down the menu to Challenges
  for (let i = 0; i < 6 && !(await g.ev(() => document.querySelector('.focus')?.textContent === 'Challenges')); i++) await g.tap('down');
  await g.tap('cross'); await g.frames(4);
  ok(await g.ev(() => document.querySelectorAll('.trialcard').length === 7), 'seven challenges are listed');
  if (look) await g.shot(`${out}/list.jpg`);
  for (let i = 0; i < 14 && (await g.ev(() => document.querySelector('.focus')?.dataset.f)) !== id; i++) await g.tap(i % 2 ? 'right' : 'down'), i % 4 === 3 && (await g.tap('left'));
  if ((await g.ev(() => document.querySelector('.focus')?.dataset.f)) !== id) await g.ev((x) => document.querySelector(`[data-f="${x}"]`).click(), id); else await g.tap('cross');
  await g.p.waitForFunction('game.playing && game.trial', null, { timeout: 60000 }); await g.frames(50);
  ok(await g.ev(() => game.trial.t === 0 && !game.trial.running), 'the clock waits');
  await g.shot(`${out}/${id}-start.jpg`);
  // the stick, from what a player can see
  await g.ev(() => {
    const A = (a) => Math.atan2(Math.sin(a), Math.cos(a)), C = (v) => Math.max(-1, Math.min(1, v));
    window.steerTo = (x, z) => { const m = game.at >= 0 ? game.machines[game.at] : null, p = game.focusOn, h = m ? m.body.heading : game.who.sim.heading; return A(Math.atan2(x - p.x, z - p.z) - h); };
    const B = (i, v) => Object.assign(pad.buttons[i], { pressed: v > 0.1, value: v });
    window.bot = setInterval(() => {
      const T = game.trial; if (!T || !game.playing || game.menus.open) { B(6, 0); B(7, 0); return; }
      const id = T.def.id, m = game.at >= 0 ? game.machines[game.at] : null, v = m ? m.speed : game.who.sim.speed;
      if (id === 'climb' || id === 'slalom') { const q = T.gates[T.next]; if (!q) return; const e = steerTo(q.x, q.z); pad.axes = [C(-e * 2), 0, 0, 0]; B(7, Math.abs(e) > 0.25 && v > 9 ? 0 : 1); }
      if (id === 'rescue' && (game.hill.load || game.hill.resort.s.event)) {
        const e = game.hill.resort.s.event, L = game.hill.load, P = window.PATH ??= null, p = game.focusOn;
        const P2 = game.paths, n = P2.n; let best = 0, d = 1e9; for (let i = 0; i < n; i++) { const q = (P2.x[i] - p.x) ** 2 + (P2.z[i] - p.z) ** 2; if (q < d) { d = q; best = i; } }
        const up = !L, far = e ? Math.hypot(e.x - p.x, e.z - p.z) : 0, k = Math.max(0, Math.min(n - 1, best + (up ? -9 : 9))), to = up && far < 26 ? e : !up && best > n - 14 ? { x: -40, z: 207 } : { x: P2.x[k], z: P2.z[k] };
        const a = steerTo(to.x, to.z); pad.axes = [C(-a * 2), 0, 0, 0];
        if (up && far < 7) { B(7, 0); B(6, v > 0.5 ? 1 : 0); B(3, Date.now() % 400 < 200 && v < 2 ? 1 : 0); } else { B(3, 0); const slow = (up && far < 30 && v > 6) || (Math.abs(a) > 0.3 && v > 8) || (!up && v > 13); B(7, slow ? 0 : 1); B(6, up && far < 20 && v > 7 ? 1 : 0); }
      }
      if (id === 'strip' || id === 'lot' || id === 'drift') { pad.axes = [0, 0, 0, 0]; B(7, 0.8); }
      if (id === 'bay') B(6, 0.5);
    }, 30);
  });
  await g.ev(async () => { const L = await import('/src/world/layout.ts'); game.paths = L.PATHS.green; });
  if (id === 'strip' || id === 'drift') await g.tap('cross');
  if (id !== 'bay') await g.tap('square');
  const full = ['climb', 'slalom', 'rescue'].includes(id), end = Date.now() + (full ? 125000 : 9000); let shot = 0;
  while (Date.now() < end && (await g.ev(() => !!game.trial && !game.menus.open))) { await new Promise((r) => setTimeout(r, 150)); if (process.env.LOG && Date.now() - (g.last ?? 0) > 5000) { g.last = Date.now(); console.log(await g.ev(() => [performance.now() | 0, game.trial?.t.toFixed(1), game.trial?.next, game.trial?.missed, game.machines[game.at]?.speed.toFixed(1), window.frames, pad.axes[0].toFixed(2), game.hill.load?.kind, game.focusOn.x.toFixed(0), game.focusOn.z.toFixed(0), JSON.stringify(game.machines[game.at]?.controls)].join(' '))); } if (!shot && (await g.ev(() => game.trial?.t > (game.trial?.def.id === 'rescue' ? 50 : 7)))) { shot = 1; await g.shot(`${out}/${id}-going.jpg`); } }
  console.log('     ', JSON.stringify(await g.ev(() => ({ t: game.trial?.t, part: game.trial?.part, next: game.trial?.next, missed: game.trial?.missed, done: game.trial?.done, v: game.machines[game.at]?.speed, load: game.hill.load?.kind }))));
  if (!full) { ok(await g.ev(() => game.trial.t > 2), 'the clock runs'); await g.ev(() => { clearInterval(bot); for (const b of pad.buttons) Object.assign(b, { pressed: false, value: 0 }); game.trial.part = 1; game.trial.done = true; }); await g.p.waitForFunction('game.menus.open', null, { timeout: 15000 }); }
  ok(await g.ev(() => !!document.querySelector('.result')), 'the result shows');
  await g.frames(5); await new Promise((r) => setTimeout(r, 800)); await g.shot(`${out}/${id}-end.jpg`);
  ok(await g.ev((x) => JSON.parse(localStorage.getItem('corduroy.medals'))[x] > 0, id), 'the best time is kept');
  await g.ev(() => clearInterval(window.bot));
  // leave: nothing was saved
  await g.tap('circle'); await g.p.waitForSelector('.trialcard', { timeout: 30000 });
  ok(await g.ev(() => !game.playing && !game.trial), 'back at the title');
  ok((await g.ev(async () => { const { store } = await import('/src/game/save.ts'); return (await store.list()).length; })) === 0, 'no hill was saved');
  void before; for (const l of g.logs) console.log(l); ok(!g.logs.length, 'no errors');
  console.log(bad.length, 'failures'); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
