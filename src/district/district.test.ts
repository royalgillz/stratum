// The district page's pure steps: the gateway's packet-to-message rule and the worker's snapshot of a run.
import { describe, expect, it } from 'vitest';
import { createDecoder, digestPayload, encode, TYPES } from '../core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../core/packet/keys.ts';
import { createRun } from '../core/scenario/run.ts';
import { sevenDay } from '../core/scenario/seven-day.ts';
import { needText, toMessage } from './gateway.ts';
import { badges, noEvent, PROBLEMS, show, winner } from './problems.ts';
import { stressWeek } from '../core/scenario/stress-week.ts';
import { atRisk, audioClock, cells, counted, createPrepass, eventMarkers, landing, lead, ledgerView, mapsDiffer, scored, stepTo, view, type AudioClock, type View } from './snapshot.ts';
import { createWitness } from '../core/witness/witness.ts';
import { genesis, hex } from '../core/witness/ledger.ts';
import { levelRows, mapSvg, VIEWBOX } from './map.ts';
import type { Run } from '../core/scenario/run.ts';

const WORDS = 'abandon ability able about above absent';
const now = Date.UTC(2026, 10, 16, 12, 0);
const payload = { member: 42, code: 0, level: 5, sector: 1, flags: 1, value: 0 };
const ok = (k: KeySet, nonce = 7, type: number = TYPES.OK) => encode(k, { type, minute: Math.floor(now / 60000), nonce, hops: 3, payload });

describe('gateway needText', () => {
  it('names Breath Count requests and codebook needs, with the count when given', () => {
    expect(needText({ code: 0x10, value: 0 })).toBe('Medicine request: Breath Count RED (danger sign)');
    expect(needText({ code: 0x11, value: 52 })).toBe('Medicine request: Breath Count AMBER (fast breathing, 52 a minute)');
    expect(needText({ code: 0x20, value: 3 })).toBe('Needs help: Medicine (3 people)');
    expect(needText({ code: 0x21, value: 1 })).toBe('Needs help: Clean water (1 person)');
    expect(needText({ code: 0x99, value: 0 })).toBe('Needs help: code 153');
  });
});

describe('gateway toMessage', () => {
  it('turns a verified family OK into a LIVE message for the demo household, once', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const decode = createDecoder([family], await publicKeys());
    const bytes = await ok(family);
    const r = toMessage(await decode(bytes, now), bytes);
    expect(r.note).toBe('Verified OK from member 42');
    expect(r.message).toEqual({ at: 0, bytes, heard: { type: TYPES.OK, keySet: 'family', minute: Math.floor(now / 60000), payload, label: 'LIVE' } });
    const again = toMessage(await decode(bytes, now), bytes); // a relayed copy of the same packet
    expect(again.message).toBeUndefined();
    expect(again.note).toMatch(/^Repeat of OK from member 42, heard 2 times/);
  });

  it('injects nothing for another family, damaged bytes or a public packet', async () => {
    const family = (await deriveKeys(WORDS, 'family')) as KeySet;
    const stranger = (await deriveKeys('zoo zone youth young yellow year', 'family')) as KeySet;
    const pub = await publicKeys();
    const decode = createDecoder([family], pub);
    const theirs = await ok(stranger);
    expect(toMessage(await decode(theirs, now), theirs)).toEqual({ note: 'Rejected: not this family (or damaged)' });
    const bad = (await ok(family, 9)).map((b, i) => (i === 20 ? b ^ 1 : b));
    expect(toMessage(await decode(bad, now), bad)).toEqual({ note: 'Rejected: damaged or not a STRATUM packet' });
    const alert = await ok(pub, 11, TYPES.GRID_ALERT);
    const r = toMessage(await decode(alert, now), alert);
    expect(r.message).toBeUndefined();
    expect(r.note).toBe('Public GRID ALERT from member 42: not a family message, not added to the board');
    const head = await encode(pub, { type: TYPES.LEDGER_HEAD, minute: Math.floor(now / 60000), nonce: 12, hops: 3, payload: digestPayload('0a1b2c3d4e5f') });
    expect(toMessage(await decode(head, now), head)).toEqual({ note: 'Public ledger digest 0a1b2c3d4e5f: not a family message' }); // no member: the bytes are digest
  });
});

describe('snapshot view', () => {
  it('reports 24 sectors, all fifteen metrics, and a LIVE OK on the demo board after the next step', () => {
    const run = createRun(sevenDay, 1, 'stratum', { check: false });
    run.kernel.run(3 * 3600);
    const v = view(run, sevenDay.demo.id);
    expect(v.t).toBe(3 * 3600);
    expect(v.cells).toHaveLength(24);
    expect(v.cells.every((c) => c.served === 1 && !c.flooded && !c.unsafe)).toBe(true); // nothing has gone wrong by hour 3
    expect(Object.keys(v.metrics)).toEqual(Array.from({ length: 15 }, (_, i) => `p${String(i + 1).padStart(2, '0')}`));
    expect(Object.values(v.metrics).every((m) => m.label === 'SIMULATED')).toBe(true);
    expect(v.cells.every((c) => c.food === 3)).toBe(true); // every store full: 3 days of the standard ration
    expect(v.surface).toBe('unknown'); // no surface reading before the campaign
    expect(v.board).toEqual({}); // the demo family is never separated, so only a real phone reaches its board

    run.inject({ at: 0, bytes: new Uint8Array(25), heard: { type: TYPES.OK, keySet: 'family', minute: 29_000_000, payload, label: 'LIVE' } });
    run.kernel.step();
    expect(view(run, sevenDay.demo.id).board).toEqual({ 42: { at: 3 * 3600, minute: 29_000_000, level: 5, sector: 1, label: 'LIVE' } });
  });

  it('marks a cut, a flood and unsafe water from the world the adapters write', () => {
    const run = createRun(sevenDay, 1, 'directorate', { check: false });
    const w = run.kernel.world;
    w.alloc.power.s23 = 0;
    w.sectors[22].sumpLevel = 1;
    w.sectors[17].water.biocide = 0;
    w.alloc.medicine.s20 = 2;
    const c = view(run, 'family').cells;
    expect([c[23].served, c[22].flooded, c[17].unsafe, c[20].medicine]).toEqual([0, true, true, true]);
    expect([c[0].served, c[0].flooded, c[0].unsafe, c[0].medicine]).toEqual([1, false, false, false]);
  });
});

describe('audio clock', () => {
  it('shows the sag and trip acts leaving GREEN as they play, while the world step alone would still read GREEN', () => {
    const run = createRun(sevenDay, 1, 'directorate', { check: false });
    const w = run.kernel.world;
    expect(audioClock(run, null, 0.2)).toBeNull(); // time-lapse: the world's own f
    // The Level 5 act comes after the deep shortfall's first shed: shedding keeps load under capacity, so its hum stays steady.
    for (const act of run.script.acts.filter((a) => a.mode === 'realtime' && !a.title.startsWith('Level 5'))) {
      run.kernel.run(Math.ceil((act.atH * 3600) / 60) * 60 - w.t);
      const tiers: string[] = [];
      let c: AudioClock | null = null;
      for (let real = 0; real < 30; real += 0.2) { // the first 30 s, before the next world step can land
        run.tick(0.2);
        c = audioClock(run, c, 0.2);
        tiers.push(view(run, 'family', c).tier);
        expect(run.act()).toBe(act);
      }
      expect(tiers).toContain('RED');
      if (act.title.startsWith('The hum sags')) {
        expect(tiers.indexOf('AMBER')).toBeGreaterThan(0); // a sag, not a step: GREEN, then AMBER, then RED
        expect(w.grid.tier).toBe('GREEN');
      }
    }
  }, 20_000); // about 1.5 s alone; over the 5 s default when the machine is busy

  // Two runs to hour 75: npm run test:slow (--mode slow), not the default run.
  it.runIf(import.meta.env.MODE === 'slow')('shows the demo sector going dark inside the Level 5 act under the Directorate and lit under STRATUM', () => {
    for (const policy of ['directorate', 'stratum'] as const) {
      const run = createRun(sevenDay, 1, policy, { check: false });
      const act = run.script.acts.find((a) => a.title === 'Level 5 goes dark: deepest first')!;
      run.kernel.run(act.atH * 3600 - run.kernel.world.t);
      const served: number[] = [], tiers: string[] = [];
      while (run.act() === act) {
        run.tick(1);
        const v = view(run, 'family', audioClock(run, null, 1));
        served.push(v.cells[17]!.served);
        tiers.push(v.tier);
      }
      expect(new Set(tiers)).toEqual(new Set(['GREEN'])); // after the first shed the hum stays GREEN under both policies
      if (policy === 'directorate') expect([served[0], served.at(-1)]).toEqual([1, 0]);
      else expect(Math.min(...served)).toBeGreaterThan(0.3); // above the life floor
    }
  }, 30_000); // two runs to hour 75: over the 5 s default under a loaded suite
});

describe('problems: shown values and who did better', () => {
  it('prints shares as percentages, nothing proven in words, and reads each metric by its direction', () => {
    expect(show(0.25, 'share')).toBe('25%');
    expect(show(22941.7, 'person-h')).toBe('22,900 person\u2011h');
    expect(show(100000, 'APF')).toBe('none proven');
    expect(show(10000, 'APF')).toBe('APF 10,000');
    expect(show(1, 'households')).toBe('1 household');
    expect(show(2, 'households')).toBe('2 households');
    expect(show(1, 'days')).toBe('1 day');
    expect(winner('higher', 0, 0.25)).toBe('STRATUM');
    expect(winner('lower', 0, 500)).toBe('Directorate');
    expect(winner('lower', 3, 3)).toBe('tie');
    expect(PROBLEMS.map((p) => p.id)).toEqual(Array.from({ length: 15 }, (_, i) => `p${String(i + 1).padStart(2, '0')}`));
    expect(PROBLEMS.every((p) => badges(p.tier).length > 0)).toBe(true);
  });

  it('names the missing event instead of a placeholder zero', () => {
    expect(noEvent('p08', sevenDay.events, 0)).toBe('not started');
    expect(noEvent('p08', sevenDay.events, 60)).toBe('no separations yet');
    expect(noEvent('p01', sevenDay.events, 29 * 3600)).toBe('no power cuts yet');
    expect(noEvent('p01', sevenDay.events, 30 * 3600)).toBeNull();
    expect(noEvent('p12', sevenDay.events, 3600)).toBe('no farm cut-off yet');
    expect(noEvent('p08', sevenDay.events, 2 * 3600)).toBeNull();
    expect(noEvent('p08', stressWeek.events, 7 * 86400)).toBe('no separations in this script');
    expect(noEvent('p13', sevenDay.events, 119 * 3600)).toBe('no surface readings yet');
    expect(noEvent('p15', sevenDay.events, 0)).toBe('not started');
    expect(noEvent('p15', sevenDay.events, 60)).toBeNull();
    expect(noEvent('p03', stressWeek.events, 60)).toBeNull();
  });
});

describe('snapshot ledgerView', () => {
  it('keeps one row per kind at the widest gap, counts both chains, and gives the digest Witness gives', () => {
    const ledger = { measured: [], official: [] };
    expect(ledgerView(ledger)).toEqual({ rows: [], measured: 0, official: 0, digest: hex(genesis('measured')).slice(0, 32) });
    let t = 0;
    const w = createWitness({ now: () => t++, ledger });
    w.observe('water.toc', 'L1', 0.5, 'sensor:L1');
    w.observe('water.toc', 'L5', 5.5, 'sensor:L5');
    w.observe('water.toc', 'L6', 0.6, 'sensor:L6');
    w.observe('water.toc', 'L1', 0.5, 'official');
    w.observe('water.toc', 'L5', 0.5, 'official');
    w.observe('cases', 'district', 10, 'official');
    w.observe('cases', 'district', 20, 'estimate:capture-recapture');
    w.observe('cases', 'district', 30, 'estimate:capture-recapture'); // the latest value wins
    w.observe('surface.co', 'surface', 21, 'crew:c1');
    w.observe('surface.band', 'surface', 3, 'official');
    expect(ledgerView(ledger)).toEqual({
      rows: [
        { kind: 'water.toc', where: 'L5', measured: 5.5, official: 0.5 },
        { kind: 'cases', where: 'district', measured: 30, official: 10 },
        { kind: 'surface.co', where: 'surface', measured: 21 },
        { kind: 'surface.band', where: 'surface', official: 3 },
      ],
      measured: 6, official: 4, digest: w.digest(),
    });
  });
});

/** Both rules from one seed, as the worker runs them. */
const pair = (script = sevenDay, seed = 1) => (['directorate', 'stratum'] as const).map((p) => createRun(script, seed, p, { check: false })) as [Run, Run];

describe('people at risk', () => {
  it('counts the people in sectors below the life floor (a cut included) or above the heat limit, each sector once', () => {
    const run = createRun(sevenDay, 1, 'directorate', { check: false }), w = run.kernel.world;
    expect(atRisk(cells(run))).toBe(0); // hour 0: every sector lit and cool
    w.alloc.power.s23 = 0; // L6 D cut
    w.sectors[5]!.wetBulb = 30; // L2 B above 27.5 °C
    w.alloc.power.s05 = 0; // and cut: still counted once
    w.sectors[9]!.people = 120;
    w.alloc.power.s09 = 0.5 * w.alloc.power.s09!; // trimmed above the 30% floor: not at risk
    w.alloc.power.s14 = 0.2 * w.alloc.power.s14!; // trimmed below the floor: at risk, as a cut is
    const people = w.sectors[23]!.people + w.sectors[5]!.people + w.sectors[14]!.people;
    expect(atRisk(cells(run))).toBe(people);
    expect(view(run, 'family').atRisk).toBe(people);
  });
});

describe('the cross-section (map.ts)', () => {
  it('draws each rule into its own map: 24 cells, text only on exceptions, the demo square, the rule in the label', () => {
    const [d, s] = pair();
    d.kernel.world.alloc.power.s22 = 0; // L6 C cut under the Directorate only
    d.kernel.world.sectors[3]!.water.biocide = 0; // L1 D unsafe water
    const v = { directorate: view(d, 'family'), stratum: view(s, 'family') };
    const D = mapSvg(v.directorate, 'directorate', true), S = mapSvg(v.stratum, 'stratum', true);
    expect(VIEWBOX).toBe('0 0 476 360');
    for (const m of [D, S]) {
      expect(m.svg.match(/<g class="cell /g)).toHaveLength(24);
      expect(m.svg.match(/class="demo-o"/g)).toHaveLength(1); // the double stroke, once
      expect(m.svg).toContain("Ana Reyes's family lives here"); // the sector note, in the cell title
      expect(m.svg).toContain('Level 5 (Cistern Row) sector B, demo family');
      expect(m.svg).toContain('Surface: no reading yet');
    }
    expect(D.label).toMatch(/^Directorate rule, District 7 cross-section, SIMULATED: 500 people at risk; 1 sectors without power \(L6 The Sump: C\)/);
    expect(S.label).toMatch(/^STRATUM rule, District 7 cross-section, SIMULATED: 0 people at risk; 0 sectors without power,/);
    // Text only on exceptions: the cut cell prints 0%, the unsafe one a tap and the W kept for forced colours; lit cells print nothing but the star.
    const texts = (svg: string) => [...svg.matchAll(/<text(?! class="(?:axis|surface)")[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]);
    expect(texts(D.svg).sort()).toEqual(['0%', 'W', '★']);
    expect(texts(S.svg)).toEqual(['★']);
    expect(D.svg.match(/class="tap"/g)).toHaveLength(1);
    expect(mapSvg(v.stratum, 'stratum', false).svg).not.toContain('Ana Reyes'); // the stress week: notes off
  });

  it('lists one level under both rules for the level panel', () => {
    const [d, s] = pair();
    d.kernel.world.alloc.power.s20 = 0;
    d.kernel.world.alloc.power.s21 = 0;
    const rows = levelRows({ directorate: view(d, 'family'), stratum: view(s, 'family') }, 6);
    expect(rows.map((r) => r[0])).toEqual(['Power served, mean of 4 sectors', 'Hottest wet-bulb', 'Sectors with unsafe water', 'Food store, lowest sector', 'People at risk']);
    expect(rows[0]).toEqual(['Power served, mean of 4 sectors', '50% (2 dark)', '100% (0 dark)']);
    expect(rows[4]).toEqual(['People at risk', '1,000', '0']);
  });
});

describe('the lead sentence and the scored count', () => {
  const fake = (values: Record<string, number>, none: Record<string, string> = {}) =>
    ({ metrics: Object.fromEntries(Object.entries(values).map(([id, value]) => [id, { value, unit: 'h', label: 'SIMULATED' }])), none }) as unknown as View;
  it('reads each scored problem by its direction and leaves the unscored out', () => {
    // p01 higher is better, p03 lower is better, p08 not scored yet, p11 higher (a tie)
    const d = fake({ p01: 0, p03: 100, p08: 0, p11: 0.5 }, { p08: 'no separations yet' }), s = fake({ p01: 0.5, p03: 200, p08: 0, p11: 0.5 }, { p08: 'no separations yet' });
    expect(scored(d).map((p) => p.id)).toEqual(['p01', 'p03', 'p11']);
    expect(lead({ directorate: d, stratum: s }, 'stratum')).toBe('This run so far, STRATUM rule shown: STRATUM better on 1 of 3 scored problems; Directorate better on 1 (problem 3); 1 tied.');
    const d2 = fake({ p03: 100, p05: 9 }), s2 = fake({ p03: 200, p05: 10 });
    expect(lead({ directorate: d2, stratum: s2 }, 'directorate')).toBe('This run so far, Directorate rule shown: STRATUM better on 0 of 2 scored problems; Directorate better on 2 (problems 3 and 5).');
    expect(lead({ directorate: fake({}), stratum: fake({}) }, 'directorate')).toBe('This run so far, Directorate rule shown: no problem scored yet.');
  });

  it("leaves problem 9 out of the count and says why: a week's outbreak is noise", () => {
    const d = fake({ p03: 100, p09: 5 }), s = fake({ p03: 50, p09: 9 });
    expect(counted(d).map((p) => p.id)).toEqual(['p03']);
    expect(lead({ directorate: d, stratum: s }, 'stratum')).toBe("This run so far, STRATUM rule shown: STRATUM better on 1 of 1 scored problems; Directorate better on none; problem 9 not counted (a week's outbreak is noise).");
    expect(lead({ directorate: fake({ p09: 5 }), stratum: fake({ p09: 9 }) }, 'stratum')).toBe("This run so far, STRATUM rule shown: no problem scored yet; problem 9 not counted (a week's outbreak is noise).");
  });
});

describe('timeline marks and jumps', () => {
  it('marks each shortfall, the flood and the outbreak once, and lands a jump on a step', () => {
    const s = createRun(sevenDay, 1, 'directorate', { check: false }).script; // the seed's concrete script
    const ms = eventMarkers(s);
    expect(ms.map((m) => m.id)).toEqual(['outbreak', 'shortfall', 'shortfall', 'shortfall', 'shortfall', 'flood']);
    expect(ms.find((m) => m.id === 'outbreak')!.t).toBe(6 * 3600);
    expect(ms.find((m) => m.id === 'flood')!.label).toBe('Flood starts, L6 C');
    expect(ms.every((m) => m.at % 60 === 0 && m.at >= m.t)).toBe(true);
    expect(landing(s, 60 * 3600)).toBe(60 * 3600); // the hum-sag act starts with its shortfall
    expect(landing(s, 24 * 3600 + 1)).toBe(24 * 3600 + 60); // the next step
    expect(landing(s, 9e9)).toBe(7 * 86400); // never past the end
  });

  it('jumps land where the pre-pass says: the first frame the maps differ, and the cut (stress week)', () => {
    const pre = createPrepass(stressWeek, 1);
    while (!pre.done()) pre.step();
    const first = pre.found.find((m) => m.id === 'first')!, cut = pre.found.find((m) => m.id === 'cut')!;
    expect([first.t, first.at]).toEqual([12 * 3600 + 60, 12 * 3600 + 60]);
    expect(cut.label).toBe("Day-1 cut: the demo family's sector, L5 B, goes dark under the Directorate");
    for (const m of [first, cut]) { // fresh runs, stepped the way the worker fast-forwards
      const runs = pair(stressWeek);
      stepTo(runs, m.at - 60);
      const [before, beforeS] = runs.map(cells) as [ReturnType<typeof cells>, ReturnType<typeof cells>];
      stepTo(runs, m.at);
      expect(runs[0].kernel.world.t).toBe(m.at);
      if (m.id === 'first') {
        expect(mapsDiffer(before, beforeS)).toBe(false); // one step earlier the two maps print the same
        expect(mapsDiffer(cells(runs[0]), cells(runs[1]))).toBe(true);
      } else {
        expect(before[17]!.served).toBeGreaterThan(0);
        expect(cells(runs[0])[17]!.served).toBe(0);
      }
    }
    // The time slice: stepTo stops when told to, and resumes from there.
    const runs = pair(stressWeek);
    let n = 0;
    stepTo(runs, 3600, () => ++n > 5);
    expect(runs[0].kernel.world.t).toBe(5 * 60);
    expect(runs[1].kernel.world.t).toBe(5 * 60);
  });

  // The pre-pass to day 4 and two runs there: npm run test:slow (--mode slow), not the default run.
  it.runIf(import.meta.env.MODE === 'slow')('the seven-day jump to the cut lands inside the REAL TIME Level 5 act, on the step the demo square goes dark', () => {
    const pre = createPrepass(sevenDay, 1);
    while (!pre.done()) pre.step();
    const cut = pre.found.find((m) => m.id === 'cut')!, first = pre.found.find((m) => m.id === 'first')!;
    expect(cut.label).toMatch(/^Day-4 cut/);
    expect([first.at, cut.at]).toEqual([86460, 272160]); // day 2, 00:01 and day 4, 03:36
    const runs = pair();
    stepTo(runs, cut.at - 60);
    expect(cells(runs[0])[17]!.served).toBeGreaterThan(0);
    stepTo(runs, cut.at);
    expect(runs[0].act()).toMatchObject({ title: 'Level 5 goes dark: deepest first', mode: 'realtime' });
    expect(cells(runs[0])[17]!.served).toBe(0);
    expect(cells(runs[1])[17]!.served).toBeGreaterThan(0.3); // STRATUM trims above the life floor instead
  }, 60_000);
});
