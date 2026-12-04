import { describe, expect, it } from 'vitest';
import { playClip } from './voice.ts';

// The seam Care and the alerts call: whoever bundles the clips keeps it a promise that settles, never a throw.
describe('playClip', () => {
  it('resolves for any clip id, a missing clip included', async () => {
    await expect(playClip('care.step1')).resolves.toBeUndefined();
    await expect(playClip('no-such-clip')).resolves.toBeUndefined();
  });
});
