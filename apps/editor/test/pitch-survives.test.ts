/**
 * An edit keeps the pitch of the notes it does not touch.
 *
 * The Album campaign (2026-11-26), bug 3: five notes in four pieces changed
 * pitch after they had been entered, when ANOTHER voice got an accidental
 * earlier in the measure — the page was read again after every edit, and an
 * unmarked note reads whatever stands before it. The user's decision the
 * same day: pitch survives every edit; the note says on the page what it
 * sounds (a ♮, or the accidental the key had given it).
 *
 * The five measures are the report's, through the session as the editor
 * runs them: the first voice as the app saved it, without the accidental
 * the driver had to type back; the second voice rebuilt as it stood just
 * before the entry that broke the first (rests where the print's later
 * notes go — how it stood in the app was not recorded).
 *
 * The session parses with the browser's DOMParser; ./domParser stands in.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";
import type { EntrySpec } from "@battuta/core";

beforeAll(installDomParser);

const doc = (keysig: string, meter: [number, number], staff: string) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="${meter[0]}" meter.unit="${meter[1]}" keysig="${keysig}"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1">${staff}</staff></measure></section></score></mdiv></body></music></mei>`;

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ALTER: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };
function saved(s: DocumentSession, id: string): Record<string, string> {
  const tag = new RegExp(`<[a-zA-Z]+\\b[^>]*\\bxml:id="${id}"[^>]*>`).exec(s.saveDocument())![0];
  return Object.fromEntries([...tag.matchAll(/([\w.:]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
}
function sounds(note: Record<string, string>): number {
  const accid = note["accid"] ?? note["accid.ges"];
  return (Number(note["oct"]) + 1) * 12 + STEP[note["pname"]!]! + (accid === undefined ? 0 : ALTER[accid]!);
}

interface Case {
  name: string;
  keysig: string;
  meter: [number, number];
  /** The first voice; the note that changed pitch has the id "kept". */
  voice1: string;
  voice2: string;
  /** The entry that broke it: the rest it lands on, and the note. */
  at: string;
  entry: EntrySpec;
  /** What "kept" sounded, and the accidental it has to carry to go on sounding it. */
  sounded: number;
  written: string;
}

const CASES: Case[] = [
  {
    name: "no. 30 m22 — E♭ entered under an E♮ of the upper voice (the report's example)",
    keysig: "1f", meter: [4, 4],
    voice1: `<rest dur="8"/><note pname="f" oct="3" dur="8"/><note xml:id="kept" pname="e" oct="3" dur="8"/><note pname="g" oct="3" dur="8"/><note pname="f" oct="3" dur="4"/><note pname="b" oct="3" dur="4"/>`,
    voice2: `<rest xml:id="r1" dur="2" dots="1"/><rest dur="4"/>`,
    at: "r1", entry: { kind: "note", pname: "e", oct: 3, accid: "f", dur: "2", dots: 1 },
    sounded: 52, written: "n",
  },
  {
    name: "no. 13 m27 — D♮ entered before the key's D♯",
    keysig: "4s", meter: [2, 4],
    voice1: `<note pname="b" oct="5" dur="8"/><note pname="a" oct="5" dur="16"/><note pname="g" oct="5" dur="16"/><note pname="f" oct="5" dur="16"/><note pname="c" oct="5" dur="16"/><note xml:id="kept" pname="d" oct="5" dur="16"/><note pname="e" oct="5" dur="16"/>`,
    voice2: `<note pname="e" oct="5" dur="16"/><rest xml:id="r1" dur="16"/><rest dur="8"/><rest dur="4"/>`,
    at: "r1", entry: { kind: "note", pname: "d", oct: 5, accid: "n", dur: "16" },
    sounded: 75, written: "s",
  },
  {
    name: "no. 34 m22 — B♭ entered before a B♮",
    keysig: "0", meter: [2, 4],
    voice1: `<note pname="c" oct="5" dur="8" accid="s"/><note pname="d" oct="5" dur="16" dots="1"/><note pname="a" oct="5" dur="32"/><note xml:id="kept" pname="b" oct="4" dur="8"/><note pname="c" oct="5" dur="8" accid="n"/>`,
    voice2: `<rest xml:id="r1" dur="8"/><rest dur="8"/><rest dur="4"/>`,
    at: "r1", entry: { kind: "note", pname: "b", oct: 4, accid: "f", dur: "8" },
    sounded: 71, written: "n",
  },
  {
    name: "no. 35 m28 — E♮ entered before the key's E♭",
    keysig: "3f", meter: [4, 4],
    voice1: `<note pname="e" oct="5" dur="4"/><note pname="d" oct="5" dur="8"/><note pname="c" oct="5" dur="8"/><note pname="b" oct="4" dur="8"/><note pname="c" oct="5" dur="8"/><note xml:id="kept" pname="e" oct="4" dur="8"/><note pname="a" oct="4" dur="8"/>`,
    voice2: `<rest dur="4"/><note pname="e" oct="4" dur="8"/><note pname="g" oct="4" dur="8"/><note pname="e" oct="4" dur="8"/><rest xml:id="r1" dur="8"/><rest dur="4"/>`,
    at: "r1", entry: { kind: "note", pname: "e", oct: 4, accid: "n", dur: "8" },
    sounded: 63, written: "f",
  },
  {
    name: "no. 35 m31 — the same, the E♭ a sixteenth at the end of the measure",
    keysig: "3f", meter: [4, 4],
    voice1: `<note pname="g" oct="4" dur="2" dots="1"/><chord dur="8" dots="1"><note pname="d" oct="4"/><note pname="f" oct="4"/></chord><note xml:id="kept" pname="e" oct="4" dur="16"/>`,
    voice2: `<rest dur="4"/><note pname="g" oct="3" dur="8"/><note pname="c" oct="4" dur="8" accid="s"/><rest xml:id="r1" dur="8"/><rest dur="8"/><rest dur="4"/>`,
    at: "r1", entry: { kind: "note", pname: "e", oct: 4, accid: "n", dur: "8" },
    sounded: 63, written: "f",
  },
];

describe("the report's five measures", () => {
  for (const c of CASES) {
    it(c.name, () => {
      const s = new DocumentSession(doc(c.keysig, c.meter, `<layer n="1">${c.voice1}</layer><layer n="2">${c.voice2}</layer>`));
      const opened = s.saveDocument();
      expect(sounds(saved(s, "kept"))).toBe(c.sounded); // as entered: what the key reads there
      expect(saved(s, "kept")["accid"]).toBeUndefined();

      const entered = s.enterEvent(c.at, c.entry)!;
      const after = s.saveDocument();
      expect(sounds(saved(s, entered))).not.toBe(c.sounded); // the other voice's note is the other pitch…
      expect(sounds(saved(s, "kept"))).toBe(c.sounded); // …and the first voice's note is still its own
      expect(saved(s, "kept")["accid"]).toBe(c.written); // said on the page
      expect(saved(s, "kept")["accid.ges"]).toBeUndefined();

      s.undo();
      expect(s.saveDocument()).toBe(opened); // one undo step, the sign with the entry
      s.redo();
      expect(s.saveDocument()).toBe(after);
    });
  }
});

describe("the accidental keys, through the session", () => {
  const BBB = `<layer n="1"><note xml:id="n1" pname="b" oct="4" dur="4"/><note xml:id="n2" pname="b" oct="4" dur="4"/><note xml:id="n3" pname="b" oct="4" dur="2"/></layer>`;

  it("♮ on the first B under one flat: the second B is written flat, the third reads it; the same key again puts all three back", () => {
    const s = new DocumentSession(doc("1f", [4, 4], BBB));
    const opened = s.saveDocument();
    s.toggleAccidental(["n1"], "n");
    expect([sounds(saved(s, "n1")), sounds(saved(s, "n2")), sounds(saved(s, "n3"))]).toEqual([71, 70, 70]);
    expect([saved(s, "n2")["accid"], saved(s, "n3")["accid"]]).toEqual(["f", undefined]);
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });

  it("a flat taken off a note that had been written to keep its pitch: that note is the one that changes", () => {
    const s = new DocumentSession(doc("1f", [4, 4], BBB));
    s.toggleAccidental(["n1"], "n");
    s.toggleAccidental(["n2"], "f"); // the same again takes the written flat off n2: it reads the ♮ before it
    expect([sounds(saved(s, "n1")), sounds(saved(s, "n2")), sounds(saved(s, "n3"))]).toEqual([71, 71, 70]);
    expect(saved(s, "n3")["accid"]).toBe("f"); // and the B after it keeps ITS flat, now written
  });
});
