// Plays the real game in headless Chromium through a simulated PS4 controller.
// Used by the scripts beside it. PORT, PRESET, SIZE and URL can be set in the environment.
const { chromium } = require('playwright');
const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
module.exports = async function play({ preset = process.env.PRESET || 'low', size = process.env.SIZE || '640x360', query = 'webgl&test', settings = {}, ctx, gpu = false, init, arg } = {}) {
  const [width, height] = size.split('x').map(Number);
  const args = gpu ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const b = await chromium.launch({ args: [...args, '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const c = await b.newContext({ viewport: { width, height }, acceptDownloads: true, ...(ctx || {}) });
  const p = await c.newPage();
  const logs = [];
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 500)}`); });
  p.on('pageerror', (e) => logs.push('[page] ' + String(e.stack).slice(0, 500)));
  await p.addInitScript(([s, on]) => {
    if (on && !localStorage.getItem('corduroy.settings')) localStorage.setItem('corduroy.settings', JSON.stringify(s));
    const pad = (window.pad = { id: 'DUALSHOCK 4 Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, touched: false, value: 0 })), timestamp: 0 });
    window.padOn = false;
    navigator.getGamepads = () => (window.padOn ? [pad, null, null, null] : [null, null, null, null]);
    window.frames = 0;
    const tick = () => { window.frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }, [{ preset, dynamicRes: false, intro: false, ...settings }, preset !== 'none']);
  if (init) await p.addInitScript(init, arg);
  await p.goto(`${process.env.URL || `http://localhost:${process.env.PORT || 5173}/`}?${query}`);
  const frames = (n) => p.evaluate((k) => new Promise((ok) => { const to = window.frames + k; const w = () => (window.frames >= to ? ok() : setTimeout(w, 5)); w(); }), n);
  const api = {
    p, b, c, logs, frames,
    on: () => p.evaluate(() => { window.padOn = true; }),
    btn: async (n, v = 1) => p.evaluate(([i, x]) => { Object.assign(window.pad.buttons[i], { pressed: x > 0.1, value: x }); }, [B[n], v]),
    axes: async (...a) => p.evaluate((x) => { window.pad.axes = x; }, a),
    async tap(n, hold = 2) { await api.btn(n, 1); await frames(hold); await api.btn(n, 0); await frames(2); },
    /** Software rendering is slow, so nothing is drawn except for screenshots. */
    lite: (v = -1) => p.evaluate((x) => { if (window.game) window.game.perf.pin = x; }, v),
    shot: async (f, v = 1) => { const live = await p.evaluate(() => !!window.game?.playing || !!window.game?.menus?.open); if (live && v) { await api.lite(v); await frames(3); } await p.screenshot({ path: f, type: 'jpeg', quality: 88 }); if (live) await api.lite(); },
    ev: (f, a) => p.evaluate(f, a),
    /** From the title into a game: through the new game screen too, if it opens. */
    async start() { await this.tap('cross'); for (let i = 0; i < 12; i++) { await this.frames(2); if (await p.evaluate(() => game.playing || !document.querySelector('.menus [data-f]') || !/Start the winter/.test(document.querySelector('.menus').textContent))) break; if (i === 0) await p.evaluate(() => [...document.querySelectorAll('.menus [data-f]')].find((b) => /Start the winter/.test(b.textContent))?.focus?.()); await p.evaluate(() => [...document.querySelectorAll('.menus [data-f]')].find((b) => /Start the winter/.test(b.textContent))?.click()); } await p.waitForFunction('game.playing', null, { timeout: 30000 }); },
    async toTitle() {
      await api.on();
      await p.waitForFunction('document.querySelector(".pressany") || document.querySelector(".failure")', null, { timeout: 100000 });
      await api.lite();
      await api.tap('cross');
      await p.waitForSelector('.title-screen .item', { timeout: 20000 });
    },
    close: () => b.close(),
  };
  return api;
};
