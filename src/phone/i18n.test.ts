import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CODEBOOK, MEDICINE } from './codebook.ts';
import { readCode } from '../core/familycode/familycode.ts';
import { bdi, CATALOGUES, codeLabel, count, num, pseudo, REVIEWED, setLang, t, time, uiLang } from './i18n.ts';
import HOLLOW from './i18n/hollow.ts';

const root = { lang: '', dir: '' };

describe('string layer', () => {
  afterEach(() => {
    for (const l of ['xx', 'ar-EG', 'en-XA', 'ar-XB']) delete CATALOGUES[l];
    delete CATALOGUES.en.test;
    setLang('en', root);
  });

  it('has the ten English namespaces, one per screen or page, and starts in English', () => {
    expect(Object.keys(CATALOGUES.en).sort()).toEqual(['alerts', 'board', 'care', 'family', 'listen', 'odds', 'report', 'settings', 'setup', 'shell']);
    expect(uiLang()).toBe('en');
  });

  it('has every key the phone source names in English (a key built at run time is not checked here)', () => {
    const ns = Object.keys(CATALOGUES.en).join('|'), key = new RegExp(`(?:['"\`]|data-t(?:-label)?=")((?:${ns})\\.[\\w.-]+)['"\`]`, 'g');
    const src = readdirSync('src/phone', { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && /\.(ts|html)$/.test(f.name) && !/\.test\.ts$/.test(f.name) && !/[\\/]i18n$/.test(f.parentPath) && !/[\\/]i18n[\\/]/.test(f.parentPath))
      .map((f) => readFileSync(join(f.parentPath, f.name), 'utf8')).join('\n');
    const used = [...new Set([...src.matchAll(key)].map((m) => m[1]))];
    expect(used.length).toBeGreaterThan(300);
    expect(used.filter((k) => t(k) === k), 'keys with no English string').toEqual([]);
  });

  it('makes a pseudo-locale from English: no plain letter left, markup and {name} kept, about 35% longer', () => {
    const s = "Sent <b>{what}</b> at {time} &#38; it's fine.";
    const p = pseudo(s);
    expect(p).toMatch(/^\[.*\]$/);
    expect(p).toContain('<b>{what}</b>');
    expect(p).toContain('{time}');
    expect(p).toContain('&#38;');
    expect(p.replace(/<[^>]*>|&#?\w+;|\{\w+\}/g, '')).not.toMatch(/[a-z]/i);
    const text = s.replace(/<[^>]*>|&#?\w+;|\{\w+\}/g, '').length;
    expect(p.replace(/<[^>]*>|&#?\w+;|\{\w+\}/g, '').length).toBeGreaterThanOrEqual(text * 1.35);
    for (const [k, v] of Object.entries(CATALOGUES.en.listen)) expect(pseudo(v).match(/\{\w+\}/g), k).toEqual(v.match(/\{\w+\}/g));
  });

  it('shows the pseudo-locales by their test seam names, left to right and right to left, never on their own', () => {
    expect(CATALOGUES).not.toHaveProperty('en-XA');
    setLang('pseudo', root);
    expect(root).toEqual({ lang: 'en-XA', dir: 'ltr' });
    expect(t('report.waiting1', { what: 'X' })).toBe(pseudo(CATALOGUES.en.report.waiting1).replace('{what}', 'X'));
    setLang('pseudo-rtl', root);
    expect(root).toEqual({ lang: 'ar-XB', dir: 'rtl' });
    expect(codeLabel({ code: 0 })).toBe(pseudo('I am OK'));
  });

  it('merges the Hollow-only strings into their namespace, each key in one file only', () => {
    const own = import.meta.glob<Record<string, string>>(['./i18n/*/*.ts', '!./i18n/*/*.hollow.ts'], { eager: true, import: 'default' });
    const files = Object.entries(HOLLOW);
    expect(files.map(([p]) => p)).toContain('./en/care.hollow.ts');
    for (const [path, strings] of files) {
      const [, lang, ns] = path.match(/([^/]+)\/([^/.]+)\.hollow\.ts$/)!;
      for (const [k, v] of Object.entries(strings)) {
        expect(CATALOGUES[lang][ns][k], `${ns}.${k}`).toBe(v);
        expect(own[`./i18n/${lang}/${ns}.ts`], `${ns}.${k} in both files`).not.toHaveProperty(k);
      }
    }
  });

  it('says each codebook entry through a code.<code> key whose English is the codebook label', () => {
    for (const e of CODEBOOK) {
      expect(CATALOGUES.en.report[`code.${e.code}`]).toBe(e.label);
      expect(codeLabel(e)).toBe(e.label);
    }
    CATALOGUES.xx = { report: { 'code.32': 'Liky' } };
    setLang('xx', root);
    expect(codeLabel({ code: MEDICINE })).toBe('Liky');
    expect(codeLabel({ code: 0 })).toBe('I am OK'); // not translated yet: English
  });

  it('fills {name} from vars, leaves an unknown one as written, and fills a name used twice both times', () => {
    CATALOGUES.en.test = { sent: 'Sent {what} at {time}.', twice: '{n} of {n}' };
    expect(t('test.sent', { what: 'I am OK', time: '14:05' })).toBe('Sent I am OK at 14:05.');
    expect(t('test.sent', { what: 'I am OK' })).toBe('Sent I am OK at {time}.');
    expect(t('test.twice', { n: 3 })).toBe('3 of 3');
  });

  it('falls back to English for a key missing in the UI language, then to the key itself', () => {
    CATALOGUES.en.test = { hello: 'Hello', only: 'English only' };
    CATALOGUES.xx = { test: { hello: 'Xello' } };
    setLang('xx', root);
    expect(t('test.hello')).toBe('Xello');
    expect(t('test.only')).toBe('English only');
    expect(t('test.missing')).toBe('test.missing');
    expect(t('nonamespace')).toBe('nonamespace');
  });

  it('sets lang and dir on the page, and falls back to English for a language with no catalogue', () => {
    setLang('ar', root);
    expect(root).toEqual({ lang: 'ar', dir: 'rtl' });
    setLang('fr', root); // no French catalogue
    expect(root).toEqual({ lang: 'en', dir: 'ltr' });
    expect(uiLang()).toBe('en');
  });

  it('offers English only: the Ukrainian, Arabic and Spanish catalogues exist but are not reviewed (D-12)', () => {
    expect([...REVIEWED]).toEqual(['en']);
    for (const l of ['uk', 'ar', 'es']) {
      expect(CATALOGUES, l).toHaveProperty(l);
      expect(REVIEWED.has(l), l).toBe(false);
    }
  });

  it('has every English key in each offered language, and no key or {name} in any other catalogue that English lacks', () => {
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const l of REVIEWED) {
      for (const [ns, strings] of Object.entries(CATALOGUES.en)) {
        expect(Object.keys(strings).filter((k) => !CATALOGUES[l]?.[ns]?.[k]), `${l}.${ns}: missing`).toEqual([]);
      }
    }
    for (const [l, cat] of Object.entries(CATALOGUES)) {
      if (l === 'en') continue;
      for (const [ns, strings] of Object.entries(cat)) {
        for (const [k, v] of Object.entries(strings)) {
          expect(CATALOGUES.en[ns], `${l}.${ns}.${k} has no English`).toHaveProperty([k]);
          expect(names(v), `${l}.${ns}.${k}`).toEqual(names(CATALOGUES.en[ns][k]));
        }
      }
    }
  });

  it('writes every number in the language\'s own digits, as times are, and a family code shown that way reads back', () => {
    CATALOGUES['ar-EG'] = { test: { n: '{n} of {total}, {s}' } };
    CATALOGUES.en.test = { n: '{n} of {total}, {s}' };
    expect(t('test.n', { n: 2048, total: 12.5, s: '7' })).toBe('2048 of 12.5, 7'); // as String() writes them in English
    setLang('ar-EG', root);
    expect(t('test.n', { n: 2048, total: 12.5, s: '7' })).toBe('٢٠٤٨ of ١٢.٥, 7'); // a string is left as it is
    expect(time(Date.UTC(2026, 0, 1, 14, 5))).toMatch(/[٠-٩]/);
    const shown = [1, 2, 3, 4, 5, 2048].map(num).join(' ');
    expect(shown).toBe('١ ٢ ٣ ٤ ٥ ٢٠٤٨');
    expect(readCode(shown)).toEqual(readCode('1 2 3 4 5 2048'));
  });

  it('writes a large count with the language\'s grouping and digits, and only where asked', () => {
    expect([count(68967), num(68967)]).toEqual(['68,967', '68967']);
    CATALOGUES['ar-EG'] = {};
    setLang('ar-EG', root);
    expect(count(68967)).toMatch(/^٦٨.٩٦٧$/);
  });

  it('writes times in the UI language', () => {
    expect(time(Date.UTC(2026, 0, 1, 14, 5))).toMatch(/\d{1,2}:05/);
  });

  it('escapes text from outside the app and isolates it in <bdi>', () => {
    expect(bdi('<b>Ана & Ali</b>')).toBe('<bdi>&#60;b&#62;Ана &#38; Ali&#60;/b&#62;</bdi>');
  });
});
