// Ranked send queue (design: docs/intent/queue/queue-design.md): what goes on air next, for the phone and District 7.
// Pure: no clock, no randomness; the caller owns the speaker and asks for the next item when it is free.
import { TYPES } from '../packet/codec.ts';

export interface QueueItem { id: string; type: number; atMs: number; bytes: Uint8Array }

// Every value below is listed in docs/params.md.
export const CAP = 8;
export const MAX_WAIT_MS = [Infinity, 30_000, 60_000] as const; // per class: past it, an item ranks with alerts

const FIRST = new Set<number>([TYPES.NEED, TYPES.GRID_ALERT, TYPES.HOLD_WATER, TYPES.ROUTE]);

/** 0: alerts and NEED; 1: OK; 2: everything else (reports, codebook, ledger digests, types not yet defined). */
// @spec QUEUE-001
export const classOf = (type: number) => (FIRST.has(type) ? 0 : type === TYPES.OK ? 1 : 2);

const finite = (name: string, x: number) => {
  if (!Number.isFinite(x)) throw new RangeError(`${name} ${x} is not finite`);
};

// @spec QUEUE-005
export function createQueue<T extends QueueItem = QueueItem>() {
  const items: { item: T; seq: number }[] = [];
  let seq = 0;

  // Static order (no promotion): lower class, then earlier atMs, then earlier push.
  const before = (a: { item: T; seq: number }, b: { item: T; seq: number }, ra = classOf(a.item.type), rb = classOf(b.item.type)) =>
    ra - rb || a.item.atMs - b.item.atMs || a.seq - b.seq;

  /** Adds an item; returns the one dropped to stay within CAP (perhaps this one), or null. */
  // @spec QUEUE-003
  function push(item: T): T | null {
    finite('atMs', item.atMs);
    items.push({ item, seq: seq++ });
    if (items.length <= CAP) return null;
    let last = 0;
    for (let i = 1; i < items.length; i++) if (before(items[i]!, items[last]!) > 0) last = i;
    return items.splice(last, 1)[0]!.item;
  }

  /** Removes and returns the first due item that is still live; due items that are not live are dropped on the way. */
  // @spec QUEUE-002, QUEUE-004
  function next(nowMs: number, live: (item: T) => boolean = () => true): T | null {
    finite('nowMs', nowMs);
    const rank = (x: { item: T }) => {
      const c = classOf(x.item.type);
      return nowMs - x.item.atMs > MAX_WAIT_MS[c] ? 0 : c;
    };
    for (;;) {
      let best = -1;
      for (let i = 0; i < items.length; i++) {
        if (items[i]!.item.atMs > nowMs) continue;
        if (best < 0 || before(items[i]!, items[best]!, rank(items[i]!), rank(items[best]!)) < 0) best = i;
      }
      if (best < 0) return null;
      const { item } = items.splice(best, 1)[0]!;
      if (live(item)) return item;
    }
  }

  // @spec QUEUE-004
  function drop(id: string) {
    const i = items.findIndex((x) => x.item.id === id);
    if (i >= 0) items.splice(i, 1);
    return i >= 0;
  }

  return { push, next, drop, size: () => items.length };
}
