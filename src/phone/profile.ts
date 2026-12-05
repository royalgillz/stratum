// The phone's two profiles: the Hollow (the story and evidence demo, today's app) and shelter mode (a real shelter,
// neutral words, no fiction). Data only: app.ts holds the active one (`app.profile`, the `profile` event), and each
// screen reads what it needs. What each profile keeps on the phone by default is in the retention registry
// (StoreSpec.on), not here. Outside src/core.
import type { RelayMode } from './app.ts';
import { CODEBOOK } from './codebook.ts';

export type ProfileName = 'hollow' | 'shelter';
/** A tab of the phone app (its `data-screen` in index.html). */
export type Tab = 'listen' | 'report' | 'family' | 'ledger' | 'care';

export interface Profile {
  name: ProfileName;
  /** The tabs shown, in order. */
  tabs: readonly Tab[];
  /** Where a place comes from: District 7's levels 1 to 6 and sectors A to D, or the site's and the family's own list
   *  (places 1 to 24, or none: PKT-012). */
  places: 'district' | 'site';
  /** The tracker's setting on Start (TRACK-002): the Hollow's 400 Hz grid, or the power line, 50 Hz until the power line
   *  monitor finds 50 or 60 Hz. */
  listen: { f0: number; h: number; w: number };
  /** Care: the Hollow's scripted fictional count beside the counter, or the counter only (D-16). */
  care: 'scripted' | 'counter';
  /** Public alerts (HOLD WATER, ROUTE) shown: off in shelter mode until steward keys exist (D-10). */
  publicAlerts: boolean;
  /** Pass on on a phone where the user has not chosen (rule 10: off). */
  relay: RelayMode;
  /** Sounds the user did not tap for (a clip or spoken alert on its own) may be turned on by default; never on a
   *  receive-only phone, whatever this says (rule 10). */
  autoSounds: boolean;
  /** Fiction words (the Hollow, the Directorate, District 7, judge mode) may show; false: the LIVE, REPLAY and
   *  SIMULATED labels are said in plain words too (D-03). */
  fiction: boolean;
  /** The codebook entries Report offers, by code. */
  codes: readonly number[];
}

/** Shelter mode's messages (4A.5): OK and the replies, every need and every report of a problem here, all civilian;
 *  no public alert (HOLD WATER, ROUTE) until steward keys exist (D-10). */
const SHELTER_CODES = [0x00, 0x01, 0x02, 0x20, 0x21, 0x22, 0x23, 0x24, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15];

export const PROFILES: Readonly<Record<ProfileName, Readonly<Profile>>> = {
  hollow: {
    name: 'hollow', tabs: ['listen', 'report', 'family', 'ledger', 'care'], places: 'district',
    listen: { f0: 400, h: 2, w: 2.5 }, care: 'scripted', publicAlerts: true, relay: 'off', autoSounds: true, fiction: true,
    codes: CODEBOOK.map((e) => e.code),
  },
  shelter: {
    name: 'shelter', tabs: ['family', 'report', 'listen', 'care'], places: 'site',
    // The ENF-WHU setting (harness/enf.ts): w = max(1.5, 3 / h) at h 2.
    listen: { f0: 50, h: 2, w: 1.5 }, care: 'counter', publicAlerts: false, relay: 'off', autoSounds: false, fiction: false,
    codes: SHELTER_CODES,
  },
};

export const isProfile = (s: unknown): s is ProfileName => s === 'hollow' || s === 'shelter';

/** A profile that listens to the power line (50 or 60 Hz) gets the power line monitor, which never warns (Listen, alerts);
 *  the Hollow's 400 Hz grid gets the tier card and its warnings. */
export const listensToMains = (p: Pick<Profile, 'listen'>) => p.listen.f0 === 50 || p.listen.f0 === 60;
