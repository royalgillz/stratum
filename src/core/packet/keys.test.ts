import { describe, expect, it } from 'vitest';
import { baseKeys, deriveKeys, familyKeys, generateWords, publicKeys, type KeySet } from './keys.ts';
import { createDecoder, encode } from './codec.ts';

const SIX = 'abandon ability able about above absent';
const input = { type: 0, minute: 29_000_000, nonce: 0x123456, hops: 3, payload: { member: 1, code: 2, level: 5, sector: 3, flags: 1, value: 500 } };

describe('keys', () => {
  // @spec PKT-003
  it('normalises typed words, so spacing and case do not change the keys', async () => {
    const a = (await deriveKeys(SIX, 'fam')) as KeySet;
    const b = (await deriveKeys('  Abandon\tABILITY able   about above ABSENT ', 'fam')) as KeySet;
    expect(await encode(b, input)).toEqual(await encode(a, input));
    const other = (await deriveKeys('abandon ability able about above zoo', 'fam')) as KeySet;
    expect(await encode(other, input)).not.toEqual(await encode(a, input));
  });

  // @spec PKT-003
  it('rejects a wrong word count and words not on the list', async () => {
    expect(await deriveKeys('abandon ability able about above', 'f')).toEqual({ error: 'word-count' });
    expect(await deriveKeys('abandon ability able about above xylophonez', 'f')).toEqual({ error: 'unknown-word', word: 'xylophonez' });
  });

  // @spec PKT-003
  it('imports the words as two base keys that no script can read back', async () => {
    const b = await baseKeys(SIX);
    if ('error' in b) throw new Error(b.error);
    expect([b.hkdf.algorithm.name, b.pbkdf2.algorithm.name]).toEqual(['HKDF', 'PBKDF2']);
    for (const k of [b.hkdf, b.pbkdf2]) {
      expect(k.extractable).toBe(false);
      await expect(crypto.subtle.exportKey('raw', k)).rejects.toThrow();
    }
    // the PBKDF2 base is usable (packet v4 starts from it)
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('STRATUM-v4'), iterations: 1000 }, b.pbkdf2, 256);
    expect(bits.byteLength).toBe(32);
    expect(await baseKeys('abandon ability able about above')).toEqual({ error: 'word-count' });
  });

  // @spec PKT-003
  it('gives the same keys from a stored base as from the words, so a phone decodes after a reload without them', async () => {
    const b = await baseKeys(SIX);
    if ('error' in b) throw new Error(b.error);
    const stored = structuredClone(b.hkdf); // what IndexedDB keeps and gives back
    const fromBase = await familyKeys(stored, 'fam');
    const fromWords = (await deriveKeys(SIX, 'fam')) as KeySet;
    expect(await encode(fromBase, input)).toEqual(await encode(fromWords, input));
    for (const k of [fromBase.tag, fromBase.enc, fromBase.mac]) expect(k.extractable).toBe(false);
    const decode = createDecoder([fromBase], await publicKeys());
    const d = await decode(await encode(fromWords, input), input.minute * 60000);
    expect(d).toMatchObject({ keySet: 'fam', type: 0, payload: input.payload });
  });

  // @spec PKT-004
  it('maps 66 random bits, most-significant first, to six words', () => {
    expect(generateWords(new Uint8Array(9))).toEqual(Array(6).fill('abandon'));
    expect(generateWords(new Uint8Array(9).fill(0xff))).toEqual(Array(6).fill('zoo'));
    const r = new Uint8Array(9);
    r[1] = 0x20; // first 11 bits = 00000000001 -> word 1
    expect(generateWords(r)[0]).toBe('ability');
    expect(() => generateWords(new Uint8Array(8))).toThrow(RangeError);
  });
});
