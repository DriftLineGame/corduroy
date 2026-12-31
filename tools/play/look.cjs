// Poses the running game and takes screenshots. node tools/play/look.cjs OUTDIR "name:js;name:js" [preset] [WxH] [webgpu]
// Each js runs in the page with `game` and `on(s, off)` (a point on the green run) in scope, then the frame settles.
(async () => {
  const [out, list, preset = 'high', size = '960x540', gpu] = process.argv.slice(2);
  const g = await require('./pad.cjs')({ preset, size, gpu: gpu === 'webgpu', query: gpu === 'webgpu' ? 'test&lite' : 'webgl&test&lite' });
  await g.toTitle();
  for (const part of list.split(';;')) {
    const k = part.indexOf(':'), name = part.slice(0, k).trim(), js = part.slice(k + 1);
    if (name !== 'title') await g.ev(async (s) => { if (!game.playing) { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); } return new Function('game', s)(game); }, js);
    await g.lite(1); await g.frames(3);
    const i = await g.ev(() => { const r = game.renderer.info.render; return [r.drawCalls, r.triangles]; });
    await g.lite(); // stop drawing so the capture is quick
    await g.p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 88 });
    console.log(name, i.join(' draws, '), 'tris');
  }
  console.log('logs', g.logs.slice(0, 6).join('\n') || 'clean');
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 600)); process.exit(1); });
