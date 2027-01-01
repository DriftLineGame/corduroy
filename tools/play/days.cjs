// Several days of ordinary play on one hill: groom and plow at night, guests by day, a save and a load every day.
// Looks for memory that grows, work that slows down, saves that change, and faults. node tools/play/days.cjs [days] [seed]
let bad = 0; const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const days = Number(process.argv[2] || 8), seed = Number(process.argv[3] || 7);
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', preset: 'low' });
  await g.toTitle(); await g.ev((s) => { game.menus.clear(); return game.found('2', 'normal', {}, false, s); }, seed); await g.frames(3);
  const r = await g.ev(async ([days, seed]) => {
    window.requestAnimationFrame = () => 0; game.thumb = () => '';
    let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, B = pad.buttons, set = (i, v) => { B[i].pressed = v > 0.1; B[i].value = v; }, out = { errs: {}, rows: [], diff: [] };
    const fault = (e) => { const k = String(e.stack ?? e).slice(0, 260); out.errs[k] = (out.errs[k] ?? 0) + 1; }, rest = () => new Promise((d) => setTimeout(d, 0)), nap = async () => { while (game.busy) await new Promise((d) => setTimeout(d, 20)); };
    // enough snow to open
    for (const k of game.scores.list('green')) { const S = game.world.snow; if (S.depth[k] < 0.8) S.add(k, (0.9 - S.depth[k]) * 420 * 4, 420); }
    game.hill.resort.s.runs = ['green'];
    let ms = [];
    const play = async (secs, drive) => { for (let k = 0; k < secs * 30; k++) { if (drive && k % 20 === 0) drive(k); const t = performance.now(); try { game.input.poll(1 / 30); if (game.menus.open) game.menus.clear(); game.play(1 / 30); game.place(1 / 30); game.hill.update(1 / 30); game.fade(1 / 30); game.hear(1 / 30); game.world.fine.update(game.renderer, game.focusOn.x, game.focusOn.z); } catch (e) { fault(e); } ms.push(performance.now() - t); if (k % 200 === 0) await rest(); } };
    const off = () => { for (let i = 0; i < 16; i++) set(i, 0); pad.axes = [0, 0, 0, 0]; };
    for (let d = 0; d < days; d++) {
      ms = [];
      // evening: groom a stretch of Lantern or the lot, steering about
      const cat = d % 3 !== 2; game.skip(game.hoursTo(18)); game.menus.clear(); game.at = cat ? 0 : 1;
      if (cat) { dev.put(game, 'green', 20 + R() * 300, R() * 16 - 8); game.machines[0].tiller.on = true; game.machines[0].blade.goal = 0.085; } else game.machines[1].place(70 + R() * 40, 245 + R() * 15, Math.PI / 2);
      game.me?.hand && (game.me.hand = false); game.machines[game.at].hand = false;
      if (!cat) game.machines[1].blade.goal = game.machines[1].blade.spec.down;
      await play(14, () => { pad.axes = [(R() - 0.5) * 0.7, 0, 0, 0]; set(7, 0.6 + R() * 0.4); set(6, R() < 0.08 ? 1 : 0); });
      off(); await play(1);
      // to the morning, open if it can, and a while among the guests
      game.skip(game.hoursTo(10.5)); game.menus.clear(); if (game.hill.resort.s.phase === 'before') try { game.hill.resort.startSeason(); } catch (e) { fault(e); }
      game.at = -2; game.folk.all[0].sim.place(-30, 200, 0); await play(9, () => { pad.axes = [R() * 2 - 1, R() * 2 - 1, 0, 0]; set(3, 0); });
      off();
      const people = game.hill.life.people.length, cars = game.hill.life.cars.length, open = game.hill.resort.open.length;
      // keep it and bring it back: nothing may change
      const look = () => JSON.stringify([Math.round(game.hill.resort.cash), game.hill.resort.s.guns.length, game.machines.map((m) => [m.id, m.body.p.x.toFixed(1), m.body.p.z.toFixed(1)]), game.clock.day, game.clock.hour.toFixed(2)]);
      await nap(); const a = look(), m0 = game.world.snow.mass(); try { if (!(await game.save('2', true, false))) fault('save said no'); await game.loadSlot('2'); await nap(); game.menus.clear(); } catch (e) { fault(e); }
      const b = look(), m1 = game.world.snow.mass(); if (Math.abs(m1 / m0 - 1) > 0.004) out.diff.push(`day ${d}: snow ${m0.toFixed(0)} to ${m1.toFixed(0)} t`);
      if (d === 1) { await game.save('2', true, false); await game.loadSlot('2'); await nap(); game.menus.clear(); const m2 = game.world.snow.mass(); if (Math.abs(m2 / m1 - 1) > 1e-5) out.diff.push(`a second save moved the snow from ${m1.toFixed(0)} to ${m2.toFixed(0)} t`); }
      if (a !== b) out.diff.push(`day ${d}: ${a} / ${b}`.slice(0, 400));
      for (const m of game.machines) { const y = game.world.snow.height(m.body.p.x, m.body.p.z), up = m.body.p.y - y; if (!(up > -1 && up < 3)) fault(`${m.id} is ${up.toFixed(1)} m off the snow`); }
      window.gc?.(); ms.sort((x, y) => x - y); let nodes = 0; game.world.scene.traverse(() => nodes++);
      out.rows.push({ day: game.clock.day, heap: Math.round(performance.memory.usedJSHeapSize / 1e6), tiles: game.world.snow.fine.tiles.size, mid: +ms[ms.length >> 1].toFixed(1), p99: +ms[Math.floor(ms.length * 0.99)].toFixed(1), top: Math.round(ms.at(-1)), nodes, tex: game.renderer.info.memory.textures, geo: game.renderer.info.memory.geometries, people, cars, open, saved: game.machines.reduce((n, m) => n + m.rescued, 0) });
    }
    return out;
  }, [days, seed]);
  for (const o of r.rows) console.log('    ', JSON.stringify(o));
  const half = r.rows.slice(1), A = half[0], Z = half.at(-1);
  ok(!Object.keys(r.errs).length, 'no faults', JSON.stringify(r.errs).slice(0, 900)); ok(!r.diff.length, 'every save came back the same', r.diff.slice(0, 2).join('\n'));
  ok(Z.heap < A.heap * 1.25 + 40, 'memory holds steady', A.heap, 'to', Z.heap, 'MB'); ok(Z.mid < A.mid * 1.6 + 1, 'work per frame holds steady', A.mid, 'to', Z.mid, 'ms'); ok(Z.nodes <= A.nodes + 12 && Z.tex <= A.tex + 4 && Z.geo <= A.geo + 12, 'nothing piles up in the scene');
  ok(Math.max(...r.rows.map((o) => o.people)) > 5, 'guests came', r.rows.map((o) => o.people).join());
  ok(Z.saved === 0, 'nothing had to be dug out', Z.saved);
  console.log('logs', g.logs.slice(0, 6).join(' ') || 'clean', '| failures', bad); await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 700)); process.exit(1); });
