/**
 * The text a whole score is drawn from (`DocumentSession.serializeForPageView`:
 * the page view, playback, an export), against the REAL toolkit.
 *
 * A `<staffDef>` standing between two measures changes a staff's clef, key
 * or meter from there on. The core's resolver reads one, so the tiles of the
 * edit view always had the change; Verovio ignores one, so until 2026-12-06
 * the page view drew on as before — found on Borodin's trio, whose cello has
 * such a staffDef before m136: seven measures under an F clef in the edit
 * view and under a G clef in the page view. The text now says what a loose
 * staffDef changes in a form the engraver reads (core's
 * `withLooseStaffDefs`; its rules, case by case, are in the core's
 * `staffdefs-between.test.ts`). Here: that Verovio draws it, and that the
 * two views read every measure of the trio's cello alike.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import createVerovioModule from "verovio/wasm";
import { VerovioToolkit } from "verovio/esm";
import { synthesizeTile, childElements, type CoreElement } from "@battuta/core";
import { DocumentSession } from "../src/session";
import { renderModes, type RenderModes } from "../src/render/verovioOptions";
import { installDomParser } from "./domParser";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");

let toolkit: VerovioToolkit;
let modes: RenderModes;
beforeAll(async () => {
  installDomParser();
  toolkit = new VerovioToolkit(await createVerovioModule());
  modes = renderModes(toolkit);
}, 60000);

/** The whole score as the page view draws it: one SVG per page. */
const pages = (session: DocumentSession): string[] => {
  const xml = session.serializeForPageView(true);
  modes.page(xml);
  if (!toolkit.loadData(xml)) throw new Error("verovio refused the score");
  return Array.from({ length: toolkit.getPageCount() }, (_, i) => toolkit.renderToSVG(i + 1));
};
/** One measure as the edit view draws it. */
const tile = (session: DocumentSession, measureIndex: number): string => {
  modes.tile();
  if (!toolkit.loadData(synthesizeTile(session.score, session.contexts, measureIndex).xml)) throw new Error("verovio refused the tile");
  return toolkit.renderToSVG(1);
};
/** Where a note's head sits under the top line of its staff, in half spaces — null when the drawing has no such note. */
const sits = (svg: string, id: string): number | null => {
  const at = svg.indexOf(`id="${id}"`);
  if (at < 0) return null;
  const y = Number(/<use[^>]*transform="translate\(-?\d+, (-?\d+)\)/.exec(svg.slice(at))![1]);
  const lines = [...svg.slice(svg.lastIndexOf('class="staff"', at), at).matchAll(/<path d="M-?\d+ (-?\d+) L-?\d+ -?\d+"/g)].slice(0, 5).map((m) => Number(m[1]));
  const top = Math.min(...lines);
  return Math.round(((y - top) / ((Math.max(...lines) - top) / 8)) * 10) / 10;
};
/** Which staves of which measures have a sign of this class drawn in them: "m2s2:1 m3s1:2". */
const signs = (svg: string, cls: string): string => {
  const out: string[] = [];
  svg.split('class="measure"').slice(1).forEach((m, mi) =>
    m.split('class="staff"').slice(1).forEach((st, si) => {
      const n = [...st.matchAll(new RegExp(`class="${cls}"[^>]*>([\\s\\S]*?)</g>`, "g"))].filter((x) => x[1]!.includes("<use")).length;
      if (n) out.push(`m${mi + 1}s${si + 1}:${n}`);
    }),
  );
  return out.join(" ");
};

const note = (id: string, pname: string, oct: number): string => `<note xml:id="${id}" pname="${pname}" oct="${oct}" dur="1"/>`;
const measure = (n: number): string =>
  `<measure n="${n}" xml:id="m${n}"><staff n="1"><layer n="1">${note(`a${n}`, "b", 4)}</layer></staff><staff n="2"><layer n="1">${note(`b${n}`, "d", 4)}</layer></staff><staff n="3"><layer n="1">${note(`c${n}`, "c", 3)}</layer></staff></measure>`;
/** Three staves (G, F, F), no sharps unless said, 4/4, four measures on one system — and something between the second and the third. */
const doc = (between: string, keysig = "0"): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef keysig="${keysig}" meter.count="4" meter.unit="4"><staffGrp symbol="bracket"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/><staffDef n="3" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>${measure(1)}${measure(2)}${between}${measure(3)}${measure(4)}</section></score></mdiv></body></music></mei>`;
/** d4 on the middle staff: over the staff under the F clef, under it under the G clef. */
const F_CLEF = -3;
const G_CLEF = 9;

describe("a staffDef between measures, in the page view", () => {
  it("a clef change is drawn, the small sign before the barline, and the staff reads as its tiles do", () => {
    const session = new DocumentSession(doc(`<staffDef n="2" lines="5" clef.shape="G" clef.line="2"/>`));
    const [page] = pages(session);
    expect(["b1", "b2", "b3", "b4"].map((id) => sits(page!, id))).toEqual([F_CLEF, F_CLEF, G_CLEF, G_CLEF]);
    expect([2, 3].map((i) => sits(tile(session, i), `b${i + 1}`))).toEqual([G_CLEF, G_CLEF]); // the edit view always had it
    expect(signs(page!, "clef")).toBe("m1s1:1 m1s2:1 m1s3:1 m2s2:1"); // one sign more, in the measure BEFORE the barline
    expect(["a3", "c3"].map((id) => sits(page!, id))).toEqual(["a2", "c2"].map((id) => sits(page!, id))); // the other staves as they were
  });

  it("a meter change is drawn on its staff; a key change too — and there Verovio prints every staff's signature again", () => {
    const meter = pages(new DocumentSession(doc(`<staffDef n="2" meter.count="3" meter.unit="4"/>`)))[0]!;
    expect(signs(meter, "meterSig")).toBe("m1s1:1 m1s2:1 m1s3:1 m3s2:1");
    // Two sharps everywhere, then one flat on the middle staff. It alone changes key; the other two get the
    // signature they had, printed once more — the engraver's way with a staff's key in a scoreDef, whoever wrote it.
    const key = pages(new DocumentSession(doc(`<staffDef n="2" keysig="1f"/>`, "2s")))[0]!;
    expect(signs(key, "keyAccid")).toBe("m1s1:2 m1s2:2 m1s3:2 m3s1:2 m3s2:1 m3s3:2");
  });

  it("a staffDef that repeats what is in force, or names a staff the score does not have, draws nothing more", () => {
    const plain = pages(new DocumentSession(doc("")))[0]!;
    for (const between of [`<staffDef n="2" lines="5" clef.shape="F" clef.line="4" keysig="0" meter.count="4" meter.unit="4"/>`, `<staffDef n="6" lines="5" clef.shape="C" clef.line="3" keysig="3f"/>`]) {
      const page = pages(new DocumentSession(doc(between)))[0]!;
      for (const cls of ["clef", "keyAccid", "meterSig"]) expect(signs(page, cls)).toBe(signs(plain, cls));
      expect(["b1", "b2", "b3", "b4"].map((id) => sits(page, id))).toEqual([F_CLEF, F_CLEF, F_CLEF, F_CLEF]);
    }
    // …and in a score WITH a key, where a signature said again would show as sharps
    const sharps = pages(new DocumentSession(doc("", "2s")))[0]!;
    const again = pages(new DocumentSession(doc(`<staffDef n="2" lines="5" clef.shape="F" clef.line="4" keysig="2s"/>`, "2s")))[0]!;
    expect(signs(sharps, "keyAccid")).toBe("m1s1:2 m1s2:2 m1s3:2");
    for (const cls of ["clef", "keyAccid", "meterSig"]) expect(signs(again, cls)).toBe(signs(sharps, cls));
  });

  it("the saved file keeps what was written: the staffDef where it stood, and no clef of ours", () => {
    const session = new DocumentSession(doc(`<staffDef n="2" lines="5" clef.shape="G" clef.line="2" keysig="2s"/>`));
    const page = session.serializeForPageView();
    expect(page).toContain(`<clef shape="G" line="2"/>`);
    expect(page.split("<scoreDef").length - 1).toBe(2);
    const saved = session.saveDocument();
    expect(saved).toMatch(/<\/measure>\s*<staffDef n="2" lines="5" clef.shape="G" clef.line="2" keysig="2s"\/>\s*<measure/);
    expect(saved).not.toContain("<clef");
    expect(saved.split("<scoreDef").length - 1).toBe(1);
    expect(session.serializeForPageView()).toBe(page); // and asking twice gives the same text: nothing is left behind in the document
  });
});

describe("Borodin's trio: the cello's F clef before m136 is a staffDef between two measures", () => {
  it("every measure of the cello sits in the page view where its tile has it", () => {
    const session = new DocumentSession(readFileSync(join(fixtures, "Borodin_StringTrio_g-minor.mei"), "utf8"));
    const drawn = pages(session);
    const firstNote = (el: CoreElement): CoreElement | null => {
      if (el.tag === "note") return el;
      for (const c of childElements(el)) {
        const hit = firstNote(c);
        if (hit) return hit;
      }
      return null;
    };
    const off: string[] = [];
    let compared = 0;
    session.score.measures.forEach((m, i) => {
      const staff = childElements(m).find((c) => c.tag === "staff" && c.attrs["n"] === "3");
      const id = staff && firstNote(staff)?.attrs["xml:id"];
      if (!id) return; // a measure of rest
      const onPage = drawn.map((svg) => sits(svg, id)).find((y) => y !== null);
      const onTile = sits(tile(session, i), id);
      compared++;
      if (onPage === undefined || onPage !== onTile) off.push(`m${i + 1}: page ${onPage}, tile ${onTile}`);
    });
    expect(off).toEqual([]);
    expect(compared).toBeGreaterThan(150);
    // the clefs themselves, as the resolver has them: F to m117, G to m135, F to m142, G to m145, F to the end
    expect(session.contexts.map((c) => c.get(3)!.clef.shape).join("")).toBe("F".repeat(117) + "G".repeat(18) + "F".repeat(7) + "G".repeat(3) + "F".repeat(61));
  }, 120000);
});
