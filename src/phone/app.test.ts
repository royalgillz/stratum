import { afterEach, describe, expect, it, vi } from 'vitest';
import { openMic } from '../audio/mic.ts';
import { createModem } from '../audio/modem.ts';
import { encode, TYPES } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import type { Reading } from '../core/tracker/tracker.ts';
import { HEARD_YOU, replyMessage } from './codebook.ts';
import { gaps } from './gaps.ts';
import {
  app, BLUETOOTH, CUE_HZ, dailyMember, END_SLACK_MS, freshRows, heardCsv, LOG_MAX_AGE_MS, LOG_MAX_ROWS, NOISE_REJECTS, NOISE_WINDOW_MS,
  NOT_ALLOWED_AFTER_OPEN, noisy, ownHeard, packetId, QUIET_TAIL_MS, RATE_CHECK_MS, RATE_SETTLE_MS, RATE_TOLERANCE, REOPEN_MS, SELF_GRACE_MS, SEND_STORES, type LogRow,
  type MicReport, type Noise,
  type SelfHeard,
} from './app.ts';

// The send path's tests stand in for the browser: no ggwave, and a microphone of their own (stubPhone).
vi.mock('../audio/modem.ts', () => ({ createModem: vi.fn() }));
vi.mock('../audio/mic.ts', async (load) => ({ ...(await load<typeof import('../audio/mic.ts')>()), openMic: vi.fn() }));

describe('own packets heard back', () => {
  const m = { hops: 3, from: 1000, to: 4000, heard: false };

  it('is a relay echo when it comes back with fewer hops left than it was sent with, whenever it is heard', () => {
    expect(ownHeard(m, 2, 9000)).toBe('echo');
    expect(ownHeard(m, 0, 2000)).toBe('echo');
  });

  it('is this phone hearing itself when the hop count is unchanged, during the send or just after; never a relay', () => {
    expect(ownHeard(m, 3, 1000)).toBe('self');
    expect(ownHeard({ ...m, to: Infinity }, 3, 3000)).toBe('self'); // still on air
    expect(ownHeard(m, 3, 4000 + SELF_GRACE_MS)).toBe('self');
    expect(ownHeard(m, 3, 4001 + SELF_GRACE_MS)).toBeNull(); // a late reflection counts as nothing
    expect(ownHeard(m, 3, 999)).toBeNull();
  });

  it('knows a packet by every byte but the hop count', () => {
    const a = new Uint8Array(25).map((_, i) => i), b = a.slice();
    b[16] = 0;
    expect(packetId(a)).toBe(packetId(b));
    b[5] ^= 1;
    expect(packetId(a)).not.toBe(packetId(b));
  });
});

describe('daily public member', () => {
  const secret = new Uint8Array(16).fill(7);

  it('is stable within a day and changes across days', async () => {
    expect(await dailyMember(secret, 20_000)).toBe(await dailyMember(secret, 20_000));
    const days = await Promise.all(Array.from({ length: 30 }, (_, i) => dailyMember(secret, 20_000 + i)));
    expect(new Set(days).size).toBeGreaterThanOrEqual(25); // 30 draws from 256 values
    for (const d of days) expect(d >= 0 && d <= 255).toBe(true);
    expect(await dailyMember(new Uint8Array(16).fill(8), 20_000)).not.toBe(days[0]); // another phone, another number
  });

  it('the app gives one number all day from its device secret', async () => {
    const noon = Date.UTC(2026, 11, 2, 12), night = Date.UTC(2026, 11, 2, 23, 59);
    expect(await app.publicMember(noon)).toBe(await app.publicMember(night));
    const week = await Promise.all(Array.from({ length: 7 }, (_, i) => app.publicMember(noon + i * 86_400_000)));
    expect(new Set(week).size).toBeGreaterThan(1);
  });
});

describe('channel health', () => {
  it('is noisy from NOISE_REJECTS rejects within a minute, and quiet once they age out', () => {
    const at = Array.from({ length: NOISE_REJECTS }, (_, i) => 1000 * i);
    expect(noisy(at.slice(1), at[at.length - 1])).toBe(false);
    expect(noisy(at, at[at.length - 1])).toBe(true);
    expect(noisy(at, NOISE_WINDOW_MS + 1)).toBe(false); // the first has aged out
  });

  it('the app says when damaged packets spike, and not for other families\' packets', async () => {
    const said: Noise[] = [];
    app.on('noise', (n) => said.push(n));
    for (let i = 0; i < NOISE_REJECTS; i++) await app.receive(new Uint8Array(24)); // wrong length: damaged
    expect(said).toEqual([expect.objectContaining({ noisy: true, rejects: NOISE_REJECTS })]);
  });
});

describe('heard-packet log', () => {
  const now = Date.UTC(2026, 11, 2, 12);
  const rows: LogRow[] = [[now - LOG_MAX_AGE_MS, 2, 'public', 3, ''], [now - 60_000, 0, 'family', 2, ''], [now, 1, '', 3, 'unknown-tag']];

  it('exports time, type, key set, hops and reject reason, and nothing older than 7 days', () => {
    expect(heardCsv(rows, now)).toBe('time,type,key_set,hops,reject\n' +
      '2026-12-02T11:59:00.000Z,OK,family,2,\n2026-12-02T12:00:00.000Z,NEED,,3,unknown-tag\n');
  });

  it('keeps at most LOG_MAX_ROWS rows, the newest', () => {
    const many = Array.from({ length: LOG_MAX_ROWS + 3 }, (_, i): LogRow => [now - i, 0, 'family', 3, '']).reverse();
    const kept = freshRows(many, now);
    expect(kept).toHaveLength(LOG_MAX_ROWS);
    expect(kept.at(-1)![0]).toBe(now);
  });

  it('logs the packets the app hears, and keeps nothing once turned off', async () => {
    app.keepLog = true;
    await app.receive(new Uint8Array(25)); // version 0: rejected
    expect(app.exportHeardLog().trim().split('\n').at(-1)).toMatch(/^\d{4}-.*Z,OK,,0,version$/);
    app.keepLog = false;
    expect(app.exportHeardLog()).toBe('time,type,key_set,hops,reject\n');
  });
});

describe('replies', () => {
  it('a family member\'s reply comes only as the reply event, never as a message or news to alert on', async () => {
    const words = 'abandon ability able about above absent';
    expect(await app.join(words)).toBeNull();
    const fam = (await deriveKeys(words, 'family')) as KeySet, seen: string[] = [];
    for (const e of ['packet', 'arrival', 'reply'] as const) app.on(e, () => seen.push(e));
    const m = replyMessage(HEARD_YOU, 0x1234, (app.member + 1) & 255); // another member, no place: level 0
    await app.receive(await encode(fam, { type: m.type, minute: Math.floor(Date.now() / 60000), nonce: 77, hops: 3, payload: m.payload }));
    expect(seen).toEqual(['reply']);
    app.leave();
  });
});

describe('public alerts by profile (D-10)', () => {
  it('shelter mode hands no screen a public HOLD WATER, ROUTE or ledger digest; the Hollow does, and public reports pass in both', async () => {
    const pub = await publicKeys(), seen: number[] = [];
    app.on('packet', (h) => seen.push(h.decoded.type));
    const hear = async (type: number, nonce: number) => app.receive(await encode(pub, { type, minute: Math.floor(Date.now() / 60000), nonce, hops: 3, payload: { member: 9, code: 0, level: 2, sector: 1, flags: 0, value: 0 } }));
    const all = [TYPES.HOLD_WATER, TYPES.ROUTE, TYPES.LEDGER_HEAD, TYPES.REPORT];
    app.setProfile('shelter');
    for (const [i, type] of all.entries()) await hear(type, 300 + i);
    expect(seen).toEqual([TYPES.REPORT]);
    app.setProfile('hollow');
    for (const [i, type] of all.entries()) await hear(type, 400 + i);
    expect(seen).toEqual([TYPES.REPORT, ...all]);
  });
});

describe('Pass on and the stores the send path keeps', () => {
  it('is off on a fresh phone; receive only also relays nothing', () => {
    expect(app.relayMode).toBe('off');
    expect(app.relaying).toBe(false);
    app.setRelayMode('receive-only');
    expect([app.relayMode, app.relaying]).toEqual(['receive-only', false]);
    app.setRelayMode('on');
    expect(app.relaying).toBe(true);
    app.relaying = false;
    expect(app.relayMode).toBe('off');
  });

  it('registers every store it keeps, the heard-packet log for 7 days and off in shelter mode', () => {
    for (const s of SEND_STORES) expect(app.stores.get(s.key)).toBe(s);
    expect(app.stores.get('stratum.heardlog')).toMatchObject({ maxAgeMs: LOG_MAX_AGE_MS, on: { hollow: true, shelter: false } });
  });
});

describe('seams for the iPhone lanes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('micReport says no microphone is open before listening, and nothing measured yet', () => {
    expect(app.micReport()).toMatchObject({ settings: null, label: '', contextRate: null, measuredRate: null, warnings: [] });
  });

  it('playCue plays a buzz rhythm as a tone: on for each even step, off between, and resolves when it ends', async () => {
    const gain: [number, number][] = [], tone: { frequency?: number; stopAt?: number } = {};
    const ctx = { currentTime: 10, destination: {} };
    vi.spyOn(app, 'audio').mockResolvedValue({ ctx, modem: {} } as unknown as Awaited<ReturnType<typeof app.audio>>);
    vi.stubGlobal('GainNode', class { gain = { setTargetAtTime: (v: number, at: number) => void gain.push([v, Math.round((at - 10) * 1000)]) }; connect = (n: unknown) => n; });
    vi.stubGlobal('OscillatorNode', class {
      onended: (() => void) | null = null;
      constructor(_: unknown, o: { frequency: number }) { tone.frequency = o.frequency; }
      connect = (n: unknown) => n;
      disconnect() {}
      start() {}
      stop(at: number) { tone.stopAt = Math.round((at - 10) * 1000); setTimeout(() => this.onended!(), 0); }
    });
    await app.playCue([200, 150, 200]);
    expect(tone).toEqual({ frequency: CUE_HZ, stopAt: 600 });
    expect(gain).toEqual([[0.5, 0], [0, 200], [0.5, 350], [0, 550]]);
  });
});

/** A phone for the send path: an audio context, a microphone (named `label`; open number n refused where `refuse(n)`)
 *  and, unless `session` is false, WebKit's audio session. `log` holds what happened, in order; `end()` ends the
 *  oldest sound still playing; `paused` the pauses Listen was told of; `feed` passes a block to the open microphone. */
function stubPhone(o: { session?: boolean; label?: string; refuse?: (n: number) => boolean; startThrows?: boolean } = {}) {
  const log: string[] = [], playing: (() => void)[] = [], paused: string[] = [], mics: { muted: boolean }[] = [];
  let type = 'auto', opens = 0, feed: (x: Float32Array) => void = () => {};
  const session = { get type() { return type; }, set type(v: string) { type = v; log.push(`type ${v}`); } };
  const mediaDevices = { getSupportedConstraints: () => ({ echoCancellation: true, sampleRate: true }) };
  vi.stubGlobal('navigator', o.session === false ? { mediaDevices, maxTouchPoints: 5 } : { audioSession: session, mediaDevices, maxTouchPoints: 5 });
  const rows = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => rows.get(k) ?? null, setItem: (k: string, v: string) => void rows.set(k, v), removeItem: (k: string) => void rows.delete(k) });
  vi.stubGlobal('document', { hidden: false, visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('AnalyserNode', class { fftSize = 2048; frequencyBinCount = 1024; getFloatFrequencyData() {} });
  vi.stubGlobal('GainNode', class { gain = { setTargetAtTime() {} }; connect = (n: unknown) => n; });
  const sound = (what: string) => class {
    onended: (() => void) | null = null;
    connect = (n: unknown) => n;
    disconnect() {}
    stop() {}
    start() {
      if (o.startThrows) throw new DOMException('cannot start', 'InvalidStateError');
      log.push(what);
      playing.push(() => { log.push(`${what} ended`); this.onended?.(); });
    }
  };
  vi.stubGlobal('AudioBufferSourceNode', sound('play'));
  vi.stubGlobal('OscillatorNode', sound('cue'));
  vi.stubGlobal('AudioContext', class {
    sampleRate = 48000; currentTime = 0; state = 'running'; destination = {}; onstatechange = null;
    resume = async () => {};
    createBuffer = (_: number, n: number, rate: number) => ({ duration: n / rate, getChannelData: () => new Float32Array(n) });
  });
  vi.mocked(createModem).mockResolvedValue({ encode: () => new Float32Array(4800), receive: () => [] } as unknown as Awaited<ReturnType<typeof createModem>>);
  vi.mocked(openMic).mockImplementation(async (_, onBlock) => {
    log.push('open');
    if (o.refuse?.(opens++)) throw new DOMException('refused', 'NotAllowedError');
    feed = onBlock;
    const track = { label: o.label ?? 'iPhone Microphone', readyState: 'live', muted: false, getSettings: () => ({ echoCancellation: false, sampleRate: 48000 }), addEventListener() {} };
    mics.push(track);
    return { track, close() { if (track.readyState === 'live') log.push('close'); track.readyState = 'ended'; } } as unknown as Awaited<ReturnType<typeof openMic>>;
  });
  Object.assign(app, { ctx: null, modem: null, opened: false }); // a fresh audio context, from these stubs
  app.on('paused', (p) => paused.push(p.why));
  return { log, paused, mics, playing, end: () => playing.shift()!(), feed: (x: Float32Array) => feed(x) };
}

const heardSelf = () => new Promise<SelfHeard['result']>((ok) => app.on('selfheard', (s) => ok(s.result)));

describe('the send path on an iPhone (WebKit audio session)', () => {
  afterEach(async () => {
    await app.stop();
    app.setRelayMode('off');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('the first tap resumes the audio context before the modem has loaded, and every later call asks again', async () => {
    stubPhone();
    let loaded!: (m: never) => void;
    vi.mocked(createModem).mockReturnValue(new Promise((ok) => (loaded = ok)));
    const resume = vi.fn(async () => {});
    vi.stubGlobal('AudioContext', class { sampleRate = 48000; resume = resume; });
    const first = app.audio();
    expect(resume).toHaveBeenCalledTimes(1); // inside the tap: no await came before it
    loaded({} as never);
    await first;
    void app.audio();
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('below the iPhone floor (WebAssembly blocked by the CSP), sound says the software is too old; another failure says itself', async () => {
    stubPhone();
    const Wasm = WebAssembly;
    vi.mocked(createModem).mockRejectedValue(new Error('ggwave did not load'));
    vi.stubGlobal('WebAssembly', { Module: class { constructor() { throw new Error('Refused to compile WebAssembly'); } } });
    await expect(app.audio()).rejects.toThrow("This phone's software is too old to send or hear messages (iPhone: iOS 16.4 or later; not yet tested on an iPhone).");
    vi.stubGlobal('WebAssembly', Wasm);
    Object.assign(app, { ctx: null, modem: null });
    await expect(app.audio()).rejects.toThrow('ggwave did not load');
    vi.stubGlobal('AudioContext', undefined); // no unprefixed Web Audio at all
    Object.assign(app, { ctx: null, modem: null });
    await expect(app.audio()).rejects.toThrow("This phone's software is too old");
  });

  it('a send while listening: close the microphone, playback, play, ended, auto, reopen; logged as sending, never PAUSED', async () => {
    const s = stubPhone(), self = heardSelf();
    await app.listen();
    const open = vi.mocked(openMic).getMockImplementation()!;
    vi.mocked(openMic).mockImplementation(async (...a) => { await new Promise((ok) => setTimeout(ok, 20)); return open(...a); }); // a real reopen takes a while
    const sent = app.send(new Uint8Array(25)), order: string[] = [];
    void sent.then(() => order.push('sent'));
    app.on('selfheard', () => order.push('selfheard'));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    expect(app.paused).toBeNull(); // the closed microphone is not a pause while the tones play
    s.end();
    await sent;
    expect(s.log).toEqual(['open', 'close', 'type playback', 'play', 'play ended', 'type auto', 'open']);
    expect(s.paused).toEqual([]);
    expect(app.paused).toBeNull();
    expect(gaps()).toEqual([expect.objectContaining({ why: 'sending', heard: false })]);
    expect(await self).toBe('closed'); // it cannot hear itself with the microphone closed
    expect(order).toEqual(['sent', 'selfheard']); // Report shows the line only for the send it already shows
  });

  it('a send while not listening plays as playback only: no microphone opened, nothing logged', async () => {
    const s = stubPhone(), self = heardSelf();
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await sent;
    expect(s.log).toEqual(['type playback', 'play', 'play ended', 'type auto']);
    expect(gaps()).toEqual([]);
    expect(await self).toBe('not-checked');
  });

  it('a sound that throws still restores auto and reopens the microphone', async () => {
    const s = stubPhone({ startThrows: true });
    await app.listen();
    await expect(app.send(new Uint8Array(25))).rejects.toThrow('cannot start');
    expect(s.log).toEqual(['open', 'close', 'type playback', 'type auto', 'open']);
    expect([s.paused, app.paused]).toEqual([[], null]);
  });

  it('a sound that never ends times out, is not sent, and still restores auto and reopens the microphone', async () => {
    const s = stubPhone();
    await app.listen();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const sent = app.send(new Uint8Array(25)).catch((e: Error) => e);
    await vi.waitFor(() => expect(s.log).toContain('play'));
    await vi.advanceTimersByTimeAsync(100 + END_SLACK_MS); // the stub's sound is 0.1 s long
    expect(await sent).toMatchObject({ message: 'the sound did not finish playing. Try again.' });
    expect(s.log).toEqual(['open', 'close', 'type playback', 'play', 'type auto', 'open']);
    expect([s.paused, app.paused]).toEqual([[], null]);
  });

  it('a reopen the iPhone refuses leaves listening PAUSED (microphone stopped), and Resume says NotAllowedAfterOpen', async () => {
    const s = stubPhone({ refuse: (n) => n > 0 });
    await app.listen();
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await sent; // the sound itself played
    expect(s.log).toEqual(['open', 'close', 'type playback', 'play', 'play ended', 'type auto', 'open']);
    expect(app.listening && app.paused?.why).toBe('ended'); // Listen says PAUSED, not listening
    expect(s.paused).toEqual(['ended']);
    expect(gaps()).toEqual([expect.objectContaining({ why: 'sending' })]); // then the pause, a real gap, from here
    expect(app.reopenError).toMatchObject({ name: NOT_ALLOWED_AFTER_OPEN }); // Listen words it at once, not only after Resume
    await expect(app.resume()).rejects.toMatchObject({ name: NOT_ALLOWED_AFTER_OPEN });
    expect(app.paused?.why).toBe('ended');
  });

  it('Stop while the microphone reopens after a sound: the late microphone is closed, nothing stays live', async () => {
    const s = stubPhone();
    await app.listen();
    const open = vi.mocked(openMic).getMockImplementation()!;
    let release!: () => void;
    vi.mocked(openMic).mockImplementation(async (...a) => { await new Promise<void>((ok) => (release = ok)); return open(...a); });
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await vi.waitFor(() => expect(release).toBeTypeOf('function')); // the reopen is waiting for the microphone
    await app.stop();
    release();
    await sent;
    await vi.waitFor(() => expect(s.mics).toHaveLength(2));
    expect(s.mics.map((m) => (m as unknown as MediaStreamTrack).readyState)).toEqual(['ended', 'ended']);
    expect(app.listening).toBe(false);
  });

  it('Resume and a send at once open one microphone: the send waits for the reopen, then reopens once itself', async () => {
    const s = stubPhone();
    await app.listen();
    s.mics[0].muted = true; // the browser silenced it: Resume opens it again
    s.feed(new Float32Array(128).fill(0.01));
    expect(app.paused?.why).toBe('silent');
    const open = vi.mocked(openMic).getMockImplementation()!;
    let release!: () => void;
    vi.mocked(openMic).mockImplementationOnce(async (...a) => { await new Promise<void>((ok) => (release = ok)); return open(...a); });
    const resumed = app.resume();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const sent = app.send(new Uint8Array(25));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(s.log).not.toContain('play'); // no sound while the microphone opens
    release();
    await resumed;
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await sent;
    const live = s.mics.filter((m) => (m as unknown as MediaStreamTrack).readyState === 'live');
    expect(live).toHaveLength(1);
  });

  it('a reopen that never opens is given up after REOPEN_MS: PAUSED, the air free for the next sound, a late microphone closed', async () => {
    const s = stubPhone();
    await app.listen();
    const open = vi.mocked(openMic).getMockImplementation()!;
    let release!: () => void;
    vi.mocked(openMic).mockImplementationOnce(async (...a) => { await new Promise<void>((ok) => (release = ok)); return open(...a); });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await vi.advanceTimersByTimeAsync(REOPEN_MS);
    await sent;
    expect(app.paused?.why).toBe('ended'); // Listen says PAUSED, microphone stopped
    expect(app.reopenError).toBeInstanceOf(Error);
    vi.useRealTimers();
    const next = app.send(new Uint8Array(25).fill(2)); // the air is free: the next sound plays, and reopens as usual
    await vi.waitFor(() => expect(s.playing).toHaveLength(1));
    s.end();
    await next;
    expect(app.paused).toBeNull();
    release(); // the microphone asked for long ago opens now: closed at once, one microphone stays live
    await vi.waitFor(() => expect(s.mics).toHaveLength(3));
    expect(s.mics.map((m) => (m as unknown as MediaStreamTrack).readyState)).toEqual(['ended', 'live', 'ended']);
  });

  it('a RED held by hysteresis (-140 mHz) stays RED across a send: no GREEN or AMBER, no tierless reading shown', async () => {
    const s = stubPhone();
    let now = 0, p1 = 0, p2 = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const hum = (seconds: number, off: number) => { // the grid at 400 Hz + off, 48 kHz, in the worklet's 2,048-sample blocks
      for (let b = 0; b < (seconds * 48000) / 2048; b++) {
        const x = new Float32Array(2048);
        for (let i = 0; i < x.length; i++) {
          p1 += (2 * Math.PI * (400 + off)) / 48000;
          p2 += (2 * Math.PI * 2 * (400 + off)) / 48000;
          x[i] = 0.15 * Math.sin(p1) + 0.3 * Math.sin(p2);
        }
        now += (2048 * 1000) / 48000;
        s.feed(x);
      }
    };
    const tiers: (string | undefined)[] = [];
    app.on('reading', (r) => tiers.push(r.state === 'LIVE' ? r.tier : r.state));
    await app.listen();
    hum(35, 0);
    hum(6, -0.2);
    hum(5, -0.14);
    expect(tiers.at(-1)).toBe('RED');
    tiers.length = 0;
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    now += 3000;
    s.end();
    await sent;
    expect(s.log.slice(-2)).toEqual(['type auto', 'open']);
    hum(8, -0.14);
    expect(tiers.length).toBeGreaterThan(5);
    expect(new Set(tiers)).toEqual(new Set(['RED']));
  });

  it('a tone dropped by Seen or Stop while it waits behind a send does not play', async () => {
    const s = stubPhone();
    await app.listen();
    const own = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    let still = true;
    const cue = app.playCue([100], () => still);
    still = false; // Seen
    s.end();
    await Promise.all([own, cue]);
    expect(s.log).not.toContain('cue');
  });

  it('with the page hidden while listening, a relay or a cue does not close the microphone it could not reopen', async () => {
    const s = stubPhone();
    await app.listen();
    app.setRelayMode('on');
    (document as { hidden: boolean }).hidden = true;
    const relay = app.send(new Uint8Array(25).fill(1), { id: 'relay 1' }).catch((e: Error) => e.message);
    await app.playCue([100]);
    expect(await relay).toBe('not passed on');
    expect(s.log).toEqual(['open']);
  });

  it('a relay and a cue that come during a send wait their turn: one sound at a time, each with the microphone closed', async () => {
    const s = stubPhone();
    await app.listen();
    app.setRelayMode('on');
    const own = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    const cue = app.playCue([100]), relay = app.send(new Uint8Array(25).fill(1), { id: 'relay 1' });
    for (let i = 0; i < 3; i++) { // each sound waits for the one before to end and the microphone to open again
      await vi.waitFor(() => expect(s.playing).toHaveLength(1));
      s.end();
    }
    await Promise.all([own, cue, relay]);
    const one = ['close', 'type playback'], back = ['type auto', 'open'];
    expect(s.log).toEqual(['open', ...one, 'play', 'play ended', ...back, ...one, 'cue', 'cue ended', ...back, ...one, 'play', 'play ended', ...back]);
    expect(s.paused).toEqual([]);
    expect(gaps().map((g) => g.why)).toEqual(['sending', 'sending', 'sending']);
  });

  it('Stop during a send: nothing reopens and nothing is logged', async () => {
    const s = stubPhone();
    await app.listen();
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    await app.stop();
    s.end();
    await sent;
    expect(s.log).toEqual(['open', 'close', 'type playback', 'play', 'play ended', 'type auto']);
    expect(gaps()).toEqual([]);
  });

  it('without an audio session (Android, desktop) the microphone stays open and the session is left alone', async () => {
    const s = stubPhone({ session: false });
    await app.listen();
    const sent = app.send(new Uint8Array(25));
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    await sent;
    expect(s.log).toEqual(['open', 'play', 'play ended']);
    expect(gaps()).toEqual([]);
  });

  it('?sendmode= picks the path for the iPhone run sheet: closed-auto leaves the session type, open keeps the microphone open', async () => {
    for (const [mode, log] of [['closed-auto', ['open', 'close', 'play', 'play ended', 'open']], ['open', ['open', 'play', 'play ended']]] as const) {
      const s = stubPhone();
      vi.stubGlobal('location', { search: `?sendmode=${mode}` });
      await app.listen();
      const sent = app.send(new Uint8Array(25));
      await vi.waitFor(() => expect(s.log).toContain('play'));
      s.end();
      await sent;
      expect(s.log, mode).toEqual(log);
      await app.stop();
    }
  });
});

describe('what the microphone says about itself', () => {
  afterEach(async () => {
    await app.stop();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports the capture settings, the supported constraints, the label and the rates after it opens', async () => {
    stubPhone();
    const told: MicReport[] = [];
    app.on('mic', (r) => told.push(r));
    await app.listen();
    expect(told).toHaveLength(1);
    expect(app.micReport()).toEqual({
      settings: { echoCancellation: false, sampleRate: 48000 }, supported: { echoCancellation: true, sampleRate: true },
      label: 'iPhone Microphone', contextRate: 48000, measuredRate: null, warnings: [],
    });
  });

  it('a Bluetooth or headset microphone is named in a warning; the phone\'s own is not', async () => {
    for (const label of ['AirPods Pro', 'Bluetooth headset', 'Hands-Free HFP', 'Galaxy Buds2', 'Headset (Jabra Elite) Hands-Free AG Audio']) expect(BLUETOOTH.test(label), label).toBe(true);
    // Wired and USB microphones say "headset" too (Windows, iOS), and Chrome on Android names the phone's own earpiece.
    for (const label of ['iPhone Microphone', 'Default', 'Microphone Array (Realtek Audio)', 'Headset Microphone', 'Headset Microphone (USB Audio)', 'Headset earpiece', '']) {
      expect(BLUETOOTH.test(label), label).toBe(false);
    }
    stubPhone({ label: 'AirPods Pro' });
    await app.listen();
    expect(app.micReport().warnings).toEqual(["A Bluetooth microphone is in use (earbuds or a headset): STRATUM may hear and play through it. Disconnect it to use this device's own microphone and speaker."]);
  });

  it(`${RATE_CHECK_MS / 1000} s into listening, samples arriving at another rate than the context reports are a warning past 1%`, async () => {
    for (const [real, warned] of [[48000, false], [47600, false], [44100, true]] as const) {
      const s = stubPhone();
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      await app.listen();
      const block = new Float32Array(2048).fill(0.01); // the worklet's block
      for (let i = 0; now - 1000 <= RATE_SETTLE_MS + RATE_CHECK_MS + 100; i++) { now = 1000 + (i * 2048 * 1000) / real; s.feed(block); } // blocks as they come
      const r = app.micReport();
      expect(r.measuredRate! / real).toBeCloseTo(1, 3);
      expect(r.warnings, String(real)).toEqual(warned ? ['The microphone sends 44100 samples a second · LIVE, not the 48000 it reports: readings may be off.'] : []);
      await app.stop();
      vi.restoreAllMocks();
    }
  });

  it('blocks bunched at start-up and a late block now and then are not a wrong rate', async () => {
    const s = stubPhone();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    await app.listen();
    const block = new Float32Array(2048).fill(0.01), dt = (2048 * 1000) / 48000;
    for (let i = 0; i < 4; i++) s.feed(block); // queued while the page was busy at the Start tap: they come together
    for (let i = 1; now - 1000 <= RATE_SETTLE_MS + RATE_CHECK_MS + 100; i++) { now = 1000 + i * dt + (i % 50 === 0 ? 60 : 0); s.feed(block); }
    expect(Math.abs(app.micReport().measuredRate! / 48000 - 1)).toBeLessThan(RATE_TOLERANCE / 2);
    expect(app.micReport().warnings).toEqual([]);
  });

  it('a microphone refused at the first open in this session is a plain refusal; later, on WebKit only, NotAllowedAfterOpen', async () => {
    stubPhone({ refuse: () => true });
    await expect(app.listen()).rejects.toMatchObject({ name: 'NotAllowedError' }); // the user said no
    const s = stubPhone({ session: false, refuse: (n) => n > 0 });
    await app.listen();
    s.mics[0].muted = true; // the browser silenced it: Resume opens it again
    s.feed(new Float32Array(128).fill(0.01));
    expect(app.paused?.why).toBe('silent');
    await expect(app.resume()).rejects.toMatchObject({ name: 'NotAllowedError' }); // Android: as today
  });
});

describe('seams for the wave 4 lanes: quiet, playBuffer, autoSounds, trackerConfig', () => {
  afterEach(async () => {
    await app.stop();
    app.setRelayMode('off');
    app.setProfile('hollow');
    Object.assign(app, { ownChoice: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const clip = { duration: 0.1 } as AudioBuffer;
  const tick = () => new Promise((ok) => setTimeout(ok, 30));

  it('quiet holds a queued send until its promise settles', async () => {
    const s = stubPhone({ session: false });
    let release!: () => void;
    const held = app.quiet(new Promise<void>((ok) => (release = ok)));
    const sent = app.send(new Uint8Array(25));
    await tick();
    expect(s.log).toEqual([]);
    release();
    await held;
    await vi.waitFor(() => expect(s.log).toEqual(['play']));
    s.end();
    await sent;
  });

  it('playBuffer plays a clip on the sound chain inside quiet: a send queued meanwhile waits, and on an iPhone it plays as sends do', async () => {
    let s = stubPhone({ session: false });
    const played = app.playBuffer(clip);
    await vi.waitFor(() => expect(s.log).toEqual(['play']));
    const sent = app.send(new Uint8Array(25));
    await tick();
    expect(s.log).toEqual(['play']);
    s.end();
    expect(await played).toBe(true);
    await vi.waitFor(() => expect(s.log).toEqual(['play', 'play ended', 'play']));
    s.end();
    await sent;
    s = stubPhone(); // WebKit's audio session: closed path, as playback
    const again = app.playBuffer(clip);
    await vi.waitFor(() => expect(s.log).toContain('play'));
    s.end();
    expect(await again).toBe(true);
    expect(s.log).toEqual(['type playback', 'play', 'play ended', 'type auto']);
  });

  it('a clip the user did not tap for plays only while autoSounds allows: never receive-only, off by default in shelter (rule 10)', async () => {
    const s = stubPhone({ session: false });
    expect(app.autoSounds).toBe(true); // the Hollow
    app.setRelayMode('receive-only');
    expect(app.autoSounds).toBe(false);
    expect(await app.playBuffer(clip, { auto: true })).toBe(false);
    const tapped = app.playBuffer(clip); // a tap still plays
    await vi.waitFor(() => expect(s.log).toEqual(['play']));
    s.end();
    expect(await tapped).toBe(true);
    app.setRelayMode('off');
    app.setProfile('shelter');
    expect(await app.playBuffer(clip, { auto: true })).toBe(false);
    app.autoSounds = true; // the user's choice, as setup asks
    const chosen = app.playBuffer(clip, { auto: true });
    await vi.waitFor(() => expect(s.log).toHaveLength(3));
    s.end();
    expect(await chosen).toBe(true);
    app.setRelayMode('receive-only');
    expect(app.autoSounds).toBe(false); // receive-only wins over the choice
  });

  it('quiet holds tracker readings, then QUIET_TAIL_MS more; a new trackerConfig restarts the tracker at the next block', async () => {
    const s = stubPhone({ session: false });
    let now = 1e7, ph = 0; // past the quiet that earlier tests' sounds left
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const hum = (seconds: number) => { // a 50 Hz grid's 2nd harmonic, 100 Hz, in 2,048-sample blocks at 48 kHz
      for (let b = 0; b < (seconds * 48000) / 2048; b++) {
        const x = new Float32Array(2048);
        for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin((ph += (2 * Math.PI * 100) / 48000));
        now += (2048 * 1000) / 48000;
        s.feed(x);
      }
    };
    const got: Reading[] = [];
    app.on('reading', (r) => got.push(r));
    await app.listen();
    hum(4);
    expect(got.length).toBeGreaterThan(0);
    expect(new Set(got.map((r) => r.state))).toEqual(new Set(['NO_HUM'])); // the Hollow's 800 Hz band hears none
    app.trackerConfig = { f0: 50, h: 2, w: 1.5 };
    got.length = 0;
    hum(4);
    expect(got.at(-1)).toMatchObject({ state: 'CALIBRATING' });
    expect(got.at(-1)!.f).toBeCloseTo(50, 1);
    let release!: () => void;
    const held = app.quiet(new Promise<void>((ok) => (release = ok)));
    got.length = 0;
    hum(3);
    expect(got).toEqual([]);
    release();
    await held;
    hum((QUIET_TAIL_MS - 500) / 1000);
    expect(got).toEqual([]);
    hum(2);
    expect(got.length).toBeGreaterThan(0);
  });
});

describe('seams for wave 6a: receiveTyped, passOn, fanHz', () => {
  const WORDS = 'abandon ability able about above absent';
  let nonce = 900;
  /** A packet as a phone of this family sends it: `member` another member unless given, at level 2, sector 1. */
  const pkt = async (o: { type?: number; code?: number; member?: number; level?: number; keys?: KeySet } = {}) =>
    encode(o.keys ?? (await deriveKeys(WORDS, 'family')) as KeySet, { type: o.type ?? TYPES.OK, minute: Math.floor(Date.now() / 60000), nonce: nonce++, hops: 3,
      payload: { member: o.member ?? (app.member + 1) & 255, code: o.code ?? 0, level: o.level ?? 2, sector: 1, flags: 0, value: 0 } });
  const events = () => {
    const seen: string[] = [];
    for (const e of ['packet', 'arrival', 'reply', 'echo', 'noise', 'relayed'] as const) app.on(e, () => seen.push(e));
    return seen;
  };
  afterEach(async () => {
    await app.stop();
    app.leave();
    app.keepLog = false;
    app.setProfile('hollow');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('a typed packet is decoded and shown to no screen: no event, no log row, no noise; heard later by sound, it still arrives', async () => {
    expect(await app.join(WORDS)).toBeNull();
    app.keepLog = true;
    const seen = events(), bytes = await pkt(), rows = app.exportHeardLog();
    expect(await app.receiveTyped(bytes)).toEqual({ decoded: expect.objectContaining({ type: TYPES.OK, keySet: 'family', duplicate: false }), reply: false });
    for (let i = 0; i < NOISE_REJECTS; i++) expect(await app.receiveTyped(new Uint8Array(24))).toEqual({ reject: 'length' });
    expect(seen).toEqual([]);
    expect(app.exportHeardLog()).toBe(rows);
    await app.receive(bytes); // the typed decoder's seen-set is its own: by sound it is new
    expect(seen).toEqual(['packet', 'arrival']);
  });

  it('a typed packet meets the heard rules: an impossible place is rejected, a reply is marked, shelter mode hides a public alert', async () => {
    expect(await app.join(WORDS)).toBeNull();
    expect(await app.receiveTyped(await pkt({ level: 7 }))).toEqual({ reject: 'place' });
    expect(await app.receiveTyped(await pkt({ code: HEARD_YOU }))).toMatchObject({ reply: true, decoded: { payload: { code: HEARD_YOU } } });
    const water = await pkt({ type: TYPES.HOLD_WATER, keys: await publicKeys() });
    app.setProfile('shelter');
    expect(await app.receiveTyped(water)).toEqual({ reject: 'profile' });
    app.setProfile('hollow');
    expect(await app.receiveTyped(water)).toMatchObject({ reply: false, decoded: { type: TYPES.HOLD_WATER, public: true } });
    expect(await app.receiveTyped(await pkt({ keys: (await deriveKeys('zoo zoo zoo zoo zoo zoo', 'family')) as KeySet }))).toEqual({ reject: 'unknown-tag' });
  });

  it('a packet passed on from a typed code plays with Pass on off; hearing it back, or a neighbour relaying it, is no message', async () => {
    const s = stubPhone({ session: false });
    expect(await app.join(WORDS)).toBeNull();
    expect(app.relaying).toBe(false);
    const bytes = await pkt(), seen = events();
    const sent = app.passOn(bytes);
    await vi.waitFor(() => expect(s.log).toEqual(['play']));
    s.end();
    await sent;
    await app.receive(bytes); // its own playback, heard back
    const relayed = bytes.slice();
    relayed[16] = 2; // a neighbour passed it on
    await app.receive(relayed);
    expect(seen).toEqual(['echo']); // Report may say it was passed on; no screen shows it as a message
    await app.receive(await pkt()); // another packet from the family still arrives
    expect(seen).toEqual(['echo', 'packet', 'arrival']);
  });

  it('the fan watch reads fanHz times a second; a change while listening applies from the next reading', async () => {
    stubPhone({ session: false });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const read = vi.spyOn(AnalyserNode.prototype, 'getFloatFrequencyData');
    expect(app.fanHz).toBe(10);
    await app.listen();
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(10);
    app.fanHz = 4; // Pocket mode
    await vi.advanceTimersByTimeAsync(100); // the reading already set at 10 a second
    read.mockClear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(4);
    app.fanHz = 10;
  });
});

describe('an app in memory (?memory) and the SIMULATED bridge (?bridge=), for the trainer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  /** A fresh page: its own app, vault and listening log, as the trainer's phone frame loads them. */
  const page = async (search: string) => {
    vi.stubGlobal('location', { search });
    vi.resetModules();
    const [a, , g, v] = await Promise.all([import('./app.ts'), import('./i18n.ts'), import('./gaps.ts'), import('./vault.ts')]);
    return { ...a, ...g, ...v };
  };

  it('writes no stratum.* key and no IndexedDB store, and two such pages share nothing', async () => {
    const disk = new Map<string, string>(), idb = { open: vi.fn(), databases: vi.fn(async () => []), deleteDatabase: vi.fn() };
    vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });
    vi.stubGlobal('indexedDB', idb);
    const one = await page('?memory'), two = await page('?memory');
    const kept = new Promise((ok) => one.app.on('keysKept', ok));
    expect(await one.app.join('abandon ability able about above absent')).toBeNull();
    expect(await kept).toBe(false); // no keys at rest: they last until the page closes
    one.app.keepLog = true;
    await one.app.receive(new Uint8Array(25));
    one.app.setRelayMode('on');
    await one.app.publicMember();
    one.addGap({ from: Date.now() - 60_000, to: Date.now(), why: 'hidden' });
    await one.setPin('2468');
    await one.sweep();
    expect([...disk.keys()]).toEqual([]);
    for (const f of [idb.open, idb.databases, idb.deleteDatabase]) expect(f).not.toHaveBeenCalled();
    expect(one.store.keys()).toEqual(expect.arrayContaining(['stratum.member', 'stratum.heardlog', 'stratum.passon', 'stratum.secret', 'stratum.gaps', 'stratum.pin']));
    expect([two.app.family, two.app.relayMode, two.hasPin(), two.gaps()]).toEqual([null, 'off', false, []]);
    expect(two.store.keys().filter((k) => k !== 'stratum.member')).toEqual([]);
    await one.app.burn(); // Remove everything walks the registry in memory too
    expect(one.store.keys()).toEqual([]);
  });

  it('the bridge carries a send to the other page, heard there as SIMULATED, with no sound played', async () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('no sound on the bridge'); } });
    const one = await page('?memory&bridge=t1'), two = await page('?memory&bridge=t1');
    const heard = new Promise<import('./app.ts').Heard>((ok) => two.app.on('packet', ok));
    const bytes = await encode(await publicKeys(), { type: TYPES.REPORT, minute: Math.floor(Date.now() / 60000), nonce: 9, hops: 3, payload: { member: 1, code: 0x10, level: 3, sector: 1, flags: 0, value: 0 } });
    await one.app.send(bytes);
    expect(await heard).toMatchObject({ bytes, label: 'SIMULATED', decoded: { type: TYPES.REPORT, public: true } });
    const { statusText } = await import('./send.ts'); // the second page's: every line about packets heard says SIMULATED
    expect(statusText({ code: 0, type: TYPES.OK, keys: 'family', at: 0, echo: { hops: 1, at: 0 }, replies: [{ member: 2, code: 0 }] })).toMatch(/1 hop .* · SIMULATED\. .* · SIMULATED\.$/);
    expect(await one.app.playBuffer({ duration: 0.1 } as AudioBuffer)).toBe(false); // nor a clip
    await one.app.playCue([200]); // nor a tone
    one.app.bridgeTo(null);
    two.app.bridgeTo(null);
    expect(two.app.heardLabel).toBe('LIVE');
  });
});
