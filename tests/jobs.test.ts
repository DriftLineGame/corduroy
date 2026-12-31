import { describe, expect, it } from 'vitest';
import { JOBS, JobList, LATER, type Facts } from '../src/game/jobs';
import { Perf } from '../src/game/perf';

const start: Facts = { machine: 'cat', away: 0, tiller: false, blade: false, onLantern: false, streak: 0, groomed: 0, grade: '-', lot: 0, ran: 0, onTop: false, trick: 0 };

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
    expect(l.current('cat')!.id).toBe('run'); expect(l.line({ ...f, machine: 'ski', onTop: true })).toBe('Ride to the bottom of the run');
    go({ ran: 1 }); expect(seen.at(-1)).toBe('run');
    expect(l.current('cat')!.extra).toBe(true);
    go({ streak: 3, grade: 'S', trick: 200 }); expect(l.current('cat')).toBeNull(); expect(l.line(f)).toMatch(/All jobs done/);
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
  it('explains every job, and says clearing the other runs comes later', () => {
    for (const j of JOBS) expect(j.how.length, j.id).toBeGreaterThan(0);
    expect(LATER[0][0]).toBe('Clear Saltwind and Widowmaker');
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
