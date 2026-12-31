// Every menu, with the controller only, in two halves. node tools/play/menus.cjs OUTDIR 1|2
const out = process.argv[2];
(async () => {
  const g = await require('./pad.cjs')({ size: '1024x640', settings: { debug: true } });
  const say = (...a) => console.log(...a);
  const focus = () => g.ev(() => document.querySelector('.menus .focus')?.textContent);
  const part = process.argv[3];
  if (part === '1') {
  await g.p.waitForTimeout(1200); await g.shot(`${out}/m0_splash.jpg`);
  await g.on();
  await g.p.waitForSelector('.pressany', { timeout: 60000 }); await g.p.waitForTimeout(600); await g.shot(`${out}/m1_press.jpg`); await g.lite();
  await g.tap('cross'); await g.p.waitForSelector('.title-screen .item'); await g.shot(`${out}/m2_title.jpg`); say('title focus:', await focus());
  await g.tap('down'); await g.tap('down'); say('down x2:', await focus());
  await g.tap('cross'); say('settings:', await focus()); await g.shot(`${out}/m3_settings.jpg`, 0);
  for (let i = 0; i < 5; i++) await g.tap('down');
  const before = await g.ev(() => game.settings.ambience); await g.tap('left'); say('slider', await focus(), before, '->', await g.ev(() => game.settings.ambience));
  await g.tap('circle'); say('back:', await focus());
  await g.tap('up'); await g.tap('up'); say('up:', await focus());
  await g.tap('cross'); await g.p.waitForFunction('game.playing'); await g.frames(4); await g.shot(`${out}/m4_play.jpg`);
  await g.tap('options'); await g.frames(3); await g.shot(`${out}/m5_tablet.jpg`, 0); say('tablet:', await focus());
  for (const n of ['todo', 'map', 'clock', 'settings', 'controls']) { await g.tap('r1'); await g.shot(`${out}/m6_${n}.jpg`, 0); }
  say('tab:', await g.ev(() => document.querySelector('.tabs .on').textContent));
  } else {
  await g.toTitle(); await g.tap('cross'); await g.p.waitForFunction('game.playing'); await g.tap('options'); await g.tap('r1'); say('todo focus:', await focus()); await g.tap('down'); await g.tap('cross'); say('picked:', await g.ev(() => game.jobs.picked)); await g.tap('r1'); await g.tap('r1'); await g.tap('down');
  await g.tap('down'); say('clock focus:', await focus()); const t = await g.ev(() => game.clock.day + ' ' + game.clock.hour); await g.tap('cross'); say('skip:', t, '->', await g.ev(() => game.clock.day + ' ' + game.clock.hour));
  await g.tap('circle'); say('open after back:', await g.ev(() => game.menus.open));
  await g.btn('circle'); await g.p.waitForTimeout(600); await g.axes(0.05, -0.9, 0, 0); await g.frames(3); await g.shot(`${out}/m7_wheel.jpg`, 0);
  const sp = await g.ev(() => game.clock.speed); await g.btn('circle', 0); await g.axes(0, 0, 0, 0); await g.frames(3); say('wheel clock', sp, '->', await g.ev(() => game.clock.speed), 'open', await g.ev(() => game.wheel.open));
  await g.tap('options'); for (let i = 0; i < 2; i++) await g.tap('down'); say(await focus()); await g.tap('cross'); await g.p.waitForSelector('.slot'); await g.frames(3); await g.tap('right'); say('slot', await focus()); await g.tap('cross'); await g.p.waitForFunction('document.querySelectorAll(".slot img").length > 0', null, { timeout: 20000 }); await g.p.waitForTimeout(300); await g.shot(`${out}/m8_slots.jpg`, 0);
  await g.tap('circle'); await g.tap('circle');
  await g.ev(() => { window.padOn = false; dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: window.pad })); }); await g.frames(3); await g.shot(`${out}/m9_lost.jpg`, 0); say('lost:', await g.ev(() => document.querySelector('.dialog h2')?.textContent));
  await g.on(); await g.frames(4); say('back on, menu open:', await g.ev(() => game.menus.open));
  }
  say('logs', g.logs.length ? g.logs.slice(0, 8).join('\n') : 'clean');
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 700)); process.exit(1); });
