/**
 * The commands few sessions run load AFTER the editor has started
 * (`@battuta/core/rare`, through src/rare.ts): they are a chunk of their
 * own only as long as nothing the editor starts with imports one of them
 * by name. The build's budget check fails when that breaks; this fails
 * sooner, without a build, and says which name and which file.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as rareCommands from "@battuta/core/rare";
import * as core from "@battuta/core";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "../src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
const RARE = Object.keys(rareCommands);

describe("the part of core that loads after startup", () => {
  it("is a real part of core: every one of its commands is also in the main entry, and it is not empty", () => {
    expect(RARE.length).toBeGreaterThan(10);
    for (const name of RARE) expect(name in core, `${name} is exported by @battuta/core`).toBe(true);
  });

  it("no file of the editor imports one of them by name from @battuta/core — only src/rare.ts reaches them, and only when asked", () => {
    const wrong: string[] = [];
    for (const file of files(src)) {
      const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
      for (const m of text.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"@battuta\/core"/g)) {
        if (m[1]) continue; // a type-only import is erased
        for (const item of m[2]!.split(",").map((x) => x.trim()).filter(Boolean)) {
          if (item.startsWith("type ")) continue;
          const name = item.split(/\s+as\s+/)[0]!;
          if (RARE.includes(name)) wrong.push(`${relative(src, file)} imports ${name}`);
        }
      }
      if (/from\s+"@battuta\/core\/rare"/.test(text.replace(/import\s*\(\s*"@battuta\/core\/rare"\s*\)/g, "").replace(/typeof import\("@battuta\/core\/rare"\)/g, ""))) wrong.push(`${relative(src, file)} imports @battuta/core/rare statically`);
    }
    expect(wrong).toEqual([]);
  });
});
