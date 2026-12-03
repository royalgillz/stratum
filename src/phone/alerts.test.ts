import { afterEach, describe, expect, it, vi } from 'vitest';
import { TYPES, type Decoded } from '../core/packet/codec.ts';
import {
  AMBER_BUZZ, arrivalCue, COUNT_BUZZ, CUE_NAMES, CUES, FAN_BUZZ, fanCue, heldLine, historyLine, holder, hopsLine, MESSAGE_BUZZ,
  NOTICE_BUZZ, once, plain, publicCue, pause, RED_BUZZ, REPEAT_MS, repeatBuzz, SENT_BUZZ, shown, step, tierCue, type Episode,
} from './alerts.ts';
import { clock } from './app.ts';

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
