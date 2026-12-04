// Family code (FCODE) API types. Design: docs/intent/familycode/familycode-design.md; specs FCODE-001 to FCODE-003.
import type { KeyError } from '../packet/keys.ts';

/** The word lists a code may be typed in, read by position against the English list the keys derive from. */
export type WordListName = 'en' | 'es';

/** A code read: the six English words the keys derive from (PKT-003) and their numbers, each position plus one. */
export interface FamilyCode { words: readonly string[]; numbers: readonly number[] }

/** The packet's word errors, plus a number outside 1 to 2,048. */
export type CodeError = KeyError | { error: 'number-range'; number: string };

/** Reads six words, numbers or both from typed text, words against the one list named (English by default). */
export type ReadCode = (typed: string, list?: WordListName) => FamilyCode | CodeError;
