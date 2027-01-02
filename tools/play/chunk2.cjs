// Chunk 2, through the controller, with drawing off so physics runs in real time.
// node tools/play/chunk2.cjs drive|groom|sound
const part = process.argv[2];
let bad = 0;
const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', size: '640x360' });
  const wait = (ms) => g.p.waitForTimeout(ms), m = (k, i = 0) => g.ev(([k, i]) => { const x = game.machines[i]; return k === 'p' ? x.body.p.toArray() : k === 'kmh' ? x.speed * 3.6 : k === 'on' ? x.tiller.on : k === 'goal' ? x.blade.goal : k === 'yaw' ? x.blade.yaw : k === 'h' ? x.body.heading : x[k]; }, [k, i]);
  await g.toTitle(); await g.start(); await wait(300);
  if (part === 'drive') {
    ok((await g.ev('game.at')) === 0 && (await m('hand')), 'starts in the snowcat with the brake on');
    await g.btn('r2'); await wait(4500); const v = await m('kmh'); ok(v > 15 && v < 22, 'R2 drives, km/h', v.toFixed(1));
    const h0 = await m('h'); await g.axes(0.9, 0, 0, 0); await wait(900); const h1 = await m('h'); ok(Math.sin(h1 - h0) < -0.1, 'stick right turns right', (h1 - h0).toFixed(2)); await g.axes(0, 0, 0, 0);
    await g.btn('r2', 0); await g.btn('l2'); await wait(4000); ok((await m('kmh')) < -3, 'L2 stops, then reverses', (await m('kmh')).toFixed(1)); await g.btn('l2', 0);
    await g.tap('circle'); ok(await m('hand'), 'Circle tap sets the handbrake'); await wait(1500); { const at = () => g.ev('game.machines[0].body.p.toArray()'), a = await at(); await wait(1500); const b = await at(), d = Math.hypot(b[0] - a[0], b[2] - a[2]); ok(d < 0.02 && Math.abs(await m('kmh')) < 0.2, 'and it holds: cm moved', (d * 100).toFixed(1), 'km/h', (await m('kmh')).toFixed(3)); }
    await g.tap('cross'); ok(await m('on'), 'Cross starts the tiller'); await g.tap('cross'); ok(!(await m('on')), 'and stops it');
    const b0 = await m('goal'); await g.tap('square'); const b1 = await m('goal'); ok(b1 < b0, 'Square lowers the blade', b0, b1);
    await g.btn('up'); await wait(400); await g.btn('up', 0); ok((await m('goal')) > b1 + 0.08, 'D-pad raises it', (await m('goal')).toFixed(2));
    await g.btn('left'); await wait(400); await g.btn('left', 0); ok(Math.abs(await m('yaw')) > 0.1, 'D-pad angles it', (await m('yaw')).toFixed(2));
    const names = []; for (let i = 0; i < 5; i++) { names.push(await g.ev('game.views[0].views[game.machines[0].view].name')); await g.tap('r3'); } ok(names.join() === 'Chase,Cab,Blade,Tiller,Orbit', 'R3 cycles', names.join());
    await g.tap('r3'); await g.ev(() => { const c = game.machines[0]; c.place(46, 205, Math.PI); }); await wait(1200); const p0 = await m('p'); /* clear of the truck's way */ await g.ev(() => game.go(1)); await wait(500); ok((await g.ev('game.at')) === 1, 'over to the truck'); ok(await m('hand', 0), 'the snowcat parks itself');
    await g.btn('r2'); await wait(3000); ok((await m('kmh', 1)) > 12, 'truck km/h', (await m('kmh', 1)).toFixed(1)); await g.btn('r2', 0); await g.btn('l2'); await wait(1800); await g.btn('l2', 0);
    await g.tap('cross'); await wait(900); ok((await m('goal', 1)) < 0, 'Cross drops the plow');
    const p1 = await m('p'); ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 0.05, 'the snowcat stayed put', Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(3), 'truck was', Math.hypot(...(await m('p', 1)).map((v, i) => (i === 1 ? 0 : v - p1[i]))).toFixed(1), 'm away');
    await g.ev(() => game.go(0)); await wait(500); ok((await g.ev('game.at')) === 0 && (await m('view')) === 1, 'going back, and its cab view was remembered');
    // hold Circle, point at an item by its name, let go
    const wheel = async (name) => { await g.btn('circle'); await wait(450); const t = await g.ev((s) => game.wheel.items.find((i) => i.it.label.startsWith(s)).a, name); await g.axes(Math.sin(t) * 0.95, -Math.cos(t) * 0.95, 0, 0); await g.frames(4); const f = await g.ev(() => document.querySelector('.wheel .focus')?.firstChild.textContent); await g.btn('circle', 0); await g.axes(0, 0, 0, 0); await g.frames(3); return f; };
    const l0 = await m('lights'); const f1 = await wheel('Lights'); ok(f1 === 'Lights' && (await m('lights')) !== l0, 'wheel:', f1);
    const f2 = await wheel('Wipers'); ok(f2 === 'Wipers' && (await g.ev('game.views[0].wipers')), 'wheel:', f2);
    // stuck in a wall on its side: one choice on the wheel puts it right
    await g.ev(() => { const b = game.machines[0].body; b.p.set(21, b.p.y - 1, 236); b.q.set(0, 0, 0.9, 0.44).normalize(); }); const f3 = await wheel('Get unstuck'); await wait(1500);
    const free = await g.ev(() => { const M = game.machines[0], b = M.body, w = game.ob.boxes(b.p.x, b.p.z, []); b.axes(); return [b.up.y > 0.9 && b.v.length() < 0.2, !w.some((o) => Math.abs(o.x - b.p.x) < o.w / 2 && Math.abs(o.z - b.p.z) < o.d / 2), b.p.x.toFixed(0), b.p.z.toFixed(0)]; }); ok(free[0] && free[1], 'wheel:', f3, 'from inside the garage to', free[2], free[3]);
    const f4 = await wheel('Fly camera'); await wait(500); ok(f4 === 'Fly camera' && (await g.ev('game.at')) === -1, 'wheel:', f4); await g.tap('r1'); await wait(500); ok((await g.ev('game.at')) === 0, 'R1 returns to a machine');
    // drive hard at the garage: it must be solid, and nothing may end up on its roof for good
    await g.ev(() => { game.machines[1].place(20, 218, 0); }); await g.tap('r1'); await wait(500); await g.btn('r2'); await wait(3500); const w = await m('p', 1); ok(w[2] < 229.5, 'the garage is solid, z', w[2].toFixed(1)); await g.btn('r2', 0);
  }
  if (part === 'groom') {
    const t = await g.ev(() => { Object.defineProperty(game, 'temp', { get: () => -6, set: () => {} }); const c = game.machines[0], t0 = performance.now(); c.tiller.on = true; c.blade.goal = c.blade.set = 0.13; const out = []; for (const off of [-8, 0, 8]) { dev.put(game, 'green', 4, off); dev.drive(game, 'green', 200, off); } return performance.now() - t0; });
    const s = () => g.ev(() => { const s = game.scores.score('green'), c = game.machines[0], w = game.world; let sum = 0; for (let i = 0; i < w.snow.depth.length; i += 7) sum += w.snow.surface[i]; return { percent: +s.percent.toFixed(3), grade: s.grade, p: c.body.p.toArray().map((v) => +v.toFixed(2)), marks: w.log.count, sum: Math.round(sum * 10) / 10, clock: +game.clock.hour.toFixed(2), on: c.tiller.on, at: game.at }; });
    console.log('groomed the whole green run in', (t / 1000).toFixed(1), 's of computer time');
    const hud = await g.ev(() => document.querySelector('.score').textContent); await wait(700);
    const a = await s(); console.log(JSON.stringify(a), '| HUD:', hud); ok(a.percent > 90 && 'SA'.includes(a.grade), 'grade', a.grade, a.percent);
    await g.tap('options'); await g.frames(3); a.marks = (await s()).marks; await g.ev(() => [...document.querySelectorAll('.menus [data-f]')].find((b) => /title/i.test(b.textContent)).click()); await g.p.waitForSelector('.title-screen .item', { timeout: 20000 });
    ok((await g.ev(() => document.querySelector('.menus .focus').textContent)).startsWith('Continue'), 'title offers Continue');
    ok((await g.ev(() => game.scores.score('green').percent)) < 40, 'title scene is its own');
    await g.tap('cross'); await g.p.waitForFunction('game.playing', null, { timeout: 20000 }); const b = await s(); console.log(JSON.stringify(b));
    ok(b.percent === a.percent && b.grade === a.grade, 'same grade after loading'); ok(Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) < 0.1, 'same place'); ok(b.marks === a.marks, 'same tool marks'); ok(Math.abs(b.sum - a.sum) < Math.abs(a.sum) * 1e-5, 'same snow'); ok(b.on, 'tiller still on');
    // the whole page again, from storage
    const size = await g.ev(async () => { const { store } = await new Promise((ok) => { const r = indexedDB.open('corduroy', 1); r.onsuccess = () => ok({ store: r.result }); }); return new Promise((ok) => { const q = store.transaction('saves').objectStore('saves').getAll(); q.onsuccess = () => ok(q.result.map((x) => `${x.id}: ${(x.data.length / 1e6).toFixed(2)} MB, thumb ${(x.thumb.length / 1000).toFixed(0)} KB`)); }); }); console.log(size.join('; '));
    const [dl] = await Promise.all([g.p.waitForEvent('download'), g.ev(() => game.exportFile('1'))]); const f = await dl.path(); ok(require('fs').statSync(f).size > 1e5, 'export', dl.suggestedFilename());
    const id = await g.ev(async (b) => game.importFile(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))), require('fs').readFileSync(f).toString('base64')); ok(id === '2', 'import into slot', id);
    await g.p.reload(); await g.toTitle(); await g.tap('cross'); await g.p.waitForFunction('game.playing', null, { timeout: 20000 }); ok((await s()).percent === a.percent, 'still there after closing the page');
  }
  if (part === 'sound') {
    const r = await g.ev(async () => {
      const cat = { kind: 'cat' }, truck = { kind: 'truck' }, run = { rpm: 0.75, strain: 0.85, speed: 4 }, fast = { rpm: 0.92, strain: 0.2, speed: 5.5 };
      const cases = {
        catIdle: { ...cat, rpm: 0.2, strain: 0.05 }, catLoad: { ...cat, ...run }, catHigh: { ...cat, ...fast }, catPush: { ...cat, ...run, blade: 1 }, catGroom: { ...cat, ...run, tiller: 1, blade: 0.5 }, catCab: { ...cat, ...run, tiller: 1, blade: 0.5, inside: 1 }, catHydraulic: { ...cat, rpm: 0.2, strain: 0.05, hydraulic: 1 },
        truckIdle: { ...truck, rpm: 0.2, strain: 0.05 }, truckLoad: { ...truck, rpm: 0.6, strain: 0.9, speed: 5 }, truckHigh: { ...truck, rpm: 0.92, strain: 0.2, speed: 13 }, truckPush: { ...truck, rpm: 0.6, strain: 0.9, speed: 5, blade: 1 }, truckHydraulic: { ...truck, rpm: 0.2, strain: 0.05, hydraulic: 1 },
        windOnly: null, chime: 'chime' };
      const out = {}, edges = Array.from({ length: 19 }, (_, i) => 40 * 2 ** (i * 0.42));
      for (const k in cases) {
        const secs = /Idle/.test(k) ? 16 : 4, c = new OfflineAudioContext(1, 44100 * secs, 44100), s = new dev.Sound(c), d = cases[k];
        await s.ready;
        s.volumes(game.settings);
        s.update(0.016, d && d !== 'chime' ? { rpm: 0, strain: 0, speed: 0, tiller: 0, blade: 0, slip: 0, hydraulic: 0, inside: 0, ...d } : null, 20, false);
        if (d === 'chime') s.chime(1);
        const x = (await c.startRendering()).getChannelData(0), from = d === 'chime' ? 0 : 44100, n = x.length;
        let e = 0, peak = 0; for (let i = from; i < n; i++) { e += x[i] * x[i]; peak = Math.max(peak, Math.abs(x[i])); }
        // the quietest and loudest tenth of a second, to catch gaps and clicks where a recording repeats
        const lv = []; for (let i = from; i + 4410 <= n; i += 4410) { let q = 0; for (let j = 0; j < 4410; j++) q += x[i + j] ** 2; lv.push(10 * Math.log10(q / 4410 + 1e-12)); }
        // loudness in 18 bands, from averaged 8192-point transforms
        const N = 8192, pow = new Float64Array(N / 2);
        for (let at = from; at + N <= Math.min(n, from + 110250); at += N / 2) {
          const re = new Float64Array(N), im = new Float64Array(N);
          for (let i = 0; i < N; i++) { let j = 0; for (let b = 0; b < 13; b++) j |= ((i >> b) & 1) << (12 - b); re[j] = x[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); }
          for (let L = 2; L <= N; L *= 2) for (let k = 0; k < L / 2; k++) { const cs = Math.cos((-2 * Math.PI * k) / L), sn = Math.sin((-2 * Math.PI * k) / L); for (let i = k; i < N; i += L) { const j = i + L / 2, tr = re[j] * cs - im[j] * sn, ti = re[j] * sn + im[j] * cs; re[j] = re[i] - tr; im[j] = im[i] - ti; re[i] += tr; im[i] += ti; } }
          for (let i = 0; i < N / 2; i++) pow[i] += re[i] ** 2 + im[i] ** 2;
        }
        const bands = edges.slice(1).map((hi, b) => { let q = 1e-9; for (let i = Math.ceil((edges[b] * N) / 44100); i * 44100 < hi * N; i++) q += pow[i]; return 10 * Math.log10(q); });
        const mean = bands.reduce((p, q) => p + q) / bands.length;
        out[k] = { rmsDb: +(10 * Math.log10(e / (n - from) + 1e-12)).toFixed(1), peak: +peak.toFixed(2), swing: +(Math.max(...lv) - Math.min(...lv)).toFixed(1), bands: bands.map((v) => +(v - mean).toFixed(1)) };
      }
      return out;
    });
    const far = (a, b) => r[a].bands.reduce((p, v, i) => p + Math.abs(v - r[b].bands[i]), 0) / 18;
    for (const k in r) console.log(k.padEnd(15), r[k].rmsDb, 'dB, peak', r[k].peak, ', swing', r[k].swing);
    for (const [a, b] of [['catIdle', 'truckIdle'], ['catLoad', 'truckLoad'], ['catHigh', 'truckHigh'], ['catPush', 'truckPush'], ['catHydraulic', 'truckHydraulic'], ['catIdle', 'catLoad'], ['catLoad', 'catHigh'], ['truckIdle', 'truckLoad'], ['truckLoad', 'truckHigh'], ['catIdle', 'catHydraulic'], ['truckIdle', 'truckHydraulic']]) ok(far(a, b) > 3, `${a} and ${b} differ by`, far(a, b).toFixed(1), 'dB a band');
    ok(r.catLoad.rmsDb > r.catIdle.rmsDb + 2 && r.truckLoad.rmsDb > r.truckIdle.rmsDb + 2, 'louder under load'); ok(r.catGroom.rmsDb > r.catLoad.rmsDb - 1, 'grooming adds sound');
    ok(r.catCab.bands.slice(-6).reduce((p, v) => p + v) < r.catGroom.bands.slice(-6).reduce((p, v) => p + v), 'cab is muffled');
    ok(Object.values(r).every((x) => x.peak < 1), 'nothing clips'); ok(r.windOnly.rmsDb < r.catIdle.rmsDb - 6, 'wind is quiet');
    ok(r.catIdle.swing < 7 && r.truckIdle.swing < 9, 'no gaps where a recording repeats');
    const live = await g.ev(() => game.sound?.ctx.state); console.log('live audio state', live);
  }
  console.log('logs', g.logs.slice(0, 6).join('\n') || 'clean', '| failures', bad);
  await g.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 700)); process.exit(1); });
