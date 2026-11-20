/**
 * Crash/close recovery: the open tabs, serialized whole (MEI text,
 * names, disk paths, dirty flags), in one localStorage blob. The app
 * writes it debounced after every edit and once more on beforeunload;
 * on a fresh start the tabs come back exactly as they were — most
 * valuable in the shell, where closing the window is habitual, but the
 * browser build recovers the same way.
 */

export interface StoredDoc {
  name: string;
  path?: string;
  xml: string;
  dirty: boolean;
  /** The file's time on disk when this tab last read or wrote it (the
   * shell's `file_mtime`, ms). Phase 12: without it a restored tab had no
   * way to know its file had changed while battuta was closed, and saved
   * over the newer file unasked. Absent in a session 1.3.0 stored. */
  mtime?: number;
}

export interface StoredSession {
  docs: StoredDoc[];
  active: number;
}

const STORE = "battuta.session.v1";

/** Store the session; false when the storage refused it (its quota, or no
 * storage at all) — the previous blob then stays, and the caller says so:
 * a refusal swallowed here once meant a large score was simply not
 * recovered after a close, with nothing ever said. */
export function saveStoredSession(s: StoredSession): boolean {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (!Array.isArray(s.docs) || s.docs.some((d) => typeof d.xml !== "string" || typeof d.name !== "string" || (d.mtime !== undefined && typeof d.mtime !== "number"))) return null;
    return s;
  } catch {
    return null;
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(STORE);
  } catch {
    /* ignore */
  }
}

/**
 * What a restored tab owes its file, from the time the tab last knew
 * (`mtime`) and the file's time now (`onDisk`, null when it is gone):
 *  - `same`     nothing: the file is as the tab left it;
 *  - `reload`   the file changed and the tab has nothing unsaved — it takes
 *               the file's content, without a question (nothing to lose);
 *  - `ask`      the file changed AND the tab has unsaved changes: the user
 *               chooses, at restore (the user, 2026-11-20);
 *  - `missing`  the file is gone: the tab is the only copy;
 *  - `unknown`  a session stored before the time was kept.
 * Any difference is a change — an older file too (a checkout, a backup).
 */
export type RestoreCheck = "same" | "reload" | "ask" | "missing" | "unknown";
export function restoreCheck(doc: { dirty: boolean; mtime?: number }, onDisk: number | null): RestoreCheck {
  if (onDisk === null) return "missing";
  if (doc.mtime === undefined) return "unknown";
  if (doc.mtime === onDisk) return "same";
  return doc.dirty ? "ask" : "reload";
}
