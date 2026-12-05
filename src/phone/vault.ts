// What STRATUM keeps on this phone, and how it is protected. The retention registry (every store: what it holds, its
// maximum age, whether each profile keeps it by default), the sweep that deletes anything past its age, the family's
// base keys at rest instead of the words, the wipe that walks the registry, and the optional PIN, a lock on the
// screen only: it never blocks alerts, the banner or sending, and it does not encrypt storage. Outside src/core.
//
// A store with a maximum age keeps its time in each entry: a log is a JSON array (or an IndexedDB store) whose entries
// carry their Unix ms time in `at`, or in `to` for a span, or are rows (arrays) with their time first; the sweep drops
// the entries older than the age. A value with no time (a setting) is kept until the user changes it, leaves the family
// or wipes the phone.
import { baseKeys, familyKeys, type KeySet } from '../core/packet/keys.ts';
import { isIphoneWeb } from '../shared/platform.ts';
import { app, inMemory, random, store, type StoreSpec } from './app.ts';
import type { ProfileName } from './profile.ts';

const DAY = 86_400_000, HOUR = 3_600_000;
const BOTH = { hollow: true, shelter: true }, OFF = { hollow: false, shelter: false };
// The site's key set lives in its own database: leaving the family drops the family's, never the site's.
const KEYS_DB = 'stratum-keys', KEYS_STORE = 'keys', SITE_DB = 'stratum-site';
export const KEEP_WORDS = 'stratum.keepwords', PIN_KEY = 'stratum.pin', TRIES_KEY = 'stratum.pintries';

/** Everything this module and the screens before wave 3 keep. Other modules register theirs with app.registerStore
 *  (the send path: Pass on, the self-hear switch, the heard-packet log, the device secret; app.ts SEND_STORES).
 *  `holds` is a catalogue key (family namespace), so About and the notice read it in the UI language. */
export const STORES: StoreSpec[] = [
  { key: `idb:${KEYS_DB}/${KEYS_STORE}`, holds: 'family.holdsKeys', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.words', holds: 'family.holdsWords', maxAgeMs: Infinity, on: OFF },
  { key: KEEP_WORDS, holds: 'family.holdsKeepWords', maxAgeMs: Infinity, on: OFF },
  { key: 'stratum.member', holds: 'family.holdsMember', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.nick.*', holds: 'family.holdsNicks', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.level', holds: 'family.holdsLevel', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.sector', holds: 'family.holdsSector', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.firstrun', holds: 'family.holdsFirstRun', maxAgeMs: Infinity, on: BOTH },
  // Off in shelter mode: gaps.ts then keeps only the latest gap, in memory.
  { key: 'stratum.gaps', holds: 'family.holdsGaps', maxAgeMs: 7 * DAY, on: { hollow: true, shelter: false } },
  { key: 'stratum.vibrate', holds: 'family.holdsVibrate', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.notify', holds: 'family.holdsNotify', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.night', holds: 'family.holdsNight', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.font', holds: 'family.holdsFont', maxAgeMs: Infinity, on: BOTH },
  { key: PIN_KEY, holds: 'family.holdsPin', maxAgeMs: Infinity, on: OFF },
  { key: TRIES_KEY, holds: 'family.holdsTries', maxAgeMs: Infinity, on: OFF },
  // The site code (D-25 (a)): its key set, never the words, and the site's place count, place names and harm contact.
  { key: `idb:${SITE_DB}/${KEYS_STORE}`, holds: 'setup.holdsSiteKeys', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.site', holds: 'setup.holdsSite', maxAgeMs: Infinity, on: BOTH },
  // Setup (4A.3) and places (4A.2): local only, never sent.
  { key: 'stratum.places', holds: 'setup.holdsPlaces', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.meet', holds: 'setup.holdsMeet', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.setup', holds: 'setup.holdsSetup', maxAgeMs: Infinity, on: BOTH },
  { key: 'stratum.setuptime', holds: 'setup.holdsSetupTime', maxAgeMs: Infinity, on: OFF },
  { key: 'stratum.neutral', holds: 'setup.holdsNeutral', maxAgeMs: Infinity, on: BOTH },
];
for (const s of STORES) app.registerStore(s);

/** Deleted when the user leaves the family: the keys, the words, this phone's member number and the nicknames. */
export const UNTIL_LEAVE = new Set([`idb:${KEYS_DB}/${KEYS_STORE}`, 'stratum.words', KEEP_WORDS, 'stratum.member', 'stratum.nick.*']);

/** Whether a stored key (`stratum.nick.7`, `idb:db/store`) is covered by a registered key or prefix. */
export const covers = (spec: string, key: string) => spec.endsWith('*') ? key.startsWith(spec.slice(0, -1)) : spec === key;
export const registered = (key: string) => [...app.stores.keys()].some((s) => covers(s, key));

/** An entry's own time: a row's first item, `at`, or `to` for a span; undefined when it has none. */
const when = (e: unknown) => {
  if (Array.isArray(e)) return typeof e[0] === 'number' ? e[0] : undefined; // a row (the heard-packet log); `.at` is Array's method
  const o = e as { at?: unknown; to?: unknown } | null;
  return typeof o?.at === 'number' ? o.at : typeof o?.to === 'number' ? o.to : undefined;
};
/** The entries no older than `maxAgeMs` at `now`; an entry with no time is kept. */
export const young = <T>(entries: T[], maxAgeMs: number, now: number) => entries.filter((e) => !((when(e) ?? Infinity) < now - maxAgeMs));

// ---- localStorage and IndexedDB, both optional: the page works without storage (private window, Node tests), and
// an in-memory page (`?memory`) uses neither.
const lsKeys = () => store.keys();
const idb = () => (inMemory || typeof indexedDB === 'undefined' ? null : indexedDB);
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function openKeys(name: string) {
  const r = idb()!.open(name, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(KEYS_STORE);
  const db = await req(r);
  db.onversionchange = () => db.close(); // a wipe elsewhere is never blocked by this phone's own connection
  return db;
}
/** One request on the keys store of database `name` (the family's, or the site's). */
async function withKeys<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>, name = KEYS_DB) {
  const db = await openKeys(name);
  try { return await req(f(db.transaction(KEYS_STORE, mode).objectStore(KEYS_STORE))); } finally { db.close(); }
}
/** Whether a database exists (opening one that does not would create it); true where the browser cannot list them. */
const exists = async (name: string) => (await idb()?.databases?.().catch(() => undefined))?.some((d) => d.name === name) ?? Boolean(idb());
/** Deletes a database; resolves once deleted or blocked by a connection that will close (the delete then completes). */
const dropDb = (name: string) => new Promise<void>((ok) => {
  const r = idb()?.deleteDatabase(name);
  if (!r) return ok();
  r.onsuccess = r.onerror = r.onblocked = () => ok();
});

/** Removes one registered store entirely. */
async function remove(s: StoreSpec) {
  if (s.key.startsWith('idb:')) return dropDb(s.key.slice(4).split('/')[0]);
  for (const k of lsKeys()) if (covers(s.key, k)) store.set(k, null);
}

/** Deletes every entry past its store's maximum age. Runs at start and every hour. */
export async function sweep(now = Date.now()) {
  const names = new Set((await idb()?.databases?.().catch(() => []))?.map((d) => d.name));
  for (const s of app.stores.values()) {
    if (!Number.isFinite(s.maxAgeMs)) continue;
    if (s.key.startsWith('idb:')) {
      const [name, st] = s.key.slice(4).split('/');
      if (!names.has(name)) continue; // opening would create it
      const db = await req(idb()!.open(name));
      try {
        if (!db.objectStoreNames.contains(st)) continue;
        const all = db.transaction(st, 'readwrite').objectStore(st).openCursor();
        await new Promise<void>((ok, no) => {
          all.onerror = () => no(all.error);
          all.onsuccess = () => {
            const c = all.result;
            if (!c) return ok();
            if (!young([c.value], s.maxAgeMs, now).length) c.delete();
            c.continue();
          };
        });
      } finally { db.close(); }
      continue;
    }
    for (const k of lsKeys().filter((k) => covers(s.key, k))) {
      let v: unknown;
      try { v = JSON.parse(store.get(k) ?? ''); } catch { continue; }
      if (!Array.isArray(v)) continue; // a value with no time is kept
      const kept = young(v, s.maxAgeMs, now);
      if (kept.length < v.length) store.set(k, kept.length ? JSON.stringify(kept) : null);
    }
  }
}

// ---- Keys at rest: the family's two non-extractable base keys (PKT-003), never the words unless the user keeps them.
const keepWords = () => store.get(KEEP_WORDS) === 'on';
let vaultOps: Promise<unknown> = Promise.resolve(); // one at a time: a quick Leave never races the Join before it
const queue = (f: () => Promise<unknown>) => (vaultOps = vaultOps.then(f, f).catch(() => {}));

/** Keeps the words on this phone (so they can be shown again after a reload), or stops keeping them. */
export function setKeepWords(on: boolean) {
  store.set(KEEP_WORDS, on ? 'on' : null);
  store.set('stratum.words', on ? app.familyWords : null);
}

app.on('family', (k) => {
  if (k && app.familyWords) {
    const words = app.familyWords;
    // On an iPhone or iPad, ask the browser to keep what STRATUM stores when storage runs low (About says its answer).
    // It does not stop Safari's own deletion of a tab's data after 7 days of use with no tap in it: only the Home Screen
    // app avoids that. Elsewhere nothing is asked (Firefox would ask the user).
    if (isIphoneWeb()) void navigator.storage?.persist?.().catch(() => false);
    if (keepWords()) store.set('stratum.words', words);
    // Without the words the keys are the family: stored words go only once the keys are safely stored. With no
    // IndexedDB, or a failed save, the words stay where they were (in memory for a new family) and Family says so.
    void queue(async () => {
      let kept = false;
      try {
        const b = idb() ? await baseKeys(words) : { error: 'no IndexedDB' };
        if ('error' in b) throw new Error(String(b.error));
        await withKeys('readwrite', (s) => s.put({ ...b, at: Date.now() }, 'family'));
        kept = true;
        if (!keepWords()) store.set('stratum.words', null);
      } catch { /* kept stays false */ }
      app.emit('keysKept', kept);
    });
  }
  if (!k) {
    // Leaving: nothing that tied this phone to that family stays, its member number included. The keys go after any
    // save still running; the rest goes now, before the new member number is saved.
    void queue(() => dropDb(KEYS_DB));
    for (const s of app.stores.values()) if (UNTIL_LEAVE.has(s.key) && !s.key.startsWith('idb:')) void remove(s);
    app.member = random(1)[0];
    store.set('stratum.member', String(app.member));
  }
});

// The site's key set (site.ts): kept as its three non-extractable keys, so the site code itself is never stored; gone
// when the user leaves the site or wipes the phone. With no IndexedDB it lasts until the page closes.
app.on('site', (k) => void queue(async () => {
  if (!idb()) return;
  if (!k) return dropDb(SITE_DB);
  await withKeys('readwrite', (s) => s.put({ tag: k.tag, enc: k.enc, mac: k.mac, at: Date.now() }, 'site'), SITE_DB);
}));

app.loadVaultKeys = async () => {
  void sweep();
  setInterval(() => void sweep(), HOUR);
  const words = store.get('stratum.words');
  const kept = (await exists(KEYS_DB)) ? await withKeys<{ hkdf?: CryptoKey } | undefined>('readonly', (s) => s.get('family')).catch(() => undefined) : undefined;
  const site = (await exists(SITE_DB)) ? await withKeys<Omit<KeySet, 'id'> | undefined>('readonly', (s) => s.get('site'), SITE_DB).catch(() => undefined) : undefined;
  if (site?.tag) app.site = { id: 'site', tag: site.tag, enc: site.enc, mac: site.mac };
  if (kept?.hkdf) {
    app.family = await familyKeys(kept.hkdf, 'family'); // a new key set rebuilds the decoder
    app.familyWords = words;
    app.emit('family', app.family);
  } else if (words) await app.join(words); // a phone from before keys at rest: its words move into the vault
};

/** High-risk mode on or off (D-26: offered in setup and in Settings). On: Pass on becomes receive-only and every log
 *  goes, kept and future (app.keptByDefault, app.keepLog); the user may still change Pass on afterwards. Off: the
 *  heard-packet log stays off until the user turns it on; the listening log follows the profile again. */
export async function setHighRisk(on: boolean) {
  store.set('stratum.highrisk', on ? 'on' : null);
  if (!on) return;
  app.setRelayMode('receive-only');
  app.keepLog = false; // also empties the log the app holds in memory
  for (const s of app.stores.values()) if (Number.isFinite(s.maxAgeMs) && s.maxAgeMs > 0) await remove(s);
}

/** A switch to another profile: every log the new one does not keep by default goes (rule 11: shelter mode keeps no
 *  heard-packet log and no gap history), as high-risk mode removes them; settings stay. */
export async function dropLogsFor(name: ProfileName) {
  for (const s of app.stores.values()) if (!s.on[name] && Number.isFinite(s.maxAgeMs) && s.maxAgeMs > 0) await remove(s);
}

/** Removes everything STRATUM keeps on this phone by walking the registry; anything left under `stratum.` goes too.
 *  The offline copy (the service worker's cache) stays, so the app still opens. */
app.burn = async () => {
  await app.stop(); // nothing heard after the wipe can write the old heard-packet log back
  await vaultOps;
  for (const s of app.stores.values()) await remove(s);
  for (const k of lsKeys()) if (k.startsWith('stratum.')) store.set(k, null);
};

// ---- The PIN: a lock on the screen only.
/** The wait before the next try after `wrong` wrong PINs in a row: none for the first two, then 5 s doubling, at most 15 min. */
export const pinDelay = (wrong: number) => (wrong < 3 ? 0 : Math.min(5000 * 2 ** (wrong - 3), 15 * 60_000));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
async function pinHash(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, k, 256)));
}
const tries = (): { n: number; until: number } => {
  try { return { n: 0, until: 0, ...JSON.parse(store.get(TRIES_KEY) ?? '{}') }; } catch { return { n: 0, until: 0 }; }
};

const subs = new Set<(locked: boolean) => void>();
let locked = Boolean(store.get(PIN_KEY));
export const hasPin = () => Boolean(store.get(PIN_KEY));
export const isLocked = () => locked;
/** Calls `fn` with the new state each time the lock changes. */
export const onLock = (fn: (locked: boolean) => void) => void subs.add(fn);
const setLocked = (v: boolean) => { locked = v; for (const f of subs) f(v); };
export const lockNow = () => { if (hasPin() && !locked) setLocked(true); };

/** Sets a PIN of at least 4 characters; returns false for a shorter one. */
export async function setPin(pin: string) {
  if (pin.length < 4) return false;
  const salt = random(16) as Uint8Array<ArrayBuffer>;
  store.set(PIN_KEY, `${hex(salt)}:${await pinHash(pin, salt)}`);
  store.set(TRIES_KEY, null);
  return true;
}
export function clearPin() {
  store.set(PIN_KEY, null);
  store.set(TRIES_KEY, null);
  setLocked(false);
}
/** Tries a PIN: `ok`, or `wrong` (it was checked) and how long to wait before the next try (0: try again now). Wrong
 *  tries are counted across reloads; a wait still running turns any PIN away unchecked. */
export async function unlock(pin: string, now = Date.now()): Promise<{ ok: true } | { ok: false; wrong: boolean; waitMs: number }> {
  const t = tries(), [salt, want] = (store.get(PIN_KEY) ?? '').split(':');
  if (!want) { setLocked(false); return { ok: true }; }
  if (now < t.until) return { ok: false, wrong: false, waitMs: t.until - now };
  const bytes = new Uint8Array((salt.match(/../g) ?? []).map((h) => parseInt(h, 16)));
  if ((await pinHash(pin, bytes)) === want) {
    store.set(TRIES_KEY, null);
    setLocked(false);
    return { ok: true };
  }
  const n = t.n + 1, waitMs = pinDelay(n);
  store.set(TRIES_KEY, JSON.stringify({ n, until: now + waitMs }));
  return { ok: false, wrong: true, waitMs };
}
