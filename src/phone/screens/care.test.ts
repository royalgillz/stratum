import { describe, expect, it } from 'vitest';
import { CATALOGUES } from '../i18n.ts';
import { anaResult, CARE_CLIPS, countCard, counted } from './care.ts';

describe('the Care step clips', () => {
  it('name each step by the care catalogue key whose words the clip speaks, in every build (none is Hollow-only)', () => {
    const shown = { ...CATALOGUES.en.care };
    for (const id of Object.values(CARE_CLIPS)) {
      expect(id.startsWith('care.')).toBe(true);
      expect(shown[id.slice(5)], id).toBeTruthy();
    }
    expect(CARE_CLIPS).toEqual({ start: 'care.counting', valid: 'care.compare', invalid: 'care.missed' });
  });
});

const even = (n: number, every: number, from = 500) => Array.from({ length: n }, (_, i) => from + every * i);

describe('counted: a live count, checked as a count only', () => {
  it('gives the number of breaths in a full minute, with double taps left out', () => {
    expect(counted(even(38, 1500), 60_000)).toEqual({ breaths: 38, ignored: 0 });
    const taps = even(30, 1900).flatMap((x) => [x, x + 100]);
    expect(counted(taps, 60_000)).toEqual({ breaths: 30, ignored: 30 });
  });

  it('is not valid when stopped early, with missed taps, or out of range', () => {
    expect(counted(even(20, 1500), 31_000).why).toBe('short');
    expect(counted([...even(15, 1500), ...even(15, 1500, 40_000)], 60_000).why).toBe('gap');
    expect(counted(even(8, 7000), 60_000).why).toBe('odd');
  });
});

describe('the counter-only output', () => {
  it('says the number with its label and "compare with your chart", grey, with no tier, no advice and no chip', () => {
    const html = countCard({ breaths: 46, ignored: 2 });
    expect(html).toBe('<div class="tiercard"><p class="tc-word">46 breaths in 60 s · LIVE</p><p class="tc-action">Compare with your chart. 2 double taps ignored.</p></div>');
    expect(html).not.toMatch(/AMBER|RED|GREEN|fast|medicine|chip|data-tier/);
  });

  it('hides the number of a count that is not valid', () => {
    expect(countCard({ breaths: 20, ignored: 0, why: 'short' })).toBe('<div class="tiercard"><p class="tc-word">Not valid, count again</p><p class="tc-action">The count stopped before one minute. If you missed breaths, count again.</p></div>');
  });
});

describe("Ana's count: the only place the chart classifies", () => {
  it('is a fictional, SIMULATED count that reads as fast breathing for a two-year-old', () => {
    expect(anaResult()).toMatchObject({ classification: 'AMBER', rate: 46, threshold: 40, label: 'SIMULATED' });
  });
});
