# Release notes

What changed in STRATUM, newest first. Live site: https://stratum-nine-swart.vercel.app

## 2026-12-02: A clearer front door

- The README is now a product page: one sentence on what STRATUM does, the 90-second story and the phone app one click away, the headline comparison as a picture with the stress-week loss under it, how it works in three steps (each ending with one real figure and its label), an architecture diagram, the fifteen problems in five groups, and a table of what is real.
- The README reads in order of need: the timed 3-minute tour comes right after the headline comparison, and the 60-second offline check, the two-phone test, what keeps working when the network, the gateway, a battery or the power fails, the troubleshooting table, how to reproduce the evidence and the project layout each fold open on a click.
- New pictures in `docs/media`: a 10-second loop of judge mode that opens on GREEN (the phone hears the grid sag, warns AMBER, then RED, and a family OK arrives in its inbox, encoded and decoded by the real codec) and a still of its RED moment; a two-bar comparison with the Directorate's rule in light and dark (worst-off tenth: need met, 66% against 85%; power cuts warned 10 min ahead, 0% against 40%; SIMULATED, 20 seeds, with the stress-week loss beside it); five explainer cards (hear, pass on, care, prove, share fairly), each with one real figure and its label; and a matching icon set that shows on light and dark pages. The gateway screenshot no longer has a text selection over it.
- New: a [threat model](threat-model.md) that says what a listener or a forger can and cannot do with the sound packets, and what a seized phone gives away. It also says that the site loads from its host on every visit with network, and that the words of the family used in the device tests are public.
- New: [credits](../CREDITS.md) for every library, dataset and tool, with licences, and a public [roadmap](../ROADMAP.md).
- Corrected: the [limits](limits.md) no longer say the app wakes the microphone in short bursts during a cut, which it does not do. They now say that listening stops when the screen is off and that a phone that was off misses what was sent meanwhile. The relay design no longer says the app stops hum tracking during a cut.
