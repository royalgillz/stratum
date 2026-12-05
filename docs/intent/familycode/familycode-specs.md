# Family code specs

Prefix `FCODE`. Design: `familycode-design.md`. The problems served are in brackets.

- [x] **FCODE-001** [7, 8]: When reading a typed code, the family code component shall normalise it as PKT-003 does, read each token as a list position (a whole number n from 1 to 2,048, in any script's decimal digits, as position n - 1, a word with its accents removed as its position in the one word list the caller names, English by default), and return the six English words at those positions, or `word-count` unless there are exactly six tokens, `unknown-word` naming a word not on that list, or `number-range` naming a number outside 1 to 2,048.
- [x] **FCODE-002** [7, 8]: The family code component shall return with the words their numbers, each English word's list position plus one, so reading those six numbers gives the same six words.
- [x] **FCODE-003** [7, 8]: A code read from the English words, from their numbers, or from the words at the same positions in the Spanish list shall give the same six English words, and so the same key set under PKT-003.
