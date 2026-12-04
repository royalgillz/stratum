// The phone's message set: what each codebook byte means. The codec only carries the byte
// (packet design: codebook values belong to the phone, not the codec). Outside src/core.
import { TYPES, type Payload } from '../core/packet/codec.ts';
import type { IconName } from '../shared/icons.ts';

/** Who can read a packet: this phone's family, anyone (public), or the shelter's staff and everyone at the site (`site`,
 *  the site code's key set, SITE-003). */
export type KeyChoice = 'family' | 'public' | 'site';

export interface Entry {
  code: number; // payload code byte, unique across the table so a reader needs no type to look it up
  type: 'OK' | 'NEED' | 'REPORT' | 'HOLD_WATER' | 'ROUTE';
  label: string;
  icon: IconName; // from the shared set (src/shared/icons.ts), drawn beside the label
  keys: readonly KeyChoice[]; // allowed key sets; the first is the default
  power?: boolean; // set: the code fixes the power flag; unset: the "Power on here" box decides
  count?: boolean; // the value field carries how many people are affected
  reply?: boolean; // a tapped reply to a family message: the value field carries that message's reference (refOf)
}

const FAMILY = ['family'] as const, NEED = ['family', 'public', 'site'] as const, REPORT = ['public', 'family'] as const, ALERT = ['public'] as const;

export const CODEBOOK: readonly Readonly<Entry>[] = Object.freeze(([
  { code: 0x00, type: 'OK', label: 'I am OK', icon: 'ok', keys: FAMILY },
  // Replies, sent only when tapped on a family message, never on their own: air time is the scarcest resource.
  { code: 0x01, type: 'OK', label: 'Heard you', icon: 'ok', keys: FAMILY, reply: true },
  { code: 0x02, type: 'OK', label: 'On my way', icon: 'help-moving', keys: FAMILY, reply: true },
  { code: 0x20, type: 'NEED', label: 'Medicine', icon: 'medicine', keys: NEED, count: true },
  { code: 0x21, type: 'NEED', label: 'Clean water', icon: 'water', keys: NEED, count: true },
  { code: 0x22, type: 'NEED', label: 'Food', icon: 'food', keys: NEED, count: true },
  { code: 0x23, type: 'NEED', label: 'Medic visit', icon: 'medic', keys: NEED, count: true },
  { code: 0x24, type: 'NEED', label: 'Help moving someone', icon: 'help-moving', keys: NEED, count: true },
  { code: 0x10, type: 'REPORT', label: 'Power cut here', icon: 'power-cut', keys: REPORT, power: false },
  { code: 0x11, type: 'REPORT', label: 'Power back', icon: 'power-on', keys: REPORT, power: true },
  { code: 0x12, type: 'REPORT', label: 'Water looks wrong', icon: 'hold-water', keys: REPORT },
  { code: 0x13, type: 'REPORT', label: 'Flooding or route blocked', icon: 'route-blocked', keys: REPORT },
  { code: 0x14, type: 'REPORT', label: 'Fan stopped or air hot', icon: 'fan', keys: REPORT },
  { code: 0x15, type: 'REPORT', label: 'People coughing or sick', icon: 'sick', keys: REPORT, count: true },
  // Public alerts: the codec allows these types under the public key set only (packet design, type table).
  { code: 0x30, type: 'HOLD_WATER', label: 'Water looks or smells wrong: hold, do not drink', icon: 'hold-water', keys: ALERT },
  { code: 0x31, type: 'ROUTE', label: 'Tunnel flooded or blocked here', icon: 'route-blocked', keys: ALERT },
] satisfies Entry[]).map((e) => Object.freeze(e)));

export const HEARD_YOU = 0x01, ON_MY_WAY = 0x02, MEDICINE = 0x20;

export interface Choice { member: number; level: number; sector: number; power: boolean; count: string; to: KeyChoice }

/** What goes on air for an entry: the key set and the packet fields. A key set the entry does not allow falls back to its default. */
export function message(e: Entry, c: Choice): { keys: KeyChoice; type: number; payload: Payload } {
  return {
    keys: e.keys.includes(c.to) ? c.to : e.keys[0],
    type: TYPES[e.type],
    payload: {
      member: c.member, code: e.code, level: c.level, sector: c.sector,
      flags: (e.power ?? c.power) ? 1 : 0, value: e.count ? Number(c.count) || 0 : 0, // 0 = count not given
    },
  };
}

/** The 16-bit reference a reply carries: the message's member byte, then the last byte of its nonce (packet byte 5). */
export const refOf = (member: number, packet: Uint8Array) => (member << 8) | packet[5];

/** A tapped reply (`code`: HEARD_YOU or ON_MY_WAY) to the family message `ref`, from `member` at the replier's place
 *  (level 0 when none is chosen: a reply never sends a guessed place). */
export const replyMessage = (code: number, ref: number, member: number, level = 0, sector = 0) =>
  ({ keys: 'family' as KeyChoice, type: TYPES.OK, payload: { member, code, level, sector, flags: 0, value: ref } });

/** "Heard by N": the distinct members who replied, and how many of them are on their way. */
export function replyTally(replies: readonly { member: number; code: number }[]) {
  return {
    heard: new Set(replies.map((r) => r.member)).size,
    onWay: new Set(replies.filter((r) => r.code === ON_MY_WAY).map((r) => r.member)).size,
  };
}
