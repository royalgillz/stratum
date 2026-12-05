---
parent: high-level-design
prefix: MAINS
---

# Power line monitor

## Context and design philosophy

Outside the Hollow the grid hums at 50 Hz (Ukraine, Europe, most of the world) or 60 Hz (the Americas and some other
countries), not at the fictional 400 Hz. The power line monitor points the existing tracker (`docs/intent/tracker/`)
at real mains and says what it hears: "Power line heard: 50.02 Hz · LIVE", or that it cannot hear the power line. It
serves problem 1 as a research instrument only. The tracker's tiers warn falsely on real 50 Hz recordings (37.3 false
warnings an hour on ENF-WHU, REPLAY, `docs/limits.md`), so the monitor shows no tier, no warning and no cut odds until a
device test against a reference meter shows otherwise. It also offers one plain question: when the phone stops
charging at the moment the hum goes, "Power looks off?", for the user to answer and, if they choose, report.

It is pure decision logic over what the caller gives it: tracker readings taken with each setting, and charging
changes, each with its time. It changes no tracker code: TRACK-002 already takes `f0`, `h` and `w`, and the phone sets
them through `app.trackerConfig`. It reads no clock, draws no randomness and stores nothing; the research log is the
phone's.

## Settings

| Setting | Values | Rule |
| --- | --- | --- |
| Nominal frequency `f0` | 50 Hz or 60 Hz | where hum is found: the candidate whose readings hold hum |
| Harmonic `h` | 2 (100 or 120 Hz) or 3 (150 or 180 Hz) | the one with the higher median signal-to-noise ratio |
| Band half-width `w` | `max(1.5, 3 / h)` Hz in grid terms | as the ENF-WHU scorer uses (`harness/enf.ts`), so LIVE and REPLAY use one setting |

The four candidates are 50 Hz at harmonics 2 and 3, then 60 Hz at harmonics 2 and 3. Their bands overlap neither each
other nor the other frequency's harmonics, so a real grid's hum holds at one frequency only.

The caller runs the tracker with each candidate setting for a short **probe** and passes the readings in; the monitor
picks the setting. A candidate's readings **hold hum** when at least half of them carry a frequency (are not NO HUM);
a candidate with no readings holds none. The nominal frequency is the one with a candidate that holds hum; should both,
the one whose holding candidate has the higher median SNR. The harmonic is then, among that frequency's candidates that
hold hum, the one with the higher median SNR, the 2nd on a tie (the setting the REPLAY evidence was scored at). With hum
at neither frequency, it reports the power line not heard and keeps no setting.

The caller keeps the chosen setting while hum stays, and probes again after a probe's length of readings in a row not
heard. The probe length is the caller's: the phone takes 8 readings a candidate, about 6 s with the tracker's first 2 s
window (TRACK-003).

## Output

Each reading becomes either **heard** (the grid frequency in hertz, the tracked harmonic's SNR in dB and the setting,
labelled as its reading is: LIVE from the microphone, REPLAY from a recording) or **not heard**. Never a tier, a
deviation shown as a warning, or a prediction.

**Power looks off.** The hum is **lost** at the first reading not heard after one heard. When charging stops and the
hum is lost at most the **charger window** (10 s) apart, in either order, the monitor reports the time charging
stopped. The caller gives both times in seconds on one clock of its choosing. It never sends anything: the phone asks
the user and can pre-fill a "Power cut here" report for them to check and send. A phone with no battery API (every
iPhone target) never gets this line.

The tracker beneath the monitor still works out its tiers on mains readings (TRACK-008). The monitor's output carries
none, and the phone shows only that output while it listens to the power line: no tier reaches its alert surface.

## Interface

- Types in `src/core/mains/types.ts`: `MainsConfig { f0, h, w }`, `MainsReading` (heard or not heard), `PowerLooksOff`.
- `src/core/mains/mains.ts`: `CANDIDATES` (the four settings, in the order above), `choose(probes)` (a setting, or
  `null` for not heard; MAINS-001, MAINS-002), `heard(reading, config)` (a tracker reading as a `MainsReading`;
  MAINS-003), `powerLooksOff(lostAt, stoppedAt)` (a `PowerLooksOff`, or `null`; MAINS-004) and `CHARGER_WINDOW_S`.

## Decisions & Alternatives

| Decision | Chosen | Alternatives Considered | Rationale |
|---|---|---|---|
| Warnings | None until a reference-meter test passes | The Hollow's tiers on real mains | 37.3 false warnings an hour on real 50 Hz recordings (REPLAY) |
| Harmonic | 2 or 3 by SNR | Always 2, as the Hollow | Phone microphones and their filters treat 100 and 150 Hz differently; whether phones filter hum below about 120 Hz is not checked |
| Charger signal | A question to the user | A broadcast "power cut" report | A charger stops for many reasons; a report needs a person's yes |
| Holds hum | At least half of a candidate's readings carry a frequency | The highest median SNR alone | NO HUM also covers a strong tone just outside the band (TRACK-004), which an SNR alone would count as hum |
| Probing | One candidate at a time on the phone's one tracker | Four trackers on the same samples | The phone runs one tracker; four would cost four times the CPU for a choice made once a probe |

## Open Questions & Future Decisions

### Deferred
1. The probe length and the charger window are assumptions until the device mains log (a reference meter beside
   three or more phones).
2. Warnings on real mains, only if that log shows the false-warning rate can be brought down.

## References

- `docs/intent/tracker/tracker-design.md` (TRACK-002, the ENF-WHU column); `harness/enf.ts`
- ENF-WHU dataset: https://github.com/ghua-ac/ENF-WHU-Dataset
