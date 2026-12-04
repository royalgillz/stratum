---
parent: high-level-design
prefix: SITE
---

# Site code

## Context and design philosophy

In a shelter a NEED sent to the family reaches only the family: it is sealed with the family's keys (packet design).
The staff who run the shelter keep a board on a laptop (`src/board/`) and need to read the NEEDs people choose to
send to them, with no server and no accounts. A site code gives every phone at a site a second key set beside its
family's: staff create the code on the board, each phone types it once in setup, and a resident chooses "send to my
family", "to shelter staff" or both. Staff read only what is sent to them; family messages stay sealed to the family.
It serves problems 7 (call for help without the network), 10 (medicine) and 12 (food), through the NEEDs it carries.

It is the packet codec's key derivation with its own label, plus the code's text form. It reads no clock and draws no
randomness: the board passes in the random bytes, as the phone does for family words.

## The code

A site code is six words from the packet's 2,048-word list, or their numbers (1 to 2,048, read by the family code
component, `docs/intent/familycode/`), then the **place count**, a whole number from 0 to 24: how many places the site
has set up (places 1 to 24, packet design). The words are generated on the board from 9 random bytes exactly as family
words are (PKT-004). The board shows the code both ways, the words with each word's number, so a code read aloud,
written on a wall or typed in another script reaches the same six English words. A phone that typed it holds the words
as its second key set and the place count with the site's place names, which staff type on the board and residents
copy in setup.

## Keys

The six English words are normalised and imported as an HKDF base exactly as PKT-003 does for a family, and Ktag,
Kenc and Kmac are derived from it with HKDF-SHA-256, info `tag`, `enc` and `mac`, and salt `STRATUM-v3-site` in place
of `STRATUM-v3`. The key set's id is `site`. Because the salt differs, the same six words give one key set as a family
and another as a site: a family that reused its words as a site code, or staff who reused a site code as family
words, expose nothing sent under the other. The place count is not part of the key: it tells the phone how many places
to offer, and staff can add a place without handing out a new code.

A site packet is a v3 packet like any other: the decoder holds the site key set beside the family's and the public
set, and the matched id says which one opened it.

## What it protects, and what it does not

- A site NEED is readable by anyone who holds the site code, and anyone who holds it can send a forged one. The code
  is handed to everyone at the site, so a site NEED is private only from people who were never told it. Both screens
  that use it, the board's and the phone's, say so in plain words.
- The board decodes site packets and public ones; it never holds family keys, so family messages stay with families.
- A phone with no site code behaves as it does without one: no second key set, no "to shelter staff" choice.
- "Both" sends two packets, one under each key set, so it costs twice the air time; the phone says so.

## Interface

- `readSite(typed, list?) → SiteCode | SiteError`: the six words or numbers as `readCode` (FCODE-001) takes them, then
  the place count.
- `generateSite(random: Uint8Array(9), places) → SiteCode`.
- `siteKeys(code) → Promise<KeySet>` with id `site`.
- Types in `src/core/site/types.ts`: `SiteCode { words, numbers, places }`, `SiteError`, `MAX_PLACES` = 24.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| How staff read NEEDs | A second key set from a site code, typed in setup | The board shows public reports only; a family types its words on the board | Public reports carry no request a staff member can answer privately; family words on the board would let staff read every family message |
| Separation from family keys | Its own HKDF salt, `STRATUM-v3-site` | The same derivation with a different word count; an extra word | A salt keeps the six-word format, the word list and the number form shared with family codes |
| Place count | Typed after the words, not in the key | In the key; not in the code | Staff can add places without a new code; the phone still learns how many places to expect |
| Forgeability | Said on both screens | Signed site NEEDs | A signature does not fit 25 bytes (packet design); anyone at the site holds the code anyway |

## Open Questions & Future Decisions

### Deferred
1. Joining by scanning the board's QR code of the site code waits for the QR encoder (planned).
2. Steward notices (public alerts staff can vouch for) use separate steward key sets handed out in person (RELAY-012,
   packet v4), not the site code.

## References

- `docs/intent/packet/packet-design.md` (PKT-003, PKT-004, places), `docs/intent/familycode/familycode-design.md`
- RFC 5869 (HKDF)
