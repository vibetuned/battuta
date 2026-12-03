/**
 * Small cases from the Album campaign (2026-11-26), through the session.
 *
 * The session parses with the browser's DOMParser; ./domParser stands in.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";
import { validateMeasureDurations, layerDuration, findAll, synthesizeTile } from "@battuta/core";

beforeAll(installDomParser);

const doc = (staff: string, meter: [number, number] = [4, 4]) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="${meter[0]}" meter.unit="${meter[1]}" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1">${staff}</staff></measure></section></score></mdiv></body></music></mei>`;
const attrs = (s: DocumentSession, id: string): Record<string, string> => {
  const tag = new RegExp(`<[a-zA-Z]+\\b[^>]*\\bxml:id="${id}"[^>]*>`).exec(s.saveDocument())![0];
  return Object.fromEntries([...tag.matchAll(/([\w.:]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
};

describe("the dot key (the report's bug 11: the guide says a second press adds a second dot)", () => {
  it("none → one → two → three → none (the third since 2026-12-02: Concone prints it)", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4"/><rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="2"/></layer>`));
    const plain = s.saveDocument();
    expect(s.toggleDot("n").dots).toBe(1);
    expect(attrs(s, "n")["dots"]).toBe("1");
    expect(s.toggleDot("n").dots).toBe(2);
    expect(attrs(s, "n")["dots"]).toBe("2");
    expect(s.toggleDot("n").dots).toBe(3);
    expect(attrs(s, "n")["dots"]).toBe("3");
    // a quarter and three dots is 15 thirty-seconds: one thirty-second is left of the quarter rest after it
    expect(/<rest\b[^>]*dur="32"/.test(s.saveDocument())).toBe(true);
    expect(s.toggleDot("n").dots).toBe(0);
    expect(attrs(s, "n")["dots"]).toBeUndefined();
    s.undo(); s.undo(); s.undo(); s.undo();
    expect(s.saveDocument()).toBe(plain);
  });

  it("the third dot, like the second, comes out of rests only: before a note the press takes the dots off", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4" dots="2"/><note xml:id="e" pname="d" oct="4" dur="16"/><note xml:id="h" pname="e" oct="4" dur="2"/></layer>`));
    expect(s.toggleDot("n").dots).toBe(0);
    expect([attrs(s, "e")["pname"], attrs(s, "e")["dur"], attrs(s, "h")["dur"]]).toEqual(["d", "16", "2"]);
  });

  it("the double flat (shift+V): written, kept by the pass over the accidentals, and taken off by the same key", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="b" oct="4" dur="2"/><note xml:id="m" pname="b" oct="4" dur="2"/></layer>`));
    const plain = s.saveDocument();
    s.toggleAccidental(["n"], "ff");
    expect(attrs(s, "n")["accid"]).toBe("ff");
    expect(attrs(s, "m")["accid"]).toBe("n"); // the B after it sounded B: it says so now
    s.toggleAccidental(["n"], "ff");
    expect(attrs(s, "n")["accid"]).toBeUndefined();
    expect(attrs(s, "m")["accid"]).toBeUndefined(); // the app's own sign goes when it is no longer needed
    s.undo(); s.undo();
    expect(s.saveDocument()).toBe(plain);
  });

  // Found before the first report of it (2026-11-27): the second dot, like the
  // first, takes its time from what follows — so pressing the key to UN-dot a
  // note beside another note went to two dots and ate a sixteenth of that
  // note. The second dot comes out of rests only.
  it("next to a NOTE the second press takes the dot off, and the note beside it is untouched", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4" dots="1"/><note xml:id="e" pname="d" oct="4" dur="8"/><note xml:id="h" pname="e" oct="4" dur="2"/></layer>`));
    const original = s.saveDocument();
    expect(s.toggleDot("n").dots).toBe(0);
    expect(attrs(s, "n")["dots"]).toBeUndefined();
    expect([attrs(s, "e")["pname"], attrs(s, "e")["dur"], attrs(s, "h")["dur"]]).toEqual(["d", "8", "2"]);
    s.undo();
    expect(s.saveDocument()).toBe(original);
  });

  it("at the barline too: a dotted half and a quarter fill the measure, so the press un-dots", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="2" dots="1"/><note xml:id="q" pname="d" oct="4" dur="4"/></layer>`));
    expect(s.toggleDot("n").dots).toBe(0);
    expect([attrs(s, "q")["pname"], attrs(s, "q")["dur"]]).toEqual(["d", "4"]);
  });

  it("rests follow but the dot cannot have them (a tuplet): the press un-dots, and one undo gives the measure back — beams and all", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4" dots="1"/><rest xml:id="r" dur="8"/><tuplet xml:id="tp" num="3" numbase="2"><rest xml:id="t1" dur="8"/><rest xml:id="t2" dur="8"/><rest xml:id="t3" dur="8"/></tuplet><beam xml:id="bm"><note xml:id="b1" pname="e" oct="4" dur="8"/><note xml:id="b2" pname="f" oct="4" dur="8"/></beam></layer>`));
    const original = s.saveDocument();
    s.toggleDot("n"); // one dot → two: a sixteenth out of the rest that follows
    expect(attrs(s, "n")["dots"]).toBe("2");
    s.undo();
    expect(s.saveDocument()).toBe(original);
    // now with the tuplet right after the note: the second dot would have to come out of it
    const t = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4" dots="1"/><tuplet xml:id="tp" num="3" numbase="2"><rest xml:id="t1" dur="16"/><rest xml:id="t2" dur="16"/><rest xml:id="t3" dur="16"/></tuplet><beam xml:id="bm"><note xml:id="b1" pname="e" oct="4" dur="8"/><note xml:id="b2" pname="f" oct="4" dur="8"/></beam><rest xml:id="r" dur="4"/></layer>`));
    const before = t.saveDocument();
    const r = t.toggleDot("n");
    expect(attrs(t, "n")["dots"]).toBe(r.dots === 0 ? undefined : String(r.dots));
    t.undo();
    expect(t.saveDocument()).toBe(before); // whatever the key did, one undo is the whole of it
    expect(/<tuplet\b/.test(t.saveDocument()) && /<beam\b/.test(t.saveDocument())).toBe(true);
  });

  it("no. 17's rhythm: a double-dotted quarter and a sixteenth, with no tie", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="n" pname="c" oct="4" dur="4"/><rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="2"/></layer>`));
    s.toggleDot("n");
    s.toggleDot("n");
    const xml = s.saveDocument();
    expect(attrs(s, "n")["dots"]).toBe("2");
    expect(/tie=/.test(xml)).toBe(false);
    // the time the dots took came out of the rest after it: a sixteenth is left of that quarter
    expect(/<rest[^>]*dur="16"/.test(xml)).toBe(true);
  });
});

describe("a slur in each voice (the report's bug 10 — no. 12 m48, the user: they are two voices)", () => {
  it("two voices over the same two beats: each takes its own slur, and both stand", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="a1" pname="e" oct="4" dur="4"/><note xml:id="a2" pname="f" oct="4" dur="8"/><rest xml:id="ar" dur="8"/></layer><layer n="2"><note xml:id="b1" pname="b" oct="3" dur="4"/><note xml:id="b2" pname="a" oct="3" dur="8"/><rest xml:id="br" dur="8"/></layer>`, [2, 4]));
    s.toggleSlur("a1", "a2");
    s.toggleSlur("b1", "b2");
    const slurs = [...s.saveDocument().matchAll(/<slur\b[^>]*startid="#([^"]+)"[^>]*endid="#([^"]+)"/g)].map((m) => `${m[1]}-${m[2]}`).sort();
    expect(slurs).toEqual(["a1-a2", "b1-b2"]);
  });
});

describe("a triplet on the last beat (the report's bug 5: 23 of them were saved as rests)", () => {
  const body = (s: DocumentSession) => /<layer n="2"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.replace(/\s*xml:id="[^"]*"/g, "").replace(/\n\s*/g, "");
  const two = (voice2: string, meter: [number, number]) => new DocumentSession(doc(`<layer n="1"><mRest xml:id="v1"/></layer><layer n="2">${voice2}</layer>`, meter));
  const note = (pname: string, oct: number, dur: string) => ({ kind: "note" as const, pname, oct, dur });

  it("no. 42 m11, the lower voice: six eighths' worth, then a³ c⁴ b♭³ as a triplet on beat 4", () => {
    // as the transcriber stands before the last beat: the notes entered, the fourth beat still a quarter rest
    const s = two(`<note pname="f" oct="4" dur="8"/><note pname="c" oct="4" dur="4"/><note pname="a" oct="3" dur="8"/><note pname="c" oct="4" dur="8"/><note pname="b" oct="3" dur="8"/><rest xml:id="beat4" dur="4"/>`, [4, 4]);
    const before = s.saveDocument();
    expect(s.toggleTuplet(["beat4"])).toEqual({ member: "8" }); // the input's length for the next keys
    let at = "beat4";
    for (const [pname, oct] of [["a", 3], ["c", 4], ["b", 3]] as const) {
      at = s.enterEvent(at, note(pname, oct, "8"))!;
      at = s.index.eventsAt(0, 1, 2)[s.index.byId.get(at)!.eventIndex + 1] ?? at;
    }
    expect(body(s)).toMatch(/<note pname="b" oct="3" dur="8"\/><tuplet num="3" numbase="2"><note dur="8" pname="a" oct="3"\/><note dur="8" pname="c" oct="4"\/><note dur="8" pname="b" oct="3"\/><\/tuplet>$/);
    for (let i = 0; i < 4; i++) s.undo();
    expect(s.saveDocument()).toBe(before);
  });

  it("no. 33: a quarter and an eighth in the triplet — the quarter entered on the first member takes the second", () => {
    const s = two(`<note pname="e" oct="4" dur="4"/><rest xml:id="beat2" dur="4"/>`, [2, 4]);
    s.toggleTuplet(["beat2"]);
    const quarter = s.enterEvent("beat2", note("g", 4, "4"))!;
    const last = s.index.eventsAt(0, 1, 2)[s.index.byId.get(quarter)!.eventIndex + 1]!;
    s.enterEvent(last, note("a", 4, "8"));
    expect(body(s)).toMatch(/<tuplet num="3" numbase="2"><note dur="4" pname="g" oct="4"\/><note dur="8" pname="a" oct="4"\/><\/tuplet>$/);
    expect(/tie=/.test(s.saveDocument())).toBe(false); // the campaign wrote it as two tied triplet eighths
  });

  it("taken away again: its notes deleted, the same key folds it into the rest it was", () => {
    const s = two(`<note pname="e" oct="4" dur="4"/><rest xml:id="beat2" dur="4"/>`, [2, 4]);
    const before = body(s);
    s.toggleTuplet(["beat2"]);
    const n = s.enterEvent("beat2", note("g", 4, "8"))!;
    expect(() => s.toggleTuplet([n])).toThrow(/rests after it|empty/); // a note in it, nothing after it: it says how
    s.deleteToRests([n]);
    const member = s.index.eventsAt(0, 1, 2)[1]!;
    expect(s.toggleTuplet([member])).toEqual({ member: null });
    expect(body(s)).toBe(before);
  });

  it("a refusal says why: a dotted rest divides in three by itself", () => {
    const s = two(`<rest xml:id="d" dur="4" dots="1"/><rest dur="8"/>`, [2, 4]);
    expect(() => s.toggleTuplet(["d"])).toThrow(/dotted/);
  });
});

describe("grace notes (the report's bug 6): a grace note takes no time", () => {
  const layerOf = (s: DocumentSession) => /<layer n="1"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.replace(/\s*xml:id="[^"]*"/g, "").replace(/\n\s*/g, "");
  const note = (pname: string, oct: number, dur: string) => ({ kind: "note" as const, pname, oct, dur });
  const rests = (...durs: string[]) => `<layer n="1">${durs.map((d, i) => `<rest xml:id="r${i + 1}" dur="${d}"/>`).join("")}</layer>`;

  it("no. 36 m34: an eighth acciaccatura c⁵ before the eighth chord g⁴ b♭⁴ — refused before a chord, and never as long as its main note", () => {
    const s = new DocumentSession(doc(rests("16", "16", "8"), [1, 4]));
    const grace = s.enterEvent("r1", note("c", 5, "16"))!;
    const main = s.addChordNote(s.enterEvent("r2", note("g", 4, "16"))!, "b", 4, "f")!;
    s.toggleGrace(grace, main); // m: the note leans on the chord, which takes its sixteenth
    expect(layerOf(s)).toMatch(/^<note dur="16" pname="c" oct="5" grace="unacc" stem\.mod="1slash"\/><chord dur="8">.*<\/chord><rest dur="8"\/>$/);
    s.changeDurationStep(grace, 1); // drawn as the eighth the print has: nothing after it moves
    expect(layerOf(s)).toMatch(/^<note dur="8" pname="c" oct="5" grace="unacc" stem\.mod="1slash"\/><chord dur="8">.*<\/chord><rest dur="8"\/>$/);
  });

  it("no. 11 m13: a group of two — a pair at a time, each note's time going to the note they lean on", () => {
    const s = new DocumentSession(doc(rests("32", "32", "16", "8"), [1, 4]));
    const g1 = s.enterEvent("r1", note("d", 5, "32"))!;
    const g2 = s.enterEvent("r2", note("e", 5, "32"))!;
    const main = s.enterEvent("r3", note("f", 5, "16"))!;
    s.toggleGrace(g2, main);
    s.toggleGrace(g1, g2);
    expect(layerOf(s)).toBe(`<note dur="32" pname="d" oct="5" grace="unacc" stem.mod="1slash"/><note dur="32" pname="e" oct="5" grace="unacc" stem.mod="1slash"/><note dur="8" pname="f" oct="5"/><rest dur="8"/>`);
  });

  it("no. 41 m10: a grace on its main note's pitch — made a step away and moved there; the key that made it still cycles it", () => {
    const s = new DocumentSession(doc(rests("16", "16", "8"), [1, 4]));
    const grace = s.enterEvent("r1", note("b", 4, "16"))!;
    const main = s.enterEvent("r2", note("a", 4, "16"))!;
    s.toggleGrace(grace, main);
    s.transposeStep([grace], -1);
    expect(layerOf(s)).toBe(`<note dur="16" pname="a" oct="4" grace="unacc" stem.mod="1slash"/><note dur="8" pname="a" oct="4"/><rest dur="8"/>`);
    s.toggleGrace(grace, main);
    expect(layerOf(s)).toMatch(/grace="acc"/);
  });

  it("a letter typed on a grace gives it that pitch; Delete takes it away; the main note is never touched", () => {
    const GRACED = `<layer n="1"><note xml:id="g" pname="d" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="4"/></layer>`;
    const s = new DocumentSession(doc(GRACED, [1, 4]));
    expect(s.enterEvent("g", note("f", 5, "4"))).toBe("g");
    expect(layerOf(s)).toBe(`<note pname="f" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note pname="c" oct="5" dur="4"/>`);
    s.deleteToRests(["g"]);
    expect(layerOf(s)).toBe(`<note pname="c" oct="5" dur="4"/>`);
    s.undo();
    s.undo();
    expect(layerOf(s)).toBe(`<note pname="d" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note pname="c" oct="5" dur="4"/>`);
  });
});

// "A grace note takes no time" is a claim about every command, so every
// command that takes an event is aimed at a grace, at the note before it and
// at its main note: the measure keeps its length, or the command refuses and
// leaves nothing behind. (Written 2026-11-27 after a first pass through five
// commands; it found the sixth — a merge of a grace with its main note of
// the same pitch came out as one grace, the measure a note short.)
describe("every command, aimed at a grace note and its neighbours", () => {
  const LAYOUTS: [string, string][] = [
    ["a grace on its main note's pitch", `<note xml:id="p" pname="e" oct="5" dur="8"/><note xml:id="g" pname="c" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="4"/><note xml:id="x" pname="d" oct="5" dur="8"/><rest xml:id="r" dur="2"/>`],
    ["a grace on the pitch of the note BEFORE it", `<note xml:id="p" pname="e" oct="5" dur="8"/><note xml:id="g" pname="e" oct="5" dur="16" grace="acc"/><note xml:id="n" pname="c" oct="5" dur="4"/><note xml:id="x" pname="c" oct="5" dur="8"/><rest xml:id="r" dur="2"/>`],
    ["a group of two before a chord", `<note xml:id="p" pname="e" oct="5" dur="8"/><note xml:id="g0" pname="f" oct="5" dur="16" grace="unacc"/><note xml:id="g" pname="d" oct="5" dur="16" grace="unacc"/><chord xml:id="n" dur="4"><note pname="c" oct="5"/><note pname="e" oct="5"/></chord><note xml:id="x" pname="d" oct="5" dur="8"/><rest xml:id="r" dur="2"/>`],
  ];
  const OPS: [string, (s: DocumentSession, id: string) => unknown][] = [
    ["merge with the next", (s, id) => s.mergeWithNext(id)],
    ["split in half", (s, id) => s.splitInHalf(id)],
    ["tie", (s, id) => s.toggleTie(id)],
    ["tuplet of one", (s, id) => s.toggleTuplet([id])],
    ["simile", (s, id) => s.simile(id)],
    ["dot", (s, id) => s.toggleDot(id)],
    ["longer", (s, id) => s.changeDurationStep(id, 1)],
    ["shorter", (s, id) => s.changeDurationStep(id, -1)],
    ["a note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 5, dur: "8" })],
    ["a rest entered", (s, id) => s.enterEvent(id, { kind: "rest", dur: "8" })],
    ["a chord note added", (s, id) => s.addChordNote(id, "a", 5)],
    ["delete", (s, id) => s.deleteToRests([id])],
    ["step up", (s, id) => s.transposeStep([id], 1)],
    ["octave down", (s, id) => s.transposeOctave([id], -1)],
    ["grace cycle with the next", (s, id) => s.toggleGrace(id, s.index.eventsAt(0, 1, 1)[s.index.byId.get(id)!.eventIndex + 1]!)],
  ];
  for (const [name, layer] of LAYOUTS) {
    it(`${name}: the measure keeps its length, or the command refuses and leaves nothing`, () => {
      const wrong: string[] = [];
      let ran = 0;
      for (const [what, op] of OPS) {
        for (const id of ["g", "p", "n"]) {
          const s = new DocumentSession(doc(`<layer n="1">${layer}</layer>`));
          const before = s.saveDocument();
          let refused = false;
          try {
            op(s, id);
            ran++;
          } catch {
            refused = true;
          }
          if (refused && s.saveDocument() !== before) wrong.push(`${what} on ${id}: refused, and left a change`);
          if (validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" }, 1).length) wrong.push(`${what} on ${id}: the measure is no longer four quarters`);
          if (!refused) {
            s.undo();
            if (s.saveDocument() !== before) wrong.push(`${what} on ${id}: one undo does not give the measure back`);
          }
        }
      }
      expect(wrong).toEqual([]);
      expect(ran).toBeGreaterThan(OPS.length); // most of them ran: this is not a list of refusals
    });
  }
});

describe("pickups and short measures (28 pieces had theirs padded with rests)", () => {
  // no. 17, Kleiner Morgenwanderer: 2/4, an eighth upbeat; its first section closes on a 3/8 measure
  const piece = () => new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="2" meter.unit="4" keysig="3s"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><rest xml:id="a1" dur="4"/><rest xml:id="a2" dur="8"/><note xml:id="up" pname="e" oct="4" dur="8"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="b1"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="c1" pname="a" oct="4" dur="2"/></layer></staff><staff n="2"><layer n="1"><note xml:id="d1" pname="a" oct="2" dur="2"/></layer></staff></measure>
<measure n="3" xml:id="m3"><staff n="1"><layer n="1"><note xml:id="e1" pname="a" oct="4" dur="4" dots="1"/><rest xml:id="e2" dur="8"/></layer></staff><staff n="2"><layer n="1"><note xml:id="f1" pname="a" oct="2" dur="4" dots="1"/><rest xml:id="f2" dur="8"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`);
  const measureOf = (s: DocumentSession, id: string) => new RegExp(`<measure\\b[^>]*xml:id="${id}"[^>]*>`).exec(s.saveDocument())![0];
  const staff1 = (s: DocumentSession, m: number) => s.index.eventsAt(m, 1, 1).map((id) => `${s.index.byId.get(id)!.tag}`).join(" ");

  it("the upbeat: the measure is cut to its eighth and is measure 0; the print's numbers and the file's agree again", () => {
    const s = piece();
    const before = s.saveDocument();
    expect(s.toggleShortMeasure(0)).toBe("pickup");
    expect(measureOf(s, "m1")).toMatch(/n="0"/);
    expect(measureOf(s, "m1")).toMatch(/metcon="false"/);
    expect([measureOf(s, "m2"), measureOf(s, "m3")].map((m) => /n="(\d+)"/.exec(m)![1])).toEqual(["1", "2"]);
    expect(staff1(s, 0)).toBe("note");
    expect(s.index.eventsAt(0, 2, 1).map((id) => s.index.byId.get(id)!.tag)).toEqual(["rest"]); // no measure rest in a short measure
    s.undo();
    expect(s.saveDocument()).toBe(before);
  });

  it("the short close: the 3/8 that completes the upbeat keeps its number", () => {
    const s = piece();
    s.toggleShortMeasure(0);
    expect(s.toggleShortMeasure(2)).toBe("close");
    expect(measureOf(s, "m3")).toMatch(/metcon="false"/);
    expect(measureOf(s, "m3")).toMatch(/n="2"/);
    expect(staff1(s, 2)).toBe("note");
  });

  it("the 3/8 close and the eighth upbeat after it are one bar (the second round): the upbeat takes the close's number, in one undo step", () => {
    // the same piece with its second part begun: m3 closes on 3/8 before the repeat, m4 is the upbeat of what follows
    const s = new DocumentSession(piece().saveDocument().replace("</section>", `<measure n="4" xml:id="m4"><staff n="1"><layer n="1"><rest xml:id="g1" dur="4"/><rest xml:id="g2" dur="8"/><note xml:id="up2" pname="e" oct="4" dur="8"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="h1"/></layer></staff></measure>
<measure n="5" xml:id="m5"><staff n="1"><layer n="1"><note xml:id="i1" pname="a" oct="4" dur="2"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="j1"/></layer></staff></measure></section>`));
    const numbers = () => ["m1", "m2", "m3", "m4", "m5"].map((id) => /n="(\d+)"/.exec(measureOf(s, id))![1]);
    s.toggleShortMeasure(0);
    s.toggleShortMeasure(2);
    expect(numbers()).toEqual(["0", "1", "2", "3", "4"]);
    const before = s.saveDocument();
    expect(s.toggleShortMeasure(3)).toBe("pickup");
    expect(numbers()).toEqual(["0", "1", "2", "2", "3"]);
    s.undo();
    expect(s.saveDocument()).toBe(before);
    s.redo();
    expect(numbers()).toEqual(["0", "1", "2", "2", "3"]);
    s.toggleShortMeasure(3); // filled out again: a bar of its own
    expect(numbers()).toEqual(["0", "1", "2", "3", "4"]);
  });

  it("typing in a short measure fills the time that is in it, never more", () => {
    const s = piece();
    s.toggleShortMeasure(0);
    const before = s.saveDocument();
    expect(() => s.enterEvent("up", { kind: "note", pname: "f", oct: 4, dur: "4" })).toThrow(/boundary/);
    expect(s.saveDocument()).toBe(before);
    s.enterEvent("up", { kind: "note", pname: "f", oct: 4, dur: "8" });
    expect(staff1(s, 0)).toBe("note");
    expect(validateMeasureDurations(s.score.measures[0]!, { count: "2", unit: "4" })).toHaveLength(0);
  });

  it("insert and delete keep the count from 0 while the pickup is there", () => {
    const s = piece();
    s.toggleShortMeasure(0);
    s.insertMeasures(1, 1);
    expect(s.score.measures.map((m) => m.attrs["n"])).toEqual(["0", "1", "2", "3"]);
    s.deleteMeasures(1, 1);
    expect(s.score.measures.map((m) => m.attrs["n"])).toEqual(["0", "1", "2"]);
  });

  it("says why it will not: a full measure, an empty one", () => {
    const s = piece();
    expect(() => s.toggleShortMeasure(1)).toThrow(/no rests in common/);
    s.deleteToRests(["c1", "d1"]);
    expect(() => s.toggleShortMeasure(1)).toThrow(/nothing is entered/);
  });
});

// A short measure is exempt from the duration check, so nothing but its own
// rule holds it: every voice as long as the measure, and no measure rest in
// it. Every command that can touch a measure is aimed at a pickup (and at
// the full measure beside it): the rule holds after it, every full measure
// is still full, or the command refuses and leaves nothing. (Written
// 2026-11-27 after the toggle alone was tested: a voice or a staff added
// over a pickup got a whole-measure rest, and a paste went in at the
// meter's length.)
describe("every command, aimed at a short measure and its neighbour", () => {
  const piece = () => {
    const s = new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="2" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><rest xml:id="a1" dur="4"/><note xml:id="up" pname="e" oct="4" dur="8"/><note xml:id="up2" pname="f" oct="4" dur="8"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="b1"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="c1" pname="a" oct="4" dur="4"/><note xml:id="c2" pname="b" oct="4" dur="4"/></layer></staff><staff n="2"><layer n="1"><note xml:id="d1" pname="a" oct="2" dur="2"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`);
    s.toggleShortMeasure(0);
    return s;
  };
  const broken = (s: DocumentSession): string[] => {
    const out: string[] = [];
    s.score.measures.forEach((measure, i) => {
      if (measure.attrs["metcon"] !== "false") {
        if (validateMeasureDurations(measure, { count: "2", unit: "4" }).length) out.push(`m${i + 1} is no longer a full measure`);
        return;
      }
      if (findAll(measure, "mRest").length || findAll(measure, "mSpace").length || findAll(measure, "mRpt").length) out.push(`m${i + 1}, a short measure, holds a whole-measure event`);
      // (a voice with a beat repeat in it does not say its length in written values: the core counts it "unresolved")
      const lengths = new Set(findAll(measure, "layer").map((l) => layerDuration(l)).filter((d) => d.unresolved === 0).map((d) => `${d.total.num}/${d.total.den}`));
      if (lengths.size > 1) out.push(`m${i + 1}, a short measure, has voices of ${[...lengths].join(" and ")}`);
    });
    return out;
  };
  const OPS: [string, (s: DocumentSession) => unknown][] = [
    ["a note that fits", (s) => s.enterEvent("up", { kind: "note", pname: "g", oct: 4, dur: "8" })],
    ["a note too long for it", (s) => s.enterEvent("up", { kind: "note", pname: "g", oct: 4, dur: "2" })],
    ["a rest on its note", (s) => s.enterEvent("up", { kind: "rest", dur: "8" })],
    ["a chord note", (s) => s.addChordNote("up", "g", 4)],
    ["delete its notes", (s) => s.deleteToRests(["up", "up2"])],
    ["dot", (s) => s.toggleDot("up")],
    ["longer", (s) => s.changeDurationStep("up", 1)],
    ["shorter", (s) => s.changeDurationStep("up", -1)],
    ["merge", (s) => s.mergeWithNext("up")],
    ["split", (s) => s.splitInHalf("up")],
    ["triplet", (s) => s.toggleTuplet(["up"])],
    ["simile", (s) => s.simile("up")],
    ["measure repeat", (s) => s.measureRepeat({ measureIndex: 0, staffN: 1, layerN: 1, eventIndex: 0 })],
    ["a voice from the start", (s) => s.addVoice(1, 0)],
    ["a voice from the next measure", (s) => s.addVoice(1, 1)],
    ["a staff", (s) => s.addStaff()],
    ["a measure before it", (s) => s.insertMeasures(0, 1)],
    ["a measure after it", (s) => s.insertMeasures(1, 1)],
    ["duplicate it", (s) => s.duplicateMeasures(0, 1)],
    ["delete the measure after it", (s) => s.deleteMeasures(1, 1)],
    ["paste the full measure onto it", (s) => { const f = s.copyBlock({ measureFrom: 1, measureTo: 1, staffFrom: 1, staffTo: 2 })!; const plan = s.planPaste(f, 0, 1); if (!plan.ok) throw new Error(plan.reason); return s.pasteReplace(f, 0, 1); }],
    ["paste it onto the full measure", (s) => { const f = s.copyBlock({ measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 2 })!; const plan = s.planPaste(f, 1, 1); if (!plan.ok) throw new Error(plan.reason); return s.pasteReplace(f, 1, 1); }],
    ["paste it onto itself", (s) => { const f = s.copyBlock({ measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 2 })!; const plan = s.planPaste(f, 0, 1); if (!plan.ok) throw new Error(plan.reason); return s.pasteReplace(f, 0, 1); }],
    ["repeat barlines", (s) => s.toggleRepeat(0, 1)],
    ["the toggle again", (s) => s.toggleShortMeasure(0)],
    ["the toggle on the full measure", (s) => s.toggleShortMeasure(1)],
  ];

  it("the short measure keeps its rule and the full one stays full — or the command refuses and leaves nothing", () => {
    expect(broken(piece())).toEqual([]);
    const wrong: string[] = [];
    let ran = 0;
    for (const [what, op] of OPS) {
      const s = piece();
      const before = s.saveDocument();
      let refused = false;
      try {
        op(s);
        ran++;
      } catch {
        refused = true;
      }
      if (refused && s.saveDocument() !== before) wrong.push(`${what}: refused, and left a change`);
      wrong.push(...broken(s).map((b) => `${what}: ${b}`));
      if (!refused) {
        s.undo();
        if (s.saveDocument() !== before) wrong.push(`${what}: one undo does not give the score back`);
      }
    }
    expect(wrong).toEqual([]);
    expect(ran).toBeGreaterThan(OPS.length / 2);
  });
});

describe("one note of a chord under its other name (the report's bug 7)", () => {
  // no. 23, Reiterstück, m14–15 (one flat, 6/8): m14 ends on a G♯; m15 opens with G♯ D F♯, tied from it.
  // A MIDI key under one flat enters A♭, the chord was saved A♭ D F♯, and the tie was refused.
  const piece = () => new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="6" meter.unit="8" keysig="1f"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>
<measure n="14" xml:id="m14"><staff n="1"><layer n="1"><rest xml:id="a0" dur="2"/><rest xml:id="a1" dur="8" dots="1"/><note xml:id="gs" pname="g" oct="4" dur="16" accid="s"/></layer></staff></measure>
<measure n="15" xml:id="m15"><staff n="1"><layer n="1"><rest xml:id="b0" dur="4"/><rest xml:id="b1" dur="2"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`);
  const notesOf = (s: DocumentSession, chordId: string) => s.chordNotes(chordId).map((n) => `${n.pname}${n.accid ?? ""}${n.oct}`).join(" ");

  it("no. 23 m15: the A♭ a MIDI key entered becomes the print's G♯, and the tie from the G♯ before it is made", () => {
    const s = piece();
    // three keys held: A♭4 (68), D5 (74), F♯5 (78) — spelled as the key reads them
    const low = s.spellMidi(68, "b0");
    expect(low).toEqual({ pname: "a", oct: 4, accid: "f" });
    let chord = s.enterEvent("b0", { kind: "note", ...low, dur: "4" })!;
    for (const key of [74, 78]) {
      const sp = s.spellMidi(key, chord, true);
      chord = s.addChordNote(chord, sp.pname, sp.oct, sp.accid)!;
    }
    expect(notesOf(s, chord)).toBe("af4 d5 fs5");
    expect(() => s.toggleTie("gs")).toThrow(/same pitch/); // the report's refusal: G♯ and A♭ are two names
    const lowId = s.chordNotes(chord)[0]!.id;
    expect(s.respell(chord, lowId)).toBe("A♭4 → G♯4");
    expect(notesOf(s, chord)).toBe("gs4 d5 fs5");
    s.toggleTie("gs");
    const xml = s.saveDocument();
    expect(/<note[^>]*xml:id="gs"[^>]*tie="i"/.test(xml)).toBe(true);
    // the held G♯ carries no sign of its own (a tie takes it off), and sounds G♯ all the same
    const held = new RegExp(`<note[^>]*xml:id="${lowId}"[^>]*>`).exec(xml)![0];
    expect([/tie="t"/.test(held), /accid="s"/.test(held), /accid\.ges="s"/.test(held)]).toEqual([true, false, true]);
  });

  it("a letter typed onto a chord goes above its top note: c, then G, then C again", () => {
    const s = new DocumentSession(doc(`<layer n="1"><note xml:id="c" pname="c" oct="4" dur="1"/></layer>`));
    expect(s.octaveAbove("c", "g")).toBe(4); // the G above middle C, not the one under it
    const chord = s.addChordNote("c", "g", s.octaveAbove("c", "g")!)!;
    expect(s.octaveAbove(chord, "c")).toBe(5);
    expect(s.octaveAbove(chord, "g")).toBe(5); // the same letter as the top note: an octave above it
    expect(s.octaveAbove(chord, "a")).toBe(4);
  });

  it("…and there is nothing to stand on at a rest", () => {
    const s = new DocumentSession(doc(`<layer n="1"><rest xml:id="r" dur="1"/></layer>`));
    expect(s.octaveAbove("r", "g")).toBeNull();
  });
});

describe("barlines, meter signs, a finger change on a stack (the report's rows on 36, 17 and 7 pieces)", () => {
  const two = () => new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><chord xml:id="c" dur="1"><note pname="d" oct="4"/><note pname="d" oct="5"/></chord></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="n" pname="c" oct="4" dur="1"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`);
  const right = (s: DocumentSession, m: number) => s.score.measures[m]!.attrs["right"];

  it("the barline key: double, final, single — and a repeat sign there is not its to take", () => {
    const s = two();
    expect([s.cycleBarline(1), right(s, 1)]).toEqual(["dbl", "dbl"]);
    expect([s.cycleBarline(1), right(s, 1)]).toEqual(["end", "end"]);
    expect([s.cycleBarline(1), right(s, 1)]).toEqual([null, undefined]);
    s.toggleEndRepeat(0);
    expect(() => s.cycleBarline(0)).toThrow(/repeat/);
  });

  it("an end repeat put where a final barline stands takes its place, and the session says so; undo brings it back", () => {
    const s = two();
    s.cycleBarline(1);
    s.cycleBarline(1);
    expect(s.toggleEndRepeat(1)).toBe(true);
    expect([right(s, 1), s.replacedBarline]).toEqual(["rptend", "end"]);
    s.undo();
    expect(right(s, 1)).toBe("end");
    s.toggleEndRepeat(0);
    expect(s.replacedBarline).toBeUndefined(); // nothing stood there
  });

  it("C is 4/4 with the sign beside it: nothing has to be refitted, and a plain 4/4 takes the sign off", () => {
    const s = two();
    s.changeContext(0, { meter: { count: "4", unit: "4", sym: "common" } });
    expect(s.contexts[0]!.get(1)!.meter).toMatchObject({ count: "4", unit: "4", sym: "common" });
    expect(/meter\.sym="common"/.test(s.saveDocument())).toBe(true);
    s.changeContext(0, { meter: { count: "4", unit: "4" } });
    expect(/meter\.sym/.test(s.saveDocument())).toBe(false);
  });

  it("no. 9 m3: fingers 1 and 4 on a chord, and the change to 5 goes on the 4 — the last of the stack", () => {
    const s = two();
    s.toggleFing("c", "1", false);
    s.toggleFing("c", "4", true);
    s.changeFing("c", "4", "4-5");
    expect(s.fingAt("c")).toEqual(["1", "4-5"]);
    s.undo();
    expect(s.fingAt("c")).toEqual(["1", "4"]);
  });
});

// A hidden rest is an event like any other, and takes its time: every command
// that takes an event is aimed at a space, at the note after it and at the
// rest beside it — the measure keeps its length, or the command refuses and
// leaves nothing (as for a grace note and a short measure).
describe("hidden rests (the report's row on 36 pieces): no. 1 m8, a voice that sings for part of a measure", () => {
  const M8 = `<layer n="1"><note xml:id="top" pname="d" oct="5" dur="1"/></layer><layer n="2"><rest xml:id="r1" dur="2"/><note xml:id="a" pname="a" oct="4" dur="8"/><note xml:id="c" pname="c" oct="5" dur="8"/><note xml:id="b" pname="b" oct="4" dur="8"/><rest xml:id="r2" dur="8"/></layer>`;
  const voice2 = (s: DocumentSession) => /<layer n="2"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.replace(/\n\s*/g, "").replace(/<(\w+) xml:id="(\w+)"[^>]*\/>/g, "$1:$2 ").trim();

  it("the two rests of the print's empty half and eighth are hidden: spaces in the file, their time kept; one undo each", () => {
    const s = new DocumentSession(doc(M8));
    const before = s.saveDocument();
    expect(s.toggleSpace(["r1"])).toBe("hidden");
    expect(s.toggleSpace(["r2"])).toBe("hidden");
    expect(voice2(s)).toBe("space:r1 note:a note:c note:b space:r2");
    expect(validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" })).toHaveLength(0);
    s.undo();
    s.undo();
    expect(s.saveDocument()).toBe(before);
  });

  it("the whole voice selected: its rests go as one, its notes are left alone; the same key shows them again", () => {
    const s = new DocumentSession(doc(M8));
    expect(s.toggleSpace(["r1", "a", "c", "b", "r2"])).toBe("hidden");
    expect(voice2(s)).toBe("space:r1 note:a note:c note:b space:r2");
    expect(s.toggleSpace(["r1", "a", "c", "b", "r2"])).toBe("shown");
    expect(voice2(s)).toBe("rest:r1 note:a note:c note:b rest:r2");
  });

  // What is left of a hidden rest stays hidden (2026-11-27: a note typed on one, or a dot that took
  // part of one, wrote its remainder as VISIBLE rests — the voice came back half shown).
  it("a note typed on a hidden rest leaves the rest of it hidden", () => {
    const s = new DocumentSession(doc(M8));
    s.toggleSpace(["r1"]);
    s.enterEvent("r1", { kind: "note", pname: "f", oct: 4, dur: "8" });
    const layer = /<layer n="2"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!;
    expect((layer.match(/<(note|rest|space)\b/g) ?? []).slice(0, 3).join(" ")).toMatch(/^<note <space/);
    expect(/<rest [^>]*dur="(4|8)"[^>]*\/>\s*<note[^>]*xml:id="a"/.test(layer)).toBe(false); // no visible rest before the print's first note
    expect(validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" })).toHaveLength(0);
  });

  it("a dot that takes its time from a hidden rest leaves what is left of it hidden; from a visible one, visible", () => {
    const hidden = new DocumentSession(doc(M8));
    hidden.toggleSpace(["r2"]);
    hidden.toggleDot("b"); // the last eighth takes a sixteenth of the hidden eighth after it
    expect(/<space [^>]*dur="16"/.test(hidden.saveDocument())).toBe(true);
    expect(/<rest [^>]*dur="16"/.test(hidden.saveDocument())).toBe(false);
    const visible = new DocumentSession(doc(M8));
    visible.toggleDot("b");
    expect(/<rest [^>]*dur="16"/.test(visible.saveDocument())).toBe(true);
  });

  it("a pickup cut from a measure whose other voice is hidden: that voice stays hidden at the new length", () => {
    const s = new DocumentSession(doc(`<layer n="1"><rest xml:id="p0" dur="2" dots="1"/><note xml:id="up" pname="g" oct="4" dur="4"/></layer><layer n="2"><rest xml:id="h1" dur="2"/><rest xml:id="h2" dur="2"/></layer>`));
    s.toggleSpace(["h1", "h2"]);
    s.toggleShortMeasure(0);
    const layer = /<layer n="2"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!;
    expect((layer.match(/<(rest|space)\b[^>]*dur="[^"]*"/g) ?? []).map((t) => t.replace(/ xml:id="[^"]*"/, ""))).toEqual([`<space dur="4"`]);
  });

  it("every command aimed at a hidden rest and its neighbours: the measure keeps its length, or the command refuses and leaves nothing", () => {
    const OPS: [string, (s: DocumentSession, id: string) => unknown][] = [
      ["a note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "8" })],
      ["a note too long", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "1" })],
      ["a rest entered", (s, id) => s.enterEvent(id, { kind: "rest", dur: "8" })],
      ["a chord note", (s, id) => s.addChordNote(id, "g", 4)],
      ["delete", (s, id) => s.deleteToRests([id])],
      ["dot", (s, id) => s.toggleDot(id)],
      ["longer", (s, id) => s.changeDurationStep(id, 1)],
      ["shorter", (s, id) => s.changeDurationStep(id, -1)],
      ["merge", (s, id) => s.mergeWithNext(id)],
      ["split", (s, id) => s.splitInHalf(id)],
      ["triplet", (s, id) => s.toggleTuplet([id])],
      ["simile", (s, id) => s.simile(id)],
      ["tie", (s, id) => s.toggleTie(id)],
      ["hide or show", (s, id) => s.toggleSpace([id])],
      ["grace cycle with the next", (s, id) => s.toggleGrace(id, s.index.eventsAt(0, 1, 2)[s.index.byId.get(id)!.eventIndex + 1]!)],
      ["a fermata", (s, id) => s.toggleMark(id, "fermata")],
    ];
    const wrong: string[] = [];
    let ran = 0;
    for (const [what, op] of OPS) {
      for (const id of ["r1", "a", "b", "r2"]) {
        const s = new DocumentSession(doc(M8));
        s.toggleSpace(["r1"]); // r1 hidden, r2 visible: both kinds of silence in the measure
        const before = s.saveDocument();
        let refused = false;
        try {
          op(s, id);
          ran++;
        } catch {
          refused = true;
        }
        if (refused && s.saveDocument() !== before) wrong.push(`${what} on ${id}: refused, and left a change`);
        if (validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" }).length) wrong.push(`${what} on ${id}: the measure is no longer four quarters`);
        if (!refused) {
          s.undo();
          if (s.saveDocument() !== before) wrong.push(`${what} on ${id}: one undo does not give the measure back`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(ran).toBeGreaterThan(OPS.length * 2);
  });
});

describe("a clef inside a measure (the report's row on 21 pieces)", () => {
  const CLEF_DOC = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="3" dur="4"/><note xml:id="b" pname="g" oct="3" dur="4"/><note xml:id="c" pname="e" oct="4" dur="4"/><note xml:id="d" pname="g" oct="4" dur="4"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="c" oct="5" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const G2 = { shape: "G", line: 2 };
  const F4 = { shape: "F", line: 4 };
  const shape = (s: DocumentSession): string => (/<layer n="1"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.match(/<(note|rest|clef|chord|space|beam|tuplet|beatRpt)\b/g) ?? []).map((t) => t.slice(1)).join(" ");

  it("the session: a treble clef from the third note on, read by that note, the next and the next measure; the bass clef again takes it away", () => {
    const s = new DocumentSession(CLEF_DOC);
    const opened = s.saveDocument();
    expect(s.clefFrom("c", G2)).toBe("set");
    expect(shape(s)).toBe("note note clef note note");
    expect(["a", "b", "c", "d", "z"].map((id) => s.clefAt(id)!.shape)).toEqual(["F", "F", "G", "G", "G"]);
    expect(s.clefFrom("c", F4)).toBe("removed");
    expect(s.saveDocument()).toBe(opened);
    s.undo();
    expect(shape(s)).toBe("note note clef note note");
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });

  it("every command aimed at the notes around the clef: the measure keeps its length and its clef, or the command refuses and leaves nothing", () => {
    const OPS: [string, (s: DocumentSession, id: string) => unknown][] = [
      ["a note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "4" })],
      ["a shorter note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "8" })],
      ["a note too long", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "2" })],
      ["a rest entered", (s, id) => s.enterEvent(id, { kind: "rest", dur: "4" })],
      ["a chord note", (s, id) => s.addChordNote(id, "g", 4)],
      ["delete", (s, id) => s.deleteToRests([id])],
      ["dot", (s, id) => s.toggleDot(id)],
      ["longer", (s, id) => s.changeDurationStep(id, 1)],
      ["shorter", (s, id) => s.changeDurationStep(id, -1)],
      ["merge", (s, id) => s.mergeWithNext(id)],
      ["split", (s, id) => s.splitInHalf(id)],
      ["triplet", (s, id) => s.toggleTuplet([id])],
      ["simile", (s, id) => s.simile(id)],
      ["tie", (s, id) => s.toggleTie(id)],
      ["hide", (s, id) => s.toggleSpace([id])],
      ["grace cycle with the next", (s, id) => s.toggleGrace(id, s.index.eventsAt(0, 1, 1)[s.index.byId.get(id)!.eventIndex + 1]!)],
      ["a fermata", (s, id) => s.toggleMark(id, "fermata")],
      ["a slur over the clef", (s) => s.toggleSlur("b", "c")],
      ["auto-beam", (s) => s.autoBeam([0])],
      ["a step up", (s, id) => s.transposeStep([id], 1)],
      ["another clef there", (s, id) => s.clefFrom(id, { shape: "C", line: 3 })],
    ];
    const wrong: string[] = [];
    let ran = 0;
    for (const [what, op] of OPS) {
      for (const id of ["a", "b", "c", "d"]) {
        const s = new DocumentSession(CLEF_DOC);
        s.clefFrom("c", G2);
        const before = s.saveDocument();
        let refused = false;
        try {
          op(s, id);
          ran++;
        } catch {
          refused = true;
        }
        if (refused && s.saveDocument() !== before) wrong.push(`${what} on ${id}: refused, and left a change`);
        if (validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" }).length) wrong.push(`${what} on ${id}: the measure is no longer four quarters`);
        // the clef that was written is still in the measure, with two quarters of music before it
        const clefs = (s.saveDocument().match(/<clef\b[^>]*shape="G"/g) ?? []).length;
        if (clefs !== 1 && !(what === "another clef there" && id === "c")) wrong.push(`${what} on ${id}: ${clefs} treble clefs in the measure`);
        if (s.clefAt(s.index.eventsAt(1, 1, 1)[0]!)?.shape !== (what === "another clef there" && (id === "c" || id === "d") ? "C" : "G")) wrong.push(`${what} on ${id}: the next measure no longer reads the clef`);
        if (!refused) {
          s.undo();
          if (s.saveDocument() !== before) wrong.push(`${what} on ${id}: one undo does not give the measure back`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(ran).toBeGreaterThan(OPS.length * 2);
  });
});

describe("a barline inside a measure (the report's held list: a double barline between two beats, in two pieces)", () => {
  const BAR_DOC = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="c" pname="e" oct="5" dur="4"/><note xml:id="d" pname="f" oct="5" dur="4"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="g" oct="4" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const inside = (s: DocumentSession): number => (/<measure\b[\s\S]*?<\/measure>/.exec(s.saveDocument())![0].match(/<barLine\b/g) ?? []).length;
  /** The barline key pressed until the barline stands INSIDE the measure, before `c`. */
  const withBarline = (): DocumentSession => {
    const s = new DocumentSession(BAR_DOC);
    for (let i = 0; i < 3; i++) s.cycleBarlines(0, "c");
    return s;
  };

  it("every command aimed at the notes around it: the measure keeps its length, and the barline stays unless the command replaces the measure's content — or it refuses and leaves nothing", () => {
    /** What rewrites the whole of the measure's content: there the barline goes with it. */
    const REPLACES = new Set(["a measure repeat"]);
    const OPS: [string, (s: DocumentSession, id: string) => unknown][] = [
      ["a note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "4" })],
      ["a shorter note entered", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "8" })],
      ["a note too long", (s, id) => s.enterEvent(id, { kind: "note", pname: "f", oct: 4, dur: "2" })],
      ["a rest entered", (s, id) => s.enterEvent(id, { kind: "rest", dur: "4" })],
      ["a chord note", (s, id) => s.addChordNote(id, "g", 4)],
      ["delete", (s, id) => s.deleteToRests([id])],
      ["dot", (s, id) => s.toggleDot(id)],
      ["longer", (s, id) => s.changeDurationStep(id, 1)],
      ["shorter", (s, id) => s.changeDurationStep(id, -1)],
      ["merge", (s, id) => s.mergeWithNext(id)],
      ["split", (s, id) => s.splitInHalf(id)],
      ["triplet", (s, id) => s.toggleTuplet([id])],
      ["simile", (s, id) => s.simile(id)],
      ["tie", (s, id) => s.toggleTie(id)],
      ["hide", (s, id) => s.toggleSpace([id])],
      ["a fermata", (s, id) => s.toggleMark(id, "fermata")],
      ["a slur over it", (s) => s.toggleSlur("b", "c")],
      ["auto-beam", (s) => s.autoBeam([0])],
      ["a step up", (s, id) => s.transposeStep([id], 1)],
      ["a clef there", (s, id) => s.clefFrom(id, { shape: "C", line: 3 })],
      ["a short measure", (s) => { s.deleteToRests(["d"]); s.toggleShortMeasure(0); }],
      ["a measure repeat", (s) => s.measureRepeat({ measureIndex: 0, staffN: 1, layerN: 1, eventIndex: 0 })],
    ];
    const wrong: string[] = [];
    let ran = 0;
    for (const [what, op] of OPS) {
      for (const id of ["a", "b", "c", "d"]) {
        const s = withBarline();
        if (inside(s) !== 1) throw new Error("the fixture has no barline inside the measure");
        const before = s.saveDocument();
        const depth = s.stack.undoDepth;
        let refused = false;
        try {
          op(s, id);
          ran++;
        } catch {
          refused = true;
        }
        if (refused && s.stack.undoDepth === depth && s.saveDocument() !== before) wrong.push(`${what} on ${id}: refused, and left a change`);
        const short = /<measure[^>]*metcon="false"/.test(/<measure\b[\s\S]*?<\/measure>/.exec(s.saveDocument())![0]);
        if (!short && validateMeasureDurations(s.score.measures[0]!, { count: "4", unit: "4" }).length) wrong.push(`${what} on ${id}: the measure is no longer four quarters`);
        if (!REPLACES.has(what) && inside(s) !== 1) wrong.push(`${what} on ${id}: ${inside(s)} barlines inside the measure`);
        while (s.stack.undoDepth > depth) s.undo();
        if (s.saveDocument() !== before) wrong.push(`${what} on ${id}: undone, the measure is not what it was`);
      }
    }
    expect(wrong).toEqual([]);
    expect(ran).toBeGreaterThan(OPS.length * 2);
  });
});

describe("cross-staff notes (the report's row on 16 pieces, 108 times)", () => {
  // No. 15, measure 11, as the campaign saved it: the left hand's six eighths all on the lower staff,
  // where the print draws the first two on the upper one, beamed with the third.
  const M11 = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="6" meter.unit="8" keysig="4s"><staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="11" xml:id="m11">
<staff n="1"><layer n="1">${["g4", "a4", "b4", "c5", "d5", "e5"].map((p, i) => `<note xml:id="r${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"${p === "a4" || p === "b4" ? ' accid="s"' : ""}/>`).join("")}</layer></staff>
<staff n="2"><layer n="1">${["g4", "f4", "d4", "f4", "e4", "c4"].map((p, i) => `<note xml:id="l${i + 1}" pname="${p[0]}" oct="${p[1]}" dur="8"/>`).join("")}</layer><layer n="2"><note xml:id="bass" pname="g" oct="3" dur="2" dots="1"/></layer></staff>
</measure></section></score></mdiv></body></music></mei>`;
  const lowerVoice = (s: DocumentSession): string => (/<staff n="2"[^>]*>\s*<layer n="1"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.match(/<beam\b|<\/beam>|<note\b[^>]*>/g) ?? []).map((t) => (t === "</beam>" ? ")" : t.startsWith("<beam") ? "(" : `${/xml:id="(\w+)"/.exec(t)![1]}${/ staff="(\d)"/.test(t) ? `^${/ staff="(\d)"/.exec(t)![1]}` : ""}`)).join(" ");
  const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const sounds = (s: DocumentSession, id: string): number => {
    const t = new RegExp(`<note[^>]*xml:id="${id}"[^>]*>`).exec(s.saveDocument())![0];
    const a = /accid(?:\.ges)?="(\w+)"/.exec(t)?.[1];
    return (Number(/oct="(\d)"/.exec(t)![1]) + 1) * 12 + STEP[/pname="(\w)"/.exec(t)![1]!]! + (a === "s" ? 1 : a === "f" ? -1 : 0);
  };

  it("No. 15 m11: from the left hand's first eighth to the right hand's second — the first two are drawn above and beamed with the third; no pitch moves; the gesture again brings them home", () => {
    const s = new DocumentSession(M11);
    const opened = s.saveDocument();
    const before = ["l1", "l2", "l3", "l4", "l5", "l6", "r1", "r2", "r3", "r4", "r5", "r6"].map((id) => sounds(s, id));
    expect(s.crossStaff("l1", "r2")).toEqual({ made: "across", count: 2, rests: 0, staffN: 1 });
    expect(lowerVoice(s)).toBe("( l1^1 l2^1 l3 ) ( l4 l5 l6 )");
    expect(["l1", "l2", "l3", "l4", "l5", "l6", "r1", "r2", "r3", "r4", "r5", "r6"].map((id) => sounds(s, id))).toEqual(before);
    expect(s.index.byId.get("l1")).toMatchObject({ staffN: 2, layerN: 1, drawnStaffN: 1 }); // still the left hand's voice
    expect(s.crossStaff("l1", "r2").made).toBe("home");
    s.undo();
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });

  it("a fingering put on a note that is drawn above is written for the upper staff", () => {
    const s = new DocumentSession(M11);
    s.crossStaff("l1", "r2");
    s.toggleFing("l2", "1", false);
    expect(/<fing [^>]*staff="(\d)"[^>]*startid="#l2"/.exec(s.saveDocument())?.[1]).toBe("1");
  });

  it("a dynamic and a hairpin on notes drawn above stay with the left hand's staff — before the gesture or after it (the second round: they went to the other staff, silently)", () => {
    const s = new DocumentSession(M11);
    s.setDynam("l1", "p"); // before the notes go across
    s.crossStaff("l1", "r2");
    s.setDynam("l2", "f"); // and after
    s.cycleHairpin("l1", "l2");
    const staves = (tag: string) => [...s.saveDocument().matchAll(new RegExp(`<${tag} [^>]*staff="(\\d)"`, "g"))].map((m) => m[1]);
    expect([staves("dynam"), staves("hairpin")]).toEqual([["2", "2"], ["2"]]);
    s.crossStaff("l1", "r2"); // home again: nothing of theirs moves
    expect([staves("dynam"), staves("hairpin")]).toEqual([["2", "2"], ["2"]]);
  });

  it("one note of a chord on the other staff (the chord-note box's button): it alone says where it is drawn; again brings it back; one undo step each", () => {
    const s = new DocumentSession(M11.replace('<note xml:id="r1"', '<chord xml:id="ch" dur="8"><note xml:id="lo" pname="b" oct="3"/><note xml:id="r1"').replace(/(xml:id="r1"[^>]*) dur="8"\/>/, "$1/></chord>"));
    const opened = s.saveDocument();
    expect(s.chordNotes("ch").map((n) => n.staff)).toEqual([undefined, undefined]);
    expect(s.chordNoteStaff("ch", "lo")).toEqual({ made: "across", staffN: 2 });
    expect(s.chordNotes("ch").map((n) => n.staff)).toEqual(["2", undefined]);
    expect(s.index.byId.get("ch")).toMatchObject({ staffN: 1, drawnStaffN: 1 });
    expect(() => s.chordNoteStaff("ch", "r1")).toThrow(/alt\+b does that/);
    expect(s.chordNoteStaff("ch", "lo")).toEqual({ made: "home", staffN: 1 });
    s.undo();
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });

  it("beams by hand (the second round): six eighths of the bar under one beam, broken again before the fourth — each one undo step; a note typed in the measure lifts them, as it lifts any beam", () => {
    const s = new DocumentSession(M11);
    const upper = (): string => (/<staff n="1"[^>]*>\s*<layer n="1"[^>]*>([\s\S]*?)<\/layer>/.exec(s.saveDocument())![1]!.match(/<beam\b|<\/beam>|<note\b[^>]*>/g) ?? []).map((t) => (t === "</beam>" ? ")" : t.startsWith("<beam") ? "(" : /xml:id="(r\d)"/.exec(t)?.[1] ?? "new")).join(" ");
    s.autoBeam([0]);
    expect(upper()).toBe("( r1 r2 r3 ) ( r4 r5 r6 )");
    const beamed = s.saveDocument();
    expect(s.joinBeam(["r1", "r2", "r3", "r4", "r5", "r6"])).toEqual({ count: 6, over: false });
    expect(upper()).toBe("( r1 r2 r3 r4 r5 r6 )");
    expect(s.breakBeam("r5")).toEqual([4, 2]);
    expect(upper()).toBe("( r1 r2 r3 r4 ) ( r5 r6 )");
    expect(() => s.breakBeam("r1")).toThrow(/begins its beam/);
    s.undo();
    s.undo();
    expect(s.saveDocument()).toBe(beamed);
    s.redo();
    s.enterEvent("r6", { kind: "note", pname: "e", oct: 5, dur: "8" });
    expect(upper()).toBe("r1 r2 r3 r4 r5 new");
  });

  it("a beam over a barline (the user's gesture): the same join on a selection that reaches into the next measure — one <beamSpan>, one undo step; broken at the barline it is two plain beams; a note typed in either measure takes it off", () => {
    const eighths = (tag: string) => Array.from({ length: 8 }, (_, i) => `<note xml:id="${tag}${i + 1}" pname="c" oct="5" dur="8"/>`).join("");
    const measure = (n: number, tag: string) => `<measure n="${n}" xml:id="bm${n}"><staff n="1"><layer n="1">${eighths(tag)}</layer></staff></measure>`;
    const s = new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score><scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef><section>${measure(1, "a")}${measure(2, "b")}${measure(3, "c")}</section></score></mdiv></body></music></mei>`);
    s.autoBeam([0, 1, 2]);
    const beamed = s.saveDocument();
    const spans = (): string[] => (s.saveDocument().match(/<beamSpan[^>]*>/g) ?? []).map((t) => /plist="([^"]*)"/.exec(t)![1]!.replace(/#/g, ""));
    const beams = (): number => (s.saveDocument().match(/<beam\b/g) ?? []).length;
    expect(s.joinBeam(["a7", "a8", "b1", "b2"])).toEqual({ count: 4, over: true });
    expect([spans(), beams()]).toEqual([["a7 a8 b1 b2"], 6]); // (a1-4) (a5 a6) … (b3 b4) (b5-8) and the third measure's two
    s.undo();
    expect(s.saveDocument()).toBe(beamed);
    s.redo();
    expect(s.breakBeam("b1")).toEqual([2, 2]); // at the barline: each side a beam of its own
    expect([spans(), beams()]).toEqual([[], 8]);
    s.undo();
    expect(spans()).toEqual(["a7 a8 b1 b2"]);
    s.enterEvent("b6", { kind: "note", pname: "e", oct: 5, dur: "8" }); // a rhythm edit in the SECOND measure
    expect([spans(), beams()]).toEqual([[], 5]); // its beams are lifted as ever; the first measure keeps (a1-4) (a5 a6) and gains (a7 a8)
    s.undo();
    expect(spans()).toEqual(["a7 a8 b1 b2"]);
    // the session unbeams the TARGET's measure only (measuresOf). An entry on a note of it that would run over the
    // barline is refused, as ever — and the unbeam rolls back with it: the beam over the barline is where it was
    const joined = s.saveDocument();
    expect(() => s.enterEvent("a7", { kind: "note", pname: "e", oct: 5, dur: "2" })).toThrow(/crosses a beam\/tuplet\/measure boundary/);
    expect(s.saveDocument()).toBe(joined);
    // a half note from a5 fills the measure over a7 a8: the beam goes with the first measure's, and the two notes
    // after the barline — in a measure the session did not unbeam — keep a beam of their own
    s.enterEvent("a5", { kind: "note", pname: "e", oct: 5, dur: "2" });
    const entered = s.saveDocument();
    expect([spans(), /xml:id="a7"/.test(entered), /<beam\b[^>]*>\s*<note[^>]*xml:id="b1"[^>]*\/>\s*<note[^>]*xml:id="b2"[^>]*\/>\s*<\/beam>/.test(entered)]).toEqual([[], false, true]);
    s.undo();
    expect(s.saveDocument()).toBe(joined);
    s.redo();
    expect(s.saveDocument()).toBe(entered);
    s.undo();
    s.autoBeam([0]); // by the meter again
    expect([spans(), beams()]).toEqual([[], 7]); // (a1-4) (a5-8) | (b1 b2) (b3 b4) (b5-8) | two
    expect(() => s.joinBeam(["a8", "c1"])).toThrow(/in one measure or over one barline/);
  });

  it("refused from a note to a note of its own staff's other voice, and nothing changes", () => {
    const s = new DocumentSession(M11);
    const opened = s.saveDocument();
    expect(() => s.crossStaff("l1", "bass")).toThrow(/other/);
    expect(s.saveDocument()).toBe(opened);
  });
});

describe("the side a mark takes, and breath marks (the report's rows on 43 and 10 pieces)", () => {
  const piano = () => new DocumentSession(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1">
<staff n="1"><layer n="1"><note xml:id="rh" pname="e" oct="5" dur="1"/></layer><layer n="2"><note xml:id="rh2" pname="c" oct="5" dur="1"/></layer></staff>
<staff n="2"><layer n="1"><note xml:id="lh" pname="c" oct="3" dur="1"/></layer></staff>
</measure></section></score></mdiv></body></music></mei>`);
  const sides = (s: DocumentSession) => [...s.saveDocument().matchAll(/<fing [^>]*startid="#(\w+)"[^>]*place="(\w+)"[^>]*>([^<]*)</g)].map((m) => `${m[1]}:${m[3]}:${m[2]}`);

  it("a fingering goes where the print puts it: above for the right hand, below for its lower voice and for the left hand", () => {
    const s = piano();
    s.toggleFing("rh", "5", false);
    s.toggleFing("rh2", "2", false);
    s.toggleFing("lh", "5", false);
    expect(sides(s)).toEqual(["rh:5:above", "rh2:2:below", "lh:5:below"]);
  });

  it("the flip key turns a note's fingerings over, a finger added later takes their side, and setting another keeps it", () => {
    const s = piano();
    s.toggleFing("lh", "5", false);
    expect(s.flipPlace("lh")).toBe("fingering above");
    s.toggleFing("lh", "3", true);
    expect(sides(s)).toEqual(["lh:5:above", "lh:3:above"]);
    s.toggleFing("lh", "4", false); // set: one finger, on the side the note's fingers were
    expect(sides(s)).toEqual(["lh:4:above"]);
  });

  it("a fermata under the bass: the flip key, and it is drawn inverted", () => {
    const s = piano();
    s.toggleMark("lh", "fermata");
    expect(s.flipPlace("lh")).toBe("fermata below");
    expect(/<fermata [^>]*place="below"[^>]*form="inv"|<fermata [^>]*form="inv"[^>]*place="below"/.test(s.saveDocument())).toBe(true);
  });

  it("no. 19 m3: a breath mark after a note; the same key makes it a caesura, then takes it away", () => {
    const s = piano();
    const before = s.saveDocument();
    expect(s.cycleBreath("rh")).toBe("breath");
    expect(/<breath [^>]*startid="#rh"/.test(s.saveDocument())).toBe(true);
    expect(s.cycleBreath("rh")).toBe("caesura");
    expect(s.cycleBreath("rh")).toBeNull();
    s.undo(); s.undo(); s.undo();
    expect(s.saveDocument()).toBe(before);
  });
});


describe("an editorial hairpin (the report's parentheses round a hairpin, eleven of them — the user, 2026-11-27: \"we can use the classical lform=\\\"dashed\\\"\")", () => {
  const FOUR = `<layer n="1"><note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="c" pname="e" oct="5" dur="4"/><note xml:id="d" pname="f" oct="5" dur="4"/></layer>`;
  const hairpin = (s: DocumentSession): string => /<hairpin\b[^>]*>/.exec(s.saveDocument())?.[0] ?? "";

  it("the hairpin on a selection's two ends is saved dashed, drawn from that file, and read back as it was written", () => {
    const s = new DocumentSession(doc(FOUR));
    s.cycleHairpin("a", "d");
    expect(hairpin(s)).not.toMatch(/lform/);
    expect(s.editorialHairpin("a", "d")).toBe("dashed");
    expect(hairpin(s)).toMatch(/form="cres"[^>]*lform="dashed"/);
    // what the engraver is handed for the measure has it — the tile, and the page view
    expect(synthesizeTile(s.score, s.contexts, 0).xml).toMatch(/<hairpin\b[^>]*lform="dashed"/);
    expect(s.serializeForPageView()).toMatch(/<hairpin\b[^>]*lform="dashed"/);
    // …and a file saved so opens so
    const again = new DocumentSession(s.saveDocument());
    expect(hairpin(again)).toBe(hairpin(s));
    expect(again.editorialHairpin("a", "d")).toBe("solid");
    expect(hairpin(again)).not.toMatch(/lform/);
  });

  it("one undo step each way, and the parentheses key on a single note is what it was", () => {
    const s = new DocumentSession(doc(FOUR));
    s.cycleHairpin("a", "d");
    const solid = s.saveDocument();
    s.editorialHairpin("a", "d");
    s.undo();
    expect(s.saveDocument()).toBe(solid);
    expect(() => s.toggleEnclose("a")).toThrow(/An editorial hairpin is drawn dashed: select it from its first note to its last/);
    expect(() => s.editorialHairpin("a", "c")).toThrow(/no hairpin from the first of these notes to the last/);
    expect(s.saveDocument()).toBe(solid);
  });
});

describe("the tempo's note value (the report's row on 19 pieces: \"M.M. is given as a half note = 66 … entered as 132\")", () => {
  const TWO = doc(`<layer n="1"><note xml:id="a" pname="c" oct="5" dur="1"/></layer>`);

  it("a half note = 66 is saved with the print's number and unit, plays at the same speed, and the page view prints the half note", () => {
    const s = new DocumentSession(TWO);
    s.setTempo(66, { dur: "2", dots: 0 });
    expect(s.saveDocument()).toMatch(/<scoreDef\b[^>]*midi\.bpm="132"[^>]*mm="66"[^>]*mm\.unit="2"/);
    expect(s.tempo()).toBe(132); // what a player — and a plugin's document.tempo — reads: quarters, as before
    expect(s.tempoMark()).toEqual({ value: 66, unit: { dur: "2", dots: 0 } });
    const page = s.serializeForPageView();
    expect(page).toMatch(/<tempo\b[^>]*midi\.bpm="132"[^>]*><rend fontfam="smufl"><\/rend> = 66<\/tempo>/);
    // the mark is drawn for the page, never written into the file
    expect(s.saveDocument()).not.toMatch(/<tempo\b/);
  });

  it("a dotted quarter = 54; and in quarters the page prints the ♩ it always did", () => {
    const s = new DocumentSession(TWO);
    s.setTempo(54, { dur: "4", dots: 1 });
    expect(s.tempo()).toBe(81);
    expect(s.serializeForPageView()).toMatch(/<rend fontfam="smufl"><\/rend> = 54/);
    s.setTempo(120);
    expect(s.serializeForPageView()).toMatch(/<tempo\b[^>]*>♩ = 120<\/tempo>/);
    expect(s.saveDocument()).not.toMatch(/mm(\.unit|\.dots)?="/);
  });
});

describe("a subtitle (the report's row on five pieces: printed under the title)", () => {
  const HEADED = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>Melodie</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1"><staff n="1"><layer n="1"><mRest/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const titles = (xml: string) => [...xml.matchAll(/<title\b([^>]*)>([^<]*)<\/title>/g)].map((m) => `${/type="(\w+)"/.exec(m[1]!)?.[1] ?? "main"}:${m[2]}`).join(" | ");

  it("written beside the title as MEI's subordinate title, changed, taken away — each one undo step, the file back to the byte", () => {
    const s = new DocumentSession(HEADED);
    const opened = s.saveDocument();
    s.setTitle("Melodie", "Album für die Jugend, No. 1");
    expect(titles(s.saveDocument())).toBe("main:Melodie | subordinate:Album für die Jugend, No. 1");
    expect(s.subtitle()).toBe("Album für die Jugend, No. 1");
    s.setTitle("Melodie", "Op. 68");
    expect(titles(s.saveDocument())).toBe("main:Melodie | subordinate:Op. 68");
    s.setTitle("Melodie", "");
    expect(titles(s.saveDocument())).toBe("main:Melodie");
    s.undo(); s.undo();
    expect(titles(s.saveDocument())).toBe("main:Melodie | subordinate:Album für die Jugend, No. 1");
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });

  it("the title alone, set as before, leaves a subtitle the file has; and the page view is handed both", () => {
    const s = new DocumentSession(HEADED);
    s.setTitle("Melodie", "Op. 68");
    s.setTitle("Melody");
    expect(titles(s.saveDocument())).toBe("main:Melody | subordinate:Op. 68");
    expect(titles(s.serializeForPageView())).toBe("main:Melody | subordinate:Op. 68");
  });

  it("in a file with no head at all, both are created — and undo takes the whole head away again", () => {
    const s = new DocumentSession(doc(`<layer n="1"><mRest/></layer>`));
    const opened = s.saveDocument();
    s.setTitle("Stückchen", "Nicht schnell");
    expect(titles(s.saveDocument())).toBe("main:Stückchen | subordinate:Nicht schnell");
    s.undo();
    expect(s.saveDocument()).toBe(opened);
  });
});
