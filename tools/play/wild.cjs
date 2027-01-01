// OUT [kinds…]: every kind of rare weather seen from the base, with the forecast page and the choice to stay closed
(async () => {
  const [out, ...kinds] = process.argv.slice(2), g = await require('./pad.cjs')({ size: '1000x560', preset: 'high', query: 'webgl&test&lite' });
  let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'BAD ', n, x); };
  await g.toTitle();
  await g.ev(async () => {
    game.menus.clear(); await game.found('1', 'normal', {}, false, 7); const s = game.world.snow, R = game.hill.resort;
    for (const k of game.scores.list('green')) { if (s.depth[k] < 0.8) s.add(k, (0.9 - s.depth[k]) * 420 * 4, 420); s.till(k, 0.9, 0.95, 0.2); }
    game.skip(game.hoursTo(8)); game.menus.clear(); R.startSeason(); game.menus.clear(); game.at = -1;
    const M = await import('/src/resort/weather.ts'), plain = R.weather.days.map((d) => ({ ...d, wild: undefined, nth: undefined }));
    // the day in front of the player becomes the wanted kind, taken from a real winter that has it
    window.make = (kind, ahead) => { let D; for (let q = 1; !D; q++) { const w = M.rollWinter(q, 0, { climate: true, kind: true }), d = M.makeDays(q, 0, w); M.addWild(q, 0, w, d); const i = d.findIndex((x) => x.wild === kind && x.nth === 0); if (i >= 0) { let n = 1; while (d[i + n]?.wild === kind) n++; D = d.slice(i, i + n); } } const d0 = R.day + ahead; R.weather.days.splice(0, 1e9, ...plain.map((x) => ({ ...x }))); D.forEach((x, i) => { R.weather.days[d0 + i] = x; }); };
    window.cam = (x, h, z, yaw, p) => game.fly.set([x, s.height(x, z) + h, z, yaw, p]);
  });
  const all = ['rainstorm', 'heat', 'ice', 'gale', 'freeze', 'bigsnow'];
  for (const k of kinds.length ? all.filter((x) => kinds.includes(x)) : all) {
    await g.ev((k) => { game.menus.clear(); make(k, 0); const R = game.hill.resort; let H = 11; while (k === 'rainstorm' && !R.weather.at(R.day, H, R.now).thunder) H += 0.25; R.weather.at(R.day, H, R.now); game.clock.hour = H; game.world.setTime(H, R.day); game.world.setWeather(R.now, true); cam(-22, 2.2, 226, 0.35, 0.02); game.world.strikeIn = 1e9; for (let i = 0; i < 200; i++) { const A = game.world.air; game.world.flakes.update(0.05, A.snow, A.rain, A.wind * 14, 0.5); } }, k);
    await g.frames(14);
    if (k === 'rainstorm') { ok('lightning is allowed in a rain storm', await g.ev(() => game.world.storm === 1)); await g.shot(`${out}/rain.jpg`); const f = await g.ev(() => { const w = game.world, seen = []; w.strikeIn = 0; w.onThunder = () => seen.push('boom'); w.lightning(0.02); const bright = w.flash; for (let i = 0; i < 70; i++) w.lightning(0.02); return [bright, w.flash, seen.length]; }); ok('a flash lights the hill, fades, and thunder follows', f[0] > 0.2 && f[1] === 0 && f[2] === 1, f); await g.ev(() => { game.world.lightning = () => { game.world.flash = 0.6; }; }); await g.frames(2); }
    await g.shot(`${out}/${k}.jpg`);
  }
  if (!kinds.length || kinds.includes('pages')) {
    await g.ev(() => { make('rainstorm', 2); const R = game.hill.resort; game.clock.hour = 17; R.weather.at(R.day, 17, R.now); game.world.setWeather(R.now, true); game.pause('Weather'); }); await g.frames(4);
    ok('the forecast names it', /Rain storm/.test(await g.ev(() => document.body.innerText))); await g.shot(`${out}/forecast.jpg`);
    await g.ev(() => { game.menus.clear(); game.skip(game.hoursTo(17)); }); await g.frames(3); await g.ev(() => { game.menus.clear(); make('ice', 1); game.pause('Overview'); }); await g.frames(4); await g.shot(`${out}/choice.jpg`);
    const press = () => g.ev(() => { const b = [...document.querySelectorAll('button')].find((x) => /Stay closed tomorrow/.test(x.innerText)); b?.click(); return !!b; });
    ok('the overview offers to stay closed', await press()); await g.frames(2); ok('and it is remembered', await g.ev(() => game.hill.resort.s.shut === game.hill.resort.day + 1 && [...document.querySelectorAll('button')].some((x) => /Open tomorrow after all/.test(x.innerText))));
  }
  ok('no errors', !g.logs.length, g.logs.slice(0, 3).join().slice(0, 500)); await g.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', e.stack.slice(0, 600)); process.exit(1); });
