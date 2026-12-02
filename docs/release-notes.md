# Release notes

What changed in STRATUM, newest first. Live site: https://stratum-nine-swart.vercel.app

## 2026-12-02: Honest listening

- When the phone cannot hear, the Listen tab now says so: **PAUSED: not listening**, with the time it stopped and the reason (screen off or app in background, or microphone silenced). It no longer shows NO HUM for a microphone the phone has silenced, and silence is never read as a hum reading.
- A paused phone does not pass grid alerts on: it has not heard the room, so it cannot vouch for one.
- When listening starts again, a line says what was missed, for example "Listening stopped 21:04, resumed 21:30 (26 min not heard)", until the grid tier next changes.
- New: a **Listening log** on the Listen tab keeps the last 20 of these gaps on the phone and saves them as a CSV file. Nothing is uploaded.
- Lighter while listening: microphone sound now reaches the app in 23 blocks a second instead of 375, with the same sound in the same order. In Chrome on a laptop this cut the page's main-thread work while listening by 35 to 63% over three runs; not yet measured on a phone.
- Corrected: the [limits](limits.md) no longer say the app wakes the microphone in short bursts during a cut, which it never did. They now say what it does: the microphone stays open and the hum tracker keeps running while it listens, and listening stops with the screen off.
