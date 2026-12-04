// The home page: the drawn phone's loop (GREEN, AMBER, RED, then an OK arrives; a drawing, SIMULATED) and the ablation
// bars from ablations.json. The loop holds one still frame under reduced motion, pauses while the page is hidden, and
// stops at the first focus move, key press or touch anywhere else; its own button plays it again.
import { parts, type Ablations } from '../district/charts.ts';
import { gauge, needle } from '../shared/gauge.ts';
import { icon, type IconName } from '../shared/icons.ts';
import { GLYPH, tierCard, type CardTier } from '../shared/tiercard.ts';

/** The story in four frames: the hum sags (mHz below normal), the tier rises, then Ana's mother's OK arrives. */
const FRAMES: { tier: CardTier; action: string; mHz: number; ok: boolean; ms: number }[] = [
  { tier: 'GREEN', action: 'Power looks steady', mHz: -12, ok: false, ms: 2500 },
  { tier: 'AMBER', action: 'Grid under strain: get ready', mHz: -90, ok: false, ms: 2500 },
  { tier: 'RED', action: 'Cut likely soon', mHz: -190, ok: false, ms: 2000 },
  { tier: 'RED', action: 'Cut likely soon', mHz: -190, ok: true, ms: 3500 },
];

// The verbs' icons from the shared set (the page names them, so the drawing stays in one place).
for (const el of document.querySelectorAll<HTMLElement>('span[data-icon]')) el.outerHTML = icon(el.dataset.icon as IconName);

const hp = document.getElementById('hp')!, btn = document.getElementById('loop') as HTMLButtonElement;
hp.innerHTML = `<p class="hp-top"><span>Listening</span><span>Level 5</span></p>${tierCard('GREEN', 'GREEN', '', 'SIMULATED')}`
  + gauge(0, '') + '<p class="hp-inbox"></p>';
const card = hp.querySelector<HTMLElement>('.tiercard')!, word = card.querySelector('.tc-word')!, action = card.querySelector('.tc-action')!;
const hand = hp.querySelector<SVGElement>('.g-needle')!, reading = hp.querySelector('.gauge-text')!, inbox = hp.querySelector('.hp-inbox')!;

let shown = FRAMES[0]!;
function draw(f: (typeof FRAMES)[number]) {
  shown = f;
  card.dataset.tier = f.tier;
  word.innerHTML = `<span class="tc-glyph" aria-hidden="true">${GLYPH[f.tier]}</span> ${f.tier}`;
  action.textContent = f.action;
  hand.style.transform = `translateX(${needle(f.mHz)}px)`; // the needle is drawn at 0; one px is one mHz in the gauge's viewBox
  reading.textContent = `${-f.mHz} mHz below normal · SIMULATED`;
  inbox.innerHTML = f.ok ? `<span class="arrive">${icon('ok', 20)} I am OK · Ana's mother, level 3</span>` : 'No messages yet';
}

/** The phone keeps the height of its tallest frame, so the page below never moves, however a system font wraps a line. */
function hold() {
  const was = shown;
  hand.style.transition = 'none'; // measuring draws every frame: the needle must not swing for it
  hp.style.minHeight = '';
  let h = 0;
  for (const f of FRAMES) { draw(f); h = Math.max(h, hp.offsetHeight); }
  draw(was);
  void hp.offsetHeight; // apply the current frame before the needle's transition returns
  hand.style.transition = '';
  hp.style.minHeight = `${h}px`;
}
hold();
addEventListener('resize', hold);

let at = 0, timer = 0, stopped = matchMedia('(prefers-reduced-motion: reduce)').matches;
const play = () => {
  draw(FRAMES[at]!);
  timer = setTimeout(() => { at = (at + 1) % FRAMES.length; play(); }, FRAMES[at]!.ms);
};
const stop = (on: boolean) => {
  clearTimeout(timer);
  stopped = on;
  btn.textContent = on ? 'Play the drawing' : 'Pause the drawing';
  if (!on) play();
};
if (stopped) {
  draw(FRAMES[FRAMES.length - 1]!); // reduced motion: one still frame that holds the whole story
  btn.hidden = true;
} else {
  stop(false);
  btn.onclick = () => stop(!stopped);
  // A loop that runs by itself stops at the first focus move, key press or touch elsewhere (house rule for auto-play).
  for (const t of ['focusin', 'keydown', 'pointerdown']) addEventListener(t, (e) => { if (e.target !== btn && !stopped) stop(true); }, true);
  document.addEventListener('visibilitychange', () => {
    clearTimeout(timer); // never two timers, however the events arrive
    if (!document.hidden && !stopped) play();
  });
}

// What each engine adds: everything on against one engine off (SIMULATED, harness:ablations).
const list = document.getElementById('parts')!;
const a = await fetch('/evidence/ablations.json', { signal: AbortSignal.timeout(10_000) })
  .then((r) => (r.ok ? (r.json() as Promise<Ablations>) : null)).catch(() => null);
list.innerHTML = a?.conditions ? parts(a) : '<li class="small">The ablation file did not load: the same figures are on the evidence page.</li>';
list.setAttribute('aria-busy', 'false');
