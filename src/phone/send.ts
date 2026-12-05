// The send path: every message this phone sends of its own goes through send(), and every packet it plays, its own or
// one it passes on, waits in one queue, so how a send is queued, played, reported and checked lives in one place.
// Screens keep their own words; the status line's words are in the report catalogue. Outside src/core.
import { encode, TYPES } from '../core/packet/codec.ts';
import { publicKeys } from '../core/packet/keys.ts';
import { classOf, createQueue, MAX_WAIT_MS, type QueueItem } from '../core/queue/queue.ts';
import { hasIosAudio } from '../shared/platform.ts';
import { app, type Heard, type SelfHeard } from './app.ts';
import { refOf, replyMessage, replyTally, type KeyChoice, type message } from './codebook.ts';
import { codeLabel, t, time } from './i18n.ts';

/** What goes on air: the key set and the packet fields (codebook.ts `message`). */
export type Outgoing = ReturnType<typeof message>;

// Every value below is listed in docs/params.md (assumption: true).
/** Hops an own packet may still travel. */
export const HOPS = 3;
/** "Sending" is said this long before the tones start, so a screen reader does not talk over them (U21). */
export const SPEAK_LEAD_MS = 1000;

/** How this phone plays a packet or a cue (app.ts `aired`). `open`: with the microphone open, as on Android and
 *  desktop (Safari on a Mac too). `closed-playback`, the default on an iPhone or iPad (hasIosAudio): the microphone
 *  closes and the sound plays as `playback`, meant to play from the loudspeaker at full level and through Silent mode
 *  (iOS 17 and later; not yet tested on an iPhone). `closed-auto`: closed, the session type left alone. `?sendmode=`
 *  picks one, for the iPhone run sheet's comparison (FT-25) only. */
export type SendMode = 'open' | 'closed-auto' | 'closed-playback';
export function sendMode(search = globalThis.location?.search ?? ''): SendMode {
  const m = new URLSearchParams(search).get('sendmode');
  return m === 'open' || m === 'closed-auto' || m === 'closed-playback' ? m : hasIosAudio() ? 'closed-playback' : 'open';
}

/** A packet waiting to play; `id`: the relay's id for a packet this phone passes on, none for its own. */
export interface Queued { bytes: Uint8Array; id?: string }
type Item<T> = QueueItem & { x: T };

/** The phone's send queue, the core queue (src/core/queue, QUEUE-001 to 005) that District 7 also sends through: alerts
 *  and NEED, then OK, then reports, codebook and ledger digests, by the type in byte 0 (sent in the clear); first in,
 *  first out within a class; a packet waiting past its class's maximum wait plays with the first; at most CAP wait.
 *  Times are `performance.now()`, which never goes back. */
export function createSendQueue<T extends Queued>() {
  const q = createQueue<Item<T>>(), waiting = new Map<string, Item<T>>();
  let n = 0;
  const rankAt = (i: Item<T>, now: number) => (now - i.atMs > MAX_WAIT_MS[classOf(i.type)] ? 0 : classOf(i.type));
  return {
    /** The waiting packets in the order they would play at `now` (QUEUE-002's order). */
    items: (now = performance.now()) => [...waiting.values()].sort((a, b) => rankAt(a, now) - rankAt(b, now) || a.atMs - b.atMs).map((i) => i.x),
    /** Queues `x`; returns the packet dropped past CAP (it may be `x`). */
    push(x: T, now = performance.now()): T | undefined {
      const item = { id: x.id ?? `own ${n++}`, type: x.bytes[0] & 15, atMs: now, bytes: x.bytes, x };
      waiting.set(item.id, item);
      const out = q.push(item);
      if (out) waiting.delete(out.id);
      return out?.x;
    },
    /** The next packet to play for which `live` holds; each one passed over on the way is taken out of the queue. */
    take(live: (x: T) => boolean = () => true, now = performance.now()) {
      return q.next(now, (i) => (waiting.delete(i.id), live(i.x)))?.x;
    },
    /** Takes out the relay `id` (heard again from another phone, so no longer worth passing on). */
    remove(id: string) {
      const i = waiting.get(id);
      if (i) { q.drop(id); waiting.delete(id); }
      return i?.x;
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
  const keys = m.keys === 'public' ? await publicKeys() : m.keys === 'family' ? app.family : app.site;
  if (!keys) throw new Error(t(m.keys === 'site' ? 'report.noSite' : 'report.noFamily'));
  // Only the family sees the family's member number; anyone at the site reads a site packet, so it carries today's
  // public number, as a public one does: a resident's messages cannot be linked across days.
  const member = m.keys === 'family' ? m.payload.member : await app.publicMember();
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

/** What the status line knows about the last own send; `code`: its codebook entry, said in the UI language when shown.
 *  `both`: sent twice, to the family and to shelter staff (`keys` is the family's, whose replies it counts). */
export interface SendStatus {
  code: number; type: number; keys: KeyChoice; at: number; both?: boolean;
  self?: SelfHeard['result'];
  echo?: { hops: number; at: number };
  replies: { member: number; code: number }[];
}

const SELF = { heard: 'report.selfHeard', 'not-heard': 'report.selfNotHeard', 'not-checked': 'report.selfNotChecked', closed: 'report.selfNotCheckedClosed' } as const;
const PLAYED = { family: 'report.playedFamily', site: 'report.playedSite', public: 'report.playedPublic' } as const;

/** The status line after a send: only what happened. The sound was played, who could get it, then whether this phone
 *  heard itself, a relay and family replies as they come. Never "sent to your family": nothing confirms delivery. */
export function statusText(s: SendStatus) {
  const vars = { what: codeLabel(s), time: time(s.at) };
  const out = [t(s.type === TYPES.OK ? 'report.playedOk' : s.both ? 'report.playedBoth' : PLAYED[s.keys], vars)];
  if (s.self) out.push(t(SELF[s.self]));
  const label = app.labelText(app.heardLabel);
  if (s.echo) out.push(t(s.echo.hops === 1 ? 'report.echo1' : 'report.echoN', { n: s.echo.hops, time: time(s.echo.at), label }));
  const r = replyTally(s.replies);
  if (r.heard) out.push(t(`report.heard${r.heard === 1 ? '1' : 'N'}${s.type === TYPES.NEED ? 'Need' : ''}`, { n: r.heard, m: r.onWay, label }));
  return out.join(' ');
}

/** High-risk mode's press (4A.6): a send waits for a press held this long, in ms (docs/params.md, assumption: true). */
export const HOLD_MS = 1000;

/** High-risk mode's guard on a send button (D-26), for every screen's send buttons. `pass(ev)`, called in the button's
 *  click handler, says whether this activation sends; one that does not is cancelled. Outside high-risk mode every
 *  press sends, as always. In it, a press held HOLD_MS and then released sends at once, inside the user's gesture (one
 *  press, under 2 s); any other activation (a short tap, Enter, a screen reader's or a switch's) only arms the button
 *  and `say`s so, and a second activation sends. `reset()` disarms it (when its sheet opens again). */
export function holdToSend(btn: HTMLButtonElement, say: (text: string) => void) {
  let down = 0, held = false, armed = false, sent = false;
  const reset = () => { held = armed = sent = false; btn.classList.remove('holding', 'armed'); };
  const stop = () => { down = 0; btn.classList.remove('holding'); };
  btn.classList.add('held-send'); // shell.css: the hold bar, the armed ring, no callout
  btn.addEventListener('contextmenu', (e) => { if (app.highRisk) e.preventDefault(); }); // a long press is the send, not a menu
  btn.addEventListener('pointerdown', () => {
    down = performance.now();
    sent = false;
    if (app.highRisk) btn.classList.add('holding');
  });
  btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('pointerup', () => {
    const long = down > 0 && performance.now() - down >= HOLD_MS;
    stop();
    if (app.highRisk && long) { held = true; btn.click(); } // released after the hold: this click sends
  });
  const pass = (ev: Event) => {
    if (!app.highRisk) return true;
    const go = !sent && (held || armed);
    if (go) { reset(); sent = true; } // the browser's own click after a hold that sent is not a new press
    else if (!sent) { armed = true; btn.classList.add('armed'); say(t('report.holdAgain')); }
    if (!go) ev.preventDefault();
    return go;
  };
  return { pass, reset };
}
