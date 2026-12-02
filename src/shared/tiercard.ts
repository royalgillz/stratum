// The tier card: glyph, word, action line and label chip on the tier's tint (styles in tokens.css). One component
// draws judge mode's phone and the real Listen screen, so the story and the app look the same. The caller passes
// every word, so each page keeps its own copy.
import type { Label, Tier } from '../core/contracts.ts';

export type CardTier = Tier | 'NO_HUM';

/** The tier glyphs: shape, word and colour together, so a tier never rests on colour alone. */
export const GLYPH: Record<CardTier, string> = { GREEN: '●', AMBER: '▲', RED: '■', NO_HUM: '○' };

/** Text for HTML: the caller's words never become markup. */
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** A label chip (tokens.css): LIVE filled, REPLAY outlined, SIMULATED dashed. */
export const chip = (label: Label) => `<span class="chip ${({ LIVE: 'live', REPLAY: 'replay', SIMULATED: 'sim' } as const)[label]}">${label}</span>`;

/** `<div class="tiercard" data-tier>` markup; the glyph is aria-hidden, as the word says the same. */
export const tierCard = (tier: CardTier, word: string, action: string, label: Label) =>
  `<div class="tiercard" data-tier="${tier}"><p class="tc-word"><span class="tc-glyph" aria-hidden="true">${GLYPH[tier]}</span> ${esc(word)}</p>` +
  `<p class="tc-action">${esc(action)}</p>${chip(label)}</div>`;
