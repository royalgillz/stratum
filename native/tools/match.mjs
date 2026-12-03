// N.4: matches a phone's run log (STRATUM spike settings, Share run log) with the laptop beacon's log
// (spikes/beacon.html, Export CSV). It reports the share of the beacon's family OKs the phone decoded, every run of
// missed OKs with its start and end, every silence in the phone's log while its listening service ran, and every run
// of rows in which the service ran but the page itself had gone silent (frozen or gone: R-03).
//
//   node native/tools/match.mjs phone.csv beacon.csv [window_s]
//
// A send counts as decoded when the phone logged the same packet within window_s (default 120) of the send, by each
// device's own clock. Node built-ins only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const WINDOW_S = 120;
export const SILENCE_S = 150; // the service writes a tick every 60 s: a longer quiet means the phone or the app slept
export const PAGE_S = 90; // the page reports every 30 s while listening; RunLog blanks the reading after 90 s without one

/** Rows of a CSV as objects keyed by its header. Quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row);
      row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head = [], ...body] = rows.filter((r) => r.some((f) => f !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])));
}

/** A packet's identity: its hex without byte 16, the hop count, which a phone passing it on lowers (outside the MAC). */
export function key(hex) {
  const h = hex.trim().toLowerCase();
  return h.length === 50 ? h.slice(0, 32) + h.slice(34) : h;
}

const ms = (r) => Date.parse(r.time);

export function match(phone, beacon, windowS = WINDOW_S) {
  const sends = beacon.filter((r) => r.event === 'send' && r.packet_hex).map((r, i) => ({ n: i + 1, time: r.time, at: ms(r), hex: r.packet_hex }));
  const heard = phone.filter((r) => r.event === 'packet' && r.packet_hex);
  const times = new Map();
  for (const r of heard) times.set(key(r.packet_hex), [...(times.get(key(r.packet_hex)) ?? []), ms(r)]);
  for (const s of sends) {
    const t = times.get(key(s.hex)) ?? [];
    s.heard = t.find((x) => Math.abs(x - s.at) <= windowS * 1000) ?? null;
    s.outside = s.heard === null && t.length > 0;
  }

  // Runs of consecutive missed sends, each with the phone's last hearing before it and first after it.
  const gaps = [];
  sends.forEach((s, i) => {
    if (s.heard !== null) return;
    const g = gaps.at(-1);
    if (g && g.to === s.n - 1) { g.to = s.n; g.end = s.time; g.missed++; return; }
    const before = sends.slice(0, i).findLast((x) => x.heard !== null);
    gaps.push({ from: s.n, to: s.n, start: s.time, end: s.time, missed: 1, heardBefore: before ? iso(before.heard) : null, heardAfter: null });
  });
  for (const g of gaps) {
    const after = sends.slice(g.to).find((x) => x.heard !== null);
    g.heardAfter = after ? iso(after.heard) : null;
  }

  const log = phone.filter((r) => !Number.isNaN(ms(r))).sort((a, b) => ms(a) - ms(b));
  const silences = [];
  for (let i = 1; i < log.length; i++) {
    const a = log[i - 1], b = log[i], s = (ms(b) - ms(a)) / 1000;
    if (a.service === 'running' && s > SILENCE_S) silences.push({ start: a.time, end: b.time, seconds: s });
  }

  // The service kept writing rows but the page reported nothing: a page silence. The service-start row may come before
  // the page's first report, so it never counts.
  const pageSilences = [];
  let run = null;
  for (const r of log) {
    const age = Number(r.page_age_s) || 0;
    if (r.service !== 'running' || r.event === 'service-start' || (age <= PAGE_S && r.reading)) { run = null; continue; }
    if (run) { run.end = r.time; run.pageAgeS = Math.max(run.pageAgeS, age); }
    else pageSilences.push(run = { start: r.time, end: r.time, pageAgeS: age });
  }

  const ours = new Set(sends.map((s) => key(s.hex)));
  const delays = sends.filter((s) => s.heard !== null).map((s) => (s.heard - s.at) / 1000).sort((a, b) => a - b);
  return {
    sends: sends.length,
    decoded: delays.length,
    gaps,
    silences,
    pageSilences,
    outside: sends.filter((s) => s.outside).map((s) => s.n),
    other: heard.filter((r) => !ours.has(key(r.packet_hex))).length,
    variants: [...new Set(log.map((r) => r.variant).filter(Boolean))],
    from: log[0]?.time ?? null,
    to: log.at(-1)?.time ?? null,
    medianDelayS: delays.length ? delays[Math.floor(delays.length / 2)] : null,
    windowS,
  };
}

const iso = (t) => new Date(t).toISOString();

export function report(m) {
  const pct = m.sends ? ` (${((100 * m.decoded) / m.sends).toFixed(1)}%)` : '';
  const out = [
    `Phone log: ${m.from ?? 'empty'} to ${m.to ?? 'empty'}; variant: ${m.variants.join(', ') || 'none logged'}`,
    `OKs decoded: ${m.decoded} of ${m.sends}${pct}`,
  ];
  if (m.medianDelayS !== null) out.push(`Median time from send to decode (phone clock minus laptop clock): ${m.medianDelayS.toFixed(1)} s`);
  out.push(`Gaps (runs of missed OKs): ${m.gaps.length || 'none'}`);
  for (const g of m.gaps) {
    out.push(`  #${g.from}${g.to > g.from ? ` to #${g.to}` : ''}, ${g.missed} missed: sent ${g.start} to ${g.end}; ` +
      `last decoded before ${g.heardBefore ?? 'none'}, next decoded ${g.heardAfter ?? 'none'}`);
  }
  if (m.outside.length) out.push(`Heard, but more than ${m.windowS} s from the send (check both clocks): #${m.outside.join(', #')}`);
  out.push(`Silences in the phone log while listening (over ${SILENCE_S} s): ${m.silences.length || 'none'}`);
  for (const s of m.silences) out.push(`  ${s.start} to ${s.end} (${s.seconds} s)`);
  out.push(`Page silences while listening (rows with no reading from the page for over ${PAGE_S} s): ${m.pageSilences.length || 'none'}`);
  for (const p of m.pageSilences) out.push(`  ${p.start} to ${p.end} (page_age_s up to ${p.pageAgeS})`);
  out.push(`Other packets the phone decoded (not from this beacon): ${m.other}`);
  return out.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [phone, beacon, w] = process.argv.slice(2);
  if (!phone || !beacon || (w !== undefined && !(Number(w) > 0))) {
    console.error('Usage: node native/tools/match.mjs phone.csv beacon.csv [window_s]');
    process.exit(2);
  }
  const rows = (f) => parseCsv(readFileSync(f, 'utf8'));
  console.log(report(match(rows(phone), rows(beacon), w ? Number(w) : WINDOW_S)));
}
