// The staff board (4F.1, 4F.2): a neutral page for a laptop, in the field build. It listens through the laptop's
// microphone (LIVE) with the gateway's loop (src/district/gateway.ts) and the board's own words (rows.ts, the `board`
// catalogue). With a site code staff create or type here (D-25 (a)) it decodes the NEEDs residents send to staff and
// ranks them; without one it shows public reports and counts only (D-25 (b)). It keeps nothing: the site code, the place
// names and what it heard live in this page until it closes, and a CSV the user saves is the only copy. Outside src/core.
import { openMic } from '../audio/mic.ts';
import { createModem } from '../audio/modem.ts';
import { generateSite, readSite, siteKeys } from '../core/site/site.ts';
import { MAX_PLACES, type SiteCode, type SiteError } from '../core/site/types.ts';
import { createGateway } from '../district/gateway.ts';
import { setLang, t, time } from '../phone/i18n.ts';
import { saveCsv, setAudioType } from '../shared/platform.ts';
import { GLYPH } from '../shared/tiercard.ts';
import { boardRows, boardText, csv, keepRequest, publicAlert, type Request } from './rows.ts';

const query = new URLSearchParams(location.search);
const asked = query.get('lang'); // the test seams' pseudo-locales, as on the phone (i18n.ts)
setLang(asked === 'pseudo' || asked === 'pseudo-rtl' ? asked : 'en');
document.title = `STRATUM: ${t('board.title')}`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });

const names: string[] = []; // staff-typed place names, by place number 1 to 24
const tx = boardText(names);
let site: SiteCode | null = null;
const gw = createGateway(tx);
let ready = gw.useKeys([]); // no site code yet: public packets only (D-25 (b))
const requests = new Map<string, Request>();
let listening = false;

// Listen comes first: the place names can run to 24 fields, and the button staff use every shift stays in view.
$('board').innerHTML = `
  <header class="top"><h1>STRATUM: ${t('board.title')}</h1><p>${t('board.intro')}</p></header>
  <div class="cols">
    <div class="col">
      <section class="card" aria-labelledby="listenTitle">
        <h2 id="listenTitle">${t('board.listenTitle')}</h2>
        <button id="listen" class="primary">${t('board.listen')}</button>
        <p id="listenStatus" role="status"></p>
        <p id="counts"></p>
        <p id="last" class="muted" role="status"></p>
      </section>
      <section class="card" aria-labelledby="siteTitle">
        <h2 id="siteTitle">${t('board.siteTitle')}</h2>
        <p class="forge" id="forge">${t('board.forge')}</p>
        <div id="siteBody"></div>
      </section>
      <p class="muted">${t('board.keepsNothing')}</p>
    </div>
    <div class="col">
      <section aria-labelledby="needsTitle">
        <h2 id="needsTitle">${t('board.needsTitle')}</h2>
        <p class="muted">${t('board.needsWhy')}</p>
        <ul id="needs" class="list"></ul><p id="needsEmpty" class="empty"></p>
      </section>
      <section aria-labelledby="reportsTitle">
        <h2 id="reportsTitle">${t('board.reportsTitle')}</h2>
        <p class="muted">${t('board.reportsWhy')}</p>
        <ul id="reports" class="list"></ul><p id="reportsEmpty" class="empty">${t('board.reportsNone')}</p>
      </section>
      <section aria-labelledby="totalsTitle">
        <h2 id="totalsTitle">${t('board.totalsTitle')}</h2>
        <p class="muted">${t('board.totalsWhy')}</p>
        <ul id="totals" class="list"></ul>
      </section>
      <section aria-labelledby="csv">
        <button id="csv">${t('board.csv')}</button>
        <p class="muted">${t('board.csvWhy')}</p>
        <p id="csvStatus" role="status"></p>
      </section>
    </div>
  </div>`;

const siteErr = (e: SiteError) =>
  e.error === 'word-count' ? t('board.errWordCount') : e.error === 'unknown-word' ? t('board.errWord', { word: e.word })
    : e.error === 'number-range' ? t('board.errNumber', { number: e.number }) : t('board.errPlaces');

function renderSite() {
  const body = $('siteBody');
  if (!site) {
    body.innerHTML = `<p>${t('board.siteNone')}</p>
      <form id="createForm" class="row">
        <label for="places">${t('board.placesLabel')}</label>
        <input type="number" id="places" min="0" max="${MAX_PLACES}" step="1" value="0" inputmode="numeric" />
        <button>${t('board.create')}</button>
      </form>
      <p id="placesErr" class="err" role="alert"></p>
      <form id="useForm">
        <h3>${t('board.useTitle')}</h3>
        <label for="code">${t('board.useLabel')}</label>
        <input type="text" id="code" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" />
        <button>${t('board.use')}</button>
        <p id="codeErr" class="err" role="alert"></p>
      </form>`;
    $('createForm').onsubmit = (e) => {
      e.preventDefault();
      const n = Number($<HTMLInputElement>('places').value);
      if (!Number.isInteger(n) || n < 0 || n > MAX_PLACES) return void ($('placesErr').textContent = t('board.errPlaces'));
      void useSite(generateSite(crypto.getRandomValues(new Uint8Array(9)), n));
    };
    $('useForm').onsubmit = (e) => {
      e.preventDefault();
      const r = readSite($<HTMLInputElement>('code').value);
      if ('error' in r) return void ($('codeErr').textContent = siteErr(r)); // textContent: the error names what was typed
      void useSite(r);
    };
    return;
  }
  body.innerHTML = `<h3 id="codeTitle" tabindex="-1">${t('board.codeTitle')}</h3>
    <p class="label">${t('board.codeWords')}</p><p class="code" id="codeWords" lang="en" dir="auto"></p>
    <p class="label">${t('board.codeNumbers')}</p><p class="code" id="codeNumbers" dir="auto"></p>
    <p>${t('board.codePlaces', { n: site.places })}</p>
    <p class="muted">${t('board.codeHint')}</p>
    <div id="names"></div>
    <button id="change">${t('board.change')}</button>`;
  $('codeWords').textContent = `${site.words.join(' ')} ${site.places}`;
  $('codeNumbers').textContent = `${site.numbers.join(' ')} ${site.places}`;
  if (site.places) {
    const box = $('names');
    box.append(el('h3', t('board.namesTitle')), el('p', t('board.namesHint'), 'muted'));
    for (let n = 1; n <= site.places; n++) {
      const label = el('label', t('board.placeN', { n })) as HTMLLabelElement, input = el('input') as HTMLInputElement;
      Object.assign(input, { type: 'text', id: `place${n}`, value: names[n] ?? '', autocomplete: 'off', maxLength: 40 });
      label.htmlFor = input.id;
      input.oninput = () => { names[n] = input.value; renderLists(); };
      box.append(label, input);
    }
  }
  $('change').onclick = () => { if (confirm(t('board.changeConfirm'))) location.reload(); }; // nothing is kept, so a reload forgets it all
}

async function useSite(code: SiteCode) {
  site = code;
  await (ready = siteKeys(code).then((k) => gw.useKeys([k])));
  renderSite();
  renderLists();
  $('codeTitle').focus(); // the form that was used is gone: focus moves to what replaced it
}

const live = () => t('board.live');
const rows = () => boardRows(requests.values(), gw.reports, Math.floor(Date.now() / 60000), tx);

function renderLists() {
  const c = gw.counts, heard = c.heard + c.unverified + c.rejected + c.repeats;
  const why = gw.why.size ? t('board.countsWhy', { why: [...gw.why].map(([w, k]) => `${k} ${w}`).join(', ') }) : '';
  $('counts').textContent = heard === 0 && !listening ? t('board.countsNone')
    : `${t('board.counts', { site: c.heard, pub: c.unverified, rej: c.rejected, rep: c.repeats })}${why} · ${live()}`;
  const all = rows(), of = (k: string) => all.filter((r) => r.kind === k);
  $('needs').replaceChildren(...of('request').map((r) => {
    const li = el('li', '', r.urgency ? `urgent t-${r.urgency}` : '');
    if (r.urgency) li.append(el('span', `${GLYPH[r.urgency]} `, 'glyph'));
    li.firstElementChild?.setAttribute('aria-hidden', 'true'); // the words say RED or AMBER
    li.append(el('strong', r.what), ` · ${r.detail} · ${live()}`);
    return li;
  }));
  $('needsEmpty').textContent = of('request').length ? '' : t(site ? 'board.needsNone' : 'board.needsNoSite');
  $('reports').replaceChildren(...of('report').map((r) => {
    const li = el('li', '', r.stale ? 'stale' : '');
    li.append(el('strong', r.what), ` · ${r.detail} · ${live()}`, ...(r.cases ? [el('div', r.cases, 'cases')] : []));
    return li;
  }));
  $('reportsEmpty').hidden = of('report').length > 0;
  $('totals').replaceChildren(...of('total').map((r) => el('li', `${r.detail} · ${live()}`)));
}

/** The one path every heard packet takes, from the microphone or the test seam. */
async function hear(bytes: Uint8Array) {
  await ready;
  const h = await gw.hear(bytes, Date.now());
  keepRequest(requests, h.packet);
  if (h.counted && !publicAlert(h.packet)) $('last').textContent = t('board.lastHeard', { when: time(Date.now()), note: h.note });
  renderLists();
}

$('csv').onclick = async () => {
  const file = `stratum-board-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
  await saveCsv(file, csv(rows()));
  $('csvStatus').textContent = t('board.csvSaved', { file });
};

let ctx: AudioContext | null = null;
$('listen').onclick = async () => {
  const btn = $('listen'), status = $('listenStatus');
  if (btn.getAttribute('aria-disabled') === 'true') return;
  btn.setAttribute('aria-disabled', 'true'); // not disabled: focus stays on it
  status.textContent = t('board.opening');
  try {
    setAudioType('auto'); // WebKit opens a microphone only under auto
    const c = (ctx ??= new AudioContext());
    void c.resume(); // inside the click, before any await: browsers start sound only from a gesture
    const m = await createModem(c.sampleRate);
    await openMic(c, (x) => { for (const b of m.receive(x)) void hear(b); });
    listening = true;
    btn.textContent = t('board.listening');
    status.textContent = t('board.listeningNow');
    renderLists();
  } catch (e) {
    btn.removeAttribute('aria-disabled');
    const name = (e as Error).name;
    status.textContent = t(name === 'ReloadError' ? 'board.micReload' : name === 'NotAllowedError' ? 'board.micRefused' : 'board.micFailed');
  }
};

// Safari does not focus a clicked button: focus it, as other browsers do.
addEventListener('click', (e) => (e.target as Element).closest?.('button')?.focus({ preventScroll: true }), { capture: true });
setInterval(() => { if (!document.hidden) renderLists(); }, 30_000); // waits and STALE move with the clock
renderSite();
renderLists();

// Test-only seam: no microphone in CI, so ?test feeds 25 decoded bytes into the path the modem feeds.
if (query.has('test')) Object.assign(window, { boardTest: { hear: (b: number[]) => hear(new Uint8Array(b)), csv: () => csv(rows()) } });
