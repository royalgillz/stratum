---
parent: high-level-design
prefix: PKT
---

# Packet

## Context and design philosophy

Packet v3 is the one message format of the Mesh engine: 25 bytes carried by sound (ggwave, about 2–3 s on air), relayed hop by hop with no network. It serves problems 7 (organize without the network) and 8 (reconnect families), and carries the residents' reports for 2, 4, 5, 9, 10, 12 and 13.

Three properties matter more than features:
- a forged or altered packet is rejected;
- an old packet can never pass for a new one;
- a listener cannot tell which family sent it.

The codec is pure. Randomness (nonce, key words) and the current time come in from the caller, so the simulation can run the same codec from a seed. On phones the caller must supply nonces from a secure random source, because a repeated nonce within a minute repeats the keystream. Cryptography uses Web Crypto (`crypto.subtle`), which is identical in browsers, workers and Node, so the functions are async.

## Layout (25 bytes)

| Bytes | Field | Notes |
| --- | --- | --- |
| 0 | version (high 4 bits) and type (low 4 bits) | Version 3. Types in the table below |
| 1–2 | minute counter | Unix minute mod 65536, big-endian |
| 3–5 | nonce | 24 bits from the caller |
| 6–9 | group tag | First 4 bytes of HMAC(Ktag, M) |
| 10–15 | payload, encrypted | Payload XOR first 6 bytes of HMAC(Kenc, byte 0 ‖ M ‖ nonce) |
| 16 | hops left | Not covered by the MAC, so a relay lowers it without keys |
| 17–24 | MAC | First 8 bytes of HMAC(Kmac, M ‖ bytes 0–15) |

**M** is the full Unix minute as 4 bytes, big-endian. Only its low 16 bits travel. Because the full minute is bound into the tag, keystream and MAC, a packet replayed after the 16-bit counter wraps (about 45 days) resolves to a different minute and fails the MAC.

The payload is 6 bytes: member (1), status or codebook code (1), the place: level in the high 4 bits and sector in the low 4 bits (1), flags with bit 0 = power on (1), and a big-endian value (2). Adapters map level and sector to the `World.sectors` index as (level − 1) × 4 + sector.

**Places.** Place 0, level 0 with sector 0, means the sender gave no place: a reply sent with no place chosen, or a phone that does not use places (they are optional in shelter mode). Places 1 to 24 are level 1 to 6 by sector 0 to 3 within the level, place (level − 1) × 4 + sector + 1, so District 7's levels and sectors and a shelter's own list of up to 24 places (named on the staff board, or by a family) go on air in the same bits. The codec carries the 4-bit values as sent (0 to 15 each); a value outside these places (level 7 to 15, sector 4 to 15, or level 0 with a sector) is damaged or made up, and the caller shows it as no place at all.

### Packet types: the one registry

Every type number, in every packet version, is assigned in this table and nowhere else. The type is 4 bits, so there are 16. A type marked "assigned" has a number and an owner but no code yet: until its owner ships, every decoder rejects it as `type`, as it does 11 to 15. Version 4 (`docs/intent/codec4/codec4-design.md`) is designed and not built.

| Type | Name | Key sets | Versions | Status |
| --- | --- | --- | --- | --- |
| 0 | OK | family only | 3, 4 | in use |
| 1, 2, 3 | NEED, REPORT, CODEBOOK | family or public, the sender's choice | 3, 4 | in use |
| 4, 5, 6, 7 | GRID_ALERT, HOLD_WATER, ROUTE, LEDGER_HEAD | public only (version 4: public or a steward key set) | 3, 4 | in use |
| 8 | CATCH_UP | public only; sent with 0 hops left and never relayed | 3, 4 | assigned to the hold component (`HOLD`); PKT-009 is amended for it, RELAY-011 keeps it from being relayed |
| 9 | TICKET | a distributor key set handed out in person | 4 only | assigned to the ticket component (`TICKET`) |
| 10 | UPDATE_HINT | public only | 4 only | assigned to packet v4 (`CODEC4`): a version code and a fingerprint prefix, labelled unverified |
| 11 to 15 | none | none | none | reserved: rejected as `type` |

**LEDGER_HEAD payload.** A ledger digest carries no member, code or place. Its six payload bytes are the first 6 bytes of Witness's 16-byte `digest()`, in order: member, code, level and sector byte, flags, value high, value low. The receiver reads them back in the same order and shows 12 lowercase hex characters, which a reader compares with the first 12 characters of the digest on the sender's screen.

## Keys

The first phone in a family generates six words from a 2,048-word list (66 bits) using random bytes from the caller. Other phones type the words once. Typed words are normalised: trimmed, whitespace collapsed to single spaces, lower-cased and Unicode NFKD. Any word not on the list is rejected before deriving keys, so a typo is caught at entry rather than giving a silently different key.

HKDF-SHA-256 derives three 32-byte keys (Ktag, Kenc, Kmac) from the UTF-8 normalised words, with salt `STRATUM-v3` and info strings `tag`, `enc` and `mac`.

**Keys at rest.** The validated words are imported once as two non-extractable Web Crypto base keys: an HKDF base, from which the three v3 keys are derived, and a PBKDF2 base, which packet v4 (`docs/intent/codec4/codec4-design.md`) starts from so nobody types the words again. A phone keeps the two base keys (IndexedDB on the phone, `src/phone/vault.ts`) instead of the words, and derives the same key set from a stored HKDF base as from the words, so it still decodes after a reload. Non-extractable means a script, the page's own included, cannot read the key bytes back; it does not stop someone who copies the browser's files off the phone from recovering them, and the base keys hold the words themselves. The codec never stores anything: keeping the base keys is the caller's job.

**The public key set** is derived the same way from the published phrase `stratum public channel`. Anyone can read and forge public packets. The MAC still catches damage on air, and decode marks them `public`. Trust in public claims comes from elsewhere (tracker agreement, several distinct senders), not from this codec.

## Decode

A receiver holds its families' key sets plus the public set. Its current time comes from the caller as Unix milliseconds. Decode checks, in this order, and reports the first failure as its reason:

1. **Length:** the input must be exactly 25 bytes (`length`).
2. **Version:** byte 0's high 4 bits must be 3 (`version`).
3. **Age:** resolve the 16-bit minute to the absolute minute nearest the receiver's. It must be no more than 2 minutes ahead (`future`) and no more than 24 hours behind (`stale`).
4. **Tag:** collect every key set whose tag for that minute matches bytes 6–9 (`unknown-tag` if none).
5. **MAC:** the MAC must verify under one of them (`mac`).
6. **Type:** the type must be defined and allowed for the matched key set (`type`).
7. **Seen-set:** if (key set, minute, nonce) is already present, return the packet marked duplicate with the number of times heard.
8. **Payload:** decrypt it and return the fields with the packet's own minute, which is the time to display.

Decode never throws on bad bytes. Byte 16 is reported clamped to MAX_HOPS (4), so a raised hops byte cannot carry a packet further. The seen-set holds the 4,096 most recent verified packets and evicts the oldest first. A packet older than 24 hours is rejected anyway, so a forgotten entry cannot return as new.

## Interface

- `deriveKeys(words, id) → KeySet | { error: 'word-count' } | { error: 'unknown-word', word }`
- `baseKeys(words) → { hkdf, pbkdf2 } | KeyError`: the two non-extractable base keys; `familyKeys(hkdf, id) → KeySet` derives the v3 keys from a stored HKDF base. `deriveKeys` is the two in a row.
- `generateWords(random: Uint8Array(9)) → string[6]`, reading bits most-significant first, 11 per word
- `encode(keys, { type, minute, nonce, hops, payload }) → Uint8Array(25)`. Throws RangeError for a field outside its range. It does not enforce which key set a type may use; decode does.
- `digestPayload(digestHex) → Payload` puts the first 6 bytes of a hex digest into a LEDGER_HEAD payload; throws RangeError unless the input starts with 12 hex characters. `payloadDigest(payload) → string` reads the 12 hex characters back.
- `createDecoder(familyKeySets, publicKeys)` returns `decode(bytes, nowMs) → Decoded | { reject: reason }`. Each family key set carries a caller-chosen `id`; the public set's id is `public`.

`Decoded` holds:
- type;
- payload fields;
- `hops`;
- `minute`;
- the matched key set's id;
- `public`;
- `duplicate` and `timesHeard`, which counts the first hearing (so the first repeat reports 2).

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Authentication | Truncated HMAC (8-byte MAC) | ECDSA signature per packet | A P-256 signature is 64 bytes, more than twice the packet |
| Confidentiality | HMAC keystream XOR over 6 bytes | AES-GCM | GCM adds a 16-byte tag and a 12-byte IV; the HMAC keystream fits and reuses one primitive |
| Minute binding | Full 32-bit minute inside every HMAC | Only the 16-bit counter | The counter wraps every 45 days; binding the full minute makes old captures fail the MAC |
| Family privacy | Tag rotates every minute | Fixed family ID | A fixed ID lets any listener follow a family through the tunnels |
| Public messages | Same codec, published keys, types restricted per key set | Separate unauthenticated format | One decode path; per-type key rules stop a forged public OK |
| Seen-set key | (key set, minute, nonce) | (minute, nonce) | Two families can draw the same nonce in a minute; neither message may be lost |
| Randomness | Supplied by the caller | `crypto.getRandomValues` inside the codec | Keeps `src/core` deterministic for seeded simulation |
| Ledger digest on air | First 6 digest bytes in one packet | All 16 bytes over three packets, each with a part number | One packet is 2 to 3 s on air; 48 bits make an accidental match about 1 in 2.8 × 10^14; a public packet can be forged whatever its length, so more bytes add no trust |
| Key material | Six generated words, validated on entry | User-chosen passphrase | People choose guessable passphrases; validation turns typos into errors instead of a silent wrong key |
| Keys at rest | Two non-extractable base keys (HKDF and PBKDF2) kept by the phone; the words not kept by default | The words in plain storage; only the three derived v3 keys | Plain words are read by anyone holding the phone or running a script on the page; the derived v3 keys alone could not start v4's PBKDF2 chain without the words typed again |

## Open Questions & Future Decisions

### Deferred
1. The 2,048-word list and its licence (BIP-39 English is the candidate). Record it in `docs/params.md` before key generation ships.
2. A short check code shown on both phones to confirm they derived the same keys.
3. Clock skew between phones underground beyond the 2-minute future window: a known limit for now, to be listed in `docs/limits.md`.

## References

- `docs/plan.md` § Packet v3; `docs/spikes.md` T2 (HKDF and HMAC verified in Chrome on Android and in Edge)
- `docs/packet.md`: one packet taken apart byte by byte, the worked vector the codec tests assert
- `docs/intent/codec4/codec4-design.md`: packet v4, designed and not built; version 3 stays as specified here
- RFC 5869 (HKDF), RFC 2104 (HMAC)
