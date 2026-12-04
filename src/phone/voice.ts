// Recorded voice clips, per alert and per Care step, played offline from bundled files. Outside src/core.
// shortcut: no clips are bundled yet, so playClip resolves at once and plays nothing, until the clips exist (4D.2).

/** Plays the clip `id` (an alert class or a Care step) through app.playBuffer, inside app.quiet; resolves when it has
 *  ended, or at once when there is no clip to play. */
export const playClip = async (id: string): Promise<void> => void id;
