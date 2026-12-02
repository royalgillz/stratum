// The hum gauge: how far the hum's pitch sits below normal, 0 to 250 mHz, with the GREEN, AMBER and RED bands at the
// tracker's entry thresholds (-50 and -150 mHz, docs/params.md). The drawing is aria-hidden; the caller's text twin
// beside it carries the value and its label. Styles in tokens.css.
import { esc, GLYPH } from './tiercard.ts';

export const GAUGE_MAX = 250; // mHz below normal at the right end
const BANDS = [['GREEN', 0, 50], ['AMBER', 50, 150], ['RED', 150, GAUGE_MAX]] as const;

/** Needle position in mHz below normal, held on the scale: over-frequency reads 0, past the end reads 250. */
export const needle = (deviationMHz: number) => Math.min(GAUGE_MAX, Math.max(0, -deviationMHz));

/** Gauge markup for a tracker deviation (negative is below normal); null draws no needle (NO HUM, calibrating). */
export const gauge = (deviationMHz: number | null, text: string) =>
  `<div class="gauge"><svg class="gauge-svg" viewBox="-6 0 262 46" aria-hidden="true" focusable="false">` +
  BANDS.map(([t, a, b]) => `<rect class="g-band ${t}" x="${a}" y="12" width="${b - a}" height="14"/><text class="g-glyph ${t}" x="${(a + b) / 2}" y="44">${GLYPH[t]}</text>`).join('') +
  (deviationMHz === null || !Number.isFinite(deviationMHz) ? '' : `<path class="g-needle" d="M${needle(deviationMHz)} 4v30"/>`) +
  `</svg><p class="gauge-text">${esc(text)}</p></div>`;
