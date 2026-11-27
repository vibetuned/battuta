/**
 * The part of core the editor does not need to START with.
 *
 * `@battuta/core/rare` holds the commands few sessions ever run — the
 * ossia, cross-staff notes, the bracket, a line from note to note, a tie
 * or an arpeggio between voices, an ornament's accidental, a fermata over
 * a barline, a barline or a clef inside a measure, editorial parentheses,
 * the repair for marks that name no note. They are loaded by a dynamic
 * import, so they are a chunk of their own and not part of the startup
 * bundle (the user, 2026-11-27: "lazy load please" — it stood at 497 of
 * its 500 kB).
 *
 * The App asks for the chunk as soon as it has mounted, so it is there
 * long before a hand reaches one of these keys. The session's methods
 * stay synchronous — they call `rare()`, which throws while it is not
 * there — so a command is still one call and one undo step, and a key
 * pressed before the chunk has arrived is REFUSED with a notice, not kept
 * to run later: by then the caret may be somewhere else.
 *
 * A chunk that could not be fetched is asked for again by the next key
 * that needs it, and that key's notice says it could not be loaded — not
 * that it is "still loading", which would never come true. Asking again
 * does not always help: Chromium keeps a module that failed to load for
 * as long as the page lives and never sends a second request (seen in
 * spikes/verify-rare.mjs), so the notice also says what does — save, and
 * reload the editor.
 */
type Rare = typeof import("@battuta/core/rare");

let loaded: Rare | null = null;
let loading: Promise<Rare | null> | null = null;
/** Why the last try to load the chunk failed; null while none has. */
let failed: string | null = null;
const waiting = new Set<() => void>();

/** The commands, once loaded. Throws before — and asks for the chunk again when the last try failed. */
export function rare(): Rare {
  if (loaded) return loaded;
  if (failed === null) throw new Error("this command is still loading — press it again in a moment");
  const why = failed;
  void loadRare();
  throw new Error(`this command could not be loaded (${why}) — press the key once more; if it still fails, save your work and reload the editor`);
}

export const rareReady = (): boolean => loaded !== null;

/** Load the chunk (once; again after a try that failed). Never rejects: null says it is not there. */
export function loadRare(): Promise<Rare | null> {
  return (loading ??= import("@battuta/core/rare").then(
    (m) => {
      installRare(m);
      return m;
    },
    (err: unknown) => {
      loading = null;
      failed = err instanceof Error ? err.message : String(err);
      return null;
    },
  ));
}

/** Put the commands in place — what `loadRare` does when the chunk arrives, and what a test does at once. */
export function installRare(m: Rare): void {
  loaded = m;
  failed = null;
  for (const tell of [...waiting]) tell();
}

/** Be told when the commands arrive (a component that draws with them). Returns the way to stop listening. */
export function onRare(tell: () => void): () => void {
  waiting.add(tell);
  return () => waiting.delete(tell);
}
