#!/usr/bin/env node
// npm run release:zip (it runs npm run build:field first): the self-hostable release. Zips the field build as `site/`,
// with the host-it-yourself readme (docs/partner-pack/host-it-yourself.md) as README.md and SHA256SUMS listing each
// file's SHA-256, and writes the zip's own SHA-256 beside it. It refuses a folder holding anything outside the field
// build (D-18): a page other than FIELD_PAGES, or anything but assets/, sw.js and FIELD_PUBLIC (vite.config.ts).
// The same files give the same zip, byte for byte: every entry carries one fixed date.
//   node scripts/release-zip.mjs [dir] [out]   dir defaults to dist-field; out to dist/release (ignored by git).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');

/** The files under dir, slash-separated and sorted. */
export const list = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();

/** Why a built file is not part of the field build, or '' when it is. */
export function notField(path, pages, pub) {
  if (path.endsWith('.html')) return pages.includes(path) ? '' : 'not a field page';
  if (path.startsWith('assets/') || path === 'sw.js' || pub.some((p) => path === p || path.startsWith(`${p}/`))) return '';
  return 'not a field file';
}

const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01, the earliest a zip can say, 00:00

/** A zip of `[name, bytes]` entries, each deflated where that is smaller, else stored. No zip64: under 65,535 entries
 *  and 4 GiB, which a field build is far below. */
export function zip(entries) {
  if (entries.length > 0xffff) throw new RangeError('too many entries for a zip without zip64');
  const parts = [], central = [];
  let at = 0;
  for (const [name, data] of entries) {
    const packed = deflateRawSync(data, { level: 9 }), deflated = packed.length < data.length, body = deflated ? packed : data;
    const n = Buffer.from(name, 'utf8');
    // The fields a local header (from byte 4) and a central header (from byte 6) share.
    const shared = (b, o) => {
      b.writeUInt16LE(20, o); b.writeUInt16LE(0x0800, o + 2); b.writeUInt16LE(deflated ? 8 : 0, o + 4); // version 2.0, UTF-8 names
      b.writeUInt16LE(0, o + 6); b.writeUInt16LE(DOS_DATE, o + 8);
      b.writeUInt32LE(crc32(data), o + 10); b.writeUInt32LE(body.length, o + 14); b.writeUInt32LE(data.length, o + 18);
      b.writeUInt16LE(n.length, o + 22);
    };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    shared(local, 4);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE(20, 4);
    shared(head, 6);
    head.writeUInt32LE(at, 42);
    parts.push(local, n, body);
    central.push(head, n);
    at += local.length + n.length + body.length;
    if (at > 0xffffffff) throw new RangeError('too large for a zip without zip64');
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}

/** Writes `<out>/<name>.zip` (README.md, SHA256SUMS and site/ holding dir) and `<name>.zip.sha256` beside it. */
export function release(dir, { readme, pages, pub, out, name }) {
  const files = list(dir);
  if (!files.length) throw new Error(`${dir} is empty: build first`);
  const bad = files.map((f) => [f, notField(f, pages, pub)]).filter(([, why]) => why);
  if (bad.length) throw new Error(bad.map(([f, why]) => `${f}: ${why}`).join('\n'));
  const entries = [['README.md', Buffer.from(readme, 'utf8')], ...files.map((f) => [`site/${f}`, readFileSync(join(dir, f))])];
  const sums = entries.map(([n, b]) => `${sha256(b)}  ${n}\n`).join('');
  const bytes = zip([...entries, ['SHA256SUMS', Buffer.from(sums, 'utf8')]]);
  const path = join(out, `${name}.zip`), hash = sha256(bytes);
  mkdirSync(out, { recursive: true });
  writeFileSync(path, bytes);
  writeFileSync(`${path}.sha256`, `${hash}  ${name}.zip\n`);
  return { path, hash, files: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir = 'dist-field', out = join('dist', 'release')] = process.argv.slice(2);
  const { FIELD_PAGES, FIELD_PUBLIC } = await import('../vite.config.ts');
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  let commit = '';
  try { commit = `-${execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()}`; } catch { /* not a git checkout */ }
  try {
    const r = release(dir, { readme: readFileSync('docs/partner-pack/host-it-yourself.md', 'utf8'), pages: FIELD_PAGES, pub: FIELD_PUBLIC, out, name: `stratum-field-${version}${commit}` });
    console.log(`release:zip: ${r.path} (${r.files} field files)\nSHA-256 ${r.hash}`);
  } catch (e) {
    console.error(`release:zip: ${e.message}`);
    process.exit(1);
  }
}
