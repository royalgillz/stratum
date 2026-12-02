import { describe, expect, it } from 'vitest';
import { sevenDay } from '../core/scenario/seven-day.ts';
import { LEVEL_NAMES, SECTOR_NOTES } from './names.ts';

const day = (atH: number) => Math.floor(atH / 24) + 1;
const event = (type: string, sector: number) => sevenDay.events.find((e) => e.type === type && 'sector' in e && e.sector === sector)!;

describe('District 7 names', () => {
  it('names six levels, each once', () => {
    expect(new Set(LEVEL_NAMES).size).toBe(6);
  });

  it('gives each sector note an event of the seven-day week to stand on', () => {
    const { demo } = sevenDay;
    expect(Object.keys(SECTOR_NOTES).map(Number)).toEqual([17, 20, 22]);
    expect((demo.level - 1) * 4 + demo.sector).toBe(17);
    expect(SECTOR_NOTES[20]).toContain(`day ${day(event('outbreak', 20).atH)}`);
    for (const s of [21, 22, 23]) expect(event('outbreak', s).atH).toBe(event('outbreak', 20).atH); // "as in every level 6 sector"
    const flood = event('flood', 22);
    expect(SECTOR_NOTES[22]).toContain(`day ${day(flood.atH)}`);
    const during = sevenDay.events.filter((e) => e.type === 'shortfall' && e.atH <= flood.atH && flood.atH < e.atH + e.rampH + e.holdH + e.recoverH);
    expect(during, 'a shortfall runs when the flood starts').toHaveLength(1);
  });
});
