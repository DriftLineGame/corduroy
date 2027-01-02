// Keyboard driving, changing the graphics preset in a running game, and autosave recovery. node tools/play/resume.cjs
let bad = 0;
const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', size: '640x360' }), k = g.p.keyboard;
  await g.toTitle(); await g.start();
  // draw once first, as loading does: the first picture builds every shader, which takes long without a graphics chip
  await g.lite(1); await g.frames(2); await g.lite(); await g.p.waitForTimeout(300);
  await k.down('w'); await g.p.waitForTimeout(2500); ok((await g.ev(() => game.machines[0].speed)) > 2, 'W drives'); await k.down('d'); await g.p.waitForTimeout(700); ok((await g.ev(() => game.machines[0].controls.steer)) > 0.5, 'D steers right'); await k.up('d'); await k.up('w');
  await k.press('f', { delay: 60 }); ok(await g.ev(() => game.machines[0].tiller.on), 'F starts the tiller');
  await g.p.waitForFunction(() => Math.abs(game.machines[0].speed) < 0.8, null, { timeout: 15000 });
  await k.press('x', { delay: 60 }); await g.p.waitForTimeout(700); ok((await g.ev('game.at')) === -2, 'X gets out of the snowcat'); await k.press('e', { delay: 60 }); await g.p.waitForTimeout(700); ok((await g.ev('game.at')) === 0, 'E on foot: back in the last machine'); await k.press('e', { delay: 60 }); await g.p.waitForTimeout(700); ok((await g.ev('game.at')) === 1, 'E swaps to the truck');
  await k.press('c', { delay: 60 }); ok((await g.ev(() => game.machines[1].view)) === 1, 'C changes view');
  const s = () => g.ev(() => ({ at: game.at, view: game.machines[1].view, p: game.machines[0].body.p.toArray().map((v) => Math.round(v * 20) / 20), marks: game.world.log.count, on: game.machines[0].tiller.on }));
  await k.press(' ', { delay: 60 }); await g.p.waitForTimeout(1500);
  const a = await s();
  // the preset change saves, reloads and comes straight back
  await Promise.all([g.p.waitForNavigation({ timeout: 30000 }), g.ev(() => { game.preset = 'medium'; game.settle(); })]).catch((e) => ok(false, 'preset reload', String(e).slice(0, 200)));
  await g.p.waitForFunction('window.game?.playing', null, { timeout: 60000 });
  const b = await s(); ok((await g.ev('game.settings.preset')) === 'medium', 'preset is medium'); ok(JSON.stringify(a) === JSON.stringify(b), 'game carried on', JSON.stringify(a), JSON.stringify(b));
  await g.lite(1); await g.frames(2); await g.lite(); // the picture in the save draws too
  // autosave cost, and coming back from it after a crash
  const ms = await g.ev(async () => { let worst = 0, last = performance.now(), run = true; const tick = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (run) setTimeout(tick, 0); }; tick(); const t = performance.now(); await game.save('auto', true); run = false; return [performance.now() - t, worst]; });
  console.log('autosave takes', ms[0].toFixed(0), 'ms; longest pause', ms[1].toFixed(0), 'ms');
  await g.p.reload(); await g.p.waitForSelector('.pressany', { timeout: 60000 }); await g.on(); await g.lite(); await g.tap('cross'); await g.p.waitForSelector('.title-screen .item');
  ok((await g.ev(() => document.querySelector('.menus .focus').textContent)).startsWith('Continue'), 'Continue after a crash'); await g.tap('cross'); await g.p.waitForFunction('game.playing', null, { timeout: 30000 }); ok((await s()).marks === a.marks, 'autosave restored');
  console.log('logs', g.logs.slice(0, 5).join('\n') || 'clean', '| failures', bad);
  await g.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 600)); process.exit(1); });
