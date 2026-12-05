# Shelter mode

STRATUM has two profiles. **The Hollow** is the story demo: District 7, judge mode and the evidence pages, which show
what the engines do. **Shelter mode** is for a real place where people shelter (a basement, a metro station, a school),
with neutral words, no story and fewer things kept. This page says what shelter mode is, how to get it, and what is
built.

## How to get it

- **The field build** (`npm run build:field`, or the release zip from `npm run release:zip`) holds only what a real
  place needs: the phone app, the staff board and the trainer demo. It has no story pages, no District 7, no judge
  mode and no evidence files. A partner can [host it themselves](partner-pack/host-it-yourself.md).
- **In the web app**, `?profile=shelter` opens the phone in shelter mode.

## What changes on the phone

From `src/phone/profile.ts`, and the retention registry for what is kept.

| | The Hollow | Shelter mode |
| --- | --- | --- |
| Tabs | Listen, Report, Family, Odds, Care | Family, Report, Listen, Care: no Odds, so the power-cut warning stays in the demo |
| Places | District 7's levels 1 to 6 and sectors A to D | The site's own places, 1 to 24, or no place |
| Listening for the hum | District 7's 400 Hz grid | The power line: 50 Hz until the power-line monitor finds 50 or 60 Hz |
| Care | The breath counter, beside a scripted fictional count | The breath counter only |
| Public alerts (HOLD WATER, ROUTE) | Shown | Not shown on the phone or the staff board, until trusted senders can sign them |
| Pass on | Off until the person turns it on | Off until the person turns it on |
| Sounds the person did not tap for | May be turned on | Off |
| Story words (the Hollow, District 7, judge mode) | Shown | Never |
| Logs kept by default | The heard-packet log and the listening log | Neither: the listening log keeps only the latest gap, in memory |

## The staff board

A page for a laptop at the staff desk (`/src/board/`). Staff create a **site code**, or type one, with the number of
places at the site and a name for each place. With Listen on, the board hears phones by sound and shows:

- requests sent to staff under the site code, most urgent first (a danger sign, then fast breathing, then the
  longest waiting), each with its place and how long it has waited. A sender number is one byte and changes daily, so
  two residents can share one: a second request with the same sender number, code and place that day shows on the
  same row as "2 messages", never as one;
- public reports, with how many senders confirm each one, a flag when one sender fewer would change whether a report
  counts as confirmed, and STALE when a report is over an hour old;
- a total per kind of report, which counts reports that gave no place (those never get a row of their own).

Without a site code the board shows public reports only. It keeps nothing: the site code, the place names and
everything heard are gone when the page closes. **Save as CSV** writes the lists to a file, and that file is then the
partner's record (see the [retention table](partner-pack/retention.md)). The board never plays a sound.

## The site code

Six site words, which can also be typed as their numbers (1 to 2048), then the number of places (0 to 24), for
example `abandon ability able about above absent 4`. Staff create it on the board and hand it out in person. The
phones' keys for the site are made from it with their own label, so they never equal a family's keys made from the
same words.

**Anyone who has the site code can read the requests sent to staff, and can send a false one.** The board says so
beside the code, and the phone says so where it joins a site and where it sends to staff. To replace a code that may have leaked, choose **Use
another site code** on the board and give the new code out in person (the [incident
procedure](partner-pack/incident-procedure.md)).

## The trainer demo

`/src/board/trainer.html`: two phones side by side in one page, for a 10-minute practice before anyone relies on
STRATUM. They pass messages inside the page, marked "simulated, not heard", not by sound, and keep nothing: no sound is played, and
the practice family is gone when the page closes. An eight-step script beside them walks through creating a family,
writing the words on paper, joining, sending "I am OK", reading the family board and leaving the family. It works
offline once the app has been opened.

## What is built

| Part | Status |
| --- | --- |
| The shelter profile above, chosen at first open (or with `?profile=shelter`), and setup "Before the next cut" | Built (not yet tested on a device) |
| The field build and the release zip | Built |
| The staff board and the site code on the board | Built |
| The trainer demo | Built |
| The [partner pack](partner-pack/README.md) and the English picture guide | Templates written; no partner has used them yet |
| Phones joining a site code and sending requests to staff | Built (not yet tested on a device) |
| A first-open choice between shelter mode and the demo; plain words in place of the LIVE, REPLAY and SIMULATED chips | Built |
| High-risk mode; the neutral name and icon (field build) | Built (not yet tested on a device) |
| The power line monitor on Listen, research only | Built; not yet tested beside a reference meter (FT-10) |
| Read aloud, spoken alerts and Care's step clips | Built; the clips are placeholders until recorded (FT-11) |
| A second language | English only until a translation is reviewed; Ukrainian first (FT-12) |
| Used at a real site, or by a partner | Not yet |
| On an iPhone | Not yet tested on an iPhone |

## Limits

Read before any pilot: the [known limits](limits.md), the [threat model](threat-model.md) and the
[privacy notice](privacy.md). In short: sending is heard by anyone nearby, a few microphones could work out roughly
where a sender is, public reports are hints that anyone can send, and STRATUM is not for medical equipment or
life-safety decisions.
