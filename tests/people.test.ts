import { describe, expect, it } from 'vitest';
import { POSES, STAFF, STRIDE, outfit, type Look } from '../src/render/crowd';
import { PARTS, parts } from '../src/game/rider';

const fresh = (): Look => ({ mask: 0, pattern: 0, size: 1, wide: 1, head: 1, kid: false });
describe('what people wear', () => {
  const all = Array.from({ length: 1000 }, (_, i) => outfit((i + 0.5) / 1000, fresh())), has = (l: Look, ...p: (typeof PARTS)[number][]) => (l.mask & parts(...p)) !== 0;
  it('is the same every time you see them', () => { for (const s of [0.1, 0.5, 0.913]) expect(outfit(s, fresh())).toEqual(outfit(s, fresh())); });
  it('covers every head once, and every pair of eyes once', () => {
    for (const l of all) { expect(has(l, 'helmet', 'beanie', 'hair')).toBe(true); expect(has(l, 'helmet') && has(l, 'beanie', 'hair')).toBe(false); expect(has(l, 'goggles')).toBe(!has(l, 'shades')); expect(has(l, 'goggles')).toBe(has(l, 'helmet')); }
  });
  it('differs from one person to the next', () => {
    expect(new Set(all.slice(0, 100).map((l) => `${l.mask},${l.pattern}`)).size).toBeGreaterThan(55);
    for (const p of ['helmet', 'beanie', 'pom', 'braids', 'scarf', 'pack', 'coat'] as const) { const n = all.filter((l) => has(l, p)).length; expect(n).toBeGreaterThan(40); expect(n).toBeLessThan(800); }
  });
  it('has children, who are smaller, with bigger heads, and wear helmets', () => {
    const kids = all.filter((l) => l.kid); expect(kids.length).toBeGreaterThan(60); expect(kids.length).toBeLessThan(220);
    for (const k of kids) { expect(k.size).toBeLessThan(0.85); expect(k.head).toBeGreaterThan(1.1); expect(has(k, 'helmet')).toBe(true); }
    for (const l of all) if (!l.kid) { expect(l.size).toBeGreaterThanOrEqual(0.9); expect(l.size).toBeLessThan(1.04); }
  });
  it('puts staff in one uniform', () => { const a = [0.13, 0.47, 0.53, 0.86].map((s) => outfit(STAFF + s, fresh())); expect(new Set(a.map((l) => l.pattern)).size).toBe(1); for (const l of a) { expect(l.kid).toBe(false); expect(has(l, 'beanie')).toBe(true); } });
  it('never shows things in the hands unless asked', () => { for (const l of all) expect(has(l, 'skis', 'board', 'phone', 'cup')).toBe(false); });
});
it('has every frame of each way of walking', () => { for (const k of ['w', 's', 'b']) { const at = POSES.foot.indexOf(`${k}0`); for (let i = 0; i < STRIDE; i++) expect(POSES.foot[at + i]).toBe(`${k}${i}`); } });
