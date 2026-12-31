// Watches guests buy tickets, walk the roped line and get on the lift. node tools/play/guests.cjs OUTDIR [base|top]
(async () => {
  const [out, part = 'base'] = process.argv.slice(2), g = await require('./pad.cjs')({ size: process.env.SIZE || '900x506', preset: process.env.PRESET || 'medium' }), bad = [];
  const ok = (v, ...m) => { console.log(v ? 'ok  ' : 'FAIL', ...m); if (!v) bad.push(m.join(' ')); };
  await g.toTitle();
  await g.ev(async () => {
    game.menus.clear(); await game.found('1', 'normal', {}, false, 7);
    const s = game.world.snow, R = game.hill.resort;
    window.good = () => { for (const m of ['lot', 'road']) for (const k of R[m]) { s.depth[k] = 0.05; s.density[k] = 400; s.touch(k); } for (const k of game.scores.list('green')) { if (s.depth[k] < 0.8) s.add(k, (0.9 - s.depth[k]) * 420 * 4, 420); s.till(k, 0.9, 0.95, 0.2); } };
    good(); game.skip(game.hoursTo(8)); game.menus.clear(); good(); R.startSeason(); game.skip(2.5); game.menus.clear(); good();
    window.run = (secs, each) => { const L = game.hill.life, b = game.world.base; for (let t = 0; t < secs; t += 1 / 30) { b.run(1 / 30, 2.3); L.update(1 / 30, game.camera.position, null); each?.(L, b, t); } };
    window.cam = (a) => { game.at = -1; game.fly.set(a); };
  });
  console.log('     guests on the hill', await g.ev(() => [game.hill.resort.onHill, game.hill.life.people.length, game.hill.resort.line].join()));
  const r = await g.ev(() => {
    const L = game.hill.life, out = { sat: 0, chairs: 0, sold: 0, gap: 0, jump: 0, seat: [], close: 0, most: 0, waited: 0 }, was = new Map(), at = new Map();
    // guests come from the lot as if it were a busy morning
    game.hill.life.most = 60; Object.defineProperty(game.hill.resort, 'onHill', { get: () => 60, configurable: true });
    const c = { p: game.camera.position.clone(), yaw: 0, d: 0, side: 1 }, hs = [], side = {};
    run(170, (l, b, t) => {
      if (Math.round(t * 30) % 45 === 0) for (let i = 0; i < b.chairCount; i++) { b.chair(i, c); if (c.side === 1 && (c.d < 7 || c.d > b.line.len - 7)) hs.push(+(c.p.y - 3.35 - game.world.snow.height(c.p.x, c.p.z)).toFixed(2)); }
      const tick = l.people.filter((o) => o.state === 'tickets').length; out.most = Math.max(out.most, tick);
      for (const o of l.people) {
        const w = was.get(o), p = at.get(o);
        if (w === 'load' && o.state === 'chair') out.sat++;
        if (w === 'tickets' && o.state === 'path') out.sold++;
        if (p && o.state !== 'chair' && w !== 'chair' && w === o.state && t > 1) { const v = Math.hypot(o.x - p[0], o.z - p[1]) * 30; side[o.state] = Math.max(side[o.state] ?? 0, +v.toFixed(1)); if (o.state !== 'ski') out.jump = Math.max(out.jump, v); }
        if (o.state === 'load') out.waited = Math.max(out.waited, o.t);
        was.set(o, o.state); at.set(o, [o.x, o.z]);
      }
    });
    out.fast = side; out.seat = [Math.min(...hs), Math.max(...hs)]; out.line = l0(L); function l0(q) { return q.people.filter((o) => o.state === 'line').length; }
    // how close two people waiting in the line get
    const W = L.people.filter((o) => ['line', 'tickets'].includes(o.state)); out.close = 9; for (const a of W) for (const d of W) if (a !== d) out.close = Math.min(out.close, Math.hypot(a.x - d.x, a.z - d.z));
    return out;
  });
  console.log('    ', JSON.stringify(r));
  ok(r.sold > 12, 'tickets sold at the windows:', r.sold); ok(r.sat > 14, 'sat down on the lift:', r.sat); ok(r.seat.every((q) => q > 0.35 && q < 0.6), 'seats pass at knee height:', r.seat.join()); ok(r.jump < 8.3 && r.fast.ski < 26, 'nobody jumps about, fastest', r.jump.toFixed(1), 'm/s'); ok(r.close > 0.55, 'people in line stand apart:', r.close.toFixed(2), 'm');
  const V = part === 'base' ? { 1: [-29, 2.6, 199, -0.12, -0.05], 2: [-29.5, 1.9, 159.5, -2.35, -0.02], 3: [-19, 2.0, 204, -2.5, -0.03], 4: [-14, 5.5, 194, 0.55, -0.12] } : { 1: [-20.6, 1.6, -262, -2.6, 0.12], 2: [-22, 5.5, -272, -2.4, -0.15], 3: [-28, 9, 120, -0.6, 0.1], 4: [-27.2, 1.4, 158.2, -1.9, -0.04] };
  for (const [k, v] of Object.entries(V)) { await g.ev((a) => { const y = game.world.snow.height(a[0], a[2]); cam([a[0], y + a[1], a[2], a[3], a[4]]); }, v); await g.p.waitForTimeout(250); await g.shot(`${out}/${part}-${k}.jpg`); }
  console.log('logs', g.logs.length ? g.logs.slice(0, 5) : 'clean', '| failures', bad.length); await g.close();
})();
