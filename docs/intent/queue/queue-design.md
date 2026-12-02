---
parent: high-level-design
prefix: QUEUE
---

# Send queue

## Context and design philosophy

A phone plays one packet at a time, and sound carries about one packet every 3 s. Its own sends and the packets it passes on for others (relay) compete for that air. A first-in, first-out chain lets a warning wait behind routine chatter and grows without bound. The send queue decides which waiting packet goes next: alerts and requests for help first, then family OK, then everything else; it holds at most 8 packets and drops the least urgent; no class waits forever; and a relayed packet that neighbours have meanwhile heard is dropped as it leaves. It serves problem 1 (alerts first), 7 (organize without the network) and 8 (family OK before routine reports).

It is pure ordering logic, shared by the phone and by District 7's mesh adapter, so the SIMULATED delivery figures score the order the phone uses. The caller owns the speaker: it pushes packets, and when its speaker is free it asks for the next one at the current time. The queue reads no clock, draws no randomness and plays nothing; its output depends only on the calls it was given, so a simulated run replays exactly from its seed.

## Items and classes

An **item** is `{ id, type, atMs, bytes }` (callers may add fields; the queue returns the object it was given):

- `id`: the caller's name for it, used by `drop`; for a relay, the relay's identity.
- `type`: the packet type (0 to 15). The caller passes it because under packet v4 the type is inside the encryption; for a relayed v3 packet it is byte 0's low 4 bits.
- `atMs`: the earliest time it may leave: now for an own send, the relay's back-off time for a relay.

Each type has a **class**:

| Class | Types | Why |
| --- | --- | --- |
| 0 | NEED (1), GRID_ALERT (4), HOLD_WATER (5), ROUTE (6) | A request for help or a warning loses value with every packet ahead of it |
| 1 | OK (0) | The family's main message (problem 8) |
| 2 | REPORT (2), CODEBOOK (3), LEDGER_HEAD (7), and types 8 to 15 | Routine reports and digests; types not yet defined rank last |

## Which item leaves next

`next(nowMs, live)` considers only **due** items (`atMs ≤ nowMs`). Each due item has a **rank**: its class, or 0 once it has waited longer than its class's **maximum wait** past `atMs` (class 1: 30,000 ms; class 2: 60,000 ms; class 0 has none). The queue takes due items in order of rank, then `atMs`, then push order. It removes each in turn; the first for which `live(item)` is true is returned, and every one before it for which `live` is false is dropped without being returned. `live` defaults to always true; the caller passes the relay's `wanted` check for relayed items, so a relayed packet whose copy neighbours heard after its back-off time is not played. With no due live item, `next` returns null and the remaining items stay.

The maximum wait bounds starvation rather than expiring anything: a class 1 or 2 item that has waited past its limit competes with alerts by age, so a stream of alerts cannot hold a family OK back for more than about 30 s plus the alerts already due ahead of it. Packets that are too old are refused by every receiver anyway (24 h, the codec's rule), so the queue does not expire them.

## Cap

The queue holds at most `CAP` = 8 items. A push that would make 9 removes and returns the item that would leave last without any promotion: the highest class, then the latest `atMs`, then the latest push. That may be the pushed item itself. Otherwise `push` returns null. The caller tells the user when its own send is the one dropped.

## Drop

`drop(id)` removes the first waiting item with that `id` and returns true, or returns false when none waits. The caller uses it when the relay cancels a pending send, or when the user withdraws one.

## Interface

- `createQueue<T extends QueueItem>()` returns `{ push, next, drop, size }`.
- `push(item: T): T | null`; `next(nowMs, live?: (item: T) => boolean): T | null`; `drop(id): boolean`; `size()`: items waiting.
- `classOf(type)`: the class of a packet type. `CAP` and `MAX_WAIT_MS` are exported.
- `push` throws RangeError, changing nothing, when `atMs` is not finite; `next` throws RangeError, changing nothing, when `nowMs` is not finite.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Classes | Alerts and NEED, then OK, then the rest | Alerts above NEED; one class per type | A NEED is a person asking for help now and is as urgent as an alert; three classes are enough to keep warnings ahead of chatter |
| Maximum wait | Promotion to class 0 after 30 s (OK) or 60 s (class 2) | Expire items after their wait; a wait per sender | Expiry would drop a family OK the user asked to send; a per-sender wait is impossible because the member byte is encrypted |
| Cap | 8, dropping what would leave last | Unbounded; drop the oldest | About 24 s of air at 3 s a packet; beyond that the backlog is stale chatter, and dropping the oldest would drop an alert first |
| Suppression | `live` check as the item leaves | Rely on the relay's cancel alone | A cancel arrives only before the back-off time; a send still waiting behind others after that time would be played though neighbours already have it |
| Randomness | None: ties break by push order | An `Rng` for ties | Push order is already deterministic, and the relay's back-off draw is the only random part of a send |
| Type | Passed by the caller | Read from byte 0 | v4 seals the type inside the encryption |

## Open Questions & Future Decisions

### Deferred
1. The cap (8) and the waits (30 s, 60 s) are assumptions; tune them in the multi-hop simulation and the crowd test (K4).
2. Listening for a quiet channel before sending (carrier sense) belongs to the caller; the queue only orders.

## References

- `docs/intent/relay/relay-design.md` (identity, `wanted`); `docs/intent/adapters/family/family-design.md` (the simulated mesh sends through this queue)
- `docs/intent/packet/packet-design.md` (the packet-type registry)
