# Accessibility self-audit (WCAG 2.1 AA)

A self-audit made at the end of wave 4 (Dec 5 2026) against WCAG 2.1 level A and AA, with a draft EN 301 549
conformance statement at the end. It is not an external audit and no disabled user has tested STRATUM yet: both are
founder task FT-28. Every result below is a browser result on a laptop (Chromium and Playwright's WebKit on Windows),
never a device result; WebKit here is Safari's engine, not an iPhone, so nothing in this file is tested on an iPhone.

## What was checked

| Surface | States checked |
| --- | --- |
| Home page `/` | the page |
| Judge mode `/src/district/judge.html` | the page before Play |
| District 7 `/src/district/` | the map (default) and the 3D view |
| Evidence page `/src/district/coverage.html` | the page |
| Phone app `/src/phone/`, the Hollow | Listen, Report, Family, Odds and Care; Settings; the send sheet; the family words shown |
| Phone app, shelter mode | Family, Report, Listen and Care; Settings; the send sheet; the family words shown |
| Phone app, first open | the welcome card and every setup step (Join your site, Your family, Where to meet, Before you rely on it, Alerts, A PIN, Test with a second phone, Ready) |
| Staff board `/src/board/` | with no site code and with a new site code |
| Trainer demo `/src/board/trainer.html` | the page with both phone frames |

Each state in light and dark (`prefers-color-scheme`), at 1366 x 768 and 390 x 844 for the web pages and 390 x 844
for the phone app: 80 page states in all. Reflow and text spacing at 320 x 640 on all eight pages.

**How.** A Playwright sweep on a local production build (`npm run build`, Chromium) read, on every state: `lang`,
title, landmarks, headings, controls with no accessible name (from the accessibility tree), images with no `alt`,
duplicate ids, visible text missing from an `aria-label`, the contrast of every visible HTML text node against what
is behind it, the boundary contrast of text fields and selects, the size of every control, and a Tab walk recording
whether each stop shows a focus ring and the ring's contrast. At 320 px it measured sideways scroll before and after
the WCAG 1.4.12 text spacing override and listed text clipped by its container. The e2e suite (3,077 tests on ten
projects, `zoom200` among them) covers the rest of the evidence cited below: keyboard paths, focus after each action,
200% zoom, reduced motion, right to left and the 44 px rule. The sweep script was a one-off and is not kept in the
repo; its checks that matter are already e2e rules (CONTRIBUTING).

**Result in one line.** No blocker. No text under its contrast ratio in either theme, no unnamed control, no control
under 44 px, no sideways scroll at 320 px with or without the text spacing override, and a focus ring of at least
3:1 on every stop walked. Six findings are left, none of them a failure a user hits today without choosing it; each
has an owner below.

## Success criteria

Results use the conformance-report terms: Supports, Partially supports, Not applicable, Not evaluated.

| Criterion | Level | Result | Evidence and remarks |
| --- | --- | --- | --- |
| 1.1.1 Non-text content | A | Supports | Icons sit beside their words and are `aria-hidden`; each District 7 map is an SVG `role="img"` named with what it shows; the 3D canvases are `aria-hidden` and the map, the level table and the results stay the record; no `img` without `alt`. The picture guide's pictures have empty `alt` with the step's caption under each |
| 1.2.1 Audio-only and video-only | A | Supports | Care's step clips and spoken alerts say text the screen already shows. No video on any page |
| 1.2.2 to 1.2.5 Captions, audio description | A, AA | Not applicable | No video or synchronised media |
| 1.3.1 Info and relationships | A | Supports | One `h1` and one exposed `main` on every state; setup's `section role="main"` replaces `main` while that is hidden; radio groups in `fieldset` with `legend`; tables with headers |
| 1.3.2 Meaningful sequence | A | Supports | DOM order is reading order; right to left checked under `?lang=pseudo-rtl` (i18n.spec, board.spec, trainer.spec, voice.spec, mains.spec) |
| 1.3.3 Sensory characteristics | A | Supports | Instructions name the thing ("the starred square on level 5", "Turn right"), never only a shape, colour or side |
| 1.3.4 Orientation | AA | Supports | No orientation lock in the pages or the web app manifest |
| 1.3.5 Identify input purpose | AA | Not applicable | No field asks for the user's own name, address, phone number or email |
| 1.4.1 Use of colour | A | Supports | Tiers carry a word and a symbol (Grid ▲ AMBER); map cells carry letters; chips carry their label |
| 1.4.2 Audio control | A | Partially supports | Sends play only on a tap; Alert sound repeats until Seen. A spoken alert that the user chose to let start by itself is read once (about 4 s) and nothing stops it: Seen does not cancel speech. Finding A-2 |
| 1.4.3 Contrast (minimum) | AA | Supports | 0 text nodes under 4.5:1 (3:1 for large text) on 80 states. Canvas text in the 3D view uses the same tokens, which `tokens.test.ts` holds at 4.5:1 |
| 1.4.4 Resize text | AA | Supports | The `zoom200` project runs every phone spec at 200% on a 390 px phone (195 CSS px); District 7 at 200% scrolls its canvases inside their pair, never the page (iso.spec) |
| 1.4.5 Images of text | AA | Supports | None in the pages. README media are pictures of the app with their numbers in the README text |
| 1.4.10 Reflow | AA | Supports | No sideways scroll at 320 px on the eight pages; the e2e rule checks it on every project |
| 1.4.11 Non-text contrast | AA | Supports | Text fields and selects at 3:1 or more against their background; focus rings 3:1 or more in both themes; checkboxes are the browser's own. Forced colours not run: finding A-3 |
| 1.4.12 Text spacing | AA | Supports | With the override at 320 px: no sideways scroll and no clipped text on any of the eight pages |
| 1.4.13 Content on hover or focus | AA | Supports | No custom hover or focus pop-ups; the Glossary and Settings open on a press and close on Escape |
| 2.1.1 Keyboard | A | Supports | Every control reachable by Tab (board.spec "every control is reachable by keyboard and never hidden", the sweep's walks); the 3D view turns by buttons and by Q and E, the drag is optional (iso.spec); the scrubber steps by arrow keys and jumps by Page Up and Page Down |
| 2.1.2 No keyboard trap | A | Supports | The Settings sheet holds focus as a modal and Escape closes it; the trainer's phone frames take focus and Tab leaves them |
| 2.1.4 Character key shortcuts | A | Supports | Q and E act only while a turn button has focus (iso.spec) |
| 2.2.1 Timing adjustable | A | Supports | No time limit on any task. Care's 60 s breath count is a measurement (essential). High-risk mode's 1 s hold has a second press as its other way |
| 2.2.2 Pause, stop, hide | A | Supports | District 7 and judge mode play only after Play and pause on Pause; an auto-tour stops at the first key, focus move or touch; the 3D pulse runs only while the grid is unsteady, holds still under reduced motion, and the Map switch hides it |
| 2.3.1 Three flashes | A | Supports | The alert flash runs once per tier change (600 ms), an inset border under reduced motion; the 3D pulse is one cycle in 1.6 s |
| 2.4.1 Bypass blocks | A | Supports | One `main` landmark on every page, which a screen reader jumps to past the site bar or control bar, and a named `nav` where a page has sections. No visible skip link: finding A-5 |
| 2.4.2 Page titled | A | Supports | Every page has its own title |
| 2.4.3 Focus order | A | Supports | Focus moves to the new heading or control after each action, by tap as by key (browser result on all ten projects, wave 3i; setup.spec for each setup step) |
| 2.4.4 Link purpose (in context) | A | Supports | Link text names its target or reads with its sentence |
| 2.4.5 Multiple ways | AA | Supports | The home page and the site bar link every page; the phone app is one task flow (exception) |
| 2.4.6 Headings and labels | AA | Supports | Headings name their section; labels name their field |
| 2.4.7 Focus visible | AA | Supports | A ring on every Tab stop walked (3 px solid on hidden radios' labels), 3:1 or more in light and dark |
| 2.5.1 Pointer gestures | A | Supports | The 3D drag has buttons and keys; nothing needs a path or two fingers |
| 2.5.2 Pointer cancellation | A | Supports | Buttons act on release. High-risk mode's send acts on release after a 1 s hold; a press released sooner, or Enter, a screen reader's or a switch's press, only arms the button, and a second press sends |
| 2.5.3 Label in name | A | Supports | No control whose `aria-label` leaves out its visible text |
| 2.5.4 Motion actuation | A | Not applicable | Nothing acts on shaking or tilting |
| 3.1.1 Language of page | A | Supports | `lang` on every page; the phone sets `lang` and `dir` from its language |
| 3.1.2 Language of parts | AA | Supports | Each language in the picker is named in its own script with its own `lang` and `dir`; i18n.spec skips text inside its own `lang` |
| 3.2.1 On focus | A | Supports | Focus alone changes nothing |
| 3.2.2 On input | A | Partially supports | Choosing a language applies it at once, and an arrow key in the radio group chooses. Latent while English is the only language offered. Finding A-1 |
| 3.2.3 Consistent navigation | AA | Supports | The tab bar keeps its order within a mode; the site bar is the same on every web page |
| 3.2.4 Consistent identification | AA | Supports | One name per function across tabs and pages (one string layer, `t()`) |
| 3.3.1 Error identification | A | Supports | Errors in words, in `role="alert"`: "Not joined: the last number is the number of places: from 0 to 24." |
| 3.3.2 Labels or instructions | A | Supports | Every field labelled; formats said beside the field (six words or numbers; the site code) |
| 3.3.3 Error suggestion | AA | Supports | The error names the wrong part ("notaword" is not one of the code words) |
| 3.3.4 Error prevention (legal, financial, data) | AA | Supports | No legal or financial step. Remove everything asks first; a send shows what it says and who gets it before Send now, and says it cannot be called back |
| 4.1.1 Parsing | A | Supports | No duplicate ids on any state |
| 4.1.2 Name, role, value | A | Supports | No unnamed control; toggles use `aria-pressed`, tabs `aria-selected`, the More menu `aria-expanded` |
| 4.1.3 Status messages | AA | Supports | Status lines in `role="status"` or `aria-live` (the act line, "View 1 of 4", the microphone and wake lock lines); RED in an assertive line; one voice for alerts so live regions never talk over each other. Read by a real screen reader: not yet, finding A-6 |

## Rows carried from wave 3i

- **VoiceOver**, pending FT-25 (run sheet Part P, session D): RED read at once over a polite line; focus after Seen,
  Create a family, Leave family and Care's Stop; "Sending" before the tones and the played line after, nothing
  between; tab names and the selected tab; each breath tap counted; the cursor kept inside Settings; judge mode Pause
  and District 7 Glossary; an arrival read once and the gap line read on return.
- **Focus after a tap** (browser result, all ten projects): Seen by tap focuses the selected tab; a tap on Create, Join
  or Leave moves focus as a key does; judge mode Pause and District 7 Glossary closed by Escape keep focus on the
  control; the Settings focus trap holds where Tab skips links.
- **Deaf users on an iPhone** get the flash and the banner, no buzz (no iPhone browser can vibrate); Alert sound is a
  sound. The self-hear switch is disabled on the closed send path with its reason read with it; the microphone and
  wake lock lines are status lines.

## Findings and owners

None is a blocker, so none was fixed in this close-out. Each goes to the lane that next owns its file.

| ID | Finding | Criterion | Owner |
| --- | --- | --- | --- |
| A-1 | The language picker applies a language on the radio group's change event, so an arrow key moves the choice and reloads the page in the new language. Latent: English is the only language offered (D-12). Fix: apply on a button press | 3.2.2 | The wave that offers a second language after FT-12 (`src/phone/lang-picker.ts`) |
| A-2 | A spoken alert that starts by itself (only when chosen in setup or Settings) cannot be stopped: Seen leaves the sentence playing. Fix: Seen and Stop listening cancel speech and the clip | 1.4.2 | Wave 6 lane 6B (`src/phone/alerts.ts`, which calls `voice.ts`) |
| A-3 | Forced colours (Windows contrast themes) have rules on the phone, home, judge, District 7 and evidence pages, none on the staff board or the trainer; no page has been checked in a forced-colours run. The 3D canvases keep their own colours there (the map is the record) | 1.4.1, 1.4.11 | Wave 6 lane 6B for `src/board/*`; a forced-colours e2e pass for every page with FT-28 |
| A-4 | The trainer's full keyboard round through both phone frames is not walked by any test (trainer.spec checks Back and Next by keyboard; the sweep stops at the frame) | 2.1.1, 2.4.3 | Wave 6 lane 6B (`src/board/*`) |
| A-5 | No visible skip link: District 7's sticky control bar holds about 15 stops before the maps. Landmarks meet 2.4.1; a skip link would help keyboard users with no screen reader | 2.4.1 (best practice) | Wave 5 lane 5C (district `index.html`) |
| A-6 | No screen reader has read wave 4's screens on a device: setup, the site code, places, high-risk mode, the power line card, Read aloud, the staff board, the trainer and the 3D switch. TalkBack waits on FT-09 (Part O, O5 to O7) and VoiceOver on FT-25 (Part P, session D); wave 4's screens join FT-39a and FT-39b | 4.1.2, 4.1.3 | Founder (FT-09, FT-25, FT-39a, FT-39b); fixes to the lane that owns the screen |

## Draft EN 301 549 conformance statement

This draft becomes the published statement after FT-28's external audit and user tests.

> **STRATUM accessibility statement (draft, Dec 5 2026).** STRATUM is a free, open-source web app with no accounts
> and no server. This statement covers the phone app (`/src/phone/`), the staff board (`/src/board/`), the trainer
> demo, the home page, judge mode, District 7 and the evidence page, and the partner pack in `docs/partner-pack/`.
>
> **Standard.** EN 301 549 V3.2.1: clause 9 (web) for the pages, clause 11 (software) for the phone app installed to
> the Home Screen, which is the same web code, and clause 10 (non-web documents) for the partner pack, the picture
> guide and the CSV files the app saves. Clauses 9, 10 and 11 apply WCAG 2.1 level AA.
>
> **Status: partially conformant.** A self-assessment on Dec 5 2026 found no failure that a user meets without first
> choosing it, and two partial results: a spoken alert that the user chose to let start by itself cannot be stopped
> once started (1.4.2), and choosing a language applies it at once (3.2.2; only English is offered today).
>
> **Not yet checked.** Screen readers on a real phone (TalkBack and VoiceOver), forced colours, and tests with deaf,
> blind, low-vision and low-literacy users. No iPhone has been tested.
>
> **Clause 5 and clause 12.** No closed functionality (5.1): the app runs in the phone's own browser with its own
> screen reader, zoom and colour settings. Accessibility features stay on through every mode (5.2). Clause 6
> (two-way voice) does not apply: sounds carry 25-byte messages, not speech; every message is shown as text.
> Documentation (12.1): `README.md`, `docs/limits.md` and this file describe the accessibility features and limits;
> no support service is offered yet (12.2).
>
> **Feedback.** Open an issue on the project's GitHub page. A named contact for pilots comes with the data controller
> (FT-03).
>
> **Method.** Self-evaluation with automated browser checks and the project's end-to-end tests. External audit: not
> yet (FT-28).
