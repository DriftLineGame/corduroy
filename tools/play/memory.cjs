// Graphics memory at iPad size: node tools/play/memory.cjs [low|medium|high]. Counts every texture and buffer the game makes on WebGPU.
(async () => {
  const preset = process.argv[2] || 'high';
  const g = await require('./pad.cjs')({ gpu: true, query: 'test&lite', preset, size: '1180x820', ctx: { deviceScaleFactor: 2 }, init: () => {
    const live = (window.gpuLive = new Map()); let id = 0;
    const px = { r8unorm: 1, rg8unorm: 2, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, 'bgra8unorm-srgb': 4, r16float: 2, rg16float: 4, rgba16float: 8, r32float: 4, rg32float: 8, rgba32float: 16, depth24plus: 4, 'depth24plus-stencil8': 4, depth32float: 4, depth16unorm: 2, 'rg11b10ufloat': 4, 'astc-4x4-unorm': 1, 'astc-4x4-unorm-srgb': 1, 'bc7-rgba-unorm': 1, 'bc7-rgba-unorm-srgb': 1, 'etc2-rgba8unorm': 1, 'etc2-rgba8unorm-srgb': 1 };
    const T = GPUDevice.prototype.createTexture, B = GPUDevice.prototype.createBuffer;
    GPUDevice.prototype.createTexture = function (d) {
      const t = T.call(this, d), s = d.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1, k = id++;
      const b = w * h * l * (px[d.format] ?? 4) * (d.sampleCount || 1) * ((d.mipLevelCount || 1) > 1 ? 1.333 : 1);
      live.set(k, [`${d.label || '?'} ${w}x${h}x${l} ${d.format} s${d.sampleCount || 1}`, b]); const x = t.destroy; t.destroy = function () { live.delete(k); x.call(t); }; return t; };
    GPUDevice.prototype.createBuffer = function (d) { const t = B.call(this, d), k = id++; live.set(k, ['buffer', d.size]); const x = t.destroy; t.destroy = function () { live.delete(k); x.call(t); }; return t; };
  } });
  const sum = () => g.ev(() => { const by = {}; let n = 0; for (const [k, b] of gpuLive.values()) { by[k] = by[k] || [0, 0]; by[k][0]++; by[k][1] += b; n += b; } return { mb: Math.round(n / 1e6), top: Object.entries(by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 26).map(([k, v]) => `${(v[1] / 1e6).toFixed(0).padStart(5)} MB  ${v[0]}x ${k}`), heap: Math.round(performance.memory.usedJSHeapSize / 1e6) }; });
  await g.toTitle(); await g.tap('cross'); await g.p.waitForFunction('game.playing'); await g.lite(1); await g.frames(2); await g.lite();
  const a = await sum(); console.log(preset, 'graphics', a.mb, 'MB, script heap', a.heap, 'MB'); console.log(a.top.join('\n')); console.log('logs', g.logs.slice(0, 5).join(' ') || 'clean');
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
