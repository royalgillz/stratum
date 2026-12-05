// What the district worker posts to the page: one policy's run, reduced to what the screen draws.
// Pure: no browser APIs, so it is unit-tested in Node. Outside src/core (reads core, writes nothing).
import type { AdapterId, MeshMessage, Metric, Tier, World } from '../core/contracts.ts';
import { FOOD_SUPPLY } from '../core/adapters/p02.ts';
import { served } from '../core/adapters/p03.ts';
import { familyBoard, type BoardEntry } from '../core/adapters/p08.ts';
import { BASE_KW, LIFE_KW, powerDemand, sectorId } from '../core/adapters/shared.ts';
import { createRun, type Run } from '../core/scenario/run.ts';
import type { Act, Script } from '../core/scenario/types.ts';
import { WB_LIMIT } from '../core/world/airheat/airheat.ts';
import { CAP_MARGIN, capacityAt, swing, tierOf } from '../core/world/grid/grid.ts';
import { RECOVER } from '../core/world/tunnels/tunnels.ts';
import { unsafe } from '../core/world/water/water.ts';
import { genesis, hex } from '../core/witness/ledger.ts';
import { noEvent, PROBLEMS, winner } from './problems.ts';

export interface Cell {
  served: number; // power served over demand, 0..1
  wetBulb: number; // deg C
  hot: boolean; // wet-bulb above the heat limit
  sump: number; // sump fill, 0..1
  flooded: boolean;
  unsafe: boolean; // the sector's tap water is unsafe (contamination)
  medicine: boolean; // medicine sent here today: cases are on the list the policy acts on
  food: number; // days of the standard ration in the sector's store
  people: number;
}

/** One kind in Witness's ledger: the latest measured and official value at one place (undefined: none kept). */
export interface LedgerRow { kind: string; where: string; measured?: number; official?: number }

/** The shown rule's ledger, reduced: one row per kind, both chain lengths and the measured head digest. */
export interface LedgerView { rows: LedgerRow[]; measured: number; official: number; digest: string }

export interface View {
  t: number; // world seconds
  f: number; // grid frequency, Hz, on the audio clock in a REAL TIME act
  tier: Tier;
  cells: Cell[]; // 24, index s = (level - 1) * 4 + sector
  metrics: Partial<Record<AdapterId, Metric>>;
  board: Record<number, BoardEntry>; // the demo household's family board, by member
  surface: string; // the exposure band the policy states for the surface ('unknown' before any reading)
  none: Partial<Record<AdapterId, string>>; // metrics whose event has not happened: why, in place of a placeholder 0
  ledger: LedgerView;
  atRisk: number; // people at risk, SIMULATED (atRisk below)
}

export type ScriptName = 'seven-day' | 'stress-week';

export interface Snapshot {
  seed: number;
  script: ScriptName;
  playing: boolean;
  done: boolean;
  act: Act;
  views: { directorate: View; stratum: View };
  markers: Marker[]; // the timeline marks known so far, in time order
  ff: number | null; // the world time a jump or a step is fast-forwarding to
  finding: string | null; // the mark a jump waits for while the pre-pass looks for it
  lapse: number; // time-lapse speed chosen on the page (real-time acts stay 1x)
}

export type ToWorker =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'restart'; seed: number; script?: ScriptName } // no script: keep the one running
  | { type: 'speed'; n: number } // test knob: real seconds count n times over, in every act
  | { type: 'lapse'; n: number } // the page's speed select: time-lapse acts only
  | { type: 'seek'; to: number | MarkerId; play: boolean } // a world time, or a mark the pre-pass finds
  | { type: 'step' } // pause, then forward to the next whole hour, never past the next act's start
  | { type: 'inject'; message: MeshMessage }
  | { type: 'ledger'; rule: 'directorate' | 'stratum' }; // a copy of that rule's whole ledger, posted as { copy }

/** One rule's whole ledger as the worker posts it for the page's chain checks: a structured clone, so nothing the page
 *  does to it reaches the run. `t` is the world time it was taken. */
export interface LedgerCopy { rule: 'directorate' | 'stratum'; seed: number; script: ScriptName; t: number; ledger: World['ledger'] }

/** Grid frequency on the audio clock: `t` is the world time it last saw, `sub` the real seconds since that step. */
export interface AudioClock { t: number; sub: number; f: number; tier: Tier }

/**
 * Audio clock (docs/plan.md "Two clocks"): in a REAL TIME act, integrate f at real pace from the supply gap at
 * the current instant, so the hum sags as the act plays instead of once per 60 s world step. Null in a time-lapse,
 * where the world's own f is the reading.
 */
export function audioClock(run: Run, prev: AudioClock | null, realDt: number): AudioClock | null {
  const w = run.kernel.world;
  if (run.act().mode !== 'realtime') return null;
  const c = prev ?? { t: w.t, sub: 0, f: w.grid.f, tier: w.grid.tier };
  if (!(realDt > 0)) return c;
  const sub = Math.max(0, c.sub + realDt - (w.t - c.t)); // scale 1: a world step uses up its 60 real seconds
  const demand = w.sectors.reduce((a, x) => a + powerDemand(x.people), 0);
  const load = Object.values(w.alloc.power).reduce((a, p) => a + p, 0);
  const f = swing(c.f, capacityAt(run.script.events, w.t + sub, CAP_MARGIN * demand), load, realDt).f; // as p01, but at the instant
  return { t: w.t, sub, f, tier: tierOf(f, c.tier) };
}

/**
 * Per kind, the place with the widest measured-minus-official gap (a place with only one of the two when no place has
 * both, the first such place), and Witness's digest: the first 16 bytes of the measured chain head, as `digest()` gives.
 */
export function ledgerView(ledger: World['ledger']): LedgerView {
  const kinds = new Map<string, Map<string, LedgerRow>>();
  for (const chain of ['measured', 'official'] as const) {
    for (const e of ledger[chain]) {
      const at = kinds.get(e.kind) ?? kinds.set(e.kind, new Map()).get(e.kind)!;
      const row = at.get(e.where) ?? at.set(e.where, { kind: e.kind, where: e.where }).get(e.where)!;
      row[chain] = e.value; // entries are in time order: the last one wins
    }
  }
  const gap = (r: LedgerRow) => (r.measured !== undefined && r.official !== undefined ? Math.abs(r.measured - r.official) : -1);
  const rows = [...kinds.values()].map((at) => [...at.values()].reduce((a, b) => (gap(b) > gap(a) ? b : a)));
  const head = ledger.measured[ledger.measured.length - 1]?.hash ?? hex(genesis('measured'));
  return { rows, measured: ledger.measured.length, official: ledger.official.length, digest: head.slice(0, 32) };
}

/** The 24 cells as the map draws them, index s = (level - 1) * 4 + sector. */
export function cells(run: Run): Cell[] {
  const w = run.kernel.world, edges = w.tunnels.edges;
  return w.sectors.map((x, s) => ({
    served: served(w.alloc.power[sectorId(s)] ?? 0, powerDemand(x.people)),
    wetBulb: x.wetBulb,
    hot: x.wetBulb > WB_LIMIT,
    sump: x.sumpLevel,
    // p05's flood flag has hysteresis it keeps private: full, or still draining with its tunnels shut
    flooded: x.sumpLevel >= 1 || (x.sumpLevel >= RECOVER && edges.every((e) => (e.a !== s && e.b !== s) || !e.passable)),
    unsafe: unsafe(x.water),
    medicine: (w.alloc.medicine[sectorId(s)] ?? 0) > 0,
    food: x.people > 0 ? x.foodKcal / (FOOD_SUPPLY * x.people) : 0,
    people: x.people,
  }));
}

/** A cell's lamp: lit at full power, dim when trimmed, dark when cut. */
export const lamp = (c: Cell) => (c.served >= 0.999 ? 'lit' : c.served > 0 ? 'dim' : 'dark');

/**
 * People at risk (SIMULATED): the people in sectors whose power is below the life floor (LIFE_KW of BASE_KW, 30% of
 * demand; a cut sector counts), or with a wet-bulb above the 27.5 °C heat limit (WB_LIMIT, the map's H). A sector
 * counts once, whichever applies. One test for both rules: STRATUM trims every sector where the Directorate cuts some,
 * so counting only cut sectors would hide STRATUM's sectors trimmed below the floor.
 */
export const atRisk = (cs: Cell[]) => cs.reduce((n, c) => n + (c.served < LIFE_KW / BASE_KW - 1e-9 || c.hot ? c.people : 0), 0);

/** What the map prints for a cell: its lamp and its marks. Two maps differ when any cell prints differently. */
const drawn = (c: Cell) => `${lamp(c)}${+c.hot}${+c.flooded}${+c.unsafe}${+c.medicine}`;
export const mapsDiffer = (a: Cell[], b: Cell[]) => a.some((c, i) => drawn(c) !== drawn(b[i]!));

export function view(run: Run, demoId: string, clock: AudioClock | null = null): View {
  const w = run.kernel.world, metrics = run.kernel.metrics(), cs = cells(run);
  return {
    t: w.t,
    f: clock?.f ?? w.grid.f,
    tier: clock?.tier ?? w.grid.tier,
    cells: cs,
    metrics,
    none: Object.fromEntries((Object.keys(metrics) as AdapterId[]).flatMap((id) => {
      const why = noEvent(id, run.script.events, w.t);
      return why ? [[id, why]] : [];
    })),
    board: familyBoard(w)[demoId] ?? {},
    surface: w.surface.band,
    ledger: ledgerView(w.ledger),
    atRisk: atRisk(cs),
  };
}

// The timeline: script events, plus the two marks only a run can find (where the maps first differ, and when the
// demo family's sector first goes dark under the Directorate).
export type MarkerId = 'first' | 'cut' | 'shortfall' | 'flood' | 'outbreak';
/** A mark on the timeline: `t` when it happens, `at` where a jump lands (world seconds). */
export interface Marker { id: MarkerId; t: number; at: number; label: string }

const STEP = 60; // the kernel's world step, s

/** Where a jump to world time t lands: the first step at or after t, never past the end. A jump that lands inside a
 *  REAL TIME act plays the rest of it at the pace a phone hears it: the speed select never applies there. */
export const landing = (s: Script, t: number) => Math.min(s.days * 86400, Math.ceil(t / STEP) * STEP);

const where = (sector: number) => `L${Math.floor(sector / 4) + 1} ${String.fromCharCode(65 + (sector % 4))}`;
const mark = (s: Script, id: MarkerId, t: number, label: string): Marker => ({ id, t, at: landing(s, t), label });

/** The marks a seed's concrete script gives without running it: each shortfall, each flood, the outbreak. */
export function eventMarkers(s: Script): Marker[] {
  const out: Marker[] = [];
  for (const e of s.events) {
    const t = e.atH * 3600;
    if (e.type === 'shortfall') out.push(mark(s, 'shortfall', t, 'Supply shortfall starts'));
    else if (e.type === 'flood') out.push(mark(s, 'flood', t, `Flood starts, ${where(e.sector)}`));
    else if (e.type === 'outbreak' && !out.some((m) => m.id === 'outbreak' && m.t === t)) out.push(mark(s, 'outbreak', t, 'Outbreak starts'));
  }
  return out;
}

/** Steps every run together until the first reaches world time t, or until `stop()` says the time slice is used up. */
export function stepTo(runs: Run[], t: number, stop: () => boolean = () => false) {
  while (runs[0]!.kernel.world.t < t && !stop()) for (const r of runs) r.kernel.step();
}

/**
 * The headless pre-pass: both rules from the same seed, stepped by the caller a slice at a time, until it has found
 * where the maps first differ and when the demo sector first goes dark under the Directorate (or the week ends).
 */
export function createPrepass(given: Script, seed: number) {
  const [d, x] = (['directorate', 'stratum'] as const).map((p) => createRun(given, seed, p, { check: false })) as [Run, Run];
  const s = d.script, w = d.kernel.world, end = s.days * 86400, demo = (s.demo.level - 1) * 4 + s.demo.sector;
  const found: Marker[] = [];
  const has = (id: MarkerId) => found.some((m) => m.id === id);
  return {
    found,
    done: () => (has('first') && has('cut')) || w.t >= end,
    step() {
      d.kernel.step();
      if (!has('first')) {
        x.kernel.step(); // once the maps differ, only the Directorate's run is needed
        if (mapsDiffer(cells(d), cells(x))) found.push(mark(s, 'first', w.t, 'The two maps first differ'));
      }
      if (!has('cut') && served(w.alloc.power[sectorId(demo)] ?? 0, powerDemand(w.sectors[demo]!.people)) === 0) {
        found.push(mark(s, 'cut', w.t, `Day-${Math.floor(w.t / 86400) + 1} cut: the demo family's sector, ${where(demo)}, goes dark under the Directorate`));
      }
    },
  };
}

const NAME = { directorate: 'Directorate', stratum: 'STRATUM' } as const;

/** The problems with a result so far: a metric whose event has not happened yet is not scored. */
export const scored = (v: View) => PROBLEMS.filter(({ id }) => v.metrics[id] && !v.none[id]);

const list = (xs: number[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** The problems a week can score: problem 9's outbreak is too small in a week (noise), as the results row says. */
export const counted = (v: View) => scored(v).filter((p) => p.id !== 'p09');

/** The one sentence above the results: who did better on the problems scored so far, each read by its direction. */
export function lead(views: Snapshot['views'], shown: keyof Snapshot['views']): string {
  const done = counted(views.directorate), head = `This run so far, ${NAME[shown]} rule shown:`;
  const p9 = scored(views.directorate).some((p) => p.id === 'p09') ? "; problem 9 not counted (a week's outbreak is noise)" : '';
  if (!done.length) return `${head} no problem scored yet${p9}.`;
  const by = (who: string) => done.flatMap((p) => (winner(p.better, views.directorate.metrics[p.id]!.value, views.stratum.metrics[p.id]!.value) === who ? [PROBLEMS.indexOf(p) + 1] : []));
  const d = by('Directorate'), ties = by('tie').length;
  return `${head} STRATUM better on ${by('STRATUM').length} of ${done.length} scored problems; Directorate better on `
    + `${d.length ? `${d.length} (problem${d.length === 1 ? '' : 's'} ${list(d)})` : 'none'}${ties ? `; ${ties} tied` : ''}${p9}.`;
}
