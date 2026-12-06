// The listening log: when this phone stopped checking the hum and when it started again, so a user knows what was
// missed. Kept on this phone only (the last 20); the page works without storage. Also the readings log (the last 10
// minutes, second by second, in memory only) and the first line of every CSV the Listen screen saves, for device runs.
// Outside src/core.
import type { Reading } from '../core/tracker/tracker.ts';
import { app, BLUETOOTH, clock, store, type MicReport } from './app.ts';
import { t } from './i18n.ts';

/** Why the microphone was not heard. `sending` is a planned close while this phone plays (WebKit starts no capture
 *  while the session type is `playback`, 3iA.2): logged with its reason, never shown or said as a gap (3iB.2). */
export type PauseWhy = 'hidden' | 'silent' | 'ended' | 'audio' | 'sending';
/** One pause in Unix ms, with the reason it started. `heard`: sound still reached the app (a hidden page on a laptop),
 *  so packets were still decoded and only the hum and the fan were not checked. `notice`: when the browser said the
 *  "not listening" notice was posted during it (alerts.ts), and `asked`, when the page asked for it, so a device run
 *  can tell a missing notice from a late one, and a late one from a page that was frozen. */
export interface Gap { from: number; to: number; why: PauseWhy; heard?: boolean; notice?: number; asked?: number }

// The CSV's reason field (English, no commas); the screen says it from the listen catalogue (listen.reason.*).
export const WHY_TEXT: Record<PauseWhy, string> = {
  hidden: 'screen off or app in background',
  silent: 'microphone silenced', // digital silence, or the browser marks the track muted (a call or another app)
  ended: 'microphone stopped',
  audio: 'sound interrupted (a call or the browser)',
  sending: 'playing a message (microphone closed on purpose)',
};
const KEY = 'stratum.gaps', MAX = 20;

/** A planned close of the microphone while this phone played (`sending`): kept in the log, never a gap. */
export const planned = (g: Pick<Gap, 'why'>) => g.why === 'sending';

/** Where the profile keeps no listening log on the phone (shelter mode, StoreSpec.on): the latest gap, in memory only. */
let held: Gap[] = [];
const kept = () => app.keptByDefault(KEY);

/** The saved gaps, oldest first; anything in storage that is not a gap is left out. */
export function gaps(): Gap[] {
  if (!kept()) return [...held];
  try {
    const v: unknown = JSON.parse(store.get(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((g) => Number.isFinite(g?.from) && Number.isFinite(g?.to) && Object.hasOwn(WHY_TEXT, g?.why)) : [];
  } catch {
    return [];
  }
}

/** The newest 20 entries, oldest first; the oldest planned close goes first, so a run of sends never pushes a real gap
 *  out. */
function cap(log: Gap[]) {
  const kept = [...log];
  while (kept.length > MAX) kept.splice(Math.max(0, kept.findIndex(planned)), 1);
  return kept;
}

let posted: { at: number; asked: number } | undefined;
/** The not-listening notice was asked for at `asked` and posted at `at` (alerts.ts): the next gap logged carries both
 *  times if it spans the posting. */
export const noticePosted = (at: number, asked = at) => { posted = { at, asked }; };

export function addGap(g: Gap) {
  const n = !planned(g) && posted && posted.at >= g.from && posted.at <= g.to ? posted : undefined;
  if (!planned(g)) posted = undefined;
  const log = cap([...gaps(), n ? { ...g, notice: n.at, asked: n.asked } : g]);
  if (kept()) store.set(KEY, JSON.stringify(log));
  else held = log.filter((x) => !planned(x)).slice(-1);
}

/** "26 min", "9 h 26 min", or seconds under a minute, in the UI language. */
const span = (ms: number) => {
  const m = Math.round(ms / 60000);
  return ms < 60000 ? t('listen.span.s', { n: Math.round(ms / 1000) }) : m < 60 ? t('listen.span.min', { n: m }) : t('listen.span.h', { h: Math.floor(m / 60), m: m % 60 });
};
const at = (ms: number) => clock(Math.floor(ms / 60000));
const keep = (s: string) => s.replaceAll(' ', '\u00a0'); // one piece that a narrow screen never breaks

/** "Listening stopped 1:05 PM, resumed 1:31 PM (26 min not heard) · LIVE", the duration in one piece. */
export const gapLine = (g: Gap) =>
  t(g.heard ? 'listen.gap.heard' : 'listen.gap.notHeard', { from: at(g.from), to: at(g.to), span: keep(span(g.to - g.from)), label: app.labelText('LIVE') });

const iso = (ms: number | undefined) => (Number.isFinite(ms) ? new Date(ms!).toISOString() : '');
export const gapCsv = (log: Gap[]) => ['stopped,resumed,minutes_paused,reason,sound_heard,notice_asked,notice_posted',
  ...log.map((g) => [iso(g.from), iso(g.to), ((g.to - g.from) / 60000).toFixed(1), WHY_TEXT[g.why], g.heard ? 'yes' : 'no', iso(g.asked), iso(g.notice)].join(','))].join('\n');

/** The first line of each CSV the Listen screen saves: how the file was made, as `key=value` pairs after a `#`. The
 *  microphone's own report (its sample rate, the audio context's and the measured one, echo cancellation, whether it
 *  names itself Bluetooth, its warnings), where STRATUM runs (a browser tab, a Safari tab, the Home Screen app, the
 *  native app), whether the screen is kept on, and the app's version. No microphone open: `microphone=none`. Never the
 *  microphone's own label, which on an iPhone can carry the name its owner gave a headset ("Ana's AirPods"). */
export function csvHead(r: MicReport, o: { target: string; wakeLock: string; version: string }) {
  const s = r.settings, v = (x: unknown) => String(x ?? '').replace(/[\r\n;=#]/g, ' ').trim();
  const pairs: [string, unknown][] = [
    ['version', o.version], ['target', o.target], ['sample_rate_hz', s?.sampleRate], ['context_rate_hz', r.contextRate],
    ['measured_rate_hz', r.measuredRate === null ? null : Math.round(r.measuredRate)], ['echo_cancellation', s?.echoCancellation], ['microphone', !s ? 'none' : BLUETOOTH.test(r.label) ? 'bluetooth' : 'built-in or other'],
    ['wake_lock', o.wakeLock], ['warnings', r.warnings.join(' / ')],
  ];
  return `# ${pairs.map(([k, x]) => `${k}=${v(x)}`).join('; ')}`;
}

/** One second of the readings log (Unix ms of its start): the hum state then, its last reading's SNR and frequency,
 *  and the audio blocks that arrived in it, with how many were silent (every sample under one 16-bit step, as the
 *  silence gate counts it), so a device run can tell a muted microphone's zeros from no blocks at all. */
export interface Second { at: number; state: string; snrDb?: number; hz?: number; blocks: number; silent: number }
export const READINGS_MS = 10 * 60_000;

/** The readings log, kept in memory only (not a store: gone at a reload, never written to the phone). Seconds in
 *  which nothing arrived have no row. The block columns stay empty until the microphone path counts blocks. `counts`:
 *  the audio blocks and readings since the page opened, for the battery log (pocket.ts). */
export function readingsLog(keepMs = READINGS_MS) {
  const rows: Second[] = [];
  const counts = { blocks: 0, readings: 0 };
  let now = 'NOT_LISTENING', counted = false;
  const row = (ms: number) => {
    const s = Math.floor(ms / 1000) * 1000;
    let r = rows.at(-1);
    if (r?.at !== s) rows.push((r = { at: s, state: now, blocks: 0, silent: 0 }));
    while (rows[0].at < s - keepMs) rows.shift();
    return r;
  };
  return {
    /** A hum reading: its tier, or the tracker's state when it has none. */
    reading(r: Reading, ms = Date.now()) {
      counts.readings++;
      now = r.tier ?? r.state;
      Object.assign(row(ms), { state: now, snrDb: r.snrDb, hz: r.f });
    },
    /** A state with no reading: PAUSED and why, SENDING, STOPPED, LISTENING. */
    state(s: string, ms = Date.now()) { row(ms).state = now = s; },
    /** One audio block from the microphone (the microphone path calls this for every block). */
    block(x: Float32Array, ms = Date.now()) {
      counted = true;
      counts.blocks++;
      const r = row(ms);
      r.blocks++;
      if (x.every((v) => Math.abs(v) < 2 ** -15)) r.silent++;
    },
    /** The audio blocks and readings since the page opened. */
    counts: () => ({ ...counts }),
    /** The rows of the last 10 minutes as CSV (the saving screen puts the `#` head line above). */
    csv(ms = Date.now()) {
      const num = (x: number | undefined, d: number) => (Number.isFinite(x) ? x!.toFixed(d) : '');
      return ['time,state,snr_db,hz,blocks,silent_blocks', ...rows.filter((r) => r.at >= ms - keepMs).map((r) =>
        [new Date(r.at).toISOString(), r.state, num(r.snrDb, 1), num(r.hz, 4), counted ? r.blocks : '', counted ? r.silent : ''].join(','))].join('\n');
    },
  };
}
/** This tab's readings log. The microphone path counts each audio block with `readings.block(x)` (app.ts, onBlock). */
export const readings = readingsLog();
