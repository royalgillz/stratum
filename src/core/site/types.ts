// Site code (SITE) API types. Design: docs/intent/site/site-design.md; specs SITE-001 to SITE-004.
import type { CodeError, FamilyCode, WordListName } from '../familycode/types.ts';
import type { KeySet } from '../packet/keys.ts';

/** The most places a site sets up: level 1 to 6 by sector 0 to 3 (PKT-012). */
export const MAX_PLACES = 24;

/** A site code: six words with their numbers, as a family code, and how many places the site has set up (0 to 24). */
export interface SiteCode extends FamilyCode { places: number }

export type SiteError = CodeError | { error: 'place-count' };

/** Reads six words or numbers, then the place count (SITE-001). */
export type ReadSite = (typed: string, list?: WordListName) => SiteCode | SiteError;
/** Six words from 9 caller-supplied random bytes and the place count (SITE-002). */
export type GenerateSite = (random: Uint8Array, places: number) => SiteCode;
/** The site's key set, id `site`, never equal to a family's from the same words (SITE-003). */
export type SiteKeys = (code: SiteCode) => Promise<KeySet>;
