// p07 Mesh delivery (design: docs/intent/adapters/family/family-design.md, "p07: delivery").
// Every simulated hop runs the real relay; only the air between sectors is simulated.
import type { Adapter, MeshMessage, TunnelEdge, World } from '../contracts.ts';
import { createQueue, type QueueItem } from '../queue/queue.ts';
import { createRelay } from '../relay/relay.ts';
import type { Rng } from '../rng.ts';
import type { Script } from '../scenario/types.ts';
import type { Policy } from './shared.ts';

// Every value below is listed in docs/params.md.
export const P_HOP = 0.9; // probability one sector-to-sector hop is heard
export const AIR = 3; // s, air time per hop
export const DELIVER_WINDOW = 3600; // s
export const BULLETIN = 6 * 3600, DAY = 86400; // daily 06:00 bulletin

type Relay = ReturnType<typeof createRelay>;
interface Routed { m: MeshMessage; origin: number; dest: number }
interface Item extends QueueItem { m: number } // the index of its message in the cascade

export function createP07(policy: Policy, script: Script): Adapter {
  const down = (x: number) => script.events.some((e) => e.type === 'network-down' && x >= e.atH * 3600 && x < (e.atH + e.durH) * 3600);
  let relays: Relay[] | undefined;
  // household id -> sector, built once: p06 writes only households[].shift, never id or sector, so the map stays valid
  let homes: Map<string, number> | undefined;
  let held: MeshMessage[] = [];
  let taken = 0, onTime = 0;

  const deliver = (w: World, m: MeshMessage, at: number) => {
    if (at - m.at <= DELIVER_WINDOW) onTime++;
    w.mesh.delivered.push(at === m.at ? m : { ...m, at });
  };
  const flush = (w: World, at: number) => {
    for (const m of held) deliver(w, m, at);
    held = [];
  };

  // The cascade of every message taken in one step, through each node's send queue (one packet on a node's air at a
  // time); returns, per message, when its destination first hears it, or null.
  // @spec ADAPT-FAMILY-003, ADAPT-FAMILY-004, ADAPT-FAMILY-005
  // `near[n]`: the far end of each passable edge at node n, in edge order (the order of the rng draws).
  function cascade(ms: readonly Routed[], near: readonly number[][], rng: Rng): (number | null)[] {
    const got = ms.map(({ m, origin, dest }) => (origin === dest ? m.at : null));
    const queues = near.map(() => createQueue<Item>()), free = near.map(() => -Infinity); // free: when a node's air frees
    // Events: a message pushed into its origin's queue, or a wake (a node takes its next due item if its air is free).
    // A relayed item is pushed when its hearing is handled, one AIR early, so its cancel can still find it.
    let seq = 0;
    const ev: { node: number; T: number; ms: number; seq: number; push?: Item }[] = [];
    ms.forEach(({ m, origin, dest }, i) => {
      if (origin === dest) return;
      relays![origin].own(m.bytes);
      ev.push({ node: origin, T: m.at, ms: m.at * 1000, seq: seq++, push: { id: '', type: m.heard!.type, atMs: m.at * 1000, bytes: m.bytes, m: i } });
    });
    while (ev.length) {
      let i = 0;
      for (let j = 1; j < ev.length; j++) if (ev[j].T < ev[i].T || (ev[j].T === ev[i].T && ev[j].seq < ev[i].seq)) i = j;
      const e = ev.splice(i, 1)[0];
      if (e.push) { // every push at one moment lands before any wake at it, so the queue ranks them together
        queues[e.node].push(e.push);
        ev.push({ node: e.node, T: e.T, ms: e.ms, seq: seq++ });
        continue;
      }
      if (free[e.node] > e.T) continue; // on air: the wake when it frees takes the next item
      const relay = relays![e.node];
      const tx = queues[e.node].next(e.ms, (x) => x.id === '' || relay.wanted(x.id, e.ms));
      if (!tx) continue;
      const T = e.T + AIR;
      free[e.node] = T;
      ev.push({ node: e.node, T, ms: T * 1000, seq: seq++ });
      for (const nb of near[e.node]!) {
        if (rng() >= P_HOP) continue;
        if (nb === ms[tx.m]!.dest && got[tx.m] === null) got[tx.m] = T;
        const act = relays![nb].hear(tx.bytes, { reject: 'unknown-tag' }, { state: 'NO_HUM' }, T * 1000);
        if (act && 'send' in act) {
          queues[nb].push({ id: act.id, type: tx.type, atMs: act.atMs, bytes: act.send, m: tx.m });
          ev.push({ node: nb, T: act.atMs / 1000, ms: act.atMs, seq: seq++ });
        } else if (act) queues[nb].drop(act.cancel);
      }
    }
    return got;
  }

  return {
    id: 'p07',
    reads: ['mesh', 'tunnels', 'households'],
    writes: ['mesh'],
    // @spec ADAPT-FAMILY-001, ADAPT-FAMILY-002
    step(world, dt, rng) {
      relays ??= Array.from({ length: world.tunnels.nodes }, () => createRelay(rng));
      if (!homes) {
        homes = new Map();
        for (const x of world.households) if (!homes.has(x.id)) homes.set(x.id, x.sector); // the first match, as find gave
      }
      const t = world.t, inbox = world.mesh.inbox.splice(0);
      // Plain arrays, built only when a step has messages to route, read without the kernel's guard.
      const adjacency = (edges: readonly TunnelEdge[]) => {
        const n: number[][] = Array.from({ length: world.tunnels.nodes }, () => []);
        for (const { a, b, passable } of edges) if (passable) n[a]!.push(b), a !== b && n[b]!.push(a);
        return n;
      };
      const routed: Routed[] = policy !== 'stratum' ? [] : inbox.flatMap((m) => {
        const h = m.heard, dest = h && homes!.get(h.keySet);
        return h?.label === 'SIMULATED' && dest !== undefined && down(m.at) ? [{ m, origin: (h.payload.level - 1) * 4 + h.payload.sector, dest }] : [];
      });
      const arrived = new Map(routed.length ? cascade(routed, adjacency(world.tunnels.edges), rng).map((at, i) => [routed[i]!.m, at]) : []);
      for (const m of inbox) {
        const h = m.heard;
        const home = h && homes.get(h.keySet);
        if (!h || home === undefined) continue;
        if (h.label !== 'SIMULATED') { // LIVE or REPLAY: heard in the room, outside the metric
          world.mesh.delivered.push(m);
          continue;
        }
        taken++;
        if (!down(m.at)) deliver(world, m, m.at);
        else {
          const at = arrived.get(m) ?? null;
          if (at === null) held.push(m);
          else deliver(world, m, at);
        }
      }
      const bulletin = BULLETIN + DAY * Math.ceil((t - BULLETIN) / DAY);
      if (bulletin < t + dt) flush(world, bulletin);
      if (!down(t)) flush(world, t);
    },
    // @spec ADAPT-FAMILY-006
    metric: () => ({ name: 'messages delivered within 60 min', value: taken > 0 ? onTime / taken : 0, unit: 'share', label: 'SIMULATED' }),
  };
}
