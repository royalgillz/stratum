// The stand-alone ledger checker on ledgers the witness itself writes: one as written passes, one edited value fails at
// its entry, a digest is found until the history before it changes, and the script imports nothing but node: modules.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { World } from '../src/core/contracts.ts';
import { createWitness } from '../src/core/witness/witness.ts';

const dir = mkdtempSync(join(tmpdir(), 'stratum-ledger-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const SCRIPT = 'scripts/verify-ledger.mjs'; // vitest runs from the repo root

/** A week of the kinds a run keeps, written by the witness: official figures beside measured ones. */
function ledger(): World['ledger'] {
  let t = 0;
  const l: World['ledger'] = { measured: [], official: [] }, w = createWitness({ now: () => t, ledger: l });
  for (let d = 1; d <= 7; d++) {
    t = d * 86400 + 0.5;
    w.observe('cases', 'district', 10 * d, 'official:clinic');
    w.observe('cases', 'district', 41.5 * d, 'estimate:capture-recapture');
    w.observe('water.toc', `L${(d % 6) + 1}`, d === 3 ? -0 : 0.5 + d / 100, 'sensor:toc'); // -0 hashes as 0
    w.observe('surface.band', 'surface', d % 4, 'crew: Ñandú'); // UTF-8 beyond ASCII
  }
  return l;
}
let n = 0;
function run(l: unknown, ...args: string[]) {
  const file = join(dir, `ledger-${n++}.json`);
  writeFileSync(file, typeof l === 'string' ? l : JSON.stringify(l));
  const r = spawnSync(process.execPath, [SCRIPT, file, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim().split('\n'), err: r.stderr };
}

describe('verify-ledger', { timeout: 30_000 }, () => { // each test starts Node a few times
  it('passes both chains of a ledger the witness wrote, with the head the page shows', () => {
    const l = ledger(), r = run(l);
    expect(r.code).toBe(0);
    expect(r.out).toEqual([
      `measured: PASS, 21 entries, head ${l.measured.at(-1)!.hash.slice(0, 32)}`,
      `official: PASS, 7 entries, head ${l.official.at(-1)!.hash.slice(0, 32)}`,
    ]);
    expect(run({ ledger: l }).code, 'the same under "ledger"').toBe(0);
  });

  it('fails at the edited entry, counted from 1, in the chain that holds it', () => {
    const l = ledger();
    l.measured[8] = { ...l.measured[8]!, value: l.measured[8]!.value + 1 };
    const r = run(l);
    expect(r.code).toBe(1);
    expect(r.out[0]).toBe('measured: FAIL at #9 of 21, 12 later entries untrusted');
    expect(r.out[1]).toMatch(/^official: PASS/);
    const o = ledger();
    o.official[0] = { ...o.official[0]!, where: 'L1' };
    expect(run(o).out[1]).toBe('official: FAIL at #1 of 7, 6 later entries untrusted');
  });

  it('finds a digest sent by sound until the history before it is cut or rewritten', () => {
    const l = ledger(), sent = l.measured[11]!.hash.slice(0, 12);
    expect(run(l, '--digest', sent).out[2]).toBe(`digest ${sent}: found at #12, nothing before it cut or rewritten`);
    expect(run(l, '--digest', sent.toUpperCase()).code).toBe(0);
    const cut = { ...l, measured: l.measured.slice(0, 11) };
    const r = run(cut, '--digest', sent);
    expect(r.code).toBe(1);
    expect(r.out[2]).toBe(`digest ${sent}: not in the measured chain, history cut or rewritten`);
    const early = { ...l, measured: l.measured.map((e, i) => (i === 2 ? { ...e, value: 9 } : e)) };
    expect(run(early, '--digest', sent).out[2]).toMatch(/not in the measured chain/);
  });

  it('says how to use it on bad input', () => {
    expect(run('not json').code).toBe(2);
    expect(run({ measured: [] }).code).toBe(2);
    expect(run(ledger(), '--digest', 'xyz').code).toBe(2);
    expect(run(ledger(), '--digest').code).toBe(2);
  });

  it('imports only node: modules, so it runs on a bare Node with nothing from this repository', () => {
    const src = readFileSync(SCRIPT, 'utf8'), from = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(0);
    expect(from.every((m) => m!.startsWith('node:'))).toBe(true);
    expect(src).not.toMatch(/\brequire\(|import\(/);
  });
});
