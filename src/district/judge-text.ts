// Every tier, calibrating and REPLAY line judge mode shows. The page keeps its own copy, so wording changes on the
// phone's Listen tab do not move the judge page; judge-script.test.ts pins each line and checks the REPLAY figures
// against public/evidence/enf-whu.json, so the copy cannot drift from the evidence.
import type { CardTier } from '../shared/tiercard.ts';

export type State = CardTier | 'READY' | 'CALIBRATING';

/** The drawn phone's card for each state: word, action line, and the gauge's text when there is no reading. */
export const STATE: Record<State, { word: string; action: string; gauge?: string }> = {
  READY: { word: 'Ready', action: 'Waiting for the first 2 s of hum.', gauge: 'No reading yet' },
  CALIBRATING: { word: 'CALIBRATING', action: 'Learning this grid’s normal sound, about 30 s.', gauge: 'No reading while it calibrates' },
  GREEN: { word: 'GREEN', action: 'Normal: the grid is steady.' },
  AMBER: { word: 'AMBER', action: 'Warning: the grid is under strain.' },
  RED: { word: 'RED', action: 'Danger: a cut is likely soon.' },
  NO_HUM: { word: 'NO HUM', action: 'No grid sound heard. The warning works before a cut, not during one.', gauge: 'No reading: no hum heard' },
};

/** The glyph for the two states that are not tiers; the tiers use the shared GLYPH. */
export const WAIT_GLYPH = '◌';

/** "48.7 mHz below normal (hum pitch) · SIMULATED": plain words, no minus sign to decode. */
export const devText = (mHz: number) =>
  `${Math.abs(mHz).toFixed(1)} mHz ${mHz <= -0.05 ? 'below' : mHz >= 0.05 ? 'above' : 'from'} normal (hum pitch) · SIMULATED`;

/** The same tracker on 130 real 50 Hz recordings (npm run score:enf); behind "How sure is this?". */
export const REPLAY_TEXT = 'In a replay of 130 recordings of a real 50 Hz grid, the tracker was typically 31 mHz off; 16% of the 129 scored followed another hum instead; on those recordings it gave 37.3 false warnings an hour · REPLAY';
