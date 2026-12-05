import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from './app.ts';
import { addOwnPlace, fromWire, ownPlaces, PLACE_NONE, placeLabel, placeList, removeOwnPlace, setSiteInfo, siteInfo, toWire } from './places.ts';

class FakeStorage {
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null; }
  setItem(k: string, v: string) { (this as unknown as Record<string, string>)[k] = String(v); }
  removeItem(k: string) { delete (this as unknown as Record<string, string>)[k]; }
}
beforeEach(() => vi.stubGlobal('localStorage', new FakeStorage()));
afterEach(() => { vi.unstubAllGlobals(); app.setProfile('hollow'); });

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

  it('in shelter mode says the site\'s name for a place, the family\'s own, or its number', () => {
    app.setProfile('shelter');
    setSiteInfo({ places: 3, names: ['Front desk', '', 'Clinic room'], harm: 'Ask for the duty manager' });
    expect(addOwnPlace('  Home ')).toBe(24);
    const at = (n: number) => { const w = toWire(n); return placeLabel(w.level, w.sector); };
    expect([at(1), at(2), at(3), at(24), at(10), at(0)]).toEqual(['Front desk', 'Place 2', 'Clinic room', 'Home', 'Place 10', 'Place not given']);
  });
});

describe('places on air (PKT-012)', () => {
  it('maps places 1 to 24 to level 1 to 6 by sector 0 to 3 and back; place 0, and anything else, to level 0, sector 0', () => {
    for (let n = 1; n <= 24; n++) {
      const w = toWire(n);
      expect(w.level).toBeGreaterThanOrEqual(1);
      expect(w.level).toBeLessThanOrEqual(6);
      expect(w.sector).toBeLessThanOrEqual(3);
      expect(fromWire(w.level, w.sector)).toBe(n);
    }
    expect([toWire(1), toWire(5), toWire(24)]).toEqual([{ level: 1, sector: 0 }, { level: 2, sector: 0 }, { level: 6, sector: 3 }]);
    for (const n of [0, -1, 25, 1.5, NaN]) expect(toWire(n)).toBe(PLACE_NONE);
    expect([fromWire(0, 0), fromWire(7, 0), fromWire(1, 4), fromWire(0, 2)]).toEqual([0, 0, 0, 0]);
  });
});

describe('the family\'s own places', () => {
  it('number down from 24 above the site\'s, keep their numbers when one goes, and stop when none is free', () => {
    setSiteInfo({ places: 21, names: [], harm: '' });
    expect(siteInfo()!.names).toHaveLength(21);
    expect([addOwnPlace('Home'), addOwnPlace('School'), addOwnPlace('Clinic')]).toEqual([24, 23, 22]);
    expect(addOwnPlace('Park')).toBe(0); // 22 to 24 are taken, 1 to 21 are the site's
    removeOwnPlace(23);
    expect(addOwnPlace('Park')).toBe(23);
    expect(addOwnPlace('   ')).toBe(0);
    expect(ownPlaces()).toEqual([[24, 'Home'], [22, 'Clinic'], [23, 'Park']]);
    expect(placeList().slice(21).map((p) => p.n)).toEqual([24, 23, 22]);
  });

  it('read a damaged store as none', () => {
    localStorage.setItem('stratum.places', '{"not":"a list"}');
    localStorage.setItem('stratum.site', 'nonsense');
    expect([ownPlaces(), siteInfo(), placeList()]).toEqual([[], null, []]);
  });
});
