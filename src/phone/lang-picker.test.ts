import { afterEach, describe, expect, it } from 'vitest';
import { app, store } from './app.ts';
import { CATALOGUES, setLang } from './i18n.ts';
import { langInfo, languagePicker, savedLang } from './lang-picker.ts';

const root = { lang: '', dir: '' };

describe('language picker interface', () => {
  afterEach(() => {
    for (const l of ['en-XA', 'ar-XB']) delete CATALOGUES[l];
    setLang('en', root);
    store.set('stratum.lang', null);
  });

  it('langInfo gives the UI language, its own name and its direction', () => {
    setLang('en', root);
    expect(langInfo()).toEqual({ lang: 'en', name: 'English', dir: 'ltr' });
    setLang('pseudo-rtl', root);
    expect(langInfo()).toMatchObject({ lang: 'ar-XB', dir: 'rtl' });
  });

  it('every offered language has a catalogue and reads the way its script does', () => {
    for (const l of languagePicker.offered) {
      expect(CATALOGUES[l.lang], l.lang).toBeDefined();
      setLang(l.lang, root);
      expect(langInfo()).toEqual(l);
    }
  });

  it('offers only reviewed languages (D-12), each named in its own script, and registers what it keeps', () => {
    expect(languagePicker.offered).toEqual([{ lang: 'en', name: 'English', dir: 'ltr' }]);
    expect(app.stores.get('stratum.lang')).toMatchObject({ maxAgeMs: Infinity, on: { hollow: true, shelter: true } });
  });

  it('starts in the kept language only while it is offered, else in English', () => {
    expect(savedLang()).toBe('en');
    store.set('stratum.lang', 'uk'); // kept, but not reviewed: never used
    expect(savedLang()).toBe('en');
    store.set('stratum.lang', 'en');
    expect(savedLang()).toBe('en');
  });
});
