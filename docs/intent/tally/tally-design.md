---
parent: high-level-design
prefix: TALLY
---

# Report tally

## Context and design philosophy

The phone sends public reports by sound (power cut, water looks wrong, flooding, fan stopped, people coughing or sick) and the public HOLD WATER and ROUTE alerts. A listener that only logs them line by line leaves the reader to count. The tally turns every report packet heard into one row per claim and place, so the District 7 gateway can say how many reports, from how many different senders, whether the claim is confirmed, whether it rests on one sender, and whether it has gone quiet. It serves problems 2, 4, 5 and 9 (the reports those problems ask residents to send). Food requests (12) are NEED packets, not reports, so the tally does not count them.

It is a pure function over decoded packets and the current minute. It never reads a clock, keeps no state and does no I/O; the caller keeps the packets it heard and passes them all, with the minute now, each time. Labels (the codebook's words) belong to the phone, so a row carries the type and code bytes and the page names them.

## Rows

A **report packet** is a verified packet (codec `Decoded`) of type REPORT (2), HOLD_WATER (5) or ROUTE (6) that is not a repeat (`duplicate` false). Other packets are ignored. One row exists per `(type, code, level, sector)`.

Each row holds the number of packets and the **newest** packet minute (the sender's clock, as the phone inbox shows it).

**Senders are counted within one day.** A public packet's member byte changes every day (the phone derives it from a device secret and the day), so one phone that reports on two days shows two member bytes. Counting distinct member bytes across days would let one phone count as several. A packet's **day** is the UTC day of its minute, `floor(minute / 1440)`. For each day a row keeps the distinct member bytes heard that day; the **counting day** is the day with the most of them (the newest such day on a tie), and the row's sender figures come from it:

- **senders**: the number of distinct member bytes heard on the counting day. Two different people reporting on two different days count once, so this is a floor, never an inflation.
- **people**: for each of those senders, the value field of its latest packet that day (largest minute, later in the input on a tie), summed. 0 means no count was given.
- **family**: how many of those senders were heard under a family key set (`public` false) at least once that day. A family-keyed report proves someone holding that family's words sent it; a public one proves nothing about the sender. The gateway lists these first.

**Confirmed** is the phone inbox's rule for public alerts: a claim counts as confirmed at 3 different senders (`CONFIRM`). Public packets are not authenticated to a person, and member bytes are chosen by the sender, so one person can pose as several; the rule inherits that limit (`docs/limits.md`). Two senders may also count the same sick people, so `people` is an upper count, not a head count.

**One source.** A confirmed row whose senders equal `CONFIRM` would be unconfirmed with one sender fewer, so one false sender is enough to make it. Such a row carries `oneSource`, and the page says so.

**Age and STALE.** `age` is the current minute minus `newest`, at least 0 (a packet may be dated up to 2 minutes ahead). A row is **stale** once `age` reaches `STALE_AFTER` = 60 minutes: nobody has sent the claim again for an hour, so the place may have changed. A stale row stays listed; the page prints when it was last heard and its counts as "at least N", because whatever happened since was not heard.

**Place not given.** A report packet at place 0 (level 0, sector 0: the sender gave no place, packet design) names no place, so it forms no row of its own. It still counts in its claim's **site total**: the claim's report packets at every place together (`packets`), with how many of them named no place (`unplaced`), so a staff board that lists places sees the reports that named none. A site total counts packets, not senders: its rows already give the sender figures place by place.

Rows are ordered newest first; equal minutes by type, code, level, then sector, ascending, so the order never depends on arrival.

## Interface

- `tally(heard, nowMinute)`: `heard` is an array of `{ type, payload, minute, duplicate, public }` (a codec `Decoded` fits); returns `TallyRow[]` with `type, code, level, sector, packets, senders, people, family, newest, age, confirmed, oneSource, stale`.
- `siteTotals(heard)`: the same `heard`; returns `SiteTotal[]` with `type, code, packets, unplaced`, one per claim, ordered by type then code.
- `CONFIRM` = 3 and `STALE_AFTER` = 60 (minutes) are exported for the pages.

## Decisions and alternatives

| Decision | Why | Alternative not taken |
| --- | --- | --- |
| Sender is the member byte, counted within one UTC day | The public member byte changes daily, so a byte names a sender only within a day; the busiest day gives a floor on distinct people | Distinct member bytes over all days: one phone reporting daily counts once a day; (key set, member): a family member byte would still count apart from the same phone's public byte |
| Sender figures from the busiest day, the newest on a tie | One day's senders, people and family counts describe the same people | Senders from one day and people summed over all days: a sender who reports daily would add its count once a day |
| People from each sender's latest packet that day, summed | A sender who updates a count replaces it rather than adding to it | Sum of every packet: a resent report would double its people |
| Family-keyed senders counted, not weighted into `confirmed` | A family key proves the words, not that the report is true; the display ranks them first and the rule stays one rule | Count a family-keyed sender as two: an invented weight with no measurement behind it |
| One-source flag at exactly `CONFIRM` senders | It names the rows one false sender can flip | A flag on every row below `CONFIRM`: those are already unconfirmed |
| STALE after 60 minutes, rows kept | A report not sent again for an hour may no longer hold; hiding it would hide that it was ever heard | Drop stale rows: the reader loses the last thing heard from a place |
| No Chapman estimate from heard reports | Chapman needs a second list and the overlap between the two lists; heard reports carry no names to match against a clinic list | Pair the count with the SIMULATED clinic count: mixes a LIVE and a SIMULATED list and still has no overlap |
