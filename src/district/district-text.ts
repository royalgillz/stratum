// District 7's words for the 3D view, the chain checks, the published-record banner, the case cards and the packet
// inspector, in one table: District 7 is the Hollow's fictional world, written in English only (the phone's t() and its
// catalogues are the phone's), and keeping its words here leaves one place to change them. {name} marks a value.
const TEXT: Record<string, string> = {
  // The 3D view (iso.ts)
  'iso.surface': 'Surface: {band}',
  'iso.surfaceNone': 'Surface: no reading yet',
  'iso.grid': 'Grid {glyph} {tier}',
  'iso.sim': 'SIMULATED',
  'iso.view': 'View {n} of 4',
  // A place the sender did not give (PKT-012's place 0)
  placeNone: 'place not given',
  place: 'level {level}, sector {sector}',
  // The chain check on a copy of the shown run's measured ledger
  'trust.none': 'Nothing to check: the Directorate rule keeps no measured record, only its own figures. Click STRATUM rule at the top.',
  'trust.empty': 'Nothing to check yet: the STRATUM rule has no measured entries. Press Play, wait, then Verify.',
  'trust.intact': 'Chain intact: {n} measured entries, each recomputed from the one before · SIMULATED',
  'trust.broken': 'CHAIN BROKEN at #{at}, {later} later entries untrusted · SIMULATED',
  'trust.title': 'Chain check',
  'trust.checked': 'Entries checked',
  'trust.result': 'Result',
  'trust.ok': 'intact',
  'trust.bad': 'CHAIN BROKEN at #{at}, {later} later entries untrusted',
  'trust.head': 'Head digest, recomputed',
  'trust.sent': 'Digest sent by sound',
  'trust.sentNone': 'none sent from this run yet',
  'trust.found': '{digest} found at #{at}: nothing before it was cut or rewritten',
  'trust.missing': '{digest} is not in this chain: history cut or rewritten',
  'trust.foot': "The {rule} rule's measured ledger: this page's copy, taken at {when}, seed {seed}. The run itself is never changed. SIMULATED",
  'trust.tampered': 'Entry #{at} of the copy edited: {what}, {from} changed to {to}{why}. Press Verify.',
  'trust.official': ', the official figure',
  'trust.reset': "Copy discarded: Verify takes a fresh copy of the run's ledger.",
  // The receipt shown once the digest has been played by sound
  'pub.title': 'Measured record published by sound',
  'pub.digest': 'Digest',
  'pub.gap': 'Biggest gap',
  'pub.gapText': '{what}: measured {m}, official {o}',
  'pub.gapNone': 'no row has both a measured and an official value yet',
  'pub.foot': 'The SIMULATED {rule} ledger, played by sound at {time}. The Official column stays beside the measured one below.',
  'pub.row': 'biggest gap, published by sound',
  // Directorate says, measured: outbreak cases in the STRATUM rule's ledger
  'cases.none': 'no count yet',
  'cases.n': '{n} cases',
  'cases.ratio': "District 7's 30-day run, {seeds} seeds: the official count was off by {d}% on average, STRATUM's estimate by {s}%. About {k} real cases for every case on the official list · SIMULATED",
  'cases.noFile': "The 30-day figure is in the coverage matrix: its evidence file did not load here.",
  // The packet inspector (inspector.ts)
  'ins.caption': 'The last packet heard, byte by byte · LIVE',
  'ins.fieldHex': 'Field, bytes and hex',
  'ins.air': 'On air: {s} s for all 25 bytes, the length of the modem’s own sound for them at 48 kHz · LIVE',
  'ins.version': 'version and type',
  'ins.minute': 'minute',
  'ins.nonce': 'nonce',
  'ins.tag': 'group tag',
  'ins.payload': 'sealed payload',
  'ins.payloadPublic': 'payload, sent public',
  'ins.hops': 'hops left',
  'ins.mac': 'tag (MAC)',
  'ins.readable': 'readable',
  'ins.sealed': 'sealed',
  'ins.versionNote': 'version {v}, type {type}',
  'ins.minuteNote': 'the low 16 bits of the sending minute',
  'ins.nonceNote': 'a fresh number per packet',
  'ins.tagNote': 'changes every minute, so it does not tell one family from another',
  'ins.tagPublic': 'the public group’s tag for this minute: anyone can check it',
  'ins.payloadSealed': 'only a phone with the family’s six words can read it',
  'ins.payloadOpen': 'sent public, so anyone can read it: {what}',
  'ins.payloadDigest': 'sent public, so anyone can read it: ledger digest {digest}',
  'ins.payloadWhat': 'member {member}, code {code}, {place}, value {value}',
  'ins.hopsNote': '{n}; outside the MAC, so a relay lowers it without the words',
  'ins.macNote': 'checking it needs the words: it proves bytes 1 to 16 were not changed (hops left is outside it)',
  'ins.macPublic': 'made with the public keys, so anyone can check that bytes 1 to 16 were not changed (hops left is outside it)',
  'ins.byte': 'byte {n}',
  'ins.byteRange': 'bytes {a} to {b}',
  'ins.listener': 'A listener without the words',
};

/** The text for `key`, each {name} filled from `vars`; a missing key shows as itself, so a gap is seen, not blank. */
export const say = (key: string, vars: Record<string, string | number> = {}) =>
  (TEXT[key] ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
