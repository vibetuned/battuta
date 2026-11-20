/**
 * The shell's content security policy (phase 12, slice 5) lives in the
 * three DESKTOP configurations — Tauri merges `tauri.<os>.conf.json` over
 * `tauri.conf.json` — so that the tablets, whose WebViews it was not tried
 * in, keep the shared file's `csp: null`. Three copies of one text: this
 * holds them to being one text, and to forbidding what the policy is for.
 * (That it is IN FORCE in a built shell is `spikes/verify-tauri.sh`, probe9.)
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SHELL = join(dirname(fileURLToPath(import.meta.url)), "../src-tauri");
const read = (name: string): { app?: { security?: { csp?: Record<string, string> | null; devCsp?: string; dangerousDisableAssetCspModification?: string[] } } } => JSON.parse(readFileSync(join(SHELL, name), "utf8"));
const DESKTOPS = ["tauri.macos.conf.json", "tauri.linux.conf.json", "tauri.windows.conf.json"];

describe("the shell's content security policy", () => {
  it("is one text in the three desktop configurations", () => {
    const [first, ...rest] = DESKTOPS.map((f) => JSON.stringify(read(f).app?.security));
    expect(first).toBeDefined();
    for (const other of rest) expect(other).toBe(first);
  });

  it("lets the page run its own scripts and WebAssembly, and nothing written into it", () => {
    const csp = read(DESKTOPS[0]!).app!.security!.csp!;
    expect(csp["default-src"]).toBe("'self'");
    const scripts = csp["script-src"]!.split(/\s+/);
    expect(scripts).toEqual(expect.arrayContaining(["'self'", "'wasm-unsafe-eval'"])); // Verovio is WebAssembly
    for (const never of ["'unsafe-inline'", "'unsafe-eval'", "*", "data:", "http:", "https:"]) expect(scripts).not.toContain(never);
    expect(csp["object-src"]).toBe("'none'");
    expect(csp["connect-src"]).toContain("ipc:"); // the shell's own bridge
    for (const [directive, value] of Object.entries(csp)) expect(value, directive).not.toMatch(/https?:\/\/(?!ipc\.localhost)/); // nothing off the machine
  });

  it("is the desktop's: the shared configuration and the tablets' keep none", () => {
    expect(read("tauri.conf.json").app?.security?.csp).toBeNull();
    for (const tablet of ["tauri.ios.conf.json", "tauri.android.conf.json"]) {
      if (existsSync(join(SHELL, tablet))) expect(read(tablet).app?.security?.csp ?? null, tablet).toBeNull();
    }
  });
});
