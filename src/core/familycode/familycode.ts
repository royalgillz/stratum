// Family code (design: docs/intent/familycode/familycode-design.md): a code typed as the six English words, their
// numbers (list position plus one) or the words at the same positions in another list, read as the English words the
// keys derive from (PKT-003). Pure: text in, words out. The site code reads its six words the same way (SITE-001).
import { WORDS } from '../packet/wordlist.ts';
import type { CodeError, FamilyCode, WordListName } from './types.ts';
import { SPANISH } from './wordlist-es.ts';

/** A word as it is matched: decomposed, lower case, accents removed. */
const bare = (w: string) => w.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const index = (list: readonly string[]) => new Map(list.map((w, i) => [bare(w), i]));
const LISTS: Record<WordListName, Map<string, number>> = { en: index(WORDS), es: index(SPANISH) };

/** A decimal digit's value in any script: Unicode keeps each script's digits 0 to 9 in ascending runs (one, or two
 *  back to back), so the value is the distance from the run's start, modulo 10. */
function digit(c: string) {
  const cp = c.codePointAt(0)!;
  let start = cp;
  while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
  return (cp - start) % 10;
}

// @spec FCODE-001, FCODE-002, FCODE-003
export function readCode(typed: string, list: WordListName = 'en'): FamilyCode | CodeError {
  const tokens = typed.normalize('NFKD').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== 6) return { error: 'word-count' };
  const numbers: number[] = [];
  for (const tok of tokens) {
    if (/^\p{Nd}+$/u.test(tok)) {
      const n = [...tok].reduce((v, c) => v * 10 + digit(c), 0);
      if (n < 1 || n > WORDS.length) return { error: 'number-range', number: tok };
      numbers.push(n);
    } else {
      const i = LISTS[list].get(bare(tok));
      if (i === undefined) return { error: 'unknown-word', word: tok };
      numbers.push(i + 1);
    }
  }
  return { words: numbers.map((n) => WORDS[n - 1]!), numbers };
}
