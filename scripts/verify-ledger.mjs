#!/usr/bin/env node
// Checks a STRATUM ledger with nothing but Node: no project code, no dependency, so anyone holding a copy of a ledger
// can check it without trusting this repository's build. It walks both chains from their first entry and prints PASS,
// or the first entry whose stored hash does not match, counted from 1.
//   node scripts/verify-ledger.mjs <ledger.json> [--digest <hex>]
// <ledger.json> holds { "measured": [...], "official": [...] } (or the same under "ledger"), each entry
// { t, kind, where, value, source, hash } as the witness writes it. --digest takes the hex a LEDGER_HEAD packet carries
// (12 characters, or more of the head) and says whether the recomputed measured chain holds it: a digest sent earlier
// is found only if nothing before it was cut or rewritten.
// Exits 0 when both chains pass (and the digest, if given, is found), 1 when not, 2 on bad input.
//
// The hash rule (src/core/witness/ledger.ts, restated here so this file stands alone):
//   genesis(chain) = SHA-256(UTF-8 "STRATUM-ledger-v1:" + chain), chain "measured" or "official"
//   hash(entry)    = SHA-256(previous hash, 32 bytes
//                            || t as a float64, big-endian || value as a float64, big-endian (-0 hashed as 0)
//                            || for kind, where and source in turn: its UTF-8 byte length as a uint16, big-endian,
//                               then its UTF-8 bytes)
//   An entry's "hash" is its hash in lower-case hex; the first entry's previous hash is the genesis.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const sha256 = (...parts) => parts.reduce((h, p) => h.update(p), createHash('sha256')).digest();
const genesis = (chain) => sha256(Buffer.from(`STRATUM-ledger-v1:${chain}`, 'utf8'));

function entryHash(prev, e) {
  const nums = Buffer.alloc(16);
  nums.writeDoubleBE(e.t === 0 ? 0 : e.t, 0);
  nums.writeDoubleBE(e.value === 0 ? 0 : e.value, 8);
  const strings = [e.kind, e.where, e.source].flatMap((s) => {
    const u = Buffer.from(s, 'utf8'), n = Buffer.alloc(2);
    n.writeUInt16BE(u.length);
    return [n, u];
  });
  return sha256(prev, nums, ...strings);
}

/** Walks one chain: the first bad entry (from 1) or null, and every recomputed hash in hex, genesis first. */
function walk(entries, chain) {
  let prev = genesis(chain), bad = null;
  const hashes = [prev.toString('hex')];
  entries.forEach((e, i) => {
    prev = entryHash(prev, e);
    hashes.push(prev.toString('hex'));
    if (bad === null && prev.toString('hex') !== e.hash) bad = i + 1;
  });
  return { bad, hashes };
}

const valid = (e) => e && Number.isFinite(e.t) && Number.isFinite(e.value) && [e.kind, e.where, e.source, e.hash].every((s) => typeof s === 'string');

function main(argv) {
  const args = [...argv], at = args.indexOf('--digest'), digest = at >= 0 ? args.splice(at, 2)[1]?.toLowerCase() : undefined;
  const [file, ...rest] = args;
  if (!file || rest.length || (at >= 0 && !/^[0-9a-f]{12,64}$/.test(digest ?? ''))) {
    console.error('usage: node scripts/verify-ledger.mjs <ledger.json> [--digest <12 to 64 hex characters>]');
    return 2;
  }
  let ledger;
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    ledger = j.ledger ?? j;
    for (const chain of ['measured', 'official']) if (!Array.isArray(ledger[chain]) || !ledger[chain].every(valid)) throw new Error(`no valid "${chain}" list`);
  } catch (e) {
    console.error(`cannot read ${file}: ${e.message}`);
    return 2;
  }
  let ok = true, measured = null;
  for (const chain of ['measured', 'official']) {
    const list = ledger[chain], r = walk(list, chain);
    if (chain === 'measured') measured = r;
    if (r.bad === null) console.log(`${chain}: PASS, ${list.length} entries, head ${r.hashes.at(-1).slice(0, 32)}`);
    else {
      ok = false;
      console.log(`${chain}: FAIL at #${r.bad} of ${list.length}, ${list.length - r.bad} later entries untrusted`);
    }
  }
  if (digest) {
    const i = measured.hashes.findIndex((h) => h.startsWith(digest));
    if (i >= 0) console.log(`digest ${digest}: found at #${i}${i ? '' : ' (the empty chain)'}, nothing before it cut or rewritten`);
    else {
      ok = false;
      console.log(`digest ${digest}: not in the measured chain, history cut or rewritten`);
    }
  }
  return ok ? 0 : 1;
}

process.exitCode = main(process.argv.slice(2));
