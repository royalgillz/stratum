// The build's security steps (vite.config.ts): the CSP each page gets, and ggwave without string-built functions,
// run here in Node with Function taken away, through a full sound loop.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createDecoder, encode, TYPES } from '../src/core/packet/codec.ts';
import { deriveKeys, publicKeys, type KeySet } from '../src/core/packet/keys.ts';
import { createModem } from '../src/audio/modem.ts';
import { csp, FIELD_ALIAS, FIELD_PUBLIC, patchGgwave } from '../vite.config.ts';

describe('csp', () => {
  it('allows each inline script and style block by its hash, and nothing else inline', async () => {
    const html = `<head><style>p{color:red}</style></head><body><script>run()</script><script type="module" src="/a.js"></script></body>`;
    const p = await csp(html);
    const hash = async (s: string) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}'`;
    expect(p).toBe([
      "default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${await hash('run()')}`, `style-src 'self' ${await hash('p{color:red}')}`,
      "connect-src 'self' data:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
    ].join('; '));
    expect(await csp('<body></body>')).toContain("script-src 'self' 'wasm-unsafe-eval'; style-src 'self';");
  });
});

describe('patchGgwave', () => {
  const src = readFileSync('public/vendor/ggwave/ggwave.js', 'utf8');

  it('removes both string-built functions and fails loudly on a changed library', () => {
    const out = patchGgwave(src);
    expect(out).not.toMatch(/new Function|new_\(Function/);
    expect(() => patchGgwave(out)).toThrow(/ggwave\.js changed/);
  });

  it('still carries a 25-byte packet through ggwave with Function unavailable', async () => {
    // As the browser under the CSP: any Function(...) call inside ggwave throws.
    const node = (globalThis as any).process, file = new URL('../public/vendor/ggwave/ggwave.js', import.meta.url);
    const mod = { exports: {} as unknown };
    const blocked = () => { throw new EvalError('blocked by the CSP'); };
    new Function('require', 'module', 'exports', '__dirname', '__filename', 'Function', patchGgwave(src))(
      node.getBuiltinModule('module').createRequire(file), mod, mod.exports, '.', file.pathname, blocked);
    (globalThis as any).ggwave_factory = mod.exports;
    const fam = (await deriveKeys('abandon ability able about above absent', 'family')) as KeySet;
    const bytes = await encode(fam, { type: TYPES.OK, minute: Math.floor(Date.now() / 60000), nonce: 77, hops: 3, payload: { member: 9, code: 0, level: 5, sector: 2, flags: 1, value: 0 } });
    const modem = await createModem(48000);
    const sound = modem.encode(bytes), padded = new Float32Array(sound.length + 48000), heard: Uint8Array[] = [];
    padded.set(sound, 24000);
    for (let i = 0; i < padded.length; i += 128) heard.push(...modem.receive(padded.subarray(i, i + 128)));
    expect(heard).toHaveLength(1);
    expect(await createDecoder([fam], await publicKeys())(heard[0], Date.now())).toMatchObject({ type: TYPES.OK, payload: { member: 9, level: 5, sector: 2 } });
  }, 30_000);
});

describe('the field build', () => {
  it('gives the phone string layer a Hollow catalogue with no strings in it', async () => {
    const imported = readFileSync('src/phone/i18n.ts', 'utf8').match(/import HOLLOW from '([^']+)'/)![1];
    expect(FIELD_ALIAS.find.test(imported)).toBe(true);
    expect(FIELD_ALIAS.replacement.replaceAll('\\', '/')).toMatch(/src\/phone\/i18n\/hollow\.field\.ts$/);
    expect((await import('../src/phone/i18n/hollow.field.ts')).default).toEqual({});
    expect(Object.keys((await import('../src/phone/i18n/hollow.ts')).default).length).toBeGreaterThan(0); // what it leaves out
  });

  it('copies every file its pages and its neutral name and icon need, and both manifests are neutral (D-19)', () => {
    for (const f of FIELD_PUBLIC) expect(existsSync(`public/${f}`), f).toBe(true);
    const field = JSON.parse(readFileSync('public/manifest-field.webmanifest', 'utf8')), neutral = JSON.parse(readFileSync('public/manifest-neutral.webmanifest', 'utf8'));
    expect(JSON.stringify(field)).not.toMatch(/grid|cut|Hollow/i);
    expect([neutral.name, neutral.short_name, neutral.description]).toEqual(['Tones', 'Tones', undefined]); // nothing says what it is
    for (const i of neutral.icons) expect(FIELD_PUBLIC).toContain(i.src.slice(1));
  });
});
