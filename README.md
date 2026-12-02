<div align="center">

# STRATUM

**A phone that hears a power cut coming, and reaches your family by sound when the network is cut.**

No network, no server, no account. Phone to phone, a few metres at a time.

[![CI](https://github.com/royalgillz/stratum/actions/workflows/ci.yml/badge.svg)](https://github.com/royalgillz/stratum/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Works offline](https://img.shields.io/badge/works-offline-2ea44f)](#verify-offline-in-60-seconds)
[![No server](https://img.shields.io/badge/no-server-2ea44f)](#architecture)

**[Live demo](https://stratum-nine-swart.vercel.app/)** · **[Watch the 90-second story](https://stratum-nine-swart.vercel.app/src/district/judge.html)** · **[Phone app](https://stratum-nine-swart.vercel.app/src/phone/)**

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/hero.png">
  <img src="docs/media/hero.gif" width="800" alt="Judge mode's drawn phone listening to the grid hum: it calibrates, shows GREEN, warns AMBER and then RED as the hum sags, shows NO HUM when the power is cut, and then a family 'I am OK' message arrives in its inbox by sound. Labelled SIMULATED.">
</picture>

<sub>Judge mode: a drawn phone runs the real hum tracker and message codec on a SIMULATED grid. No microphone, works muted.</sub>

</div>

Power cuts with no warning and a network that can be switched off are not fiction: whole countries have lost their internet during unrest (Myanmar after the 2021 coup, Iran during the 2022 protests), and scheduled blackouts such as South Africa's load-shedding fall hardest on those with least. STRATUM is set in the Hollow, a fictional city underground where the Directorate holds the breakers and the network (Patriot HackFest Fall 2026, track Life Underground).

Every powered machine hums at the grid frequency, and the pitch sags before supply runs out. Audio forensics already reads that signal from recordings after the fact (electrical network frequency research, with public datasets such as ENF-WHU). STRATUM listens live, on an ordinary phone, and turns the sag into a warning. Then it passes short signed messages by sound and divides what there is by a rule anyone can check.

## The headline

<table>
<tr>
<td width="60%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/compare-dark.svg">
  <img src="docs/media/compare-light.svg" alt="Two SIMULATED results, District 7, seven-day week, 20 seeds. Need met for the worst-off tenth: Directorate 66%, STRATUM 85%. Power cuts warned at least 10 minutes ahead: Directorate 0%, STRATUM 40%.">
</picture>
</td>
<td>

**SIMULATED**: District 7, seven-day week, 20 seeds, the same supply under two rules.

- Need met for the worst-off tenth: Directorate 66%, STRATUM 85%.
- Power cuts warned at least 10 minutes ahead: Directorate 0%, STRATUM 40%. The Directorate's rule issues no warnings, so its 0% is by rule; with Fair Share switched off, STRATUM warns 15%.

**Against us**, in the stress week (supply below every life floor for a day): the warning gain is gone, 0% under both. The worst-off tenth stays ahead by less: Directorate 50%, STRATUM 63%.

Every result, interval and loss: [coverage matrix](docs/coverage.md).

</td>
</tr>
</table>

## How it works

One loop, three steps.

### <img src="docs/media/icons/listen.svg" width="28" height="28" alt=""> 1. Hear it coming

The phone's microphone follows the grid hum (400 Hz in the Hollow, tracked on its 800 Hz harmonic). After 30 s of calibration it shows GREEN; as the pitch sags it warns AMBER, then RED, before the cut. With no hum it says NO HUM and never guesses. A fan-stop alert listens for the air on the same microphone. *Like a car engine labouring uphill: the note drops before it stalls.*

<img src="docs/media/cards/hear.png" width="420" alt="Card 1, Hear: the phone follows the grid hum and warns AMBER, then RED, as it sags. 31.2 mHz typical error on 130 recordings of a real 50 Hz grid, REPLAY.">

### <img src="docs/media/icons/mesh.svg" width="28" height="28" alt=""> <img src="docs/media/icons/care.svg" width="28" height="28" alt=""> 2. Pass it on

"I am OK", a need, a report or a Breath Count medicine request becomes one 25-byte signed packet, about 2 to 3 seconds of sound. Phones that hear it pass it on, each at most once and at most 4 hops. Only the family can read a family message, and nobody can change one unnoticed. *Like a sealed note passed along a queue.*

<img src="docs/media/cards/mesh.png" width="400" alt="Card 2, Pass on: a 25-byte packet plays as 2 to 3 seconds of tones and any phone that hears it can pass it on. 10 of 10 signed OK messages verified at 1 m and 10 of 10 at 3 m, LIVE."> <img src="docs/media/cards/care.png" width="400" alt="Card 3, Care: tap once per breath for 60 seconds, checked against the WHO chart; a decision aid, not a medical device. 47 breaths at age 1 gave AMBER, LIVE.">

### <img src="docs/media/icons/ledger.svg" width="28" height="28" alt=""> <img src="docs/media/icons/district.svg" width="28" height="28" alt=""> 3. Prove it, share fairly

Reports heard by sound are tallied by place, with a count of different senders. A hash-chained ledger keeps what residents measured beside what was announced. One fair-share rule divides scarce power, water, food, space and light: life floors first, then the worst-off. District 7, a SIMULATED district of 6 levels by 4 sectors, scores it all against the Directorate's rule. *Like filling the lowest glass first.*

<img src="docs/media/cards/ledger.png" width="400" alt="Card 4, Prove: measured values sit beside official ones in a hash-chained ledger whose digest plays by sound. The phone showed digest fd297d64609f, packet LIVE, ledger SIMULATED."> <img src="docs/media/cards/district.png" width="400" alt="Card 5, Share fairly: District 7 runs the Directorate's rule and STRATUM's on the same week. Worst-off tenth, need met: 66% then 85%; stress week 50% then 63%, SIMULATED.">

## Architecture

```mermaid
flowchart LR
  hum(("Grid hum<br/>400 and 800 Hz"))
  subgraph phone["Phone app, Android Chrome (LIVE)"]
    listen["Listen<br/>hum tiers, fan-stop alert"]
    report["Report<br/>OK, needs, reports, alerts"]
    care["Care<br/>Breath Count, medicine request"]
    family["Family<br/>board and inbox"]
    cutOdds["Ledger<br/>cut odds per level"]
  end
  pkt[["25-byte packet<br/>tag, encrypted payload, hops, 8-byte MAC"]]
  relay["Neighbours' phones<br/>relay once, at most 4 hops"]
  subgraph d7["District 7 page on a laptop"]
    gw["Gateway<br/>verifies packets heard (LIVE)"]
    tally["Tally<br/>reports by type, place, senders"]
    sim["District 7 world<br/>6 levels x 4 sectors, two rules (SIMULATED)"]
    ledger["Ledger<br/>measured beside official, hash chain"]
  end
  subgraph ev["Evidence, in Node"]
    harness["Harness<br/>20 seeds, both rules (SIMULATED)"]
    replays["ENF-WHU and GECCO 2018 (REPLAY)"]
    json["public/evidence JSON"]
  end
  cov["Coverage matrix page"]

  hum --> listen
  report --> pkt
  care --> pkt
  pkt -- "sound, 2 to 3 s" --> relay
  relay -- sound --> family
  relay -- "power reports" --> cutOdds
  pkt -- sound --> gw
  relay -- sound --> gw
  gw --> tally
  gw --> sim
  sim --> ledger
  ledger -- "digest by sound" --> family
  harness --> json
  replays --> json
  json --> cov
```

The phone app, the District 7 worker and the Node harness import the same `src/core`, so the code scored on real data is the code in the demo. No backend, no account, no language model, no network call at run time. Module map: [docs/high-level-design.md](docs/high-level-design.md).

## Fifteen problems, five operations

Four problems have a part that runs on a real phone (tier **Live**). Eleven are **Modelled** in District 7, because a city's water, heat, food and surface cannot be tested on one phone. Every one is scored against the Directorate's rule, with the results against us published. D is the Directorate's rule, S is STRATUM's.

| Operation | Problems | Tier | One result each |
| --- | --- | --- | --- |
| **Hear it coming** | 1 Warn before power or air cuts | Live (power); air: fan-stop alert tested on a phone at 3 m | Hum tiers on a real phone at 30 cm (LIVE). Cuts warned 10 min ahead: D 0.00, S 0.40 (SIMULATED) |
| **Pass the word** | 7 Organize without the network · 8 Reconnect families · 10 Basic care without a clinic | 7 and 8 Live; 10 Live (tap count, danger-sign RED, medicine request), Modelled (delivery) | Signed OK verified at 30 cm, 1 m and 3 m (LIVE). Delivered within 60 min: D 0.00, S 0.48 (SIMULATED) |
| **Prove the numbers** | 4 Catch bad water · 9 Track the real outbreak | Modelled, with real reports; 4 also on real data | GECCO 2018: 22/22 events at precision 0.017 (REPLAY). Unsafe water drunk: D 23,280, S 0 person-hours (SIMULATED) |
| **Share what there is** | 2 Share power, water, food · 3 Livable lower levels · 5 Safe tunnels · 6 Space · 11 Life without sunlight · 12 Neighbourhood food | Modelled; 2, 5 and 12 take real reports and requests | Worst-decile served: D 0.66, S 0.85. Stranded: D 6,082, S 0 person-hours (SIMULATED) |
| **Back to the surface** | 13 Prove the surface is safe · 14 Which option first · 15 Plan the mass return | Modelled; 13's ledger digest is sent by sound to a phone (LIVE) | Wrong-band rate: D 1.00, S 0.00; against us in the stress week: D 0.00, S 1.00 (SIMULATED) |

Each problem's mechanism, metric, 95% interval, stress-week line and label: [docs/coverage.md](docs/coverage.md), or the [coverage matrix](https://stratum-nine-swart.vercel.app/src/district/coverage.html) on the live site.

## What is real

| Feature | Status | What was measured |
| --- | --- | --- |
| Hum tiers GREEN, AMBER, RED and NO HUM on the phone | **LIVE** | 30 cm from a laptop playing judge mode's story |
| Hum tracker on real grid recordings | **REPLAY** | ENF-WHU, 130 recordings: median per-clip error 31.2 mHz. Against us: 37.3 false warnings an hour, and NO HUM on 56.5% of readings that have hum |
| Signed family OK by sound, phone to the District 7 gateway | **LIVE** | Verified at 30 cm, 1 m and 3 m; 10 of 10 at 1 m and 10 of 10 at 3 m, no rejects |
| Laptop to phone: family OK, public reports, one relay hop | **LIVE** | The phone passed a report on; no third device listened for the relayed copy |
| HOLD WATER and ROUTE alerts with sender counts; District 7's tally of heard reports | **LIVE** | Rows read 1, 1, 2 and 3 senders, "unconfirmed" below three |
| Breath Count: tap count, danger-sign RED, medicine request by sound | **LIVE** | AMBER at 47 taps, GREEN at 35; the request verified by the gateway |
| Fan-stop alert | **LIVE**, once | One fan at 3 m: alert about 5 s after switch-off. Talk and noise checks not reported |
| Alert buzz patterns, repeat until Seen, screen flash, screen kept awake | **LIVE** | 500 ms pulses clearly felt |
| Ledger digest by sound to the phone | **LIVE** packet, **SIMULATED** ledger | The phone showed the same 12 characters, fd297d64609f |
| Install to the home screen, open and listen in Airplane mode | **LIVE** | |
| Water-quality detector | **REPLAY** | GECCO 2018, held-out half: 22/22 events at precision 0.017. Against us: about 159 false alarms a week |
| District 7: fifteen problems, two rules, 20 seeds, a stress week | **SIMULATED** | [public/evidence](public/evidence) |
| Judge mode's drawn phone | **SIMULATED** | Real tracker and codec on a simulated hum (LOOPBACK) |
| Relay beyond one hop | **SIMULATED** only | |
| Cough counter | Not shipped | Failed its phone test: about 2 of 10 coughs counted |
| Hum-quality gate | Not shipped | A REPLAY experiment; would need a device retest |
| Listening with the screen off, catch-up for a phone that was off, stairwell relays | Not built | [ROADMAP.md](ROADMAP.md) |
| iPhone | Not tested | |

All LIVE results come from one phone, a Samsung Galaxy Z Fold 7 (Android 17, Chrome 158), and a Windows laptop, on Nov 19 and 20 2026: [docs/device-results.md](docs/device-results.md).

<img src="docs/device/device-phone-family-board.png" width="260" alt="Galaxy Z Fold 7 screenshot: the Family board shows a family OK received by sound, labelled LIVE."> <img src="docs/device/device-gateway-verified.png" width="420" alt="District 7 gateway on the laptop: 'Verified OK from member 232 · LIVE' after the phone sent its family OK by sound.">

## Try it in 3 minutes

On a laptop, no microphone needed.

| Time | Click | What appears |
| --- | --- | --- |
| 0:00 | Open the [live demo](https://stratum-nine-swart.vercel.app/) | The two headline results with the stress-week loss beside them (SIMULATED), and the device-test line (LIVE) |
| 0:10 | **Start here: Judge mode**, then **Play the 90-second story** | Ana Reyes's drawn phone shows CALIBRATING; captions carry the story, so it works muted |
| 0:15 | **Skip the 30 s calibration** | GREEN: the grid is normal |
| 0:45 | Watch | The hum has sagged 100 mHz: AMBER |
| 0:57 | Watch | The sag deepens: RED. At about 1:03 the power is cut: NO HUM |
| 1:06 | Watch | Her mother's "I am OK" arrives by sound, decoded by the real codec. The ending gives 40% against 0% (SIMULATED) |
| 1:15 | **Next: the fifteen problems and results** | Coverage matrix: Results at a glance, then Results against us |
| 1:45 | **District 7**, then **Play** | A SIMULATED week in time-lapse, one hour a second: the cross-section and fifteen results fill in |
| 2:15 | Drawing: **STRATUM rule**, then Week: **Stress week** | The same supply under STRATUM's rule, then the week built so STRATUM also loses |
| 2:30 | Open the [phone app](https://stratum-nine-swart.vercel.app/src/phone/), tab **Care**, Years **1**, tick **Convulsions (fits)** | Breath Count turns RED at once (a decision aid, not a medical device) |

The full click-by-click run sheet for a real phone and laptop is [docs/rung-test.md](docs/rung-test.md) (about 50 minutes).

### Verify offline in 60 seconds

1. With network, open the [live demo](https://stratum-nine-swart.vercel.app/) and let it finish loading. The first visit saves the whole site.
2. Turn on Airplane mode (on a laptop: Chrome DevTools, Network, Offline).
3. Reload, then open Judge mode, District 7 and the phone app. Each opens from the saved copy (a page waits at most 3 s for the network first).
4. Play the 90-second story. It runs with no network.
5. On Android: Chrome menu, **Add to Home screen**. In Airplane mode, open the STRATUM icon, tap **Listen**, then **Start listening** (tested on the Galaxy Z Fold 7).

### Two phones in 2 minutes

Two Android phones with Chrome, both on the [phone app](https://stratum-nine-swart.vercel.app/src/phone/), volume up, 30 cm to 1 m apart. (Tested as one phone and a laptop tab; two phones follow the same steps.)

1. Phone A: **Family**, **Create a family**. Phone B: **Family**, type A's six words, **Join family**.
2. Phone B: **Listen**, **Start listening**, and allow the microphone.
3. Phone A: **Report**, choose a **Level** and **Sector**, tap **I am OK**, then **Send now**. About 3 seconds of sound.
4. Phone B: **Family**. A row for phone A is on the Family board and the OK is in the Inbox, labelled LIVE.

## When things fail

| What fails | What keeps working | What stops |
| --- | --- | --- |
| Network down (no internet, no cell) | Everything, after one earlier visit with network: listening, tiers, alerts, sending and relaying by sound, Breath Count, the family board, and the District 7, judge mode and coverage pages | Installing for the first time. Updates wait for the next visit with network |
| Gateway laptop off | Phones still hear the hum, warn, send, relay and show their family board, phone to phone | District 7's tally of heard reports, its family board, and the ledger digest by sound (the hash-chained ledger lives on the District 7 page, not on phones) |
| A phone's battery dies | Every other phone, which keeps relaying for others. Its family sees its last OK and how long ago it was heard | That phone hears and sends nothing. Messages sent while it is off are lost to it: relays pass a packet on within seconds, then forget it (catch-up by sound is on the [roadmap](ROADMAP.md)) |
| No power anywhere | Phones on their own batteries: sending, relaying, the family board, Breath Count | The hum warning: with no hum there is nothing to hear, so the phone shows NO HUM. It warns before a cut, not during one. A phone will not last a multi-day blackout alone, and its battery use while listening is not yet measured |
| Screen locked or off | Other phones nearby. While the page is on screen, the app keeps the screen awake (tested on the Fold 7) | Listening on that phone: Android gives a background web page a silent microphone and Chrome freezes hidden pages after about a minute, so it does not hear, relay or buzz (from Chrome's source and Android's rules; the device test is still to run). The app does not yet say when it stopped listening |
| iPhone | Judge mode, District 7 and the coverage matrix are ordinary web pages | Nothing was tested on an iPhone. iPhone browsers have no web vibration |

## Known limits

Said up front, so nobody has to find them. Full list: [docs/limits.md](docs/limits.md).

- District 7 is a simulation. Its heat, water, disease, food and surface values are model outputs, and eleven of the fifteen problems are scored only there.
- Sound carries a few metres. Devices showed one hop at up to 3 m and one relay hop; multi-hop reach is simulated.
- The hum says the grid is stressed, not which level will be cut, and a sudden plant trip gives no warning.
- Public alerts and reports are not signed: anyone can send one, and one sender can pose as several. What a listener or a forger can do: [docs/threat-model.md](docs/threat-model.md).
- One test phone (Galaxy Z Fold 7). Android Chrome only, no iPhone, English only, and not tested with deaf, blind or non-reading users.
- Breath Count is a decision aid for children under five, not a medical device.

## Troubleshooting

| Problem | Try this |
| --- | --- |
| **Start listening** does nothing | Allow the microphone: tap the icon left of the address, then Permissions, Microphone, Allow, and reload. The page needs https (the live site) or localhost |
| Listen shows NO HUM beside the laptop | Laptop volume up, judge mode's **Sound: on**, phone about 30 cm from the speaker, and wait out the 30 s calibration |
| A message does not arrive | Receiver on **Listen** with **Start listening**; sender volume up; 30 cm to 3 m in a quiet room; family messages need the same six words; both clocks within 2 minutes of each other |
| "Not sent: sound is blocked" | Browsers allow sound only after a tap. Tap **Send now** again |
| No buzz | Turn on **Vibrate on alerts** on the Listen tab. The phone buzzes only while the page is on screen, as strongly as its own vibration settings allow |
| Another browser | Use Chrome on Android. Firefox for Android has no web vibration, and other browsers were not tested |
| Nothing opens in Airplane mode | Open the site once with network first. Updates need network too |
| iPhone | Not tested. Use a laptop for judge mode, District 7 and the coverage matrix |

## Quick start for developers

Node 24, no other setup.

```sh
npm install
npm run dev          # local site (Vite)
npm test             # unit tests (Vitest)
npm run typecheck
npm run check        # spec links, src/core rules, no em-dashes
npm run e2e          # Playwright on six viewports
npm run build        # typecheck, then build to dist/ with the offline service worker
npm run preview      # serve the build
```

### Reproduce the evidence

Every simulated number comes from the harness:

```sh
npm run harness -- --seeds 20                         # seven-day week, seeds 1 to 20, both rules -> public/evidence/seven-day.json
npm run harness -- --seeds 20 --script stress-week    # the stress week -> public/evidence/stress-week.json
npm run harness -- --seeds 20 --days 30               # 30 days -> public/evidence/30-day.json
npm run harness:ablations -- --seeds 20               # each engine switched off alone -> public/evidence/ablations.json
npm run harness:sweeps -- --seeds 20                  # one scripted stress varied at a time, both rules -> public/evidence/sweeps.json
npm run score:enf                                     # tracker on ENF-WHU (fetch it first: data/README.md) -> public/evidence/enf-whu.json
npm run score:gecco                                   # water detector on GECCO 2018 -> public/evidence/gecco.json
```

Each file holds every seed's final value, the mean with a 95% interval (Student t) and the hourly mean, per rule and metric, each with its label. The files carry no timestamp, so a rerun should write the same bytes: `git diff public/evidence` shows any change. `--check` adds the kernel's write checks (slower); `--out <path>` writes elsewhere. Ablations and sweeps are explained in [docs/coverage.md](docs/coverage.md).

### Project structure

```text
src/core/        pure TypeScript shared by the phone, the District 7 worker and the harness:
                 tracker, packet, relay, tally, shed, witness, fairshare, care, air, kernel, world, scenario, adapters p01 to p15
src/audio/       microphone, audio worklet, ggwave modem
src/phone/       the phone app: Listen, Report, Family, Ledger, Care
src/district/    District 7, judge mode, the coverage matrix, the gateway
harness/         Node runners that write public/evidence/*.json
public/evidence/ the evidence files the pages read
docs/            write-up, coverage, limits, device results, run sheet, threat model, design and specs (docs/intent)
e2e/             Playwright tests on six viewports
data/            ENF-WHU fetch steps and licence, GECCO 2018 data
spikes/          early test pages, not the product
scripts/         repo checks
```

## More

- [Write-up](docs/writeup.md) · [Coverage](docs/coverage.md) · [Limits](docs/limits.md) · [Device results](docs/device-results.md) · [Threat model](docs/threat-model.md)
- [Roadmap](ROADMAP.md) · [Release notes](docs/release-notes.md) · [Credits](CREDITS.md)
- [Video, 2:38](https://drive.google.com/file/d/1xv4Fl43ie-gg3OUvyiaOGWCtj_tV1Qjh/view?usp=drive_link)

Built by one person. Code: [MIT](LICENSE). Data: ENF-WHU (MIT), GECCO 2018 (CC BY 4.0). ggwave: MIT. Details: [CREDITS.md](CREDITS.md).
