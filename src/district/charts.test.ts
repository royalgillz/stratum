// The coverage-page charts: scales, labels and the against-STRATUM lines, from the committed evidence files.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allocate } from '../core/fairshare/fairshare.ts';
import { bars, change, dumbbell, engines, fewTrials, line, nice, parts, place, rules, spread, sweep, upTo, type Ablations, type Sweeps } from './charts.ts';
import { PROBLEMS } from './problems.ts';

const file = <T>(f: string): T => JSON.parse(readFileSync(`public/evidence/${f}`, 'utf8')); // vitest runs from the repo root
const by = (id: string) => PROBLEMS.find((p) => p.id === id)!;

describe('place', () => {
  it('puts shares on 0 to 100% and other units on 0 to the larger value', () => {
    expect(place(0.4, 0, 0.4, 'share')).toBe(40);
    expect(place(9336, 64904, 9336, 'person-h')).toBe(14.4);
    expect(place(64904, 64904, 9336, 'person-h')).toBe(100);
    expect(place(0, 0, 0, 'h')).toBe(0); // both zero: no division by zero
    expect(place(1.3, 1.3, 0.2, 'ratio')).toBe(100); // a ratio above 1 sets its own top
  });
});

describe('dumbbell', () => {
  it('prints both values, marks the better one by direction, and a missing week as words', () => {
    const lower = dumbbell(by('p03'), { d: 64904, s: 9336, unit: 'person-h' });
    expect(lower).toContain('Directorate: 64,900 person‑h');
    expect(lower).toContain('<b>STRATUM: 9,340 person‑h, better</b>');
    expect(lower.match(/mk-best/g)).toHaveLength(1);
    expect(dumbbell(by('p02'), { d: 0.85, s: 0.66, unit: 'share' })).toContain('<b>Directorate: 85%, better</b>');
    expect(dumbbell(by('p13'), { d: 1, s: 1, unit: 'share' })).toContain('STRATUM: 100%, a tie');
    const none = dumbbell(by('p08'), 'no separations in this script');
    expect(none).toContain('no separations in this script');
    expect(none).not.toContain('<svg');
  });
});

describe('change', () => {
  it('signs a change, in percentage points for shares', () => {
    expect(change(-0.25, 'share')).toBe('-25 pts');
    expect(change(23280, 'person-h')).toBe('+23,300 person‑h');
    expect(change(0, 'share')).toBe('0 pts');
    expect(change(-0.0001, 'share')).toBe('0 pts'); // rounds to nothing: no sign
    expect(change(9990, 'APF')).toBe('+9,990 in APF');
  });
});

describe('nice and spread', () => {
  it('rounds a scale top up to a round number', () => {
    expect(nice(97010)).toBe(100000);
    expect(nice(10000)).toBe(10000);
    expect(nice(0.86)).toBe(1);
    expect(nice(42009)).toBe(50000);
    expect(nice(0)).toBe(1);
  });
  it('spaces points linearly, or on a log scale when they span ten times', () => {
    expect(spread([0, 1, 2, 3, 4, 5])).toEqual({ at: [0, 0.2, 0.4, 0.6, 0.8, 1], log: false });
    const o = spread([2, 5, 10, 20, 40]);
    expect(o.log).toBe(true);
    expect(o.at[2]).toBeCloseTo(Math.log(5) / Math.log(20));
  });
});

describe('engines, from ablations.json', () => {
  const html = engines(file<Ablations>('ablations.json'));
  it('lists what each engine moves, with its own problems apart from cross effects', () => {
    expect(html.match(/<section class="engine"/g)).toHaveLength(3);
    // Witness 5, Mesh 3, Fair Share 7 own problems moved; Fair Share off also moves p01. p09's interval spans 0: listed apart, not counted
    expect(html).toContain('15 of the 16 changes are in the switched engine');
    expect(html).toMatch(/Cross effects: Fair Share off moves <a [^>]+>1\. [^<]+<\/a>\. No clear change, the interval spans 0: Fair Share off on <a [^>]+>9\. /);
    expect(html.match(/class="cross"/g)).toHaveLength(2);
    expect(html).toMatch(/STRATUM 0 person‑h, without Witness 23,300 person‑h: <b>worse without it<\/b>; change \+23,300 person‑h \(95%: \+22,100 person‑h to \+24,500 person‑h\)/);
    expect(html).toMatch(/9\. Track the real outbreak, route supplies<\/a>: [^<]*STRATUM 20%, without Fair Share 16%: no clear change, the interval spans 0; change -4 pts \(95%: -13 pts to \+6 pts\)/);
    expect(html).toContain('Unchanged when it is off: 2, 3, 5, 6, 7, 8, 10, 11, 12, 15.'); // Witness off
  });
});

describe('sweeps, from sweeps.json', () => {
  const s = file<Sweeps>('sweeps.json');
  it('draws one chart per swept metric, both rules, and says where STRATUM is not better', () => {
    const crews = s.sweeps.find((w) => w.id === 'lying-crews')!;
    const p13 = line(crews, 'p13');
    expect(p13.match(/<polyline/g)).toHaveLength(2);
    expect(p13).toContain('STRATUM not better at 3, 4, 5 crews of 5');
    expect(p13).toContain('aria-label="wrong-band rate, SIMULATED.');
    expect(p13.match(/<rect class="tie"/g)).toHaveLength(3); // both rules at 100% at 3, 4 and 5 crews: the hidden square is ringed
    expect(p13).toContain('x="11" y="133" text-anchor="end">0</text>'); // the 0 tick clear of the first marker at x=20, and of the first x label under it
    const all = sweep(crews, s.seeds.length);
    expect(all.match(/<svg class="sw-svg"/g)).toHaveLength(2);
    expect(all).toContain('trial breaches: Directorate 0 at every point; STRATUM 0, 0, 0, 1, 1, 1');
    const outbreak = line(s.sweeps.find((w) => w.id === 'outbreak')!, 'p09');
    expect(outbreak).toContain(', log scale');
    expect(outbreak).toContain("STRATUM's worst is 36% at 5 (best 11% at 40)");
  });
});

describe('dumbbell positions and the mini form', () => {
  it('carries each label place in data-x, never a style attribute (a strict CSP blocks those)', () => {
    const row = dumbbell(by('p03'), { d: 64904, s: 9336, unit: 'person-h' });
    expect(row).not.toContain('style=');
    expect(row).toContain('data-x="100"');
    expect(row).toContain('data-x="14.4"');
  });
  it('drops the title row for a card that has its own', () => {
    const mini = dumbbell(by('p03'), { d: 64904, s: 9336, unit: 'person-h' }, '', true);
    expect(mini).toMatch(/^<div class="db"/);
    expect(mini).not.toContain('db-h');
    expect(mini).toContain('<b>STRATUM: 9,340 person‑h, better</b>');
  });
});

describe('upTo and fewTrials: the rule of three', () => {
  it('gives the one-sided 95% upper bound on a failure rate after n of n successes', () => {
    expect(upTo(10)).toBe(26); // 10 of 10
    expect(upTo(20)).toBe(14); // 20 of 20
    expect(upTo(22)).toBe(13); // GECCO's 22 of 22 events
    for (const n of [30, 100, 300]) expect(Math.abs(upTo(n) - 300 / n)).toBeLessThanOrEqual(1); // about 3/n for larger n
  });
  it('says it plainly', () => {
    expect(fewTrials(10)).toBe('from only 10 trials, the failure rate could still be up to 26%');
    expect(fewTrials(22, 'miss rate', 'events')).toBe('from only 22 events, the miss rate could still be up to 13%');
  });
});

describe('bars and parts, from ablations.json', () => {
  it('prints every value beside a bar that is drawing only', () => {
    const html = bars([['All on', 0.4], ['Witness off', 0]]);
    expect(html.match(/<p class="bar">/g)).toHaveLength(2);
    expect(html).toContain('<span>All on</span>');
    expect(html).toContain('<rect class="bar-fill" width="40%" height="100%"/></svg><b>40%</b>');
    expect(html).toContain('width="0%" height="100%"/></svg><b>0%</b>');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('style=');
  });
  it('shows each engine against everything on, and the cross effect as against us', () => {
    const html = parts(file<Ablations>('ablations.json'));
    const rows = [...html.matchAll(/<span>([^<]+)<\/span><svg[^]*?<b>([^<]+)<\/b>/g)].map((m) => `${m[1]} ${m[2]}`);
    expect(rows).toEqual(['All on 40%', 'Witness off 0%', 'All on 48%', 'Mesh off 0%', 'All on 85%', 'Fair Share off 66%', 'All on 40%', 'Fair Share off 15%']);
    expect(html.match(/<li class="part"/g)).toHaveLength(4);
    expect(html.match(/Against us:/g)).toHaveLength(1); // only Fair Share off on problem 1 is a cross effect
    // Each heading names its metric, so the two Fair Share entries read apart.
    expect([...html.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1])).toEqual(['Witness off: warnings', 'Mesh off: messages', 'Fair Share off: need met', 'Fair Share off: warnings']);
  });

  it("says under a bar when the Directorate's rule, not a measurement, sets its 0", () => {
    const html = parts(file<Ablations>('ablations.json'));
    const said = [...html.matchAll(/<li class="part" data-engine="(\w+)" data-id="(\w+)">[^]*?<\/li>/g)].filter((m) => m[0].includes('sets this figure')).map((m) => `${m[1]} ${m[2]}`);
    expect(said).toEqual(['witness p01', 'mesh p07']);
    expect(html).toContain("With Mesh off, the Directorate's rule sets this figure (06:00 bulletin only), so the bar shows the mechanism, not a measured gain.");
  });
});

describe('rules: the worked example', () => {
  it('prints the real allocate() output for supply 90, floors 5/5/5, demands 10/50/60', () => {
    const r = allocate(90, ['A', 'B', 'C'].map((id, i) => ({ id, floor: 5, demand: [10, 50, 60][i]!, debt: 0 })));
    expect(r.shares).toEqual({ A: 10, B: 40, C: 40 });
    const html = rules();
    expect(html).toContain(`data-shares="${['A', 'B', 'C'].map((id) => r.shares[id]).join(' ')}"`);
    expect(html).toContain(`B and C rise together to ${r.lambda}`);
    expect(html).toMatch(/share\s+10\s+40\s+40/);
    expect(html).toContain('when f ≤ 400 − 1.0 Hz');
    expect(html).toContain('until load ≤ capacity ÷ (1 + 0.02)');
    expect(html).toContain('(2 + 1) ÷ (3 + 2) = 60%'); // SHED-006's p for 2 cuts in 3 events
    expect(html).toContain('With no events it reads 50%'); // SHED-007
  });
});
