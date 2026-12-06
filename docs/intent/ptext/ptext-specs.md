# Packet text specs

Prefix `PTEXT`. Design: `ptext-design.md`. The problems served are in brackets.

- [ ] **PTEXT-001** [7, 8]: When writing 25 bytes as text, the packet text component shall read them most-significant bit first in 5-bit groups as 40 symbols, each value 0 to 31 written as the character at that position in `0123456789ABCDEFGHJKMNPQRSTVWXYZ`, and return them as eight groups of five, then the check symbol of PTEXT-003, each separated by one space; given any other number of bytes it shall throw a RangeError.
- [ ] **PTEXT-002** [7, 8]: When reading typed text, the packet text component shall remove every whitespace character and hyphen, read letters in either case with I and L as 1 and O as 0, and return `symbol` naming the first character that is not one of the 32 symbols, else `length` unless exactly 41 symbols remain, else (once PTEXT-003's check holds) the 25 bytes the first 40 symbols encode, without throwing.
- [ ] **PTEXT-003** [7, 8]: The check symbol shall be the value that makes the 41 symbol values sum to zero in GF(32) (polynomial x^5 + x^2 + 1, alpha = x), symbol i counted from 0 weighted by alpha^(i+1) and the check symbol by 1, so that one wrong symbol or a swap of two unequal neighbouring symbols is caught; when reading, symbols that do not sum to zero shall return `check`.
