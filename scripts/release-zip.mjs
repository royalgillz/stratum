#!/usr/bin/env node
// npm run release:zip, after npm run build:field: the self-hostable release (4F.6).
// shortcut: lists the field build's files with their SHA-256 and writes no zip yet; 4F.6 writes the zip, its SHA-256
// file and the host-it-yourself readme here.
//   node scripts/release-zip.mjs [dir]   dir defaults to dist-field.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const dir = process.argv[2] ?? 'dist-field';
const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
for (const f of files) console.log(`${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}`);
console.log(`release:zip: ${files.length} field files in ${dir}; no zip written yet (4F.6).`);
