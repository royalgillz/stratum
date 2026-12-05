---
parent: high-level-design
prefix: FCODE
---

# Family code

## Context and design philosophy

A family's six words come from the 2,048-word English list, and the keys derive from those English words (PKT-003).
Someone who does not read English, or whose phone shows another script, still has to copy the code from one phone to
another, from paper, or read aloud across a room. The family code component reads a code typed in any of three
forms and turns each into the same six English words, so every form gives the same keys: the English words, their
numbers (1 to 2,048, a word's position in the list plus one), or the words at the same positions in another supported
list (Spanish, from the same standard's word lists). The site code (`docs/intent/site/`) is read by the same rule. It
serves problems 7 and 8: a family that can copy its code can message itself.

It is pure: text in, words out. Nothing is stored and no key is made here; the packet codec derives the keys from the
English words, so under packet v4 (`docs/intent/codec4/`) the words the base key is imported from are the same English
words, and a family keeps one key set whatever form its members typed.

## Reading a code

The typed text is normalised as PKT-003 does (trim, whitespace collapsed, lower-case, Unicode NFKD) and split into
tokens. Each token gives a position in the list:

- a whole number n from 1 to 2,048 gives position n − 1, in any script's decimal digits, so a code a screen shows in
  its language's own digits (Arabic-Indic digits, say) reads back; any other number is an error that names it;
- a word gives its position in the word list the caller names, English unless told otherwise, compared with its
  accents removed: the Spanish list stays distinct without them (the standard's own rule), so a keyboard with no ñ or
  á still types every word. Words are read against that one list only: without accents the English and Spanish lists
  share twelve words at different positions (álbum and album, menú and menu), so trying both would turn some codes
  silently into other keys.

Numbers and words may be mixed. Exactly six tokens are needed. The result is the six English words at those positions
and their six numbers, for the screen to show side by side.

A Ukrainian list is not offered until a security review of its words (look-alike and offensive words, words that
change under the phone keyboard's autocorrection); until then a Ukrainian speaker types the numbers.

## Interface

- `readCode(typed, list?: 'en' | 'es') → FamilyCode | CodeError`; `FamilyCode { words, numbers }`.
- `CodeError` is the packet's `word-count` and `unknown-word` errors, plus `number-range` naming the number.
- Types in `src/core/familycode/types.ts`.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| What the keys derive from | Always the English words | Each language's own words | One family, one key set: members who type different forms still read each other, under v3 and v4 alike |
| Numbering | Position plus one, 1 to 2,048 | 0 to 2,047; four-digit groups | People count from 1; the board and the phone show the same number beside the same word |
| Which list a word is read against | The one list the caller names | Every list in turn | Lists share words at different positions; a silent wrong key is worse than a "not a word" error |
| Accents and digits | Accents removed from words; decimal digits of any script read as numbers | Exact match only; ASCII digits only | A phone with no Spanish keyboard types every Spanish word, and a number written in a screen's own digits reads back as the same position |
| Ukrainian | Numbers only until the list is reviewed | A machine-made list now | A word list is key material: an unreviewed one can hold look-alikes that turn into errors or wrong keys |

## Open Questions & Future Decisions

### Deferred
1. Which list the join screen passes when the screen's language and the family's own language differ.
2. A Ukrainian list after its security review.

## References

- `docs/intent/packet/packet-design.md` (PKT-003, PKT-004); `src/core/packet/wordlist.ts` (the English list)
- BIP-39 word lists: https://github.com/bitcoin/bips/blob/master/bip-0039/bip-0039-wordlists.md
