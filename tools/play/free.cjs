// Starts Free Play from the title with the controller, holds a sky, stops the clock, buys a machine, saves and loads. node free.cjs OUT
const play = require('./pad.cjs');
(async () => {
  const out = process.argv[2], g = await play({ query: 'webgl&test&lite' }), bad = [], f = () => g.ev(() => document.querySelector('.focus')?.dataset.f ?? document.querySelector('.focus')?.textContent);
  const ok = (v, t) => { console.log(v ? 'ok   ' : 'FAIL ', t); if (!v) bad.push(t); };
  const go = async (key, dir = 'down') => { for (let i = 0; i < 30 && (await f()) !== key; i++) await g.tap(dir); return (await f()) === key; };
  await g.toTitle(); await g.shot(`${out}/title.jpg`); await g.tap('cross'); await g.frames(4);
  ok(await go('Mode', 'up'), 'the mode can be reached'); await g.shot(`${out}/new-career.jpg`);
  await g.tap('right'); await g.frames(3); ok(await g.ev(() => /Free Play/.test(document.querySelector('[data-f="Mode"] b').textContent)), 'Free Play is chosen');
  await g.shot(`${out}/new-free.jpg`); ok(await go('Start playing'), 'start is there'); await g.tap('cross');
  await g.p.waitForFunction('game.playing', null, { timeout: 40000 }); await g.frames(40);
  ok(await g.ev(() => game.hill.resort.s.free && ['green', 'blue', 'black'].every((r) => !game.hill.trails.brush(r))), 'every run is clear');
  ok(await g.ev(() => /Free Play/.test(document.querySelector('.clock').textContent)), 'the screen says Free Play');
  await g.tap('options'); await g.frames(4); for (let i = 0; i < 4; i++) await g.tap('r1'); await g.frames(3);
  ok(await go('Weather', 'up'), 'the sky can be chosen'); for (let i = 0; i < 5; i++) await g.tap('right'); // as it comes, clear, cloudy, flurries, snow, blizzard
  await g.shot(`${out}/panel.jpg`); ok(await g.ev(() => game.hill.resort.s.sky === 'blizzard' && game.hill.resort.now.wind > 10), 'a blizzard starts');
  ok(await go('Stop the clock'), 'the clock switch'); await g.tap('cross'); await go('at12'); await go('at16.1', 'right'); await g.tap('cross'); await g.frames(4); 
  ok(await g.ev(() => Math.abs(game.clock.hour - 16.1) < 0.05), 'sunset is one press');
  await g.ev(() => game.hill.resort.buy('rig', 'cat3')); await g.tap('circle'); await g.frames(60); const t = await g.ev(() => game.clock.hour); await g.frames(120);
  ok(await g.ev((x) => game.clock.hour === x && game.machines.some((m) => m.model === 'cat3'), t), 'the clock stands still and the new snowcat is here');
  await g.shot(`${out}/storm.jpg`);
  ok(await g.ev(async () => { const a = await game.save('3', true); await game.loadSlot('3'); return a && game.playing && game.hill.resort.s.free && game.hill.resort.s.sky === 'blizzard' && game.hill.resort.s.still === true && game.hill.resort.weather.hold !== null; }), 'it saves and loads');
  ok(await g.ev(async () => { await game.found('1', 'normal', {}, false, 7); return !game.hill.resort.s.free && !game.hill.resort.weather.hold && game.hill.trails.brush('blue') > 100; }), 'a career after it is an ordinary one');
  for (const l of g.logs) console.log(l); ok(!g.logs.length, 'no errors'); console.log(bad.length, 'failures'); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
