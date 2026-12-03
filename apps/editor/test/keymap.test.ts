/**
 * keyMatches' macOS guarantee: Option+letter arrives as a composed
 * symbol (alt+r = "®", alt+b = "∫"), so alt bindings on plain letters
 * must ALSO match the physical key code — without loosening anything
 * for non-alt bindings.
 */
import { describe, it, expect } from "vitest";
import { bindingClashes, defaultKeymap, keyMatches } from "../src/keymap";

const km = defaultKeymap("qwerty");

describe("keyMatches on macOS alt composition", () => {
  it("alt bindings match the composed character by physical code", () => {
    expect(keyMatches(km["repeatBarlines"], { key: "®", shiftKey: false, altKey: true, code: "KeyR" })).toBe(true);
    expect(keyMatches(km["beam"], { key: "∫", shiftKey: false, altKey: true, code: "KeyB" })).toBe(true);
  });

  it("the plain e.key path still works (Windows/Linux alt+r)", () => {
    expect(keyMatches(km["repeatBarlines"], { key: "r", shiftKey: false, altKey: true, code: "KeyR" })).toBe(true);
  });

  it("the code fallback never fires without alt, or on the wrong key", () => {
    // plain r is REST, not repeat — code must not bypass the alt gate
    expect(keyMatches(km["repeatBarlines"], { key: "r", shiftKey: false, altKey: false, code: "KeyR" })).toBe(false);
    expect(keyMatches(km["rest"], { key: "®", shiftKey: false, altKey: true, code: "KeyR" })).toBe(false);
    expect(keyMatches(km["repeatBarlines"], { key: "†", shiftKey: false, altKey: true, code: "KeyT" })).toBe(false);
  });

  it("alt+b and alt+shift+b are two actions on every keyboard: the code fallback does not let the beam key answer the break key (2026-12-02)", () => {
    const mac = { key: "ı", shiftKey: true, altKey: true, code: "KeyB" }; // Option+Shift+B, composed
    const pc = { key: "B", shiftKey: true, altKey: true, code: "KeyB" };
    for (const e of [mac, pc]) expect([keyMatches(km["beam"], e), keyMatches(km["breakBeam"], e)]).toEqual([false, true]);
    expect(keyMatches(km["breakBeam"], { key: "∫", shiftKey: false, altKey: true, code: "KeyB" })).toBe(false);
  });

  it("non-letter and non-alt bindings are untouched by codes", () => {
    expect(keyMatches(km["staccato"], { key: ",", shiftKey: false, altKey: false, code: "Comma" })).toBe(true);
    expect(keyMatches(km["staccato"], { key: "≤", shiftKey: false, altKey: true, code: "Comma" })).toBe(false);
  });
});

// The user, 2026-11-27: the shortcut editor asks before a key is taken from
// the action that has it ("a warning asking if they really want to unbind
// the current key capability"). Until then it took the key without a word
// and the EARLIER rule went on answering it.
describe("bindingClashes: who already answers a key", () => {
  it("a free key clashes with nothing", () => {
    expect(bindingClashes(km, "tie", { keys: ["F9"] })).toEqual([]); // (it was q until the dashed line took q, 2026-11-27: every letter has a row now)
  });

  it("a key another action has: that action, and what it would be left with — nothing", () => {
    const clash = bindingClashes(km, "tie", { keys: ["k"] });
    expect(clash.map((c) => c.id)).toEqual(["flipPlace"]);
    expect(clash[0]!.left.keys).toEqual([]);
    expect(keyMatches({ ...km["flipPlace"]!, ...clash[0]!.left }, { key: "k", shiftKey: false, altKey: false })).toBe(false); // an action with no key answers none
  });

  it("the modifiers are part of the key: alt+b is the beam's, plain b is not", () => {
    expect(bindingClashes(km, "tie", { keys: ["b"], alt: true }).map((c) => c.id)).toEqual(["beam"]);
    expect(bindingClashes(km, "tie", { keys: ["b"] }).map((c) => c.id)).not.toContain("beam");
  });

  it("an action's own key is no clash, and a locked row is never taken from", () => {
    expect(bindingClashes(km, "tie", { keys: km["tie"]!.keys })).toEqual([]);
    const locked = Object.entries(km).find(([, b]) => b.locked)!;
    expect(bindingClashes(km, "tie", { keys: locked[1].keys }).map((c) => c.id)).not.toContain(locked[0]);
  });

  it("an action with two keys keeps the other — and every action that has the key is named", () => {
    const two = { ...km, twoKeys: { keys: ["q", "w"], label: "two", group: "marks" } }; // w is the ornament's
    const clash = bindingClashes(two, "tie", { keys: ["w"] });
    expect(clash.map((c) => c.id).sort()).toEqual(["ornament", "twoKeys"]);
    expect(clash.find((c) => c.id === "twoKeys")).toEqual({ id: "twoKeys", label: "two", left: { keys: ["q"] } });
  });
});

/**
 * A plugin's key is not in the host's keymap, so the pinned snapshot and
 * `bindingClashes` cannot see a host row that takes it: on 2026-11-27 a
 * new row was put on plain `l`, the lyrics plugin's key, and only that
 * plugin's page check noticed. Every key a built-in plugin contributes is
 * held against every row of both default layouts here.
 */
describe("the host's keys and the built-in plugins' keys", () => {
  it("no row of a default keymap answers a key a built-in plugin contributes", async () => {
    const { BUILTIN_PLUGINS } = await import("../src/host/plugins");
    const taken: string[] = [];
    for (const layout of ["qwerty", "azerty"] as const) {
      const km = defaultKeymap(layout);
      for (const { manifest } of BUILTIN_PLUGINS) {
        for (const kb of manifest.contributes?.keybindings ?? []) {
          const keys = (kb.layouts?.[layout]?.keys ?? kb.keys) as string[];
          const binding = { keys, ...(kb.shift !== undefined ? { shift: kb.shift } : {}), ...(kb.alt !== undefined ? { alt: kb.alt } : {}) };
          for (const clash of bindingClashes(km, `plugin:${manifest.id}`, binding)) taken.push(`${layout}: ${clash.id} answers ${keys.join("/")}, which is ${manifest.id}'s`);
        }
      }
    }
    expect(taken).toEqual([]);
  });
});
