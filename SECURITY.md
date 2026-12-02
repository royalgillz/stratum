# Security

STRATUM carries family messages by sound and keeps a family's six words on the phone, so a flaw can put real people at
risk. Please report one privately, not in a public issue.

## How to report

Use GitHub's private vulnerability reporting:
[Report a security problem](https://github.com/royalgillz/stratum/security/advisories/new) (the same link is in the
footer of the home page). Only the maintainer sees the report. A dedicated security address will be listed here once
there is one.

Please include what you found, the steps or a recording that shows it, and which build you used (the version and build
shown under Settings, About in the phone app, or the commit).

There is no fixed response time yet. Reports are read by the one maintainer; a written promise for response and fix
times will replace this line before any pilot with real users.

## In scope

- The packet codec and keys: `src/core/packet` (the 25-byte v3 packet, HKDF key derivation from the six words, the
  8-byte MAC, replay and age checks).
- The relay: `src/core/relay` (what a phone passes on, how often and how far).
- The service worker and update path: the generated `sw.js` (`vite.config.ts`), what it caches, and when a new build
  takes over.
- The Content-Security-Policy each built page carries, and the release guard (`npm run guard:dist`) that keeps key
  material, `.env` files and spike pages out of the build.
- What the phone stores in the browser, and what a seized phone gives away.

## Known and documented

These are known limits, written up in [docs/threat-model.md](docs/threat-model.md) and
[docs/limits.md](docs/limits.md). A report that goes beyond what they say is welcome; a report that repeats them is
already on the list.

- Public alerts and reports are not signed: anyone can send one, and one sender can pose as several.
- Jamming the packet band, faking the hum with a speaker, and replaying a packet with hops 0 to stop it spreading.
- No forward secrecy, and the six words are kept in plain text in the browser's storage.
- The first visit, and every tapped update, trust whoever serves the site.
- The packet format has had no outside security review.

## Out of scope

- Malware on the phone, or a compromised browser.
- The demo pages' fictional data (District 7, judge mode), unless a flaw there reaches the phone app or the build.
- Denial of service against the hosting provider.
