// Shared phone services: family keys, one audio context, one microphone stream, one decoder.
// Screens subscribe to events instead of calling each other.
import { createTracker, type Reading } from '../core/tracker/tracker.ts';
import { createDecoder, STALE_MIN, TYPES, type Decoded, type Reject } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { bandDb, decimator, fanBins, openMic, silenceGate } from '../audio/mic.ts';
import { createFanWatch, type FanReading } from '../core/air/fan.ts';
import { createModem } from '../audio/modem.ts';
import { createRelay } from '../core/relay/relay.ts';
import { HEARD_YOU, ON_MY_WAY } from './codebook.ts';
import { hasIosAudio, setAudioType } from '../shared/platform.ts';
import { addGap, readings, type Gap, type PauseWhy } from './gaps.ts';
import { t, time } from './i18n.ts';
import { isProfile, PROFILES, type Profile, type ProfileName } from './profile.ts';
import { createSendQueue, sendMode, SPEAK_LEAD_MS, type Queued } from './send.ts';

/** The page's address: test and trainer seams (`?profile=`, `?memory`, `?bridge=`). */
const query = new URLSearchParams(globalThis.location?.search);

/** The field build (`npm run build:field`): shelter mode only, with no Hollow demo to choose (D-02, D-18). */
export const FIELD = import.meta.env.MODE === 'field';

/** `?memory` (the trainer's phone frames): this page keeps nothing on disk, no `stratum.*` key and no IndexedDB store
 *  (vault.ts); what it keeps lives in this page until it closes. */
export const inMemory = query.has('memory');
const held = new Map<string, string>();

/** Per-device conveniences only; the page works without storage (private window). */
export const store = {
  get: (k: string) => {
    if (inMemory) return held.get(k) ?? null;
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set: (k: string, v: string | null) => {
    if (inMemory) return void (v === null ? held.delete(k) : held.set(k, v));
    try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* not persisted */ }
  },
  /** Every key kept: localStorage's, or this page's own in memory. */
  keys: (): string[] => {
    if (inMemory) return [...held.keys()];
    try { return Object.keys(localStorage); } catch { return []; }
  },
};

export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** A packet heard and authenticated; `own`: one this phone sent, heard back (its own send, or a neighbour's relay).
 *  `label`: SIMULATED when it came over the trainer's bridge, not by sound; absent when heard by sound (LIVE). */
export interface Heard { decoded: Decoded; bytes: Uint8Array; at: number; own?: boolean; label?: 'SIMULATED' }

/** Not checking the hum since `at` (Unix ms): `why` now, `cause`, the reason it stopped, and `heard`, whether sound
 *  kept reaching the app (unset until a block says). */
type Why = Exclude<PauseWhy, 'sending'>; // a close for a send is logged by aired(), never a pause
export interface Paused { at: number; why: Why; cause: Why; heard?: boolean }

/** An own send that has finished playing: its bytes, and when the sound ended (Unix ms). */
export interface Sent { bytes: Uint8Array; at: number }
/** This phone's own packet heard back from a neighbour that passed it on; `hops`: how many phones carried it. */
export interface Echo { heard: Heard; hops: number }
/** A family member's tapped reply to a message ("Heard you", "On my way"); `ref`: the 16-bit reference to that message,
 *  from its sender's member byte and its nonce (codebook.ts `refOf`). A reply never comes as `packet` or `arrival`. */
export interface Reply { heard: Heard; ref: number }
/** Decode rejects in the last minute; `noisy` while they are above the threshold ("channel noisy or under attack"). */
export interface Noise { noisy: boolean; rejects: number; at: number }
/** Whether this phone's own decoder heard its own send while it played; `not-checked` while not listening (or the
 *  check is off), `closed` where the microphone closes for each send (sendMode). Never counted as delivery or as a
 *  relay. */
export interface SelfHeard { bytes: Uint8Array; result: 'heard' | 'not-heard' | 'not-checked' | 'closed' }
/** A report another screen suggests (a codebook code and its value): Report shows it for the user to check and send,
 *  and never sends it by itself; `why` says where it came from. */
export interface Prefill { code: number; value?: number; why: string }
/** A packet typed as a code or scanned (receiveTyped): decoded, with `reply` true for a family member's tapped reply
 *  (HEARD_YOU or ON_MY_WAY), or why it shows nothing: the decoder's reason, `place` for an impossible place, or
 *  `profile` for a public alert this profile does not show (D-10). */
export type Typed = { decoded: Decoded; reply: boolean } | { reject: Reject['reject'] | 'place' | 'profile' };

/** A family member's tapped reply to a message: it answers that message and is never shown as one. */
const isReply = (r: Decoded) => r.type === TYPES.OK && !r.public && (r.payload.code === HEARD_YOU || r.payload.code === ON_MY_WAY);

/** Events every screen can listen to (`app.on`) and emit (`app.emit`). `arrival`: a message from another member of this
 *  family, heard for the first time. `relaying`: true while this phone plays a message it passes on, false after. */
export type AppEvents = {
  reading: Reading; packet: Heard; arrival: Heard; family: KeySet | null; listening: boolean; relayed: Uint8Array;
  fan: FanReading; paused: Paused; resumed: Gap;
  sent: Sent; echo: Echo; reply: Reply; noise: Noise; relaying: boolean; selfheard: SelfHeard; prefill: Prefill;
  /** After a join: whether the family's keys are kept on this phone (false: in memory only, gone at a reload). */
  keysKept: boolean;
  /** What the microphone says about itself (micReport): after each open, when its route or settings change, and once
   *  its real sample rate is measured. */
  mic: MicReport;
  /** The profile now in force (setProfile): the Hollow demo or shelter mode. */
  profile: Profile;
  /** After joining a site (its key set) or leaving it (null): site.ts. */
  site: KeySet | null;
};

/** The Pass on setting, which every automatic sound obeys: `on` passes on messages heard for others, `off` does not,
 *  `receive-only` also never plays a sound on its own. */
export type RelayMode = 'on' | 'off' | 'receive-only';

/** One thing STRATUM keeps on this phone, for the retention registry: the sweep deletes it past its age, the wipe walks
 *  every one, and About lists them. */
export interface StoreSpec {
  /** A localStorage key, a key prefix ending in `*` (`stratum.nick.*`), or `idb:<database>/<store>`. */
  key: string;
  /** What it holds, in plain words. */
  holds: string;
  /** Anything older is deleted; Infinity keeps it until the user leaves the family or wipes the phone. */
  maxAgeMs: number;
  /** Kept by default in the Hollow demo and in shelter mode. */
  on: { hollow: boolean; shelter: boolean };
}

// Every value below is listed in docs/params.md (assumption: true).
const DAY_MS = 86_400_000;
/** After an own send ends, its own decoder still has this long to report hearing it (decoding lags the sound). */
export const SELF_GRACE_MS = 2000;
/** The self-hear check exists. Set false if the device runs (FT-09) show false "did not hear" results: no line is shown
 *  and Settings hides its switch. */
export const SELF_HEAR_CHECK = true;
/** Decode rejects in a minute (other families' packets not counted) from which the channel counts as noisy. */
export const NOISE_REJECTS = 5, NOISE_WINDOW_MS = 60_000;
/** The heard-packet log keeps a week, and at most this many rows so it never fills the phone's storage. */
export const LOG_MAX_AGE_MS = 7 * DAY_MS, LOG_MAX_ROWS = 5000;
/** The tone of `playCue`: above the fan band (150 to 1,700 Hz) and the hum, below the packets (from 1,875 Hz), so a cue
 *  heard by a neighbour's phone is never read as hum, fan or a message. */
export const CUE_HZ = 1780;
/** The `name` of the error a reopen of the microphone throws when the browser refuses it although an earlier open in
 *  this session worked (iOS before 27.2, after its audio service reset): a DOMException, as `ReloadError` is
 *  (src/audio/mic.ts). Thrown by the reopen path (3iA.5); Listen words it (3iB.3). */
export const NOT_ALLOWED_AFTER_OPEN = 'NotAllowedAfterOpen';
/** A sound that has not ended this long after its length is given up (silenced, its send not sent): a context the
 *  system stopped never says it ended, and the microphone, closed for it on an iPhone, must not wait for ever. */
export const END_SLACK_MS = 2000;
/** A reopen of the microphone that has not opened in this long is given up: listening shows PAUSED (microphone
 *  stopped) and Resume tries again; the late microphone, if it opens, is closed at once. */
export const REOPEN_MS = 5000;
/** After this phone's own sound ends (a packet, or a clip played inside quiet()), tracker readings wait this long: the
 *  sound is loud and still fills the tracker's window. */
export const QUIET_TAIL_MS = 2500;
/** After the microphone opens again from a sound, the fan watch waits this long: the analyser's window fills first. */
export const FAN_SETTLE_MS = 1000;
/** Samples that arrive in the first RATE_SETTLE_MS of a run are not counted (blocks queued at start-up come in a
 *  burst); RATE_CHECK_MS later, those counted are compared with the context's sample rate, and a mismatch over
 *  RATE_TOLERANCE is a warning in micReport (the hum and messages would be read at the wrong pitch). Over 30 s, 100 ms
 *  of late or bunched blocks is 0.3%. */
export const RATE_SETTLE_MS = 1000, RATE_CHECK_MS = 30_000, RATE_TOLERANCE = 0.01;
/** A microphone that names itself as Bluetooth: the phone then hears and plays through it. Not "headset", which wired
 *  and USB microphones also say. */
export const BLUETOOTH = /bluetooth|airpods|beats|buds|hands-?free/i;

/** Whether this page may compile WebAssembly (an empty module): its CSP allows it with 'wasm-unsafe-eval', which iOS
 *  understands from 16. */
const wasmAllowed = () => {
  try { return new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])) instanceof WebAssembly.Module; } catch { return false; }
};

/** Starts `node` (`start`) and resolves when it has played to its end, `seconds` from now. One that has not ended
 *  END_SLACK_MS after that is silenced and rejected. */
function played(node: AudioScheduledSourceNode, seconds: number, start: () => void) {
  return new Promise<void>((ok, no) => {
    const late = setTimeout(() => { node.onended = null; node.disconnect(); no(new Error(t('report.stuck'))); }, seconds * 1000 + END_SLACK_MS);
    node.onended = () => { clearTimeout(late); ok(); };
    try { start(); } catch (e) { clearTimeout(late); no(e); }
  });
}

/** What the open microphone says about itself, for the micinfo line and the head of each CSV: the capture settings
 *  (echo cancellation, sample rate), the constraints the browser supports, the track's label (a Bluetooth headset names
 *  itself), the audio context's sample rate and the rate samples really arrive at (null until measured), and warnings
 *  in plain words. Null settings and an empty label: no microphone open. */
export interface MicReport {
  settings: MediaTrackSettings | null;
  supported: MediaTrackSupportedConstraints | null;
  label: string;
  contextRate: number | null;
  measuredRate: number | null;
  warnings: string[];
}

const OLD_PASS_ON = 'stratum.relay', PASS_ON = 'stratum.passon', SELF_HEAR = 'stratum.selfhear', LOG = 'stratum.heardlog', LOG_KEEP = 'stratum.heardlog.keep', SECRET = 'stratum.secret';
const PROFILE = 'stratum.profile', HIGH_RISK = 'stratum.highrisk', AUTO_SOUNDS = 'stratum.autosounds';
const LOG_ON = { hollow: true, shelter: false }; // the heard-packet log: kept by default in the Hollow, off by default in shelter mode
const BOTH = { hollow: true, shelter: true };
/** The stores the send path and the app's own settings keep, for the retention registry; `holds` is a catalogue key. */
export const SEND_STORES: StoreSpec[] = [
  { key: PASS_ON, holds: 'report.holdsPassOn', maxAgeMs: Infinity, on: BOTH },
  { key: OLD_PASS_ON, holds: 'report.holdsOldPassOn', maxAgeMs: 0, on: { hollow: false, shelter: false } },
  { key: SELF_HEAR, holds: 'report.holdsSelfHear', maxAgeMs: Infinity, on: BOTH },
  { key: LOG, holds: 'report.holdsLog', maxAgeMs: LOG_MAX_AGE_MS, on: LOG_ON },
  { key: LOG_KEEP, holds: 'report.holdsLogKeep', maxAgeMs: Infinity, on: BOTH },
  { key: SECRET, holds: 'report.holdsSecret', maxAgeMs: Infinity, on: BOTH },
  { key: PROFILE, holds: 'shell.holdsProfile', maxAgeMs: Infinity, on: BOTH },
  { key: HIGH_RISK, holds: 'report.holdsHighRisk', maxAgeMs: Infinity, on: BOTH },
  { key: AUTO_SOUNDS, holds: 'report.holdsAutoSounds', maxAgeMs: Infinity, on: BOTH },
];
/** The profile a page opens in: the field build's shelter mode, else `?profile=`, else the one chosen at first open
 *  (phone.ts), else the Hollow. */
const startProfile = (): ProfileName => {
  if (FIELD) return 'shelter';
  const asked = query.get('profile'), kept = store.get(PROFILE);
  return isProfile(asked) ? asked : isProfile(kept) ? kept : 'hollow';
};

/** A packet's identity: every byte but the hop count (byte 16), the one byte a relay changes. */
export const packetId = (b: Uint8Array) => Array.from(b, (v, i) => (i === 16 ? 0 : v)).join('.');

/** An own send: the hops it left with, and when it started and stopped playing (Unix ms; `to` is Infinity while on air). */
export interface Mine { hops: number; from: number; to: number; heard: boolean }

/** How an own packet heard back at `at` with `hops` left counts: `echo` when a neighbour passed it on (fewer hops left
 *  than it was sent with), `self` when this phone's own decoder heard it while it played or just after, else null (a
 *  late reflection). Hearing itself is never counted as a relay or as delivery. */
export function ownHeard(m: Mine, hops: number, at: number): 'echo' | 'self' | null {
  if (hops < m.hops) return 'echo';
  return at >= m.from && at <= m.to + SELF_GRACE_MS ? 'self' : null;
}

/** The member number for public packets on UTC day `day`: the first byte of HMAC-SHA-256(device secret, day), so it is
 *  stable for a day and a phone's public messages cannot be linked across days by their number. */
export async function dailyMember(secret: Uint8Array<ArrayBuffer>, day: number) {
  const k = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new Uint8Array([day >>> 24, (day >>> 16) & 255, (day >>> 8) & 255, day & 255])))[0];
}

/** Whether `rejects` (Unix ms) hold enough in the minute before `now` to call the channel noisy or under attack. */
export const noisy = (rejects: readonly number[], now: number) => rejects.filter((t) => t > now - NOISE_WINDOW_MS).length >= NOISE_REJECTS;

/** One heard packet: Unix ms, type (byte 0, low four bits), key set ('family', 'site', 'public', or '' when rejected), hops
 *  byte, reject reason (or ''). Nothing of another family's message. */
export type LogRow = [number, number, string, number, string];
const TYPE_NAME = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
/** The rows younger than LOG_MAX_AGE_MS at `now`, the newest LOG_MAX_ROWS of them. */
export const freshRows = (rows: readonly LogRow[], now: number) => rows.filter((r) => r[0] > now - LOG_MAX_AGE_MS).slice(-LOG_MAX_ROWS);
/** The log as CSV for a device report: `time,type,key_set,hops,reject`, times in UTC (ISO 8601). */
export const heardCsv = (rows: readonly LogRow[], now: number) =>
  'time,type,key_set,hops,reject\n' + freshRows(rows, now).map(([at, type, keys, hops, why]) => `${new Date(at).toISOString()},${TYPE_NAME[type] ?? type},${keys},${hops},${why}\n`).join('');

/** A packet in the queue, with what its sender is told. */
interface OnAir extends Queued {
  ok: () => void;
  no: (e: unknown) => void;
  waiting?: (ahead: number) => void;
  starting?: () => unknown;
  ahead?: number;
}

/** The tracker's setting (TRACK-002): nominal grid frequency, harmonic and band half-width, in Hz. */
export interface TrackerSetting { f0: number; h: number; w: number }

class App extends EventTarget {
  private prof: Profile = PROFILES[startProfile()];
  /** The profile in force: the Hollow demo (today's app, the default) or shelter mode; `?profile=` picks it at load,
   *  else the one kept on the phone. The field build has shelter mode only. */
  get profile() { return this.prof; }
  /** Switches profile for this page (not kept: phone.ts keeps a choice and reloads): its tracker setting applies (at
   *  the next block while listening) and screens hear `profile`. The field build stays in shelter mode. */
  setProfile(name: ProfileName) {
    this.prof = PROFILES[FIELD ? 'shelter' : name];
    this.trackerConfig = { ...this.prof.listen };
    this.emit('profile', this.prof);
  }
  /** Keeps `name` as the profile this phone opens in (the first open, or Settings); it applies from the next load. */
  keepProfile(name: ProfileName) { store.set(PROFILE, name); }
  /** Whether a registered store is kept by default in this profile (StoreSpec.on); one the registry does not know is
   *  kept, as before profiles (vault.test.ts fails on an unregistered key). A user's own choice, where there is one,
   *  comes first. In high-risk mode no log is kept (a store with a maximum age), whatever the profile says. */
  keptByDefault(key: string) {
    const s = this.stores.get(key);
    if (s && this.highRisk && Number.isFinite(s.maxAgeMs)) return false;
    return s?.on[this.prof.name] ?? true;
  }

  /** High-risk mode (D-26; vault.ts setHighRisk turns it on and off): receive-only to start with, every send held for
   *  1 s or pressed twice (send.ts holdToSend), and no log kept. */
  get highRisk() { return store.get(HIGH_RISK) === 'on'; }

  /** A source label as this profile says it: the label word in the Hollow, where it shows as a chip (LIVE, REPLAY,
   *  SIMULATED), plain words in shelter mode (D-03: "measured on this phone"). The rule is the same in both. */
  labelText(label: 'LIVE' | 'REPLAY' | 'SIMULATED') {
    return this.prof.fiction ? label : t(`shell.label.${label}`);
  }

  private tracking: TrackerSetting = { ...this.prof.listen };
  /** The tracker's setting, the profile's on a fresh start: the power line monitor sets 50 or 60 Hz and the harmonic.
   *  Assign a new object to change it; while listening, the tracker starts again with it at the next block (calibration
   *  restarts). Throws a RangeError, changing nothing, for a band narrower than TRACK-002 allows. */
  get trackerConfig(): Readonly<TrackerSetting> { return this.tracking; }
  set trackerConfig(c: TrackerSetting) {
    createTracker({ sampleRate: 8000, label: 'LIVE', ...c }); // throws for a band TRACK-002 refuses
    this.tracking = c;
  }

  private keys: KeySet | null = null;
  /** This phone's family key set; a new one (join, leave, restored by the vault) rebuilds the decoders at their next use. */
  get family() { return this.keys; }
  set family(k: KeySet | null) { this.keys = k; this.decode = this.typedDecode = null; }
  familyWords: string | null = null;
  private siteSet: KeySet | null = null;
  /** The site's key set, id `site` (D-25 (a), SITE-003), beside the family's: joined in setup (site.ts) and kept by
   *  the vault, never sent. A NEED sent with it reaches shelter staff; a phone with none behaves as before. */
  get site() { return this.siteSet; }
  set site(k: KeySet | null) { this.siteSet = k; this.decode = this.typedDecode = null; }
  member =Number(store.get('stratum.member') ?? (store.set('stratum.member', String(random(1)[0])), store.get('stratum.member') ?? random(1)[0]));
  listening = false;
  /** Fan-band readings a second while listening (Pocket mode sets 4); read at every reading, so a change while
   *  listening applies from the next one. */
  fanHz = 10;
  /** The place chosen on the Report tab, kept here so it works without storage; storage only carries it across reloads. */
  place = { level: store.get('stratum.level') ?? '', sector: store.get('stratum.sector') ?? '' };
  lastReading: Reading | null = null;
  /** Set while listening but not checking the hum: the page is hidden, the microphone is silenced (2 s of digital
   *  silence, or muted) or stopped, or the audio is interrupted. */
  paused: Paused | null = null;
  private silent = false;
  private mic: Awaited<ReturnType<typeof openMic>> | null = null;
  /** Opens the microphone again: after a pause (Resume), or `afterSound`, once this phone has played a sound with it
   *  closed (sendMode). One reopen at a time; it rejects after REOPEN_MS. */
  private reopen: ((afterSound?: boolean) => Promise<void>) | null = null;
  /** Why the reopen after a sound failed (refused, or too slow), for Listen to word; null once a microphone opens. */
  reopenError: unknown = null;
  private ctx: AudioContext | null = null;
  private modem: Promise<Awaited<ReturnType<typeof createModem>>> | null = null; // shared, so a second caller waits for the first load
  private decode: ReturnType<typeof createDecoder> | null = null;
  /** Typed packets' own decoder (receiveTyped): its own seen-set, so a packet typed first is still new when heard. */
  private typedDecode: ReturnType<typeof createDecoder> | null = null;
  /** Packets passed on from a typed code (passOn), by packetId, to when their hearings stop being dropped (Unix ms). */
  private passed = new Map<string, number>();
  private queue?: ReturnType<typeof createSendQueue<OnAir>>; // made at the first send (send.ts imports this module)
  private onAir: OnAir | null = null; // the packet whose turn it is
  private air: Promise<unknown> = Promise.resolve(); // the sound playing now: packets and cues play one at a time
  private closedAt = 0; // while the microphone is closed for a sound (sendMode): since when (Unix ms)
  private opened = false; // the microphone opened once in this session
  private rate: number | null = null; // samples a second really received, measured RATE_CHECK_MS into listening
  private quietUntil = 0; // tracker readings are ignored while this phone transmits
  private holds = 0; // quiet() calls not settled yet: no reading is passed on and no queued packet starts
  private mode: RelayMode = store.get(PASS_ON) === 'on' ? 'on' : store.get(PASS_ON) === 'receive-only' ? 'receive-only' : this.prof.relay;
  private relay = createRelay(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
  private pending = new Map<string, ReturnType<typeof setTimeout>>();
  private mine = new Map<string, Mine>(); // the latest own sends, by packetId, for the echo and self-hear rules
  private rejects: number[] = []; // decode rejects in the last minute, for channel health
  private noise = false;
  private noiseCheck?: ReturnType<typeof setTimeout>;
  private unlisten?: () => void; // closes what listen() opened
  private log: LogRow[] | null = null; // the heard-packet log, read from storage at the first hearing
  private secret?: Uint8Array<ArrayBuffer>;
  private bridge: BroadcastChannel | null = null;

  /** The trainer's SIMULATED bridge (`?bridge=<name>`): joins the in-page channel `name`, or leaves it (null). While
   *  joined this app plays no sound at all and takes no packet by sound: each packet it would play goes to the other app
   *  instances on the channel, which hear it labelled SIMULATED; cues and clips are dropped. */
  bridgeTo(name: string | null) {
    this.bridge?.close();
    this.bridge = name === null ? null : new BroadcastChannel(`stratum-bridge-${name}`);
    if (this.bridge) this.bridge.onmessage = (e: MessageEvent<Uint8Array>) => void this.receive(new Uint8Array(e.data), 'SIMULATED');
  }
  /** The label on every line about packets this page heard or passed on: SIMULATED on the bridge, else LIVE. */
  get heardLabel(): 'LIVE' | 'SIMULATED' { return this.bridge ? 'SIMULATED' : 'LIVE'; }

  on<K extends keyof AppEvents>(type: K, fn: (v: AppEvents[K]) => void) {
    this.addEventListener(type, (e) => fn((e as CustomEvent<AppEvents[K]>).detail));
  }
  emit<K extends keyof AppEvents>(type: K, detail: AppEvents[K]) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  /** The Pass on setting, which every automatic sound obeys (off on a fresh phone). */
  get relayMode() { return this.mode; }
  /** Passing on packets heard for others (problems 7 and 8): Pass on is `on`. */
  get relaying() { return this.mode === 'on'; }
  set relaying(on: boolean) { this.setRelayMode(on ? 'on' : 'off'); }

  /** Sets the Pass on mode; any other mode than `on` also drops the relays waiting their turn. */
  setRelayMode(mode: RelayMode) {
    this.mode = mode;
    store.set(PASS_ON, mode === 'off' ? null : mode);
    if (mode === 'on') return;
    for (const [id, timer] of this.pending) { clearTimeout(timer); this.pending.delete(id); }
  }

  /** Whether this phone checks that it heard its own send (on unless turned off in Settings). */
  get selfHear() { return store.get(SELF_HEAR) !== 'off'; }
  set selfHear(on: boolean) { store.set(SELF_HEAR, on ? null : 'off'); }

  /** Whether the heard-packet log is kept: the user's choice, else the profile's default (on in the Hollow, off in
   *  shelter); never in high-risk mode. */
  get keepLog() { return !this.highRisk && (store.get(LOG_KEEP) ?? (this.keptByDefault(LOG) ? 'on' : 'off')) === 'on'; }
  set keepLog(on: boolean) {
    store.set(LOG_KEEP, on ? 'on' : 'off');
    if (!on) { this.log = []; store.set(LOG, null); } // off keeps nothing
  }

  private rows() {
    if (!this.log) try { this.log = JSON.parse(store.get(LOG) ?? '[]'); } catch { this.log = []; }
    return this.log!;
  }

  /** The heard-packet log as CSV for device reports (time, type, key set, hops, reject reason; no other family's
   *  contents), the last 7 days. */
  exportHeardLog() {
    return heardCsv(this.rows(), Date.now());
  }

  /** Today's member number for public packets (the family keeps the stable `member`). */
  async publicMember(now = Date.now()) {
    if (!this.secret) {
      const hex = store.get(SECRET);
      this.secret = hex && /^[0-9a-f]{32}$/.test(hex) ? Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16)) : random(16);
      store.set(SECRET, Array.from(this.secret, (v) => v.toString(16).padStart(2, '0')).join(''));
    }
    return dailyMember(this.secret, Math.floor(now / DAY_MS));
  }

  /** Every store STRATUM keeps on this phone, by key (`registerStore`). */
  readonly stores = new Map<string, StoreSpec>();
  /** Adds a store to the registry, or replaces the one with the same key. */
  registerStore(s: StoreSpec) {
    this.stores.set(s.key, s);
  }

  /** Removes everything STRATUM keeps on this phone, walking `stores`; the offline copy stays. The vault sets it. */
  burn: () => Promise<void> = () => Promise.reject(new Error('The wipe is not built yet.'));

  /** Restores this phone's family keys at start. Until the vault keeps keys at rest, from the words saved here. */
  loadVaultKeys: () => Promise<void> = async () => {
    const words = store.get('stratum.words');
    if (words) await this.join(words);
  };

  /** Joins a family by its six words; returns an error message, or null on success. */
  async join(words: string): Promise<string | null> {
    const k = await deriveKeys(words, 'family');
    if ('error' in k) return k.error === 'word-count' ? t('family.wordCount') : t('family.notAWord', { word: k.word });
    this.family = k;
    this.familyWords = words.normalize('NFKD').toLowerCase().trim().split(/\s+/).join(' ');
    this.emit('family', k); // the vault keeps the keys, and the words only if the user chose to
    return null;
  }

  leave() {
    store.set('stratum.words', null);
    this.family = null;
    this.familyWords = null;
    this.emit('family', null);
  }

  /** Must first be called from a tap: browsers allow sound only after a user gesture. */
  async audio() {
    if (!this.ctx) {
      if (typeof AudioContext !== 'function') throw new Error(t('report.tooOld')); // iOS before 14.5 has only a prefixed one
      this.ctx = new AudioContext();
      // Below iOS 16 the page's CSP cannot allow WebAssembly ('wasm-unsafe-eval'), so ggwave never loads: say so.
      this.modem = createModem(this.ctx.sampleRate).catch((e) => { throw wasmAllowed() ? e : new Error(t('report.tooOld')); });
    }
    // Asked inside the tap, before any await: iOS starts a context only from the gesture itself (the modem loads first).
    const resumed = this.ctx.resume();
    resumed.catch(() => {}); // a failure is reported by the race below, not as an unhandled rejection meanwhile
    const modem = await this.modem!;
    // A blocked audio context never resumes: give up instead of waiting forever.
    await Promise.race([resumed, new Promise((_, no) => setTimeout(no, 5000, new Error(t('report.blocked'))))]);
    return { ctx: this.ctx, modem };
  }

  /** Opens the microphone once; feeds the tracker (8 kHz copy), the packet decoder and the fan watch. Returns the mic settings. */
  async listen() {
    const { ctx, modem } = await this.audio();
    const dec = decimator(ctx.sampleRate);
    let setting = this.trackerConfig, tracker = createTracker({ sampleRate: dec.rate, label: 'LIVE', ...setting });
    const analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 });
    let gate = silenceGate(ctx.sampleRate);
    // Set by a pause, or by a close for a sound (`planned`): the tracker and the fan watch start again after it. After a
    // planned close the tracker keeps its tier (TRACK-011) and its skipped readings are held back (`hold`), so a tier
    // is never shown as lost and found around a send.
    let gap = false, planned = false, hold = false, fanGap = false, fanFrom = 0;
    let first = 0, since = 0, counted = 0; // the first block of an unbroken run, the first counted one, samples since
    const done = new AbortController(); // ends with this listening: a Stop and Start never leaves the old one hearing pauses
    this.addEventListener('paused', () => { gap = fanGap = true; planned = hold = false; first = since = counted = 0; }, { signal: done.signal }); // also when no blocks arrive (audio interrupted)
    const onBlock = (x: Float32Array) => {
      readings.block(x); // the readings log counts every block, and the all-silent ones (3iB.4)
      if (this.rate === null && !this.paused) { // the rate the samples really come at, against the one the context reports;
        // counted only while heard: the time a pause lasts (blocks stalled, or a test's clock jump) is not a slow microphone
        const now = performance.now();
        first ||= now;
        if (now - first >= RATE_SETTLE_MS) {
          if (!since) since = now;
          else counted += x.length;
          if (now - since >= RATE_CHECK_MS) {
            this.rate = (counted * 1000) / (now - since);
            this.emit('mic', this.micReport());
          }
        }
      }
      // Packets are decoded even while paused: a hidden page that still gets sound (a laptop, some phones) still
      // receives and passes on messages, which is useful. Only the hum and the fan wait for the page to be heard and seen.
      for (const bytes of modem.receive(x)) if (!this.bridge) void this.receive(bytes); // on the bridge, heard only over it
      let pass = gate.push(x);
      this.silent = gate.silent;
      this.checkPause();
      const p = this.paused;
      if (p) {
        // Heard only while hidden with sound throughout (a laptop); any silence, or another reason, means nothing was.
        if (gate.silent) p.heard = false;
        else if (pass.length && p.heard !== false) p.heard = true;
        return void (gap = true); // not fed to the tracker: a pause is not a reading
      }
      if (setting !== this.trackerConfig) { // a new setting (the power line monitor): start again with it
        tracker = createTracker({ sampleRate: dec.rate, label: 'LIVE', ...(setting = this.trackerConfig) });
        hold = false;
      }
      if (gap) {
        tracker.gap(planned); // TRACK-011: a planned close keeps the tier
        gate = silenceGate(ctx.sampleRate); // silence it held from the pause belongs to the pause: never fed
        pass = pass.includes(x) ? [x] : [];
        gap = planned = false;
      }
      for (const b of pass) {
        // The readings the tracker skips after a planned close (LIVE, no tier) are held back: the kept tier comes next.
        const rs = tracker.push(dec.push(b)).filter((r) => !(hold && r.state === 'LIVE' && !r.tier));
        if (rs.length) hold = false;
        if (rs.length && performance.now() > this.quietUntil && !this.holds) {
          this.lastReading = rs[rs.length - 1];
          this.emit('reading', this.lastReading);
        }
      }
    };
    let attempt = 0; // the newest open; an older one (given up, or outlived by a Stop) closes its microphone on arrival
    const open = async () => {
      const mine = ++attempt;
      let mic: Awaited<ReturnType<typeof openMic>>;
      try {
        mic = await openMic(ctx, onBlock, analyser);
      } catch (e) {
        // iOS before 27.2 can refuse the microphone for good after its audio service reset, although it was allowed and
        // open earlier in this session: then "permission refused" would send the user to settings that are right.
        throw this.opened && hasIosAudio() && (e as Error).name === 'NotAllowedError' ? new DOMException(t('listen.mic.afterOpen'), NOT_ALLOWED_AFTER_OPEN) : e;
      }
      if (done.signal.aborted || mine !== attempt) return mic.close(); // stopped, or given up, while it opened
      this.mic = mic;
      this.opened = true;
      this.reopenError = null;
      first = since = counted = 0;
      const track = mic.track;
      track.onmute = track.onunmute = track.onended = () => this.checkPause();
      track.addEventListener('configurationchange', () => this.emit('mic', this.micReport())); // Safari: a new route or echo mode
      this.emit('mic', this.micReport());
    };
    // Where the microphone closes for each sound, it opens only between sounds: WebKit starts no capture while a sound
    // plays as `playback`, and a send that started while it opened would find it not yet listening and leave it open.
    await (sendMode() !== 'open' ? this.take(open) : open());
    let reopening: Promise<void> | null = null;
    this.reopen = (afterSound = false) => {
      this.mic?.close();
      gap = true; // nothing was heard while it was closed: the tracker's next window starts after it
      if (afterSound) { planned = hold = true; fanFrom = performance.now() + FAN_SETTLE_MS; }
      const p: Promise<void> = reopening ?? (reopening = open().finally(() => { if (reopening === p) reopening = null; }));
      let late: ReturnType<typeof setTimeout> | undefined;
      const slow = new Promise<never>((_, no) => (late = setTimeout(() => {
        attempt++; // the open still running closes its microphone when it comes
        if (reopening === p) reopening = null;
        no(new Error(t('listen.mic.busy')));
      }, REOPEN_MS)));
      return Promise.race([p, slow]).finally(() => clearTimeout(late));
    };
    ctx.onstatechange = () => this.checkPause();
    const visible = () => this.checkPause();
    document.addEventListener('visibilitychange', visible);
    // Fan watch (problem 1, air): the fan-band level fanHz times a second, on the audio clock; it waits while paused,
    // and for FAN_SETTLE_MS after a planned close. Each reading sets the next, so a new fanHz applies from the next one.
    const bins = fanBins(ctx.sampleRate, analyser.fftSize), spectrum = new Float32Array(analyser.frequencyBinCount);
    let fan = createFanWatch({ label: 'LIVE' });
    let fanTimer: ReturnType<typeof setTimeout>;
    const fanTick = () => {
      fanTimer = setTimeout(fanTick, 1000 / this.fanHz); // first: a reading that throws still leaves the next one set
      if (this.paused || this.closedAt || performance.now() < fanFrom) return;
      if (fanGap) fan = createFanWatch({ label: 'LIVE' }); // a pause breaks the run: learn the fan again
      fanGap = false;
      analyser.getFloatFrequencyData(spectrum);
      const r = fan.push(ctx.currentTime, bandDb(spectrum, bins)); // null on digital silence; 2 s of it pauses listening
      if (r) this.emit('fan', r);
    };
    fanTimer = setTimeout(fanTick, 1000 / this.fanHz);
    this.unlisten = () => {
      done.abort();
      clearTimeout(fanTimer);
      document.removeEventListener('visibilitychange', visible);
      ctx.onstatechange = null;
      this.mic?.close();
      this.mic = this.reopen = null;
      this.rate = null;
    };
    this.listening = true;
    this.emit('listening', true);
    return this.mic!.track.getSettings();
  }

  /** What the microphone open now reports (see MicReport), with a warning when it is a Bluetooth or headset microphone
   *  or when its samples come at another rate than the context says. */
  micReport(): MicReport {
    const track = this.mic?.track, label = track?.label ?? '', contextRate = this.ctx?.sampleRate ?? null, rate = this.rate;
    const warnings: string[] = [];
    if (BLUETOOTH.test(label)) warnings.push(t('listen.mic.bluetooth'));
    if (rate !== null && contextRate && Math.abs(rate - contextRate) > contextRate * RATE_TOLERANCE) {
      warnings.push(t('listen.mic.rate', { measured: Math.round(rate), expected: contextRate, label: this.labelText('LIVE') }));
    }
    return {
      settings: track?.getSettings() ?? null,
      supported: navigator.mediaDevices?.getSupportedConstraints() ?? null,
      label,
      contextRate,
      measuredRate: rate,
      warnings,
    };
  }

  /** Plays a buzz rhythm (`pattern`: ms on, off, on, ... as `navigator.vibrate` takes) as a tone at CUE_HZ, for a phone
   *  that cannot buzz; resolves when it ends. It waits its turn with the packets and plays as they do (`aired`), if
   *  `still()` holds when its turn comes (Seen or Stop since drops it) and the page is not hidden (hiddenClosed). */
  async playCue(pattern: readonly number[], still: () => boolean = () => true) {
    if (this.bridge) return;
    const { ctx } = await this.audio();
    return this.take(async () => (!still() || this.hiddenClosed ? undefined : this.aired(async () => {
      const tone = new OscillatorNode(ctx, { frequency: CUE_HZ }), level = new GainNode(ctx, { gain: 0 });
      tone.connect(level).connect(ctx.destination);
      const from = ctx.currentTime;
      let at = from;
      pattern.forEach((ms, i) => {
        if (i % 2 === 0) { // a 5 ms ramp each way: no click at the edges
          level.gain.setTargetAtTime(0.5, at, 0.005);
          level.gain.setTargetAtTime(0, at + ms / 1000, 0.005);
        }
        at += ms / 1000;
      });
      try {
        await played(tone, at - from + 0.05, () => { tone.start(); tone.stop(at + 0.05); });
      } finally {
        tone.disconnect();
      }
    })));
  }

  /** Whether a sound the user did not tap for may play (a clip or a spoken alert on its own): the user's choice (setup
   *  asks it), else the profile's default (off in shelter mode); never on a receive-only phone (rule 10). */
  get autoSounds() {
    const own = store.get(AUTO_SOUNDS);
    return this.mode !== 'receive-only' && (own === null ? this.prof.autoSounds : own === 'on');
  }
  set autoSounds(on: boolean) { store.set(AUTO_SOUNDS, on ? 'on' : 'off'); }

  /** Holds the tracker's readings and the send queue while `p` runs (a voice clip): no reading is passed on and no
   *  queued packet starts until it settles, then readings wait QUIET_TAIL_MS more, as after a send. A packet already on
   *  air plays to its end. Returns `p`. */
  quiet<T>(p: Promise<T>): Promise<T> {
    this.holds++;
    const done = () => {
      this.holds--;
      this.quietUntil = Math.max(this.quietUntil, performance.now() + QUIET_TAIL_MS);
      void this.pump();
    };
    p.then(done, done);
    return p;
  }

  /** Plays a recorded clip, decoded by the caller in this phone's audio context (`(await app.audio()).ctx`), on the one
   *  sound chain packets and cues use (`take`, then `aired`: on an iPhone the microphone closes around it and it plays
   *  as `playback`), inside quiet(). `auto`: a clip the user did not tap for (the first play on an alert), which plays
   *  only while autoSounds allows (rule 10). `still` as playCue. Resolves true once played, false when it was not. */
  async playBuffer(buf: AudioBuffer, o: { auto?: boolean; still?: () => boolean } = {}) {
    if (this.bridge || (o.auto && !this.autoSounds)) return false;
    const { ctx } = await this.audio();
    let done = false;
    await this.quiet(this.take(async () => {
      if (!(o.still?.() ?? true) || this.hiddenClosed) return;
      await this.aired(async () => {
        const src = new AudioBufferSourceNode(ctx, { buffer: buf });
        src.connect(ctx.destination);
        try { await played(src, buf.duration, () => src.start()); } finally { src.disconnect(); }
      });
      done = true;
    }));
    return done;
  }

  /** One sound on air at a time: packets (pump) and cues wait their turn here, in the order they came. */
  private take<T>(job: () => Promise<T>) {
    const p = this.air.then(job);
    this.air = p.catch(() => {});
    return p;
  }

  /** Plays `sound` as the send mode says (send.ts). Closed (an iPhone): the microphone closes, the session plays as
   *  `playback` (meant to play at full level from the loudspeaker and through Silent mode, iOS 17 and later; not yet
   *  tested on an iPhone), the sound plays to its end, then the session goes back to `auto` and the microphone opens
   *  again, whatever the sound did. The close is logged as `sending`, never shown as PAUSED or a gap; a reopen the
   *  browser refuses, or that does not open in REOPEN_MS, leaves listening PAUSED, with why in `reopenError`. */
  private async aired(sound: () => Promise<void>) {
    const mode = sendMode();
    if (mode === 'open') return sound();
    const reopen = this.listening ? this.reopen : null, paused = this.paused;
    if (reopen) {
      this.closedAt = Date.now();
      this.mic?.close();
      readings.state('SENDING');
    }
    if (mode === 'closed-playback') setAudioType('playback');
    try {
      await sound();
    } finally {
      if (mode === 'closed-playback') setAudioType('auto');
      if (reopen) {
        if (this.listening && this.reopen === reopen) { // not stopped meanwhile
          try { await reopen(true); } catch (e) { this.reopenError = e; } // the closed track stays: checkPause says PAUSED
          readings.state('LISTENING');
          if (!paused) addGap({ from: this.closedAt, to: Date.now(), why: 'sending', heard: false });
        }
        this.closedAt = 0;
        this.checkPause();
      }
    }
  }

  /** From a tap on Stop listening: closes the microphone and ends the fan watch; no hum, fan or message is heard
   *  until Start. */
  async stop() {
    if (!this.listening) return;
    this.listening = false;
    this.unlisten?.();
    this.paused = this.lastReading = null;
    this.rejects = []; // nothing is heard after Stop: the channel is not noisy any more
    this.checkNoise(Date.now());
    this.emit('listening', false);
  }

  /** From a tap on Resume listening: starts the sound again and, if still paused, opens the microphone again. */
  async resume() {
    await this.audio();
    const again = async () => {
      this.checkPause();
      try {
        if (this.paused) await this.reopen?.(); // a failed open leaves the old track ended: still PAUSED, with that reason
      } finally {
        this.checkPause();
      }
    };
    return sendMode() !== 'open' ? this.take(again) : again(); // as in listen(): opened only between sounds
  }

  /** A sound nobody tapped for, on a page that is hidden while it listens with the microphone closed for each sound:
   *  iOS opens no microphone from the background, so the sound would end listening. None starts then. */
  private get hiddenClosed() { return sendMode() !== 'open' && this.listening && document.hidden; }

  /** Pauses while the page is hidden, the microphone is silenced or stopped, or the audio is interrupted; on hearing again, reports the gap. */
  private checkPause() {
    if (!this.listening || this.closedAt) return; // a microphone closed for a send is not a pause
    const t = this.mic?.track;
    const why: Why | null = document.hidden ? 'hidden' : t?.readyState === 'ended' ? 'ended'
      : this.ctx?.state !== 'running' ? 'audio' : t?.muted || this.silent ? 'silent' : null;
    const p = this.paused;
    if (why && why !== p?.why) {
      this.paused = { at: p?.at ?? Date.now(), why, cause: p?.cause ?? why, heard: why === 'hidden' ? p?.heard : false };
      this.lastReading = null; // stale: nothing may read it as the tier now
      this.emit('paused', this.paused);
    } else if (!why && p) {
      this.paused = null;
      this.emit('resumed', { from: p.at, to: Date.now(), why: p.cause, heard: p.heard === true });
    }
  }

  /** Every heard packet goes through here (not private: the ?test seam in phone.ts feeds it bytes, as the modem does,
   *  and the bridge with `label` SIMULATED). */
  async receive(bytes: Uint8Array, label?: 'SIMULATED') {
    this.decode ??= await this.decoder();
    const now = Date.now();
    const r = await this.decode(bytes, now);
    if (this.keepLog) this.logHeard([now, bytes[0] & 15, 'reject' in r ? '' : r.public ? 'public' : r.keySet === 'site' ? 'site' : 'family', bytes[16] ?? 0, 'reject' in r ? r.reject : '']);
    if ('reject' in r && r.reject !== 'unknown-tag') this.rejected(now); // another family's packet is not noise
    // Every hearing is counted, even with relaying off. The hum reading plays no part (RELAY-007): the relay does not read it.
    const a = this.relay.hear(bytes, r, { state: 'NO_HUM' }, now);
    if (a && 'cancel' in a) {
      // Heard again from another phone: not worth passing on, whether still timed or already waiting in the queue.
      clearTimeout(this.pending.get(a.cancel));
      this.pending.delete(a.cancel);
      this.queue?.remove(a.cancel)?.no(new Error('heard again'));
    } else if (a && this.relaying) {
      this.pending.set(a.id, setTimeout(() => {
        this.pending.delete(a.id);
        // Sound blocked (audio interrupted): this copy is not passed on and the count stays put; other phones still carry it.
        // "Passing on" is said before the tones, as an own send's "Sending" is (U21): a screen reader never talks over them.
        const starting = () => { this.emit('relaying', true); return new Promise((ok) => setTimeout(ok, SPEAK_LEAD_MS)); };
        if (this.relaying) this.send(a.send, { id: a.id, starting }).then(() => this.emit('relayed', a.send), () => {});
      }, a.atMs - Date.now()));
    }
    const mine = this.mine.get(packetId(bytes)), how = mine && ownHeard(mine, bytes[16], now);
    if (mine && how === 'self') mine.heard = true;
    if ('reject' in r) return; // not for us, damaged or replayed: say nothing
    const why = this.unshown(r);
    if (why === 'place') return;
    const heard: Heard = { decoded: r, bytes, at: now, own: Boolean(mine), ...(label && { label }) };
    if (mine && how === 'echo') this.emit('echo', { heard, hops: mine.hops - bytes[16] });
    // A packet passed on from a typed code: this phone's own playback, or a neighbour's copy, is heard back; the user
    // already saw it on Report, so for 24 h it is no message, reply or news here.
    if ((this.passed.get(packetId(bytes)) ?? 0) > now) return;
    const others = this.family && r.keySet === this.family.id && r.payload.member !== this.member;
    // A reply answers a message: it comes only as `reply`, never as a message or news to alert on; a relayed copy of a
    // reply is not a second answer (it could undo a later one from the same member).
    if (isReply(r)) return void (others && !r.duplicate && this.emit('reply', { heard, ref: r.payload.value }));
    if (why) return;
    this.emit('packet', heard);
    if (others && !r.duplicate) this.emit('arrival', heard);
  }

  /** The decoders' one factory: this phone's family and site key sets and the public one. */
  private async decoder() {
    return createDecoder([this.family, this.site].filter((k) => k !== null), await publicKeys());
  }

  /** Why a verified packet shows nothing: an impossible place, or a public alert this profile does not show. */
  private unshown(r: Decoded): 'place' | 'profile' | null {
    // A valid packet can still carry an impossible place (the codec allows 0..15): show nothing, as the shed ledger does.
    // A ledger digest carries no place: its six payload bytes are all digest. Place 0 (level 0, sector 0) is "place not
    // given" (PKT-012), kept on every type.
    const noPlace = r.payload.level === 0 && r.payload.sector === 0;
    if (r.type !== TYPES.LEDGER_HEAD && !noPlace && (r.payload.level < 1 || r.payload.level > 6 || r.payload.sector > 3)) return 'place';
    // Shelter mode shows no public alert until steward keys exist (D-10), and keeps no ledger: no screen hears them.
    if (r.public && !this.prof.publicAlerts && (r.type === TYPES.HOLD_WATER || r.type === TYPES.ROUTE || r.type === TYPES.LEDGER_HEAD)) return 'profile';
    return null;
  }

  /** A packet typed as a code or scanned (Report), checked as a heard one is (receive's place and profile rules, a
   *  reply marked), by a decoder of its own: its seen-set is not the live one's, so the same packet heard later by sound
   *  is still new and still arrives. Never a hearing: not logged, not counted as noise, not passed on, and no event;
   *  the caller shows the result. */
  async receiveTyped(bytes: Uint8Array): Promise<Typed> {
    this.typedDecode ??= await this.decoder();
    const r = await this.typedDecode(bytes, Date.now());
    if ('reject' in r) return r;
    const why = this.unshown(r);
    return why ? { reject: why } : { decoded: r, reply: isReply(r) };
  }

  /** Plays a typed packet, as is, as this phone's own send, only from the user's tap ("Pass it on by sound"), so it
   *  plays whatever Pass on says; resolves as send() does. Hearings of it are then dropped for 24 h (receive). */
  passOn(bytes: Uint8Array) {
    const now = Date.now();
    for (const [id, until] of this.passed) if (until <= now) this.passed.delete(id);
    this.passed.set(packetId(bytes), now + STALE_MIN * 60_000);
    return this.send(bytes);
  }

  private logHeard(row: LogRow) {
    this.log = freshRows([...this.rows(), row], row[0]);
    store.set(LOG, JSON.stringify(this.log));
  }

  /** Counts a decode reject; `noise` says when the channel turns noisy and when it is quiet again. */
  private rejected(now: number) {
    this.rejects = [...this.rejects.filter((t) => t > now - NOISE_WINDOW_MS), now];
    this.checkNoise(now);
  }
  private checkNoise(now: number) {
    const on = noisy(this.rejects, now);
    if (on !== this.noise) this.emit('noise', { noisy: (this.noise = on), rejects: this.rejects.filter((t) => t > now - NOISE_WINDOW_MS).length, at: now });
    clearTimeout(this.noiseCheck);
    if (on) this.noiseCheck = setTimeout(() => this.checkNoise(Date.now()), this.rejects[0] + NOISE_WINDOW_MS - now + 1);
  }

  /** Queues packet bytes to play as sound, the most urgent first (send.ts); resolves when its playback ends. `id`: a
   *  relay's id. `waiting`: told how many packets play first; `starting`: awaited just before the tones. Rejects when
   *  it is pushed out of a full queue, or (a relay) when it is heard again or Pass on is turned off. */
  send(bytes: Uint8Array, o: { id?: string; waiting?: (ahead: number) => void; starting?: () => unknown } = {}) {
    this.relay.own(bytes); // its echo is never relayed back
    return new Promise<void>((ok, no) => {
      this.queue ??= createSendQueue<OnAir>();
      this.queue.push({ bytes, ok, no, ...o })?.no(new Error(t('report.dropped')));
      void this.pump(); // takes it at once when nothing is on air
      this.tellWaiting();
    });
  }

  private tellWaiting() {
    this.queue?.items().forEach((x, i) => {
      const ahead = i + (this.onAir ? 1 : 0);
      if (ahead > 0 && ahead !== x.ahead) x.waiting?.((x.ahead = ahead));
    });
  }

  /** Whether a queued packet still plays when its turn comes: always an own one; a relay only while Pass on is on, no
   *  neighbour was heard passing it on while it waited (RELAY-006) and the page is not hidden with the microphone
   *  closed for each sound (hiddenClosed: other phones still carry it). One that does not is told so and dropped. */
  private live = (x: OnAir) => {
    if (!x.id || (this.relaying && !this.hiddenClosed && this.relay.wanted(x.id, Date.now()))) return true;
    x.no(new Error('not passed on'));
    return false;
  };

  /** The next queued packet to play, or none while quiet() holds the queue. */
  private nextOnAir = () => (this.holds ? null : this.queue!.take(this.live));

  private async pump() {
    if (this.onAir || !this.queue) return;
    for (let x = this.nextOnAir(); x; x = this.nextOnAir()) {
      const item = x;
      this.onAir = item;
      this.tellWaiting();
      try {
        let tell: (() => void) | undefined;
        await this.take(async () => {
          await item.starting?.();
          await this.aired(async () => { tell = await this.play(item.bytes, !item.id); });
        });
        x.ok();
        tell?.(); // after the send's status, which waits for the microphone to open again on the closed path
      } catch (e) {
        x.no(e);
      } finally {
        if (x.id) this.emit('relaying', false); // its `starting` said true
      }
    }
    this.onAir = null;
  }

  /** Plays one packet. An own one is watched for its own decoder hearing it; the result is told (`selfheard`) when the
   *  caller calls what this returns. */
  private async play(bytes: Uint8Array, own: boolean): Promise<(() => void) | undefined> {
    if (this.bridge) return void this.bridge.postMessage(bytes); // the trainer: no sound, so nothing to hear itself by
    const { ctx, modem } = await this.audio();
    const x = modem.encode(bytes);
    const buf = ctx.createBuffer(1, x.length, ctx.sampleRate);
    buf.getChannelData(0).set(x);
    const src = new AudioBufferSourceNode(ctx, { buffer: buf });
    src.connect(ctx.destination);
    this.quietUntil = performance.now() + buf.duration * 1000 + QUIET_TAIL_MS; // our own chirp is loud: skip readings
    // The check needs the microphone open through the whole send (not where it closes for sends) and the user's yes.
    const closed = this.closedAt > 0, hearing = () => this.listening && !this.paused && this.selfHear;
    const m: Mine = { hops: bytes[16], from: Date.now(), to: Infinity, heard: false }, checked = own && !closed && hearing();
    if (own) {
      this.mine.set(packetId(bytes), m);
      if (this.mine.size > 32) this.mine.delete(this.mine.keys().next().value!);
    }
    await played(src, buf.duration, () => src.start());
    if (!own || !SELF_HEAR_CHECK) return;
    m.to = Date.now();
    const sure = checked && hearing();
    // Told after the status line shows the send (a macrotask), and after the grace when it was checked.
    return () => setTimeout(() => this.emit('selfheard', { bytes, result: closed ? 'closed' : !sure ? 'not-checked' : m.heard ? 'heard' : 'not-heard' }), sure ? SELF_GRACE_MS : 0);
  }

  /** A fresh 24-bit nonce from a secure source (packet design: never reuse within a minute). */
  nonce() {
    const n = random(3);
    return (n[0] << 16) | (n[1] << 8) | n[2];
  }
}

export const app = new App();
for (const s of SEND_STORES) app.registerStore(s);
if (query.has('bridge')) app.bridgeTo(query.get('bridge')!);
store.set(OLD_PASS_ON, null); // retired: Pass on is off on every phone until the user turns it on, so nothing reads it

declare const __APP_VERSION__: string; // package.json's version (vite.config.ts)
export const VERSION = __APP_VERSION__;

/** What the active service worker says: `ready` once every file of its build is in its cache, and `build`, the
 *  build's id (its cache name). Null with no worker (first visit still loading, dev, blocked) or no answer in time. */
export async function offlineCopy(waitMs = 3000): Promise<{ ready: boolean; build: string } | null> {
  const late = new Promise<null>((ok) => setTimeout(ok, waitMs, null)); // one time budget for both waits
  const w = (await Promise.race([navigator.serviceWorker?.ready, late]))?.active; // a first visit's worker, once active
  if (!w) return null;
  const ch = new MessageChannel();
  w.postMessage('ready?', [ch.port2]);
  return Promise.race([new Promise<{ ready: boolean; build: string }>((ok) => (ch.port1.onmessage = (e) => ok(e.data))), late]);
}

/** Calls `show(apply)` when a newer build has installed and waits; `apply` (the Update tap) switches to it and reloads.
 *  Nothing switches on its own: the worker never skips waiting unless told. */
export async function onUpdate(show: (apply: () => void) => void) {
  // From `ready`, not one look at start-up, which can come before a first visit has registered its worker (WebKit).
  const reg = await navigator.serviceWorker?.ready;
  if (!reg) return;
  const offer = (w: ServiceWorker) => show(() => {
    if (w.state === 'activated') return location.reload(); // another tab already tapped Update
    w.addEventListener('statechange', () => { if (w.state === 'activated') location.reload(); });
    w.postMessage('skip');
  });
  // The first install has no active build to replace: it simply becomes the offline copy.
  const track = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && reg.active) offer(w); });
  if (reg.waiting && reg.active) offer(reg.waiting);
  track(reg.installing); // still installing from before this page loaded: its updatefound has fired already
  reg.addEventListener('updatefound', () => track(reg.installing));
  // A Home Screen app comes back from memory without loading the page: ask the site for a newer build on each return.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
}

/** Time of day for a Unix minute, in the UI language. */
export const clock = (minute: number) => time(minute * 60000);

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
