// Phone page shell: the app bar, the bottom tabs and routing (the profile's tabs, in its order), the first open (the
// web app asks: a real place or the Hollow demo, D-02), setup (screens/setup.ts), the first-run card, the Settings sheet, the
// offline chip and the Update prompt. Each screen lives in src/phone/screens and talks to the others only through `app` events
// (src/phone/app.ts). Outside src/core.
import { icon, type IconName } from '../shared/icons.ts';
import { canNotify, canVibrate, isIphoneWeb, isStandalone } from '../shared/platform.ts';
import { chip, esc } from '../shared/tiercard.ts';
import { familySeen, historyList, mountAlerts, NOTIFY_KEY, requestNotice } from './alerts.ts';
import { $, app, FIELD, inMemory, offlineCopy, onUpdate, store, VERSION } from './app.ts';
import { setLang, t } from './i18n.ts';
import { languagePicker, savedLang } from './lang-picker.ts';
import { siteInfo } from './places.ts';
import type { ProfileName, Tab } from './profile.ts';
import { mountCare } from './screens/care.ts';
import { mountFamily } from './screens/family.ts';
import { mountLedger } from './screens/ledger.ts';
import { mountListen } from './screens/listen.ts';
import { mountReport } from './screens/report.ts';
import { runSetup, SETUP, setupRunning } from './screens/setup.ts';
import { leaveSite } from './site.ts';
import { dropLogsFor } from './vault.ts';

// The language kept on this phone while it is still offered (lang-picker.ts), else English, or a test seam's
// pseudo-locale (?lang=pseudo, ?lang=pseudo-rtl: i18n.ts); lang and dir on the page, before any screen draws.
const asked = new URLSearchParams(location.search).get('lang');
setLang(asked === 'pseudo' || asked === 'pseudo-rtl' ? asked : savedLang());

// The page's own words (index.html): data-t gives an element its text, data-t-label its accessible name.
for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.innerHTML = t(el.dataset.t!);
for (const el of document.querySelectorAll<HTMLElement>('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel!));
// The three labels: chips in the Hollow, plain words in shelter mode (D-03), which has no home page link either.
const prof = app.profile;
$('.legend').innerHTML = prof.fiction ? t('shell.legend', { live: chip('LIVE'), replay: chip('REPLAY'), sim: chip('SIMULATED') }) : esc(t('shell.legendPlain'));
$('.home-link').parentElement!.hidden = !prof.fiction;

// The neutral name and icon (D-19, field build only): what the Home Screen shows once added, and the browser tab.
const NEUTRAL = 'stratum.neutral';
function applyNeutral() {
  if (!FIELD) return; // the web app keeps the title as served
  const on = store.get(NEUTRAL) === 'on';
  document.title = t(on ? 'setup.neutralName' : 'shell.title');
  const link = (rel: string, href: string) => document.querySelector(`link[rel=${rel}]`)?.setAttribute('href', href);
  link('manifest', on ? '/manifest-neutral.webmanifest' : '/manifest-field.webmanifest');
  link('apple-touch-icon', on ? '/neutral-180.png' : '/apple-touch-icon.png');
  link('icon', on ? '/neutral-192.png' : '/mark.svg');
}
applyNeutral();

const screens: Record<Tab, (root: HTMLElement) => void> = {
  listen: mountListen,
  report: mountReport,
  family: mountFamily,
  ledger: mountLedger,
  care: mountCare,
};
for (const name of prof.tabs) screens[name]($(`#screen-${name}`)); // shelter mode has no Odds
mountAlerts();

// Display (Settings): night colours, and the readable font only while the UI is in a Latin script (it has Latin
// letters only, so a Cyrillic or Arabic screen would mix two typefaces).
const latin = () => { try { return new Intl.Locale(document.documentElement.lang || 'en').maximize().script === 'Latn'; } catch { return true; } };
function applyDisplay() {
  const root = document.documentElement.classList;
  root.toggle('night', store.get('stratum.night') === 'on');
  root.toggle('readable', store.get('stratum.font') === 'on' && latin());
}
applyDisplay();

// Bottom tab bar: the profile's tabs in its order, icon over label; the page keeps clear of it, whatever its height (it
// wraps at 200% zoom).
const bar = $('.tabs');
for (const b of bar.querySelectorAll<HTMLButtonElement>('[role=tab]')) b.hidden = !prof.tabs.includes(b.dataset.screen as Tab);
const tabs = prof.tabs.map((name) => $<HTMLButtonElement>(`#tab-${name}`));
bar.prepend(...tabs);
for (const t of tabs) t.insertAdjacentHTML('afterbegin', icon(t.dataset.icon as IconName));
const banner = $('#alertBanner'), statusLine = $('#statusLine'); // mountAlerts made the status line
// The bar, the alert banner and the status line under it stay on screen: what is scrolled to (a focused control too)
// lands between them. A hidden one measures 0.
const sizes = new ResizeObserver(() => {
  document.documentElement.style.setProperty('--tabbar-h', `${bar.offsetHeight}px`);
  document.documentElement.style.setProperty('--banner-h', `${banner.offsetHeight}px`);
  document.documentElement.style.setProperty('--status-h', `${statusLine.offsetHeight}px`);
});
for (const el of [bar, banner, statusLine]) sizes.observe(el);

function show(name: string) {
  const tab = tabs.find((t) => t.dataset.screen === name && !t.hidden) ?? tabs[0];
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(`#${t.getAttribute('aria-controls')}`).hidden = !on;
  }
  $('#tabName').textContent = tab.querySelector('.tab-label')!.textContent;
  if (tab.dataset.screen === 'family') familySeen();
  if (location.hash !== `#${tab.dataset.screen}`) history.replaceState(null, '', `#${tab.dataset.screen}`);
}

for (const t of tabs) t.onclick = () => show(t.dataset.screen!);
// Arrow keys move between visible tabs, Home and End go to the first and last (WAI-ARIA tabs pattern).
bar.addEventListener('keydown', (e) => {
  const visible = tabs.filter((t) => !t.hidden);
  const i = visible.indexOf(document.activeElement as HTMLButtonElement);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + visible.length, Home: 0, End: visible.length - 1 }[e.key];
  if (i < 0 || to === undefined) return;
  e.preventDefault(); // Home and End would scroll the page
  const next = visible[to % visible.length];
  next.focus();
  show(next.dataset.screen!);
});
window.addEventListener('hashchange', () => {
  show(location.hash.slice(1));
  // A "Go to ..." button hid its own panel, or the back button left focus on a tab no longer selected: put focus on
  // the selected tab, not the page.
  const a = document.activeElement;
  if (!a || a === document.body || a.closest('[role=tabpanel][hidden]') || (a.matches('[role=tab]') && a.getAttribute('aria-selected') !== 'true')) {
    tabs.find((t) => t.tabIndex === 0)?.focus();
  }
});
show(location.hash.slice(1) || prof.tabs[0]);

// An iPhone or iPad in a Safari tab: STRATUM belongs on the Home Screen (Safari deletes a tab's data after 7 days of
// Safari use with no tap in it; only the Home Screen app shows a notice; it keeps its own copy). Said in the first-run
// card and in a Settings row that stays (3iC.1); Family's Create and Join and the notice line link to that row.
const iphoneTab = isIphoneWeb() && !isStandalone();
const install = (level: 'h3' | 'h4', id: string) => `<${level} id="${id}">${t('shell.install.title')}</${level}>
  <p>${t('shell.install.how')}</p>
  <ul class="why">${['why7days', 'whyNotice', 'whyCopy', 'whyMic'].map((k) => `<li>${t(`shell.install.${k}`)}</li>`).join('')}</ul>
  <p class="muted">${t('shell.install.floor')} ${t('shell.install.untested')}</p>`;
if (iphoneTab) {
  const row = $('#set-install');
  row.innerHTML = install('h3', 'set-install-title');
  row.setAttribute('aria-labelledby', 'set-install-title'); // named only once its heading exists
  row.hidden = false;
}
/** Opens Settings at the Add to Home Screen row: a `data-settings="set-install"` button anywhere in the page. */
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest?.<HTMLElement>('[data-settings]');
  if (!b) return;
  if (!sheet.open) openSettings();
  const to = $(`#${b.dataset.settings}`);
  to.scrollIntoView({ block: 'start' });
  to.focus({ preventScroll: true });
});

// WebKit does not keep a control that a key focuses clear of the tab bar, the banner and the status line (html's
// scroll-padding, which Chromium honours): scroll it clear here. A sheet scrolls itself.
document.addEventListener('focusin', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLElement) || !el.matches(':focus-visible') || el.closest('.tabs, .sheet, dialog, .banner, #statusLine')) return;
  const pad = getComputedStyle(document.documentElement), r = el.getBoundingClientRect();
  const top = parseFloat(pad.scrollPaddingTop) || 0, bottom = innerHeight - (parseFloat(pad.scrollPaddingBottom) || 0);
  if (r.bottom > bottom) scrollBy(0, Math.min(r.bottom - bottom, r.top - top));
  else if (r.top < top) scrollBy(0, r.top - top);
});

// First-run card on Listen, under the tier card (which keeps the top 40% of the screen and is the onboarding itself):
// what this is and two ways to try it, until dismissed; on an iPhone in a Safari tab, how to add it to the Home Screen.
const FIRST_RUN = 'stratum.firstrun';
function firstRun() {
  // The mode test is spelled out so the field build drops the card, judge links and all, at build time.
  if (import.meta.env.MODE === 'field' || store.get(FIRST_RUN) === 'done' || !prof.fiction) return;
  const card = document.createElement('section');
  card.className = 'firstrun';
  card.setAttribute('aria-labelledby', 'firstRunTitle');
  const judge = (key: string) => `<a href="/src/district/judge.html">${t(key)}</a>`;
  card.innerHTML = `<h3 id="firstRunTitle">${t('shell.firstRun.title')}</h3>
    <p>${t('shell.firstRun.intro')}</p>
    ${iphoneTab ? `<div class="install">${install('h4', 'installTitle')}</div>` : ''}
    <ul>
      <li>${t('shell.firstRun.hear', { judge: judge('shell.firstRun.judge') })}</li>
      <li>${t('shell.firstRun.message')}</li>
    </ul>
    <p>${t('shell.firstRun.alone')}</p>
    <p class="wide">${t('shell.firstRun.laptop', { story: judge('shell.firstRun.story') })}</p>
    <button id="firstRunOk">${t('shell.firstRun.ok')}</button>`;
  $('#tierCard').after(card);
  $('#firstRunOk').onclick = () => {
    store.set(FIRST_RUN, 'done');
    card.remove();
    $<HTMLButtonElement>('#listenBtn').focus(); // focus stays on the screen: on its next step
  };
}

// The first open and setup, a page of their own over the tabs. The web app asks first: a real place (shelter mode, then
// setup) or the Hollow demo (D-02); the field build is shelter only and goes straight into setup. A page that keeps
// nothing (the trainer's in-memory phones, or a browser that blocks storage) would ask again at every open: it has
// neither, and opens in its profile as before. Setup left half way goes on from where it stopped.
const setupRoot = $('#setup');
function onSetupPage(name: string) {
  document.body.classList.add('in-setup');
  setupRoot.hidden = false;
  $('#tabName').textContent = name;
}
function offSetupPage() {
  setupRoot.hidden = true;
  setupRoot.replaceChildren();
  document.body.classList.remove('in-setup');
  show(location.hash.slice(1) || prof.tabs[0]);
  firstRun();
  // Focus on the next step: the first-run card's button when it shows, else the selected tab.
  const ok = document.querySelector<HTMLElement>('#firstRunOk');
  (ok?.offsetParent ? ok : tabs.find((b) => b.tabIndex === 0))?.focus();
}
const enterSetup = (from?: string | null) => { onSetupPage(t('setup.title')); runSetup({ root: setupRoot, install: iphoneTab ? install : null, done: offSetupPage }, from); };
/** Keeps the profile chosen and opens the page again in it: shelter mode starts setup, the Hollow skips it. */
async function switchTo(name: ProfileName) {
  await dropLogsFor(name); // the logs the new profile does not keep (rule 11), before the page opens in it
  app.keepProfile(name);
  store.set(SETUP, name === 'shelter' ? 'start' : 'done');
  const u = new URL(location.href);
  u.searchParams.delete('profile');
  u.hash = '';
  history.replaceState(null, '', u);
  location.reload();
}
function welcome() {
  onSetupPage(t('shell.welcome.title'));
  setupRoot.innerHTML = `<section class="firstrun welcome" aria-labelledby="welcomeTitle">
    <h2 id="welcomeTitle" tabindex="-1">${t('shell.welcome.title')}</h2>
    <p>${t('shell.welcome.intro')}</p>
    <div id="welcomeLang"></div>
    <div class="choice"><button id="toReal" class="primary" aria-describedby="toRealHelp">${t('shell.welcome.real')}</button><p id="toRealHelp" class="muted">${t('shell.welcome.realHelp')}</p></div>
    <div class="choice"><button id="toDemo" aria-describedby="toDemoHelp">${t('shell.welcome.demo')}</button><p id="toDemoHelp" class="muted">${t('shell.welcome.demoHelp')}</p></div>
  </section>`;
  languagePicker.mount($('#welcomeLang'), () => location.reload());
  $('#toReal').onclick = () => switchTo('shelter');
  $('#toDemo').onclick = () => {
    if (prof.name !== 'hollow') return switchTo('hollow');
    app.keepProfile('hollow');
    store.set(SETUP, 'done');
    offSetupPage();
  };
  $('#welcomeTitle').focus();
}
const begun = store.get(SETUP), keeps = (() => { try { return !inMemory && Boolean(localStorage); } catch { return false; } })();
if (!keeps) firstRun();
else if (begun === null) FIELD ? enterSetup() : welcome();
else if (setupRunning()) enterSetup(begun);
else firstRun();

// Settings, Setup: the mode, run setup again, the switch between a real place and the Hollow (web app only), the site
// code this phone holds, and the neutral name (field build only).
function setupSlot() {
  const slot = $('#set-setup'), s = siteInfo();
  slot.setAttribute('aria-labelledby', 'set-setup-title');
  slot.innerHTML = `<h3 id="set-setup-title" tabindex="-1">${t('setup.set.title')}</h3>
    <p>${t(prof.fiction ? 'shell.set.hollow' : 'setup.set.shelter')}</p>
    <button id="setupAgain">${t('setup.set.again')}</button>
    ${FIELD ? '' : `<button id="switchProfile" aria-describedby="switchHelp">${t(prof.fiction ? 'shell.welcome.real' : 'shell.welcome.demo')}</button>
      <p id="switchHelp" class="muted">${t('shell.set.switchHelp')}</p>`}
    ${prof.places !== 'site' ? '' : `<p id="siteState">${s ? esc(t(s.places === 1 ? 'setup.site.joined1' : 'setup.site.joined', { n: s.places })) : t('setup.set.siteNone')}</p>
      ${s ? `<button id="siteLeave">${t('setup.site.leave')}</button>` : ''}`}
    ${FIELD ? `<label class="check"><input type="checkbox" id="neutralOn" aria-describedby="neutralHelp" /> ${t('setup.set.neutral')}</label>
      <p id="neutralHelp" class="muted">${t('setup.set.neutralHelp')}</p>` : ''}`;
  slot.hidden = false;
  // After the sheet's own close handler (focus back to Settings), so focus lands on the first step's heading.
  $('#setupAgain', slot).onclick = () => { sheet.addEventListener('close', () => enterSetup('start'), { once: true }); sheet.close(); };
  slot.querySelector('#switchProfile')?.addEventListener('click', () => switchTo(prof.fiction ? 'shelter' : 'hollow'));
  slot.querySelector('#siteLeave')?.addEventListener('click', () => { leaveSite(); setupSlot(); $('#set-setup-title').focus(); });
  const neutral = slot.querySelector<HTMLInputElement>('#neutralOn');
  if (neutral) {
    neutral.checked = store.get(NEUTRAL) === 'on';
    neutral.onchange = () => { store.set(NEUTRAL, neutral.checked ? 'on' : null); applyNeutral(); };
  }
}

// Settings: a bottom sheet. Focus stays inside while it is open; Esc or Close shut it and focus goes back to Settings.
const sheet = $<HTMLDialogElement>('#settings'), settingsBtn = $<HTMLButtonElement>('#settingsBtn');
function openSettings() {
  setupSlot();
  about();
  historyList($('#alertLog'));
  showDisplay();
  showNotify();
  sheet.showModal();
}
settingsBtn.insertAdjacentHTML('afterbegin', icon('settings'));
$('#settingsClose').innerHTML = icon('close');
settingsBtn.onclick = openSettings;
$('#settingsClose').onclick = () => sheet.close();
sheet.addEventListener('close', () => settingsBtn.focus());
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = [...sheet.querySelectorAll<HTMLElement>('button, input, a[href]')].filter((el) => el.offsetParent !== null);
  const [first, last] = [f[0], f[f.length - 1]];
  if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }
  // A browser whose Tab skips some controls (Safari skips links) can take focus past the last one it visits and out of
  // the sheet: bring it back to the first (or, going back, the last).
  setTimeout(() => { if (sheet.open && !sheet.contains(document.activeElement)) (e.shiftKey ? last : first).focus(); });
});

const nightOn = $<HTMLInputElement>('#nightOn'), fontOn = $<HTMLInputElement>('#fontOn');
function showDisplay() {
  applyDisplay();
  nightOn.checked = store.get('stratum.night') === 'on';
  fontOn.checked = store.get('stratum.font') === 'on';
  $('#fontRow').hidden = !latin();
}
nightOn.onchange = () => { store.set('stratum.night', nightOn.checked ? 'on' : null); applyDisplay(); };
fontOn.onchange = () => { store.set('stratum.font', fontOn.checked ? 'on' : null); applyDisplay(); };

// The not-listening notice (alerts.ts): permission is asked only here, after the explanation above the button, which
// says what stops where STRATUM runs: no buzz where the phone cannot buzz, and on an iPhone what a tab and the Home
// Screen app do (3iC.5). In a Safari tab on an iPhone the way forward is the Home Screen app.
const notifyBtn = $<HTMLButtonElement>('#notifyBtn');
$('#noticeWhy').textContent = t(canVibrate() ? 'shell.notice.buzz' : isIphoneWeb() ? (iphoneTab ? 'shell.notice.tab' : 'shell.notice.app') : 'shell.notice.noBuzz');
function showNotify() {
  const can = canNotify(), on = can && store.get(NOTIFY_KEY) === 'on' && Notification.permission === 'granted';
  notifyBtn.hidden = !can;
  notifyBtn.textContent = t(on ? 'shell.notice.turnOff' : 'shell.notice.turnOn');
  const state = $('#notifyState');
  state.textContent = t(!can ? (iphoneTab ? 'shell.noticeIphoneTab' : 'shell.notice.cannot')
    : on ? 'shell.notice.on'
    : Notification.permission === 'denied' ? 'shell.notice.blocked' : 'shell.notice.off');
  if (!can && iphoneTab) state.insertAdjacentHTML('beforeend', ` <button data-settings="set-install">${t('shell.install.open')}</button>`);
}
notifyBtn.onclick = async () => {
  // As the button reads: a stored "on" whose permission was taken back since shows, and acts, as off.
  if (store.get(NOTIFY_KEY) === 'on' && Notification.permission === 'granted') store.set(NOTIFY_KEY, null);
  else await requestNotice();
  showNotify();
};

// About: the version, whether every file is saved for offline use (in a Safari tab on an iPhone, for how long), whether
// the browser keeps what STRATUM stores, when an update runs, and the requests that left this site.
if (isIphoneWeb() && isStandalone()) $('#updateWhen').textContent = t('family.aboutUpdateApp');
async function about() {
  const copy = await offlineCopy();
  $('#version').textContent = [t('shell.about.version', { version: VERSION, build: copy?.build ?? t('shell.about.unsaved') }),
    t(copy?.ready ? 'shell.about.ready' : 'shell.about.notReady'), ...(iphoneTab ? [t('shell.install.why7days')] : [])].join(' ');
  const kept = isIphoneWeb() ? await navigator.storage?.persisted?.().catch(() => undefined) : undefined; // as before elsewhere
  $('#persist').hidden = kept === undefined;
  $('#persist').textContent = kept === undefined ? '' : t(kept ? 'family.persistYes' : 'family.persistNo');
  // Resource Timing sees what this page loaded; not the browser's own requests, extensions, or past its buffer.
  const away = performance.getEntriesByType('resource').filter((r) => /^https?:/.test(r.name) && new URL(r.name).origin !== location.origin).length;
  $('#egress').textContent = t(away === 1 ? 'shell.about.egress1' : 'shell.about.egress', { n: away, label: app.labelText('LIVE') });
}
performance.setResourceTimingBufferSize?.(1000);

// "Ready offline" once the worker says every file of this build is in its cache; a waiting build offers Update.
navigator.serviceWorker?.ready.then(() => offlineCopy(30_000)).then((c) => ($('#offlineChip').hidden = !c?.ready), () => {}); // a busy phone answers late
if (iphoneTab) $('#offlineChip').textContent = t('shell.offlineWeekly'); // Safari deletes it after 7 days with no tap in it
$('#offlineChip').insertAdjacentHTML('afterbegin', icon('offline', 16));
void onUpdate((apply) => {
  $('#updateBar').hidden = false;
  $('#updateBtn').onclick = apply;
  $('#alertSoon').textContent = t('shell.updateSay'); // the app's one polite voice
});

// The send status (Report) leaves its sticky spot a few seconds after each change (report.css), so at 200% zoom it stops
// covering the screen, and stays whole in the page below the cards.
const sent = $('#sent');
let shrink = 0;
new MutationObserver(() => {
  sent.classList.remove('small');
  clearTimeout(shrink);
  shrink = window.setTimeout(() => sent.classList.add('small'), 4000);
}).observe(sent, { childList: true, characterData: true, subtree: true });

// Test-only seam: CI has no microphone, so ?test feeds 25 bytes into the path the modem feeds.
if (new URLSearchParams(location.search).has('test')) Object.assign(window, { phoneTest: { hear: (b: number[]) => app.receive(new Uint8Array(b)) } });

void app.loadVaultKeys();
