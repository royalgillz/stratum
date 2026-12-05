// The phone's string layer. Every phone string goes through t('<namespace>.<name>', vars); each screen owns one
// namespace, a catalogue file per language (src/phone/i18n/<language>/<namespace>.ts), shipped with the app so it works
// offline. A language is offered only once a native speaker has reviewed its catalogue (REVIEWED, D-12). Strings only the Hollow shows (the story, District 7, judge mode) sit beside it in <namespace>.hollow.ts,
// which the field build leaves out (src/phone/i18n/hollow.ts). The UI language sets lang and dir on the page and the
// way times are written. Outside src/core.
import { esc } from '../shared/tiercard.ts';
import HOLLOW from './i18n/hollow.ts';

type Strings = Record<string, string>;

/** Every catalogue, by language and namespace: CATALOGUES.en.report holds the Report screen's English strings. */
export const CATALOGUES: Record<string, Record<string, Strings>> = {};
const files = import.meta.glob<Strings>(['./i18n/*/*.ts', '!./i18n/*/*.hollow.ts'], { eager: true, import: 'default' });
for (const [path, strings] of [...Object.entries(files), ...Object.entries(HOLLOW)]) {
  const [, lang, ns] = path.match(/([^/]+)\/([^/.]+)(?:\.hollow)?\.ts$/)!;
  const all = (CATALOGUES[lang] ??= {});
  all[ns] = { ...all[ns], ...strings };
}

// Test seams ?lang=pseudo and ?lang=pseudo-rtl (phone.ts): English with every letter swapped for an accented one and
// about 35% longer, so text that skips t() keeps plain letters (e2e/i18n.spec.ts finds it) and a layout that cannot
// grow shows. Generated when asked for, never offered. pseudo-rtl is written right to left.
const PSEUDO: Record<string, string> = { pseudo: 'en-XA', 'pseudo-rtl': 'ar-XB' };
const FROM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', TO = [...'åƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ'];
/** One English string in the pseudo-locale: markup, entities and {name} kept, every letter accented, bracketed and
 *  padded with short words to about 135% of its text. */
export function pseudo(s: string) {
  const parts = s.split(/(<[^>]*>|&#?\w+;|\{\w+\})/);
  const text = parts.filter((_, i) => i % 2 === 0).join('');
  const body = parts.map((p, i) => (i % 2 ? p : p.replace(/[a-zA-Z]/g, (c) => TO[FROM.indexOf(c)]))).join('');
  const pad = 'ẋẋẋ '.repeat(Math.ceil((text.length * 0.35) / 4)).trim();
  return `[${body}${pad && ` ${pad}`}]`;
}
const pseudoAll = (c: Record<string, Strings>) =>
  Object.fromEntries(Object.entries(c).map(([ns, s]) => [ns, Object.fromEntries(Object.entries(s).map(([k, v]) => [k, pseudo(v)]))]));

/** The languages offered: a catalogue is offered only once a native speaker has reviewed it (D-12). Ukrainian, Arabic
 *  and Spanish catalogues exist but are not reviewed, so they are never offered; a key a catalogue lacks falls back to
 *  English (scripts/strings.mjs lists them for the translator). */
export const REVIEWED: ReadonlySet<string> = new Set(['en']);

let lang = 'en';
// Scripts written right to left; Intl.Locale's text direction is not in every browser yet.
const RTL = new Set(['Arab', 'Hebr', 'Syrc', 'Thaa', 'Nkoo', 'Adlm', 'Rohg']);

/** The UI language now (a language with no catalogue falls back to English). */
export const uiLang = () => lang;

/** Sets the UI language, and lang and dir on the page (`root`, the <html> element). `pseudo` and `pseudo-rtl` are the
 *  test seams' locales, en-XA and ar-XB. */
export function setLang(code: string, root: { lang: string; dir: string } = document.documentElement) {
  if (code in PSEUDO) CATALOGUES[(code = PSEUDO[code])] ??= pseudoAll(CATALOGUES.en);
  lang = code in CATALOGUES ? code : 'en';
  root.lang = lang;
  root.dir = dirOf(lang);
}

/** Which way a language reads, from its script. */
export const dirOf = (code: string): 'ltr' | 'rtl' => (RTL.has(new Intl.Locale(code).maximize().script ?? '') ? 'rtl' : 'ltr');

/** The string for `key` ("namespace.name") in the UI language, each {name} filled from `vars`. A key missing there
 *  falls back to English, then to the key itself, so a gap shows on screen and in tests instead of a blank. */
export function t(key: string, vars: Record<string, string | number> = {}) {
  const dot = key.indexOf('.'), ns = key.slice(0, dot), name = key.slice(dot + 1);
  const s = CATALOGUES[lang]?.[ns]?.[name] ?? CATALOGUES.en?.[ns]?.[name] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (!(k in vars) ? m : typeof vars[k] === 'number' ? num(vars[k]) : vars[k]));
}

/** The locale numbers and times are written in: the browser's own region when it speaks the UI language (en-GB keeps
 *  its 24-hour clock), else the UI language. */
const locale = () => {
  const own = globalThis.navigator?.language ?? ''; // a test's stand-in navigator may have no language
  return own.split('-')[0] === lang ? own : lang;
};
const DIGITS = new Map<string, string[]>();
/** A number as JavaScript writes it (no grouping, the same decimals) in the digits of the UI language's locale, the
 *  same digits time() writes: one digit system per language. t() writes every number it is given this way, so pass
 *  numbers as numbers, not as strings. */
export function num(n: number) {
  const loc = locale();
  if (!DIGITS.has(loc)) {
    const f = new Intl.NumberFormat(loc, { useGrouping: false });
    DIGITS.set(loc, [...'0123456789'].map((d) => f.format(Number(d))));
  }
  const d = DIGITS.get(loc)!;
  return String(n).replace(/[0-9]/g, (c) => d[Number(c)]!);
}
/** A large whole count in the UI language's digits and its own grouping ("68,967" in English): pass it to t() as the
 *  string this gives. Never for a number someone types back (a family code's numbers), which num() leaves ungrouped. */
export const count = (n: number) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(n);

/** A codebook entry's words ("I am OK", "Medicine") in the UI language: the report catalogue's `code.<code>` keys,
 *  whose English comes from the codebook itself (src/phone/i18n/en/report.ts). A send keeps the code, not the words. */
export const codeLabel = (e: { code: number }) => t(`report.code.${e.code}`);

/** Hours and minutes of a Unix ms time as the UI language writes them; the browser's own region when it speaks the UI
 *  language (en-GB keeps its 24-hour clock). */
export function time(ms: number) {
  return new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

/** Text from outside the app (a nickname, a place name) for an HTML template: escaped, and isolated in <bdi> so a
 *  right-to-left name does not reorder the words around it. */
export const bdi = (s: string) => `<bdi>${esc(s)}</bdi>`;
