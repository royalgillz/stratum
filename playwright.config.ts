import { defineConfig, devices } from '@playwright/test';
import { started } from './e2e/layout.ts';

// Every UI test runs on every viewport below (project UI rule). Chromium emulates the first seven; the last three run
// WebKit at iPhone and iPad sizes. Fold 6 sizes are approximate CSS viewports: cover 968 x 2376 px and inner
// 1856 x 2160 px at a device pixel ratio of about 2.6.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}; // no @types/node
const CI = Boolean(env.CI);
const PORT = Number(env.PW_PORT ?? 4173); // parallel worktrees each pass their own PW_PORT
const touch = { hasTouch: true, isMobile: true };
// The fake microphone flags exist only in Chromium; the WebKit projects get none (specs use fakeMic from e2e/layout.ts).
const chromium = { browserName: 'chromium' as const, launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } };
// Safari's engine, not Mobile Safari: no Silent switch, no real audio route, no vibration. WebKit on Windows is slower
// than the Chromium the budgets were set for (a full run had 11 page loads over 20 s), so these projects get 120 s a
// test and 60 s a page load.
const webkit = { browserName: 'webkit' as const, navigationTimeout: 60_000 };

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: 2, // the local preview server occasionally stalls under load; retries are reported as flaky, not hidden
  workers: 4, // more parallel browsers than this overload the local preview server on Windows
  reporter: CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    permissions: ['microphone'],
    trace: 'retain-on-failure',
    navigationTimeout: 20_000,
    serviceWorkers: 'block', // route mocks do not see requests a service worker answers; e2e/offline.spec.ts allows it
    storageState: started(`http://localhost:${PORT}`), // the first-run card dismissed, setup done, the Hollow, English (e2e/layout.ts); shell.spec.ts shows the card
  },
  projects: [
    { name: 'desktop', use: { ...chromium, viewport: { width: 1920, height: 1080 } } },
    { name: 'laptop', use: { ...chromium, viewport: { width: 1366, height: 768 } } },
    { name: 'tablet', use: { ...chromium, viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, ...touch } },
    { name: 'phone', use: { ...chromium, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, ...touch } },
    { name: 'fold6-cover', use: { ...chromium, viewport: { width: 369, height: 905 }, deviceScaleFactor: 2.625, ...touch } },
    { name: 'fold6-open', use: { ...chromium, viewport: { width: 714, height: 831 }, deviceScaleFactor: 2.6, ...touch } },
    // 200% zoom (or 2x text) on a 390 px phone: the phone app's specs, by file name (each name ends at the slash).
    { name: 'zoom200', testMatch: /[\\/](shell|listen|setup|profile|i18n|mains|voice|iphone|alerts|zoom|care|report|family-board|ledger|relay-phone|robustness|self-hear|wipe|retention|fan|listen-pause|pocket|codes)\.spec\.ts$/, use: { ...chromium, viewport: { width: 195, height: 422 }, deviceScaleFactor: 5.25, ...touch } },
    { name: 'iphone', timeout: 120_000, use: { ...devices['iPhone 17'], ...webkit } }, // 402 x 681
    { name: 'iphone-se', timeout: 120_000, use: { ...devices['iPhone SE (3rd gen)'], ...webkit } }, // 375 x 667, the shortest common screen
    { name: 'ipad', timeout: 120_000, use: { ...devices['iPad Mini'], ...webkit } }, // 768 x 1024
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
