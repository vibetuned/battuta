/**
 * Crash/close recovery storage: round-trips, and never lets a corrupt
 * blob poison startup.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { saveStoredSession, loadStoredSession, clearStoredSession, restoreCheck, type StoredSession } from "../src/sessionStore";

// node env: a minimal localStorage — with a quota, when a test sets one
const backing = new Map<string, string>();
let quota = Infinity;
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => backing.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (v.length > quota) throw new DOMException("exceeded the quota", "QuotaExceededError");
    backing.set(k, v);
  },
  removeItem: (k: string) => void backing.delete(k),
};

beforeEach(() => {
  backing.clear();
  quota = Infinity;
});

const session: StoredSession = {
  docs: [
    { name: "sonata", path: "/scores/sonata.mei", xml: "<mei/>", dirty: true },
    { name: "untitled-1", xml: "<mei/>", dirty: false },
  ],
  active: 1,
};

describe("session store", () => {
  it("round-trips docs, paths, dirty flags, and the active index", () => {
    saveStoredSession(session);
    expect(loadStoredSession()).toEqual(session);
  });

  it("clear removes it", () => {
    saveStoredSession(session);
    clearStoredSession();
    expect(loadStoredSession()).toBe(null);
  });

  it("returns null when nothing is stored", () => {
    expect(loadStoredSession()).toBe(null);
  });

  it("rejects corrupt or wrong-shape blobs instead of throwing", () => {
    backing.set("battuta.session.v1", "{not json");
    expect(loadStoredSession()).toBe(null);
    backing.set("battuta.session.v1", JSON.stringify({ docs: [{ name: 1, xml: 2 }], active: 0 }));
    expect(loadStoredSession()).toBe(null);
    backing.set("battuta.session.v1", JSON.stringify({ docs: "nope", active: 0 }));
    expect(loadStoredSession()).toBe(null);
  });

  // Phase 12, slice 4.
  it("keeps the file's time on disk with a document, and reads a session stored without one", () => {
    const withTime: StoredSession = { docs: [{ name: "sonata", path: "/scores/sonata.mei", xml: "<mei/>", dirty: false, mtime: 1700000000123 }], active: 0 };
    saveStoredSession(withTime);
    expect(loadStoredSession()).toEqual(withTime);
    saveStoredSession(session); // as 1.3.0 wrote it: no mtime
    expect(loadStoredSession()?.docs[0]?.mtime).toBeUndefined();
    backing.set("battuta.session.v1", JSON.stringify({ docs: [{ name: "x", xml: "<mei/>", dirty: false, mtime: "soon" }], active: 0 }));
    expect(loadStoredSession()).toBe(null); // a time that is not a number is a wrong shape
  });

  it("says whether the session was stored: a refusal is the caller's to report, and the last good one stays", () => {
    expect(saveStoredSession(session)).toBe(true);
    quota = 10;
    expect(saveStoredSession({ docs: [{ name: "big", xml: "<mei>…</mei>", dirty: true }], active: 0 })).toBe(false);
    expect(loadStoredSession()).toEqual(session);
  });
});

describe("what a restored tab owes its file", () => {
  it("nothing when the file is as the tab last read or wrote it", () => {
    expect(restoreCheck({ dirty: false, mtime: 5 }, 5)).toBe("same");
    expect(restoreCheck({ dirty: true, mtime: 5 }, 5)).toBe("same");
  });

  it("a clean tab takes the file's new content; a tab with unsaved changes asks", () => {
    expect(restoreCheck({ dirty: false, mtime: 5 }, 9)).toBe("reload");
    expect(restoreCheck({ dirty: true, mtime: 5 }, 9)).toBe("ask");
    // an OLDER file is a change too (a checkout, a restored backup)
    expect(restoreCheck({ dirty: false, mtime: 5 }, 2)).toBe("reload");
  });

  it("a file that is gone leaves the tab as the only copy", () => {
    expect(restoreCheck({ dirty: false, mtime: 5 }, null)).toBe("missing");
  });

  it("a session stored before the time was kept cannot tell", () => {
    expect(restoreCheck({ dirty: true }, 9)).toBe("unknown");
    expect(restoreCheck({ dirty: false }, null)).toBe("missing");
  });
});
