// Shared phone services: family keys, one audio context, one microphone stream, one decoder.
// Screens subscribe to events instead of calling each other.
import { createTracker, type Reading } from '../core/tracker/tracker.ts';
import { createDecoder, TYPES, type Decoded } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { bandDb, decimator, fanBins, openMic, silenceGate } from '../audio/mic.ts';
import { createFanWatch, type FanReading } from '../core/air/fan.ts';
import { createModem } from '../audio/modem.ts';
import { createRelay } from '../core/relay/relay.ts';
import type { Gap, PauseWhy } from './gaps.ts';

/** Per-device conveniences only; the page works without storage (private window). */
export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => {
    try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* not persisted */ }
  },
};

export const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export interface Heard { decoded: Decoded; bytes: Uint8Array; at: number }

/** Not checking the hum since `at` (Unix ms): `why` now, `cause`, the reason it stopped, and `heard`, whether sound
 *  kept reaching the app (unset until a block says). */
export interface Paused { at: number; why: PauseWhy; cause: PauseWhy; heard?: boolean }

/** An own send that has finished playing: its bytes, and when the sound ended (Unix ms). */
export interface Sent { bytes: Uint8Array; at: number }
/** This phone's own packet heard back from a neighbour that passed it on; `hops`: how many phones carried it. */
export interface Echo { heard: Heard; hops: number }
/** A family member's tapped reply to a message; `ref`: the 16-bit reference to that message, from its sender's member
 *  byte and its nonce. */
export interface Reply { heard: Heard; ref: number }
/** Decode rejects in the last minute; `noisy` while they are above the threshold ("channel noisy or under attack"). */
export interface Noise { noisy: boolean; rejects: number; at: number }
/** Whether this phone's own decoder heard its own send while it played; `not-checked` where the microphone is closed
 *  during a send. Never counted as delivery or as a relay. */
export interface SelfHeard { bytes: Uint8Array; result: 'heard' | 'not-heard' | 'not-checked' }
/** A report another screen suggests (a codebook code and its value): Report shows it for the user to check and send,
 *  and never sends it by itself; `why` says where it came from. */
export interface Prefill { code: number; value?: number; why: string }

/** Events every screen can listen to (`app.on`) and emit (`app.emit`). `arrival`: a message from another member of this
 *  family, heard for the first time. `relaying`: true while this phone plays a message it passes on, false after. */
export type AppEvents = {
  reading: Reading; packet: Heard; arrival: Heard; family: KeySet | null; listening: boolean; relayed: Uint8Array;
  fan: FanReading; paused: Paused; resumed: Gap;
  sent: Sent; echo: Echo; reply: Reply; noise: Noise; relaying: boolean; selfheard: SelfHeard; prefill: Prefill;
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

class App extends EventTarget {
  family: KeySet | null = null;
  familyWords: string | null = null;
  member = Number(store.get('stratum.member') ?? (store.set('stratum.member', String(random(1)[0])), store.get('stratum.member') ?? random(1)[0]));
  listening = false;
  /** The place chosen on the Report tab, kept here so it works without storage; storage only carries it across reloads. */
  place = { level: store.get('stratum.level') ?? '', sector: store.get('stratum.sector') ?? '' };
  lastReading: Reading | null = null;
  /** Set while listening but not checking the hum: the page is hidden, the microphone is silenced (2 s of digital
   *  silence, or muted) or stopped, or the audio is interrupted. */
  paused: Paused | null = null;
  private silent = false;
  private mic: Awaited<ReturnType<typeof openMic>> | null = null;
  private reopen: (() => Promise<void>) | null = null;
  private ctx: AudioContext | null = null;
  private modem: Promise<Awaited<ReturnType<typeof createModem>>> | null = null; // shared, so a second caller waits for the first load
  private decode: ReturnType<typeof createDecoder> | null = null;
  private air: Promise<unknown> = Promise.resolve(); // one packet on air at a time: sends and relays queue here
  private quietUntil = 0; // tracker readings are ignored while this phone transmits
  /** Pass on packets heard for others (problems 7 and 8); the Listen screen toggles it. */
  relaying = store.get('stratum.relay') !== 'off';
  private relay = createRelay(() => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
  private pending = new Map<string, ReturnType<typeof setTimeout>>();

  on<K extends keyof AppEvents>(type: K, fn: (v: AppEvents[K]) => void) {
    this.addEventListener(type, (e) => fn((e as CustomEvent<AppEvents[K]>).detail));
  }
  emit<K extends keyof AppEvents>(type: K, detail: AppEvents[K]) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  /** Sets the Pass on mode. shortcut: receive-only is kept as off, until the send path stores the mode itself. */
  setRelayMode(mode: RelayMode) {
    this.relaying = mode === 'on';
    store.set('stratum.relay', mode === 'on' ? null : 'off');
  }

  /** The heard-packet log as CSV for device reports (time, type, key set, hops, reject reason; no other family's
   *  contents). Only the header until the log is kept. */
  exportHeardLog() {
    return 'time,type,key_set,hops,reject\n';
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
    if ('error' in k) return k.error === 'word-count' ? 'Type exactly six words.' : `"${k.word}" is not one of the family words. Check the spelling.`;
    this.family = k;
    this.familyWords = words.normalize('NFKD').toLowerCase().trim().split(/\s+/).join(' ');
    this.decode = null; // rebuilt with the new key set
    store.set('stratum.words', this.familyWords);
    this.emit('family', k);
    return null;
  }

  leave() {
    store.set('stratum.words', null);
    this.family = null;
    this.familyWords = null;
    this.decode = null;
    this.emit('family', null);
  }

  /** Must first be called from a tap: browsers allow sound only after a user gesture. */
  async audio() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.modem = createModem(this.ctx.sampleRate);
    }
    const modem = await this.modem!;
    // A blocked audio context never resumes: give up instead of waiting forever.
    await Promise.race([this.ctx.resume(), new Promise((_, no) => setTimeout(no, 5000, new Error('sound is blocked. Tap Send again.')))]);
    return { ctx: this.ctx, modem };
  }

  /** Opens the microphone once; feeds the tracker (8 kHz copy), the packet decoder and the fan watch. Returns the mic settings. */
  async listen() {
    const { ctx, modem } = await this.audio();
    const dec = decimator(ctx.sampleRate);
    const tracker = createTracker({ sampleRate: dec.rate, label: 'LIVE' });
    const analyser = new AnalyserNode(ctx, { fftSize: 2048, smoothingTimeConstant: 0 });
    let gate = silenceGate(ctx.sampleRate);
    let gap = false, fanGap = false; // set by a pause: the tracker and the fan watch start again after it
    this.on('paused', () => (gap = fanGap = true)); // also when no blocks arrive during the pause (audio interrupted)
    const onBlock = (x: Float32Array) => {
      // Packets are decoded even while paused: a hidden page that still gets sound (a laptop, some phones) still
      // receives and passes on messages, which is useful. Only the hum and the fan wait for the page to be heard and seen.
      for (const bytes of modem.receive(x)) void this.receive(bytes);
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
      if (gap) {
        tracker.gap();
        gate = silenceGate(ctx.sampleRate); // silence it held from the pause belongs to the pause: never fed
        pass = pass.includes(x) ? [x] : [];
        gap = false;
      }
      for (const b of pass) {
        const rs = tracker.push(dec.push(b));
        if (rs.length && performance.now() > this.quietUntil) {
          this.lastReading = rs[rs.length - 1];
          this.emit('reading', this.lastReading);
        }
      }
    };
    const open = async () => {
      this.mic = await openMic(ctx, onBlock, analyser);
      this.mic.track.onmute = this.mic.track.onunmute = this.mic.track.onended = () => this.checkPause();
    };
    await open();
    this.reopen = async () => {
      this.mic?.close();
      await open();
    };
    ctx.onstatechange = () => this.checkPause();
    document.addEventListener('visibilitychange', () => this.checkPause());
    // Fan watch (problem 1, air): the fan-band level 10 times a second, on the audio clock; it waits while paused.
    const bins = fanBins(ctx.sampleRate, analyser.fftSize), spectrum = new Float32Array(analyser.frequencyBinCount);
    let fan = createFanWatch({ label: 'LIVE' });
    setInterval(() => {
      if (this.paused) return;
      if (fanGap) fan = createFanWatch({ label: 'LIVE' }); // a pause breaks the run: learn the fan again
      fanGap = false;
      analyser.getFloatFrequencyData(spectrum);
      const r = fan.push(ctx.currentTime, bandDb(spectrum, bins)); // null on digital silence; 2 s of it pauses listening
      if (r) this.emit('fan', r);
    }, 100);
    this.listening = true;
    this.emit('listening', true);
    return this.mic!.track.getSettings();
  }

  /** From a tap on Resume listening: starts the sound again and, if still paused, opens the microphone again. */
  async resume() {
    await this.audio();
    this.checkPause();
    try {
      if (this.paused) await this.reopen?.(); // a failed open leaves the old track ended: still PAUSED, with that reason
    } finally {
      this.checkPause();
    }
  }

  /** Pauses while the page is hidden, the microphone is silenced or stopped, or the audio is interrupted; on hearing again, reports the gap. */
  private checkPause() {
    if (!this.listening) return;
    const t = this.mic?.track;
    const why: PauseWhy | null = document.hidden ? 'hidden' : t?.readyState === 'ended' ? 'ended'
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

  /** Every heard packet goes through here (not private: the ?test seam in phone.ts feeds it bytes, as the modem does). */
  async receive(bytes: Uint8Array) {
    this.decode ??= createDecoder(this.family ? [this.family] : [], await publicKeys());
    const now = Date.now();
    const r = await this.decode(bytes, now);
    // Every hearing is counted, even with relaying off; no reading yet does not vouch for a grid alert.
    const a = this.relay.hear(bytes, r, this.paused ? { state: 'PAUSED' } : this.lastReading ?? { state: 'CALIBRATING' }, now);
    if (a && 'cancel' in a) {
      clearTimeout(this.pending.get(a.cancel));
      this.pending.delete(a.cancel);
    } else if (a && this.relaying) {
      this.pending.set(a.id, setTimeout(() => {
        this.pending.delete(a.id);
        // Sound blocked (audio interrupted): this copy is not passed on and the count stays put; other phones still carry it.
        if (this.relaying) this.send(a.send).then(() => this.emit('relayed', a.send), () => {});
      }, a.atMs - Date.now()));
    }
    if ('reject' in r) return; // not for us, damaged or replayed: say nothing
    // A valid packet can still carry an impossible place (the codec allows 0..15): show nothing, as the shed ledger does.
    // A ledger digest carries no place: its six payload bytes are all digest.
    if (r.type !== TYPES.LEDGER_HEAD && (r.payload.level < 1 || r.payload.level > 6 || r.payload.sector > 3)) return;
    const heard = { decoded: r, bytes, at: Date.now() };
    this.emit('packet', heard);
    if (this.family && r.keySet === this.family.id && !r.duplicate && r.payload.member !== this.member) this.emit('arrival', heard);
  }

  /** Plays packet bytes as sound after any packet already on air; resolves when playback ends. */
  send(bytes: Uint8Array) {
    this.relay.own(bytes); // its echo is never relayed back
    const run = this.air.then(() => this.play(bytes));
    this.air = run.catch(() => {});
    return run;
  }

  private async play(bytes: Uint8Array) {
    const { ctx, modem } = await this.audio();
    const x = modem.encode(bytes);
    const buf = ctx.createBuffer(1, x.length, ctx.sampleRate);
    buf.getChannelData(0).set(x);
    const src = new AudioBufferSourceNode(ctx, { buffer: buf });
    src.connect(ctx.destination);
    this.quietUntil = performance.now() + buf.duration * 1000 + 2500; // our own chirp is loud: skip readings
    await new Promise((r) => { src.onended = r; src.start(); });
  }

  /** A fresh 24-bit nonce from a secure source (packet design: never reuse within a minute). */
  nonce() {
    const n = random(3);
    return (n[0] << 16) | (n[1] << 8) | n[2];
  }
}

export const app = new App();

declare const __APP_VERSION__: string; // package.json's version (vite.config.ts)
export const VERSION = __APP_VERSION__;

/** What the active service worker says: `ready` once every file of its build is in its cache, and `build`, the
 *  build's id (its cache name). Null with no worker (first visit still loading, dev, blocked) or no answer in time. */
export async function offlineCopy(waitMs = 3000): Promise<{ ready: boolean; build: string } | null> {
  const w = (await navigator.serviceWorker?.getRegistration().catch(() => undefined))?.active;
  if (!w) return null;
  const ch = new MessageChannel();
  w.postMessage('ready?', [ch.port2]);
  return new Promise((ok) => { ch.port1.onmessage = (e) => ok(e.data); setTimeout(ok, waitMs, null); });
}

/** Calls `show(apply)` when a newer build has installed and waits; `apply` (the Update tap) switches to it and reloads.
 *  Nothing switches on its own: the worker never skips waiting unless told. */
export async function onUpdate(show: (apply: () => void) => void) {
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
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
}

/** Time of day for a Unix minute, as the reader's clock shows it. */
export const clock = (minute: number) => new Date(minute * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
