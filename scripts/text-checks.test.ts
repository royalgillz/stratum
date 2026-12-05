// The text checks on throwaway git repositories: the em-dash scan in check.mjs and the word check in words.mjs.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const EM = String.fromCharCode(0x2014); // this file must hold no em-dash itself
const WORD = 'Zorbleflux'; // a fixture word no real list holds
const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A new repository with these files committed under this message. */
function repo(files: Record<string, string>, message = 'Fixture') {
  const dir = mkdtempSync(join(tmpdir(), 'stratum-text-'));
  made.push(dir);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  for (const [f, s] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  }
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return { dir, sha: git('rev-parse', 'HEAD').trim() };
}
const run = (script: string, args: string[], cwd: string, input = '') =>
  spawnSync(process.execPath, [resolve('scripts', script), ...args], { cwd, input, encoding: 'utf8' });

// Each test spawns git and node several times, which takes seconds on Windows; the 5 s default fails under load.
describe('check.mjs em-dash scan', { timeout: 30_000 }, () => {
  it('fails on an em-dash in any tracked or new text file, ROADMAP.md and a .yml included, and spares vendored files', () => {
    const { dir } = repo({
      'ROADMAP.md': `# Roadmap\nNow ${EM} later\n`,
      '.github/workflows/ci.yml': `name: CI ${EM} checks\n`,
      'public/vendor/lib.js': `// ${EM} vendored\n`,
      'clean.md': 'No dash here.\n',
    });
    writeFileSync(join(dir, 'notes.txt'), `new ${EM} file\n`); // not yet added
    const r = run('check.mjs', [dir], resolve('.'));
    expect(r.status).toBe(1);
    expect(r.stderr.trim().split('\n').sort()).toEqual([
      '.github/workflows/ci.yml:1: em-dash (use a comma, colon or parentheses)',
      'ROADMAP.md:2: em-dash (use a comma, colon or parentheses)',
      'notes.txt:1: em-dash (use a comma, colon or parentheses)',
    ]);
  });

  it('passes a clean repository', () => {
    const { dir } = repo({ 'README.md': 'Plain text, a comma, a colon: fine.\n' });
    expect(run('check.mjs', [dir], resolve('.')).status).toBe(0);
  });
});

describe('words.mjs word check', { timeout: 30_000 }, () => {
  const list = join(mkdtempSync(join(tmpdir(), 'stratum-list-')), 'words');
  made.push(dirname(list));
  writeFileSync(list, `# fixture list\n\n\\b${WORD.toLowerCase()}\\b\n`);

  it('passes clean files and messages', () => {
    const { dir } = repo({ 'README.md': 'Nothing to see.\n' });
    const r = run('words.mjs', ['--list', list], dir);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it('names the file and line, or the commit, that holds a listed word, in any case', () => {
    expect(run('words.mjs', ['--list', list], repo({ 'docs/a.md': `one\nby ${WORD.toUpperCase()}\n` }).dir).stderr).toContain(':docs/a.md:2: matches');
    const { dir, sha } = repo({ 'a.md': 'fine\n' }, `Fix\n\nHelped by ${WORD}`);
    const r = run('words.mjs', ['--list', list], dir);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`commit ${sha.slice(0, 7)} message:3: matches`);
  });

  it('as the pre-push hook, checks each pushed commit', () => {
    const { dir, sha } = repo({ 'a.md': `${WORD}\n` });
    const r = run('words.mjs', ['--pre-push', '--list', list], dir, `refs/heads/main ${sha} refs/heads/main ${'0'.repeat(40)}\n`);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${sha.slice(0, 7)}:a.md:1: matches`);
  });

  it('as the pre-push hook, catches a word added in one commit and removed in the next, and an em-dash in a message', () => {
    const { dir } = repo({ 'a.md': `${WORD}\n` });
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', ...a], { cwd: dir, encoding: 'utf8' });
    writeFileSync(join(dir, 'a.md'), 'fine\n');
    git('commit', '-q', '-am', `Tidy ${EM} done`);
    const tip = git('rev-parse', 'HEAD').trim();
    const r = run('words.mjs', ['--pre-push', '--list', list], dir, `refs/heads/main ${tip} refs/heads/main ${'0'.repeat(40)}\n`);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/blob [0-9a-f]{7}:a\.md:1: matches/);
    expect(r.stderr).not.toContain(`${tip.slice(0, 7)}:a.md`); // the tip itself is clean
    expect(r.stderr).toContain(`commit ${tip.slice(0, 7)} message: em-dash`);
  });

  it('with --range a..b, checks every file version and message b adds over a, as a pushed branch is closed out', () => {
    const { dir, sha: base } = repo({ 'a.md': 'fine\n' });
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.com', ...a], { cwd: dir, encoding: 'utf8' });
    writeFileSync(join(dir, 'a.md'), `${WORD}\n`);
    git('commit', '-q', '-am', `Add, by ${WORD}`);
    writeFileSync(join(dir, 'a.md'), 'fine again\n');
    git('commit', '-q', '-am', 'Tidy');
    const r = run('words.mjs', ['--range', `${base}..HEAD`, '--list', list], dir);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/blob [0-9a-f]{7}:a\.md:1: matches/);
    expect(r.stderr).toMatch(/commit [0-9a-f]{7} message:1: matches/);
    expect(run('words.mjs', ['--range', 'HEAD..HEAD', '--list', list], dir).status).toBe(0); // nothing added: the clean tip only
    expect(run('words.mjs', ['--range', 'HEAD', '--list', list], dir).stderr).toContain('--range takes <a..b>');
  });

  it('fails closed with no list, or a list with no patterns', () => {
    const { dir } = repo({ 'a.md': 'fine\n' });
    expect(run('words.mjs', [], dir).stderr).toMatch(/no word list at .*stratum-words; the check fails closed/);
    expect(run('words.mjs', [], dir).status).toBe(1);
    const empty = join(dirname(list), 'empty');
    writeFileSync(empty, '# nothing yet\n');
    expect(run('words.mjs', ['--list', empty], dir).status).toBe(1);
  });
});
