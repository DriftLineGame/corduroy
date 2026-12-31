// Loads a built copy and starts a game. URL=http://.../ node tools/play/smoke.cjs [webgpu] [first]
(async () => {
  const gpu = process.argv.includes('webgpu'), first = process.argv.includes('first');
  const g = await require('./pad.cjs')({ gpu, query: gpu ? 'test' : 'webgl&test', size: '480x270', preset: first ? 'none' : 'low', settings: { debug: true } });
  const bad = [];
  g.p.on('requestfailed', (r) => bad.push(r.url())); g.p.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  const hosts = new Set(); g.p.on('request', (r) => { if (/^http/.test(r.url())) hosts.add(new URL(r.url()).host); });
  const t = Date.now();
  await g.toTitle(); console.log('title after', Date.now() - t, 'ms; preset', await g.ev(() => game.settings.preset));
  await g.tap('cross'); await g.p.waitForFunction('game.playing'); await g.lite(1); await g.frames(3);
  console.log(await g.ev(() => document.querySelector('.debug').textContent), '| hosts', [...hosts].join(), '| failed', bad.join() || 'none', '| logs', g.logs.slice(0, 4).join(' ') || 'clean');
  await g.lite(); console.log('save', await g.ev(() => game.save('3', true)), '| workers', g.p.workers().map((w) => w.url().split('/').pop()).join() || 'none', '| logs', g.logs.slice(0, 4).join(' ') || 'clean');
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
