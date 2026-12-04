// The district gateway: a packet heard in the room is decoded, counted and tallied, and a family's becomes a LIVE
// MeshMessage for the runs, with the words the page prints for it. The page owns the microphone, the modem and the DOM.
import type { MeshMessage } from '../core/contracts.ts';
import { NEED_CODES } from '../core/care/breath.ts';
import { createDecoder, payloadDigest, TYPES, type Decoded, type Payload, type Reject } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys } from '../core/packet/keys.ts';
import { CONFIRM, type TallyRow } from '../core/tally/tally.ts';
import { CODEBOOK, HEARD_YOU, ON_MY_WAY } from '../phone/codebook.ts';

const NAME = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k.replace('_', ' ')]));
const letter = (sector: number) => String.fromCharCode(65 + sector);
const UNVERIFIED = '(unverified: anyone can send this)';

/** Why a packet was rejected, in the groups the LIVE tile counts. */
export const REJECTED: Record<Reject['reject'], string> = {
  mac: 'failed check', version: 'damaged', type: 'damaged', length: 'damaged', 'unknown-tag': 'not this family', stale: 'too old', future: 'dated ahead',
};
const DAMAGED = 'damaged or not a STRATUM packet';
const WHY: Record<Reject['reject'], string> = {
  mac: 'failed its check (changed after it was sent, or not made with these words)',
  version: DAMAGED, type: DAMAGED, length: DAMAGED,
  'unknown-tag': "not this family (another family's packet, or damaged in the air)",
  stale: 'too old (check the phone clock)', future: 'dated in the future (check the phone clock)',
};

/** What a verified NEED asks for, in the phone's words; an unknown code still shows as a request. */
export function needText({ code, value }: { code: number; value: number }): string {
  if (code === NEED_CODES.BREATH_RED) return 'Medicine request: Breath Count RED (danger sign)';
  if (code === NEED_CODES.BREATH_AMBER) return `Medicine request: Breath Count AMBER (fast breathing${value ? `, ${value} a minute` : ''})`;
  const e = CODEBOOK.find((x) => x.type === 'NEED' && x.code === code);
  const people = e?.count && value ? ` (${value} ${value === 1 ? 'person' : 'people'})` : '';
  return `Needs help: ${e?.label ?? `code ${code}`}${people}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "sent 12:44", or "last heard 12:44 · STALE" once nothing newer has come for STALE_AFTER minutes. */
export const heardAt = (when: string, stale: boolean) => (stale ? `last heard ${when} · STALE` : `sent ${when}`);

/** One tally row in plain words: what, where, how many from whom (family-keyed senders first), confirmed or how far from
 *  it, one source, and when last heard; a stale row's counts are floors. A case report adds its people count.
 *  No Chapman estimate: it needs a clinic list for the same sector and the people on both lists, and this page has neither live. */
export function reportText(t: TallyRow, sent: string): { what: string; detail: string; cases?: string } {
  const e = CODEBOOK.find((x) => TYPES[x.type] === t.type && x.code === t.code);
  const what = e ? `${t.type === TYPES.REPORT ? '' : `Public alert ${UNVERIFIED}: `}${e.label}` : `${NAME[t.type]} code ${t.code}`;
  const from = `${t.stale ? 'at least ' : ''}${plural(t.senders, 'sender')}${t.family ? ` (${t.family} authenticated to a family)` : ''}`;
  const status = t.confirmed
    ? `confirmed (${CONFIRM} or more senders)${t.oneSource ? ', one source: with one sender fewer it is unconfirmed' : ''}`
    : `unconfirmed, ${t.senders} of ${CONFIRM} senders`;
  const detail = `${placeGiven(t) ? `level ${t.level}, sector ${letter(t.sector)}` : 'place not given'}: ${plural(t.packets, 'report')} from ${from}, ${status}, ${t.stale ? heardAt(sent, true) : `newest sent ${sent}`}`;
  if (!e?.count || t.type !== TYPES.REPORT) return { what, detail };
  return { what, detail, cases: `Cases heard by sound: ${t.people ? plural(t.people, 'person', 'people') : 'no count given'} from ${plural(t.senders, 'sender')}. An outbreak estimate (Chapman) needs a clinic list for this sector and who is on both lists; none is live here, so this is the count only.` };
}

/** A place off District 7's map (levels 1 to 6, sectors A to D): a damaged or made-up packet, never shown as a place.
 *  Place 0 (level 0, sector 0: no place given, PKT-012) is off the map too: it never moves a member on the board. */
export const offMap = (p: Payload) => p.level < 1 || p.level > 6 || p.sector > 3;
/** Whether the sender gave a place: false for place 0 only (level 0, sector 0, PKT-012). */
export const placeGiven = (p: { level: number; sector: number }) => p.level !== 0 || p.sector !== 0;

/** The message to inject (family packets heard for the first time only) and a log line that never shows the bytes. */
export function toMessage(r: Decoded | Reject, bytes: Uint8Array): { message?: MeshMessage; note: string } {
  if ('reject' in r) return { note: `Rejected: ${WHY[r.reject]}` };
  if (r.type === TYPES.LEDGER_HEAD) return { note: `Public ledger digest ${payloadDigest(r.payload)} ${UNVERIFIED}: not a family message` }; // no sender: all six bytes are digest
  const what = `${NAME[r.type]} from member ${r.payload.member}`;
  if (r.public) return { note: `Public ${what} ${UNVERIFIED}: not a family message, not added to the board` };
  // A tapped reply is not an "I am OK": it carries no place (level 0 when none is chosen) and must not move the member.
  if (r.type === TYPES.OK && (r.payload.code === HEARD_YOU || r.payload.code === ON_MY_WAY)) {
    return { note: `Reply "${CODEBOOK.find((e) => e.code === r.payload.code)!.label}" from member ${r.payload.member}: not added to the board` };
  }
  if (offMap(r.payload)) return { note: `Rejected: ${what} is off the District 7 map (levels 1 to 6, sectors A to D)` };
  if (r.duplicate) return { note: `Repeat of ${what}, heard ${r.timesHeard} times: already on the board` };
  return {
    message: { at: 0, bytes, heard: { type: r.type, keySet: r.keySet, minute: r.minute, payload: r.payload, label: 'LIVE' } },
    note: `Authenticated ${what}`,
  };
}

export interface Need { member: number; code: number; value: number; minute: number; level: number; sector: number }
export type Urgency = 'RED' | 'AMBER' | null;
const URGENT = { RED: 0, AMBER: 1 } as const;

/** Requests, most urgent first: Breath Count RED, then AMBER, then every other NEED; oldest first within each, then by
 *  member; each with how many minutes it has waited. Pure, so the staff board ranks the same way. */
export function rankNeeds<T extends Need>(needs: readonly T[], nowMinute: number): (T & { urgency: Urgency; waiting: number })[] {
  const urgency = (code: number): Urgency => (code === NEED_CODES.BREATH_RED ? 'RED' : code === NEED_CODES.BREATH_AMBER ? 'AMBER' : null);
  const rank = (u: Urgency) => (u ? URGENT[u] : 2);
  return needs
    .map((n) => ({ ...n, urgency: urgency(n.code), waiting: Math.max(0, nowMinute - n.minute) }))
    .sort((a, b) => rank(a.urgency) - rank(b.urgency) || a.minute - b.minute || a.member - b.member);
}

/** What changed for one member since the gateway last heard them: the message, the place, both, or nothing. */
export function changeLine(prev: { type: number; payload: Payload } | undefined, cur: { type: number; payload: Payload }): string {
  if (!prev) return 'first heard';
  const said = (x: { type: number; payload: Payload }) => {
    const s = x.type === TYPES.OK ? 'OK' : x.type === TYPES.NEED ? needText(x.payload) : NAME[x.type]!;
    return s === 'OK' ? s : s[0]!.toLowerCase() + s.slice(1);
  };
  const place = (x: { payload: Payload }) => `level ${x.payload.level}, sector ${letter(x.payload.sector)}`;
  const parts = [
    ...(said(prev) !== said(cur) ? [`was ${said(prev)}, now ${said(cur)}`] : []),
    ...(place(prev) !== place(cur) ? [`moved from ${place(prev)} to ${place(cur)}`] : []),
  ];
  return parts.join('; ') || 'no change';
}

/** One heard packet, as the page shows it: the log line; whether it was decoded and counted on the LIVE tile; whether it
 *  joined the tallied reports; and the message for the runs, for a family packet heard for the first time. */
export interface Hearing { note: string; counted: boolean; reported: boolean; message?: MeshMessage }

/** The gateway's listening loop, kept apart from the page: the family's keys from its six words, then every heard packet
 *  through the real codec into the LIVE tile's counts (and why each rejected packet was), the reports tallied by
 *  src/core/tally (on District 7's map, or with no place given), each member's latest request, and what changed for
 *  each member since last heard. */
export function createGateway() {
  let decode: ReturnType<typeof createDecoder> | null = null;
  const counts = { heard: 0, unverified: 0, rejected: 0, repeats: 0 }, why = new Map<string, number>();
  const reports: Decoded[] = [];
  const needs = new Map<number, Need>(); // latest request per member
  const last = new Map<number, { type: number; payload: Payload }>(), changes = new Map<number, string>(); // per member: latest family message, what it changed
  return {
    counts, why, reports, needs, changes,
    /** Listens for the family the six words name, its key set id the household id (so an OK lands on its board): the
     *  error to show, or '' once set. */
    async useWords(words: string, id: string) {
      const k = await deriveKeys(words, id);
      decode = 'error' in k ? null : createDecoder([k], await publicKeys());
      return 'error' in k ? (k.error === 'word-count' ? 'Type exactly six words.' : `"${k.word}" is not one of the family words.`) : '';
    },
    /** The one path every heard packet takes, from the microphone or the page's test seam. */
    async hear(bytes: Uint8Array, now: number): Promise<Hearing> {
      if (!decode) return { note: 'Rejected: set six family words first', counted: false, reported: false };
      const d = await decode(bytes, now), r = toMessage(d, bytes);
      if ('reject' in d) why.set(REJECTED[d.reject], (why.get(REJECTED[d.reject]) ?? 0) + 1);
      counts['reject' in d ? 'rejected' : d.duplicate ? 'repeats' : d.public ? 'unverified' : 'heard']++;
      // A row for a place on the map or no place given; none for a damaged or made-up place.
      const reported = !('reject' in d) && !d.duplicate && (d.type === TYPES.LEDGER_HEAD || !offMap(d.payload) || !placeGiven(d.payload));
      if (reported) {
        reports.push(d);
        if (reports.length > 2000) reports.shift(); // shortcut: a long session forgets its oldest packets, raise if a drill hears more
      }
      const h = r.message?.heard;
      if (h) {
        const m = h.payload.member;
        changes.set(m, changeLine(last.get(m), h));
        last.set(m, h);
        if (h.type === TYPES.NEED) needs.set(m, { ...h.payload, minute: h.minute });
      }
      return { note: r.note, counted: true, reported, ...(r.message && { message: r.message }) };
    },
  };
}
