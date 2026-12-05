import { TYPES, type Decoded } from '../packet/codec.ts';

/** Different senders at which a public claim counts as confirmed (member bytes can be forged, so this is a floor, not proof). */
export const CONFIRM = 3;
/** Minutes without a new packet after which a row is STALE (docs/params.md). */
export const STALE_AFTER = 60;

export interface TallyRow {
  type: number; code: number; level: number; sector: number;
  packets: number; senders: number; people: number; family: number; newest: number; age: number;
  confirmed: boolean; oneSource: boolean; stale: boolean;
}

/** One claim's report packets at every place, place 0 (no place given) included, and how many of them named none. */
export interface SiteTotal { type: number; code: number; packets: number; unplaced: number }

const REPORTED = new Set<number>([TYPES.REPORT, TYPES.HOLD_WATER, TYPES.ROUTE]);
type Heard = Pick<Decoded, 'type' | 'payload' | 'minute' | 'duplicate' | 'public'>;
const counts = (d: Heard) => !d.duplicate && REPORTED.has(d.type);
const unplaced = (p: { level: number; sector: number }) => p.level === 0 && p.sector === 0; // place 0, PKT-012
type Latest = Map<number, { minute: number; value: number; family: boolean }>; // member byte -> its latest packet that day

/** Every report packet heard, one row per claim and place: how many packets, from how many senders on the busiest day, how old. */
// @spec TALLY-001, TALLY-002, TALLY-003, TALLY-004, TALLY-005, TALLY-006, TALLY-007, TALLY-008
export function tally(heard: readonly Heard[], nowMinute: number): TallyRow[] {
  const rows = new Map<string, { type: number; code: number; level: number; sector: number; packets: number; newest: number; days: Map<number, Latest> }>();
  for (const d of heard) {
    if (!counts(d) || unplaced(d.payload)) continue; // place 0 names no place: it counts in siteTotals only
    const { member, code, level, sector, value } = d.payload, key = `${d.type}:${code}:${level}:${sector}`;
    const r = rows.get(key) ?? { type: d.type, code, level, sector, packets: 0, newest: d.minute, days: new Map() };
    rows.set(key, r);
    r.packets++;
    r.newest = Math.max(r.newest, d.minute);
    const day = Math.floor(d.minute / 1440); // the public member byte changes daily, so a byte names a sender only within a day
    const latest = r.days.get(day) ?? new Map();
    r.days.set(day, latest);
    const prev = latest.get(member), family = !d.public || prev?.family === true;
    latest.set(member, !prev || d.minute >= prev.minute ? { minute: d.minute, value, family } : { ...prev, family });
  }
  return [...rows.values()]
    .map(({ days, ...row }) => {
      let best: [number, Latest] | undefined; // the busiest day, the newest on a tie
      for (const e of days) if (!best || e[1].size > best[1].size || (e[1].size === best[1].size && e[0] > best[0])) best = e;
      const counted = [...best![1].values()], senders = counted.length, age = Math.max(0, nowMinute - row.newest);
      const confirmed = senders >= CONFIRM;
      return {
        ...row, senders, people: counted.reduce((s, x) => s + x.value, 0), family: counted.filter((x) => x.family).length,
        age, confirmed, oneSource: confirmed && senders === CONFIRM, stale: age >= STALE_AFTER,
      };
    })
    .sort((a, b) => b.newest - a.newest || a.type - b.type || a.code - b.code || a.level - b.level || a.sector - b.sector);
}

/** Each claim's report packets at every place together, so a page that lists places still counts those that named none. */
// @spec TALLY-008
export function siteTotals(heard: readonly Heard[]): SiteTotal[] {
  const totals = new Map<string, SiteTotal>();
  for (const d of heard.filter(counts)) {
    const key = `${d.type}:${d.payload.code}`, t = totals.get(key) ?? { type: d.type, code: d.payload.code, packets: 0, unplaced: 0 };
    totals.set(key, t);
    t.packets++;
    if (unplaced(d.payload)) t.unplaced++;
  }
  return [...totals.values()].sort((a, b) => a.type - b.type || a.code - b.code);
}
