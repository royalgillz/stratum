// The release zip on throwaway folders: it lists only the field build's files (plus its readme and SHA256SUMS), each
// file comes back byte for byte with its CRC, the checksums inside and beside it match, and anything outside the field
// build is refused.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { FIELD_PAGES, FIELD_PUBLIC } from '../vite.config.ts';
// @ts-expect-error: a plain .mjs script, no type declarations
import { release, sha256, zip } from './release-zip.mjs';

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'stratum-zip-')); made.push(d); return d; };

/** A folder holding these files. */
function folder(files: Record<string, string | Buffer>) {
  const dir = temp();
  for (const [f, s] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  }
  return dir;
}

/** The entries of a zip, read from its central directory, each checked against its local header and CRC. */
function unzip(b: Buffer) {
  const end = b.length - 22;
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    const method = b.readUInt16LE(at + 10), crc = b.readUInt32LE(at + 16), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24);
    const n = b.readUInt16LE(at + 28), name = b.toString('utf8', at + 46, at + 46 + n), local = b.readUInt32LE(at + 42);
    expect(b.readUInt32LE(local)).toBe(0x04034b50);
    expect(b.toString('utf8', local + 30, local + 30 + n)).toBe(name);
    const body = b.subarray(local + 30 + n, local + 30 + n + packed);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect([method, data.length, crc32(data)]).toEqual([method === 8 ? 8 : 0, size, crc]);
    out.set(name, data);
    at += 46 + n;
  }
  return out;
}

const README = '# Host STRATUM yourself\n';
const FIELD = {
  ...Object.fromEntries(FIELD_PAGES.map((p) => [p, `<!doctype html><title>${p}</title>`])),
  'assets/app-1a2b.js': 'export {}\n'.repeat(500), // deflates
  'assets/noise.bin': Buffer.from(Array.from({ length: 64 }, (_, i) => (i * 97) % 256)), // stored: deflate would grow it
  'sw.js': 'self.addEventListener("fetch", () => {});',
  'vendor/ggwave/ggwave.js': 'var ggwave;', 'vendor/ggwave/LICENSE': 'MIT', 'fonts/OFL.txt': 'OFL', 'mark.svg': '<svg/>',
  'manifest-field.webmanifest': '{}',
};
const opts = (out: string) => ({ readme: README, pages: FIELD_PAGES, pub: FIELD_PUBLIC, out, name: 'stratum-field-test' });

describe('release zip', () => {
  it('lists only the field files, under site/, with the readme and SHA256SUMS, each file byte for byte', () => {
    const out = temp(), r = release(folder(FIELD), opts(out));
    const bytes = readFileSync(r.path), entries = unzip(bytes);
    expect([...entries.keys()]).toEqual(['README.md', ...Object.keys(FIELD).sort().map((f) => `site/${f}`), 'SHA256SUMS']);
    for (const [f, s] of Object.entries(FIELD)) expect(entries.get(`site/${f}`)).toEqual(Buffer.from(s));
    expect(entries.get('README.md')!.toString()).toBe(README);
    expect(r.files).toBe(Object.keys(FIELD).length);
    // Deflated where smaller, stored where not.
    const methods = new Map<string, number>();
    for (let at = bytes.readUInt32LE(bytes.length - 6), i = 0; i < entries.size; i++, at += 46 + bytes.readUInt16LE(at + 28))
      methods.set(bytes.toString('utf8', at + 46, at + 46 + bytes.readUInt16LE(at + 28)), bytes.readUInt16LE(at + 10));
    expect([methods.get('site/assets/app-1a2b.js'), methods.get('site/assets/noise.bin')]).toEqual([8, 0]);
  });

  it('carries checksums that match: SHA256SUMS for every file inside, the .sha256 file for the zip itself', () => {
    const out = temp(), r = release(folder(FIELD), opts(out));
    const bytes = readFileSync(r.path), entries = unzip(bytes);
    const sums = entries.get('SHA256SUMS')!.toString().trimEnd().split('\n').map((l) => l.split('  '));
    expect(sums.map(([, n]) => n)).toEqual([...entries.keys()].filter((n) => n !== 'SHA256SUMS'));
    for (const [hash, n] of sums) expect(sha256(entries.get(n!)!)).toBe(hash);
    expect(r.hash).toBe(sha256(bytes));
    expect(readFileSync(`${r.path}.sha256`, 'utf8')).toBe(`${sha256(bytes)}  stratum-field-test.zip\n`);
  });

  it('gives the same bytes for the same files', () => {
    const a = release(folder(FIELD), opts(temp())), b = release(folder(FIELD), opts(temp()));
    expect(readFileSync(a.path).equals(readFileSync(b.path))).toBe(true);
  });

  it('refuses anything outside the field build, and an empty folder', () => {
    for (const [extra, why] of [
      ['index.html', 'index.html: not a field page'],
      ['src/district/index.html', 'src/district/index.html: not a field page'],
      ['evidence/run.json', 'evidence/run.json: not a field file'],
      ['manifest.webmanifest', 'manifest.webmanifest: not a field file'],
    ]) expect(() => release(folder({ ...FIELD, [extra!]: 'x' }), opts(temp()))).toThrow(why);
    expect(() => release(temp(), opts(temp()))).toThrow('is empty');
  });

  it('writes names in UTF-8', () => {
    const entries = unzip(zip([['données é.txt', Buffer.from('x')]]));
    expect([...entries.keys()]).toEqual(['données é.txt']);
  });
});
