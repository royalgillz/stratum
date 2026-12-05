// Site code (design: docs/intent/site/site-design.md): six words or their numbers plus the place count, and the site's
// key set, which staff on the board and residents' phones hold beside the family's. Pure: the board passes the random
// bytes in.
import type { CodeError, FamilyCode, WordListName } from '../familycode/types.ts';
import { generateWords, type KeySet } from '../packet/keys.ts';
import { WORDS } from '../packet/wordlist.ts';
import { MAX_PLACES, type SiteCode, type SiteError } from './types.ts';

const INDEX = new Map(WORDS.map((w, i) => [w, i]));
const utf8 = (s: string) => new TextEncoder().encode(s);

/** Six tokens as FCODE-001 reads them: a number 1 to 2,048 is its list position plus one, a word its position.
 *  shortcut: English words and numbers only; the family code component's readCode (FCODE-001, with the Spanish list)
 *  replaces this once it exists, so both codes share one parser. */
function readSix(tokens: readonly string[], list: WordListName): FamilyCode | CodeError {
  if (tokens.length !== 6) return { error: 'word-count' };
  const numbers: number[] = [];
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      const n = Number(tok);
      if (n < 1 || n > WORDS.length) return { error: 'number-range', number: tok };
      numbers.push(n);
    } else {
      const i = list === 'en' ? INDEX.get(tok) : undefined;
      if (i === undefined) return { error: 'unknown-word', word: tok };
      numbers.push(i + 1);
    }
  }
  return { words: numbers.map((n) => WORDS[n - 1]!), numbers };
}

// @spec SITE-001
export function readSite(typed: string, list: WordListName = 'en'): SiteCode | SiteError {
  const tokens = typed.normalize('NFKD').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const six = readSix(tokens.slice(0, 6), list);
  if ('error' in six) return six;
  const count = tokens[6];
  if (tokens.length !== 7 || !/^\d+$/.test(count!) || Number(count) > MAX_PLACES) return { error: 'place-count' };
  return { ...six, places: Number(count) };
}

// @spec SITE-002
export function generateSite(random: Uint8Array, places: number): SiteCode {
  if (!Number.isInteger(places) || places < 0 || places > MAX_PLACES) throw new RangeError(`a site has 0 to ${MAX_PLACES} places, not ${places}`);
  const words = generateWords(random);
  return { words, numbers: words.map((w) => INDEX.get(w)! + 1), places };
}

// @spec SITE-003, SITE-004
export async function siteKeys(code: SiteCode): Promise<KeySet> {
  const base = await crypto.subtle.importKey('raw', utf8(code.words.join(' ')), 'HKDF', false, ['deriveKey']);
  // PKT-003's derivation with its own salt: the same six words give a family one key set and a site another.
  const key = (info: string) => crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: utf8('STRATUM-v3-site'), info: utf8(info) },
    base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign'],
  );
  const [tag, enc, mac] = await Promise.all([key('tag'), key('enc'), key('mac')]);
  return { id: 'site', tag, enc, mac };
}
