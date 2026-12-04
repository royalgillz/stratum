import { afterEach, describe, expect, it } from 'vitest';
import { CATALOGUES, setLang } from './i18n.ts';
import { langInfo, languagePicker } from './lang-picker.ts';

const root = { lang: '', dir: '' };

describe('language picker interface', () => {
  afterEach(() => {
    for (const l of ['en-XA', 'ar-XB']) delete CATALOGUES[l];
    setLang('en', root);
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
});
