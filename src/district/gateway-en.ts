// District 7's gateway words (English, fictional world), for the text table every gateway function takes
// (src/district/gateway.ts). The staff board has its own neutral table (src/board/), so the field build carries none
// of this. The bound helpers keep District 7's calls as they were.
import { TYPES, type Decoded, type Reject } from '../core/packet/codec.ts';
import type { SiteTotal, TallyRow } from '../core/tally/tally.ts';
import * as g from './gateway.ts';

const DAMAGED = 'damaged or not a STRATUM packet';
/** District 7's English, by text-table key; {name} marks a value. */
export const D7_STRINGS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [`type.${v}`, k.replace('_', ' ')])),
  unverified: '(unverified: anyone can send this)',
  'rejected.mac': 'failed check', 'rejected.version': 'damaged', 'rejected.type': 'damaged', 'rejected.length': 'damaged',
  'rejected.unknown-tag': 'not this family', 'rejected.stale': 'too old', 'rejected.future': 'dated ahead',
  'why.mac': 'failed its check (changed after it was sent, or not made with these words)',
  'why.version': DAMAGED, 'why.type': DAMAGED, 'why.length': DAMAGED,
  'why.unknown-tag': "not this family (another family's packet, or damaged in the air)",
  'why.stale': 'too old (check the phone clock)', 'why.future': 'dated in the future (check the phone clock)',
  needRed: 'Medicine request: Breath Count RED (danger sign)',
  needAmber: 'Medicine request: Breath Count AMBER (fast breathing)',
  needAmberRate: 'Medicine request: Breath Count AMBER (fast breathing, {n} a minute)',
  need: 'Needs help: {what}', needOne: 'Needs help: {what} (1 person)', needMany: 'Needs help: {what} ({n} people)',
  code: 'code {code}', typeCode: '{type} code {code}',
  sent: 'sent {when}', lastHeard: 'last heard {when} · STALE', newest: 'newest sent {when}',
  alert: 'Public alert {unverified}: {what}',
  place: 'level {level}, sector {sector}', noPlace: 'place not given',
  reportOne: '1 report', reportMany: '{n} reports',
  senderOne: '1 sender', senderMany: '{n} senders', atLeastOne: 'at least 1 sender', atLeastMany: 'at least {n} senders',
  fromFamily: '{from} ({n} authenticated to a family)',
  confirmed: 'confirmed ({n} or more senders)',
  confirmedOne: 'confirmed ({n} or more senders), one source: with one sender fewer it is unconfirmed',
  unconfirmed: 'unconfirmed, {n} of {of} senders',
  detail: '{place}: {reports} from {from}, {status}, {when}',
  personOne: '1 person', personMany: '{n} people', noCount: 'no count given',
  cases: 'Cases heard by sound: {people} from {senders}. An outbreak estimate (Chapman) needs a clinic list for this sector and who is on both lists; none is live here, so this is the count only.',
  rejectedNote: 'Rejected: {why}',
  digest: 'Public ledger digest {digest} {unverified}: not a family message',
  what: '{type} from member {member}',
  public: 'Public {what} {unverified}: not a family message, not added to the board',
  reply: 'Reply "{label}" from member {member}: not added to the board',
  offMap: 'Rejected: {what} is off the District 7 map (levels 1 to 6, sectors A to D)',
  unplaced: 'Rejected: {what} is off the District 7 map (levels 1 to 6, sectors A to D)',
  repeat: 'Repeat of {what}, heard {n} times: already on the board',
  authenticated: 'Authenticated {what}',
  firstHeard: 'first heard', noChange: 'no change', was: 'was {before}, now {after}', moved: 'moved from {before} to {after}',
  noKeys: 'Rejected: set the family words first',
  wordCount: 'Type all the family words.', unknownWord: '"{word}" is not one of the family words.',
  total: '{what}: {reports} at every place, {unplaced} with no place given',
};

/** District 7's text table: its English, each {name} filled from the values. */
export const D7: g.GatewayText = (key, vars = {}) =>
  (D7_STRINGS[key] ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

export const REJECTED = Object.fromEntries(g.REASONS.map((r) => [r, D7(`rejected.${r}`)])) as Record<Reject['reject'], string>;
export const needText = (n: { code: number; value: number }) => g.needText(n, D7);
export const heardAt = (when: string, stale: boolean) => g.heardAt(when, stale, D7);
export const reportText = (t: TallyRow, sent: string) => g.reportText(t, sent, D7);
export const totalText = (s: SiteTotal) => g.totalText(s, D7);
export const toMessage = (r: Decoded | Reject, bytes: Uint8Array) => g.toMessage(r, bytes, D7);
export const changeLine = (prev: Parameters<typeof g.changeLine>[0], cur: Parameters<typeof g.changeLine>[1]) => g.changeLine(prev, cur, D7);
export const createGateway = () => g.createGateway(D7);
export { offMap, placeGiven, rankNeeds } from './gateway.ts';
