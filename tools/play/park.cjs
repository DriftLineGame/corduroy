// Designs, places, shapes and changes things with a simulated controller. node tools/play/park.cjs OUTDIR design|change|line (run all at once)
(async () => {
  const [out, part] = process.argv.slice(2), g = await require('./pad.cjs')({ size: process.env.SIZE || '900x506', preset: process.env.PRESET || 'medium' }), bad = [];
  const ok = (v, ...m) => { console.log(v ? 'ok  ' : 'FAIL', ...m); if (!v) bad.push(m.join(' ')); }, wait = (ms) => g.p.waitForTimeout(ms), act = () => g.ev('game.hill.act?.text ?? ""');
  const until = async (f, n = 70) => { for (let i = 0; i < n; i++) { if (await g.ev(f)) return true; await wait(100); } return false; }, on = (k) => g.ev((k) => game.menus.refocus(k), k), items = 'game.hill.resort.s.park.items', n = async (k) => { for (let i = 0; i < k; i++) await g.tap('right'); };
  require('fs').mkdirSync(out, { recursive: true });
  await g.toTitle(); await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); const R = game.hill.resort, s = game.world.snow; for (const k of R.trails.scores.list('green')) s.add(k, Math.max(0, 1.1 - s.depth[k]) * 4 * 420, 420); R.trails.groom('green', 0, 1, 1); }); await wait(300);
  await g.ev(() => game.pause('Build')); await wait(200); await on('Start a park'); const c = await g.ev('game.hill.resort.cash'); await g.tap('cross'); await wait(200); ok(await g.ev('!!game.hill.resort.s.park'), 'the park is started for', c - (await g.ev('game.hill.resort.cash')));
  if (part === 'design') {
    await on('Design something'); await g.tap('cross'); await wait(300); ok(await g.ev('!!document.querySelector(".designer canvas")'), 'the designer opens');
    await on('Start from'); await n(6); ok(/Tabletop|Rainbow/.test(await g.ev('document.querySelector(".designer h2").textContent')), 'steps through the ready-made ones:', await g.ev('document.querySelector(".designer h2").textContent'));
    await on('Kind'); await g.tap('left'); await g.tap('left'); await wait(100); const p0 = await g.ev('document.querySelector(".designer .facts").textContent'); await on('Kind'); for (let i = 0; i < 9 && !(await g.ev('/tabletop/.test(document.querySelector(".designer h2").textContent)')); i++) await g.tap('right');
    await on('Height'); await n(4); await on('Flat top'); await n(2); ok((await g.ev('document.querySelector(".designer .facts").textContent')) !== p0, 'the numbers follow:', await g.ev('document.querySelector(".designer .facts").textContent')); await g.shot(`${out}/design.jpg`);
    await on('Save this design'); await g.tap('cross'); await wait(150); ok((await g.ev('game.hill.resort.s.designs?.length')) === 1, 'the design is kept');
    await on('place'); await g.tap('cross'); ok(await until('!game.swap && !!game.hill.load && game.at === -2'), 'you stand on a run with it'); ok(await until('/^Put my tabletop/.test(game.hill.act?.text ?? "")'), 'the prompt:', await act()); await wait(500); await g.shot(`${out}/carry.jpg`);
    const y = await g.ev('game.focusOn.z'); await g.axes(0, -1, 0, 0); await wait(900); await g.axes(0, 0, 0, 0); ok((await g.ev('game.focusOn.z')) !== y, 'it can be carried along'); await until('!/Put/.test("") && !!game.hill.act');
    await g.tap('triangle'); await wait(400); ok((await g.ev(`${items}.length`)) === 1, 'it is put down'); await g.ev(() => { const o = game.hill.resort.s.park.items[0], a = Math.sin(o.yaw), b = Math.cos(o.yaw), m = game.machines[0]; game.at = 0; m.place(o.x - a * 6 + b * 9, o.z - b * 6 - a * 9, o.yaw); m.settle(); game.moved(); });
    ok(await until('/^Shape my tabletop/.test(game.hill.act?.text ?? "")'), 'beside it the snowcat can shape it:', await act()); await wait(400); ok(await g.ev('game.hill.built.ghost.mesh.visible'), 'and the outline shows its shape');
    for (let i = 0; i < 5 && /^Shape/.test(await act()); i++) { await g.tap('triangle'); await wait(450); } ok(!/^Shape/.test(await act()), 'a few presses finish it'); ok(await until('!game.hill.built.ghost.mesh.visible'), 'then the outline goes');
  } else if (part === 'change') {
    await g.ev(() => { const R = game.hill.resort, r = R.lineFor('first', 'green').items[2]; R.addFeature('small', r.x, r.z); game.menus.clear(); }); await wait(200);
    const u = await g.ev(`${items}[0].uid`); await g.ev(() => game.pause('Build')); await wait(200); await on(`c${u}`); await g.tap('cross'); await wait(200); await on('Kind'); for (let i = 0; i < 9 && !(await g.ev('/rail/.test(document.querySelector(".designer h2").textContent)')); i++) await g.tap('right'); await on('place'); await g.tap('cross'); await wait(400);
    ok(/rail|kink/.test(await g.ev(`${items}[0].kind`)) && (await g.ev('game.menus.open')), 'it can be changed into a rail'); await on(u); await g.tap('cross'); await wait(200); ok((await g.ev(`${items}.length`)) === 0, 'and taken down');
  } else {
    await on('Ready-made park'); await g.tap('cross'); await wait(200); await on('slope'); await g.tap('cross'); await wait(400); ok((await g.ev(`${items}.length`)) === 5, 'a whole line is marked out');
    await on('Park crew'); await g.tap('cross'); await wait(400); ok((await g.ev('game.hill.resort.rough().items.length')) === 0, 'the park crew shapes it'); await g.tap('circle'); await wait(300);
    // ski the whole line without steering, and see that nothing breaks
    await g.ev(() => { const o = game.hill.resort.s.park.items[0]; game.at = -3; const p = game.folk.all[1]; p.sim.place(o.x - Math.sin(o.yaw) * 16, o.z - Math.cos(o.yaw) * 16, o.yaw); p.settle(); game.moved(); }); await g.axes(0, -1, 0, 0); const seen = new Set(); for (let i = 0; i < 90; i++) { const q = await g.ev('[!!game.who?.sim.on, !!game.who?.sim.air]'); if (q[0]) seen.add('box'); if (q[1]) seen.add('air'); await wait(100); } await g.axes(0, 0, 0, 0);
    ok(seen.has('box') && seen.has('air'), 'skiing straight down it rides steel and flies:', [...seen].join()); await g.shot(`${out}/line.jpg`);
    const s = await g.ev(async () => { const s = game.snapshot(); await game.restore(JSON.parse(JSON.stringify(s.head)) && s); return game.hill.resort.s.park.items.length; }); ok(s === 5, 'it is all there after saving and loading');
  }
  if (g.logs.length) ok(false, 'console:', g.logs.slice(0, 3).join(' | ').slice(0, 500));
  console.log(bad.length ? `${bad.length} FAILED` : 'all good'); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('ERR', e.stack.slice(0, 900)); process.exit(1); });
