// Packet as text (PTEXT) API types. Design: docs/intent/ptext/ptext-design.md; specs PTEXT-001 to PTEXT-003.

/** The 32 symbols, value 0 to 31 in this order: Crockford's base32, the digits and capital letters without I, L, O
 *  and U (PTEXT-001). */
export const SYMBOLS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** What is wrong with typed text: a character that is not a symbol (named), not 41 symbols, or a check symbol that
 *  does not match (PTEXT-002, PTEXT-003). */
export type TextError = { error: 'symbol'; symbol: string } | { error: 'length' } | { error: 'check' };

/** 25 packet bytes as the code: eight groups of five symbols, then the check symbol, separated by spaces (PTEXT-001);
 *  throws a RangeError for any other length. */
export type PacketText = (bytes: Uint8Array) => string;
/** Typed text read back as the 25 bytes, or what is wrong with it; never throws (PTEXT-002, PTEXT-003). */
export type ReadPacketText = (typed: string) => Uint8Array | TextError;
