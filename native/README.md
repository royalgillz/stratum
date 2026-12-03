# Native spike (Track N.1, with N.4's tools)

A throwaway Android shell that answers one question for gate G-NATIVE: does the phone app keep listening and decoding
with the screen off when it runs in a WebView under a microphone foreground service? It wraps the web app's own build
(`dist/`) in Capacitor 9.0.0 and adds as little native code as the question needs. It is not the product: the app id
`org.stratum.spike` and the name "STRATUM spike" are for this spike only, and wave 7 builds the product only if the
founder's runs (FT-16, [RUN-SHEET.md](RUN-SHEET.md)) say go.

**Status: not tested on a device.** Every line below about what happens on a phone is what the code is written to do.
Nothing here is a device result until FT-16's run is recorded in `docs/device-results.md`.

## What is in it

| Path | What |
| --- | --- |
| `package.json`, `package-lock.json` | Its own package: `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, all 9.0.0. The root `package.json` gains nothing. |
| `capacitor.config.json` | Web files from `../dist` (run `npm run build` at the root first); the app opens `/src/phone/index.html`. |
| `bridge.ts`, `bridge_test.mjs` | The bridge between the phone page and the shell, and its tests. |
| `scripts/inject.mjs` | Adds the bridge to the phone page of the Android copy after every `cap copy` and `cap sync`. |
| `android/` | The project `npx cap add android` generated, plus the Kotlin below. |
| `android/app/src/main/java/org/stratum/spike/` | `ListenService`, `StratumPlugin`, `SpikeWebView`, `SettingsActivity`, `RunLog`, `Variant`, `MainActivity`. |
| `tools/match.mjs` (N.4) | Matches the phone's run log with the laptop beacon's CSV (`spikes/beacon.html`). |
| `RUN-SHEET.md` | FT-16, step by step. |

## How it works

- **ListenService** is a foreground service of type `microphone`. While it runs, the app counts as in use, so Android
  does not silence the WebView's microphone when the screen goes off. It opens no microphone itself: the page's own
  `getUserMedia` does, through the WebView's permission flow (Capacitor asks for `RECORD_AUDIO`). It is started only
  from the Listen tap while the app is on screen (Android 14's rule for a microphone service), and stopped by the app's
  Stop or by Stop in its notice, "STRATUM is listening". It also stops when the page that listens is gone: the app's
  screen closed (Back closes it on Android 11 and older), the app swiped from recents, or the page reloaded (the bridge
  finds the service running at load and stops it).
- **The Stratum plugin** (in the app module, no extra package) is what the page calls:

  | Call | Does |
  | --- | --- |
  | `state()` | `{ variant, notifications, running, error }` |
  | `start()` | On Android 13 and later asks for `POST_NOTIFICATIONS`, then starts ListenService (refused if the microphone permission is not granted) |
  | `stop()` | Stops ListenService |
  | `notify({ kind, title, body })` | A native notice for an alert the page raised, posted only while the app is off screen and its notices are on; returns `{ posted }` |
  | `cancel({ kind })` | Takes that notice down |
  | `requestNotifications()` | For the page's own notice switch (Settings, When listening stops) |
  | `report({ reading?, packet?, at })` | The Listen card's reading as shown, or a decoded packet's hex, for the run log |

  Events to the page: `state` when the app comes back on screen, `stopRequested` when Stop is tapped in the notice.
- **The bridge** (`bridge.ts`) only reads the phone page's DOM and never changes the web app. Listen hides its intro
  exactly while listening: the bridge starts ListenService then, and stops it when the intro shows again. While the app
  is off screen, the alert banner's RED and fan stop (still on) and family need (heard once) become native notices, again
  at the banner's 30 s pulse until Seen. A WebView has no Notification API, so the bridge stands in for it and for the
  service worker's notices: the app's own "not listening" notice becomes a native one. Stop in the listening notice
  taps the page's own Stop.
- **How the bridge gets in, and why that way.** `scripts/inject.mjs` runs as Capacitor's `capacitor:copy:after` hook.
  It compiles `bridge.ts` with Node's own type stripping (no compiler to install) into `native-bridge.js` beside the
  copied web files, and adds one `<script src="/native-bridge.js">` last in the body of the copied phone page. This is
  the least invasive way: `dist/` and the web app are untouched; a plain script from the page's own origin is allowed
  by the page's Content-Security-Policy as built (`script-src 'self'`), so the policy is not loosened; and a plain
  script in the body runs before the app's deferred module scripts, so the notice stand-in is in place before the app
  looks for one. Injecting from the plugin at page load was the other choice: it races the app's own scripts, and
  injecting before them means a document-start script from native code, more code for the same result. Capacitor's
  own script reaches the page as a document-start script, which the page's policy does not block; on a WebView too
  old for that, Capacitor inserts an inline script right after `<head>`, before the policy's meta tag, and a policy set
  by a meta tag does not apply to what comes before it, so that script is expected to run too (not tested on a device).
- **Three WebView variants in one APK**, picked in **STRATUM spike settings** (its own launcher icon), default
  "as is". Stop listening before changing it; every run log row says which variant was in use.
  1. *As is*: the WebView as Capacitor ships it. The page is told when it is hidden, and the app then pauses the hum
     and fan (messages are still decoded while sound arrives), as in a browser.
  2. *Kept reported visible*: `SpikeWebView` never passes on that its window was hidden, so the page is never told it
     is hidden and never pauses, even with the screen off.
  3. *Audible keep-alive*: while listening, the bridge plays a 30 Hz tone at about -50 dBFS, below the fan band
     (150 to 1,700 Hz), the hum band (795 to 805 Hz) and 50 Hz mains, so the browser counts the page as playing sound.
     This is a sound the user did not tap for (rule 10): it exists only as a test variant, off unless the tester picks
     it, and the picker says so.
- **The run log** (`runlog.csv` in the app's own files) has one row a minute while listening, one per packet the page's
  modem decoded, and one per screen change, start, stop, notice, app open and app close. Columns: `time, event,
  variant, screen, service, doze, reading, packet_hex, battery_pct, charging, page_age_s, note`. The reading is the
  Listen card's two lines as the page showed them, written only if the page reported it in the last 90 s;
  `page_age_s` says how long the page has been silent. Nothing is filled in for the page. Share it from Spike settings, **Share run log (CSV)**.
  It holds the hex of every packet heard (other families' too, still encrypted) and stays on the phone until shared:
  clear it after the run.

## Build in CI and get the APK

`.github/workflows/android.yml` runs on every branch push that touches `native/`, the workflow, `src/phone/` or
`src/audio/modem.ts` (the page the bridge reads), and by hand: GitHub, **Actions**, **Android spike**, **Run
workflow** (or `gh workflow run android.yml --ref native/spike`). It builds `dist/` at the root, type-checks the
bridge, runs the tests below, runs `cap sync` and `gradlew assembleDebug`, lists the APK's permissions and fails if
`INTERNET` is among them (or if the list is empty). Download the artifact **stratum-spike-debug-apk** from the run's
page, or, in a folder outside the repository (it holds `app-debug.apk` and `permissions.txt`):

```sh
gh run list --workflow android.yml --limit 3
gh run download <run id> -n stratum-spike-debug-apk
```

Building on your own machine is possible but not needed (Android Studio 2026.1.4 or the SDK command-line tools, and
2 to 4 GB of free memory for Gradle): `npm run build` at the root, then in `native/`: `npm ci`, `npx cap sync android`,
and in `native/android/`: `./gradlew assembleDebug`.

## Install over USB

1. On the phone: Settings, About phone, tap **Build number** seven times; then Developer options, **USB debugging** on.
2. Connect the cable, accept the computer's key on the phone, and check `adb devices` lists it.
3. `adb install app-debug.apk`

Each CI run signs with its own throwaway debug key, so a newer APK will not install over an older one. Share the run
log first, then `adb uninstall org.stratum.spike` (this deletes the run log and the page's data, family words
included), then install again.

## The two decisions behind it

- **D-04 (approved).** Capacitor lives only in this package and consumes `dist/`; the root `package.json` and its
  lockfile gain nothing, and deleting `native/` removes it all. It is build-time wrapping: at run time the app makes no
  network call. The manifest removes `INTERNET` (`tools:node="remove"`, so no library can bring it back) and CI fails
  if the built APK has it. That the WebView still loads the app from the APK with no `INTERNET` permission is not
  tested on a device: install, open, and check the Listen tab appears (RUN-SHEET step 3). The Capacitor CLI's
  telemetry is turned off in CI (`CAP_TELEMETRY_DISABLED`). Cloud backup is off, because the page keeps family keys in
  its storage.
- **D-14 (default).** CI builds unsigned for release: the debug APK is signed only with the debug key Gradle makes on
  the runner, thrown away with it. No release key is ever in CI; a release build is signed by the founder on their
  own machine.

## Permissions (the merged manifest)

`RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS` (the WebView's microphone flow asks for both), `FOREGROUND_SERVICE`,
`FOREGROUND_SERVICE_MICROPHONE`, `POST_NOTIFICATIONS` (asked at the Listen tap on Android 13 and later), `VIBRATE`
(the page's own alert buzz). AndroidX Core adds its own `org.stratum.spike.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
a signature permission no other app can hold. No `INTERNET`. Every run's artifact carries `permissions.txt`, the list
read back from the APK.

## Tests

- `npm test` here: `node --test` over `bridge_test.mjs` (the bridge's pure parts, the compiled script run in a bare
  context, and a check that the phone page still has every element and attribute the bridge reads) and
  `tools/match_test.mjs` (the matcher on fixture CSVs).
- `npx tsc -p native/tsconfig.json` at the root: the bridge's type check with the root's TypeScript.
- The Kotlin is compiled only by CI's Gradle build; it has no unit tests (the spike's evidence is the device run).

## Known limits

- The banner shows one alert, the worst: a family need heard while an unseen RED or fan stop holds the banner gets no
  notice of its own.
- Stop in the notice while the page is paused (hidden, as is): the service stops at once; the page's own Stop is
  tapped when the page is back and listening.
- After Android kills the app, nothing restarts listening: Android does not allow a microphone service to start from
  the background. The run log then simply stops; `tools/match.mjs` reports the silence.
