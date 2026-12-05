# Roadmap

Where STRATUM goes next, in the order it will be built. The principles stay fixed: works with no network, no server
and no account, no language model, every number labelled LIVE, REPLAY or SIMULATED, accessible, phone first. Each step
ships with tests, and a device result where a phone is involved; until a phone has run it, the docs say "not tested on
a device". What has shipped is in [docs/release-notes.md](docs/release-notes.md).

The product leads with what a family in a crowded shelter needs during a long blackout: "I am OK" and "we need help"
by sound, with no network. The Hollow (District 7, judge mode, the evidence page) stays as the demo and the test rig,
labelled fictional.

## Now

- **One look, safe front door.** Done (2026-12-02): one set of colours, type and icons on every page and in the phone
  app; a home page that shows the product; one alert banner on every tab and a notice when the phone stops listening;
  judge mode with its phone on screen from the start, chapters and a receipt at the end; District 7 with both rules
  side by side and jumps to the moments that matter; a Content-Security-Policy, a release guard, and no silent
  updates. Still to run on a phone: the new shell, the banner's repeat and the notice (run sheet Parts N and N3).
- **A screen-off test for a native shell.** A time-boxed test of a thin Android app around the same web code, with a
  microphone service, to see whether it keeps listening with the screen off on three phones, and the same for an
  iPhone app (listening with the screen locked, overnight). Each is built further only if its test passes.
- **Safe to hand out.** Done (2026-12-02): the phone says only what happened ("Played your OK out loud", then "Heard
  relayed" or "Heard by N family phones"); Pass on is off until turned on; public alerts are marked "anyone can send
  this" and never buzz; family words shown once, then only on purpose; a one-tap wipe and an optional PIN; a list of
  what the phone keeps and for how long, with nothing kept past its age; Listen redrawn as an instrument; a breath
  counter that counts without advising; one send queue and a relay rate limit, which lower District 7's simulated
  delivery figure. Packet version 4 is designed, not built. Still to run on a phone: run sheet Part O (sending, self-hear,
  passing on, TalkBack, wipe and PIN on the Fold 7), then the crowd test with the heard-packet log.
- **iPhone.** Done (2026-12-03): the phone app is meant to work in Safari and as the Home Screen app, iOS 16.4 or
  later. Each sound closes the microphone and is meant to play through the Silent switch (iOS 17 and later); an
  optional alert sound stands in for the buzz no iPhone browser has; Listen says what stops with the screen locked; a
  Safari tab shows how to add STRATUM to the Home Screen and why; logs save through the share sheet; judge mode and
  District 7 are meant to play their hum in Silent mode. The browser tests also run in WebKit at iPhone and iPad
  sizes. Still to run on an iPhone: run sheet Part P (Safari, the Home Screen app, sounds in Silent mode, VoiceOver).
  Not yet tested on an iPhone.
- **Shelter mode and the staff board.** Done (2026-12-05): a mode for real places, chosen at first open, with setup
  "Before the next cut" ending on a test with a second phone; plain words in place of the source chips; places the site
  names; a site code so a resident can send a need to staff, to the family or both; high-risk mode; no public alerts
  until trusted senders can sign them; a power line monitor on 50 or 60 Hz mains that reports what it hears and never
  warns; an icon and Read aloud on every alert; a staff board on a laptop (ranked requests, stale flags, CSV export);
  a 10-minute offline trainer demo; a field build, a release zip and a partner pack. Still to come: Ukrainian, after a
  native speaker's review; recorded voice clips in place of the placeholder tone; the power line monitor beside a
  reference meter on phones; run sheet Part Q on the Fold 7 and an iPhone. Not yet tested on a device or an iPhone.
- **District 7 you can check.** Done (2026-12-05): a Map | 3D switch (an isometric view of the same simulated state,
  drawn with no new dependency; the 2D map stays the default and the accessible source of truth), Verify and Tamper
  buttons that check a copy of the ledger's hash chain on screen, a receipt for the digest sent by sound, a packet
  inspector, "Directorate says" beside measured cards, and a script that checks a ledger file with Node alone. Still
  to come: a ledger export from the page, and the 3D view on the Fold 7's screens.

## Next

- **When the phone is off.** A black pocket mode that keeps listening with the screen on, with a battery log, so a
  phone gets its first measured battery figure. Catch-up by sound: a phone that was off asks once when it is back,
  and phones that held its family's messages play them again, labelled late. An old plugged-in phone or the staff
  laptop as a sentinel that listens all night.
- **Packet version 4 and staff notices.** Standard cryptography, less on air for a listener to learn, forward secrecy
  within about two days, and a slower guess for a stolen recording; phones decode both versions before any phone
  sends the new one. Notices from shelter staff that a phone can check. Any packet as a short code or a QR, and
  joining a family by scanning a screen.
- **An Android app**, only if the screen-off test passes: listening and alerts with the screen off, an installable app
  that says when it is listening and has Stop, and a build that can be passed from phone to phone with no network.
  An iPhone app the same way, only if its test passes and the App Store accepts listening with the screen locked.

## Later

- **Trust you can see.** A ledger file anyone can recheck with no app, the gateway board as a file that imports back
  through the real decoder, a recorded real session replayed as REPLAY, held-out seeds beside the published ones, a
  limits page, and signed releases with checksums.
- **The viewer decides.** Crisis buttons and what-if sliders in District 7, next actions that follow from the rule,
  and a judge-mode story that ends on a choice, with an attack the phone rejects on screen.
- **Depth.** A panic NEED, a richer fixed set of messages (offers, "not there", "family words lost"), an eyes-free tap
  pattern, paper for when phones die, "RED in about N min" only when the data supports it, fair-share depth in
  District 7, a shared terminal for people without a phone, and a one-time ration ticket.
- **More hops on real devices.** A third phone hearing a relayed copy, then a field test in a real tunnel or basement.
- **Tests with the people it is for.** Deaf, blind, low-vision and non-reading users on real phones, an outside WCAG
  2.1 AA audit after the [self-audit](docs/accessibility-audit.md), and an outside security review of the packet
  format before any pilot.

## Not planned

- A language model in the product, a backend, accounts, or any network call while the app runs.
- An explorable 3D world, or any 3D library.
- Chat, a marketplace, or extra hardware the app depends on.
- The power-cut warning as a public promise on real mains: it gave 37.3 false warnings an hour on real 50 Hz
  recordings (REPLAY) and stays a research mode until a field test says otherwise.
- The cough counter: it counted about 2 of 10 coughs in its phone test.
- A clinical workflow in Care: Breath Count stays a counter and a decision aid, not a medical device.
