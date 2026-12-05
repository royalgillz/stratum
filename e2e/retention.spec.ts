// The retention registry (src/phone/vault.ts) against what the app really stores: after a run through every screen and
// setting, each STRATUM key in localStorage and each IndexedDB store is one the registry lists, and About shows the
// privacy notice built from it.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, fakeMic, needs, NOT_WRITTEN_YET, test } from './layout.ts';

/** Keeps the app on window, so a test can fire its events (as the microphone path would). */
async function hookApp(page: Page) {
  await page.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'packet') (window as unknown as { testApp: EventTarget }).testApp = this;
      return add.call(this, type, ...rest);
    };
  });
}
const fire = (page: Page, type: string, detail: object) =>
  page.evaluate(([type, detail]) => (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail] as const);

test.describe(() => {
  needs('mediaDevices', 'AudioContext', 'Notification'); // listens, and turns on the notice
  // WebKit has no clipboard-write permission (a tap allows the write there).
  test.use({ permissions: async ({ browserName }, use) => use(['microphone', 'clipboard-read', 'notifications', ...(browserName === 'chromium' ? ['clipboard-write'] : [])]) });

  test('after a run through every screen and setting, every stored key and IndexedDB store is in the registry', async ({ page }) => {
    await fakeMic(page);
    await hookApp(page);
    await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Start listening' }).click();
    // A pause and the return from it: the listening log keeps the gap.
    await fire(page, 'paused', { at: Date.now() - 60_000, why: 'hidden', cause: 'hidden' });
    await fire(page, 'resumed', { from: Date.now() - 60_000, to: Date.now(), why: 'hidden', heard: false });
    for (const name of ['Report', 'Family', 'Odds', 'Care', 'Listen']) {
      await page.getByRole('tab', { name }).click();
      const panel = page.locator('[role=tabpanel]:not([hidden])');
      for (const s of await panel.locator('select:visible').all()) await s.selectOption({ index: 1 });
      for (const c of await panel.locator('input[type=checkbox]:visible').all()) await c.check();
      if (name === 'Report') for (const r of ['2', 'C']) await panel.getByRole('radio', { name: r, exact: true }).check(); // level and sector
    }
    await page.getByRole('tab', { name: 'Family' }).click();
    await page.getByRole('button', { name: 'Create a family' }).click();
    await page.getByRole('checkbox', { name: 'Keep the words on this phone so I can show them again' }).check();
    await fire(page, 'packet', { decoded: { type: 0, hops: 3, minute: Math.floor(Date.now() / 60000), keySet: 'family', public: false, duplicate: false, timesHeard: 1,
      payload: { member: 42, code: 0, level: 5, sector: 1, flags: 1, value: 0 } }, bytes: [], at: Date.now() });
    page.once('dialog', (d) => void d.accept('Grandma'));
    await page.getByRole('button', { name: 'Nickname for member 42' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    for (const c of await page.locator('#settings input[type=checkbox]:visible:not(#highRisk)').all()) await c.check(); // high-risk mode keeps no log
    await page.getByRole('radio', { name: /^Receive only/ }).check(); // Pass on
    for (const name of ['Turn on the notice']) await page.getByRole('button', { name }).click();
    await page.getByLabel('New PIN (at least 4 characters)').fill('2468');
    await page.getByRole('button', { name: 'Set PIN' }).click();
    await page.getByRole('button', { name: 'Lock now' }).click();
    await page.getByRole('button', { name: 'Close settings' }).click();
    await page.locator('#famLock').getByLabel('PIN').fill('1111');
    await page.locator('#famLock').getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('#famLock .err')).toHaveText('Wrong PIN.');

    await page.getByRole('button', { name: 'Settings' }).click();
    const registry = await page.locator('#set-about [data-store]').evaluateAll((li) => li.map((e) => (e as HTMLElement).dataset.store!));
    const stored = await page.evaluate(async () => [
      ...Object.keys(localStorage).filter((k) => k.startsWith('stratum.')),
      ...(await Promise.all((await indexedDB.databases()).map(async ({ name }) => {
        const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
        const stores = [...db.objectStoreNames].map((s) => `idb:${name}/${s}`);
        db.close();
        return stores;
      }))).flat(),
    ]);
    expect(stored.length, 'the run stored something').toBeGreaterThan(12);
    const covered = (k: string) => registry.some((s) => (s.endsWith('*') ? k.startsWith(s.slice(0, -1)) : s === k));
    // The start state's keys the app does not write yet are the tests' own (layout.ts), not the app's.
    expect(stored.filter((k) => !covered(k) && !NOT_WRITTEN_YET.includes(k)), 'stored but not in the registry (src/phone/vault.ts)').toEqual([]);
    expect(stored).toEqual(expect.arrayContaining(['idb:stratum-keys/keys', 'stratum.words', 'stratum.nick.42', 'stratum.gaps', 'stratum.pin', 'stratum.pintries', 'stratum.level', 'stratum.passon']));
  });
});

test('About holds the privacy notice: what is kept and for how long, what leaves by sound, the maker and the harm contact', async ({ page }) => {
  await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#screen-family .threat')).toHaveText('Anyone nearby can hear that a phone sent a message, and roughly where from. Only phones with your six words can read family messages.');
  await page.getByRole('button', { name: 'Settings' }).click();
  const about = page.locator('#set-about');
  await expect(about.getByRole('heading', { name: 'What this phone keeps, and for how long' })).toBeVisible();
  await expect(about.locator('[data-store="stratum.words"]')).toHaveText('Family words, if you choose to keep them: until you leave the family, off unless you turn it on');
  await expect(about.locator('[data-store="stratum.gaps"]')).toHaveText('Listening log: when listening stopped and started, when this phone played a sound with the microphone closed, and when the not-listening notice was asked for and posted (latest 20): up to 7 days');
  await expect(about).toContainText('never recorded or sent');
  await expect(about).toContainText('Anyone nearby hears that a message was sent and can work out roughly where from.');
  await expect(about).toContainText('The STRATUM project, open source under the MIT licence.');
  await expect(about).toContainText('Do not rely on STRATUM for medical equipment or life-safety decisions; keep your own plan and backup.');
  const harm = about.getByRole('link', { name: 'Report a harm or a safety problem' });
  await expect(harm).toHaveAttribute('href', 'https://github.com/royalgillz/stratum/security/advisories/new');
  await expect(about.getByRole('link', { name: 'The full privacy notice' })).toHaveAttribute('href', /\/docs\/privacy\.md$/);
  await harm.focus();
  await expect(harm).toBeFocused(); // reachable by keyboard inside the sheet
  await expectSoundLayout(page);
});
