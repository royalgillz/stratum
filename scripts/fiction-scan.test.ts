// The fiction scan on throwaway folders: a story word in a served text file is found, code and plain English are not.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script, no type declarations
import { scan } from './fiction-scan.mjs';

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));
function folder(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'stratum-field-'));
  made.push(dir);
  for (const [f, s] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), s);
  }
  return dir;
}

describe('fiction-scan', () => {
  it('passes a build with no story word, whatever the code calls its profiles', () => {
    expect(scan(folder({ 'index.html': '<title>STRATUM</title>', 'assets/a.js': 'const p={hollow:1,shelter:2};"a hollow pipe"', 'icon.png': 'Hollow' }))).toEqual([]);
  });

  it('finds each story word in a page, a script, a style or a manifest, with the text around it', () => {
    const found: string[] = scan(folder({
      'src/phone/index.html': '<p>The Hollow is a test city</p>',
      'assets/b.js': 'x="District 7";y="Try judge mode";z="/src/district/judge.html";w="Ana Reyes";v="Directorate"',
      'm.webmanifest': '{"name":"Ana\'s phone"}',
    }));
    expect(found.map((l) => l.split(':')[0]).sort()).toEqual(['assets/b.js', 'assets/b.js', 'assets/b.js', 'assets/b.js', 'assets/b.js', 'm.webmanifest', 'src/phone/index.html']);
    expect(found).toContain('src/phone/index.html: "Hollow" in "<p>The Hollow is a test city</p>"');
  });
});
