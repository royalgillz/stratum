# Release notes

What changed in STRATUM, newest first. Live site: https://stratum-nine-swart.vercel.app

## 2026-12-02: A clearer front door

- The README is now a product page: one sentence on what STRATUM does, the 90-second story and the phone app one click away, the headline comparison as a picture with the stress-week loss beside it, how it works in three steps, an architecture diagram, the fifteen problems grouped into five operations, and a table of what is real.
- New in the README: a timed 3-minute tour, a 60-second offline check, a two-phone test, what keeps working when the network, the gateway, a battery or the power fails, and a troubleshooting table.
- New: a [threat model](threat-model.md) that says what a listener or a forger can and cannot do with the sound packets, and what a seized phone gives away.
- New: [credits](../CREDITS.md) for every library, dataset and tool, with licences, and a public [roadmap](../ROADMAP.md).
- Corrected: the [limits](limits.md) no longer say the app wakes the microphone in short bursts during a cut, which it does not do. They now say that listening stops when the screen is off and that a phone that was off misses what was sent meanwhile.
