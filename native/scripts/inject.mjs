#!/usr/bin/env node
// Runs after every `npx cap copy` and `npx cap sync` (the capacitor:copy:after hook in package.json). It compiles
// bridge.ts to a plain script and adds it to the phone page in the copy of dist/ inside the Android project, so the
// bridge runs before the app's own modules. dist/ and the web app are not touched. A plain external script from the
// page's own origin needs no change to the page's Content-Security-Policy (script-src 'self').
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const TAG = '<script src="/native-bridge.js"></script>';

/** bridge.ts as a classic script: types erased by Node itself (no compiler to install), exports dropped, in a closure. */
export const compile = (ts) => `(() => {\n${stripTypeScriptTypes(ts).replace(/^export /gm, '')}\n})();\n`;

/** The page with the bridge's tag last in its body: a classic script there runs before the deferred module scripts. */
export function tag(html) {
  if (html.includes(TAG)) return html;
  if (!html.includes('</body>')) throw new Error('inject: the phone page has no </body>');
  return html.replace('</body>', `${TAG}\n</body>`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const platform = process.env.CAPACITOR_PLATFORM_NAME ?? 'android';
  if (platform !== 'android') {
    console.log(`inject: nothing to do for ${platform}`);
  } else {
    const web = join(here, '../android/app/src/main/assets/public'), page = join(web, 'src/phone/index.html');
    writeFileSync(join(web, 'native-bridge.js'), compile(readFileSync(join(here, '../bridge.ts'), 'utf8')));
    writeFileSync(page, tag(readFileSync(page, 'utf8')));
    console.log('inject: native-bridge.js added to the phone page of the Android copy');
  }
}
