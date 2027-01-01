import { describe, expect, it } from 'vitest';
import { STARS, dayNumber, moonLit, moonPlace, siderealAngle, skyTurn, sunPlace } from '../src/world/stars';
import { sunDirection } from '../src/render/sky';

const see = (at: number[], hour: number, day: number, year = 0) => { const m = skyTurn(siderealAngle(hour, day, year)), v = [0, 1, 2].map((r) => m[r * 3] * at[0] + m[r * 3 + 1] * at[1] + m[r * 3 + 2] * at[2]); return { high: (Math.asin(v[1]) * 180) / Math.PI, toward: ((Math.atan2(v[0], -v[2]) * 180) / Math.PI + 360) % 360 }; };
const star = (g: string, n = 0) => STARS.filter((s) => s.group === g)[n].at;

describe('the night sky over Vancouver Island', () => {
  it('keeps the pole star due north, as high as the latitude', () => {
    for (const h of [18, 22, 2, 6]) { const p = see(star('UrsaMinor'), h, 20); expect(p.high).toBeGreaterThan(48.7); expect(p.high).toBeLessThan(50.7); expect(Math.min(p.toward, 360 - p.toward)).toBeLessThan(1.5); }
  });
  it('stands Orion due south around eleven at night at new year', () => {
    const p = see(star('Orion', 4), 23.4, 31); // the middle of the belt
    expect(p.high).toBeGreaterThan(38); expect(p.high).toBeLessThan(40); expect(Math.abs(p.toward - 180)).toBeLessThan(8);
    // it comes up in the east in the evening and is down by sunrise
    expect(see(star('Orion', 4), 19, 31).toward).toBeLessThan(125); expect(see(star('Orion', 4), 7, 31).high).toBeLessThan(0);
  });
  it('keeps Sirius low and Capella nearly overhead on a winter midnight', () => {
    expect(see(star('CanisMajor'), 0.5, 32).high).toBeCloseTo(23.5, 0); expect(see(star('Auriga'), 23.2, 20).high).toBeGreaterThan(80);
  });
  // the hill keeps one noon all winter, as clocks do; the real one wanders by up to 24 minutes, or 6 degrees
  it('agrees with the sun that lights the hill', () => {
    for (const [h, d] of [[9, 5], [12.2, 40], [16, 90]]) { const q = sunPlace(dayNumber(h, d, 0)), m = skyTurn(siderealAngle(h, d, 0)), g = sunDirection(h, d); const c = g.x * (m[0] * q[0] + m[1] * q[1] + m[2] * q[2]) + g.y * (m[3] * q[0] + m[4] * q[1] + m[5] * q[2]) + g.z * (m[6] * q[0] + m[7] * q[1] + m[8] * q[2]); expect((Math.acos(Math.min(1, c)) * 180) / Math.PI).toBeLessThan(6); }
  });
  it('has the real moons of the winter of 2026: new on December 9, full on December 23', () => {
    const lit = (d: number) => moonLit(dayNumber(18, d, 0));
    expect(lit(8)).toBeLessThan(0.02); expect(lit(22)).toBeGreaterThan(0.985); expect(lit(0)).toBeGreaterThan(0.3); expect(lit(0)).toBeLessThan(0.65); expect(lit(16)).toBeGreaterThan(0.35); expect(lit(16)).toBeLessThan(0.7);
    // full again a month later, and a full winter moon rides high at midnight
    expect(lit(52)).toBeGreaterThan(0.97); expect(see(moonPlace(dayNumber(24, 22, 0)), 24, 22).high).toBeGreaterThan(55);
  });
  it('lists the sky well enough to find your way: every shape has its stars, none below the horizon for ever', () => {
    expect(STARS.length).toBeGreaterThan(200); for (const s of STARS) { expect(Math.hypot(...s.at)).toBeCloseTo(1, 6); expect(s.tint).toBeTruthy(); expect(Number.isFinite(s.mag)).toBe(true); expect(Math.asin(s.at[2]) * 57.3).toBeGreaterThan(-40.3); }
  });
});
