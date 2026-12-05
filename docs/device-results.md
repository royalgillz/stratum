# Device results

The run sheet `docs/rung-test.md`, run by the author on Thu Nov 19 2026 (evening ET) against the live site https://stratum-nine-swart.vercel.app.

Devices:

- Phone: Samsung Galaxy Z Fold 7 (SM-F966U1), Android 17, Chrome 158.0.8127.42.
- Laptop: Windows, Chrome.

"Shipped" means the code on the live site (`src/core` tracker and v3 codec), not the spike code of `docs/spikes.md`.

The gateway lines and phone screens below are quoted as recorded on the Nov 19 and 20 builds. Since wave 3 the gateway
says "Authenticated OK from member N · LIVE" where it said "Verified OK", family packets are called authenticated, not
signed, and live breath counts give only the number.

## Results

| Part | Check | Distance | Result | Notes |
| --- | --- | --- | --- | --- |
| A | GREEN after calibration | 30 cm | Pass | The phone, running the shipped tracker on `/src/phone/` Listen, went CALIBRATING then GREEN as the laptop played judge mode's 90-second story |
| A | AMBER | 30 cm | Pass | Tier times as expected |
| A | RED | 30 cm | Pass | Tier times as expected |
| A | NO HUM after the cut | 30 cm | Pass | NO HUM at about 80 s (the sheet said about 82 s) |
| B | Phone passed on the laptop's report | 30 cm | Pass | The phone received the laptop tab's public "Power cut here" report (inbox shows it, LIVE, public) and passed it on: its Listen tab showed "Passed on 1 message this session" (one relay hop). No third device was set up to hear the relayed copy |
| B | Ledger shows 1 public report | | Not reported | |
| C | Family board row for the other member | not reported | Pass | Laptop tab and phone in one family (words chosen by the author). The laptop tab's "I am OK" (family only) reached the phone's Family board and inbox, LIVE, authenticated with the family key by the shipped codec. See [screenshot](device/device-phone-family-board.png) (the family words are blurred in it: they were the test family's). |
| D | AMBER after about 50 taps | | Pass, in a browser | Age 1 year, cough yes, 50 taps in 60 s gave AMBER (fast is 40 or more), labelled LIVE. Run in the laptop browser, not on the phone |
| D | RED at once on a danger sign | | Pass, in a browser | Ticking Convulsions turned it RED at once. Laptop browser, not the phone. Later the same evening it also passed on the phone, with its medicine request verified by the gateway: see Extra checks |
| E | Judge mode plays end to end | | Pass | On the laptop: the drawn phone went through every tier and the OK arrived in its inbox. The real phone showed NO HUM during E because judge mode was muted, as expected |
| F | OK verified, LIVE on board | 30 cm | Pass | The phone's "I am OK" (family only), a v3 packet authenticated with the family key by the shipped codec, checked by the District 7 gateway on the laptop: "Verified OK from member 232 · LIVE" (now "Authenticated OK"). The LIVE row appeared on "Family board: the demo family" while the run was paused. See [screenshot](device/device-gateway-verified.png). |
| F | OK verified | 1 m | Pass | Same packet and gateway |
| F | OK verified | 3 m | Pass | Same packet and gateway |
| F | Row stays when switching rule | | Pass | The row stayed when switching STRATUM rule and Directorate rule, when playing, and after the week ended |
| G | Fifteen rows, badges, labels (laptop) | | Pass | Fifteen rows with direction, badges and SIMULATED |
| G | Week plays to the end (laptop) | | Pass | The seven-day week played to "Week ended" |
| G | Stress week caption and losses | | Pass | Stress week caption; row 13 worse for STRATUM, row 14 a tie |
| G | Coverage matrix, fifteen cards | | Pass | Fifteen cards, REPLAY on cards 1 and 4, card 9 starts with the 30-day run, card 13 "Directorate better", "Results against us" |
| G | Same pages on the phone, no sideways scroll | | Pass | Same checks on the phone, no sideways scroll |
| H | Installed to the home screen | | Pass | Installed from Chrome's menu; the STRATUM icon appeared on the home screen |
| H | Opens and listens in Airplane mode | | Pass | With Airplane mode on and Wi-Fi off, the icon opened the app and Listen started |

## Extra checks, same evening

| Check | Distance | Result | Notes |
| --- | --- | --- | --- |
| Medicine request by sound | 30 cm | Pass (gateway) | On the phone, Care: age 1, cough yes, Convulsions ticked gave RED; **Request medicine** sent a family NEED that the District 7 gateway verified twice ("Verified NEED from member 232 · LIVE", now "Authenticated NEED"). Since wave 3 a live count gives no tier, and the medicine request is sent only from the scripted fictional count, as the plain Medicine need. The District 7 board did not list it then (it listed OKs only); the board now lists requests, not yet rerun on the phone |

## Second session, Fri Nov 20 2026 (evening ET)

The same phone and laptop, the live site at main `d0a9670`, run sheet Parts I to N.

| Part | Check | Distance | Result | Notes |
| --- | --- | --- | --- | --- |
| I | Quiet room: not "running" | | Pass | The fan was not switched on at first: the Air line stayed on "listening" |
| I | Fan on: "running" | 3 m | Pass | The fan was 3 m from the phone, not 1 m. Detected as running |
| I | Fan off: alert within 5 s | 3 m | Pass | The stop alert came about 5 s after the fan was switched off. The saved fan log (last 300 s) shows RUNNING at 199.2 s, STOPPED at 231.5 s, RUNNING at 248.6 s, STOPPED at 283.2 s |
| I | Talk and noise: no alert | | Not reported | |
| I | Fan off while talking: alert | | Not reported | |
| J | Coughs counted (of 10) | close range | Fail | About 2 of 10 coughs counted, even close to the phone. Preview of branch `air/cough-ready` only; not merged, it stays experimental |
| J | False counts in 5 min of talk, clap, drop | | Not reported | |
| K | OK verified / sent | 30 cm, 1 m, 3 m | Pass | 10 of 10 verified at 1 m and 10 of 10 at 3 m, with no rejects (shipped codec, District 7 gateway); sends at 30 cm were verified too. Gateway log below (one run). From only 10 trials at each distance, the failure rate could still be up to 26% (one-sided 95%, rule of three: 1 - 0.05^(1/n)) |
| K | Clips filmed (A and F) | | Done | `tiers.mp4`: the Fold on Listen during judge mode's story; `send.mp4`: the Fold sending OK and the District 7 board |
| L1 | Tap count: AMBER at about 50 taps | | Pass | AMBER at N = 47, on the phone |
| L1 | Tap count: GREEN at about 30 taps | | Pass | GREEN at N = 35, on the phone |
| L2 | Odds line at AMBER and RED ("no data yet"), gone at GREEN and NO HUM | 30 cm | Pass | "Level 3: no data yet (needs reports from 3 phones)" at AMBER and RED, gone at GREEN and NO HUM |
| L3 | HOLD WATER: 1 sender, unconfirmed | 30 cm | Pass | |
| L3 | HOLD WATER: same window again, still 1 sender | 30 cm | Pass | |
| L3 | HOLD WATER: 2 senders, unconfirmed | 30 cm | Pass | |
| L3 | HOLD WATER: 3 senders, no "unconfirmed" | 30 cm | Pass | Rows read 1, 1, 2 and 3 senders, "unconfirmed" on the first three only |
| L3 | ROUTE: 1 sender, unconfirmed | 30 cm | Pass | |
| L4 | Ledger digest: phone shows the same 12 characters | 30 cm | Pass | Under the STRATUM rule the laptop sent digest fd297d64609f of the SIMULATED STRATUM ledger ("Sent by sound: digest fd297d64609f ..."), and the phone's Family inbox showed "Public ledger digest heard: fd297d64609f, compare with the District 7 screen · packet LIVE, sent 07:27 PM · public". The first try used the Directorate rule, which keeps no measured record (its digest is the empty chain's start), so the page refused to send; the page's message and the run sheet now say STRATUM rule (commit `b1a31eb`). One retry missed only because the phone was open on an older preview build; on the live site the digest was heard at once |
| L5 | Optional: 67% on Ledger and on the Listen line | | Not run | |
| M | Sick report row, 3 people from 1 sender | 30 cm | Pass | "People coughing or sick · level 2, sector A: 1 report from 1 sender, unconfirmed ..." and "Cases heard by sound: 3 people from 1 sender" |
| M | Fan stopped row, 1 sender, unconfirmed | 30 cm | Pass | The fan row on top, the sick row second |
| N | Buzz once at AMBER, three times at RED | 30 cm | Pass | First run: felt but weak at 200 ms pulses. The pulses were lengthened to 500 ms (commit `b1a31eb`); retested the same evening: clearly felt, one buzz at AMBER and three at RED |
| N2 | Alert patterns, repeat every 30 s until Seen, screen flash, screen kept awake | 30 cm | Pass | Nov 20, about 22:45 ET, after commit `7fff19d`: works on the Galaxy Z Fold 7 |

Gateway log, Part K (laptop, District 7): 10 consecutive lines "Verified OK from member 232 · LIVE" (now "Authenticated OK"), 5 s apart, from 6:59:28 pm to 7:00:18 pm, with no rejects.

Also seen: on District 7, at the end of day 7 the clock line ("World time end of day 7 · grid 400.000 Hz, GREEN · Directorate rule, seed 1 · SIMULATED") stops and takes a while to continue. Not investigated.

## Not tested on a device yet: wave 2 (Dec 2 2026)

Everything below shipped after the Nov 19 and 20 runs. Until the founder's run (FT-08) is recorded here, each is "not tested on a device".

| Check | Run sheet | Result |
| --- | --- | --- |
| The new phone shell (app bar, bottom tab bar, Settings sheet, first-run card) on the Galaxy Z Fold 7 inner and cover screens | Part H, Part N | Not tested on a device |
| The alert banner's repeat buzz and flash every 30 s until Seen, on any tab | Part N | Not tested on a device |
| Three short taps for a public HOLD WATER or ROUTE alert (removed in wave 3: public alerts never buzz) | Part L3 | Not to be tested |
| The "STRATUM is not listening" notice with the screen locked, and a tap on it opening the app | Part N | Not tested on a device |
| PAUSED and Resume listening: screen off, a phone call during listening, the microphone permission revoked | Part A | Not tested on a device |
| Judge mode heard at 30 cm after chaptering (Calibrate plays the calibration in real time) | Part A | Not tested on a device |
| District 7's new layout: both maps on the inner screen, stacked on the cover screen | Part G | Not tested on a device |
| The Ready offline chip and the Update prompt on the installed app | Part H | Not tested on a device |

The Nov 20 pass of Part N2 (alert patterns, repeat, flash, wake lock) was on the earlier shell; it stays as recorded above.

## Not tested on a device yet: wave 3 (Dec 2 2026)

Everything below shipped in wave 3. Until the founder's run (FT-09, run sheet Part O) is recorded here, each is "not
tested on a device".

| Check | Run sheet | Result |
| --- | --- | --- |
| Send wording ("Sending ...", then "Played your OK out loud ...") and the gateway's "Authenticated OK", at 1 m and 3 m | O1 | Not tested on a device |
| The self-hear line: volume up, volume at zero, Bluetooth audio, not listening | O2 | Not tested on a device |
| "Heard relayed (not verified)" with a second device on Pass on; "Heard by N family phones" from a tapped reply | O3 | Not tested on a device |
| Pass on Off on a fresh install; no sound of its own under Off or Receive only | O4 | Not tested on a device |
| The TalkBack 10-send test: "Sending" before the tones, nothing during them, each send authenticated | O5 | Not tested on a device |
| Wipe (Remove everything) and the PIN on the Galaxy Z Fold 7 | O6 | Not tested on a device |
| Family keys at rest after a reload and after a browser restart on Android Chrome | O6 | Not tested on a device |
| Copy of the family words on Android | O6 | Not tested on a device |
| The words' group label and Read the words again with TalkBack | O6, O7 | Not tested on a device |
| A TalkBack pass over every tab | O7 | Not tested on a device |
| The sent buzz (300 ms) and the count-end buzz (300, 200, 300 ms) told apart from the alert patterns | O7 | Not tested on a device |
| The Listen tier card, Do now, Why, the strip and Your level at 30 cm | O8 | Not tested on a device |
| Breath Count's counter-only card on a live count | L1 | Not tested on a device |
| The heard-packet log CSV after the K4 run | O9 (FT-26) | Not tested on a device |

## Not tested on a device yet: wave 4 (Dec 5 2026)

Everything below shipped in wave 4 and passes in browsers only. Until the founder's runs (FT-39a and FT-39b, run sheet
Part Q) are recorded here, each is "not tested on a device", and every iPhone line is not yet tested on an iPhone.

| Check | Run sheet | Result |
| --- | --- | --- |
| District 7's 3D view on the Fold 7's cover and inner screens: fits, turns, Map comes back | Q1 (FT-39a) | Not tested on a device |
| Setup "Before the next cut" on one phone, every step skipped, then run again from Settings | Q2 (FT-39a) | Not tested on a device |
| "Power line heard" near a charger, and "Power looks off" after unplugging (research log CSV) | Q3 (FT-39a) | Not tested on a device |
| A placeholder clip, then a send, heard by the laptop at 1 m | Q4 (FT-39a) | Not tested on a device |
| Setup end to end on two phones: joining a site by words and by numbers, a family, the second-phone test | Q5 (FT-39b) | Not tested on a device |
| A site request on the staff board at its place, the family copy only on the family phone, the forgeability line on both screens | Q6 (FT-39b) | Not tested on a device |
| High-risk mode: a short press arms, a 1 s hold sends, no log kept | Q7 (FT-39b) | Not tested on a device |
| A clip and Read aloud on the iPhone (Home Screen app) with Silent on and off, listening on | Q8 (FT-39b) | Not yet tested on an iPhone |
| The power line monitor beside a reference meter on 3 or more phones | FT-10 | Not tested on a device |
| The neutral name and icon after adding the field build to the Home Screen | none yet | Not tested on a device |

## iPhone: not tested on a device yet (wave 3i, Dec 3 2026)

Since wave 3i the phone app is meant to run on an iPhone in two ways: in a Safari tab, and as the Home Screen app
(Safari, Share, Add to Home Screen), on iOS 16.4 or later. No iPhone has run STRATUM. Each cell below says what we
expect on that target, from Apple's and WebKit's documentation, WebKit bug reports and the code; none of it has been
seen on a device. Every cell stays "Not tested on a device" until the founder's iPhone run (FT-25, run sheet Part P) is
recorded here. There is no native iPhone app yet: its column waits for the native iOS spike (FT-42) and is not part of
FT-25.

The WebKit e2e projects (`iphone`, `iphone-se`, `ipad`) run Playwright's WebKit on Windows and, in CI, on macOS. That is
Safari's engine at iPhone and iPad sizes, not an iPhone: it has no Silent switch, no audio route, no Home Screen
storage and no VoiceOver, so a pass there is a browser result, never a device result.

Wave 3i also changed three things on every browser, Android included; each is not tested on a device either: the
Settings sheet keeps keyboard focus inside where Tab skips links, the Update prompt waits for the offline worker and
checks again when the app comes back on screen, and District 7's **Jump to the cut** lands with both maps in view on
a phone.

**Listen**

| Feature | Safari tab | Home Screen app | Native app | Run sheet |
| --- | --- | --- | --- | --- |
| The microphone opens with the screen on | Not tested on a device. Expected to open after Allow | Not tested on a device. Expected to open; iOS may ask again at each launch | Not tested on a device (no app yet) | P: A1, C2 |
| The Hollow's hum heard and tracked | Not tested on a device. Unknown: a web page's microphone on an iPhone stays in a mode tuned for voice | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: A3, F |
| Fan watch quiet level | Not tested on a device. Unknown: the quiet level was set on an Android phone | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: A2 |
| The measured sample rate and the rate warning | Not tested on a device. Expected near 44,100 or 48,000 samples a second, with no warning | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: A3 (the CSV's first line) |
| PAUSED, the listening log and the readings log | Not tested on a device. Expected: PAUSED and a log line when the microphone stops; open whether a muted microphone sends silent blocks or none | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: A6, A7, C4 |
| Listening with the screen locked | Not tested on a device. Unknown: a tab may keep listening; Listen says so | Not tested on a device. Expected to stop, with PAUSED and a log line on return | Not tested on a device (no app yet; the native spike decides) | P: A6, C4 |
| The screen kept on while listening | Not tested on a device. Expected to stay on | Not tested on a device. Listen says to set Auto-Lock to Never; the wake lock exists from iOS 18.4 only | Not tested on a device (no app yet) | P: A5, C5, G |
| CSV exports through the share sheet (listening, fan, readings and heard-packet logs) | Not tested on a device. Expected to open the share sheet | Not tested on a device. Expected to open the share sheet | Not tested on a device (no app yet) | P: C8 |

**Messages**

| Feature | Safari tab | Home Screen app | Native app | Run sheet |
| --- | --- | --- | --- | --- |
| A send while listening: the microphone closes, the message plays as playback from the loudspeaker, the microphone reopens | Not tested on a device. Expected at full level with no new microphone prompt and no PAUSED | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B1, B2 |
| A send with Silent mode on | Not tested on a device. Expected to play from iOS 17; unknown on iOS 16.4 to 16.x | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B3, B4, B5 |
| A packet heard and decoded by the iPhone | Not tested on a device. Unknown (ggwave reads 4,096-sample frames at 44.1 kHz; unit tests only) | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B7 |
| Pass on: each relay closes the microphone and is logged as sending, never as a gap | Not tested on a device | Not tested on a device | Not tested on a device (no app yet) | P: B10 |
| The self-hear line | Not tested on a device. Expected to say "not checked": the microphone is closed while the phone plays | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B2 |
| Bluetooth earbuds connected | Not tested on a device. Expected: sound and microphone move to the earbuds and Listen warns | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B6 |

**Family and protection**

| Feature | Safari tab | Home Screen app | Native app | Run sheet |
| --- | --- | --- | --- | --- |
| Create and join a family | Not tested on a device. Expected to work, but Safari deletes the family after 7 days of use without a tap in STRATUM | Not tested on a device. Expected to keep the family, in a copy separate from the tab's | Not tested on a device (no app yet) | P: S0, C1, C2 |
| Family keys after a restart, offline | Not tested on a device. Expected to be lost with the 7-day deletion | Not tested on a device. Expected to survive | Not tested on a device (no app yet) | P: C7 |
| "Kept" or "Not kept for sure" in About after a join | Not tested on a device | Not tested on a device | Not tested on a device (no app yet) | P: A8, C3 |
| Remove everything | Not tested on a device. Expected to clear the tab's copy only | Not tested on a device. Expected to clear the app's copy only | Not tested on a device (no app yet) | P: C9 |
| PIN and Copy of the family words | Not tested on a device. Expected to work | Not tested on a device. As the tab | Not tested on a device (no app yet) | none |

**Alerts, the notice and the app shell**

| Feature | Safari tab | Home Screen app | Native app | Run sheet |
| --- | --- | --- | --- | --- |
| Alerts with no buzz: flash, banner and spoken line; Settings offers Alert sound (off by default) | Not tested on a device. Expected: no buzz on any iPhone browser | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B8 |
| Alert sound tones, Silent mode on and off; a neighbour's phone ignores them | Not tested on a device. Expected to play from iOS 17 | Not tested on a device. As the tab | Not tested on a device (no app yet) | P: B8, B9, B12 |
| The "STRATUM is not listening" notice, and a tap on it | Not tested on a device. None in a tab: Settings says it needs the Home Screen app | Not tested on a device. Expected with no buzz; open whether it is posted in time and whether a tap opens STRATUM (the log records when it was posted) | Not tested on a device (no app yet) | P: A8, C3, C4 |
| The Update prompt | Not tested on a device. Expected on the first visit after a deploy | Not tested on a device. Expected when the app comes back on screen | Not tested on a device (no app yet) | P: C10 |
| Offline (Airplane mode) | Not tested on a device. Expected until the 7-day deletion | Not tested on a device. Expected to open and work | Not tested on a device (no app yet) | P: C6, C7 |
| The Add to Home Screen card and Settings row | Not tested on a device. Expected in a tab only | Not tested on a device. Expected to be gone | n/a | P: C1 |
| Layout: the tab bar above Safari's toolbar, the last Settings row, the send status after a send | Not tested on a device. Unknown with each of Safari's tab layouts | Not tested on a device. Expected to fit | Not tested on a device (no app yet) | P: E |
| VoiceOver: RED interrupting, focus after a tap, the Settings sheet, arrivals read once | Not tested on a device | Not tested on a device | Not tested on a device (no app yet) | P: D1 to D8 |
| Breath Count with Alert sound: two short tones at the end; the medicine request in Silent mode | Not tested on a device | Not tested on a device | Not tested on a device (no app yet) | P: B9, D5 |

**Web pages on an iPhone** (none of them is in the native app)

| Feature | Safari tab | Home Screen app | Native app | Run sheet |
| --- | --- | --- | --- | --- |
| Judge mode's hum with Silent mode on, heard by a listening Fold 7 | Not tested on a device. Expected to play as playback | n/a | n/a | P: B11 |
| Judge mode Pause and District 7 Glossary: where focus lands after a tap | Not tested on a device | n/a | n/a | P: D7 |
| District 7, **Jump to the cut**: both maps in view | Not tested on a device | n/a | n/a | P: E |
| District 7 gateway on an iPhone or iPad | Not tested on a device. It says to use a laptop: an iPhone plays the digest quietly while it listens | n/a | n/a | none |
| District 7 gateway on a Mac, in Safari and in Chrome | Not tested on a device (optional) | n/a | n/a | P: H |
| Home, evidence and coverage pages | Not tested on a device. Expected to work (they pass in WebKit at iPhone sizes) | n/a | n/a | none |

## Not run on a device

- A third device hearing a relayed copy (wave 3: Part O3).
- The fan-stop alert with talk and noise near the phone, and a stop while someone talks (run sheet Part I steps 6 and 7): not reported.
- Real odds on Listen (Part L5, optional): not run.
- The cough counter's false counts during talk (Part J): not reported; the counter failed its coughs check.
