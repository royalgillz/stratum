// The gateway: a packet heard in the room is decoded, counted and tallied; a family's becomes a LIVE MeshMessage for
// District 7's runs, and the staff board keeps a site's NEEDs. Every word it writes comes from the text table the
// caller passes (District 7's English in gateway-en.ts, the board's catalogue in src/board/), so this file carries no
// page's text. The page owns the microphone, the modem and the DOM.
import type { MeshMessage } from '../core/contracts.ts';
import { NEED_CODES } from '../core/care/breath.ts';
import { createDecoder, payloadDigest, TYPES, type Decoded, type Payload, type Reject } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { CONFIRM, type SiteTotal, type TallyRow } from '../core/tally/tally.ts';
import { CODEBOOK, HEARD_YOU, ON_MY_WAY, type Entry } from '../phone/codebook.ts';

/** A page's words for the gateway: the text for `key`, each {name} filled from `vars` (t()'s shape). District 7's
 *  table (gateway-en.ts) lists every key. A table may answer `label` itself (a codebook entry's words, given {code}); a
 *  table that returns the key unchanged gets the codebook's own label. */
export type GatewayText = (key: string, vars?: Record<string, string | number>) => string;

/** Every reason the codec rejects a packet; `rejected.<reason>` names its group on the LIVE tile, `why.<reason>` the log line. */
export const REASONS: readonly Reject['reject'][] = ['mac', 'version', 'type', 'length', 'unknown-tag', 'stale', 'future'];

const letter = (sector: number) => String.fromCharCode(65 + sector);
const typeName = (type: number, tx: GatewayText) => tx(`type.${type}`);
const entry = (type: number, code: number) => CODEBOOK.find((x) => TYPES[x.type] === type && x.code === code);
const label = (e: Entry, tx: GatewayText) => { const l = tx('label', { code: e.code }); return l === 'label' ? e.label : l; };
/** `<key>One` for 1, else `<key>Many`, with the number as {n}. */
const plural = (n: number, key: string, tx: GatewayText) => tx(`${key}${n === 1 ? 'One' : 'Many'}`, { n });

/** A place in the table's words: `place` with {level}, {sector} (a letter) and {n} (place 1 to 24), or `noPlace` for place 0. */
export const placeText = (p: { level: number; sector: number }, tx: GatewayText) =>
  placeGiven(p) ? tx('place', { level: p.level, sector: letter(p.sector), n: (p.level - 1) * 4 + p.sector + 1 }) : tx('noPlace');

/** What a verified NEED asks for, in the phone's words; an unknown code still shows as a request. */
export function needText({ code, value }: { code: number; value: number }, tx: GatewayText): string {
  if (code === NEED_CODES.BREATH_RED) return tx('needRed');
  if (code === NEED_CODES.BREATH_AMBER) return value ? tx('needAmberRate', { n: value }) : tx('needAmber');
  const e = entry(TYPES.NEED, code), what = e ? label(e, tx) : tx('code', { code });
  return e?.count && value ? tx(value === 1 ? 'needOne' : 'needMany', { what, n: value }) : tx('need', { what });
}

/** "sent 12:44", or "last heard 12:44 · STALE" once nothing newer has come for STALE_AFTER minutes. */
export const heardAt = (when: string, stale: boolean, tx: GatewayText) => tx(stale ? 'lastHeard' : 'sent', { when });

/** A claim in words: a report's codebook words; a public alert's, marked unverified; an unknown code by its type. */
export function claimText(t: { type: number; code: number }, tx: GatewayText) {
  const e = entry(t.type, t.code);
  if (!e) return tx('typeCode', { type: typeName(t.type, tx), code: t.code });
  return t.type === TYPES.REPORT ? label(e, tx) : tx('alert', { unverified: tx('unverified'), what: label(e, tx) });
}

/** One tally row in plain words: what, where, how many from whom (family-keyed senders first), confirmed or how far from
 *  it, one source, and when last heard; a stale row's counts are floors. A case report adds its people count.
 *  No Chapman estimate: it needs a clinic list for the same sector and the people on both lists, and this page has neither live. */
export function reportText(t: TallyRow, sent: string, tx: GatewayText): { what: string; detail: string; cases?: string } {
  const what = claimText(t, tx), e = entry(t.type, t.code);
  const senders = plural(t.senders, t.stale ? 'atLeast' : 'sender', tx);
  const from = t.family ? tx('fromFamily', { from: senders, n: t.family }) : senders;
  const status = t.confirmed ? tx(t.oneSource ? 'confirmedOne' : 'confirmed', { n: CONFIRM }) : tx('unconfirmed', { n: t.senders, of: CONFIRM });
  const when = t.stale ? heardAt(sent, true, tx) : tx('newest', { when: sent });
  const detail = tx('detail', { place: placeText(t, tx), reports: plural(t.packets, 'report', tx), from, status, when });
  if (!e?.count || t.type !== TYPES.REPORT) return { what, detail };
  const people = t.people ? plural(t.people, 'person', tx) : tx('noCount');
  return { what, detail, cases: tx('cases', { people, senders: plural(t.senders, 'sender', tx) }) };
}

/** One claim's site total (TALLY-008) in the table's words: `total` with {what}, {reports} and {unplaced}. */
export const totalText = (s: SiteTotal, tx: GatewayText) =>
  tx('total', { what: claimText(s, tx), reports: plural(s.packets, 'report', tx), unplaced: s.unplaced });

/** A place off District 7's map (levels 1 to 6, sectors A to D): a damaged or made-up packet, never shown as a place.
 *  Place 0 (level 0, sector 0: no place given, PKT-012) is off the map too: it never moves a member on the board. */
export const offMap = (p: Payload) => p.level < 1 || p.level > 6 || p.sector > 3;
/** Whether the sender gave a place: false for place 0 only (level 0, sector 0, PKT-012). */
export const placeGiven = (p: { level: number; sector: number }) => p.level !== 0 || p.sector !== 0;

/** The message to inject (family packets heard for the first time only) and a log line that never shows the bytes. */
export function toMessage(r: Decoded | Reject, bytes: Uint8Array, tx: GatewayText): { message?: MeshMessage; note: string } {
  if ('reject' in r) return { note: tx('rejectedNote', { why: tx(`why.${r.reject}`) }) };
  const unverified = tx('unverified');
  if (r.type === TYPES.LEDGER_HEAD) return { note: tx('digest', { digest: payloadDigest(r.payload), unverified }) }; // no sender: all six bytes are digest
  const what = tx('what', { type: typeName(r.type, tx), member: r.payload.member });
  if (r.public) return { note: tx('public', { what, unverified }) };
  // A tapped reply is not an "I am OK": it carries no place (level 0 when none is chosen) and must not move the member.
  if (r.type === TYPES.OK && (r.payload.code === HEARD_YOU || r.payload.code === ON_MY_WAY)) {
    return { note: tx('reply', { label: label(CODEBOOK.find((e) => e.code === r.payload.code)!, tx), member: r.payload.member }) };
  }
  if (!placeGiven(r.payload)) return { note: tx('unplaced', { what }) };
  if (offMap(r.payload)) return { note: tx('offMap', { what }) };
  if (r.duplicate) return { note: tx('repeat', { what, n: r.timesHeard }) };
  return {
    message: { at: 0, bytes, heard: { type: r.type, keySet: r.keySet, minute: r.minute, payload: r.payload, label: 'LIVE' } },
    note: tx('authenticated', { what }),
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
export function changeLine(prev: { type: number; payload: Payload } | undefined, cur: { type: number; payload: Payload }, tx: GatewayText): string {
  if (!prev) return tx('firstHeard');
  const ok = typeName(TYPES.OK, tx);
  const said = (x: { type: number; payload: Payload }) => {
    const s = x.type === TYPES.OK ? ok : x.type === TYPES.NEED ? needText(x.payload, tx) : typeName(x.type, tx);
    return s === ok ? s : s[0]!.toLowerCase() + s.slice(1);
  };
  const place = (x: { payload: Payload }) => placeText(x.payload, tx);
  const parts = [
    ...(said(prev) !== said(cur) ? [tx('was', { before: said(prev), after: said(cur) })] : []),
    ...(place(prev) !== place(cur) ? [tx('moved', { before: place(prev), after: place(cur) })] : []),
  ];
  return parts.join('; ') || tx('noChange');
}

/** One heard packet, as the page shows it: the log line; whether it was decoded and counted on the LIVE tile; whether it
 *  joined the tallied reports; the message for the runs, for a family packet heard for the first time; and the packet
 *  itself once decoded (the staff board keeps its site NEEDs from it). */
export interface Hearing { note: string; counted: boolean; reported: boolean; message?: MeshMessage; packet?: Decoded }

/** The gateway's listening loop, kept apart from the page: the key sets it listens for (a family's from its six words,
 *  or the site's), then every heard packet through the real codec into the LIVE tile's counts (and why each rejected
 *  packet was), the reports tallied by src/core/tally (on District 7's map, or with no place given), each member's
 *  latest request, and what changed for each member since last heard. */
export function createGateway(tx: GatewayText) {
  let decode: ReturnType<typeof createDecoder> | null = null;
  const counts = { heard: 0, unverified: 0, rejected: 0, repeats: 0 }, why = new Map<string, number>();
  const reports: Decoded[] = [];
  const needs = new Map<number, Need>(); // latest request per member
  const last = new Map<number, { type: number; payload: Payload }>(), changes = new Map<number, string>(); // per member: latest family message, what it changed
  const useKeys = async (sets: KeySet[]) => { decode = createDecoder(sets, await publicKeys()); };
  return {
    counts, why, reports, needs, changes,
    /** Listens for these key sets and the public set; with none, for public packets only (the staff board with no site). */
    useKeys,
    /** Listens for the family the six words name, its key set id the household id (so an OK lands on its board): the
     *  error to show, or '' once set. */
    async useWords(words: string, id: string) {
      const k = await deriveKeys(words, id);
      if ('error' in k) {
        decode = null;
        return k.error === 'word-count' ? tx('wordCount') : tx('unknownWord', { word: k.word });
      }
      await useKeys([k]);
      return '';
    },
    /** The one path every heard packet takes, from the microphone or the page's test seam. */
    async hear(bytes: Uint8Array, now: number): Promise<Hearing> {
      if (!decode) return { note: tx('noKeys'), counted: false, reported: false };
      const d = await decode(bytes, now), r = toMessage(d, bytes, tx);
      if ('reject' in d) {
        const group = tx(`rejected.${d.reject}`);
        why.set(group, (why.get(group) ?? 0) + 1);
      }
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
        changes.set(m, changeLine(last.get(m), h, tx));
        last.set(m, h);
        if (h.type === TYPES.NEED) needs.set(m, { ...h.payload, minute: h.minute });
      }
      return { note: r.note, counted: true, reported, ...(r.message && { message: r.message }), ...(!('reject' in d) && { packet: d }) };
    },
  };
}
