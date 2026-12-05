# Release notes

What changed in STRATUM, newest first. Live site: https://stratum-nine-swart.vercel.app

## 2026-12-05: Shelter mode and the staff board

STRATUM now has a mode for a real place, a board for shelter staff and a practice page for training. All of it is
tested in browsers only: not yet tested on a device and not yet tested on an iPhone. The run sheet for both is
[Part Q](rung-test.md). Every decision below was answered by the maker (D-31 on Dec 3; D-02, D-03, D-10, D-11, D-12,
D-18, D-19, D-25 (a) and D-26 on Dec 4, each recommendation accepted); none is a default.

- **Two modes.** The first open asks "Set up for a real place" or "Try the Hollow demo" (D-02); Settings switches
  between them. The field build, made for partners to host, has shelter mode only and leaves the demo, District 7 and
  judge mode out (D-18). Shelter mode shows the same rule as the Hollow's LIVE, REPLAY and SIMULATED chips in plain
  words, such as "measured on this phone" (D-03), and has four tabs: Family, Report, Listen and Care.
- **Before the next cut.** A setup flow walks through joining the site, the family words, a meeting place, what to
  know before relying on the app, alerts, an optional PIN and a test with a second phone. Every step can be skipped,
  and Settings runs it again.
- **Places are optional.** A report can say "Place not given". In shelter mode places have names: the site's, typed by
  staff, and the family's own.
- **The site code** (D-25 (a)). Staff make a site code on the board: six words, or their numbers, with the number of
  places. A phone that joins can send a need to the family, to shelter staff or to both. Staff read only what is sent
  to them. Anyone with the site code can read those requests and send false ones, and both screens say so. **Use
  another site code** replaces a code that may have leaked.
- **High-risk mode** (D-26), offered in setup and in Settings: receive only, no logs, and every send, the Family
  replies and Care's request included, needs a 1 s hold or a second press.
- **No public alerts in shelter mode** (D-10): the phone and the board show no public HOLD WATER or ROUTE alert until
  trusted senders can sign them. Report in shelter mode offers OK, the replies and each need and problem.
- **A neutral name and icon** (D-19), in the field build only, once the app is added to the Home Screen again. The
  field build is checked for any of the Hollow's story words before it ships.
- **The family words as numbers.** The six words also show as six numbers, for a phone where typing the words is
  hard, and a family can join by words, numbers or both, in any script's digits (D-11). The phone reads the same code
  in Spanish words but does not offer Spanish yet.
- **Languages.** Settings has a Language section. It offers English only until a translation has been reviewed by a
  native speaker (D-12); the Ukrainian, Arabic and Spanish files exist and are empty. Pages laid out right to left
  mirror, and names and times keep their order there. Every phone string now comes from one string layer (English
  unchanged).
- **The power line monitor.** In shelter mode Listen looks for the mains hum, 50 or 60 Hz, and says "Power line heard:
  50.01 Hz" with how it was measured, or "I can't hear the power line". It is research only and never warns, until a test beside a reference
  meter. Where the browser says the phone stopped charging as the hum went, it asks whether the power looks off and
  prefills a "Power cut here" report to check and send. Research mode (off by default) keeps a per-second log with
  marks for 30 days at most, saved as a CSV.
- **Care in shelter mode** is the breath counter alone. Each step can play a clip, once recorded clips are bundled;
  today's are a short placeholder tone.
- **Alerts you can hear.** Alerts carry icons, a **Read aloud** button and a Voice section in Settings. The phone's own
  voice (off unless turned on) can read an alert, and setup asks whether a spoken alert may start by itself.
- **Messages show their picture.** Each message shows its codebook picture, and a report at place 0 reads "Place not
  given".
- **The staff board** (`/src/board/`): the site code as words and numbers, each place named, site requests ranked
  most urgent first, public reports counted with their one-source and STALE flags, "2 messages" on a row heard twice,
  and the lists saved as a CSV labelled LIVE. It keeps nothing in the browser. Its Listen now opens the microphone.
- **The trainer demo** (`/src/board/trainer.html`): two phones side by side and an eight-step script for a 10-minute
  practice. Messages pass inside the page, marked "simulated, not heard"; nothing is played or kept.
- **For partners.** A release zip to host on the partner's own server, the [partner pack](partner-pack/README.md)
  (data flow, retention table, DPIA template, lawful-basis notes, do-no-harm checklist, harm report, incident
  procedure, notice template, hosting), an English picture guide and [shelter-mode.md](shelter-mode.md).
- **District 7 you can check.** A **Map | 3D** switch draws the same moment in 3D from four fixed views (Turn left and
  Turn right, Q and E, or a drag); the map stays the default and the record. **Verify**, **Tamper one entry** and
  **Reset** check a copy of the shown rule's ledger, and a receipt shows once the digest has played by sound. Case
  cards set "Directorate says" beside what was measured, a packet inspector splits each heard packet into its fields and says what a listener without the words can read, and
  a report with no place given counts in its claim's total line. `node scripts/verify-ledger.mjs` checks a ledger file
  with Node alone. At 1366 x 768 the control bar stays on one row while the week plays.
- **At 200% zoom** on a phone, a long alert banner lets its first lines scroll away so **Read aloud** and **Seen** stay
  above the tab bar.
- **Corrected.** An earlier entry said phones would switch to sending packet v4 once most of them can read it. They
  switch only after a v4 retest on devices and the maker's explicit yes, and that entry now says so.
- **For contributors.** CI runs the full ten-project end-to-end suite and the evidence check on every `wave*/all`
  push (D-31). New: `npm run build:field`, `npm run release:zip`, the `?lang=pseudo` and `?lang=pseudo-rtl` seams, a
  translator file from `node scripts/strings.mjs`, and an [accessibility self-audit](accessibility-audit.md) against
  WCAG 2.1 AA with a draft EN 301 549 statement.

## 2026-12-03: iPhone

The phone app is now meant to work on an iPhone or iPad: in Safari, and as the Home Screen app (Safari, Share, Add to
Home Screen), on iOS 16.4 or later. None of it has run on an iPhone yet; the iPhone run sheet is
[Part P](rung-test.md), and every iPhone line in the app says "not yet tested on an iPhone" until it is done. Android
and computers work as before, apart from three fixes that help every browser (the last item).

- **The iPhone as a web target** (D-27, default, reversible). The Home Screen app is the way to use STRATUM on an
  iPhone, and a Safari tab is for trying it. The floor is iOS 16.4; sound through the Silent switch needs iOS 17. A
  native iPhone app comes only if a test of one shows it can listen with the screen locked.
- **Sends you can hear.** On an iPhone the microphone closes for each sound the phone plays (a send, a message passed
  on, an alert tone), the sound plays as playback, meant to come from the loudspeaker at full level and through the
  Silent switch on iOS 17 and later, and the microphone opens again. Listen stays on "Listening", and the listening
  log notes "playing a message (microphone closed on purpose)", never a gap. A RED held through a send stays RED. The
  first tap is enough to start sound. The self-hear line says "not checked" there, since the microphone is closed.
- **Alerts without a buzz.** No iPhone browser can vibrate. Settings, **Listen and alerts** says so and offers **Alert
  sound**: each buzz rhythm played as a short tone at 1,780 Hz, where a neighbour's phone reads no hum, fan or message
  from it. It is off by default, and RED and a fan stop sound again every 30 s until **Seen**, as their buzz does
  (default, reversible). Never in Receive only, never for a public alert. "What will I feel?" says what an iPhone does
  instead: the flash, the banner, a screen reader's line, and the tone if chosen. Care's end-of-count tones follow the
  same setting.
- **Listen says what an iPhone does.** In the Home Screen app: listening stops when you lock the screen or leave
  STRATUM, and says PAUSED when you come back. In a Safari tab: Safari may keep listening with the screen locked. Where
  the screen may lock, a line says to set Auto-Lock to Never while listening. Lines also come up for Bluetooth
  earbuds, a microphone whose real rate is more than 1% off what it reports, a browser that does not give the page the
  microphone ("open this page in Safari"), a microphone refused after it had opened ("close STRATUM fully and open it
  again"), and software too old to send or hear messages.
- **Add to Home Screen.** In a Safari tab the first-run card and a Settings row say how (Share, then Add to Home
  Screen) and why: Safari deletes what STRATUM keeps after 7 days of Safari use without a tap in it; only the Home
  Screen app can show a notice when listening stops; and the Home Screen app keeps its own copy, so join your family
  there. Family's Create and Join say "Add to Home Screen first, so the family is kept", the Ready offline chip adds
  "while you open STRATUM and tap in it at least once a week", and the not-listening notice says it needs the Home
  Screen app. After a join the app asks the browser to keep its storage, and About shows the answer. Remove
  everything says that Safari and the Home Screen app keep separate copies.
- **Logs for device tests.** The listening log, the fan log and a new readings log (Settings, **Listen and alerts**,
  **Save readings**: the last 10 minutes, one row a second, kept in memory only) each start with a line saying how
  the file was made. On an iPhone every log, the heard-packet log too, opens the share sheet (Save to Files); on
  Android and computers they download as before. The listening log also notes when the not-listening notice was
  posted.
- **The web pages.** The home page and judge mode name the iPhone (Safari, iOS 16.4 or later; not yet tested on an
  iPhone) beside Android in Chrome. Judge mode's hum starts inside the tap and plays as playback, so Silent mode
  should no longer mute it while its meter moves. District 7's hum and ledger digest do the same unless the gateway is
  listening; **Listen for phones** starts sound inside the tap; on an iPhone or iPad the gateway tile says to use a
  laptop, since an iPhone plays the digest quietly while it listens. Judge mode and District 7 focus the button you
  tap, as they do with a key.
- **Fixes for every browser.** The Settings sheet keeps keyboard focus inside where Tab skips links; the Update
  prompt waits for the offline copy's worker (a first visit could miss it) and checks for a new version each time the
  app comes back on screen; District 7's **Jump to the cut** lands with both maps in view on a phone. A tap on a
  Family button or on **Seen** moves focus as a key does. "Not sent" reasons now end "Try again.".
- **For contributors.** The browser tests also run in WebKit, Safari's engine, at iPhone 17, iPhone SE and iPad Mini
  sizes (on Windows locally, on macOS in CI): WebKit, not an iPhone, so no device result. A new
  `src/shared/platform.ts` asks the browser what it can do, never the user agent.

## 2026-12-02: Safe to hand out

None of this is tested on a device yet; the run sheet for it is [Part O](rung-test.md).

- **Sending says only what happened.** After a send the phone says "Played your OK out loud at 14:05. Family phones within a few metres that are listening will get it.", never "sent to your family" or "delivered", and buzzes once (300 ms) when the sound ends. Screen readers hear "Sending" about a second before the tones and nothing while they play. Another phone hearing it shows only as "Heard relayed, 1 hop (not verified)", when a neighbour passes it on, or "Heard by 2 family phones", when family members tap **Heard you** or **On my way** on their board. There are no automatic receipts (default, reversible). While listening, the phone can also say whether it heard its own send ("Your phone heard its own send."), and says plainly that this is not delivery.
- **Pass on is off on a new phone.** Settings has a new **Sending and passing on** section: the statement that every send and pass-on is played out loud and can be traced to where the phone is, Pass on (Off, On or Receive only), the self-hear check, and a log of packets heard (time, type, key set, hops and why a packet was turned away; never another family's message) that downloads as a CSV file for device tests. While the phone passes a message on, a line under the alert banner says "Passing on a message (playing sound)" on every tab.
- **One send queue.** Everything the phone plays, its own sends and messages it passes on, waits in one queue: alerts and needs first, then OK, then the rest; at most 8, and an OK that waits 30 s moves up. The status says how many messages go first, or that a message was not sent because more urgent ones filled the queue. Public messages now carry a member number that changes every day, so they are not linked across days by that number. A burst of damaged packets puts "Channel noisy or under attack" on the banner.
- **Report, redesigned.** "I am OK" across the top, level and sector as buttons the phone remembers, then Needs, Problems here and Public alerts as three cards; public alerts in a red outline that says anyone can send one, so others see it as unverified. The confirm is a sheet that says sending cannot be called back and hints at volume, silent mode, Bluetooth and hearing aids. A suggested report is shown to check and is never sent without a tap.
- **Family.** A new family starts from a Create or Join card. The six words show once, as one group, with Copy, Read the words again and Hide; after that only behind Show family words while the app is open, unless you turn on "Keep the words on this phone" (off by default, reversible). The family keys are now kept as keys no script can read back, so the app still works after a reload without keeping the words. A phone updated from an earlier build keeps its family but not its words. The board shows the person first, "sent 14:02, arrived 14:05", "Authenticated to the family", and Heard you and On my way buttons. Public alerts read "unverified: anyone can send this" and "heard from 3 phones (can be faked)", and messages passed on read "passed on 2 times (not verified)". Leave family sits at the bottom with a confirm and now forgets the member number and nicknames too.
- **Protect this phone.** In Settings: **Remove everything STRATUM keeps on this phone**, one tap and a confirm, which works even while locked; and an optional PIN that hides the words, the board, messages and the alert history and locks the settings, but never blocks alerts or sending (D-08, default, reversible). It is a screen lock only: it does not encrypt. After three wrong tries in a row, the next try waits 5 s, doubling up to 15 minutes.
- **What the phone keeps.** Settings, About now holds the [privacy notice](privacy.md): what leaves the phone (only sound), that the microphone is never recorded, and every item the phone keeps with how long. Each has a maximum age, and a sweep when the app opens and every hour deletes anything older. The messages heard, the board and the alert history live in memory only. Maker and contact: "the STRATUM project", with harm and security reports through GitHub's private reporting (D-13, default, reversible).
- **Listen, as an instrument.** A tier card with the tier word and its shape, a plain state ("Power may go soon"), a **Do now** line for each state, a needle gauge, a 5-minute strip of the hum (dashed at 50 and 150 mHz below normal) and a Why line. **Your level** sums up the hum, your level's cut odds, the fan and a family need, and is never Safe while the phone is not listening, calibrating or hearing no hum. Start and Stop are one button.
- **Calmer alerts.** A way down (RED to AMBER, back to GREEN, a fan running again) is said calmly and never buzzed. Public alerts show on the banner and are said, but never buzz: anyone can send one. A family need stays on the banner. A breath count buzzes twice when it ends. Settings has **Listen and alerts**: Vibrate on alerts, "What will I feel?" with each buzz, and the fan test log (moved from Listen).
- **Odds** (the tab was called Ledger): six level rows with a bar and a percentage, your level tinted, AMBER or RED to choose, and the reports heard with Worse, Better or Cleared and "not re-heard for 12 min".
- **Breath Count is a counter.** Every live count gives only "38 breaths in 60 s. Compare with your chart.", with no colour and no advice, on a count ring with the timer and Stop held at the top. The WHO chart's colours appear only on "Try Ana's count (fictional)", a scripted count labelled SIMULATED (D-16, default, reversible); its medicine request says who gets it before the button and plays the plain Medicine request out loud, with no count or colour.
- **Times in your language.** Times on the phone follow the app's language setting, and every phone string sits in one catalogue per screen, ready for translation.
- **The packet, explained.** A new [packet anatomy page](packet.md) walks through all 25 bytes with a worked example. Packet version 4 is designed, not built: AES-CTR with an 8-byte HMAC, the type inside the encryption, day keys that roll forward, a slower key derivation and eight words for new families; phones switch to sending it only after a v4 retest on devices and the maker's explicit yes (D-06). The device bench page that will set its key-derivation cost runs on the phone itself (results pending).
- **District 7's gateway says why.** Each packet heard is listed as authenticated (family) or unverified (public), each reject with its reason, requests ranked most urgent first with how long each has waited, and reports counted by senders per day, with "1 of 3 senders", a one-source flag, and STALE ("last heard 11:02", "at least 2") after 60 minutes with nothing newer. A tapped reply is logged, not added to the board, and a place off the map is rejected.
- **Passing on, rate-limited.** A phone or a District 7 node passes on at most 5 public or unknown messages a minute, and a grid alert is passed on like any public message, whatever the phone's own hum reading. In District 7 every relay is a stranger's phone, so this slows family messages too: messages delivered within 60 min, seven-day week, STRATUM fell from 48% to 36%, mean hours until status known rose from 2.2 to 2.6, and the 30-day figure fell from 0.88 to 0.85 (SIMULATED, 20 seeds). No parameter was tuned to win the old figures back.

## 2026-12-02: One look, safe front door

- **One look.** Every page and the phone app now share one set of colours, type sizes, spacing and icons, and the same source labels: LIVE filled, REPLAY outlined, SIMULATED dashed. A new mark (strata bars with a hum wave) is the icon, the favicon and the link preview. A site bar on every web page links Home, Story, District 7, Evidence, Phone app and GitHub (a Pages menu on phones).
- **Home page.** One screen: "Tell your family you are OK, with no network.", one line on the real situations and the Hollow as a fictional demo city, and three ways in (Watch the 90-second story, Open the phone app, See the evidence). A drawn phone loops GREEN, AMBER, RED and an arriving OK (SIMULATED); it holds still under reduced motion, rests while the page is hidden, and stops for good at the first key press, touch or focus move. The phone test on a real phone (LIVE) comes before any simulated number; the stress-week loss is a tile the same size as the two wins; ablation bars show what each engine adds. The phone app is a QR code from 640 px wide and an Open the app button below. A footer names the maker, the contact route, private security reporting, the licence and the source.
- **Phone app.** An app bar (the tab's name, a Ready offline chip once every file is saved, Settings) and the five tabs as icons with labels along the bottom, at least 48 px tall, wrapping to two rows at 200% zoom. A short "New here?" card on first open. Settings holds night colours, an optional readable font (Atkinson Hyperlegible, offered while the app is in a Latin-script language), the not-listening notice, this session's alerts and About (version, build, the offline copy, requests that left the site, the label legend). NO HUM reads "○ NO HUM" in grey. Label chips are at least 14 px, and the send status shrinks to one line a few seconds after each change.
- **Alerts on every tab.** One banner under the app bar carries AMBER, RED and a fan stop on whichever tab is open, and stays until **Seen**; RED and a fan stop buzz and flash again every 30 s until then. An alert that ended unseen stays as a line ("RED 1:05 to 1:06, not seen"); a pause ends every open alert and says so. Each alert has its own buzz, and public HOLD WATER and ROUTE alerts now have three short taps. A screen reader hears each thing once, person and message first ("Member 42: I am OK. Level 5, sector B. Arrived 14:05."), and a tier only once it has held for 3 s. The Family tab shows a count of new messages.
- **"STRATUM is not listening."** Turned on in Settings after a plain explanation, a notice with its own buzz appears when the page is hidden while listening, and a tap brings the app back. Not tested on a device yet.
- **No silent updates.** The app runs from the build saved on the phone. A new version downloads and waits: "New version ready: Update" switches only when you tap it (or once every STRATUM tab has closed). A first visit is taken over by the saved build at once, so it works offline straight away (default, reversible).
- **Judge mode.** The drawn phone is on screen at load, built from the same tier card and hum gauge as the app, with the simulated grid beside the tracker's reading. A sticky bar holds Play and Pause, Restart, Sound (with a level meter) and six jump points; the story runs as five steps (GREEN, AMBER, RED, Cut, OK arrives), each started by the real tracker's reading or the decoded OK. Play fast-forwards the 30 s calibration and says so; Calibrate plays it in real time for a listening phone. A caption says a real phone also buzzes and flashes at AMBER (Galaxy Z Fold 7, LIVE), and one invites you to switch on Airplane mode mid-story. It ends on a receipt of what the run produced (AMBER 17 s and RED 4.5 s before the cut, NO HUM 2 s after, 1 OK decoded from 25 bytes, SIMULATED), what is still missing, and Next: the evidence. It prints cleanly.
- **District 7.** Both rules drawn side by side at the same world moment, with a surface strip, rock that darkens with depth and the lift shaft; squares print text only when something is wrong. A timeline (arrows step an hour, Page Up and Page Down jump between marks, Home and End), **Jump to the cut** and **Jump to the first difference**. People at risk per rule above each map: the people in sectors below the life floor or above the heat limit (SIMULATED). Tiles for the grid tier, dark or trimmed sectors and unsafe water (SIMULATED), and for what the page heard by sound (LIVE). Step 1 h, a time-lapse speed (real-time acts stay at 1x), a glossary, a panel for one level under both rules, level names and sector notes. Results, Ledger and Phones in this room are tabs, with a lead sentence, "N of 15 scored so far" and a Try this list. The week plays on its own when the page opens, never under reduced motion, and any key, tap or focus move stops it.
- **Evidence page.** A summary strip, LIVE and REPLAY tiles that say what each result is used for and what goes against us, a sticky section nav, the dumbbells as the glance (with Show as a table), Results against us as a panel of equal weight, the fifteen problems grouped under Hear, Prove, Pass on and Share fairly with the brief quoted and "On screen", and "How the rule works" on small numbers computed by the real rule. Every all-success count now says how high the failure rate could still be: from only 10 trials, up to 26%.
- **Safe front door.** Every page carries a Content-Security-Policy, so nothing injected into a page runs and a page can fetch only from its own site; the build adjusts two start-up helpers of the sound modem so it runs under the policy. Spike pages no longer ship. A release guard stops a build that holds keys, `.env` files or local-only files. A [security policy](../SECURITY.md) says how to report a problem privately.
- **For contributors.** A [contributing guide](../CONTRIBUTING.md) and [phone testing guide](phone-testing.md). `npm test` is fast again (the slow checked runs moved to `npm run test:slow`); the headline numbers in the README, the home page, judge mode and the coverage table are checked against the evidence files by a test; `npm run evidence:check` regenerates every evidence file and fails on any byte difference; every tracked text file is checked for em-dashes.
- **Corrected.** An old planning note said a sound model counts coughs. There is none: the cough counter was dropped after its phone test, and the fan-stop alert is a level filter.
- Defaults taken while the maker's decisions are open (default, reversible): security reports go through GitHub's private reporting until a security address is named, and the footer names the maker by the GitHub account.

## 2026-12-02: Honest listening

- When the phone cannot hear, the Listen tab now says so: **PAUSED: not listening**, with the time it stopped and the reason (screen off or app in background, microphone silenced or stopped, or sound interrupted by a call or the browser), and the button becomes **Resume listening**. The fan line pauses too. It no longer shows NO HUM for a microphone the phone has silenced: 2 s of digital silence pauses listening and is held back from the hum tracker. A shorter dropout still reaches the tracker and can read as NO HUM.
- A paused phone does not pass grid alerts on: it has not heard the room, so it cannot vouch for one. While the page is hidden, a device that still gets sound (a laptop, for one) keeps decoding and passing on other messages.
- When listening starts again, a line says what was missed, for example "Listening stopped 21:04, resumed 21:30 (26 min not heard)", until it has been on screen for a minute or is tapped.
- New: a **Listening log** on the Listen tab keeps the last 20 of these gaps on the phone and saves them as a CSV file. Nothing is uploaded.
- Lighter while listening: microphone sound now reaches the app in 23 blocks a second instead of 375, with the same sound in the same order. In Chrome on a laptop this cut the page's main-thread work while listening by 35 to 63% over three runs; not yet measured on a phone.

## 2026-12-02: A clearer front door

- The README is now a product page: one sentence on what STRATUM does, the 90-second story and the phone app one click away, the headline comparison as a picture with the stress-week loss under it, how it works in three steps (each ending with one real figure and its label), an architecture diagram, the fifteen problems in five groups, and a table of what is real.
- The README reads in order of need: the timed 3-minute tour comes right after the headline comparison, and the 60-second offline check, the two-phone test, what keeps working when the network, the gateway, a battery or the power fails, the troubleshooting table, how to reproduce the evidence and the project layout each fold open on a click.
- New pictures in `docs/media`: a 10-second loop of judge mode that opens on GREEN (the phone hears the grid sag, warns AMBER, then RED, and a family OK arrives in its inbox, encoded and decoded by the real codec) and a still of its RED moment; a two-bar comparison with the Directorate's rule in light and dark (worst-off tenth: need met, 66% against 85%; power cuts warned 10 min ahead, 0% against 40%; SIMULATED, 20 seeds, with the stress-week loss beside it); five explainer cards (hear, pass on, care, prove, share fairly), each with one real figure and its label; and a matching icon set that shows on light and dark pages. The gateway screenshot no longer has a text selection over it.
- New: a [threat model](threat-model.md) that says what a listener or a forger can and cannot do with the sound packets, and what a seized phone gives away. It also says that the site loads from its host on every visit with network, and that the words of the family used in the device tests are public.
- New: [credits](../CREDITS.md) for every library, dataset and tool, with licences, and a public [roadmap](../ROADMAP.md).
- Corrected: the [limits](limits.md) no longer say the app wakes the microphone in short bursts during a cut, which it does not do. They now say that listening stops when the screen is off and that a phone that was off misses what was sent meanwhile. The relay design no longer says the app stops hum tracking during a cut.
