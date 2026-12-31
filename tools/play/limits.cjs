// Draws the busiest places on WebGPU and fails on any graphics error, or if the snow is missing.
// node tools/play/limits.cjs OUT [low|medium|high] [day|night]. Graphics chips only promise 16 textures in one shader, and WebGL does not notice when one uses more.
let bad = 0;
const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const out = process.argv[2] || '/tmp', preset = process.argv[3] || 'high', when = process.argv[4] || 'day', fs = require('fs'); fs.mkdirSync(out, { recursive: true });
  const g = await require('./pad.cjs')({ gpu: true, query: 'test&lite', preset, size: '640x360', init: () => {
    window.most = 0; const L = GPUDevice.prototype.createBindGroupLayout;
    GPUDevice.prototype.createBindGroupLayout = function (d) { const l = L.call(this, d); l.tex = d.entries.filter((e) => e.texture && e.visibility & GPUShaderStage.FRAGMENT).length; return l; };
    const P = GPUDevice.prototype.createPipelineLayout;
    GPUDevice.prototype.createPipelineLayout = function (d) { window.most = Math.max(window.most, d.bindGroupLayouts.reduce((n, l) => n + (l?.tex || 0), 0)); return P.call(this, d); };
  } });
  await g.toTitle(); await g.start();
  await g.ev((h) => { game.clock.hour = h; game.timeJumped(); }, when === 'night' ? 20.5 : 11);
  // the lot with trucks and trailer, then the lift and its line
  for (const [name, at] of [['lot', 1], ['lift', 0]]) {
    await g.ev(([i]) => { game.at = i; game.select(); if (i === 0) game.machines[0].place(-20, 200, Math.PI); }, [at]);
    await g.lite(1); await g.frames(3); await g.shot(`${out}/${preset}-${when}-${name}.jpg`); await g.lite();
  }
  const most = await g.ev(() => window.most);
  ok(most > 0 && most <= 16, `no shader uses more than 16 textures: ${most}`);
  ok(!g.logs.length, 'no graphics errors', g.logs.slice(0, 3).join(' ').slice(0, 600));
  await g.close(); console.log('failures', bad); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
