// The send path: every message this phone sends of its own goes through send(), so how a send is played, reported and
// checked lives in one place. Screens keep their own words. Outside src/core.
import { encode } from '../core/packet/codec.ts';
import { publicKeys } from '../core/packet/keys.ts';
import { app } from './app.ts';
import type { message } from './codebook.ts';

/** What goes on air: the key set and the packet fields (codebook.ts `message`). */
export type Outgoing = ReturnType<typeof message>;

/** Encodes `m` for this minute with a fresh nonce and 3 hops, calls `playing` just before the sound starts, and
 *  resolves with the bytes once the sound has finished (then emits `sent`). `unlock`: the sound started inside the
 *  user's tap (iOS Safari allows it only there). Rejects when the family key is gone or sound cannot play. */
export async function send(m: Outgoing, { unlock, playing }: { unlock?: Promise<unknown>; playing?: () => void } = {}) {
  const keys = m.keys === 'public' ? await publicKeys() : app.family;
  if (!keys) throw new Error('you left the family. Join it again on the Family tab.');
  const bytes = await encode(keys, { type: m.type, minute: Math.floor(Date.now() / 60000), nonce: app.nonce(), hops: 3, payload: m.payload });
  playing?.();
  await (unlock ?? app.audio()); // rejects after 5 s if sound is blocked
  await app.send(bytes);
  app.emit('sent', { bytes, at: Date.now() });
  return bytes;
}
