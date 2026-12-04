# Threat model

What someone who wants to spy on or mislead STRATUM's users (in the story, the Directorate) can and cannot learn or do with the sound packets, and what a seized phone gives away.

Sources: the packet codec (`src/core/packet`, design `docs/intent/packet/packet-design.md`), the relay (`src/core/relay`, design `docs/intent/relay/relay-design.md`), what the phone stores (the retention registry in `src/phone/vault.ts`, listed in `docs/privacy.md`) and `docs/limits.md`. The packet's anatomy, byte by byte, is in [docs/packet.md](packet.md). The packet format has had no outside security review.

## The adversary

- **Listens:** microphones anywhere sound reaches; records every packet.
- **Speaks:** speakers; sends any bytes, replays recordings, plays noise or a fake hum.
- **Seizes:** takes a resident's phone, locked or unlocked.
- **Does not have:** a family's six words, unless a person or a phone gives them up.

Out of scope: malware on the phone and a compromised browser. The host is trusted on the first visit and for every update (see "The page itself" below).

## What is on air

One packet is 25 bytes, about 2 to 3 seconds of sound.

| Bytes | Field | What a listener sees |
| --- | --- | --- |
| 0 | version and type | In the clear in v3: the type (OK, NEED, REPORT, CODEBOOK, GRID_ALERT, HOLD_WATER, ROUTE, LEDGER_HEAD) |
| 1 to 2 | minute counter | In the clear: the send minute |
| 3 to 5 | nonce | Random |
| 6 to 9 | group tag | HMAC of the minute under the family's tag key: changes every minute |
| 10 to 15 | payload: member, code, level and sector, flags, value | Encrypted for family packets; readable by anyone for public packets, whose keys are published |
| 16 | hops left | In the clear, not covered by the MAC, so a relay can lower it without keys |
| 17 to 24 | MAC | 8 bytes of HMAC-SHA-256 over the full minute and bytes 0 to 15 |

Keys: six words from a 2,048-word list (66 bits) through HKDF-SHA-256 into separate tag, encryption and MAC keys. The public key set comes from the published phrase `stratum public channel`.

**What a v3 recording gives away, and v4.** A recorded v3 packet shows its type and send minute to anyone, and anyone who later learns the words can read it. Packet v4 is designed, not built (`docs/intent/codec4/codec4-design.md`): the type moves inside the encryption, and keys roll forward each day, so a packet is sealed against a later seizure of the phone between 24 and 48 hours after it was sent, once no base key is left on the phone. That never holds against someone who has the words, which derive every day's key.

## An eavesdropper

| Can learn | Cannot learn, without the six words |
| --- | --- |
| That a packet was sent, when, and roughly where: sending is audible, and several microphones could locate the speaker | Which family sent a family packet |
| Its type, for example that someone sent an OK or a NEED | The sender's member number, the code (which need, which report), the level and sector, or the count inside a family packet |
| Everything inside a public packet: member number, code, place, count | Which family packets, in different minutes, came from the same family: the tag changes every minute |
| That two packets in the same minute share a family tag | |
| That public packets with the same member number on the same UTC day probably came from one phone. A public packet carries a member number made from a device secret and the day (the first byte of HMAC-SHA-256), so it changes each day and does not link a phone's public packets across days. It is one byte, so two phones can share it on a day | Which phone sent a public packet on another day, by its member number |

There is no forward secrecy in v3. Anyone who later learns a family's six words can read every packet of that family they recorded.

**Guessing the words.** One recorded family packet lets an adversary test guesses offline: each guess costs one key derivation and one HMAC. The search space is 2^66 (about 7 × 10^19). That is out of reach for a laptop, but a large GPU cluster could cover it in months to years (a rough estimate, not measured). The salt is the same for every family, so one search can test each guess against many recorded packets at little extra cost.

## A forger or replayer

| Attack | Resisted? | How, and where it is tested |
| --- | --- | --- |
| Forge a family packet | Yes | The 8-byte MAC: a random guess passes 1 time in 2^64, and each try takes 2 to 3 s on air. `codec.test.ts` (PKT-006, PKT-008) |
| Alter any byte of a packet except hops | Yes | The MAC covers bytes 0 to 15 and the full minute. `codec.test.ts` (PKT-008) |
| Send an OK under the public keys, or an alert under a family's keys | Yes | Each type is allowed only under its key set. `codec.test.ts` (PKT-009) |
| Make an old message look new | Yes | The receiver shows the packet's own send minute; packets over 24 hours old, or more than 2 minutes in the future, are rejected; the full minute is inside the MAC, so a recording replayed after the 16-bit counter wraps fails. `codec.test.ts` (PKT-007) |
| Show the same message twice | Mostly | Repeats are marked duplicate with a count (PKT-010). The seen-set lives in memory, so after a reload a replayed packet shows again, with its original send time |
| Raise hops to carry a packet further | Yes | Hops are clamped to 4 on decode. `codec.test.ts` (PKT-012) |
| Make phones relay a packet forever | Yes | Each phone relays an identity at most once, never at hops 0, and never its own packet. `relay.test.ts` (RELAY-003, RELAY-004, RELAY-006, RELAY-008) |
| Forge a public alert or report: power cut, HOLD WATER, ROUTE, a ledger digest | **No** | Public keys are published, so anyone can make one. The phone marks every public alert "unverified: anyone can send this" with "heard from N phones (can be faked)" and never buzzes for one; Report says so before a public alert is sent. A grid alert is relayed like any public packet: the phone's own hum reading no longer decides it (RELAY-007). District 7 shows public reports and alerts as unverified, counts senders per UTC day, and marks a row "unconfirmed" until three different member numbers send it (TALLY) |
| Pose as several senders | **No** | Member numbers are chosen by the sender, so the sender count is a hint, not proof; District 7 flags a count of exactly three as possibly one source |
| Claim a message travelled further | **No** | Hops left is not covered by the MAC, so "Heard relayed" and "passed on N times" read "(not verified)" |
| Stop a real message spreading | **No** | Replay it with hops 0: phones that hear the replay first never pass the real one on (RELAY-006) |
| Flood the air with junk | **Partly** | Pass on is off on a new phone. A phone with it on relays packets it cannot check (public, or another family's) at most 5 in any 60 s (RELAY-010), each at most once and at most 4 hops, so a flood is not amplified past that, but it still costs air time beyond the attacker's speaker and slows honest packets the same phones would pass on. `relay.test.ts` |
| Jam | **No** | Loud sound in the packet band (above 1.875 kHz) blocks reception in earshot. Nothing detects jamming as such; a burst of decode failures (5 in 60 s, other families' packets not counted) puts "Channel noisy or under attack: messages may be missed." on the banner |
| Fake the hum | **No** | A speaker near a phone playing a 400 and 800 Hz tone sets its tier, as judge mode does on purpose. A falling tone gives a false AMBER or RED; a steady one hides real stress. Only neighbours' phones hearing the real grid can disagree |
| Fake or hide a fan stop | **No** | A recording of a fan near the phone hides a real stop; silence or a louder noise fakes one. Nothing tells a real fan from a speaker |

Malformed input never crashes the decoder: every bad length, version, age, tag, MAC or type returns a reason instead of throwing (`codec.test.ts`, PKT-006), and the relay rejects bad lengths and clocks (`relay.test.ts`, RELAY-009). The District 7 gateway shows each reject with its reason ("Rejected: not this family (another family's packet, or damaged in the air)", too old, off the map) and counts them by group.

**Sending can be located.** Every send and every pass-on is played out loud; Settings, Sending and passing on says so beside Pass on: anyone nearby can hear it, and the sound can be traced to where the phone is. Listen says "Listening makes no sound; sending does." and Care "Counting makes no sound and sends nothing." On a phone that cannot buzz (every iPhone browser), **Alert sound** plays a tone for each alert once turned on (off by default, never in Receive only); Listen and Care then say so in the same line. A tone carries nothing, but it is heard like a send. STRATUM is not for protest use: a phone that sends gives away that someone is there.

## A seized phone

Every store the app keeps is in its retention registry with a maximum age, swept when the app opens and every hour; the full list is in [docs/privacy.md](privacy.md). In short, the phone keeps:

- the family keys: two Web Crypto keys marked non-extractable, in the browser's IndexedDB. No script, the app's own included, can read them back, and the phone still decodes after a reload. A copy of the browser's files off the phone recovers them, and they hold the words;
- the six words only if the user turns on "Keep the words on this phone" (off by default). Otherwise they show once after Create or Join, then only behind Show family words while the app stays open. **Copy** puts them on the clipboard, which keeps them until something else is copied;
- its member number, its chosen level and sector, the nicknames given to family members, and the device secret behind the daily public member number (so a seized phone links its own public packets across days);
- the settings (Pass on, self-hear, vibration, Alert sound, the notice, night colours, readable font, the first-run card);
- the listening log (the last 20 stops and starts, at most 7 days) and the heard-packet log (time, type, key set, hops and why a packet was turned away, at most 7 days and 5,000 rows; no message contents).

The inbox, the family board, the alert history, the send queue, the relay counts and the seen-set are kept in memory only and are gone when the page reloads or closes.

**The PIN** (optional, Settings, Protect this phone) is a lock on the screen only. It hides the words, the board, messages and the alert history, and locks the settings and Leave family; it never blocks alerts, the banner or sending. It encrypts nothing: the phone keeps a PBKDF2 check value (100,000 iterations, a random salt), and with a copy of the files a short PIN falls to an offline search at once. The growing wait after three wrong tries in a row (5 s, doubling up to 15 minutes) is in the app only, and clearing the site's data removes the PIN.

**Leave family** forgets the keys, the words, the member number and the nicknames. **Remove everything** (Settings, Protect this phone) walks the registry and deletes every store, and anything else saved under the app's name, even while the PIN is locked. It removes data from this app only: it is not a forensic wipe, the browser or the phone may keep copies it cannot reach (backups, the browser's own files), and the offline copy of the app stays so it still opens. On an iPhone, Safari and the Home Screen app keep separate copies (WebKit gives the Home Screen app its own storage), so a wipe in one leaves the other: the family keys, settings and logs of the copy not wiped stay on the phone (not yet tested on an iPhone). The wipe's confirm says so.

So anyone holding the phone unlocked can send as the family while its keys are there, and anyone with a copy of its browser data can recover the words, read every recorded packet of that family and send as it. A locked phone is protected only as far as the phone's own lock protects browser data.

The demo family's words in judge mode, District 7 and the run sheet (`abandon ability able about above absent`) are public, and so are the words of the family used in the Nov 19 and 20 device tests (`marine artist crucial donate census craft`, shown in the run sheet; blurred in the device screenshot). Never use either for a real family.

## The page itself

**Updates.** The first visit saves every file of the build on the phone (the service worker's cache). From then on every page, script and file comes from that saved build, so a changed server cannot change the running app. A new build downloads and waits: the app shows **New version ready: Update** and switches only when the user taps Update, or, as browsers do, once every STRATUM tab has closed. The limits: the first visit, and the build a user taps Update for, come from whoever serves the site; the browser always fetches the worker script (`sw.js`) from the server itself, so a changed worker is still trusted; and after every STRATUM tab closes, the next open runs the waiting build. Settings, About shows the version and build, and counts the requests that left the site (from Resource Timing: what the page loaded, not the browser's own requests or extensions). Signed releases are on the roadmap.

**Content-Security-Policy.** The build puts a CSP meta tag first in every page: `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` plus the hash of each inline script (the worker registration line); `style-src 'self'` plus the hash of each inline style block; `connect-src 'self' data:`; `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`. So nothing injected into a page runs, and a page can fetch only from its own site. The two exceptions are both for the sound modem: ggwave is WebAssembly (`'wasm-unsafe-eval'`) and loads its embedded module from a `data:` address. ggwave's start-up code built two functions from strings, which the policy blocks; the build replaces both with closures that do the same, and stops if the library no longer matches. A meta tag cannot set `frame-ancestors` or a report address: those need a response header from the host, which the site does not set yet.

**Release guard.** `npm run guard:dist` fails the build if `dist/` holds key material (key and keystore files, or a PEM private key in any file), `.env` files, spike pages or any path the local git exclude file names. CI runs it after every build.

## What a user can do today

- Agree the six words in person, and never send them by sound.
- Lock the phone, leave "Keep the words on this phone" off, and set a PIN if others use it. Tap **Remove everything** (Settings, Protect this phone) before a phone may be taken; on an iPhone, in Safari and in the Home Screen app.
- If a phone with the words is lost, make a new family (**Create a family**) and share the new words in person.
- Treat a public alert as a hint, however many phones it was heard from, and check it with your own eyes or a neighbour.
- Keep Pass on off where being heard sending is a risk.
- Remember that sending is audible: people nearby hear that a message was sent.

## On the roadmap

- Packet v4 (designed, not built): the type inside the encryption, day keys that roll forward, a slower key derivation (its iteration count waits for the device bench) and eight words for new families.
- A short check code shown on two phones to confirm they hold the same words.
- Corroboration for public alerts beyond counting member numbers.
- Catch-up by sound for a phone that was off, with held packets expiring after 24 hours and a button to clear them.

See [ROADMAP.md](../ROADMAP.md).
