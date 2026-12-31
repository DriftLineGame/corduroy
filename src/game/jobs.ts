import type { MachineId } from '../sim/machines';
import type { PersonId } from '../sim/skier';
import type { Glyph } from '../ui/icons';

/** What the hill looks like right now, for deciding what is finished. */
export interface Facts {
  /** Machine or person in use, or null for the fly camera. */
  machine: MachineId | PersonId | null;
  /** Runs ridden from top to bottom, whether one is under way, and the best clean trick in points. */
  ran: number; onTop: boolean; trick: number;
  /** Metres the snowcat is from where it was parked. */
  away: number;
  tiller: boolean; blade: boolean; onLantern: boolean;
  /** Clean passes in a row. */
  streak: number;
  groomed: number; grade: string; lot: number;
}
export interface Job {
  id: string; title: string;
  /** Shown in the tablet: buttons first, then what to do with them. */
  how: [Glyph[], string][];
  /** 'ski' means skis or snowboard. */
  machine: MachineId | 'ski';
  extra?: boolean;
  done(f: Facts): boolean;
  /** One line for the screen while driving the right machine. */
  line(f: Facts): string;
  /** 0 to 100, for jobs that fill up. */
  progress?(f: Facts): number;
}
export const GROOM_DONE = 90, LOT_DONE = 85;
const whole = (v: number) => Math.floor(v + 1e-6);

export const JOBS: Job[] = [
  {
    id: 'drive', title: 'Drive the snowcat out', machine: 'cat',
    how: [[['r2'], 'Go'], [['lstick'], 'Steer'], [['l2'], 'Brake, then reverse']],
    done: (f) => f.away > 25, line: () => 'Drive the snowcat out of the yard',
  },
  {
    id: 'tools', title: 'Lower the blade and start the tiller on Lantern', machine: 'cat',
    how: [[[], 'Lantern is the wide open run to the left of the lift'], [['square'], 'Blade down'], [['cross'], 'Tiller on']],
    done: (f) => f.machine === 'cat' && f.onLantern && f.tiller && f.blade,
    line: (f) => (!f.onLantern ? 'Drive to Lantern, the run to the left of the lift' : !f.blade ? 'On Lantern: lower the blade' : 'On Lantern: start the tiller'),
  },
  {
    id: 'pass', title: 'Make one clean pass', machine: 'cat',
    how: [[[], 'Drive straight for 90 metres at an easy pace. A chime means it counted']],
    done: (f) => f.streak >= 1,
    line: (f) => (!f.onLantern ? 'Go back to Lantern for a clean pass' : !f.tiller ? 'Clean pass: start the tiller' : 'Clean pass: drive straight for 90 metres'),
  },
  {
    id: 'groom', title: `Groom ${GROOM_DONE}% of Lantern`, machine: 'cat',
    how: [[[], 'Go up and down the whole run. Overlap your last stripes a little. About three passes cover it'], [['r3'], 'The tiller view shows your stripes']],
    done: (f) => f.groomed >= GROOM_DONE, progress: (f) => (f.groomed / GROOM_DONE) * 100,
    line: (f) => (!f.onLantern ? `Groom Lantern: ${whole(f.groomed)}% of ${GROOM_DONE}%` : !f.tiller ? 'Groom Lantern: start the tiller' : `Groom Lantern: ${whole(f.groomed)}% of ${GROOM_DONE}%`),
  },
  {
    id: 'lot', title: `Plow ${LOT_DONE}% of the parking lot`, machine: 'truck',
    how: [[['r1'], 'Switch to the truck'], [['cross'], 'Plow down'], [['dpadh'], 'Angle the plow so snow slides off to one side'], [[], 'Push the snow to the edges of the lot']],
    done: (f) => f.lot >= LOT_DONE, progress: (f) => (f.lot / LOT_DONE) * 100,
    line: (f) => (!f.blade ? 'Plow the lot: lower the plow' : `Plow the lot: ${whole(f.lot)}% of ${LOT_DONE}%`),
  },
  {
    id: 'run', title: 'Ride Lantern from top to bottom', machine: 'ski',
    how: [[['r1'], 'Switch to the skis or the snowboard. They wait at the top'], [['lstick'], 'Turn'], [['l2'], 'Brake'], [['circle'], 'Hold, then pick Back to the top for another go']],
    done: (f) => f.ran > 0,
    line: (f) => (f.onTop ? 'Ride to the bottom of the run' : 'To ride it all: open the quick wheel, then Back to the top'),
  },
  {
    id: 'trick', title: 'Land a clean spin', machine: 'ski', extra: true,
    how: [[['cross'], 'Hold, then let go to jump'], [['lstick'], 'Hold it to one side in the air, then let go to line up'], [['square'], 'Grab for more points']],
    done: (f) => f.trick >= 150, line: () => 'Jump, spin half way round and land it clean',
  },
  {
    id: 'three', title: 'Three clean passes in a row', machine: 'cat', extra: true,
    how: [[[], 'Each chime is a little higher than the last']],
    done: (f) => f.streak >= 3, line: (f) => `Clean passes in a row: ${f.streak} of 3`,
  },
  {
    id: 'top', title: 'Get grade S on Lantern', machine: 'cat', extra: true,
    how: [[[], 'Groom nearly all of it, slowly, with straight stripes. Go over rough patches again']],
    done: (f) => f.grade === 'S', line: (f) => `Lantern grade: ${f.grade === '-' ? 'none yet' : f.grade}. Aim for S`,
  },
];

export const LATER: [string, string][] = [
  ['Clear Saltwind and Widowmaker', 'These two runs are overgrown. Clearing them needs a mulcher, which is not in the game yet. For now, small trees only bend.'],
  ['Weather and snowmaking', 'Storms, thaws and the old snow gun.'],
  ['Open the hill', 'Running lift, guests, tickets and money.'],
  ['The garage', 'Buy, rent, fuel and repair machines.'],
  ['Crew and new runs', 'Hire help, then plan and cut your own runs.'],
];

const uses = (j: Job, m: Facts['machine']): boolean => j.machine === m || (j.machine === 'ski' && m === 'board');

/** Which jobs are finished and which one is on screen. */
export class JobList {
  readonly finished = new Set<string>();
  /** A job the player chose in the tablet. */
  picked = '';

  /** Ticks off anything newly finished and returns it. */
  update(f: Facts): Job[] {
    const out = JOBS.filter((j) => !this.finished.has(j.id) && j.done(f));
    for (const j of out) { this.finished.add(j.id); if (this.picked === j.id) this.picked = ''; }
    return out;
  }
  /** The player's choice first, then the next job for the machine in use, then any other. Extras come last. */
  current(machine: Facts['machine']): Job | null {
    const open = JOBS.filter((j) => !this.finished.has(j.id)), main = open.filter((j) => !j.extra);
    return open.find((j) => j.id === this.picked) ?? main.find((j) => uses(j, machine)) ?? main[0] ?? open.find((j) => uses(j, machine)) ?? open[0] ?? null;
  }
  line(f: Facts): string {
    const j = this.current(f.machine);
    if (!j) return 'All jobs done. The hill is yours';
    if (!uses(j, f.machine)) return (`Next: ${j.title.toLowerCase().replace('lantern', 'Lantern').replace('grade s', 'grade S')} ${j.machine === 'ski' ? 'on skis or the board' : j.title.includes('snowcat') ? '' : `with the ${j.machine === 'cat' ? 'snowcat' : 'truck'}`}`).trim();
    return j.line(f);
  }
  pick(id: string): void { if (!this.finished.has(id)) this.picked = id; }
  save(): { done: string[]; picked: string } { return { done: [...this.finished], picked: this.picked }; }
  load(s?: { done?: unknown; picked?: unknown }): void {
    this.finished.clear(); this.picked = '';
    if (Array.isArray(s?.done)) for (const id of s.done) if (JOBS.some((j) => j.id === id)) this.finished.add(id);
    if (typeof s?.picked === 'string' && JOBS.some((j) => j.id === s.picked)) this.pick(s.picked);
  }
}
