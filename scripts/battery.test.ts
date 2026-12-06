// The battery rate script on battery logs as Listen saves them (src/phone/pocket.ts): a rate per file and per mode over
// the rows on battery, on screen and listening; a charge, another mode or a frozen gap breaks a run; too short or too
// small a drop gives no rate; a file with no battery level says so; and the script imports nothing but node: modules.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BATTERY_HEAD } from '../src/phone/pocket.ts';

const dir = mkdtempSync(join(tmpdir(), 'stratum-battery-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const SCRIPT = 'scripts/battery.mjs'; // vitest runs from the repo root
const T0 = Date.UTC(2026, 11, 7, 20, 0);

type Row = { min: number; pct: number | null; charging?: boolean; mode?: 'pocket' | 'normal'; hidden?: boolean; listening?: 'yes' | 'paused' | 'no' };
/** A battery log as Listen saves it: the head line, the column names, then one line per row. */
const csv = (rows: Row[]) => ['# version=0.0.0; target=browser tab; wake_lock=held', BATTERY_HEAD, ...rows.map((r) =>
  [new Date(T0 + r.min * 60_000).toISOString(), r.pct ?? '', r.pct === null ? '' : r.charging ? 'yes' : 'no', r.mode ?? 'pocket',
    r.hidden ? 'hidden' : 'visible', r.listening ?? 'yes', 1000 * r.min, 2 * r.min, 'held'].join(','))].join('\n');
/** One row a minute from `from` to `to`, the level falling `perHour` points an hour from `start`. */
const minutes = (from: number, to: number, start: number, perHour: number, o: Omit<Row, 'min' | 'pct'> = {}) =>
  Array.from({ length: to - from + 1 }, (_, i): Row => ({ min: from + i, pct: Math.round(start - (perHour * i) / 60), ...o }));

let n = 0;
function run(...files: string[]) {
  const paths = files.map((f) => { const p = join(dir, `battery-${n++}.csv`); writeFileSync(p, f); return p; });
  const r = spawnSync(process.execPath, [SCRIPT, ...paths], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim().split('\n').map((l) => paths.reduce((s, p, i) => s.replace(p, `file${i + 1}`), l)) };
}

describe('battery.mjs', { timeout: 30_000 }, () => { // each test starts Node
  it('gives each file and mode its rate in % an hour and the hours from full to empty, labelled LIVE', () => {
    const pocket = minutes(0, 60, 100, 4), normal = minutes(61, 121, 96, 8, { mode: 'normal' });
    const r = run(csv([...pocket, ...normal]), csv(minutes(0, 90, 80, 6)));
    expect(r.code).toBe(0);
    expect(r.out).toEqual([
      'file1 pocket: 4.0 %/h, 25.0 h from full to empty (1.0 h on battery in 1 run, 4 points) · LIVE',
      'file1 normal: 8.0 %/h, 12.5 h from full to empty (1.0 h on battery in 1 run, 8 points) · LIVE',
      'file2 pocket: 6.0 %/h, 16.7 h from full to empty (1.5 h on battery in 1 run, 9 points) · LIVE',
    ]);
  });

  it('counts only rows on battery, on screen and listening: a charge, a hidden page or a pause ends a run', () => {
    const rows = [...minutes(0, 30, 100, 6), { min: 31, pct: 97, charging: true }, { min: 32, pct: 99, charging: true },
      ...minutes(33, 63, 99, 6), { min: 64, pct: 96, hidden: true }, { min: 65, pct: 96, listening: 'paused' as const }, ...minutes(66, 96, 96, 6)];
    // Three runs of 30 min, 3 points each: the charge from 97 to 99 is not counted as use.
    expect(run(csv(rows)).out).toEqual(['file1 pocket: 6.0 %/h, 16.7 h from full to empty (1.5 h on battery in 3 runs, 9 points) · LIVE']);
  });

  it('breaks a run at a gap over 2 min (a frozen page), so the drop while frozen is not counted', () => {
    const rows = [...minutes(0, 30, 100, 4), ...minutes(50, 80, 90, 4)]; // 20 min with no row, 8 points lost in it
    expect(run(csv(rows)).out).toEqual(['file1 pocket: 4.0 %/h, 25.0 h from full to empty (1.0 h on battery in 2 runs, 4 points) · LIVE']);
    const twoMin = [...minutes(0, 30, 100, 4), ...minutes(32, 62, 98, 4)]; // exactly 2 min apart: one run
    expect(run(csv(twoMin)).out[0]).toContain('in 1 run,');
  });

  it('gives no rate under 30 min or under 2 points of drop, and says how much it had', () => {
    expect(run(csv(minutes(0, 20, 100, 12))).out).toEqual(['file1 pocket: no rate: 0.3 h on battery in 1 run, 4 points · LIVE; a rate needs at least 30 min and 2 points']);
    expect(run(csv(minutes(0, 60, 100, 1))).out).toEqual(['file1 pocket: no rate: 1.0 h on battery in 1 run, 1 point · LIVE; a rate needs at least 30 min and 2 points']);
  });

  it('says when a file has no battery level (every iPhone target), and refuses a file that is not a battery log', () => {
    const none = csv(Array.from({ length: 60 }, (_, i): Row => ({ min: i, pct: null })));
    const r = run(none, 'time,state\n2026-12-07T20:00:00.000Z,LISTENING');
    expect(r.out).toEqual(['file1: no rate: this file has no battery level', 'file2: not a battery log (it needs the columns time, battery_pct, charging, mode, visibility, listening)']);
    expect(r.code).toBe(2);
    expect(run().code).toBe(2);
  });

  it('imports only node: modules, so it runs on a bare Node with nothing from this repository', () => {
    const from = [...readFileSync(SCRIPT, 'utf8').matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(0);
    expect(from.every((m) => m!.startsWith('node:'))).toBe(true);
  });
});
