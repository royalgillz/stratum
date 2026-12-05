// The staff board's rows, apart from the page so they can be tested: its text table for the gateway, which site NEEDs
// it keeps, the ranked requests, the tallied reports and the site totals in the board's words, and the CSV of them.
// Outside src/core.
import { TYPES, type Decoded } from '../core/packet/codec.ts';
import { siteTotals, tally } from '../core/tally/tally.ts';
import { claimText, needText, offMap, placeGiven, placeText, rankNeeds, reportText, totalText, type GatewayText, type Need, type Urgency } from '../district/gateway.ts';
import { codeLabel, t, time } from '../phone/i18n.ts';

/** The board's words for the gateway (the `board` catalogue's gw.* keys), with the codebook's words in the UI language
 *  and each place by the name staff typed for it (by place number, 1 to 24), else "Place n". */
export const boardText = (names: readonly (string | undefined)[]): GatewayText => (key, vars = {}) =>
  key === 'label' ? codeLabel({ code: Number(vars.code) })
    : key === 'place' ? names[Number(vars.n)]?.trim() || t('board.gw.place', vars)
      : t(`board.gw.${key}`, vars);

/** Keeps a NEED sent to staff (the site key set), heard for the first time, at a real place or with no place given:
 *  each sender's request at each place once, so a resend keeps its first minute and its wait. True when it is new. */
export function keepRequest(requests: Map<string, Need>, d: Decoded | undefined): boolean {
  if (d?.keySet !== 'site' || d.type !== TYPES.NEED || d.duplicate || (placeGiven(d.payload) && offMap(d.payload))) return false;
  const { member, code, level, sector, value } = d.payload, key = `${member}:${code}:${level}:${sector}`;
  if (requests.has(key)) return false;
  requests.set(key, { member, code, value, level, sector, minute: d.minute });
  return true;
}

export interface Row {
  kind: 'request' | 'report' | 'total';
  what: string; place: string; detail: string;
  minute?: number; urgency?: Urgency; stale?: boolean; cases?: string;
}

/** Every row the board lists: requests most urgent first, then the longest waiting; report rows (TALLY, with STALE and
 *  one-source flags); then one total per claim with place 0 counted (TALLY-008). */
export function boardRows(requests: Iterable<Need>, heard: readonly Decoded[], nowMinute: number, tx: GatewayText): Row[] {
  const hm = (minute: number) => time(minute * 60000);
  return [
    ...rankNeeds([...requests], nowMinute).map((x): Row => ({
      kind: 'request', urgency: x.urgency, what: needText(x, tx), place: placeText(x, tx), minute: x.minute,
      detail: t('board.needRow', { n: x.waiting, when: hm(x.minute), place: placeText(x, tx), member: x.member }),
    })),
    ...tally(heard, nowMinute).map((r): Row => {
      const x = reportText(r, hm(r.newest), tx);
      return { kind: 'report', what: x.what, place: placeText(r, tx), detail: x.detail, minute: r.newest, stale: r.stale, ...(x.cases && { cases: x.cases }) };
    }),
    ...siteTotals(heard).map((s): Row => ({ kind: 'total', what: claimText(s, tx), place: '', detail: totalText(s, tx) })),
  ];
}

/** The rows as CSV, every one labelled LIVE (heard by this laptop). The column names are data, in English as the phone's
 *  other CSVs are; a cell a spreadsheet would run as a formula starts with an apostrophe. */
export function csv(rows: readonly Row[]): string {
  const cell = (s: string | number) => `"${String(s).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const kind = { request: t('board.csvRequest'), report: t('board.csvReport'), total: t('board.csvTotal') };
  const lines = [['kind', 'what', 'place', 'detail', 'sent', 'label'], ...rows.map((r) => [
    kind[r.kind], r.what, r.place, r.cases ? `${r.detail} ${r.cases}` : r.detail, r.minute === undefined ? '' : new Date(r.minute * 60000).toISOString(), 'LIVE',
  ])];
  return `${lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`;
}
