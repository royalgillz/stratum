import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CODEBOOK, MEDICINE } from './codebook.ts';
import { bdi, CATALOGUES, codeLabel, pseudo, setLang, t, time, uiLang } from './i18n.ts';
import HOLLOW from './i18n/hollow.ts';

const root = { lang: '', dir: '' };

describe('string layer', () => {
  afterEach(() => {
    for (const l of ['xx', 'ar', 'en-XA', 'ar-XB']) delete CATALOGUES[l];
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
    CATALOGUES.ar = { test: {} };
    setLang('ar', root);
    expect(root).toEqual({ lang: 'ar', dir: 'rtl' });
    setLang('uk', root); // no Ukrainian catalogue yet
    expect(root).toEqual({ lang: 'en', dir: 'ltr' });
    expect(uiLang()).toBe('en');
  });

  it('writes times in the UI language', () => {
    expect(time(Date.UTC(2026, 0, 1, 14, 5))).toMatch(/\d{1,2}:05/);
  });

  it('escapes text from outside the app and isolates it in <bdi>', () => {
    expect(bdi('<b>Ана & Ali</b>')).toBe('<bdi>&#60;b&#62;Ана &#38; Ali&#60;/b&#62;</bdi>');
  });
});
