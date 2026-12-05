import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDecoder, encode, TYPES } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { WORDS } from '../core/packet/wordlist.ts';
import { app } from './app.ts';
import { siteInfo } from './places.ts';
import { joinSite, leaveSite, readSiteCode } from './site.ts';

class FakeStorage {
  getItem(k: string) { return Object.hasOwn(this, k) ? (this as unknown as Record<string, string>)[k] : null; }
  setItem(k: string, v: string) { (this as unknown as Record<string, string>)[k] = String(v); }
  removeItem(k: string) { delete (this as unknown as Record<string, string>)[k]; }
}
beforeEach(() => vi.stubGlobal('localStorage', new FakeStorage()));
afterEach(() => vi.unstubAllGlobals());

const SIX = WORDS.slice(100, 106);
const need = { type: TYPES.NEED, minute: 29_000_000, nonce: 77, hops: 3, payload: { member: 9, code: 0x20, level: 0, sector: 0, flags: 0, value: 0 } };

describe('the site code on a phone', () => {
  it('reads the six words or their numbers, then the place count, as one code; says what is wrong otherwise', () => {
    const words = readSiteCode(`${SIX.join(' ')} 12`), numbers = readSiteCode(`${SIX.map((_, i) => 101 + i).join(' ')} 12`);
    expect(words).toEqual({ words: SIX, numbers: [101, 102, 103, 104, 105, 106], places: 12 });
    expect(numbers).toEqual(words);
    expect(readSiteCode(SIX.join(' '))).toHaveProperty('error'); // no place count
    expect(readSiteCode(`${SIX.join(' ')} 25`)).toHaveProperty('error');
    expect(readSiteCode(`${SIX.slice(0, 5).join(' ')} 0 12`)).toHaveProperty('error'); // 0 is no word's number
  });

  it('holds a key set that reads site messages and never a family\'s from the same words; leaving drops it and its places', async () => {
    const code = readSiteCode(`${SIX.join(' ')} 3`);
    if ('error' in code) throw new Error(code.error);
    await joinSite(code, ['Front desk', ' Clinic '], 'Duty manager');
    expect(app.site?.id).toBe('site');
    expect(siteInfo()).toEqual({ places: 3, names: ['Front desk', 'Clinic', ''], harm: 'Duty manager' });
    const bytes = await encode(app.site!, need);
    const asSite = await createDecoder([app.site!], await publicKeys())(bytes, need.minute * 60_000);
    const asFamily = await createDecoder([(await deriveKeys(SIX.join(' '), 'family')) as KeySet], await publicKeys())(bytes, need.minute * 60_000);
    expect(asSite).toMatchObject({ type: TYPES.NEED, keySet: 'site', public: false });
    expect(asFamily).toHaveProperty('reject');
    leaveSite();
    expect([app.site, siteInfo()]).toEqual([null, null]);
  });
});
