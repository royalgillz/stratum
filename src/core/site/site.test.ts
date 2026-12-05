import { describe, expect, it } from 'vitest';
import { createDecoder, encode, TYPES } from '../packet/codec.ts';
import { deriveKeys, generateWords, publicKeys, type KeySet } from '../packet/keys.ts';
import { WORDS } from '../packet/wordlist.ts';
import { SPANISH } from '../familycode/wordlist-es.ts';
import { generateSite, readSite, siteKeys } from './site.ts';
import { MAX_PLACES, type SiteCode } from './types.ts';

const SIX = 'abandon ability able about above absent';
const NUMS = [1, 2, 3, 4, 5, 6];
const minute = 29_000_000;
const need = { type: TYPES.NEED, minute, nonce: 0x0a0b0c, hops: 0, payload: { member: 7, code: 0x10, level: 0, sector: 0, flags: 0, value: 2 } };
const code = (typed: string) => readSite(typed) as SiteCode;

describe('site code', () => {
  // @spec SITE-001
  it('reads six words or their numbers, then the place count', () => {
    expect(readSite(`${SIX} 12`)).toEqual({ words: SIX.split(' '), numbers: NUMS, places: 12 });
    expect(readSite('1 2 3 4 5 6 0')).toEqual({ words: SIX.split(' '), numbers: NUMS, places: 0 });
    expect(readSite('  Abandon 2\tABLE 4 above   ABSENT 24 ')).toEqual({ words: SIX.split(' '), numbers: NUMS, places: 24 });
    expect(code(`zoo 2048 ${SIX.split(' ').slice(2).join(' ')} 3`).numbers).toEqual([2048, 2048, 3, 4, 5, 6]);
    expect(code('2048 1 1 1 1 1 1').words[0]).toBe(WORDS[2047]);
  });

  // @spec SITE-001
  it('reads the six as the family code does: any script\'s digits, and words without accents from the list named', () => {
    const want = { words: SIX.split(' '), numbers: NUMS, places: 5 };
    expect(readSite('١ ٢ ٣ ٤ ٥ ٦ 5')).toEqual(want); // Arabic-Indic digits
    expect(readSite(`${SPANISH.slice(0, 6).join(' ')} 5`, 'es')).toEqual(want);
    expect(readSite(`${SPANISH.slice(0, 6).join(' ')} 5`)).toMatchObject({ error: 'unknown-word' }); // English by default
  });

  // @spec SITE-001
  it('gives the family code errors for the six words, and place-count for a missing, bad or trailing count', () => {
    expect(readSite('abandon ability able about above')).toEqual({ error: 'word-count' });
    expect(readSite('')).toEqual({ error: 'word-count' });
    expect(readSite('abandon ability able about above xylophonez 3')).toEqual({ error: 'unknown-word', word: 'xylophonez' });
    expect(readSite('abandon ability able about above 2049 3')).toEqual({ error: 'number-range', number: '2049' });
    expect(readSite('0 ability able about above absent 3')).toEqual({ error: 'number-range', number: '0' });
    for (const bad of [SIX, `${SIX} 25`, `${SIX} -1`, `${SIX} 2.5`, `${SIX} twelve`, `${SIX} 3 4`]) {
      expect(readSite(bad), bad).toEqual({ error: 'place-count' });
    }
    expect(MAX_PLACES).toBe(24);
  });

  // @spec SITE-002
  it('makes six words from 9 random bytes as family words are made, with their numbers and the count', () => {
    const r = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const s = generateSite(r, 6);
    expect(s.words).toEqual(generateWords(r));
    expect(s.numbers).toEqual(s.words.map((w) => WORDS.indexOf(w) + 1));
    expect(s.places).toBe(6);
    expect(readSite(`${s.numbers.join(' ')} 6`)).toEqual(s); // the numbers on the board read back as the same code
    expect(generateSite(r, 0).places).toBe(0);
    expect(generateSite(r, 24).places).toBe(24);
    for (const bad of [-1, 25, 2.5, NaN]) expect(() => generateSite(r, bad)).toThrow(RangeError);
    expect(() => generateSite(new Uint8Array(8), 3)).toThrow(RangeError);
  });

  // @spec SITE-003
  it('derives the site key set with its own salt, so the same six words never give the same keys as a family', async () => {
    const site = await siteKeys(code(`${SIX} 4`));
    const family = (await deriveKeys(SIX, 'site')) as KeySet; // even under the same id
    expect(site.id).toBe('site');
    const sig = async (k: CryptoKey) => new Uint8Array(await crypto.subtle.sign('HMAC', k, new Uint8Array([1, 2, 3])));
    for (const part of ['tag', 'enc', 'mac'] as const) expect(await sig(site[part])).not.toEqual(await sig(family[part]));
    expect(await encode(site, need)).not.toEqual(await encode(family, need));
    for (const k of [site.tag, site.enc, site.mac]) expect(k.extractable).toBe(false);

    // PKT-003's derivation with salt STRATUM-v3-site, restated here from the design.
    const utf8 = (s: string) => new TextEncoder().encode(s);
    const base = await crypto.subtle.importKey('raw', utf8(SIX), 'HKDF', false, ['deriveKey']);
    const tag = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf8('STRATUM-v3-site'), info: utf8('tag') }, base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
    expect(await sig(site.tag)).toEqual(await sig(tag));

    // The place count is not part of the key, and numbers give the same keys as words.
    const other = await siteKeys(code('1 2 3 4 5 6 20'));
    expect(await encode(other, need)).toEqual(await encode(site, need));
  });

  // @spec SITE-004
  it('decodes a site NEED with the site key set, and a family decoder from the same words does not', async () => {
    const site = await siteKeys(code(`${SIX} 4`));
    const bytes = await encode(site, need);
    const staff = createDecoder([site], await publicKeys());
    expect(await staff(bytes, minute * 60000)).toMatchObject({ type: TYPES.NEED, keySet: 'site', public: false, payload: need.payload });

    const family = (await deriveKeys(SIX, 'fam')) as KeySet;
    const home = createDecoder([family], await publicKeys());
    expect(await home(bytes, minute * 60000)).toEqual({ reject: 'unknown-tag' });

    // A phone holding both sets opens each with its own.
    const both = createDecoder([family, site], await publicKeys());
    expect(await both(bytes, minute * 60000)).toMatchObject({ keySet: 'site' });
    expect(await both(await encode(family, need), minute * 60000)).toMatchObject({ keySet: 'fam' });
  });
});
