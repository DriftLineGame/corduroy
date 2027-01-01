// Plays the running of the hill with a simulated controller. node tools/play/day.cjs open|crew|year|peak|park [OUTDIR]
(async () => {
  const [part = 'open', out] = process.argv.slice(2), t0 = Date.now();
  const g = await require('./pad.cjs')({ preset: 'low', size: '640x360', query: 'webgl&test&lite' });
  let bad = 0;
  const ok = (what, v, note = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', what, note, `${((Date.now() - t0) / 1000).toFixed(0)}s`); };
  const wait = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await g.ev(f)) return true; await g.frames(4); } return false; };
  const press = (t) => g.ev((s) => { const b = [...document.querySelectorAll('.menus [data-f]')].filter((e) => e.offsetParent).find((e) => e.textContent.includes(s)); b?.click(); return !!b; }, t);
  const prompt = () => g.ev(() => (document.querySelector('.prompt.on')?.textContent || ''));
  const put = (x, z, yaw = Math.PI) => g.ev(([a, b, c]) => { game.folk.all[0].sim.place(a, b, c); game.folk.all[0].settle(); }, [x, z, yaw]);
  await g.toTitle();
  await g.ev(() => { game.menus.clear(); return game.found('3', 'normal', {}, false, 7); });
  await g.frames(10);
  const snow = () => g.ev(() => { const s = game.world.snow; for (const m of ['lot', 'road']) for (const k of game.hill.resort[m]) { s.depth[k] = 0.05; s.density[k] = 400; s.touch(k); } for (const k of game.scores.list('green')) { if (s.depth[k] < 0.8) s.add(k, (0.9 - s.depth[k]) * 420 * 4, 420); s.till(k, 0.9, 0.95, 0.2); } });
  if (part === 'open') {
    // on foot to the snow gun, and set it with Triangle
    await g.ev(() => game.go(-2)); await wait(() => game.at === -2 && !game.swap);
    await g.ev(() => { const o = game.hill.resort.s.guns[0], f = game.folk.all[0].sim; f.place(o.x + 1.6, o.z + 1.2, 0); game.folk.all[0].settle(); }); await g.frames(25);
    ok('the gun offers itself', /Snow gun: off/.test(await prompt()), await prompt());
    await g.tap('triangle'); ok('its menu opens', await wait(() => game.menus.open));
    await g.tap('right'); await g.tap('right'); ok('set to automatic with the D-pad', await g.ev(() => game.hill.resort.s.guns[0].auto));
    await g.tap('circle'); ok('and closes', await wait(() => !game.menus.open));
    // carry it
    await g.tap('triangle'); await wait(() => game.menus.open); await press('Move it'); await g.frames(10); await put(-80, 170, 1); await g.frames(30);
    ok('it comes along', await g.ev(() => Math.hypot(game.hill.resort.s.guns[0].x + 80, game.hill.resort.s.guns[0].z - 170) < 4)); await g.tap('square'); ok('and is put down with Square', await g.ev(() => !game.hill.load));
    const m0 = await g.ev(() => game.hill.resort.s.guns[0].made); await g.ev(() => { game.hill.resort.s.off.cold = true; game.skip(8); }); ok('it made snow overnight', (await g.ev(() => game.hill.resort.s.guns[0].made)) > m0 + 100);
    await snow(); await g.ev(() => game.skip(game.hoursTo(8)));
    await g.ev(() => game.menus.clear()); await snow();
    await put(-13, 208.5); await g.frames(25); ok('the ticket window opens the hill', /Open the hill/.test(await prompt()), await prompt());
    await g.tap('triangle'); await wait(() => game.menus.open); ok('Runs page', await press('Open for the winter')); await g.frames(5); if (await g.ev(() => game.menus.open)) await press('Open anyway');
    ok('season started', await g.ev(() => game.hill.resort.s.phase === 'season'));
    await g.ev(() => { game.hill.resort.s.stars = 3; game.menus.clear(); game.skip(game.hoursTo(10.5), false); }); await g.frames(20);
    const n = await g.ev(() => [game.hill.resort.onHill, game.hill.life.people.length, game.hill.life.cars.length]); ok('guests are here, and seen', n[0] > 20 && n[1] > 20 && n[2] > 5, n.join(' '));
    ok('money came in', (await g.ev(() => game.hill.resort.cash)) > 60000 - 6000 && await g.ev(() => game.hill.resort.book.balanced));
    // ride up
    await put(-24, 169); await g.frames(25); ok('the lift offers a ride', /Ride the lift/.test(await prompt()), await prompt()); await g.tap('triangle');
    ok('sat down on a chair', await wait(() => game.hill.ride?.chair >= 0, 40000)); ok('and it climbs', await wait(() => game.folk.all[0].sim.p.y > game.world.terrain.height(-22, 160) + 2.2, 20000), await g.ev(() => game.folk.all[0].sim.p.y.toFixed(1)));
    if (out) await g.shot(`${out}/ride.jpg`);
    await g.btn('triangle', 1); await g.frames(40); await g.btn('triangle', 0); ok('holding Triangle skips to the top', await wait(() => !game.hill.ride && game.folk.all[0].sim.p.z < -255 && !game.swap));
    // break the lift and mend it
    await g.ev(() => { game.hill.resort.s.lift.fault = { id: 2, since: game.hill.resort.s.t }; }); await put(-24, 175); await g.frames(25); ok('a stopped lift asks for you', /why the lift stopped/.test(await prompt())); await g.tap('triangle'); await wait(() => game.menus.open);
    ok('the clue is there', await g.ev(() => /rope sits crooked/.test(document.querySelector('.dialog').textContent))); await press('Set the rope back'); ok('fixed', await g.ev(() => !game.hill.resort.s.lift.fault && !game.menus.open));
    await g.ev(() => game.skip(game.hoursTo(16), false)); await g.frames(5); ok('the day report opens', await g.ev(() => /report/.test(document.querySelector('.tabs')?.textContent || '')), await g.ev(() => document.querySelector('.page h2')?.textContent)); if (out) await g.shot(`${out}/report.jpg`);
  }
  if (part === 'crew') {
    await g.ev(() => { game.hill.resort.book.cash = game.hill.resort.book.opening = 400000; }); await snow();
    await g.ev(() => { const R = game.hill.resort; game.pause('Crew'); }); await g.ev(() => game.menus.clear());
    await g.ev(() => game.go(-2)); await wait(() => game.at === -2 && !game.swap);
    const pay0 = await g.ev(() => { const R = game.hill.resort; R.assign('groom', 'green', 'ines', 'cat'); return R.cash; });
    await g.frames(60); const a = await g.ev(() => [game.machines[0].body.p.x, game.machines[0].body.p.z]); await g.frames(120); const b = await g.ev(() => [game.machines[0].body.p.x, game.machines[0].body.p.z]);
    ok('Ines drives the snowcat up Lantern', Math.hypot(a[0] - 33, a[1] - 214) > 30 && Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.2, a.map((v) => v.toFixed(0)) + ' ' + b.map((v) => v.toFixed(0)));
    await g.tap('l1'); await g.frames(40); ok('nobody else can take it', await g.ev(() => game.at !== 0));
    await g.ev(() => game.skip(5, false)); await g.frames(10); ok('done, paid, and home again', await g.ev((p) => { const R = game.hill.resort, m = game.machines[0].body.p; return !R.s.jobs.length && R.cash < p && Math.abs(m.x - 33) < 30 && m.z > 195; }, pay0), await g.ev(() => String(game.hill.resort.trails.condition('green').groomed.toFixed(2))));
    // rent the mulcher and cut trees
    await g.ev(() => { const R = game.hill.resort; R.rent('rig', 'mulcher', 2); R.rent('rig', 'sled', 2); R.rent('gun', 'gun2', 2); }); ok('rentals turn up', await wait(() => game.machines.length === 5), await g.ev(() => game.machines.map((m) => m.id).join()));
    await g.ev(() => { const k = game.machines.findIndex((m) => m.kind === 'mulcher'), q = game.hill.trails.condition('blue').segs[18], q2 = game.hill.trails.condition('blue').segs[17]; game.machines[k].place(q.x, q.z, Math.atan2(q2.x - q.x, q2.z - q.z)); game.machines[k].settle(); game.go(k); }); await wait(() => game.at >= 0 && !game.swap);
    const n0 = await g.ev(() => game.hill.trails.brush('blue')), from = await g.ev(() => { const b = game.machines[game.at].body; return [b.p.x, b.p.z, Math.sin(b.heading), Math.cos(b.heading)]; }); await g.tap('cross'); await g.btn('r2', 1); await g.frames(500); await g.btn('r2', 0); const n1 = await g.ev(() => game.hill.trails.brush('blue')), left = await g.ev(([x, z, s, c]) => { const f = game.world.forest, p = game.machines[game.at].body.p, far = (p.x - x) * s + (p.z - z) * c; let n = 0; f.around(x + s * 8, z + c * 8, 14, (i) => { const a = (f.x[i] - x) * s + (f.z[i] - z) * c, b = (f.x[i] - x) * c - (f.z[i] - z) * s; if (f.run[i] && a > 4 && a < Math.min(far, 14) && Math.abs(b) < 1.2) n++; }); return [n, far]; }, from); ok('the mulcher clears every tree in its way', n1 < n0 && !left[0] && left[1] > 8, `${n0} to ${n1}, went ${left[1].toFixed(0)} m, ${left[0]} left behind`);
    if (out) await g.shot(`${out}/mulch.jpg`);
    // give it back
    await g.ev(() => { const m = game.machines[game.at]; m.place(24, 205, 0); m.settle(); game.hill.resort.s.rigs.find((r) => r.uid === m.id).rent.until = game.hill.resort.day; }); await g.frames(30); ok('due today, so it offers to go back', /Return this rental/.test(await prompt()), await prompt()); await g.tap('triangle'); ok('and it is gone', await wait(() => game.machines.length === 4) && await g.ev(() => game.at === -2));
    // snowmobile, rescue
    await g.ev(() => { game.hill.resort.s.event = { kind: 'rescue', run: 'green', x: -60, z: 150, until: game.hill.resort.s.t + 1, prize: 0, state: 'on' }; const k = game.machines.findIndex((m) => m.kind === 'sled'); game.machines[k].place(-60, 156, Math.PI); game.machines[k].settle(); game.go(k); }); await wait(() => game.at >= 0 && !game.swap); await g.frames(25);
    ok('the hurt skier can be loaded', /Load the hurt skier/.test(await prompt()), await prompt()); await g.tap('triangle'); await g.frames(5); if (out) await g.shot(`${out}/rescue.jpg`); await g.ev(() => { const m = game.machines[game.at]; m.place(-44, 200, 0); m.settle(); }); ok('and brought to the lodge', await wait(() => !game.hill.resort.s.event && !game.hill.load));
    // save, change, load
    const was = await g.ev(async () => { const R = game.hill.resort; game.go(-2); await new Promise((r) => setTimeout(r, 1500)); const w = [Math.round(R.cash), game.hill.trails.brush('blue'), R.s.rigs.length, R.s.guns.length, game.clock.time]; await game.save('3'); R.book.put(0, 'Fuel', -5000); return w; }); await g.ev(() => game.loadSlot('3')); await wait(() => game.playing && !game.swap); await g.frames(10);
    const now = await g.ev(() => { const R = game.hill.resort; return [Math.round(R.cash), game.hill.trails.brush('blue'), R.s.rigs.length, R.s.guns.length, game.clock.time]; }); ok('a save brings it all back', JSON.stringify(was) === JSON.stringify(now), `${was} / ${now}`);
  }
  if (part === 'year') {
    await snow(); await g.ev(() => { game.hill.resort.startSeason(); });
    for (let i = 0; i < 14; i++) { await g.ev(() => { game.menus.clear(); game.skip(24, false); }); } await g.ev(() => game.menus.clear());
    ok('two weeks pass and the books balance', await g.ev(() => game.hill.resort.book.balanced && game.hill.resort.day === 14), await g.ev(() => `day ${game.hill.resort.day}, $${Math.round(game.hill.resort.cash)}`));
    await g.ev(() => { game.hill.resort.endSeason('Done'); }); await g.frames(6); ok('the winter summary opens', await g.ev(() => /Winter 1 is over/.test(document.querySelector('.tabs')?.textContent || ''))); if (out) await g.shot(`${out}/season.jpg`);
    await press('On to the next winter'); await g.frames(10); ok('summer runs', await g.ev(() => !!game.summer)); if (out) { await g.ev(() => { game.summer.t = 5; }); await g.shot(`${out}/summer.jpg`); }
    await g.ev(() => { game.summer.t = 13.9; }); ok('then December 1 comes round', await wait(() => game.playing && !game.summer && game.clock.day === 0 && game.hill.resort.s.year === 1, 25000), await g.ev(() => game.clock.date));
    // the run planner with the stick
    await g.ev(() => { const R = game.hill.resort; R.book.cash = 9e4; game.pause('Build'); }); await press('Draw a run'); await g.frames(4);
    const go = async (x, z) => { for (let i = 0; i < 90; i++) { const c = await g.ev(() => { const s = game.menus.top; return s && [window.__cx ?? 0]; }); break; } };
    await g.axes(0.75, 0.66, 0, 0); await g.frames(110); await g.axes(0, 0, 0, 0); await g.tap('cross'); await g.axes(0, 1, 0, 0); await g.frames(70); await g.axes(0, 0, 0, 0); await g.tap('cross'); const line = await g.ev(() => document.querySelector('.advice').textContent); ok('points go on the map', !/Add points/.test(line), line); await g.tap('square'); await g.tap('circle'); ok('and Circle leaves', await g.ev(() => /Build/.test(document.querySelector('.tabs .on')?.textContent || '')));
    // a save from before the business existed
    const okOld = await g.ev(async () => { game.menus.clear(); game.resume(); const s = game.snapshot('3'); s.head.version = 5; s.head.day = 22; s.head.hour = 13; delete s.head.resort; delete s.blocks.gone; const m = (await import('/src/game/save.ts')).migrate(s); await game.restore(m); return [game.clock.day, game.clock.time, game.hill.resort.s.phase, game.machines.length]; }); ok('a v3 save opens with a fresh business', okOld[0] === 22 && okOld[2] === 'before' && okOld[3] === 3, okOld.join());
  }
  if (part === 'park') {
    await snow(); await g.ev(() => { game.hill.resort.book.put(0, 'Loan', 9e4); game.pause('Build'); }); ok('a park can be marked out', await press('Mark it out')); await g.frames(3); await g.ev(() => game.menus.clear());
    const at = (m) => g.ev(async (m) => { const p = (await import('/src/world/layout.ts')).PATHS.green; let i = 0; while (p.s[i] < m) i++; return [p.x[i], p.z[i], Math.atan2(p.x[i + 4] - p.x[i], p.z[i + 4] - p.z[i])]; }, m);
    const place = async (name, m, back) => {
      await g.ev(() => game.pause('Build')); await g.ev((n) => { const b = [...document.querySelectorAll('.kit')].find((e) => e.querySelector('b')?.textContent === n && /Place one/.test(e.textContent)); b?.querySelector('[data-f]').click(); }, name); await wait(() => game.at === -2 && !game.swap);
      const [x, z, a] = await at(m); await g.ev(([x, z, a, back]) => { const w = game.folk.all[0]; w.sim.place(x - Math.sin(a) * back, z - Math.cos(a) * back, a); w.settle(); }, [x, z, a, back]); await g.frames(30); const t = await prompt(); await g.tap('triangle'); await g.frames(8); return t;
    };
    const j = await place('Small jump', 120, 4.9); ok('carried a jump there', /Put the small jump/.test(j), j); const b = await place('Box', 160, 4.4); ok('and a box', /box/.test(b), b); const r = await place('Kinked rail', 205, 7.4); ok('and a rail', /rail/.test(r), r);
    ok('all three stand', await g.ev(() => game.hill.resort.s.park.items.length === 3), await g.ev(() => JSON.stringify(game.hill.resort.s.park.items.map((o) => o.kind))));
    const [x, z, a] = await at(116); await g.ev(() => game.go(0)); await wait(() => game.at === 0 && !game.swap); await g.ev(([x, z, a]) => { const m = game.machines[0]; m.place(x + Math.cos(a) * 7, z - Math.sin(a) * 7, a); m.settle(); }, [x, z, a]); await g.frames(25); const t = await prompt(); ok('the snowcat can shape it', /Shape the small jump/.test(t), t);
    for (let i = 0; i < 4; i++) { await g.tap('triangle'); await g.frames(14); } ok('in shape', await g.ev(() => game.hill.resort.fun > 0.5), await prompt());
    if (out) { await g.ev(([x, z, a]) => { game.at = -1; game.fly.set([x + Math.sin(a) * 22 + 9, game.world.snow.height(x, z) + 2.4, z + Math.cos(a) * 22, a + 0.45, -0.06]); }, [x, z, a]); await g.frames(12); await g.shot(`${out}/park-1.jpg`); }
    await g.ev(() => game.go(-3)); await wait(() => game.at === -3 && !game.swap); const [bx, bz, ba] = await at(138); await g.ev(([x, z, a]) => { const s = game.folk.all[1].sim; s.place(x, z, a); s.v.set(Math.sin(a) * 8, -1.6, Math.cos(a) * 8); }, [bx, bz, ba]); ok('riding the box', await wait(() => !!game.folk.all[1].sim.on, 20000)); if (out) await g.shot(`${out}/park-2.jpg`);
    await g.ev(async () => { await game.save('3'); }); await g.ev(() => game.loadSlot('3')); await wait(() => game.playing && !game.swap); ok('kept in the save', await g.ev(() => game.hill.resort.s.park.items.length === 3 && game.hill.resort.fun > 0.4));
  }
  if (part === 'peak') {
    await g.ev(() => { const R = game.hill.resort; R.book.put(0, 'Loan', 9e5); game.pause('Build'); }); ok('the second mountain is for sale', await press('Lease it')); await g.frames(4);
    await g.ev(() => { [...document.querySelectorAll('.dialog [data-f]')].find((b) => /Lease it/.test(b.textContent)).click(); }); ok('leased', await g.ev(() => !!game.hill.resort.s.peak)); ok('its lift is built', await wait(() => !!game.world.base2)); await g.ev(() => game.menus.clear());
    await snow(); await g.ev(() => { const R = game.hill.resort; for (const id of ['peak1', 'peak2']) for (const k of game.scores.list(id)) if (game.world.snow.depth[k] < 0.8) game.world.snow.add(k, 160, 420); R.until(24 * 6 + 8); R.s.runs = ['green', 'peak1', 'peak2']; R.s.stars = 3.4; R.s.extras.lot = 3; R.startSeason(); game.clock.day = 6; game.clock.hour = 8; game.skip(3, false); }); await g.frames(10);
    ok('its runs are open', await g.ev(() => game.hill.resort.open.some((o) => o.peak)), await g.ev(() => game.hill.resort.open.map((o) => o.name).join()));
    await g.ev(() => game.go(-3)); await wait(() => game.at === -3 && !game.swap); await g.ev(() => { game.folk.all[1].sim.place(-152, -331, 2.2); game.folk.all[1].settle(); }); await g.frames(25); ok('the summit lift offers a ride', /Gannet Peak/.test(await prompt()), await prompt()); await g.tap('triangle');
    ok('sat down', await wait(() => game.hill.ride?.chair >= 0, 40000)); await g.frames(60); if (out) await g.shot(`${out}/peak-ride.jpg`); await g.btn('triangle', 1); await g.frames(40); await g.btn('triangle', 0); ok('and at the top', await wait(() => !game.hill.ride && game.folk.all[1].sim.p.y > 380 && !game.swap)); await g.frames(10); if (out) await g.shot(`${out}/peak-top.jpg`);
    ok('people ride up there', await g.ev(() => game.hill.life.people.some((o) => /peak/.test(o.run) || o.up)));
    const b = await g.ev(() => { game.pause('Map'); return 1; }); if (out && b) { await g.ev(() => { document.querySelector('[data-f="Mountain"]').dispatchEvent(new CustomEvent('cycle', { detail: 1 })); }); await g.frames(5); await g.shot(`${out}/peak-map.jpg`); } await g.ev(() => game.menus.clear());
    const w = await g.ev(async () => { await game.save('3'); return game.hill.resort.s.own.length; }); await g.ev(() => game.loadSlot('3')); await wait(() => game.playing && !game.swap); ok('kept in the save', w === 2 && await g.ev(() => !!game.hill.resort.s.peak && game.world.base2.group.visible));
    await g.ev(() => game.found('2', 'normal', {}, false, 5)); await wait(() => !game.swap); ok('and gone in a new game', await g.ev(() => !game.world.base2.group.visible && !game.hill.resort.s.peak));
  }
  ok('no errors in the log', !g.logs.length, g.logs.slice(0, 5).join('\n'));
  await g.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 700)); process.exit(1); });
