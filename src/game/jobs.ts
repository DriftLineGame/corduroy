import type { Tool } from '../resort/data';
import type { PersonId } from '../sim/skier';
import type { Glyph } from '../ui/icons';

/** What the hill looks like right now, for deciding what is finished. */
export interface Facts {
  /** Machine or person in use, or null for the fly camera. */
  machine: Tool | PersonId | null;
  /** Runs ridden from top to bottom, whether one is under way, and the best clean trick in points. */
  ran: number; onTop: boolean; trick: number;
  /** Metres the snowcat is from where it was parked. */
  away: number;
  tiller: boolean; blade: boolean; onLantern: boolean;
  /** Clean passes in a row. */
  streak: number;
  groomed: number; grade: string; lot: number;
  /** The business. A gun is running, the season has started, guests ever, days reported, crew ever used, something rented. */
  /** First and last chair, as the clock shows them. */ opens?: string; shuts?: string;
  gun: boolean; season: boolean; guests: number; reports: number; crew: boolean; rented: boolean;
  /** Runs without trees on them, how far the best overgrown run is cleared, evening skiing, what is owed, and the rating. */
  runs: number; clearing: number; evening: boolean; loan: number; stars: number; /** Things in the park that are in shape. */ park: number; peak: boolean; /** Something is on the trailer behind a truck. */ hauled: boolean;
  /** The kitchen: somebody runs it, food has been brought, a pallet waits outside, and it is on the forks. */ chef: boolean; brought: boolean; pallet: boolean; lifted: boolean;
}
export interface Job {
  id: string; title: string;
  /** Shown in the tablet: buttons first, then what to do with them. */
  how: [Glyph[], string][];
  /** 'ski' means skis or snowboard. */
  machine: Tool | 'ski' | 'any';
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
    how: [[['r1'], 'Swap to the truck. Or get out, walk over and get in'], [['cross'], 'Plow down'], [['dpadh'], 'Angle the plow so snow slides off to one side'], [[], 'Push the snow to the edges of the lot']],
    done: (f) => f.lot >= LOT_DONE, progress: (f) => (f.lot / LOT_DONE) * 100,
    line: (f) => (!f.blade ? 'Plow the lot: lower the plow' : `Plow the lot: ${whole(f.lot)}% of ${LOT_DONE}%`),
  },
  {
    id: 'gun', title: 'Start a snow gun on a cold night', machine: 'any',
    how: [[[], 'You have three yellow snow guns, all beside Lantern. The first is near the bottom'], [['triangle'], 'Set it to When it is cold. It needs about -2° in damp air'], [['options'], 'The Weather page shows how many cold hours tonight has']],
    done: (f) => f.gun, line: () => 'Walk to a snow gun beside Lantern and start it. The first is near the bottom',
  },
  {
    id: 'open', title: 'Open the hill for the winter', machine: 'any',
    how: [[[], 'Lantern needs 30 cm of snow with no bare patches. Make snow, or skip ahead to a storm on the Overview page'], [['options'], 'Then pick Open for the winter on the Runs page']],
    done: (f) => f.season, line: () => 'When Lantern has 30 cm of snow, open for the winter on the Runs page',
  },
  {
    id: 'day', title: 'Finish your first open day', machine: 'any',
    how: [[[], 'Guests line up before the first chair at 9:00, and leave after the last one at 15:30. You can move both on the Runs page. Then you get a report with money and reviews']],
    done: (f) => f.guests > 0 && f.reports > 0, line: (f) => (f.guests ? `Look after your guests until ${f.shuts ?? '15:30'}` : `The first chair leaves at ${f.opens ?? '9:00'}`),
  },
  {
    id: 'crew', title: 'Give someone a job', machine: 'any',
    how: [[['options'], 'On the Crew page, pick a job, a machine and a person. The night plan repeats it every evening']],
    done: (f) => f.crew, line: () => 'Hire someone on the Crew page',
  },
  {
    id: 'chef', title: 'Hire a chef for the food court', machine: 'any',
    how: [[['options'], 'On the Lodge page. Then order the food on the list the chef sends. It is the same page you get at the counter inside the lodge']],
    done: (f) => f.chef, line: () => 'Hire a chef on the Lodge page, or at the counter in the lodge',
  },
  {
    id: 'food', title: 'Bring the food to the lodge', machine: 'any',
    how: [[[], 'Order the chef’s list. A pallet is set down beside the garage path the next morning at 7:00'], [['r1'], 'Swap to the forklift and drive up to the pallet with the forks all the way down'], [['cross'], 'Lift it, drive round behind the lodge and lower it at the delivery door']],
    done: (f) => f.brought, line: (f) => (f.pallet ? (f.machine === 'forklift' ? (f.lifted ? 'Set the pallet down at the delivery door behind the lodge' : 'Drive the forks under the pallet, then lift it') : 'A pallet of food is outside. Swap to the forklift') : 'Order the food on the chef’s list. A pallet comes the next morning'),
  },
  {
    id: 'rent', title: 'Rent a machine', machine: 'any',
    how: [[['options'], 'On the Garage page. Bring it back to the garage by the day it is due']],
    done: (f) => f.rented, line: () => 'Rent a machine on the Garage page',
  },
  {
    id: 'clear', title: 'Clear a second run', machine: 'mulcher',
    how: [[[], 'Saltwind and Widowmaker are overgrown. Rent the forestry mulcher, or send crew with it'], [['cross'], 'Cutting drum on'], [[], 'Drive slowly into the trees on the run. Trees off the run are protected']],
    done: (f) => f.runs > 1, progress: (f) => f.clearing, line: (f) => `Clear Saltwind or Widowmaker: ${whole(f.clearing)}%`,
  },
  {
    id: 'three-stars', title: 'Reach 3 stars', machine: 'any',
    how: [[[], 'Groomed runs, short lift lines, a clear parking lot and a fair price']],
    done: (f) => f.stars >= 3, progress: (f) => ((f.stars - 1) / 2) * 100, line: (f) => `Rating: ${f.stars.toFixed(1)} of 3 stars`,
  },
  {
    id: 'loan', title: 'Pay off the loan', machine: 'any', extra: true,
    how: [[['options'], 'It goes down every Saturday. Pay extra on the Money page']],
    done: (f) => f.loan <= 0, line: (f) => `$${Math.round(f.loan).toLocaleString('en-CA')} left on the loan`,
  },
  {
    id: 'trailer', title: 'Haul something on the trailer', machine: 'any', extra: true,
    how: [[['l2'], 'Back a truck up to the trailer beside the garage'], [['triangle'], 'Hitch it, then put a snow gun on it by hand, or ride a snowmobile up the ramp']],
    done: (f) => f.hauled, line: () => 'Hitch the trailer beside the garage and load something',
  },
  {
    id: 'evening', title: 'Open for night skiing', machine: 'any', extra: true,
    how: [[[], 'Light a run from top to bottom with towers, then turn on Night for that run on the Runs page']],
    done: (f) => f.evening, line: () => 'Light a run with towers and open in the evening',
  },
  {
    id: 'park', title: 'Build a terrain park', machine: 'any', extra: true,
    how: [[['options'], 'On the Build page: start a park, then open the designer or pick a ready-made park'], [['triangle'], 'Beside a jump in the snowcat: shape it out of the snow around it. The park crew can do it for you']],
    done: (f) => f.park >= 3, line: (f) => `Things to ride in the park: ${f.park} of 3 in shape`,
  },
  {
    id: 'peak', title: 'Lease the second mountain', machine: 'any', extra: true,
    how: [[[], 'It costs a lot. Save up, then look on the Build page']],
    done: (f) => f.peak, line: () => 'Save up for the second mountain on the Build page',
  },
  {
    id: 'run', extra: true, title: 'Ride Lantern from top to bottom', machine: 'ski',
    how: [[['l3'], 'Click the left stick to get out, then walk to the lift and ride up'], [['l3'], 'Click it again for skis, and again for the snowboard'], [['lstick'], 'Turn'], [['l2'], 'Brake'], [['circle'], 'Hold, then pick Back to the top for another go']],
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

export const LATER: [string, string][] = [];
/** The first jobs that "skip the lesson" passes over. */
const LESSON = ['drive', 'tools', 'pass'];

const uses = (j: Job, m: Facts['machine']): boolean => j.machine === m || j.machine === 'any' || (j.machine === 'ski' && m === 'board');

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
    return open.find((j) => j.id === this.picked) ?? main.find((j) => j.machine !== 'any' && uses(j, machine)) ?? main[0] ?? open.find((j) => j.machine !== 'any' && uses(j, machine)) ?? open.find((j) => uses(j, machine)) ?? open[0] ?? null;
  }
  line(f: Facts): string {
    const j = this.current(f.machine);
    if (!j) return 'All jobs done. The hill is yours';
    if (!uses(j, f.machine)) return (`Next: ${j.title.toLowerCase().replace('lantern', 'Lantern').replace('grade s', 'grade S')} ${j.machine === 'ski' ? 'on skis or the board' : j.title.includes('snowcat') ? '' : `with the ${j.machine === 'cat' ? 'snowcat' : j.machine}`}`).trim();
    return j.line(f);
  }
  skip(): void { for (const id of LESSON) this.finished.add(id); }
  pick(id: string): void { if (!this.finished.has(id)) this.picked = id; }
  save(): { done: string[]; picked: string } { return { done: [...this.finished], picked: this.picked }; }
  load(s?: { done?: unknown; picked?: unknown }): void {
    this.finished.clear(); this.picked = '';
    if (Array.isArray(s?.done)) for (const id of s.done) if (JOBS.some((j) => j.id === id)) this.finished.add(id);
    if (typeof s?.picked === 'string' && JOBS.some((j) => j.id === s.picked)) this.pick(s.picked);
  }
}
