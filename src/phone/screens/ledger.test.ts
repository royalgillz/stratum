import { describe, expect, it } from 'vitest';
import type { Decoded } from '../../core/packet/codec.ts';
import { TYPES } from '../../core/packet/codec.ts';
import type { Reading } from '../../core/tracker/tracker.ts';
import { ledgerView, oddsRow, reportLine, reportRows } from './ledger.ts';

describe('oddsRow', () => {
  it('prints "no data yet", never 50% and an empty bar, when no event was observed', () => {
    const html = oddsRow(3, { p: 0.5, cuts: 0, events: 0, label: 'LIVE' }, false);
    expect(html).toContain('<span class="cap">no data yet</span>');
    expect(html).not.toContain('50%');
    expect(html).toContain('class="bar-bg"');
    expect(html).not.toContain('bar-fg');
  });
  it('prints a bar as wide as the percentage, the percentage in bold and its evidence; the chosen level is marked', () => {
    const html = oddsRow(5, { p: 4 / 7, cuts: 3, events: 5, label: 'LIVE' }, true);
    expect(html).toContain('class="odds-row mine"');
    expect(html).toContain('Level 5 <span class="you">You</span>');
    expect(html).toContain('<rect class="bar-fg" width="57" height="10"/>');
    expect(html).toContain('<strong class="pct">57%</strong> <span class="cap">3 of 5 observed events cut</span>');
    expect(oddsRow(2, { p: 2 / 3, cuts: 1, events: 1, label: 'LIVE' }, false)).toContain('<strong class="pct">67%</strong> <span class="cap">1 of 1 observed event cut</span>');
  });
});

const T0 = 1_800_000_000_000; // a whole minute
const report = (member: number, code: number, extra: Partial<Decoded> = {}, payload: Partial<Decoded['payload']> = {}): Decoded => ({
  type: TYPES.REPORT, payload: { member, code, level: 2, sector: 0, flags: code === 0x11 ? 1 : 0, value: 0, ...payload }, hops: 3,
  minute: T0 / 60000 + 2, keySet: 'public', public: true, duplicate: false, timesHeard: 1, ...extra,
});

describe('reportRows: Worse, Better and Cleared', () => {
  it('keeps one row per place and topic, counts distinct phones, and badges the change from the report before', () => {
    const rows = reportRows([
      { d: report(1, 0x10), at: T0 },
      { d: report(2, 0x10), at: T0 + 60_000 },
      { d: report(3, 0x11), at: T0 + 120_000 }, // power back at the same place: cleared
      { d: report(4, 0x15, {}, { level: 4, value: 2 }), at: T0 + 30_000 },
      { d: report(5, 0x15, {}, { level: 4, value: 5 }), at: T0 + 90_000 }, // more people sick: worse
      { d: report(6, 0x15, {}, { level: 4, sector: 1, value: 5 }), at: T0 },
      { d: report(7, 0x15, {}, { level: 4, sector: 1, value: 2 }), at: T0 + 10_000 }, // fewer: better
    ]);
    expect(rows.map((r) => [r.level, r.sector, r.code, r.phones, r.badge])).toEqual([
      [2, 0, 0x11, 3, 'CLEARED'], [4, 0, 0x15, 2, 'WORSE'], [4, 1, 0x15, 2, 'BETTER'],
    ]);
  });

  it('counts a relayed copy as heard again but never as a new report; the same report again drops the badge', () => {
    const rows = reportRows([
      { d: report(1, 0x10), at: T0 },
      { d: report(1, 0x10, { duplicate: true, timesHeard: 2 }), at: T0 + 300_000 },
    ]);
    expect(rows).toEqual([{ level: 2, sector: 0, code: 0x10, phones: 1, public: true, lastAt: T0 + 300_000 }]);
    expect(reportRows([{ d: report(1, 0x10), at: T0 }, { d: report(2, 0x11), at: T0 }, { d: report(3, 0x11), at: T0 }])[0].badge).toBeUndefined();
  });

  it('says "not re-heard for N min" instead of letting a row expire, with its source and label', () => {
    const [r] = reportRows([{ d: report(1, 0x10), at: T0 }]);
    expect(reportLine(r, T0 + 20_000)).toBe('Level 2, sector A: Power cut here · from 1 phone · public, unverified · heard just now · LIVE');
    expect(reportLine({ ...r, phones: 3, public: false }, T0 + 4 * 60_000 + 5000)).toBe('Level 2, sector A: Power cut here · from 3 phones · family · not re-heard for 4 min · LIVE');
    expect(reportLine({ ...r, level: 0, sector: 0 }, T0 + 20_000)).toMatch(/^Place not given: Power cut here · /); // place 0 (PKT-012)
  });
});

describe('ledgerView', () => {
  const reading = (tier?: Reading['tier']): Reading => ({ t: 0, state: tier ? 'LIVE' : 'NO_HUM', snrDb: 20, label: 'LIVE', tier });
  const fam = (member: number, extra: Partial<Decoded> = {}): Decoded => report(member, 0x10, { keySet: 'fam', public: false, ...extra });

  it('turns tiers and power reports into odds rows, counts reports by kind, and gives the Listen tab the same figures', () => {
    let now = T0;
    const v = ledgerView(() => now);
    v.reading(reading('GREEN'));
    now += 60_000; v.reading(reading('RED'));
    for (const m of [1, 2, 3]) v.packet(fam(m)); // three distinct phones: level 2 without power
    v.packet(fam(1, { duplicate: true })); // a second hearing counts once
    v.packet(report(9, 0x10, {}, { level: 5, flags: 1 }));
    now += 60_000; v.reading(reading()); // NO HUM keeps the tier
    now += 3 * 60_000; v.reading(reading('GREEN'));
    expect(v.html('RED', 2)).toMatch(/Level 2 <span class="you">You<\/span><\/span><svg[^]*?<\/svg><span class="cap">no data yet/); // still inside the 10 minutes after
    now += 10 * 60_000;
    // RED lifts AMBER too, so both tiers saw the one event.
    for (const s of ['AMBER', 'RED'] as const) expect(v.html(s, 2)).toContain('<strong class="pct">67%</strong> <span class="cap">1 of 1 observed event cut</span>');
    const html = v.html('RED', 0, 'RED');
    expect(html).toContain('Odds of being cut at ■ RED, by level (LIVE) (now)');
    expect(html.match(/class="odds-row"/g)).toHaveLength(6);
    expect(html).toContain('Reports heard (LIVE): 3 from your family, 1 public.');
    expect(v.reports()).toEqual({ family: 3, pub: 1 });
    expect(v.line(2, 'RED')).toBe('Level 2: cut in 1 of 1 past RED event, odds 67% · LIVE');
    expect(v.line(3, 'AMBER')).toBe('Level 3: no data yet (needs reports from 3 phones)');
    expect(v.rows().map((r) => r.level)).toEqual([2, 5]);
  });
});
