import { afterEach, describe, expect, it, vi } from 'vitest';
import { clock } from './app.ts';
import { addGap, gapCsv, gapLine, gaps, type Gap } from './gaps.ts';

/** A localStorage stand-in; `full` makes every write throw, as a full or blocked store does. */
function fakeStorage(full = false) {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new DOMException('full', 'QuotaExceededError'); m.set(k, v); },
    removeItem: (k: string) => m.delete(k),
  });
  return m;
}

const T = Date.UTC(2026, 11, 2, 21, 4); // 21:04 UTC
const gap = (i: number, minutes = 26, why: Gap['why'] = 'hidden'): Gap => ({ from: T + i * 3_600_000, to: T + i * 3_600_000 + minutes * 60_000, why });

describe('listening log', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the last 20 gaps, oldest first, across reloads', () => {
    const m = fakeStorage();
    for (let i = 0; i < 25; i++) addGap(gap(i));
    expect(gaps()).toEqual(Array.from({ length: 20 }, (_, i) => gap(i + 5)));
    expect(JSON.parse(m.get('stratum.gaps')!)).toHaveLength(20);
  });

  it('reads damaged storage as an empty or shorter log, and never throws when storage is full or missing', () => {
    const m = fakeStorage();
    m.set('stratum.gaps', '{not json');
    expect(gaps()).toEqual([]);
    m.set('stratum.gaps', JSON.stringify({ from: 1 }));
    expect(gaps()).toEqual([]);
    m.set('stratum.gaps', JSON.stringify([gap(0), { from: 'x', to: 2, why: 'hidden' }, { from: 1, to: 2, why: 'toString' }, null, gap(1, 5, 'silent')]));
    expect(gaps()).toEqual([gap(0), gap(1, 5, 'silent')]);
    fakeStorage(true);
    expect(() => addGap(gap(0))).not.toThrow();
    expect(gaps()).toEqual([]);
    vi.unstubAllGlobals(); // no localStorage at all (Node here; a locked-down browser)
    expect(() => addGap(gap(0))).not.toThrow();
    expect(gaps()).toEqual([]);
  });

  it('says when listening stopped and resumed and how long was not heard, with its label', () => {
    const at = (ms: number) => clock(Math.floor(ms / 60000));
    expect(gapLine(gap(0))).toBe(`Listening stopped ${at(T)}, resumed ${at(T + 26 * 60_000)} (26 min not heard) · LIVE`);
    expect(gapLine({ from: T, to: T + 40_000, why: 'silent' })).toMatch(/ \(40 s not heard\) · LIVE$/);
    expect(gapLine(gap(0, 566))).toMatch(/ \(9 h 26 min not heard\) · LIVE$/);
  });

  it('saves the log as CSV: times, minutes not heard and the reason', () => {
    expect(gapCsv([gap(0), gap(1, 0.5, 'silent')]).split('\n')).toEqual([
      'stopped,resumed,minutes_not_heard,reason',
      '2026-12-02T21:04:00.000Z,2026-12-02T21:30:00.000Z,26.0,screen off or app in background',
      '2026-12-02T22:04:00.000Z,2026-12-02T22:04:30.000Z,0.5,microphone silenced',
    ]);
    expect(gapCsv([])).toBe('stopped,resumed,minutes_not_heard,reason');
  });
});
