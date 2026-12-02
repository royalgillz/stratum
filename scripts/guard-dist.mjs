#!/usr/bin/env node
// The release guard (npm run guard:dist, after the build): fails if dist/ holds anything that must never ship.
//   - key material: key and keystore files by name, or a PEM private key in any file;
//   - .env files;
//   - the spike pages (served by npm run dev only);
//   - any path matching a pattern in the local git exclude file (<git dir>/info/exclude). The patterns are read at run
//     time, so no local file name is written in a tracked file. Files under public/ land at the root of dist/, so a
//     pattern is also tried with public/ in front.
//   node scripts/guard-dist.mjs [dir] [--exclude <file>]   dir defaults to dist; --exclude is the unit test's fixture.
// Exits 1 with one line per problem.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY_NAME = /(^|\/)(id_(rsa|dsa|ecdsa|ed25519)|[^/]+\.(pem|key|p8|p12|pfx|jks|keystore|gpg))$/i;
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
const ENV = /(^|\/)\.env(\.[^/]*)?$/;
const SPIKES = /^spikes\//;

/** One gitignore-style pattern as a test on a slash-separated path relative to dist (negations are not supported). */
export function pattern(p) {
  const dir = p.endsWith('/'), body = p.replace(/^\//, '').replace(/\/$/, '');
  const anchored = p.startsWith('/') || body.includes('/');
  const re = body.split(/(\*\*\/?|\*|\?)/).map((s) => (s === '**/' ? '(?:.*/)?' : s === '**' ? '.*' : s === '*' ? '[^/]*' : s === '?' ? '[^/]' : s.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('');
  // A directory pattern matches everything under it; a file pattern matches the path or a folder of that name.
  return new RegExp(`${anchored ? '^' : '(^|/)'}${re}${dir ? '/' : '(/|$)'}`, 'i'); // Windows checkouts ignore case
}

/** Problems in a built folder, one line each; `exclude`: the text of a git exclude file. */
export function problems(dir, exclude = '') {
  const tests = exclude.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('!')).map((l) => [l, pattern(l)]);
  const out = [];
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())) {
    const path = relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/');
    if (KEY_NAME.test(path)) out.push(`${path}: key material`);
    else if (PRIVATE_KEY.test(readFileSync(join(dir, path), 'latin1'))) out.push(`${path}: holds a private key`);
    if (ENV.test(path)) out.push(`${path}: .env file`);
    if (SPIKES.test(path)) out.push(`${path}: spike page`);
    for (const [l, re] of tests) if (re.test(path) || re.test(`public/${path}`)) out.push(`${path}: matches a local exclude pattern (${l})`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), at = args.indexOf('--exclude');
  const dir = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1)) ?? 'dist';
  let file = at >= 0 ? args[at + 1] : null;
  if (!file) {
    try { file = execFileSync('git', ['rev-parse', '--git-path', 'info/exclude'], { encoding: 'utf8' }).trim(); } catch { console.warn('guard: not a git checkout, so no local exclude patterns are checked'); }
  }
  if (!existsSync(dir)) { console.error(`guard: ${dir} does not exist; build first`); process.exit(1); }
  const found = problems(dir, file && existsSync(file) ? readFileSync(file, 'utf8') : '');
  if (found.length) { console.error(found.join('\n')); process.exit(1); }
  console.log(`guard: ${dir} is clean`);
}
