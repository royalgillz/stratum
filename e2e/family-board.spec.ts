import { expect, type Page } from '@playwright/test';
import { encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, type KeySet } from '../src/core/packet/keys.ts';
import { NEW_FAMILY_WORDS } from '../src/phone/family-words.ts';
import { expectSoundLayout, needs, test } from './layout.ts';

// The app object is not on window. This test-only hook keeps a reference to whatever object
// subscribes to 'packet' (the app), so a fake heard packet can go through the real event path.
async function hookApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('stratum.member', '7'); // a fixed own member number, so counts are exact
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'packet') (window as unknown as { testApp: EventTarget }).testApp = this;
      return add.call(this, type, ...rest);
    };
  });
}

/** A heard family packet: type 0 (OK) unless given, e.g. type 1 code 0x10 is a Breath Count RED request; pub: heard under the public keys. */
const hear = (page: Page, member: number, minutesAgo: number, type = 0, code = 0, timesHeard = 1, pub = false, hops = 3) =>
  page.evaluate(([member, minutesAgo, type, code, timesHeard, pub, hops]) => {
    const minute = Math.floor(Date.now() / 60000) - minutesAgo;
    const decoded = {
      type, hops, minute, keySet: pub ? 'public' : 'family', public: pub, duplicate: timesHeard > 1, timesHeard,
      payload: { member, code, level: 3, sector: 1, flags: 0, value: 0 },
    };
    const bytes = new Uint8Array(25);
    bytes[5] = 0x2a; // the nonce's last byte: replies refer to it
    (window as unknown as { testApp: EventTarget }).testApp
      .dispatchEvent(new CustomEvent('packet', { detail: { decoded, bytes, at: Date.now() } }));
  }, [member, minutesAgo, type, code, timesHeard, pub, hops] as const);

/** A tapped reply from `member` to a message from `to` (the reply's reference: `to`'s member byte, nonce byte 0x2a). */
const replyFrom = (page: Page, member: number, to: number, code: number) =>
  page.evaluate(([member, to, code]) => {
    const decoded = { type: 0, hops: 3, minute: Math.floor(Date.now() / 60000), keySet: 'family', public: false, duplicate: false, timesHeard: 1,
      payload: { member, code, level: 3, sector: 1, flags: 0, value: (to << 8) | 0x2a } };
    (window as unknown as { testApp: EventTarget }).testApp
      .dispatchEvent(new CustomEvent('reply', { detail: { heard: { decoded, bytes: new Uint8Array(25), at: Date.now() }, ref: (to << 8) | 0x2a } }));
  }, [member, to, code] as const);

// Most focus tests here press the control by keyboard, where focus that follows is the point; one taps, as Safari
// focuses no tapped button by itself (family.ts focuses it, 3iC.6).
const create = async (page: Page) => {
  await page.getByRole('button', { name: 'Create a family' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible();
};

test.describe('family start and words', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  });

  test('starts as a two-choice card, Create or Join, with no member number before a family; arriving from Report lands on Create', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Join with family words or numbers' })).toBeVisible();
    await expect(page.getByLabel('Family words or their numbers')).toBeVisible();
    await expect(page.locator('#screen-family')).not.toContainText('member 7');
    await expect(page.locator('#board')).toBeHidden();
    await expectSoundLayout(page);
    await page.getByRole('tab', { name: 'Report' }).click();
    await page.getByRole('button', { name: 'I am OK' }).focus();
    await page.evaluate(() => (location.hash = '#family')); // what a "Go to Family tab" button on Report does
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeFocused();
    await page.goBack(); // the back button keeps focus on the tab (shell.spec.ts)
    await page.goForward();
    await expect(page.getByRole('tab', { name: 'Family' })).toBeFocused();
  });

  test('a tap moves focus on as a key does, in every browser: Create to the words, Hide to Show, Show to the words', async ({ page }) => {
    await page.getByRole('button', { name: 'Create a family' }).click();
    const words = page.locator('.words');
    await expect(words).toBeFocused();
    await page.getByRole('button', { name: 'Hide the words' }).click();
    await expect(page.getByRole('button', { name: 'Show family words' })).toBeFocused();
    await page.getByRole('button', { name: 'Show family words' }).click();
    await expect(words).toBeFocused();
  });

  test('shows the words once after Create, labelled, with Copy and Read again; then only behind Show family words', async ({ page, context, browserName }) => {
    // Playwright's clipboard permissions exist in Chromium only; WebKit allows the copy from the tap.
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await create(page);
    const words = page.locator('.words');
    await expect(words).toBeFocused();
    const text = (await words.textContent())!.trim();
    expect(text.split(' ')).toHaveLength(NEW_FAMILY_WORDS);
    // No aria-label over the words: it would make a screen reader in another language say them in that language's voice.
    await expect(words).not.toHaveAttribute('aria-label');
    await expect(words.locator('span[lang=en]')).toHaveText(text);
    await expect(page.locator('section.wordscard')).toHaveAccessibleName('Your family words');
    await expect(page.locator('#board')).toContainText('You are member 7.');
    await expectSoundLayout(page);
    // WebKit lets a page read the clipboard only inside a tap: there the text the page wrote to it is checked instead.
    await page.evaluate(() => {
      const c = navigator.clipboard, write = c.writeText.bind(c);
      c.writeText = (s) => (Object.assign(window, { copied: s }), write(s));
    });
    await page.getByRole('button', { name: 'Copy' }).click();
    await expect(page.locator('#wordsNote')).toContainText('Copied.');
    expect(await page.evaluate((real) => (real ? navigator.clipboard.readText() : (window as unknown as { copied: string }).copied), browserName === 'chromium')).toBe(text);
    await page.getByRole('button', { name: 'Read the words again' }).click();
    await expect(page.locator('#wordsVoice')).toHaveText(`Family words: ${text.split(' ').join(', ')}.`);
    await expect(page.locator('#wordsVoice span[lang=en]')).toHaveText(text.split(' ').join(', '));
    await page.getByRole('button', { name: 'Hide the words' }).press('Enter');
    await expect(words).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Show family words' })).toBeFocused();
    await page.getByRole('button', { name: 'Show family words' }).click();
    await expect(words).toHaveText(text);
    await page.getByRole('tab', { name: 'Listen' }).click(); // leaving the tab hides them again
    await page.getByRole('tab', { name: 'Family' }).click();
    await expect(words).toHaveCount(0);
    await expectSoundLayout(page);
  });

  test('Leave sits at the bottom, asks first, and a new family gets the new member number', async ({ page }) => {
    await create(page);
    const leave = page.getByRole('button', { name: 'Leave family' });
    const below = await page.evaluate(() => document.querySelector('#leave')!.getBoundingClientRect().top > document.querySelector('#inbox')!.getBoundingClientRect().top);
    expect(below, 'Leave is below the inbox').toBe(true);
    page.once('dialog', (d) => void d.dismiss());
    await leave.click();
    await expect(leave).toBeVisible(); // dismissed: still in the family
    page.once('dialog', (d) => void d.accept());
    await leave.press('Enter');
    await expect(page.getByRole('button', { name: 'Create a family' })).toBeFocused();
    const member = await page.evaluate(() => localStorage.getItem('stratum.member'));
    await create(page);
    await expect(page.locator('#board')).toContainText(`You are member ${member}.`);
  });

  test('keys at rest: after a reload the words are gone from storage and the screen, and a real family packet still decodes', async ({ page }) => {
    await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
    await create(page);
    const words = (await page.locator('.words').textContent())!.trim();
    expect(await page.evaluate(() => localStorage.getItem('stratum.words'))).toBeNull();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Leave family' })).toBeVisible(); // the family came back from the vault
    await expect(page.locator('#screen-family')).toContainText('This phone does not keep the words.');
    await expect(page.locator('.words')).toHaveCount(0);
    const keys = (await deriveKeys(words, 'family')) as KeySet;
    const bytes = [...await encode(keys, { type: TYPES.OK, minute: Math.floor(Date.now() / 60000), nonce: 0x123456, hops: 3, payload: { member: 42, code: 0, level: 5, sector: 1, flags: 1, value: 0 } })];
    await page.evaluate((b) => (window as unknown as { phoneTest: { hear(b: number[]): Promise<void> } }).phoneTest.hear(b), bytes);
    await expect(page.locator('#board li').first()).toContainText('Member 42');
    await expectSoundLayout(page);
  });

  test('shows the same family as numbers beside the words, and joining by those numbers gives the same words', async ({ page }) => {
    await create(page);
    const words = (await page.locator('.words').textContent())!.trim();
    const nums = page.locator('.nums');
    await expect(page.locator('.numslabel')).toHaveText('The same family as numbers, for a phone where typing these words is hard:');
    const numbers = (await nums.textContent())!.trim().split(' ').map(Number);
    expect(numbers).toHaveLength(NEW_FAMILY_WORDS);
    for (const n of numbers) expect(n >= 1 && n <= 2048, `${n}`).toBe(true);
    for (const line of [page.locator('.words'), nums]) await expect(line).toHaveAttribute('dir', 'auto'); // typing order on any page
    await expectSoundLayout(page);
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Leave family' }).click();
    const input = page.getByLabel('Family words or their numbers');
    await input.fill(`${numbers.slice(0, 5).join(' ')} 2049`);
    await page.getByRole('button', { name: 'Join family' }).click();
    await expect(page.locator('#joinForm .err')).toHaveText('"2049" is not a family number: they go from 1 to 2048.');
    await expect(input).toBeFocused();
    await input.fill(numbers.join(' '));
    await page.getByRole('button', { name: 'Join family' }).click();
    await expect(page.locator('.words')).toHaveText(words); // the numbers are the English words, so the same keys
    await expect(nums).toHaveText(numbers.join(' '));
    await expectSoundLayout(page);
  });

  test('"Keep the words on this phone" keeps them across a reload, behind Show family words', async ({ page }) => {
    await create(page);
    const words = (await page.locator('.words').textContent())!.trim();
    await page.getByRole('checkbox', { name: 'Keep the words on this phone so I can show them again' }).check();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.words')).toHaveCount(0); // never shown without the tap
    await page.getByRole('button', { name: 'Show family words' }).click();
    await expect(page.locator('.words')).toHaveText(words);
    await expect(page.getByRole('checkbox', { name: 'Keep the words on this phone so I can show them again' })).toBeChecked();
  });
});

test.describe('family board', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.clock.install(); // time runs normally; the staleness test fast-forwards it
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
    await create(page);
    await page.getByRole('button', { name: 'Hide the words' }).click();
  });

  test('says messages here are authenticated to the family, never "signed", and waits for the first one', async ({ page }) => {
    const board = page.locator('#board');
    await expect(board).toContainText('Authenticated to the family: only a phone with your family words can send what shows here.');
    await expect(page.locator('#screen-family')).not.toContainText(/signed/i);
    await expect(board).toContainText('Messages arrive while this phone is listening');
    await expectSoundLayout(page);
  });

  test('shows heard members person first, with staleness, when sent and when arrived, and a local nickname', async ({ page }) => {
    await hear(page, 201, 2);
    await hear(page, 202, 45);
    const board = page.locator('#board');
    await expect(board).toContainText('1 of 2 other members heard in the last 30 min LIVE');
    const rows = board.locator('li');
    await expect(rows.nth(0)).toContainText('⚠ Not heard for over 30 min'); // the one to worry about is on top
    await expect(rows.nth(0).locator('strong')).toHaveText('Member 202');
    await expect(rows.nth(1).locator('strong')).toHaveText('Member 201');
    await expect(rows.nth(1).locator('.msg')).toHaveText('I am OK');
    await expect(rows.nth(1).locator('.msg svg[data-icon="ok"]')).toHaveAttribute('aria-hidden', 'true'); // the codebook's picture beside the words
    await expect(rows.nth(1)).toContainText(/sent .+, arrived .+ · 2 min ago · Level 3, sector B · power off LIVE/);
    await expect(rows.nth(1).locator('.muted bdi')).toHaveCount(2); // both times isolated, for a right-to-left page
    await expectSoundLayout(page);

    page.once('dialog', (d) => void d.accept('Grandma'));
    await page.getByRole('button', { name: 'Nickname for member 202' }).press('Enter');
    await expect(rows.nth(0)).toContainText('Grandma (member 202)');
    await expect(rows.nth(0).locator('strong bdi')).toHaveText('Grandma'); // a name in any script keeps the words around it in order
    await expect(page.getByRole('button', { name: 'Nickname for member 202' })).toBeFocused(); // the rebuild keeps focus
    await expectSoundLayout(page);
  });

  test('marks you, says just now, and turns a row stale after 30 min with no new packet', async ({ page }) => {
    await hear(page, 7, 0);
    await hear(page, 201, 0);
    const board = page.locator('#board');
    await expect(board).toContainText('1 of 1 other members heard in the last 30 min');
    await expect(board).toContainText('Member 7 (you)');
    await expect(page.getByRole('button', { name: 'Nickname for member 7' })).toHaveCount(0);
    await expect(board.locator('li').first()).toContainText('just now');
    await page.getByRole('button', { name: 'Nickname for member 201' }).focus();
    await page.clock.fastForward('31:30');
    await expect(board).toContainText('0 of 1 other members heard in the last 30 min');
    await expect(board.locator('li').first()).toContainText('⚠ Not heard for over 30 min');
    await expect(page.getByRole('button', { name: 'Nickname for member 201' })).toBeFocused(); // the 30 s tick keeps focus
    await expectSoundLayout(page);
  });

  test('a RED medicine request shows RED on the board, with no power value', async ({ page }) => {
    await hear(page, 203, 5, 1, 0x10);
    const row = page.locator('#board li').first();
    await expect(row).toContainText('■ RED: medicine request (danger sign)');
    await expect(row).not.toContainText('Heard recently');
    await expect(row).not.toContainText('power');
    expect(await row.locator('.alert').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('700');
    await expect(page.locator('#inbox li').first()).toContainText('Member 203: ■ RED: medicine request (danger sign) · sent');
    await expectSoundLayout(page);
  });

  test('tapped replies show as "Heard by N"; a NEED with someone coming says how many are on the way', async ({ page }) => {
    await hear(page, 202, 1, 1, 0x21);
    const row = page.locator('#board li').first();
    await expect(row.locator('.replies')).toHaveCount(0);
    await replyFrom(page, 203, 202, 0x01);
    await replyFrom(page, 203, 202, 0x01); // the same member again counts once
    await expect(row.locator('.replies')).toHaveText(/^Heard by 1 family phone\s*LIVE$/);
    await replyFrom(page, 204, 99, 0x01); // a reply to another message
    await expect(row.locator('.replies')).toHaveText(/^Heard by 1 family phone\s*LIVE$/);
    await replyFrom(page, 205, 202, 0x02);
    await expect(row.locator('.replies')).toHaveText(/^Heard by 2 family phones, 1 on the way\s*LIVE$/);
  });

  test.describe(() => {
    needs('AudioContext'); // the reply plays as sound

    test('a reply goes only from a tap on the row, through the send path, and says only that it was played', async ({ page }) => {
      await hear(page, 202, 1, 1, 0x21);
      const sent = page.evaluate(() => new Promise<number>((ok) => (window as unknown as { testApp: EventTarget }).testApp
        .addEventListener('sent', (e) => ok((e as CustomEvent<{ bytes: Uint8Array }>).detail.bytes.length), { once: true })));
      await page.getByRole('button', { name: 'On my way to member 202' }).click();
      await expect(page.locator('#replyStatus')).toContainText('Played "On my way" out loud', { timeout: 15_000 });
      expect(await sent).toBe(25);
      await expectSoundLayout(page);
    });
  });
});

test.describe('inbox', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
  });

  test('a labelled log around a real list: person and message first, sent and arrived, passed on not verified, a repeat updates its row', async ({ page }) => {
    await create(page);
    const log = page.getByRole('log', { name: 'Messages heard' });
    await expect(log.getByRole('list')).toBeAttached();
    await hear(page, 201, 0, 0, 0, 1, false, 2);
    await hear(page, 201, 0, 0, 0, 3, false, 2);
    await hear(page, 7, 0, 1, 0x20);
    const items = log.getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toHaveText(/^Member 7 \(you\): Needs help: Medicine · sent .+, arrived .+ · Level 3, sector B LIVE$/);
    await expect(items.nth(1)).toHaveText(/^Member 201: I am OK · sent .+, arrived .+ · Level 3, sector B · power off · heard 3× · passed on 1 time \(not verified\) LIVE$/);
    await expectSoundLayout(page);
  });

  test('public alerts say unverified and how many phones they were heard from (can be faked), never "senders", and stay off the board', async ({ page }) => {
    await create(page);
    await hear(page, 9, 0, 5, 0x30, 1, true);
    await hear(page, 9, 0, 6, 0x31, 1, true);
    const inbox = page.locator('#inbox li');
    await expect(inbox.nth(0)).toHaveText(/^Member 9: Tunnel flooded or blocked here · unverified: anyone can send this · heard from 1 phone \(can be faked\) · sent .+ · Level 3, sector B LIVE$/);
    await expect(inbox.nth(0).locator('svg[data-icon="route-blocked"]')).toBeVisible(); // the alert's own picture, not a warning sign
    await expect(inbox.nth(1)).toContainText('Member 9: Water looks or smells wrong: hold, do not drink · unverified: anyone can send this · heard from 1 phone (can be faked)');
    await hear(page, 12, 0, 5, 0x30, 1, true);
    await hear(page, 13, 0, 5, 0x30, 1, true);
    await expect(inbox.nth(0)).toContainText('Member 13: Water looks or smells wrong: hold, do not drink · unverified: anyone can send this · heard from 3 phones (can be faked)');
    await expect(page.locator('#inbox')).not.toContainText('sender');
    await expect(page.locator('#board li')).toHaveCount(0); // a stranger's alert is not a family member
    await expectSoundLayout(page);
  });

  test('keeps nothing: empty again after a reload', async ({ page }) => {
    await hear(page, 9, 0, 5, 0x30, 1, true);
    await expect(page.locator('#inbox li')).toHaveCount(1);
    await expect(page.locator('#inboxEmpty')).toBeHidden();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#inbox li')).toHaveCount(0);
    await expect(page.locator('#inboxEmpty')).toHaveText('Nothing heard yet. Only while this phone is listening; nothing is kept after the page closes.');
  });
});

test.describe('PIN lock', () => {
  test.beforeEach(async ({ page }) => {
    await hookApp(page);
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
    await create(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByLabel('New PIN (at least 4 characters)').fill('2468');
    await page.getByRole('button', { name: 'Set PIN' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Lock now' })).toBeFocused();
    await expectSoundLayout(page);
  });

  test('locks the words, the board, the inbox and the other settings; alerts still show and sending is not blocked', async ({ page }) => {
    await hear(page, 201, 0);
    await page.getByRole('button', { name: 'Lock now' }).click();
    await expect(page.locator('#set-protect').getByLabel('PIN')).toBeVisible();
    // Locked settings are hidden, not left looking live: no switch shows, and the alert history goes with them.
    expect(await page.locator('#nightOn').evaluate((e) => e.closest('[inert]') !== null), 'Display settings are inert').toBe(true);
    await expect(page.locator('#set-display-title')).toBeHidden();
    await expect(page.locator('#settings input[type=checkbox]:visible')).toHaveCount(0);
    await expect(page.locator('#alertLog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Remove everything STRATUM keeps on this phone' })).toBeVisible(); // never behind the PIN
    await expectSoundLayout(page);
    await page.getByRole('button', { name: 'Close settings' }).click();
    await expect(page.getByRole('heading', { name: 'Locked' })).toBeVisible();
    for (const hidden of ['#board', '#inbox', '#leave', '#familyBox']) await expect(page.locator(hidden)).toBeHidden();
    await expectSoundLayout(page);

    // An alert still reaches the banner and the voice while locked (alerts.ts is never behind the PIN).
    await page.evaluate(() => (window as unknown as { testApp: EventTarget }).testApp.dispatchEvent(new CustomEvent('reading', {
      detail: { t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier: 'RED', deviationMHz: -200 } })));
    await expect(page.locator('#alertBanner')).toBeVisible();
    await page.getByRole('tab', { name: 'Report' }).click();
    await expect(page.getByRole('button', { name: 'I am OK' })).toBeEnabled();

    await page.getByRole('tab', { name: 'Family' }).click();
    const lock = page.locator('#famLock');
    await lock.getByLabel('PIN').fill('0000');
    await lock.getByRole('button', { name: 'Unlock' }).click();
    await expect(lock.getByRole('alert')).toHaveText('Wrong PIN.');
    await lock.getByLabel('PIN').fill('2468');
    await lock.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('#board li').first()).toContainText('Member 201');
    await expect(page.locator('#inbox li')).toHaveCount(1);
  });

  test('locks again on a reload, and a growing wait follows wrong tries', async ({ page }) => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Locked' })).toBeVisible();
    const pin = page.locator('#famLock').getByLabel('PIN'), go = page.locator('#famLock').getByRole('button', { name: 'Unlock' });
    for (let i = 0; i < 3; i++) {
      await pin.fill('1111');
      await go.click();
      await expect(pin).toHaveValue(''); // this try has been checked, so the next does not overlap it (slower in WebKit)
      await expect(page.locator('#famLock .err')).toContainText('Wrong PIN.');
    }
    await expect(page.locator('#famLock .err')).toHaveText('Wrong PIN. Wait 5 s before the next try.');
    await pin.fill('2468');
    await go.click();
    await expect(page.locator('#famLock .err')).toHaveText(/^Wait [1-5] s before the next try\.$/); // the right PIN is not even checked yet
    await expect(page.getByRole('heading', { name: 'Locked' })).toBeVisible();
  });
});
