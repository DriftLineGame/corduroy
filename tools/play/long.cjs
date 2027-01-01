// A hill that has been groomed for hours: as much close-up snow as the game can hold, then more work on top. node tools/play/long.cjs
let bad = 0; const ok = (c, ...t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', ...t); };
(async () => {
  const g = await require('./pad.cjs')({ query: 'webgl&test&lite', preset: 'low' });
  await g.toTitle(); await g.ev(() => { game.menus.clear(); return game.found('3', 'normal', {}, false, 7); }); await g.frames(3);
  const r = await g.ev(async () => {
    const F = game.world.snow.fine, out = { errs: [], slow: [] };
    for (let j = 300; F.tiles.size < 1595; j += 32) for (let i = 300; i < 3600 && F.tiles.size < 1595; i += 32) for (let b = 0; b < 32; b += 4) for (let a = 0; a < 32; a += 4) { F.set(i + a, j + b, 0.05, 0.03); F.carry(i + a, j + b, 17); }
    game.thumb = () => ''; // drawn in software here, which takes seconds
    const t0 = performance.now(); F.settle(); out.lay = performance.now() - t0; out.start = F.tiles.size;
    window.requestAnimationFrame = () => 0;
    const m = game.machines[0], B = pad.buttons[7]; let far = 0; game.at = 0; m.tiller.on = true; m.blade.goal = m.blade.set = 0.13;
    const end = performance.now() + 50000;
    // groom down Lantern through the real game loop, a fresh stripe each time
    for (const off of [-10, -2, 6, 12]) {
      dev.put(game, 'green', 4, off); m.hand = false; let px = m.body.p.x, pz = m.body.p.z;
      for (let k = 0; k < 30 * 40 && performance.now() < end; k++) {
        B.pressed = true; B.value = 0.8;
        const t = performance.now();
        try { game.input.poll(1 / 30); game.play(1 / 30); game.place(1 / 30); game.world.fine.update(game.renderer, m.body.p.x, m.body.p.z); } catch (e) { if (out.errs.length < 3) out.errs.push(String(e.stack).slice(0, 200)); }
        out.slow.push(performance.now() - t); far += Math.hypot(m.body.p.x - px, m.body.p.z - pz); px = m.body.p.x; pz = m.body.p.z;
        if (k % 300 === 0) await new Promise((d) => setTimeout(d, 0));
      }
    }
    B.pressed = false; B.value = 0;
    out.slow.sort((a, b) => a - b); out.n = out.slow.length; out.mid = out.slow[out.n >> 1]; out.p99 = out.slow[Math.floor(out.n * 0.99)]; out.top = out.slow.slice(-6).map((v) => Math.round(v)); delete out.slow;
    // then whole passes with the autopilot, top to bottom
    B.pressed = false; B.value = 0;
    for (const off of [-12, -4, 4, 12]) { dev.put(game, 'green', 4, off); m.hand = false; m.tiller.on = true; try { far += dev.drive(game, 'green', 200, off); } catch (e) { out.errs.push(String(e.stack).slice(0, 200)); } }
    out.far = far; out.tiles = F.tiles.size; out.tall = game.world.snow.depth.reduce((a, b) => Math.max(a, b), 0);
    // a save hurt by the old fault
    const s = game.world.snow, k = 300 * 1153 + 500; s.depth[k] = 1403; s.density[k] = 60; while (game.busy) await new Promise((d) => setTimeout(d, 50)); out.saved = await game.save('1', true, false); await game.loadSlot('1'); out.mended = s.depth[k];
    return out;
  });
  ok(!r.errs.length, 'no faults in', r.n, 'frames', r.errs.join(' | ')); ok(r.far > 1500, `groomed ${r.far.toFixed(0)} m past the limit`); ok(r.tiles <= 1600, 'tiles', r.tiles); ok(r.tall < 8, 'no towers of snow, tallest', r.tall.toFixed(1)); ok(r.mended < 4, 'a hurt save is mended', r.mended.toFixed(2));
  ok(r.top.at(-1) < 300, 'no long pause', r.top.at(-1), 'ms'); console.log(`frame work: middle ${r.mid.toFixed(1)} ms, 99% ${r.p99.toFixed(1)}, slowest ${r.top.join(', ')}; laying ${r.start} tiles to rest ${r.lay.toFixed(0)}`, '| logs', g.logs.slice(0, 4).join() || 'clean', '| failures', bad); await g.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 500)); process.exit(1); });
