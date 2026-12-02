# Threat model

What someone who wants to spy on or mislead STRATUM's users (in the story, the Directorate) can and cannot learn or do with the sound packets, and what a seized phone gives away.

Sources: the packet codec (`src/core/packet`, design `docs/intent/packet/packet-design.md`), the relay (`src/core/relay`, design `docs/intent/relay/relay-design.md`), what the phone stores (`src/phone/app.ts`) and `docs/limits.md`. The packet format has had no outside security review.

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
| 0 | version and type | In the clear: the type (OK, NEED, REPORT, CODEBOOK, GRID_ALERT, HOLD_WATER, ROUTE, LEDGER_HEAD) |
| 1 to 2 | minute counter | In the clear: the send minute |
| 3 to 5 | nonce | Random |
| 6 to 9 | group tag | HMAC of the minute under the family's tag key: changes every minute |
| 10 to 15 | payload: member, code, level and sector, flags, value | Encrypted for family packets; readable by anyone for public packets, whose keys are published |
| 16 | hops left | In the clear, not covered by the MAC, so a relay can lower it without keys |
| 17 to 24 | MAC | 8 bytes of HMAC-SHA-256 over the full minute and bytes 0 to 15 |

Keys: six words from a 2,048-word list (66 bits) through HKDF-SHA-256 into separate tag, encryption and MAC keys. The public key set comes from the published phrase `stratum public channel`.

## An eavesdropper

| Can learn | Cannot learn, without the six words |
| --- | --- |
| That a packet was sent, when, and roughly where: sending is audible, and several microphones could locate the speaker | Which family sent a family packet |
| Its type, for example that someone sent an OK or a NEED | The sender's member number, the code (which need, which report), the level and sector, or the count inside a family packet |
| Everything inside a public packet: member number, code, place, count | Which family packets, in different minutes, came from the same family: the tag changes every minute |
| That two packets in the same minute share a family tag | |
| That public packets with the same member number probably came from one phone: each phone keeps one random member number (1 of 256, so a loose link) | |

There is no forward secrecy. Anyone who later learns a family's six words can read every packet of that family they recorded.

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
| Forge a public alert or report: power cut, HOLD WATER, ROUTE, a ledger digest | **No** | Public keys are published, so anyone can make one. A grid alert is relayed only by phones that hear the same stress or no hum at all (RELAY-007); HOLD WATER, ROUTE and reports are shown "unconfirmed" until three different member numbers send them |
| Pose as several senders | **No** | Member numbers are chosen by the sender, so the sender count is a hint, not proof |
| Stop a real message spreading | **No** | Replay it with hops 0: phones that hear the replay first never pass the real one on (RELAY-006) |
| Flood the air with junk | **No** | Phones relay foreign family packets they cannot check, each at most once and at most 4 hops, so junk costs air time beyond the attacker's speaker |
| Jam | **No** | Loud sound in the packet band (above 1.875 kHz) blocks reception in earshot. Nothing detects jamming |
| Fake the hum | **No** | A speaker near a phone playing a 400 and 800 Hz tone sets its tier, as judge mode does on purpose. A falling tone gives a false AMBER or RED; a steady one hides real stress. Only neighbours' phones hearing the real grid can disagree |

Malformed input never crashes the decoder: every bad length, version, age, tag, MAC or type returns a reason instead of throwing (`codec.test.ts`, PKT-006), and the relay rejects bad lengths and clocks (`relay.test.ts`, RELAY-009).

## A seized phone

The phone keeps in the browser's storage:

- the family's six words, in plain text;
- its member number, its chosen level and sector, and the nicknames given to family members;
- the relay and vibration settings, and the display and notice choices (night colours, readable font, the not-listening notice, the first-run card dismissed);
- the listening log: the last 20 times listening stopped and started again, with the reason (screen off, microphone silenced, and so on).

The inbox, the family board, the alert history in Settings, the relay counts and the seen-set are kept in memory only and are gone when the page reloads or closes.

So anyone holding the phone unlocked, or a copy of its browser data, can read the six words, then read every recorded packet of that family and send as the family. **Leave family** (Family tab) deletes the words; the member number, place and nicknames stay until the browser's site data is cleared. A locked phone is protected only as far as the phone's own lock protects browser data.

The demo family's words in judge mode, District 7 and the run sheet (`abandon ability able about above absent`) are public, and so are the words of the family used in the Nov 19 and 20 device tests (`marine artist crucial donate census craft`, shown in the run sheet and the device screenshots). Never use either for a real family.

## The page itself

**Updates.** The first visit saves every file of the build on the phone (the service worker's cache). From then on every page, script and file comes from that saved build, so a changed server cannot change the running app. A new build downloads and waits: the app shows **New version ready: Update** and switches only when the user taps Update, or, as browsers do, once every STRATUM tab has closed. The limits: the first visit, and the build a user taps Update for, come from whoever serves the site; the browser always fetches the worker script (`sw.js`) from the server itself, so a changed worker is still trusted; and after every STRATUM tab closes, the next open runs the waiting build. Settings, About shows the version and build, and counts the requests that left the site (from Resource Timing: what the page loaded, not the browser's own requests or extensions). Signed releases are on the roadmap.

**Content-Security-Policy.** The build puts a CSP meta tag first in every page: `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` plus the hash of each inline script (the worker registration line); `style-src 'self'` plus the hash of each inline style block; `connect-src 'self' data:`; `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`. So nothing injected into a page runs, and a page can fetch only from its own site. The two exceptions are both for the sound modem: ggwave is WebAssembly (`'wasm-unsafe-eval'`) and loads its embedded module from a `data:` address. ggwave's start-up code built two functions from strings, which the policy blocks; the build replaces both with closures that do the same, and stops if the library no longer matches. A meta tag cannot set `frame-ancestors` or a report address: those need a response header from the host, which the site does not set yet.

**Release guard.** `npm run guard:dist` fails the build if `dist/` holds key material (key and keystore files, or a PEM private key in any file), `.env` files, spike pages or any path the local git exclude file names. CI runs it after every build.

## What a user can do today

- Agree the six words in person, and never send them by sound.
- Lock the phone. Tap **Leave family** before a phone may be taken, and clear the site's data to remove the rest.
- If a phone with the words is lost, make a new family (**Create a family**) and share the new words in person.
- Treat a public alert from one sender as a hint, and check it with your own eyes or a neighbour.
- Remember that sending is audible: people nearby hear that a message was sent.

## On the roadmap

- Seized-phone protection: the words kept under a PIN, and a quick way to wipe everything.
- A slower key derivation, or more words, to raise the cost of guessing (this needs a new packet version, so old phones would stop understanding new ones).
- A short check code shown on two phones to confirm they hold the same words.
- A one-line privacy note on the Listen, Family and Care screens.
- Corroboration for public alerts beyond counting member numbers.
- Catch-up by sound for a phone that was off, with held packets expiring after 24 hours and a button to clear them.

See [ROADMAP.md](../ROADMAP.md).
