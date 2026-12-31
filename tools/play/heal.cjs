// Breaks the snow shader on WebGPU on purpose. node tools/play/heal.cjs OUTDIR hide|once|always|lost
// hide: what the failure looks like. once: the game must build it again. always: it must restart, and after the second time use WebGL 2 (the first is skipped here to save time).
(async () => {
  const [out, mode] = process.argv.slice(2);
  const g = await require('./pad.cjs')({ size: '480x300', gpu: mode !== 'lost', query: mode === 'lost' ? 'webgl&test&lite' : 'test', init: (m) => {
    if (m === 'always' && !sessionStorage.getItem('corduroy.mends')) sessionStorage.setItem('corduroy.mends', '1');
    if (!window.GPUDevice || m === 'lost') return;
    const make = GPUDevice.prototype.createRenderPipeline;
    let n = 0;
    GPUDevice.prototype.createRenderPipeline = function (d) {
      if (/_snow_/.test(d.label) && (m !== 'once' || !n++)) {
        d = { ...d };
        if (m === 'hide') { d.fragment = { ...d.fragment, targets: d.fragment.targets.map((t) => ({ ...t, writeMask: 0 })) }; if (d.depthStencil) d.depthStencil = { ...d.depthStencil, depthWriteEnabled: false }; }
        else d.multisample = { count: 3 };
      }
      return make.call(this, d);
    };
  }, arg: mode });
  const said = [];
  g.p.on('console', (m) => { if (/again|restarting|did not help/.test(m.text())) said.push(m.text()); });
  if (mode === 'always') {
    await g.p.waitForFunction('window.game && !game.renderer.backend.isWebGPUBackend', null, { timeout: 80000 });
    console.log('always: switched to WebGL 2.', said.join('; '));
    return g.close();
  }
  if (mode === 'lost') {
    // the graphics chip resets in the middle of a job: the game must come back where it was
    await g.toTitle();
    const was = await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); const m = game.machines[0]; m.place(100, 250, 1); window.old = 1; game.renderer.onDeviceLost({ api: 'test', message: 'made up' }); return m.body.p.toArray(); });
    await g.p.waitForFunction('!window.old && window.game?.playing', null, { timeout: 60000 });
    const now = await g.ev(() => game.machines[0].body.p.toArray());
    const off = Math.hypot(...now.map((v, k) => v - was[k]));
    console.log(off < 0.2 ? 'lost: back in the same spot' : 'FAIL lost', off.toFixed(3), said.join('; '));
    return g.close();
  }
  await g.toTitle();
  await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); });
  console.log('in game', said.length, g.logs.slice(0, 2).join(' ').slice(0, 300));
  await g.shot(`${out}/heal-${mode}.jpg`);
  const broken = g.logs.filter((l) => /creation failed/.test(l)).length;
  console.log(mode, 'failures', broken, 'said', said, 'now', await g.ev(() => (game.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2')), 'other logs', g.logs.filter((l) => !/creation failed/.test(l)).slice(0, 3));
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
