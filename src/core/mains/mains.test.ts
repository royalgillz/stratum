import { describe, expect, it } from 'vitest';
import { rng } from '../rng.ts';
import { createTracker, type Reading } from '../tracker/tracker.ts';
import { CANDIDATES, CHARGER_WINDOW_S, choose, heard, powerLooksOff, type Probe } from './mains.ts';
import type { MainsConfig } from './types.ts';

const SR = 8000, PROBE_S = 6;

/** A grid at `grid` Hz (50.02, say) heard as its 2nd and 3rd harmonics at amplitudes a2 and a3, in a faint room. */
function mains(grid: number, a2: number, a3: number, seconds = PROBE_S): Float32Array {
  const x = new Float32Array(seconds * SR), noise = rng(1, `mains-${grid}-${a2}-${a3}`);
  for (let i = 0; i < x.length; i++) x[i] = a2 * Math.sin((2 * Math.PI * 2 * grid * i) / SR) + a3 * Math.sin((2 * Math.PI * 3 * grid * i) / SR) + 0.01 * (noise() * 2 - 1);
  return x;
}
/** The phone's probe: the tracker run with each candidate on the same sound. */
const probe = (x: Float32Array): Probe[] => CANDIDATES.map((config) => ({ config, readings: createTracker({ sampleRate: SR, label: 'LIVE', ...config }).push(x) }));

/** A made-up reading: with a frequency (heard) or NO HUM, at a given SNR. */
const r = (snrDb: number, f?: number): Reading => (f === undefined ? { t: 2, state: 'NO_HUM', snrDb, label: 'LIVE' } : { t: 2, state: 'CALIBRATING', snrDb, label: 'LIVE', f });
const cfg = (f0: 50 | 60, h: 2 | 3) => CANDIDATES.find((c) => c.f0 === f0 && c.h === h)!;
const made = (rows: [MainsConfig, Reading[]][]): Probe[] => rows.map(([config, readings]) => ({ config, readings }));

describe('choosing the setting', () => {
  // @spec MAINS-001
  it('takes 50 Hz or 60 Hz, whichever holds hum, from synthetic hum through the real tracker', () => {
    expect(choose(probe(mains(50.02, 0.3, 0.1)))).toMatchObject({ f0: 50 });
    expect(choose(probe(mains(59.97, 0.3, 0.1)))).toMatchObject({ f0: 60 });
  });

  // @spec MAINS-001
  it('reports the power line not heard when neither frequency holds hum: a quiet room, or a candidate with no readings', () => {
    const room = new Float32Array(PROBE_S * SR), noise = rng(1, 'room');
    for (let i = 0; i < room.length; i++) room[i] = 0.01 * (noise() * 2 - 1);
    expect(choose(probe(room))).toBeNull();
    expect(choose(CANDIDATES.map((config) => ({ config, readings: [] })))).toBeNull();
    expect(choose([])).toBeNull();
  });

  // @spec MAINS-001
  it('holds hum when at least half the readings carry a frequency; if both frequencies do, the higher median SNR wins', () => {
    const half = [r(20, 50), r(20, 50), r(5), r(5)], under = [r(20, 50), r(5), r(5)];
    expect(choose(made([[cfg(50, 2), half]]))).toMatchObject({ f0: 50 });
    expect(choose(made([[cfg(50, 2), under]]))).toBeNull();
    const both = made([[cfg(50, 2), [r(20, 50), r(22, 50)]], [cfg(60, 3), [r(30, 60), r(31, 60)]]]);
    expect(choose(both)).toEqual(cfg(60, 3));
  });

  // @spec MAINS-002
  it('tracks the harmonic with the higher median SNR: the 3rd when it is the louder, the 2nd when it is', () => {
    expect(choose(probe(mains(50.02, 0.05, 0.3)))).toEqual(cfg(50, 3));
    expect(choose(probe(mains(50.02, 0.3, 0.05)))).toEqual(cfg(50, 2));
    expect(choose(probe(mains(59.97, 0.05, 0.3)))).toEqual(cfg(60, 3));
  });

  // @spec MAINS-002
  it('never picks a harmonic whose readings do not hold hum, and takes the 2nd on a tie', () => {
    // A strong tone just outside the 3rd harmonic's band is NO HUM at a high SNR (TRACK-004): not hum.
    expect(choose(made([[cfg(50, 2), [r(18, 50), r(18, 50)]], [cfg(50, 3), [r(40), r(40), r(40, 50)]]]))).toEqual(cfg(50, 2));
    expect(choose(made([[cfg(50, 3), [r(25, 50)]], [cfg(50, 2), [r(25, 50)]]]))).toEqual(cfg(50, 2));
  });

  // @spec MAINS-002
  it('offers 50 and 60 Hz at harmonics 2 and 3 with w = max(1.5, 3 / h), each a band the tracker accepts', () => {
    expect(CANDIDATES.map(({ f0, h }) => `${f0}/${h}`)).toEqual(['50/2', '50/3', '60/2', '60/3']);
    for (const c of CANDIDATES) {
      expect(c.w).toBe(Math.max(1.5, 3 / c.h));
      expect(() => createTracker({ sampleRate: SR, label: 'LIVE', ...c })).not.toThrow();
    }
  });
});

describe('what each reading says', () => {
  // @spec MAINS-003
  it('heard: the grid frequency, the SNR, the setting and the label, with no tier, deviation or prediction', () => {
    const live: Reading = { t: 40, state: 'LIVE', snrDb: 24.5, label: 'LIVE', f: 50.021, deviationMHz: -160, tier: 'RED' };
    const m = heard(live, cfg(50, 2));
    expect(m).toEqual({ t: 40, heard: true, hz: 50.021, snrDb: 24.5, config: cfg(50, 2), label: 'LIVE' });
    expect(Object.keys(m)).not.toContain('tier');
    expect(heard({ t: 3, state: 'CALIBRATING', snrDb: 16, label: 'REPLAY', f: 49.98 }, cfg(50, 3))).toMatchObject({ heard: true, hz: 49.98, label: 'REPLAY' });
  });

  // @spec MAINS-003
  it('not heard: a NO HUM reading, with nothing else', () => {
    expect(heard({ t: 7, state: 'NO_HUM', snrDb: 40, label: 'LIVE' }, cfg(60, 2))).toEqual({ t: 7, heard: false });
  });

  // @spec MAINS-003
  it('reads a real 50 Hz hum as heard near 50.02 Hz through the chosen setting', () => {
    const x = mains(50.02, 0.3, 0.1, 10), config = choose(probe(x))!;
    const out = createTracker({ sampleRate: SR, label: 'LIVE', ...config }).push(x).map((rd) => heard(rd, config));
    expect(out.every((m) => m.heard)).toBe(true);
    for (const m of out) if (m.heard) expect(Math.abs(m.hz - 50.02)).toBeLessThan(0.01);
  });
});

describe('power looks off', () => {
  // @spec MAINS-004
  it('reports the time charging stopped when the hum was lost within the charger window, in either order', () => {
    expect(CHARGER_WINDOW_S).toBe(10);
    expect(powerLooksOff(1000, 996)).toEqual({ at: 996 });
    expect(powerLooksOff(996, 1000)).toEqual({ at: 1000 });
    expect(powerLooksOff(1000, 990)).toEqual({ at: 990 });
  });

  // @spec MAINS-004
  it('says nothing when the two are further apart, or either has not happened', () => {
    expect(powerLooksOff(1000, 989.5)).toBeNull();
    expect(powerLooksOff(989.5, 1000)).toBeNull();
    expect(powerLooksOff(null, 1000)).toBeNull();
    expect(powerLooksOff(1000, null)).toBeNull();
  });
});

describe('a pure monitor', () => {
  // @spec MAINS-005
  it('gives identical results for identical input and changes nothing it is given', () => {
    const probes = probe(mains(59.97, 0.2, 0.2));
    const frozen = Object.freeze(probes.map((p) => Object.freeze({ config: p.config, readings: Object.freeze(p.readings.map((x) => Object.freeze({ ...x }))) })));
    expect(choose(frozen)).toEqual(choose(probes));
    expect(choose(frozen)).toEqual(choose(frozen));
    const live: Reading = Object.freeze({ t: 9, state: 'LIVE', snrDb: 20, label: 'LIVE', f: 59.97, tier: 'GREEN', deviationMHz: 0 });
    expect(heard(live, cfg(60, 2))).toEqual(heard(live, cfg(60, 2)));
    expect(powerLooksOff(5, 7)).toEqual(powerLooksOff(5, 7));
  });
});
