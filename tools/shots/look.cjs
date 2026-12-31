// Screenshots of the look test. node tools/shots/look.cjs OUTDIR "hour:view,hour:view" [query] [WxH]
const { chromium } = require('playwright');
// The Vulkan flags matter: without them a headless WebGPU canvas loses its device on the first frame.
(async () => {
  const [out, list, query = '', size = '960x540'] = process.argv.slice(2);
  const [width, height] = size.split('x').map(Number);
  const gl = query.includes('webgl');
  const b = await chromium.launch({ args: gl ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width, height } });
  const seen = new Set();
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { const t = m.text().slice(0, 900); if (!seen.has(t) && seen.size < 6) { seen.add(t); console.log('[' + m.type() + ']', t); } } });
  p.on('pageerror', (e) => console.log('[page]', String(e.stack).slice(0, 600)));
  const t0 = Date.now();
  await p.goto(`http://localhost:${process.env.PORT || 5173}/looktest.html?${query}`);
  await p.waitForFunction('window.ready || window.failed', null, { timeout: 110000 });
  const f = await p.evaluate('window.failed');
  if (f) { console.log('FAILED', f); process.exit(1); }
  console.log('ready', Date.now() - t0, 'ms');
  for (const s of list.split(',')) {
    const [h, v] = s.split(':');
    const t = Date.now();
    const i = await p.evaluate(([h, v]) => window.shot(h, v), [Number(h), v]);
    if (process.env.STATS) console.log(JSON.stringify(await p.evaluate("window.stats()")));
    await p.screenshot({ path: `${out}/${v}_${h}.jpg`, type: 'jpeg', quality: 88 });
    console.log(s, JSON.stringify(i), Date.now() - t, 'ms');
  }
  await b.close();
})().catch((e) => { console.log('ERR', String(e).slice(0, 500)); process.exit(1); });
