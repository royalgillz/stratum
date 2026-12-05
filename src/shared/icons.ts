// The shared icon set: inline SVG on a 24 px grid, 2 px round strokes in currentColor, drawn for this repo.
// An icon always sits beside a visible label, so every one is aria-hidden. The tier glyphs (● ▲ ■ ○) stay the
// symbol for state, and no icon reuses them.

/** A circle as path data, so each icon is one path. */
const o = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const drop = 'M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11z';
const bolt = 'M13 2 5 14h6l-1 8 8-12h-6z';

const PATHS = {
  listen: 'M6 9a6 6 0 1 1 11 3.3c-1 1.5-2.2 2.2-2.6 3.7-.5 1.8-1.4 4-3.9 4a3 3 0 0 1-3-2.5M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-2 3M20 4.5a9 9 0 0 1 1.5 5',
  report: 'M3 10v4h3l8 4V6l-8 4zM18 9a4 4 0 0 1 0 6M6 14l1.5 6h3L9 15.5',
  family: `${o(8, 8, 3)}M2 20a6 6 0 0 1 12 0${o(17, 9, 2.5)}M15 14.4a5 5 0 0 1 7 4.6`,
  odds: 'M3 18a9 9 0 0 1 18 0M12 18l4-5M3 18h18',
  care: `${o(9, 6, 3)}M3 21a6 6 0 0 1 12 0M15 6c1.5 0 1.5 2 3 2s1.5-2 3-2M15 11c1.5 0 1.5 2 3 2s1.5-2 3-2`, // a child and two breaths
  'power-on': bolt,
  'power-cut': `${bolt}M3 3l18 18`,
  water: drop,
  'hold-water': `${drop}M3 3l18 18`,
  'route-blocked': 'M3 8h18v5H3zM6 13v7M18 13v7M8 8l-3 5M14 8l-3 5M20 8l-3 5',
  fan: 'M12 12C9 9 9 4 12 4s3 5 0 8M12 12c4.1-1.1 8.4 1.4 6.9 4s-5.8.1-6.9-4M12 12c-1.1 4.1-5.4 6.6-6.9 4s2.8-5.1 6.9-4', // three blades
  medicine: 'M10.5 20.5a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 7zM7 10l7 7',
  food: 'M3 12h18a9 9 0 0 1-18 0zM9 3v5M15 3v5',
  medic: 'M3 8h18v12H3zM9 8V5h6v3M12 11v6M9 14h6',
  'help-moving': `${o(8, 4.5, 2)}M8 8v6l-3 7M8 14l3 7M5 11h6M15 12h7M19 9l3 3-3 3`,
  ok: 'M4 12l5 5L20 6',
  sick: 'M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0zM12 11v6',
  settings: `M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0${o(16, 6, 2)}${o(10, 12, 2)}${o(18, 18, 2)}`,
  offline: 'M12 3v11M7.5 9.5 12 14l4.5-4.5M4 16v4h16v-4',
  relay: `${o(12, 12, 2)}M7.5 7.5a6.5 6.5 0 0 0 0 9M16.5 7.5a6.5 6.5 0 0 1 0 9M4.5 4.5a11 11 0 0 0 0 15M19.5 4.5a11 11 0 0 1 0 15`,
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6 6 18',
  code: 'M8 6l-6 6 6 6M16 6l6 6-6 6',
  // The alert banner's own (alerts.ts): a hum alert (AMBER, RED), a noisy channel, and Read aloud.
  hum: 'M2 16c1.5-4 3.5-4 5 0s3.5 4 5 0 3.5-4 5 0 3.5 4 5 0M18 2l-2 4h3l-2 4', // the grid's wave, a spark over it
  noise: 'M2 12h3l1.5-5 2 11 2-14 2 16 2-12 1.5 7 1-3h4', // a signal broken up
  voice: 'M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12', // a speaker with its sound
} as const;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

/** `<svg>` markup for one icon, 24 px by default; put it beside a visible label. */
export const icon = (name: IconName, size = 24) =>
  `<svg class="icon" data-icon="${name}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${PATHS[name]}"/></svg>`;
