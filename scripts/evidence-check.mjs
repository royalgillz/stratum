#!/usr/bin/env node
// Evidence regenerate-and-diff: reruns every generator behind public/evidence on this Node, into a scratch folder, and
// fails if any file differs by a single byte from the committed one. The files carry no timestamp, so the same code,
// data and Node write the same bytes. Run at every close-out and in CI, on the Node that .nvmrc pins.
// Usage: npm run evidence:check [-- --only seven-day,gecco] [--jobs 2] [--enf-data <dir>] [--keep]
// ENF-WHU's recordings are fetched, not committed (data/README.md): without them enf-whu.json is skipped, and said so.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const { values: args } = parseArgs({
  options: { only: { type: 'string' }, jobs: { type: 'string', default: '2' }, 'enf-data': { type: 'string' }, keep: { type: 'boolean', default: false } },
});
const enfData = resolve(args['enf-data'] ?? join(root, 'data/enf-whu'));
const GECCO_CSV = 'data/gecco2018/1_gecco2018_water_quality.csv'; // gecco.ts reads it from the working folder

// Each published file and the command that writes it (README, "Reproduce the evidence"), with its default output path.
const RUNS = {
  'seven-day': ['harness/run.ts', '--seeds', '20'],
  'stress-week': ['harness/run.ts', '--seeds', '20', '--script', 'stress-week'],
  '30-day': ['harness/run.ts', '--seeds', '20', '--days', '30'],
  ablations: ['harness/ablations.ts', '--seeds', '20'],
  sweeps: ['harness/sweeps.ts', '--seeds', '20'],
  gecco: ['harness/gecco.ts'],
  'enf-whu': ['harness/enf.ts', '--data', enfData],
};

const published = readdirSync(join(root, 'public/evidence')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const unknown = published.filter((f) => !(f in RUNS));
if (unknown.length) {
  console.error(`evidence:check: no generator listed for ${unknown.map((f) => `${f}.json`).join(', ')}: add it to RUNS in scripts/evidence-check.mjs`);
  process.exit(1);
}
const only = args.only?.split(',').map((s) => s.trim());
const bad = only?.filter((f) => !(f in RUNS)) ?? [];
if (bad.length) {
  console.error(`evidence:check: unknown --only ${bad.join(', ')}; known: ${Object.keys(RUNS).join(', ')}`);
  process.exit(2);
}
const jobs = Number(args.jobs);
if (!Number.isInteger(jobs) || jobs < 1) {
  console.error(`evidence:check: --jobs must be a positive integer, got ${args.jobs}`);
  process.exit(2);
}

const pinned = readFileSync(join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '');
if (process.versions.node !== pinned) console.warn(`evidence:check: running Node ${process.versions.node}; .nvmrc pins ${pinned}, so a difference may come from the Node version`);

const skipped = [];
let names = (only ?? Object.keys(RUNS)).filter((f) => published.includes(f));
if (names.includes('enf-whu') && !existsSync(enfData)) {
  skipped.push(`enf-whu.json (no recordings at ${enfData}; fetch them as data/README.md says, or pass --enf-data <dir>)`);
  names = names.filter((f) => f !== 'enf-whu');
}

// A scratch working folder: every generator writes its default path under it, and gecco.ts reads its CSV from it.
const work = mkdtempSync(join(tmpdir(), 'stratum-evidence-'));
mkdirSync(join(work, 'data/gecco2018'), { recursive: true });
copyFileSync(join(root, GECCO_CSV), join(work, GECCO_CSV));

const run = (name) => new Promise((done) => {
  const t0 = Date.now();
  const [script, ...rest] = RUNS[name];
  const child = spawn(process.execPath, [join(root, script), ...rest], { cwd: work, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => {
    const secs = Math.round((Date.now() - t0) / 1000);
    if (code !== 0) return done({ name, secs, problem: `the generator exited with ${code}\n${err.trim()}` });
    const made = join(work, 'public/evidence', `${name}.json`);
    if (!existsSync(made)) return done({ name, secs, problem: 'the generator wrote no file at its default path' });
    const same = readFileSync(made).equals(readFileSync(join(root, 'public/evidence', `${name}.json`)));
    done({ name, secs, problem: same ? '' : `differs from the committed file (regenerated copy: ${made})` });
  });
});

const results = [];
const queue = [...names];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) {
    const r = await run(queue.shift());
    console.log(`  ${r.problem ? 'FAIL' : 'same'} ${r.name}.json (${r.secs} s)`);
    results.push(r);
  }
}));

const failed = results.filter((r) => r.problem);
for (const s of skipped) console.log(`  skipped ${s}`);
if (failed.length) {
  console.error(failed.map((r) => `evidence:check: ${r.name}.json ${r.problem}`).join('\n'));
  console.error(`The regenerated files are kept in ${work}`);
  process.exit(1);
}
if (!args.keep) rmSync(work, { recursive: true, force: true });
console.log(`evidence:check: ${results.length} of ${published.length} files regenerated byte for byte${skipped.length ? `, ${skipped.length} skipped` : ''}`);
