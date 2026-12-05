import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from './app.ts';
import { KIND_ICON } from './alerts.ts';
import { CATALOGUES } from './i18n.ts';
import { canPlay, CLIP_LISTS, clipList, localVoices, playClip, SPEECH_KEY, speakMaxMs, way, type Clip } from './voice.ts';

let ls: Map<string, string>;
beforeEach(() => {
  ls = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) });
});
afterEach(() => {
  app.setRelayMode('off');
  app.setProfile('hollow');
  Object.assign(app, { ownChoice: null });
  app.bridgeTo(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const words = (id: string) => CATALOGUES.en[id.slice(0, id.indexOf('.'))]?.[id.slice(id.indexOf('.') + 1)];
const voice = (lang: string, localService: boolean) => ({ lang, localService, name: lang, voiceURI: lang, default: false }) as SpeechSynthesisVoice;

// The seam Care and the alerts call: whoever bundles the clips keeps it a promise that settles, never a throw.
describe('playClip', () => {
  it('resolves for any clip id, a missing clip included', async () => {
    await expect(playClip('care.step1')).resolves.toBeUndefined();
    await expect(playClip('no-such-clip')).resolves.toBeUndefined();
  });
});

describe('the clip list for recording (public/voice/en/manifest.json)', () => {
  const en = CLIP_LISTS.en;

  it('has one clip per alert, the Try it sample and each Care step, saying the words the screen shows', () => {
    const ids = en.clips.map((c) => c.id);
    for (const k of Object.keys(KIND_ICON)) expect(ids).toContain(`alerts.clip.${k}`);
    expect(ids).toEqual(expect.arrayContaining(['alerts.voice.sample', 'care.counting', 'care.compare', 'care.missed']));
    for (const c of en.clips) expect(c.says, c.id).toBe(words(c.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('marks every placeholder in the list and in its file name, and each file is there to play offline', () => {
    expect(en.lang).toBe('en');
    expect(en.about).toMatch(/placeholder/);
    expect(en.about).toMatch(/Never put a synthesised voice here/);
    for (const c of en.clips) {
      expect(c.placeholder, `${c.id} is recorded: drop this check once FT-11's clips land`).toBe(true);
      if (c.placeholder) expect(c.file).toMatch(/placeholder/);
      expect(existsSync(`public/voice/en/${c.file}`), c.file).toBe(true);
    }
  });
});

describe('which voice plays', () => {
  const recorded: Clip = { id: 'x', says: 'x', file: 'x.wav' }, stand: Clip = { ...recorded, placeholder: true };

  it('a recorded clip first; else the phone\'s own voice when turned on and there is one; a placeholder only when asked', () => {
    expect(way(recorded, { speech: true, voice: true, asked: false })).toBe('clip');
    expect(way(stand, { speech: true, voice: true, asked: true })).toBe('speech');
    expect(way(undefined, { speech: true, voice: true, asked: false })).toBe('speech');
    expect(way(stand, { speech: false, voice: true, asked: true })).toBe('placeholder');
    expect(way(stand, { speech: true, voice: false, asked: true })).toBe('placeholder');
    expect(way(stand, { speech: false, voice: true, asked: false })).toBeNull(); // never a tone by itself
    expect(way(undefined, { speech: false, voice: true, asked: true })).toBeNull();
  });

  it('offers a tap to hear a voice only where something would play', () => {
    expect(canPlay('alerts.clip.RED')).toBe(false); // no AudioContext to play a clip on (Node)
    vi.stubGlobal('AudioContext', class {});
    expect(canPlay('alerts.clip.RED')).toBe(true); // the placeholder, on a tap
    expect(canPlay('no-such-clip')).toBe(false); // no clip, and the phone's own voice off
    ls.set(SPEECH_KEY, 'on');
    expect(canPlay('no-such-clip')).toBe(false); // on, but no voice on this phone (Node)
    vi.stubGlobal('speechSynthesis', { getVoices: () => [voice('en-GB', true)] });
    expect(canPlay('no-such-clip')).toBe(true);
  });

  it('uses only voices on the phone itself, for the UI language', () => {
    expect(localVoices([voice('en-GB', true), voice('en-US', false), voice('uk-UA', true), voice('en_IN', true)]).map((v) => v.lang)).toEqual(['en-GB', 'en_IN']);
    expect(localVoices([voice('en-US', false)])).toEqual([]);
    expect(localVoices()).toEqual([]); // no speech synthesis here (Node)
  });

  it('lets speech that never ends hold the phone for a bounded time', () => {
    expect(speakMaxMs('')).toBe(2000);
    expect(speakMaxMs('x'.repeat(100))).toBe(12_000);
  });
});

describe('playing a clip', () => {
  const buf = { duration: 0.36 } as AudioBuffer;
  /** Stands in for the audio context, the file fetch and the sound chain; records what reached app.playBuffer. */
  function stubSound() {
    const plays: { auto?: boolean }[] = [];
    vi.spyOn(app, 'audio').mockResolvedValue({ ctx: { decodeAudioData: async () => buf } } as unknown as Awaited<ReturnType<typeof app.audio>>);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })));
    vi.spyOn(app, 'playBuffer').mockImplementation(async (b, o = {}) => (expect(b).toBe(buf), plays.push({ auto: o.auto }), true));
    return plays;
  }

  it('plays a placeholder only when the user asked to hear it, from the clip list\'s folder', async () => {
    const plays = stubSound();
    await playClip('alerts.clip.RED');
    await playClip('alerts.clip.RED', { auto: true });
    expect(plays).toEqual([]);
    await playClip('alerts.clip.RED', { asked: true });
    expect(plays).toEqual([{ auto: false }]);
    expect(fetch).toHaveBeenCalledWith('/voice/en/placeholder-tone.wav');
  });

  it('passes a clip that plays by itself to app.playBuffer as auto, where rule 10 is enforced once', async () => {
    const plays = stubSound(), list = clipList()!, i = list.clips.findIndex((c) => c.id === 'alerts.clip.FAN'), was = list.clips[i];
    list.clips[i] = { ...was, placeholder: false }; // as once the line is recorded (FT-11)
    try {
      await playClip('alerts.clip.FAN', { auto: true });
      await playClip('alerts.clip.FAN');
    } finally {
      list.clips[i] = was;
    }
    expect(plays).toEqual([{ auto: true }, { auto: false }]);
  });

  it('plays nothing on the trainer\'s bridge, and settles when this phone has no sound at all', async () => {
    const plays = stubSound();
    app.bridgeTo('voice-test');
    await playClip('alerts.clip.RED', { asked: true });
    expect(plays).toEqual([]);
    app.bridgeTo(null);
    vi.mocked(app.audio).mockRejectedValue(new Error('no AudioContext'));
    await expect(playClip('alerts.clip.RED', { asked: true })).resolves.toBeUndefined();
  });
});

describe('the phone\'s own voice', () => {
  /** A speech engine with `voices`; each utterance ends after `ms` (never, below 0). */
  function stubSpeech(voices: SpeechSynthesisVoice[], ms = 0) {
    const said: { text: string; lang: string }[] = [];
    class Utterance { text: string; voice: SpeechSynthesisVoice | null = null; lang = ''; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: (u: Utterance) => { said.push({ text: u.text, lang: u.lang }); if (ms >= 0) setTimeout(() => u.onend?.(), ms); } });
    return said;
  }

  it('is off by default in every profile; on, it reads the alert where no clip is recorded, inside app.quiet', async () => {
    const said = stubSpeech([voice('en-GB', true)]), quiet = vi.spyOn(app, 'quiet');
    for (const p of ['hollow', 'shelter'] as const) {
      app.setProfile(p);
      await playClip('alerts.clip.NEED', { text: 'Member 4 needs help.', asked: true });
      expect(said).toEqual([]);
    }
    ls.set(SPEECH_KEY, 'on');
    await playClip('alerts.clip.NEED', { text: 'Member 4 needs help.', asked: true });
    await playClip('care.counting'); // a Care step: its catalogue words
    expect(said).toEqual([{ text: 'Member 4 needs help.', lang: 'en-GB' }, { text: 'Counting for 60 seconds. Tap once per breath.', lang: 'en-GB' }]);
    expect(quiet).toHaveBeenCalledTimes(2);
  });

  it('reads nothing where the phone has only voices that send the text away', async () => {
    const said = stubSpeech([voice('en-US', false)]);
    ls.set(SPEECH_KEY, 'on');
    await playClip('alerts.clip.RED', { text: 'RED.', asked: true });
    expect(said).toEqual([]);
  });

  it('by itself only while app.autoSounds allows: the user\'s choice in shelter mode, never on a receive-only phone (rule 10)', async () => {
    const said = stubSpeech([voice('en-GB', true)]);
    ls.set(SPEECH_KEY, 'on');
    app.setProfile('shelter');
    await playClip('alerts.clip.FAN', { text: 'Fan stopped.', auto: true });
    expect(said).toEqual([]); // off by default in shelter mode
    app.autoSounds = true; // chosen in setup, or in Settings, Voice
    await playClip('alerts.clip.FAN', { text: 'Fan stopped.', auto: true });
    expect(said).toHaveLength(1);
    app.setRelayMode('receive-only');
    await playClip('alerts.clip.FAN', { text: 'Fan stopped.', auto: true });
    expect(said).toHaveLength(1);
    await playClip('alerts.clip.FAN', { text: 'Fan stopped.', asked: true }); // a tap still reads it
    expect(said).toHaveLength(2);
  });

  it('stops holding the phone once speech that never ends has had its time', async () => {
    vi.useFakeTimers();
    stubSpeech([voice('en-GB', true)], -1);
    ls.set(SPEECH_KEY, 'on');
    let done = false;
    void playClip('alerts.clip.RED', { text: 'RED.', asked: true }).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(speakMaxMs('RED.') - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });
});
