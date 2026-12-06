---
parent: high-level-design
prefix: PTEXT
---

# Packet as text

## Context and design philosophy

A packet is 25 bytes made for sound. When sound fails (a noisy room, a phone with no working speaker, a wall between
two people) the same 25 bytes can still travel as text: read aloud, typed on another phone, written on paper, or shown
as a QR code. The packet text component writes any 25-byte packet as a short code and reads a typed code back into the
same 25 bytes. It serves problems 7 and 8: a family message that sound cannot carry can still reach the phone that
holds the family's keys.

It is pure and knows nothing of what the bytes mean. It builds only on the packet's fixed length (PKT-001), so it
carries a v3 or a v4 packet alike. Version, age, keys and MAC stay the decoder's checks (PKT-006): a code more than
24 hours old reads back as bytes and is then refused by the decoder as `stale`. Nothing is stored here.

## The code

The 200 bits of the 25 bytes, read most-significant bit first in groups of 5, give 40 symbols. Each symbol is one of
32 characters, value 0 to 31 in this order: `0123456789ABCDEFGHJKMNPQRSTVWXYZ` (Crockford's base32: the digits and the
capital letters without I, L, O and U). A 41st symbol, from the same 32, is the check. The code is written as eight
groups of five symbols, then the check symbol on its own, each separated by one space:

`7ZQ4M 0K2AB ... HT9VC R` (shape only: 41 symbols in nine groups).

Every symbol is a letter or a digit, so it is on a phone keyboard's letter or number page, never on a second page of
symbols; and all 32 are in the QR code's alphanumeric set.

## The check symbol

Symbol values are elements of GF(32), the field of 32 elements built with the polynomial x^5 + x^2 + 1: a value's five
bits, from the highest, are the coefficients of x^4 down to 1, addition is bitwise XOR and multiplication is
polynomial multiplication reduced by that polynomial. Let α be x (the value 2). The check symbol c is chosen so that

v_0·α^1 + v_1·α^2 + ... + v_39·α^40 + c·1 = 0,

where v_i is the value of symbol i, counted from 0. With addition as XOR, c is simply the weighted sum of the first 40.
The reader computes the same sum over all 41 symbols and accepts the code only when it is zero.

Why this catches the two typing errors people make most:

- **One wrong symbol.** Changing symbol i by a non-zero e changes the sum by w_i·e, where w_i is its weight. A field has
  no zero divisors, so w_i·e is zero only if w_i is. Every weight is a power of α (or 1), and no power of a non-zero
  element is zero, so the sum moves away from zero and the error is caught, whichever symbol it hits, the check
  included.
- **Two neighbours swapped.** Swapping unequal symbols a and b at positions i and i + 1 changes the sum by
  (w_i + w_(i+1))·(a + b). The second factor is non-zero because a and b differ; the first is zero only if the two
  weights are equal. Neighbouring data weights are α^(i+1) and α^(i+2), which differ because α is not 1; the last data
  symbol and the check have weights α^40 = α^9 and 1, which differ because α has order 31 (x^5 + x^2 + 1 is
  primitive) and 9 is not a multiple of 31. So every swap of two neighbours is caught, including across the space
  between groups, which reading ignores.

What it does not promise: two wrong symbols pass with odds of about 1 in 32; and since α^31 = 1 the weights repeat
every 31 positions (symbol 30's weight equals the check's), so a swap of two symbols that far apart can pass. Neither is
a slip of one key. Any code that still passes is checked again by the decoder's MAC, so a mistyped code never becomes a
wrong message: the check symbol is there so that a typing slip is named as one, rather than reported by the decoder as
a packet this phone cannot read.

## Reading a code

Reading removes every space, line break and hyphen; takes letters in either case; reads I and L as 1 and O as 0, as
Crockford's base32 does. Then, in this order:

1. a character that is still not one of the 32 symbols is the error `symbol`, naming that character (a U, a comma, or a
   letter from another alphabet that only looks Latin);
2. anything other than exactly 41 symbols is the error `length`;
3. a check that does not sum to zero is the error `check`.

Otherwise the first 40 symbols give back the 25 bytes. Reading never throws: typed text is untrusted input. Where a
symbol sits in the typed text does not matter, only its count: groups exist to help the eye.

## Interface

- `packetText(bytes) → string`: the code, eight groups of five, a space, the check symbol; a RangeError unless
  `bytes` holds exactly 25 bytes.
- `readPacketText(typed) → Uint8Array | TextError`, `TextError` being `length`, `symbol` (naming the character) or
  `check`.
- Types and the 32 symbols in `src/core/ptext/types.ts`.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Alphabet | Crockford's base32, 32 letters and digits | Hexadecimal; base64; the family word list | 40 symbols carry the 25 bytes exactly; hex needs 50; base64 mixes cases and symbols a listener mishears and a keyboard hides; 25 bytes as words would be about 19 words |
| Check symbol | One symbol over GF(32), weights α^(i+1) and 1 | Crockford's mod 37 check; Luhn mod 32; no check | Mod 37 needs five more check characters, `*~$=U`: `~` and `=` sit on a keyboard's second page of symbols and are outside the QR alphanumeric set. Luhn mod N misses some neighbour swaps. With no check, every typing slip reads as a packet this phone cannot open |
| Groups | Eight groups of five, then the check alone | No spaces; groups of four | Five symbols are easy to hold in mind and read aloud; 40 divides evenly; the lone check is easy to find |
| Look-alike letters | I and L read as 1, O as 0; U refused | Refuse them; fold U to V | Crockford's own rule: the letters a person confuses with digits read as those digits, so a misread still reads right |
| Where age is checked | In the decoder, after reading | In the code itself | The packet already carries its minute under the MAC; a second clock in the text would be unprotected |
| What it carries | Any 25 bytes, unread | Only a decodable packet | Packet text cannot read keys, so the decoder decides, as it does for sound |

## Open Questions & Future Decisions

### Deferred
1. Folding Cyrillic letters that look Latin (А, В, Е, К, М, Н, О, Р, С, Т, Х) typed on a Ukrainian keyboard: today each is
   named as a `symbol` error, so the user can switch keyboard.

## References

- `docs/intent/packet/packet-design.md` (PKT-001's 25-byte layout; PKT-006, the decoder's checks)
- D. Crockford, "Base 32": https://www.crockford.com/base32.html
- ISO/IEC 18004 (QR code), the alphanumeric mode's 45 characters
- R. Lidl and H. Niederreiter, *Finite Fields* (primitive polynomials over GF(2))
