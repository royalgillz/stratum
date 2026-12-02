import { defineConfig } from '@playwright/test';
import { seenFirstRun } from './e2e/layout.ts';

// Every UI test runs on every viewport below (project UI rule). Chromium emulates all of them.
// Fold 6 sizes are approximate CSS viewports: cover 968 x 2376 px and inner 1856 x 2160 px at a
// device pixel ratio of about 2.6.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}; // no @types/node
const CI = Boolean(env.CI);
const PORT = Number(env.PW_PORT ?? 4173); // parallel worktrees each pass their own PW_PORT
const touch = { hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: 2, // the local preview server occasionally stalls under load; retries are reported as flaky, not hidden
  workers: 4, // more parallel browsers than this overload the local preview server on Windows
  reporter: CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
    trace: 'retain-on-failure',
    navigationTimeout: 20_000,
    serviceWorkers: 'block', // route mocks do not see requests a service worker answers; e2e/offline.spec.ts allows it
    storageState: seenFirstRun(`http://localhost:${PORT}`), // the phone's first-run card is dismissed; e2e/phone.spec.ts shows it
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1920, height: 1080 } } },
    { name: 'laptop', use: { viewport: { width: 1366, height: 768 } } },
    { name: 'tablet', use: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, ...touch } },
    { name: 'phone', use: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, ...touch } },
    { name: 'fold6-cover', use: { viewport: { width: 369, height: 905 }, deviceScaleFactor: 2.625, ...touch } },
    { name: 'fold6-open', use: { viewport: { width: 714, height: 831 }, deviceScaleFactor: 2.6, ...touch } },
    // 200% zoom (or 2x text) on a 390 px phone: the phone app's specs. fan and listen-pause join when wave 3 redraws Listen.
    { name: 'zoom200', testMatch: /(phone|alerts|zoom|care|report|family-board|ledger|relay-phone|robustness)\.spec\.ts$/, use: { viewport: { width: 195, height: 422 }, deviceScaleFactor: 5.25, ...touch } },
  ],
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
