import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { configDefaults, defineConfig, type Plugin } from 'vitest/config';

// Offline: after the build writes dist, list every file in it and write dist/sw.js, whose cache name is a hash of all
// their contents, so each deploy gets a new cache; older ones are deleted, all but the newest.
// No silent switch: a new build installs and waits; it takes over when the page sends 'skip' (the Update button) or,
// as browsers do, once every tab of the old one has closed. Until then every page runs from the active build's cache.
// The browser always fetches sw.js itself, so a changed worker is still trusted: signed releases cover more (8D.5).
// Build only, so dev never registers a worker; every page gets the manifest link and the registration.
function offline(): Plugin {
  let out = '';
  return {
    name: 'stratum-offline',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' }, injectTo: 'head' },
      { tag: 'script', children: "if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');", injectTo: 'body' },
    ],
    async closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'sw.js')
        .map((f) => '/' + relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
      const all = await new Blob([files.join(), ...files.map((f) => readFileSync(join(out, f)) as Uint8Array<ArrayBuffer>)]).arrayBuffer();
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', all))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const urls = files.map((f) => f.replace(/(^|\/)index\.html$/, '$1')); // pages are opened as /src/phone/, not /src/phone/index.html
      writeFileSync(join(out, 'sw.js'), `// Written by vite.config.ts at build time.
const CACHE = 'stratum-${hash.slice(0, 12)}';
const FILES = ${JSON.stringify(urls)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
// Keep the newest older cache too: a page still open on the previous build loads its worklet only when Listen is pressed.
// claim() takes only pages no worker controls yet (a first visit), so its worklet loads offline and later builds wait
// for it too; a page on an older build moves only by the 'skip' below.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys() // oldest first
  .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).slice(0, -1).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
// This build's cache first: caches.match alone searches the oldest cache first, so an older copy would shadow this one.
// ignoreVary: servers send Vary: Origin, and module scripts carry an Origin header that the precache requests did not.
const cached = (r, ignoreSearch) => caches.open(CACHE).then((c) => c.match(r, { ignoreSearch, ignoreVary: true }))
  .then((m) => m || caches.match(r, { ignoreSearch, ignoreVary: true }));
// Every page, script and file of this build comes from its cache, so a changed server cannot change the running app.
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(cached(r, r.mode === 'navigate').then((m) => m || fetch(r)));
});
// 'ready?': true only when every file of this build is in its cache. 'skip': the user tapped Update.
const ready = () => caches.has(CACHE).then((has) => has && caches.open(CACHE)
  .then((c) => Promise.all(FILES.map((f) => c.match(f, { ignoreVary: true })))).then((all) => all.every(Boolean)));
self.addEventListener('message', (e) => {
  if (e.data === 'skip') self.skipWaiting();
  if (e.data === 'ready?') e.waitUntil(ready().then((ok) => e.ports[0]?.postMessage({ ready: ok, build: CACHE.slice(8) })));
});
// "STRATUM is not listening" (src/phone/alerts.ts): a tap brings the phone page back.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((c) => new URL(c.url).pathname.startsWith('/src/phone/'));
    return c ? c.focus() : self.clients.openWindow('/src/phone/');
  }));
});
`);
    },
  };
}

// Multi-page: the home page, the phone page, the District 7 page, its coverage matrix and judge mode.
// The spike pages are served by npm run dev only and never ship.
export default defineConfig({
  plugins: [offline()],
  define: { __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  build: {
    rolldownOptions: {
      input: ['index.html', 'src/phone/index.html', 'src/district/index.html', 'src/district/judge.html', 'src/district/coverage.html'],
    },
  },
  test: {
    exclude: [...configDefaults.exclude, '.*/**', 'e2e/**'], // local hidden folders can hold worktree copies; e2e/ belongs to Playwright
    // The wall-time specs (SCEN-009) run alone, after every other file, so parallel test files do not slow them.
    projects: [
      { extends: true, test: { name: 'unit', exclude: ['**/speed.test.ts'] } },
      { extends: true, test: { name: 'speed', include: ['**/speed.test.ts'], sequence: { groupOrder: 1 } } },
    ],
  },
});
