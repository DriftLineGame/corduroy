export type Heading = 'Day passes' | 'Evening passes' | 'Food and rentals' | 'Food court' | 'Food supplies' | 'Prizes' | 'Contracts' | 'Loan' | 'Interest' | 'Staff' | 'Crew jobs' | 'Fuel' | 'Snowmaking' | 'Lights' | 'Repairs' | 'Machine rentals' | 'Machines' | 'Building' | 'Insurance' | 'Fees' | 'Overheads' | 'Sales' | 'Grant';
export const HEADINGS: Heading[] = ['Day passes', 'Evening passes', 'Food and rentals', 'Food court', 'Food supplies', 'Prizes', 'Contracts', 'Sales', 'Grant', 'Staff', 'Overheads', 'Crew jobs', 'Fuel', 'Snowmaking', 'Lights', 'Repairs', 'Machine rentals', 'Fees', 'Insurance', 'Machines', 'Building', 'Interest', 'Loan'];
export type Sums = Partial<Record<Heading, number>>;

/** The one place money moves. Cash is always the opening cash plus everything written here. */
export class Ledger {
  cash = 0;
  opening = 0;
  /** Totals by heading for each recent day, and for the whole winter and all time. */
  days: Record<number, Sums> = {};
  winter: Sums = {};
  all: Sums = {};
  start(cash: number): void { this.cash = this.opening = cash; this.days = {}; this.winter = {}; this.all = {}; }
  /** Money in is positive, money out negative. Kept to whole cents. */
  put(day: number, h: Heading, amount: number): void {
    const v = Math.round(amount * 100) / 100;
    if (!v) return;
    if (!Number.isFinite(v)) throw new Error(`Bad amount for ${h}`);
    this.cash = Math.round((this.cash + v) * 100) / 100;
    for (const s of [(this.days[day] ??= {}), this.winter, this.all]) s[h] = Math.round(((s[h] ?? 0) + v) * 100) / 100;
    for (const d in this.days) if (Number(d) < day - 21) delete this.days[d];
  }
  static sum(s: Sums | undefined): number { let t = 0; for (const k in s) t += s[k as Heading]!; return Math.round(t * 100) / 100; }
  /** Money earned from running the hill, without loans, machines or building. */
  static running(s: Sums | undefined): number { let t = 0; for (const k in s) if (k !== 'Loan' && k !== 'Machines' && k !== 'Building' && k !== 'Sales' && k !== 'Grant') t += s[k as Heading]!; return Math.round(t * 100) / 100; }
  get balanced(): boolean { return Math.abs(this.opening + Ledger.sum(this.all) - this.cash) < 0.011; }
  newWinter(): void { this.days = {}; this.winter = {}; }
  save(): object { return { cash: this.cash, opening: this.opening, days: this.days, winter: this.winter, all: this.all }; }
  load(s: any): void { this.cash = s.cash; this.opening = s.opening; this.days = s.days ?? {}; this.winter = s.winter ?? {}; this.all = s.all ?? {}; }
}
