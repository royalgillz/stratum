// Pictures and voice on the alert surface (src/phone/alerts.ts, src/phone/voice.ts): each alert's icon, Read aloud on
// the banner, the voice that plays by itself only where the user allowed it (rule 10), the phone's own voice (on-device
// voices only, off by default), the placeholder clips until real recordings exist, and the Voice section of Settings.
// The speech engine and the sound chain are stood in for, except in the one test that plays the real placeholder file.
// The iPhone lines come from stubPlatform: not yet tested on an iPhone.
import { expect, type Page } from '@playwright/test';
import { expectSoundLayout, IPHONE_TAB, needs, stubPlatform, test } from './layout.ts';

type W = {
  testApp: EventTarget & { setRelayMode(m: string): void };
  clips: { auto: boolean }[]; bytes: number[]; spoken: { text: string; lang: string }[]; started: number[];
};
const w = (page: Page) => page.evaluate(() => {
  const x = window as unknown as W;
  return { clips: x.clips, bytes: x.bytes, spoken: x.spoken };
});

/** Keeps the app on window. `sound`: app.audio and app.playBuffer stood in for (each clip that reaches the sound chain
 *  recorded in `clips`, with the bytes of the file it decoded in `bytes`). `voices`: a speech engine with these voices,
 *  recording each utterance in `spoken`. */
async function hook(page: Page, o: { sound?: boolean; voices?: { lang: string; localService: boolean }[] } = {}) {
  await page.addInitScript(({ sound, voices }) => {
    const x = window as unknown as W;
    x.clips = []; x.bytes = []; x.spoken = [];
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never, never]) {
      if (type === 'reading' && !x.testApp) {
        x.testApp = this as W['testApp'];
        if (sound) {
          Object.defineProperty(this, 'audio', { configurable: true, value: async () => ({ ctx: { decodeAudioData: async (b: ArrayBuffer) => (x.bytes.push(b.byteLength), { duration: 0.36 }) } }) });
          Object.defineProperty(this, 'playBuffer', { configurable: true, value: async (_b: unknown, p: { auto?: boolean } = {}) => (x.clips.push({ auto: Boolean(p.auto) }), true) });
        }
      }
      return add.call(this, type, ...rest);
    };
    if (!voices) return;
    class Utterance { text: string; voice: unknown = null; lang = ''; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: Utterance });
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      getVoices: () => voices.map((v) => ({ ...v, name: v.lang, voiceURI: v.lang, default: false })),
      speak: (u: Utterance) => { x.spoken.push({ text: u.text, lang: u.lang }); setTimeout(() => u.onend?.(), 50); },
      cancel() {}, addEventListener() {},
    } });
  }, { sound: o.sound ?? true, voices: o.voices });
}
const LOCAL = [{ lang: 'en-GB', localService: true }], REMOTE = [{ lang: 'en-US', localService: false }];
const fire = (page: Page, type: 'reading' | 'fan' | 'packet', detail: unknown) =>
  page.evaluate(([type, detail]) => (window as unknown as W).testApp.dispatchEvent(new CustomEvent(type, { detail })), [type, detail] as const);
const reading = (tier: string) => ({ t: 0, state: 'LIVE', snrDb: 20, label: 'LIVE', tier, deviationMHz: -60 });
const fan = (state: string) => ({ t: 0, state, levelDb: -40, baselineDb: -40, floorDb: -60, runningDb: -40, steady: true, label: 'LIVE' });
const RED_SAID = 'RED: Power is likely to go soon. Do now: Fill water, charge what you can and keep a torch at hand.';
const FAN_SAID = 'Fan stopped: the air may stop moving. Check the fan and the vents. Do now: Check the fan and the vents. Move to moving air if you feel unwell.';
const speechOn = (page: Page) => page.addInitScript(() => localStorage.setItem('stratum.speech', 'on'));

/** The Voice section of the Settings sheet. */
async function voiceSection(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  const section = page.getByRole('dialog', { name: 'Settings' }).getByRole('region', { name: 'Voice' });
  await section.scrollIntoViewIfNeeded();
  return section;
}

for (const scheme of ['light', 'dark'] as const) {
  test(`Settings, Voice: urgent alerts by themselves as the profile says, the phone's own voice off, the clips said to be placeholders (${scheme})`, async ({ page, apis }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await hook(page, { voices: LOCAL });
    await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
    const section = await voiceSection(page);
    await expect(section.getByRole('heading', { name: 'Voice' })).toBeVisible();
    const auto = section.getByRole('checkbox', { name: 'Read urgent alerts aloud by themselves' });
    await expect(auto).toBeChecked(); // the Hollow: automatic sound on, as its profile says
    await expect(section).toContainText('On: a power warning or a stopped fan is read aloud once, as it starts, and people nearby can hear it.');
    await expect(section.getByRole('checkbox', { name: "Use this phone's own voice" })).not.toBeChecked();
    await expect(section).toContainText('Where no recording exists, a voice installed on this phone reads the alert out. It works offline and nothing leaves the phone.');
    await expect(section).not.toContainText('has no voice of its own');
    await expect(section).toContainText('Recorded clips: none yet. Until they are recorded, a short tone plays in their place when you tap Read aloud, as a placeholder, not a voice.');
    for (const box of await section.locator('label.check').all()) expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // A clip plays through an AudioContext: a browser without one (WebKit on Windows here) offers no Try it, as it
    // would do nothing there, until the phone's own voice is turned on.
    if (apis.AudioContext) expect((await section.getByRole('button', { name: 'Try it' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    else await expect(section.getByRole('button', { name: 'Try it' })).toBeHidden();
    await expectSoundLayout(page);
  });
}

test.describe('shelter mode', () => {
  test.use({ start: { profile: 'shelter' } });

  test('Settings, Voice: nothing reads itself aloud until the user says so, and a receive-only phone never does', async ({ page }) => {
    await hook(page, { voices: REMOTE });
    await page.goto('/src/phone/#family', { waitUntil: 'domcontentloaded' });
    const section = await voiceSection(page);
    const auto = section.getByRole('checkbox', { name: 'Read urgent alerts aloud by themselves' });
    await expect(auto).not.toBeChecked();
    await expect(section).toContainText('On: a stopped fan is read aloud once, as it starts'); // no power warning in shelter mode
    await expect(section).toContainText('This phone has no voice of its own installed for this language, so it reads nothing out.'); // a voice that sends the text away does not count
    await page.getByRole('radio', { name: 'Receive only: never plays a sound on its own' }).check();
    await expect(auto).toBeDisabled();
    await expect(section).toContainText('This phone is receive only, so it never reads an alert aloud by itself.');
    await expectSoundLayout(page);
  });

  test('a fan stop reads itself aloud only once the user allowed it; never on a receive-only phone; Read aloud still works there', async ({ page }) => {
    await hook(page, { voices: LOCAL });
    await speechOn(page);
    await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(banner).toContainText('Fan stopped');
    await expect(page.locator('#alertBannerText svg')).toHaveAttribute('data-icon', 'fan');
    await page.waitForTimeout(300);
    expect((await w(page)).spoken).toEqual([]); // off by default in shelter mode (rule 10)

    const section = await voiceSection(page);
    await section.getByRole('checkbox', { name: 'Read urgent alerts aloud by themselves' }).check();
    await page.keyboard.press('Escape');
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    await expect.poll(async () => (await w(page)).spoken).toEqual([{ text: FAN_SAID, lang: 'en-GB' }]);

    await page.evaluate(() => (window as unknown as W).testApp.setRelayMode('receive-only'));
    await fire(page, 'fan', fan('RUNNING'));
    await fire(page, 'fan', fan('STOPPED'));
    await page.waitForTimeout(300);
    expect((await w(page)).spoken).toHaveLength(1);
    await banner.getByRole('button', { name: 'Read aloud' }).click(); // a tap reads it, receive only or not
    await expect.poll(async () => (await w(page)).spoken).toHaveLength(2);
    expect((await w(page)).clips).toEqual([]);
  });
});

test.describe('Read aloud on the banner', () => {
  test('with the phone\'s own voice off, Read aloud plays the placeholder clip from the bundled file; it never plays by itself', async ({ page, apis }) => {
    await hook(page, { voices: LOCAL });
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    for (const t of ['GREEN', 'RED']) await fire(page, 'reading', reading(t));
    const banner = page.getByRole('region', { name: 'Alert' }), read = banner.getByRole('button', { name: 'Read aloud' });
    if (!apis.AudioContext) { // no AudioContext to play the clip on, and the own voice off: nothing to offer
      await expect(banner).toBeVisible();
      await expect(read).toBeHidden();
      return;
    }
    await expect(read).toBeVisible();
    await page.waitForTimeout(300);
    expect(await w(page)).toEqual({ clips: [], bytes: [], spoken: [] }); // a tone by itself carries no words: never
    const box = (await read.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await expect(read.locator('svg')).toHaveAttribute('data-icon', 'voice');
    await expectSoundLayout(page);
    await read.click();
    await expect.poll(async () => (await w(page)).clips).toEqual([{ auto: false }]);
    expect((await w(page)).bytes).toEqual([11_564]); // public/voice/en/placeholder-tone.wav
    expect((await w(page)).spoken).toEqual([]);
    await banner.getByRole('button', { name: 'Seen' }).click();
    await expect(banner).toBeHidden();
  });

  test('with the phone\'s own voice on, Read aloud reads the alert and what to do; RED reads itself once as it starts, never again on its repeat', async ({ page }) => {
    await hook(page, { voices: LOCAL });
    await speechOn(page);
    await page.clock.install();
    await page.goto('/src/phone/?test#family', { waitUntil: 'domcontentloaded' });
    await fire(page, 'reading', reading('AMBER'));
    await page.clock.runFor(500);
    expect((await w(page)).spoken).toEqual([]); // AMBER: not by itself
    await fire(page, 'reading', reading('RED'));
    await expect.poll(async () => (await w(page)).spoken).toEqual([{ text: RED_SAID, lang: 'en-GB' }]);
    await page.clock.fastForward(31_000);
    await fire(page, 'reading', reading('RED')); // the 30 s repeat buzzes again, and stays silent
    await page.clock.runFor(500);
    expect((await w(page)).spoken).toHaveLength(1);
    await page.getByRole('region', { name: 'Alert' }).getByRole('button', { name: 'Read aloud' }).click();
    await expect.poll(async () => (await w(page)).spoken).toEqual([{ text: RED_SAID, lang: 'en-GB' }, { text: RED_SAID, lang: 'en-GB' }]);
    expect((await w(page)).clips).toEqual([]);
  });

  test('an unverified public alert shows its message\'s icon and reads its own words; a line of history has no Read aloud', async ({ page }) => {
    await hook(page, { voices: LOCAL });
    await speechOn(page);
    await page.goto('/src/phone/?test#listen', { waitUntil: 'domcontentloaded' });
    const water = { type: 5, hops: 3, minute: Math.floor(Date.now() / 60000), keySet: 'public', public: true, duplicate: false, timesHeard: 1,
      payload: { member: 9, code: 0x30, level: 5, sector: 0, flags: 0, value: 0 } };
    await fire(page, 'packet', { decoded: water, bytes: [], at: Date.now() });
    const banner = page.getByRole('region', { name: 'Alert' });
    await expect(page.locator('#alertBannerText svg')).toHaveAttribute('data-icon', 'hold-water');
    await banner.getByRole('button', { name: 'Read aloud' }).click();
    await expect.poll(async () => (await w(page)).spoken.map((s) => s.text)).toEqual([
      'Unverified public alert, anyone can send this: Water looks or smells wrong: hold, do not drink. Level 5, sector A. Heard from 1 phone (can be faked). Do now: Do not drink the water here until someone checks it.',
    ]);
    await banner.getByRole('button', { name: 'Seen' }).click();
    await fire(page, 'reading', reading('AMBER'));
    await fire(page, 'reading', reading('GREEN')); // AMBER ended unseen: a line of history
    await expect(page.locator('#alertBannerText')).toContainText('not seen');
    await expect(page.locator('#alertBannerText svg')).toHaveAttribute('data-icon', 'hum');
    await expect(banner.getByRole('button', { name: 'Read aloud' })).toBeHidden();
    await expectSoundLayout(page);
  });

  test('on the trainer\'s bridge nothing is read aloud or played', async ({ page }) => {
    await hook(page, { voices: LOCAL });
    await speechOn(page);
    await page.goto('/src/phone/?test&bridge=voice-spec#listen', { waitUntil: 'domcontentloaded' });
    await fire(page, 'reading', reading('RED'));
    await page.getByRole('region', { name: 'Alert' }).getByRole('button', { name: 'Read aloud' }).click();
    await page.waitForTimeout(500);
    expect(await w(page)).toEqual({ clips: [], bytes: [], spoken: [] });
  });
});

test.describe('the real sound chain', () => {
  needs('AudioContext');

  test('Read aloud plays the bundled placeholder clip, 0.36 s, through the app\'s one sound chain', async ({ page }) => {
    await hook(page, { sound: false });
    await page.addInitScript(() => {
      const x = window as unknown as W;
      x.started = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: Parameters<typeof start>) { x.started.push(this.buffer?.duration ?? 0); return start.apply(this, a); };
    });
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await fire(page, 'reading', reading('RED'));
    await page.getByRole('region', { name: 'Alert' }).getByRole('button', { name: 'Read aloud' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).started), { timeout: 15_000 }).toHaveLength(1);
    expect((await page.evaluate(() => (window as unknown as W).started))[0]).toBeCloseTo(0.36, 2);
  });
});

test('the clip list for recording is published beside the clips, every clip a placeholder said so in its file name', async ({ page }) => {
  const list = await (await page.request.get('/voice/en/manifest.json')).json() as { lang: string; about: string; clips: { id: string; says: string; file: string; placeholder?: boolean }[] };
  expect(list.lang).toBe('en');
  expect(list.about).toContain('placeholder');
  for (const c of list.clips) {
    expect(c.placeholder, c.id).toBe(true);
    expect(c.file).toMatch(/placeholder/);
    const r = await page.request.get(`/voice/en/${c.file}`);
    expect(r.ok(), c.file).toBe(true);
  }
});

test('on an iPhone, Voice says the clip and the phone\'s voice are not yet tested there', async ({ page }) => {
  await stubPlatform(page, IPHONE_TAB);
  await hook(page, { voices: LOCAL });
  await page.goto('/src/phone/#listen', { waitUntil: 'domcontentloaded' });
  const section = await voiceSection(page);
  await expect(section).toContainText("Not tested on an iPhone: whether Silent mode, or listening at the same time, silences a clip or the phone's voice, or makes it quieter.");
  await expectSoundLayout(page);
});

test.describe('right to left, in a longer language', () => {
  test.use({ start: { lang: 'pseudo-rtl' } });

  test('with no recorded clips and no voice of its own for the language, nothing offers Read aloud or Try it', async ({ page }) => {
    await hook(page, { voices: LOCAL }); // an English voice only: the pseudo-locale reads as Arabic
    await speechOn(page);
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await fire(page, 'reading', reading('RED'));
    await expect(page.locator('#alertBanner')).toBeVisible();
    await expect(page.locator('#readBtn')).toBeHidden();
    await page.locator('#settingsBtn').click();
    await page.locator('#set-voice').scrollIntoViewIfNeeded();
    await expect(page.locator('#voiceClips')).toBeVisible(); // no recorded clips in this language yet
    await expect(page.locator('#voiceTry')).toBeHidden();
    expect(await w(page)).toEqual({ clips: [], bytes: [], spoken: [] });
  });

  test('the banner with Read aloud and the Voice section fit, with 44 px targets', async ({ page }) => {
    await hook(page, { voices: [{ lang: 'ar-XB', localService: true }] });
    await speechOn(page);
    await page.goto('/src/phone/?test#report', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await fire(page, 'reading', reading('RED'));
    await expect(page.locator('#readBtn')).toBeVisible();
    await expectSoundLayout(page);
    const banner = (await page.locator('#alertBanner').boundingBox())!;
    const [read, seen] = await Promise.all(['#readBtn', '#seenBtn'].map(async (id) => (await page.locator(id).boundingBox())!));
    for (const b of [read, seen]) { // both inside the banner, even at 200% zoom
      expect(b.x).toBeGreaterThanOrEqual(banner.x);
      expect(b.x + b.width).toBeLessThanOrEqual(banner.x + banner.width);
    }
    expect(seen.y).toBe(read.y); // on one row: the banner sticks to the top, so a second row could sit under the tab bar
    expect(seen.width).toBeGreaterThanOrEqual(44);
    await page.locator('#settingsBtn').click();
    await page.locator('#set-voice').scrollIntoViewIfNeeded();
    await expect(page.locator('#voiceTry')).toBeVisible();
    await expectSoundLayout(page);
  });
});
