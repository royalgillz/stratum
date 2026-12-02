// Tier words and the deviation line for the phone Listen tab (judge mode keeps its own in src/district/judge-text.ts).
import enf from '../../public/evidence/enf-whu.json'; // bundled at build time, so the REPLAY figures show offline

/** NO_HUM is grey and never a tier: no hum heard says nothing about the grid. */
export const TIER_TEXT = { GREEN: '● GREEN: normal', AMBER: '▲ AMBER: WARNING, grid under strain', RED: '■ RED: DANGER, cut likely soon', NO_HUM: '○ NO HUM' } as const;

export const CALIBRATING_TEXT = 'Learning this grid’s normal sound, about 30 s.';

/** "48.7 mHz below normal (hum pitch) · LIVE": plain words, no minus sign to decode. */
export const devText = (mHz: number, label: string) => `${Math.abs(mHz).toFixed(1)} mHz ${mHz < 0 ? 'below' : 'above'} normal (hum pitch) · ${label}`;

// The same tracker on real recorded grids (npm run score:enf). The evidence file asks for both medians together.
const w = enf.withHum, c = w.clipMedians, t = enf.tiers.absolute;
export const REPLAY_TEXT = `In a replay of ${w.clips} recordings of a real 50 Hz grid, the tracker was typically ${Math.round(c.medianMHz)} mHz off; ${Math.round((100 * c.over500) / c.clips)}% of the ${c.clips} scored followed another hum instead · REPLAY`;
export const REPLAY_SUMMARY = `Checked on ${w.clips} recordings of a real grid: typically ${Math.round(c.medianMHz)} mHz off · REPLAY`;
export const REPLAY_DETAILS = `The tracker replayed ${w.clips} recordings of a real 50 Hz grid (ENF-WHU) and was checked against the grid's own record. ` +
  `Median of each recording's median error: ${c.medianMHz} mHz (${c.clips} recordings; ${w.clips - c.clips} gave no reading). ` +
  `Median over all ${w.scored.toLocaleString('en-US')} readings pooled: ${w.medianMHz} mHz, lower because clean recordings give more readings. ` +
  `${c.over500} of the ${c.clips} recordings were off by over 500 mHz: the tracker locked onto another tone. ` +
  `Warnings, checked the same way over ${t.comparedHours} hours of tiers from ${t.clipsCompared} recordings: while the real grid stayed GREEN, the tracker showed AMBER or RED on ${(100 * t.falseAlarmShare).toFixed(1)}% of readings, ` +
  `${t.falseEntriesPerHour} false warnings an hour; it showed GREEN on ${(100 * t.missShare).toFixed(1)}% of readings where the real grid was AMBER or RED. The grid here runs at 400 Hz, not 50 Hz, so take these figures as a guide · REPLAY`;
