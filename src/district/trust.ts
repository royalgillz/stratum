// District 7's chain checks, on a copy of a run's ledger: recompute the measured chain from its first entry, find the
// first entry whose stored hash no longer matches, and look for the digest last sent by sound in what the recomputed
// chain says. Also the edit Tamper makes, the published record's biggest gap, and the case ratio. Pure: the page
// (district.ts) does the buttons, and the run's own ledger is never touched. Outside src/core; reads core only.
import type { LedgerEntry } from '../core/contracts.ts';
import { genesis, hashEntry, hex, type Chain } from '../core/witness/ledger.ts';
import type { LedgerRow } from './snapshot.ts';

export interface Audit {
  n: number; // entries checked
  broken: number | null; // the first entry whose stored hash does not match, counted from 1 as on screen
  later: number; // entries after it, untrusted with it
  head: string; // the recomputed head, the first 16 bytes as the page's digest
  digestAt: number | null; // where the digest sent by sound sits in the recomputed chain: 0 the empty chain, null not in it
}

/**
 * Walks `entries` from the chain's genesis, recomputing each hash from the one before. `digest` is the 12 hex
 * characters a LEDGER_HEAD packet carries: found only if every entry up to it is as it was when it was sent, so a
 * missing digest means the history before it was cut or rewritten.
 */
export function audit(entries: readonly LedgerEntry[], chain: Chain, digest?: string): Audit {
  let prev = genesis(chain), broken: number | null = null, digestAt: number | null = null;
  const d = digest?.toLowerCase(), seen = (h: Uint8Array, i: number) => { if (d && digestAt === null && hex(h).startsWith(d)) digestAt = i; };
  seen(prev, 0);
  entries.forEach((e, i) => {
    prev = hashEntry(prev, e);
    if (broken === null && hex(prev) !== e.hash) broken = i + 1;
    seen(prev, i + 1);
  });
  return { n: entries.length, broken, later: broken === null ? 0 : entries.length - broken, head: hex(prev).slice(0, 32), digestAt };
}

export interface Tamper { entries: LedgerEntry[]; at: number; kind: string; where: string; from: number; to: number; official: boolean }

/**
 * A copy of `measured` with its middle entry's value changed and its stored hash left as it was: to the official
 * figure for the same kind and place at that time when there is one that differs (the edit a record keeper would
 * want), otherwise to half the value. `at` counts from 1. Null for an empty chain.
 */
export function tamper(measured: readonly LedgerEntry[], official: readonly LedgerEntry[]): Tamper | null {
  if (!measured.length) return null;
  const i = Math.floor((measured.length - 1) / 2), e = measured[i]!;
  const theirs = official.filter((o) => o.kind === e.kind && o.where === e.where && o.t <= e.t).at(-1)?.value;
  const isOfficial = theirs !== undefined && theirs !== e.value;
  const to = isOfficial ? theirs : e.value ? e.value / 2 : 1;
  const entries = measured.map((x, k) => (k === i ? { ...x, value: to } : { ...x }));
  return { entries, at: i + 1, kind: e.kind, where: e.where, from: e.value, to, official: isOfficial };
}

/** The row whose measured and official values differ most for their size (both kept; null when none has both). */
export function biggestGap(rows: readonly LedgerRow[]): LedgerRow | null {
  const gap = (r: LedgerRow) => {
    if (r.measured === undefined || r.official === undefined) return -1;
    const m = Math.max(Math.abs(r.measured), Math.abs(r.official));
    return m ? Math.abs(r.measured - r.official) / m : 0;
  };
  return rows.reduce<LedgerRow | null>((a, r) => (gap(r) >= 0 && (!a || gap(r) > gap(a)) ? r : a), null);
}

/** Real cases per case on an official count that misses a share `err` of them (its relative error, the count low). */
export const casesPerOfficial = (err: number) => 1 / (1 - err);
