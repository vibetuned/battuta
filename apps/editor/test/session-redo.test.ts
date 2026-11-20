/**
 * Redo through the SESSION (phase 12, slice 2): the path the editor takes —
 * every command wrapped in the gestural-accidentals pass, rhythm edits in
 * UnbeamThen, and the ids the session gives, after a command, to anything
 * in a measure still without one. The core's property suite holds each
 * command to "redo is the edit it was"; this holds the session to it, with
 * the case that showed the bug: make something, edit what was made, undo
 * both, redo both.
 *
 * The session parses with the browser's DOMParser; here @xmldom/xmldom
 * stands in for it (the core's own tests parse with it too).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DOMParser as XmlDomParser } from "@xmldom/xmldom";
import { DocumentSession } from "../src/session";

beforeAll(() => {
  (globalThis as unknown as { DOMParser: unknown }).DOMParser = class {
    parseFromString(xml: string, type: string): unknown {
      const doc = new XmlDomParser().parseFromString(xml, type) as unknown as Record<string, unknown>;
      doc["querySelector"] = () => null; // the session asks for <parsererror>; xmldom throws instead
      return doc;
    }
  };
});

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1">
  <staff n="1"><layer n="1"><note xml:id="n1" pname="c" oct="4" dur="1"/></layer></staff>
  <staff n="2"><layer n="1"><beam><note xml:id="b1" pname="c" oct="3" dur="8"/><note xml:id="b2" pname="d" oct="3" dur="8"/></beam><note xml:id="b3" pname="e" oct="3" dur="4"/><note xml:id="b4" pname="f" oct="3" dur="2"/></layer></staff>
</measure>
<measure n="2" xml:id="m2">
  <staff n="1"><layer n="1"><note xml:id="n2" pname="d" oct="4" dur="1"/></layer></staff>
  <staff n="2"><layer n="1"><note xml:id="n3" pname="g" oct="3" dur="1"/></layer></staff>
</measure>
</section></score></mdiv></body></music></mei>`;

/** Run two edits — the second on what the first made — then undo both and
 * redo both: after each redo the document is what it was, ids included. */
function twice(first: (s: DocumentSession) => string, second: (s: DocumentSession, made: string) => void): void {
  const s = new DocumentSession(XML);
  const original = s.saveDocument();
  const made = first(s);
  const afterFirst = s.saveDocument();
  expect(afterFirst).not.toBe(original);
  second(s, made);
  const afterSecond = s.saveDocument();
  expect(afterSecond).not.toBe(afterFirst);
  s.undo();
  expect(s.saveDocument()).toBe(afterFirst);
  s.undo();
  expect(s.saveDocument()).toBe(original);
  s.redo();
  expect(s.saveDocument()).toBe(afterFirst);
  s.redo();
  expect(s.saveDocument()).toBe(afterSecond);
  expect(s.stack.canRedo).toBe(false);
}

const firstEventOf = (s: DocumentSession, measureIndex: number, staffN: number): string => s.index.eventsAt(measureIndex, staffN, 1)[0]!;

describe("redo through the session", () => {
  it("a note entered, then sharpened (the case of the review)", () => {
    twice(
      (s) => s.enterEvent("n1", { kind: "note", pname: "g", oct: 4, dur: "4" })!,
      (s, id) => s.toggleAccidental([id], "s"),
    );
  });

  it("a note entered inside a beam (the measure is unbeamed first), then transposed", () => {
    twice(
      (s) => s.enterEvent("b1", { kind: "note", pname: "a", oct: 3, dur: "4" })!,
      (s, id) => s.transposeStep([id], 1),
    );
  });

  it("a measure inserted, then a note entered on its rest", () => {
    twice(
      (s) => {
        s.insertMeasures(1, 1);
        return firstEventOf(s, 1, 1);
      },
      (s, id) => s.enterEvent(id, { kind: "note", pname: "e", oct: 4, dur: "2" }),
    );
  });

  it("a measure pasted, then one of the pasted notes transposed", () => {
    twice(
      (s) => {
        const frag = s.copyBlock({ measureFrom: 0, measureTo: 0, staffFrom: 2, staffTo: 2 })!;
        s.pasteReplace(frag, 1, 2);
        return firstEventOf(s, 1, 2);
      },
      (s, id) => s.transposeOctave([id], 1),
    );
  });

  it("a measure duplicated, then a note of the copy deleted to a rest", () => {
    twice(
      (s) => {
        s.duplicateMeasures(0, 1);
        return firstEventOf(s, 1, 1);
      },
      (s, id) => s.deleteToRests([id]),
    );
  });

  it("a staff added, then a note entered on it", () => {
    twice(
      (s) => {
        const n = s.addStaff();
        return firstEventOf(s, 0, n);
      },
      (s, id) => s.enterEvent(id, { kind: "note", pname: "c", oct: 5, dur: "1" }),
    );
  });

  it("a chord made of a note, then the chord transposed", () => {
    twice(
      (s) => s.addChordNote("n1", "e", 4)!,
      (s, id) => s.transposeOctave([id], -1),
    );
  });
});
