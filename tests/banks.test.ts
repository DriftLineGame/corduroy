import { describe, expect, it } from 'vitest';
import { terrain } from './world';
import { SnowGrid } from '../src/world/snow';
import { FineSnow } from '../src/world/finesnow';
import { CELL, HALF } from '../src/world/layout';

// Far away, snow is drawn from a 2 m grid. The piles on it have to stand there too, or they grow out of the ground as you come closer.
describe('banks seen from far off', () => {
  const snow = new SnowGrid(terrain), f = snow.fine, i = Math.round((60 + HALF) / CELL), j = Math.round((250 + HALF) / CELL);
  it('is nothing on open snow', () => { expect(f.mean(i, j)).toBe(0); expect(f.mean(0, 0)).toBe(0); });
  it('keeps the average height of a bank', () => {
    const a = FineSnow.cell(i * CELL - HALF), b = FineSnow.cell(j * CELL - HALF);
    for (let y = -6; y <= 6; y++) for (let x = -40; x <= 40; x++) f.set(a + x, b + y, 0.8 * (1 - (y / 6) ** 2), 0.3);
    expect(f.mean(i, j)).toBeGreaterThan(0.5); expect(f.mean(i, j)).toBeLessThan(0.8); expect(f.mean(i, j + 2)).toBeLessThan(0.05);
    // all of the snow in it is still there when it is added up from the grid
    let fine = 0, far = 0;
    for (let y = -24; y <= 24; y++) for (let x = -24; x <= 24; x++) fine += f.h(a + x, b + y);
    for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) far += f.mean(i + x, j + y) * 64;
    expect(Math.abs(far - fine) / fine).toBeLessThan(0.2);
  });
  it('asks for the far picture to be drawn again when a tile is let go', () => {
    snow.bands.fill(0); f.drop([...f.tiles.keys()][0]); expect(snow.bands.some((v) => v === 1)).toBe(true);
  });
});
