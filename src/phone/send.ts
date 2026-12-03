// The send path: every message this phone sends of its own goes through send(), and every packet it plays, its own or
// one it passes on, waits in one queue, so how a send is queued, played, reported and checked lives in one place.
// Screens keep their own words; the status line's words are in the report catalogue. Outside src/core.
import { encode, TYPES } from '../core/packet/codec.ts';
import { publicKeys } from '../core/packet/keys.ts';
import { app, type Heard, type SelfHeard } from './app.ts';
import { refOf, replyMessage, replyTally, type KeyChoice, type message } from './codebook.ts';
import { t, time } from './i18n.ts';

/** What goes on air: the key set and the packet fields (codebook.ts `message`). */
export type Outgoing = ReturnType<typeof message>;

// Every value below is listed in docs/params.md (assumption: true).
/** Hops an own packet may still travel. */
export const HOPS = 3;
/** Packets waiting to play; past it the least urgent, newest one is dropped. */
export const QUEUE_CAP = 8;
/** "Sending" is said this long before the tones start, so a screen reader does not talk over them (U21). */
export const SPEAK_LEAD_MS = 1000;

/** Queue class of a v3 packet from its type (byte 0, low four bits, sent in the clear), most urgent first: alerts and
 *  NEED, then OK, then reports, codebook and ledger digests. */
export function rank(bytes: Uint8Array) {
  const type = bytes[0] & 15;
  return type === TYPES.NEED || (type >= TYPES.GRID_ALERT && type <= TYPES.ROUTE) ? 0 : type === TYPES.OK ? 1 : 2;
}

/** A packet waiting to play; `id`: the relay's id for a packet this phone passes on, none for its own. */
export interface Queued { bytes: Uint8Array; id?: string }

/** The phone's send queue: class order, first in first out within a class, at most `cap` waiting.
 *  shortcut: a stand-in for the core queue (3D.5, QUEUE-001 to 005) with no maximum wait per class and no Rng; point
 *  push, take and remove at src/core/queue once it is merged. */
export function createSendQueue<T extends Queued>(cap = QUEUE_CAP) {
  const items: T[] = [];
  return {
    items: items as readonly T[],
    /** Puts `x` behind every packet as urgent or more; returns the packet dropped past the cap (it may be `x`). */
    push(x: T): T | undefined {
      const r = rank(x.bytes), i = items.findIndex((y) => rank(y.bytes) > r);
      items.splice(i < 0 ? items.length : i, 0, x);
      return items.length > cap ? items.pop() : undefined;
    },
    take: () => items.shift(),
    /** Takes out the relay `id` (heard again from another phone, so no longer worth passing on). */
    remove(id: string) {
      const i = items.findIndex((y) => y.id === id);
      return i < 0 ? undefined : items.splice(i, 1)[0];
    },
  };
}

export interface SendOptions {
  /** The sound started inside the user's tap (iOS Safari allows it only there). */
  unlock?: Promise<unknown>;
  /** Called just before this packet's turn on air, "Sending" said, then the tones wait SPEAK_LEAD_MS. */
  playing?: () => void;
  /** Called while it waits, with how many packets play before it. */
  waiting?: (ahead: number) => void;
}

/** Encodes `m` for this minute with a fresh nonce and HOPS hops, queues it, and resolves with the bytes once the sound
 *  has finished (then emits `sent`). A public packet carries today's public member number, not the family one.
 *  Rejects when the family key is gone, sound cannot play, or more urgent packets push it out of the queue. */
export async function send(m: Outgoing, { unlock, playing, waiting }: SendOptions = {}) {
  const keys = m.keys === 'public' ? await publicKeys() : app.family;
  if (!keys) throw new Error(t('report.noFamily'));
  const member = m.keys === 'public' ? await app.publicMember() : m.payload.member;
  const bytes = await encode(keys, { type: m.type, minute: Math.floor(Date.now() / 60000), nonce: app.nonce(), hops: HOPS, payload: { ...m.payload, member } });
  await (unlock ?? app.audio()); // rejects after 5 s if sound is blocked
  await app.send(bytes, { waiting, starting: () => { playing?.(); return new Promise((ok) => setTimeout(ok, SPEAK_LEAD_MS)); } });
  app.emit('sent', { bytes, at: Date.now() });
  return bytes;
}

/** A reply to a heard family message (`code`: HEARD_YOU or ON_MY_WAY), only ever from a tap: no automatic receipts.
 *  It carries the replier's place when one is chosen on Report, else level 0 (not given). */
export function reply(to: Heard, code: number, opts?: SendOptions) {
  const { level, sector } = app.place, placed = level !== '' && sector !== '';
  return send(replyMessage(code, refOf(to.decoded.payload.member, to.bytes), app.member, placed ? Number(level) : 0, placed ? Number(sector) : 0), opts);
}

/** What the status line knows about the last own send. */
export interface SendStatus {
  label: string; type: number; keys: KeyChoice; at: number;
  self?: SelfHeard['result'];
  echo?: { hops: number; at: number };
  replies: { member: number; code: number }[];
}

const SELF = { heard: 'report.selfHeard', 'not-heard': 'report.selfNotHeard', 'not-checked': 'report.selfNotChecked' } as const;

/** The status line after a send: only what happened. The sound was played, who could get it, then whether this phone
 *  heard itself, a relay and family replies as they come. Never "sent to your family": nothing confirms delivery. */
export function statusText(s: SendStatus) {
  const vars = { what: s.label, time: time(s.at) };
  const out = [t(s.type === TYPES.OK ? 'report.playedOk' : s.keys === 'family' ? 'report.playedFamily' : 'report.playedPublic', vars)];
  if (s.self) out.push(t(SELF[s.self]));
  if (s.echo) out.push(t(s.echo.hops === 1 ? 'report.echo1' : 'report.echoN', { n: s.echo.hops, time: time(s.echo.at) }));
  const r = replyTally(s.replies);
  if (r.heard) out.push(t(`report.heard${r.heard === 1 ? '1' : 'N'}${s.type === TYPES.NEED ? 'Need' : ''}`, { n: r.heard, m: r.onWay }));
  return out.join(' ');
}
