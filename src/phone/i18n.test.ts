import { afterEach, describe, expect, it } from 'vitest';
import { CODEBOOK, MEDICINE } from './codebook.ts';
import { bdi, CATALOGUES, codeLabel, setLang, t, time, uiLang } from './i18n.ts';
import HOLLOW from './i18n/hollow.ts';

const root = { lang: '', dir: '' };

describe('string layer', () => {
  afterEach(() => {
    delete CATALOGUES.xx;
    delete CATALOGUES.ar;
    delete CATALOGUES.en.test;
    setLang('en', root);
  });

  it('has the eight English namespaces, one per screen, and starts in English', () => {
    expect(Object.keys(CATALOGUES.en).sort()).toEqual(['alerts', 'care', 'family', 'listen', 'odds', 'report', 'settings', 'shell']);
    expect(uiLang()).toBe('en');
  });

  it('merges the Hollow-only strings into their namespace, each key in one file only', () => {
    const own = import.meta.glob<Record<string, string>>(['./i18n/*/*.ts', '!./i18n/*/*.hollow.ts'], { eager: true, import: 'default' });
    const files = Object.entries(HOLLOW);
    expect(files.map(([p]) => p).sort()).toEqual(['./en/care.hollow.ts', './en/listen.hollow.ts']);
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
