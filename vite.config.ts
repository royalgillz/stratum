import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { configDefaults, defineConfig, type Plugin } from 'vitest/config';

const sha256 = async (s: string) =>
  `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}'`;

/** The Content-Security-Policy for a built page. Inline scripts and style blocks are allowed by their own hashes, so the
 *  service-worker registration line (and any inline style block a page keeps) runs and nothing injected does.
 *  Exceptions, each one needed:
 *  - script-src 'wasm-unsafe-eval': ggwave runs as WebAssembly.
 *  - connect-src data: ggwave fetches its own wasm from a data: URL first (and decodes it by hand if that fails).
 *  A meta tag cannot set frame-ancestors or report-uri; those need a response header. */
export async function csp(html: string) {
  const hashes = async (re: RegExp) => [...new Set(await Promise.all([...html.matchAll(re)].map((m) => sha256(m[1]))))].join(' ');
  const scripts = await hashes(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g), styles = await hashes(/<style[^>]*>([\s\S]*?)<\/style>/g);
  return [
    "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval'${scripts && ` ${scripts}`}`, `style-src 'self'${styles && ` ${styles}`}`,
    "connect-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
}

// ggwave's embind builds two kinds of function from strings at start-up (named wrappers, and an invoker per bound C++
// function), which a CSP without 'unsafe-eval' blocks. The built copy gets both as closures that do the same, as
// Emscripten itself builds them with DYNAMIC_EXECUTION=0; the vendored file stays as shipped (scripts/build.test.ts
// runs the patched copy with Function removed).
const EVAL_FREE: [RegExp, string][] = [
  [/function createNamedFunction\(name,body\)\{[^}]*?new Function\([\s\S]*?\)\(body\)\}/g,
    'function createNamedFunction(name,body){var f=function(){"use strict";return body.apply(this,arguments)};Object.defineProperty(f,"name",{value:makeLegalFunctionName(name)});return f}'],
  [/function craftInvokerFunction\(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc\)\{[\s\S]*?var invokerFunction=new_\(Function,args1\)\.apply\(null,args2\);return invokerFunction\}/g,
    `function craftInvokerFunction(humanName,argTypes,classType,cppInvokerFunc,cppTargetFunc){var argCount=argTypes.length;
if(argCount<2){throwBindingError("argTypes array size mismatch! Must at least get return value and 'this' types!")}
var isClassMethodFunc=argTypes[1]!==null&&classType!==null,needsDestructorStack=false,off=isClassMethodFunc?0:1,returns=argTypes[0].name!=="void";
for(var i=1;i<argTypes.length;++i){if(argTypes[i]!==null&&argTypes[i].destructorFunction===undefined){needsDestructorStack=true;break}}
return createNamedFunction(humanName,function(){
if(arguments.length!==argCount-2){throwBindingError("function "+humanName+" called with "+arguments.length+" arguments, expected "+(argCount-2)+" args!")}
var destructors=needsDestructorStack?[]:null,wired=[cppTargetFunc];
if(isClassMethodFunc)wired.push(argTypes[1].toWireType(destructors,this));
for(var i=0;i<argCount-2;++i)wired.push(argTypes[i+2].toWireType(destructors,arguments[i]));
var rv=cppInvokerFunc.apply(null,wired);
if(needsDestructorStack){runDestructors(destructors)}else{for(var i=isClassMethodFunc?1:2;i<argTypes.length;++i){if(argTypes[i].destructorFunction!==null)argTypes[i].destructorFunction(wired[i-off])}}
if(returns)return argTypes[0].fromWireType(rv)})}`],
];
/** ggwave.js without its two string-built functions; throws if the source no longer has each exactly once. */
export function patchGgwave(src: string) {
  for (const [re, fn] of EVAL_FREE) {
    if ((src.match(re) ?? []).length !== 1) throw new Error(`vite.config.ts: ggwave.js changed; check ${re.source.slice(9, 30)} before building`);
    src = src.replace(re, () => fn);
  }
  return src;
}

// Offline: after the build writes dist, list every file in it and write dist/sw.js, whose cache name is a hash of all
// their contents, so each deploy gets a new cache; older ones are deleted, all but the newest.
// No silent switch: a new build installs and waits; it takes over when the page sends 'skip' (the Update button) or,
// as browsers do, once every tab of the old one has closed. Until then every page runs from the active build's cache.
// The browser always fetches sw.js itself, so a changed worker is still trusted: signed releases cover more (8D.5).
// Build only, so dev never registers a worker; every page gets the manifest link, the registration and its CSP.
// The field build links its own manifest and copies only FIELD_PUBLIC from public/ (it has no copy of the rest).
function offline(field: boolean): Plugin {
  let out = '';
  return {
    name: 'stratum-offline',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: field ? '/manifest-field.webmanifest' : '/manifest.webmanifest' }, injectTo: 'head' },
      { tag: 'script', children: "if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');", injectTo: 'body' },
    ],
    async closeBundle() {
      if (field) for (const f of FIELD_PUBLIC) cpSync(join('public', f), join(out, f), { recursive: true });
      const gg = join(out, 'vendor/ggwave/ggwave.js');
      writeFileSync(gg, patchGgwave(readFileSync(gg, 'utf8')));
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
// 'ready?': true only when every file of this build is in its cache; if some are gone (site data cleared, storage
// pressure), they are fetched again while the page is open online. 'skip': the user tapped Update.
const ready = () => caches.has(CACHE).then((has) => has && caches.open(CACHE)
  .then((c) => Promise.all(FILES.map((f) => c.match(f, { ignoreVary: true })))).then((all) => all.every(Boolean)));
self.addEventListener('message', (e) => {
  if (e.data === 'skip') self.skipWaiting();
  if (e.data === 'ready?') e.waitUntil(ready().then((ok) => {
    e.ports[0]?.postMessage({ ready: ok, build: CACHE.slice(8) });
    if (!ok) return caches.open(CACHE).then((c) => c.addAll(FILES)).catch(() => {});
  }));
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

/** The CSP meta tag, first in every built page's head; computed after every other tag is in place. */
const policy = (): Plugin => ({
  name: 'stratum-csp',
  apply: 'build',
  transformIndexHtml: { order: 'post', handler: async (html) => html.replace(/<head>/, `<head>\n  <meta http-equiv="Content-Security-Policy" content="${await csp(html)}" />`) },
});

/** The field build (--mode field) loads no Hollow-only strings: the phone's string layer imports ./i18n/hollow.ts, and
 *  this alias gives it hollow.field.ts, which holds none (src/phone/i18n/hollow.ts). */
export const FIELD_ALIAS = { find: /^\.\/i18n\/hollow\.ts$/, replacement: resolve('src/phone/i18n/hollow.field.ts') };

/** The field build's pages (D-18): the phone app, the staff board and the trainer demo; no home page, District 7, judge
 *  mode, coverage matrix or spike page. */
export const FIELD_PAGES = ['src/phone/index.html', 'src/board/index.html', 'src/board/trainer.html'];
/** What the field build copies from public/: what its pages load, and the neutral name and icon a user can choose
 *  (D-19; phone.ts swaps the links). Not the evidence files (the phone bundles the one it shows), the home page's QR
 *  code or the web manifest. */
export const FIELD_PUBLIC = ['vendor/ggwave', 'fonts', 'mark.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'manifest-field.webmanifest',
  'manifest-neutral.webmanifest', 'neutral-180.png', 'neutral-192.png', 'neutral-512.png', 'voice'];

// Multi-page: the home page, the phone page, the District 7 page, its coverage matrix, judge mode, the staff board and
// the trainer demo; npm run build:field (--mode field) builds FIELD_PAGES only, into dist-field. npm run build:ft19
// (--mode ft19) builds FIELD_PAGES into dist-ft19 with the default profile, so the Hollow and shelter mode both run:
// FT-19's test build, the only one that sets __SEND_V4__ (packet v4 sending), served at its own address and never
// linked from the live site (D-38). The spike pages are served by npm run dev only and never ship.
export default defineConfig(({ mode }) => ({
  plugins: [offline(mode === 'field'), policy()],
  resolve: { alias: mode === 'field' ? [FIELD_ALIAS] : [] },
  define: {
    __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version),
    __SEND_V4__: JSON.stringify(mode === 'ft19'), // false in npm run build and build:field, and in every test run
  },
  build: {
    ...(mode === 'field' && { outDir: 'dist-field', copyPublicDir: false }),
    ...(mode === 'ft19' && { outDir: 'dist-ft19' }),
    rolldownOptions: {
      input: mode === 'field' || mode === 'ft19' ? FIELD_PAGES : ['index.html', 'src/district/index.html', 'src/district/judge.html', 'src/district/coverage.html', ...FIELD_PAGES],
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
}));
