import { describe, expect, it } from 'vitest';
import { TYPES } from '../core/packet/codec.ts';
import { HEARD_YOU, ON_MY_WAY } from './codebook.ts';
import { createSendQueue, QUEUE_CAP, rank, statusText, type Queued, type SendStatus } from './send.ts';

const pkt = (type: number, id?: string): Queued & { type: number } => ({ bytes: new Uint8Array([0x30 | type, ...new Array(24).fill(0)]), id, type });

describe('send queue', () => {
  it('ranks alerts and NEED first, then OK, then reports, codebook and ledger digests', () => {
    const r = (t: number) => rank(pkt(t).bytes);
    for (const t of [TYPES.NEED, TYPES.GRID_ALERT, TYPES.HOLD_WATER, TYPES.ROUTE]) expect(r(t)).toBe(0);
    expect(r(TYPES.OK)).toBe(1);
    for (const t of [TYPES.REPORT, TYPES.CODEBOOK, TYPES.LEDGER_HEAD]) expect(r(t)).toBe(2);
  });

  it('plays the most urgent first, in arrival order within a class', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    for (const x of [pkt(TYPES.REPORT, 'r1'), pkt(TYPES.OK), pkt(TYPES.NEED, 'n1'), pkt(TYPES.REPORT, 'r2'), pkt(TYPES.HOLD_WATER, 'h1')]) q.push(x);
    expect(Array.from({ length: 5 }, () => q.take()!.type)).toEqual([TYPES.NEED, TYPES.HOLD_WATER, TYPES.OK, TYPES.REPORT, TYPES.REPORT]);
    expect(q.take()).toBeUndefined();
  });

  it('holds at most QUEUE_CAP, dropping the least urgent, newest packet', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    for (let i = 0; i < QUEUE_CAP; i++) expect(q.push(pkt(TYPES.REPORT, `r${i}`))).toBeUndefined();
    expect(q.push(pkt(TYPES.NEED, 'need'))?.id).toBe(`r${QUEUE_CAP - 1}`); // a need pushes the last report out
    expect(q.push(pkt(TYPES.REPORT, 'late'))?.id).toBe('late'); // a report into a full queue of reports and a need: itself
    expect(q.items).toHaveLength(QUEUE_CAP);
    expect(q.items[0].id).toBe('need');
  });

  it('takes out a relay heard again from another phone', () => {
    const q = createSendQueue<ReturnType<typeof pkt>>();
    q.push(pkt(TYPES.REPORT, 'a'));
    q.push(pkt(TYPES.REPORT, 'b'));
    expect(q.remove('a')?.id).toBe('a');
    expect(q.remove('a')).toBeUndefined();
    expect(q.items.map((x) => x.id)).toEqual(['b']);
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
    expect(statusText({ ...base, self: 'not-checked' })).toContain('Not checked whether your phone heard its own send');
    expect(statusText({ ...base, echo: { hops: 1, at } })).toMatch(/Heard relayed, 1 hop, .+ · LIVE\.$/);
    expect(statusText({ ...base, echo: { hops: 2, at } })).toMatch(/Heard relayed, 2 hops, /);
    const replies = [{ member: 4, code: HEARD_YOU }, { member: 5, code: ON_MY_WAY }, { member: 4, code: ON_MY_WAY }];
    expect(statusText({ ...base, replies: replies.slice(0, 1) })).toMatch(/Heard by 1 family phone · LIVE\.$/);
    expect(statusText({ ...base, replies })).toMatch(/Heard by 2 family phones · LIVE\.$/);
    expect(statusText({ ...base, type: TYPES.NEED, label: 'Medicine', replies })).toMatch(/Heard by 2 family phones, 2 on the way · LIVE\.$/);
  });
});
