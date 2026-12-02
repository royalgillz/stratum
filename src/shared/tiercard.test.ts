import { describe, expect, it } from 'vitest';
import { gauge, GAUGE_MAX, needle } from './gauge.ts';
import { chip, tierCard } from './tiercard.ts';

describe('tier card', () => {
  it.each([
    ['GREEN', '●'], ['AMBER', '▲'], ['RED', '■'], ['NO_HUM', '○'],
  ] as const)('draws %s with its glyph hidden from screen readers, the caller\'s words and the label chip', (tier, glyph) => {
    const html = tierCard(tier, `${tier} word`, 'Fill water & charge lights now', 'SIMULATED');
    expect(html).toContain(`data-tier="${tier}"`);
    expect(html).toContain(`<span class="tc-glyph" aria-hidden="true">${glyph}</span> ${tier} word</p>`);
    expect(html).toContain('<p class="tc-action">Fill water &#38; charge lights now</p>'); // text, never markup
    expect(html).toContain('<span class="chip sim">SIMULATED</span>');
  });

  it('gives each label its own chip shape', () => {
    expect([chip('LIVE'), chip('REPLAY'), chip('SIMULATED')]).toEqual([
      '<span class="chip live">LIVE</span>', '<span class="chip replay">REPLAY</span>', '<span class="chip sim">SIMULATED</span>',
    ]);
  });
});

describe('hum gauge', () => {
  it('holds the needle on the 0 to 250 mHz scale', () => {
    expect([needle(-75), needle(0), needle(20), needle(-250), needle(-400)]).toEqual([75, 0, 0, GAUGE_MAX, GAUGE_MAX]);
  });

  it('draws the three bands at the tracker thresholds, aria-hidden, with the caller\'s text twin', () => {
    const html = gauge(-199.9, '199.9 mHz below normal (hum pitch) · LIVE');
    expect(html).toContain('<svg class="gauge-svg" viewBox="-6 0 262 46" aria-hidden="true"');
    expect([...html.matchAll(/class="g-band (\w+)" x="(\d+)" y="12" width="(\d+)"/g)].map((m) => m.slice(1))).toEqual([
      ['GREEN', '0', '50'], ['AMBER', '50', '100'], ['RED', '150', '100'],
    ]);
    expect(html).toContain('<path class="g-needle" d="M199.9 4v30"/>');
    expect(html).toContain('<p class="gauge-text">199.9 mHz below normal (hum pitch) · LIVE</p>');
  });

  it('draws no needle without a reading', () => {
    expect(gauge(null, 'NO HUM')).not.toContain('g-needle');
    expect(gauge(NaN, 'NO HUM')).not.toContain('g-needle');
  });
});
