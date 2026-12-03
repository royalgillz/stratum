// Family and public key sets for packet v3 (design: docs/intent/packet/packet-design.md § Keys).
import { WORDS } from './wordlist.ts';

export interface KeySet {
  id: string; // caller-chosen for families; 'public' for the public set
  tag: CryptoKey;
  enc: CryptoKey;
  mac: CryptoKey;
}

export type KeyError = { error: 'word-count' } | { error: 'unknown-word'; word: string };

const PUBLIC_PHRASE = 'stratum public channel';
const utf8 = (s: string) => new TextEncoder().encode(s);
const INDEX = new Map(WORDS.map((w, i) => [w, i]));

/** The two non-extractable base keys a phone keeps instead of the words: HKDF for v3, PBKDF2 for v4. */
export interface BaseKeys { hkdf: CryptoKey; pbkdf2: CryptoKey }

const importBase = (material: string, alg: 'HKDF' | 'PBKDF2') =>
  crypto.subtle.importKey('raw', utf8(material), alg, false, alg === 'HKDF' ? ['deriveKey'] : ['deriveKey', 'deriveBits']);

/** The v3 key set from an HKDF base key, stored or freshly imported. */
export async function familyKeys(base: CryptoKey, id: string): Promise<KeySet> {
  const key = (info: string) =>
    crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: utf8('STRATUM-v3'), info: utf8(info) },
      base,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign'],
    );
  const [tag, enc, mac] = await Promise.all([key('tag'), key('enc'), key('mac')]);
  return { id, tag, enc, mac };
}

// @spec PKT-003
export async function baseKeys(typed: string): Promise<BaseKeys | KeyError> {
  const words = typed.normalize('NFKD').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length !== 6) return { error: 'word-count' };
  const unknown = words.find((w) => !INDEX.has(w));
  if (unknown !== undefined) return { error: 'unknown-word', word: unknown };
  const [hkdf, pbkdf2] = await Promise.all([importBase(words.join(' '), 'HKDF'), importBase(words.join(' '), 'PBKDF2')]);
  return { hkdf, pbkdf2 };
}

// @spec PKT-003
export async function deriveKeys(typed: string, id: string): Promise<KeySet | KeyError> {
  const b = await baseKeys(typed);
  return 'error' in b ? b : familyKeys(b.hkdf, id);
}

export const publicKeys = async (): Promise<KeySet> => familyKeys(await importBase(PUBLIC_PHRASE, 'HKDF'), 'public');

// @spec PKT-004
export function generateWords(random: Uint8Array): string[] {
  if (random.length !== 9) throw new RangeError('generateWords needs 9 random bytes (66 bits used)');
  const bits = Array.from(random, (b) => b.toString(2).padStart(8, '0')).join('');
  return Array.from({ length: 6 }, (_, i) => WORDS[parseInt(bits.slice(i * 11, i * 11 + 11), 2)]);
}
