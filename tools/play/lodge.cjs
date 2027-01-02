// The food court with a simulated controller. node tools/play/lodge.cjs OUTDIR inside|pallet (run both at once)
(async () => {
  const [out, part] = process.argv.slice(2), g = await require('./pad.cjs')({ size: process.env.SIZE || '900x506', preset: process.env.PRESET || 'medium' }), bad = [];
  const ok = (v, ...m) => { console.log(v ? 'ok  ' : 'FAIL', ...m); if (!v) bad.push(m.join(' ')); };
  const wait = (ms) => g.p.waitForTimeout(ms), act = () => g.ev('game.hill.act?.text ?? ""'), me = () => g.ev(() => { const p = game.focusOn; return [p.x, p.y, p.z]; }), until = async (f, n = 60) => { for (let i = 0; i < n; i++) { if (await g.ev(f)) return true; await wait(100); } return false; };
  require('fs').mkdirSync(out, { recursive: true });
  await g.toTitle(); await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); }); await wait(300);
  if (part === 'inside') {
    await g.ev(() => { game.at = -2; game.before = -2; const p = game.folk.all[0]; p.sim.place(-38, 207, 0); p.settle(); game.moved(); game.rcam.turn = 0; }); await wait(300);
    await g.axes(0, -0.9, 0, 0); ok(await until('/Go into/.test(game.hill.act?.text ?? "")'), 'walking up the steps brings the prompt:', await act()); await g.axes(0, 0, 0, 0);
    await g.tap('triangle'); ok(await until('game.hill.hall.on && !game.swap'), 'in through the door'); await wait(400);
    const a = await me(); ok(Math.abs(a[1] - 0.95) < 0.01, 'stands on the boards'); await g.shot(`${out}/lodge-in.jpg`);
    await g.axes(0, -1, 0, 0); ok(await until('/Food court/.test(game.hill.act?.text ?? "")'), 'walking ahead reaches the counter:', await act()); await wait(1600); await g.axes(0, 0, 0, 0);
    const b = await me(); ok(b[2] < 223 + 2.1 - 0.25, 'the counter stops you, at', b[2].toFixed(2)); await g.shot(`${out}/lodge-counter.jpg`);
    await g.tap('l3'); await wait(400); ok((await g.ev('game.driving')) === 'foot', 'no skis indoors');
    await g.tap('triangle'); await wait(400); ok(await g.ev('!!game.menus.open && /Food court/.test(document.querySelector(".page").textContent)'), 'the counter opens the Lodge page');
    await g.tap('cross'); await wait(200); ok(await g.ev('!!game.hill.resort.food.k.chef'), 'Cross hires the first chef'); await g.shot(`${out}/lodge-page.jpg`);
    await g.ev(() => game.menus.refocus('order')); await g.tap('cross'); await wait(200); ok((await g.ev('game.hill.resort.food.k.coming.length')) === 1, 'and orders the list');
    await g.tap('circle'); await wait(500); ok(await g.ev('!game.menus.open && game.hill.hall.on'), 'back in the room');
    const s = await g.ev(() => { const s = game.snapshot(); return s.head.people ? JSON.stringify(s.head.people.people?.[0] ?? s.head.people[0]) : JSON.stringify(s.head).match(/"id":"foot","p":\[[^\]]*\]/)?.[0]; }); ok(/-38,210\.2/.test(s), 'a save made here starts on the porch:', s);
    await g.tap('r1'); ok(await until('!game.swap && game.at >= 0 && !game.hill.hall.on'), 'R1 goes straight to a machine'); await wait(300); ok(await g.ev('game.pipe.pass.scene === game.world.scene && game.ob.hall === null'), 'and the mountain is back');
    await g.ev(() => { game.at = -2; const p = game.folk.all[0]; p.sim.place(-38, 210, 0); p.settle(); game.moved(); }); await until('/Go into/.test(game.hill.act?.text ?? "")'); await g.tap('triangle'); await until('game.hill.hall.on && !game.swap'); await until('/outside/.test(game.hill.act?.text ?? "")');
    await g.tap('triangle'); ok(await until('!game.hill.hall.on && !game.swap'), 'out through the door'); const c = await me(); ok(Math.hypot(c[0] + 38, c[2] - 210.2) < 0.8, 'onto the porch'); await g.shot(`${out}/lodge-out.jpg`);
    // loading a game while inside
    await g.ev(() => game.goIn()); await until('game.hill.hall.on && !game.swap'); await g.ev(async () => { const s = game.snapshot(); await game.restore(s); }); await wait(400); ok(await g.ev('!game.hill.hall.on && game.pipe.pass.scene === game.world.scene'), 'loading from inside starts outside');
  } else {
    await g.ev(() => { const F = game.hill.resort.food; F.hire('sandhu'); F.order(); game.skip(27); game.menus.clear(); game.at = game.machines.findIndex((m) => m.kind === 'forklift'); const m = game.me, p = F.k.pallets[0]; m.place(p.x - 5.5, p.z + 0.05, Math.PI / 2 - 0.02); m.settle(); game.moved(); }); await wait(400);
    ok((await g.ev('game.hill.resort.food.k.pallets.length')) === 1, 'the pallet came this morning');
    await g.btn('r2', 0.5); ok(await until('game.me.body.p.x > game.hill.resort.food.k.pallets[0].x - 2.0', 120), 'the forks go under it'); await wait(900); await g.btn('r2', 0); await wait(300);
    await g.tap('cross'); ok(await until('!!game.hill.pallets.held'), 'Cross lifts it'); await wait(600); await g.shot(`${out}/pallet-up.jpg`);
    const x0 = (await me())[0]; await g.btn('l2', 0.8); await wait(1500); await g.btn('l2', 0); ok((await me())[0] < x0 - 0.5, 'it backs away with it');
    // round behind the lodge; the drive itself is the same as anywhere
    await g.ev(() => { game.me.place(-37, 232.4, -Math.PI / 2); game.me.settle(); }); await wait(300); await g.btn('r2', 0.6); ok(await until('game.me.body.p.x < -42.2', 120), 'drives up to the delivery door'); await g.btn('r2', 0); await g.btn('l2', 0.5); await wait(350); await g.btn('l2', 0); await wait(300); await g.shot(`${out}/pallet-door.jpg`);
    await g.tap('cross'); ok(await until('game.hill.resort.food.k.brought === 1'), 'Cross sets it down, and the kitchen takes it in'); ok(await g.ev('game.hill.resort.food.open && game.me.cargo === 0'), 'the food court is open');
    ok(await g.ev('game.tick(), game.jobs.finished.has("chef") && game.jobs.finished.has("food")'), 'both jobs are ticked off');
  }
  if (g.logs.length) ok(false, 'console:', g.logs.slice(0, 3).join(' | ').slice(0, 500));
  console.log(bad.length ? `${bad.length} FAILED` : 'all good'); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('ERR', e.stack.slice(0, 900)); process.exit(1); });
