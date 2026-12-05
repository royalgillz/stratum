import { afterEach, describe, expect, it, vi } from 'vitest';
import { decimator, fanBins } from '../audio/mic.ts';
import { TYPES, type Decoded } from '../core/packet/codec.ts';
import { ICON_NAMES } from '../shared/icons.ts';
import {
  AMBER_BUZZ, arrivalCue, arrivalLine, codeIcon, COUNT_BUZZ, CUE_NAMES, CUES, FAN_BUZZ, fanCue, feel, heldLine, historyLine, holder, hopsLine, KIND_ICON,
  MESSAGE_BUZZ, NOTICE_BUZZ, NOTIFY_KEY, once, plain, publicCue, pause, RED_BUZZ, REPEAT_MS, repeatBuzz, requestNotice, SENT_BUZZ, shown, spokenAlert,
  step, tierCue, TONE_CUES, warns, type Episode,
} from './alerts.ts';
import { app, clock, CUE_HZ, store } from './app.ts';

const pkt = (type: number, code: number, extra: Partial<Decoded> = {}): Decoded => ({
  type, hops: 3, minute: 29_000_000, keySet: 'family', public: false, duplicate: false, timesHeard: 1,
  payload: { member: 7, code, level: 5, sector: 0, flags: 0, value: 2 }, ...extra,
});
const AT = 29_000_005 * 60_000, HM = clock(29_000_005);

describe('tierCue', () => {
  it('buzzes one long pulse into AMBER and the urgent pattern into RED, from any other tier or none', () => {
    expect(tierCue('GREEN', 'AMBER')).toMatchObject({ buzz: AMBER_BUZZ, urgent: false, flash: 'AMBER' });
    expect(tierCue(undefined, 'AMBER')?.buzz).toBe(AMBER_BUZZ);
    expect(tierCue('AMBER', 'RED')).toMatchObject({ buzz: RED_BUZZ, urgent: true, flash: 'RED' });
    expect(tierCue('GREEN', 'RED')?.buzz).toBe(RED_BUZZ);
  });

  it('stays quiet while the tier stays the same, on the way down and on no hum; the tier is said by the hold, not the cue', () => {
    for (const t of ['GREEN', 'AMBER', 'RED'] as const) expect(tierCue(t, t)).toBeNull();
    expect(tierCue('AMBER', 'GREEN')).toBeNull();
    expect(tierCue('RED', 'AMBER')).toBeNull(); // a recovery: said calmly, never buzzed
    expect(tierCue('RED', 'GREEN')).toBeNull();
    expect(tierCue('RED', undefined)).toBeNull();
    expect(tierCue('GREEN', 'RED')?.say).toBeUndefined();
  });
});

describe('fanCue', () => {
  it('fires once when the fan stops, not again while it stays stopped', () => {
    expect(fanCue('RUNNING', 'STOPPED')).toMatchObject({ buzz: FAN_BUZZ, urgent: true, say: expect.stringMatching(/^Fan stopped/) });
    expect(fanCue('STOPPED', 'STOPPED')).toBeNull();
    expect(fanCue('LISTENING', 'RUNNING')).toBeNull();
    expect(fanCue('STOPPED', undefined)).toBeNull();
  });

  it('says a fan running again after a stop calmly, with no buzz', () => {
    expect(fanCue('STOPPED', 'RUNNING')).toEqual({ buzz: [], say: 'Better: the fan is running again.', urgent: false });
    expect(fanCue('LISTENING', 'RUNNING')).toBeNull();
  });
});

describe('heldLine: what is said once a state holds', () => {
  it('says a fall in tier as "Better", on every tab and never buzzed; a rise or the same tier is said plainly', () => {
    expect(heldLine('RED', 'AMBER', false)).toEqual({ line: 'Better: AMBER: Power may go soon.', better: true });
    expect(heldLine('AMBER', 'GREEN', false)).toEqual({ line: 'Better: GREEN: Power looks steady.', better: true });
    expect(heldLine('GREEN', 'RED', false)).toEqual({ line: 'RED: Power is likely to go soon', better: false });
    expect(heldLine(undefined, 'GREEN', false).better).toBe(false);
    expect(heldLine('RED', 'NO_HUM', false)).toEqual({ line: "NO HUM: I can't hear the power line", better: false });
  });

  it('says "Listening" with the first state after Start, once', () => {
    expect(heldLine(undefined, 'NO_HUM', true).line).toBe("Listening. NO HUM: I can't hear the power line.");
    expect(heldLine(undefined, 'CALIBRATING', true).line).toBe('Listening. Calibrating.');
    expect(heldLine(undefined, 'PAUSED', false).line).toBe('Paused: not listening');
  });
});

describe('cues for the send path', () => {
  it('gives each send-path event its cue: one short buzz when a send ends, a status line while relaying, the banner for noise, nothing for self-hear', () => {
    expect(Object.keys(CUES).sort()).toEqual([...CUE_NAMES].sort());
    expect(CUES.sent).toEqual({ buzz: SENT_BUZZ, show: 'none' });
    expect(SENT_BUZZ).toHaveLength(1);
    expect(CUES.relaying).toEqual({ buzz: [], show: 'status' });
    expect(CUES.noise).toEqual({ buzz: [], show: 'banner' });
    expect(CUES.selfheard).toEqual({ buzz: [], show: 'none' });
  });
});

describe('arrivals and public alerts', () => {
  it('says a family message person first, with the place and the time it arrived; only a need buzzes', () => {
    expect(arrivalCue(pkt(TYPES.NEED, 0x21), AT)).toEqual({ buzz: MESSAGE_BUZZ, urgent: false, say: `Member 7: Needs help: Clean water (2 people). Level 5, sector A. Arrived ${HM}.` });
    expect(arrivalCue(pkt(TYPES.OK, 0), AT)).toMatchObject({ buzz: [], say: `Member 7: I am OK. Level 5, sector A. Arrived ${HM}.` });
    // A Breath Count request: its tier symbol is left out of the spoken line.
    expect(arrivalCue(pkt(TYPES.NEED, 0x10), AT).say).toBe(`Member 7: RED: medicine request (danger sign). Level 5, sector A. Arrived ${HM}.`);
  });

  it('says a public HOLD WATER or ROUTE alert as unverified, with the phones that sent it, and never buzzes it', () => {
    const water = pkt(TYPES.HOLD_WATER, 0x30, { public: true, keySet: 'public' });
    expect(publicCue(water, false, 1, AT)).toEqual({
      buzz: [], urgent: false,
      say: `Unverified public alert, anyone can send this: Water looks or smells wrong: hold, do not drink. Level 5, sector A. Heard from 1 phone (can be faked). Arrived ${HM}.`,
    });
    expect(publicCue(pkt(TYPES.ROUTE, 0x31, { public: true, keySet: 'public', hops: 1 }), false, 3, AT)?.say)
      .toContain('Heard from 3 phones (can be faked). Passed on 2 times (not verified).');
    expect(publicCue(pkt(TYPES.ROUTE, 0x31, { public: true, keySet: 'public' }), false, 3, AT)?.buzz).toEqual([]);
  });

  it('marks a hop count as not verified, and says nothing for a message heard first hand', () => {
    expect(hopsLine(pkt(TYPES.NEED, 0x21))).toBe('');
    expect(hopsLine(pkt(TYPES.NEED, 0x21, { hops: 2 }))).toBe('Passed on once (not verified).');
    expect(hopsLine(pkt(TYPES.NEED, 0x21, { hops: 0 }))).toBe('Passed on 3 times (not verified).');
  });

  it('stays quiet for a repeat, this phone\'s own echo and every other public message', () => {
    const water = pkt(TYPES.HOLD_WATER, 0x30, { public: true, keySet: 'public' });
    expect(publicCue({ ...water, duplicate: true, timesHeard: 2 }, false, 1, AT)).toBeNull();
    expect(publicCue(water, true, 1, AT)).toBeNull();
    expect(publicCue(pkt(TYPES.REPORT, 0x10, { public: true }), false, 1, AT)).toBeNull();
    expect(publicCue(pkt(TYPES.HOLD_WATER, 0x30), false, 1, AT)).toBeNull(); // a family copy is an arrival, not a public alert
  });

  it('leaves symbols and emoji out of spoken text', () => {
    expect(plain('■ RED: DANGER, cut likely soon')).toBe('RED: DANGER, cut likely soon');
    expect(plain('⚠ Water looks wrong · heard 2×')).toBe('Water looks wrong · heard 2');
    expect(plain('✅ I am OK ⏳')).toBe('I am OK');
  });
});

describe('patterns and repeats', () => {
  it('gives each alert its own pattern', () => {
    const all = [AMBER_BUZZ, RED_BUZZ, MESSAGE_BUZZ, FAN_BUZZ, NOTICE_BUZZ, SENT_BUZZ, COUNT_BUZZ];
    expect(new Set(all.map((p) => p.join())).size).toBe(all.length);
  });

  it('repeats RED and a fan stop every 30 s until Seen or the state clears', () => {
    expect(repeatBuzz('RED', 'RUNNING', false, REPEAT_MS)).toBe(RED_BUZZ);
    expect(repeatBuzz('GREEN', 'STOPPED', false, REPEAT_MS + 1)).toBe(FAN_BUZZ);
    expect(repeatBuzz('RED', 'STOPPED', false, REPEAT_MS)).toBe(RED_BUZZ); // the tier pattern wins when both are on
    expect(repeatBuzz('RED', 'RUNNING', false, REPEAT_MS - 1)).toBeNull(); // not yet 30 s
    expect(repeatBuzz('RED', 'STOPPED', true, REPEAT_MS * 5)).toBeNull(); // Seen
    expect(repeatBuzz('AMBER', 'RUNNING', false, REPEAT_MS * 5)).toBeNull(); // cleared
    expect(repeatBuzz(undefined, undefined, false, REPEAT_MS)).toBeNull();
  });
});

describe('the cue map: a buzz, or on a phone that cannot buzz a tone only when chosen', () => {
  const can = { canVibrate: true, vibrateOn: true, soundOn: false, receiveOnly: false }, cannot = { ...can, canVibrate: false };
  const sound = { ...cannot, soundOn: true };

  it('buzzes each alert where the phone can, unless Vibrate is off, and never plays a tone there', () => {
    for (const p of Object.values(TONE_CUES)) {
      expect(feel(p, can)).toEqual({ buzz: p });
      expect(feel(p, { ...can, vibrateOn: false })).toBeNull();
      expect(feel(p, { ...can, soundOn: true })).toEqual({ buzz: p });
    }
    expect(feel(SENT_BUZZ, can)).toEqual({ buzz: SENT_BUZZ });
  });

  it('where the phone cannot buzz, plays nothing unless Alert sound is on (off by default), then each rhythm as tones', () => {
    for (const p of [...Object.values(TONE_CUES), SENT_BUZZ, NOTICE_BUZZ]) expect(feel(p, cannot)).toBeNull();
    for (const [name, p] of Object.entries(TONE_CUES)) expect(feel(p, sound)).toEqual({ tone: name });
  });

  it('sends each cue that buzzes elsewhere to its tone: AMBER, RED and its repeat, a fan stop and its repeat, a family need, the end of a count', () => {
    const tone = (p: readonly number[] | undefined | null) => feel(p ?? [], sound);
    expect(tone(tierCue('GREEN', 'AMBER')?.buzz)).toEqual({ tone: 'AMBER' });
    expect(tone(tierCue('AMBER', 'RED')?.buzz)).toEqual({ tone: 'RED' });
    expect(tone(repeatBuzz('RED', 'RUNNING', false, REPEAT_MS))).toEqual({ tone: 'RED' });
    expect(tone(fanCue('RUNNING', 'STOPPED')?.buzz)).toEqual({ tone: 'FAN' });
    expect(tone(repeatBuzz('GREEN', 'STOPPED', false, REPEAT_MS))).toEqual({ tone: 'FAN' });
    expect(tone(arrivalCue(pkt(TYPES.NEED, 0x21), AT).buzz)).toEqual({ tone: 'NEED' });
    expect(tone(COUNT_BUZZ)).toEqual({ tone: 'COUNT' });
    // Calm cues stay silent: a recovery, a fan running again, an OK.
    expect(tone(fanCue('STOPPED', 'RUNNING')?.buzz)).toBeNull();
    expect(tone(arrivalCue(pkt(TYPES.OK, 0), AT).buzz)).toBeNull();
  });

  it('never sounds an unverified public alert, an own send or the notice, nor anything while Pass on is Receive only', () => {
    const water = publicCue(pkt(TYPES.HOLD_WATER, 0x30, { public: true, keySet: 'public' }), false, 1, AT)!;
    expect(feel(water.buzz, sound)).toBeNull();
    expect(feel(water.buzz, can)).toBeNull();
    expect(feel(SENT_BUZZ, sound)).toBeNull();
    expect(feel(NOTICE_BUZZ, sound)).toBeNull();
    for (const p of Object.values(TONE_CUES)) expect(feel(p, { ...sound, receiveOnly: true })).toBeNull();
  });

  it('keeps each tone rhythm between 0.55 and 2.7 s, as the microphone closes for that long on an iPhone', () => {
    const ms = Object.values(TONE_CUES).map((p) => p.reduce((a, b) => a + b, 0));
    expect(Math.min(...ms)).toBe(550);
    expect(Math.max(...ms)).toBe(2700);
  });

  it('registers the Alert sound setting with the retention registry, kept until changed', () => {
    expect(app.stores.get('stratum.alertsound')).toMatchObject({ maxAgeMs: Infinity, holds: 'settings.holdsAlertSound' });
  });
});

describe('the alert tone: never taken for the hum, a fan or a message by a phone nearby', () => {
  // The hum tracker (tracker.ts defaults f0 = 400, h = 2, w = 2.5) reads 795 to 805 Hz, searched 793 to 807 Hz, after
  // the block-average decimator (no filter, so higher tones fold down); the fan watch reads the analyser's bins from
  // 150 to 1,700 Hz (fftSize 2048, a Blackman window: a tone spreads over about 3 bins each side); ggwave's audible
  // protocols start at 1,875 Hz, one tone every 46.875 Hz.
  const RATES = [48_000, 44_100, 24_000, 22_050, 16_000], FFT = 2048, PACKET_LO = 1875, PACKET_STEP = 46.875;
  const fold = (f: number, rate: number) => Math.abs(((f + rate / 2) % rate) - rate / 2);

  it('lies between the fan band and the lowest packet tone, at least 3 analyser bins above the fan band at every rate', () => {
    expect(CUE_HZ).toBeGreaterThan(1700);
    expect(CUE_HZ).toBeLessThan(PACKET_LO - PACKET_STEP);
    for (const rate of RATES) {
      const bin = rate / FFT, top = Math.max(...fanBins(rate, FFT)) * bin;
      expect((CUE_HZ - top) / bin, `fan band at ${rate} Hz`).toBeGreaterThanOrEqual(3);
    }
  });

  it('and its harmonics, folded down by the decimator, stay at least 50 Hz from the hum band at every rate', () => {
    for (const rate of RATES) {
      const dec = decimator(rate).rate;
      for (let n = 1; n * CUE_HZ < rate / 2; n++) expect(Math.abs(fold(n * CUE_HZ, dec) - 800), `harmonic ${n} at ${rate} Hz`).toBeGreaterThanOrEqual(50);
    }
  });
});

describe('alert history', () => {
  const m = (min: number) => (29_000_000 + min) * 60_000;
  it('opens an episode when an alert starts and closes it when it ends; the banner shows the worst unseen one', () => {
    const log: Episode[] = [];
    step(log, 'AMBER', true, m(2));
    expect(shown(log)).toMatchObject({ kind: 'AMBER', from: m(2) });
    step(log, 'AMBER', false, m(5));
    step(log, 'RED', true, m(5));
    step(log, 'RED', true, m(5.5)); // still on: no second episode
    step(log, 'FAN', true, m(6));
    expect(log).toHaveLength(3);
    expect(shown(log)?.kind).toBe('RED'); // RED before a fan stop before AMBER
    step(log, 'RED', false, m(6));
    expect(shown(log)?.kind).toBe('FAN');
    step(log, 'FAN', false, m(7));
    expect(shown(log)).toMatchObject({ kind: 'FAN', to: m(7) }); // ended unseen: the latest stays as history
    for (const e of log) e.seen = true;
    expect(shown(log)).toBeUndefined();
  });

  it('writes one line per episode, says whether it was seen, and keeps the newest 20', () => {
    expect(historyLine({ kind: 'RED', from: m(5), to: m(6), seen: false })).toBe(`RED ${clock(29_000_005)} to ${clock(29_000_006)}, not seen`);
    expect(historyLine({ kind: 'AMBER', from: m(2), seen: true })).toBe(`AMBER since ${clock(29_000_002)}, seen`);
    expect(historyLine({ kind: 'FAN', from: m(2), to: m(3), seen: true })).toMatch(/^Fan stopped .*, seen$/);
    const log: Episode[] = [];
    for (let i = 0; i < 25; i++) { step(log, 'AMBER', true, m(i)); step(log, 'AMBER', false, m(i + 0.5)); }
    expect(log).toHaveLength(20);
    expect(log[0].from).toBe(m(5));
  });

  it('never drops an alert still on to make room: a long fan stop keeps its start while AMBER and RED flip', () => {
    const log: Episode[] = [];
    step(log, 'FAN', true, m(0));
    for (let i = 1; i <= 25; i++) { step(log, 'AMBER', true, m(i)); step(log, 'AMBER', false, m(i + 0.5)); }
    expect(log).toHaveLength(20);
    expect(log[0]).toEqual({ kind: 'FAN', from: m(0), seen: false });
    step(log, 'FAN', true, m(30)); // still on: not opened again
    expect(log.filter((e) => e.kind === 'FAN')).toHaveLength(1);
  });

  it('keeps a family need or public alert on the banner until Seen, ranked: RED, fan, need, AMBER, public, noise', () => {
    const log: Episode[] = [];
    step(log, 'NOISE', true, m(0));
    expect(shown(log)?.kind).toBe('NOISE');
    once(log, 'PUBLIC', 'Unverified public alert', 'HOLD_WATER', m(1));
    expect(shown(log)).toMatchObject({ kind: 'PUBLIC', act: 'HOLD_WATER', to: m(1) });
    step(log, 'AMBER', true, m(2));
    expect(shown(log)?.kind).toBe('AMBER');
    once(log, 'NEED', 'Member 7: Needs help: Food.', 'NEED', m(3));
    expect(shown(log)?.kind).toBe('NEED');
    step(log, 'RED', true, m(4));
    expect(shown(log)?.kind).toBe('RED');
    expect(historyLine(log.find((e) => e.kind === 'NEED')!)).toBe(`Family need ${clock(29_000_003)}: Member 7: Needs help: Food, not seen`);
    expect(historyLine(log.find((e) => e.kind === 'NOISE')!)).toBe(`Channel noisy since ${clock(29_000_000)}, not seen`);
    for (const e of log) e.seen = true;
    expect(shown(log)).toBeUndefined();
  });

  it('ends every alert still on when listening pauses, at the pause, and marks it', () => {
    const log: Episode[] = [];
    step(log, 'RED', true, m(0));
    step(log, 'AMBER', true, m(0));
    step(log, 'AMBER', false, m(0.5));
    pause(log, m(1));
    expect(log).toEqual([{ kind: 'RED', from: m(0), to: m(1), seen: false, paused: true }, { kind: 'AMBER', from: m(0), to: m(0.5), seen: false }]);
    step(log, 'AMBER', true, m(2));
    pause(log, m(3), true); // the user tapped Stop
    expect(log[2]).toEqual({ kind: 'AMBER', from: m(2), to: m(3), seen: false, paused: true, stopped: true });
    step(log, 'RED', false, m(31)); // a tierless reading after Resume moves nothing
    expect(log[0].to).toBe(m(1));
  });
});

describe('holder', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('says a state once it has held, once only, and drops flips shorter than the hold', () => {
    vi.useFakeTimers();
    const said: string[] = [], hold = holder((s) => said.push(s), 3000);
    hold('CALIBRATING');
    vi.advanceTimersByTime(2999);
    expect(said).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(said).toEqual(['CALIBRATING']);
    hold('CALIBRATING'); // the same state again: nothing new to say
    for (let i = 0; i < 10; i++) { hold(i % 2 ? 'NO_HUM' : 'CALIBRATING'); vi.advanceTimersByTime(1000); } // a noisy room
    expect(said).toEqual(['CALIBRATING']);
    hold('AMBER');
    vi.advanceTimersByTime(3000);
    hold('AMBER');
    vi.advanceTimersByTime(3000);
    expect(said).toEqual(['CALIBRATING', 'AMBER']);
  });

  it('never says a state still waiting when listening stops (mountAlerts holds IDLE, which says nothing)', () => {
    vi.useFakeTimers();
    const said: string[] = [], hold = holder((s) => { if (s !== 'IDLE') said.push(s); }, 3000);
    hold('NO_HUM');
    vi.advanceTimersByTime(2000);
    hold('IDLE'); // Stop listening, 2 s into NO HUM
    vi.advanceTimersByTime(10_000);
    expect(said).toEqual([]);
  });
});

describe('pictures and voice on the banner', () => {
  afterEach(() => app.setProfile('hollow'));

  it('gives every alert an icon from the shared set, none of them a tier shape; a message shows its codebook icon', () => {
    for (const k of ['RED', 'AMBER', 'FAN', 'NEED', 'PUBLIC', 'NOISE'] as const) expect(ICON_NAMES).toContain(KIND_ICON[k]);
    expect(KIND_ICON).toMatchObject({ RED: 'hum', AMBER: 'hum', FAN: 'fan', NOISE: 'noise' }); // a fan stop: the codebook's fan
    expect(codeIcon(pkt(TYPES.NEED, 0x21))).toBe('water');
    expect(codeIcon(pkt(TYPES.HOLD_WATER, 0x30))).toBe('hold-water');
    expect(codeIcon(pkt(TYPES.NEED, 0x7f))).toBeUndefined(); // not in the codebook: the banner falls back to KIND_ICON
    const log: Episode[] = [];
    once(log, 'NEED', 'Member 7: Needs help.', 'NEED', 1, 'water');
    once(log, 'PUBLIC', 'Unverified.', 'ROUTE', 2);
    expect(log.map((e) => e.icon)).toEqual(['water', undefined]);
  });

  it('plays the voice by itself only as RED or a fan stop starts, never on AMBER, a recovery or a repeat', () => {
    expect(tierCue('GREEN', 'RED')?.voice).toBe('RED');
    expect(fanCue('RUNNING', 'STOPPED')?.voice).toBe('FAN');
    expect(tierCue('GREEN', 'AMBER')?.voice).toBeUndefined();
    expect(fanCue('STOPPED', 'RUNNING')?.voice).toBeUndefined();
    expect(arrivalCue(pkt(TYPES.NEED, 0x21), AT).voice).toBeUndefined();
  });

  it('reads an alert aloud as its words without symbols, then what to do now', () => {
    expect(spokenAlert('■ RED: Power is likely to go soon', 'RED')).toBe('RED: Power is likely to go soon. Do now: Fill water, charge what you can and keep a torch at hand.');
    expect(spokenAlert('Member 7: Needs help: Clean water (2 people). Level 5, sector A.', 'NEED'))
      .toBe('Member 7: Needs help: Clean water (2 people). Level 5, sector A. Do now: Open the Family tab to see who needs help.');
    expect(spokenAlert('Channel noisy')).toBe('Channel noisy.');
  });

  it('says place 0 as not given, through the one place helper', () => {
    expect(arrivalLine(pkt(TYPES.OK, 0, { payload: { member: 7, code: 0, level: 0, sector: 0, flags: 0, value: 0 } }))).toBe('Member 7: I am OK. Place not given.');
  });

  it('warns about power only where the profile listens to the grid, never in shelter mode\'s power line monitor', () => {
    expect(warns()).toBe(true);
    app.setProfile('shelter');
    expect(warns()).toBe(false);
  });
});

// The setup seam (4A): setup turns the notice on through the same call as Settings.
describe('requestNotice', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the notice on once the browser allows it, and leaves it off when the user says no or the browser cannot', async () => {
    const ls = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) });
    expect(await requestNotice()).toBe(false); // no Notification at all (Node here; an iPhone's Safari tab)
    vi.stubGlobal('Notification', { requestPermission: async () => 'denied' });
    expect(await requestNotice()).toBe(false);
    expect(store.get(NOTIFY_KEY)).toBeNull();
    vi.stubGlobal('Notification', { requestPermission: async () => 'granted' });
    expect(await requestNotice()).toBe(true);
    expect(store.get(NOTIFY_KEY)).toBe('on');
  });
});
