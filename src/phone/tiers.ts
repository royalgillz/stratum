// The hum in plain words for the phone (the Listen card and the alert banner): the tier word with its glyph, what it
// means, what to do now, and why. Judge mode keeps its own in src/district/judge-text.ts. Outside src/core.
import enf from '../../public/evidence/enf-whu.json'; // bundled at build time, so the REPLAY figures show offline
import type { Tier } from '../core/contracts.ts';
import { GLYPH } from '../shared/tiercard.ts';
import { count, t } from './i18n.ts';

/** What the Listen card shows. STOPPED: no hum after a tier was heard (the power may be off); NO_HUM: no hum heard yet.
 *  Neither is a tier: no hum says nothing about the grid, so neither warns (it fails closed). */
export type HumState = Tier | 'NO_HUM' | 'STOPPED' | 'CALIBRATING' | 'PAUSED';
/** Every state with a "Do now" line: the hum, a fan stop, the two public alerts, a family need and a noisy channel. */
export type DoState = Tier | 'NO_HUM' | 'STOPPED' | 'FAN' | 'HOLD_WATER' | 'ROUTE' | 'NEED' | 'NOISE';

/** "● GREEN", "○ NO HUM" (also for STOPPED), "Calibrating…", "PAUSED". */
export function tierWord(s: HumState) {
  const w = s === 'STOPPED' ? 'NO_HUM' : s;
  return w === 'CALIBRATING' || w === 'PAUSED' ? t(`listen.word.${w}`) : `${GLYPH[w]} ${t(`listen.word.${w}`)}`;
}
/** The state in plain words: "Power looks steady". */
export const plainState = (s: HumState) => t(`listen.state.${s}`);
/** "■ RED: Power is likely to go soon": the banner's line, and what a screen reader hears for the state. */
export const humLine = (s: HumState) => `${tierWord(s)}: ${plainState(s)}`;
/** One line per state: what to do now. */
export const doNow = (s: DoState) => t('listen.doNow', { what: t(`listen.do.${s}`) });

/** "48.7 mHz below normal (hum pitch) · LIVE": plain words, no minus sign to decode. */
export const devText = (mHz: number, label: string) =>
  t('listen.dev', { mHz: Math.abs(mHz).toFixed(1), dir: t(mHz < 0 ? 'listen.below' : 'listen.above'), label });

// The same tracker on real recorded grids (npm run score:enf). The evidence file asks for both medians together. Every
// figure goes to t() as a number, which writes it in the UI language's digits; the readings count with its grouping.
const w = enf.withHum, c = w.clipMedians, a = enf.tiers.absolute;
const replayVars = () => ({
  clips: w.clips, median: Math.round(c.medianMHz), over: Math.round((100 * c.over500) / c.clips), scored: c.clips,
  clipMedian: c.medianMHz, none: w.clips - c.clips, readings: count(w.scored), pooled: w.medianMHz,
  over500: c.over500, hours: a.comparedHours, compared: a.clipsCompared, falseShare: (100 * a.falseAlarmShare).toFixed(1),
  falsePerHour: a.falseEntriesPerHour, missShare: (100 * a.missShare).toFixed(1),
});
/** `label`: REPLAY, or shelter mode's plain words for it (app.labelText, D-03). */
export const replaySummary = (label = 'REPLAY') => t('listen.replay.summary', { ...replayVars(), label });
export const replayText = (label = 'REPLAY') => t('listen.replay.text', { ...replayVars(), label });
export const replayDetails = () => t('listen.replay.details', replayVars());
