import type { Game } from '../game/game';
import { FEATURE, isJump, shapeOf, spec } from '../resort/park';
import { h } from './dom';
import { glyph, type Glyph } from './icons';
import { button } from './menu';

type Step = [Glyph[], string];
interface Topic { id: string; title: string; about: string; steps: Step[]; tips?: string[] }

export const TOPICS: Topic[] = [
  { id: 'jumps', title: 'Building and shaping jumps', about: 'A jump is made of the real snow around it. The orange poles only mark where it goes, and a blue outline shows the shape it should get.',
    steps: [
      [['options'], 'On the Build page, start a park and open the designer. Pick a ready-made jump or set your own sizes, then place it on a run'],
      [['triangle'], 'Put it down. The ring is blue where it fits and yellow where it does not'],
      [[], 'Drive the snowcat up beside the jump and stop'],
      [['triangle'], 'Shape it. The prompt shows how finished it is. Three presses take most jumps to 100%'],
    ],
    tips: ['In a hurry? The park crew on the Build page shapes everything at once for a small fee.', 'Each press takes about 7 minutes and uses the snow within about 12 metres of the jump.', 'If it stops short of 100%, there is too little snow beside it. Push more there with the blade, or make some with a snow gun.', 'You can also build it by hand: push snow between the poles with the blade. The percentage follows whatever is really there.', 'Riders wear a jump down. From 80% it counts for a contest, and under 35% nobody enjoys it.', 'Boxes and rails need no snow. Walk to one and press Triangle to reset it.'] },
  { id: 'groom', title: 'Grooming a run', about: 'Good corduroy is cold snow, tilled once, slowly, in straight stripes.',
    steps: [[['square'], 'Blade down. It levels the bumps in front'], [['cross'], 'Tiller on. It leaves the stripes'], [['r2'], 'Drive straight at an easy pace. The line under the grade tells you what to fix'], [['r3'], 'The tiller view shows your last stripe, so you can overlap it a little']],
    tips: ['Snow warmer than about 1 °C grooms badly. Night and early morning are best.', 'Groom just before opening. New snow and guests both cover your work.'] },
  { id: 'plow', title: 'Plowing the parking lot', about: 'Snow sticks together and travels in front of the plow until it is full.',
    steps: [[['cross'], 'Plow down'], [['dpadh'], 'Straight carries a pile. Angled rolls the snow off to one side'], [['dpadv'], 'Raise or lower the plow by hand'], [['l2'], 'Back up at the edge, and start the next lane beside the last']],
    tips: ['A thin skin of snow is normal. A second pass takes off most of it.', 'Work from the middle outwards so the piles end up at the edges.', 'Wet snow is heavy. Take narrower bites when the truck slows down.'] },
  { id: 'blower', title: 'Clearing drifts with the snow blower', about: 'It eats banks a plow cannot move, and throws the snow where you point it. Rent or buy the small one or the big rotary one in the garage.',
    steps: [[['square'], 'Lower it. It rides just above the ground'], [['cross'], 'Start the blower and let it spin up'], [['dpadh'], 'Turn the chute'], [['dpadv'], 'Throw farther or closer. The yellow ring shows where the snow will land'], [['r2'], 'Drive into the bank. It slows to the pace it can swallow']],
    tips: ['In the lot, aim over the edge so nothing has to be moved twice. On a run, aim at a thin spot to fill it.', 'Front and back wheels both steer, so it turns in little more than its own length.', 'On the hill it leaves a 30 cm bed, so it never digs to the dirt.', 'Do not throw snow on a lane or a run you have just finished.'] },
  { id: 'guns', title: 'Making snow', about: 'A snow gun needs cold air and a hydrant within 45 metres.',
    steps: [[[], 'Walk to a gun beside Lantern'], [['triangle'], 'Set it to When it is cold. It starts and stops by itself'], [['triangle'], 'To move it: pick it up on foot, tow it, or load it on the trailer']],
    tips: ['It works from about -2 °C in damp air, and much better below -8 °C.', 'The yellow ring is where the snow lands. The blue ring is as far as the hoses reach.', 'Spread the piles with the blade before you groom.'] },
  { id: 'tow', title: 'Towing a light tower or a snow gun', about: 'Any truck, snowcat or snowmobile can pull one.',
    steps: [[['l2'], 'Stop with your back end within about 4 metres of it'], [['triangle'], 'It rolls to your hook and clicks on. A light tower folds its mast down first'], [['triangle'], 'Stop where you want it and press again. The mast goes up by itself']],
    tips: ['On foot, the same button picks up the tongue, and you push it ahead of you.', 'The yellow ring shows how far the light reaches.', 'A truck that is pulling the trailer has no free hook.'] },
  { id: 'trailer', title: 'Using the trailer', about: 'It carries a snowmobile and a snow gun, or two of either.',
    steps: [[['l2'], 'Back the truck up until the ball is in the ring at the front of the trailer'], [['triangle'], 'Hitch it. The same button unhitches it when you are stopped'], [['triangle'], 'On the snowmobile, behind the trailer: ride up the ramp'], [['triangle'], 'With a snow gun in hand or on the tow bar, beside the trailer: load it']],
    tips: ['When you back up, the trailer turns the opposite way to the steering wheel. Go slowly and use small turns.', 'A snowcat is too wide and heavy for it.', 'Trailer in a bad place? Sit in a truck and pick Fetch the trailer in the quick wheel.'] },
  { id: 'wild', title: 'Storms, heat waves and other rare weather', about: 'Once or twice a winter something big comes through. You get a warning three days ahead and again the day before.',
    steps: [[['options'], 'Read the Weather page. It says what is coming and how to get ready'], [['options'], 'On the Overview page, choose whether to stay closed that day'], [['triangle'], 'After an ice storm, knock the ice off at the lower lift station']],
    tips: ['If you open and the lift cannot run, you pay back the passes and lose goodwill.', 'A rain storm and a heat wave eat thin snow first. Deep piles last much longer.', 'A deep freeze is the best snowmaking of the year.', 'Till the runs after an ice storm to break up the glaze.'] },
  { id: 'food', title: 'Running the food court', about: 'The lodge sells food once it has a chef and something to cook with.',
    steps: [[[], 'Walk up the steps of the lodge and press Triangle to go in. The counter opens the Lodge page'], [[], 'Hire a chef. Turn dishes on or off and set the prices'], [[], 'Every Saturday the chef sends a list of exactly what the kitchen needs. Order it with one press'], [[], 'The next morning at 7:00 a pallet is set down between the lodge and the garage'], [['cross'], 'In the forklift, keep the forks down, drive under the pallet and lift it'], [[], 'Drive round behind the lodge and lower it at the delivery door'] ],
    tips: ['Guests get hungry around noon, and more so on cold days.', 'The better kitchen on the Build page adds pizza and poutine.'] },
  { id: 'open', title: 'Opening the hill and earning money', about: 'Guests buy tickets at the booth, wait for the lift, ride, and leave a review.',
    steps: [[[], 'Lantern needs 30 cm of snow with no bare patches'], [['options'], 'Open for the winter on the Runs page, and set the ticket price there'], [[], 'Have the lot plowed and the runs groomed before 9:00']],
    tips: ['Long lift lines, bare spots, a snowy lot and a high price bring bad reviews.', 'The Overview page lists what needs you today.'] },
  { id: 'move', title: 'Getting around', about: 'Swap machines with one button, or walk up to one. A snowmobile comes with every mountain.',
    steps: [[['triangle'], 'Get in or on what is next to you'], [['l1', 'r1'], 'Swap to another machine, from anywhere on the hill'], [['l3'], 'Click the left stick to get out. Click again for skis, the snowboard, and boots'], [['circle'], 'Hold for the quick wheel: reset, lights, map and this help']],
    tips: ['If you are moving, the machine brakes first and then lets you out.', 'The snowmobile by the garage is the quickest way to a hurt skier. Stop beside them and load them on the rescue sled.'] },
];

/** What is worth explaining right here. */
export function topicHere(g: Game): string {
  const p = g.focusOn, m = g.at >= 0 ? g.machines[g.at] : null, s = g.hill.resort.s, by = (x: number, z: number, r: number) => Math.hypot(x - p.x, z - p.z) < r;
  if (g.hill.load && g.hill.load.kind in FEATURE) return 'jumps';
  if (s.park?.items.some((o) => by(o.x, o.z, 24))) return 'jumps';
  if (g.hill.load?.kind === 'gun' || (!m && s.guns.some((o) => by(o.x, o.z, 12)))) return 'guns';
  if (g.hill.haul.near(p.x, p.z) < 9 || (m?.kind === 'truck' && s.trailer.on === m.id)) return 'trailer';
  if (m?.kind === 'blower') return 'blower';
  if (m?.kind === 'truck' || m?.kind === 'quad') return 'plow';
  if (m?.tiller) return 'groom';
  return s.phase === 'before' && !m ? 'open' : 'move';
}

export function helpPage(g: Game, first?: string): HTMLElement {
  const box = h('div.two');
  let at = first ?? topicHere(g);
  const draw = (focus?: string) => {
    const t = TOPICS.find((q) => q.id === at)!, jumps = t.id === 'jumps' ? (g.hill.resort.s.park?.items ?? []).filter((o) => isJump(o.kind)) : [];
    box.replaceChildren(
      h('div', null, h('h2', null, 'Help'), h('div.list', { style: 'padding-left:.95rem' }, ...TOPICS.map((q) => button(q.title, () => { at = q.id; draw(q.id); }, { key: q.id, first: q.id === at, note: q.id === at ? 'Showing' : undefined })))),
      h('div.help', null, h('h2', null, t.title), h('p', null, t.about), h('ol', null, ...t.steps.map(([gl, text]) => h('li', null, ...gl.map((x) => glyph(x)), h('span', null, text)))),
        ...(jumps.length ? [h('h3', null, 'Your jumps now'), ...jumps.map((o) => h('p', null, `${spec(o).name}: ${Math.round(shapeOf(g.world.snow, o) * 100)}% in shape`))] : []),
        ...(t.tips ? [h('h3', null, 'Good to know'), h('ul', null, ...t.tips.map((x) => h('li', null, x)))] : [])));
    if (focus) g.menus.refocus(focus);
  };
  draw();
  return box;
}
