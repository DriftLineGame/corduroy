import { describe, expect, it } from 'vitest';
import { Terrain } from '../src/world/terrain';
import { SnowGrid } from '../src/world/snow';
import { BUILDINGS, LOT } from '../src/world/layout';
import { shovelRound } from '../src/world/shovel';

describe('snow around the buildings', () => {
  it('never buries them, however long nobody plows, and leaves the lot and the hill alone', () => {
    const snow = new SnowGrid(new Terrain());
    for (let k = 0; k < snow.depth.length; k += 1) snow.snowfall(k, 3);
    const lot = snow.depthAt(LOT.x, LOT.z), far = snow.depthAt(0, 100);
    expect(shovelRound(snow, 0, 0, true)).toBeGreaterThan(100);
    for (const b of BUILDINGS) expect(snow.depthAt(b.x, b.z), b.part).toBeLessThan(1.1);
    expect(snow.depthAt(LOT.x, LOT.z)).toBe(lot); expect(snow.depthAt(0, 100)).toBe(far);
    expect(shovelRound(snow, 0, 0, true)).toBe(0); // and a second look finds nothing to do
  });
  it('does nothing where someone is watching', () => {
    const snow = new SnowGrid(new Terrain()); for (let k = 0; k < snow.depth.length; k++) snow.snowfall(k, 2);
    const b = BUILDINGS[2], was = snow.depthAt(b.x, b.z); shovelRound(snow, b.x, b.z, false); expect(snow.depthAt(b.x, b.z)).toBe(was);
    for (let i = 0; i < 80; i++) shovelRound(snow, 400, -400, false); expect(snow.depthAt(b.x, b.z)).toBeLessThan(1);
  });
});
