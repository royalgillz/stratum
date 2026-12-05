# Report tally specs

Prefix `TALLY`. Design: `tally-design.md`. The problems served are in brackets. A packet's day is `floor(minute / 1440)`.

- [x] **TALLY-001** [2, 4, 5, 9]: `tally(heard, nowMinute)` shall count only packets of type REPORT (2), HOLD_WATER (5) or ROUTE (6) whose `duplicate` is false, and shall return one row per distinct `(type, code, level, sector)` among them.
- [x] **TALLY-002** [2, 4, 5, 9]: Each row shall hold `packets` (the packets counted in it), `newest` (the largest packet minute), and, from its counting day (the day with the most distinct payload member bytes in the row, the newest such day on a tie), `senders` (that day's distinct member bytes) and `people` (the sum over those senders of the value field of each sender's latest packet that day, by largest minute, later in the array on a tie).
- [x] **TALLY-003** [2, 4, 5, 9]: A row shall be `confirmed` when its `senders` is at least `CONFIRM` = 3, and not confirmed otherwise.
- [x] **TALLY-004** [2, 4, 5, 9]: `tally` shall order rows by `newest` descending, then by type, code, level and sector ascending.
- [x] **TALLY-005** [2, 4, 5, 9]: Each row shall hold `age`, the given `nowMinute` minus `newest`, or 0 when that is negative.
- [x] **TALLY-006** [2, 4, 5, 9]: A row shall be `stale` when its `age` is at least `STALE_AFTER` = 60 minutes, and stay in the result.
- [x] **TALLY-007** [2, 4, 5, 9]: Each row shall hold `family`, the number of its counting day's senders heard under a family key set (`public` false) at least once that day, and `oneSource`, true exactly when the row is confirmed and its `senders` equals `CONFIRM`.
- [x] **TALLY-008** [2, 4, 5, 9]: `tally` shall count a report packet at place 0 (level 0, sector 0) in no row, and `siteTotals(heard)` shall return one total per `(type, code)` among the report packets, holding `packets`, its report packets at every place with place 0 included, and `unplaced`, those at place 0, ordered by type then code ascending.
