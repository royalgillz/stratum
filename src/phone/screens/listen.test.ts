import { describe, expect, it } from 'vitest';
import { STRIP_H, STRIP_S, STRIP_W, stripPath, yourLevel } from './listen.ts';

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
