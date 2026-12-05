// The language picker: setup's first step (4A.3) and Settings (the #set-lang slot, drawn by the Family screen) embed
// it. It offers only the languages a native speaker has reviewed (REVIEWED in i18n.ts, D-12), each named in its own
// script, and keeps the choice on the phone. Strings: the `family` catalogue. Outside src/core.
import { esc } from '../shared/tiercard.ts';
import { app, store } from './app.ts';
import { dirOf, REVIEWED, setLang, t, uiLang } from './i18n.ts';

/** One language: its tag, its name in its own script, and which way it reads. */
export interface LangInfo { lang: string; name: string; dir: 'ltr' | 'rtl' }

export interface LanguagePicker {
  /** The languages offered, each named in its own script. A catalogue not yet reviewed is never offered (D-12). */
  readonly offered: readonly LangInfo[];
  /** Draws the picker into `host`. Choosing a language sets it (setLang), keeps it on the phone and calls onPick. */
  mount(host: HTMLElement, onPick?: (picked: LangInfo) => void): void;
}

const LANG_KEY = 'stratum.lang';
app.registerStore({ key: 'stratum.lang', holds: 'family.holdsLang', maxAgeMs: Infinity, on: { hollow: true, shelter: true } });

/** A language as a list names it: in its own script, first letter capitalised ("Українська", "Español"). */
function info(lang: string): LangInfo {
  const name = new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;
  return { lang, name: name.charAt(0).toLocaleUpperCase(lang) + name.slice(1), dir: dirOf(lang) };
}

/** The UI language now. */
export const langInfo = (): LangInfo => info(uiLang());

/** The language kept on this phone if it is still offered, else English: what the app starts in (phone.ts). */
export function savedLang() {
  const kept = store.get(LANG_KEY);
  return kept && REVIEWED.has(kept) ? kept : 'en';
}

let mounts = 0; // each picker its own radio group, so setup's and Settings' never share one
export const languagePicker: LanguagePicker = {
  offered: [...REVIEWED].map(info),
  mount(host, onPick) {
    const group = `lang${++mounts}`, now = uiLang();
    host.innerHTML = `<fieldset class="langs"><legend>${t('family.langLegend')}</legend>${this.offered.map((l) =>
      `<label class="check" lang="${l.lang}" dir="${l.dir}"><input type="radio" name="${group}" value="${l.lang}"${l.lang === now ? ' checked' : ''} /> ${esc(l.name)}</label>`).join('')}
      </fieldset><p class="muted">${t('family.langMore')}</p>`;
    host.querySelector('fieldset')!.onchange = (e) => {
      const lang = (e.target as HTMLInputElement).value;
      store.set(LANG_KEY, lang);
      setLang(lang);
      onPick?.(info(lang));
    };
  },
};
