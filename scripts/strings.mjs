// The translator's file (FT-12): every English phone string as CSV, one row a key: the key, the English, where it
// shows, a length limit (the English text plus 35%, the length the pseudo-locale tests every layout at) and an empty
// column for the translation. With --lang <code>, only the keys that language's catalogue lacks. Written on demand to
// standard output or --out <file>, never committed. Nothing here translates: a translation comes from a person and is
// reviewed by a native speaker before the language is offered (D-12, REVIEWED in src/phone/i18n.ts).
//
//   node scripts/strings.mjs                      every English string
//   node scripts/strings.mjs --lang uk --out uk.csv   what the Ukrainian catalogue still lacks
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const I18N = join(ROOT, 'src/phone/i18n');

/** One language's catalogue, { namespace: { key: [text, hollow] } }; Hollow-only files marked. */
async function catalogue(lang) {
  const out = {};
  let files = [];
  try { files = readdirSync(join(I18N, lang)).filter((f) => f.endsWith('.ts')); } catch { return out; }
  for (const f of files) {
    const ns = f.replace(/(\.hollow)?\.ts$/, ''), hollow = f.endsWith('.hollow.ts');
    const strings = (await import(pathToFileURL(join(I18N, lang, f)).href)).default;
    for (const [k, v] of Object.entries(strings)) (out[ns] ??= {})[k] = [v, hollow];
  }
  return out;
}

/** The source files (outside the catalogues and tests) that name `ns.key`. */
function sources() {
  const files = ['src/phone', 'src/board'].flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(ts|html)$/.test(f.name) && !f.name.endsWith('.test.ts') && !/[\\/]i18n([\\/]|$)/.test(f.parentPath))
    .map((f) => join(f.parentPath, f.name)));
  return files.map((f) => [relative(ROOT, f).replaceAll('\\', '/'), readFileSync(f, 'utf8')]);
}

const csv = (cells) => cells.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',');

/** The CSV rows: a header, then one row per English key, or per key `lang` lacks. */
export async function rows(lang) {
  const en = await catalogue('en'), other = lang ? await catalogue(lang) : {}, src = sources();
  const out = [csv(['key', 'english', 'where', 'max_length', 'translation'])];
  for (const [ns, strings] of Object.entries(en)) {
    for (const [k, [text, hollow]] of Object.entries(strings)) {
      if (lang && other[ns]?.[k]) continue;
      const key = `${ns}.${k}`, quoted = new RegExp(`['"\`]${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
      const where = src.filter(([, body]) => quoted.test(body)).map(([f]) => f).join(' ') || `built at run time (${ns})`;
      const visible = text.replace(/<[^>]*>|&#?\w+;/g, '').length;
      out.push(csv([key, text, hollow ? `${where}; the Hollow only` : where, Math.ceil(visible * 1.35), '']));
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const text = `${(await rows(arg('--lang'))).join('\n')}\n`;
  const out = arg('--out');
  if (out) writeFileSync(out, text);
  else process.stdout.write(text);
}
