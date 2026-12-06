import { describe, expect, it } from 'vitest';
import { rng } from '../rng.ts';
import { packetText, readPacketText } from './ptext.ts';
import { SYMBOLS } from './types.ts';

const ZEROS = '00000 00000 00000 00000 00000 00000 00000 00000';
/** 25 bytes, all zero but the ones given. */
const bytes = (set: Record<number, number> = {}) => {
  const b = new Uint8Array(25);
  for (const [i, v] of Object.entries(set)) b[Number(i)] = v;
  return b;
};
const random = (r = rng(6, 'ptext')) => Uint8Array.from({ length: 25 }, () => Math.floor(r() * 256));
/** A code's 41 symbols, spaces removed. */
const symbols = (code: string) => code.replaceAll(' ', '');

describe('packet text', () => {
  // @spec PTEXT-001, PTEXT-003
  it('writes 25 bytes most-significant bit first as eight groups of five symbols, then the check symbol', () => {
    // Worked by hand: symbol i weighs alpha^(i+1) in GF(32), x^5 + x^2 + 1, alpha = 2.
    expect(packetText(bytes())).toBe(`${ZEROS} 0`);
    expect(packetText(bytes({ 0: 0b00001000 }))).toBe(`10000 ${ZEROS.slice(6)} 2`); // symbol 0 is 1: check alpha = 2
    expect(packetText(bytes({ 24: 1 }))).toBe(`${ZEROS.slice(0, -5)}00001 T`); // symbol 39 is 1: alpha^40 = alpha^9 = 26, T
    // 0xFF: symbols 31 (Z) and 0b11100 = 28 (W); alpha x 31 = 27 and alpha^2 x 28 = 31, so the check is 27 xor 31 = 4.
    expect(packetText(bytes({ 0: 0xff }))).toBe(`ZW000 ${ZEROS.slice(6)} 4`);
    const r = rng(7, 'ptext');
    for (let n = 0; n < 50; n++) expect(packetText(random(r))).toMatch(/^([0-9A-HJKMNP-TV-Z]{5} ){8}[0-9A-HJKMNP-TV-Z]$/);
    expect(SYMBOLS).toHaveLength(32);
  });

  // @spec PTEXT-001
  it('throws a RangeError for any other number of bytes', () => {
    for (const n of [0, 24, 26]) expect(() => packetText(new Uint8Array(n)), String(n)).toThrow(RangeError);
  });

  // @spec PTEXT-002
  it('reads a code back into the same 25 bytes, in either case, with spaces, line breaks and hyphens anywhere', () => {
    const r = rng(8, 'ptext');
    for (let n = 0; n < 200; n++) {
      const b = random(r), code = packetText(b);
      expect(readPacketText(code)).toEqual(b);
      expect(readPacketText(code.toLowerCase())).toEqual(b);
      expect(readPacketText(symbols(code))).toEqual(b);
      expect(readPacketText(code.replaceAll(' ', '-'))).toEqual(b);
      expect(readPacketText(` ${symbols(code).replace(/.{3}/g, '$&\n\t')} `)).toEqual(b);
    }
  });

  // @spec PTEXT-002
  it('reads I and L as 1 and O as 0, as Crockford base32 does', () => {
    expect(readPacketText(`${ZEROS.replaceAll('0', 'O')} o`)).toEqual(bytes());
    expect(readPacketText(`I0000 ${ZEROS.slice(6)} 2`)).toEqual(bytes({ 0: 8 }));
    expect(readPacketText(`l0000 ${ZEROS.slice(6)} 2`)).toEqual(bytes({ 0: 8 }));
    expect(readPacketText(`L0000 ${ZEROS.slice(6)} 2`)).toEqual(bytes({ 0: 8 }));
  });

  // @spec PTEXT-002
  it('names the first character that is not a symbol, before the length, and the length before the check', () => {
    const code = packetText(random());
    expect(readPacketText(`${code}U`)).toEqual({ error: 'symbol', symbol: 'U' });
    expect(readPacketText('7u')).toEqual({ error: 'symbol', symbol: 'u' }); // named as typed, and before the length
    expect(readPacketText(`${code.slice(0, 10)},${code.slice(10)}`)).toEqual({ error: 'symbol', symbol: ',' });
    expect(readPacketText(`${code.slice(0, 5)}А${code.slice(6)}`)).toEqual({ error: 'symbol', symbol: 'А' }); // Cyrillic A
    expect(readPacketText('A,U')).toEqual({ error: 'symbol', symbol: ',' });
    expect(readPacketText('😀')).toEqual({ error: 'symbol', symbol: '😀' });
    for (const short of ['', ' - ', symbols(code).slice(0, 40), `${symbols(code)}0`]) expect(readPacketText(short), short).toEqual({ error: 'length' });
    // 40 symbols whose check would fail too: the length is named.
    expect(readPacketText(symbols(code).slice(1))).toEqual({ error: 'length' });
    const s = symbols(code), wrong = SYMBOLS[(SYMBOLS.indexOf(s[40]) + 1) % 32];
    expect(readPacketText(s.slice(0, 40) + wrong)).toEqual({ error: 'check' });
  });

  // @spec PTEXT-002
  it('never throws on typed text', () => {
    const r = rng(9, 'ptext'), pool = `${SYMBOLS}ILOUilou -,.\n\tА 😀\u0000`;
    for (let n = 0; n < 500; n++) {
      const typed = Array.from({ length: Math.floor(r() * 60) }, () => pool[Math.floor(r() * pool.length)]).join('');
      expect(() => readPacketText(typed), JSON.stringify(typed)).not.toThrow();
    }
    expect(() => readPacketText('0'.repeat(100_000))).not.toThrow();
  });

  // @spec PTEXT-003
  it('catches any one wrong symbol, the check symbol included', () => {
    const r = rng(10, 'ptext');
    for (let n = 0; n < 3; n++) {
      const s = symbols(packetText(random(r)));
      for (let i = 0; i < 41; i++) {
        for (const c of SYMBOLS) {
          if (c === s[i]) continue;
          expect(readPacketText(s.slice(0, i) + c + s.slice(i + 1)), `${i} ${c}`).toEqual({ error: 'check' });
        }
      }
    }
  });

  // @spec PTEXT-003
  it('catches any swap of two unequal neighbours, across a group\'s space and with the check symbol', () => {
    const r = rng(11, 'ptext'), swapped = new Set<number>();
    for (let n = 0; n < 20; n++) {
      const s = symbols(packetText(random(r)));
      for (let i = 0; i < 40; i++) {
        if (s[i] === s[i + 1]) continue;
        swapped.add(i);
        const t = s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
        expect(readPacketText(t), String(i)).toEqual({ error: 'check' });
      }
    }
    expect(swapped.size).toBe(40); // every neighbouring pair, 39 and the check (40) included
  });
});
