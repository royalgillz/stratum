// Places in words. A place goes on air as a level and a sector (PKT-012): place 0 (level 0, sector 0) when none is
// given, else places 1 to 24, which are District 7's levels 1 to 6 by sectors A to D. Every screen that shows a place
// says it through placeLabel, so a site's or a family's own named places change one function. Outside src/core.
import { t } from './i18n.ts';

/** Place 0: the sender gave no place. */
export const PLACE_NONE = Object.freeze({ level: 0, sector: 0 });

/** A place in words: "Level 3, sector B", or "Place not given" for place 0. shortcut: District 7's names only, until a
 *  site's and a family's own places exist (4A.2). */
export const placeLabel = (level: number, sector: number) =>
  level === PLACE_NONE.level && sector === PLACE_NONE.sector
    ? t('report.placeNone')
    : t('report.place', { level, sector: String.fromCharCode(65 + sector) });
