---
parent: high-level-design
prefix: CODEC4
---

# Packet v4

## Context and design philosophy

Packet v4 is the next format of the Mesh engine: still 25 bytes by sound, with standard cryptography, the type sealed
with the payload, keys that roll forward each day, and a slower guess for anyone attacking a recording. It serves the
same problems as v3 (7 and 8, and every report it carries). It is designed and not built: version 3
(`docs/intent/packet/`) stays the format every phone sends until the switch rule below is met, and its specs do not
change for v4. Type numbers come from the one registry in `packet-design.md`.

As in v3, the codec is pure: the nonce, the time and the keys come from the caller, and every primitive is in Web
Crypto, so the same code runs in browsers, workers and Node with no dependency.

## Layout (25 bytes)

| Bytes | Field | Notes |
| --- | --- | --- |
| 0 | version | `0x40`: version 4 in the high 4 bits, low 4 bits zero (anything else is rejected as `version`) |
| 1 to 2 | minute counter | Unix minute mod 65,536, big-endian, as in v3 |
| 3 to 5 | nonce | 24 bits from the caller, never repeated within a minute |
| 6 to 8 | group tag | first 3 bytes of HMAC-SHA-256(Ktag_d, M) |
| 9 to 15 | sealed type and payload | AES-256-CTR under Kenc_d over 7 bytes: the type byte (high 4 bits zero), then the 6-byte payload of v3; counter block M, nonce, then 9 zero bytes |
| 16 | hops left | outside the MAC as in v3; the origin sets 3 or 4 at random, so a listener cannot count hops back to the sender |
| 17 to 24 | MAC | first 8 bytes of HMAC-SHA-256(Kmac_d, M, bytes 0 to 15): encrypt, then MAC |

M is the full Unix minute as 4 bytes, big-endian, and d its UTC day (M div 1,440). On air a listener still sees that
a packet was sent, its minute and nonce (needed to find the key and the counter) and its hops left, but no longer its
type. The tag gives up one byte to the sealed type; a false tag match only costs one extra MAC check. Under a steward
key set (handed to shelter staff in person) types 4 to 7 read as notices from the steward rather than unverified
public alerts. Type 10, UPDATE_HINT, carries a 2-byte version code and the first 4 bytes of the build's SHA-256, and is
shown as unverified.

## Sealing: AES-CTR with HMAC, not AES-GCM

Both constructions are in Web Crypto. They differ in what one repeated nonce costs, and a phone can repeat one: a weak
random source, a cloned phone, or a backup restored onto a second phone.

- **AES-GCM with an 8-byte tag**, its IV built from the minute and the 24-bit nonce. GCM's tag is a polynomial hash of
  the ciphertext under the key H = AES(K, 0), masked by AES of the IV. Two packets with the same IV share the mask, so
  the XOR of their tags is a known polynomial in H. For two one-block packets it is the ciphertext difference times
  H squared (plus a term in H cubed when the header differs); cut to 8 bytes it gives 64 linear equations over GF(2)
  in the 128 bits of H, which leaves about 2^64 candidates. A second repeat, or Ferguson's attack on short GCM tags,
  recovers H. With H an attacker can change any captured packet under that key into any other payload with a valid
  tag: a family's OK becomes a NEED at another place. A truncated GCM tag is also weaker than its length.
- **AES-CTR with HMAC-SHA-256 truncated to 8 bytes, encrypt-then-MAC.** A repeated key, minute and nonce repeats the
  keystream, so the XOR of the two sealed blocks leaks. The MAC key is separate and covers the whole header and the
  ciphertext, so no forgery follows. This is v3's failure mode exactly, since v3's keystream also depends only on
  byte 0 (version and type), the minute and the nonce.

v4 uses AES-CTR with HMAC. Callers keep drawing the nonce from a secure random source; two honest draws in the same
minute collide with odds of about 1 in 16.8 million per pair.

## Keys

- **Base key.** When a phone joins a family it imports the normalised words as a non-extractable PBKDF2 key and keeps
  it in IndexedDB, beside the HKDF base that derives the v3 keys. v4 starts from it, so nobody types the words again.
- **Chain.** C_E = PBKDF2-HMAC-SHA-256(base, salt `STRATUM-v4`, N iterations, 256 bits) for a fixed epoch day E, then
  C_(d+1) = HMAC-SHA-256(C_d, `STRATUM-v4 next day`). Day keys: Ktag_d, Kenc_d (AES-256) and Kmac_d from HKDF-SHA-256
  over C_d, salt `STRATUM-v4`, info `tag`, `enc` and `mac`. A phone that joins later rolls from E to today, one HMAC a
  day.
- **Roll-forward.** A phone keeps C for today and yesterday only. A packet is accepted up to 24 hours old (decode, the
  hold store and catch-up all use that window), and 24 hours back from any moment of today lands in yesterday, so
  yesterday's key is needed until today ends and no longer. At the start of each day the phone derives today's C
  and deletes the day before yesterday's. A packet in the 2-minute future window across midnight uses tomorrow's
  day keys, derived and not stored. Once the chain is stored the phone deletes the PBKDF2 base key.
- **v3 keys after v4 setup.** A base key holds the words themselves, and a copy of the browser's files can give them
  back (packet design); the words derive C_E and so every v4 day key. At v4 setup the phone therefore replaces the
  stored HKDF base with the three derived v3 keys (non-extractable; they decode v3 but do not give the words) and
  deletes both base keys.
- **Forward secrecy, stated plainly.** A packet sent on day e is sealed against a later seizure of the phone once
  C_e is deleted, at the start of day e + 2: between 24 and 48 hours after it was sent, and only once no base key is
  left on the phone, since a file copy that still holds one gives the words. It never holds against someone who has
  the words, which derive every day's key, so the words are not kept on the phone by default. While v3 keys are kept
  for dual decode, v3 traffic has no forward secrecy.
- **Iteration count N.** The largest count that keeps the one-time setup within its time budget on the cheapest phone
  measured, from the device bench page (`spikes/cpu-bench.html`) and the device runs recorded in
  `docs/device-results.md`; written in `docs/params.md`. Without those numbers a provisional count is used and the
  send switch waits. N is paid once, at join or at v4 setup on a phone that joined before, never per packet.
- **Eight words for new families.** The salt is the same for every family, because a receiving phone has only the
  words (no server, no family id on air). One guessing run against recordings therefore tests every family at once,
  so new families get eight words (88 bits) instead of six (66 bits). Six-word families still work: the word count is
  not on the wire, and from the day eight-word families exist the v3 derivation takes six or eight words (PKT-003
  amended then, no new line).

## Decode, dual decode and the send switch

- A v4 decoder runs v3's checks in the same order (length, version, age, tag, MAC, type, seen-set) with the day keys of
  the packet's minute; the type is checked against the registry and the key set after unsealing.
- A phone with v4 decodes both versions: byte 0's high 4 bits choose the decoder, and version 3 bytes go to the v3
  codec unchanged. A v3-only phone rejects v4 as `version` and does not relay it.
- A relay holding no key for a v4 packet cannot see its type, so it forwards any unknown-tag v4 packet, under the
  relay's per-minute limit on unverified packets.
- **Send switch.** Every build decodes v4 before any phone sends it. Sending v4 stays off in every build until a device
  run on v4 is recorded in `docs/device-results.md` (ten of ten at 1 m and at 3 m, and a v3 phone beside a v4 phone)
  and the maintainer says yes; a release then turns it on. No phone switches on its own.

## Spec IDs

CODEC4-001 to CODEC4-012 are reserved for this component (at most 12 lines). They are written, with worked v4 vectors
added to `docs/packet.md` for the tests to assert, before any v4 code. Until then this design is intent only and there
is no `codec4-specs.md`.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Sealing | AES-256-CTR, then HMAC-SHA-256 truncated to 8 bytes | AES-GCM with an 8-byte tag | A repeated nonce under GCM gives away H and lets an attacker forge; under CTR with HMAC it leaks two payloads' XOR only |
| Type | Sealed with the payload | In clear in byte 0, as v3 | v3 tells a listener whether a packet is an OK, a NEED or an alert; sealing it costs one tag byte |
| Slow derivation | PBKDF2-HMAC-SHA-256 with N iterations | HKDF only, as v3; Argon2 or scrypt | HKDF costs a guesser one hash per guess; Argon2 and scrypt are not in Web Crypto and would need a dependency |
| Guessing margin | Eight words for new families | A salt per family | The receiving phone has only the words, so there is nothing else to salt with |
| Forward secrecy | A daily HMAC chain, two days kept | A ratchet per packet; public-key agreement | Phones share no state and packets are lost on air, so a per-packet ratchet falls out of step; public keys do not fit 25 bytes |
| Keys kept after v4 setup | The three derived v3 keys and the day chain; no base key | Keep the HKDF base for dual decode | A base key gives back the words from a file copy, and the words derive every v4 day key, so keeping it would void forward secrecy |
| Key overlap | Yesterday's key kept until today ends | No overlap; a longer one | Decode, hold and catch-up accept packets up to 24 hours old; longer weakens forward secrecy for nothing |
| AES key length | 256 bits | 128 bits | Same cost for one block; the words, not the key length, are the weak point |
| Rollout | Decode both first, send v4 only after a device run and a yes | Switch every phone at once | Phones update at different times with no network; a phone that cannot read its family is worse than an older format |

## Open Questions & Future Decisions

### Deferred
1. The epoch day E and the iteration count N, once the device numbers exist (`docs/params.md`).
2. When v3 decode can be removed after the switch, and how a phone learns its family has moved on.
3. Clock skew across midnight beyond the 2-minute future window: a known limit, listed in `docs/limits.md` with v4.

## References

- `docs/intent/packet/packet-design.md` (v3, the type registry); `docs/packet.md` (worked vectors)
- NIST SP 800-38D (GCM) and SP 800-38A (CTR); RFC 2104 (HMAC); RFC 8018 (PBKDF2); RFC 5869 (HKDF)
- A. Joux, "Authentication failures in NIST version of GCM" (2006); N. Ferguson, "Authentication weaknesses in GCM"
  (2005)
