/**
 * The loader keeps what it reads — through the SESSION (phase 12, slice 6):
 * a score opened and saved by the editor's own path. The rules and the
 * sweep of the corpus against its source are the core's
 * (`packages/core/test/source-fidelity.test.ts`); here, that the editor's
 * open and save carry them.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);

const MEI = "http://www.music-encoding.org/ns/mei";
const body = (extra = ""): string => `<music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="n1" pname="c" oct="4" dur="1"/></layer></staff>${extra}</measure></section>
</score></mdiv></body></music>`;

describe("open, then save", () => {
  it("a space between inline elements is kept — in the title and in a direction over the music", () => {
    const s = new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="${MEI}" meiversion="5.0">
<meiHead><fileDesc><titleStmt><title>Sonata <rend rend="italic">in</rend> <rend>C</rend></title></titleStmt><pubStmt/></fileDesc></meiHead>
${body(`<dir staff="1" tstamp="1">dolce <rend fontstyle="italic">e</rend> <rend>cantabile</rend></dir>`)}
</mei>`);
    const saved = s.saveDocument();
    expect(saved).toContain(`<title>Sonata <rend rend="italic">in</rend> <rend>C</rend></title>`);
    expect(saved).toMatch(/dolce <rend[^>]*>e<\/rend> <rend[^>]*>cantabile<\/rend><\/dir>/); // (the session gives what is in a measure an id)
    expect(new DocumentSession(saved).saveDocument()).toBe(saved);
  });

  it("a prefixed MEI file opens, edits and saves as MEI", () => {
    const s = new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei:mei xmlns:mei="${MEI}" meiversion="5.0">
<mei:music><mei:body><mei:mdiv><mei:score>
<mei:scoreDef meter.count="4" meter.unit="4"><mei:staffGrp><mei:staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></mei:staffGrp></mei:scoreDef>
<mei:section><mei:measure n="1" xml:id="m1"><mei:staff n="1"><mei:layer n="1"><mei:note xml:id="n1" pname="c" oct="4" dur="1"/></mei:layer></mei:staff></mei:measure></mei:section>
</mei:score></mei:mdiv></mei:body></mei:music>
</mei:mei>`);
    expect(s.score.measures).toHaveLength(1);
    s.transposeStep(["n1"], 1); // the editor finds its note
    const entered = s.enterEvent("n1", { kind: "note", pname: "g", oct: 4, dur: "2" }); // and what it adds is MEI too
    expect(entered).toBeTruthy();
    const saved = s.saveDocument();
    expect(saved).toMatch(new RegExp(`<mei xmlns="${MEI}"`));
    expect(saved).not.toMatch(/<mei:(?!mei\b)/); // one spelling throughout: no element left prefixed beside the new, unprefixed ones
    const again = new DocumentSession(saved);
    expect(again.score.measures).toHaveLength(1);
    expect(again.saveDocument()).toBe(saved);
  });

  it("a title holding a character XML cannot carry still saves a file that opens", () => {
    const s = new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="${MEI}" meiversion="5.0">${body()}</mei>`);
    s.setTitle("So\u0001nata\u000B in C"); // as pasted from a PDF
    const saved = s.saveDocument();
    const again = new DocumentSession(saved); // it used to throw here: the session could not be restored either
    expect(again.title()).toBe("Sonata in C");
  });
});
