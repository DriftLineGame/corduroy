// Chunk 2, through the controller, with drawing off so physics runs in real time.
// node tools/play/chunk2.cjs drive|groom|sound
const part = process.argv[2];
let bad = 0;
const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', size: '640x360' });
  const wait = (ms) => g.p.waitForTimeout(ms), m = (k, i = 0) => g.ev(([k, i]) => { const x = game.machines[i]; return k === 'p' ? x.body.p.toArray() : k === 'kmh' ? x.speed * 3.6 : k === 'on' ? x.tiller.on : k === 'goal' ? x.blade.goal : k === 'yaw' ? x.blade.yaw : k === 'h' ? x.body.heading : x[k]; }, [k, i]);
  await g.toTitle(); await g.tap('cross'); await g.p.waitForFunction('game.playing'); await wait(300);
  if (part === 'drive') {
    ok((await g.ev('game.at')) === 0 && (await m('hand')), 'starts in the snowcat with the brake on');
    await g.btn('r2'); await wait(4500); const v = await m('kmh'); ok(v > 15 && v < 22, 'R2 drives, km/h', v.toFixed(1));
    const h0 = await m('h'); await g.axes(0.9, 0, 0, 0); await wait(900); const h1 = await m('h'); ok(Math.sin(h1 - h0) < -0.1, 'stick right turns right', (h1 - h0).toFixed(2)); await g.axes(0, 0, 0, 0);
    await g.btn('r2', 0); await g.btn('l2'); await wait(4000); ok((await m('kmh')) < -3, 'L2 stops, then reverses', (await m('kmh')).toFixed(1)); await g.btn('l2', 0);
    await g.tap('circle'); ok(await m('hand'), 'Circle tap sets the handbrake'); await wait(1500); ok(Math.abs(await m('kmh')) < 0.2, 'and it holds');
    await g.tap('cross'); ok(await m('on'), 'Cross starts the tiller'); await g.tap('cross'); ok(!(await m('on')), 'and stops it');
    const b0 = await m('goal'); await g.tap('square'); const b1 = await m('goal'); ok(b1 < b0, 'Square lowers the blade', b0, b1);
    await g.btn('up'); await wait(400); await g.btn('up', 0); ok((await m('goal')) > b1 + 0.08, 'D-pad raises it', (await m('goal')).toFixed(2));
    await g.btn('left'); await wait(400); await g.btn('left', 0); ok(Math.abs(await m('yaw')) > 0.1, 'D-pad angles it', (await m('yaw')).toFixed(2));
    const names = []; for (let i = 0; i < 5; i++) { names.push(await g.ev('game.views[0].views[game.machines[0].view].name')); await g.tap('r3'); } ok(names.join() === 'Chase,Cab,Blade,Tiller,Orbit', 'R3 cycles', names.join());
    await g.tap('r3'); const p0 = await m('p'); await g.tap('r1'); await wait(500); ok((await g.ev('game.at')) === 1, 'R1 switches to the truck'); ok(await m('hand', 0), 'the snowcat parks itself');
    await g.btn('r2'); await wait(3000); ok((await m('kmh', 1)) > 12, 'truck km/h', (await m('kmh', 1)).toFixed(1)); await g.btn('r2', 0); await g.btn('l2'); await wait(1800); await g.btn('l2', 0);
    await g.tap('cross'); await wait(900); ok((await m('goal', 1)) < 0, 'Cross drops the plow');
    const p1 = await m('p'); ok(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 0.05, 'the snowcat stayed put');
    await g.tap('l1'); await wait(500); ok((await g.ev('game.at')) === 0 && (await m('view')) === 1, 'L1 goes back, and its cab view was remembered');
    const wheel = async (x, y) => { await g.btn('circle'); await wait(450); await g.axes(x, y, 0, 0); await g.frames(4); const f = await g.ev(() => document.querySelector('.wheel .focus')?.firstChild.textContent); await g.btn('circle', 0); await g.axes(0, 0, 0, 0); await g.frames(3); return f; };
    const at = (i) => [Math.sin((i / 6) * 2 * Math.PI) * 0.95, -Math.cos((i / 6) * 2 * Math.PI) * 0.95];
    const l0 = await m('lights'); const f1 = await wheel(...at(2)); ok(f1 === 'Lights' && (await m('lights')) !== l0, 'wheel:', f1);
    const f2 = await wheel(...at(3)); ok(f2 === 'Wipers' && (await g.ev('game.views[0].wipers')), 'wheel:', f2);
    const t0 = await g.ev('game.clock.hour'); const f3 = await wheel(...at(5)); await wait(200); ok(f3.startsWith('Reset') && (await g.ev('game.clock.hour')) - t0 > 0.15, 'wheel:', f3, 'costs time');
    const f4 = await wheel(...at(4)); await wait(500); ok(f4 === 'Fly camera' && (await g.ev('game.at')) === -1, 'wheel:', f4); await g.tap('r1'); await wait(500); ok((await g.ev('game.at')) === 0, 'R1 returns to a machine');
    // drive hard at the garage: it must be solid, and nothing may end up on its roof for good
    await g.ev(() => { game.machines[1].place(20, 218, 0); }); await g.tap('r1'); await wait(500); await g.btn('r2'); await wait(3500); const w = await m('p', 1); ok(w[2] < 229.5, 'the garage is solid, z', w[2].toFixed(1)); await g.btn('r2', 0);
  }
  if (part === 'groom') {
    const t = await g.ev(() => { const c = game.machines[0], t0 = performance.now(); c.tiller.on = true; c.blade.goal = c.blade.set = 0.13; const out = []; for (const off of [-8, 0, 8]) { dev.put(game, 'green', 4, off); dev.drive(game, 'green', 200, off); } return performance.now() - t0; });
    const s = () => g.ev(() => { const s = game.scores.score('green'), c = game.machines[0], w = game.world; let sum = 0; for (let i = 0; i < w.snow.depth.length; i += 7) sum += w.snow.surface[i]; return { percent: +s.percent.toFixed(3), grade: s.grade, p: c.body.p.toArray().map((v) => +v.toFixed(2)), marks: w.log.count, sum: Math.round(sum * 10) / 10, clock: +game.clock.hour.toFixed(2), on: c.tiller.on, at: game.at }; });
    console.log('groomed the whole green run in', (t / 1000).toFixed(1), 's of computer time');
    const hud = await g.ev(() => document.querySelector('.score').textContent); await wait(700);
    const a = await s(); console.log(JSON.stringify(a), '| HUD:', hud); ok(a.percent > 90 && 'SA'.includes(a.grade), 'grade', a.grade, a.percent);
    await g.tap('options'); for (let i = 0; i < 4; i++) await g.tap('down'); await g.tap('cross'); await g.p.waitForSelector('.title-screen .item', { timeout: 20000 });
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
      const cases = { idle: { rpm: 0.2, strain: 0.05, speed: 0 }, load: { rpm: 0.78, strain: 0.8, speed: 5 }, groom: { rpm: 0.78, strain: 0.8, speed: 5, tiller: 1, blade: 1 }, cab: { rpm: 0.78, strain: 0.8, speed: 5, tiller: 1, blade: 1, inside: 1 }, truckIdle: { kind: 'truck', rpm: 0.2, strain: 0.05 }, truckFast: { kind: 'truck', rpm: 0.8, strain: 0.6, speed: 12 }, windOnly: null, chime: 'chime' };
      const out = {};
      for (const k in cases) {
        const c = new OfflineAudioContext(1, 44100 * 2.5, 44100), s = new dev.Sound(c), d = cases[k];
        s.volumes(game.settings);
        s.update(0.016, d && d !== 'chime' ? { kind: 'cat', rpm: 0, strain: 0, speed: 0, tiller: 0, blade: 0, slip: 0, inside: 0, ...d } : null, 20, false);
        if (d === 'chime') s.chime(1);
        const x = (await c.startRendering()).getChannelData(0), from = d === 'chime' ? 0 : 44100, n = x.length;
        let e = 0, peak = 0, cross = 0; for (let i = from + 1; i < n; i++) { e += x[i] * x[i]; peak = Math.max(peak, Math.abs(x[i])); if (x[i] > 0 !== x[i - 1] > 0) cross++; }
        // energy below and above 800 Hz with a simple one-pole split
        let lp = 0, lo = 0, hi = 0; const a = 1 - Math.exp((-2 * Math.PI * 800) / 44100); for (let i = from; i < n; i++) { lp += (x[i] - lp) * a; lo += lp * lp; hi += (x[i] - lp) ** 2; }
        out[k] = { rmsDb: +(10 * Math.log10(e / (n - from) + 1e-12)).toFixed(1), peak: +peak.toFixed(2), highPct: +((100 * hi) / (hi + lo)).toFixed(1), crossPerSec: Math.round(cross / ((n - from) / 44100)) };
      }
      return out;
    });
    for (const k in r) console.log(k.padEnd(10), JSON.stringify(r[k]));
    ok(r.load.rmsDb > r.idle.rmsDb + 2, 'louder under load'); ok(r.groom.rmsDb > r.load.rmsDb - 1, 'grooming adds sound'); ok(r.cab.highPct < r.groom.highPct, 'cab is muffled'); ok(Object.values(r).every((x) => x.peak < 1), 'nothing clips'); ok(r.windOnly.rmsDb < r.idle.rmsDb - 6, 'wind is quiet');
    const live = await g.ev(() => game.sound?.ctx.state); console.log('live audio state', live);
  }
  console.log('logs', g.logs.slice(0, 6).join('\n') || 'clean', '| failures', bad);
  await g.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 700)); process.exit(1); });
