// Plays the trailer with a simulated controller: hitch, load a gun and a snowmobile, tow, unload, save. node tools/play/haul.cjs OUTDIR load|tow (run both at once)
(async () => {
  const [out, part] = process.argv.slice(2), g = await require('./pad.cjs')({ size: process.env.SIZE || '900x506', preset: process.env.PRESET || 'medium' }), bad = [];
  const ok = (v, ...m) => { console.log(v ? 'ok  ' : 'FAIL', ...m); if (!v) bad.push(m.join(' ')); };
  const wait = (ms) => g.p.waitForTimeout(ms), act = () => g.ev('game.hill.act?.text ?? ""'), T = () => g.ev(() => { const h = game.hill.haul, t = h.trailer; return { x: t.p.x, z: t.p.z, y: t.p.y, yaw: t.yaw, on: h.s.on, deck: h.s.deck.map((d) => d.uid) }; });
  const cam = (f) => g.ev(`(() => { const t = game.hill.haul.trailer.p, c = game.camera; game.at0 = game.at; game.before = game.at; game.at = -1; game.fly.set([t.x + ${f[0]}, t.y + ${f[1]}, t.z + ${f[2]}, ${f[3]}, ${f[4]}]); })()`), back = () => g.ev(() => { game.at = game.at0; game.mcam.reset(); game.rcam.reset(); game.hints(); });
  await g.toTitle(); await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); game.clock.hour = 10; game.timeJumped(); }); await wait(300);
  if (part === 'load') {
  // back the truck up to it
  await g.ev(() => { const t = game.hill.haul.trailer, e = t.eye({ x: 0, z: 0 }), m = game.machines[1], h = t.yaw; m.place(e.x + Math.sin(h) * 6.5, e.z + Math.cos(h) * 6.5, h); m.settle(); game.at = 1; game.select(); game.hints(); });
  await wait(300); await g.shot(`${out}/1-approach.jpg`);
  await g.btn('l2', 0.5); let n = 0; while (n++ < 60 && !/Hitch/.test(await act())) await wait(80); await g.btn('l2', 0); await wait(500);
  if (!/Hitch/.test(await act())) console.log('     reach', await g.ev(() => game.hill.haul.trailer.reach(game.machines[1])));
  ok(/Hitch the trailer/.test(await act()), 'backing up brings the prompt:', await act()); await g.tap('triangle'); await wait(700); ok((await T()).on === 'truck', 'hitched');
  // a gun by hand
  await g.ev(() => { const p = game.hill.haul.trailer.world(2.6, 0, -1, game.camera.position.clone()); game.at = -2; game.select(); game.folk.all[0].sim.place(p.x, p.z, 0); game.hill.take('gun', 'gun1'); }); await wait(700);
  ok(/on the trailer/.test(await act()), 'a gun beside it can be loaded:', await act()); await g.tap('triangle'); await wait(400); ok((await T()).deck.join() === 'gun1', 'the gun is on the deck');
  // a snowmobile up the ramp
  await g.ev(async () => { game.hill.resort.s.rigs.push({ uid: 'sled1', model: 'sled', cond: 1, fuel: 1, x: 40, z: 203 }); await game.hill.match(); const k = game.machines.findIndex((m) => m.id === 'sled1'), t = game.hill.haul.trailer, p = t.world(0.6, 0, -9.2, game.camera.position.clone()); game.machines[k].place(p.x, p.z, t.yaw + 0.4); game.machines[k].settle(); game.at = k; game.select(); game.hints(); }); await wait(900);
  ok(/Ride onto/.test(await act()), 'the snowmobile can ride up:', await act()); await cam([7, 2.2, 8, 0.75, -0.12]); await wait(1200); await g.shot(`${out}/2-ramp.jpg`); await back(); await wait(500);
  await g.tap('triangle'); await wait(1100); await g.shot(`${out}/3-riding.jpg`); await wait(2600); ok((await T()).deck.length === 2 && !(await g.ev('!!game.hill.haul.move')), 'both are on');
  await g.tap('r1'); await wait(700); ok((await g.ev('game.driving')) === 'foot', 'climbs off'); const gap = await g.ev(() => game.hill.haul.near(game.who.sim.p.x, game.who.sim.p.z)); ok(gap > 0.25 && gap < 1.6, `beside the trailer, ${gap.toFixed(2)} m`);
  await cam([-7, 2.4, 6.5, -0.85, -0.16]); await wait(300); await g.shot(`${out}/4-loaded.jpg`); await back();
  } else {
  // start with both on it
  await g.ev(async () => { const h = game.hill.haul, m = game.machines[1]; h.trailer.behind(m); h.trailer.hitch(m); h.s.deck.push({ uid: 'gun1', at: 0, len: 2.45, kg: 420 }, { uid: 'sled1', at: 2.45, len: 3.2, kg: 300 }); game.hill.resort.s.rigs.push({ uid: 'sled1', model: 'sled', cond: 1, fuel: 1, x: 40, z: 203 }); await game.hill.match(); });
  // tow it
  await g.ev(() => { const m = game.machines[1]; game.at = 1; game.select(); game.hints(); }); await wait(200); const a = await T(); await g.btn('r2', 1); await wait(2600); await g.axes(0.5, 0, 0, 0); await wait(1200); await g.shot(`${out}/5-tow.jpg`); const v = await g.ev('game.machines[1].speed*3.6'); await g.btn('r2', 0); await g.axes(0, 0, 0, 0); await g.btn('l2', 1); await wait(900); await g.btn('l2', 0); await wait(300);
  const b = await T(); ok(Math.hypot(a.x - b.x, a.z - b.z) > 7 && v > 8, `towed ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(0)} m at ${v.toFixed(0)} km/h`);
  const on = await g.ev(() => { const h = game.hill.haul, s = game.machines.find((m) => m.id === 'sled1').body.at(0, 0, 0, game.camera.position.clone()), l = h.trailer.local(s.x, s.z); return [l[0], s.y - h.trailer.p.y]; }); ok(Math.abs(on[0]) < 0.1 && Math.abs(on[1] - 0.637) < 0.25, 'the load stays put', on.map((q) => q.toFixed(2)).join());
  // save and load
  const snap = await g.ev(async () => { const s = JSON.parse(JSON.stringify(game.snapshot().head.resort)); await game.save('1', true, false); await game.loadSlot('1'); return s.s.trailer; }); await wait(600); const c = await T(); ok(c.on === 'truck' && c.deck.length === 2 && Math.hypot(c.x - snap.x, c.z - snap.z) < 0.2, 'saved and loaded with everything on it');
  await g.ev(() => { const m = game.machines[1], h = m.body; game.at = 1; m.body.v.set(0, 0, 0); m.hand = true; }); await wait(400); ok(/Unhitch/.test(await act()), 'stopped:', await act()); await g.tap('triangle'); await wait(300); ok(!(await T()).on, 'unhitched');
  await g.ev(() => { const k = game.machines.findIndex((m) => m.id === 'sled1'); game.at = k; game.select(); }); await wait(500); ok(/Ride off/.test(await act()), 'the snowmobile can leave:', await act()); await g.tap('triangle'); await wait(3400); ok((await T()).deck.join() === 'gun1' && (await g.ev(() => game.hill.haul.near(game.focusOn.x, game.focusOn.z))) > 0.8, 'it is on the snow again');
  await g.tap('r1'); await wait(500); await g.ev(() => { const o = game.hill.resort.s.guns[0]; const p = game.hill.haul.trailer.world(1.9, 0, game.hill.haul.trailer.local(o.x, o.z)[1], game.camera.position.clone()); game.who.sim.place(p.x, p.z, 0); }); await wait(500); ok(/Take the snow gun/.test(await act()), await act()); await g.tap('triangle'); await wait(400); ok((await T()).deck.length === 0, 'the gun is in hand again');
  // help opens at the right page
  await g.tap('share'); await wait(300); ok(/Making snow/.test(await g.ev(() => document.querySelector('.help h2')?.textContent ?? '')), 'the ? page knows what is here'); await g.shot(`${out}/6-help.jpg`); await g.tap('circle');
  }
  console.log('logs', g.logs.length ? g.logs.slice(0, 5) : 'clean', '| failures', bad.length); await g.close();
})();
