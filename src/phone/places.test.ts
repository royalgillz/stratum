import { describe, expect, it } from 'vitest';
import { PLACE_NONE, placeLabel } from './places.ts';

// The seam other screens render places through: whoever builds named places keeps these lines true.
describe('placeLabel', () => {
  it('says District 7\'s places as before, level 1 to 6 and sector A to D', () => {
    for (let level = 1; level <= 6; level++) {
      for (let sector = 0; sector <= 3; sector++) expect(placeLabel(level, sector)).toBe(`Level ${level}, sector ${'ABCD'[sector]}`);
    }
  });

  it('says place 0 as not given', () => {
    expect(PLACE_NONE).toEqual({ level: 0, sector: 0 });
    expect(placeLabel(PLACE_NONE.level, PLACE_NONE.sector)).toBe('Place not given');
  });
});
