import { afterEach, describe, expect, it, vi } from 'vitest';
import { encode } from '../core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../core/packet/keys.ts';
import { HEARD_YOU, replyMessage } from './codebook.ts';
import {
  app, CUE_HZ, dailyMember, freshRows, heardCsv, LOG_MAX_AGE_MS, LOG_MAX_ROWS, NOISE_REJECTS, NOISE_WINDOW_MS, noisy, ownHeard,
  packetId, SELF_GRACE_MS, SEND_STORES, type LogRow, type Noise,
} from './app.ts';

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
