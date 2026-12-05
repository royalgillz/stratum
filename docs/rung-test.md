# Rung test: rungs 1 to 4

One Android phone and one laptop, in a quiet room. About 50 minutes. Each part says which rung it
checks. Do them in order: later parts reuse the setup of earlier ones.

Parts A to N were first run on the Nov 19 and 20 builds (results at the end); their steps follow today's screens.
Part O is the wave 3 run sheet (founder task FT-09): sending, passing on, protection and TalkBack. Part P is the
iPhone run sheet (founder task FT-25): an iPhone beside the Fold 7, in a Safari tab and as the Home Screen app. Part Q
is the wave 4 run sheet: shelter mode, the site code, the staff board and the 3D view, first on the Fold 7 alone
(FT-39a), then with a second phone and the iPhone (FT-39b).

Site: `https://stratum-nine-swart.vercel.app` (all links below start with it).

## Setup

1. Laptop: Chrome, volume about 70%, speakers on (no headphones).
2. Phone: Chrome, media volume about 70%, Do Not Disturb on, so notifications do not make sound.
3. Put the phone on the table, screen up, about 30 cm from the laptop speaker, with the phone's
   bottom edge (its microphone) facing the laptop.

## Part A (rung 1, hear): the phone hears the grid sag

1. Laptop: open `/src/district/judge.html`.
2. Phone: open `/src/phone/`.
3. Phone: tap the **Listen** tab (the tabs are along the bottom), then **Start listening**. If a card "New here?" is
   on the screen, tap **Got it** first. If Chrome asks, tap **Allow** for the microphone.
4. Laptop: press **Calibrate** (the first jump point on the story's control bar) with **Sound** pressed. Calibrate plays the 30 s calibration in real time, while **Play** fast-forwards it, which a listening phone cannot follow.
5. Watch the phone. Do not move it. Expected, roughly:
   - 0 to 30 s: CALIBRATING
   - about 34 s: GREEN
   - about 63 s: AMBER
   - about 75 s: RED
   - about 82 s: NO HUM (the story cuts the power)
6. Write down the times you saw each tier.

The laptop's story runs in five steps after the calibration, "STEP 1 OF 5" to "STEP 5 OF 5": GREEN, AMBER, RED, Cut and
OK arrives. Each step starts on judge mode's own tracker reading (or, for the last, the decoded OK), so the laptop's
steps and the phone's tiers should change within a second or two of each other.

### A2 (about 5 minutes): when the phone stops hearing

The phone must say when it is not listening, never show NO HUM for a microphone it cannot hear.

1. Phone: listening on **Listen**. Press the power button to turn the screen off, wait 30 s, turn it on again and
   unlock. Expected: **PAUSED: not listening** with "Stopped HH:MM. Reason: screen off or app in background." and the
   button reads **Resume listening**. Tap it: listening again, and a line such as "Listening stopped 21:04, resumed
   21:05 (1 min not heard)".
2. Phone: while listening, take or make a short phone call, then come back to Chrome. Expected: PAUSED with the reason
   "microphone silenced" or "sound interrupted", then the same line after **Resume listening**.
3. Phone: Chrome's address bar, the icon left of the address, **Permissions**, turn the microphone off, then back to
   the page. Expected: PAUSED with the reason "microphone stopped". Allow the microphone again and tap **Resume
   listening**.
4. Open **Listening log** on the Listen tab, tap **Save listening log**, and send the CSV with your notes.

If the phone never leaves CALIBRATING: move it to 15 cm, raise the laptop volume, and play again.

## Part B (rung 2, speak): report, relay and ledger

Leave the phone listening from Part A. Pass on is off on a new phone: tap **Settings** (top right), **Sending and passing
on**, and under **Pass on messages for others** choose **On**.

1. Laptop: open `/src/phone/` in a new tab. This tab plays a second phone.
2. Laptop tab: tap **Report**. Set **Level** to `3` and **Sector** to `A`.
3. Laptop tab: click **Power cut here**. In the sheet choose **Everyone nearby**, then **Send now**.
   The laptop plays about 3 s of chirps.
4. Phone, within about 10 s: the line **Passing on a message (playing sound)** shows under the alert banner, the phone
   plays its own short chirps (the relay hop), and the Listen tab reads **Passed on 1 message this session · LIVE**.
5. Phone: tap **Odds**. Expected: **Reports heard (LIVE): 0 from your family, 1 public.**, and six level rows with a
   bar and a percentage.

## Part C (rung 2): family board on the phone

1. Phone: tap the **Family** tab.
   - If it shows a family already: scroll to the bottom, tap **Leave family** and confirm.
   - Under **Join with six words**, type `abandon ability able about above absent`, then tap **Join family**.
2. Laptop tab (the second phone): tap **Family**, join with the same six words.
3. Phone: tap **Listen** and check it is still listening (tap **Start listening** if not).
4. Laptop tab: tap **Report**, then **I am OK**, then **Send now** (an OK goes to the family only).
5. Phone: tap **Family**. Expected: under **Family board**, "Authenticated to the family", then one row for the other
   member, person first, with level 3, sector A and "sent HH:MM, arrived HH:MM". **Messages heard** shows the OK.

## Part D (rung 2): Breath Count

1. Phone: tap **Care**.
2. Tap **Start 60-second count**. Tap the big button about 50 times, steadily, over the minute.
3. Expected: a grey card **N breaths in 60 s. Compare with your chart.**, with no colour, no advice and no medicine
   button: a live count is a counter only.
4. Tap **Try Ana's count (fictional)**. Expected: a tier card for the Hollow's scripted count, labelled SIMULATED, with
   the full disclaimer, who the medicine request goes to, and a **Request medicine** button. Do not press it here.

## Part E (rung 2): judge mode with no phone

1. Laptop: open `/src/district/judge.html`. Before Play the drawn phone is on screen, reading **Ready**. Click
   **Play the 90-second story**, then **Sound** so it is not pressed (a muted run).
2. Expected: the calibration is fast-forwarded (the page says so), then the drawn phone goes GREEN, AMBER, RED, NO HUM,
   and an OK arrives in its inbox. The story ends on a receipt of the run (AMBER and RED seconds before the cut, NO HUM
   after it, 1 OK decoded from 25 bytes, SIMULATED) with focus on **Next: the evidence**. Every number on screen
   carries SIMULATED, LOOPBACK or LIVE.

## Part F (rung 3, district): the phone's OK reaches District 7

Close the laptop tab that played the second phone, so only the real phone sends.

1. Laptop: open `/src/district/` and press **Ctrl+Shift+R** once, so the newest version loads. The week starts playing
   on its own: press **Pause** (or any key) first.
2. Laptop: under the maps, click the **Phones in this room** tab. In the **Family words** box, delete what is there and
   type the six words shown on the phone's **Family** tab (for example `marine artist crucial donate census craft`).
3. Laptop: click **Listen for phones** (in the **Heard by sound** tile under the maps). If Chrome asks, click **Allow**
   for the microphone. The button greys out and the line under it says "Listening".
4. Phone: tap **Report**. Set **Level** to `5` and **Sector** to `B`.
5. Phone, 30 cm from the laptop: tap **I am OK**, then **Send now**. Keep the phone still while it chirps (about 3 s).
6. Laptop, within about 5 s, two things in the **Phones in this room** tab (you do not need to press Play):
   - under **Heard**, a line `Authenticated OK from member <number> · LIVE`
   - under **Family board: the demo family**, a row for that member marked LIVE
7. Laptop: in the control bar at the top, switch the rule to **STRATUM**: the LIVE row is still on the board. Switch to
   **Directorate**: still there. Click **Play**, wait 10 s: still there. Click **Pause**.

If the log says `Rejected: not this family (another family's packet, or damaged in the air)`, the words in the laptop box
differ from the phone's.

## Part G (rung 4, all fifteen): District 7 and the coverage matrix

Laptop first (about 10 minutes), then a short pass on the phone.

1. Laptop: on `/src/district/`, press **Pause** if the week is playing on its own, click **Restart**, and open the
   **Results** tab under the maps (**Results so far, fifteen problems**). Both rules' maps are on screen side by side
   (stacked on a phone), each with its people-at-risk number above it.
   - Fifteen rows numbered **1.** to **15.**
   - Under each title: "higher is better" or "lower is better", then "figure: SIMULATED · Tier:" and one or more badges
     (Live, Modelled, Roadmap).
   - The two value columns, **Directorate (shown)** and **STRATUM**, read "not started" before Play.
2. Scroll to the top and click **Play**. The clock line ("World time day 1, ...") starts running. Leave it about
   3 minutes, until the **Play** button reads **Week ended**. While it runs:
   - map cells change colour (yellow: power on; olive: trimmed; black: cut). Level 6 sectors C and D go black on day 2
   - for about a minute the caption reads **Level 5 goes dark: deepest first · REAL TIME**
   - each cell has a thin bar along its bottom edge (food store), and the **Surface:** line above L1 changes from
     "no reading yet" to a band
   - the table fills with numbers or words such as "no outbreak"
3. At the end: the caption reads **Week ended · press Restart to replay** and the clock **end of day 7**. Switch the
   rule to **STRATUM** in the control bar: the panels show the same week under STRATUM.
4. Click **Stress week** in the control bar (under **More** on a phone). The caption starts **Stress week: built so STRATUM also loses.** Click **Play** and wait for
   **Week ended** (about 3 minutes). Check in the table:
   - row **13**: STRATUM's value is worse than the Directorate's
   - row **14**: the two values are the same
5. Click **Evidence** in the site bar at the top (or open `/src/district/coverage.html`). Check:
   - fifteen cards, numbered 1 to 15, each with badges, **Mechanism:**, **Metric:** and a small table
   - the table rows are "Seven-day week, 20 seeds" and "Stress week, 20 seeds", each with a verdict under the name
     ("Directorate better", "STRATUM better" or "tie") and a value per rule; some have grey "beside it:" rows
   - cards **1** and **4** have a **REPLAY** paragraph (ENF-WHU and GECCO 2018)
   - card **9**'s first row is "30-day run, 20 seeds"
   - card **13**'s stress-week row says **Directorate better**
   - at the bottom of the page: **Results against us**
6. Phone: open `/src/district/` in Chrome. Scroll the whole page top to bottom. On the results table, put a finger on it
   and swipe left: the page must not slide sideways, and no text may be cut off at the right edge. Tap **Play**, watch
   20 s, tap **Pause**. Then open `/src/district/coverage.html` and do the same swipe test on two or three cards.

## Part H (should list): offline and install on the phone

1. Phone, with Wi-Fi or data on: open `/src/phone/` in Chrome. Wait until the app bar at the top shows **Ready
   offline**: every file is saved on the phone. If a bar says **New version ready**, tap **Update** and wait for the
   chip again. (The app never switches to a new version on its own; Settings, About shows the version and build.)
2. Chrome's three-dot menu (top right): tap **Add to Home screen** or **Install app**. In the box that opens tap
   **Install** (or **Add**, then **Add** again). Go to the home screen: a STRATUM icon (blue square, white bars) is there.
3. Swipe down from the top of the screen and tap **Airplane mode**. Check that the Wi-Fi icon is off too (some phones
   keep Wi-Fi on in airplane mode: tap Wi-Fi off if so).
4. Tap the STRATUM icon on the home screen. Expected: the app opens with no address bar and shows the five tabs
   (Listen, Report, Family, Odds, Care). It must not show Chrome's "No internet" dinosaur page.
5. Tap **Listen**, then **Start listening** (allow the microphone if asked). Expected: CALIBRATING, then NO HUM in a
   quiet room. Under it a grey line: "In a replay of 130 recordings of a real 50 Hz grid...". For a full check, play the
   judge story with sound on the laptop (Part A setup) and watch the tiers.
6. Tap **Family**: your family and board are still there (the words show only if "Keep the words on this phone" is on).
7. Turn Airplane mode off.

Phone model and Chrome version: Chrome three-dot menu, **Settings**, **About Chrome**.

## Part I (stretch): the fan-stop alert

You need a fan you can switch off: a desk fan, a box fan or a bathroom extractor. About 15 minutes.

1. Phone: open `/src/phone/` (tap **Update** if a bar offers a new version), tap **Listen**, **Start listening**.
2. Quiet room first, fan off, phone on the table: wait 1 minute. Under the reading, the Air line says
   **Fan: listening for a steady fan · LIVE**. It must not say "running".
3. Switch the fan on, phone 1 m away, pointing at it. Within about 30 s the line says **Fan: running · LIVE**.
4. Switch the fan off at its switch. Note the time. Within 5 s the line turns red: **FAN STOPPED: ...** and the phone
   vibrates once. Note how many seconds it took.
5. Switch it back on: within about 5 s it says **Fan: running** again. Repeat steps 4 and 5 three times.
6. With the fan running, talk normally for 1 minute near the phone, close a door, put a cup down: no alert.
7. Switch the fan off while you keep talking: the alert should still come within about 5 s.
8. **Settings** (top right), **Listen and alerts**, open **Fan test log (for testers)**, tap **Save fan log**, and send the
   CSV file with your notes (times of each switch).

## Part J (stretch, separate preview): the cough counter (experimental)

The cough counter is not on the live site yet. It goes live only if this test passes. It runs on a preview of its branch:
`https://stratum-git-air-cough-sehaj-gill-projects.vercel.app/src/phone/` (Vercel asks you to sign in once on the phone, with your Vercel account). About 12 minutes, with a second person to talk.

1. Phone: open the preview address above, sign in to Vercel if asked. Tap **Care**, scroll to **Cough count (experimental)**, tap
   **Start cough count**, allow the microphone. Wait until the line reads **Coughs heard: 0 ...**. If a line says
   "Warning: this browser kept some microphone processing on", write it down.
2. Phone on the table, microphone up, a fan running 1 to 3 m away. Do not touch it for 10 s. Keep the screen on and this tab
   in front for the whole test.
3. Stand 1 m from the phone. Cough 10 single times, about 5 s apart. Note the time of each, and the count 1 to 2 s later.
4. Then 5 minutes of normal talk by two people near the phone, with some laughing and "s" and "sh" words. During it, clap once
   and drop a book or a shoe once, 1 to 2 m away, and note when. Note any time the count goes up and what was happening.
5. Tap **Stop cough count**, open **Cough test log**, tap **Save cough log**, and send the CSV with your notes.

Pass: 8 or more of the 10 coughs counted, and at most 1 count during the 5 minutes (clap and drop included).

## Part K (judges' top asks): repeat sends and a short real-phone clip

Three judge reviews agreed on two gaps only you can close: the shipped codec has one send per distance (no success rate), and
the video never shows the real phone. About 20 minutes, same setup as Part F.

1. **Repeat sends.** Laptop: `/src/district/`, gateway words set, **Listen for phones**. Phone: Report, **I am OK**,
   **Send now**, 10 times at 1 m, then 10 times at 3 m, waiting for the chirps to end each time. Count the
   `Authenticated OK from member ...` lines in the gateway log (repeats say "Repeat of", count those too). Write
   "authenticated / sent" for each distance.
2. **Film two short clips** with a second phone or the laptop webcam, landscape, the Fold's screen readable:
   - about 15 s of Part A: the Fold on Listen going GREEN, AMBER, RED while judge mode plays with Sound on;
   - about 10 s of Part F: the Fold sending OK, then the laptop's District 7 board adding the LIVE row.
   Send the two files. I will splice them into the video in place of a screen shot, captioned "Filmed, Galaxy Z Fold 7, LIVE",
   keeping it under 3:00.

## Part L (stretch features on the phone): tap count, cut odds, public alerts, ledger digest

These four passed in a browser first. About 17 minutes, same setup as Part A (phone on the table, screen up, 30 cm from the
laptop speaker, bottom edge facing it). L5 at the end is optional and takes 15 minutes more.

| Step | Device | Page | Minutes |
| --- | --- | --- | --- |
| L1 | Phone | `/src/phone/`, Care | 3 |
| L2 | Laptop and phone | `/src/district/judge.html` and `/src/phone/`, Listen | 3 |
| L3 | Laptop (three windows) and phone | `/src/phone/` on both, Report and Family | 7 |
| L4 | Laptop and phone | `/src/district/` and `/src/phone/`, Family | 4 |
| L5 (optional) | Laptop (three windows) and phone | as L2 and L3, then Odds | 15 |

Before you start: phone, open `/src/phone/`, tap **Update** if a bar offers a new version, and pull down to reload once
(an empty ledger: it lives in the page's memory only).

### L1: the 60-second tap count (phone alone)

1. Phone: tap the **Care** tab, then **Start 60-second count**. The bar reads **60 s left · 0 breaths**. Tap the big
   **Tap once per breath** button about 50 times, steadily (a little under one a second), starting at once and keeping on
   until it reads **0 s left**. Do not tap **Stop**. Watch the count go up with each tap and the ring fill.
2. Expected when the minute ends: two short buzzes, then a grey card **N breaths in 60 s. Compare with your chart.**, where N
   is the count the counter showed, with no colour, no advice and no medicine button. Write down N.
3. Tap **Count again**. This time tap about 30 times, one every 2 seconds, again from the first second to the last.
4. Expected: the same card with the new N.

Pass: each N matches the counter and no tier, colour or advice appears. If the card ends with "K double taps ignored",
N is the counter minus K; that still passes. If it says **Not valid, count again** ("Some breaths seem to be missing"),
you started late or stopped early: tap **Count again** and tap from the first second to the last.

### L2: cut odds on the Listen tab at AMBER and RED

1. Phone: tap **Report**. Set **Level** to `3` and **Sector** to `A`. (The odds line shows only once a level is chosen.)
2. Phone: **Settings**, **Sending and passing on**, set **Pass on messages for others** to **Off** for the rest of Part L,
   so the phone's own relay chirps do not talk over the laptop. Then **Listen**, **Start listening** (allow the
   microphone if asked).
3. Laptop: open `/src/district/judge.html` and press **Calibrate** (the first jump point on the story's control bar) with **Sound** pressed. Calibrate plays the 30 s calibration in real time, while **Play** fast-forwards it, which a listening phone cannot follow.
4. Watch the phone. Under the tier and the "mHz below normal" line:
   - at GREEN (about 34 s): no odds line;
   - at AMBER (about 63 s): **Level 3: no data yet (needs reports from 3 phones)**;
   - at RED (about 75 s): the same line;
   - at NO HUM (about 82 s): the line goes away.

Pass: the line appears at AMBER and at RED, names level 3, and is gone at GREEN and NO HUM. "no data yet" is right here: a
number needs three phones' power reports in a stress event that has ended (L5 shows one).

### L3: HOLD WATER and ROUTE alerts, with a sender count

The inbox counts the different member numbers that sent the same alert at the same place. Since wave 3 it shows a public
alert as "unverified: anyone can send this" with "heard from N phones (can be faked)", and never buzzes for one; the
expected rows below are the Nov 20 wording, and the counts are the same.
One laptop can act as three senders, because each browser window below gets its own member number:

- **Window 1**: Chrome, a normal new tab, `/src/phone/`.
- **Window 2**: Chrome incognito (**Ctrl+Shift+N**), `/src/phone/`.
- **Window 3**: Microsoft Edge (or a Chrome Guest window), `/src/phone/`.

Leave the phone listening from L2 (it keeps listening on every tab). Phone: tap **Family**, scroll down to **Messages heard**.

1. Laptop, in each of the three windows: tap **Family** and note "You are member N." The three numbers must differ (if two
   match, close that window and open it again). Then tap **Report**, set **Level** `3` and **Sector** `A`.
2. Window 1: under **Public alerts** click **⛔ Water looks or smells wrong: hold, do not drink**. The dialog says
   "Level 3, sector A." and "Goes to everyone nearby." Click **Send now**. The laptop chirps about 3 s; the window then says
   **✔ Sent "Water looks or smells wrong: hold, do not drink" to everyone nearby at HH:MM.**
3. Phone, within about 10 s, a new row at the top of the inbox:
   **LIVE · HH:MM · ⚠ Water looks or smells wrong: hold, do not drink from member N · level 3, sector A · public · 1 sender, unconfirmed**
4. Window 1 again: send the same alert once more. Phone: a new row, still **1 sender, unconfirmed** (one phone sending twice
   does not count twice).
5. Window 2: send the same alert. Phone: **2 senders, unconfirmed**.
6. Window 3: send the same alert. Phone: **3 senders**, with no "unconfirmed".
7. Window 1: click **🚧 Tunnel flooded or blocked here**, **Send now**. Phone: a row
   **LIVE · HH:MM · ⚠ Tunnel flooded or blocked here from member N · level 3, sector A · public · 1 sender, unconfirmed**
   (a different alert has its own count).

Wait for the chirps to end before the next send. If the phone shows nothing within 10 s, send again from the same window: a
repeat from one window never raises the count. Keep the three windows open for L5.

Pass: the four HOLD WATER rows read 1, 1, 2 and 3 senders, "unconfirmed" on the first three only, and the ROUTE row reads
1 sender, unconfirmed. If you cannot open a third window (no Edge, no Guest), only the "unconfirmed" state can be shown
(1 and 2 senders): write that in the notes.

### L4: the ledger digest by sound from District 7

1. Laptop: open `/src/district/` in a new tab and press **Ctrl+Shift+R** once. The week starts playing on its own:
   press **Pause**. Leave **Sound** (under **More**) not pressed: its hum would reach the listening phone and end the
   stress event L5 needs.
2. In the control bar, switch the rule to **STRATUM** (the Directorate rule keeps no measured record, so it has no
   digest to send). Click **Play**, wait about 20 s, click **Pause**.
3. Open the **Ledger** tab under the maps (**Ledger: measured beside official**). On the line "Head digest, first 16
   bytes of the measured chain:" write down the bold part (the first 12 characters).
4. In the same tab, click **Send ledger digest** (no need to click Listen for phones). The
   line under it reads **Playing digest XXXXXXXXXXXX of the SIMULATED STRATUM ledger…**, the laptop chirps about 3 s, then
   **Sent by sound: digest XXXXXXXXXXXX of the SIMULATED STRATUM ledger. A listening phone shows it in its Family tab inbox.**
   If it says "Not sent: ...", check that the STRATUM rule is shown, click **Play** again, wait longer, **Pause**, and send again.
5. Phone, still on **Family**, within about 10 s, a new row at the top of the inbox:
   **Public ledger digest heard: XXXXXXXXXXXX, compare with the District 7 screen · packet LIVE, sent HH:MM · public**

Pass: the 12 characters on the phone match the bold digest and the "Sent by sound" line. Write the 12 characters in the notes.

### L5 (optional, 15 minutes): a real odds number on Listen

Only if time is left. It needs three senders and a stress event that has ended: an event counts 10 minutes after the hum
falls back to GREEN. Do not reload the phone page during L5: the ledger is in its memory only.

1. The stress event from L2 is still open: the phone has heard no GREEN since the RED (no judge
   story, no District 7 sound). (If you replayed the story after L2, play
   it once more to the end, until the phone shows NO HUM.)
2. In each of the three windows from L3: **Report** (level 3, sector A), **🔌 Power cut here**, choose **Everyone nearby**,
   **Send now**, waiting for the chirps to end each time.
3. Phone: **Odds**. Expected: **Reports heard (LIVE): ... 3 public** (more if you resent one).
4. Laptop: in the judge tab click **Play again** if the story has ended, then **Calibrate** (Sound pressed). Phone: **Listen**. As soon as the phone shows **● GREEN: normal** (about 34 s), close
   the judge tab, before AMBER can come back. Note the time.
5. Wait 11 minutes. Keep the phone screen on (tap it now and then) with Chrome and this page in front.
6. Phone: **Odds**. Expected: row **3**, with **▲ AMBER** and then **■ RED** chosen: **67%** and "1 cut in 1 observed event".
   Other rows: "no data yet".
7. Laptop: open `/src/district/judge.html`, **Calibrate** with **Sound** pressed. Phone: **Listen**. At AMBER the line reads
   **Level 3: cut in 1 of 1 past AMBER event, odds 67% · LIVE**; at RED **Level 3: cut in 1 of 1 past RED event, odds 67% · LIVE**.

Pass: 67% on the Odds tab and the same figure on the Listen line at AMBER and RED.

At the end of Part L: phone, **Settings**, **Sending and passing on**, set **Pass on messages for others** back to **On**.

## Part M (optional, about 4 minutes): reports heard by District 7

District 7 tallies every report it hears by type and place, with the number of different senders in one UTC day. Phone
30 cm from the laptop, as in Part F.

1. Laptop: open `/src/district/` and press **Ctrl+Shift+R** once, then **Pause** (the week plays on its own). Click
   **Listen for phones** in the **Heard by sound** tile under the maps (click **Allow** if Chrome asks). The line under
   it says "Listening". Open the **Phones in this room** tab: the panel **Heard by sound: reports** reads "No reports
   heard yet."
2. Phone: tap **Report**. Set **Level** to `2` and **Sector** to `A`.
3. Phone: tap **🤒 People coughing or sick**. In the sheet tap **Everyone nearby**, type `3` in **How many people?**, tap
   **Send now**. Keep the phone still while it chirps (about 3 s).
4. Laptop, within about 5 s: under **Heard**, a line `Public REPORT from member N: not a family message, not added to the board · LIVE`,
   and in **Heard by sound: reports** a row:
   **People coughing or sick · level 2, sector A: 1 report from 1 sender, unconfirmed, 1 of 3 senders, newest sent HH:MM · LIVE**,
   with the line **Cases heard by sound: 3 people from 1 sender.** under it.
5. Phone: tap **🌡️ Fan stopped or air hot**, **Everyone nearby**, **Send now**.
6. Laptop: a new row at the top of the panel:
   **Fan stopped or air hot · level 2, sector A: 1 report from 1 sender, unconfirmed, 1 of 3 senders, newest sent HH:MM · LIVE**. The sick row is still there, second.
   Requests, if any, sit apart under **Requests, most urgent first**.

Pass: both rows appear, each says 1 sender and unconfirmed, and the sick row says 3 people.

## Part N (stretch, 2 minutes): the phone buzzes at AMBER and RED

1. Phone: **Settings** (top right), **Listen and alerts**: check that **Vibrate on alerts** is on. Keep the screen on with
   this page in front (Chrome buzzes only for a visible page you have tapped).
2. Phone: tap **Start listening** if it is not listening already, then hold the phone in your hand, 30 cm from the laptop speaker.
3. Laptop: open `/src/district/judge.html` and press **Calibrate** (the first jump point on the story's control bar) with **Sound** pressed. Calibrate plays the 30 s calibration in real time, while **Play** fast-forwards it, which a listening phone cannot follow.
4. Expected: one long buzz when the phone shows **▲ AMBER** (about 63 s), three short and three long at **■ RED**
   (about 75 s), and no buzz while a tier stays the same. A banner under the app bar shows each alert on every tab
   until you tap **Seen**.
5. At RED, do not tap Seen. Switch to the **Family** tab and wait: the banner stays at the top, and the phone buzzes
   and flashes again about every 30 s until you tap **Seen** (or the alert ends; then a history line stays until Seen).

Pass: one buzz at AMBER and the RED pattern at RED, the banner on every tab, and the repeat every 30 s until Seen.

### N3 (about 3 minutes): the not-listening notice

1. Phone: **Settings** (top right), under **When listening stops** tap **Turn on the notice**, read the explanation, and
   allow notifications when Chrome asks.
2. **Listen**, **Start listening**. Lock the phone with the power button.
3. Expected within a few seconds: a notice **STRATUM is not listening** that stays on the lock screen, with its own
   buzz (long, pause, long). Tap it and unlock: the app opens on Listen, showing PAUSED and **Resume listening**.
4. On the Fold 7, do it once on the cover screen with the phone folded, and once on the inner screen.

Pass: the notice appears with the phone locked, and a tap opens the app. If there is no buzz at all, turn Do Not Disturb off and play again; note it. (An iPhone has no web vibration: skip Part N on one.)

## Part O (wave 3, founder task FT-09, about 70 minutes): sending, passing on, protection and TalkBack

The Galaxy Z Fold 7 and the laptop, as in Part F, plus a second device for O3 and O4: a second Android phone, or a
laptop tab of `/src/phone/`. Results go in the "Not tested on a device yet: wave 3" table of `docs/device-results.md`;
send the CSV files, not screenshots.

Before you start: Fold, open `/src/phone/`, tap **Update** if a bar offers a new version, and reload once. **Settings**
(top right), **Sending and passing on**: turn on **Keep a log of packets heard (7 days)**. Join the family you use with
the gateway (Part F, step 2).

### O1: what the phone says when it sends (1 m and 3 m)

1. Laptop: `/src/district/`, **Pause**, the family words in the gateway box, **Listen for phones** (Part F, steps 1 to 3).
2. Fold, 1 m from the laptop: **Report**, choose a level and sector, tap **I am OK**, then **Send now**.
3. Expected, in order on the Fold: **Sending "I am OK" to your family. Keep the phone still.**; the tones (about 3 s);
   one short buzz as they end; then **Played your OK out loud at HH:MM. Family phones within a few metres that are
   listening will get it.** Nowhere "sent to", "delivered" or "received". The laptop: `Authenticated OK from member N · LIVE`.
4. Three sends at 1 m, then three at 3 m.

Pass: the wording above on every send, and each send authenticated by the gateway. Write "authenticated / sent" for
each distance.

### O2: the self-hear line (volume up, volume down, Bluetooth)

1. Fold: **Listen**, **Start listening**, then **Report**. Media volume about 70%. Send **I am OK** three times.
   Expected after each: **Your phone heard its own send.**
2. Media volume at zero (or silent mode): send once. Expected: **Your phone did not hear its own send: check the volume,
   silent mode or Bluetooth.**
3. Volume back up, Bluetooth earbuds or a speaker connected and playing the phone's sound: send once. Expected: the
   same "did not hear" line (the sound went to Bluetooth).
4. Disconnect Bluetooth. **Listen**, **Stop listening**, then send once. Expected: **Not checked whether your phone heard
   its own send: it checks only while listening.**

Pass: each line matches what happened. Write down every "did not hear" line at full volume with no Bluetooth: if
there are any, the self-hear check gives false results and is to be switched off (`SELF_HEAR_CHECK` in
`src/phone/app.ts`).

### O3: "Heard relayed" and replies, with a second device

1. Second device: `/src/phone/`, join the same family, **Settings**, **Sending and passing on**, **Pass on messages for
   others**: **On**. **Listen**, **Start listening**. Place it 1 to 2 m from the Fold.
2. Fold, listening: **Report**, **I am OK**, **Send now**.
3. Expected: within about 10 s the second device shows **Passing on a message (playing sound)** under its banner and
   plays the packet again; the Fold's send status adds **Heard relayed, 1 hop (not verified), HH:MM · LIVE.**
4. Second device: **Family**, on the Fold's row tap **Heard you**. Fold: **Heard by 1 family phone · LIVE.** Then **On
   my way** on a NEED from the Fold: the Fold adds "1 on the way".

Pass: the echo line appears only when the second device passed the packet on, and says "(not verified)".

### O4: Pass on is off on a fresh install

1. A phone that has never opened STRATUM, or the second device after **Remove everything** (O6): open `/src/phone/`.
2. **Settings**, **Sending and passing on**. Expected: **Pass on messages for others** reads **Off**, under the
   statement "Every message this phone sends or passes on is played out loud. Anyone nearby can hear it, and the sound
   can be traced to where the phone is."
3. **Listen**, **Start listening**. From a laptop tab of `/src/phone/`, send a public **Power cut here**. Expected: the
   fresh phone hears it (it is in **Family**, **Messages heard**) and plays no sound of its own: no "Passing on" line.
4. Set **Receive only** and send again from the laptop tab: still no sound from the phone.

Pass: Off on a fresh phone, and no sound of its own under Off or Receive only.

### O5: the TalkBack 10-send test

1. Fold: Settings app, **Accessibility**, **TalkBack** on. Laptop gateway listening as in O1; Fold 1 m away.
2. In STRATUM, swipe to **Report**, then to **I am OK**, double-tap; the sheet opens at its heading; swipe to **Send
   now**, double-tap.
3. Listen: TalkBack should say "Sending" about a second before the tones, nothing while they play, and the played line
   after them.
4. Do it 10 times. For each send write: authenticated by the gateway (yes or no); did TalkBack speak during the tones
   (yes or no); where focus was after the send.

Pass: 10 of 10 authenticated, TalkBack silent during every send, and focus never lost to the top of the page.

### O6: PIN, keys at rest, Copy and Remove everything (Fold 7)

1. **Family**: create a new family. Expected: the six words once, as one group TalkBack reads as "Family words: ...",
   with **Copy**, **Read the words again** and **Hide the words**. Tap **Copy**, paste into a notes app: the six words.
   Then clear the clipboard (copy something else).
2. Leave **Keep the words on this phone** off. Reload. Expected: no words on screen, and the Family tab says "This phone
   does not keep the words."; a laptop tab joined with the words sends an OK, and the Fold's board shows it (the keys
   survived the reload).
3. Close Chrome from the recent-apps screen, open it again, open `/src/phone/`. Expected: the same: no words, the
   board still receives.
4. **Settings**, **Protect this phone**: set a 4-digit PIN. Reload. Expected: Family's words, board and messages and the
   other settings are hidden until the PIN is typed; play judge mode to AMBER: the banner still shows and buzzes; Report
   still sends.
5. Type a wrong PIN three times: the fourth try waits 5 s. Reload: the wait is still counted. Type the right PIN.
6. **Settings**, **Protect this phone**, **Remove everything STRATUM keeps on this phone**, confirm. Expected: the app
   opens fresh: no family, Pass on Off, no PIN. Airplane mode on: the app still opens (the offline copy stays).

Pass: every expected line above. Note anything the PIN leaves visible.

### O7: TalkBack over every tab, and the buzzes

1. TalkBack on. Swipe through **Listen**, **Report**, **Family**, **Odds**, **Care** and **Settings** from top to bottom.
   Note any control with no name or a wrong one, anything read twice or skipped, and whether the tab bar says which tab
   is selected.
2. **Settings**, **Listen and alerts**, **What will I feel?**: read each pattern. Then send an OK (one short buzz at the
   end) and finish a breath count on **Care** (two short buzzes).

Pass: every control named; the sent buzz and the count-end buzz cannot be mistaken for an alert. Say whether the
count-end buzz (two short) and a family need (two short taps) can be told apart.

### O8: the Listen tier card at 30 cm

Run Part A with the new Listen tab. Expected: the tier card gives the tier word with its shape, a **Do now** line and a
Why line; the needle gauge and the 5-minute strip move; **Your level** reads Unknown while calibrating and at NO HUM,
never Safe; **Stop listening** stops it.

### O9: the heard-packet log after the K4 run (FT-26)

After the FT-26 crowd run on this build: each phone, **Settings**, **Sending and passing on**, **Download the log
(CSV)**. Send the files with the run notes. They hold the time, type, key set, hops and reject reason of each packet
heard, never another family's message contents.

## Part P (wave 3i, founder task FT-25, about 3 hours over two days): STRATUM on an iPhone

The iPhone (any model on iOS 17 or later; an iOS 18 one as well for session G, if there is one), the Galaxy Z Fold 7
in Chrome as the reference phone, and the laptop in Chrome for judge mode. Results go in the "iPhone: not tested on a
device yet" tables of `docs/device-results.md`. Every result comes from a saved CSV file or a yes or no on the answer
sheet, never from a screenshot or a screen recording: handling the phone near its microphone spoils the measurement.

**Before you start, write down:** the iPhone model and iOS version (Settings, General, About), Safari's tab layout
(Settings, Apps, Safari, Tabs: Compact, Bottom or Top), the Fold 7's Chrome version, and whether Low Power Mode or a
Focus is on.

**The answer sheet.** A plain text file on the laptop, one line per step: the step (A1, B4 ...), the start and end time
read from the iPhone's clock, and the answer. The CSV files are matched to the steps by these times, so note them as you
go.

**Saving a CSV.** On the iPhone each save opens the share sheet: choose **Save to Files** and keep the suggested name.
On the Fold 7 it downloads as before. The files:

- the listening log: **Listen**, **Listening log** (at the bottom), **Save listening log**;
- the readings log (the last 10 minutes, one row a second, kept in memory only): **Settings**, **Listen and alerts**,
  **Save readings**;
- the fan log: **Settings**, **Listen and alerts**, **Save fan log**;
- the heard-packet log: **Settings**, **Sending and passing on**, **Download the log (CSV)**.

The first line of the listening, readings and fan logs starts with `#` and says how the file was made: where STRATUM
ran (Safari tab or Home Screen app), the sample rates, echo cancellation, the kind of microphone, the wake lock state
and any microphone warning. Do not edit it.

**Timeline.**

| Day | Sessions | Time |
| --- | --- | --- |
| 1 | P0 (setup), A (Safari tab), B (sounds) | about 105 min |
| 2 | C (Home Screen app), D (VoiceOver), E (layout), F (Control Center) | about 90 min |
| Later | C10 (at the next deploy); G (an older iPhone) and H (a Mac gateway), if available | 15 to 30 min each |

### P0: setup (5 minutes)

1. Both phones: volume up to the maximum with nothing playing. Do Not Disturb on, so notification sounds stay out of
   the microphones.
2. iPhone, Safari: open `/src/phone/`. If the first-run card shows, read it (it offers **Add STRATUM to your Home
   Screen**: do not add it yet), then close it. **Family**, **Create a family**: write the six words on the answer
   sheet.
3. Fold 7, Chrome: `/src/phone/`, **Family**, **Join with six words**, type the words, **Join family**.
4. Both phones: **Report**, choose level 3 and sector A. **Settings**, **Sending and passing on**: turn on **Keep a log
   of packets heard (7 days)**; **Pass on messages for others** stays **Off**.
5. Both phones: **Listen**, **Start listening**, and **Allow** the microphone.

### Session A: the Safari tab (about 35 minutes)

| Step | Do this | Record |
| --- | --- | --- |
| A1 | iPhone, Safari, `/src/phone/`: **Listen**, **Start listening**, **Allow** if asked. Read the lines under the button | Did the microphone prompt appear? The text of the lines under **Start listening** (expected: "Safari may keep listening with the screen locked; not yet tested on an iPhone.") and of the microphone line under the gauge |
| A2 | Quiet room, the iPhone flat on the table, listening, 2 minutes. Then save the readings log and the fan log | Both CSV files (the quiet level near 800 Hz and in the fan band) |
| A3 | Laptop: `/src/district/judge.html`, **Calibrate** with **Sound** pressed, laptop speaker 30 cm from the iPhone's bottom edge (as in Part A, so the result compares with the Fold 7's). Watch 2 minutes, then save the readings log | The tiers seen and their times; the readings CSV (pass: LIVE readings with an SNR of at least 13 dB); `measured_rate_hz` in its first line, and any rate warning under the gauge |
| A4 | The iPhone 30 cm from a running fridge or a phone charger, 5 minutes, listening; save the readings log. If the power line monitor has not shipped yet, record 5 minutes in Voice Memos instead and share the file | The readings CSV or the Voice Memos file |
| A5 | iPhone Settings, Display and Brightness, Auto-Lock: 30 seconds. Back in Safari, **Listen**, listening, the phone untouched for 2 minutes | Did the screen stay on? Did Listen show "set Auto-Lock to Never"? |
| A6 | Press the side button to lock the iPhone. Fold 7: **Report**, **I am OK**, **Send now** at 30 s and again at 90 s. Unlock the iPhone after 2 minutes and open **Listen**. Save the listening log and the readings log on the iPhone, then its heard-packet log | Gap line on Listen (yes or no, its text)? Both OKs in the iPhone's heard-packet log? In the readings CSV, the locked minutes: did rows keep arriving, and were their blocks all silent? |
| A7 | While listening, call the iPhone from another phone and decline. Tap **Resume listening** if shown. Then hold the side button for Siri, ask the time, let Siri close; tap **Resume listening** if shown. Save the listening log | After each: did listening come back on its own, after Resume, or not at all? What did Listen say? |
| A8 | **Settings**: the section **When listening stops**, then **About STRATUM** (the line about keeping storage) | The text of each (expected: the notice needs Add to Home Screen; "Kept" or "Not kept for sure") |

### Session B: sounds (about 65 minutes)

The family from P0, both phones listening, the Fold 7 on the table. Volume: on the iPhone, while it is listening, press
volume up to the maximum once more (with the microphone open iOS uses a separate call volume). Silent mode is the side
switch or the Action button, whichever the iPhone has.

For each of B1 to B6: on the iPhone, **Report**, **I am OK**, **Send now**, 10 times, waiting each time for "Played
your OK out loud", first with the iPhone 1 m from the Fold 7, then 3 m (B6: 1 m only). After each step, save the Fold
7's heard-packet log. By ear, note for each step: loudspeaker or earpiece, loud or quiet. Start each step by opening the
address shown (the phone app address plus what the table adds), then **Listen**, **Start listening** (except B5).

| Step | Add to the address | Silent | Microphone | Record |
| --- | --- | --- | --- | --- |
| B1 | `?sendmode=open` (the microphone stays open, as before wave 3i) | off | listening | OKs decoded by the Fold 7, of 10 at 1 m and of 10 at 3 m; loudspeaker or earpiece |
| B2 | nothing (the iPhone default: the microphone closes for each send) | off | listening | The same; did a microphone prompt appear during the step? Did Listen show PAUSED or a gap line? (Expected: no and no; Listen stays on "Listening"). Save the iPhone's listening log: a row "playing a message (microphone closed on purpose)" for each send (it keeps the last 20) |
| B3 | `?sendmode=closed-auto` (closed, without asking for playback) | on | listening | The same (expected: nothing heard, or quiet at the call level: WebKit may keep its play-and-record mode for about 2 s after the microphone closes) |
| B4 | nothing | on | listening | The same as B2 |
| B5 | nothing; reload the page and do not start listening (go to **Report** first) | on | not open | The same |
| B6 | nothing; AirPods or other Bluetooth earbuds connected, 1 m only | off | listening | The same; did the tones come from the earbuds? Did Listen show "A Bluetooth microphone is in use"? Save the iPhone's readings log (its first line names the microphone's kind) |
| B7 | iPhone receives: the Fold 7 sends 10 OKs at 1 m and 10 at 3 m; then save the iPhone's heard-packet log | n/a | listening | OKs decoded by the iPhone, of 10 at each distance |
| B8 | iPhone: **Settings**, **Listen and alerts**: the Vibrate row is replaced by "This phone cannot buzz for STRATUM in the browser" and **Alert sound**; turn **Alert sound** on. Laptop: judge mode, **Calibrate** with **Sound** pressed, 30 cm from the iPhone (AMBER at about 63 s, RED at about 75 s), Silent off; then again with Silent on | both | listening | At AMBER and RED, each time: flash seen? Tones heard? Banner shown? With RED left unseen, did the flash and the tones come again after 30 s? (VoiceOver is session D) |
| B9 | iPhone, Alert sound still on: **Care**, **Start 60-second count**, tap the breath button at each breath of yours; at the end note the flash and the tones. Then **Try Ana's count (fictional)**, **Request medicine**, Silent on | on | n/a | Flash and two short tones at the end? Did the Fold 7 decode the request (its heard-packet log)? Any tick felt under the finger while tapping? |
| B10 | Relay: iPhone **Settings**, **Sending and passing on**, **Pass on messages for others**: **On**. The Fold 7 sends 5 OKs at 1 m. Then set Pass on back to **Off** | off | listening | Did the Fold 7 show "Heard relayed, 1 hop (not verified)" for each? iPhone listening log: each relay a "playing a message" row, no gap line on Listen? |
| B11 | Judge mode on the iPhone: Safari, `/src/district/judge.html`, **Calibrate** with **Sound** pressed, Silent on. The Fold 7 on **Listen** 30 cm from the iPhone's loudspeaker, for 80 s | on | n/a (the iPhone is not listening) | Did the Fold 7 show a tier (GREEN at about 34 s), not NO HUM? Did the iPhone's own meter move? |
| B12 | A neighbour ignores the alert tones: judge mode off, the iPhone listening with **Alert sound** on, the Fold 7 listening 30 cm from the iPhone's loudspeaker. Fold 7: **Report**, **Medicine**, **Send now**; the iPhone shows the family need and plays two quick tones. Repeat 3 times, then save the Fold 7's fan log and heard-packet log | off | listening | Did the Fold 7's fan line stay on "listening" and its tier on NO HUM while the tones played? Any reject in its heard-packet log at those times (expected: none)? |

### Session C: the Home Screen app (about 45 minutes)

| Step | Do this | Record |
| --- | --- | --- |
| C1 | In Safari on `/src/phone/`: **Settings**, **Add STRATUM to your Home Screen**, read it. Then Safari's **Share**, **Add to Home Screen**, **Add**. Open STRATUM from its new icon. Optional: in Safari, add the home page (`/`) too, note which page its icon opens, then delete that icon | Is the family there? (Expected: no, the Home Screen app keeps its own copy.) Is the Add to Home Screen card gone? Optional: the page the `/` icon opened |
| C2 | **Family**, **Join with six words** (the words from P0), **Join family**. **Report**: level 3, sector A; **Settings**, **Sending and passing on**: **Keep a log of packets heard (7 days)** on. **Listen**, **Start listening**. Switch to **Report** and back. Swipe STRATUM away in the app switcher, open it from the icon, **Start listening** | Microphone prompt: at the first start, after the tab switch, after reopening? |
| C3 | **Settings**, **When listening stops**, **Turn on the notice**, **Allow**; then **About STRATUM**, the storage line | Did the prompt appear? The storage line's text |
| C4 | While listening, lock the iPhone for 10 s, then 60 s, then 5 minutes; the Fold 7 sends one OK inside each window. After each, look at the lock screen before unlocking; after the 5-minute window, tap the notice if it is there. Then save the listening log, the readings log and the heard-packet log | Notice on the lock screen (yes or no, each window)? Did a tap open STRATUM? In the listening log: `notice_asked` and `notice_posted` for each gap |
| C5 | Auto-Lock still 30 seconds. **Listen** open and listening, untouched for 2 minutes | Did the screen stay on? Which line did Listen show about Auto-Lock? |
| C6 | Swipe STRATUM away. Airplane mode on. Open STRATUM from the icon; visit all five tabs and Settings | Did it open? Did every tab work? |
| C7 | Still offline: the Fold 7 1 m away and listening. iPhone: **Report**, **I am OK**, **Send now** | Did the Fold 7 decode it (the family keys survived the restart)? |
| C8 | Airplane mode off. **Listen**, **Listening log**, **Save listening log** | Did the share sheet open (yes or no)? Save the file with **Save to Files** |
| C9 | **Settings**, **Remove everything STRATUM keeps on this phone**, confirm (the confirm names both copies). Then open the Safari tab from session A | Is the family still in the Safari tab (expected: yes)? |
| C10 | Later, after the next deploy: open the Home Screen app from the app switcher (it was in memory), wait 1 minute; then swipe it away and open it again | Did **Update** appear the first time, the second time, or never? |

### Session D: VoiceOver (about 25 minutes, in the Home Screen app)

Turn VoiceOver on (Settings, Accessibility, VoiceOver). Write the answers down; do not record the screen.

| Step | Do this | Record |
| --- | --- | --- |
| D1 | Swipe through **Listen**; double-tap **Start listening**. Laptop: judge mode, **Calibrate** with **Sound** pressed, until RED. Then double-tap **Seen** on the banner | Was RED read at once, cutting in? Where is the VoiceOver cursor after Seen? |
| D2 | **Family**: after C9 there is no family. Double-tap **Create a family** | Where is the cursor: on the new words? |
| D3 | Double-tap **Leave family**, confirm | Where is the cursor? |
| D4 | Join the family again (the words from P0). **Report**, **I am OK**, **Send now**, the Fold 7 at 1 m | Heard "Sending" before the tones and the played line after, nothing in between? Did the Fold 7 decode it (its heard-packet log)? |
| D5 | Swipe along the tab bar. **Care**, **Start 60-second count**, double-tap the breath button 5 times, then double-tap **Stop** | Tab names read, and which is selected? Each tap counted? Where is the cursor after Stop? |
| D6 | Open **Settings**, swipe to the last item, then once more | Does the cursor stay inside Settings? |
| D7 | Safari tab: judge mode, double-tap **Play**, then **Pause**; District 7, open and close the **Glossary** | Where is the cursor after each? |
| D8 | Home Screen app, listening: the Fold 7 sends one OK; then lock the iPhone 30 s and unlock | Was the arrival read once, not twice? Was the gap line read on return? |

### Session E: layout in the Safari tab (about 10 minutes)

For each of Safari's tab layouts (Compact, Bottom, Top: Settings, Apps, Safari, Tabs), open each of the five tabs and
Settings. Record for each layout: is the bottom tab bar fully above Safari's toolbar; after typing in Family's word field
and closing the keyboard, does the bar jump; can the last row of Settings be reached; on **Report** after a send,
scrolling up and down, does the send status stay just above the tab bar. Then District 7 on the iPhone (`/src/district/`):
**Pause**, then **Jump to the cut**: are both maps in view?

### Session F: Control Center (2 minutes)

While listening in the Safari tab, open Control Center. Record: is "Mic Mode" offered? If it is, choose Voice Isolation
and repeat A3.

### Session G (optional): an older iPhone on iOS 18

Repeat A1 to A3, B2 and B4; then add it to the Home Screen and repeat C5 (before iOS 18.4 the screen is expected to lock
and Listen to show the Auto-Lock line).

### Session H (optional): the District 7 gateway on a Mac

A physical Mac (a cloud Mac hears no room). Safari on the Mac: `/src/district/`, **Pause**, the family words in the
gateway box, **Listen for phones**; the iPhone sends 10 OKs at 1 m. Then the same in Chrome on the Mac. Record the
authenticated count on the board for each browser.

### What to send back

- The CSV files: A2 (readings and fan logs), A3 (readings), A4 (readings, or the Voice Memos file), A6 (the iPhone's
  listening log, readings log and heard-packet log), A7 (listening log), the Fold 7's heard-packet logs for B1 to B6 and
  D4, the iPhone's listening log for B2, the iPhone's readings log for B6, the iPhone's heard-packet log for B7, the Fold 7's heard-packet log for B9, the
  iPhone's listening log for B10, the Fold 7's fan log and heard-packet log for B12, C4 (listening, readings and heard-packet logs), and the C8 file.
- The answer sheet with its times.
- The iPhone model and iOS version, Safari's tab layout, the Fold 7's Chrome version, and whether Low Power Mode or a
  Focus was on.

## Part Q (wave 4, founder tasks FT-39a and FT-39b): shelter mode, the staff board and the 3D view

Two sessions. **FT-39a** needs only the Fold 7 and the laptop (about 45 minutes). **FT-39b** adds a second Android
phone and the iPhone in its Home Screen app (about 90 minutes). Results go in the wave 4 rows of
`docs/device-results.md`. As in Part P, every result comes from a saved CSV file or a yes or no on the answer sheet
(the step, the start and end time from the phone's clock, the answer), never from a screenshot.

**The CSV files.** The heard-packet log (**Settings**, **Sending and passing on**, **Download the log (CSV)**; not kept
in high-risk mode), the research log (**Settings**, **Listen and alerts**, **Research mode (power line log)** on, then
**Save research log** on Listen) and the staff board's lists (**Save as CSV**).

### FT-39a: the Fold 7 alone

1. **Q1, District 7 in 3D.** On the Fold 7 in Chrome, cover screen: `/src/district/`, **3D**. Does the view fit with no
   sideways scroll? Turn it with **Turn left**, **Turn right** and a drag. Open the phone: the same on the inner
   screen. Then **Map**: is the map back where it was? Answers: yes or no for each screen.
2. **Q2, setup on one phone.** Clear the site's data in Chrome (or use a new profile), open `/src/phone/`, choose
   English, then **Set up for a real place**. Walk every step of setup; skip **Join your site** and **Test with a second
   phone**. Then **Settings**, **Setup**, **Run setup again**, and skip every step. Answers: did each step fit the cover
   screen and the inner screen, and did any step stop you?
3. **Q3, the power line near a charger.** Shelter mode, **Listen**, with **Research mode** on. Hold the phone 10 cm from
   a phone charger plugged into the mains for 2 minutes, then 2 m away for 2 minutes; press **Mark this moment** at each
   move and write down which it was. Then plug the Fold 7 into that charger for a minute and unplug it. Save the
   research log. Answers: did Listen say "Power line heard" near the charger, and did "Power looks off" show after the
   unplug?
4. **Q4, a placeholder clip during a send.** The laptop on `/src/district/` with **Listen for phones** on, 1 m away.
   Shelter mode, **Care**: start a count (its start clip, a short tone today, plays), then on **Report** send **I am
   OK** straight away. Save the heard-packet log. Answers: did the tone play, and did the laptop hear the OK?

### FT-39b: two phones, the laptop board and the iPhone

5. **Q5, setup end to end.** On the laptop, `/src/board/`: **Create a site code** with 4 places and name them. On
   phone 1 (the Fold 7) and phone 2: clear the site's data, **Set up for a real place**, join the site with the code
   (phone 2 types the numbers, not the words), create a family on phone 1 and join it on phone 2, and run **Test with a
   second phone** at 1 m. Answers: did both phones join the site and the family, and did the test pass?
6. **Q6, a site request on the board.** On the board press **Listen**. Phone 2, **Report**: a need, **Send to**
   **Shelter staff**, place 2, at 1 m from the laptop. Then the same with **Family and shelter staff (two messages)**.
   Save the board's CSV and phone 1's heard-packet log. Answers: did the request show on the board at place 2, did
   phone 1 show only the family copy, and did both the board and the phone show the line that anyone with the site
   code can read and fake these requests?
7. **Q7, high-risk mode.** Phone 2, **Settings**, turn on **High-risk mode**. Send **I am OK** with one short press
   (it must not send), then hold **Send now** for 1 second. Answers: did the short press only arm it, did the hold
   send, and is the heard-packet log gone?
8. **Q8, the iPhone (Home Screen app, listening on).** With Silent off, then on: a Care step clip, and **Read aloud**
   on an alert (judge mode's hum at 30 cm brings AMBER). Answers for each: heard or not, loud enough at arm's length,
   and from which speaker. Not yet tested on an iPhone until this step passes.

### What to send back (Part Q)

- The research log from Q3, the heard-packet logs from Q4 and Q6, and the board's CSV from Q6.
- The answer sheet with its times, the phones' models and Chrome or iOS versions.

Fill in this table, then copy it into docs/device-results.md with the laptop's gateway log text under it. Filled in below from the runs of Nov 19 and Nov 20; details in docs/device-results.md.

| Part | Check | Distance | Pass / fail | Notes (times, tier, text seen) |
| --- | --- | --- | --- | --- |
| A | GREEN after calibration | 30 cm | Pass | Nov 19 |
| A | AMBER | 30 cm | Pass | Nov 19 |
| A | RED | 30 cm | Pass | Nov 19 |
| A | NO HUM after the cut | 30 cm | Pass | Nov 19, at about 80 s |
| B | Phone passed on the laptop's report | 30 cm | Pass | Nov 19, one relay hop |
| B | Ledger (now Odds) shows 1 public report | | Not reported | |
| C | Family board row for the other member | 30 cm | Pass | Nov 19 |
| D | AMBER after about 50 taps (build of Nov 19: tiers on live counts) | | Pass, in a browser | Nov 19; on the phone in L1 |
| D | RED at once on a danger sign | | Pass | Nov 19, on the phone, medicine request verified |
| E | Judge mode plays end to end | | Pass | Nov 19 |
| F | OK verified, LIVE on board | 30 cm | Pass | Nov 19 |
| F | OK verified | 1 m | Pass | Nov 19 |
| F | OK verified | 3 m | Pass | Nov 19 |
| F | Row stays when switching rule | | Pass | Nov 19 |
| G | Fifteen rows, badges, labels (laptop) | | Pass | Nov 19 |
| G | Week plays to the end (laptop) | | Pass | Nov 19 |
| G | Stress week caption and losses | | Pass | Nov 19 |
| G | Coverage matrix, fifteen cards | | Pass | Nov 19 |
| G | Same pages on the phone, no sideways scroll | | Pass | Nov 19 |
| H | Installed to the home screen | | Pass | Nov 19 |
| H | Opens and listens in Airplane mode | | Pass | Nov 19 |
| I | Quiet room: not "running" | | Pass | Nov 20, stayed on "listening" with the fan off |
| I | Fan on: "running" | 1 m | Pass at 3 m | Nov 20, fan 3 m away |
| I | Fan off: alert within 5 s (x3) | 1 m | Pass at 3 m, x3 not reported | Nov 20, fan 3 m away, one stop alert timed at about 5 s; fan log shows two stops and two restarts in its last 300 s |
| I | Talk and noise: no alert | 1 m | Not reported | |
| I | Fan off while talking: alert | 1 m | Not reported | |
| J | Coughs counted (of 10) | 1 m | Fail | Nov 20, about 2 of 10, even at close range |
| J | False counts in 5 min of talk, clap, drop | 1 m | Not reported | |
| K | OK verified / sent | 1 m | Pass | Nov 20, 10 / 10, no rejects |
| K | OK verified / sent | 3 m | Pass | Nov 20, 10 / 10, no rejects |
| K | Clips filmed (A and F) | | Done | Nov 20, tiers.mp4 and send.mp4 |
| L1 | Tap count: AMBER at about 50 taps (build of Nov 20: tiers on live counts) | | Pass | N = 47 |
| L1 | Tap count: GREEN at about 30 taps (build of Nov 20) | | Pass | N = 35 |
| L2 | Odds line at AMBER and RED ("no data yet"), gone at GREEN and NO HUM | 30 cm | Pass | Nov 20 |
| L3 | HOLD WATER: 1 sender, unconfirmed | 30 cm | Pass | Nov 20 |
| L3 | HOLD WATER: same window again, still 1 sender | 30 cm | Pass | Nov 20 |
| L3 | HOLD WATER: 2 senders, unconfirmed | 30 cm | Pass | Nov 20 |
| L3 | HOLD WATER: 3 senders, no "unconfirmed" | 30 cm | Pass | Nov 20 |
| L3 | ROUTE: 1 sender, unconfirmed | 30 cm | Pass | Nov 20 |
| L4 | Ledger digest: phone shows the same 12 characters | 30 cm | Pass | Nov 20, STRATUM rule: digest fd297d64609f on the laptop and in the phone's inbox (packet LIVE). The first try used the Directorate rule, which has no digest to send |
| L5 | Optional: 67% on Odds and on the Listen line | 30 cm | Not run | |
| M | Optional: sick report row, 3 people from 1 sender | 30 cm | Pass | Nov 20 |
| M | Optional: fan stopped row, 1 sender, unconfirmed | 30 cm | Pass | Nov 20, on top |
| N | Buzz once at AMBER, three times at RED | 30 cm | Pass | Nov 20, weak at 200 ms; retested at 500 ms: clearly felt |
| A | Tiers with the chaptered story (Calibrate) | 30 cm | Not run yet | Wave 2 |
| A2 | PAUSED and Resume listening: screen off, a call, microphone permission off | | Not run yet | Wave 2 |
| N | Banner on every tab; buzz and flash again every 30 s until Seen | 30 cm | Not run yet | Wave 2 |
| N3 | Not-listening notice with the phone locked; a tap opens the app (cover and inner screen) | | Not run yet | Wave 2 |
| D, L1 | Counter-only card: N breaths in 60 s, no colour or advice; Try Ana's count SIMULATED | | Not run yet | Wave 3 |
| O1 | Send wording, played line, one short buzz; authenticated / sent | 1 m | Not run yet | Wave 3 |
| O1 | Send wording, played line, one short buzz; authenticated / sent | 3 m | Not run yet | Wave 3 |
| O2 | Self-hear line: volume up, volume at zero, Bluetooth, not listening | 30 cm | Not run yet | Wave 3 |
| O3 | Heard relayed with a second device on Pass on; Heard by 1 family phone | 1 to 2 m | Not run yet | Wave 3 |
| O4 | Pass on Off on a fresh install; no own sound under Off or Receive only | | Not run yet | Wave 3 |
| O5 | TalkBack 10-send test: authenticated / sent, silent during the tones | 1 m | Not run yet | Wave 3 |
| O6 | Words once, Copy, keys after a reload and a browser restart, PIN, Remove everything | | Not run yet | Wave 3 |
| O7 | TalkBack over every tab; sent and count-end buzzes told apart from alerts | | Not run yet | Wave 3 |
| O8 | Listen tier card, Do now, Why, strip, Your level | 30 cm | Not run yet | Wave 3 |
| O9 | Heard-packet log CSV after the FT-26 run | | Not run yet | Wave 3 |
| P: A | iPhone, Safari tab: microphone, hum at 30 cm, quiet levels, screen on, locked, a call and Siri, Settings lines | 30 cm | Not run yet | Wave 3i |
| P: B | iPhone sounds: send modes with Silent on and off, Bluetooth, the iPhone receiving, Alert sound, Care, Pass on, judge mode's hum, a neighbour ignoring the tones | 1 m, 3 m | Not run yet | Wave 3i |
| P: C | iPhone, Home Screen app: separate copy, microphone prompts, the notice, screen on, offline, share sheet, Remove everything, Update | | Not run yet | Wave 3i |
| P: D | VoiceOver in the Home Screen app | | Not run yet | Wave 3i |
| P: E, F | Layout in each Safari tab layout, District 7's jump; Mic Mode in Control Center | | Not run yet | Wave 3i |
| P: G, H | Optional: an iPhone on iOS 18; the District 7 gateway on a Mac | | Not run yet | Wave 3i |
