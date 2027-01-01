// Nothing may build a shader in the middle of play, because that is what makes the picture stall: node tools/play/hitch.cjs
// Warms the game up like loading does, then visits every kind of play and counts the shaders built on the way.
let bad = 0; const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const g = await require('./pad.cjs')({ size: '160x100', preset: 'low', query: 'webgl&test&lite', settings: { dynamicRes: false }, init: () => { window.links = 0; const L = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { window.links++; return L.call(this, p); }; } });
  await g.toTitle(); await g.ev(async () => { const a = links, t = performance.now(); await game.showAll(); window.warmed = links - a; window.warmMs = Math.round(performance.now() - t); window.made = []; const B = game.renderer.backend, C = B.createRenderPipeline; B.createRenderPipeline = function (o, ...r) { const n = links; const v = C.call(this, o, ...r); if (links > n) { const path = []; for (let q = o.object; q && path.length < 3; q = q.parent) path.push(q.name || q.type); made.push(path.join(' < ')); } return v; }; });
  console.log('     built while loading:', await g.ev('warmed'), 'in', await g.ev('warmMs'), 'ms');
  await g.ev(async () => { game.menus.clear(); await game.found('1', 'normal', {}, false, 7); const s = game.world.snow; for (const k of game.scores.list('green')) if (s.depth[k] < 0.8) s.add(k, (0.9 - s.depth[k]) * 420 * 4, 420); });
  const go = async (k, f, n = 6) => { await g.ev('made.length = 0'); await g.ev(f); await g.ev(async (n) => { for (let i = 0; i < n; i++) { game.play(1 / 15); game.place(1 / 15); game.hill.update(1 / 15); game.draw(1 / 15); await new Promise(requestAnimationFrame); } }, n); const m = await g.ev('made'); ok(!m.length, k, m.length ? `built ${m.length}: ${[...new Set(m)].join('; ')}` : ''); };
  await go('start', () => {});
  await go('plowing', () => { game.at = 1; game.select(); const m = game.machines[1]; m.place(70, 245, Math.PI / 2); m.settle(); m.hand = false; m.blade.goal = m.blade.spec.down; pad.buttons[7] = { pressed: true, value: 0.9 }; }, 14);
  await go('grooming', () => { game.at = 0; game.select(); dev.put(game, 'green', 60, 0); const m = game.machines[0]; m.hand = false; m.tiller.on = true; m.blade.goal = 0.085; }, 12);
  await go('snowmobile', () => { game.at = 2; game.select(); game.machines[2].hand = false; }, 10);
  await go('on foot', () => { pad.buttons[7] = { pressed: false, value: 0 }; game.at = -2; game.folk.all[0].sim.place(-20, 205, 0); game.moved(); });
  await go('skis', () => { game.at = -3; game.folk.all[1].sim.place(-20, 150, 0); game.moved(); });
  await go('snowboard', () => { game.at = -4; game.folk.all[2].sim.place(-20, 120, 0); game.moved(); });
  await go('hill open', () => { game.skip(game.hoursTo(8)); game.menus.clear(); game.hill.resort.startSeason(); game.skip(2.5); game.menus.clear(); game.at = -1; game.fly.set([-5, game.world.snow.height(-5, 222) + 1.8, 222, 0.5, -0.05]); });
  await go('night', () => { game.skip(game.hoursTo(20)); game.menus.clear(); game.at = 1; game.select(); }, 8);
  await go('swap at night', () => { game.at = 0; game.select(); });
  await go('snow guns', () => { const R = game.hill.resort; for (const o of R.s.guns) o.on = true; game.at = -1; const o = R.s.guns[0]; game.fly.set([o.x + 8, game.world.snow.height(o.x, o.z) + 2, o.z + 8, 0.78, 0]); });
  await go('snowfall', () => { game.hill.sky = { ...game.hill.resort.now, snow: 2, cloud: 1, wind: 6, temp: -6, rain: 0, fog: 0.3 }; game.hill.weather(true); });
  await go('rain', () => { game.hill.sky = { ...game.hill.resort.now, snow: 0, cloud: 1, wind: 6, temp: 4, rain: 2, fog: 0.3 }; game.hill.weather(true); });
  console.log('logs', g.logs.slice(0, 3).join(' ').slice(0, 300) || 'clean', '| failures', bad); await g.close(); process.exit(0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 600)); process.exit(1); });
