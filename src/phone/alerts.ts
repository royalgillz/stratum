// The alert surface, on whichever tab is open: a banner kept until Seen (with a history line for an alert that ended
// unseen), a vibration and a flash per alert, a count on the Family tab, and the app's one voice for screen readers.
// The screens' own live regions go quiet while this module speaks, so each thing is said once, person and message
// first, symbols left out; a tier is said only once it has held. Outside src/core.
import { TYPES, type Decoded } from '../core/packet/codec.ts';
import type { FanReading } from '../core/air/fan.ts';
import type { Tier } from '../core/contracts.ts';
import type { Reading } from '../core/tracker/tracker.ts';
import { GLYPH, esc } from '../shared/tiercard.ts';
import { $, app, clock, store, type AppEvents, type Heard, type Paused } from './app.ts';
import { says, senders } from './screens/family.ts';
import { TIER_TEXT } from './tiers.ts';

/** `urgent`: said at once over anything else, and buzzed again every 30 s until Seen. */
export interface Cue { buzz: number[]; say?: string; urgent: boolean; flash?: 'AMBER' | 'RED' }
// One pattern per alert, so each can be told apart by feel. Pulses stay long: a 200 ms pulse alone was hard to feel on the Fold 7.
export const AMBER_BUZZ = [700]; // one long pulse
export const RED_BUZZ = [150, 100, 150, 100, 150, 250, 500, 150, 500, 150, 500]; // three short, three long
export const MESSAGE_BUZZ = [200, 150, 200]; // two short taps: a family need
export const PUBLIC_BUZZ = [200, 150, 200, 150, 200]; // three short taps: a public HOLD WATER or ROUTE alert
export const FAN_BUZZ = [500, 150, 200, 150, 500]; // long, short, long
export const NOTICE_BUZZ = [1000, 300, 1000]; // two very long: the "not listening" notice
export const REPEAT_MS = 30_000;
export const HOLD_MS = 3000; // a tier or listening state is said once it has held this long
export const VIBRATE_KEY = 'stratum.vibrate';
export const NOTIFY_KEY = 'stratum.notify';
/** Cues for the send path's app events of the same names: `sent` (an own send finished playing), `relaying` (passing
 *  a message on), `noise` (decode rejects spiked) and `selfheard` (the self-hear result). The send path emits them;
 *  this module gives each its buzz and words. */
export const CUE_NAMES = ['sent', 'relaying', 'noise', 'selfheard'] as const satisfies readonly (keyof AppEvents)[];
export type CueName = (typeof CUE_NAMES)[number];

/** Text to be spoken: symbols and emoji left out (a screen reader names them), spaces tidied. */
export const plain = (s: string) => s.replace(/[\p{So}×]️?/gu, '').replace(/\s+/g, ' ').replace(/ ([,.:])/g, '$1').trim();

/** A change into AMBER or RED: its buzz and flash. Nothing while the tier stays the same or on a way down to GREEN. */
export function tierCue(prev: Tier | undefined, next: Tier | undefined): Cue | null {
  if (next === prev) return null;
  if (next === 'AMBER') return { buzz: AMBER_BUZZ, urgent: false, flash: 'AMBER' };
  if (next === 'RED') return { buzz: RED_BUZZ, urgent: true, flash: 'RED' };
  return null;
}

const FAN_SAY = 'Fan stopped: the air may stop moving. Check the fan and the vents.';
/** The fan-stop alert, once per stop. */
export const fanCue = (prev: FanReading['state'] | undefined, next: FanReading['state'] | undefined): Cue | null =>
  next === 'STOPPED' && prev !== 'STOPPED' ? { buzz: FAN_BUZZ, say: FAN_SAY, urgent: true, flash: 'RED' } : null;

/** The pattern to buzz again now: RED or a fan stop still on, not yet Seen, and 30 s since the last buzz. */
export function repeatBuzz(tier: Tier | undefined, fan: FanReading['state'] | undefined, seen: boolean, sinceMs: number): number[] | null {
  if (seen || sinceMs < REPEAT_MS) return null;
  return tier === 'RED' ? RED_BUZZ : fan === 'STOPPED' ? FAN_BUZZ : null;
}

/** "Grandma (member 202)" with a nickname kept on this phone (Family tab), else "Member 202". */
export const who = (member: number) => {
  const nick = store.get(`stratum.nick.${member}`); // the Family tab's nickname key
  return nick ? `${nick} (member ${member})` : `Member ${member}`;
};
const place = (d: Decoded) => `Level ${d.payload.level}, sector ${String.fromCharCode(65 + d.payload.sector)}`;
const hm = (ms: number) => clock(Math.floor(ms / 60000));

/** A family message from another member, said person first: "Member 202: Needs help: Clean water (2 people). Level 5,
 *  sector A. Arrived 14:05." A need buzzes; an OK or a report is only said. */
export const arrivalCue = (d: Decoded, at: number): Cue =>
  ({ buzz: d.type === TYPES.NEED ? MESSAGE_BUZZ : [], say: plain(`${who(d.payload.member)}: ${says(d)}. ${place(d)}. Arrived ${hm(at)}.`), urgent: false });

/** A public HOLD WATER or ROUTE alert heard for the first time, not this phone's own echo. Anyone can forge one, so it
 *  is said as one member's claim with its sender count (`count`: "1 sender, unconfirmed"), never as fact. */
export function publicCue(d: Decoded, me: number, count: string, at: number): Cue | null {
  if (d.duplicate || d.payload.member === me || !d.public || (d.type !== TYPES.HOLD_WATER && d.type !== TYPES.ROUTE)) return null;
  return { buzz: PUBLIC_BUZZ, say: plain(`${who(d.payload.member)}, public alert: ${says(d)}. ${place(d)}. ${count}. Arrived ${hm(at)}.`), urgent: false };
}

/** Says a state once it has held for `ms`, never the same state twice in a row; a newer state cancels one still waiting. */
export function holder(say: (state: string) => void, ms = HOLD_MS) {
  let held: string | undefined, next: string | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  return (state: string) => {
    if (state === next) return;
    next = state;
    clearTimeout(timer);
    if (state !== held) timer = setTimeout(() => { held = state; say(state); }, ms);
  };
}

export type Kind = 'RED' | 'AMBER' | 'FAN';
/** One alert from start to end (Unix ms); `to` is unset while it is still on. `paused`: it ended because listening
 *  paused, so `to` is when the phone stopped hearing, not when the alert stopped. */
export interface Episode { kind: Kind; from: number; to?: number; seen: boolean; paused?: boolean }
const RANK: Record<Kind, number> = { RED: 0, FAN: 1, AMBER: 2 };
export const KIND_WORD: Record<Kind, string> = { RED: 'RED', AMBER: 'AMBER', FAN: 'Fan stopped' };

/** Opens an episode when `kind` turns on and closes the open one when it turns off; keeps the newest 20 that have
 *  ended, and every one still on. */
export function step(log: Episode[], kind: Kind, on: boolean, now: number) {
  const open = log.find((e) => e.kind === kind && e.to === undefined);
  if (on && !open) log.push({ kind, from: now, seen: false });
  if (!on && open) open.to = now;
  while (log.length > 20) {
    const i = log.findIndex((e) => e.to !== undefined);
    if (i < 0) break;
    log.splice(i, 1);
  }
}

/** Listening paused at `at`: every alert still on ends there, since nothing after it was heard. */
export function pause(log: Episode[], at: number) {
  for (const e of log) if (e.to === undefined) Object.assign(e, { to: at, paused: true });
}

/** The banner's episode: the worst one still on and not seen, else the latest one that ended unseen. */
export const shown = (log: Episode[]): Episode | undefined =>
  log.filter((e) => !e.seen && e.to === undefined).sort((a, b) => RANK[a.kind] - RANK[b.kind])[0] ?? log.filter((e) => !e.seen).at(-1);

/** "RED 1:05 to 1:06, not seen", "AMBER since 1:02, seen". */
export const historyLine = (e: Episode) =>
  `${KIND_WORD[e.kind]} ${e.to === undefined ? `since ${hm(e.from)}` : `${hm(e.from)} to ${hm(e.to)}`}, ${e.seen ? 'seen' : 'not seen'}`;

const glyph = (k: Kind) => (k === 'FAN' ? '' : `<span aria-hidden="true">${GLYPH[k]}</span> `);
const log: Episode[] = [];
let unseen = 0; // messages heard while the Family tab was not open

/** Fills a list with this session's alerts, newest first (the Settings sheet). */
export function historyList(ul: HTMLElement) {
  ul.innerHTML = log.length ? [...log].reverse().map((e) => `<li>${glyph(e.kind)}${esc(historyLine(e))}</li>`).join('') : '<li class="muted">No alerts since this page opened.</li>';
}

/** The Family tab was opened: its count starts again. */
export function familySeen() {
  unseen = 0;
  $('#familyBadge').hidden = true;
}

/** Vibrates if the phone can and the user has not turned it off. */
function buzz(p: number[]) {
  if (p.length && store.get(VIBRATE_KEY) !== 'off' && typeof navigator.vibrate === 'function') navigator.vibrate(p);
}

let flashTimer = 0;
/** A brief full-screen colour flash (a static border under reduced motion, shell.css); it never blocks a tap. */
function flash(color: 'AMBER' | 'RED') {
  const el = $('#flash');
  el.className = '';
  void el.offsetWidth; // restart the animation
  el.className = color;
  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => (el.className = ''), 600);
}

/** Says a line: assertive interrupts, polite waits its turn. The same text twice is said again: clear, then write next frame. */
function say(text: string, urgent: boolean) {
  const el = $(urgent ? '#alertNow' : '#alertSoon');
  el.textContent = '';
  requestAnimationFrame(() => (el.textContent = text));
}

/** Fires a cue: vibrates, flashes and says it. */
function fire(c: Cue | null) {
  if (!c) return;
  buzz(c.buzz);
  if (c.flash) flash(c.flash);
  if (c.say) say(c.say, c.urgent);
}

/** The "STRATUM is not listening" notice: on while the page is hidden and not listening, if the user turned it on in
 *  Settings and the browser allows it; closed on listening again. A tap brings the app back (sw.js). */
let notice: Notification | undefined, queue = Promise.resolve();
/** In order: a quick hide and return cannot close the notice before it was posted. */
const noticeNow = (on: boolean) => (queue = queue.then(() => notListening(on)).catch(() => {}));
async function notListening(on: boolean) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (!on) {
    notice?.close();
    for (const n of (await reg?.getNotifications({ tag: 'not-listening' })) ?? []) n.close();
    return;
  }
  if (store.get(NOTIFY_KEY) !== 'on') return;
  const opts = {
    body: 'The screen is off or another app is in front, so the hum and the fan are not checked and messages may be missed. Tap to listen again.',
    tag: 'not-listening', requireInteraction: true, renotify: true, vibrate: NOTICE_BUZZ,
  } as NotificationOptions;
  if (reg) {
    await reg.showNotification('STRATUM is not listening', opts);
    // Back already (or listening again) while it was being posted: take it down.
    if (!app.paused || !document.hidden) for (const n of await reg.getNotifications({ tag: 'not-listening' })) n.close();
    return;
  }
  notice = new Notification('STRATUM is not listening', opts); // desktop browsers without the worker (dev)
  notice.onclick = () => { window.focus(); notice?.close(); };
}

const SAY_STATE: Record<string, string> = {
  GREEN: plain(TIER_TEXT.GREEN), AMBER: plain(TIER_TEXT.AMBER), RED: plain(TIER_TEXT.RED),
  NO_HUM: 'NO HUM: no grid hum heard', CALIBRATING: 'Listening: calibrating', PAUSED: 'Paused: not listening',
};
const BANNER: Record<Kind, string> = { RED: TIER_TEXT.RED, AMBER: TIER_TEXT.AMBER, FAN: FAN_SAY };

export function mountAlerts() {
  let tier: Tier | undefined, fan: FanReading['state'] | undefined, last = 0;
  const banner = $('#alertBanner'), text = $('#alertBannerText'), when = $('#alertBannerWhen'), badge = $('#familyBadge');
  // One voice: the inbox and the fan line stop speaking for themselves; the tier line too, once listening (before
  // that it still says why the microphone did not open).
  for (const id of ['#inbox', '#fan']) $(id)?.setAttribute('aria-live', 'off');
  app.on('listening', () => $('#tier')?.setAttribute('aria-live', 'off'));

  const render = () => {
    const e = shown(log);
    banner.hidden = !e;
    if (!e) return;
    const on = e.to === undefined, html = on ? esc(BANNER[e.kind]).replace(/^([●▲■○]) /, '<span aria-hidden="true">$1</span> ') : `${glyph(e.kind)}${esc(historyLine(e))}`;
    if (text.innerHTML !== html) text.innerHTML = html;
    banner.dataset.tier = on ? (e.kind === 'AMBER' ? 'AMBER' : 'RED') : '';
    when.textContent = e.paused ? `Listening paused at ${hm(e.to!)}. Tap Seen to clear it.` : !on ? 'This alert has ended. Tap Seen to clear it.' : `Since ${hm(e.from)}.${e.kind === 'AMBER' ? '' : ' Buzzes again every 30 s until you tap Seen.'}`;
  };
  /** After each reading or fan state: the episodes, the cue, the 30 s repeat (buzz, flash and a pulse on the banner). */
  const update = (c: Cue | null) => {
    const now = Date.now();
    step(log, 'RED', tier === 'RED', now);
    step(log, 'AMBER', tier === 'AMBER', now);
    step(log, 'FAN', fan === 'STOPPED', now);
    fire(c);
    if (c?.urgent) last = now;
    const urgent = log.some((e) => e.to === undefined && !e.seen && e.kind !== 'AMBER');
    const again = repeatBuzz(tier, fan, !urgent, now - last);
    if (again) {
      buzz(again);
      flash('RED');
      banner.classList.remove('again');
      void banner.offsetWidth; // restart the pulse
      banner.classList.add('again');
      last = now;
    }
    render();
  };
  $('#seenBtn').onclick = () => {
    for (const e of log) e.seen = true;
    // The banner hides with the focused button in it: focus goes to the open tab, as after a hash change.
    if (banner.contains(document.activeElement)) document.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus();
    render();
  };

  // A state is said once it has held: flips in a noisy room are not read out one by one. Off the Listen tab only the
  // warnings, a pause and listening again (calibrating) are said.
  const hold = holder((s) => {
    if ((s !== 'GREEN' && s !== 'NO_HUM') || !$('#screen-listen').hidden) say(SAY_STATE[s], s === 'RED');
  });
  app.on('reading', (r: Reading) => {
    const c = tierCue(tier, r.tier);
    tier = r.tier;
    hold(r.tier ?? r.state);
    update(c);
  });
  app.on('fan', (r: FanReading | null) => { const c = fanCue(fan, r?.state); fan = r?.state; update(c); });
  app.on('paused', (p: Paused) => {
    // Nothing is heard while paused: no alert is shown as still on, and none buzzes again.
    tier = fan = undefined;
    pause(log, p.at);
    render();
    hold('PAUSED');
    if (document.hidden) void noticeNow(true);
  });
  app.on('resumed', () => void noticeNow(false));

  const count = () => {
    if (!$('#screen-family').hidden) return;
    badge.innerHTML = `${++unseen}<span class="sr-only"> new</span>`;
    badge.hidden = false;
  };
  app.on('arrival', ({ decoded: d, at }: Heard) => { fire(arrivalCue(d, at)); count(); });
  const alerts = new Map<string, Set<number>>(), buzzed = new Set<string>();
  app.on('packet', ({ decoded: d, at }: Heard) => {
    const tally = senders(alerts, d).replace(/^ · /, '');
    const c = publicCue(d, app.member, tally, at);
    if (!c) return;
    // Forgeable: buzz only the first time its type, code and place are heard, so one phone cannot buzz everyone again and again.
    const key = `${d.type}:${d.payload.code}:${d.payload.level}:${d.payload.sector}`;
    if (buzzed.has(key)) c.buzz = [];
    buzzed.add(key);
    fire(c);
    count();
  });
}
