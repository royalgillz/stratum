// Remove everything (Settings, Protect this phone): after every feature has stored something, the wipe walks the
// retention registry and leaves no STRATUM data in localStorage or IndexedDB; the offline copy (the worker's cache) stays.
import { expect, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../src/core/packet/keys.ts';
import { WORDS } from '../src/core/packet/wordlist.ts';
import { expectSoundLayout, fakeMic, needs, test } from './layout.ts';

needs('mediaDevices', 'AudioContext'); // useEverything listens

// WebKit has no clipboard-write permission (a tap allows the write there).
test.use({ serviceWorkers: 'allow', permissions: async ({ browserName }, use) => use(['microphone', 'clipboard-read', ...(browserName === 'chromium' ? ['clipboard-write'] : [])]) });

/** Every STRATUM key in localStorage, and every IndexedDB database with its stores. */
const stored = (page: Page) => page.evaluate(async () => ({
  local: Object.keys(localStorage).filter((k) => k.startsWith('stratum.')).sort(),
  idb: await Promise.all((await indexedDB.databases()).map(async ({ name }) => {
    const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const stores = [...db.objectStoreNames].map((s) => `idb:${name}/${s}`);
    db.close();
    return stores;
  })).then((all) => all.flat().sort()),
}));

/** Uses every feature that keeps something: a family with its words kept, a nickname from a real heard packet, a PIN,
 *  night colours, listening; the settings other screens own are set as those screens would set them. */
async function useEverything(page: Page) {
  await fakeMic(page);
  await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Create a family' }).click();
  const words = (await page.locator('.words').textContent())!.trim();
  await page.getByRole('checkbox', { name: 'Keep the words on this phone so I can show them again' }).check();
  const keys = (await deriveKeys(words, 'family')) as KeySet;
  const bytes = [...await encode(keys, { type: TYPES.OK, minute: Math.floor(Date.now() / 60000), nonce: 0xabcdef, hops: 3, payload: { member: 42, code: 0, level: 5, sector: 1, flags: 1, value: 0 } })];
  await page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), bytes);
  page.once('dialog', (d) => void d.accept('Grandma'));
  await page.getByRole('button', { name: 'Nickname for member 42' }).click();
  await expect(page.locator('#board')).toContainText('Grandma (member 42)');
  await page.evaluate(() => {
    for (const [k, v] of Object.entries({ 'stratum.level': '5', 'stratum.sector': '1', 'stratum.relay': 'off', 'stratum.vibrate': 'off', 'stratum.notify': 'on',
      'stratum.font': 'on', 'stratum.gaps': JSON.stringify([{ from: Date.now() - 120_000, to: Date.now() - 60_000, why: 'hidden' }]) })) localStorage.setItem(k, v);
  });
  await page.getByRole('tab', { name: 'Listen' }).click();
  await page.getByRole('button', { name: 'Start listening' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: 'Night colours' }).check();
  await page.getByLabel('New PIN (at least 4 characters)').fill('2468');
  await page.getByRole('button', { name: 'Set PIN' }).click();
  await expect(page.getByRole('button', { name: 'Lock now' })).toBeVisible();
}

test('Remove everything leaves no STRATUM data but the offline copy, and the app opens fresh', async ({ page }) => {
  await useEverything(page);
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated', null, { timeout: 20_000 });
  const before = await stored(page);
  expect(before.local).toEqual(expect.arrayContaining(['stratum.words', 'stratum.keepwords', 'stratum.member', 'stratum.nick.42', 'stratum.pin', 'stratum.night', 'stratum.firstrun', 'stratum.gaps']));
  expect(before.idb).toEqual(['idb:stratum-keys/keys']);
  const caches = await page.evaluate(() => window.caches.keys());
  expect(caches.length).toBeGreaterThan(0);

  const wipe = page.getByRole('button', { name: 'Remove everything STRATUM keeps on this phone' });
  await expect(page.locator('#set-wipe')).toContainText('It is not a forensic wipe of the phone.');
  await expectSoundLayout(page);
  page.once('dialog', (d) => void d.dismiss());
  await wipe.click();
  expect((await stored(page)).local).toEqual(before.local); // Cancel keeps everything

  page.once('dialog', (d) => void d.accept());
  await Promise.all([page.waitForEvent('load'), wipe.click()]);
  const after = await stored(page);
  expect(after.idb).toEqual([]);
  // made afresh as the app opened again
  expect(after.local).toEqual(['stratum.member']);
  expect(await page.evaluate(() => window.caches.keys())).toEqual(caches);
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Try the Hollow demo' }).click(); // it opens fresh: at the first open's question (D-02)
  await expect(page.getByRole('button', { name: 'Create a family' })).toBeVisible(); // no family, no lock
  await expect(page.getByRole('heading', { name: 'Locked' })).toBeHidden();
});

test('Remove everything works while the app is locked: it never needs the PIN', async ({ page }) => {
  await useEverything(page);
  await page.getByRole('button', { name: 'Lock now' }).click();
  page.once('dialog', (d) => void d.accept());
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Remove everything STRATUM keeps on this phone' }).click()]);
  expect(await stored(page)).toEqual({ local: ['stratum.member'], idb: [] });
});

test.describe('shelter mode with a site code', () => {
  test.use({ start: { profile: 'shelter' } });

  test('Remove everything removes the site key set and the site places too', async ({ page }) => {
    await page.goto('/src/phone/#report', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'Run setup again' }).click();
    await page.getByLabel('Site code').fill(`${WORDS.slice(200, 206).map((w) => WORDS.indexOf(w) + 1).join(' ')} 2`);
    await page.getByRole('button', { name: 'Join the site' }).click();
    await expect(page.getByText('This phone holds the site code: 2 places.')).toBeVisible();
    await page.getByRole('button', { name: 'Skip setup' }).click();
    await expect.poll(async () => (await stored(page)).idb).toContain('idb:stratum-site/keys');
    expect((await stored(page)).local).toContain('stratum.site');
    await page.getByRole('button', { name: 'Settings' }).click();
    page.once('dialog', (d) => void d.accept());
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Remove everything STRATUM keeps on this phone' }).click()]);
    const after = await stored(page);
    expect(after.idb).toEqual([]);
    expect(after.local).not.toContain('stratum.site');
    expect(after.local).not.toContain('stratum.places');
  });
});
