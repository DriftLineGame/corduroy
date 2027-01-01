// Photo mode through the controller: focus, time of day, logo, and a saved picture. node tools/play/photo.cjs OUT [preset]
const fs = require('fs');
(async () => { const out = process.argv[2], g = await require('./pad.cjs')({ size: '1180x820', preset: process.argv[3] || 'high', query: 'webgl&test&lite' }); let bad = 0; const ok = (n, v) => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', n); };
  await g.toTitle(); await g.ev(async () => { await game.found('1', 'normal', {}, false, 7); game.menus.clear(); game.skip(game.hoursTo(8.6)); game.menus.clear(); dev.put(game, 'green', 300, 0); dev.drive(game, 'green', 20, 0); game.go(-1); });
  await g.p.waitForFunction(() => game.at === -1 && !game.swap, null, { timeout: 60000 });
  const clock = await g.ev(() => game.clock.hour);
  await g.ev(() => { const p = game.machines[0].body.p; game.photo = true; game.hints(); game.fly.set([p.x + 7, p.y + 2.2, p.z + 6, Math.atan2(7, 6), -0.06]); });
  await g.frames(3); const shot = async (n) => { await g.lite(1); await g.frames(3); await g.lite(); await g.shot(`${out}/photo-${n}.jpg`); };
  const P = () => g.ev(() => JSON.stringify(game.fly.get())); console.log(await P()); await shot('sharp'); console.log(await P()); await g.btn('up', 1); await g.frames(2); await g.btn('up', 0); await g.frames(2);
  ok('focus moves with the d-pad', (await g.ev(() => game.lens.focus)) === 1);
  await g.ev(() => { game.lens.focus = 4; game.relight(); }); await g.frames(3); await shot('focus'); console.log(await P());
  await g.tap('left'); await g.tap('left'); ok('time of day moves', (await g.ev(() => game.lens.shift)) === -1); await g.frames(5); await shot('dawn');
  ok('the resort clock does not', Math.abs((await g.ev(() => game.clock.hour)) - clock) < 0.5);
  const wait = g.p.waitForEvent('download', { timeout: 40000 }); await g.lite(1); await g.tap('cross'); const d = await wait; await d.saveAs(`${out}/photo-saved.jpg`); ok('a picture is saved', fs.statSync(`${out}/photo-saved.jpg`).size > 40000);
  await g.tap('r1'); await g.p.waitForFunction(() => game.at >= 0 && !game.swap, null, { timeout: 40000 }); ok('leaving puts the light and lens back', await g.ev(() => !game.photo && game.pipe.lens === null && Math.abs(game.world.hour - game.clock.hour) < 0.3));
  console.log(g.logs.slice(0, 3).join() || 'no errors', bad, 'failures'); await g.close(); process.exit(bad ? 1 : 0); })().catch((e) => { console.log(e.message); process.exit(1); });
