// Recorded voice clips, per alert and per Care step, played offline from the files bundled in public/voice/<lang>/,
// and the phone's own voice (speech synthesis, voices on the phone only) where no clip is recorded, if the user turned
// it on. Every sound goes through the app: a clip through app.playBuffer (the one sound chain, inside app.quiet; on an
// iPhone it plays as sends do), speech inside app.quiet. Outside src/core.
import { app, store } from './app.ts';
import { t, uiLang } from './i18n.ts';

/** One line of a language's clip list (public/voice/<lang>/manifest.json): `id` is the catalogue key whose words the
 *  clip says, `says` those words for whoever records it, `file` the recording beside the list. `placeholder`: a stand-in,
 *  a short tone and not a voice, until the line is recorded. */
export interface Clip { id: string; says: string; file: string; placeholder?: boolean }
export interface ClipList { lang: string; about: string; clips: Clip[] }
/** The clip lists, by language; bundled, so the app knows its clips offline. */
export const CLIP_LISTS: Readonly<Record<string, ClipList>> = Object.fromEntries(
  Object.values(import.meta.glob<ClipList>('../../public/voice/*/manifest.json', { eager: true, import: 'default' })).map((l) => [l.lang, l]),
);

/** The phone's own voice: 'on', or unset for off, the default in every profile. */
export const SPEECH_KEY = 'stratum.speech';
app.registerStore({ key: 'stratum.speech', holds: 'alerts.holdsSpeech', maxAgeMs: Infinity, on: { hollow: true, shelter: true } });
export const speechOn = () => store.get(SPEECH_KEY) === 'on';

// Every value below is listed in docs/params.md (assumption: true).
/** Speech that never says it ended stops holding the phone after this long: a 2 s start, then 100 ms a character. */
export const speakMaxMs = (text: string) => 2000 + 100 * text.length;

const base = (lang: string) => lang.split(/[-_]/)[0].toLowerCase();
/** The UI language's clip list (the pseudo-locale en-XA reads the English one). */
export const clipList = (): ClipList | undefined => CLIP_LISTS[base(uiLang())];
const clipFor = (id: string) => clipList()?.clips.find((c) => c.id === id);
/** Voices for the UI language that run on the phone itself (`localService`), never one that sends the text away. */
export const localVoices = (voices: readonly SpeechSynthesisVoice[] = globalThis.speechSynthesis?.getVoices() ?? []) =>
  voices.filter((v) => v.localService && base(v.lang) === base(uiLang()));

/** How a voice plays: its recorded clip first; else the phone's own voice, if the user turned it on and the phone has
 *  one; else the placeholder, only when the user asked to hear this voice (Read aloud, Try it); else nothing. */
export function way(clip: Clip | undefined, o: { speech: boolean; voice: boolean; asked: boolean }): 'clip' | 'speech' | 'placeholder' | null {
  if (clip && !clip.placeholder) return 'clip';
  if (o.speech && o.voice) return 'speech';
  return clip && o.asked ? 'placeholder' : null;
}
/** Whether a tap to hear `id` plays anything on this phone, in this language: where nothing would, no button offers it. */
// A clip plays through the phone's AudioContext (app.audio): a browser without one gets no clip button.
export const canPlay = (id: string) => way(typeof AudioContext === 'function' ? clipFor(id) : undefined, { speech: speechOn(), voice: localVoices().length > 0, asked: true }) !== null;

/** Plays the voice of `id` (an alert class or a Care step): see `way`. `text`: what the phone's own voice says (the
 *  catalogue words t(id) by default); `auto`: by itself, not on a tap, so only while app.autoSounds allows (rule 10:
 *  never on a receive-only phone, off by default in shelter mode); `asked`: the user tapped to hear it. Played once;
 *  resolves when it has ended or did not play, and never throws. */
export async function playClip(id: string, o: { text?: string; auto?: boolean; asked?: boolean } = {}): Promise<void> {
  if (app.heardLabel === 'SIMULATED') return; // the trainer's bridge plays no sound at all
  const clip = clipFor(id), [voice] = localVoices();
  const how = way(clip, { speech: speechOn(), voice: Boolean(voice), asked: Boolean(o.asked) });
  try {
    if (how === 'speech') await speak(o.text ?? t(id), voice, Boolean(o.auto));
    else if (how) await play(clip!, Boolean(o.auto));
  } catch { /* no sound on this phone (no audio context, a file not there): nothing plays */ }
}

const buffers = new Map<string, Promise<AudioBuffer>>();
async function play(clip: Clip, auto: boolean) {
  const { ctx } = await app.audio(); // called first, inside the tap: a browser starts sound only from the gesture itself
  const url = `/voice/${clipList()!.lang}/${clip.file}`;
  let buf = buffers.get(url);
  if (!buf) {
    buf = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return ctx.decodeAudioData(await r.arrayBuffer());
    });
    buffers.set(url, buf);
    buf.catch(() => buffers.delete(url)); // tried again at the next play
  }
  await app.playBuffer(await buf, { auto }); // rule 10 for an `auto` clip is enforced there, once
}

/** Says `text` with the phone's own `voice`, inside app.quiet. Speech is no audio buffer, so app.playBuffer cannot gate
 *  it: the same rule is read here from app.autoSounds. */
async function speak(text: string, voice: SpeechSynthesisVoice, auto: boolean) {
  if (auto && !app.autoSounds) return;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  await app.quiet(new Promise<void>((done) => {
    u.onend = u.onerror = () => done();
    setTimeout(done, speakMaxMs(text));
    speechSynthesis.speak(u);
  }));
}
