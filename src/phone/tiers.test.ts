import { describe, expect, it } from 'vitest';
import enf from '../../public/evidence/enf-whu.json';
import { devText, doNow, humLine, plainState, replayDetails, tierWord, type DoState } from './tiers.ts';

describe('the hum in plain words', () => {
  it('keeps the tier word and glyph beside a plain state', () => {
    expect(humLine('GREEN')).toBe('● GREEN: Power looks steady');
    expect(humLine('AMBER')).toBe('▲ AMBER: Power may go soon');
    expect(humLine('RED')).toBe('■ RED: Power is likely to go soon');
    expect(humLine('NO_HUM')).toBe("○ NO HUM: I can't hear the power line");
    expect(humLine('STOPPED')).toBe('○ NO HUM: Power is off or the hum stopped'); // no hum after a tier: still NO HUM, never a tier
    expect(tierWord('PAUSED')).toBe('PAUSED');
    expect(plainState('PAUSED')).toBe('Not listening');
  });

  it('gives one "Do now" line per state, each its own', () => {
    const states: DoState[] = ['GREEN', 'AMBER', 'RED', 'NO_HUM', 'STOPPED', 'FAN', 'HOLD_WATER', 'ROUTE', 'NEED', 'NOISE'];
    const lines = states.map(doNow);
    for (const l of lines) expect(l).toMatch(/^Do now: [A-Z].+\.$/);
    expect(new Set(lines).size).toBe(states.length);
    expect(doNow('HOLD_WATER')).toBe('Do now: Do not drink the water here until someone checks it.');
  });

  it('gives the REPLAY figures to t() as numbers, not in one fixed region\'s digits and grouping', () => {
    expect(replayDetails()).toContain(`Median over all ${enf.withHum.scored} readings pooled`);
  });

  it('writes the deviation in words, with its label', () => {
    expect(devText(-48.72, 'LIVE')).toBe('48.7 mHz below normal (hum pitch) · LIVE');
    expect(devText(3, 'LIVE')).toBe('3.0 mHz above normal (hum pitch) · LIVE');
  });
});
