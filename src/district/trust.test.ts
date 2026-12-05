// District 7's chain checks on a copy of a ledger (trust.ts): a break found at its entry, a digest sent by sound found
// only while the history before it is whole, Tamper's edit, the biggest gap, and the case ratio.
import { describe, expect, it } from 'vitest';
import type { World } from '../core/contracts.ts';
import { genesis, hex } from '../core/witness/ledger.ts';
import { createWitness } from '../core/witness/witness.ts';
import { audit, biggestGap, casesPerOfficial, tamper } from './trust.ts';

/** A ledger the way a run keeps one: cases counted at midnight, the clinic's official figure beside STRATUM's estimate. */
function ledger(days = 7): World['ledger'] {
  let t = 0;
  const l: World['ledger'] = { measured: [], official: [] }, w = createWitness({ now: () => t, ledger: l });
  for (let d = 1; d <= days; d++) {
    t = d * 86400;
    w.observe('cases', 'district', 10 * d, 'official:clinic');
    w.observe('cases', 'district', 40 * d, 'estimate:capture-recapture');
    w.observe('sump', 'L6', 0.1 * d, 'sensor');
  }
  return l;
}
const digestAt = (l: World['ledger'], i: number) => l.measured[i - 1]!.hash.slice(0, 12); // as a LEDGER_HEAD packet carries it

describe('audit', () => {
  it('passes a chain as written, its head the page digest', () => {
    const l = ledger(), a = audit(l.measured, 'measured');
    expect(a).toEqual({ n: 14, broken: null, later: 0, head: l.measured.at(-1)!.hash.slice(0, 32), digestAt: null });
    expect(audit([], 'measured').head).toBe(hex(genesis('measured')).slice(0, 32));
  });

  it('finds an edited value at its entry, counted from 1, with every entry after it untrusted', () => {
    const l = ledger(), m = l.measured.map((e) => ({ ...e }));
    m[4] = { ...m[4]!, value: m[4]!.value + 1 };
    expect(audit(m, 'measured')).toMatchObject({ n: 14, broken: 5, later: 9 });
    m.splice(2, 1); // a cut breaks the chain where it was made
    expect(audit(m, 'measured')).toMatchObject({ broken: 3, later: 10 });
  });

  it('finds a digest sent by sound while the history before it is whole, and not once it was cut or rewritten', () => {
    const l = ledger(), sent = digestAt(l, 8);
    expect(audit(l.measured, 'measured', sent).digestAt).toBe(8);
    expect(audit(l.measured, 'measured', sent.toUpperCase()).digestAt).toBe(8);
    expect(audit(l.measured, 'measured', hex(genesis('measured')).slice(0, 12)).digestAt).toBe(0); // sent from an empty chain
    expect(audit(l.measured.slice(0, 7), 'measured', sent).digestAt, 'cut: the chain ends before it').toBeNull();
    expect(audit(l.measured.slice(1), 'measured', sent).digestAt, 'cut: an early entry dropped').toBeNull();
    const rewritten = l.measured.map((e, i) => (i === 3 ? { ...e, value: 1 } : { ...e }));
    expect(audit(rewritten, 'measured', sent).digestAt, 'rewritten before it').toBeNull();
    const after = l.measured.map((e, i) => (i === 10 ? { ...e, value: 1 } : { ...e }));
    expect(audit(after, 'measured', sent).digestAt, 'an edit after it leaves it found').toBe(8);
  });
});

describe('tamper', () => {
  it("edits the middle entry of a copy, to the official figure when there is one, and leaves the run's ledger alone", () => {
    const l = ledger(), before = JSON.stringify(l);
    const t = tamper(l.measured, l.official)!;
    expect(t).toMatchObject({ at: 7, kind: 'cases', where: 'district', from: 160, to: 40, official: true }); // day 4
    expect(t.entries[6]!.hash).toBe(l.measured[6]!.hash); // the stored hash stays: that is what Verify catches
    expect(audit(t.entries, 'measured')).toMatchObject({ broken: 7, later: 7 });
    expect(JSON.stringify(l)).toBe(before);
  });

  it('halves a value with no official figure beside it, and has nothing to edit in an empty chain', () => {
    const l = ledger(2); // cases d1, sump d1, cases d2, sump d2: the middle is sump at day 1
    expect(tamper(l.measured, l.official)).toMatchObject({ at: 2, kind: 'sump', from: 0.1, to: 0.05, official: false });
    expect(tamper([], [])).toBeNull();
  });
});

describe('biggestGap and casesPerOfficial', () => {
  it('picks the row that differs most for its size, only among rows with both values', () => {
    expect(biggestGap([
      { kind: 'a', where: 'x', measured: 1000, official: 900 },
      { kind: 'b', where: 'x', measured: 40, official: 10 },
      { kind: 'c', where: 'x', measured: 5 },
    ])?.kind).toBe('b');
    expect(biggestGap([{ kind: 'c', where: 'x', measured: 5 }])).toBeNull();
    expect(biggestGap([{ kind: 'd', where: 'x', measured: 0, official: 0 }])?.kind).toBe('d');
  });

  it('turns a count that misses 80% of cases into five real cases per counted one', () => {
    expect(casesPerOfficial(0.8)).toBeCloseTo(5, 9);
    expect(casesPerOfficial(0)).toBe(1);
  });
});
