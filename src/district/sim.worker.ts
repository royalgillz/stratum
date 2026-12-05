// District 7 simulation worker: both policies side by side from one seed, ticked by real elapsed time,
// so the page's policy switch is instant and both always show the same world time (scenario design, "The switch").
// A jump fast-forwards both runs a time slice per tick, so the page keeps moving; a headless pre-pass finds the marks
// only a run can find (where the maps first differ, the demo sector's cut) in the slices the week leaves free.
import type { MeshMessage } from '../core/contracts.ts';
import { TYPES } from '../core/packet/codec.ts';
import { createRun, type Run } from '../core/scenario/run.ts';
import { sevenDay } from '../core/scenario/seven-day.ts';
import { stressWeek } from '../core/scenario/stress-week.ts';
import { audioClock, createPrepass, eventMarkers, stepTo, view, type AudioClock, type LedgerCopy, type MarkerId, type ScriptName, type Snapshot, type ToWorker } from './snapshot.ts';

const POST_MS = 200; // snapshots per second: 5
const MAX_TICK_S = 1; // a backgrounded tab resumes with at most 1 s of real time, so it never freezes catching up
const SLICE_MS = 120; // CPU time per tick for a fast-forward, or for the pre-pass while the week is paused
const PRE_MS = 30; // CPU time per tick for the pre-pass while the week plays

const SCRIPTS = { 'seven-day': sevenDay, 'stress-week': stressWeek };
let script: ScriptName = 'seven-day', seed = 1, playing = false, speed = 1, lapse = 1, last = performance.now();
let runs: [Run, Run], clocks: (AudioClock | null)[] = [null, null];
let pre: ReturnType<typeof createPrepass> | null = null;
let target: number | null = null, pending: MarkerId | null = null, resume = false; // a jump in progress, and the play state after it
const live: MeshMessage[] = []; // packets heard in the room: they outlive a restart or a script switch

// Check mode off: the write guard costs several times the step time, and the core tests run every adapter checked.
const restart = (s: number, name: ScriptName = script) => {
  if (s !== seed || name !== script) pre = null; // the same seed and script find the same marks: keep them
  const sc = SCRIPTS[(script = name)];
  runs = [createRun(sc, (seed = s), 'directorate', { check: false }), createRun(sc, s, 'stratum', { check: false })];
  clocks = [null, null];
  target = pending = null;
  for (const m of live) runs.forEach((r) => r.inject(m));
};
const now = () => runs[0].kernel.world.t;
const markers = () => [...eventMarkers(runs[0].script), ...(pre?.found ?? [])].sort((a, b) => a.at - b.at);

/** Fast-forward to world time t; a time before now replays the seed from the start. */
function goal(t: number) {
  if (t < now()) restart(seed);
  target = t;
  playing = false;
}

function post() {
  const [d, s] = runs;
  const views = { directorate: view(d, sevenDay.demo.id, clocks[0]), stratum: view(s, sevenDay.demo.id, clocks[1]) }; // both scripts share the demo household
  // A LIVE OK is delivered at once under both policies (family design), but a run takes it from its inbox only on its
  // next 60 s step, which never comes while paused or after the week: put it on the board now. Only LIVE packets reach the demo board.
  for (const { heard: h, at } of live) {
    if (h?.type !== TYPES.OK) continue;
    for (const v of Object.values(views)) v.board[h.payload.member] = { at, minute: h.minute, level: h.payload.level, sector: h.payload.sector, label: 'LIVE' };
  }
  const finding = pending && (pending === 'first' ? 'where the maps first differ' : 'the cut');
  postMessage({ seed, script, playing, done: d.done(), act: d.act(), views, markers: markers(), ff: target, finding, lapse } satisfies Snapshot);
}

onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data, busy = target !== null || pending !== null; // during a jump, play and pause set the state it lands in
  if (m.type === 'ledger') { // a copy for the page's chain checks; the run keeps its own
    const { measured, official } = runs[m.rule === 'directorate' ? 0 : 1].kernel.world.ledger;
    return postMessage({ copy: { rule: m.rule, seed, script, t: now(), ledger: { measured, official } } satisfies LedgerCopy });
  }
  if (m.type === 'play' || m.type === 'pause') {
    if (busy) resume = m.type === 'play';
    else playing = m.type === 'play';
  } else if (m.type === 'restart') restart(m.seed, m.script);
  else if (m.type === 'speed') speed = m.n;
  else if (m.type === 'lapse') lapse = m.n;
  else if (m.type === 'seek') {
    resume = m.play;
    if (typeof m.to === 'number') { pending = null; goal(m.to); } else { pending = m.to; target = null; playing = false; }
  } else if (m.type === 'step') {
    resume = false;
    const next = runs[0].script.acts.map((a) => Math.ceil((a.atH * 3600) / 60) * 60).find((t) => t > now());
    goal(Math.min(Math.floor(now() / 3600 + 1) * 3600, next ?? Infinity, runs[0].script.days * 86400));
  } else {
    runs.forEach((r) => r.inject(m.message)); // a live packet goes into both runs
    live.push(m.message);
  }
  post();
};

restart(1);
setInterval(() => {
  const t0 = performance.now(), dt = Math.min(MAX_TICK_S, (t0 - last) / 1000) * speed;
  const stop = (ms: number) => () => performance.now() - t0 > ms;
  last = t0;
  pre ??= createPrepass(SCRIPTS[script], seed); // built on a tick, so the first snapshot after a restart never waits for it
  const known = pre.found.length, moved = playing || target !== null || pending !== null; // post the tick that ends a run or a jump too
  if (pending) { // a jump waits for its mark: the pre-pass gets the whole slice
    const out = stop(SLICE_MS);
    while (!pre!.done() && !pre!.found.some((x) => x.id === pending) && !out()) pre!.step();
    const mk = pre!.found.find((x) => x.id === pending);
    if (mk || pre!.done()) { pending = null; if (mk) goal(mk.at); else playing = resume; }
  } else if (target !== null) {
    stepTo(runs, target, stop(SLICE_MS));
    if (now() >= target) { target = null; clocks = [null, null]; playing = resume; }
  } else {
    if (!pre!.done()) { const out = stop(playing ? PRE_MS : SLICE_MS); while (!pre!.done() && !out()) pre!.step(); }
    if (playing) {
      // The page's speed applies to time-lapse acts only: a REAL TIME act keeps the pace a phone hears.
      for (const r of runs) r.tick(r.act().mode === 'timelapse' ? dt * lapse : dt);
      clocks = runs.map((r, i) => audioClock(r, clocks[i] ?? null, dt));
      if (runs[0].done()) playing = false;
    }
  }
  if (moved || pre!.found.length !== known) post(); // paused: messages post their own snapshot
}, POST_MS);
post();
