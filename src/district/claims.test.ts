// Claims are tests: each headline number, wherever the README, the home page, judge mode's script and docs/coverage.md
// state it, must match the published evidence files; and every declared win and loss must still hold in those files,
// so a regenerated file that drops one fails here (npm test exits non-zero).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../harness/summary.ts';
import type { AdapterId } from '../core/contracts.ts';
import { upTo, type Ablations } from './charts.ts';
import { CHAPTERS, READY_CAPTION, STILL_MISSING } from './judge-script.ts';
import { GROUPS, PROBLEMS, SET_BY_RULE, winner } from './problems.ts';

const read = (f: string) => readFileSync(f, 'utf8'); // vitest runs from the repo root
const json = <T>(f: string): T => JSON.parse(read(`public/evidence/${f}`));
/** A file as plain text: tags (an image keeps its alt text), markdown emphasis and runs of space removed, so a claim
 *  reads the same in HTML and markdown. */
const plain = (s: string) => s.replace(/<[^>]*\balt="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/\*\*|`/g, '').replace(/\s+/g, ' ');

const seven = json<Evidence>('seven-day.json'), stress = json<Evidence>('stress-week.json'), thirty = json<Evidence>('30-day.json');
const ablations = json<Ablations>('ablations.json');
const enf = json<{ withHum: { clips: number; noHumShare: number; clipMedians: { medianMHz: number } }; tiers: { absolute: { falseEntriesPerHour: number } } }>('enf-whu.json');
type Rate = { events: number; caught: number; precision: number; falseAlarmsPerWeek: number };
const gecco = json<{ headline: string; results: Record<string, { heldOut: Rate; firstHalf: Rate }> }>('gecco.json');

const m = (e: Evidence, id: AdapterId) => ({ d: e.policies.directorate[id]!.final.mean, s: e.policies.stratum[id]!.final.mean });
const pc = (x: number) => `${Math.round(x * 100)}%`;
const f2 = (x: number) => x.toFixed(2);

const TEXT = {
  README: plain(read('README.md')),
  home: plain(read('index.html')),
  'docs/coverage.md': plain(read('docs/coverage.md')),
  // The founder's device record: every LIVE claim must be in it.
  'docs/device-results.md': plain(read('docs/device-results.md')),
  // The evidence page's LIVE tile is written in its source, not built from an evidence file.
  'coverage page': read('src/district/coverage.ts'),
  // Judge mode's captions and end card as shown: judge-script.ts builds them from template strings, so its source text would not match.
  judge: plain([READY_CAPTION, ...CHAPTERS.flatMap((c) => c.lines.map(([, line]) => line)), STILL_MISSING].join(' ')),
};
type Where = keyof typeof TEXT;

const warned = m(seven, 'p01'), worst = m(seven, 'p02'), sent = m(seven, 'p07'), warnedStress = m(stress, 'p01'), worstStress = m(stress, 'p02');
const fairOff = Object.values(ablations.conditions).find((c) => c.off === 'fairShare')!.metrics.p01!.final.mean;
const hum = enf.withHum, gq = gecco.results[gecco.headline]!, gk = gecco.results.picked!;

/** Each claim, and how each place words it. */
const CLAIMS: [string, Partial<Record<Where, string[]>>][] = [
  ['power cuts warned at least 10 min ahead, seven-day week', {
    README: [`Power cuts warned at least 10 minutes ahead: Directorate ${pc(warned.d)}, STRATUM ${pc(warned.s)}`, `Cuts warned 10 min ahead: D ${pc(warned.d)}, S ${pc(warned.s)}`],
    home: [`${pc(warned.s)} vs ${pc(warned.d)} of power cuts warned at least 10 minutes ahead`],
    'docs/coverage.md': [`cuts warned 10 min ahead: Directorate ${f2(warned.d)}, STRATUM ${f2(warned.s)}`],
    judge: [`STRATUM warned ${pc(warned.s)} of power cuts at least 10 minutes ahead; the Directorate's rule warned ${pc(warned.d)}`],
  }],
  ['need met for the worst-off tenth, seven-day week', {
    README: [`Worst-off tenth: need met, Directorate ${pc(worst.d)} and STRATUM ${pc(worst.s)}`, `Worst-off tenth: need met, D ${pc(worst.d)}, S ${pc(worst.s)}`],
    home: [`${pc(worst.s)} vs ${pc(worst.d)} of need met for the worst-off tenth`],
    'docs/coverage.md': [`worst-decile served fraction: Directorate ${f2(worst.d)}, STRATUM ${f2(worst.s)}`],
  }],
  ['against us: the warning gain is gone in the stress week', {
    README: [`the warning gain is gone, ${pc(warnedStress.s)} under both`],
    home: [`${pc(warnedStress.s)} vs ${pc(warnedStress.d)} of power cuts warned in the stress week`],
    'docs/coverage.md': [`against STRATUM: Directorate ${f2(warnedStress.d)}, STRATUM ${f2(warnedStress.s)}, the warning gain is gone`],
    judge: [`neither rule warned a cut 10 minutes ahead (STRATUM ${pc(warnedStress.s)}, the Directorate ${pc(warnedStress.d)}`],
  }],
  ['the worst-off tenth stays ahead by less in the stress week', {
    README: [`stays ahead by less: Directorate ${pc(worstStress.d)}, STRATUM ${pc(worstStress.s)}`],
    'docs/coverage.md': [`still ahead: Directorate ${f2(worstStress.d)}, STRATUM ${f2(worstStress.s)}`],
  }],
  ['with Fair Share off, the warning share falls', {
    README: [`with Fair Share switched off, STRATUM warns ${pc(fairOff)}`],
    'docs/coverage.md': [`cuts warned ${f2(warned.s)} to ${f2(fairOff)}`],
  }],
  ['messages delivered within 60 min, seven-day week', {
    README: [`Delivered within 60 min: D ${pc(sent.d)}, S ${pc(sent.s)}`],
    'docs/coverage.md': [`messages delivered within 60 min: Directorate ${f2(sent.d)}, STRATUM ${f2(sent.s)}`],
  }],
  ['the hum tracker on a real grid, and its false warnings (REPLAY)', {
    README: [`${hum.clipMedians.medianMHz} mHz typical error on ${hum.clips} recordings`, `${enf.tiers.absolute.falseEntriesPerHour} false warnings an hour; NO HUM on ${(hum.noHumShare * 100).toFixed(1)}% of readings with hum`],
    home: [`${enf.tiers.absolute.falseEntriesPerHour} false warnings an hour on recorded grids`],
    'docs/coverage.md': [`median of per-clip median errors ${hum.clipMedians.medianMHz} mHz`, `${enf.tiers.absolute.falseEntriesPerHour} false warnings an hour`, `NO HUM on ${(hum.noHumShare * 100).toFixed(1)}% of readings with hum`],
  }],
  ['the water detector on real data, and its first-half miss (REPLAY)', {
    README: [`GECCO 2018: ${gq.heldOut.caught}/${gq.heldOut.events} events at precision ${gq.heldOut.precision.toFixed(3)}`],
    'docs/coverage.md': [`catch ${gq.heldOut.caught}/${gq.heldOut.events} at precision ${gq.heldOut.precision.toFixed(3)} (${Math.round(gq.heldOut.falseAlarmsPerWeek)} false alarms a week`,
      `catch ${gk.heldOut.caught}/${gk.heldOut.events} at precision ${gk.heldOut.precision.toFixed(2)} (${gk.heldOut.falseAlarmsPerWeek.toFixed(2)} false alarms a week) but caught only ${gk.firstHalf.caught}/${gk.firstHalf.events} on the first half`],
  }],
  ['10 of 10 OKs on the phone, with how high the failure rate could still be (LIVE)', {
    home: [`10 of 10 at 1 m and 10 of 10 at 3 m. From only 10 trials, the failure rate could still be up to ${upTo(10)}%`],
    'coverage page': ["tile('10 of 10', 'family OKs checked against the family key by the District 7 gateway at 1 m, and 10 of 10 at 3 m, on a Galaxy Z Fold 7 (Nov 20 2026)'"],
    'docs/device-results.md': ['10 of 10 verified at 1 m and 10 of 10 at 3 m', 'Second session, Fri Nov 20 2026', 'Samsung Galaxy Z Fold 7'],
  }],
  ["judge mode's LIVE captions: the tiers at 30 cm on Nov 19, the buzz and flash on the Fold 7", {
    judge: ['In a real test on Nov 19 2026, a phone 30 cm from a laptop playing this story read these tiers · LIVE', 'A real phone also buzzes and flashes its screen here (tested on a Galaxy Z Fold 7 · LIVE)'],
    'docs/device-results.md': ['run by the author on Thu Nov 19 2026', '| A | GREEN after calibration | 30 cm | Pass |', '| A | AMBER | 30 cm | Pass |', '| A | RED | 30 cm | Pass |',
      '| N | Buzz once at AMBER, three times at RED | 30 cm | Pass |', '| N2 | Alert patterns, repeat every 30 s until Seen, screen flash, screen kept awake | 30 cm | Pass |'],
  }],
];

describe('claims match the evidence wherever they are stated', () => {
  it('judge mode still states the warning result', () => {
    expect(TEXT.judge, 'judge mode must still state the warning result').toMatch(/power cuts/);
  });
  for (const [claim, where] of CLAIMS) {
    it(claim, () => {
      for (const [w, phrases] of Object.entries(where) as [Where, string[]][]) {
        for (const phrase of phrases) expect(TEXT[w], `${w} should say: ${phrase}`).toContain(phrase);
      }
    });
  }

  it("the problems whose Directorate figure its rule sets are the ones docs/coverage.md names", () => {
    const line = TEXT['docs/coverage.md'].match(/Several Directorate figures are set by its stated rule[^.]*\./)![0];
    expect([...line.matchAll(/p\d\d/g)].map((x) => x[0]).sort()).toEqual([...SET_BY_RULE].sort());
  });
});

describe('declared wins and losses still hold in the evidence files', () => {
  const by = (id: AdapterId) => PROBLEMS.find((p) => p.id === id)!;
  const verdict = (e: Evidence, id: AdapterId) => { const x = m(e, id); return winner(by(id).better, x.d, x.s); };

  it('seven-day week: STRATUM better on all 14 problems it can score; problem 9 on its 30-day run', () => {
    const scored = PROBLEMS.filter((p) => p.id !== 'p09'); // the seven-day outbreak is too small to score (noise)
    expect(scored.map((p) => `${p.id} ${verdict(seven, p.id)}`)).toEqual(scored.map((p) => `${p.id} STRATUM`));
    expect(verdict(thirty, 'p09')).toBe('STRATUM');
  });

  it('stress week: the six results against us', () => {
    expect(verdict(stress, 'p01')).toBe('tie'); // the warning gain is gone
    expect(verdict(stress, 'p13')).toBe('Directorate'); // lying crews carry the quorum
    expect(verdict(stress, 'p14')).toBe('tie'); // nothing lighter proven
    expect(stress.policies.stratum.p14!.beside!.breaches!.mean).toBeGreaterThan(0); // and the planned trial breaches
    const p03 = { was: m(seven, 'p03'), now: m(stress, 'p03') }, lead = (x: { d: number; s: number }) => (x.d - x.s) / x.d;
    expect(lead(p03.now)).toBeLessThan(lead(p03.was) / 2); // heat: STRATUM's lead shrinks by more than half
    expect(m(seven, 'p05').s).toBe(0);
    expect(m(stress, 'p05').s).toBeGreaterThan(0); // tunnels: the seven-day zero is gone
    expect(verdict(stress, 'p12')).toBe('STRATUM'); // food: the metric reads higher, the note says why it is against us
  });

  it('ablations: Fair Share off moves problem 1, a cross effect reported against us', () => {
    expect(ablations.contribution.fairShare!.p01!.lo).toBeGreaterThan(0);
    expect(ablations.engines.fairShare).not.toContain('p01');
  });

  it("the evidence page's verb groups are the ablation engines: Hear and Prove Witness, Pass on Mesh, Share fairly Fair Share", () => {
    const ids = (...verbs: string[]) => GROUPS.filter((g) => verbs.includes(g.verb)).flatMap((g) => g.ids).sort();
    expect(ids('Hear', 'Prove')).toEqual([...ablations.engines.witness!].sort());
    expect(ids('Pass on')).toEqual([...ablations.engines.mesh!].sort());
    expect(ids('Share fairly')).toEqual([...ablations.engines.fairShare!].sort());
    expect(GROUPS.flatMap((g) => g.ids).sort()).toEqual(PROBLEMS.map((p) => p.id)); // every problem once
  });
});
