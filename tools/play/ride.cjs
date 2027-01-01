// Plays skiing, snowboarding and walking with a simulated controller. node tools/play/ride.cjs OUTDIR foot|ski|air|save|sound
(async () => {
  const [out, part] = process.argv.slice(2), g = await require('./pad.cjs')({}), bad = [];
  const ok = (v, ...m) => { console.log(v ? 'ok  ' : 'FAIL', ...m); if (!v) bad.push(m.join(' ')); };
  const wait = (ms) => g.p.waitForTimeout(ms), who = () => g.ev(() => { const p = game.who, s = p?.sim; return p && { id: p.id, p: s.p.toArray(), v: s.speed * 3.6, view: s.view, inside: game.rcam.inside, down: s.down ?? -1, air: !!s.air, feel: s.feel.name, cam: game.camera.position.toArray(), n: s.n?.y }; });
  const at = (n) => g.ev((k) => { game.at = k; game.select(); game.rcam.reset(); game.hints(); }, n), flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  /** Point at a wheel item by its label, and let go. */
  const wheel = async (label) => { await g.btn('circle'); await wait(500); const k = await g.ev((l) => { const it = game.wheel.items ?? []; return [it.findIndex((x) => x.it.label === l), it.length]; }, label); if (k[0] < 0) { await g.btn('circle', 0); return false; } const a = (k[0] / k[1]) * Math.PI * 2; await g.axes(Math.sin(a), -Math.cos(a), 0, 0); await wait(200); await g.btn('circle', 0); await g.axes(0, 0, 0, 0); await wait(200); return true; };
  await g.toTitle(); await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); game.clock.hour = 10; game.timeJumped(); }); await wait(400);
  if (part === 'foot') {
    ok((await g.ev('game.driving')) === 'cat', 'a new game still starts in the snowcat');
    const c0 = await g.ev(() => game.machines[0].body.p.toArray());
    await g.tap('l3'); await wait(500); let a = await who(); ok(a?.id === 'foot' && flat(a.p, c0) < 4.5, `L3: out of the snowcat, ${flat(a.p, c0).toFixed(1)} m from its middle`); await g.shot(`${out}/foot-0.jpg`);
    await g.tap('triangle'); await wait(500); ok((await g.ev('game.driving')) === 'cat', 'Triangle: back in');
    await g.tap('triangle'); await wait(500); ok((await who())?.id === 'foot', 'Triangle: out again');
    await g.ev(() => { const t = game.machines[1].body.p; game.who.sim.place(t.x + 1.9, t.z, 0); }); await wait(400); ok((await g.ev('game.hill.act?.text')) === 'Get in the old plow truck', 'the prompt names the truck:', await g.ev('game.hill.act?.text'));
    await g.tap('triangle'); await wait(500); ok((await g.ev('game.driving')) === 'truck', 'Triangle: into the truck');
    await g.ev(() => { const t = game.machines[1]; t.body.v.set(0, 0, -6); t.hand = false; }); await g.axes(1, 0, 0, 0); await g.frames(3); await g.tap('l3'); await wait(300); ok((await g.ev('game.driving')) === 'truck' && !(await g.ev('game.leaving')), 'clicking the stick while steering hard does nothing'); await g.axes(0, 0, 0, 0); await g.ev(() => { const t = game.machines[1]; t.body.v.set(0, 0, -4); t.hand = false; }); await g.frames(2); await g.tap('l3'); ok((await g.ev('game.driving')) === 'truck' && (await g.ev('game.leaving')), 'no jumping out of a moving truck: it brakes'); await g.p.waitForFunction('game.driving === "foot" && !game.swap', null, { timeout: 15000 }); ok((await g.ev(() => Math.abs(game.machines[1].speed))) < 1, 'and lets you out once it has stopped');
    // L1 and R1 go round the machines from anywhere
    { const seen = []; for (const b of ['r1', 'r1', 'r1', 'r1', 'l1']) { await g.tap(b); await wait(500); seen.push(await g.ev('game.driving')); } ok(seen.join() === 'truck,sled,cat,truck,cat', 'R1 and L1 swap machines:', seen.join()); }
    await g.ev(() => game.go(1)); await wait(500);
    await g.tap('l3'); await wait(500); a = await who(); await g.tap('l3'); await wait(500); let k = await who(); ok(k?.id === 'ski' && flat(a.p, k.p) < 1, 'L3 on foot: skis, right there'); await g.shot(`${out}/foot-ski.jpg`);
    await g.tap('l3'); await wait(500); k = await who(); ok(k?.id === 'board' && flat(a.p, k.p) < 2, 'L3 on skis: snowboard'); await g.tap('l3'); await wait(500); k = await who(); ok(k?.id === 'foot' && flat(a.p, k.p) < 2, 'L3 on the snowboard: back in boots, right there');
    ok((await g.ev(() => game.folk.all.filter((p) => p.rider.root.visible).length)) === 1, 'only one of you on the hill');
    ok(await wheel('Screen info'), 'wheel: screen info'); await wait(200); ok(await g.ev(() => getComputedStyle(document.querySelector('.gear')).visibility === 'hidden'), 'speed and info put away'); ok(await wheel('Screen info'), 'and back'); await wait(200);
    ok(await wheel('Back to the garage'), 'wheel: back to the garage'); await wait(900); ok((await who())?.id === 'foot', 'on foot, at the garage'); await wait(9500); ok(await g.ev(() => ['.clock', '.gear', '.task', '.controls'].every((q) => { const e = document.querySelector(q), c = getComputedStyle(e); return c.visibility === 'visible' && +c.opacity >= 0.9; })), 'clock, speed, job and buttons are still up after 9 quiet seconds'); a = await who(); await g.shot(`${out}/foot-1.jpg`);
    await g.axes(0, -1, 0, 0); await wait(2500); let b = await who(); ok(flat(a.p, b.p) > 2 && b.v < 8, `walks ${flat(a.p, b.p).toFixed(1)} m at ${b.v.toFixed(1)} km/h`);
    await g.btn('r2'); await wait(1800); b = await who(); ok(b.v > 9, `runs at ${b.v.toFixed(1)} km/h`); await g.btn('r2', 0); await g.shot(`${out}/foot-2.jpg`);
    await g.axes(0, 0, 0, 0); await wait(700); b = await who(); ok(b.v < 0.5, 'stops'); await g.tap('r3'); await wait(1500); b = await who(); ok(b.view === 1 && b.inside > 0.95, 'R3: first person');
    // walk into the truck and the garage: never through
    const thru = await g.ev(async () => { const s = game.who.sim, t = game.machines[1], p = t.body.p; s.place(p.x + 4, p.z, 0); for (let i = 0; i < 400; i++) { Object.assign(s.controls, { x: -1, z: 0, run: 1 }); game.simulate(1 / 60); } const h = t.body.heading, dx = s.p.x - p.x, dz = s.p.z - p.z, gap = [dx * Math.cos(h) - dz * Math.sin(h), dx * Math.sin(h) + dz * Math.cos(h), h]; s.place(28, 222, 0); for (let i = 0; i < 400; i++) { Object.assign(s.controls, { x: 0.2, z: 1, run: 1 }); game.simulate(1 / 60); } game.folk.still(game.who); return [gap, s.p.z]; });
    ok(Math.abs(thru[0][0]) > 0.9 || Math.abs(thru[0][1]) > 2.6, 'the truck blocks a runner', thru[0].map((v) => v.toFixed(2)).join()); console.log('     into the garage, z', thru[1].toFixed(1));
    ok(await wheel('Back to the garage'), 'wheel: back to the garage'); await wait(600); b = await who(); ok(flat(b.p, [20.5, 0, 224.5]) < 1, 'back at the garage');
  }
  if (part === 'ski') {
    await at(-3); let a = await who(); ok(a.id === 'ski' && a.view === 0, 'skis start in first person at the top');
    ok(await wheel('Back to the top'), 'wheel: back to the top'); await wait(700); a = await who();
    await g.btn('r2'); await wait(2500); let b = await who(); ok(b.v > 5, `R2 pushes off: ${b.v.toFixed(0)} km/h`); await wait(4000); b = await who(); ok(b.v > 15, `gathers speed: ${b.v.toFixed(0)} km/h on ${b.feel}`);
    await g.btn('r2', 0); await g.tap('r3'); await wait(900); b = await who(); ok(b.view === 1 && b.inside < 0.2, 'R3: third person');
    const h0 = await g.ev('game.who.sim.heading'); await g.axes(0.8, 0, 0, 0); await wait(900); const h1 = await g.ev('game.who.sim.heading'); await g.axes(0, 0, 0, 0); ok(h1 < h0 - 0.2, `stick right turns right (${(((h1 - h0) * 180) / Math.PI).toFixed(0)} degrees)`);
    await g.shot(`${out}/ski-1.jpg`);
    await g.ev(() => dev.stand(game, 'green', 200, 11)); await g.tap('circle'); await wait(2600); b = await who(); ok(b.v < 3, `Circle stops: ${b.v.toFixed(1)} km/h`);
    await g.ev(() => dev.stand(game, 'green', 200, 11)); await g.btn('l2'); await wait(3200); b = await who(); ok(b.v < 5, `L2 stops: ${b.v.toFixed(1)} km/h`); await g.btn('l2', 0);
    // the whole run, by itself, through the game's own step
    const run = await g.ev(() => { dev.stand(game, 'green', 14, 1); let worst = 9, inTree = 0, jump = 0, was = null; const c = game.camera.position, s = game.who.sim; const m = dev.turns(game, 'green', 110, { wide: 0.45, each: (t) => { if (t < 0.2) return; worst = Math.min(worst, c.y - game.world.snow.height(c.x, c.z)); if (was) jump = Math.max(jump, Math.hypot(c.x - was[0], c.y - was[1], c.z - was[2]) - s.speed / 60); was = c.toArray(); } }); return { m, worst, jump, best: game.folk.best.runs, done: [...game.jobs.finished], fell: s.down }; });
    ok(run.best.green > 30, `Lantern top to bottom in ${run.best.green} s`); ok(run.done.includes('run'), 'the to-do list ticks it off'); ok(run.worst > 0.25, `camera stays ${run.worst.toFixed(2)} m above the snow`); ok(run.jump < 1.2, `camera never jumps more than ${run.jump.toFixed(2)} m in a frame`);
  }
  if (part === 'air') {
    for (const [n, name] of [[-3, 'ski'], [-4, 'board']]) {
      await at(n); await g.ev(() => { game.who.sim.view = 1; dev.stand(game, 'green', 60, 12); game.rcam.reset(); });
      await g.btn('cross'); await wait(650); await g.btn('cross', 0); await g.axes(1, 0, 0, 0); await g.btn('square'); await wait(230); let b = await who(); ok(b.air, `${name}: Cross jumps`); await g.shot(`${out}/${name}-air.jpg`); await g.axes(0, 0, 0, 0); await wait(1600); await g.btn('square', 0);
      b = await who(); console.log('     ', name, 'landed', JSON.stringify(await g.ev('game.folk.best')), 'down', b.down);
    }
    // a fall in first person pulls the camera out, then goes back in
    await at(-3); await g.ev(() => { game.who.sim.view = 0; dev.stand(game, 'green', 60, 12); game.rcam.reset(); game.place(0.01); game.who.sim.crash(0.8); }); await wait(900); let b = await who(); ok(b.down > 0 && b.inside < 0.1, 'a fall shows from outside'); await g.shot(`${out}/fall.jpg`); await wait(4200); b = await who(); ok(b.down < 0 && b.inside > 0.9, 'up again, and back behind the eyes');
  }
  if (part === 'sound') {
    const r = await g.ev(async () => {
      const go = { speed: 12, soft: 0, ice: 0, groomed: 0, rough: 0, cut: 0, skid: 0, air: 0, brake: 0, board: false, foot: false };
      const cases = { still: { ...go, speed: 0 }, corduroy: { ...go, groomed: 1 }, corduroyTurn: { ...go, groomed: 1, cut: 0.9 }, powder: { ...go, soft: 1 }, powderTurn: { ...go, soft: 1, cut: 0.9 }, ice: { ...go, ice: 1, rough: 0.25 }, iceTurn: { ...go, ice: 1, rough: 0.25, cut: 0.6, skid: 0.8 }, boardTurn: { ...go, groomed: 1, cut: 0.9, board: true }, fast: { ...go, speed: 22, groomed: 1 }, air: { ...go, speed: 22, air: 1 }, stop: { ...go, brake: 1, cut: 1, skid: 1 }, firmSteps: 0, softSteps: 1 }, out = {};
      for (const k in cases) {
        const c = new OfflineAudioContext(1, 44100 * 3, 44100), s = new dev.Sound(c), d = cases[k]; await s.ready; for (let i = 0; i < 60 && s.steps.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
        s.volumes(game.settings); s.update(0.016, null, 20, false, typeof d === 'number' ? { ...go, speed: 1.6, foot: true } : d); if (typeof d === 'number') s.step(d, 0);
        const x = (await c.startRendering()).getChannelData(0), from = typeof d === 'number' ? 0 : 44100, to = typeof d === 'number' ? 17640 : x.length; let e = 0, pk = 0, z = 0; for (let i = from + 1; i < to; i++) { e += x[i] ** 2; pk = Math.max(pk, Math.abs(x[i])); z += (x[i] - x[i - 1]) ** 2; }
        out[k] = { db: +(10 * Math.log10(e / (to - from) + 1e-12)).toFixed(1), peak: +pk.toFixed(2), bright: Math.round((Math.sqrt(z / e) * 44100) / (2 * Math.PI)) };
      } return out; });
    for (const k in r) console.log(k.padEnd(14), r[k].db, 'dB, peak', r[k].peak, ', brightness', r[k].bright, 'Hz');
    ok(r.corduroyTurn.db > r.corduroy.db + 2 && r.powderTurn.db > r.powder.db, 'turns are louder than gliding'); ok(r.powder.bright < r.corduroy.bright && r.ice.bright > r.corduroy.bright, 'powder is duller than corduroy, and ice brighter');
    ok(r.corduroy.db > r.still.db + 6 && r.fast.db > r.corduroy.db, 'faster is louder'); ok(r.firmSteps.db > r.still.db + 6 && r.softSteps.db > r.still.db + 6, 'footsteps are heard'); ok(Object.values(r).every((v) => v.peak < 0.95), 'nothing clips');
  }
  if (part === 'save') {
    await at(-4); await g.ev(() => { dev.stand(game, 'green', 300, 0); game.who.sim.view = 2; game.folk.all[0].sim.place(40, 200, 1); game.folk.best.points = 420; game.folk.best.trick = 'Spin'; game.folk.best.runs = { green: 71.2 }; });
    await g.ev(() => game.save('2', true)); const a = await who(); await g.ev(() => { game.folk.home(); game.at = 0; }); await g.ev(() => game.loadSlot('2')); await wait(300); const b = await who();
    ok(b?.id === 'board' && flat(a.p, b.p) < 0.1 && b.view === 2, 'loads on the snowboard, in place, same view'); const f = await g.ev(() => [game.folk.all[0].sim.p.x, game.folk.best]); ok(Math.abs(f[0] - 40) < 0.1 && f[1].points === 420 && f[1].runs.green === 71.2, 'the others and the best scores come back');
    await at(-3); ok(await wheel('Fly camera'), 'wheel: fly camera'); await wait(500); ok((await g.ev('game.at')) === -1, 'flying'); await g.tap('r1'); await wait(500); ok((await who())?.id === 'ski', 'R1 goes back to the skis');
    await at(-3); await g.ev(() => { game.pause('Map'); }); await wait(300); await g.shot(`${out}/map.jpg`); await g.ev(() => game.resume()); await g.ev(() => game.pause('To do')); await wait(300); await g.shot(`${out}/todo.jpg`); await g.ev(() => game.resume()); await g.ev(() => game.pause('Controls')); await wait(300); await g.shot(`${out}/controls.jpg`);
  }
  console.log('logs', g.logs.slice(0, 6).join('\n') || 'clean', '\nfailures', bad.length); await g.close(); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 600)); process.exit(1); });
