# FT-16 run sheet: the native spike with the screen off

For the founder. It decides gate G-NATIVE (section 7 below). Everything the phone does in this sheet is **not tested
on a device** until this run is recorded in `docs/device-results.md`; the "expected" notes say what the code is
written to do, nothing more. Results come back as CSV files, not screenshots. Every result line is blank: fill it in.

Order: steps 1 to 3 once per phone; step 4 (1 h screen off) once per variant on one phone, the Fold 7 first; step 5
(forced Doze) on that phone; step 6 (8 h) on all three phones at once.

## 1. What you need

- Three Android phones (FT-37), Android 8 or later, charged. The Fold 7 is one of them.
- The laptop with this repository, Node 24 and `npm ci` done at the root; Android platform tools (`adb`); a USB cable.
- A quiet room and a table. The laptop plugged in, its sleep turned off, its volume about 70%.
- The APK from CI (README, "Build in CI and get the APK"): `app-debug.apk`.

## 2. The laptop beacon (every step)

1. In the repository: `npm run dev`. Open `http://localhost:5173/spikes/beacon.html` in Chrome.
2. **Family words**: leave the six demo words, or type six of your own (then use the same six on every phone).
   **Member**: 201. **Minutes between OKs**: 5. **Tier**: GREEN.
3. Before each step, reload the page (a fresh log per step). After each step, click **Stop**, then **Export CSV**.
   The page warns before a reload that would lose rows not exported yet.
4. Keep the beacon tab in front for the whole step. **Start** begins the hum and sends one family OK every 5 minutes,
   the first 5 minutes after Start; **Send one OK now** sends one at once. Each send is a row in the CSV with its time
   and packet hex. The OKs go out with no hops left, so no phone passes them on and the phones stay silent.
   For the same reason a phone shows and says each beacon OK as "Passed on 3 times (not verified)": no phone passed
   it on, the phone heard the laptop directly.

## 3. Set up each phone (once, about 10 minutes)

1. Connect the phone by USB with USB debugging on (README, "Install over USB"), then `adb install app-debug.apk`.
2. Turn the ringer and Do Not Disturb off (the notices are part of the test). Media volume does not matter.
3. Open **STRATUM spike**. Then follow the table, writing each answer down.

| Check | Do | Write down |
| --- | --- | --- |
| C1 opens offline | The app has no network permission. Does the phone page open on the Listen tab? | yes / no: ________ |
| C2 family | **Family** tab, **Join with six words**: type the beacon's six words, tap **Join family** | joined: ________ |
| C3 listen | **Listen** tab, **Start listening**. Allow the microphone, then allow notifications if asked | "STRATUM is listening" notice with **Stop** in the shade: ________ |
| C4 control | Phone on the table 50 cm from the laptop speaker, microphone towards it, screen on. Beacon: **Start**, then **Send one OK now** | the OK in the Family inbox: ________ |
| C5 need, screen off | Laptop: open `http://localhost:5173/src/phone/` in a second tab, join the same family, **Report** tab, pick a level and sector, tap any button under **Needs**, **Family only**, **Send now**. Press the phone's power button just before **Send now** | after 30 s, wake the phone: a "STRATUM: a family need" notice? ________ |
| C6 stop | Pull down the shade, tap **Stop** in the listening notice, open the app | Listen shows **Start listening** again: ________ |
| C7 log | Open **STRATUM spike settings** (its own icon), **Share run log (CSV)**, send it to the laptop | the CSV has `open`, `service-start` and `packet` rows: ________ |

Then in STRATUM spike settings tap **Clear run log**, and on the beacon click **Stop**.

Phone details are in the run log's `open` row (model, Android, WebView). Also write down the battery setting for
STRATUM spike (Settings, Apps, STRATUM spike, Battery; leave it as it is): ________

## 4. One hour, screen off, per variant (one phone, about 3.5 hours)

Run this three times on the Fold 7, once per variant: **As is**, **Kept reported visible**, **Audible keep-alive**.
Repeat it on the other phones if there is time. Phone unplugged, at 50 cm, microphone towards the laptop.

| Time | Phone | Laptop | Write down |
| --- | --- | --- | --- |
| before | STRATUM spike settings: pick the variant, tap **Clear run log** | Reload the beacon; Tier GREEN; Minutes 5 | variant: ________ |
| 0:00 | STRATUM spike, **Listen**, **Start listening**. Wait until the card shows a tier (about 35 s) | **Start** | battery %: ________ |
| 0:02 | Press the power button: screen off. Do not touch it again until 1:01 | | time: ________ |
| 0:30 | | Tier **RED** | |
| 0:40 | | Tier **GREEN** | |
| 1:00 | | When the page shows 12 OKs sent: **Stop**, **Export CSV** | |
| 1:01 | Wake and unlock. What does Listen show? How many OKs in the Family inbox? Any notices in the shade? | | Listen: ________ inbox: ________ notices: ________ |
| 1:03 | Tap **Stop listening**. STRATUM spike settings, **Share run log (CSV)** | | battery %: ________ |
| after | | `node native/tools/match.mjs <phone.csv> <beacon.csv>` | decoded share and gaps, below |

Expected from the code, not tested on a device: in **As is** and **Audible keep-alive** the page is told it is hidden,
so the app pauses the hum and no RED notice comes at 0:30; packets are still decoded if the WebView keeps running and
sound keeps arriving. In **Kept reported visible** the page never pauses, so the RED at 0:30 should become a notice.
The tier is read against what the phone heard when it calibrated, so a phone that paused calibrates again on whatever
hum it hears next.

Name the files so they pair: `S4-asis-fold7-phone.csv` and `S4-asis-fold7-beacon.csv`, and so on.

| Variant | Phone | OKs decoded (of 12) | Share | Gaps (start to end) | Listening at the end | Battery used | RED notice at 0:30 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| As is | Fold 7 | | | | | | |
| Kept reported visible | Fold 7 | | | | | | |
| Audible keep-alive | Fold 7 | | | | | | |

## 5. Forced Doze (30 minutes, the same phone)

Run it with every variant that decoded at least one OK in step 4; if none did, run it with **As is** and say so.
The phone stays on USB for the `adb` commands; `battery unplug` makes it act as if unplugged.

| Time | Phone | Laptop | Write down |
| --- | --- | --- | --- |
| before | Pick the variant, **Clear run log** | Reload the beacon; Tier GREEN; Minutes 5 | variant: ________ |
| 0:00 | **Listen**, **Start listening**, wait for a tier | **Start** | |
| 0:01 | Screen off | `adb shell dumpsys battery unplug`, then `adb shell dumpsys deviceidle force-idle`, then `adb shell dumpsys deviceidle get deep` | prints IDLE: ________ |
| 0:30 | | When the page shows 6 OKs sent: `adb shell dumpsys deviceidle unforce`, then `adb shell dumpsys battery reset`. Beacon: **Stop**, **Export CSV** | |
| 0:31 | Wake, unlock, look at Listen and the Family inbox; **Stop listening**; share the run log | `node native/tools/match.mjs <phone.csv> <beacon.csv>` | below |

The run log's `doze` column says `idle` for the rows written while Doze was on; a gap in its minute ticks means the
phone slept. Ticks that go on with a blank `reading` and a growing `page_age_s` mean the page stopped while the
service ran; the matcher lists these as page silences.

| Variant | OKs decoded (of 6) | Share | Gaps | Ticks missing while idle | Listening at the end |
| --- | --- | --- | --- | --- | --- |
| | | | | | |
| | | | | | |

## 6. Eight hours, unattended, three phones (overnight)

All three phones on the variant with the best share in step 4 (on a tie, **As is**: it needs no workaround). Each
phone charged to 100% and unplugged, at 50 cm around the laptop, microphones towards it. Beacon: reload, Tier GREEN,
Minutes 5 (96 OKs in 8 hours), **Start**. On each phone: **Clear run log**, **Start listening**, wait for a tier,
screen off. Do not touch anything for 8 hours. Then, when the page shows 96 OKs sent: beacon **Stop**, **Export CSV**; on each phone write down what
Listen shows, **Stop listening**, share the run log; run the matcher once per phone against the one beacon CSV.

| Phone | Variant | Start | End | OKs decoded (of 96) | Share | Gaps (start to end) | Log silences / page silences | Listening at the end | Battery start | Battery end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fold 7 | | | | | | | | | | |
| | | | | | | | | | | |
| | | | | | | | | | | |

## 7. Gate G-NATIVE, as the plan states it

- Master plan, wave 7: "The founder's run of N.1 (FT-16: 8 h screen off on 3 phones, forced Doze) says whether the
  WebView keeps decoding with the screen off under the foreground service ("3-lite"). Go: build this wave after wave
  6, so the first published APK and checksum speak v4. No-go: the founder decides whether to fund the Kotlin audio
  port ("3-full", 35 to 60 person-days by the app study); until then this wave is replaced by the no-go list below."
  (The no-go list is in the master plan.)
- The app study's Gate 1: "Test B passes on 3 phones: go 3-lite. Otherwise go 3-full." Test B: "Capacitor shell plus
  a `microphone` foreground service; the web pipeline runs with the screen off for 8 hours on 3 phones; also under
  `adb shell dumpsys deviceidle force-idle`."
- D-05: "Decide on the CSV evidence only."

The plan sets no numeric pass mark. If you want one, write it here before the run: ________

Decision: ________ Date: ________

## 8. Send back

- Every phone CSV and its beacon CSV, named by step, variant and phone.
- The output of `node native/tools/match.mjs` for each pair.
- The tables above, filled in, with the C1 to C7 answers and each phone's battery setting.
