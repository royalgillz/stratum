// Judge mode's story as data: the SIMULATED grid, the hum it makes, and the chapters with their captions. No DOM, so
// judge-script.test.ts runs the real tracker on this same hum and checks the chapters start in this order, at these
// times, and that each caption stays inside its chapter.
import { rng } from '../core/rng.ts';

export const SR = 8000, END = 90, CUT = 80, OK_AT = 85;

/** Grid offset in Hz at story time t, or null once the power is cut. */
export const offset = (t: number) =>
  t < 50 ? 0 : t < 70 ? (-0.1 * (t - 50)) / 20 : t < CUT ? -0.1 - 0.1 * Math.min(1, (t - 70) / 5) : null;

/** The hum at 400 and 800 Hz following offset(), synthesized as src/core/tracker/tracker.test.ts does. */
export function createHum() {
  const noise = rng(1, 'judge');
  let p1 = 0, p2 = 0, n = 0;
  return {
    /** Story time of the samples made so far, in seconds. */
    get t() { return n / SR; },
    next(len: number) {
      const x = new Float32Array(Math.max(0, len));
      for (let i = 0; i < x.length; i++, n++) {
        const off = offset(n / SR);
        if (off === null) continue; // power cut: digital silence
        p1 += (2 * Math.PI * (400 + off)) / SR;
        p2 += (2 * Math.PI * 2 * (400 + off)) / SR;
        x[i] = 0.15 * Math.sin(p1) + 0.3 * Math.sin(p2) + 0.01 * (noise() * 2 - 1);
      }
      return x;
    },
  };
}

/** What starts a chapter: Play, a tier the real tracker shows, NO HUM after the cut, or the decoded OK. */
export type Cue = 'PLAY' | 'GREEN' | 'AMBER' | 'RED' | 'NO_HUM' | 'OK';

export interface Chapter {
  tick: string; // the jump point's label
  glyph: string;
  on: Cue;
  at: number; // story time, s, the cue comes on this hum (the test checks it against the real tracker)
  lines: [number, string][]; // [story time it shows from, caption], in order; the first shows when the chapter starts
}

/** The share of power cuts warned 10 min ahead in District 7, 20 seeds (problem 1); the test checks them against public/evidence. */
export const WARNED = { sevenDay: { stratum: 0.4, directorate: 0 }, stress: { stratum: 0, directorate: 0 } };
const pct = (x: number) => `${Math.round(100 * x)}%`;

/** Chapter 0 plays only on request (the Calibrate jump point); Play fast-forwards it. Chapters 1 to 5 are the steps. */
export const CHAPTERS: Chapter[] = [
  { tick: 'Calibrate', glyph: '◌', on: 'PLAY', at: 0, lines: [
    [0, "Ana's phone listens to the hum of the grid and learns its normal pitch: about 30 seconds of calibration."],
    [10, 'Where: the Hollow, a city underground. The Directorate holds the breakers and the network, and the network is down. Power cuts come with no warning.'],
    [22, 'Why sound: every phone has a microphone, and the hum reaches places a signal cannot. Every powered machine hums at the grid frequency; in the Hollow the grid runs at 400 Hz, so the hum is 400 and 800 Hz · SIMULATED. The phone is still calibrating.'],
  ] },
  { tick: 'GREEN', glyph: '●', on: 'GREEN', at: 33.5, lines: [
    [0, 'The phone finishes calibrating and shows GREEN: the grid is normal. In a real test on Nov 19 2026, a phone 30 cm from a laptop playing this story read these tiers · LIVE.'],
    [40, 'Switch on Airplane mode now: the story keeps playing. Nothing on this page needs a network.'],
    [50, 'Demand outgrows supply. The generators slow and the hum starts to sag, 100 mHz over 20 seconds · SIMULATED. Watch the phone: it smooths its reading, so it trails the truth by a few seconds.'],
  ] },
  { tick: 'AMBER', glyph: '▲', on: 'AMBER', at: 63, lines: [
    [0, 'The phone sees the sag and warns: AMBER, the grid is under strain. A real phone also buzzes and flashes its screen here (tested on a Galaxy Z Fold 7 · LIVE).'],
    [70, 'The shortfall deepens to 200 mHz below normal · SIMULATED. A cut is likely soon.'],
  ] },
  { tick: 'RED', glyph: '■', on: 'RED', at: 75.5, lines: [
    [0, 'RED: a cut is likely soon. Ana fills water and charges the phone before the cut.'],
  ] },
  { tick: 'Cut', glyph: '○', on: 'NO_HUM', at: 82, lines: [
    [0, 'Power cut. The hum stops, and within two seconds the phone shows NO HUM. The warning works before a cut, not during one.'],
  ] },
  { tick: 'OK arrives', glyph: '✓', on: 'OK', at: OK_AT, lines: [
    [0, "Ana's mother, two levels up, sends I am OK by sound. The phone decodes the 25-byte packet with the real codec and shows it in the inbox."],
    [END, `End of the story. The tracker and the codec are the real code; the grid, the hum and the message are SIMULATED. Across a whole district, over 20 seven-day weeks, STRATUM warned ${pct(WARNED.sevenDay.stratum)} of power cuts at least 10 minutes ahead; the Directorate's rule warned ${pct(WARNED.sevenDay.directorate)} · SIMULATED.`],
  ] },
];

export const READY_CAPTION = 'Level 5, sector B of the Hollow: Ana Reyes, her two-year-old, and her mother two levels up. The network is down. Press Play: the captions carry the story, so it works muted.';

/** The end card's loss line, from the stress week (a week built to show where STRATUM loses). */
export const STILL_MISSING = `Still missing: in the stress week, a week built to show where STRATUM loses, neither rule warned a cut 10 minutes ahead (STRATUM ${pct(WARNED.stress.stratum)}, the Directorate ${pct(WARNED.stress.directorate)} · SIMULATED).`;

/** The labelled line after a fast-forward; `fromStart` adds how to hear the calibration a real phone needs. */
export const ffNote = (story: number, wall: number, fromStart: boolean) =>
  `Fast-forwarded: the same tracker processed ${story.toFixed(1)} s of SIMULATED hum in ${wall.toFixed(1)} s.` +
  (fromStart ? ' A real phone listening needs the full 30 s calibration: press Calibrate to play it in real time.' : '');

/** Story times this run's tracker first showed each state, and the OK packet's size once decoded. */
export interface Run { AMBER?: number; RED?: number; NO_HUM?: number; okBytes?: number }

const sec = (x: number) => `${+x.toFixed(1)} s`;

/** The end card's rows: only what this run produced, so a state the run never reached has no row. */
export const receipt = (r: Run): [string, string][] => [
  ...(r.AMBER === undefined ? [] : [['▲ AMBER before the cut', sec(CUT - r.AMBER)] as [string, string]]),
  ...(r.RED === undefined ? [] : [['■ RED before the cut', sec(CUT - r.RED)] as [string, string]]),
  ...(r.NO_HUM === undefined ? [] : [['○ NO HUM after the cut', sec(r.NO_HUM - CUT)] as [string, string]]),
  ...(r.okBytes === undefined ? [] : [['✓ OK decoded', `1, from ${r.okBytes} bytes`] as [string, string]]),
];
