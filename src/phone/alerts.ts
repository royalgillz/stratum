// The alert surface, on whichever tab is open: a banner kept until Seen (with a history line for an alert that ended
// unseen) and its "Do now" line, a vibration and a flash per alert (on a phone that cannot buzz, the rhythm as tones
// if the user turned Alert sound on), a status line while passing a message on, a count on the Family tab, and the
// app's one voice for screen readers. The screens' own live regions go quiet while this module speaks, so each thing
// is said once, person and message first, symbols left out; a state is said only once it has held. Unverified public
// alerts are shown and said, never buzzed or sounded. Each alert shows its icon, and Read aloud plays its voice
// (voice.ts); RED and a fan stop play it by themselves only where the user allowed it. Shelter mode shows no power
// warning and no public alert. Also the Voice section of Settings. Outside src/core.
import { TYPES, type Decoded } from '../core/packet/codec.ts';
import type { FanReading } from '../core/air/fan.ts';
import type { Tier } from '../core/contracts.ts';
import type { Reading } from '../core/tracker/tracker.ts';
import { icon, type IconName } from '../shared/icons.ts';
import { canNotify, canVibrate, isIphoneWeb } from '../shared/platform.ts';
import { GLYPH, esc } from '../shared/tiercard.ts';
import { $, app, clock, store, type AppEvents, type Heard, type Noise, type Paused } from './app.ts';
import { CODEBOOK } from './codebook.ts';
import './css/alerts.css';
import { noticePosted } from './gaps.ts';
import { t } from './i18n.ts';
import { placeLabel } from './places.ts';
import { listensToMains } from './profile.ts';
import { says } from './screens/family.ts';
import { doNow, humLine, type DoState, type HumState } from './tiers.ts';
import { canPlay, clipList, localVoices, playClip, SPEECH_KEY, speechOn } from './voice.ts';

/** `urgent`: said at once over anything else, and buzzed again every 30 s until Seen. `voice`: the alert whose voice
 *  plays by itself as it starts, where the user allowed that (RED and a fan stop; rule 10). */
export interface Cue { buzz: number[]; say?: string; urgent: boolean; flash?: 'AMBER' | 'RED'; voice?: 'RED' | 'FAN' }
// One pattern per alert, so each can be told apart by feel. Pulses stay long: a 200 ms pulse alone was hard to feel on the Fold 7.
export const AMBER_BUZZ = [700]; // one long pulse
export const RED_BUZZ = [150, 100, 150, 100, 150, 250, 500, 150, 500, 150, 500]; // three short, three long
export const MESSAGE_BUZZ = [200, 150, 200]; // two short taps: a family need
export const FAN_BUZZ = [500, 150, 200, 150, 500]; // long, short, long
export const NOTICE_BUZZ = [1000, 300, 1000]; // two very long: the "not listening" notice
export const SENT_BUZZ = [300]; // one short buzz: your own send has finished playing
export const COUNT_BUZZ = [300, 200, 300]; // two short: a breath count has ended (Care)
/** The rhythms a phone that cannot buzz may play as tones instead (`app.playCue`; the Alert sound setting, 3iB.1), by
 *  name: 0.55 to 2.7 s each. Never a public alert's, and never the send-path cues. */
export const TONE_CUES = { AMBER: AMBER_BUZZ, RED: RED_BUZZ, FAN: FAN_BUZZ, NEED: MESSAGE_BUZZ, COUNT: COUNT_BUZZ } as const;
export type ToneCue = keyof typeof TONE_CUES;
export const REPEAT_MS = 30_000;
export const HOLD_MS = 3000; // a tier or listening state is said once it has held this long
export const VIBRATE_KEY = 'stratum.vibrate';
export const NOTIFY_KEY = 'stratum.notify';
/** Alert sound (Settings, Listen; only where the phone cannot buzz): 'on', or unset for off, the default (rule 10). */
export const ALERT_SOUND_KEY = 'stratum.alertsound';
app.registerStore({ key: 'stratum.alertsound', holds: 'settings.holdsAlertSound', maxAgeMs: Infinity, on: { hollow: true, shelter: true } });
/** The send path's app events of the same names: `sent` (an own send finished playing), `relaying` (passing a message
 *  on), `noise` (decode rejects spiked) and `selfheard` (the self-hear result). The send path emits them; CUES says
 *  what each does here. */
export const CUE_NAMES = ['sent', 'relaying', 'noise', 'selfheard'] as const satisfies readonly (keyof AppEvents)[];
export type CueName = (typeof CUE_NAMES)[number];
/** What each send-path event does: `sent` one short buzz; `relaying` the status line only; `noise` the banner, no
 *  buzz; `selfheard` nothing here (the send status says it). */
export const CUES = {
  sent: { buzz: SENT_BUZZ, show: 'none' },
  relaying: { buzz: [], show: 'status' },
  noise: { buzz: [], show: 'banner' },
  selfheard: { buzz: [], show: 'none' },
} as const satisfies Record<CueName, { buzz: readonly number[]; show: 'none' | 'status' | 'banner' }>;

/** Text to be spoken: symbols and emoji left out (a screen reader names them), spaces tidied. */
export const plain = (s: string) => s.replace(/[\p{So}×]️?/gu, '').replace(/\s+/g, ' ').replace(/ ([,.:])/g, '$1').trim();

/** A change into AMBER or RED: its buzz and flash. Nothing while the tier stays the same, and nothing on a way down
 *  (RED to AMBER, either to GREEN): a recovery is said calmly once it holds (heldLine), never buzzed. */
export function tierCue(prev: Tier | undefined, next: Tier | undefined): Cue | null {
  if (next === prev || (prev === 'RED' && next === 'AMBER')) return null;
  if (next === 'AMBER') return { buzz: AMBER_BUZZ, urgent: false, flash: 'AMBER' };
  if (next === 'RED') return { buzz: RED_BUZZ, urgent: true, flash: 'RED', voice: 'RED' };
  return null;
}

/** The fan-stop alert, once per stop; a fan that runs again after a stop is said calmly, with no buzz. */
export function fanCue(prev: FanReading['state'] | undefined, next: FanReading['state'] | undefined): Cue | null {
  if (next === 'STOPPED' && prev !== 'STOPPED') return { buzz: FAN_BUZZ, say: t('alerts.fanSay'), urgent: true, flash: 'RED', voice: 'FAN' };
  if (prev === 'STOPPED' && next === 'RUNNING') return { buzz: [], say: t('alerts.fanBack'), urgent: false };
  return null;
}

/** The pattern to buzz again now: RED or a fan stop still on, not yet Seen, and 30 s since the last buzz. */
export function repeatBuzz(tier: Tier | undefined, fan: FanReading['state'] | undefined, seen: boolean, sinceMs: number): number[] | null {
  if (seen || sinceMs < REPEAT_MS) return null;
  return tier === 'RED' ? RED_BUZZ : fan === 'STOPPED' ? FAN_BUZZ : null;
}

const TIER_RANK: Record<Tier, number> = { GREEN: 0, AMBER: 1, RED: 2 };
const isTier = (s: string): s is Tier => Object.hasOwn(TIER_RANK, s);
/** What is said once a state has held: its line; "Better: ..." when the tier fell since the last one said (a calm
 *  recovery cue, said on every tab, never buzzed); "Listening. ..." for the first state after Start. */
export function heldLine(prevTier: Tier | undefined, s: string, first: boolean) {
  let line = s === 'CALIBRATING' ? t('alerts.calibrating') : s === 'PAUSED' ? t('alerts.paused') : plain(humLine(s as HumState));
  const better = isTier(s) && prevTier !== undefined && TIER_RANK[s] < TIER_RANK[prevTier];
  if (better) line = t('alerts.better', { state: line });
  if (first) line = t('alerts.listening', { state: line });
  return { line, better };
}

/** "Grandma (member 202)" with a nickname kept on this phone (Family tab), else "Member 202". */
export const who = (member: number) => {
  const nick = store.get(`stratum.nick.${member}`); // the Family tab's nickname key
  return nick ? t('alerts.who', { nick, member }) : t('alerts.member', { member });
};
const place = (d: Decoded) => placeLabel(d.payload.level, d.payload.sector);
const hm = (ms: number) => clock(Math.floor(ms / 60000));
/** "Passed on 2 times (not verified)": anyone can set the hop byte, so the count is never vouched for. Sent with 3. */
export const hopsLine = (d: Decoded) => {
  const n = 3 - d.hops;
  return n <= 0 ? '' : n === 1 ? t('alerts.hop') : t('alerts.hops', { n });
};

/** A family message from another member, person first: "Member 202: Needs help: Clean water (2 people). Level 5,
 *  sector A." A need buzzes and goes on the banner; an OK or a report is only said. */
export const arrivalLine = (d: Decoded) => plain(`${t('alerts.arrival', { who: who(d.payload.member), says: says(d), place: place(d) })} ${hopsLine(d)}`);
export const arrivalCue = (d: Decoded, at: number): Cue =>
  ({ buzz: d.type === TYPES.NEED ? MESSAGE_BUZZ : [], say: `${arrivalLine(d)} ${t('alerts.arrived', { time: hm(at) })}`, urgent: false });

/** A public HOLD WATER or ROUTE alert heard for the first time, not this phone's own send heard back (`own`: a public
 *  packet carries the day's public member number, not this phone's). Anyone can send one, so it is said as unverified,
 *  with the number of phones that sent it (which can be faked too), and never buzzed. */
export function publicCue(d: Decoded, own: boolean, phones: number, at: number): Cue | null {
  if (d.duplicate || own || !d.public || (d.type !== TYPES.HOLD_WATER && d.type !== TYPES.ROUTE)) return null;
  return { buzz: [], say: `${publicLine(d, phones)} ${t('alerts.arrived', { time: hm(at) })}`, urgent: false };
}
export const publicLine = (d: Decoded, phones: number) =>
  plain(`${t('alerts.public', { says: says(d), place: place(d), phones: phones === 1 ? t('alerts.phone') : t('alerts.phones', { n: phones }) })} ${hopsLine(d)}`);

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

/** RED, AMBER, a fan stop and a noisy channel are states, on until they end; a family NEED and a public alert are
 *  heard once and stay on the banner until Seen. */
export type Kind = 'RED' | 'AMBER' | 'FAN' | 'NEED' | 'PUBLIC' | 'NOISE';
/** Each alert's icon on the banner, beside its words (and the tier shape): a family need and a public alert show their
 *  message's own codebook icon (Episode.icon), these only when it has none. */
export const KIND_ICON: Readonly<Record<Kind, IconName>> = { RED: 'hum', AMBER: 'hum', FAN: 'fan', NEED: 'family', PUBLIC: 'report', NOISE: 'noise' };
/** Power warnings (RED, AMBER) come only from a profile that listens to the Hollow's grid; one that listens to the power
 *  line, 50 or 60 Hz (shelter mode's power line monitor), never warns. */
export const warns = () => !listensToMains(app.profile);
/** A message's codebook icon, if its code is in the codebook. */
export const codeIcon = (d: Decoded) => CODEBOOK.find((e) => e.code === d.payload.code)?.icon;
/** One alert from start to end (Unix ms); `to` is unset while it is still on. `paused`: it ended because listening
 *  paused (`stopped`: because the user tapped Stop), so `to` is when the phone stopped hearing, not when the alert
 *  stopped. `text` and `act`: a message heard once, and its "Do now" state. */
export interface Episode { kind: Kind; from: number; to?: number; seen: boolean; paused?: boolean; stopped?: boolean; text?: string; act?: DoState; icon?: IconName }
const RANK: Record<Kind, number> = { RED: 0, FAN: 1, NEED: 2, AMBER: 3, PUBLIC: 4, NOISE: 5 };
const KEEP = 20;

/** Keeps the newest 20 that have ended, and every one still on. */
function trim(log: Episode[]) {
  while (log.length > KEEP) {
    const i = log.findIndex((e) => e.to !== undefined);
    if (i < 0) break;
    log.splice(i, 1);
  }
}

/** Opens an episode when `kind` turns on and closes the open one when it turns off. */
export function step(log: Episode[], kind: Kind, on: boolean, now: number) {
  const open = log.find((e) => e.kind === kind && e.to === undefined);
  if (on && !open) log.push({ kind, from: now, seen: false });
  if (!on && open) open.to = now;
  trim(log);
}

/** A message heard once (a family NEED, a public alert): on the banner until Seen, with its codebook icon. */
export function once(log: Episode[], kind: 'NEED' | 'PUBLIC', text: string, act: DoState, at: number, pic?: IconName) {
  log.push({ kind, from: at, to: at, seen: false, text, act, ...(pic && { icon: pic }) });
  trim(log);
}

/** Listening paused (or, `stopped`, was stopped) at `at`: every alert still on ends there, since nothing after it was heard. */
export function pause(log: Episode[], at: number, stopped = false) {
  for (const e of log) if (e.to === undefined) Object.assign(e, { to: at, paused: true }, stopped && { stopped });
}

/** The banner's episode: the worst one still on (or heard once) and not seen, else the latest one that ended unseen. */
export const shown = (log: Episode[]): Episode | undefined =>
  log.filter((e) => !e.seen && (e.to === undefined || e.text !== undefined)).sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.from - a.from)[0]
  ?? log.filter((e) => !e.seen).at(-1);

/** "RED 1:05 to 1:06, not seen", "AMBER since 1:02, seen", "Family need 1:04: Member 7: ..., not seen". */
export function historyLine(e: Episode) {
  const v = { kind: t(`alerts.kind.${e.kind}`), from: hm(e.from), seen: t(e.seen ? 'alerts.seen' : 'alerts.notSeen') };
  if (e.text !== undefined) return t('alerts.history.once', { ...v, text: e.text.replace(/\.$/, '') });
  return e.to === undefined ? t('alerts.history.on', v) : t('alerts.history.ended', { ...v, to: hm(e.to) });
}

/** The banner's main line for an alert still on. */
const onLine = (e: Episode) => (e.kind === 'FAN' ? t('alerts.fanSay') : e.kind === 'NOISE' ? t('alerts.noise') : humLine(e.kind as Tier));
const ACT: Partial<Record<Kind, DoState>> = { RED: 'RED', AMBER: 'AMBER', FAN: 'FAN', NOISE: 'NOISE' };
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);
/** What the phone's own voice says for an alert (voice.ts): its line without symbols, then what to do now. */
export const spokenAlert = (line: string, act?: DoState) => [sentence(plain(line)), act && doNow(act)].filter(Boolean).join(' ');
const glyph = (k: Kind) => (k === 'RED' || k === 'AMBER' ? `<span aria-hidden="true">${GLYPH[k]}</span> ` : '');
const log: Episode[] = [];
let unseen = 0; // messages heard while the Family tab was not open

/** Fills a list with this session's alerts, newest first (the Settings sheet). */
export function historyList(ul: HTMLElement) {
  ul.innerHTML = log.length ? [...log].reverse().map((e) => `<li>${glyph(e.kind)}${esc(historyLine(e))}</li>`).join('') : `<li class="muted">${esc(t('alerts.history.none'))}</li>`;
}

/** The Family tab was opened: its count starts again. */
export function familySeen() {
  unseen = 0;
  $('#familyBadge').hidden = true;
}

/** The tone cue whose rhythm `p` is, if any. */
const toneOf = (p: readonly number[]) => (Object.keys(TONE_CUES) as ToneCue[]).find((k) => TONE_CUES[k].join() === p.join());
/** What a phone does with an alert's rhythm `p` (the cue map): buzzes it where it can buzz, unless Vibrate is off;
 *  where it cannot, plays it as tones only if the user turned Alert sound on, the rhythm is one of TONE_CUES (never a
 *  public alert's or an own send's) and Pass on is not Receive only, which never plays a sound on its own. */
export function feel(p: readonly number[], o: { canVibrate: boolean; vibrateOn: boolean; soundOn: boolean; receiveOnly: boolean }):
  { buzz: readonly number[] } | { tone: ToneCue } | null {
  if (!p.length) return null;
  if (o.canVibrate) return o.vibrateOn ? { buzz: p } : null;
  const tone = toneOf(p);
  return tone && o.soundOn && !o.receiveOnly ? { tone } : null;
}
/** Tones stand in for the buzz on this phone now (Listen's and Care's threat lines say so). */
export const tonesOn = () => !canVibrate() && store.get(ALERT_SOUND_KEY) === 'on' && app.relayMode !== 'receive-only';

/** Buzzes or sounds an alert's rhythm, as `feel` says for this phone and its settings (Settings, Listen). */
export function rhythm(p: readonly number[]) {
  const f = feel(p, { canVibrate: canVibrate(), vibrateOn: store.get(VIBRATE_KEY) !== 'off', soundOn: store.get(ALERT_SOUND_KEY) === 'on', receiveOnly: app.relayMode === 'receive-only' });
  if (f && 'buzz' in f) navigator.vibrate?.([...f.buzz]);
  else if (f) tone(f.tone);
}

// Tones play one after another (app.playCue: 0.55 to 2.7 s each); Seen and Stop listening drop any still waiting, here
// or behind a send in the app's own queue.
let tones: Promise<unknown> = Promise.resolve(), epoch = 0;
function tone(name: ToneCue) {
  const mine = epoch, still = () => mine === epoch;
  tones = tones.then(() => (still() ? app.playCue(TONE_CUES[name], still) : undefined)).catch(() => {});
}
const hush = () => void epoch++;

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

/** Fires a cue: buzzes (or sounds) its rhythm, flashes and says it; RED and a fan stop play their voice by themselves,
 *  once, where the user allowed that (voice.ts, app.autoSounds). */
function fire(c: Cue | null) {
  if (!c) return;
  rhythm(c.buzz);
  if (c.flash) flash(c.flash);
  if (c.say) say(c.say, c.urgent);
  if (c.voice) void playClip(`alerts.clip.${c.voice}`, { text: spokenAlert(c.voice === 'RED' ? humLine('RED') : t('alerts.fanSay'), c.voice), auto: true });
}

/** Turns the "STRATUM is not listening" notice on, from a tap (Settings, and setup in 4A): the browser asks the user,
 *  and "on" is kept once it allows. True when the notice is on; false where the browser cannot show notices or the user
 *  said no. */
export async function requestNotice() {
  if (!canNotify() || (await Notification.requestPermission()) !== 'granted') return false;
  store.set(NOTIFY_KEY, 'on');
  return true;
}

/** The "STRATUM is not listening" notice: on while the page is hidden and not listening, if the user turned it on in
 *  Settings and the browser allows it; closed on listening again. A tap brings the app back (sw.js). */
let notice: Notification | undefined, queue = Promise.resolve();
/** In order: a quick hide and return cannot close the notice before it was posted. */
const noticeNow = (on: boolean) => (queue = queue.then(() => notListening(on)).catch(() => {}));
async function notListening(on: boolean) {
  if (!canNotify() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (!on) {
    notice?.close();
    for (const n of (await reg?.getNotifications({ tag: 'not-listening' })) ?? []) n.close();
    return;
  }
  if (store.get(NOTIFY_KEY) !== 'on') return;
  const opts = { body: t('alerts.notice.body'), tag: 'not-listening', requireInteraction: true, renotify: true, vibrate: NOTICE_BUZZ } as NotificationOptions;
  if (reg) {
    // The gap log keeps when it was asked for and when the browser said it was posted: a page frozen while hidden (the
    // Home Screen app) hears back only on return. An iPhone ignores vibrate, requireInteraction and renotify.
    const asked = Date.now();
    await reg.showNotification(t('alerts.notice.title'), opts);
    noticePosted(Date.now(), asked);
    // Back already (or listening again) while it was being posted: take it down.
    if (!app.paused || !document.hidden) for (const n of await reg.getNotifications({ tag: 'not-listening' })) n.close();
    return;
  }
  const asked = Date.now();
  notice = new Notification(t('alerts.notice.title'), opts); // desktop browsers without the worker (dev)
  notice.onclick = () => { window.focus(); notice?.close(); };
  noticePosted(Date.now(), asked);
}

export function mountAlerts() {
  let tier: Tier | undefined, fan: FanReading['state'] | undefined, last = 0;
  const banner = $('#alertBanner'), text = $('#alertBannerText'), when = $('#alertBannerWhen'), badge = $('#familyBadge');
  // The "Do now" line, under the alert; and the status line under the banner while this phone passes a message on.
  when.insertAdjacentHTML('beforebegin', '<p id="alertBannerDo"></p>');
  banner.insertAdjacentHTML('afterend', `<p id="statusLine" class="statusline" role="status" hidden></p>`);
  const act = $('#alertBannerDo'), status = $('#statusLine');
  // Read aloud beside Seen, the two kept together on one row (alerts.css).
  const seenBtn = $('#seenBtn');
  seenBtn.insertAdjacentHTML('beforebegin', `<div class="banner-acts"><button id="readBtn" class="readbtn">${icon('voice', 20)}<span>${esc(t('alerts.read'))}</span></button></div>`);
  const read = $('#readBtn');
  read.parentElement!.append(seenBtn);
  // One voice: the inbox and the fan line stop speaking for themselves; the tier line too, once listening (before
  // that it still says why the microphone did not open). The power line monitor's card speaks for itself.
  for (const id of ['#inbox', '#fan', '#relayCount']) $(id)?.setAttribute('aria-live', 'off'); // relaying: the status line only (CUES)
  app.on('listening', (on) => { if (on && warns()) $('#tier')?.setAttribute('aria-live', 'off'); });

  let drawn = '';
  const render = () => {
    const e = shown(log);
    banner.hidden = !e;
    if (!e) return;
    const on = e.to === undefined, heard = e.text !== undefined;
    const words = heard ? esc(e.text!) : on ? esc(onLine(e)).replace(/^([●▲■○]) /, '<span aria-hidden="true">$1</span> ') : `${glyph(e.kind)}${esc(historyLine(e))}`;
    const html = `${icon(e.icon ?? KIND_ICON[e.kind], 20)}${words}`;
    if (drawn !== html) text.innerHTML = drawn = html; // only on a change: readings come many times a second
    read.hidden = !(on || heard) || !canPlay(`alerts.clip.${e.kind}`); // an alert still on, or a message heard once, with a voice to play
    banner.dataset.tier = !(on || heard) ? '' : e.kind === 'AMBER' ? 'AMBER' : e.kind === 'NOISE' || e.kind === 'PUBLIC' ? '' : 'RED';
    banner.dataset.kind = on && !heard ? e.kind : ''; // a hum tier still on: the Listen card below says the same (shell.css)
    const a = e.act ?? ACT[e.kind];
    act.textContent = (on || heard) && a ? doNow(a) : '';
    act.hidden = !act.textContent;
    // RED and a fan stop come back every 30 s: a buzz, or where the phone cannot buzz the flash, with tones if chosen.
    const again = canVibrate() ? 'alerts.when.repeat' : tonesOn() ? 'alerts.when.repeatSound' : 'alerts.when.repeatFlash';
    when.textContent = heard ? t('alerts.when.heard', { time: hm(e.from) }) : e.paused ? t(e.stopped ? 'alerts.when.stopped' : 'alerts.when.paused', { time: hm(e.to!) })
      : !on ? t('alerts.when.ended') : t(e.kind === 'RED' || e.kind === 'FAN' ? again : 'alerts.when.on', { time: hm(e.from) });
  };
  /** After each reading or fan state: the episodes, the cue, the 30 s repeat (buzz, flash and a pulse on the banner). */
  const update = (c: Cue | null) => {
    const now = Date.now();
    step(log, 'RED', tier === 'RED', now);
    step(log, 'AMBER', tier === 'AMBER', now);
    step(log, 'FAN', fan === 'STOPPED', now);
    fire(c);
    if (c?.urgent) last = now;
    const urgent = log.some((e) => e.to === undefined && !e.seen && (e.kind === 'RED' || e.kind === 'FAN'));
    const again = repeatBuzz(tier, fan, !urgent, now - last);
    if (again) {
      rhythm(again);
      flash('RED');
      banner.classList.remove('again');
      void banner.offsetWidth; // restart the pulse
      banner.classList.add('again');
      last = now;
    }
    render();
  };
  read.onclick = () => {
    const e = shown(log);
    if (e) void playClip(`alerts.clip.${e.kind}`, { text: spokenAlert(e.text ?? onLine(e), e.act ?? ACT[e.kind]), asked: true });
  };
  seenBtn.onclick = () => {
    for (const e of log) e.seen = true;
    hush(); // nothing repeats once seen, and a tone still waiting is not played
    // The banner hides with the button tapped in it: focus goes to the open tab, as after a hash change. Always, since
    // Safari does not focus a clicked button, so a check of the focused element would leave VoiceOver on the page.
    document.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus();
    render();
  };

  // A state is said once it has held: flips in a noisy room are not read out one by one. Off the Listen tab only the
  // warnings, a recovery, a pause and listening again (calibrating) are said.
  let saidTier: Tier | undefined, first = false;
  app.on('listening', (on) => (first = on));
  const hold = holder((s) => {
    if (s === 'IDLE') return; // stopped: a state still waiting to be said is dropped, never said after the Stop
    const { line, better } = heldLine(saidTier, s, first);
    if (isTier(s)) saidTier = s;
    first = false;
    if (better || (s !== 'GREEN' && s !== 'NO_HUM') || !$('#screen-listen').hidden) say(line, s === 'RED');
  });
  app.on('reading', (r: Reading) => {
    if (!warns()) return; // the power line monitor (shelter mode): no tier and no warning; its card says what it hears
    const c = tierCue(tier, r.tier);
    tier = r.tier;
    hold(r.tier ?? r.state);
    update(c);
  });
  app.on('fan', (r: FanReading | null) => { const c = fanCue(fan, r?.state); fan = r?.state; update(c); });
  // Into shelter mode: a power warning still on ends, and a state waiting to be said is dropped.
  app.on('profile', () => { if (!warns()) { tier = saidTier = undefined; hold('IDLE'); update(null); } });
  app.on('paused', (p: Paused) => {
    // Nothing is heard while paused: no alert is shown as still on, and none buzzes again.
    tier = fan = saidTier = undefined;
    pause(log, p.at);
    render();
    hold('PAUSED');
    if (document.hidden) void noticeNow(true);
  });
  app.on('resumed', () => void noticeNow(false));
  // Stop listening: as at a pause, nothing is heard after it, so no alert is shown as still on, and a state still
  // waiting to be said is not said. The tier line speaks for itself again (a later Start that fails says why there).
  app.on('listening', (on) => {
    if (on) return;
    tier = fan = saidTier = undefined;
    hush();
    hold('IDLE');
    $('#tier')?.setAttribute('aria-live', 'polite');
    pause(log, Date.now(), true);
    render();
  });

  // The send path's cues (CUES).
  app.on('sent', () => rhythm(CUES.sent.buzz));
  app.on('relaying', (on) => {
    status.innerHTML = on ? `${icon('relay', 16)}<span>${esc(t('alerts.relaying'))}</span>` : '';
    status.hidden = !on;
  });
  app.on('noise', (n: Noise) => {
    step(log, 'NOISE', n.noisy, n.at);
    render();
  });

  const count = () => {
    if (!$('#screen-family').hidden) return;
    badge.innerHTML = `${++unseen}<span class="sr-only">${esc(t('alerts.newCount'))}</span>`;
    badge.hidden = false;
  };
  app.on('arrival', ({ decoded: d, at }: Heard) => {
    fire(arrivalCue(d, at));
    if (d.type === TYPES.NEED) { once(log, 'NEED', arrivalLine(d), 'NEED', at, codeIcon(d)); render(); }
    count();
  });
  // Public alerts: forgeable, so shown on the banner and said, never buzzed; each distinct sending phone is counted, per
  // UTC day (a phone's public member changes daily, so one phone is never counted twice across midnight).
  const phones = new Map<string, Set<number>>();
  app.on('packet', ({ decoded: d, at, own }: Heard) => {
    if (!app.profile.publicAlerts) return; // shelter mode: none until steward keys exist (D-10)
    const key = `${Math.floor(d.minute / 1440)}:${d.type}:${d.payload.code}:${d.payload.level}:${d.payload.sector}`, set = phones.get(key) ?? new Set<number>();
    const c = publicCue(d, Boolean(own), set.size + Number(!set.has(d.payload.member)), at);
    if (!c) return;
    phones.set(key, set.add(d.payload.member));
    fire(c);
    once(log, 'PUBLIC', publicLine(d, set.size), d.type === TYPES.HOLD_WATER ? 'HOLD_WATER' : 'ROUTE', at, codeIcon(d));
    render();
    count();
  });
  mountVoice();
}

/** The Voice section of Settings (#set-voice): urgent alerts read aloud by themselves (app.autoSounds, which setup asks
 *  too; never on a receive-only phone), the phone's own voice (off unless turned on), what the clips are, and Try it,
 *  which plays the voice an alert would have. */
function mountVoice() {
  const slot = document.getElementById('set-voice'), sheet = document.getElementById('settings');
  if (!slot || !sheet) return;
  const h = (key: string) => esc(t(key));
  slot.setAttribute('aria-labelledby', 'set-voice-title');
  slot.innerHTML = `<h3 id="set-voice-title">${h('alerts.voice.title')}</h3>
    <label class="check"><input type="checkbox" id="voiceAuto" aria-describedby="voiceAutoWhy" /> ${h('alerts.voice.auto')}</label>
    <p id="voiceAutoWhy" class="muted"></p>
    <label class="check"><input type="checkbox" id="voiceSpeech" aria-describedby="voiceSpeechWhy" /> ${h('alerts.voice.speech')}</label>
    <p id="voiceSpeechWhy" class="muted"></p>
    <p id="voiceClips" class="muted"></p>
    ${isIphoneWeb() ? `<p class="muted">${h('alerts.voice.iphone')}</p>` : ''}
    <button id="voiceTry" class="readbtn">${icon('voice', 20)}<span>${h('alerts.voice.try')}</span></button>`;
  slot.hidden = false;
  const auto = $<HTMLInputElement>('#voiceAuto', slot), speech = $<HTMLInputElement>('#voiceSpeech', slot);
  const draw = () => {
    const quiet = app.relayMode === 'receive-only', clips = clipList()?.clips ?? [];
    auto.checked = app.autoSounds;
    auto.disabled = quiet;
    $('#voiceAutoWhy', slot).textContent = t(quiet ? 'alerts.voice.receiveOnly' : warns() ? 'alerts.voice.autoWhy' : 'alerts.voice.autoWhyFan');
    speech.checked = speechOn();
    $('#voiceSpeechWhy', slot).textContent = localVoices().length ? t('alerts.voice.speechWhy') : `${t('alerts.voice.speechWhy')} ${t('alerts.voice.noVoice')}`;
    $('#voiceClips', slot).textContent = t(!clips.length ? 'alerts.voice.clipsNone' : clips.every((c) => c.placeholder) ? 'alerts.voice.clips' : 'alerts.voice.clipsReady');
    $('#voiceTry', slot).hidden = !canPlay('alerts.voice.sample');
  };
  draw();
  auto.onchange = () => (app.autoSounds = auto.checked);
  speech.onchange = () => store.set(SPEECH_KEY, speech.checked ? 'on' : null);
  $('#voiceTry', slot).onclick = () => void playClip('alerts.voice.sample', { asked: true });
  // Drawn again as the sheet opens, after a change in it (Pass on is Report's section of the same sheet) and once the
  // browser has loaded its voices.
  new MutationObserver(draw).observe(sheet, { attributeFilter: ['open'] });
  sheet.addEventListener('change', draw);
  globalThis.speechSynthesis?.addEventListener?.('voiceschanged', draw);
}
