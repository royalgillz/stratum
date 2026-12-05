import { describe, expect, it } from 'vitest';
import { CATALOGUES } from '../src/phone/i18n.ts';
import { rows } from './strings.mjs';

const keys = (lines: string[]) => lines.slice(1).map((l) => l.slice(1, l.indexOf('"', 1)));

describe('the translator file (scripts/strings.mjs)', () => {
  it('lists every English key once, with where it shows, a length limit and an empty translation', async () => {
    const lines = await rows();
    expect(lines[0]).toBe('"key","english","where","max_length","translation"');
    const all = Object.entries(CATALOGUES.en).flatMap(([ns, s]) => Object.keys(s).map((k) => `${ns}.${k}`));
    expect(keys(lines).sort()).toEqual(all.sort());
    expect(lines.find((l) => l.startsWith('"family.joinTitle"'))).toMatch(/^"family\.joinTitle","[^"]+","src\/phone\/screens\/family\.ts( [^"]+)?","\d+",""$/); // the trainer reads it too
    expect(lines.find((l) => l.startsWith('"family.notAWord"'))).toContain('"""{word}"" is not'); // quotes doubled inside a field
    expect(lines.find((l) => l.startsWith('"shell.legend"'))).toContain('the Hollow only');
  });

  it('with --lang, lists only the keys that language lacks: all of them for an empty catalogue, none for English', async () => {
    expect(keys(await rows('uk')).length).toBe(keys(await rows()).length);
    expect(await rows('en')).toHaveLength(1);
  });
});
