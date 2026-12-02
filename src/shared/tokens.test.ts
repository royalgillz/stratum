// The shared tokens: text colours keep WCAG AA contrast in both themes, and the pinned values stay put.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/shared/tokens.css', 'utf8'); // not a ?raw import: Vitest serves CSS as an empty string

/** The hex custom properties of the first :root block after `from` (light: the first; dark: the one in the media query). */
const tokens = (from: number) => {
  const block = css.slice(css.indexOf(':root', from)).split('}')[0];
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{3,6})\b/g)].map((m) => [m[1], m[2]]));
};
const light = tokens(0), dark = { ...light, ...tokens(css.indexOf('prefers-color-scheme: dark')) };

const lum = (hex: string) => {
  const h = hex.length === 4 ? hex.replace(/\w/g, (c) => c + c) : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('shared tokens', () => {
  it.each([['light', light], ['dark', dark]] as const)('text colours reach 4.5:1 on --bg and --surface (%s)', (_, t) => {
    for (const fg of ['--fg', '--muted', '--accent', '--green', '--amber', '--red', '--official', '--measured']) {
      for (const bg of ['--bg', '--surface']) expect(contrast(t[fg], t[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the pinned accent and dark background, and gives measured its own hue, not AMBER', () => {
    expect([light['--accent'], dark['--accent'], dark['--bg']]).toEqual(['#1a4fa0', '#8ab4ff', '#121212']);
    expect(light['--measured']).not.toBe(light['--amber']);
    expect(dark['--measured']).not.toBe(dark['--amber']);
  });

  it('switches every duration off under reduced motion', () => {
    const reduced = css.slice(css.indexOf('prefers-reduced-motion: reduce')).split('}')[0];
    for (const d of ['--dur-fast', '--dur', '--dur-slow']) expect(reduced).toContain(`${d}: 0ms`);
  });
});
