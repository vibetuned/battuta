/**
 * A row of the edit view stands level (src/render/staffGeometry.ts).
 *
 * Each gap of a row comes to the largest that gap needs in any of the row's
 * tiles, and a tile that has less in a gap is drawn again with the spacing
 * written on the staff below it. Until 2026-12-06 three things kept rows
 * from standing level, or made them tall for nothing:
 *  - the gap was measured through a division by the ratio of two viewBox
 *    heights, and a tile that needed 12 units came out at
 *    12.000000000000002: rounded up, it set its row's spacing to 13 and,
 *    as "the tile with the largest need", was itself shown at 12;
 *  - a tile whose need is not a whole number (17.3) set the spacing to the
 *    next whole one (18) and was shown as first drawn, a fraction short;
 *  - a row had ONE spacing, forced on every gap of every tile through
 *    Verovio's spacingStaff option and no larger than the 48 that option
 *    stops at: three staves of which one measure needs 19.6 between the
 *    upper two came out at [20, 20] (group 3's first case).
 *
 * Against the REAL toolkit, with the worker's own options and the row pass's
 * own code:
 *  1. what a written spacing gives — the engraver's behaviour the pass rests
 *     on, and where it gives something else (the made-up case here; the
 *     Hymn's in group 3);
 *  2. the pass's rules, case by case;
 *  3. rows: made up, and of the committed corpus, with their headers.
 *
 * Beyond these cases the rules were run once, 2026-12-06, over every measure
 * of 100 scores in rows of ten — this repository's seven of that day (among
 * them Beethoven's quartet op. 18 no. 1, taken out of the corpus since: its
 * slurs and ties name other staves than their notes') and 93 outside it, by
 * a scratch script that was not kept: no tile without the staves of its
 * row's header, no drawn header off its row's targets, and no tile off its
 * row that did not hold one of the two things staffGeometry.ts names.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { fromDom, buildScore, resolveContexts, synthesizeRowHeader, synthesizeTile } from "@battuta/core";
import { renderModes, type RenderModes } from "../src/render/verovioOptions";
import { offRow, parseStaffGeometry, rowTargets, showsWritten, spacingKey, spacingsFor, staffDefCount, writeSpacings } from "../src/render/staffGeometry";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

let toolkit: VerovioToolkit;
let modes: RenderModes;
beforeAll(async () => {
  toolkit = new VerovioToolkit(await createVerovioModule());
  modes = renderModes(toolkit);
}, 60000);

/** One tile as the worker draws it, and its staves as the row pass reads them. */
const draw = (xml: string) => {
  modes.tile();
  if (!toolkit.loadData(xml)) throw new Error("verovio refused the tile");
  const svg = toolkit.renderToSVG(1);
  return parseStaffGeometry(svg, Number(/viewBox="0 0 \d+ (\d+)"/.exec(svg)?.[1]));
};
const gapsOf = (xml: string): number[] => draw(xml).gaps;
/** The tile's text with spacings written, as the row pass writes them. */
const wrote = (xml: string, spacings: (number | null)[]): string => {
  const text = writeSpacings(xml, spacings);
  if (text === null) throw new Error("the text does not declare those staves");
  return text;
};
/** A gap as the pass has it: so many of the drawing's inner units, of which an MEI unit has 90. */
const inner = (n: number) => n / 90;

// --- made-up tiles
const mei = (defs: string, staves: string, marks = "", group = "<staffGrp>") =>
  `<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>` +
  `<scoreDef meter.count="4" meter.unit="4">${group}${defs}</staffGrp></scoreDef><section><measure n="1">${staves}${marks}</measure></section></score></mdiv></body></music></mei>`;
const G = `lines="5" clef.shape="G" clef.line="2"`;
const F = `lines="5" clef.shape="F" clef.line="4"`;
const def = (n: number, more = G) => `<staffDef n="${n}" ${more}/>`;
const staff = (n: number, notes = `<note pname="b" oct="4" dur="1"/>`) => `<staff n="${n}"><layer n="1">${notes}</layer></staff>`;
const LOW = `<note pname="c" oct="3" dur="1"/>`; // far under a G-clef staff
const HIGH = `<note pname="g" oct="6" dur="1"/>`; // far over one
/** Two staves under a brace; three tiles of different heights (the old noise came from the height). */
const duo = (upper: string, lower: string) => mei(def(1) + def(2, F), staff(1, upper) + staff(2, lower), "", `<staffGrp symbol="brace" bar.thru="true">`);
const DUOS = {
  "plain": duo(`<note pname="b" oct="4" dur="1"/>`, `<note pname="d" oct="3" dur="1"/>`),
  "tall above": duo(`<note pname="e" oct="6" dur="2"/><note pname="g" oct="6" dur="2"/>`, `<note pname="d" oct="3" dur="1"/>`),
  "tall below": duo(`<note pname="b" oct="4" dur="1"/>`, `<note pname="c" oct="2" dur="2"/><note pname="a" oct="1" dur="2"/>`),
};
/** Three staves: nothing between them, or a measure that needs room between the upper two only. */
const TRIO_PLAIN = mei(def(1) + def(2) + def(3, F), staff(1) + staff(2) + staff(3, `<note pname="d" oct="3" dur="1"/>`));
const TRIO_NEEDY = mei(def(1) + def(2) + def(3, F), staff(1, LOW) + staff(2, HIGH) + staff(3, `<note pname="d" oct="3" dur="1"/>`));

// --- tiles of the committed corpus
/** A committed score as the editor draws it: `tiles(from, to)` are measures `from`…`to` (from 0, `to` not included) as tiles, `headerOf(i)` the header of a row that starts at measure i. */
const scoreOf = (name: string) => {
  const text = readFileSync(join(fixtures, name), "utf8").replace(/<!--[\s\S]*?-->\s*(?=<mei)/, "");
  const score = buildScore(fromDom(new DOMParser().parseFromString(text, "application/xml").documentElement as never));
  const contexts = resolveContexts(score);
  return {
    tiles: (from: number, to: number): string[] => Array.from({ length: to - from }, (_, i) => synthesizeTile(score, contexts, from + i, 1).xml),
    headerOf: (i: number): string => synthesizeRowHeader(score, contexts, i).xml,
  };
};
/**
 * A tile with every slur and tie left on the staves that hold one of its notes IN THIS TILE, and on no other (a note's staff is its own staff= if it has
 * one, as a note written across staves does; else the staff it stands in); the tile itself if they all are. A curve neither of whose notes is in the tile
 * is left alone.
 */
const curvesOnTheirStaves = (xml: string): string => {
  type Node = { nodeType: number; nodeName: string; parentNode: Node | null; firstChild: Node | null; nextSibling: Node | null; getAttribute(name: string): string | null; setAttribute(name: string, value: string): void };
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const byId = new Map<string, Node>();
  const walk = (n: Node) => {
    if (n.nodeType !== 1) return;
    const id = n.getAttribute("xml:id");
    if (id) byId.set(id, n);
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  };
  walk(doc.documentElement as unknown as Node);
  const staffOf = (ref: string | null): string | null => {
    let at = byId.get((ref ?? "").replace(/^#/, "")) ?? null;
    let own: string | null = null;
    for (; at && at.nodeName !== "staff"; at = at.parentNode) own ??= at.getAttribute("staff") || null;
    return own ?? at?.getAttribute("n") ?? null;
  };
  let moved = 0;
  for (const tag of ["slur", "tie"]) {
    for (const el of Array.from(doc.getElementsByTagName(tag)) as unknown as Node[]) {
      const on = [...new Set([staffOf(el.getAttribute("startid")), staffOf(el.getAttribute("endid"))].filter((n): n is string => n !== null))].join(" ");
      const named = el.getAttribute("staff");
      if (!on || !named || named.trim().split(/\s+/).join(" ") === on) continue;
      el.setAttribute("staff", on);
      moved++;
    }
  }
  return moved ? new XMLSerializer().serializeToString(doc) : xml;
};

/**
 * What the row pass does with a row, start to finish: measure, take the targets (the row's staves are its header's; a made-up row has none and takes its
 * first tile's), write each tile's spacings, look at what writing gave, show the closer drawing — and write the header every target.
 */
const settle = (xmls: string[], header?: string) => {
  const drawn = xmls.map(gapsOf);
  const targets = rowTargets(drawn, staffDefCount(header ?? xmls[0]!) - 1);
  const headerGaps = header === undefined ? null : gapsOf(targets.length ? wrote(header, targets) : header);
  const tiles = xmls.map((xml, i) => {
    const asDrawn = { how: "drawn" as const, gaps: drawn[i]!, off: offRow(drawn[i]!, targets) };
    const spacings = spacingsFor(drawn[i]!, targets);
    const text = spacings && writeSpacings(xml, spacings);
    if (!spacings || !text) return { ...asDrawn, other: null };
    const got = gapsOf(text);
    const asWritten = { how: "written" as const, gaps: got, off: offRow(got, targets) };
    return showsWritten(drawn[i]!, got, targets) ? { ...asWritten, other: asDrawn.off } : { ...asDrawn, other: asWritten.off };
  });
  return { drawn, targets, tiles, headerGaps };
};

describe("1. what a written spacing gives", () => {
  for (const [name, xml] of Object.entries(DUOS)) {
    it(`${name}: as it is, Verovio's own 12`, () => {
      expect(gapsOf(xml)).toEqual([12]);
    });
    it(`${name}: written at each whole unit from 12 to 60, exactly that — past the 48 the option stops at`, () => {
      const off: [number, number[]][] = [];
      for (let n = 12; n <= 60; n++) {
        const gaps = gapsOf(wrote(xml, [n]));
        if (gaps.length !== 1 || gaps[0] !== n) off.push([n, gaps]);
      }
      expect(off).toEqual([]);
    });
    it(`${name}: the first staff stays where it is`, () => {
      // To a fiftieth of a unit: the top is carried to the outer viewBox, whose height is a whole number. (The spacingStaff option, which rows used until 2026-12-06, moved it down.)
      expect(Math.abs(draw(wrote(xml, [40])).staffTop - draw(xml).staffTop)).toBeLessThan(0.02);
    });
  }
  it("fractions: every seventh inner unit from 12 to 60 units comes back to the inner unit", () => {
    const off: [number, number[]][] = [];
    for (let n = 12 * 90; n <= 60 * 90; n += 7) {
      const gaps = gapsOf(wrote(DUOS.plain, [inner(n)]));
      if (gaps.length !== 1 || gaps[0] !== inner(n)) off.push([n, gaps]);
    }
    expect(off).toEqual([]);
  });
  it("under Verovio's own 12 too, and far over it", () => {
    expect(gapsOf(wrote(DUOS.plain, [inner(657)]))).toEqual([inner(657)]); // 7.3
    expect(gapsOf(wrote(DUOS.plain, [100]))).toEqual([100]);
  });
  it("staff by staff: a spacing is the room above the staff it is written on, and no other", () => {
    expect(gapsOf(TRIO_PLAIN)).toEqual([12, 12]);
    expect(gapsOf(wrote(TRIO_PLAIN, [null, 20]))).toEqual([12, 20]);
    expect(gapsOf(wrote(TRIO_PLAIN, [25, null]))).toEqual([25, 12]);
    expect(gapsOf(wrote(TRIO_PLAIN, [20, 31.5]))).toEqual([20, 31.5]);
  });
  describe("on staves of any number of lines and any size", () => {
    const ONE_LINE = `lines="1" clef.shape="perc"`;
    const KINDS: Record<string, [string, string]> = {
      "five lines over five": [G, G],
      "one line over five": [ONE_LINE, G],
      "five over one line": [G, ONE_LINE],
      "six lines over five": [`lines="6" clef.shape="G" clef.line="2"`, G],
      "a small staff over five": [`lines="5" scale="75%" clef.shape="G" clef.line="2"`, G],
      "five over a small staff": [G, `lines="5" scale="75%" clef.shape="G" clef.line="2"`],
    };
    for (const [name, [upper, lower]] of Object.entries(KINDS)) {
      it(`${name}: written 20 and 31.5 are 20 and 31.5`, () => {
        const xml = mei(def(1, upper) + def(2, lower), staff(1) + staff(2));
        // As it is, Verovio gives 12 — under a small staff less, its own business; what the pass needs is that the gap is SEEN, and true.
        expect(gapsOf(xml)).toEqual([name === "five over a small staff" ? inner(804) : 12]);
        expect(gapsOf(wrote(xml, [20]))).toEqual([20]);
        expect(gapsOf(wrote(xml, [31.5]))).toEqual([31.5]);
      });
    }
  });
  describe("with marks between the staves, as long as the measure needs no more", () => {
    const MARKED = {
      "a slur under the upper staff": mei(
        def(1) + def(2),
        staff(1, `<note xml:id="a1" pname="e" oct="4" dur="4"/><note xml:id="a2" pname="c" oct="4" dur="4"/><note xml:id="a3" pname="a" oct="3" dur="4"/><note xml:id="a4" pname="e" oct="4" dur="4"/>`) + staff(2, HIGH),
        `<slur staff="1" curvedir="below" startid="#a1" endid="#a4"/>`,
      ),
      "low notes over high notes": mei(def(1) + def(2), staff(1, LOW) + staff(2, HIGH)),
      "a dynamic and a hairpin": mei(
        def(1) + def(2),
        staff(1, `<note xml:id="a1" pname="e" oct="4" dur="1"/>`) + staff(2, HIGH),
        `<dynam staff="1" place="below" startid="#a1">ff</dynam><hairpin staff="1" place="below" form="cres" startid="#a1" tstamp2="0m+4"/>`,
      ),
    };
    for (const [name, xml] of Object.entries(MARKED)) {
      it(`${name}: the measure's need, or what is written over it`, () => {
        const need = Math.round(gapsOf(xml)[0]! * 90); // in inner units
        expect(need).toBeGreaterThan(12 * 90); // or the marks prove nothing
        for (const more of [1, 333, 1080, 2700]) expect(gapsOf(wrote(xml, [inner(need + more)]))).toEqual([inner(need + more)]);
      });
    }
  });
  it("NOT where something spans the gap and changes shape with it: a slur over notes written across the staves comes out wider than written", () => {
    // Sound notation, and the reason the pass looks at what writing gave instead of taking it on trust (the other such thing, a curve on a staff that is not its notes', is group 3's Hymn).
    const eighth = (id: string, pname: string, oct: number, across = false) => `<note xml:id="${id}" pname="${pname}" oct="${oct}" dur="8"${across ? ' staff="2"' : ""}/>`;
    const upper =
      `<beam>${eighth("a1", "e", 4)}${eighth("a2", "c", 4)}${eighth("a3", "a", 3, true)}${eighth("a4", "f", 3, true)}</beam>` +
      `<beam>${eighth("a5", "d", 3, true)}${eighth("a6", "f", 3, true)}${eighth("a7", "a", 3, true)}${eighth("a8", "c", 4)}</beam>`;
    const xml = mei(def(1) + def(2, F), staff(1, upper) + staff(2, `<note pname="c" oct="3" dur="1"/>`), `<slur staff="1" startid="#a1" endid="#a8"/>`, `<staffGrp symbol="brace" bar.thru="true">`);
    const need = Math.round(gapsOf(xml)[0]! * 90); // in inner units
    expect(need).toBeGreaterThan(12 * 90);
    const got = Math.round(gapsOf(wrote(xml, [inner(need)]))[0]! * 90);
    expect(got).toBeGreaterThan(need); // written its own need, it takes more
    expect(got - need).toBeLessThan(90); // under a unit
    expect(gapsOf(wrote(xml, [inner(need + 90)]))).toEqual([inner(need + 90)]); // a unit further on it is exact again
  });
  it("a spacing the file wrote itself is the tile's need, and is replaced, not doubled", () => {
    const xml = mei(def(1) + def(2, `${G} spacing="18vu"`), staff(1) + staff(2));
    expect(gapsOf(xml)).toEqual([18]);
    const text = wrote(xml, [25]);
    expect(text.match(/\bspacing=/g)).toHaveLength(1);
    expect(gapsOf(text)).toEqual([25]);
  });
});

describe("2. the pass's rules", () => {
  it("each gap of a row comes to the largest that gap needs in any tile — no other gap's, and with no upper limit", () => {
    expect(rowTargets([[12], [12], [12]], 1)).toEqual([12]);
    expect(rowTargets([[12], [17.3], [14]], 1)).toEqual([17.3]);
    expect(rowTargets([[12, 20, 12], [25.4, 12, 12], [12, 12, 54.8]], 3)).toEqual([25.4, 20, 54.8]);
  });
  it("a tile with other staves than the row's header, or none (it failed), takes no part", () => {
    expect(rowTargets([[12, 12], [40], [], [12, 15]], 2)).toEqual([12, 15]);
    expect(rowTargets([[40], []], 2)).toEqual([]);
    expect(rowTargets([], 3)).toEqual([]);
    expect(rowTargets([[], []], 0)).toEqual([]); // a row of single staves: no gap to level
  });
  it("a tile is written the target where it has less, and nothing where it has it", () => {
    expect(spacingsFor([12, 12], [20, 12])).toEqual([20, null]);
    expect(spacingsFor([12, 14.5, 12], [12, 18, 13])).toEqual([null, 18, 13]);
  });
  it("a tile that is level as it is, or has not the row's staves, is written nothing", () => {
    expect(spacingsFor([20, 12], [20, 12])).toBeNull();
    expect(spacingsFor([12], [12, 12])).toBeNull();
    expect(spacingsFor([], [])).toBeNull();
    expect(spacingsFor([], [12])).toBeNull();
  });
  it("a drawing's key tells its spacings from any other's, and is the tile's own when there are none", () => {
    expect(spacingKey([])).toBe("");
    expect(spacingKey([null, null])).toBe("");
    const keys = [[20, null], [null, 20], [20, 20], [20.5, null], [inner(1801), null]].map(spacingKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(spacingKey([20, null])).toBe(spacingKey([20, null]));
  });
  describe("writing into a tile's text", () => {
    const text = `<scoreDef><staffGrp symbol="bracket"><staffDef n="1" lines="5"/><staffDef n="2" label="a>b spacing='3'" lines="5"></staffDef><staffGrp><staffDef xml:id="s3" n="3" lines="5" spacing="18vu" clef.shape="F"/></staffGrp></staffGrp></scoreDef><section><measure/></section>`;
    it("counts the staves the text declares", () => {
      expect(staffDefCount(text)).toBe(3);
      expect(staffDefCount(TRIO_PLAIN)).toBe(3);
    });
    it("writes on the staff under the gap and leaves every other character alone", () => {
      expect(writeSpacings(text, [20, null])).toBe(text.replace(` lines="5"></staffDef>`, ` lines="5" spacing="20.00278vu"></staffDef>`));
      expect(writeSpacings(text, [null, null])).toBe(text);
    });
    it("replaces a spacing that is there, and takes nothing inside a value for one", () => {
      const out = writeSpacings(text, [null, 31.5])!;
      expect(out).toBe(text.replace(` spacing="18vu" clef.shape="F"/>`, ` clef.shape="F" spacing="31.50278vu"/>`));
      expect(out).toContain(`label="a>b spacing='3'"`);
    });
    it("refuses a text that does not declare the staves the spacings are for", () => {
      expect(writeSpacings(text, [20])).toBeNull();
      expect(writeSpacings(text, [20, 20, 20])).toBeNull();
      expect(writeSpacings("<measure/>", [20])).toBeNull();
    });
  });
  it("a drawing is as far off its row as the farthest of its staves: each is off by the gaps above it together", () => {
    expect(offRow([20, 12], [20, 12])).toBe(0);
    expect(offRow([12, 12], [20, 12])).toBe(8); // the two lower staves 8 high
    expect(offRow([25, 7], [20, 12])).toBe(5); // the middle staff 5 low, the last one back in place
    expect(offRow([25, 14], [20, 12])).toBe(7);
    expect(offRow([], [20, 12])).toBe(Infinity);
    expect(offRow([20], [20, 12])).toBe(Infinity);
  });
  it("a row shows a tile's written drawing if it stands closer than the tile as it is — else the tile as it is", () => {
    expect(showsWritten([12, 12], [20, 12], [20, 12])).toBe(true); // what was written
    expect(showsWritten([12, 12], [29, 12], [20, 12])).toBe(false); // 9 low against 8 high
    expect(showsWritten([12, 12], [26, 12], [20, 12])).toBe(true); // 6 low against 8 high
    expect(showsWritten([12, 12], [28, 12], [20, 12])).toBe(false); // as far: the tile as it is
    expect(showsWritten([12, 12], [], [20, 12])).toBe(false); // the written drawing failed
  });
});

describe("3. rows", () => {
  it("three staves, one measure that needs room between the upper two: that gap of the row widens, the other stays", () => {
    const row = settle([TRIO_PLAIN, TRIO_NEEDY, TRIO_PLAIN]);
    const [need] = row.drawn[1]!;
    expect(need).toBeGreaterThan(15);
    expect(row.drawn).toEqual([[12, 12], [need, 12], [12, 12]]);
    expect(row.targets).toEqual([need, 12]); // until 2026-12-06: 20 and 20
    expect(row.tiles.map((t) => t.gaps)).toEqual([[need, 12], [need, 12], [need, 12]]);
    expect(row.tiles.map((t) => t.how)).toEqual(["written", "drawn", "written"]);
  });
  it("nine staves that all need 12: nothing is written, nothing drawn twice, and the header stands with them", () => {
    const score = scoreOf("Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei");
    const row = settle(score.tiles(0, 12), score.headerOf(0));
    expect(row.targets).toEqual(row.targets.map(() => 12));
    expect(row.targets.length).toBeGreaterThan(7);
    expect(row.tiles.map((t) => [t.how, t.other])).toEqual(row.tiles.map(() => ["drawn", null]));
    expect(row.headerGaps).toEqual(row.targets);
  });
  it("a chorale whose needs are fractions: both rows level at the largest need itself, not the next whole unit", () => {
    const score = scoreOf("Bach-JS_Ein_feste_Burg.mei");
    for (const [from, to] of [[0, 9], [9, 14]] as const) {
      const row = settle(score.tiles(from, to), score.headerOf(from));
      expect(row.targets).toEqual([Math.max(...row.drawn.map((g) => g[0]!))]);
      expect(Number.isInteger(row.targets[0])).toBe(false); // or this row proves nothing
      expect(row.tiles.map((t) => t.gaps)).toEqual(row.tiles.map(() => row.targets));
      expect(row.headerGaps).toEqual(row.targets); // the clef cell, written every target, stands on them too
    }
  });
  describe("a score whose ties name a staff that holds none of their notes in the measure (the Hymn to Joy, m21 to m30)", () => {
    // The fixture's own state, not the editor's doing: 18 of its 65 ties run from a note of one staff to a note of another and name both (staff="8 6"),
    // and a tile holds one of the two notes. m24 has the end of such a tie: its note is on staff 6, and the engraver draws the curve from staff 8, across
    // the gap between staves 7 and 8. Until 2026-12-06 this group was a row of Beethoven's quartet op. 18 no. 1, where 1021 of 2332 slurs and ties named
    // another staff INSTEAD of their notes' — the file is out of the corpus for that (fixtures/README.md), and with it the one row seen where a tile's
    // written drawing stood FURTHER off than the tile as it was (the rule for that is group 2's last case).
    const M24 = 3;
    const BETWEEN_7_AND_8 = 6;
    let xmls: string[];
    let asTheyShouldBe: string[];
    let header: string;
    let row: ReturnType<typeof settle>;
    beforeAll(() => {
      const score = scoreOf("Beethoven_Hymn_to_joy.mei");
      xmls = score.tiles(20, 30);
      asTheyShouldBe = xmls.map(curvesOnTheirStaves);
      header = score.headerOf(20);
      row = settle(xmls, header);
    }, 120000);
    it("the measures without such a tie's end, and the header, stand level, on targets that are each gap's own — one of them over 48", () => {
      expect(row.headerGaps).toEqual(row.targets);
      expect(row.targets.length).toBe(23);
      expect(row.targets[BETWEEN_7_AND_8]).toBeGreaterThan(48); // more than the option the row pass used until 2026-12-06 could force
      expect(row.targets[BETWEEN_7_AND_8 + 1]).toBe(12); // and the gap under it needs nothing
      expect(new Set(row.targets).size).toBeGreaterThan(5); // each gap its own
      const others = row.tiles.filter((_, i) => i !== M24);
      expect(others.map((t) => t.off)).toEqual(others.map(() => 0));
    });
    it("the measure with it comes out wider than written, and the row shows whichever of its drawings is less off", () => {
      const m24 = row.tiles[M24]!;
      expect(asTheyShouldBe[M24]).not.toBe(xmls[M24]);
      expect(row.drawn[M24]![BETWEEN_7_AND_8]).toBe(row.targets[BETWEEN_7_AND_8]); // the row's largest need in that gap is this measure's own: nothing was written there
      expect(m24.how).toBe("written"); // it has less than its row in other gaps
      expect(m24.gaps[BETWEEN_7_AND_8]!).toBeGreaterThan(row.targets[BETWEEN_7_AND_8]! + 1); // and, drawn again for those, comes out wider in this one
      expect(m24.off).toBeLessThan(m24.other!); // still closer than the tile as it was
      for (const t of row.tiles) if (t.other !== null) expect(t.off).toBeLessThanOrEqual(t.other);
    });
    it("with those ties on their notes' staves alone the whole row is level, and that gap is 12", () => {
      const sound = settle(asTheyShouldBe, header);
      expect(sound.tiles.map((t) => t.off)).toEqual(sound.tiles.map(() => 0));
      expect(sound.targets[BETWEEN_7_AND_8]).toBe(12);
      expect(sound.targets.filter((_, i) => i !== BETWEEN_7_AND_8)).toEqual(row.targets.filter((_, i) => i !== BETWEEN_7_AND_8));
      expect(sound.headerGaps).toEqual(sound.targets);
    });
  });
});

// 2026-12-06. A file had a `<staffDef n="6">` between two measures of a four-staff score. The resolver keeps the
// staff, as the file says; the row's header asked the engraver for a `<staff n="6">` its own scoreDef does not
// declare, Verovio trapped on it, and the score had no clef cell from that measure to its end. The header holds
// the staves its scoreDef declares (core's `synthesizeRowHeader`).
describe("4. a row's header after a staffDef for a staff the score does not have", () => {
  it("is drawn, with the score's staves and on the gaps of the header before it", () => {
    const text = mei(def(1) + def(2, F), staff(1) + staff(2)).replace("</measure>", `</measure><staffDef n="6" lines="5" clef.shape="C" clef.line="3"/><measure n="2">${staff(1) + staff(2)}</measure>`);
    const score = buildScore(fromDom(new DOMParser().parseFromString(text, "application/xml").documentElement as never));
    const contexts = resolveContexts(score);
    expect([...contexts[1]!.keys()]).toEqual([1, 2, 6]);
    const before = draw(synthesizeRowHeader(score, contexts, 0).xml);
    const after = draw(synthesizeRowHeader(score, contexts, 1).xml);
    expect(after.gaps.length).toBe(1); // two staves, one gap
    expect(after.gaps).toEqual(before.gaps);
  });
});
