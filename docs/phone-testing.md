# Testing on a phone

How to run your local build on a real Android phone, and how the browser tests stand in for a microphone. The full
device run sheet, with expected results, is [rung-test.md](rung-test.md); results go in
[device-results.md](device-results.md).

## Your local build on the phone, over USB

The microphone, vibration and the service worker need a secure page: `https`, or `http://localhost`. A laptop's
address on the Wi-Fi (`http://192.168...`) is neither, so Chrome on the phone will not open the microphone there. USB
port forwarding makes the laptop's server appear as `localhost` on the phone.

1. Phone: Settings, About phone, Software information, tap **Build number** seven times; then Settings, Developer
   options, turn on **USB debugging**. Connect the phone by USB and allow the laptop when asked.
2. Laptop: `npm run dev` (Vite, port 5173), or `npm run build` then `npm run preview` (port 4173) to test the offline
   copy, the Update prompt and the Content-Security-Policy, which exist only in the build.
3. Laptop, in Chrome: open `chrome://inspect/#devices`, click **Port forwarding**, add port `5173` (or `4173`) to
   `localhost:5173` (or `localhost:4173`), tick **Enable port forwarding**, click **Done**. Keep that tab open.
   With Android platform tools installed, `adb reverse tcp:5173 tcp:5173` does the same.
4. Phone, in Chrome: open `http://localhost:5173/src/phone/` (or `4173`). The microphone prompt now appears.
5. To see the phone page's console and errors: `chrome://inspect/#devices` on the laptop, **inspect** under the
   phone's tab.

Notes:

- The service worker is in the build only, so `npm run dev` never saves an offline copy. After testing a build, the
  phone keeps that build's worker for `localhost:4173`: clear it in Chrome's site settings, or tap **Update** when a
  newer build is served.
- Judge mode on the laptop is the hum source: open `/src/district/judge.html`, keep **Sound** pressed, and press
  **Calibrate** on the story's control bar so the phone hears the full 30 s calibration in real time (**Play**
  fast-forwards it, which a listening phone cannot follow). Phone about 30 cm from the laptop speaker, its bottom edge
  (the microphone) facing it.
- Do Not Disturb on the phone keeps notification sounds out of the microphone.

## The fake microphone in the browser tests

The e2e specs never play real sound. `playwright.config.ts` starts Chromium with `--use-fake-ui-for-media-stream` and
`--use-fake-device-for-media-stream`: the microphone is granted without a prompt and plays Chromium's test beep, not a
grid hum. So a spec that presses **Start listening** checks the honest answer (CALIBRATING or NO HUM, never a tier
the beep did not earn). WebKit has no such flags: on the `iphone`, `iphone-se` and `ipad` projects, specs that listen
use `fakeMic` from `e2e/layout.ts`, a synthetic microphone with room, fan and hum switches, and `stubPlatform` stands
in for what an iPhone's browser offers. Neither is an iPhone; the iPhone run sheet is Part P of
[rung-test.md](rung-test.md).

To check what the screens do with a tier, a packet or an alert, the specs feed the app through its real event path:

1. An init script wraps `EventTarget.prototype.addEventListener` and keeps the object that gets the app's `reading`
   (or `packet`, `relayed`) listener on `window` (`hookApp` in `e2e/listen.spec.ts`).
2. The test dispatches a `CustomEvent` to it, for example `reading` with `{ tier: 'RED', deviationMHz: -200, label:
   'LIVE', ... }`, or `packet` with a decoded packet (`e2e/family-board.spec.ts`).
3. The screens, the alert banner and the live region react as they would to the microphone.

Pauses are tested the same way: `e2e/listen-pause.spec.ts` fires the microphone track's `mute` and `ended` events, the
audio context's state changes and `visibilitychange`.

## The bench page

The CPU bench page, `http://localhost:5173/spikes/cpu-bench.html`, measures the tracker's and the modem's cost per
second of audio, and the key-derivation time, on the phone itself. Like every page in `spikes/`, it is served by
`npm run dev` only and never ships in the build. Open it on the phone through the same port forwarding, tap **Run**,
then **Save CSV**; results go in [spikes.md](spikes.md).

The heard-packet log (Settings, **Sending and passing on**, **Download the log (CSV)**) and the fan test log (Settings,
**Listen and alerts**) are the CSV files a device report sends instead of screenshots.
