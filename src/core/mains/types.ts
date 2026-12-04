// Power line monitor (MAINS) API types. Design: docs/intent/mains/mains-design.md; specs MAINS-001 to MAINS-005.
import type { Label } from '../contracts.ts';

/** The tracker setting the monitor chooses (TRACK-002 takes it): nominal frequency, harmonic, band half-width in Hz. */
export interface MainsConfig { f0: 50 | 60; h: 2 | 3; w: number }

/** One reading: the power line heard (grid frequency in Hz, SNR in dB, the setting, the reading's label) or not heard.
 *  Never a tier or a warning (MAINS-003). `t`: seconds, as the tracker counts them. */
export type MainsReading =
  | { t: number; heard: true; hz: number; snrDb: number; config: MainsConfig; label: Label }
  | { t: number; heard: false };

/** Charging stopped at `at` (seconds) as the hum was lost: a question for the user, never sent (MAINS-004). */
export interface PowerLooksOff { at: number }
