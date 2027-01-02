import { beforeEach, describe, expect, it } from 'vitest';
import { begin, hill, playDay } from './helpers';
import { CHEFS, DISH, DISHES, DOCK, DROP, STUFF, STUFFS, type Pallet } from '../src/resort/food';
import { PalletWork } from '../src/sim/pallet';
import { Forklift } from '../src/sim/machines';
import { CHAIRS, CLERK, COUNTER, DOOR_IN, HALL, LINE, TABLES, hallSolids, spot } from '../src/world/hallplan';

const H = hill(), R = H.resort;
beforeEach(() => begin(H, 7, 'normal'));
const cover = () => { for (const k of H.scores.list('green')) { H.snow.depth[k] = 0.8; H.snow.density[k] = 420; H.snow.surface[k] = H.terrain.h[k] + 0.8; } H.snow.version++; };
const open = () => { cover(); R.until(24 * 3 + 6); cover(); expect(R.startSeason()).toBe(''); };

describe('the food court', () => {
  it('is closed until there is a chef, and needs food after that', () => {
    expect(R.food.open).toBe(false); expect(R.food.state).toContain('chef');
    R.food.hire('sandhu'); expect(R.food.open).toBe(false);
    for (const u of STUFFS) R.food.k.stock[u] = 50;
    expect(R.food.open).toBe(true); R.food.letGo(); expect(R.food.open).toBe(false);
  });
  it('asks for exactly what is missing, and nothing once it has it', () => {
    R.food.hire('sandhu'); const need = R.food.needs(), use = R.food.use();
    for (const u of STUFFS) { const got = (need[u] ?? 0) * STUFF[u].pack; expect(got, u).toBeGreaterThanOrEqual(use[u]); expect(got, u).toBeLessThan(use[u] * 1.12 + STUFF[u].pack); R.food.k.stock[u] = got; }
    expect(R.food.needs()).toEqual({});
    // dishes off the menu need nothing
    for (const u of STUFFS) R.food.k.stock[u] = 0; R.food.k.menu.fries.on = false; expect(R.food.needs().potato).toBeUndefined();
  });
  it('brings an order the next morning, and the kitchen has it once it is at the door', () => {
    R.until(30); R.food.hire('marlow'); const list = { ...R.food.k.list!.cases }, cost = R.food.cost(list), cash = R.cash;
    expect(R.food.order()).toBe(''); expect(R.cash).toBeCloseTo(cash - cost); expect(R.food.k.pallets).toHaveLength(0);
    R.until((R.day + 1) * 24 + 8); const p = R.food.k.pallets[0]; expect(p).toBeTruthy(); expect(Math.hypot(p.x - DROP.x, p.z - DROP.z)).toBeLessThan(0.1);
    expect(R.food.take(p.id)).toBe(false); // still at the drop-off
    p.x = DOCK.x; p.z = DOCK.z; expect(R.food.take(p.id)).toBe(true); expect(R.food.k.pallets).toHaveLength(0);
    for (const u of STUFFS) expect(R.food.k.stock[u]).toBe((list[u] ?? 0) * STUFF[u].pack);
    expect(R.food.open).toBe(true);
  });
  it('feeds guests, earns money and sends a new list every week', () => {
    open(); R.food.hire('teo'); for (const u of STUFFS) R.food.k.stock[u] = 4000; R.food.k.list = null;
    for (let d = 0; d < 8; d++) { cover(); playDay(H); if (R.food.k.last) break; }
    const W = R.food.k.last ?? R.food.k.week; expect(W.served).toBeGreaterThan(40); expect(W.took).toBeGreaterThan(300);
    for (const u of ['beef', 'cocoa', 'potato'] as const) expect(R.food.k.stock[u]).toBeLessThan(4000);
  }, 60000);
  it('sells less, and annoys people, when it is dear', () => {
    R.food.hire('sandhu'); let x = 1; const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const day = (k: number) => { for (const d of DISHES) R.food.price(d, DISH[d].fair * k); for (const u of STUFFS) R.food.k.stock[u] = 9999; let n = 0, ratio = 0, took = 0; for (let i = 0; i < 600; i++) { const q = R.food.serve(r); n += q.got; took += q.paid; ratio += q.ratio; } return { n, took, ratio: ratio / 600 }; };
    const fair = day(1), dear = day(1.7), cheap = day(0.5);
    expect(dear.n).toBeLessThan(fair.n * 0.6); expect(dear.took).toBeLessThan(fair.took); expect(cheap.took).toBeLessThan(fair.took); expect(dear.ratio).toBeGreaterThan(1.3);
  });
  it('survives a save, and gives older worlds a forklift and an empty kitchen', () => {
    R.until(30); R.food.hire('marlow'); R.food.price('burger', 17); R.food.order(); const a = JSON.parse(JSON.stringify(R.save())) as any;
    begin(H, 3, 'normal'); R.load(a); expect(R.food.k.chef).toBe('marlow'); expect(R.food.k.menu.burger.price).toBe(17); expect(R.food.k.coming).toHaveLength(1);
    delete a.s.food; a.s.rigs = a.s.rigs.filter((m: any) => m.model !== 'forklift'); R.load(a); expect(R.food.k.chef).toBe(''); expect(R.s.rigs.filter((m) => m.model === 'forklift')).toHaveLength(1);
    expect(CHEFS.length).toBe(3);
  });
});

describe('the forklift and a pallet', () => {
  it('slides its forks in, lifts, carries and sets it down', () => {
    const f = new Forklift(H.snow), W = new PalletWork(), p: Pallet = { id: 'a', x: DROP.x, z: DROP.z, yaw: DROP.yaw, cases: {} }, g = (x: number, z: number) => H.snow.height(x, z);
    f.place(p.x - 6, p.z, Math.PI / 2); f.settle(); f.hand = false; let did = '';
    const run = (s: number, c: Partial<typeof f.controls>) => { Object.assign(f.controls, { throttle: 0, brake: 0, steer: 0, lift: 0 }, c); for (let i = 0; i < s * 120; i++) { f.step(1 / 120); f.collide([], W.held ? [] : [W.wall(p, f)]); if (i % 2) did = W.update(f, [p], g) || did; } };
    for (let i = 0; i < 40 && f.body.p.x < p.x - 1.75; i++) run(0.25, { throttle: 0.5 });
    f.hand = true; run(0.6, {}); expect(f.body.p.x).toBeGreaterThan(p.x - 2.1); expect(W.held).toBe('');
    run(0.6, { lift: 1 }); expect(did).toBe('up'); expect(W.held).toBe('a'); expect(f.cargo).toBeGreaterThan(300);
    f.hand = false; const was = p.x; run(4, { throttle: 0.6 }); expect(p.x).toBeGreaterThan(was + 3); expect(W.up).toBeGreaterThan(0.1);
    f.hand = true; run(3, { lift: -1 }); expect(did).toBe('down'); expect(W.held).toBe(''); expect(f.cargo).toBe(0);
    // and it backs out without dragging it along
    f.hand = false; const at = p.x; run(3, { brake: 0.6 }); expect(p.x).toBe(at); expect(f.body.p.x).toBeLessThan(at - 2.3);
  }, 30000);
  it('stops against a pallet with its forks up', () => {
    const f = new Forklift(H.snow), W = new PalletWork(), p = { id: 'a', x: DROP.x, z: DROP.z, yaw: DROP.yaw }; f.place(p.x - 5, p.z, Math.PI / 2); f.settle(); f.hand = false; f.forks = 0.3;
    f.controls.throttle = 0.6; for (let i = 0; i < 720; i++) { f.step(1 / 120); f.collide([], [W.wall(p, f)]); }
    expect(f.body.p.x).toBeLessThan(p.x - 2.2);
  });
});

describe('the room', () => {
  const free = (x: number, f: number, r = 0.28) => { const [a, b] = spot(x, f); return !hallSolids.walls.some((w) => Math.abs(a - w.x) < w.w / 2 + r && Math.abs(b - w.z) < w.d / 2 + r) && !hallSolids.posts.some((q) => Math.hypot(q.x - a, q.z - b) < q.r + r); };
  it('leaves room to walk from the door to the counter and to every table', () => {
    for (let f = DOOR_IN.f; f > -1.1; f -= 0.1) expect(free(DOOR_IN.x, f), `aisle at ${f}`).toBe(true);
    for (let x = COUNTER.x0; x < COUNTER.x1; x += 0.1) expect(free(x, -1.2), `counter at ${x}`).toBe(true);
    for (let x = -4; x < 4; x += 0.1) expect(free(x, 2.05, 0.2), `between tables at ${x}`).toBe(true);
    expect(TABLES.length * 4).toBe(CHAIRS.length); expect(free(...CLERK, 0.2)).toBe(true);
    for (let i = 0; i < 8; i++) { const [x, f] = LINE(i); expect(Math.abs(x)).toBeLessThan(HALL.w); expect(f).toBeGreaterThan(COUNTER.f); }
  });
});
