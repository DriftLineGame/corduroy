import type { Resort } from './resort';
import { money } from './data';

/** What the kitchen cooks with. One case is `pack` portions. */
export type Stuff = 'cocoa' | 'coffee' | 'potato' | 'bread' | 'beef' | 'cheese' | 'beans' | 'dough';
export const STUFF: Record<Stuff, { name: string; pack: number; cost: number }> = {
  cocoa: { name: 'Cocoa and milk', pack: 60, cost: 54 }, coffee: { name: 'Coffee', pack: 80, cost: 48 }, potato: { name: 'Potatoes', pack: 50, cost: 55 }, bread: { name: 'Buns and bread', pack: 48, cost: 34 },
  beef: { name: 'Ground beef', pack: 40, cost: 112 }, cheese: { name: 'Cheese', pack: 60, cost: 72 }, beans: { name: 'Beans and tomatoes', pack: 40, cost: 44 }, dough: { name: 'Dough and flour', pack: 50, cost: 40 },
};
export type DishId = 'cocoa' | 'coffee' | 'burger' | 'chili' | 'melt' | 'fries' | 'bun' | 'pizza' | 'poutine';
/** What is on the menu. fair is what guests expect to pay, like is how many want it, and uses is what one plate takes. */
export const DISH: Record<DishId, { name: string; fair: number; like: number; drink?: boolean; uses: Stuff[]; /** Needs the better kitchen. */ more?: boolean }> = {
  cocoa: { name: 'Hot chocolate', fair: 5, like: 1.3, drink: true, uses: ['cocoa'] }, coffee: { name: 'Coffee', fair: 3.5, like: 1, drink: true, uses: ['coffee'] },
  burger: { name: 'Burger', fair: 15, like: 1.25, uses: ['bread', 'beef', 'cheese'] }, chili: { name: 'Bowl of chili', fair: 12, like: 0.9, uses: ['beans', 'beef'] }, melt: { name: 'Grilled cheese', fair: 9.5, like: 0.8, uses: ['bread', 'cheese'] },
  fries: { name: 'Fries', fair: 7, like: 1, uses: ['potato'] }, bun: { name: 'Cinnamon bun', fair: 6, like: 0.7, uses: ['dough'] }, pizza: { name: 'Pizza slice', fair: 8.5, like: 1.2, uses: ['dough', 'cheese'], more: true }, poutine: { name: 'Poutine', fair: 12.5, like: 1.1, uses: ['potato', 'cheese'], more: true },
};
export const DISHES = Object.keys(DISH) as DishId[]; export const STUFFS = Object.keys(STUFF) as Stuff[];
export interface Chef { id: string; name: string; skill: number; pay: number; note: string }
/** pay is for a week, while the hill is open. */
export const CHEFS: Chef[] = [
  { id: 'marlow', name: 'Marlow Finch', skill: 0.35, pay: 640, note: 'Simple food, made fast' },
  { id: 'sandhu', name: 'Priya Sandhu', skill: 0.65, pay: 980, note: 'Ran a busy diner for ten years' },
  { id: 'teo', name: 'Teo Marchetti', skill: 0.92, pay: 1550, note: 'People will talk about this kitchen' },
];
export const chefOf = (id: string): Chef | undefined => CHEFS.find((c) => c.id === id);

export type Cases = Partial<Record<Stuff, number>>;
/** A pallet of food on its way or standing outside. y is how high it is held, above the snow. */
export interface Pallet { id: string; x: number; z: number; yaw: number; cases: Cases }
export interface Kitchen {
  chef: string; menu: Record<DishId, { on: boolean; price: number }>; stock: Record<Stuff, number>;
  /** The list the chef has sent, waiting for a yes. */ list: { day: number; cases: Cases } | null;
  /** Ordered and paid for, and the morning it comes. */ coming: { day: number; cases: Cases }[];
  pallets: Pallet[]; /** Brought to the kitchen so far. */ brought: number;
  /** This week and the last one: plates sold, money in, guests who found nothing. */ week: Week; last: Week | null; moaned: number;
}
export interface Week { plates: Partial<Record<DishId, number>>; took: number; spent: number; served: number; empty: number }
const week = (): Week => ({ plates: {}, took: 0, spent: 0, served: 0, empty: 0 });
export const newKitchen = (): Kitchen => ({
  chef: '', menu: Object.fromEntries(DISHES.map((d) => [d, { on: true, price: DISH[d].fair }])) as Kitchen['menu'], stock: Object.fromEntries(STUFFS.map((k) => [k, 0])) as Kitchen['stock'],
  list: null, coming: [], pallets: [], brought: 0, week: week(), last: null, moaned: -1,
});

/** Where a delivery is set down, and where the kitchen takes it in: x, z, how far off still counts, and the way a pallet faces. */
export const DROP = { x: -14, z: 226, yaw: Math.PI / 2 }; export const DOCK = { x: -44.15, z: 232.4, r: 2.7 };
export const FORKLIFT = { uid: 'forklift', x: -20, z: 219.5 };

/** How much guests want a dish at this price. Nothing at twice what they expect. */
const pull = (d: DishId, price: number, skill: number): number => { const r = price / (DISH[d].fair * (0.92 + 0.22 * skill)); return DISH[d].like * Math.max(0, Math.min(1.25, 2 - r)); };
const MEAL = 0.82, DRINK = 0.62;

/** The food court: what is sold, what is left, and what the chef needs. */
export class Food {
  constructor(private readonly R: Resort) {}
  get k(): Kitchen { return (this.R.s.food ??= newKitchen()); }
  get chef(): Chef | undefined { return chefOf(this.k.chef); }
  can(d: DishId): boolean { return !DISH[d].more || !!this.R.s.extras.cafe; }
  /** On the menu, and there is something to make it from. */
  ready(d: DishId): boolean { const k = this.k; return k.menu[d].on && this.can(d) && DISH[d].uses.every((u) => k.stock[u] > 0); }
  get open(): boolean { return !!this.chef && DISHES.some((d) => this.ready(d)); }
  /** One word on how the kitchen is doing. */
  get state(): string { const k = this.k; return !this.chef ? 'Closed. It needs a chef' : this.open ? DISHES.some((d) => k.menu[d].on && this.can(d) && !this.ready(d)) ? 'Open, but some dishes have run out' : 'Open' : DISHES.some((d) => k.menu[d].on && this.can(d)) ? 'Closed. There is nothing to cook with' : 'Closed. Nothing is on the menu'; }

  hire(id: string): string {
    const k = this.k, c = chefOf(id); if (!c) return 'No such chef'; if (k.chef === id) return '';
    k.chef = id; this.R.tell(`${c.name} runs the kitchen now`);
    if (!k.list && !k.coming.length && !k.pallets.length) this.ask();
    return '';
  }
  letGo(): void { const c = this.chef; if (!c) return; this.k.chef = ''; this.k.list = null; this.R.tell(`${c.name} has left. The food court is closed`); }
  price(d: DishId, v: number): void { this.k.menu[d].price = Math.round(Math.max(1, Math.min(40, v)) * 2) / 2; }

  // ------------------------------------------------------------------ selling
  /** How likely a hungry guest is to pick each dish, and how many buy a meal and a drink at all. */
  private wants(ready: (d: DishId) => boolean): { d: DishId; p: number }[] {
    const k = this.k, skill = this.chef?.skill ?? 0.5, out: { d: DishId; p: number }[] = [];
    for (const drink of [false, true]) {
      const on = DISHES.filter((d) => !!DISH[d].drink === drink && ready(d)).map((d) => ({ d, w: pull(d, k.menu[d].price, skill) })), all = on.reduce((n, o) => n + o.w, 0), like = on.reduce((n, o) => n + DISH[o.d].like, 0);
      // dear food sells less of everything, and so does a short menu
      const some = like ? (drink ? DRINK : MEAL) * Math.min(1.1, all / like) * Math.min(1, like / (drink ? 1.3 : 2.4)) : 0;
      if (all > 0) for (const o of on) out.push({ d: o.d, p: (o.w / all) * some });
    }
    return out;
  }
  /** Chance each hour that someone on the hill goes in to eat. */
  hunger(h: number, temp: number): number { return (h > 11.4 && h < 13.6 ? 1.05 : h > 17.4 && h < 20 ? 0.8 : 0.26) * (temp < -12 ? 1.25 : 1); }
  /** One guest at the counter. Returns what it cost them against what they expected, and how many things they got. */
  serve(r: () => number): { got: number; paid: number; ratio: number } {
    const k = this.k, W = k.week, list = this.wants((d) => this.ready(d)); let got = 0, paid = 0, fair = 0;
    for (const drink of [false, true]) {
      let x = r();
      for (const o of list) { if (!!DISH[o.d].drink !== drink) continue; if ((x -= o.p) >= 0) continue; got++; paid += k.menu[o.d].price; fair += DISH[o.d].fair; for (const u of DISH[o.d].uses) k.stock[u]--; W.plates[o.d] = (W.plates[o.d] ?? 0) + 1; break; }
    }
    if (paid) { this.R.pay('Food court', paid); W.took += paid; W.served++; } else if (!list.some((o) => !DISH[o.d].drink)) W.empty++;
    return { got, paid, ratio: fair ? paid / fair : 1 };
  }

  // ------------------------------------------------------------------ the weekly list
  /** Guests the chef expects in a week: like the last days, or a guess before the hill has opened. */
  private expect(): number { const d = this.R.s.reports.slice(0, 7).filter((o) => o.guests > 0), mean = d.length ? d.reduce((n, o) => n + o.guests, 0) / d.length : 90; return Math.max(60, mean) * 7; }
  /** Portions of everything a week takes, from the menu as it stands. */
  use(): Record<Stuff, number> {
    const out = Object.fromEntries(STUFFS.map((u) => [u, 0])) as Record<Stuff, number>, n = this.expect() * 0.8;
    for (const o of this.wants((d) => this.k.menu[d].on && this.can(d))) for (const u of DISH[o.d].uses) out[u] += o.p * n;
    return out;
  }
  /** Exactly what is missing for the coming week, in whole cases, with a little to spare. */
  needs(): Cases {
    const k = this.k, use = this.use(), out: Cases = {};
    for (const u of STUFFS) { let have = k.stock[u]; for (const q of [...k.coming, ...k.pallets]) have += (q.cases[u] ?? 0) * STUFF[u].pack; const n = Math.ceil((use[u] * 1.12 - have) / STUFF[u].pack); if (n > 0) out[u] = n; }
    return out;
  }
  ask(): boolean {
    const c = this.chef, k = this.k; if (!c) return false;
    const cases = this.needs(); if (!Object.keys(cases).length) { k.list = null; return false; }
    k.list = { day: this.R.day, cases }; this.R.tell(`${c.name} sent the food list for the week: ${money(this.cost(cases))}. Look on the Lodge page`, true); return true;
  }
  cost(c: Cases): number { let n = 0; for (const u of STUFFS) n += (c[u] ?? 0) * STUFF[u].cost; return n; }
  change(u: Stuff, d: number): void { const l = this.k.list; if (!l) return; const n = Math.max(0, Math.min(40, (l.cases[u] ?? 0) + d)); if (n) l.cases[u] = n; else delete l.cases[u]; }
  order(): string {
    const k = this.k, l = k.list; if (!l) return 'There is no list to order'; const v = this.cost(l.cases); if (!v) return 'There is nothing on the list';
    const no = this.R.spend('Food supplies', v); if (no) return no;
    k.week.spent += v; k.list = null; k.coming.push({ day: this.R.day + 1, cases: l.cases });
    if (this.R.s.free) this.arrive(); else this.R.tell('Food ordered. A pallet comes tomorrow at 7:00');
    return '';
  }
  /** Set down what is due. Pallets stand side by side if the last one is still there. */
  private arrive(): void {
    const k = this.k, due = k.coming.filter((o) => this.R.s.free || o.day <= this.R.day); if (!due.length) return;
    k.coming = k.coming.filter((o) => !due.includes(o));
    for (const o of due) { let i = 0; while (i < 5 && k.pallets.some((p) => Math.hypot(p.x - DROP.x, p.z - (DROP.z + i * 2.2)) < 1.6)) i++; k.pallets.push({ id: `pallet-${this.R.s.next++}`, x: DROP.x, z: DROP.z + i * 2.2, yaw: DROP.yaw, cases: o.cases }); }
    this.R.tell('A pallet of food is outside. Bring it to the delivery door behind the lodge with the forklift', true);
  }
  /** At the door behind the lodge: the kitchen takes it in. */
  take(id: string): boolean {
    const k = this.k, p = k.pallets.find((o) => o.id === id); if (!p || Math.hypot(p.x - DOCK.x, p.z - DOCK.z) > DOCK.r) return false;
    k.pallets = k.pallets.filter((o) => o !== p); for (const u of STUFFS) k.stock[u] += (p.cases[u] ?? 0) * STUFF[u].pack; k.brought++;
    this.R.tell(this.chef ? 'The food is in the kitchen. The food court is stocked' : 'The food is in the store room. Now it needs a chef', true); return true;
  }

  // ------------------------------------------------------------------ days and weeks
  morning(): void {
    const had = this.k.pallets.length; this.arrive(); const k = this.k, c = this.chef; if (!c || k.pallets.length > had) return;
    if (k.list && this.R.day > k.list.day + 1) this.R.tell(`${c.name} is still waiting for the food list`);
    else if (k.pallets.length && k.pallets.some((p) => Math.hypot(p.x - DROP.x, p.z - DROP.z) < 14) && !k.coming.length && !this.open) this.R.tell('The kitchen has nothing to cook with. The food is still outside');
    else if (!k.list && !k.coming.length && !k.pallets.length && this.R.s.phase === 'season') { const use = this.use(), out = STUFFS.filter((u) => use[u] > 0 && k.stock[u] < (use[u] / 7) * 1.2); if (out.length && k.moaned !== this.R.day) { k.moaned = this.R.day; this.R.tell(`The kitchen is nearly out of ${out.slice(0, 3).map((u) => STUFF[u].name.toLowerCase()).join(', ')}`); this.ask(); } }
  }
  /** Saturday night: wages, the week's numbers, and next week's list. */
  weekEnd(): void { const k = this.k, c = this.chef; k.last = k.week; k.week = week(); if (!c || this.R.s.phase !== 'season') return; this.R.pay('Staff', -c.pay); if (!k.list) this.ask(); }
}
