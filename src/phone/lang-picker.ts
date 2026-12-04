// The language picker: 4B.1 builds it; setup's first step (4A.3) and Settings (the #set-lang slot) embed it.
import { dirOf, uiLang } from './i18n.ts';

/** One language: its tag, its name in its own script, and which way it reads. */
export interface LangInfo { lang: string; name: string; dir: 'ltr' | 'rtl' }

export interface LanguagePicker {
  /** The languages offered, each named in its own script. A catalogue not yet reviewed is never offered (D-12). */
  readonly offered: readonly LangInfo[];
  /** Draws the picker into `host`. Choosing a language sets it (setLang), keeps it on the phone and calls onPick. */
  mount(host: HTMLElement, onPick?: (picked: LangInfo) => void): void;
}

/** The UI language now. */
export function langInfo(): LangInfo {
  const lang = uiLang();
  return { lang, name: new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang, dir: dirOf(lang) };
}

// shortcut: offers English only and draws nothing; 4B.1 replaces it with the real picker.
export const languagePicker: LanguagePicker = { offered: [{ lang: 'en', name: 'English', dir: 'ltr' }], mount() {} };
