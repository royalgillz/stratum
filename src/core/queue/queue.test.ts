import { describe, expect, it } from 'vitest';
import { TYPES } from '../packet/codec.ts';
import { CAP, classOf, createQueue, MAX_WAIT_MS, type QueueItem } from './queue.ts';

const item = (id: string, type: number, atMs = 0): QueueItem => ({ id, type, atMs, bytes: new Uint8Array(25) });
const drain = (q: ReturnType<typeof createQueue>, nowMs: number) => {
  const out: string[] = [];
  for (let x = q.next(nowMs); x; x = q.next(nowMs)) out.push(x.id);
  return out;
};

describe('send queue', () => {
  // @spec QUEUE-001
  it('ranks alerts and NEED first, then OK, then reports, digests and every other type', () => {
    expect([TYPES.NEED, TYPES.GRID_ALERT, TYPES.HOLD_WATER, TYPES.ROUTE].map(classOf)).toEqual([0, 0, 0, 0]);
    expect(classOf(TYPES.OK)).toBe(1);
    expect([TYPES.REPORT, TYPES.CODEBOOK, TYPES.LEDGER_HEAD, 8, 9, 10, 15].map(classOf)).toEqual([2, 2, 2, 2, 2, 2, 2]);
  });

  // @spec QUEUE-002
  it('sends the due item of the lowest rank first, then the earliest due, then the first pushed', () => {
    const q = createQueue();
    q.push(item('report', TYPES.REPORT, 0));
    q.push(item('ok', TYPES.OK, 0));
    q.push(item('need', TYPES.NEED, 0));
    q.push(item('alert-late', TYPES.ROUTE, 500));
    q.push(item('alert-early', TYPES.HOLD_WATER, 400));
    q.push(item('alert-early-2', TYPES.GRID_ALERT, 400));
    q.push(item('future', TYPES.NEED, 10_000));
    expect(q.next(-1)).toBeNull(); // nothing due yet: nothing leaves
    expect(q.size()).toBe(7);
    expect(drain(q, 1000)).toEqual(['need', 'alert-early', 'alert-early-2', 'alert-late', 'ok', 'report']);
    expect(q.size()).toBe(1); // not due before 10 s
    expect(q.next(10_000)!.id).toBe('future');
  });

  // @spec QUEUE-002
  it('ranks an item with alerts once it has waited past its class\'s maximum wait', () => {
    expect(MAX_WAIT_MS).toEqual([Infinity, 30_000, 60_000]);
    const q = createQueue();
    q.push(item('ok', TYPES.OK, 0));
    q.push(item('report', TYPES.REPORT, 0));
    q.push(item('alert', TYPES.HOLD_WATER, 20_000));
    expect(q.next(30_000)!.id).toBe('alert'); // the OK has waited exactly 30 s: not yet longer
    q.push(item('alert', TYPES.HOLD_WATER, 20_000));
    expect(q.next(30_001)!.id).toBe('ok'); // past 30 s it ranks with alerts and is older
    q.push(item('ok2', TYPES.OK, 59_000));
    expect(drain(q, 60_001)).toEqual(['report', 'alert', 'ok2']); // the report, past 60 s, is the oldest of rank 0
  });

  // @spec QUEUE-003
  it('holds at most 8 and drops the item that would leave last, which may be the new one', () => {
    expect(CAP).toBe(8);
    const q = createQueue();
    for (let i = 0; i < 4; i++) expect(q.push(item(`ok${i}`, TYPES.OK, i))).toBeNull();
    for (let i = 0; i < 4; i++) expect(q.push(item(`rep${i}`, TYPES.REPORT, i))).toBeNull();
    expect(q.push(item('need', TYPES.NEED, 9))!.id).toBe('rep3'); // the newest report goes
    expect(q.push(item('rep9', TYPES.REPORT, 0))!.id).toBe('rep2'); // equal class: the later atMs goes
    expect(q.push(item('rep-late', TYPES.REPORT, 50))!.id).toBe('rep-late'); // it would leave last: refused
    expect(q.size()).toBe(8);
    const tie = createQueue();
    for (let i = 0; i < 8; i++) tie.push(item(`r${i}`, TYPES.REPORT, 0));
    expect(tie.push(item('r8', TYPES.REPORT, 0))!.id).toBe('r8'); // equal atMs: the latest push goes
  });

  // @spec QUEUE-004
  it('drops a cancelled item by id, and skips due items that are no longer live as they leave', () => {
    const q = createQueue();
    q.push(item('a', TYPES.OK, 0));
    q.push(item('b', TYPES.OK, 1));
    q.push(item('c', TYPES.OK, 2));
    q.push(item('d', TYPES.OK, 99));
    expect(q.drop('b')).toBe(true);
    expect(q.drop('b')).toBe(false);
    expect(q.next(10, (x) => x.id !== 'a')!.id).toBe('c'); // 'a' heard again while waiting: dropped, not returned
    expect(q.size()).toBe(1);
    expect(q.next(10, () => false)).toBeNull(); // 'd' is not due, so it stays, unasked
    expect(q.size()).toBe(1);
    expect(q.next(99)!.id).toBe('d'); // live defaults to always true
  });

  // @spec QUEUE-005
  it('is deterministic, keeps no clock, and refuses times that are not finite without changing anything', () => {
    const run = () => {
      const q = createQueue();
      const out: (string | null)[] = [];
      [TYPES.OK, TYPES.REPORT, TYPES.NEED, TYPES.OK, TYPES.ROUTE, 9, TYPES.OK, TYPES.REPORT, TYPES.NEED, TYPES.OK]
        .forEach((t, i) => out.push(q.push(item(`p${i}`, t, (i * 7919) % 50_000))?.id ?? null));
      return [...out, ...drain(q, 100_000)];
    };
    expect(run()).toEqual(run());
    const q = createQueue();
    q.push(item('a', TYPES.OK, 0));
    expect(() => q.push(item('x', TYPES.OK, NaN))).toThrow(RangeError);
    expect(() => q.push(item('x', TYPES.OK, Infinity))).toThrow(RangeError);
    expect(() => q.next(NaN)).toThrow(RangeError);
    expect(q.size()).toBe(1);
    expect(q.next(0)!.id).toBe('a');
  });
});
