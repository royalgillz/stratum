// The packet inspector: a heard 25-byte v3 packet (docs/packet.md) split into its fields, each with what a listener
// without the family's words can make of it. Pure: the page decides whether the payload is public and draws the table.
// Outside src/core; reads core only.
import { TYPES } from '../core/packet/codec.ts';
import { say } from './district-text.ts';

export interface Field { from: number; to: number; name: string; hex: string; listener: 'readable' | 'sealed'; note: string }

const TYPE_NAMES = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
const hexOf = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

/**
 * Splits `b` byte by byte: version and type, minute, nonce, group tag, sealed payload, hops, tag. `open` is the payload in
 * words when the packet was sent public (anyone can read and check it), or null when only the family's words open it:
 * then the payload, the group tag and the MAC are sealed for a listener, and the rest is readable by anyone.
 */
export function split(b: Uint8Array, open: string | null): Field[] {
  if (b.length !== 25) throw new RangeError('a v3 packet is 25 bytes');
  const seal = open === null ? 'sealed' : 'readable';
  const f = (from: number, to: number, name: string, listener: Field['listener'], note: string): Field =>
    ({ from, to, name: say(name), hex: hexOf(b.subarray(from, to)), listener, note });
  return [
    f(0, 1, 'ins.version', 'readable', say('ins.versionNote', { v: b[0]! >> 4, type: TYPE_NAMES[b[0]! & 15] ?? b[0]! & 15 })),
    f(1, 3, 'ins.minute', 'readable', `${(b[1]! << 8) | b[2]!}: ${say('ins.minuteNote')}`),
    f(3, 6, 'ins.nonce', 'readable', say('ins.nonceNote')),
    f(6, 10, 'ins.tag', seal, say(open === null ? 'ins.tagNote' : 'ins.tagPublic')),
    f(10, 16, open === null ? 'ins.payload' : 'ins.payloadPublic', seal, open ?? say('ins.payloadSealed')),
    f(16, 17, 'ins.hops', 'readable', say('ins.hopsNote', { n: b[16]! })),
    f(17, 25, 'ins.mac', seal, say(open === null ? 'ins.macNote' : 'ins.macPublic')),
  ];
}
