// Pocket mode and the battery log (phone-off, 5A). Pocket mode: the page goes black but for one dim status line that
// Listen writes and moves, and Exit; the alert banner, the status line and the flash stay above it. The battery log:
// while listening, the battery level and charging each minute and on each change, with Pocket mode, the page's
// visibility, listening, the audio blocks and readings counted, and the wake lock, so a device run can say what
// listening costs. Nothing here touches the page at import (vault.test.ts imports it for its store), as mains.ts.
// Outside src/core.
import { $, app, store } from './app.ts';
import { readings } from './gaps.ts';
import { HOLD_MS } from './send.ts';

/** The phone's battery, where the browser says (Chrome on Android); no battery API on any iPhone target. */
export type Battery = EventTarget & { charging: boolean; level: number };
export const battery = (): Promise<Battery | null> =>
  (navigator as Navigator & { getBattery?: () => Promise<Battery> }).getBattery?.().catch(() => null) ?? Promise.resolve(null);

// Every value below is listed in docs/params.md (assumption: true).
/** The fan watch's readings a second in Pocket mode (AIR-FAN-010 holds at 10 and at 4), and outside it. */
export const POCKET_FAN_HZ = 4, FAN_HZ = 10;
/** The battery log: a row a minute while listening, about 7 days of them, written every 10 rows. */
export const BATTERY_ROW_MS = 60_000, BATTERY_MAX_ROWS = 10_080, BATTERY_WRITE_ROWS = 10;
/** Pocket mode's line moves to another spot this often, so no pixel stays lit. */
export const POCKET_MOVE_MS = 60_000;
const DAY_MS = 86_400_000, BATTERY = 'stratum.battery';

app.registerStore({ key: 'stratum.battery', holds: 'listen.holdsBattery', maxAgeMs: 7 * DAY_MS, on: { hollow: true, shelter: false } });

/** One row of the battery log, its Unix ms time first so the sweep ages it: the level in % and charging (null where
 *  the browser does not say), Pocket mode or not, the page's visibility, listening, the audio blocks and readings
 *  since the page opened, and the wake lock as each CSV's head gives it. */
export type BatteryRow = [at: number, pct: number | null, charging: boolean | null, mode: 'pocket' | 'normal', visibility: string, listening: 'yes' | 'paused' | 'no', blocks: number, readings: number, wakeLock: string];
export const BATTERY_HEAD = 'time,battery_pct,charging,mode,visibility,listening,audio_blocks,readings,wake_lock';

/** The battery log: in memory, and on the phone where the profile keeps it (the Hollow; never in shelter or
 *  high-risk mode, StoreSpec.on). Written every 10 rows and when asked (`write`), never per row; each write is read
 *  back, because a full storage drops it silently (`kept`). */
export function batteryLog(maxRows = BATTERY_MAX_ROWS) {
  let rows: BatteryRow[] | undefined, fromDisk = false, added = 0, written = 0, kept = true;
  const own = () => app.keptByDefault(BATTERY);
  const load = () => {
    if (fromDisk && !own()) { rows = []; fromDisk = false; } // high-risk mode or shelter: the vault deleted the stored log, this drops the rest
    if (rows) return rows;
    rows = [];
    try {
      const v: unknown = own() ? JSON.parse(store.get(BATTERY) ?? '[]') : [];
      if (Array.isArray(v)) rows = v.filter((r): r is BatteryRow => Array.isArray(r) && typeof r[0] === 'number');
      fromDisk = rows.length > 0;
    } catch { /* a broken log starts again */ }
    return rows;
  };
  const log = {
    add(r: BatteryRow) {
      const all = load();
      all.push(r);
      if (all.length > maxRows) all.splice(0, all.length - maxRows);
      if (++added - written >= BATTERY_WRITE_ROWS) log.write();
    },
    /** Writes the rows added since the last write, where the profile keeps the log, and reads them back. */
    write() {
      if (added === written) return;
      written = added;
      if (!own()) return;
      const s = JSON.stringify(load());
      store.set(BATTERY, s);
      kept = store.get(BATTERY) === s;
      fromDisk ||= kept;
    },
    /** Whether the last write was kept on the phone. */
    get kept() { return kept; },
    csv() {
      const cell = (x: unknown) => (x === null ? '' : x === true ? 'yes' : x === false ? 'no' : String(x));
      return [BATTERY_HEAD, ...load().map(([at, ...r]) => [new Date(at).toISOString(), ...r.map(cell)].join(','))].join('\n');
    },
  };
  return log;
}
/** This tab's battery log. */
export const batteryRows = batteryLog();

/** Starts the battery log for this page: a row on each Start, Stop, pause and resume, every minute while listening,
 *  on each change of level or charging and of the page's visibility while listening, and when Listen asks (`row`:
 *  Pocket mode on or off, each wake lock answer). Written on a Stop, on each change of visibility and as the page
 *  closes. `now` gives Listen's part of a row; `changed` runs after each row. `has` says whether the browser gives
 *  the battery level. */
export function watchBattery(now: () => { pocket: boolean; wakeLock: string }, changed: () => void) {
  let b: Battery | null = null;
  const row = () => {
    const s = now(), c = readings.counts(), on = !app.listening ? 'no' : app.paused ? 'paused' : 'yes';
    batteryRows.add([Date.now(), b ? Math.round(b.level * 100) : null, b ? b.charging : null, s.pocket ? 'pocket' : 'normal', document.visibilityState, on, c.blocks, c.readings, s.wakeLock]);
    changed();
  };
  const write = () => { batteryRows.write(); changed(); };
  const listening = () => { if (app.listening) row(); };
  app.on('listening', (on) => { row(); if (!on) write(); }); // a wipe stops listening first, so nothing is left to write after it
  app.on('paused', row);
  app.on('resumed', row);
  setInterval(listening, BATTERY_ROW_MS);
  document.addEventListener('visibilitychange', () => { listening(); write(); });
  addEventListener('pagehide', write);
  const has = battery().then((x) => {
    b = x;
    x?.addEventListener('levelchange', listening);
    x?.addEventListener('chargingchange', listening);
    return Boolean(x);
  });
  return { row: listening, has };
}

/** Pocket mode's black page (index.html #pocket): `line` gives the status line and the warning under it, read on
 *  enter, at each move and at each `draw`; `exited` runs after Exit. Exit takes a touch or pen press held HOLD_MS (a
 *  ring fills; none under reduced motion), so a phone in a pocket does not leave it, and acts at once on any other
 *  press (a key, a mouse, TalkBack, a switch). Asks for full screen, ignoring a refusal; leaving full screen keeps
 *  Pocket mode on. */
export function createPocket(line: () => { text: string; warn: string }, exited: () => void) {
  const root = $('#pocket'), box = $('#pocketBox'), exit = $<HTMLButtonElement>('#pocketExit');
  let on = false, touch = false, timer = 0, mover = 0;
  /** The line's lowest point under the alert banner and the status line (0 while both are hidden). */
  const under = () => Math.max(0, ...[$('#alertBanner'), $('#statusLine')].map((e) => e?.getBoundingClientRect().bottom ?? 0));
  /** The highest the line may sit: below the banner where it fits, else as low as the screen allows. */
  const floor = () => Math.min(under(), Math.max(0, root.clientHeight - box.offsetHeight));
  /** A random spot inside the screen, below the banner where it fits. */
  const move = () => {
    const top = floor();
    box.style.left = `${Math.round(Math.random() * Math.max(0, root.clientWidth - box.offsetWidth))}px`;
    box.style.top = `${Math.round(top + Math.random() * Math.max(0, root.clientHeight - top - box.offsetHeight))}px`;
  };
  const draw = () => {
    if (!on) return;
    const { text, warn } = line(), w = $('#pocketWarn');
    if ($('#pocketLine').textContent !== text) $('#pocketLine').textContent = text;
    if (w.textContent !== warn) w.textContent = warn;
    w.hidden = !warn;
    // An alert came or the line grew: move it back inside the screen, so the banner never hides Exit.
    const r = box.getBoundingClientRect();
    if (r.top < floor() - 0.5 || r.bottom > root.clientHeight + 0.5 || r.right > root.clientWidth + 0.5) move();
  };
  const release = () => { clearTimeout(timer); exit.classList.remove('holding'); };
  const leave = () => {
    if (!on) return;
    on = false;
    release();
    clearInterval(mover);
    root.hidden = true;
    document.documentElement.classList.remove('pocket');
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    exited();
  };
  exit.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press is the exit, not a menu
  exit.addEventListener('pointerdown', (e) => {
    touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (!touch) return;
    exit.classList.add('holding');
    timer = window.setTimeout(leave, HOLD_MS);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) exit.addEventListener(ev, release);
  exit.addEventListener('click', () => {
    if (touch) touch = false; // a touch press: only the hold exits
    else leave();
  });
  return {
    get on() { return on; },
    enter() {
      if (on) return;
      on = true;
      touch = false;
      $<HTMLDialogElement>('#settings')?.close();
      document.documentElement.classList.add('pocket');
      root.hidden = false;
      try { void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch(() => {}); } catch { /* not here: the page is black all the same */ }
      draw();
      move();
      mover = window.setInterval(() => { draw(); move(); }, POCKET_MOVE_MS);
      exit.focus();
    },
    draw,
  };
}
