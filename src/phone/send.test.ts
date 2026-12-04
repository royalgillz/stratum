import { afterEach, describe, expect, it, vi } from 'vitest';
import { TYPES } from '../core/packet/codec.ts';
import { HEARD_YOU, ON_MY_WAY } from './codebook.ts';
import { CAP, MAX_WAIT_MS } from '../core/queue/queue.ts';
import { createSendQueue, sendMode, statusText, type Queued, type SendStatus } from './send.ts';

const pkt = (type: number, id?: string): Queued & { type: number } => ({ bytes: new Uint8Array([0x30 | type, ...new Array(24).fill(0)]), id, type });

describe('send queue', () => {
  it('plays the most urgent first, in arrival order within a class', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    for (const x of [pkt(TYPES.REPORT, 'r1'), pkt(TYPES.OK), pkt(TYPES.NEED, 'n1'), pkt(TYPES.REPORT, 'r2'), pkt(TYPES.HOLD_WATER, 'h1')]) q.push(x, 0);
    expect(q.items(0).map((x) => x.type)).toEqual([TYPES.NEED, TYPES.HOLD_WATER, TYPES.OK, TYPES.REPORT, TYPES.REPORT]);
    expect(Array.from({ length: 5 }, () => q.take(undefined, 0)!.type)).toEqual([TYPES.NEED, TYPES.HOLD_WATER, TYPES.OK, TYPES.REPORT, TYPES.REPORT]);
    expect(q.take(undefined, 0)).toBeUndefined();
  });

  it("plays a packet that waited past its class's maximum wait with the alerts and needs", () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    q.push(pkt(TYPES.OK, 'ok'), 0);
    q.push(pkt(TYPES.NEED, 'need'), MAX_WAIT_MS[1]);
    expect(q.items(MAX_WAIT_MS[1]).map((x) => x.id)).toEqual(['need', 'ok']);
    expect(q.items(MAX_WAIT_MS[1] + 1).map((x) => x.id)).toEqual(['ok', 'need']); // waited longer than 30 s: first
    expect(q.take(undefined, MAX_WAIT_MS[1] + 1)?.id).toBe('ok');
  });

  it('holds at most CAP, dropping the least urgent, newest packet', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    for (let i = 0; i < CAP; i++) expect(q.push(pkt(TYPES.REPORT, `r${i}`), i)).toBeUndefined();
    expect(q.push(pkt(TYPES.NEED, 'need'), CAP)?.id).toBe(`r${CAP - 1}`); // a need pushes the last report out
    expect(q.push(pkt(TYPES.REPORT, 'late'), CAP + 1)?.id).toBe('late'); // a report into a full queue of reports and a need: itself
    expect(q.items(CAP + 1)).toHaveLength(CAP);
    expect(q.items(CAP + 1)[0].id).toBe('need');
  });

  it('takes out a relay heard again from another phone, and passes over one that is no longer live', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    q.push(pkt(TYPES.REPORT, 'a'), 0);
    q.push(pkt(TYPES.REPORT, 'b'), 1);
    q.push(pkt(TYPES.REPORT, 'c'), 2);
    expect(q.remove('a')?.id).toBe('a');
    expect(q.remove('a')).toBeUndefined();
    expect(q.items(2).map((x) => x.id)).toEqual(['b', 'c']);
    expect(q.take((x) => x.id !== 'b', 2)?.id).toBe('c'); // 'b' is gone too
    expect(q.items(2)).toEqual([]);
  });
});

describe('send status line', () => {
  const at = Date.UTC(2026, 11, 2, 12, 43);
  const base: SendStatus = { label: 'I am OK', type: TYPES.OK, keys: 'family', at, replies: [] };

  it('says the sound was played and who could get it, never that a family got it', () => {
    const ok = statusText(base);
    expect(ok).toMatch(/^Played your OK out loud at .+\. Family phones within a few metres that are listening will get it\.$/);
    expect(statusText({ ...base, label: 'Medicine', type: TYPES.NEED })).toMatch(/^Played "Medicine" out loud at .+\. Family phones within/);
    expect(statusText({ ...base, label: 'Power cut here', type: TYPES.REPORT, keys: 'public' })).toMatch(/^Played "Power cut here" out loud at .+\. Phones within a few metres/);
    for (const s of [ok, statusText({ ...base, self: 'heard', echo: { hops: 1, at }, replies: [{ member: 4, code: HEARD_YOU }] })]) {
      expect(s).not.toMatch(/sent to your family|delivered|received/i);
    }
  });

  it('adds the self-hear result, a relay echo and family replies as they come', () => {
    expect(statusText({ ...base, self: 'heard' })).toContain('Your phone heard its own send.');
    expect(statusText({ ...base, self: 'not-heard' })).toContain('Your phone did not hear its own send: check the volume, silent mode or Bluetooth.');
    expect(statusText({ ...base, self: 'not-checked' })).toContain('Not checked whether your phone heard its own send: it checks only while listening.');
    expect(statusText({ ...base, self: 'closed' })).toContain('Not checked whether your phone heard its own send: this phone closes the microphone while it plays.');
    expect(statusText({ ...base, echo: { hops: 1, at } })).toMatch(/Heard relayed, 1 hop \(not verified\), .+ · LIVE\.$/); // anyone can set the hop byte
    expect(statusText({ ...base, echo: { hops: 2, at } })).toMatch(/Heard relayed, 2 hops \(not verified\), /);
    const replies = [{ member: 4, code: HEARD_YOU }, { member: 5, code: ON_MY_WAY }, { member: 4, code: ON_MY_WAY }];
    expect(statusText({ ...base, replies: replies.slice(0, 1) })).toMatch(/Heard by 1 family phone · LIVE\.$/);
    expect(statusText({ ...base, replies })).toMatch(/Heard by 2 family phones · LIVE\.$/);
    expect(statusText({ ...base, type: TYPES.NEED, label: 'Medicine', replies })).toMatch(/Heard by 2 family phones, 2 on the way · LIVE\.$/);
  });
});

describe('send mode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the microphone open without an iPhone audio session; on an iPhone, closes it and plays as playback; ?sendmode= only for the run sheet', () => {
    expect(sendMode('')).toBe('open'); // Node, as Android or desktop: no audio session
    expect(sendMode('?sendmode=closed-auto')).toBe('closed-auto');
    vi.stubGlobal('navigator', { audioSession: { type: 'auto' }, maxTouchPoints: 0 });
    expect(sendMode('')).toBe('open'); // Safari on a Mac: an audio session, no touch screen
    vi.stubGlobal('navigator', { audioSession: { type: 'auto' }, maxTouchPoints: 5, vibrate: () => true });
    expect(sendMode('')).toBe('open'); // a browser that can buzz (Firefox on Android, should it gain an audio session)
    vi.stubGlobal('navigator', { audioSession: { type: 'auto' }, maxTouchPoints: 5 });
    expect(sendMode('')).toBe('closed-playback'); // an iPhone or iPad
    for (const m of ['open', 'closed-auto', 'closed-playback']) expect(sendMode(`?test&sendmode=${m}`)).toBe(m);
    expect(sendMode('?sendmode=loud')).toBe('closed-playback'); // anything else: the default
  });
});
