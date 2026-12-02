// The listening log: when this phone stopped hearing and when it heard again, so a user knows what was missed.
// Kept on this phone only (the last 20); the page works without storage. Outside src/core.
import { clock, store } from './app.ts';

export type PauseWhy = 'hidden' | 'silent';
/** One time the phone was not hearing, in Unix ms, with the reason it stopped. */
export interface Gap { from: number; to: number; why: PauseWhy }

export const WHY_TEXT: Record<PauseWhy, string> = { hidden: 'screen off or app in background', silent: 'microphone silenced' };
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

export const gapLine = (g: Gap) => `Listening stopped ${at(g.from)}, resumed ${at(g.to)} (${span(g.to - g.from)} not heard) · LIVE`;

export const gapCsv = (log: Gap[]) => ['stopped,resumed,minutes_not_heard,reason',
  ...log.map((g) => [new Date(g.from).toISOString(), new Date(g.to).toISOString(), ((g.to - g.from) / 60000).toFixed(1), WHY_TEXT[g.why]].join(','))].join('\n');
