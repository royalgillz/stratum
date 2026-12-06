// How many words Create gives a new family. Kept apart from the screens and free of the DOM, so the unit tests and the
// e2e specs read the same number. Outside src/core.

/** Words in a new family's code: six (66 bits, from 9 random bytes) until packet v4's keys take eight (88 bits, from 11;
 *  D-36). Every check that counts a new family's words reads this. */
export const NEW_FAMILY_WORDS = 6;
