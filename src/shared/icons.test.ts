import { describe, expect, it } from 'vitest';
import { icon, ICON_NAMES } from './icons.ts';

describe('icon set', () => {
  it('has about twenty icons, each named, hidden from screen readers and drawn in the text colour', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(20);
    for (const name of ICON_NAMES) {
      const svg = icon(name);
      expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(svg).toContain(`data-icon="${name}"`);
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toMatch(/<path d="M[-\d.\s,a-zA-Z]+"\/>/); // path data only, nothing else inside
    }
  });

  it('sizes on request and never reuses a tier glyph', () => {
    expect(icon('ok', 20)).toContain('width="20" height="20"');
    for (const name of ICON_NAMES) expect(icon(name)).not.toMatch(/[●▲■○]/);
  });
});
