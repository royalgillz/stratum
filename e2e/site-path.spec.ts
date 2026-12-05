import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, needs, test } from './layout.ts';

// The site path end to end (D-25 (a); 4F.2, 4A.3, 4A.7): staff create a site code on the board, a phone joins it in
// setup by the code's numbers and sends a need to shelter staff, then to its family and staff ("both": two packets,
// and it says so); the board decodes the staff packets at the place's typed name and rejects the family's. No sound
// goes between the pages (CI has no microphone): the phone's sent bytes go into the board's ?test seam.

const FORGE = 'Anyone with the site code can read messages sent to shelter staff, and can send false ones.';

/** Keeps every packet this phone sends, in order, on window.sent. */
const keepSent = (page: Page) => page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [EventListenerOrEventListenerObject | null, (boolean | AddEventListenerOptions)?]) {
    const w = window as unknown as { app?: EventTarget; sent: number[][] };
    if (type === 'packet' && !w.app) {
      w.app = this;
      w.sent = [];
      add.call(this, 'sent', (e) => w.sent.push([...(e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes]));
    }
    return add.call(this, type, ...rest);
  };
});

test.use({ start: { profile: 'shelter' } });
needs('AudioContext'); // the phone plays its packets

test('a phone joins the board\'s site code; the board reads what it sends to staff, never what it sends its family', async ({ page, context }) => {
  const board = await context.newPage();
  await board.goto('/src/board/?test', { waitUntil: 'domcontentloaded' });
  await board.getByLabel('Places at this site (0 to 24)').fill('3');
  await board.getByRole('button', { name: 'Create a site code' }).click();
  const numbers = (await board.locator('#codeNumbers').textContent())!.trim();
  await board.getByLabel('Place 2', { exact: true }).fill('Clinic');

  await keepSent(page);
  await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Create a family' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Run setup again' }).click();
  await page.getByLabel('Site code').fill(numbers); // the numbers line the board shows, place count last
  await page.getByLabel('Place names (optional)').fill('Front desk\nClinic');
  await page.getByRole('button', { name: 'Join the site' }).click();
  await expect(page.getByText('This phone holds the site code: 3 places.')).toBeVisible();
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.getByRole('tab', { name: 'Report' }).click();
  await page.getByLabel('Where you are (optional)').selectOption({ label: 'Clinic' });

  const dlg = page.getByRole('dialog'), status = page.locator('#sent');
  await page.getByRole('button', { name: 'Medicine' }).click();
  await dlg.getByLabel('Shelter staff', { exact: true }).check();
  await expect(dlg.getByText(FORGE)).toBeVisible();
  await dlg.getByRole('button', { name: 'Send now' }).click();
  await expect(status).toContainText(/^Played "Medicine" out loud at .+\. A staff laptop or phone within a few metres that is listening will get it\./, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Medicine' }).click();
  await dlg.getByLabel('Family and shelter staff (two messages)').check();
  await expect(dlg).toContainText('Plays two messages, one after the other: twice the sound, and twice as long.');
  await dlg.getByRole('button', { name: 'Send now' }).click();
  await expect(status).toContainText(/^Played "Medicine" out loud twice at .+: once for your family, once for shelter staff\./, { timeout: 25_000 });

  const sent = await page.evaluate(() => (window as unknown as { sent: number[][] }).sent);
  expect(sent).toHaveLength(3); // staff; then family and staff
  for (const b of sent) await board.evaluate((b) => (window as unknown as { boardTest: { hear(b: number[]): Promise<void> } }).boardTest.hear(b), b);
  const rows = board.locator('#needs li');
  // The three sends take several seconds; if a new minute begins meanwhile, the first is 1 min old when the board hears it.
  // The second send to staff is the same request again: one row, counted as two messages.
  await expect(rows.first()).toHaveText(/^Medicine · waiting [01] min .* · Clinic · sender \d+ · 2 messages: sent again, or by another resident with the same sender number today · heard here \(LIVE\)$/);
  await expect(board.locator('#counts')).toHaveText(/^For staff: 2 · public: 0 · rejected: 1 · /); // the family's packet is not for staff
  await expect(board.getByText('Anyone who has the site code can read the requests sent to staff, and can send a false one.')).toBeVisible();
  await expectSoundLayout(board);
});
