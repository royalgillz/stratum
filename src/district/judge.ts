// Judge mode (docs/plan.md "Judge mode"): a 90 s story that feeds SIMULATED hum through the real tracker and a real
// OK packet through the real codec. No microphone. Each chapter starts on the tracker's own reading or the decoded OK
// (judge-script.ts); a jump fast-forwards the same hum through the same tracker and says so. Outside src/core.
import { createTracker, type Reading } from '../core/tracker/tracker.ts';
import { createDecoder, encode, TYPES } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { gauge, GAUGE_MAX, needle } from '../shared/gauge.ts';
import { setAudioType } from '../shared/platform.ts';
import { type CardTier, GLYPH, tierCard } from '../shared/tiercard.ts';
import { CHAPTERS, type Cue, createHum, END, ffNote, OK_AT, offset, READY_CAPTION, receipt, type Run, SR, STILL_MISSING } from './judge-script.ts';
import { devText, REPLAY_TEXT, STATE, type State, WAIT_GLYPH } from './judge-text.ts';

const DEMO_WORDS = 'abandon ability able about above absent'; // a fixed demo family
const HOP = SR / 2; // the tracker reads every 0.5 s of hum

// ?speed=N only shortens the timeline for automated tests; judges get real time.
const speed = Math.max(1, Number(new URLSearchParams(location.search).get('speed')) || 1);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const play = $<HTMLButtonElement>('play'), mute = $<HTMLButtonElement>('mute'), stage = $('stage');
$('replay').textContent = REPLAY_TEXT;

if (speed !== 1) {
  $('speedNote').hidden = false;
  $('speedNote').textContent = `TEST SPEED x${speed}: the timeline is shortened for automated tests. Remove ?speed from the address for real time.`;
}

const addr = new URL('../phone/', location.href).href;
$('addr').textContent = addr;
$('copy').onclick = () =>
  navigator.clipboard.writeText(addr).then(
    () => ($('copied').textContent = 'Copied.'),
    () => ($('copied').textContent = 'Could not copy: select the address and copy it by hand.'),
  );

// The jump points: one button per chapter, its bottom edge filling as the chapter plays.
$('chapters').innerHTML = CHAPTERS.map((c, i) =>
  `<li><button type="button" data-i="${i}" data-on="${c.on}"><span class="ch-glyph" aria-hidden="true">${c.glyph}</span>${c.tick}</button></li>`).join('');
const ticks = [...$('chapters').querySelectorAll('button')];
ticks.forEach((b, i) => (b.onclick = () => jump(i)));

interface Sound { set(off: number | null): void; level(): number; pause(): void; resume(): void; close(): void }
const SILENT: Sound = { set() {}, level: () => 0, pause() {}, resume() {}, close() {} };
let muted = false, master: GainNode | null = null;

/** The audible hum: two oscillators following the same offset, at low volume, and a meter on what reaches the speaker. */
function startSound(): Sound {
  try {
    setAudioType('playback'); // Web Audio alone is muted by the Silent switch; `playback` plays through it from iOS 17 (not yet tested on an iPhone)
    const ctx = new AudioContext();
    void ctx.resume(); // inside the click, before any await: WebKit starts a context only from a gesture
    master = new GainNode(ctx, { gain: muted ? 0 : 1 });
    master.connect(ctx.destination);
    const meter = new AnalyserNode(ctx, { fftSize: 512 }), buf = new Float32Array(512);
    master.connect(meter);
    const humGain = new GainNode(ctx);
    humGain.connect(master);
    const osc = [1, 2].map((h) => {
      const o = new OscillatorNode(ctx, { frequency: 400 * h });
      o.connect(new GainNode(ctx, { gain: h === 1 ? 0.03 : 0.06 })).connect(humGain);
      o.start();
      return o;
    });
    return {
      set(off) {
        if (off === null) return void (humGain.gain.value = 0); // the cut silences the room
        osc.forEach((o, i) => o.frequency.setValueAtTime((400 + off) * (i + 1), ctx.currentTime));
      },
      level() {
        meter.getFloatTimeDomainData(buf);
        return Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length);
      },
      pause: () => void ctx.suspend(),
      resume: () => void ctx.resume(),
      close: () => void ctx.close(),
    };
  } catch {
    return SILENT; // no Web Audio: the captions still carry the story
  }
}

type Phase = 'ready' | 'playing' | 'paused' | 'ended';
let phase: Phase = 'ready', sound = SILENT, timer = 0, runId = 0;
let tracker = createTracker({ sampleRate: SR, label: 'SIMULATED' }), hum = createHum();
let t0 = 0, pausedAt = 0; // performance.now() at story time 0 at this speed; when Pause was pressed
let ch = -1, goal: number | null = null, ffFrom = 0, ffWall = 0; // current chapter; the chapter a fast-forward runs to
let shown: State | null = null, last: Reading | null = null, drawn: Reading | null | undefined, caption = '', delivered = false;
let run: Run = {};
let family: Promise<KeySet> | undefined;

/** The drawn phone's card: the shared tier card, grey with a dotted glyph for the two states that are not tiers. */
function showCard(s: State) {
  const { word, action } = STATE[s];
  $('card').innerHTML = s in GLYPH
    ? tierCard(s as CardTier, word, action, 'SIMULATED')
    : tierCard('NO_HUM', word, action, 'SIMULATED').replace('data-tier="NO_HUM"', `data-tier="${s}"`).replace(GLYPH.NO_HUM, WAIT_GLYPH);
}

/** The gauge and the "Phone reads" half of the strip, from the latest reading (null before the first). */
function showReading(r: Reading | null) {
  const dev = r?.state === 'LIVE' ? r.deviationMHz : undefined;
  const text = dev !== undefined ? devText(dev) : STATE[r?.state === 'NO_HUM' ? 'NO_HUM' : r ? 'CALIBRATING' : 'READY'].gauge!;
  $('gauge').innerHTML = gauge(dev ?? null, text);
  $('read').textContent = text;
  $('readBar').style.width = `${dev === undefined ? 0 : (100 * needle(dev)) / GAUGE_MAX}%`;
}

function setPlay() {
  play.innerHTML = phase === 'playing' ? 'Pause' : phase === 'paused' ? 'Resume' : 'Play<span class="vh-narrow"> the 90-second story</span>';
}

function enter(i: number) {
  ch = i;
  ticks.forEach((b, k) => {
    b.toggleAttribute('data-done', k < i);
    if (k === i) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  if (goal !== null && i >= goal) endFastForward();
}

/** A chapter starts on its cue, never on the clock: the next chapter with this cue, if any. */
function cue(c: Cue) {
  const i = CHAPTERS.findIndex((x, k) => k > ch && x.on === c);
  if (i >= 0) enter(i);
}

function onReading(r: Reading) {
  last = r;
  const s = r.state === 'LIVE' ? r.tier : r.state;
  if (!s || s === shown) return;
  shown = s;
  showCard(s);
  $('seq').append(Object.assign(document.createElement('li'), { textContent: `${s in GLYPH ? GLYPH[s as CardTier] : WAIT_GLYPH} ${STATE[s].word}` }));
  if (s === 'AMBER' || s === 'RED' || s === 'NO_HUM') run[s] ??= r.t;
  if (s !== 'CALIBRATING') cue(s);
}

async function deliverOk(id: number) {
  const keys = await family!;
  const bytes = await encode(keys, {
    type: TYPES.OK, minute: Math.floor(Date.now() / 60000), nonce: crypto.getRandomValues(new Uint32Array(1))[0] >>> 8, hops: 0,
    payload: { member: 12, code: 0, level: 3, sector: 1, flags: 0, value: 0 },
  });
  const r = await createDecoder([keys], await publicKeys())(bytes, Date.now());
  if (id !== runId) return; // a restart came first
  const inbox = $('inbox');
  if ('reject' in r) {
    inbox.textContent = `Packet rejected: ${r.reject}`; // never expected: same keys both ends
    return;
  }
  const p = r.payload, time = new Date(r.minute * 60000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const li = document.createElement('li');
  li.innerHTML = `<strong>✓ I am OK</strong> from family member ${p.member} (Ana's mother) · level ${p.level}, sector ${String.fromCharCode(65 + p.sector)} · power ${p.flags & 1 ? 'on' : 'off'} · sent ${time} · SIMULATED<br><code class="small"></code>`;
  li.querySelector('code')!.textContent = `${bytes.length} bytes: ${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ')}`;
  inbox.replaceChildren(li);
  run.okBytes = bytes.length;
  cue('OK');
}

function feed(len: number) {
  tracker.push(hum.next(len)).forEach(onReading);
  if (!delivered && hum.t >= OK_AT) {
    delivered = true;
    void deliverOk(runId);
  }
}

function fastForward(i: number) {
  goal = i;
  ffFrom = hum.t;
  ffWall = performance.now();
  $('ffNote').hidden = false;
  $('ffNote').textContent = `Fast-forwarding to ${CHAPTERS[i].tick}…`;
}

function endFastForward() {
  $('ffNote').textContent = ffNote(hum.t - ffFrom, (performance.now() - ffWall) / 1000, ffFrom === 0);
  goal = null;
  t0 = performance.now() - (hum.t * 1000) / speed; // carry on in real time from here
}

function tick() {
  if (goal !== null) {
    // Up to 4 s of hum a tick, a hop at a time, stopping at the reading that starts the goal chapter.
    // The OK is scripted at OK_AT and decodes a moment later, so its fast-forward stops there.
    const stop = CHAPTERS[goal].on === 'OK' ? OK_AT : END;
    for (let k = 0; k < 8 && goal !== null && hum.t < stop; k++) feed(HOP - (Math.round(hum.t * SR) % HOP));
    if (goal !== null && hum.t >= stop) endFastForward();
  } else {
    const target = Math.min(END, ((performance.now() - t0) / 1000) * speed);
    feed(Math.min(4 * SR, Math.round(target * SR) - Math.round(hum.t * SR))); // at most 4 s a tick, so a hidden tab catches up smoothly
  }
  const t = hum.t, off = offset(t);
  sound.set(off);
  const lv = sound.level();
  $('meter').dataset.level = String(lv < 0.002 ? 0 : Math.min(3, Math.ceil(lv / 0.016)));
  if (drawn !== last) showReading((drawn = last));
  $('truth').textContent = off === null ? 'Power cut: no hum · SIMULATED' : devText(off * 1000);
  $('truthBar').style.width = `${off === null ? 0 : (100 * needle(off * 1000)) / GAUGE_MAX}%`;
  $('step').textContent = `${ch === 0 ? 'Calibrating, before step 1' : `STEP ${ch} OF 5: ${CHAPTERS[ch].tick}`} · ${Math.floor(t)} s of ${END} s`;
  ticks.forEach((b, k) => {
    const a = CHAPTERS[k].at, z = CHAPTERS[k + 1]?.at ?? END;
    b.style.setProperty('--p', String(k < ch ? 1 : k > ch ? 0 : Math.min(1, Math.max(0, (t - a) / (z - a)))));
  });
  if (goal === null) {
    const line = CHAPTERS[ch].lines.filter(([at]) => t >= at).at(-1)![1];
    if (line !== caption) $('caption').textContent = caption = line;
  }
  if (t >= END) finish();
}

function start(i: number) {
  clearInterval(timer);
  sound.close();
  sound = startSound(); // inside the click: browsers allow sound only after a gesture
  family ??= deriveKeys(DEMO_WORDS, 'family') as Promise<KeySet>;
  runId++;
  tracker = createTracker({ sampleRate: SR, label: 'SIMULATED' });
  hum = createHum();
  run = {};
  shown = last = null;
  delivered = false;
  $('seq').replaceChildren();
  $('inbox').innerHTML = '<li class="muted">No messages yet</li>';
  const back = $('end').contains(document.activeElement); // Play again: hiding the card would drop its focus to the page
  $('end').hidden = $('ffNote').hidden = true;
  showCard('READY');
  goal = null;
  enter(0);
  if (i > 0) fastForward(i); // Play skips the calibration by default; Calibrate plays it in real time
  t0 = performance.now();
  phase = 'playing';
  setPlay();
  if (back) play.focus();
  timer = setInterval(tick, 100);
  tick();
  scrollTo({ top: stage.getBoundingClientRect().top + scrollY }); // the bar to the top; scrollIntoView would keep the page's scroll padding
}

function pause() {
  clearInterval(timer);
  pausedAt = performance.now();
  sound.pause();
  $('meter').dataset.level = '0'; // nothing reaches the speaker while paused
  phase = 'paused';
  setPlay();
}

function resume() {
  const away = performance.now() - pausedAt;
  t0 += away;
  ffWall += away;
  sound.resume();
  phase = 'playing';
  setPlay();
  timer = setInterval(tick, 100);
}

/** Jump to a chapter: ahead of the story, fast-forward from here; otherwise start over and fast-forward to it. */
function jump(i: number) {
  if (phase === 'paused' && i > ch) resume();
  if (phase === 'playing' && i > ch) fastForward(i);
  else start(i);
}

function finish() {
  clearInterval(timer);
  sound.close();
  sound = SILENT;
  $('meter').dataset.level = '0';
  phase = 'ended';
  setPlay();
  $('rows').innerHTML = receipt(run).map(([k, v]) => `<li><span>${k}</span><span class="num">${v}</span></li>`).join('');
  $('missing').textContent = STILL_MISSING;
  const end = $('end'), a = document.activeElement;
  end.hidden = false;
  // The payoff stays in view and Next takes focus, unless the user is busy elsewhere on the page.
  if (a === document.body || stage.contains(a)) {
    end.scrollIntoView({ block: 'nearest' });
    $('next').focus(); // scrolls only as far as Next needs (a tall card at 200% zoom), within the scroll padding
  }
}

play.onclick = () => (phase === 'playing' ? pause() : phase === 'paused' ? resume() : start(1));
$('restart').onclick = () => start(1);
$('again').onclick = () => start(1);
mute.onclick = () => {
  muted = !muted;
  mute.setAttribute('aria-pressed', String(!muted));
  if (master) master.gain.value = muted ? 0 : 1;
};

// Safari does not focus a clicked button: focus it, as other browsers do, so focus stays on Pause after a tap on Play
// and the focus moves above (Play again, the end card) follow a tap as they follow a key.
addEventListener('click', (e) => (e.target as Element).closest?.('button')?.focus({ preventScroll: true }), { capture: true });

// The stage at load: the phone Ready, the premise as the caption.
setPlay();
showCard('READY');
showReading(null);
$('caption').textContent = caption = READY_CAPTION;
$('truth').textContent = 'Not playing yet';
$('step').textContent = `Ready: 5 steps, ${END} s`;
