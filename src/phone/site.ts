// The site code on this phone (D-25 (a), SITE): shelter staff create it on the board, a phone joins it in setup and
// holds its key set beside the family's (app.site), so a resident can send a need to shelter staff. Anyone with the
// site code can read those messages and send false ones: setup and Report say so. The vault keeps the key set, never
// the words; places.ts keeps the site's place count, place names and harm contact. Outside src/core.
import { readSite, siteKeys } from '../core/site/site.ts';
import type { SiteCode, SiteError } from '../core/site/types.ts';
import { app } from './app.ts';
import { t } from './i18n.ts';
import { setSiteInfo } from './places.ts';

/** What is wrong with a typed site code, in the UI language. */
const why = (e: SiteError) =>
  e.error === 'unknown-word' ? t('setup.siteWord', { word: e.word })
    : e.error === 'number-range' ? t('setup.siteNumber', { number: e.number })
    : e.error === 'place-count' ? t('setup.sitePlaces') : t('setup.siteCount');

/** Reads a typed site code (six words or numbers, then the place count): the code, or what is wrong with it. */
export function readSiteCode(typed: string): SiteCode | { error: string } {
  const c = readSite(typed);
  return 'error' in c ? { error: why(c) } : c;
}

/** Joins the site `code`: its key set becomes this phone's second one, and the site's place names (one per place, as
 *  staff wrote them) and harm contact are kept with it. */
export async function joinSite(code: SiteCode, names: readonly string[], harm: string) {
  app.site = await siteKeys(code);
  setSiteInfo({ places: code.places, names: Array.from({ length: code.places }, (_, i) => (names[i] ?? '').trim()), harm: harm.trim() });
  app.emit('site', app.site);
}

/** Leaves the site: its key set, places and contact go; the family's stay. */
export function leaveSite() {
  app.site = null;
  setSiteInfo(null);
  app.emit('site', null);
}
