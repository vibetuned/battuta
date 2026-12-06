/**
 * What the render worker draws depends on the call alone
 * (src/render/verovioOptions.ts).
 *
 * One toolkit draws tiles, pages and timemaps in turn, and Verovio's
 * setOptions MERGES: an option a call does not name keeps the value an
 * earlier call gave it. Until 2026-12-06 a row's forced staff spacing stayed
 * in the toolkit that way — the page view took the gap between its staves
 * from the last tiles drawn (the SVG pages export is the same call), and a
 * row of the edit view could grow after an edit in it.
 *
 * The promise, against the REAL toolkit and the worker's own option code:
 * whatever the worker did before, a call gives the drawing — and leaves the
 * toolkit with the options — that the same call gives as the worker's first.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { NEUTRAL, PAGE_OPTIONS, TILE_OPTIONS, renderModes, type RenderModes } from "../src/render/verovioOptions";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../src/render");

/** The toolkit's calls this test needs beyond the host's (src/types/verovio.d.ts). */
type Toolkit = VerovioToolkit & { getOptions(): Record<string, unknown>; resetXmlIdSeed(seed: number): void };

const measure = (n: number, attrs = "") =>
  `<measure xml:id="m${n}" n="${n}"${attrs}>` +
  `<staff n="1"><layer n="1"><note xml:id="u${n}a" pname="c" oct="4" dur="2"/><note xml:id="u${n}b" pname="g" oct="5" dur="2"/></layer></staff>` +
  `<staff n="2"><layer n="1"><note xml:id="l${n}a" pname="e" oct="4" dur="2"/><note xml:id="l${n}b" pname="c" oct="2" dur="2"/></layer></staff>` +
  `<dynam staff="1" place="below" startid="#u${n}a">mf</dynam></measure>`;
const score = (body: string, foot = "") =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">` +
  `<meiHead><fileDesc><titleStmt><title>Two staves</title><composer>Nobody</composer></titleStmt><pubStmt/></fileDesc></meiHead>` +
  `<music><body><mdiv><score><scoreDef meter.count="4" meter.unit="4">${foot}<staffGrp symbol="brace" bar.thru="true">` +
  `<staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>` +
  `${body}</score></mdiv></body></music></mei>`;
const MEASURES = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => measure(n, n === 4 ? ' right="rptend"' : ""));
/** What the page view and the tiles draw. */
const SCORE = score(`<section>${MEASURES.join("")}</section>`);
/** The same with a footnote, which is what turns the page's footer on. */
const FOOTNOTED = score(`<section>${MEASURES.join("")}</section>`, `<pgFoot><rend halign="left">A note at the foot.</rend></pgFoot>`);
/** What the session writes for the player when the score repeats (serializeForPlayback): segments under an <expansion>. */
const PLAYBACK = score(
  `<section xml:id="btexp-top"><expansion xml:id="btexp" plist="#s1 #s1 #s2"/>` +
    `<section xml:id="s1">${MEASURES.slice(0, 4).join("")}</section><section xml:id="s2">${MEASURES.slice(4).join("")}</section></section>`,
);
/** The page view's overrides on a phone (App.tsx, narrowPageOptions, for a 390 px screen). */
const PHONE = JSON.stringify({ pageWidth: 975, pageMarginLeft: 50, pageMarginRight: 50, adjustPageHeight: true });

/** One call as the worker makes it: the options through the module, then the load and the drawing. */
interface Call {
  name: string;
  run(toolkit: Toolkit, modes: RenderModes): string;
}
const draw = (toolkit: Toolkit, xml: string): string => {
  toolkit.resetXmlIdSeed(1); // the ids Verovio makes up are random otherwise, and no two drawings would compare
  if (!toolkit.loadData(xml)) throw new Error("verovio refused the score");
  return Array.from({ length: toolkit.getPageCount() }, (_, i) => toolkit.renderToSVG(i + 1)).join("\n");
};
const CALLS: Call[] = [
  { name: "a tile", run: (t, m) => (m.tile(), draw(t, SCORE)) },
  // What rows passed until 2026-12-06 (they write their spacing in the tile's text now, and no caller overrides a tile's options): the way in is still in the worker, and stays held to the rule.
  { name: "a tile with an override of its caller's", run: (t, m) => (m.tile(JSON.stringify({ spacingStaff: 30 })), draw(t, SCORE)) },
  { name: "the pages", run: (t, m) => (m.page(SCORE), draw(t, SCORE)) },
  { name: "the pages of a score with a footnote", run: (t, m) => (m.page(FOOTNOTED), draw(t, FOOTNOTED)) },
  { name: "the pages on a phone", run: (t, m) => (m.page(SCORE, PHONE), draw(t, SCORE)) },
  {
    name: "the timemap of a score that repeats",
    run: (t, m) => {
      m.timemap("btexp");
      t.resetXmlIdSeed(1);
      t.loadData(PLAYBACK);
      return JSON.stringify(t.renderToTimemap({ includeMeasures: true, includeRests: true }));
    },
  },
];
const HISTORIES: { name: string; calls: Call[] }[] = [
  ...CALLS.map((c) => ({ name: c.name, calls: [c] })),
  { name: "all of them in turn", calls: CALLS },
];

let wasm: unknown;
beforeAll(async () => {
  wasm = await createVerovioModule();
}, 60000);

const seen = new Map<string, { out: string; options: Record<string, unknown> }>();
const outcome = (history: Call[], target: Call) => {
  const key = [...history, target].map((c) => c.name).join(" > ");
  let o = seen.get(key);
  if (!o) {
    const toolkit = new VerovioToolkit(wasm) as Toolkit;
    const modes = renderModes(toolkit);
    for (const c of history) c.run(toolkit, modes);
    o = { out: target.run(toolkit, modes), options: toolkit.getOptions() };
    seen.set(key, o);
  }
  return o;
};
/** The options two toolkits disagree on: name → [here, as the first call]. */
const differing = (here: Record<string, unknown>, first: Record<string, unknown>) =>
  Object.fromEntries(
    [...new Set([...Object.keys(here), ...Object.keys(first)])]
      .filter((k) => JSON.stringify(here[k]) !== JSON.stringify(first[k]))
      .map((k) => [k, [here[k], first[k]]]),
  );

describe.each(CALLS)("$name, whatever the worker did before", (target) => {
  it("is a drawing at all", () => {
    expect(outcome([], target).out.length).toBeGreaterThan(200);
  });
  for (const history of HISTORIES) {
    it(`comes out the same after ${history.name}`, () => {
      expect(outcome(history.calls, target).out === outcome([], target).out, "the output differs from the worker's first").toBe(true);
    });
    it(`leaves the same options after ${history.name}`, () => {
      expect(differing(outcome(history.calls, target).options, outcome([], target).options)).toEqual({});
    });
  }
});

describe("the calls the histories are made of do differ from one another", () => {
  // Without this the promise above could hold of a test that draws one thing six times.
  it("a tile's override, a phone's page and a footnote each change the drawing", () => {
    const first = (name: string) => outcome([], CALLS.find((c) => c.name === name)!).out;
    expect(first("a tile with an override of its caller's")).not.toBe(first("a tile"));
    expect(first("the pages on a phone")).not.toBe(first("the pages"));
    expect(first("the pages of a score with a footnote")).not.toBe(first("the pages"));
    expect(first("the pages")).not.toBe(first("a tile"));
  });
  it("the timemap plays the repeat: twelve measures of the eight", () => {
    const events = JSON.parse(outcome([], CALLS[5]!).out) as { measureOn?: string }[];
    expect(events.filter((e) => e.measureOn).length).toBe(12);
  });
});

describe("where a set has no value of its own, it names the toolkit's", () => {
  // The fix must not move the worker's first call: a set that named a staff spacing of its own would pass
  // everything above and redraw every tile and every page. A Verovio whose defaults moved fails here by name.
  it("the neutral values, and the tile set's page width, are those of a new toolkit", () => {
    const fresh = (new VerovioToolkit(wasm) as Toolkit).getOptions();
    for (const [name, value] of Object.entries({ ...NEUTRAL, pageWidth: TILE_OPTIONS.pageWidth })) expect([name, value]).toEqual([name, fresh[name]]);
  });
  it("both sets name every one of them", () => {
    for (const name of Object.keys(NEUTRAL)) {
      expect(TILE_OPTIONS).toHaveProperty(name, NEUTRAL[name as keyof typeof NEUTRAL]);
      expect(PAGE_OPTIONS).toHaveProperty(name, NEUTRAL[name as keyof typeof NEUTRAL]);
    }
  });
});

describe("the option code is all in the module", () => {
  it("the worker sets no option itself", () => {
    expect(readFileSync(join(SRC, "verovioWorker.ts"), "utf8")).not.toMatch(/setOptions\s*\(/);
  });
});
