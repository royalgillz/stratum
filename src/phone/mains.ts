// The power line monitor on the phone (4C.1): probes 50 and 60 Hz at harmonics 2 and 3 on the app's one tracker
// (app.trackerConfig), says each reading through the core monitor (src/core/mains), and keeps the research log for a
// test beside a reference meter once the user turns research mode on. It never warns. Outside src/core.
import { CANDIDATES, choose, heard, type Probe } from '../core/mains/mains.ts';
import type { MainsConfig, MainsReading } from '../core/mains/types.ts';
import type { Reading } from '../core/tracker/tracker.ts';
import { app, store } from './app.ts';

// Every value below is listed in docs/params.md (assumption: true).
/** Readings each candidate gets in a probe (about 6 s with the tracker's first 2 s window), and readings in a row not
 *  heard before the phone probes again (mains-design). */
export const PROBE_READINGS = 8;
/** A tracker started anew gives its first reading at 2 s of samples (TRACK-003): a reading at or before this is the
 *  new setting's, a later one the old tracker's, still in the block that was playing when the setting changed. */
const FRESH_T = 2.25;
/** The research log: one row a second, at most 6 hours of them, each kept up to 30 days. */
export const RESEARCH_MAX_ROWS = 6 * 3600;
const DAY_MS = 86_400_000, RESEARCH = 'stratum.research';

/** What the monitor says after a reading: still probing (`ended`: a whole probe has ended, so the power line was not
 *  heard), or the reading heard or not heard with its setting, `lost` at the first not heard after a heard one. */
export type Said = { probing: true; ended: boolean } | { probing: false; m: MainsReading; config: MainsConfig; lost: boolean };

/** The probe, and the setting it keeps while hum stays. `use` sets the tracker; it gets a new object each time, so the
 *  tracker always starts again. */
export function createMonitor(use: (c: MainsConfig) => void) {
  let k = 0, fresh = false, rs: Reading[] = [], probes: Probe[] = [], config: MainsConfig | null = null;
  let last: MainsReading | null = null, misses = 0, ended = false;
  const set = (c: MainsConfig) => { fresh = false; use({ ...c }); };
  const probe = (i: number) => { k = i; rs = []; config = null; set(CANDIDATES[i]); };
  return {
    /** Probes from the first candidate, as at a Start. */
    start() { probes = []; last = null; ended = false; probe(0); },
    /** A tracker reading; null for one the new setting's tracker did not give. */
    reading(r: Reading): Said | null {
      fresh ||= r.t <= FRESH_T;
      if (!fresh) return null;
      if (!config) {
        rs.push(r);
        if (rs.length < PROBE_READINGS) return { probing: true, ended };
        probes.push({ config: CANDIDATES[k], readings: rs });
        if (k + 1 < CANDIDATES.length) probe(k + 1);
        else {
          const c = choose(probes);
          probes = [];
          ended = !c; // found: still "looking" until the kept setting's first reading
          if (c) { config = c; last = null; misses = 0; set(c); } else probe(0); // heard nowhere: probe again
        }
        return { probing: true, ended };
      }
      const m = heard(r, config), said: Said = { probing: false, m, config, lost: !m.heard && last?.heard === true };
      last = m;
      misses = m.heard ? 0 : misses + 1;
      if (misses >= PROBE_READINGS) probe(0); // the hum went: look for it again, at either frequency
      return said;
    },
  };
}

app.registerStore({ key: 'stratum.research', holds: 'settings.holdsResearch', maxAgeMs: 30 * DAY_MS, on: { hollow: false, shelter: false } });

/** One second of the research log: its start (Unix ms, first, so the sweep ages it), the frequency and SNR heard, the
 *  monitor's state (CSV words), the setting, whether the phone was charging (null: the browser does not say) and a mark
 *  number. */
type Row = [at: number, hz: number | null, snrDb: number | null, state: string, f0: number | null, h: number | null, charging: boolean | null, mark: number | null];
export interface Logged { hz?: number; snrDb?: number; config?: MainsConfig | null; charging?: boolean | null }

/** The research log, kept on this phone while research mode is on (it is the mode: off deletes it). Written every 30
 *  rows, on a mark and on a state with no reading (a pause, a Stop), so a reload loses under 30 s. */
export function researchLog(maxRows = RESEARCH_MAX_ROWS) {
  let rows: Row[] | null | undefined, added = 0; // undefined until read from the phone; null while off
  const load = () => {
    if (app.highRisk) rows = null; // high-risk mode keeps no log: vault.ts deleted the stored one, this drops the rest
    if (rows !== undefined) return rows;
    try {
      const v: unknown = JSON.parse(store.get(RESEARCH) ?? 'null');
      rows = Array.isArray(v) ? v.filter((r): r is Row => Array.isArray(r) && typeof r[0] === 'number') : null;
    } catch { rows = null; }
    return rows;
  };
  const write = () => store.set(RESEARCH, JSON.stringify(rows));
  /** The row for the second of `at`: this second's own, or a new one (every 30th new one writes the log). */
  const second = (at: number, state: string) => {
    const s = Math.floor(at / 1000) * 1000, all = rows!;
    if (all.at(-1)?.[0] !== s) {
      all.push([s, null, null, state, null, null, null, null]);
      if (all.length > maxRows) all.splice(0, all.length - maxRows);
      if (++added % 30 === 0) write();
    }
    return all.at(-1)!;
  };
  return {
    get on() { return load() !== null; },
    /** Turning it on starts an empty log; off deletes the log. */
    set on(v: boolean) {
      if (v === this.on || (v && app.highRisk)) return;
      rows = v ? [] : null;
      if (v) write(); else store.set(RESEARCH, null);
    },
    /** What the monitor said at `at`: the second's row takes the latest. `now`: write at once. */
    log(at: number, state: string, o: Logged = {}, now = false) {
      if (!load()) return;
      const r = second(at, state);
      r.splice(1, 6, o.hz ?? null, o.snrDb ?? null, state, o.config?.f0 ?? null, o.config?.h ?? null, o.charging ?? r[6]);
      if (now) write();
    },
    /** Marks the second of `at` with the next mark number, which it returns (0 while off), and writes the log. */
    mark(at: number) {
      if (!load()) return 0;
      const n = rows!.filter((r) => r[7] !== null).length + 1, prev = rows!.at(-1);
      second(at, prev?.[3] ?? 'not listening')[7] = n;
      write();
      return n;
    },
    /** The log as CSV (the saving screen puts the `#` head line above), with a blank column for the reference meter. */
    csv() {
      const num = (x: number | null, d: number) => (x === null ? '' : x.toFixed(d));
      return ['time,hz,snr_db,state,f0_hz,harmonic,charging,mark,meter_hz', ...(load() ?? []).map(([at, hz, snr, state, f0, h, ch, mark]) =>
        [new Date(at).toISOString(), num(hz, 4), num(snr, 1), state, f0 ?? '', h ?? '', ch === null ? '' : ch ? 'yes' : 'no', mark ?? '', ''].join(','))].join('\n');
    },
  };
}
/** This tab's research log. */
export const research = researchLog();
