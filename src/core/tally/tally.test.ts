import { describe, expect, it } from 'vitest';
import { TYPES } from '../packet/codec.ts';
import { CONFIRM, siteTotals, STALE_AFTER, tally } from './tally.ts';

const DAY = 1440;
const pkt = (type: number, member: number, minute: number, o: { code?: number; level?: number; sector?: number; value?: number; duplicate?: boolean; family?: boolean } = {}) => ({
  type, minute, duplicate: o.duplicate ?? false, public: !o.family,
  payload: { member, code: o.code ?? 0x14, level: o.level ?? 5, sector: o.sector ?? 1, flags: 0, value: o.value ?? 0 },
});

describe('tally', () => {
  // @spec TALLY-001
  it('counts only first hearings of REPORT, HOLD_WATER and ROUTE, one row per type, code, level and sector', () => {
    const rows = tally([
      pkt(TYPES.OK, 1, 10), pkt(TYPES.NEED, 2, 10), pkt(TYPES.LEDGER_HEAD, 3, 10),
      pkt(TYPES.REPORT, 4, 10), pkt(TYPES.REPORT, 4, 11, { duplicate: true }),
      pkt(TYPES.REPORT, 5, 10, { sector: 2 }), pkt(TYPES.HOLD_WATER, 6, 10, { code: 0x30 }), pkt(TYPES.ROUTE, 7, 10, { code: 0x31 }),
    ], 10);
    expect(rows.map((r) => [r.type, r.code, r.level, r.sector, r.packets])).toEqual([
      [TYPES.REPORT, 0x14, 5, 1, 1], [TYPES.REPORT, 0x14, 5, 2, 1], [TYPES.HOLD_WATER, 0x30, 5, 1, 1], [TYPES.ROUTE, 0x31, 5, 1, 1],
    ]);
    expect(tally([], 10)).toEqual([]);
  });

  // @spec TALLY-002
  it('counts distinct senders, sums each sender\'s latest people count, and keeps the newest minute', () => {
    const [r] = tally([
      pkt(TYPES.REPORT, 9, 20, { code: 0x15, value: 3 }),
      pkt(TYPES.REPORT, 9, 25, { code: 0x15, value: 4 }), // a resend replaces, not adds
      pkt(TYPES.REPORT, 9, 22, { code: 0x15, value: 9 }), // older than 25: not the latest
      pkt(TYPES.REPORT, 8, 21, { code: 0x15, value: 2 }),
      pkt(TYPES.REPORT, 8, 21, { code: 0x15, value: 5 }), // same minute: later in the array wins
    ], 30);
    expect(r).toMatchObject({ packets: 5, senders: 2, people: 9, newest: 25 });
  });

  // @spec TALLY-002
  it('counts senders within one UTC day, so a member byte that changes daily cannot add up across days', () => {
    // One phone, three days, a new public member byte each day: one sender, not three.
    const daily = tally([pkt(TYPES.REPORT, 11, 2 * DAY + 5), pkt(TYPES.REPORT, 12, 3 * DAY + 5), pkt(TYPES.REPORT, 13, 4 * DAY + 5)], 4 * DAY + 6);
    expect(daily[0]).toMatchObject({ packets: 3, senders: 1, confirmed: false, newest: 4 * DAY + 5 });

    // Day 2 has three senders, day 3 two: the busiest day counts, and its people are summed.
    const [r] = tally([
      ...[1, 2, 3].map((m) => pkt(TYPES.REPORT, m, 2 * DAY + 100, { code: 0x15, value: m })),
      ...[4, 5].map((m) => pkt(TYPES.REPORT, m, 3 * DAY + 100, { code: 0x15, value: 10 })),
    ], 3 * DAY + 100);
    expect(r).toMatchObject({ packets: 5, senders: 3, people: 6, confirmed: true, newest: 3 * DAY + 100 });

    // A tie between days: the newest day's people, and the day boundary falls at minute 1440.
    const [t] = tally([
      pkt(TYPES.REPORT, 1, DAY - 1, { code: 0x15, value: 7 }), pkt(TYPES.REPORT, 2, DAY - 1, { code: 0x15, value: 7 }),
      pkt(TYPES.REPORT, 3, DAY, { code: 0x15, value: 1 }), pkt(TYPES.REPORT, 4, DAY, { code: 0x15, value: 1 }),
    ], DAY);
    expect(t).toMatchObject({ senders: 2, people: 2 });
  });

  // @spec TALLY-003
  it('confirms a row at three different senders, not at three packets from one', () => {
    expect(CONFIRM).toBe(3);
    const one = tally([1, 2, 3].map((m) => pkt(TYPES.REPORT, 7, m)), 5);
    expect(one[0]).toMatchObject({ senders: 1, confirmed: false });
    const two = tally([1, 2].map((m) => pkt(TYPES.REPORT, m, 5)), 5);
    expect(two[0]!.confirmed).toBe(false);
    const three = tally([1, 2, 3].map((m) => pkt(TYPES.REPORT, m, 5)), 5);
    expect(three[0]).toMatchObject({ senders: 3, confirmed: true });
  });

  // @spec TALLY-004
  it('orders rows newest first, then by type, code, level and sector', () => {
    const rows = tally([
      pkt(TYPES.ROUTE, 1, 30, { code: 0x31 }),
      pkt(TYPES.REPORT, 1, 30, { code: 0x13, level: 2, sector: 3 }),
      pkt(TYPES.REPORT, 1, 30, { code: 0x13, level: 2, sector: 0 }),
      pkt(TYPES.REPORT, 1, 30, { code: 0x12, level: 6 }),
      pkt(TYPES.REPORT, 1, 40, { code: 0x15 }),
      pkt(TYPES.REPORT, 1, 10, { code: 0x10 }),
    ], 40);
    expect(rows.map((r) => `${r.newest}:${r.type}:${r.code}:${r.level}:${r.sector}`)).toEqual([
      `40:2:${0x15}:5:1`, `30:2:${0x12}:6:1`, `30:2:${0x13}:2:0`, `30:2:${0x13}:2:3`, `30:6:${0x31}:5:1`, `10:2:${0x10}:5:1`,
    ]);
  });

  // @spec TALLY-005
  it('gives each row its age from the minute now, never below 0', () => {
    expect(tally([pkt(TYPES.REPORT, 1, 100), pkt(TYPES.REPORT, 2, 120)], 150)[0]!.age).toBe(30);
    expect(tally([pkt(TYPES.REPORT, 1, 102)], 100)[0]!.age).toBe(0); // dated 2 minutes ahead
  });

  // @spec TALLY-006
  it('marks a row stale at 60 minutes and keeps it', () => {
    expect(STALE_AFTER).toBe(60);
    const at = (now: number) => tally([pkt(TYPES.REPORT, 1, 100)], now);
    expect(at(159)[0]).toMatchObject({ age: 59, stale: false });
    expect(at(160)[0]).toMatchObject({ age: 60, stale: true });
    expect(at(100 + DAY)).toHaveLength(1);
  });

  // @spec TALLY-007
  it('counts the counting day\'s family-keyed senders and flags a row one false sender could confirm', () => {
    const [r] = tally([
      pkt(TYPES.REPORT, 1, 10, { family: true }), pkt(TYPES.REPORT, 1, 11), // public and family from one byte: family
      pkt(TYPES.REPORT, 2, 10), pkt(TYPES.REPORT, 3, 10, { family: true }),
      pkt(TYPES.REPORT, 9, 10 - DAY, { family: true }), // another day, not the counting day
    ], 12);
    expect(r).toMatchObject({ senders: 3, family: 2, confirmed: true, oneSource: true });
    const four = tally([1, 2, 3, 4].map((m) => pkt(TYPES.REPORT, m, 5)), 5);
    expect(four[0]).toMatchObject({ family: 0, confirmed: true, oneSource: false });
    const two = tally([1, 2].map((m) => pkt(TYPES.REPORT, m, 5)), 5);
    expect(two[0]).toMatchObject({ confirmed: false, oneSource: false });
  });

  // @spec TALLY-008
  it("keeps place 0 out of every row and counts it in its claim's site total", () => {
    const heard = [
      pkt(TYPES.REPORT, 1, 10, { level: 0, sector: 0 }), pkt(TYPES.REPORT, 2, 11, { level: 0, sector: 0 }),
      pkt(TYPES.REPORT, 2, 12, { level: 0, sector: 0, duplicate: true }), // a repeat counts nowhere
      pkt(TYPES.REPORT, 3, 12, { level: 2, sector: 3 }), pkt(TYPES.REPORT, 4, 13),
      pkt(TYPES.REPORT, 5, 13, { code: 0x10, level: 0, sector: 0 }), // a claim heard only with no place given
      pkt(TYPES.ROUTE, 6, 13, { code: 0x31 }), pkt(TYPES.NEED, 7, 13, { level: 0, sector: 0 }), // a NEED is not a report
    ];
    const rows = tally(heard, 14);
    expect(rows.some((r) => r.level === 0 && r.sector === 0)).toBe(false);
    expect(rows.map((r) => [r.type, r.code, r.level, r.sector])).toEqual([[TYPES.REPORT, 0x14, 5, 1], [TYPES.ROUTE, 0x31, 5, 1], [TYPES.REPORT, 0x14, 2, 3]]);
    expect(siteTotals(heard)).toEqual([
      { type: TYPES.REPORT, code: 0x10, packets: 1, unplaced: 1 },
      { type: TYPES.REPORT, code: 0x14, packets: 4, unplaced: 2 },
      { type: TYPES.ROUTE, code: 0x31, packets: 1, unplaced: 0 },
    ]);
    expect(siteTotals([])).toEqual([]);
    // Level 0 with a sector is not place 0: it stays a row, as before.
    expect(tally([pkt(TYPES.REPORT, 1, 10, { level: 0, sector: 2 })], 10)).toHaveLength(1);
  });
});
