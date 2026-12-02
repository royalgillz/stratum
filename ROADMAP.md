# Roadmap

Where STRATUM goes next. The principles stay fixed: works with no network, no server and no account, no language model, every number labelled LIVE, REPLAY or SIMULATED, accessible, phone first. Each item ships with tests, and a device result where a phone is involved. What has shipped is in [docs/release-notes.md](docs/release-notes.md).

## Now

- **Front door.** A README that shows the product in 30 seconds, with a timed 3-minute tour, an offline check, a two-phone test and what keeps working when things fail; a [threat model](docs/threat-model.md); [credits](CREDITS.md). Shipped 2026-12-02.
- **Honest listening.** A 20-minute device test of whether a phone keeps listening with the screen off. A "listening paused" state when the microphone goes silent, instead of NO HUM. A line saying when listening stopped and started again, and a listening log.
- **One-screen home page.** One sentence, one primary action (the 90-second story), the headline comparison with its stress-week loss beside it, and a phone-app button on phones.
- **Trust you can see.** The ledger's hash chain checked on screen, with a tamper button that shows the check fail; a picture of the 25-byte packet; where every number comes from, one tap away.

## Next

- **Pocket mode.** A black full-screen view that keeps listening with the screen on, with a battery log, so the Fold 7 gets its first LIVE battery figure (today battery use while listening is not measured).
- **Catch-up by sound.** A phone that was off asks once when it comes back; phones and the District 7 gateway that heard its family's messages in the last 24 hours play them again. Delivered late, labelled late. District 7 gains a matching SIMULATED metric.
- **District 7 as the hero.** A larger cross-section with depth, both rules side by side on the same week, a decision for the viewer to make in the story, and a closing card.
- **A 3D view of District 7.** An isometric view of the same simulated state, drawn with no new dependency, behind a Map | 3D switch. The 2D map stays the default and the accessible source of truth.
- **One look everywhere.** One shared set of colours, type and icons for the phone app and the district pages.
- **Seized-phone protection.** Family words kept under a PIN, and a quick wipe.
- **iPhone.** Test the web app in Safari: microphone, sound packets, screen wake lock (no vibration there).

## Later

- **Sentinels.** An old phone on a shelf, plugged in, that listens, relays and answers catch-up all night; the same core running on a laptop or a small board.
- **Android app shell.** A time-boxed test of a thin Android app around the same web code, with a microphone foreground service, to listen with the screen truly off. Build it only if a one-hour screen-off test on the Fold 7 passes.
- **Stairwell relays.** Small battery boxes that carry messages between levels.
- **More hops on real devices.** A third phone hearing a relayed copy, then a field test in a real tunnel.
- **Languages.** Translated screens and spoken announcements, tested with people who read other languages; tests with deaf, blind and non-reading users.
- **Stronger evidence.** A standalone script that rechecks every published number, held-out scoring, and a device retest of the hum-quality gate before it can ship.

## Not planned

- A language model in the product, a backend, accounts, or any network call while the app runs.
- An explorable 3D world.
