import type { Rating } from '../world/layout';
import type { Condition, Seg } from './trails';
import type { Local } from './data';

/** Everything that can please or annoy a guest. Each one is something that really happened to them. */
export type Cause = 'groomed' | 'rough' | 'bare' | 'thin' | 'ice' | 'bumps' | 'powder' | 'dark' | 'lit' | 'line' | 'quick' | 'crowd' | 'price' | 'bargain' | 'stopped' | 'wind' | 'cold' | 'sun' | 'heat' | 'freeze' | 'refund' | 'storm' | 'rain' | 'hard' | 'dull' | 'choice' | 'fall' | 'lodge' | 'parking' | 'closed' | 'park' | 'worn' | 'food' | 'foodprice' | 'hungry';
interface Say { cap: number; text: string[] }
/** {run} and {place} are filled in. cap is the most a cause can move someone's rating. */
export const SAY: Record<Cause, Say> = {
  groomed: { cap: 0.8, text: ['Perfect corduroy on {run}', '{run} was groomed beautifully', 'Fast, smooth stripes on {run} all morning'] },
  rough: { cap: 0.7, text: ['{run} had not been groomed', 'Lumpy and tracked out on {run}', '{run} needed a groomer'] },
  bare: { cap: 1.4, text: ['Hit a bare patch {place} {run}', 'Grass showing {place} {run}. My poor skis', 'Rocks and dirt {place} {run}'] },
  thin: { cap: 0.5, text: ['Snow was thin {place} {run}', 'Coverage on {run} was marginal'] },
  ice: { cap: 0.9, text: ['Sheet ice {place} {run}', '{run} was a skating rink {place}'] },
  bumps: { cap: 0.5, text: ['Bumps everywhere on {run}', '{run} was too bumpy for me {place}'] },
  powder: { cap: 0.9, text: ['Knee-deep powder on {run}!', 'Fresh snow on {run}. Best day of the year', 'Powder turns all the way down {run}'] },
  dark: { cap: 1.1, text: ['Too dark {place} {run}', 'Could not see a thing {place} {run}'] },
  lit: { cap: 0.5, text: ['Night skiing on {run} was magic', 'Well lit from top to bottom'] },
  line: { cap: 1.2, text: ['Waited {n} minutes in the lift line', 'The lift line was {n} minutes long'] },
  quick: { cap: 0.3, text: ['No line at the lift all day', 'Straight onto the lift every time'] },
  crowd: { cap: 0.7, text: ['Far too crowded on {run}', 'Too many people for one small hill'] },
  price: { cap: 0.8, text: ['Too expensive for what you get', 'Not worth that price for {n} run{s}'] },
  bargain: { cap: 0.4, text: ['Great value', 'Cheap and cheerful. Love it'] },
  stopped: { cap: 0.9, text: ['Stuck on the lift while they fixed it', 'The lift broke down again'] },
  wind: { cap: 0.5, text: ['Lift was on wind hold for ages', 'Too windy for the lift'] },
  cold: { cap: 0.3, text: ['Bitterly cold up there'] },
  sun: { cap: 0.35, text: ['Blue sky and ocean views', 'Sunshine and good snow'] },
  heat: { cap: 0.4, text: ['Skied in a T-shirt. In the middle of winter!', 'Soft, sunny snow all day'] },
  freeze: { cap: 0.5, text: ['So cold my goggles froze', 'My eyelashes froze on the lift'] },
  refund: { cap: 1, text: ['They opened in that weather, and the lift hardly ran', 'Should have stayed closed. We never got to ski'] },
  storm: { cap: 0.6, text: ['Could not see my own skis in that storm'] },
  rain: { cap: 0.6, text: ['Rained on us all day', 'Soaked through by lunch'] },
  hard: { cap: 0.8, text: ['Nothing open for beginners', '{run} was much too steep for me'] },
  dull: { cap: 0.4, text: ['Nothing steep to ski', 'Fun, but I ran out of new runs'] },
  choice: { cap: 0.6, text: ['Plenty of runs to choose from', 'Something for everyone in our family'] },
  fall: { cap: 0.6, text: ['Took a bad fall {place} {run}'] },
  lodge: { cap: 0.3, text: ['Hot chocolate in the lodge was lovely', 'Friendly little lodge'] },
  food: { cap: 0.45, text: ['The food court is excellent', 'Best lunch I have had on a mountain', 'Warm food, kind people, great lodge'] },
  foodprice: { cap: 0.5, text: ['Lunch cost more than my gloves', 'The food is far too expensive'] },
  hungry: { cap: 0.4, text: ['The kitchen had run out of food', 'Nothing left to eat by lunch time'] },
  parking: { cap: 0.6, text: ['Took forever to find a parking spot', 'The parking lot was full of snow'] },
  closed: { cap: 0.6, text: ['A run I wanted was closed'] },
  park: { cap: 0.6, text: ['The jumps are so good', 'Best little terrain park around'] },
  worn: { cap: 0.5, text: ['The jumps on {run} were falling apart', 'The park on {run} needs reshaping'] },
};

export interface Felt { v: number; run: string; seg: number; n: number }
export interface Guest {
  skill: number; at: 'queue' | 'lift' | 'ski' | 'lodge'; t: number; waited: number; run: string; laps: number; leave: number; felt: Map<Cause, Felt>; local: string; evening: boolean; pass: number; young: boolean; first: boolean;
  /** Sent home because everything closed: no money spent, nothing to say. */
  quiet?: boolean;
  /** Has been to the food court. */
  ate?: boolean;
  /** Riding the lift on the second mountain. */
  up?: boolean;
}
export interface Review { day: number; stars: number; text: string; who: string; cause: Cause; run: string; x: number; z: number; local?: string }

export interface OpenRun { id: string; name: string; rating: Rating; len: number; c: Condition; riders: number; peak?: boolean; /** How good the terrain park on it is. */ fun?: number }
export interface Scene {
  runs: OpenRun[]; dark: boolean; crowdAt: number;
}

export function feel(g: Guest, c: Cause, v: number, run = '', seg = -1, n = 0): void {
  const cap = SAY[c].cap, o = g.felt.get(c);
  if (!o) { g.felt.set(c, { v: Math.max(-cap, Math.min(cap, v)), run, seg, n }); return; }
  o.v = Math.max(-cap, Math.min(cap, o.v + v));
  if (n > o.n) o.n = n;
}

/** Where this guest wants to go next. */
export function choose(g: Guest, S: Scene, r: () => number): OpenRun | null {
  let best: OpenRun | null = null, top = -1e9;
  for (const o of S.runs) {
    const hard = o.rating === 'green' ? 0 : o.rating === 'blue' ? 1 : 2, d = hard - g.skill;
    const v = (d > 0 ? -d * 2.2 : d * 0.55) + r() * 0.9 - o.riders / 260 + o.c.fresh * (g.skill > 0 ? 2.4 : -0.3) + o.c.groomed * 0.3 - o.c.ice * 0.8 - (g.run === o.id && S.runs.length > 1 ? 0.3 : 0) + (g.young && o.fun ? 1.4 * o.fun : 0);
    if (v > top) { top = v; best = o; }
  }
  return best;
}

/** One trip down a run. Every feeling comes from the real snow under it. Returns true if they need help. */
export function descend(g: Guest, o: OpenRun, S: Scene, r: () => number): boolean {
  const n = o.c.segs.length, hard = o.rating === 'green' ? 0 : o.rating === 'blue' ? 1 : 2;
  let fell = 0, smooth = 0, rough = 0, fresh = 0, lit = 0;
  for (let i = 0; i < n; i++) {
    const s: Seg = o.c.segs[i];
    if (s.bare > 0.02 && r() < Math.min(0.75, s.bare * 1.6)) { feel(g, 'bare', -0.5, o.id, i); fell += 0.02; }
    else if (s.depth < 0.13 && r() < 0.12) feel(g, 'thin', -0.12, o.id, i);
    if (s.ice > 0.3 && r() < s.ice * 0.22) { feel(g, 'ice', g.skill > 1 ? -0.12 : -0.22, o.id, i); fell += 0.012 * (3 - g.skill); }
    if (s.bumps > 0.5 && g.skill < 2 && r() < 0.05) feel(g, 'bumps', -0.13, o.id, i);
    smooth += s.groomed / n; rough += Math.max(0, s.bumps - 0.25) / n; fresh += s.fresh / n; lit += s.light / n;
    if (S.dark && s.light < 0.25 && r() < 0.35) { feel(g, 'dark', -0.3, o.id, i); fell += 0.02; }
  }
  if (smooth > 0.45) feel(g, 'groomed', (g.skill < 2 ? 0.30 : 0.2) * (smooth - 0.2), o.id);
  else if (fresh < 0.05 && rough > 0.05) feel(g, 'rough', g.skill < 1 ? -0.14 : -0.09, o.id);
  if (fresh > 0.05 && g.skill > 0) feel(g, 'powder', Math.min(0.45, fresh * 2.2), o.id);
  if (S.dark && lit > 0.5) feel(g, 'lit', 0.25, o.id);
  if (hard > g.skill) { feel(g, 'hard', -0.3 * (hard - g.skill), o.id); fell += 0.05 * (hard - g.skill); }
  if (hard < g.skill && g.laps > 3) feel(g, 'dull', -0.05 * (g.skill - hard), o.id);
  if (o.riders > S.crowdAt * o.len) feel(g, 'crowd', -0.13, o.id);
  g.laps++;
  if (r() < fell * 0.35) { feel(g, 'fall', -0.35, o.id, Math.floor(r() * n)); return r() < 0.10; }
  return false;
}

const NAMES = ['Amara', 'Ben', 'Chloe', 'Dev', 'Elin', 'Farid', 'Grace', 'Hugo', 'Isla', 'Jonah', 'Kaya', 'Leo', 'Mei', 'Nikhil', 'Oona', 'Pavel', 'Quinn', 'Rosa', 'Sam', 'Tova', 'Uma', 'Victor', 'Willa', 'Yusuf', 'Zoe'];
const place = (o: OpenRun | undefined, seg: number): string => { if (!o || seg < 0) return 'on'; const f = seg / Math.max(1, o.c.segs.length); return f < 0.22 ? 'near the top of' : f < 0.42 ? 'on the upper part of' : f < 0.6 ? 'halfway down' : f < 0.82 ? 'on the lower part of' : 'near the bottom of'; };

/** How happy a guest is with a place, before anything that happened today. */
export function rate(g: Guest, base: number): number { let v = base; for (const f of g.felt.values()) v += f.v; return Math.max(1, Math.min(5, v)); }

/** One short sentence about the thing that mattered most. */
export function write(g: Guest, score: number, day: number, S: Scene, r: () => number, local?: Local): Review {
  // a happy guest praises, an unhappy one complains, and one in between names whatever they felt most
  const good = score >= 3.4, mixed = !good && score >= 2;
  let pick: Cause | null = null, big = 0;
  // nobody writes about a run that is closed
  const shut = (f: Felt) => !!f.run && !S.runs.some((o) => o.id === f.run);
  for (const [c, f] of g.felt) { if (shut(f)) continue; const w = mixed || (f.v > 0) === good ? Math.abs(f.v) * (0.75 + r() * 0.5) : 0; if (w > big) { big = w; pick = c; } }
  if (!pick) for (const [c, f] of g.felt) if (!shut(f) && Math.abs(f.v) > big) { big = Math.abs(f.v); pick = c; }
  const c: Cause = pick ?? (S.runs.length > 2 ? 'choice' : 'lodge'), f = g.felt.get(c), o = S.runs.find((x) => x.id === f?.run) ?? S.runs[0], T = SAY[c].text;
  const seg = f && f.seg >= 0 && o ? o.c.segs[Math.min(f.seg, o.c.segs.length - 1)] : o?.c.segs[(o.c.segs.length / 2) | 0];
  let text = T[Math.floor(r() * T.length)].replace('{place}', place(o, f?.seg ?? -1)).replace('{run}', o?.name ?? 'the hill').replace('{n}', String(Math.round(c === 'price' ? S.runs.length : f?.n ?? 0))).replace('{s}', S.runs.length === 1 ? '' : 's');
  text = text[0].toUpperCase() + text.slice(1);
  return { day, stars: Math.max(1, Math.min(5, Math.round(score))), text, who: local?.name ?? NAMES[Math.floor(r() * NAMES.length)], cause: c, run: o?.id ?? '', x: Math.round(seg?.x ?? 0), z: Math.round(seg?.z ?? 0), local: local?.id };
}
