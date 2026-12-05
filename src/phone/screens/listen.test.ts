import { describe, expect, it } from 'vitest';
import { NOT_ALLOWED_AFTER_OPEN } from '../app.ts';
import { t } from '../i18n.ts';
import { listensToMains, PROFILES } from '../profile.ts';
import { awakeCsv, awakeKey, lockKey, micError, STRIP_H, STRIP_S, STRIP_W, stripPath, yourLevel } from './listen.ts';

describe('which card Listen shows', () => {
  it('is the power line monitor, which never warns, wherever the profile listens to 50 or 60 Hz mains; the Hollow keeps its tier card', () => {
    expect(listensToMains(PROFILES.shelter)).toBe(true);
    expect(listensToMains(PROFILES.hollow)).toBe(false);
    expect(listensToMains({ listen: { f0: 60, h: 3, w: 1.5 } })).toBe(true);
  });

  it('words the monitor with no warning: heard with its label, not heard, looking, research only', () => {
    expect(t('listen.mains.heard', { hz: '50.02', label: 'LIVE' })).toBe('Power line heard: 50.02 Hz · LIVE');
    expect(t('listen.state.NO_HUM')).toBe("I can't hear the power line");
    for (const k of ['mains.heard', 'mains.looking', 'mains.note', 'mains.intro', 'mains.words', 'mains.detail', 'mains.off', 'mains.offAsk']) {
      expect(t(`listen.${k}`), k).not.toMatch(/AMBER|RED|warning:|likely to go|may go soon|Hollow|judge|District/);
    }
  });
});

describe('what Listen says on an iPhone', () => {
  it('says what stops with the screen locked, by where it runs: the Home Screen app stops, a Safari tab may not (untested); elsewhere nothing', () => {
    expect(t(lockKey(true, true))).toBe('Listening stops when you lock the screen or leave STRATUM; it says PAUSED when you come back. Not yet tested on an iPhone.');
    expect(t(lockKey(true, false))).toBe('Safari may keep listening with the screen locked; not yet tested on an iPhone.');
    expect(lockKey(false, false)).toBe('');
    expect(lockKey(false, true)).toBe(''); // an installed app on Android: as before
  });

  it('says to set Auto-Lock to Never while listening: always in the Home Screen app (a granted wake lock may not hold before iOS 18.4), in a tab only when refused or missing', () => {
    for (const a of ['held', 'refused', 'missing'] as const) {
      expect(t(awakeKey(true, true, true, a)), a).toBe('Before iOS 18.4 the Home Screen app cannot keep the screen on: set Auto-Lock to Never while listening. Not yet tested on an iPhone.');
    }
    expect(awakeKey(true, false, true, 'held')).toBe('');
    expect(t(awakeKey(true, false, true, 'refused'))).toBe('This iPhone or iPad may lock its screen and stop listening: set Auto-Lock to Never while listening. Not yet tested on an iPhone.');
    expect(awakeKey(true, true, false, 'held')).toBe(''); // not listening: nothing to say
    expect(awakeKey(false, false, true, 'refused')).toBe(''); // Android: as before
    expect([awakeCsv('held', true), awakeCsv('held', false), awakeCsv('refused', true)]).toEqual(['held-unconfirmed', 'held', 'refused']);
  });

  it('words a microphone that will not open by its cause, with the next step', () => {
    const env = { mediaDevices: true, secure: true, safari: true };
    expect(micError(undefined, 'Start listening', { ...env, mediaDevices: false })).toBe('This browser does not give STRATUM the microphone: open this page in Safari. Not yet tested on an iPhone.');
    expect(micError(undefined, 'Start listening', { ...env, mediaDevices: false, safari: false })).toBe('This page must be opened over https to use the microphone.'); // other browsers: as before
    expect(micError(undefined, 'Start listening', { ...env, mediaDevices: false, secure: false })).toBe('This page must be opened over https to use the microphone.');
    expect(micError(new DOMException('no', NOT_ALLOWED_AFTER_OPEN), 'Resume listening', env)).toBe('This phone refused the microphone after it had opened. Close STRATUM fully and open it again. Not yet tested on an iPhone.');
    expect(micError(new DOMException('no', 'NotAllowedError'), 'Resume listening', env)).toMatch(/^Microphone permission was refused\. .* tap Resume listening again\.$/);
    expect(micError(new DOMException('Reload the page.', 'ReloadError'), 'Start listening', env)).toBe('Reload the page.');
    expect(micError(new Error(t('report.tooOld')), 'Start listening', env)).toBe(t('report.tooOld')); // app.listen() below the iPhone floor
    expect(micError(new DOMException('busy', 'NotReadableError'), 'Start listening', env)).toBe('The microphone could not be opened. Close other apps using it and try again.');
  });
});

describe('stripPath: the deviation over time', () => {
  const now = 1_800_000_000_000;
  it('draws the last 5 minutes right to left, deeper below normal lower down, held on the gauge scale', () => {
    const d = stripPath([{ at: now - STRIP_S * 1000, mHz: 0 }, { at: now - 150_000, mHz: -50 }, { at: now, mHz: -400 }], now);
    expect(d).toBe(`M0 0L${STRIP_W / 2} ${STRIP_H / 5}L${STRIP_W} ${STRIP_H}`);
    expect(stripPath([{ at: now, mHz: 20 }], now)).toBe(`M${STRIP_W} 0`); // above normal reads 0, as the gauge does
  });

  it('breaks the line where there was no reading, and leaves out anything older than the window', () => {
    const d = stripPath([{ at: now - 400_000, mHz: -10 }, { at: now - 60_000, mHz: -10 }, { at: now - 30_000, mHz: null }, { at: now, mHz: -10 }], now);
    expect(d).toBe(`M240 2.4M${STRIP_W} 2.4`);
    expect(stripPath([], now)).toBe('');
  });
});

describe('yourLevel: the worst of four, never Safe without a heard hum', () => {
  it('is Unknown while not listening, paused, calibrating or hearing no hum, whatever else is fine', () => {
    for (const hum of ['IDLE', 'PAUSED', 'CALIBRATING', 'NO_HUM', 'STOPPED'] as const) {
      expect(yourLevel(hum, null, 'RUNNING', false).word).toBe('UNKNOWN');
    }
    expect(yourLevel('GREEN', null, 'RUNNING', false)).toMatchObject({ word: 'SAFE', rows: [0, 0, 0, 0] });
    expect(yourLevel('GREEN', null, null, false).word).toBe('UNKNOWN'); // the fan not checked yet
  });

  it('takes the worst row: a fan stop or RED is Act now, AMBER or a family need is Be ready', () => {
    expect(yourLevel('GREEN', null, 'STOPPED', false)).toMatchObject({ word: 'ACT', rows: [0, 0, 3, 0] });
    expect(yourLevel('GREEN', null, 'LISTENING', true)).toMatchObject({ word: 'WATCH', rows: [0, 0, 0, 2] });
    expect(yourLevel('AMBER', null, 'RUNNING', false).word).toBe('WATCH');
    expect(yourLevel('RED', null, 'RUNNING', false).word).toBe('ACT');
    expect(yourLevel('NO_HUM', null, 'STOPPED', true).word).toBe('ACT'); // unknown never hides a known danger
  });

  it('counts the cut odds only under strain and past even odds, never on no data', () => {
    expect(yourLevel('AMBER', { p: 0.67, events: 1 }, 'RUNNING', false).rows[1]).toBe(2);
    expect(yourLevel('RED', { p: 0.67, events: 1 }, 'RUNNING', false).rows[1]).toBe(3);
    expect(yourLevel('AMBER', { p: 0.33, events: 1 }, 'RUNNING', false).rows[1]).toBe(0);
    expect(yourLevel('AMBER', { p: 0.5, events: 0 }, 'RUNNING', false).rows[1]).toBe(0);
    expect(yourLevel('GREEN', { p: 0.9, events: 4 }, 'RUNNING', false).rows[1]).toBe(0);
  });

  it('draws a row with nothing known yet as unknown, never as a fine (green) dot, while the word is worked out as before', () => {
    expect(yourLevel('NO_HUM', null, 'LISTENING', false)).toEqual({ word: 'UNKNOWN', rows: [1, 0, 0, 0], dots: [1, 1, 1, 0] });
    expect(yourLevel('GREEN', { p: 0.5, events: 0 }, 'LISTENING', false)).toEqual({ word: 'SAFE', rows: [0, 0, 0, 0], dots: [0, 1, 1, 0] });
    expect(yourLevel('GREEN', { p: 0.2, events: 3 }, 'RUNNING', false).dots).toEqual([0, 0, 0, 0]);
  });
});
