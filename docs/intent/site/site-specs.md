# Site code specs

Prefix `SITE`. Design: `site-design.md`. The problems served are in brackets.

- [x] **SITE-001** [7]: When reading a site code, the site component shall read its first six tokens as FCODE-001 reads a family code and the seventh as the place count, and return the six English words, their numbers and the count, or FCODE's error, or `place-count` when the count is missing, not a whole number from 0 to `MAX_PLACES` = 24, or followed by more tokens.
- [x] **SITE-002** [7]: When generating a site code, the site component shall make its six words from 9 caller-supplied random bytes as PKT-004 does, keep the caller's place count, and throw a RangeError for a count outside 0 to 24.
- [x] **SITE-003** [7, 10, 12]: When deriving a site key set, the site component shall derive Ktag, Kenc and Kmac as PKT-003 does from the six English words, with salt `STRATUM-v3-site` in place of `STRATUM-v3`, and give the key set the id `site`, so the same six words never give the same keys as a family and as a site.
- [x] **SITE-004** [7, 10, 12]: When a decoder holding the site key set hears a packet sealed with it, the decoder shall return it with key set id `site` and `public` false; a decoder holding only family key sets and the public set shall reject it as `unknown-tag`.
