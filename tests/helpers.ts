import { Terrain } from '../src/world/terrain';
import { Forest } from '../src/world/forest';
import { RunScorer, SnowGrid } from '../src/world/snow';
import { Trails } from '../src/resort/trails';
import { Resort, HOURS } from '../src/resort/resort';
import { MODEL, type Difficulty } from '../src/resort/data';
import { ratingOf, RUNS } from '../src/world/layout';

/** A whole resort without graphics. */
export function hill() {
  const terrain = new Terrain(), forest = new Forest(terrain), snow = new SnowGrid(terrain), scores = new RunScorer(snow), trails = new Trails(snow, forest, scores), resort = new Resort(snow, trails);
  resort.fast = true;
  return { terrain, forest, snow, scores, trails, resort };
}
export type Hill = ReturnType<typeof hill>;
export function begin(h: Hill, seed: number, level: Difficulty): void { h.trails.reset(); h.snow.reset(); h.resort.fresh(seed, level); }

let shut = 0;
/** A sensible player: makes snow in the cold, grooms most nights, plows, and saves for the next upgrade. */
export function playDay(h: Hill, skill = 0.9): void {
  const R = h.resort, s = R.s, d = R.hour > 8 ? R.day + 1 : R.day;
  R.until(d * 24 + 6);
  if (s.phase !== "before" && s.phase !== "season") return;
  // about seven hours of machine work a night: plow first, then groom what is open
  let hours = 7;
  const own = (uid: string, t: number) => { R.use(uid, t, 0.7); const m = s.rigs.find((x) => x.uid === uid); if (m && m.fuel < 0.35) R.refuel(uid); if (m && (m.broken || m.cond < 0.55) && R.cash > 1500) R.repair(uid); hours -= t; };
  if (R.lotDeep() > 0.09) { const L = (R as any).lot as number[]; for (const k of L) if (h.snow.depth[k] > 0.05) { h.snow.depth[k] = 0.04; } own('truck', 1.4); }
  const cat = [...s.rigs].filter((m) => MODEL[m.model].kind === 'cat' && !m.rent).sort((a, b) => MODEL[b.model].width - MODEL[a.model].width)[0], speed = cat.model === 'cat' ? 1 : cat.model === 'cat2' ? 0.65 : 0.5;
  for (const id of ['green', 'blue', 'black']) {
    if (hours < 1 || h.trails.brush(id)) continue;
    const sc = h.scores.score(id), t = (id === 'green' ? 1.7 : 1.3) * speed;
    if (sc.percent < 82 && t <= hours) { R.spread(id, 0.7); h.trails.groom(id, 0, 1, skill); own(cat.uid, t); }
  }
  // guns stand where the green run is thinnest and are moved each evening
  const c = h.trails.condition('green');
  for (const g of s.guns) { const need = c.depth < 0.55, seg = [...c.segs].sort((a, b) => a.depth - b.depth)[s.guns.indexOf(g) % c.segs.length]; g.on = need; if (need) { g.x = seg.x; g.z = seg.z; if (!s.hydrants.length) R.addHydrant(seg.x, seg.z); s.hydrants[0] = [seg.x, seg.z]; } else g.on = g.auto = false; }
  if (s.lift.health < 0.6 && R.cash > R.serviceCost() + 500) { R.pay('Repairs', -R.serviceCost()); s.lift.health = 1; }
  const A = R.advice();
  shut = A.runs.length || s.phase === 'before' ? 0 : shut + 1;
  if (d > 75 && shut > 5) { shut = 0; R.endSeason(); return; }
  s.runs = A.runs; s.limit = A.limit;
  s.price = Math.round(R.fair());
  if (s.phase === 'before' && A.runs.length) R.startSeason();
  if (s.event?.state === 'offered') R.accept(true);
  if (s.event?.kind === 'race' && !h.trails.brush(s.event.run)) { h.trails.groom(s.event.run, 0, 1, 0.95); }
  // someone who is there fixes a stopped lift in about twenty minutes and usually gets to a rescue
  for (let t = d * 24 + 6; t < d * 24 + HOURS.shut + 0.5; t += 0.3) { R.until(t); if (s.lift.fault) R.fixLift(s.lift.fault.id); if (s.event && s.event.kind !== 'race' && s.event.until - s.t < 1) R.helped(); }
  // money: clear runs, then better gear, always keeping a cushion
  const spare = R.cash - (s.level === 'hard' ? 16000 : 9000);
  if (h.trails.brush('blue') && spare > 11000) { if (!s.rigs.some((m) => m.model === 'mulcher')) { R.rent('rig', 'mulcher', 4); const uid = s.rigs[s.rigs.length - 1].uid; R.assign('clear', 'blue', 'bram', uid); } }
  else if (!h.trails.brush('blue') && h.trails.brush('black') && spare > 14000 && !s.rigs.some((m) => m.model === 'mulcher')) { R.rent('rig', 'mulcher', 4); R.assign('clear', 'black', 'bram', s.rigs[s.rigs.length - 1].uid); }
  for (const m of s.rigs.filter((x) => x.rent && !x.busy)) { m.x = 34; m.z = 220; R.giveBack(m.uid); }
  if (s.guns.length < 2 && spare > 16000) R.buy('gun', 'gun2');
  else if (cat.model === 'cat' && spare > 100000 && !s.orders.length) R.buy('rig', 'cat2');
  else if ((s.extras.lot ?? 0) < 3 && s.stars > 2.2 && spare > 34000) R.buy('extra', 'lot');
  else if (!s.extras.cafe && spare > 45000) R.buy('extra', 'cafe');
  else if (s.lift.model === 'double' && s.stars > 2.6 && spare > 325000) R.buy('lift', 'quad');
  else if (s.stars > 3 && (s.extras.bus ?? 0) < 2 && spare > 60000) R.buy('extra', 'bus');
  else if (s.lift.model === 'quad' && spare > 910000) R.buy('lift', 'express');
  void RUNS; void ratingOf;
}
export function playWinter(h: Hill): void { const R = h.resort; let n = 0; if (R.s.phase === 'before') for (const g of R.s.picks.slice(0, 3)) R.pickGoal(g.id); while ((R.s.phase === 'before' || R.s.phase === 'season') && n++ < 170) { playDay(h); if (R.s.phase === 'before' && R.day > 60) R.startSeason(); } }
