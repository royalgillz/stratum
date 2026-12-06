import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from './app.ts';
import { BATTERY_HEAD, BATTERY_WRITE_ROWS, batteryLog, type BatteryRow } from './pocket.ts';

/** localStorage in Node; `full`: every write is dropped, as a browser does past its quota (store.set swallows the error). */
class FakeStorage {
  full = false;
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null; }
  setItem(k: string, v: string) {
    if (this.full) throw new DOMException('quota', 'QuotaExceededError');
    (this as unknown as Record<string, string>)[k] = String(v);
  }
  removeItem(k: string) { delete (this as unknown as Record<string, string>)[k]; }
}
let ls: FakeStorage;
beforeEach(() => { ls = new FakeStorage(); vi.stubGlobal('localStorage', ls); app.setProfile('hollow'); });
afterEach(() => { app.setProfile('hollow'); vi.unstubAllGlobals(); });

const T = Date.UTC(2026, 11, 7, 20, 0);
const row = (i: number, pct: number | null = 90): BatteryRow => [T + i * 60_000, pct, pct === null ? null : false, 'pocket', 'visible', 'yes', 100 * i, 2 * i, 'held'];
const stored = () => JSON.parse(ls.getItem('stratum.battery') ?? 'null') as BatteryRow[] | null;

describe('the battery log', () => {
  it('is registered: up to 7 days, kept in the Hollow, never in shelter mode', () => {
    expect(app.stores.get('stratum.battery')).toEqual({ key: 'stratum.battery', holds: 'listen.holdsBattery', maxAgeMs: 7 * 86_400_000, on: { hollow: true, shelter: false } });
  });

  it('writes every 10 rows and when asked, never per row, with each row\'s time first for the sweep', () => {
    const log = batteryLog();
    for (let i = 0; i < BATTERY_WRITE_ROWS - 1; i++) log.add(row(i));
    expect(stored()).toBeNull();
    log.add(row(9));
    expect(stored()).toHaveLength(10);
    expect(stored()![0]![0]).toBe(T);
    log.add(row(10));
    expect(stored()).toHaveLength(10);
    log.write(); // a change of visibility, the page closing or a Stop
    expect(stored()).toHaveLength(11);
    ls.removeItem('stratum.battery'); // a wipe after a Stop: nothing new to write, so nothing comes back
    log.write();
    expect(stored()).toBeNull();
  });

  it('says when the last write was not kept, because a full storage drops it without a word', () => {
    const log = batteryLog();
    log.add(row(0));
    log.write();
    expect(log.kept).toBe(true);
    ls.full = true;
    log.add(row(1));
    log.write();
    expect(log.kept).toBe(false); // Listen shows its line
    ls.full = false;
    log.add(row(2));
    log.write();
    expect(log.kept).toBe(true);
    expect(stored()).toHaveLength(3);
  });

  it('keeps the rows in memory only in shelter mode and in high-risk mode, and drops what it read from the phone', () => {
    app.setProfile('shelter');
    const shelter = batteryLog();
    for (let i = 0; i < 12; i++) shelter.add(row(i));
    shelter.write();
    expect(stored()).toBeNull();
    expect(shelter.csv().split('\n')).toHaveLength(13); // still saved from Listen while the page is open
    app.setProfile('hollow');
    ls.setItem('stratum.battery', JSON.stringify([row(0), row(1)]));
    const risky = batteryLog();
    risky.add(row(2));
    expect(risky.csv().split('\n')).toHaveLength(4); // the two kept rows and the new one
    ls.setItem('stratum.highrisk', 'on');
    ls.removeItem('stratum.battery'); // the vault deletes the stored log as high-risk mode starts
    risky.add(row(3));
    risky.write();
    expect(stored()).toBeNull();
    expect(risky.csv().split('\n').slice(1)).toHaveLength(1); // only the row since
  });

  it('keeps the newest rows up to its cap, and skips stored rows that are not rows', () => {
    ls.setItem('stratum.battery', JSON.stringify([row(0), { at: T }, 'x', ['no time']]));
    const log = batteryLog(3);
    for (let i = 1; i <= 3; i++) log.add(row(i));
    expect(log.csv().split('\n').slice(1).map((l) => l.split(',')[0])).toEqual([1, 2, 3].map((i) => new Date(T + i * 60_000).toISOString()));
  });

  it('saves as CSV: the time, the level and charging (empty where the browser does not say), the mode and the rest', () => {
    const log = batteryLog();
    log.add(row(0));
    log.add([T + 60_000, null, null, 'normal', 'hidden', 'paused', 5, 1, 'refused']);
    expect(log.csv().split('\n')).toEqual([
      BATTERY_HEAD,
      '2026-12-07T20:00:00.000Z,90,no,pocket,visible,yes,0,0,held',
      '2026-12-07T20:01:00.000Z,,,normal,hidden,paused,5,1,refused',
    ]);
    expect(BATTERY_HEAD).toBe('time,battery_pct,charging,mode,visibility,listening,audio_blocks,readings,wake_lock');
  });
});

// Seams in files other lanes own: each fails until the merge connects it, then it.fails turns red and becomes an it.
describe('merge seams', () => {
  it.fails('vault.test.ts imports ./pocket.ts, so its notice and sweep checks see stratum.battery', () => {
    expect(readFileSync('src/phone/vault.test.ts', 'utf8')).toContain("import './pocket.ts';");
  });
  it.fails('the partner pack\'s retention table lists stratum.battery (retention.test.ts imports pocket.ts, then UPDATE=1)', () => {
    expect(readFileSync('docs/partner-pack/retention.md', 'utf8')).toContain('`stratum.battery`');
  });
});
