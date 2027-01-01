import { STARTER } from '../src/resort/resort';
import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { GIFT } from '../src/resort/resort';
import { MIGRATE, VERSION, decode, encode, migrate, type Header } from '../src/game/save';
import { SnowGrid, packSnow, unpackSnow, RunScorer } from '../src/world/snow';
import { Truck } from '../src/sim/machines';
import { LOT } from '../src/world/layout';
import { StampLog, Stroke } from '../src/render/stamps';
import { parseSettings, DEFAULTS } from '../src/game/settings';
import { Clock, dateText, temperature, timeText } from '../src/game/clock';
import { Perf, pickPreset } from '../src/game/perf';

const head = (): Header => ({ format: 'corduroy', version: VERSION, name: 'T', slot: '2', saved: 1, playSeconds: 9, day: 14, hour: 6.5, speed: 12, cash: 0, stars: 0, camera: [1, 2, 3, 0, 0], current: 'fly', machines: [], cleared: 0, groomed: {}, jobs: { done: ['drive'], picked: 'lot' }, riders: { people: [], best: { trick: '', points: 0, runs: {} } }, resort: null });

describe('saves', () => {
  it('keeps the snow, grade and tool marks through a full round trip', async () => {
    const a = new SnowGrid(terrain), sc = new RunScorer(a);
    const cells = sc.list('green');
    for (let i = 0; i < 2600; i++) { a.till(cells[i], 0.9, 0.95, 0.3); if (i % 7 === 0) a.cut(cells[i], 0.05); }
    const log = new StampLog();
    log.add(-10.5, 20.25, -2.3, 20.3, -10.6, 21, -2.4, 21.1, Stroke.Tiller, -0.9, 12, 13);
    const m = log.pack();
    const file = await encode({ head: head(), blocks: { ...packSnow(a), marks: new Uint8Array(m.buffer) } });
    expect(file.length).toBeLessThan(6e6);
    const s = await decode(file), b = new SnowGrid(terrain);
    unpackSnow(b, s.blocks);
    const before = sc.score('green'), after = new RunScorer(b).score('green');
    expect(after.percent).toBeCloseTo(before.percent, 6);
    expect(after.grade).toBe(before.grade);
    let worst = 0;
    for (let k = 0; k < a.depth.length; k += 17) worst = Math.max(worst, Math.abs(a.surface[k] - b.surface[k]));
    expect(worst).toBeLessThan(0.0006);
    expect(Math.abs(a.mass() - b.mass()) / a.mass()).toBeLessThan(0.01);
    const back = new StampLog();
    back.unpack(new Int16Array(s.blocks.marks.slice().buffer));
    expect(back.count).toBe(1);
    expect(back.data[0]).toBeCloseTo(-10.5, 1);
    expect(back.data[9]).toBeCloseTo(-0.9, 3);
    // saving a loaded game again must not drift
    const again = packSnow(b) as Record<string, Uint8Array>, { marks: _, ...first } = s.blocks;
    expect(Object.keys(again).sort()).toEqual(Object.keys(first).sort());
    // byte for byte; comparing megabytes with toEqual takes seconds
    for (const n in first) { expect(again[n].length, n).toBe(first[n].length); expect(again[n].findIndex((v, i) => v !== first[n][i]), n).toBe(-1); }
  });

  it('keeps piles, ruts and scraped ground, and loads a version 2.0 save without them', async () => {
    const a = new SnowGrid(terrain), m = new Truck(a);
    m.place(LOT.x - 20, LOT.z, Math.PI / 2); m.hand = false; m.blade.goal = m.blade.set = m.blade.spec.down; m.blade.yaw = 0.35; m.controls.throttle = 0.6;
    for (let i = 0; i < 700; i++) { m.step(1 / 120); m.work({ add() {} } as any, -5); }
    const s = await decode(await encode({ head: head(), blocks: packSnow(a) })), b = new SnowGrid(terrain);
    unpackSnow(b, s.blocks);
    let worst = 0, high = 0;
    for (let x = LOT.x - 24; x < LOT.x + 10; x += 0.4) for (let z = LOT.z - 4; z < LOT.z + 4; z += 0.4) {
      worst = Math.max(worst, Math.abs(a.height(x, z) - b.height(x, z))); high = Math.max(high, b.fine.height(x, z));
    }
    expect(high).toBeGreaterThan(0.1); // there really is a windrow
    expect(worst).toBeLessThan(0.012);
    expect(b.fine.state(LOT.x - 10, LOT.z)).toBeLessThan(-0.02); // packed down behind the plow
    expect(b.depthAt(LOT.x - 10, LOT.z)).toBeLessThan(0.09);
    const { fine, ...old } = s.blocks;
    expect(fine.length).toBeGreaterThan(1000);
    const v2 = await decode(await encode({ head: { ...head(), version: 2 } as any, blocks: old }));
    expect(v2.head.version).toBe(VERSION);
    const c = new SnowGrid(terrain);
    unpackSnow(c, v2.blocks);
    expect(c.fine.tiles.size).toBe(0);
  });

  it('brings a version 1.0 save forward', async () => {
    const old = { format: 'corduroy', version: 1, name: 'Old', saved: 5, playSeconds: 60, day: 15, hour: 12, speed: 72, cash: 0, stars: 0, camera: [9, 8, 7, 1, 0] };
    const s = await decode(await encode({ head: old, blocks: {} }));
    expect(s.head.version).toBe(VERSION);
    expect(s.head).toMatchObject({ name: 'Old', hour: 12, camera: [9, 8, 7, 1, 0], machines: [], cleared: 0 });
    for (let v = 1; v < VERSION; v++) expect(MIGRATE[v]).toBeTypeOf('function');
  });

  it('explains bad, newer and cut-off files', async () => {
    const v4 = { ...head(), version: 4 } as any; delete v4.riders; const up = migrate({ head: v4, blocks: {} }); expect(up.head.version).toBe(VERSION); expect(up.head.riders).toEqual({ people: [], best: { trick: '', points: 0, runs: {} } });
    expect(() => migrate({ head: { ...head(), version: VERSION + 1 }, blocks: {} })).toThrow(/newer/);
    await expect(decode(new Uint8Array([1, 2, 3]))).rejects.toThrow(/not a Corduroy save/);
    const f = await encode({ head: head(), blocks: { a: new Uint8Array(500).fill(3) } });
    await expect(decode(f.slice(0, f.length - 4))).rejects.toThrow(/cut short/);
    expect(() => unpackSnow(new SnowGrid(terrain), { depth: new Uint8Array(4) })).toThrow(/does not fit/);
  });
});

describe('settings, clock and frame rate', () => {
  it('survives broken or old settings', () => {
    expect(parseSettings('nonsense')).toEqual(DEFAULTS);
    expect(parseSettings('{"preset":"ultra","machines":"loud","look":1.5}')).toEqual({ ...DEFAULTS, look: 1.5 });
  });
  it('counts days and formats time', () => {
    const c = new Clock();
    c.day = 30; c.hour = 23.5; c.advance(3600, 1);
    expect([c.date, c.time]).toEqual(['Jan 1', '0:30']);
    c.skipTo(9); expect([c.day, c.hour]).toEqual([31, 9]);
    c.skipTo(9); expect(c.day).toBe(32);
    expect(timeText(15.5)).toBe('15:30');
    expect(dateText(0)).toBe('Dec 1');
    c.speed = 288;
    expect(c.running(true, true)).toBe(12);
    expect(c.running(false, true)).toBe(288);
    for (let d = 0; d < 120; d++) expect(temperature(d, 14)).toBeLessThan(0);
  });
  it('lowers the resolution when slow and restores it when fast', () => {
    const p = new Perf();
    const run = (ms: number, secs: number) => { for (let t = 0; t < secs; t += ms / 1000) { p.frame(ms); p.adapt(ms / 1000, true); } };
    run(30, 20);
    expect(p.scale).toBeLessThan(0.7);
    expect(p.scale).toBeGreaterThanOrEqual(0.5);
    run(16.6, 90);
    expect(p.scale).toBe(1);
    expect([pickPreset(6), pickPreset(15), pickPreset(60)]).toEqual(['high', 'medium', 'low']);
  });

  it('gives a version 6 resort its second and third snow gun, once, and leaves the rest alone', () => {
    const s = { ...head(), version: 6, resort: { s: { guns: [{ ...STARTER.guns[0], on: true }, { uid: 'gun2-9', model: 'gun2', x: 5, z: 6, yaw: 0, on: false, auto: true, made: 3 }], hydrants: [[-104, 188], [1, 2]] } } };
    const out = migrate({ head: JSON.parse(JSON.stringify(s)), blocks: {} }).head.resort.s;
    expect(out.guns.map((g: any) => g.uid)).toEqual(['gun1', 'gun2-9', 'gunB', 'gunC']);
    expect(out.guns[0].on).toBe(true);
    expect(out.hydrants.length).toBe(4);
  });

  it('gives a version 7 resort a snowmobile for each mountain it has, clear of what is parked', () => {
    const rig = (uid: string, model: string, x: number, z: number) => ({ uid, model, cond: 1, fuel: 1, x, z });
    const up = (peak: boolean, rigs: object[], machines: object[] = []) => migrate({ head: { ...head(), version: 7, machines, resort: { s: { peak, rigs } } } as any, blocks: {} }).head.resort.s.rigs as { uid: string; x: number; z: number; gift?: boolean }[];
    const one = up(false, [rig('cat', 'cat', 33.7, 214), rig('sled-4', 'sled', 43, 212)]);
    expect(one.map((r) => r.uid)).toEqual(['cat', 'sled-4', GIFT.home.uid]);
    expect(Math.hypot(one[2].x - 43, one[2].z - 212)).toBeGreaterThan(5); expect(one[2].gift).toBe(true);
    // a machine left there counts where it really stands
    const two = up(true, [rig('cat', 'cat', 33.7, 214)], [{ id: 'cat', p: [43.6, 1000, 213] }]);
    expect(two.map((r) => r.uid)).toEqual(['cat', GIFT.home.uid, GIFT.peak.uid]);
    expect(two[1].x).not.toBe(GIFT.home.x);
    expect(up(false, two as object[]).length).toBe(3);
  });
});
