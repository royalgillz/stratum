# Send queue specs

Prefix `QUEUE`. Design: `queue-design.md`. The problems served are in brackets. An item is due at `nowMs` when its `atMs` is at most `nowMs`.

- [ ] **QUEUE-001** [1, 7, 8]: `classOf(type)` shall return 0 for NEED (1), GRID_ALERT (4), HOLD_WATER (5) and ROUTE (6), 1 for OK (0), and 2 for every other type.
- [ ] **QUEUE-002** [1, 7, 8]: When `next(nowMs, live)` is called, the queue shall rank each due item by its class, or as 0 once `nowMs` exceeds its `atMs` by more than its class's maximum wait (class 1: 30,000 ms; class 2: 60,000 ms; class 0: none), and remove and return the first due item by rank, then `atMs`, then push order; when no item is due it shall return null and keep every item.
- [ ] **QUEUE-003** [1, 7, 8]: When a push would make the queue hold more than `CAP` = 8 items, the queue shall remove and return the item that would leave last without promotion (highest class, then latest `atMs`, then latest push), which may be the pushed item; otherwise `push` shall return null.
- [ ] **QUEUE-004** [7, 8]: `drop(id)` shall remove the first waiting item with that `id` and return true, or return false when none waits; `next` shall remove without returning each due item, taken in its order, for which `live(item)` is false, and return the first for which it is true, `live` defaulting to always true.
- [ ] **QUEUE-005** [1, 7, 8]: The queue shall read no clock and draw no randomness, give identical results for identical calls, and throw a RangeError, changing nothing, from `push` when `atMs` is not finite and from `next` when `nowMs` is not finite.
