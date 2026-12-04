import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createDecoder, digestPayload, encode, payloadDigest, TYPES, type Decoded, type EncodeInput } from './codec.ts';
import { deriveKeys, publicKeys, type KeySet } from './keys.ts';

const MIN = 29_000_000; // a Unix minute in 2025
const now = (m: number) => m * 60_000 + 30_000; // mid-minute, in ms
const utf8 = (s: string) => new TextEncoder().encode(s);

const fam = async (words: string, id: string) => (await deriveKeys(words, id)) as KeySet;
const A = await fam('abandon ability able about above absent', 'A');
const B = await fam('zoo zone zero youth young you', 'B');
const PUB = await publicKeys();

const pkt = (over: Partial<EncodeInput> = {}): EncodeInput => ({
  type: TYPES.OK, minute: MIN, nonce: 0xabcdef, hops: 3,
  payload: { member: 7, code: 2, level: 5, sector: 3, flags: 1, value: 1234 },
  ...over,
});
const decoder = () => createDecoder([A, B], PUB);
const ok = (r: unknown) => r as Decoded;

// Independent re-derivation of one HMAC key, straight from the spec text.
async function rawBits(material: string, info: string): Promise<Uint8Array<ArrayBuffer>> {
  const base = await crypto.subtle.importKey('raw', utf8(material), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: utf8('STRATUM-v3'), info: utf8(info) }, base, 256));
}
const rawKey = async (material: string, info: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', await rawBits(material, info), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
const hmac = async (k: CryptoKey, ...parts: Uint8Array[]) => {
  const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { data.set(p, o); o += p.length; }
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
};
const be32 = (m: number) => new Uint8Array([m >>> 24, (m >>> 16) & 255, (m >>> 8) & 255, m & 255]);

describe('packet codec', () => {
  // @spec PKT-001
  it('encodes 25 bytes with version, type, minute, nonce and hops in place', async () => {
    const b = await encode(A, pkt({ type: TYPES.NEED }));
    expect(b).toHaveLength(25);
    expect(b[0]).toBe(0x31);
    expect((b[1] << 8) | b[2]).toBe(MIN & 0xffff);
    expect([b[3], b[4], b[5]]).toEqual([0xab, 0xcd, 0xef]);
    expect(b[16]).toBe(3);
  });

  // @spec PKT-002
  it('computes tag, keystream and MAC over the full 32-bit minute with HKDF keys as specified', async () => {
    const words = 'abandon ability able about above absent';
    const b = await encode(A, pkt());
    const M = be32(MIN);
    expect(b.slice(6, 10)).toEqual((await hmac(await rawKey(words, 'tag'), M)).slice(0, 4));
    expect(b.slice(17, 25)).toEqual((await hmac(await rawKey(words, 'mac'), M, b.slice(0, 16))).slice(0, 8));
    const ks = (await hmac(await rawKey(words, 'enc'), b.slice(0, 1), M, b.slice(3, 6))).slice(0, 6);
    const plain = b.slice(10, 16).map((v, i) => v ^ ks[i]);
    expect(Array.from(plain)).toEqual([7, 2, 0x53, 1, 0x04, 0xd2]);
  });

  // @spec PKT-005
  it('is deterministic for the same inputs and rejects out-of-range fields', async () => {
    expect(await encode(A, pkt())).toEqual(await encode(A, pkt()));
    await expect(encode(A, pkt({ nonce: 1 << 24 }))).rejects.toThrow(RangeError);
    await expect(encode(A, pkt({ type: 16 }))).rejects.toThrow(RangeError);
    await expect(encode(A, pkt({ payload: { ...pkt().payload, level: 16 } }))).rejects.toThrow(RangeError);
    await expect(encode(A, pkt({ payload: { ...pkt().payload, value: 65536 } }))).rejects.toThrow(RangeError);
  });

  // @spec PKT-006
  it('checks length, then version, then age, then tag, then MAC, without throwing', async () => {
    const d = decoder();
    const b = await encode(A, pkt());
    expect(await d(b.slice(0, 24), now(MIN))).toEqual({ reject: 'length' });
    const v = b.slice(); v[0] = 0x21;
    expect(await d(v, now(MIN))).toEqual({ reject: 'version' });
    const late = b.slice(); late[17] ^= 1; // bad MAC and in the future: age is checked first
    expect(await d(late, now(MIN - 5))).toEqual({ reject: 'future' });
    expect(await d(new Uint8Array(25).fill(0x30), now(MIN))).toMatchObject({ reject: expect.any(String) });
  });

  // @spec PKT-007
  it('resolves the 16-bit minute near the receiver clock and rejects future, stale and wrapped packets', async () => {
    const d = decoder();
    expect(ok(await d(await encode(A, pkt({ minute: MIN + 2 })), now(MIN))).minute).toBe(MIN + 2);
    expect(await d(await encode(A, pkt({ minute: MIN + 3 })), now(MIN))).toEqual({ reject: 'future' });
    expect(ok(await d(await encode(A, pkt({ minute: MIN - 1440 })), now(MIN))).minute).toBe(MIN - 1440);
    expect(await d(await encode(A, pkt({ minute: MIN - 1441 })), now(MIN))).toEqual({ reject: 'stale' });
    // Replayed one full counter wrap later: resolves to the new minute, and the tag no longer matches.
    expect(await d(await encode(A, pkt()), now(MIN + 65536))).toEqual({ reject: 'unknown-tag' });
  });

  // @spec PKT-008
  it('finds the right family, ignores the hops byte and rejects any other change', async () => {
    const d = decoder();
    const b = await encode(B, pkt({ nonce: 1 }));
    expect(ok(await d(b, now(MIN))).keySet).toBe('B');
    const relayed = b.slice(); relayed[16] = 1;
    expect(ok(await d(relayed, now(MIN))).keySet).toBe('B');
    const tampered = (await encode(B, pkt({ nonce: 2 }))).slice(); tampered[12] ^= 0x40;
    expect(await d(tampered, now(MIN))).toEqual({ reject: 'mac' });
    const stranger = await fam('wolf woman wonder wood wool word', 'C');
    expect(await d(await encode(stranger, pkt()), now(MIN))).toEqual({ reject: 'unknown-tag' });
  });

  // @spec PKT-009
  it('rejects types the key set may not carry, and undefined types', async () => {
    const d = decoder();
    expect(await d(await encode(PUB, pkt({ type: TYPES.OK, nonce: 10 })), now(MIN))).toEqual({ reject: 'type' });
    expect(await d(await encode(A, pkt({ type: TYPES.GRID_ALERT, nonce: 11 })), now(MIN))).toEqual({ reject: 'type' });
    expect(await d(await encode(A, pkt({ type: 9, nonce: 12 })), now(MIN))).toEqual({ reject: 'type' });
    expect(ok(await d(await encode(PUB, pkt({ type: TYPES.NEED, nonce: 13 })), now(MIN))).type).toBe(TYPES.NEED);
    expect(ok(await d(await encode(A, pkt({ type: TYPES.REPORT, nonce: 14 })), now(MIN))).type).toBe(TYPES.REPORT);
  });

  // @spec PKT-010
  it('marks repeats as duplicates with a count, keyed by key set, and forgets the oldest past 4,096', async () => {
    const d = decoder();
    const b = await encode(A, pkt());
    expect(ok(await d(b, now(MIN)))).toMatchObject({ duplicate: false, timesHeard: 1 });
    const relayed = b.slice(); relayed[16] = 0;
    expect(ok(await d(relayed, now(MIN)))).toMatchObject({ duplicate: true, timesHeard: 2 });
    expect(ok(await d(b, now(MIN)))).toMatchObject({ duplicate: true, timesHeard: 3 });
    // Same minute and nonce from another family is a different message.
    expect(ok(await d(await encode(B, pkt()), now(MIN)))).toMatchObject({ duplicate: false });

    const d2 = decoder();
    const first = await encode(A, pkt({ nonce: 0 }));
    const bad = first.slice(); bad[20] ^= 1;
    expect(await d2(bad, now(MIN))).toEqual({ reject: 'mac' });
    expect(ok(await d2(first, now(MIN))).duplicate).toBe(false); // the rejected copy did not enter the seen-set
    for (let n = 1; n <= 4096; n++) await d2(await encode(A, pkt({ nonce: n })), now(MIN));
    expect(ok(await d2(first, now(MIN))).duplicate).toBe(false); // evicted, oldest first
  }, 180_000); // 4,096 encode + decode rounds of Web Crypto HMAC; slow when the machine is busy

  // @spec PKT-011
  it('marks packets under the public key set as public', async () => {
    const r = ok(await decoder()(await encode(PUB, pkt({ type: TYPES.HOLD_WATER })), now(MIN)));
    expect(r.public).toBe(true);
    expect(r.keySet).toBe('public');
    expect(ok(await decoder()(await encode(A, pkt()), now(MIN))).public).toBe(false);
  });

  // @spec PKT-012
  it('returns the type, payload fields, clamped hops and the packet minute', async () => {
    const r = ok(await decoder()(await encode(A, pkt({ type: TYPES.REPORT, hops: 200 })), now(MIN + 1)));
    expect(r).toMatchObject({
      type: TYPES.REPORT, hops: 4, minute: MIN, keySet: 'A', public: false,
      payload: { member: 7, code: 2, level: 5, sector: 3, flags: 1, value: 1234 },
    });
  });

  // @spec PKT-012
  it('returns place 0 (no place given) and the place numbers 1 to 24 as the level and sector sent', async () => {
    const place = async (level: number, sector: number, nonce: number) =>
      ok(await decoder()(await encode(A, pkt({ nonce, payload: { member: 7, code: 2, level, sector, flags: 0, value: 0 } })), now(MIN))).payload;
    expect(await place(0, 0, 50)).toMatchObject({ level: 0, sector: 0 }); // place 0
    for (const p of [1, 2, 4, 5, 24]) { // place (level - 1) x 4 + sector + 1
      const level = Math.ceil(p / 4), sector = (p - 1) % 4;
      expect((level - 1) * 4 + sector + 1).toBe(p);
      expect(await place(level, sector, 50 + p)).toMatchObject({ level, sector });
    }
    expect(await place(9, 7, 90)).toMatchObject({ level: 9, sector: 7 }); // not a place: carried as sent, the caller shows none
  });
});

describe('LEDGER_HEAD payload', () => {
  // @spec PKT-001
  it('holds the first 6 digest bytes in payload order and reads them back as 12 lowercase hex characters', async () => {
    const p = digestPayload('A1b2C3d4E5f6' + '0'.repeat(20));
    expect(p).toEqual({ member: 0xa1, code: 0xb2, level: 0xc, sector: 0x3, flags: 0xd4, value: 0xe5f6 });
    expect(payloadDigest(p)).toBe('a1b2c3d4e5f6');
    const r = ok(await createDecoder([], PUB)(await encode(PUB, pkt({ type: TYPES.LEDGER_HEAD, payload: p })), now(MIN)));
    expect([r.type, r.public, payloadDigest(r.payload)]).toEqual([TYPES.LEDGER_HEAD, true, 'a1b2c3d4e5f6']); // survives the wire
    expect(payloadDigest(digestPayload('00ff00ff00ff'))).toBe('00ff00ff00ff');
    for (const bad of ['', 'a1b2c3d4e5', 'a1b2c3d4e5fg', ' a1b2c3d4e5f6']) expect(() => digestPayload(bad)).toThrow(RangeError);
  });
});

// The worked example in docs/packet.md, read from the doc, so the page a reader checks against and the codec cannot drift.
describe('worked vector in docs/packet.md', () => {
  const block = readFileSync('docs/packet.md', 'utf8').match(/```vector v3\r?\n([\s\S]*?)```/)![1]; // vitest runs from the repo root
  const v = Object.fromEntries(block.trim().split(/\r?\n/).map((l) => { const [k, ...rest] = l.trim().split(/\s+/); return [k, rest.join(' ')]; }));
  const hex = (k: string) => Uint8Array.from(v[k].split(' '), (h) => parseInt(h, 16));
  const n = (k: string) => Number(v[k]);

  // @spec PKT-001, PKT-002, PKT-003, PKT-012
  it('encodes its inputs to its packet, every line it shows matches, and the packet decodes back', async () => {
    const payload = { member: n('member'), code: n('code'), level: n('level'), sector: n('sector'), flags: n('flags'), value: n('value') };
    const nonce = hex('nonce'), b = hex('packet'), M = be32(n('minute'));
    const keys = await fam(v.words, 'doc');
    expect(await encode(keys, { type: n('type'), minute: n('minute'), nonce: (nonce[0] << 16) | (nonce[1] << 8) | nonce[2], hops: n('hops'), payload })).toEqual(b);
    for (const k of ['tag', 'enc', 'mac']) expect(await rawBits(v.words, k)).toEqual(hex(`K${k}`));
    expect(M).toEqual(hex('M'));
    expect(hex('tag')).toEqual(b.slice(6, 10));
    expect(hex('tag')).toEqual((await hmac(await rawKey(v.words, 'tag'), M)).slice(0, 4));
    expect(hex('keystream')).toEqual((await hmac(await rawKey(v.words, 'enc'), b.slice(0, 1), M, nonce)).slice(0, 6));
    expect(hex('plain')).toEqual(Uint8Array.from([payload.member, payload.code, (payload.level << 4) | payload.sector, payload.flags, payload.value >> 8, payload.value & 255]));
    expect(hex('plain').map((x, i) => x ^ hex('keystream')[i])).toEqual(b.slice(10, 16));
    expect(hex('mac')).toEqual(b.slice(17, 25));
    expect(hex('mac')).toEqual((await hmac(await rawKey(v.words, 'mac'), M, b.slice(0, 16))).slice(0, 8));
    expect(await createDecoder([keys], PUB)(b, now(n('minute')))).toMatchObject({ type: n('type'), hops: n('hops'), minute: n('minute'), keySet: 'doc', payload });
  });
});
