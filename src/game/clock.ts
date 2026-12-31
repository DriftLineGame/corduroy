import { clamp } from '../world/noise';

export const SPEEDS = [1, 12, 72, 288] as const;
export type Speed = (typeof SPEEDS)[number];
export const OPEN = 9, CLOSE = 15.5;
/** Day 0 is December 1. */
const MONTHS: [string, number][] = [['Dec', 31], ['Jan', 31], ['Feb', 28], ['Mar', 31], ['Apr', 30], ['May', 31], ['Jun', 30], ['Jul', 31], ['Aug', 31], ['Sep', 30], ['Oct', 31], ['Nov', 30]];

/** In-game time. It only ever scales the clock, never how machines move. */
export class Clock {
  day = 14;
  hour = 6.6;
  speed: Speed = 12;
  /** The speed really used: machines at work can hold it back. */
  running(busy: boolean, slow: boolean): number { return busy && slow ? Math.min(this.speed, 12) : this.speed; }
  advance(dt: number, rate: number): void { this.add((dt * rate) / 3600); }
  add(hours: number): void {
    this.hour += hours;
    while (this.hour >= 24) { this.hour -= 24; this.day++; }
  }
  /** Jump forward to the next time the clock shows this hour. */
  skipTo(hour: number): void {
    if (hour <= this.hour + 1e-3) this.day++;
    this.hour = hour;
  }
  cycle(): Speed { return (this.speed = SPEEDS[(SPEEDS.indexOf(this.speed) + 1) % SPEEDS.length]); }
  get time(): string { return timeText(this.hour); }
  get date(): string { return dateText(this.day); }
}
export function timeText(hour: number): string {
  const m = Math.floor(hour * 60 + 1e-6);
  return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`;
}
export function dateText(day: number): string {
  let d = Math.floor(day) % 365;
  for (const [n, l] of MONTHS) { if (d < l) return `${n} ${d + 1}`; d -= l; }
  return '';
}
/** Air temperature at the base on a settled winter day. Real weather comes with a later chunk. */
export function temperature(day: number, hour: number): number {
  const swing = Math.cos(((hour - 14) / 24) * Math.PI * 2) * 3.4;
  const drift = Math.sin(day * 1.7) * 1.2 + Math.sin(day * 0.61 + 2) * 1.6;
  return clamp(-7.5 + swing + drift, -25, 4);
}
