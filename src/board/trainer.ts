// The trainer demo (4F.3): two phone frames running shelter mode in memory (`?memory`: no stratum.* key, no IndexedDB),
// joined by the SIMULATED bridge (`?bridge=`: packets pass inside this page, no sound is played), beside a guided
// script in the UI language. A reload starts again with two empty phones. Outside src/core.
import { esc } from '../shared/tiercard.ts';
import { setLang, t } from '../phone/i18n.ts';

const asked = new URLSearchParams(location.search).get('lang'); // the test seams' pseudo-locales, as on the phone
setLang(asked === 'pseudo' || asked === 'pseudo-rtl' ? asked : 'en');
document.title = `STRATUM: ${t('board.trainer.title')}`;

// Each page load gets its own bridge, so two trainer tabs never hear each other.
const bridge = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
const phone = `/src/phone/?memory&bridge=${bridge}&profile=shelter${asked ? `&lang=${asked}` : ''}`;

// The phone's own words for what to tap, so the script follows the phone's language.
const words = {
  family: t('shell.tab.family'), report: t('shell.tab.report'), create: t('family.create'), joinTitle: t('family.joinTitle'),
  join: t('family.join'), ok: t('report.code.0'), send: t('report.sendNow'), leave: t('family.leave'), again: t('board.trainer.again'),
};
const STEPS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => t(`board.trainer.s${n}`, words));
let at = 0;

const main = document.getElementById('trainer')!;
main.innerHTML = `
  <header class="top"><h1>STRATUM: ${t('board.trainer.title')}</h1><p>${t('board.trainer.intro')}</p>
    <p class="forge">${t('board.trainer.sim')}</p></header>
  <div class="trainer">
    <section class="card script" aria-labelledby="scriptTitle">
      <h2 id="scriptTitle">${t('board.trainer.scriptTitle')}</h2>
      <p id="stepOf" role="status"></p>
      <ol id="steps">${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol>
      <div class="row">
        <button id="back">${t('board.trainer.back')}</button>
        <button id="next" class="primary">${t('board.trainer.next')}</button>
        <button id="again" hidden>${words.again}</button>
      </div>
    </section>
    <div class="frames">
      <figure><figcaption id="capA">${t('board.trainer.phoneA')}</figcaption><iframe id="phoneA" src="${phone}" title="${t('board.trainer.phoneA')}"></iframe></figure>
      <figure><figcaption id="capB">${t('board.trainer.phoneB')}</figcaption><iframe id="phoneB" src="${phone}" title="${t('board.trainer.phoneB')}"></iframe></figure>
    </div>
  </div>`;

const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
function show() {
  document.querySelectorAll('#steps li').forEach((li, i) => (i === at ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current')));
  // The status says the step's text too: focus stays on Next, so a screen reader hears what to do, not only the number.
  const step = document.querySelectorAll('#steps li')[at]!.textContent!;
  document.getElementById('stepOf')!.innerHTML = `${t('board.trainer.stepOf', { n: at + 1, of: STEPS.length })}<span class="sr-only">: ${esc(step)}</span>`;
  btn('back').hidden = at === 0;
  btn('next').hidden = at === STEPS.length - 1;
  btn('again').hidden = at !== STEPS.length - 1;
}
btn('back').onclick = () => { at = Math.max(0, at - 1); show(); if (btn('back').hidden) btn('next').focus(); };
btn('next').onclick = () => { at = Math.min(STEPS.length - 1, at + 1); show(); if (btn('next').hidden) btn('again').focus(); };
btn('again').onclick = () => location.reload(); // in-memory phones: a reload empties both
// Safari does not focus a clicked button: focus it, as other browsers do, so the moves above follow a tap.
addEventListener('click', (e) => (e.target as Element).closest?.('button')?.focus({ preventScroll: true }), { capture: true });
show();
