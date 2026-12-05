#!/usr/bin/env node
// The fiction scan (4A.1): the field build is for real places, so no word of the Hollow's story may ship in it, in the
// pages, scripts, styles or manifests it serves. Run after npm run build:field.
//   node scripts/fiction-scan.mjs [dir]   dir defaults to dist-field.
// Exits 1 with one line per find: the file, the word and the text around it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The story's names and the demo's own pages. Case matters where a lower-case word is plain English or code
 *  ("hollow", the Hollow profile's name in code). */
export const FICTION = [/\bHollow\b/g, /\bDirectorate\b/g, /\bDistrict 7\b/g, /\bjudge mode\b/gi, /\bjudge\.html\b/g, /\bAna Reyes\b/g, /\bAna's\b/g];
const TEXT = /\.(html|js|mjs|css|json|webmanifest|svg|txt)$/i;

/** Every fiction word in the text files under `dir`, one line each. */
export function scan(dir) {
  const out = [];
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && TEXT.test(f.name))) {
    const path = relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/'), text = readFileSync(join(f.parentPath, f.name), 'utf8');
    for (const re of FICTION) {
      for (const m of text.matchAll(re)) out.push(`${path}: "${m[0]}" in "${text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ')}"`);
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? 'dist-field';
  if (!existsSync(dir)) { console.error(`fiction-scan: ${dir} does not exist; run npm run build:field first`); process.exit(1); }
  const found = scan(dir);
  if (found.length) { console.error(`${found.length} fiction word(s) in ${dir}:\n${found.join('\n')}`); process.exit(1); }
  console.log(`fiction-scan: ${dir} is clean`);
}
