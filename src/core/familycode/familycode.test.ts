import { describe, expect, it } from 'vitest';
import { encode } from '../packet/codec.ts';
import { deriveKeys, generateWords, type KeySet } from '../packet/keys.ts';
import { WORDS } from '../packet/wordlist.ts';
import { readCode } from './familycode.ts';
import type { FamilyCode } from './types.ts';
import { SPANISH } from './wordlist-es.ts';

const SIX = 'abandon ability able about above absent';
const NUMS = [1, 2, 3, 4, 5, 6];
const code = (typed: string, list?: 'en' | 'es') => readCode(typed, list) as FamilyCode;
const packet = { type: 0, minute: 29_000_000, nonce: 0x123456, hops: 3, payload: { member: 1, code: 2, level: 5, sector: 3, flags: 1, value: 500 } };
const sealed = async (c: FamilyCode) => encode((await deriveKeys(c.words.join(' '), 'family')) as KeySet, packet);

describe('family code', () => {
  // @spec FCODE-001
  it('reads six words, six numbers or both, with spacing and case as PKT-003 allows', () => {
    const want = { words: SIX.split(' '), numbers: NUMS };
    expect(readCode(SIX)).toEqual(want);
    expect(readCode('  Abandon\tABILITY able   about above ABSENT ')).toEqual(want);
    expect(readCode('1 2 3 4 5 6')).toEqual(want);
    expect(readCode('abandon 2 able 4 above 0006')).toEqual(want);
    expect(code('2048 zoo 1 1 1 1').words).toEqual(['zoo', 'zoo', 'abandon', 'abandon', 'abandon', 'abandon']);
  });

  // @spec FCODE-001
  it('reads numbers in any script\'s decimal digits, so a code shown in a language\'s own digits reads back', () => {
    const want = { words: SIX.split(' '), numbers: NUMS };
    expect(readCode('١ ٢ ٣ ٤ ٥ ٦')).toEqual(want); // Arabic-Indic
    expect(readCode('۱ ۲ ۳ ۴ ۵ ۶')).toEqual(want); // Extended Arabic-Indic (Persian, Urdu)
    expect(readCode('１ ２ ３ ４ ５ ６')).toEqual(want); // full width
    expect(code('٢٠٤٨ 1 1 1 1 1').numbers[0]).toBe(2048);
  });

  // @spec FCODE-001
  it('names the problem: not six tokens, a word not on the list, a number outside 1 to 2,048', () => {
    expect(readCode('abandon ability able about above')).toEqual({ error: 'word-count' });
    expect(readCode(`${SIX} zoo`)).toEqual({ error: 'word-count' });
    expect(readCode('   ')).toEqual({ error: 'word-count' });
    expect(readCode('abandon ability able about above xylophonez')).toEqual({ error: 'unknown-word', word: 'xylophonez' });
    expect(readCode('abandon ability able about above 2.5')).toEqual({ error: 'unknown-word', word: '2.5' });
    expect(readCode('0 2 3 4 5 6')).toEqual({ error: 'number-range', number: '0' });
    expect(readCode('1 2 3 4 5 2049')).toEqual({ error: 'number-range', number: '2049' });
    expect(readCode('1 2 3 4 5 ٢٠٤٩')).toEqual({ error: 'number-range', number: '٢٠٤٩' });
  });

  // @spec FCODE-001
  it('reads words against the one list named, English by default, with their accents removed', () => {
    expect(readCode('ábaco abdomen abeja abierto abogado abono')).toEqual({ error: 'unknown-word', word: 'ábaco'.normalize('NFKD') });
    expect(readCode(SIX, 'es')).toEqual({ error: 'unknown-word', word: 'abandon' });
    expect(code('ábaco abdomen abeja abierto abogado abono', 'es')).toEqual({ words: SIX.split(' '), numbers: NUMS });
    expect(code('ABACO Abdomen abeja abierto abogado abono', 'es').numbers).toEqual(NUMS); // no Spanish keyboard
    // "album" is on both lists once accents go, at different places: each list keeps its own.
    expect(code('album 1 1 1 1 1').numbers[0]).toBe(WORDS.indexOf('album') + 1);
    expect(code('album 1 1 1 1 1', 'es').numbers[0]).toBe(SPANISH.indexOf('álbum') + 1);
  });

  // @spec FCODE-002
  it('gives each word its number, its list position plus one, and those numbers read back as the same words', () => {
    for (const seed of [1, 77, 200]) {
      const words = generateWords(Uint8Array.from({ length: 9 }, (_, i) => (seed * (i + 3)) % 256));
      const c = code(words.join(' '));
      expect(c.numbers).toEqual(words.map((w) => WORDS.indexOf(w) + 1));
      expect(readCode(c.numbers.join(' '))).toEqual(c);
    }
    expect(code('zoo zoo zoo zoo zoo abandon').numbers).toEqual([2048, 2048, 2048, 2048, 2048, 1]);
  });

  // @spec FCODE-003
  it('gives the same English words, and so the same keys, from the words, their numbers or the Spanish words', async () => {
    const words = generateWords(Uint8Array.from([9, 8, 7, 6, 5, 4, 3, 2, 1]));
    const en = code(words.join(' '));
    const spanish = words.map((w) => SPANISH[WORDS.indexOf(w)]);
    const bare = spanish.map((w) => w.normalize('NFKD').replace(/\p{M}/gu, ''));
    for (const other of [code(en.numbers.join(' ')), code(spanish.join(' '), 'es'), code(bare.join(' '), 'es')]) {
      expect(other).toEqual(en);
      expect(await sealed(other)).toEqual(await sealed(en));
    }
  });

  // @spec FCODE-003
  it('holds the BIP-39 Spanish list as published: 2,048 words, still distinct without accents', async () => {
    expect(SPANISH).toHaveLength(2048);
    const file = new TextEncoder().encode(`${SPANISH.map((w) => w.normalize('NFKD')).join('\n')}\n`);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', file)), (b) => b.toString(16).padStart(2, '0')).join('');
    expect(hash).toBe('46846a5a0139d1e3cb77293e521c2865f7bcdb82c44e8d0a06a2cd0ecba48c0b');
    expect(new Set(SPANISH.map((w) => w.normalize('NFKD').replace(/\p{M}/gu, ''))).size).toBe(2048);
  });
});
