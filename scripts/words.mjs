#!/usr/bin/env node
// The local word check (house rule: no tooling names and no other teams' or companies' names in the repo).
// It reads one case-insensitive JavaScript regular expression per line from <git common dir>/info/stratum-words
// (a line starting with '#' is a comment). The list stays inside .git, untracked, because a tracked list would itself
// put those names in the repo. No list, or an empty one, fails: the check never passes by default.
//
//   node scripts/words.mjs              HEAD's files, every file version and every commit message not yet on a remote
//                                       (the close-out)
//   node scripts/words.mjs --pre-push   the pre-push hook: the same for each pushed commit, so a word added in one commit
//                                       and removed in a later one is still caught
//   node scripts/words.mjs --install    writes that hook (npm run hooks)
//   --range <a..b>                      b's files, and every file version and commit message b adds over a, pushed or
//                                       not (a wave's close-out after the branch is pushed: --range main..wave4/all)
//   --list <file>                       another list (the unit test's fixture)
// Commit messages are also checked for an em-dash, without the list. Exits 1 with "file:line" or "commit" lines naming
// the pattern that matched.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 30 });
const fail = (msg) => { console.error(msg); process.exit(1); };

if (args.includes('--install')) {
  const hook = resolve(git('rev-parse', '--git-path', 'hooks').trim(), 'pre-push');
  const body = '#!/bin/sh\n# Installed by npm run hooks: the word check on every push.\nexec node scripts/words.mjs --pre-push\n';
  if (existsSync(hook) && readFileSync(hook, 'utf8') !== body) fail(`words: ${hook} exists and is not this check; merge it by hand`);
  writeFileSync(hook, body, { mode: 0o755 });
  console.log(`words: pre-push hook installed at ${hook}`);
  process.exit(0);
}

const at = args.indexOf('--list');
const listFile = at >= 0 ? args[at + 1] : resolve(git('rev-parse', '--git-common-dir').trim(), 'info', 'stratum-words');
if (!existsSync(listFile)) fail(`words: no word list at ${listFile}; the check fails closed until it exists`);
const patterns = readFileSync(listFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((p) => { try { return new RegExp(p, 'i'); } catch (e) { return fail(`words: bad pattern "${p}" in ${listFile}: ${e.message}`); } });
if (!patterns.length) fail(`words: ${listFile} holds no patterns; the check fails closed`);

const hits = [];
const scan = (where, text) => text.split('\n').forEach((line, i) => {
  for (const p of patterns) if (p.test(line)) hits.push(`${where}:${i + 1}: matches ${p}`);
});

const done = new Set(); // blob ids already scanned
/** Each [id, path] blob not scanned yet: its path, then its text (files with a NUL byte are binary and skipped). */
function scanBlobs(label, blobs) {
  blobs = blobs.filter(([id]) => !done.has(id) && done.add(id));
  if (!blobs.length) return;
  const out = execFileSync('git', ['cat-file', '--batch'], { input: blobs.map((b) => b[0]).join('\n') + '\n', maxBuffer: 1 << 30 });
  let pos = 0;
  for (const [id, path] of blobs) {
    const nl = out.indexOf(10, pos), size = Number(out.subarray(pos, nl).toString().split(' ')[2]);
    const body = out.subarray(nl + 1, nl + 1 + size);
    pos = nl + 1 + size + 1;
    const where = label ?? `blob ${id.slice(0, 7)}`;
    scan(`${where} path`, path);
    if (!body.subarray(0, 8000).includes(0)) scan(`${where}:${path}`, body.toString('utf8'));
  }
}

/** Every file in a commit's tree. */
const scanTree = (rev) => scanBlobs(rev.slice(0, 7), git('ls-tree', '-r', '-z', rev).split('\0').filter(Boolean)
  .map((l) => l.match(/^\d+ blob (\w+)\t(.*)$/s)).filter(Boolean).map((m) => [m[1], m[2]]));

// What a check covers beyond rev's own tree: what is not yet on a remote, or with --range a..b what b adds over a.
const range = args.includes('--range') ? args[args.indexOf('--range') + 1]?.split('..') : null;
if (range && (range.length !== 2 || !range[0] || !range[1])) fail('words: --range takes <a..b>, for example main..wave4/all');
const base = range ? range[0] : '--remotes';

/** Every file version reachable from rev and not on any remote-tracking branch: what a push publishes, history included. */
function scanNew(rev) {
  const objs = git('rev-list', '--objects', rev, '--not', base).split('\n').map((l) => l.match(/^(\w+) (.+)$/)).filter(Boolean);
  if (!objs.length) return;
  const types = execFileSync('git', ['cat-file', '--batch-check=%(objecttype)'], { input: objs.map((o) => o[1]).join('\n') + '\n', encoding: 'utf8', maxBuffer: 1 << 30 }).split('\n');
  scanBlobs(undefined, objs.filter((_, i) => types[i] === 'blob').map((o) => [o[1], o[2]]));
}

/** Every commit message reachable from rev and not on any remote-tracking branch. */
function scanMessages(rev) {
  for (const entry of git('log', '-z', '--format=%H%n%B', rev, '--not', base).split('\0').filter(Boolean)) {
    const [sha, ...msg] = entry.split('\n');
    scan(`commit ${sha.slice(0, 7)} message`, msg.join('\n'));
    if (msg.join('\n').includes(String.fromCharCode(0x2014))) hits.push(`commit ${sha.slice(0, 7)} message: em-dash`);
  }
}

const revs = args.includes('--pre-push')
  ? readFileSync(0, 'utf8').split('\n').map((l) => l.split(' ')[1]).filter((sha) => sha && !/^0+$/.test(sha)) // "<ref> <sha> <remote ref> <remote sha>"; zeros delete
  : [range ? range[1] : 'HEAD'];
for (const rev of revs) {
  scanTree(rev);
  scanNew(rev);
  scanMessages(rev);
}
if (hits.length) fail(`words: ${hits.length} match(es) against the local word list:\n${hits.join('\n')}`);
console.log(`words: ${patterns.length} patterns, ${revs.length} commit(s) checked, clean`);
