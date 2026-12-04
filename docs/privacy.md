# Privacy notice: the STRATUM phone app

What the phone app keeps, what leaves the phone, and who to tell when something goes wrong. The same notice, shorter,
is in the app under Settings, About STRATUM. The list of what the phone keeps is read from the app's retention registry
(`src/phone/vault.ts`), and a test checks that every store it registers is in the table below.

## Who makes STRATUM

The STRATUM project, open source under the MIT licence. There is no company, account, server or tracking behind the
app. To report a harm, a safety problem or a security problem, use
[GitHub's private reporting](https://github.com/royalgillz/stratum/security/advisories/new) (also in
[SECURITY.md](../SECURITY.md)). A named data controller and a direct contact will be added here once they exist.

**Do not rely on STRATUM for medical equipment or life-safety decisions; keep your own plan and backup.**

## What leaves the phone

Only sound. The app plays a sound when you send a message, and, if you turn Pass on on, when it passes on a message
heard from another phone. Nothing is sent over a network: the app makes no network request while it runs.

- Anyone nearby can hear that a message was sent, and a few microphones could work out roughly where from.
- Family messages are encrypted and authenticated with keys from your six family words: only phones with those words
  can read them or send messages that pass the check. A listener sees the time, a random number and a tag that
  changes every minute; in this version it also sees the kind of message (OK, NEED, report, alert).
- Public alerts and public reports use keys anyone can know. Anyone can read them and anyone can send one, so the app
  marks them unverified. They carry a member number that changes each day (UTC), so a listener cannot link your
  public messages across days by that number; within one day it can.

## What the phone hears

The microphone sound is checked as it arrives, for the hum, the fan and messages, and then dropped. It is never
recorded, stored or sent.

## What this phone keeps, and for how long

The Hollow column is the demo profile, which every build uses today; the shelter column is the default the shelter
profile will use once it exists. "Off" means kept only if you turn the feature on.

| Store | What it holds | Kept | Hollow | Shelter |
| --- | --- | --- | --- | --- |
| `idb:stratum-keys/keys` | Family keys: two Web Crypto keys that no script can read back | until you leave the family | on | on |
| `stratum.words` | Family words, if you choose to keep them | until you leave the family | off | off |
| `stratum.keepwords` | Your choice to keep the family words | until you leave the family | off | off |
| `stratum.member` | This phone's member number | until you leave the family (a new one is made then) | on | on |
| `stratum.nick.*` | Nicknames you gave family members | until you leave the family | on | on |
| `stratum.level`, `stratum.sector` | Your level and sector (Report) | until you change them | on | on |
| `stratum.passon` | The Pass on setting (off, on or receive only; off on a new phone) | until you change it | on | on |
| `stratum.relay` | Retired: the old Pass on setting, deleted when the app opens | retired | off | off |
| `stratum.selfhear` | Whether this phone checks that it heard its own send | until you change it | on | on |
| `stratum.secret` | A random device secret that makes the daily member number for public messages | until you remove everything | on | on |
| `stratum.firstrun` | That you closed the first-run card | until you change it | on | on |
| `stratum.gaps` | Listening log: when listening stopped and started, why, when the not-listening notice was asked for and posted, and on an iPhone each planned close of the microphone while the phone played a sound (the latest 20) | up to 7 days | on | off (only the latest gap, in memory) |
| `stratum.heardlog` | Heard-packet log for device reports: time, type, key set, hops and why a packet was turned away; no message contents (at most 5,000 rows) | up to 7 days | on | off |
| `stratum.heardlog.keep` | Whether the heard-packet log is kept | until you change it | on | on |
| `stratum.vibrate`, `stratum.notify` | The vibrate and not-listening notice settings | until you change them | on | on |
| `stratum.alertsound` | The Alert sound setting (phones that cannot buzz; off unless turned on) | until you change it | on | on |
| `stratum.night`, `stratum.font` | Night colours and the readable font | until you change them | on | on |
| `stratum.pin` | A check value made from the PIN (not the PIN) | until you remove the PIN | off | off |
| `stratum.pintries` | Wrong PIN tries and the wait before the next | until the right PIN | off | off |

A sweep when the app opens, and every hour while it is open, deletes anything older than its age. Kept only in memory,
and gone when the page closes: the messages heard (the inbox, at most 100), the family board, the alert history, the
send queue, whether the app is unlocked, and the readings log (the last 10 minutes of the hum state, signal to noise,
frequency and how many sound blocks arrived, one row a second; no sound).

The logs are for device tests and leave the phone only when you save them: the heard-packet log (Settings, Sending and
passing on, **Download the log (CSV)**), the listening log (Listen, **Save listening log**), the fan log and the
readings log (Settings, Listen and alerts). On Android and a computer each saves as a file on the device; on an iPhone
or iPad it opens the share sheet, and the file goes wherever you send it. The heard-packet log holds no message
contents, and nothing is uploaded. The first line of the listening, readings and fan logs says how the file was made:
the app's version, where STRATUM runs (a browser tab, an installed app, a Safari tab or the Home Screen app), the microphone's sample rates
and echo cancellation, its kind (Bluetooth, or built-in or other; never its name, which can carry a person's name), the
screen wake lock state and any microphone warning.

**On an iPhone.** Safari and the Home Screen app keep two separate copies of everything above: a family joined in one
is not in the other, and Remove everything clears only the copy it runs in. Safari deletes a tab's copy after 7 days of
Safari use without a tap in STRATUM. After you join a family, STRATUM asks the browser to keep its storage when the
phone runs short of space (`navigator.storage.persist()`), and About shows the answer. Not yet tested on an iPhone.

Copy (on the family words) puts the words on this phone's clipboard, which keeps them until something else is copied.

## A phone taken from you

- **Family keys at rest.** The words are turned into two Web Crypto keys marked non-extractable and kept in the
  browser's IndexedDB. No script, the app's own included, can read them back, and the app still decodes after a
  reload. Someone who copies the browser's files off the phone can still recover them, and with them the words.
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
