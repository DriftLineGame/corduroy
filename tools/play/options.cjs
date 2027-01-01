// Opens every settings section with the controller, changes things and checks that they do something. node options.cjs OUT
const play = require('./pad.cjs');
(async () => {
  const out = process.argv[2], g = await play({ query: 'webgl&test&lite' }), bad = [], f = () => g.ev(() => document.querySelector('.focus')?.dataset.f);
  const ok = (v, t) => { console.log(v ? 'ok   ' : 'FAIL ', t); if (!v) bad.push(t); };
  const go = async (key, dir = 'down') => { for (let i = 0; i < 30 && (await f()) !== key; i++) await g.tap(dir); if ((await f()) !== key) ok(false, 'could not reach ' + key); };
  const S = (k) => g.ev((x) => game.settings[x], k);
  await g.toTitle(); await g.ev(() => game.found('1', 'normal', {}, false, 7)); await g.frames(50);
  await g.tap('options'); await g.frames(3); for (let i = 0; i < 2; i++) await g.tap('l1'); await g.frames(3);
  const open = async (k) => { for (let i = 0; i < 30 && !/^s-/.test((await f()) ?? ''); i++) await g.tap('up'); await go('s-Play', 'left'); await go('s-' + k, 'right'); await g.tap('cross'); await g.frames(2); };
  for (const k of ['Play', 'Controls', 'Camera', 'Picture', 'Sound', 'Screen']) { await open(k); await g.p.screenshot({ path: `${out}/set-${k}.jpg`, quality: 82, type: 'jpeg' }); ok(await g.ev((x) => document.querySelector('.sections .on').textContent === x, k), `${k} opens`); }
  await open('Controls'); await go('Steering'); for (let i = 0; i < 20; i++) await g.tap('right'); await go('Swap the two sticks'); await g.tap('cross');
  await open('Camera'); await go('Distance behind'); for (let i = 0; i < 9; i++) await g.tap('right');
  await open('Picture'); await go('Most frames a second'); await g.tap('right'); await g.tap('right'); ok((await S('limit')) === 30, 'the limit is 30');
  await open('Screen'); await go('Solid panels behind text'); await g.tap('cross'); await go('Button hints'); await g.tap('right'); await go('Speed in'); await g.tap('right');
  await open('Play'); await go('Fuel'); await g.tap('cross'); ok(await g.ev(() => game.hill.resort.s.off.fuel === true), 'fuel can be turned off in a running game');
  await g.tap('circle'); await g.frames(10);
  ok(await g.ev(() => !game.menus.open && game.input.tune.swap && game.input.tune.quick === 1), 'back on the hill with the new controls');
  await g.ev(() => { const m = game.machines[0]; m.place(-10, -294, -1.6); m.settle(); });
  await g.axes(0, 0, 0.5, 0); await g.btn('r2', 1); await new Promise((r) => setTimeout(r, 2500));
  const st = await g.ev(() => ({ st: game.machines[0].controls.steer, v: game.machines[0].speed, fps: game.perf.fps, unit: document.querySelector('.gear .big').textContent, dist: game.mcam.dist, contrast: document.documentElement.classList.contains('contrast') }));
  console.log('     ', JSON.stringify(st)); ok(st.st > 0.4, 'the right stick steers'); ok(st.v > 1, 'it drives'); ok(st.fps < 32, 'about 30 frames a second'); ok(/mph/.test(st.unit), 'miles an hour'); ok(st.contrast, 'solid panels');
  await g.axes(0, 0, 0, 0); await g.shot(`${out}/contrast.jpg`);
  // hold this speed: open the wheel, pick it, let go of everything
  const v0 = await g.ev(() => game.machines[0].speed); await g.btn('circle', 1); await g.p.waitForFunction('game.wheel.open', null, { timeout: 5000 });
  const k = await g.ev(() => game.wheelItems().findIndex((i) => i.label === 'Hold this speed')), n = await g.ev(() => game.wheelItems().length), a = (k / n) * Math.PI * 2; await g.axes(0, 0, Math.sin(a), -Math.cos(a)); await g.frames(5); await g.shot(`${out}/wheel.jpg`); await g.btn('circle', 0); await g.frames(3); await g.axes(0, 0, 0, 0); await g.btn('r2', 0);
  await new Promise((r) => setTimeout(r, 4000)); const c = await g.ev(() => ({ v: game.machines[0].speed, want: game.cruise, t: document.querySelector('.tools').textContent })); console.log('     ', v0.toFixed(2), JSON.stringify(c)); ok(c.want > 0.8 && Math.abs(c.v - c.want) < 0.35, 'it holds the speed with no buttons'); ok(/Holding/.test(c.t), 'and says so');
  await g.btn('l2', 1); await g.frames(4); await g.btn('l2', 0); ok((await g.ev(() => game.cruise)) === 0, 'the brake ends it');
  for (const l of g.logs) console.log(l); ok(!g.logs.length, 'no errors'); console.log(bad.length, 'failures'); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
