<div align="center">

<img src="public/mark.svg" width="96" height="96" alt="">

# STRATUM

**Tell your family you are OK, by sound, with no network.**

A free phone app for shelters, metro stations and basements in a long blackout. Phone to phone: no server, no account, no language model.

[![CI](https://github.com/royalgillz/stratum/actions/workflows/ci.yml/badge.svg)](https://github.com/royalgillz/stratum/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Works offline](https://img.shields.io/badge/works-offline-2ea44f)](#try-it-in-3-minutes)
[![No server](https://img.shields.io/badge/no-server-2ea44f)](#how-it-works)

**[Live demo](https://stratum-nine-swart.vercel.app/)** · **[Watch the 90-second story](https://stratum-nine-swart.vercel.app/src/district/judge.html)** · **[Phone app](https://stratum-nine-swart.vercel.app/src/phone/)** · **[Evidence](https://stratum-nine-swart.vercel.app/src/district/coverage.html)**

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/hero.png">
  <img src="docs/media/hero.gif" width="800" alt="Judge mode's drawn phone listening to the grid hum: it shows GREEN, warns AMBER and then RED as the hum sags, shows NO HUM when the power is cut, and then a family 'I am OK' message arrives in its inbox, encoded and decoded by the real codec (no sound is played for it). Labelled SIMULATED.">
</picture>

<sub>Judge mode: the real tracker and codec on a SIMULATED grid; works muted.</sub>

</div>

With the network cut, STRATUM turns "I am OK" or a call for help into 2 to 3 seconds of sound, sealed with the family's key, that nearby phones can pass on. Every number is LIVE (a real phone), REPLAY (real recordings) or SIMULATED (District 7).

**Two modes.** [Shelter mode](docs/shelter-mode.md), for a real place: plain words, a staff board for requests sent with a site code, a trainer, and a release zip with a partner pack. The Hollow, a fictional city, is the demo: judge mode, and District 7 in Map or 3D with on-screen ledger checks.

**Who it helps.** Deaf residents (a buzz and flash per alert, until Seen), blind residents (each arrival said person first), someone who cannot move alone and anyone whose screen goes off (a notice). Not yet tested with deaf, blind or non-reading users.

<table><tr>
<td width="33%"><img src="docs/screenshots/phone-red.png" alt="Judge mode at RED: the drawn phone's tier card, the hum gauge 199.9 mHz below normal, the grid fed in beside the phone's reading, and the story's chapter bar. SIMULATED."><br><sub>Judge mode (SIMULATED)</sub></td>
<td width="33%"><img src="docs/screenshots/district.png" alt="District 7 at the day-4 cut: under the Directorate's rule level 5 goes dark and 3,500 people are at risk; under STRATUM's rule every sector is trimmed to 75% and none is at risk. SIMULATED."><br><sub>District 7 (SIMULATED)</sub></td>
<td width="33%"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/media/iso.png"><img src="docs/media/iso.gif" alt="District 7 in 3D as the hum sags: the same simulated state as the map, drawn as stacked levels and turned through its four fixed views. SIMULATED."></picture><br><sub>District 7 in 3D (SIMULATED)</sub></td>
</tr><tr>
<td width="33%"><img src="docs/screenshots/phone-listen.png" alt="The phone app's Listen tab at AMBER: the alert banner with Seen, Your level: Be ready, the tier card with Power may go soon and a Do now line, the needle gauge and a 5-minute strip, 84.0 mHz below normal. Readings fed in by a test script, labelled SIMULATED."><br><sub>Listen (SIMULATED readings)</sub></td>
<td width="33%"><img src="docs/screenshots/phone-report.png" alt="The phone app's Report tab: I am OK across the top, level and sector as buttons, then the Needs card: medicine, clean water, food, a medic visit, help moving someone."><br><sub>Report</sub></td>
<td width="33%"><img src="docs/screenshots/family-board.png" alt="The phone app's Family tab with the family words hidden: the board says Authenticated to the family, then two members, one not heard for over 30 minutes, each with sent and arrived times and Heard you and On my way buttons. Test packets fed in by a test script, not a device reading."><br><sub>Family board (test packets)</sub></td>
</tr></table>

## Try it in 3 minutes

On a laptop, no microphone needed.

| Time | Click | What appears |
| --- | --- | --- |
| 0:00 | [Home](https://stratum-nine-swart.vercel.app/), **Watch the 90-second story**, **Play** | Ana Reyes's drawn phone: GREEN, then AMBER and RED as the hum sags, NO HUM at the cut |
| 1:00 | Watch | Her mother's "I am OK" arrives; a receipt of the run |
| 1:15 | **Next: the evidence** | Results at a glance, then Results against us |
| 1:45 | **District 7**, **Jump to the day-4 cut** | Directorate: the starred square goes dark. STRATUM: trimmed |
| 2:15 | **Stress week** | Built so STRATUM also loses |
| 2:30 | [Phone app](https://stratum-nine-swart.vercel.app/src/phone/), **Care**, **Try Ana's count (fictional)** | WHO-chart result on a scripted count (SIMULATED); live counts show only the number |

Two phones and offline install: [docs/rung-test.md](docs/rung-test.md).

## How it works

1. **Hear.** The phone tracks the grid hum: GREEN, AMBER, RED, or NO HUM, never a guess.
2. **Pass on.** 25 bytes only the family can read; the phone says only "Played your OK out loud". Phones with Pass on (off by default) relay it, at most 4 hops.
3. **Share fairly.** Life floors first, then the worst-off, scored in District 7.

```mermaid
flowchart LR
  hum(("Grid hum")) --> listen["Phone: Listen"]
  send["Phone: Report"] -- "25 bytes by sound" --> relay["Phones in earshot"]
  relay -- sound --> listen --> family["Family board"]
  relay -- sound --> gw["District 7 gateway"] --> d7["District 7 (SIMULATED)"]
```


## Results

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/compare-dark.svg">
  <img src="docs/media/compare-light.svg" width="640" alt="Two SIMULATED results, District 7, seven-day week, 20 seeds. Worst-off tenth: need met, Directorate 66% and STRATUM 85%. Power cuts warned at least 10 minutes ahead: Directorate 0%, STRATUM 40%.">
</picture>

| Result (D: the Directorate's rule, S: STRATUM's) | Label |
| --- | --- |
| Family OK by sound: 10 of 10 at 1 m and at 3 m (from only 10 trials, up to 26% could still fail) | LIVE, Galaxy Z Fold 7 |
| Hum tracker: 31.2 mHz typical error on 130 recordings of a real 50 Hz grid. Against us: 37.3 false warnings an hour; NO HUM on 56.5% of readings with hum | REPLAY |
| Water: GECCO 2018: 22/22 events at precision 0.017 (159 false alarms a week) | REPLAY |
| Cuts warned 10 min ahead: D 0%, S 40% · Worst-off tenth: need met, D 66%, S 85% · Delivered within 60 min: D 0%, S 36% | SIMULATED, 20 seeds |

**Against us:** the Directorate's rule issues no warnings, so its 0% is by rule; with Fair Share switched off, STRATUM warns 15%. In the stress week the warning gain is gone, 0% under both, and the worst-off tenth stays ahead by less: Directorate 50%, STRATUM 63%. All fifteen problems: [docs/coverage.md](docs/coverage.md).

## Known limits

- District 7 is simulated; ten of the fifteen problems are scored only there.
- Sound carries a few metres; more than one relay hop is simulated.
- The power warning is research: false warnings on real grids, nothing during a cut.
- Public alerts, and requests to staff from anyone with the site code, can be faked ([threat model](docs/threat-model.md)).
- One test phone (Android Chrome), English. Screens since Dec 2: not tested on a device.
- iPhone (Safari or Home Screen app): not yet tested on an iPhone.
- A phone with its screen off stops listening (and says so).
- A seized phone: unreadable keys, words not kept, a screen-lock PIN, **Remove everything** ([privacy](docs/privacy.md)).

Every limit: [docs/limits.md](docs/limits.md).

## Quick start for developers

```sh
npm ci && npm run dev    # Node 24
npm test
npm run e2e              # Playwright
npm run release:zip      # shelter mode only (phone, staff board, trainer) as a zip to host yourself
node scripts/verify-ledger.mjs <ledger.json> [--digest <hex>]   # check a ledger with Node alone
```

More: [CONTRIBUTING.md](CONTRIBUTING.md). Security: [SECURITY.md](SECURITY.md).

<details>
<summary><b>Reproduce the evidence</b>: every simulated number comes from the harness</summary>


```sh
npm run harness -- --seeds 20                         # seven-day week, seeds 1 to 20, both rules -> public/evidence/seven-day.json
npm run harness -- --seeds 20 --script stress-week    # the stress week -> public/evidence/stress-week.json
npm run harness -- --seeds 20 --days 30               # 30 days -> public/evidence/30-day.json
npm run harness:ablations -- --seeds 20               # each engine switched off alone -> public/evidence/ablations.json
npm run harness:sweeps -- --seeds 20                  # one scripted stress varied at a time, both rules -> public/evidence/sweeps.json
npm run score:enf                                     # tracker on ENF-WHU (fetch it first: data/README.md) -> public/evidence/enf-whu.json
npm run score:gecco                                   # water detector on GECCO 2018 -> public/evidence/gecco.json
npm run evidence:check                                # regenerates every file above on the pinned Node and fails on any byte difference
```

Each file holds every seed's final value, the mean with a 95% interval (Student t) and the hourly mean, per rule and metric, each with its label. The files carry no timestamp, so a rerun writes the same bytes. `npm run evidence:check` proves it: it reruns all seven on the Node version in `.nvmrc` and compares byte for byte (`enf-whu.json` needs the fetched recordings: `--enf-data <dir>`). On one Windows laptop (Node 24.16.0, two at a time) all seven took about 30 min (sweeps 25 min, enf-whu 23 min, the rest under 5 min each) and matched the committed files byte for byte on Dec 5 2026. CI runs it in its own job, without enf-whu. `npm test` also checks every headline number stated in this README, the home page, judge mode and `docs/coverage.md` against these files (`src/district/claims.test.ts`). Ablations and sweeps are explained in [docs/coverage.md](docs/coverage.md).

</details>

<details>
<summary><b>Tests</b>: what runs, and how long</summary>

On one Windows laptop (Dec 5 2026): `npm test` 5 min 13 s with two workers (861 tests); `npm run test:slow` (the wall-clock budgets and checked multi-week runs) 7 min (28 tests). `npm run e2e` is 3,135 tests on ten projects: desktop, laptop, tablet, phone, Galaxy Z Fold 6 cover and open and the phone app's specs on `zoom200` (195 x 422, a phone at 200% zoom, 201 tests) in Chromium, and `iphone` (402 x 681), `iphone-se` (375 x 667) and `ipad` (768 x 1024) in WebKit. CI runs them on every push to `main` or a `wave*/all` branch: the unit tests, the checks and the build in one job, `evidence:check` in another, the Chromium e2e projects in three shards and the WebKit projects in three shards on macOS; on Dec 5 2026 the slowest job took under 11 minutes. WebKit on Windows has no microphone or Web Audio, so the specs that need them (or notices, or offline) are skipped there. The WebKit projects are a browser result, not an iPhone.

</details>

<details>
<summary><b>When things fail</b>: what keeps working without the network, the gateway, a battery or the power</summary>

| What fails | What keeps working | What stops |
| --- | --- | --- |
| Network down (no internet, no cell) | Everything, after one earlier visit with network: listening, tiers, alerts, sending and relaying by sound, Breath Count, the family board, and the District 7, judge mode and evidence pages | Installing for the first time. A new version waits for a visit with network, then for your tap on **Update** |
| Gateway laptop off | Phones still hear the hum, warn, send, relay and show their family board, phone to phone | District 7's tally of heard reports, its family board, and the ledger digest by sound |
| A phone's battery dies | Every other phone; those with Pass on turned on keep relaying for others. Its family sees its last OK and how long ago it was heard | That phone hears and sends nothing, and misses what is sent meanwhile: relays forget a packet within seconds (catch-up by sound is on the [roadmap](ROADMAP.md)) |
| No power anywhere | Phones on their own batteries: sending, relaying, the family board, Breath Count | The hum warning: with no hum the phone shows NO HUM. A phone will not last a multi-day blackout alone; battery use while listening is not yet measured |
| Screen locked or off | Other phones nearby. While the page is on screen, the app keeps the screen awake | Listening on that phone: Android silences the microphone of a background page and Chrome freezes it. The Listen tab shows PAUSED with the time and the reason, a line says what was missed when it resumes, and an optional notice says "STRATUM is not listening" (the notice is not tested on a device) |
| iPhone | The phone app in Safari or as the Home Screen app (iOS 16.4 or later), with the screen on: each send closes the microphone and plays as playback, meant to play through the Silent switch from iOS 17; alerts flash and show the banner, and **Alert sound** plays tones in place of the buzz if turned on. Judge mode, District 7 and the evidence page are ordinary web pages. Not yet tested on an iPhone | Buzzing: no iPhone browser can vibrate. Listening with the screen locked in the Home Screen app (it says PAUSED on return). A Safari tab loses the family after 7 days of Safari use without a tap in STRATUM, so add it to the Home Screen first and join the family there |

</details>

<details>
<summary><b>Troubleshooting</b></summary>

| Problem | Try this |
| --- | --- |
| **Start listening** does nothing | Allow the microphone: tap the icon left of the address, then Permissions, Microphone, Allow, and reload. The page needs https (the live site) or localhost |
| Listen shows NO HUM beside the laptop | Laptop volume up, judge mode's **Sound** pressed (its meter shows bars), phone about 30 cm from the speaker, and press **Calibrate** on the story's control bar so the phone hears the full 30 s calibration |
| A message does not arrive | Receiver on **Listen** with **Start listening**; sender volume up; 30 cm to 3 m in a quiet room; family messages need the same six words; both clocks within 2 minutes of each other |
| "Not sent: sound is blocked" | Browsers allow sound only after a tap. Try again: on **Report**, the card, then **Send now**; on **Care**, **Request medicine** |
| No buzz | Turn on **Vibrate on alerts** in Settings, **Listen and alerts**. The phone buzzes only while the page is on screen, as strongly as its own vibration settings allow. A phone that cannot buzz (every iPhone browser) offers **Alert sound** there instead: tones in place of the buzz, off by default |
| Another browser | Use Chrome on Android, or Safari on an iPhone (iOS 16.4 or later; Share, then Add to Home Screen; not yet tested on an iPhone). Firefox for Android has no web vibration, and other browsers were not tested |
| Nothing opens in Airplane mode | Open the site once with network first, and wait for **Ready offline** in the app bar |
| "New version ready" | Tap **Update**. The app never switches version on its own |

</details>

<details>
<summary><b>Project structure</b></summary>

```text
src/core/        pure TypeScript shared by the phone, the District 7 worker and the harness:
                 tracker, mains, packet, familycode, site, relay, queue, tally, shed, witness, fairshare, care, air, kernel, world,
                 scenario, adapters p01 to p15
src/shared/      the design tokens, icons, site bar, tier card and hum gauge every page uses, and the browser checks (platform.ts)
src/audio/       microphone, audio worklet, ggwave modem
src/phone/       the phone app: Listen, Report, Family, Odds, Care; setup, shelter mode, the string catalogues (i18n/)
src/board/       the staff board and the trainer demo (shelter mode, in the field build)
src/home/        the home page
src/district/    District 7, judge mode, the evidence page, the gateway
harness/         Node runners that write public/evidence/*.json
public/evidence/ the evidence files the pages read
docs/            write-up, coverage, limits, device results, run sheet, threat model, privacy, shelter mode, the partner
                 pack, the accessibility self-audit, design and specs (docs/intent)
e2e/             Playwright tests on ten projects: seven in Chromium, three in WebKit at iPhone and iPad sizes
data/            ENF-WHU fetch steps and licence, GECCO 2018 data
spikes/          early test pages, served by npm run dev only
scripts/         repo checks, the release guard, the fiction scan, the release zip, the evidence check, the word check,
                 the translator file, verify-ledger.mjs (checks a ledger file with Node alone), perf-iso.mjs
```

</details>

## More

- [Write-up](docs/writeup.md) · [Coverage](docs/coverage.md) · [Limits](docs/limits.md) · [Device results](docs/device-results.md) · [Threat model](docs/threat-model.md) · [Phone testing](docs/phone-testing.md)
- [Roadmap](ROADMAP.md) · [Release notes](docs/release-notes.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Credits](CREDITS.md) · [README pictures](docs/media/README.md)
- [Video, 2:38](https://drive.google.com/file/d/1xv4Fl43ie-gg3OUvyiaOGWCtj_tV1Qjh/view?usp=drive_link)

Built by one person. Code: [MIT](LICENSE). Data: ENF-WHU (MIT), GECCO 2018 (CC BY 4.0). ggwave: MIT. Font: Atkinson Hyperlegible (SIL OFL). Details: [CREDITS.md](CREDITS.md).
