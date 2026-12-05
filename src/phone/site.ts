// The site code on this phone (D-25 (a), SITE): shelter staff create it on the board, a phone joins it in setup and
// holds its key set beside the family's (app.site), so a resident can send a need to shelter staff. Anyone with the
// site code can read those messages and send false ones: setup and Report say so. The vault keeps the key set, never
// the words; places.ts keeps the site's place count, place names and harm contact. Outside src/core.
import { MAX_PLACES, type ReadSite, type SiteCode, type SiteError, type SiteKeys } from '../core/site/types.ts';
import { WORDS } from '../core/packet/wordlist.ts';
import { app } from './app.ts';
import { t } from './i18n.ts';
import { setSiteInfo } from './places.ts';

// shortcut: the site component (src/core/site/site.ts, readSite and siteKeys) belongs to lane 4F and merges before
// this lane, which builds against its types. The glob finds that file once it is in the tree; until then the lane's
// stand-in below reads English words and numbers (SITE-001) and derives the key set with the site's own salt
// (SITE-003), as the design says. Delete the stand-in at the merge and import the two functions directly.
const core = Object.values(import.meta.glob<{ readSite: ReadSite; siteKeys: SiteKeys }>('../core/site/site.ts', { eager: true }))[0];
const INDEX = new Map(WORDS.map((w, i) => [w, i]));
const standIn: { readSite: ReadSite; siteKeys: SiteKeys } = {
  readSite(typed) {
    const tokens = typed.normalize('NFKD').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (tokens.length < 6) return { error: 'word-count' };
    const numbers: number[] = [];
    for (const tok of tokens.slice(0, 6)) {
      const n = /^\d+$/.test(tok) ? Number(tok) : (INDEX.get(tok) ?? -1) + 1;
      if (/^\d+$/.test(tok) && (n < 1 || n > WORDS.length)) return { error: 'number-range', number: tok };
      if (!n) return { error: 'unknown-word', word: tok };
      numbers.push(n);
    }
    const count = tokens[6];
    if (tokens.length !== 7 || !/^\d+$/.test(count) || Number(count) > MAX_PLACES) return { error: 'place-count' };
    return { words: numbers.map((n) => WORDS[n - 1]), numbers, places: Number(count) };
  },
  async siteKeys(code) {
    const utf8 = (s: string) => new TextEncoder().encode(s);
    const base = await crypto.subtle.importKey('raw', utf8(code.words.join(' ')), 'HKDF', false, ['deriveKey']);
    const key = (info: string) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8('STRATUM-v3-site'), info: utf8(info) },
      base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
    const [tag, enc, mac] = await Promise.all([key('tag'), key('enc'), key('mac')]);
    return { id: 'site', tag, enc, mac };
  },
};
const { readSite, siteKeys } = core ?? standIn;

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
