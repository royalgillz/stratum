// Phone page shell: the app bar, the bottom tabs and routing, the first-run card, the Settings sheet, the offline chip
// and the Update prompt. Each screen lives in src/phone/screens and talks to the others only through `app` events
// (src/phone/app.ts). Outside src/core.
import { icon, type IconName } from '../shared/icons.ts';
import { familySeen, historyList, mountAlerts, NOTIFY_KEY } from './alerts.ts';
import { $, app, offlineCopy, onUpdate, store, VERSION } from './app.ts';
import { setLang } from './i18n.ts';
import { mountCare } from './screens/care.ts';
import { mountFamily } from './screens/family.ts';
import { mountLedger } from './screens/ledger.ts';
import { mountListen } from './screens/listen.ts';
import { mountReport } from './screens/report.ts';

setLang('en'); // the only catalogue so far; lang and dir on the page, before any screen draws

const screens: Record<string, (root: HTMLElement) => void> = {
  listen: mountListen,
  report: mountReport,
  family: mountFamily,
  ledger: mountLedger,
  care: mountCare,
};
for (const [name, mount] of Object.entries(screens)) mount($(`#screen-${name}`));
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

// Bottom tab bar: icon over label; the page keeps clear of it, whatever its height (it wraps at 200% zoom).
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
for (const t of tabs) t.insertAdjacentHTML('afterbegin', icon(t.dataset.icon as IconName));
const bar = $('.tabs'), banner = $('#alertBanner'), statusLine = $('#statusLine'); // mountAlerts made the status line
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
show(location.hash.slice(1) || 'listen');

// First-run card on Listen, under the tier card (which keeps the top 40% of the screen and is the onboarding itself):
// what this is and two ways to try it, until dismissed.
const FIRST_RUN = 'stratum.firstrun';
if (store.get(FIRST_RUN) !== 'done') {
  const card = document.createElement('section');
  card.className = 'firstrun';
  card.setAttribute('aria-labelledby', 'firstRunTitle');
  card.innerHTML = `<h3 id="firstRunTitle">New here?</h3>
    <p>STRATUM hears the grid and tells your family you are OK. Sound only: no network needed. The Hollow is a fictional test city.</p>
    <ul>
      <li>To hear the grid, play <a href="/src/district/judge.html">judge mode</a> nearby with Sound on, then tap Start listening.</li>
      <li>To message, two phones type the same six family words on the Family tab.</li>
    </ul>
    <p>Alone? Try the Care tab.</p>
    <p class="wide">On a laptop? This page is for a phone held near the hum. Watch <a href="/src/district/judge.html">the 90-second story</a> here instead.</p>
    <button id="firstRunOk">Got it</button>`;
  $('#tierCard').after(card);
  $('#firstRunOk').onclick = () => {
    store.set(FIRST_RUN, 'done');
    card.remove();
    $<HTMLButtonElement>('#listenBtn').focus(); // focus stays on the screen: on its next step
  };
}

// Settings: a bottom sheet. Focus stays inside while it is open; Esc or Close shut it and focus goes back to Settings.
const sheet = $<HTMLDialogElement>('#settings'), settingsBtn = $<HTMLButtonElement>('#settingsBtn');
settingsBtn.insertAdjacentHTML('afterbegin', icon('settings'));
$('#settingsClose').innerHTML = icon('close');
settingsBtn.onclick = () => {
  about();
  historyList($('#alertLog'));
  showDisplay();
  showNotify();
  sheet.showModal();
};
$('#settingsClose').onclick = () => sheet.close();
sheet.addEventListener('close', () => settingsBtn.focus());
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = [...sheet.querySelectorAll<HTMLElement>('button, input, a[href]')].filter((el) => el.offsetParent !== null);
  const [first, last] = [f[0], f[f.length - 1]];
  if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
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

// The not-listening notice (alerts.ts): permission is asked only here, after the explanation above the button.
const notifyBtn = $<HTMLButtonElement>('#notifyBtn');
function showNotify() {
  const can = typeof Notification !== 'undefined', on = can && store.get(NOTIFY_KEY) === 'on' && Notification.permission === 'granted';
  notifyBtn.hidden = !can;
  notifyBtn.textContent = on ? 'Turn off the notice' : 'Turn on the notice';
  $('#notifyState').textContent = !can ? 'This browser cannot show notices.'
    : on ? 'On: a notice appears when this phone stops listening.'
    : Notification.permission === 'denied' ? 'Notices are blocked for this site. Allow them in the browser settings, then tap again.' : 'Off.';
}
notifyBtn.onclick = async () => {
  // As the button reads: a stored "on" whose permission was taken back since shows, and acts, as off.
  if (store.get(NOTIFY_KEY) === 'on' && Notification.permission === 'granted') store.set(NOTIFY_KEY, null);
  else if ((await Notification.requestPermission()) === 'granted') store.set(NOTIFY_KEY, 'on');
  showNotify();
};

// About: the version, whether every file is saved for offline use, and the requests that left this site.
async function about() {
  const copy = await offlineCopy();
  $('#version').textContent = `Version ${VERSION}, build ${copy?.build ?? 'not saved on this phone yet'}. ${copy?.ready ? 'Every file is saved: it works with no network.' : 'Not every file is saved yet: keep this page open online once.'}`;
  // Resource Timing sees what this page loaded; not the browser's own requests, extensions, or past its buffer.
  const away = performance.getEntriesByType('resource').filter((r) => /^https?:/.test(r.name) && new URL(r.name).origin !== location.origin).length;
  $('#egress').textContent = `${away} request${away === 1 ? '' : 's'} left this site since this page opened · LIVE. Counted by this page (Resource Timing): it cannot see the browser's own requests or those of extensions.`;
}
performance.setResourceTimingBufferSize?.(1000);

// "Ready offline" once the worker says every file of this build is in its cache; a waiting build offers Update.
navigator.serviceWorker?.ready.then(() => offlineCopy(30_000)).then((c) => ($('#offlineChip').hidden = !c?.ready), () => {}); // a busy phone answers late
$('#offlineChip').insertAdjacentHTML('afterbegin', icon('offline', 16));
void onUpdate((apply) => {
  $('#updateBar').hidden = false;
  $('#updateBtn').onclick = apply;
  $('#alertSoon').textContent = 'New version ready. Tap Update to switch.'; // the app's one polite voice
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
