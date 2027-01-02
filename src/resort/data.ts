/** Every price and number a player might care about, in one place. */
export type Difficulty = 'relaxed' | 'normal' | 'hard';
export interface Rules { cash: number; guests: number; picky: number; name: string; note: string }
export const DIFFICULTY: Record<Difficulty, Rules> = {
  relaxed: { cash: 350000, guests: 1.15, picky: -0.3, name: 'Relaxed', note: '$350,000 to start, forgiving guests, and the bank always waits' },
  normal: { cash: 250000, guests: 1, picky: 0, name: 'Normal', note: '$250,000 to start, fair guests. After three missed payments the bank sells a machine' },
  hard: { cash: 180000, guests: 0.92, picky: 0.25, name: 'Hard', note: '$180,000 to start, picky guests. Three missed payments and it is over' },
};
/** Paid once into every world that was started before new worlds began with more money. */
export const GRANT = 200000;
/** Parts of the real thing that can be switched off, whatever the difficulty. */
export const SWITCHES = {
  breakdowns: ['Breakdowns', 'Machines and the lift wear out and stop'],
  fuel: ['Fuel', 'Machines use fuel, and it costs money'],
  cold: ['Snowmaking needs cold', 'Guns only work below about -2 °C'],
  windHold: ['Wind holds', 'The lift stops in strong wind'],
  wild: ['Rare wild weather', 'Once or twice a winter: a rain storm, heat wave, ice storm, gale, deep freeze or giant snowstorm'],
  climate: ['Climate change', 'Each winter is a little warmer on average'],
} as const;
export type Switch = keyof typeof SWITCHES;

export type Tool = 'cat' | 'truck' | 'sled' | 'mulcher' | 'blower' | 'quad' | 'forklift';
export interface Model {
  id: string; name: string; kind: Tool; buy: number; rent: number; note: string;
  /** What the crew and the books see: working width in metres, metres a second at work, chance of trouble. */
  width: number; pace: number; wear: number;
  /** Litres an hour at work. */
  burn: number; tank: number;
}
export const MODELS: Model[] = [
  { id: 'cat', name: 'Old snowcat', kind: 'cat', buy: 0, rent: 0, width: 8, pace: 4.2, wear: 1, burn: 22, tank: 180, note: 'Loud, slow and a bit loose. 8 m wide' },
  { id: 'truck', name: 'Old plow truck', kind: 'truck', buy: 0, rent: 0, width: 2.5, pace: 6, wear: 1, burn: 14, tank: 90, note: 'Narrow plow and a lot of rust' },
  { id: 'cat2', name: 'Mid-size snowcat', kind: 'cat', buy: 95000, rent: 1900, width: 10, pace: 5.2, wear: 0.4, burn: 26, tank: 240, note: '10 m wide, quicker and much more reliable' },
  { id: 'cat3', name: 'Winch snowcat', kind: 'cat', buy: 240000, rent: 4800, width: 12, pace: 6.4, wear: 0.3, burn: 34, tank: 320, note: '12 m wide. Its winch holds it on the steepest runs' },
  { id: 'truck2', name: 'Heavy plow truck', kind: 'truck', buy: 38000, rent: 760, width: 3.6, pace: 8, wear: 0.4, burn: 20, tank: 160, note: 'A wide plow and the weight to push with' },
  { id: 'sled', name: 'Snowmobile and rescue sled', kind: 'sled', buy: 11000, rent: 220, width: 1, pace: 15, wear: 0.6, burn: 8, tank: 40, note: 'The fast way around. Brings hurt skiers down' },
  { id: 'mulcher', name: 'Forestry mulcher', kind: 'mulcher', buy: 130000, rent: 2600, width: 3.2, pace: 1.6, wear: 0.7, burn: 38, tank: 260, note: 'Chews brush and trees to clear a run' },
  { id: 'blower', name: 'Loader with snow blower', kind: 'blower', buy: 64000, rent: 980, width: 2.2, pace: 1.6, wear: 0.4, burn: 28, tank: 130, note: 'Eats deep drifts and banks. Aim the chute and choose how far it throws, 5 to 18 m. You drive this one yourself' },
  { id: 'blower2', name: 'Big rotary blower', kind: 'blower', buy: 165000, rent: 2500, width: 3, pace: 2, wear: 0.35, burn: 46, tank: 260, note: 'Twice the appetite and throws up to 32 m: clear the lot and put the snow where a run needs it. You drive this one yourself' },
  { id: 'quad', name: 'Quad with plow', kind: 'quad', buy: 9500, rent: 190, width: 1.4, pace: 5, wear: 0.5, burn: 5, tank: 20, note: 'Quick and nimble. Its small plow fits between parked cars and round buildings' },
  { id: 'forklift', name: 'Forklift', kind: 'forklift', buy: 0, rent: 0, width: 1, pace: 2, wear: 0.2, burn: 6, tank: 45, note: 'Moves pallets of food and supplies' },
];
export const MODEL = Object.fromEntries(MODELS.map((m) => [m.id, m])) as Record<string, Model>;

export interface GunModel { id: string; name: string; buy: number; rent: number; m3: number; reach: number; spread: number; cost: number }
export const GUNS: Record<string, GunModel> = {
  gun: { id: 'gun', name: 'Old snow gun', buy: 0, rent: 0, m3: 55, reach: 26, spread: 0.36, cost: 9 },
  gun2: { id: 'gun2', name: 'Portable snow gun', buy: 14000, rent: 280, m3: 120, reach: 38, spread: 0.42, cost: 15 },
};
export const HYDRANT = { buy: 4000, reach: 45 };
export const TOWER = { buy: 6500, rent: 130, reach: 34 };

export interface LiftModel { id: string; name: string; buy: number; perHour: number; speed: number; seats: number; /** Extra staff and power each week. */ weekly: number; wear: number; wind: number; note: string }
export const LIFTS: LiftModel[] = [
  { id: 'double', name: 'Old double chair', buy: 0, perHour: 700, speed: 2.3, seats: 2, weekly: 0, wear: 1, wind: 15, note: 'Stops now and then' },
  { id: 'quad', name: 'Fixed quad', buy: 320000, perHour: 1800, speed: 2.5, seats: 4, weekly: 2600, wear: 0.22, wind: 17, note: 'Reliable' },
  { id: 'express', name: 'High-speed quad', buy: 900000, perHour: 2600, speed: 5, seats: 4, weekly: 6500, wear: 0.16, wind: 20, note: 'Fast, and sits in wind better' },
];
export const LIFTMODEL = Object.fromEntries(LIFTS.map((l) => [l.id, l])) as Record<string, LiftModel>;

/** Things that are bought once for the base. */
export const EXTRAS = {
  lot: { name: 'Bigger parking lot', buy: 26000, note: 'Paves 20 m more on the north side, with room for 40 more cars. It is more to plow, too' },
  bus: { name: 'More buses from town', buy: 42000, note: 'The bus runs twice as often and brings up to 260 more guests a day' },
  bay: { name: 'Another garage bay', buy: 18000, note: 'Shelter for one more machine' },
  cafe: { name: 'Better lodge kitchen', buy: 34000, note: 'Pizza and poutine for the food court, and happier guests' },
  sign: { name: 'New trail signs', buy: 6000, note: 'Fewer lost and unhappy beginners' },
} as const;
export type Extra = keyof typeof EXTRAS;

/** The second mountain: the lease, its lift and two runs. */
export const SUMMIT_LIFT = { name: 'Summit chair', buy: 700000, perHour: 1200, speed: 2.6, weekly: 4200, wind: 11 };
export const LOAN = { start: 180000, rate: 0.06, weekly: 2500 };
/** Paid every open day, and for every guest. Lift crew, patrol, tickets and cleaning. */
export const RUNNING = { day: 480, guest: 22, crowd: 0.155, big: 250, liftHour: 42, eveningHour: 130, weekly: 1500, shut: 90 };
export const FOOD = 7;
export const FUEL_PRICE = 1.7;
export const SEASON_MAX = 150;
export const CLEARING = 26; // dollars for each tree or bush crew take out
export const RUN_COST = { metre: 38, tree: 0 };

export interface Hand { id: string; name: string; skill: number; rate: number; note: string }
/** People who can be hired. Skill runs from 0 to 1, rate is dollars an hour while on a job. */
export const HANDS: Hand[] = [
  { id: 'nell', name: 'Nell Okafor', skill: 0.55, rate: 31, note: 'Steady, and never late' },
  { id: 'bram', name: 'Bram Tolley', skill: 0.38, rate: 23, note: 'New, cheap and keen' },
  { id: 'ines', name: 'Ines Vidal', skill: 0.82, rate: 47, note: 'Fifteen winters in a snowcat' },
  { id: 'gus', name: 'Gus Harrow', skill: 0.68, rate: 38, note: 'Can fix anything with a motor' },
  { id: 'tamsin', name: 'Tamsin Wray', skill: 0.48, rate: 27, note: 'Quick, a little rough' },
  { id: 'odd', name: 'Odd Lindqvist', skill: 0.92, rate: 62, note: 'The best there is, and knows it' },
];

export interface Local { id: string; name: string; what: string; run: string; likes: 'groom' | 'powder' | 'quiet' | 'park' | 'night' | 'value' }
/** The regulars. They come most days, notice things, and can be lost. */
export const LOCALS: Local[] = [
  { id: 'walt', name: 'Walt', what: 'the old skier who is always first in line', run: 'green', likes: 'groom' },
  { id: 'june', name: 'June', what: 'a ski teacher with a trail of children behind her', run: 'green', likes: 'groom' },
  { id: 'dez', name: 'Dez', what: 'a snowboarder who lives for powder', run: 'blue', likes: 'powder' },
  { id: 'priya', name: 'Priya', what: 'a nurse who rides after night shifts', run: 'blue', likes: 'quiet' },
  { id: 'hank', name: 'Hank', what: 'the one with his own sandwiches, who counts every dollar', run: 'green', likes: 'value' },
  { id: 'mika', name: 'Mika', what: 'a racer chasing the steepest line', run: 'black', likes: 'groom' },
];
export const money = (v: number): string => `${v < 0 ? '-' : ''}$${Math.abs(Math.round(v)).toLocaleString('en-CA')}`;
