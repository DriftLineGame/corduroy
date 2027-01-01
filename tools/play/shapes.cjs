// Compares what is drawn at bumper height with what is solid, for the base, both ends of the lift and every machine.
// node tools/play/shapes.cjs   Prints holes (drawn, not solid) and ghosts (solid, nothing drawn), in metres.
(async () => {
  const g = await require('./pad.cjs')({ size: '320x180', preset: 'low', query: 'webgl&test&lite' });
  await g.toTitle();
  const out = await g.ev(async () => {
    game.menus.clear(); await game.found('1', 'normal', {}, false, 7);
    const THREE = await import('/node_modules/.vite/deps/three_webgpu.js'), { makeMachine } = await import('/src/sim/machines.ts'), C = 0.1, res = [];
    const V = THREE.Vector3, a = new V(), b = new V(), c = new V(), p = new V(), M = new THREE.Matrix4(), key = (i, j) => i * 100003 + j;
    /** Every 10 cm cell touched by triangles between lo and hi metres over base(x, z). */
    const scan = (root, lo, hi, base, skip) => {
      const hit = new Map(); root.updateMatrixWorld(true);
      root.traverse((o) => {
        let up = o; while (up) { if (!up.visible) return; up = up.parent; } if (!o.isMesh || (o.layers.mask & 1) === 0 || skip(o)) return;
        const P = o.geometry.getAttribute('position'), I = o.geometry.index, n = I ? I.count : P.count, N = o.isInstancedMesh ? o.count : 1, name = `${o.name || o.parent?.name || ''}/${o.material?.name || ''}`;
        for (let k = 0; k < N; k++) {
          if (o.isInstancedMesh) { o.getMatrixAt(k, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
          for (let t = 0; t < n; t += 3) {
            a.fromBufferAttribute(P, I ? I.getX(t) : t).applyMatrix4(M); b.fromBufferAttribute(P, I ? I.getX(t + 1) : t + 1).applyMatrix4(M); c.fromBufferAttribute(P, I ? I.getX(t + 2) : t + 2).applyMatrix4(M);
            const g0 = base(a.x, a.z); if (Math.max(a.y, b.y, c.y) < g0 + lo || Math.min(a.y, b.y, c.y) > g0 + hi) continue;
            const s = Math.min(160, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / 0.07));
            for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) { p.copy(a).multiplyScalar((s - u - v) / (s || 1)).addScaledVector(b, u / (s || 1)).addScaledVector(c, v / (s || 1)); if (!s) p.copy(a); if (p.y < g0 + lo || p.y > g0 + hi) continue; const q = key(Math.round(p.x / C) + 20000, Math.round(p.z / C) + 20000); if (!hit.has(q)) hit.set(q, name); }
          }
        }
      });
      return hit;
    };
    const solid = (posts, walls) => (x, z) => { let d = 9; for (const o of posts) d = Math.min(d, Math.hypot(x - o.x, z - o.z) - o.r); for (const w of walls) { const s = Math.sin(w.rot), k = Math.cos(w.rot), dx = x - w.x, dz = z - w.z, lx = Math.abs(dx * k - dz * s) - w.w / 2, lz = Math.abs(dx * s + dz * k) - w.d / 2; d = Math.min(d, Math.max(lx, lz) < 0 ? Math.max(lx, lz) : Math.hypot(Math.max(0, lx), Math.max(0, lz))); } return d; };
    /** Group cells that touch and describe each patch over a size. */
    const patches = (cells, least) => { const left = new Map(cells), got = []; for (const [q0] of cells) { if (!left.has(q0)) continue; const todo = [q0], names = {}; let n = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; while (todo.length) { const q = todo.pop(); if (!left.has(q)) continue; names[left.get(q)] = (names[left.get(q)] ?? 0) + 1; left.delete(q); n++; const i = Math.floor(q / 100003), j = q - i * 100003, x = (i - 20000) * C, z = (j - 20000) * C; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); for (let e = -2; e <= 2; e++) for (let f = -2; f <= 2; f++) todo.push(key(i + e, j + f)); } if (n >= least) got.push(`${n} cells x ${x0.toFixed(1)}..${x1.toFixed(1)} z ${z0.toFixed(1)}..${z1.toFixed(1)} ${Object.entries(names).sort((u, v) => v[1] - u[1]).slice(0, 2).map((e) => e[0]).join(' ')}`); } return got; };
    const check = (who, hit, d, range, tol) => {
      const holes = new Map(), ghosts = new Map(), near = new Set();
      for (const [q, n] of hit) { const i = Math.floor(q / 100003), j = q - i * 100003; if (d((i - 20000) * C, (j - 20000) * C) > tol) holes.set(q, n); for (let e = -3; e <= 3; e++) for (let f = -3; f <= 3; f++) near.add(key(i + e, j + f)); }
      // only the rim of a solid can be a ghost: the inside of a house is meant to be solid
      for (const [x0, x1, z0, z1] of range) for (let x = x0; x <= x1; x += C) for (let z = z0; z <= z1; z += C) { const s = d(x, z), q = key(Math.round(x / C) + 20000, Math.round(z / C) + 20000); if (s < -0.02 && s > -0.14 && !near.has(q)) ghosts.set(q, ''); }
      for (const t of patches(holes, 3)) res.push(`${who} HOLE  ${t}`); for (const t of patches(ghosts, 4)) res.push(`${who} GHOST ${t}`);
    };
    const B = game.world.base, T = game.world.terrain, chairs = new Set([...B.chairs.near, ...B.chairs.far]);
    const S = B.line.supports, e = S[S.length - 1], r = [[-75, 145, 160, 285], [e.x - 14, e.x + 14, e.z - 14, e.z + 14]];
    const inR = (x, z) => r.some(([a, b, c, d]) => x > a && x < b && z > c && z < d); void inR;
    check('base', scan(B.group, 0.5, 1.9, (x, z) => T.height(x, z), (o) => chairs.has(o)), solid(B.posts, B.walls), r, 0.12);
    for (const [model, like] of [['cat'], ['cat2'], ['cat3'], ['mulcher'], ['truck'], ['truck2'], ['sled']]) {
      const k = game.hill.addMachine ? null : null; void k; void like;
      const m = makeMachine(game.world.snow, 'x', model), { SnowcatModel } = await import('/src/vehicles/snowcatmodel.ts'), { TruckModel } = await import('/src/vehicles/truckmodel.ts'), sm = await import('/src/vehicles/sledmodel.ts');
      const v = model === 'sled' ? await Object.values(sm).find((x) => x.create).create() : model.startsWith('truck') ? await TruckModel.create(model) : await SnowcatModel.create(model);
      m.body.p.set(0, 0, 0); m.body.at(0, 0, 0, a); m.body.p.sub(a); m.blade.set = m.blade.goal = 0; if (m.tiller) m.tiller.drop = 1; v.sync(m, 0.016, 0); m.body.at(0, 0, 0, a);
      const hit = scan(v.root, 0.25, 1.6, () => 0, (o) => /glass/.test(o.material?.name ?? '')); check(model, hit, solid([], m.solids()), [[-8, 8, -8, 8]], 0.13);
    }
    return res;
  });
  console.log(out.join('\n') || 'every shape fits'); console.log(g.logs.slice(0, 3).join('\n'));
  await g.close();
})().catch((e) => { console.log('ERR', String(e.stack).slice(0, 900)); process.exit(1); });
