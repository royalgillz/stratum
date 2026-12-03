// The listening log: when this phone stopped checking the hum and when it started again, so a user knows what was
// missed. Kept on this phone only (the last 20); the page works without storage. Outside src/core.
import { clock, store } from './app.ts';
import { t } from './i18n.ts';

/** Why the microphone was not heard. `sending` is a planned close while this phone plays (an iPhone cannot capture
 *  while it plays through the Silent switch, 3iA.2): logged with its reason, never shown or said as a gap (3iB.2). */
export type PauseWhy = 'hidden' | 'silent' | 'ended' | 'audio' | 'sending';
/** One pause in Unix ms, with the reason it started. `heard`: sound still reached the app (a hidden page on a laptop),
 *  so packets were still decoded and only the hum and the fan were not checked. */
export interface Gap { from: number; to: number; why: PauseWhy; heard?: boolean }

// The CSV's reason field (English, no commas); the screen says it from the listen catalogue (listen.reason.*).
export const WHY_TEXT: Record<PauseWhy, string> = {
  hidden: 'screen off or app in background',
  silent: 'microphone silenced', // digital silence, or the browser marks the track muted (a call or another app)
  ended: 'microphone stopped',
  audio: 'sound interrupted (a call or the browser)',
  sending: 'playing a message (microphone closed on purpose)',
};
const KEY = 'stratum.gaps', MAX = 20;

/** The saved gaps, oldest first; anything in storage that is not a gap is left out. */
export function gaps(): Gap[] {
  try {
    const v: unknown = JSON.parse(store.get(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((g) => Number.isFinite(g?.from) && Number.isFinite(g?.to) && Object.hasOwn(WHY_TEXT, g?.why)) : [];
  } catch {
    return [];
  }
}

export const addGap = (g: Gap) => store.set(KEY, JSON.stringify([...gaps(), g].slice(-MAX)));

/** "26 min", "9 h 26 min", or seconds under a minute. */
const span = (ms: number) => {
  const m = Math.round(ms / 60000);
  return ms < 60000 ? `${Math.round(ms / 1000)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const at = (ms: number) => clock(Math.floor(ms / 60000));
const keep = (s: string) => s.replaceAll(' ', '\u00a0'); // one piece that a narrow screen never breaks

/** "Listening stopped 1:05 PM, resumed 1:31 PM (26 min not heard) · LIVE", the duration in one piece. */
export const gapLine = (g: Gap) =>
  t(g.heard ? 'listen.gap.heard' : 'listen.gap.notHeard', { from: at(g.from), to: at(g.to), span: keep(span(g.to - g.from)) });

export const gapCsv = (log: Gap[]) => ['stopped,resumed,minutes_paused,reason,sound_heard',
  ...log.map((g) => [new Date(g.from).toISOString(), new Date(g.to).toISOString(), ((g.to - g.from) / 60000).toFixed(1), WHY_TEXT[g.why], g.heard ? 'yes' : 'no'].join(','))].join('\n');
