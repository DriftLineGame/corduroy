// Plays roughly at random, faster than real time, looking for errors, bad numbers and leaks: node tools/play/soak.cjs [seed] [minutes]
(async () => {
  const seed = Number(process.argv[2] || 1), mins = Number(process.argv[3] || 12);
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', preset: 'low' });
  await g.toTitle(); await g.start();
  const r = await g.ev(async ([seed, mins]) => {
    let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [], bad = {}, B = pad.buttons, set = (i, v) => { B[i].pressed = v > 0.1; B[i].value = v; };
    window.requestAnimationFrame = () => 0; // the test takes over the clock
    const note = (k) => { bad[k] = (bad[k] || 0) + 1; }, end = performance.now() + 75000; let t = 0, falls = 0, down = false, ski = 0;
    for (let k = 0; t < mins * 60 && performance.now() < end; k++) {
      if (k % 25 === 0) { pad.axes = [R() < 0.35 ? 0 : R() * 2 - 1, R() < 0.6 ? 0 : R() * 2 - 1, R() < 0.8 ? 0 : R() * 2 - 1, 0]; set(7, R() < 0.75 ? R() : 0); set(6, R() < 0.12 ? R() : 0); for (const b of [0, 2]) set(b, R() < 0.2 ? 1 : 0); set(1, 0); for (const b of [12, 13, 14, 15]) set(b, R() < 0.1 ? 1 : 0); set(11, R() < 0.06 ? 1 : 0); set(5, R() < 0.02 ? 1 : 0); }
      if (k % 25 === 3) { set(5, 0); set(11, 0); }
      try { game.input.poll(1 / 30); if (game.menus.open) game.menus.clear(); game.play(1 / 30); game.place(1 / 30); game.fade(1 / 30); game.hear(1 / 30); } catch (e) { note(String(e.stack).slice(0, 300)); }
      t += 1 / 30;
      const w = game.who; if (w?.ski) { ski += 1 / 30; const d = w.ski.down >= 0; if (d && !down) falls++; down = d; }
      if (k % 30 === 0) {
        const c = game.camera; for (const v of [c.position.x, c.position.y, c.position.z, c.quaternion.x, ...game.machines.flatMap((m) => [m.body.p.x, m.body.p.y, m.body.p.z]), ...game.folk.all.flatMap((p) => [p.sim.p.x, p.sim.p.y, p.sim.p.z])]) if (!Number.isFinite(v)) note('not a number');
        for (const p of game.folk.all) if (Math.abs(p.sim.p.y - game.world.snow.height(p.sim.p.x, p.sim.p.z)) > 12) note('person far from the snow');
        for (const m of game.machines) {
          // no part of a machine deep in the snow, and none of it inside a building
          const b = m.body, V = b.p.constructor, q = new V(); let deep = 0, n = 0; if (b.up.y > 0.7) for (const c of b.spec.contacts) if (c.unit >= 0) { b.at(c.x, c.y, c.z, q); deep += game.world.snow.height(q.x, q.z) - q.y; n++; }
          if (n && deep / n > 0.4) { note(`${m.id} sunk in`); if (!window.sunk) window.sunk = `${m.id} ${(deep / n).toFixed(2)} at ${b.p.x.toFixed(0)},${b.p.z.toFixed(0)} up ${b.up.y.toFixed(2)} speed ${m.speed.toFixed(1)} up-speed ${b.v.y.toFixed(1)}`; }
          if (m.rescued) { note(`${m.id} dug out ${m.caught}`); m.rescued = 0; }
          for (const w of game.ob.walls) { const k = Math.cos(w.rot), s = Math.sin(w.rot), x = b.p.x - w.x, z = b.p.z - w.z; if (w.w > 2 && w.d > 2 && Math.abs(x * k - z * s) < w.w / 2 && Math.abs(x * s + z * k) < w.d / 2) note(`${m.id} inside a wall at ${w.x.toFixed(0)},${w.z.toFixed(0)}`); }
        }
        for (const m of game.machines) if (Math.abs(m.body.p.y - game.world.snow.height(m.body.p.x, m.body.p.z)) > 6) note(m.id + ' far from the snow');
      }
      if (k % 3000 === 0) { out.push(`${Math.round(t / 60)} min: heap ${Math.round(performance.memory.usedJSHeapSize / 1e6)} MB`); await new Promise((r) => setTimeout(r, 0)); }
    }
    if (window.sunk) bad.first = window.sunk; return { out, bad, mins: t / 60, falls, ski: ski / 60 };
  }, [seed, mins]);
  console.log(r.out.join('; ')); console.log(`played ${r.mins.toFixed(1)} min; ${r.falls} falls in ${r.ski.toFixed(1)} min on snow; problems ${JSON.stringify(r.bad, null, 1)}`); console.log('logs', g.logs.slice(0, 6).join(' ') || 'clean');
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
