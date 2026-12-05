---
parent: high-level-design
prefix: RELAY
---

# Relay

## Context and design philosophy

Relay is the store-and-forward half of the Mesh engine. A phone that hears a packet v3 may send the same bytes again a few seconds later, one hop further, so a message can cross a level without any network. It serves problems 7 (organize without the network) and 8 (reconnect families), and problem 1 by carrying grid alerts. The live demo shows one hop; multi-hop reach is SIMULATED.

It is pure decision logic. The caller supplies the received bytes, the decoder's result for those same bytes, the current time and an `Rng`. The relay returns actions: send these bytes at this time, or cancel a send it asked for earlier. It never reads a clock, opens audio or sets a timer. The caller's send queue (`docs/intent/queue/queue-design.md`) decides when a scheduled send actually goes on air, and asks the relay, as the send leaves, whether it is still wanted.

It prefers silence to noise. Sound is a shared channel that carries about one packet every 3 s, so every needless rebroadcast delays someone else's message.

## Which packets are relayed

A relay must carry packets of families it does not belong to, or a family's OK beacon reaches only phones of the same family, which defeats problem 8. The decoder rejects those packets as `unknown-tag`. Because the decoder checks length, version and age before the tag, an `unknown-tag` result already means 25 bytes, version 3 and a minute within 2 minutes ahead and 24 hours behind.

A packet is **forwardable** when its decode result is:
- verified (any type the decoder accepts), or
- rejected as `unknown-tag` with type 0 to 3 (byte 0, low 4 bits, in the clear). Types 4 to 7 are public only, and every phone holds the public keys, so an `unknown-tag` alert is forged; types 8 to 15 are undefined.

Every other rejection (`length`, `version`, `future`, `stale`, `mac`, `type`) is ignored: no action, not counted.

A forwardable packet is **unchecked** when it is rejected as `unknown-tag`, verified under the public key set (`public` true), or verified under the site key set (key set id `site`, SITE-003). The public keys are published, so a public packet proves nothing about who made it; everyone at a site holds the site code, so a site packet proves no more; an `unknown-tag` packet cannot be checked at all. Only a packet verified under one of the phone's own family key sets is checked.

**Trade-off.** The relay forwards foreign packets without checking their MAC, because it cannot. Anyone can play well-formed junk with a random tag and type 0 to 3, and honest relays carry it. Two bounds hold: each relay sends any one identity at most once, at most 4 hops from where it was heard, and each relay schedules at most `RATE` = 5 unchecked sends in any 60 s. An attacker mints a fresh identity with every random nonce or tag, so the per-identity bound costs nothing to evade, but the rate bound caps what one relay passes on at a quarter of the channel (5 of the about 20 packets a minute that 3 s packets allow). Byte 16 is not under the MAC, so a second attacker further along can reset hops to 4. Under a flood, the rate bound also delays or drops honest foreign packets, the family OK beacons of problem 8 among them; packets of the phone's own family are never limited. The alternative, relaying only packets the phone can verify, is immune to junk but carries family messages only between members of the same family. Altered bytes are never accepted by a receiver: the family's own decoder still checks the MAC.

## Identity, counting and suppression

A packet's **identity** is its 25 bytes with byte 16 set to 0. Copies of one message differ only in byte 16, so they share an identity. A forged copy with a different MAC or payload has another identity, so it cannot pre-empt the real message by being heard first. A replay of the real bytes can: byte 16 is not under the MAC, so anyone who hears a message and plays it back at once with byte 16 set to 0 uses up the first hearing of every relay that hears the replay first, and those relays never send it. No key is needed. Counter-based suppression cannot tell a hostile replay from a neighbour's relay, so this is accepted rather than patched. The relay keeps a count per identity for the 4,096 most recently heard identities, evicting the least recently heard first (the packet seen-set size). Every forwardable hearing counts, whether or not it leads to a send.

- **First hearing.** If hops left (byte 16 clamped to MAX_HOPS = 4) is above 0 and, for an unchecked packet, the rate limit allows it, return `send`: the same bytes with byte 16 set to clamped hops minus 1, at `now + slot × 3000 ms`, where `slot = floor(rng() × 4)`. The `Rng` is drawn once, only when a send is scheduled.
- **Later hearings.** Never schedule again: a relay that has heard a message twice stays silent. If a send is pending (its time is later than now), return `cancel` with its identity, because neighbours have just heard a copy. A copy heard at or after the send time does not cancel: the send may already be on air.
- **Leaving the queue.** A send can wait in the caller's queue past its time, behind other packets. `wanted(id, nowMs)` tells the queue, as the send leaves at `nowMs`, whether a later hearing of the identity came before that moment; if one did, neighbours already have it and the send is dropped.
- **Own packets.** `own(bytes)` registers a packet this phone originated, so an echo of it is never relayed back.

A back-off slot is 3 s, so a relay in a later slot hears an earlier relay's whole packet before its own slot starts, provided air time plus decode latency stays under 3 s. Air time is 2 to 3 s and decode latency is unmeasured, so at the top of that range the later relay decodes the packet after its own send time and sends anyway. Two relays that pick the same slot collide.

## Rate limit on unchecked packets

When an unchecked packet would be scheduled, the relay counts the unchecked sends it scheduled at a hearing time `t` with `now − 60,000 ms < t ≤ now`. At `RATE` = 5 or more, it does not schedule: `hear` returns null and the hearing is counted, as at hops 0. A scheduled send counts against the limit even if it is later cancelled or dropped: the relay does not know what the caller played. Checked packets (verified under a family key set) neither count nor wait.

## Grid alerts (problem 1)

A verified GRID_ALERT is relayed under the same rules as every other public packet, rate limit included. The phone's own hum reading plays no part: a loudspeaker can move the reading, so agreement between the reading and the alert vouches for nothing, and anyone can make a GRID_ALERT under the published public keys. What limits a forged alert is the rate limit, the phone's Pass on setting (off until the user turns it on) and the phone showing every public alert as unverified. The tracker reading the caller passes to `hear` is accepted and not read.

## Interface

- `createRelay(rng: Rng)` returns `{ hear, own, wanted }`.
- `hear(bytes, decoded: Decoded | Reject, tracker, nowMs) → RelayAction | null`, where `RelayAction` is `{ id, send: Uint8Array(25), atMs }` or `{ cancel: id }`, and `id` is the identity as lower-case hex. `tracker` (a tracker state or `PAUSED`, with an optional tier) is not read.
- `own(bytes)`: counts one hearing of the identity without scheduling a send; throws RangeError unless `bytes` has 25 bytes.
- `wanted(id, nowMs)`: false when a second or later hearing of `id` was given a `nowMs` earlier than this one, true otherwise (an identity not held is wanted).
- `hear` throws RangeError, changing no count, when `nowMs` is not finite, a forwardable packet's bytes are not 25 bytes long, or `rng()` returns a value outside [0, 1).

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Foreign packets | Forward unverified packets that decode as `unknown-tag`, type 0 to 3, within the rate limit | Forward only packets the phone can verify | Family messages must cross strangers' phones (problem 8); the rate limit caps junk per relay |
| Rate limit | 5 unchecked sends in any 60 s, public and site packets included, the phone's own family exempt | One per N slots; a limit on unknown-tag only | A public packet is as forgeable as junk; 5 a minute keeps three quarters of the channel for everything else; an assumption to tune in the multi-hop simulation |
| Identity | All bytes except byte 16 | (minute, nonce, tag) | A forged copy with the same (minute, nonce, tag) and a bad MAC would otherwise suppress the real message; a replay of the real bytes still suppresses |
| Suppression | Count every forwardable hearing; cancel on the second | Cancel only on a copy with as many hops left | Neighbours already hold the identity and will not relay a later copy, so the extra hops would not travel |
| Queued sends | `wanted(id, nowMs)` checked as the send leaves the queue | Cancel on every later hearing whatever its time; the queue keeps its own copy of the counts | A cancel cannot tell a send still waiting from one on air; one count per identity, kept here |
| Back-off | 4 slots of 3 s, one `rng()` draw | Continuous uniform delay; 3.5 to 4 s slots | With a continuous delay a relay can start before an earlier relay's packet ends, so it neither hears nor suppresses it; 3 s holds only while air time plus decode stays under 3 s, unmeasured |
| Timers | Return send and cancel actions with absolute times | Keep a queue and poll it | Phones use timers and the simulation uses an event queue; both handle absolute times |
| Grid alerts | Relayed like any public packet; the hum reading not read | Relay only when the reading agrees or hears no hum | A loudspeaker can make the reading agree, so the check gave false assurance and held back real alerts while the phone was calibrating, paused or at GREEN |
| Own packets | Caller registers them with `own` | Let the originator relay its own echo | Saves one packet of air time per message |

## Open Questions & Future Decisions

### Deferred
1. Slot length and count (3 s, 4 slots) are assumptions; measure air time plus decode latency in the one-hop demo, then tune them in the multi-hop simulation against delivery fraction and delay.
2. An identity evicted from the 4,096-entry set is relayed again if heard again within its 24-hour age; acceptable while traffic stays near one packet per 3 s.
3. The rate (5 a minute) is an assumption; measure in the multi-hop simulation with a junk source how much honest traffic it costs.
4. The `tracker` argument of `hear` is kept so existing callers compile; remove it when every caller has dropped it.

## References

- `docs/intent/packet/packet-design.md` (layout, decode order, MAX_HOPS); `docs/intent/queue/queue-design.md` (the send queue)
- `docs/plan.md` § Packet v3 (relay silent after hearing twice); `docs/limits.md` § Sound messages
- Counter-based broadcast suppression: Ni, Tseng, Chen and Sheu, "The broadcast storm problem in a mobile ad hoc network", MobiCom 1999, https://doi.org/10.1145/313451.313525
