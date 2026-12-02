// The release guard on throwaway folders: what must never ship in dist/ fails it, a clean build passes.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script, no type declarations
import { pattern, problems } from './guard-dist.mjs';

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A folder holding these files. */
function folder(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'stratum-dist-'));
  made.push(dir);
  for (const [f, s] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  }
  return dir;
}
const CLEAN = { 'index.html': '<!doctype html>', 'assets/app-1a2b.js': 'export {}', 'vendor/ggwave/LICENSE': 'MIT' };
const EXCLUDE = '# local only\nNOTES.md\nprivate/\n/top-only.txt\ndocs/draft.md\n*.log\n!kept.log\npublic/local.png\n';

describe('guard-dist', () => {
  it('passes a clean build', () => {
    expect(problems(folder(CLEAN), EXCLUDE)).toEqual([]);
  });

  it('fails on key material, .env files, spike pages and paths the local exclude file names', () => {
    const dir = folder({
      ...CLEAN,
      'release.keystore': 'x', 'certs/site.pem': 'x', 'id_ed25519': 'x',
      'assets/leak-9f.js': 'const k = "-----BEGIN OPENSSH PRIVATE KEY-----";',
      '.env': 'A=1', 'sub/.env.production': 'A=1',
      'spikes/packets.html': '<!doctype html>',
      'NOTES.md': 'x', 'src/NOTES.md': 'x', 'private/a/b.txt': 'x', 'top-only.txt': 'x', 'docs/draft.md': 'x', 'build.log': 'x',
      'local.png': 'x', // public/local.png in the checkout: public/ files land at the root of dist
    });
    expect(problems(dir, EXCLUDE).sort()).toEqual([
      '.env: .env file',
      'NOTES.md: matches a local exclude pattern (NOTES.md)',
      'assets/leak-9f.js: holds a private key',
      'build.log: matches a local exclude pattern (*.log)',
      'certs/site.pem: key material',
      'docs/draft.md: matches a local exclude pattern (docs/draft.md)',
      'id_ed25519: key material',
      'local.png: matches a local exclude pattern (public/local.png)',
      'private/a/b.txt: matches a local exclude pattern (private/)',
      'release.keystore: key material',
      'spikes/packets.html: spike page',
      'src/NOTES.md: matches a local exclude pattern (NOTES.md)',
      'sub/.env.production: .env file',
      'top-only.txt: matches a local exclude pattern (/top-only.txt)',
    ]);
  });

  it('reads exclude patterns as git does: anchored with a slash, any depth without, folders with a trailing slash', () => {
    expect(pattern('/top-only.txt').test('a/top-only.txt')).toBe(false);
    expect(pattern('docs/draft.md').test('x/docs/draft.md')).toBe(false);
    expect(pattern('private/').test('private')).toBe(false); // a file, not the folder
    expect(pattern('a/**').test('a/b/c.txt')).toBe(true);
    expect(pattern('**/cache/').test('x/y/cache/z')).toBe(true);
    expect(pattern('file?.md').test('file1.md')).toBe(true);
  });

  it('runs as a script: exit 1 with one line per problem, exit 0 when clean', () => {
    const run = (dir: string) => spawnSync(process.execPath, [resolve('scripts/guard-dist.mjs'), dir, '--exclude', join(dir, 'none')], { encoding: 'utf8' });
    const bad = run(folder({ ...CLEAN, '.env': 'A=1' }));
    expect(bad.status).toBe(1);
    expect(bad.stderr.trim()).toBe('.env: .env file');
    expect(run(folder(CLEAN)).status).toBe(0);
  });
});
