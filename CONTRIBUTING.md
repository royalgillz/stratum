# Contributing

Thank you for helping. STRATUM is small on purpose: no server, no accounts, no language model, no network call at run
time, and every number on screen labelled LIVE, REPLAY or SIMULATED. A change that keeps those holds is welcome.

Security problems go through [SECURITY.md](SECURITY.md), not a public issue.

## Setup

- Node 24 (the exact version for regenerating evidence is in `.nvmrc`: 24.16.0).
- `npm ci`, then `npx playwright install chromium webkit` for the browser tests.
- `npm run hooks` once: it installs the pre-push word check (below).
- `npm run dev` serves every page, the spike pages included, with no service worker. For the offline copy, the update
  prompt and the Content-Security-Policy, build and serve the build: `npm run build`, then `npm run preview`.
- To try the phone app on a real phone over USB: [docs/phone-testing.md](docs/phone-testing.md).

## Tests, from fast to slow

| Command | What it runs | Time on one Windows laptop |
| --- | --- | --- |
| `npm run typecheck` | `tsc` over the whole repo | under a minute |
| `npm test` | Vitest: every unit test except the slow ones; includes `src/district/claims.test.ts` | about 5 min with two workers |
| `npm run test:slow` | wall-clock budgets and the checked multi-week runs (`speed.test.ts`, `adapters/index.test.ts`, `district.test.ts`) | about 4 to 7 min |
| `npm run check` | spec links, `[x]` specs cited by a test, `src/core` rules, no em-dash in any tracked text file | seconds |
| `npm run build`, then `npm run guard:dist` | the build, then the release guard: no key material, `.env` files, spike pages or locally excluded paths in `dist/` | under a minute |
| `npm run e2e` | Playwright on ten projects (below), 3,135 tests, 201 of them on `zoom200`; the skips are mostly WebKit lacking an API on Windows | not timed locally at this size: run the specs you touched and let CI run the rest |
| `npm run evidence:check` | regenerates every file in `public/evidence/` and fails on any byte difference | about 30 min with two jobs |
| `npm run build:field` | the field build in `dist-field/`: the phone app, the staff board and the trainer only, the field manifest, no Hollow-only strings; then the release guard and the fiction scan (`scripts/fiction-scan.mjs`: no word of the Hollow's story ships) | under a minute |
| `npm run release:zip` | the field build zipped as `site/` with the host-it-yourself readme and `SHA256SUMS`, in `dist/release/`; the same files give the same zip, byte for byte | under a minute |

CI runs on every push to `main` and to a `wave*/all` integration branch, and on pull requests: typecheck, both unit
tiers, `check`, the build and the guard in one job, `evidence:check` in its own job, the seven Chromium e2e projects in
three shards on Linux, and the three WebKit projects in three shards on macOS (`e2e-webkit`, a 60-minute limit;
Playwright calls its macOS WebKit the closest to Safari). On 5 Dec 2026 its slowest job took under 11 minutes. Run CI by
hand on any branch (`workflow_dispatch`) to get the WebKit job before a merge.

Other scripts, run by hand:

- `node scripts/strings.mjs [--lang <code>] [--out <file.csv>]`: the translator's file (key, English, where it shows,
  a length limit, an empty translation column; with `--lang`, only the keys that language lacks). Never committed.
- `node scripts/verify-ledger.mjs <ledger.json> [--digest <hex>]`: checks a ledger's two hash chains with Node alone.
- `node scripts/perf-iso.mjs [url]`: District 7's 3D frame rate in headless Chromium, against a built page being served.
- `node src/guide.mjs`: the residents' picture guide in `docs/partner-pack/guide/<lang>/`, against the field build being
  served; run at release.
- `UPDATE=1 npx vitest run docs/partner-pack`: regenerates the partner pack's retention table from the registry, after
  a store is registered or changed.

**Claims are tests.** `claims.test.ts` reads the README, the home page, judge mode's script and `docs/coverage.md` and
checks each headline number against `public/evidence/*.json`. When it fails, a stated number no longer matches the
evidence: change the wording to follow the evidence, never the other way round.

**e2e projects.** Every UI test runs in Chromium on desktop (1920 x 1080), laptop (1366 x 768), tablet (820 x 1180),
phone (412 x 915), fold6-cover (369 x 905) and fold6-open (714 x 831), and in WebKit on `iphone` (iPhone 17,
402 x 681), `iphone-se` (375 x 667) and `ipad` (iPad Mini, 768 x 1024), with 30 s a test (120 s in WebKit), 20 s a page load and two retries; a pass on a retry is reported as flaky. The
phone app's specs also run on `zoom200` (195 x 422, a 390 px phone at 200% zoom). The WebKit projects are Safari's
engine on Windows or macOS, not an iPhone: no Silent switch, no audio route, no vibration, no Home Screen storage, no
VoiceOver, so a pass there is never a device result. Useful forms:

```sh
npx playwright test e2e/judge.spec.ts --project=phone      # one spec, one project
PW_PORT=8650 npx playwright test --workers=1               # a second worktree on its own port, one browser at a time
```

**WebKit helpers** (`e2e/layout.ts`; a spec that uses them imports `test` from `./layout.ts`):

- `needs('mediaDevices', 'AudioContext', 'Notification')` skips a file or block where the browser lacks the API,
  checked by feature, never by project name, so a WebKit run that has the API keeps the spec.
- `fakeMic(page)` is one synthetic microphone for every spec that listens (room, fan and hum switches on `window.mic`).
  Chromium's fake-device flags are set on the Chromium projects only.
- `stubPlatform(page, IPHONE_TAB)` (or `IPHONE_APP`) sets, before the page loads, every feature
  `src/shared/platform.ts` reads: no `vibrate`, no `Notification`, an audio session, touch points, the display mode,
  file sharing. What the page then did (buzzes, notices, audio session types, wake lock requests, files
  shared) is on `window.platformStub`. This is
  how a spec drives the iPhone lines on any project; it is never a claim that the iPhone behaves that way.
- Safari does not focus a clicked button: a test where keyboard focus is the point presses the control by keyboard, and
  the app moves focus itself after a tap where it matters (Family, Seen, judge mode, District 7).
- Playwright's routing cannot hold a WebKit reload, so the never-answering network test in `offline.spec.ts` runs in
  Chromium only. District 7 is a judge page built for a laptop: under 700 px tall the fold rule is "the first map
  starts above the fold".

**Fonts differ by system.** The web pages use the system font. CI runs on Linux, where that font is DejaVu Sans, a good
deal wider than Segoe UI on Windows or SF on a Mac, so a row that just fits on your machine can wrap or scroll sideways
in CI. Leave room: let text wrap, give grid and flex children `min-width: 0`, and do not size a row to its text. Check
tight rows (District 7's control bar at 1366 px, the phone at 200% zoom, the pseudo-locale) in DejaVu Sans before you
push: install it, or serve it to the page with an `@font-face` you do not commit.

**Clocks.** A test that counts seconds on screen pauses the page clock (`page.clock.pauseAt`) and waits for the page's
IntersectionObserver to report before `clock.runFor`, so time does not move before the page can see it.

**Where every spec starts.** `playwright.config.ts` seeds `STARTED` from `e2e/layout.ts` (the first-run card dismissed,
setup done, the Hollow, English), so the phone app opens straight on its screens. A spec that wants the first-run card
uses `FIRST_VISIT`; `test.use({ start: { profile: 'shelter', lang: 'pseudo' } })`, or `PW_PROFILE` and `PW_LANG` for a
whole run, starts the phone in another profile or language. Specs reach the app through its real event path: an init
script keeps the object that gets the app's `reading` or `packet` listener (`hookApp` in `e2e/listen.spec.ts` and the
specs that copy it), and the test dispatches events to it. With `?test` in the address the phone also exposes
`window.phoneTest.hear(bytes)`, which feeds 25 bytes into the path the modem feeds (`e2e/self-hear.spec.ts`,
`e2e/report.spec.ts`).

**Which spec covers what.** The phone's shell is `shell.spec.ts` and Listen is `listen.spec.ts`. Wave 3:
`self-hear.spec.ts`, `wipe.spec.ts` (Remove everything), `retention.spec.ts` (every stored key is registered and listed
in About), `iphone.spec.ts` (what a stubbed iPhone shows in a Safari tab and in the Home Screen app) and
`platform.spec.ts` (the stub itself). Wave 4: `setup.spec.ts`, `profile.spec.ts` (the Hollow and shelter mode),
`i18n.spec.ts` (every tab and sheet in `?lang=pseudo` and `?lang=pseudo-rtl` fits and shows no plain English, and
Settings offers English only), `mains.spec.ts` (the power line monitor), `voice.spec.ts` (Read aloud and the Voice
section), `board.spec.ts` (the staff board), `trainer.spec.ts`, `site-path.spec.ts` (the site path end to end, phone to
board), `iso.spec.ts` (District 7's 3D view) and `ledger-trust.spec.ts` (Verify, Tamper and the receipt); the packet
inspector is in `district.spec.ts`. `zoom200` runs the phone app's specs only (the list is in `playwright.config.ts`),
so `iso.spec.ts` sets the 200% size itself.

**Known load flakes.** Under parallel load (several workers, or another worktree's suite running), the p10 harness test
in `src/core/adapters` and SCEN-009's speed budget can time out. Run the file alone before chasing either.

**Evidence.** `npm run evidence:check` reruns each generator on this Node in a scratch folder. Options: `--only
seven-day,gecco` (any of seven-day, stress-week, 30-day, ablations, sweeps, gecco, enf-whu), `--jobs 2`, `--enf-data
<dir>` (the ENF-WHU recordings are fetched, not committed, so `enf-whu.json` is skipped without them: see
`data/README.md`), `--keep` (keep the regenerated copies). On one laptop, two jobs (Dec 5 2026): seven-day 81 s, stress-week 62 s, 30-day
4.4 min, ablations 3.1 min, sweeps 25 min, gecco 2 s, enf-whu 23 min. It warns when Node is not the `.nvmrc` version.

## The phone app's seams

- **Strings.** Every phone string goes through `t()` (`src/phone/i18n.ts`), from one catalogue per screen in
  `src/phone/i18n/en/<namespace>.ts` (listen, report, family, odds, care, alerts, settings, setup, board, shell). Text
  in the page's HTML carries `data-t` (or `data-t-label` for an `aria-label`); a report code's name comes from
  `codeLabel()` and the `report.code.<n>` keys. Strings only the Hollow shows sit in `<namespace>.hollow.ts`, which the
  field build leaves out. Pass numbers to `t()` as numbers so they print in the language's digits, with `count()` for
  a large count; times go through `time()`. Never put a user-facing string in a screen file. A language is offered only
  once it is in `REVIEWED` after a native speaker's review (D-12); never put a machine translation in a catalogue.
  `?lang=pseudo` (longer, accented) and `?lang=pseudo-rtl` (the same, right to left) are test seams, never offered.
  District 7's gateway text is in `src/district/gateway-en.ts`.
- **Profiles and test seams.** `?profile=hollow` or `?profile=shelter` picks the profile (`src/phone/profile.ts`);
  `?memory` keeps nothing on disk; `?bridge=<name>` joins phones in one browser without sound (the trainer and the
  picture guide). The seams other screens use (`app.quiet`, `app.playBuffer`, `app.trackerConfig`, `app.autoSounds`,
  `app.heardLabel`, `placeLabel` and `PLACE_NONE`, `playClip`, `createFamily` and `joinFamily`, `requestNotice`,
  `setPin`, and District 7's `createGateway` and `placeGiven`) each have a contract test beside them (`app.test.ts`,
  `places.test.ts`, `voice.test.ts`, `profile.test.ts`, `family.test.ts`, `gateway.test.ts`).
- **What the phone keeps.** Every `localStorage` key and IndexedDB store is registered with a maximum age, in
  `src/phone/vault.ts` or with `app.registerStore`, and listed in `docs/privacy.md`. `src/phone/vault.test.ts` fails on
  a registered store the notice does not list, and `e2e/retention.spec.ts` fails on a stored key that is not
  registered. The sweep, Remove everything and Settings, About all read the same registry.
- **Sending.** Every sound the phone plays, its own sends and relays, goes through `src/phone/send.ts` and the core
  send queue (`src/core/queue`), then the app's one sound chain (`take` and `aired` in `src/phone/app.ts`); alert tones
  (`app.playCue`) use the same chain. Nothing plays straight to the audio context. `sendMode()` in `send.ts` picks the
  path: on an iPhone or iPad the microphone closes for each sound, which plays as `playback`, then reopens; elsewhere it
  stays open. On that path `SelfHeard` is `closed`, and `listen()` and `resume()` can throw `NotAllowedAfterOpen`.
  The `mic` event carries `app.micReport()` (the microphone's settings, rates and warnings). Screens talk through app events (`app.on`, `app.emit`: `reading`, `packet`,
  `arrival`, `sent`, `echo`, `reply`, `relaying`, `noise`, `selfheard` and more, typed in `AppEvents`); what each send
  event does to the alert surface is the `CUES` table in `src/phone/alerts.ts`. Settings has one slot per section
  (`#set-setup`, `#set-lang`, `#set-listen`, `#set-voice`, `#set-send`, `#set-protect`, `#set-install`, `#set-about`,
  `#set-wipe`) that each screen fills.

- **What the browser can do.** `src/shared/platform.ts` asks the browser (`canVibrate`, `canNotify`, `hasAudioSession`,
  `isStandalone`, `isIphoneWeb` and more), never the user agent, and holds `setAudioType` and `saveCsv` (the share
  sheet on an iPhone, a download elsewhere). The phone app, District 7 and judge mode all use it.

## `src/core` follows the specs

`src/core` is the code the phone, the District 7 worker and the Node harness share. It has no browser APIs and no
randomness except through `rng.ts`, and `npm run check` enforces both.

A change there walks one way: the high-level design (`docs/high-level-design.md`), then the component's design
(`docs/intent/<component>/`), then its EARS specs, then tests that cite the spec IDs, then code.

- Spec IDs use the component name and a number: `TRACK-001`, `PKT-003`. Each spec line names the problem numbers it
  serves, so `docs/coverage.md` can be built from them.
- At most 12 spec lines per component. Amend an existing line before adding one; give new behaviour its own
  component when a component is full.
- Cite the IDs with `// @spec TRACK-001` at the entry point of the behaviour, in the code and in its tests. A spec
  marked `[x]` with no test citing it fails `npm run check`.
- `src/core/contracts.ts` (the World, Engine and Adapter types) changes only with the maintainer's approval.
- Every parameter goes in `docs/params.md` with a source link or `assumption: true`.

## The word check

`npm run hooks` installs a pre-push hook that runs `scripts/words.mjs`. It checks every file a push would publish, and
every commit message, against a list of names that must not appear in this repo. The list lives in
`.git/info/stratum-words`, outside the tracked tree, because a tracked list would itself put those names in the repo:
one case-insensitive JavaScript regular expression per line, `#` starts a comment. With no list, or an empty one, the
check fails. Ask the maintainer for the list. The same check runs at every release.

## House style

- No em-dash anywhere: text, code comments, commit messages. Use a comma, a colon, a full stop or parentheses.
  `npm run check` fails on one.
- Every number on screen and in the docs carries LIVE (measured on a real device), REPLAY (real recorded data) or
  SIMULATED (District 7, judge mode). Never fake a reading: below the signal threshold the phone says NO HUM.
- Claims match the tiers in `docs/coverage.md`. Never write "solves". A device claim exists only once the run is in
  `docs/device-results.md`; until then the text says "not tested on a device".
- Plain words and short sentences, British spelling, as in the existing docs. Name things the way the screen does.
- No new npm dependency without the maintainer's approval. Fonts, sounds and images are assets: their licences go in
  `CREDITS.md`.
- Commit messages: a plain summary line, then what changed and why. No trailers.

## Pull request checklist

- [ ] `npm run typecheck`, `npm test` and `npm run check` pass.
- [ ] `npm run test:slow` passes if you touched `src/core/scenario`, `src/core/adapters` or District 7's runs.
- [ ] `npm run build` and `npm run guard:dist` pass.
- [ ] A UI change: `npm run e2e` passes on every project, with no sideways scroll, targets at least 44 px (48 px in the
      phone's tab bar), key text visible, reduced motion respected and a keyboard path for every control.
- [ ] A change to anything behind `public/evidence/`: the files are regenerated and `npm run evidence:check` passes.
- [ ] `src/core`: design, specs, tests citing them, then code, each its own commit.
- [ ] New numbers are labelled; new parameters are in `docs/params.md`.
- [ ] The README, roadmap and release notes are updated, or the pull request says what they should say.

## Build-machine tools (not npm dependencies)

- **ffmpeg with the GIF encoder** (`palettegen`, `paletteuse`, `xfade`) to re-record the README's hero GIF and the 3D
  GIF: `FFMPEG=<path> node docs/media/src/hero.mjs http://localhost:<port>` (and `iso-gif.mjs` the same way) against
  `npm run preview`. Playwright's own ffmpeg lacks those filters. See [docs/media/README.md](docs/media/README.md).
- **Android Studio and `apksigner`** for the native Android shell, once it exists (see the [roadmap](ROADMAP.md)).
- **Android platform tools (`adb`)**, optional, for USB port forwarding without Chrome's own (see
  [docs/phone-testing.md](docs/phone-testing.md)).
