import { describe, expect, it } from 'vitest';
import { JOBS, JobList, LATER, type Facts } from '../src/game/jobs';
import { Perf } from '../src/game/perf';

const start: Facts = { machine: 'cat', away: 0, tiller: false, blade: false, onLantern: false, streak: 0, groomed: 0, grade: '-', lot: 0, ran: 0, onTop: false, trick: 0, gun: false, season: false, park: 0, peak: false, hauled: false, chef: false, brought: false, pallet: false, lifted: false, guests: 0, reports: 0, crew: false, rented: false, runs: 1, clearing: 0, evening: false, loan: 180000, stars: 1.5 };

describe('to-do list', () => {
  it('walks a new player through the jobs in order', () => {
    const l = new JobList(), f = { ...start }, seen: string[] = [];
    const go = (x: Partial<Facts>) => { Object.assign(f, x); for (const j of l.update(f)) seen.push(j.id); };
    expect(l.current('cat')!.id).toBe('drive');
    go({}); expect(seen).toEqual([]);
    go({ away: 40 }); expect(l.current('cat')!.id).toBe('tools');
    expect(l.line(f)).toMatch(/left of the lift/);
    go({ onLantern: true }); expect(l.line(f)).toMatch(/lower the blade/);
    go({ blade: true }); expect(l.line(f)).toMatch(/start the tiller/);
    go({ tiller: true }); go({ streak: 1 }); expect(l.current('cat')!.id).toBe('groom');
    go({ groomed: 42.4 }); expect(l.line(f)).toBe('Groom Lantern: 42% of 90%');
    go({ groomed: 91 }); expect(l.line(f)).toMatch(/truck/); // the only job left needs the other machine
    go({ machine: 'truck', lot: 30, tiller: false }); expect(l.line(f)).toBe('Plow the lot: 30% of 85%');
    go({ lot: 86 }); expect(seen).toEqual(['drive', 'tools', 'pass', 'groom', 'lot']);
    expect(l.current('cat')!.id).toBe('gun'); go({ gun: true }); expect(l.line(f)).toMatch(/30 cm of snow/);
    go({ season: true }); expect(l.line(f)).toMatch(/9:00/); go({ guests: 40 }); expect(l.line(f)).toMatch(/15:30/); go({ reports: 1 });
    go({ crew: true }); expect(l.line(f)).toMatch(/chef/); go({ chef: true }); expect(l.line(f)).toMatch(/Order/); go({ pallet: true, machine: 'forklift' }); expect(l.line(f)).toMatch(/under the pallet/); go({ lifted: true }); expect(l.line(f)).toMatch(/behind the lodge/); go({ pallet: false, lifted: false, brought: true, machine: 'cat' }); go({ rented: true }); expect(l.current('cat')!.id).toBe('clear');
    go({ clearing: 41 }); expect(l.line({ ...f, machine: 'mulcher' })).toBe('Clear Saltwind or Widowmaker: 41%');
    go({ runs: 2, stars: 3.1 }); expect(seen).toEqual(['drive', 'tools', 'pass', 'groom', 'lot', 'gun', 'open', 'day', 'crew', 'chef', 'food', 'rent', 'clear', 'three-stars']);
    // skiing and snowboarding are for fun, so they never hold up the hill
    for (const j of JOBS.filter((q) => q.machine === 'ski')) expect(j.extra, j.id).toBe(true);
    expect(l.current('cat')!.extra).toBe(true); expect(l.line({ ...f, machine: 'ski', onTop: true })).toBe('Ride to the bottom of the run');
    go({ ran: 1, streak: 3, grade: 'S', trick: 200, loan: 0, evening: true, park: 3, peak: true, hauled: true }); expect(l.current('cat')).toBeNull(); expect(l.line(f)).toMatch(/All jobs done/);
  });
  it('shows the job that fits the machine, unless the player picks one', () => {
    const l = new JobList();
    expect(l.current('truck')!.id).toBe('lot');
    l.pick('groom'); expect(l.current('truck')!.id).toBe('groom');
    expect(l.line({ ...start, machine: 'truck' })).toBe('Next: groom 90% of Lantern with the snowcat');
    l.update({ ...start, groomed: 95 }); expect(l.picked).toBe('');
  });
  it('stays done after the snow changes, and through a save', () => {
    const l = new JobList(), m = new JobList();
    l.update({ ...start, lot: 90 }); l.update(start); l.pick('groom');
    m.load(JSON.parse(JSON.stringify(l.save())));
    expect([...m.finished]).toEqual(['lot']); expect(m.picked).toBe('groom');
    m.load({ done: ['lot', 'gone', 4], picked: 'lot' }); expect([...m.finished]).toEqual(['lot']); expect(m.picked).toBe('');
    m.load(undefined); expect(m.finished.size).toBe(0);
  });
  it('explains every job, and does not promise what is already here', () => {
    for (const j of JOBS) expect(j.how.length, j.id).toBeGreaterThan(0);
    expect(LATER.map((x) => x[0]).join()).not.toMatch(/Saltwind|crew|garage/i);
    const l = new JobList(); l.skip(); expect(l.current('cat')!.id).toBe('groom');
  });
});

describe('picture sharpness', () => {
  /** Runs the scaler against a device: gpu(scale) is the drawing time, vsync the shortest frame the screen allows. */
  const run = (p: Perf, gpu: (s: number) => number, vsync: number, secs: number) => {
    for (let t = 0; t < secs * 1000;) { const ms = Math.ceil(gpu(p.scale) / vsync - 0.001) * vsync; p.frame(ms); p.adapt(ms / 1000, true); t += ms; }
  };
  it('goes back to full sharpness when the device holds the page to 30 frames a second', () => {
    const p = new Perf(); run(p, (s) => 14 * s * s, 1000 / 30, 100);
    expect(p.held).toBe(true); expect(p.scale).toBe(1);
    run(p, (s) => 14 * s * s, 1000 / 60, 20); // Low Power Mode off again
    expect(p.held).toBe(false); expect(p.scale).toBe(1); expect(p.fps).toBeGreaterThan(55);
  });
  it('still shrinks the picture when that makes it faster', () => {
    const p = new Perf(); run(p, (s) => 25 * s * s, 1000 / 60, 60);
    expect(p.held).toBe(false); expect(p.scale).toBeLessThan(0.9); expect(p.scale).toBeGreaterThanOrEqual(0.7); expect(p.average()).toBeLessThan(26);
  });
  it('does not keep changing the picture size, because every change rebuilds the screen buffers', () => {
    const p = new Perf(); let n = 0;
    for (let t = 0; t < 600_000;) { const ms = 17.5 * p.scale * p.scale + 1.6; p.frame(ms); if (p.adapt(ms / 1000, true)) n++; t += ms; }
    expect(p.scale).toBeGreaterThan(0.75); expect(n).toBeLessThan(12);
  });
  it('leaves a fast device alone', () => { const p = new Perf(); run(p, () => 9, 1000 / 60, 30); expect(p.scale).toBe(1); });
});
