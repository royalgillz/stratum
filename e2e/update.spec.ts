// No silent updates: a second build served by the same site installs and waits; the phone keeps running the saved
// build, reload after reload, until the user taps Update. Served from dist/ by a small server of this spec's own, so
// the second build can differ (its worker and its phone page) without touching the shared preview server.
import { readFileSync } from 'node:fs';
// @ts-expect-error: no @types/node in this repo; the two calls below are typed by hand
import { createServer } from 'node:http';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectSoundLayout } from './layout.ts';

interface Server { listen(port: number, host: string, ok: () => void): void; address(): { port: number }; close(ok: () => void): void }
type Res = { writeHead(status: number, headers?: Record<string, string>): { end(body?: string | Uint8Array): void } };

test.use({ serviceWorkers: 'allow' });

const TYPE: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
let server: Server, origin = '', next = false;

test.beforeAll(async () => {
  server = createServer((req: { url: string }, res: Res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try {
      let body: string | Uint8Array = readFileSync(join('dist', path.endsWith('/') ? `${path}index.html` : path));
      const text = () => new TextDecoder().decode(body as Uint8Array);
      // The second build: a new worker (its own cache) and a phone page that says which build it is.
      if (next && path === '/sw.js') body = text().replace(/const CACHE = 'stratum-[0-9a-f]+'/, "const CACHE = 'stratum-nextbuild000'");
      if (next && path === '/src/phone/') body = text().replace('<title>STRATUM phone</title>', '<title>STRATUM phone, next build</title>');
      const type = path.endsWith('/') ? 'text/html' : TYPE[path.match(/\.[a-z0-9]+$/)?.[0] ?? ''] ?? 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, 'localhost', ok));
  origin = `http://localhost:${server.address().port}`;
});
test.afterAll(() => new Promise<void>((ok) => server.close(() => ok())));

test('a second build waits: the saved one keeps running until Update is tapped', async ({ page }) => {
  next = false;
  await page.goto(`${origin}/src/phone/`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.appbar').getByText('Ready offline')).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveTitle('STRATUM phone');
  const build = async () => {
    await page.getByRole('button', { name: 'Settings' }).click();
    const v = page.locator('#version');
    await expect(v).toHaveText(/build [0-9a-z]+\. /); // filled once the worker answers
    const id = (await v.textContent())!.match(/build ([0-9a-z]+)\. /)?.[1];
    await page.keyboard.press('Escape');
    return id;
  };
  const first = await build();
  expect(first).toMatch(/^[0-9a-f]{12}$/);

  next = true; // the site now serves a new build
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  const update = page.getByRole('button', { name: 'Update' });
  await expect(update).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#updateBar')).toContainText('New version ready');
  await expectSoundLayout(page);

  // Reloading does not switch: the page still comes from the saved build, and the prompt is still there.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveTitle('STRATUM phone');
  await expect(update).toBeVisible({ timeout: 10_000 });
  expect(await build()).toBe(first);

  await update.click();
  await expect(page).toHaveTitle('STRATUM phone, next build', { timeout: 20_000 });
  await expect(update).toBeHidden();
  expect(await build()).toBe('nextbuild000');
});
