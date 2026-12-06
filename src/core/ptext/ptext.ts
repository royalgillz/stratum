// Packet as text (design: docs/intent/ptext/ptext-design.md): 25 bytes as 40 Crockford base32 symbols and a GF(32)
// check symbol. Pure; reading never throws on typed text.
import { SYMBOLS, type PacketText, type ReadPacketText } from './types.ts';

/** a times b in GF(32), polynomial x^5 + x^2 + 1 (0b100101). */
function mul(a: number, b: number) {
  let r = 0;
  for (; b; b >>= 1, a = a & 16 ? (a << 1) ^ 0b100101 : a << 1) if (b & 1) r ^= a;
  return r;
}
/** The check symbol: the 40 values weighted by alpha^1 to alpha^40 (alpha = x = 2), summed (xor). */
function check(v: readonly number[]) {
  let s = 0, w = 1;
  for (const x of v) s ^= mul((w = mul(w, 2)), x);
  return s;
}

// @spec PTEXT-001, PTEXT-003
export const packetText: PacketText = (bytes) => {
  if (bytes.length !== 25) throw new RangeError(`packet text needs 25 bytes, not ${bytes.length}`);
  const v = Array.from({ length: 40 }, (_, i) => {
    const bit = i * 5, two = (bytes[bit >> 3] << 8) | (bytes[(bit >> 3) + 1] ?? 0);
    return (two >> (11 - (bit & 7))) & 31;
  });
  const s = [...v, check(v)].map((x) => SYMBOLS[x]).join('');
  return `${s.slice(0, 40).replace(/.{5}/g, '$& ')}${s[40]}`;
};

// @spec PTEXT-002, PTEXT-003
export const readPacketText: ReadPacketText = (typed) => {
  const v: number[] = [];
  for (const c of typed.replace(/[\s-]/g, '')) {
    // Only ASCII letters fold: a look-alike from another script is named, so the user can switch keyboard.
    const u = c >= 'a' && c <= 'z' ? c.toUpperCase() : c;
    const x = SYMBOLS.indexOf(u === 'I' || u === 'L' ? '1' : u === 'O' ? '0' : u);
    if (x < 0) return { error: 'symbol', symbol: c };
    v.push(x);
  }
  if (v.length !== 41) return { error: 'length' };
  if (check(v.slice(0, 40)) !== v[40]) return { error: 'check' };
  const out = new Uint8Array(25);
  for (let i = 0; i < 200; i++) if ((v[Math.floor(i / 5)] >> (4 - (i % 5))) & 1) out[i >> 3] |= 128 >> (i & 7);
  return out;
};
