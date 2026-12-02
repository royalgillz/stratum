// Names for District 7 (fictional, the Hollow), shared by the map, the legend, the ledger and judge mode.
// The map axis keeps "L1" to "L6"; these names go in titles, summaries and captions.

/** Level names, top to bottom: LEVEL_NAMES[level - 1]. */
export const LEVEL_NAMES = ['Gatehouse', 'Lamplight', 'Market Gallery', 'Long Gallery', 'Cistern Row', 'The Sump'] as const;

/** One-line notes for a few sectors (index = (level - 1) * 4 + sector), each backed by an event of the seven-day week
 *  (names.test.ts checks them against the script). They do not hold for the stress week. */
export const SECTOR_NOTES: Readonly<Record<number, string>> = {
  17: "Ana Reyes's family lives here (the demo household)",
  20: 'The outbreak starts here on day 1, as in every level 6 sector',
  22: 'Floods on day 5, during the late shortfall',
};
