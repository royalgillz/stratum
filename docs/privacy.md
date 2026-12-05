# Privacy notice: the STRATUM phone app

What the phone app keeps, what leaves the phone, and who to tell when something goes wrong. The same notice, shorter,
is in the app under Settings, About STRATUM. The list of what the phone keeps is read from the app's retention registry
(`src/phone/vault.ts`), and a test checks that every store it registers is in the table below.

**Why it keeps anything.** STRATUM keeps only what it needs to work offline: the family's keys so it can read and send
family messages, your settings, and short logs that help test it on real phones. It keeps nothing to learn who you are,
and it has no account to keep it in.

**In short.**

- Sending plays a sound. People nearby can hear that you sent something, and roughly where from.
- Only phones with your six family words can read family messages. Staff, and anyone else with the site code, can read
  messages sent to staff.
- Nothing is uploaded. What the app keeps stays on this phone until you remove it.
- Before your phone may be taken or searched, tap **Remove everything** (Settings, Protect this phone).
- STRATUM cannot hide that the app is on the phone, and it cannot protect a phone that is unlocked or a paper with the
  words on it.

## Who makes STRATUM

The STRATUM project, open source under the MIT licence. There is no company, account, server or tracking behind the
app. To report a harm, a safety problem or a security problem, use
[GitHub's private reporting](https://github.com/royalgillz/stratum/security/advisories/new) (also in
[SECURITY.md](../SECURITY.md)). A named data controller and a direct contact will be added here once they exist.

Where a shelter or another partner runs STRATUM, the partner is responsible for its staff board, its site code, the
place names its staff type, the CSV files its staff save and the training; each family is responsible for its own
phone. The partner pack ([docs/partner-pack/](partner-pack/README.md)) has the data-flow statement, a notice template
with a slot for the partner's name and contact, and the harm-report procedure: report in person to named site staff
first.

**Do not rely on STRATUM for medical equipment or life-safety decisions; keep your own plan and backup.**

## What leaves the phone

Only sound, while the app runs. The app plays a sound when you send a message, and, if you turn Pass on on, when it
passes on a message heard from another phone. The app's own code makes no network request while it runs.

- Anyone nearby can hear that a message was sent, and a few microphones could work out roughly where from.
- Family messages are encrypted and authenticated with keys from your six family words: only phones with those words
  can read them or send messages that pass the check. A listener sees the time, a random number and a tag that
  changes every minute; in this version it also sees the kind of message (OK, NEED, report, alert).
- Messages to shelter staff use the site's keys, made from the site code. Staff read them on the staff board, and so
  can anyone else who has the site code; anyone with it can also send a false one. Such a message carries this
  phone's public member number for the day, not its family member number.
- Public alerts and public reports use keys anyone can know. Anyone can read them and anyone can send one, so the app
  marks them unverified. They carry a member number that changes each day (UTC), so a listener cannot link your
  public messages across days by that number; within one day it can.

**What the host sees.** The browser, not the app, fetches STRATUM from the address it was opened from: every file on
the first visit, and the small update script (`sw.js`) each time it checks for a new version: when the app opens
and each time it comes back to the screen, if there is a network. Like any website visit, each of those requests shows the host this phone's IP address and the time.
The public site's host is a third party. For a pilot, serve the release zip from the partner's own host
([docs/partner-pack/host-it-yourself.md](partner-pack/host-it-yourself.md)), so that only the partner sees those
requests.

## What the phone hears

The microphone sound is checked as it arrives, for the hum, the power line, the fan and messages, and then dropped. It
is never recorded, stored or sent. In shelter mode, research mode (off unless you turn it on) keeps what the power line
monitor heard each second, never the sound.

## What this phone keeps, and for how long

The Hollow column is the demo profile; the shelter column is shelter mode, the profile for a real place and the only
one in the field build. "Off" means kept only if you turn the feature on.

| Store | What it holds | Kept | Hollow | Shelter |
| --- | --- | --- | --- | --- |
| `stratum.profile` | Which mode this phone runs in | until you remove everything | on | on |
| `idb:stratum-keys/keys` | Family keys: two Web Crypto keys that no script can read back | until you leave the family | on | on |
| `stratum.words` | Family words, if you choose to keep them | until you leave the family | off | off |
| `stratum.keepwords` | Your choice to keep the family words | until you leave the family | off | off |
| `stratum.member` | This phone's member number | until you leave the family (a new one is made then) | on | on |
| `stratum.nick.*` | Nicknames you gave family members | until you leave the family | on | on |
| `idb:stratum-site/keys` | The site's keys, made from the site code (never the code itself) | until you leave the site | on | on |
| `stratum.site` | The site's number of places, their names and who to tell about harm there | until you leave the site | on | on |
| `stratum.places` | Your family's own places and their numbers | until you remove everything | on | on |
| `stratum.meet` | Your meeting place (never sent) | until you remove everything | on | on |
| `stratum.level`, `stratum.sector` | Your level and sector (Report) | until you change them | on | on |
| `stratum.passon` | The Pass on setting (off, on or receive only; off on a new phone) | until you change it | on | on |
| `stratum.relay` | Retired: the old Pass on setting, deleted when the app opens | retired | off | off |
| `stratum.selfhear` | Whether this phone checks that it heard its own send | until you change it | on | on |
| `stratum.highrisk` | Whether high-risk mode is on | until you change it | on | on |
| `stratum.autosounds` | Whether an alert may be read aloud by itself (your choice in setup) | until you change it | on | on |
| `stratum.secret` | A random device secret that makes the daily member number for public and site messages | until you remove everything | on | on |
| `stratum.firstrun` | That you closed the first-run card | until you change it | on | on |
| `stratum.setup` | How far setup got | until you remove everything | on | on |
| `stratum.setuptime` | How long setup took, only if you chose to keep it | until you remove everything | off | off |
| `stratum.lang` | The language you chose | until you change it | on | on |
| `stratum.neutral` | Whether the neutral name and icon are on (set only in the field build) | until you change it | on | on |
| `stratum.gaps` | Listening log: when listening stopped and started, why, when the not-listening notice was asked for and posted, and on an iPhone each planned close of the microphone while the phone played a sound (the latest 20) | up to 7 days | on | off (only the latest gap, in memory) |
| `stratum.heardlog` | Heard-packet log for device reports: time, type, key set, hops and why a packet was turned away; no message contents (at most 5,000 rows) | up to 7 days | on | off |
| `stratum.heardlog.keep` | Whether the heard-packet log is kept | until you change it | on | on |
| `stratum.research` | Power line research log, if you turn research mode on: what the power line monitor heard each second, whether the phone was charging, and your marks (latest 6 hours). Turning research mode off deletes it; nothing is uploaded | up to 30 days | off | off |
| `stratum.vibrate`, `stratum.notify` | The vibrate and not-listening notice settings | until you change them | on | on |
| `stratum.alertsound` | The Alert sound setting (phones that cannot buzz; off unless turned on) | until you change it | on | on |
| `stratum.speech` | Whether this phone's own voice reads alerts out (off unless you turn it on) | until you change it | on | on |
| `stratum.night`, `stratum.font` | Night colours and the readable font | until you change them | on | on |
| `stratum.pin` | A check value made from the PIN (not the PIN) | until you remove the PIN | off | off |
| `stratum.pintries` | Wrong PIN tries and the wait before the next | until the right PIN | off | off |

Remove everything deletes every row. A sweep when the app opens, and every hour while it is open, deletes anything
older than its age. High-risk mode keeps no heard-packet log, listening log or research log. Kept only in memory, and
gone when the page closes: the messages heard (the inbox, at most 100), the family board, the alert history, the send
queue, whether the app is unlocked, and the readings log (the last 10 minutes of the hum state, signal to noise,
frequency and how many sound blocks arrived, one row a second; no sound).

**Pages that keep nothing.** The staff board keeps nothing in the browser: its site code, place names and everything
it heard live in the page's memory and are gone when the page closes or reloads. The CSV that staff save is the
partner's record, kept wherever staff save it. The trainer demo keeps nothing, and its two phone frames open with
`?memory`, which keeps no `stratum.*` key and no IndexedDB store.

The logs are for device tests and leave the phone only when you save them: the heard-packet log (Settings, Sending and
passing on, **Download the log (CSV)**), the listening log (Listen, **Save listening log**), the research log (Listen,
in shelter mode), the fan log and the readings log (Settings, Listen and alerts). On Android and a computer each saves
as a file on the device; on an iPhone or iPad it opens the share sheet, and the file goes wherever you send it. The
heard-packet log holds no message contents, and nothing is uploaded. The first line of the listening, readings and fan
logs says how the file was made: the app's version, where STRATUM runs (a browser tab, an installed app, a Safari tab
or the Home Screen app), the microphone's sample rates and echo cancellation, its kind (Bluetooth, or built-in or other;
never its name, which can carry a person's name), the screen wake lock state and any microphone warning.

**On an iPhone.** Safari and the Home Screen app keep two separate copies of everything above: a family joined in one
is not in the other, and Remove everything clears only the copy it runs in. Safari deletes a tab's copy after 7 days of
Safari use without a tap in STRATUM. After you join a family, STRATUM asks the browser to keep its storage when the
phone runs short of space (`navigator.storage.persist()`), and About shows the answer. Not yet tested on an iPhone.

## Copies outside the app

Remove everything cannot reach a copy that has left the app:

- a CSV you saved (a log, or the staff board's list), wherever you saved or sent it;
- the clipboard: **Copy** on the family words keeps them there until something else is copied;
- a screenshot of the words, the site code or a message;
- a paper with the six words or the site code. Anyone who finds it can read and send the family's or the site's
  messages: keep it hidden, and destroy it once everyone knows the words.

## Children

Adults set up STRATUM; it is not offered to children directly. A message about a child's health is sensitive: a family
NEED reaches only the family's phones, and a request to staff reaches anyone with the site code.

## How to remove what STRATUM keeps

The project holds nothing about you: there is no server to ask. On the phone:

- **Leave family** (Family) forgets the family keys, the words, the member number and the nicknames.
- **Leave the site** (Settings, Setup) forgets the site's keys, places and contact; the family's stay.
- Turning a log off (the heard-packet log, research mode) deletes it.
- **Remove everything** (Settings, Protect this phone) deletes every store above.
- To remove STRATUM completely, also delete its icon from the home screen, delete the browser's data for STRATUM's
  address, and clear the browser's history. The menus differ from phone to phone.

The staff board's CSV is the partner's: ask the site's staff to see or delete what it holds.

## Your rights

To see what STRATUM keeps about you, open Settings, About STRATUM on your phone: it lists every item above. To correct
or delete it, change the setting or use the removals above; nobody else holds a copy to ask for. What a partner holds
(the board's CSV files, its own notes) is the partner's to show, correct or delete on request, and the partner's notice
names who to ask. Data protection law where you live (in the EU, the GDPR) may give you further rights against the
partner, and the right to complain to a data protection authority.

## A phone taken from you

- **Family keys at rest.** The words are turned into two Web Crypto keys marked non-extractable and kept in the
  browser's IndexedDB. No script, the app's own included, can read them back, and the app still decodes after a
  reload. Someone who copies the browser's files off the phone can still recover them, and with them the words. The
  site's keys are kept the same way.
- **The words are not kept by default.** They show once after you create or join a family, then only behind Show
  family words while the app stays open, or after a reload if you turned on "Keep the words on this phone".
- **The PIN is a lock on the screen only.** It hides the family words, the board, messages and the alert history, and
  locks the settings (every one but Protect this phone and About) and Leave family, until it is typed. It never blocks
  alerts, the alert banner or sending. It does not encrypt anything, and someone who copies the phone's files can try
  every short PIN at once. After three wrong tries in a row, the next try waits 5 s, doubling up to 15 minutes, counted
  across reloads.
- **Remove everything** (Settings, Protect this phone) deletes every store in the table above, and anything else the
  app saved under its name. It removes data from this app only: it is not a forensic wipe, the browser or the phone
  may keep copies the app cannot reach (backups, the browser's own files), and the offline copy of the app stays so
  it still opens. On an iPhone it removes only the copy it runs in: remove it in Safari and in the Home Screen app.
- **The app itself.** Its icon, its offline copy and the browser's history show that STRATUM was on the phone, even
  after Remove everything. The field build can show a neutral name and icon instead (once added to the Home Screen
  again), which does not hide the app from anyone who opens it.
