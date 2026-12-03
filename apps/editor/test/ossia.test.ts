/**
 * The ossia through the session: what is SAVED has it as MEI writes one,
 * what the editor works on and hands to Verovio never does (core's
 * ossia.ts has the rule and its cases; this holds the wiring).
 *
 * The session parses with the browser's DOMParser; ./domParser stands in.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);

const DOC = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="g" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
/** The first measure as saved, without ids and without the save's indentation. */
const staff1 = (xml: string): string => /<measure\b[\s\S]*?<\/measure>/.exec(xml)![0].replace(/ xml:id="[^"]*"/g, "").replace(/>\s+</g, "><");

describe("the ossia, through the session", () => {
  it("made from a measure: the saved file has an <ossia> holding the alternative and the main text; the measure the editor works on is unchanged", () => {
    const s = new DocumentSession(DOC);
    const before = s.saveDocument();
    const events = s.index.eventsAt(0, 1, 1);
    s.makeOssia(0, 1);
    expect(s.ossiaStaves(0)).toEqual([1]);
    expect(s.index.eventsAt(0, 1, 1)).toEqual(events);
    // the form other programs draw whole (2026-12-02): the <ossia> in the measure, the alternative as its own small staff
    expect(staff1(s.saveDocument())).toMatch(/<ossia><oStaff n="1"><layer n="1"><note pname="c" oct="5" dur="2"\/><note pname="d" oct="5" dur="2"\/><\/layer><\/oStaff><staff n="1"><layer n="1"><note pname="c" oct="5" dur="2"\/><note pname="d" oct="5" dur="2"\/><\/layer><\/staff><\/ossia>/);
    s.undo();
    expect(s.saveDocument()).toBe(before);
  });

  it("swapped in and changed, then saved and opened again: the file is read back as it was written", () => {
    const s = new DocumentSession(DOC);
    s.makeOssia(0, 1);
    s.swapOssia(0, 1); // the copy is now the measure's text…
    const first = s.index.eventsAt(0, 1, 1)[0]!;
    s.enterEvent(first, { kind: "note", pname: "e", oct: 5, dur: "2" }); // …and is changed
    s.swapOssia(0, 1); // back: the changed copy is the ossia, the original text the measure's
    const saved = s.saveDocument();
    expect(staff1(saved)).toMatch(/<oStaff n="1"><layer n="1"><note [^>]*pname="e"[^>]*\/><note pname="d" oct="5" dur="2"\/><\/layer><\/oStaff><staff n="1"><layer n="1"><note pname="c" oct="5" dur="2"\/>/);
    const again = new DocumentSession(saved);
    expect(again.ossiaStaves(0)).toEqual([1]);
    expect(again.saveDocument()).toBe(saved);
    expect(again.index.eventsAt(0, 1, 1).map((id) => again.pitchOf(id)?.pname)).toEqual(["c", "d"]);
  });

  // "…and the whole score for the page view" until 2026-12-02: the page is given the ossia since (the user's
  // approval that day; the case at this file's end). What is played and what a plugin exports still are not.
  it("what is played and exported never has it, nor a tile: the small drawing apart", () => {
    const s = new DocumentSession(DOC);
    s.makeOssia(0, 1);
    const small = s.ossiaTile(0, 1)!;
    expect(small.xml).toMatch(/<layer n="1"><note /);
    expect(small.xml).not.toMatch(/ossia|oLayer/);
    expect(s.ossiaTile(1, 1)).toBeNull();
    // the player's text and an export's are of the tree, which holds no ossia
    expect(/ossia|oLayer|oStaff/.test(s.serializeForPageView())).toBe(false);
    expect(/ossia|oLayer/.test(s.serializeForPlayback().xml)).toBe(false);
    expect(/<ossia/.test(s.saveDocument())).toBe(true); // …and only the saved file does
    expect(s.removeOssia(0, 1)).toBeDefined();
    expect(s.saveDocument()).not.toMatch(/ossia/);
  });
});

// The ossia is kept by the <staff> element it belongs to. An edit that does not replace the staff keeps it; the gate
// is every edit the session offers, aimed at the measure — with the ossia held, and with it swapped in.
describe("every command aimed at a measure that has an ossia", () => {
  const TWO = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="c" pname="e" oct="5" dur="4"/><note xml:id="d" pname="f" oct="5" dur="4"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="g" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  /** What takes the measure's staff away, or replaces it: there the ossia goes with it (undo brings it back). */
  const GOES = new Set(["delete the measure", "paste over the measure", "remove the staff"]);
  const OPS: [string, (s: DocumentSession, ids: string[]) => unknown][] = [
    ["a note entered", (s, ids) => s.enterEvent(ids[1]!, { kind: "note", pname: "f", oct: 4, dur: "4" })],
    ["a rest entered", (s, ids) => s.enterEvent(ids[1]!, { kind: "rest", dur: "4" })],
    ["a chord note", (s, ids) => s.addChordNote(ids[1]!, "g", 4)],
    ["delete to rests", (s, ids) => s.deleteToRests([ids[1]!, ids[2]!])],
    ["dot", (s, ids) => { s.deleteToRests([ids[1]!]); s.toggleDot(ids[0]!); }],
    ["longer", (s, ids) => s.changeDurationStep(ids[0]!, 1)],
    ["shorter", (s, ids) => s.changeDurationStep(ids[0]!, -1)],
    ["split", (s, ids) => s.splitInHalf(ids[0]!)],
    ["triplet", (s, ids) => s.toggleTuplet([ids[0]!, ids[1]!, ids[2]!])],
    ["a beat repeat", (s, ids) => s.simile(ids[1]!)],
    ["a measure repeat", (s) => s.measureRepeat({ measureIndex: 0, staffN: 1, layerN: 1, eventIndex: 0 })],
    ["tie", (s, ids) => s.toggleTie(ids[3]!)],
    ["a slur into the next measure", (s, ids) => s.toggleSlur(ids[3]!, "z")],
    ["a fermata, a dynamic, a fingering", (s, ids) => { s.toggleMark(ids[0]!, "fermata"); s.setDynam(ids[0]!, "pp"); s.toggleFing(ids[1]!, "3", false); }],
    ["a step up", (s, ids) => s.transposeStep(ids, 1)],
    ["auto-beam", (s) => s.autoBeam([0])],
    ["a short measure", (s, ids) => { s.deleteToRests([ids[3]!]); s.toggleShortMeasure(0); }],
    ["a barline, the key's cycle", (s, ids) => { s.cycleBarlines(0, ids[2]!); s.cycleBarlines(0, ids[2]!); s.cycleBarlines(0, ids[2]!); }],
    ["a clef inside the measure", (s, ids) => s.clefFrom(ids[2]!, { shape: "F", line: 4 })],
    ["a voice added and removed", (s) => { s.addVoice(1, 0); s.removeVoice(1, 2, 0); }],
    ["a key change", (s) => s.changeContext(0, { keysig: "2s" })],
    ["a measure inserted before it", (s) => s.insertMeasures(0, 1)],
    ["the measure duplicated", (s) => s.duplicateMeasures(0, 1)],
    ["the other measure deleted", (s) => s.deleteMeasures(1, 1)],
    ["delete the measure", (s) => s.deleteMeasures(0, 1)],
    ["paste over the measure", (s) => { const frag = s.copyBlock({ measureFrom: 1, measureTo: 1, staffFrom: 1, staffTo: 1 })!; s.pasteReplace(frag, 0, 1); }],
  ];

  for (const state of ["held beside the measure's text", "swapped in"] as const) {
    it(`with the ossia ${state}: it is still the measure's after every edit that leaves the staff in place, and one undo per step gives the file back`, () => {
      const wrong: string[] = [];
      let ran = 0;
      for (const [what, op] of OPS) {
        const s = new DocumentSession(TWO);
        s.makeOssia(0, 1);
        if (state === "swapped in") s.swapOssia(0, 1);
        const before = s.saveDocument();
        const depth = s.stack.undoDepth;
        const where = () => [0, 1, 2].find((m) => s.ossiaStaves(m).length > 0);
        let refused = false;
        try {
          op(s, s.index.eventsAt(0, 1, 1));
          ran++;
        } catch {
          refused = true;
        }
        const has = /<ossia\b/.test(s.saveDocument());
        if (GOES.has(what) ? has : !has) wrong.push(`${what}: the ossia ${has ? "is still in the file" : "is gone from the file"}`);
        if (!GOES.has(what) && where() === undefined) wrong.push(`${what}: no measure holds the ossia any more`);
        if ((s.saveDocument().match(/<ossia\b/g) ?? []).length > 1) wrong.push(`${what}: more than one ossia`);
        while (s.stack.undoDepth > depth) s.undo();
        if (s.saveDocument() !== before) wrong.push(`${what}${refused ? " (refused part way)" : ""}: undone, the file is not what it was`);
      }
      expect(wrong).toEqual([]);
      expect(ran).toBeGreaterThan(OPS.length - 4);
    });
  }

  it("page view is given the ossia, as the file has it; what is played is not (2026-12-02)", () => {
    const s = new DocumentSession(DOC);
    const page = s.serializeForPageView(true);
    s.makeOssia(0, 1);
    expect(staff1(s.serializeForPageView(true))).toMatch(/<ossia><oStaff n="1"><layer n="1">.*<\/oStaff><staff n="1">/);
    expect(s.serializeForPlayback().xml).not.toMatch(/ossia|oStaff/);
    expect(s.serializeForPageView()).not.toMatch(/ossia|oStaff/); // what `ctx.document.mei()` hands an export
    // and the tree the editor works on is as it was: the same text twice, the ossia held beside it
    expect(s.serializeForPageView(true)).toBe(s.serializeForPageView(true));
    expect(s.index.eventsAt(0, 1, 1)).toEqual(["a", "b"]);
    s.removeOssia(0, 1);
    expect(s.serializeForPageView(true)).toBe(page);
  });
});
