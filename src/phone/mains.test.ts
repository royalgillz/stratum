import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANDIDATES } from '../core/mains/mains.ts';
import type { MainsConfig } from '../core/mains/types.ts';
import type { Reading } from '../core/tracker/tracker.ts';
import { app } from './app.ts';
import { createMonitor, PROBE_READINGS, RESEARCH_MAX_ROWS, researchLog } from './mains.ts';

/** One tracker's readings from its start: t from 2 s, every 0.5 s, with a frequency (`f`) or NO HUM. */
const run = (n: number, f?: number, from = 2): Reading[] => Array.from({ length: n }, (_, i) => ({ t: from + i / 2, state: f ? 'CALIBRATING' : 'NO_HUM', snrDb: f ? 25 : 4, label: 'LIVE', ...(f ? { f } : {}) }));

describe('the probe on the phone', () => {
  it('tries each candidate on a fresh tracker, then keeps the one that holds hum', () => {
    const used: MainsConfig[] = [], m = createMonitor((c) => used.push(c));
    m.start();
    expect(used).toEqual([CANDIDATES[0]]);
    expect(used[0]).not.toBe(CANDIDATES[0]); // a new object: the tracker starts again
    // A reading of the tracker before the change (t past its first) is not the new setting's.
    expect(m.reading(run(1, 50, 9)[0])).toBeNull();
    const said = [...run(PROBE_READINGS, 50), ...run(PROBE_READINGS), ...run(PROBE_READINGS), ...run(PROBE_READINGS)].map((r, i) => {
      const s = m.reading(r);
      return i % PROBE_READINGS === PROBE_READINGS - 1 ? null : s; // the last reading of each candidate switches it
    }).filter(Boolean);
    expect(said.every((s) => s!.probing && !s!.ended)).toBe(true);
    expect(used).toEqual([...CANDIDATES, CANDIDATES[0]]);
    const s = m.reading(run(1, 50.02)[0]);
    expect(s).toEqual({ probing: false, config: CANDIDATES[0], lost: false, m: expect.objectContaining({ heard: true, hz: 50.02, label: 'LIVE' }) });
  });

  it('says the power line was not heard after a probe that found nothing, and probes again', () => {
    const used: MainsConfig[] = [], m = createMonitor((c) => used.push(c));
    m.start();
    let last;
    for (let k = 0; k < CANDIDATES.length; k++) for (const r of run(PROBE_READINGS)) last = m.reading(r);
    expect(last).toEqual({ probing: true, ended: true });
    expect(used.at(-1)).toEqual(CANDIDATES[0]);
    expect(m.reading(run(1)[0])).toEqual({ probing: true, ended: true });
  });

  it('marks the hum lost at the first not heard after a heard one, and probes again after a probe\'s length not heard', () => {
    const used: MainsConfig[] = [], m = createMonitor((c) => used.push(c));
    m.start();
    const probed = [...run(PROBE_READINGS), ...run(PROBE_READINGS, 50), ...run(PROBE_READINGS), ...run(PROBE_READINGS)].map((r) => m.reading(r));
    expect(probed.at(-1)).toEqual({ probing: true, ended: false }); // found: still looking until its first reading
    expect(used.at(-1)).toEqual(CANDIDATES[1]);
    const heard = run(3, 50.01), gone = run(PROBE_READINGS, undefined, 3.5);
    expect(heard.map((r) => m.reading(r))).toEqual(heard.map(() => expect.objectContaining({ probing: false, lost: false })));
    const after = gone.map((r) => m.reading(r));
    expect(after.map((s) => s && !s.probing && s.lost)).toEqual([true, ...Array(PROBE_READINGS - 1).fill(false)]);
    expect(used.at(-1)).toEqual(CANDIDATES[0]); // probing again from the first
  });
});

describe('the research log', () => {
  const held = new Map<string, string>();
  beforeEach(() => {
    held.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => held.set(k, v), removeItem: (k: string) => held.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const T = Date.UTC(2026, 11, 4, 21, 4, 0), cfg = CANDIDATES[1];

  it('keeps nothing until research mode is on, and deletes the log when it goes off', () => {
    const log = researchLog();
    log.log(T, 'heard', { hz: 50 }, true);
    expect(log.on).toBe(false);
    expect(held.size).toBe(0);
    log.on = true;
    log.log(T, 'heard', { hz: 50.0213, snrDb: 24.46, config: cfg, charging: true }, true);
    expect(JSON.parse(held.get('stratum.research')!)).toEqual([[T, 50.0213, 24.46, 'heard', 50, 3, true, null]]);
    expect(researchLog().on).toBe(true); // read back after a reload
    log.on = false;
    expect(held.has('stratum.research')).toBe(false);
  });

  it('keeps one row a second, numbers the marks, and saves a CSV with a blank meter column', () => {
    const log = researchLog();
    log.on = true;
    log.log(T, 'looking');
    log.log(T + 400, 'heard', { hz: 50.0213, snrDb: 24.46, config: cfg, charging: true });
    log.log(T + 1000, 'not heard', { config: cfg, charging: false });
    expect(log.mark(T + 1200)).toBe(1);
    expect(log.mark(T + 5000)).toBe(2);
    expect(log.csv().split('\n')).toEqual([
      'time,hz,snr_db,state,f0_hz,harmonic,charging,mark,meter_hz',
      '2026-12-04T21:04:00.000Z,50.0213,24.5,heard,50,3,yes,,',
      '2026-12-04T21:04:01.000Z,,,not heard,50,3,no,1,',
      '2026-12-04T21:04:05.000Z,,,not heard,,,,2,',
    ]);
  });

  it('holds at most its rows (6 hours on the phone), the newest, writing the log every 30 new ones', () => {
    expect(RESEARCH_MAX_ROWS).toBe(6 * 3600);
    const log = researchLog(40);
    log.on = true;
    for (let i = 0; i < 29; i++) log.log(T + i * 1000, 'heard');
    expect(JSON.parse(held.get('stratum.research')!)).toHaveLength(0);
    log.log(T + 29_000, 'heard');
    expect(JSON.parse(held.get('stratum.research')!).length).toBeGreaterThanOrEqual(29);
    for (let i = 30; i < 45; i++) log.log(T + i * 1000, 'heard');
    const lines = log.csv().split('\n');
    expect(lines).toHaveLength(41);
    expect(lines[1]).toMatch(/^2026-12-04T21:04:05\.000Z,/);
  });

  it('keeps nothing in high-risk mode, in memory or on the phone, and cannot be turned on there', () => {
    const log = researchLog();
    log.on = true;
    log.log(T, 'heard', { hz: 50 }, true);
    held.set('stratum.highrisk', 'on'); // vault.ts setHighRisk deletes the stored log; the one in memory goes here
    expect(log.on).toBe(false);
    log.log(T + 1000, 'heard', { hz: 50 }, true);
    expect(log.mark(T + 2000)).toBe(0);
    log.on = true;
    expect(log.on).toBe(false);
    held.delete('stratum.research');
    held.delete('stratum.highrisk');
    expect(log.on).toBe(false); // nothing kept from before
    expect(held.has('stratum.research')).toBe(false);
  });

  it('is registered: off in both profiles, up to 30 days', () => {
    expect(app.stores.get('stratum.research')).toEqual({ key: 'stratum.research', holds: 'settings.holdsResearch', maxAgeMs: 30 * 86_400_000, on: { hollow: false, shelter: false } });
  });
});
