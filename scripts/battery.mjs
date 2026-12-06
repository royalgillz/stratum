#!/usr/bin/env node
// What listening costs in battery, with nothing but Node: reads the CSV files Listen's "Save battery log" writes
// (src/phone/pocket.ts) and prints, per file and per mode (Pocket mode or the screen as usual), the battery used in
// percent an hour and the hours from full to empty, labelled LIVE: measured on the phone that wrote the file.
//   node scripts/battery.mjs <battery.csv> [<battery.csv> ...]
// Only rows on battery (charging "no"), with STRATUM on screen (visibility "visible") and listening ("yes") count. A run
// of them ends at any other row and at a gap over 2 min between rows (the page was frozen or closed). A mode gives no
// rate under 30 min of runs or under 2 points of drop: the browser gives the level in whole points. Lines starting with
// # are skipped (the head line). A file with no battery level (no Battery Status API: every iPhone target) gives no rate.
// Exits 0, or 2 on bad input.
import { readFileSync } from 'node:fs';

const GAP_MS = 2 * 60_000, MIN_MS = 30 * 60_000, MIN_DROP = 2, HOUR_MS = 3_600_000;
const NEED = ['time', 'battery_pct', 'charging', 'mode', 'visibility', 'listening'];

/** Per mode, in the order the file first has it: hours and points of drop over its runs, and the rate (null when too
 *  little); null for a file without the columns, `level: false` for one with no battery level. */
function rates(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const head = (lines.shift() ?? '').split(','), col = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
  if (!NEED.every((h) => h in col)) return null;
  const rows = lines.map((l) => l.split(',')).map((c) => ({
    at: Date.parse(c[col.time]), pct: c[col.battery_pct] === '' ? NaN : Number(c[col.battery_pct]), mode: c[col.mode],
    on: c[col.charging] === 'no' && c[col.visibility] === 'visible' && c[col.listening] === 'yes',
  }));
  if (!rows.some((r) => Number.isFinite(r.pct))) return { level: false, modes: [] };
  const modes = [...new Set(rows.map((r) => r.mode))].map((mode) => {
    let ms = 0, drop = 0, runs = 0, run = null;
    const end = () => {
      if (run && run.last.at > run.first.at) { ms += run.last.at - run.first.at; drop += run.first.pct - run.last.pct; runs++; }
      run = null;
    };
    for (const r of rows) {
      if (r.mode !== mode || !r.on || !Number.isFinite(r.pct) || !Number.isFinite(r.at)) { end(); continue; }
      if (run && r.at - run.last.at > GAP_MS) end();
      if (run) run.last = r;
      else run = { first: r, last: r };
    }
    end();
    return { mode, hours: ms / HOUR_MS, drop, runs, rate: ms >= MIN_MS && drop >= MIN_DROP ? drop / (ms / HOUR_MS) : null };
  });
  return { level: true, modes };
}

function main(files) {
  if (!files.length) {
    console.error('usage: node scripts/battery.mjs <battery.csv> [<battery.csv> ...]');
    return 2;
  }
  let code = 0;
  for (const file of files) {
    let r;
    try { r = rates(readFileSync(file, 'utf8')); } catch (e) { r = null; console.error(`${file}: ${e.message}`); }
    if (!r) { console.log(`${file}: not a battery log (it needs the columns ${NEED.join(', ')})`); code = 2; continue; }
    if (!r.level) { console.log(`${file}: no rate: this file has no battery level`); continue; }
    for (const m of r.modes) {
      const on = `${m.hours.toFixed(1)} h on battery in ${m.runs} ${m.runs === 1 ? 'run' : 'runs'}, ${m.drop} ${m.drop === 1 ? 'point' : 'points'}`;
      console.log(m.rate === null
        ? `${file} ${m.mode}: no rate: ${on} · LIVE; a rate needs at least 30 min and 2 points`
        : `${file} ${m.mode}: ${m.rate.toFixed(1)} %/h, ${(100 / m.rate).toFixed(1)} h from full to empty (${on}) · LIVE`);
    }
  }
  return code;
}

process.exitCode = main(process.argv.slice(2));
