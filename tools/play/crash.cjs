// The page dies while playing, then comes back: node tools/play/crash.cjs OUT
(async () => {
  const out = process.argv[2]; let bad = 0; const ok = (c, ...m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'BAD ', ...m); };
  const g = await require('./pad.cjs')({ size: '960x600' });
  await g.toTitle(); await g.tap('cross'); await g.p.waitForFunction('game.playing'); await g.frames(5);
  ok(await g.ev(() => game.save('auto', true)), 'autosaved');
  await g.ev(() => { game.clock.day = 14; game.box.wait = 0; }); await g.frames(5);
  // the same storage with no goodbye, which is what a killed tab leaves behind
  const kept = await g.ev(() => localStorage.getItem('corduroy.flight')); ok(kept && JSON.parse(kept).live, 'flight note', kept);
  await g.p.addInitScript((k) => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('corduroy.flight', k); } }, kept);
  await g.p.reload(); await g.toTitle().catch(() => {}); await g.p.waitForSelector('.dialog', { timeout: 20000 });
  console.log('     ', await g.ev(() => document.querySelector('.dialog').innerText.replace(/\n+/g, ' | '))); await g.shot(`${out}/crash.jpg`);
  await g.tap('cross'); await g.p.waitForFunction('game.playing', null, { timeout: 20000 }); ok(true, 'carried on from the autosave');
  // one bad frame is skipped, a stuck game saves and restarts
  await g.ev(() => { const f = game.play; let n = 3; game.play = function (d) { if (n-- > 0) throw new Error('test stumble'); return f.call(this, d); }; }); await g.frames(12); ok(await g.ev(() => game.playing && game.stumbles === 0), 'a bad frame does not stop the game');
  await g.ev(() => { window.old = 1; game.play = () => { throw new Error('stuck'); }; }); await g.p.waitForFunction('!window.old && window.game?.playing', null, { timeout: 60000 }); ok(true, 'a stuck game restarts where it was');
  ok(g.logs.filter((l) => !/stuck|stumble/.test(l)).length === 0, 'logs', g.logs.slice(0, 4).join(' ')); console.log('failures', bad); await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
