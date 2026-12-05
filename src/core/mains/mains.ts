// Power line monitor (design: docs/intent/mains/mains-design.md). Pure: tracker readings and charging times in, a
// setting, heard or not heard, and "power looks off" out. Never a tier, a warning or a prediction.
import type { Reading } from '../tracker/tracker.ts';
import type { MainsConfig, MainsReading, PowerLooksOff } from './types.ts';

/** The tracker readings one candidate setting gave over a probe. */
export interface Probe { config: MainsConfig; readings: readonly Reading[] }

// Every value below is listed in docs/params.md.
const band = (f0: 50 | 60, h: 2 | 3): MainsConfig => ({ f0, h, w: Math.max(1.5, 3 / h) });
/** The settings a probe tries, in order: 50 Hz at harmonics 2 and 3, then 60 Hz. */
export const CANDIDATES: readonly MainsConfig[] = Object.freeze([band(50, 2), band(50, 3), band(60, 2), band(60, 3)].map((c) => Object.freeze(c)));
/** Charging stopping and the hum going this close together (seconds, either order) reads as the power going off. */
export const CHARGER_WINDOW_S = 10;

const median = (a: number[]) => [...a].sort((u, v) => u - v)[a.length >> 1];
const snr = (p: Probe) => median(p.readings.map((r) => r.snrDb));
/** At least half the readings carry a frequency (NO HUM carries none). */
const holds = (p: Probe) => p.readings.length > 0 && 2 * p.readings.filter((r) => r.f !== undefined).length >= p.readings.length;

/** The setting to track, or null while neither 50 nor 60 Hz holds hum: the frequency with a candidate that holds hum
 *  (the higher median SNR if both do), then that frequency's holding harmonic with the higher median SNR (the 2nd on a
 *  tie). The holding candidate with the highest median SNR, the lower harmonic first on a tie, is both at once. */
// @spec MAINS-001, MAINS-002, MAINS-005
export function choose(probes: readonly Probe[]): MainsConfig | null {
  return probes.filter(holds).sort((a, b) => snr(b) - snr(a) || a.config.h - b.config.h)[0]?.config ?? null;
}

/** One tracker reading as the monitor reports it: heard (frequency, SNR, setting, label) when it carries a frequency,
 *  else not heard. The tracker's tier and deviation never pass through. */
// @spec MAINS-003
export function heard(r: Reading, config: MainsConfig): MainsReading {
  return r.f === undefined ? { t: r.t, heard: false } : { t: r.t, heard: true, hz: r.f, snrDb: r.snrDb, config, label: r.label };
}

/** "Power looks off" when charging stopped (`stoppedAt`) and the hum was lost (`lostAt`, the first reading not heard
 *  after one heard) at most CHARGER_WINDOW_S apart; both in seconds on one clock the caller chooses. Sends nothing. */
// @spec MAINS-004
export function powerLooksOff(lostAt: number | null, stoppedAt: number | null): PowerLooksOff | null {
  return lostAt !== null && stoppedAt !== null && Math.abs(lostAt - stoppedAt) <= CHARGER_WINDOW_S ? { at: stoppedAt } : null;
}
