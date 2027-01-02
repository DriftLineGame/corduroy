import { beforeEach, expect, it } from 'vitest';
import { FEATURE, KINDS, LINES, PARK, PRESETS, dimsOf, fit, isJump, parkFun, ride, spec, wanted, placeFor, shape, shapeOf, wearPark, type Feature, type FeatureKind, type Park } from '../src/resort/park';
import { Skier } from '../src/sim/skier';
import { slidesOf } from '../src/sim/slide';
import { PATHS } from '../src/world/layout';
import { begin, hill } from './helpers';

const H = hill(), R = H.resort, g = H.snow, P = PATHS.green;
const spot = (m: number) => { let i = 0; while (P.s[i] < m) i++; return [P.x[i], P.z[i]] as const; };
/** A run with 90 cm of groomed snow and money in the bank. */
beforeEach(() => { begin(H, 4, 'normal'); for (const k of H.scores.list('green')) g.add(k, Math.max(0, 0.9 - g.depth[k]) * 4 * 420, 420); H.trails.groom('green', 0, 1, 1); R.book.put(0, 'Loan', 100000); });
const put = (kind: FeatureKind, m: number): Feature => { const [x, z] = spot(m), no = R.addFeature(kind, x, z); expect(no).toBe(''); return R.s.park!.items.at(-1)!; };

it('is bought, filled and taken down through the ledger', () => {
  const c = R.cash; expect(R.addFeature('box', 0, 0)).not.toBe('');
  expect(R.buyPark('green')).toBe(''); const b = put('box', 90); expect(c - R.cash).toBe(PARK.buy + FEATURE.box.buy);
  const [x, z] = spot(96); expect(R.addFeature('rail', x, z)).toMatch(/Too close/); expect(R.addFeature('rail', 20, 190)).toMatch(/stand on/);
  // another run can become the main one, and what stands stays where it is
  expect(R.buyPark('blue')).toBe(''); expect(b.run).toBe('green'); expect(R.funs.green).toBeGreaterThan(0); expect(R.funs.blue).toBeUndefined();
  R.dropFeature(b.uid); expect(R.cash).toBe(c - PARK.buy - FEATURE.box.buy / 2); expect(R.book.balanced).toBe(true);
});
it('builds jumps from the snow beside them and makes none', () => {
  R.buyPark('green');
  for (const [k, m] of [['small', 120], ['big', 190]] as [FeatureKind, number][]) {
    const o = put(k, m), before = g.mass(), s0 = shapeOf(g, o); expect(s0).toBeLessThan(0.25);
    const done = shape(g, o); console.log(k, s0.toFixed(2), '->', shapeOf(g, o).toFixed(2), 'moved', done.toFixed(2)); expect(shapeOf(g, o)).toBeGreaterThan(0.85); expect(Math.abs(g.mass() - before)).toBeLessThan(0.05);
  }
  // half the work gives a half built jump, and thin snow cannot make one
  const o = put('small', 260); shape(g, o, 0.45); expect(shapeOf(g, o)).toBeGreaterThan(0.3); expect(shapeOf(g, o)).toBeLessThan(0.8);
  begin(H, 4, 'normal'); R.buyPark('green'); for (const k of H.scores.list('green')) { g.depth[k] = 0.32; g.density[k] = 420; } const t = put('big', 190); expect(R.reshape(t.uid)).toMatch(/too little snow/); expect(shapeOf(g, t)).toBeLessThan(0.6);
  for (const k of H.scores.list('green')) expect(g.depth[k]).toBeGreaterThan(0.2);
});
it('reaches full shape in three presses at any snow depth, and pressing again never spoils it', () => {
  for (const deep of [0.7, 0.9, 1.4]) for (const kind of ['small', 'big'] as FeatureKind[]) {
    begin(H, 4, 'normal'); for (const k of H.scores.list('green')) g.add(k, Math.max(0, deep - g.depth[k]) * 4 * 420, 420); H.trails.groom('green', 0, 1, 1); R.book.put(0, 'Loan', 100000); R.buyPark('green');
    const o = put(kind, 120), m = g.mass(), got: number[] = [];
    for (let i = 0; i < 6; i++) { const v = shapeOf(g, o); R.reshape(o.uid, v > 0.7 ? 1 : 0.5); got.push(shapeOf(g, o)); }
    console.log(kind, deep, got.map((v) => (v * 100).toFixed(0)).join(' '));
    expect(got[2]).toBeGreaterThan(0.97); expect(Math.min(...got.slice(2))).toBeGreaterThan(0.97); expect(Math.abs(g.mass() - m)).toBeLessThan(0.05);
  }
}, 30000);
it('counts snow pushed there by a blade', () => {
  R.buyPark('green'); const o = put('small', 120), s0 = shapeOf(g, o);
  for (let q = 0; q < 60; q++) { const s = -8 + (q % 10) * 1.0, w = -2 + Math.floor(q / 10) * 0.8; g.add(g.index(o.x + Math.sin(o.yaw) * s + Math.cos(o.yaw) * w, o.z + Math.cos(o.yaw) * s - Math.sin(o.yaw) * w), 300 * (0.2 + (s + 8) / 8), 440); }
  expect(shapeOf(g, o)).toBeGreaterThan(s0 + 0.25);
});
it('wears out under riders until someone reshapes it', () => {
  R.buyPark('green'); const p = R.s.park as Park; put('small', 110); put('box', 150); put('rail', 185); put('big', 240); for (const o of p.items) shape(g, o);
  const best = parkFun(g, p), m = g.mass(); for (let i = 0; i < 40; i++) wearPark(g, p, 25);
  console.log('fun', best.toFixed(2), 'worn', parkFun(g, p).toFixed(2), p.items.map((o) => shapeOf(g, o).toFixed(2)).join()); expect(parkFun(g, p)).toBeLessThan(best * 0.5); expect(Math.abs(g.mass() - m)).toBeLessThan(0.1);
  for (const o of p.items) shape(g, o); expect(parkFun(g, p)).toBeGreaterThan(best * 0.85);
});
it('throws a skier into the air off a jump, and carries one along a box', () => {
  R.buyPark('green'); const j = put('small', 120), b = put('box', 170), r = put('kink', 215); shape(g, j);
  const air = (o: Feature, from: number, v: number, pop = false) => {
    const s = new Skier(g, 'ski'); s.slides = slidesOf(R.s.park!.items); for (const q of s.slides) q.rest(g);
    s.place(o.x - Math.sin(o.yaw) * from, o.z - Math.cos(o.yaw) * from, o.yaw); s.v.set(Math.sin(o.yaw) * v, -0.2 * v, Math.cos(o.yaw) * v);
    let up = 0, on = 0, high = 0, crash = false; const tricks: string[] = [];
    for (let t = 0; t < 4; t += 1 / 120) { s.controls.jump = pop && t < 0.5; s.step(1 / 120, -4); if (s.air) up += 1 / 120; if (s.on) { on += 1 / 120; high = Math.max(high, s.p.y - g.height(s.p.x, s.p.z)); } for (const e of s.events) { if (e.type === 'crash') crash = true; if (e.trick) tricks.push(e.trick.name); } s.events.length = 0; }
    return { up, on, high, crash, tricks };
  };
  const a = air(j, 18, 11), c = air(b, 10, 8), d = air(r, 14, 9); console.log('jump', a, 'box', c, 'rail', d);
  // the same jump works wherever it stands, and at any sensible speed
  const all: number[] = []; for (const k of ['small', 'big'] as FeatureKind[]) for (const m of [70, 95, 260, 300]) { R.s.park!.items = R.s.park!.items.filter((q) => q !== j && q.kind !== 'small' && q.kind !== 'big'); const o = put(k, m); shape(g, o); for (const v of k === 'small' ? [8, 11, 14] : [11, 14]) { const q = air(o, 20, v); expect(q.crash).toBe(false); all.push(q.up); } all.push(-air(o, 20, 11, true).up); }
  console.log('air', all.map((q) => q.toFixed(2)).join(' ')); for (const q of all) expect(Math.abs(q)).toBeGreaterThan(0.3);
  expect(a.up).toBeGreaterThan(0.5); expect(a.crash).toBe(false);
  expect(c.on).toBeGreaterThan(0.5); expect(c.tricks.join()).toMatch(/on the box/); expect(c.crash).toBe(false);
  expect(d.on).toBeGreaterThan(0.7); expect(d.high).toBeGreaterThan(0.8); expect(d.crash).toBe(false);
});
it('brings young guests who write about it, and holds a contest that needs a park in shape', () => {
  R.buyPark('green'); for (const [k, m] of [['small', 100], ['box', 140], ['rail', 175], ['big', 235]] as [FeatureKind, number][]) put(k, m); for (const o of R.s.park!.items) R.reshape(o.uid);
  R.s.stars = 2.5; R.until(4 * 24 + 8); for (const o of R.s.park!.items) R.reshape(o.uid);
  const w = R.demand(), f = R.fun; R.fun = 0; expect(R.demand()).toBeLessThan(w); R.fun = f;
  R.startSeason(); let said = ''; for (let t = 4 * 24 + 8; t < 9 * 24; t += 1) { R.until(t); if (t % 24 === 7) for (const o of R.s.park!.items) R.reshape(o.uid); said += R.s.reviews.map((r) => r.text).join(); }
  expect(said).toMatch(/jumps are so good|terrain park around/);
  const run = (good: boolean) => { const at = (R.day + 1) * 24 + 9; R.s.event = { kind: 'contest', run: 'green', x: 0, z: 0, until: at, prize: 3000, state: 'on' }; R.until(at - 0.5); if (good) for (const o of R.s.park!.items) R.reshape(o.uid); else for (let i = 0; i < 4; i++) wearPark(g, R.s.park!, 200); const had = R.cash; R.until(at + 0.1); return R.cash - had; };
  const bad = run(false), good = run(true); console.log('contest', good, bad); expect(good - bad).toBeGreaterThan(2500);
  const s = JSON.parse(JSON.stringify(R.save())); R.fresh(1, 'normal'); expect(R.fun).toBe(0); R.load(s); expect(R.s.park!.items.length).toBe(4); expect(R.fun).toBeGreaterThan(0.2);
}, 60000);
it('can be reshaped by crew, once, for one payment', () => {
  R.buyPark('green'); put('small', 110); put('box', 160).set = 0.3; R.until(20);
  const c = R.cash; expect(R.assign('park', '', 'bram', 'cat')).toBe(''); const pay = R.s.jobs[0].pay; R.until(24.5);
  console.log('crew', pay, R.s.park!.items.map((o) => shapeOf(g, o).toFixed(2)).join()); expect(R.s.jobs.length).toBe(0); expect(shapeOf(g, R.s.park!.items[0])).toBeGreaterThan(0.6); expect(R.s.park!.items[1].set).toBe(1);
  expect(R.book.balanced).toBe(true); expect(c - R.cash).toBeGreaterThanOrEqual(pay);  expect(placeFor(R.s.park!, { kind: 'box' }, 0, 0).why).not.toBe('');
});

it('costs far less than it did, and more for more', () => {
  expect(PARK.buy).toBeLessThan(2000); const was = { small: 900, big: 1900, box: 1500, rail: 2800, kink: 5000 } as Record<string, number>;
  for (const k in was) expect(FEATURE[k as FeatureKind].buy).toBeLessThan(was[k] * 0.4);
  const at = (high: number) => spec({ kind: 'table', d: fit('table', { ...dimsOf('table'), high }) }).buy; expect(at(3)).toBeGreaterThan(at(1));
  // what stood before still has the same shape
  expect(wanted({ kind: 'small' }, 0, 0)).toBeCloseTo(1.3); expect(wanted({ kind: 'big' }, -6, 0)).toBeCloseTo(2.2 * Math.pow(0.5, 1.8)); expect(FEATURE.kink.deck).toEqual([[0, 0.45], [0.33, 0.45], [0.6, 1], [1, 0.45]]);
});
it('keeps every design inside what can be built, whatever it is given', () => {
  for (const k of KINDS) for (const v of [-50, 0, 1e6, NaN]) {
    const d = fit(k, { high: v, up: v, top: v, down: v, wide: v, kick: v, mid: v, end: v, arc: 0, side: v }), F = spec({ kind: k, d });
    for (const q of Object.values(d)) expect(Number.isFinite(q)).toBe(true);
    expect(F.buy).toBeGreaterThan(50); expect(F.buy).toBeLessThan(9000); expect(F.fun).toBeGreaterThan(0); expect(Number.isFinite(ride(F).v)).toBe(true); expect(F.up).toBeGreaterThan(1); expect(F.past).toBeGreaterThan(1);
  }
});
it('builds every ready-made design to full shape from the snow beside it', () => {
  const low: string[] = [];
  for (const D of PRESETS.filter((q) => isJump(q.kind))) {
    begin(H, 4, 'normal'); for (const k of H.scores.list('green')) g.add(k, Math.max(0, 1.2 - g.depth[k]) * 4 * 420, 420); H.trails.groom('green', 0, 1, 1); R.buyPark('green');
    const [x, z] = spot(150); expect(R.addFeature(D, x, z), D.name).toBe(''); const o = R.s.park!.items.at(-1)!, m = g.mass(); for (let i = 0; i < 3; i++) R.reshape(o.uid);
    if (shapeOf(g, o) < 0.95) low.push(`${D.name} ${shapeOf(g, o).toFixed(2)}`); expect(Math.abs(g.mass() - m)).toBeLessThan(0.05);
  }
  console.log('not full:', low.join()); expect(low.filter((q) => !/Huge|Big tabletop/.test(q))).toEqual([]);
}, 60000);
it('marks out a whole line that fits together, for the price it shows', () => {
  R.buyPark('green');
  for (const L of LINES) {
    R.s.park!.items = []; const c = R.cash, q = R.lineFor(L.id, 'green'); expect(q.items.length, L.name).toBe(q.all); expect(R.addLine(L.id, 'green')).toBe(''); expect(c - R.cash).toBe(q.cost);
    const I = R.s.park!.items; expect(new Set(I.map((o) => o.uid)).size).toBe(I.length); for (const o of I) expect(placeFor(R.s.park!, o, o.x, o.z, o.uid).why, `${L.name}: ${o.name}`).toBe('');
  }
  const { items, cost } = R.rough(), c = R.cash; expect(items.length).toBeGreaterThan(2); expect(R.buildAll()).toBe(''); expect(c - R.cash).toBe(cost); expect(R.rough().items.length).toBe(0); expect(R.book.balanced).toBe(true);
}, 30000);
it('changes what stands, keeps designs, and saves both', () => {
  R.buyPark('green'); const o = put('rail', 120), c = R.cash, D = { name: 'My rail', kind: 'rail' as FeatureKind, d: fit('rail', { ...dimsOf('rail'), up: 8, down: 8, mid: 1.2 }) };
  expect(R.editFeature(o.uid, D)).toBe(''); expect(c - R.cash).toBe(spec(D).buy - FEATURE.rail.buy); expect(spec(o).up).toBe(8);
  const back = R.cash; expect(R.editFeature(o.uid, { name: 'Box', kind: 'box', d: dimsOf('box') })).toBe(''); expect(R.cash).toBe(back); // cheaper: nothing comes back
  expect(R.saveDesign(D)).toBe(''); expect(R.saveDesign(D)).toBe(''); expect(R.s.designs!.length).toBe(1); for (let i = 0; i < 20; i++) R.saveDesign({ ...D, name: `n${i}` }); expect(R.s.designs!.length).toBe(PARK.saved);
  const s = JSON.parse(JSON.stringify(R.save())); s.s.designs[0].d.high = 900; R.fresh(1, 'normal'); R.load(s); expect(R.s.designs![0].d.high).toBe(1.2); expect(R.s.park!.items[0].name).toBe('Box'); R.dropDesign('My rail'); expect(R.s.designs!.some((q) => q.name === 'My rail')).toBe(false);
});
it('can be landed at the speed the designer shows, and steel carries you to its end', () => {
  const out: string[] = [], bad: string[] = [];
  for (const D of PRESETS) {
    begin(H, 4, 'normal'); for (const k of H.scores.list('green')) g.add(k, Math.max(0, 1.2 - g.depth[k]) * 4 * 420, 420); H.trails.groom('green', 0, 1, 1); R.buyPark('green'); const [x, z] = spot(160); R.addFeature(D, x, z); const o = R.s.park!.items.at(-1)!, F = spec(o), q = ride(F); for (let i = 0; i < 3; i++) R.reshape(o.uid);
    const s = new Skier(g, 'ski'), v = isJump(D.kind) ? q.from * 1.12 : 8, from = F.up + 2; s.slides = slidesOf(R.s.park!.items); for (const k of s.slides) k.rest(g);
    s.place(o.x - Math.sin(o.yaw) * from, o.z - Math.cos(o.yaw) * from, o.yaw); s.v.set(Math.sin(o.yaw) * v, -0.2 * v, Math.cos(o.yaw) * v); let up = 0, on = 0, crash = false;
    for (let t = 0; t < 4; t += 1 / 120) { s.step(1 / 120, -4); if (s.air) up += 1 / 120; if (s.on) on += 1 / 120; for (const e of s.events) if (e.type === 'crash') crash = true; s.events.length = 0; }
    out.push(`${D.name}: ${(v * 3.6).toFixed(0)} km/h air ${up.toFixed(2)} on ${on.toFixed(2)}${crash ? ' CRASH' : ''}`); if (crash || (isJump(D.kind) ? q.air > 0.6 && up < 0.3 : on < (F.up + F.down) / 8 * 0.5)) bad.push(out.at(-1)!);
  }
  console.log(out.join('\n')); expect(bad).toEqual([]);
}, 60000);
