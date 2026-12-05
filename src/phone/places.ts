// Places in words. A place goes on air as a level and a sector (PKT-012): place 0 (level 0, sector 0) when none is
// given, else places 1 to 24, which are level 1 to 6 by sector 0 to 3. In the Hollow they are District 7's levels and
// sectors A to D. In shelter mode they are the site's own places, numbered from 1 (names copied from the staff board in
// setup, kept with the site code), and the family's own (home, school, a clinic), numbered down from 24. Every screen
// says a place through placeLabel. Outside src/core.
import { MAX_PLACES } from '../core/site/types.ts';
import { app, store } from './app.ts';
import { t } from './i18n.ts';

/** Place 0: the sender gave no place. */
export const PLACE_NONE = Object.freeze({ level: 0, sector: 0 });

/** Place `n` (1 to 24) as it goes on air; place 0, or any other number, is PLACE_NONE. */
export const toWire = (n: number) =>
  Number.isInteger(n) && n >= 1 && n <= MAX_PLACES ? { level: Math.floor((n - 1) / 4) + 1, sector: (n - 1) % 4 } : PLACE_NONE;
/** The place number (1 to 24) of a level and sector heard or chosen; 0 when none is given or it is out of range. */
export const fromWire = (level: number, sector: number) =>
  Number.isInteger(level) && Number.isInteger(sector) && level >= 1 && level <= 6 && sector >= 0 && sector <= 3 ? (level - 1) * 4 + sector + 1 : 0;

/** What a phone keeps about its site (D-25 (a)), beside the site's key set: how many places the site has set up, their
 *  names as staff wrote them (one per place, '' when not typed) and who to tell about harm there. */
export interface SiteInfo { places: number; names: string[]; harm: string }
const SITE = 'stratum.site', OWN = 'stratum.places';
const json = <T>(key: string, fallback: T): T => { try { return JSON.parse(store.get(key) ?? '') ?? fallback; } catch { return fallback; } };

/** The site this phone joined, or null. */
export function siteInfo(): SiteInfo | null {
  const s = json<Partial<SiteInfo> | null>(SITE, null);
  if (!s || !Number.isInteger(s.places)) return null;
  const places = Math.min(Math.max(s.places!, 0), MAX_PLACES);
  return { places, names: Array.from({ length: places }, (_, i) => String(s.names?.[i] ?? '').trim()), harm: String(s.harm ?? '').trim() };
}
/** Keeps the site's places and harm contact (site.ts, on joining), or forgets them (null, on leaving). */
export const setSiteInfo = (s: SiteInfo | null) => store.set(SITE, s && JSON.stringify(s));

/** The family's own places, [number, name], kept on this phone; each keeps its number while it exists. */
export function ownPlaces(): [number, string][] {
  const v = json<unknown>(OWN, []);
  return Array.isArray(v) ? v.filter((p): p is [number, string] => Array.isArray(p) && toWire(p[0]) !== PLACE_NONE && typeof p[1] === 'string') : [];
}
const keepOwn = (list: [number, string][]) => store.set(OWN, list.length ? JSON.stringify(list) : null);

/** Adds a place of the family's own under the highest number the site and the other own places leave free; returns
 *  its number, or 0 when none is free (a site and a family share 24) or the name is empty. */
export function addOwnPlace(name: string) {
  const own = ownPlaces(), taken = new Set(own.map(([n]) => n)), site = siteInfo()?.places ?? 0;
  let n = MAX_PLACES;
  while (n > site && taken.has(n)) n--;
  if (!name.trim() || n <= site) return 0;
  keepOwn([...own, [n, name.trim()]]);
  return n;
}
/** Removes the family's own place `n`; the others keep their numbers. */
export const removeOwnPlace = (n: number) => keepOwn(ownPlaces().filter(([m]) => m !== n));

/** The places this phone offers in shelter mode, in order: the site's, then the family's own; each with its number. */
export function placeList(): { n: number; name: string }[] {
  const site = siteInfo();
  return [
    ...(site?.names ?? []).map((name, i) => ({ n: i + 1, name: name || t('report.placeN', { n: i + 1 }) })),
    ...ownPlaces().filter(([n]) => n > (site?.places ?? 0)).sort((a, b) => b[0] - a[0]).map(([n, name]) => ({ n, name })),
  ];
}

/** A place in words: "Level 3, sector B" in the Hollow; in shelter mode the site's or the family's name for it, else
 *  "Place 17"; "Place not given" for place 0. */
export function placeLabel(level: number, sector: number) {
  if (level === PLACE_NONE.level && sector === PLACE_NONE.sector) return t('report.placeNone');
  if (app.profile.places === 'district') return t('report.place', { level, sector: String.fromCharCode(65 + sector) });
  const n = fromWire(level, sector);
  return placeList().find((p) => p.n === n)?.name ?? t('report.placeN', { n });
}
