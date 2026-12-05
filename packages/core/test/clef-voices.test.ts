/**
 * A clef inside a measure is the staff's (clefs.ts, 2026-12-02; the second
 * transcription round, Concone's Leçon 33 m35: written in one voice, the
 * other voice of the staff was drawn under the old clef).
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, buildScore, serialize, findAll, childElements, ensureIds, resolveContexts, synthesizeTile, CommandStack,
  InlineClefCommand, WithNothingStranded, clefInForce, addClefCopies, removeClefCopies, withClefCopies, isClefCopy,
  EndClefCommand, ChangeContextCommand, InsertMeasuresCommand, ChangeDurationCommand, ReplaceEntryCommand, JoinBeamCommand, clefEndingVoice, dropClefCopies, frac,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom, parse } from "./helpers.js";

const doc = (v1: string, v2: string, next = `<mRest xml:id="n1"/>`, next2 = `<mRest xml:id="n2"/>`) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${v1}</layer><layer n="2">${v2}</layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1">${next}</layer><layer n="2">${next2}</layer></staff></measure></section></score></mdiv></body></music></mei>`;
const V1 = `<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="c" oct="4" dur="2"/>`;
const F = { shape: "F", line: 4 };

function open(xml: string) {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  const stack = new CommandStack();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return {
    score, ctx,
    snapshot: () => serialize(score.scoreEl),
    run: <T extends Command>(cmd: T): T => (stack.execute(ctx(), new WithNothingStranded(cmd)), cmd),
    undo: () => void stack.undo(ctx()),
    clefAt: (id: string) => { const c = clefInForce(score, resolveContexts(score), buildEventIndex(score), id); return c ? `${c.shape}${c.line}` : null; },
    /** Each voice of measure 1 as a tile has it: its events by id, a clef as [F4], a hidden copy as (F4). */
    tileVoices: (): string[] => {
      const tile = buildScore(parse(synthesizeTile(score, resolveContexts(score), 0).xml));
      return findAll(tile.measures[0]!, "layer").map((l) => voice(l));
    },
  };
}
const voice = (layer: import("../src/index.js").CoreElement): string => {
  const walk = (el: import("../src/index.js").CoreElement): string[] =>
    childElements(el).flatMap((c) => (c.tag === "clef" ? [isClefCopy(c) ? `(${c.attrs["shape"]}${c.attrs["line"]})` : `[${c.attrs["shape"]}${c.attrs["line"]}]`] : c.tag === "beam" || c.tag === "tuplet" ? walk(c) : [c.attrs["xml:id"] ?? c.tag]));
  return walk(layer).join(" ");
};
const docVoices = (score: CoreScore): string[] => findAll(score.measures[0]!, "layer").map(voice);

describe("a clef inside a measure reaches every voice of its staff", () => {
  it("the document holds it once; a tile is drawn with a hidden copy in the other voice, before its note at that moment", () => {
    const d = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="2"/><note xml:id="q" pname="c" oct="3" dur="2"/>`));
    d.run(new InlineClefCommand("b", F));
    expect(docVoices(d.score)).toEqual(["a [F4] b", "p q"]);
    // (a tile parsed back drops the copies, as any file opened does: read the tile's text itself)
    const xml = synthesizeTile(d.score, resolveContexts(d.score), 0).xml;
    expect(xml.match(/<clef\b[^>]*>/g)).toHaveLength(2);
    expect(xml).toMatch(/<note[^>]*xml:id="p"[^>]*\/>\s*<clef copyof="#[^"]+" shape="F" line="4" visible="false"\/>\s*<note[^>]*xml:id="q"/);
    expect(d.tileVoices()).toEqual(["a [F4] b", "p q"]);
  });

  it("the other voice's next note comes LATER than the clef: the copy stands before that note; a voice that holds through gets none", () => {
    const later = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="2" dots="1"/><note xml:id="q" pname="c" oct="3" dur="4"/>`));
    later.run(new InlineClefCommand("b", F));
    expect(synthesizeTile(later.score, resolveContexts(later.score), 0).xml).toMatch(/xml:id="p"[^>]*\/>\s*<clef copyof[^>]*visible="false"\/>\s*<note[^>]*xml:id="q"/);
    const held = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="1"/>`));
    held.run(new InlineClefCommand("b", F));
    expect(synthesizeTile(held.score, resolveContexts(held.score), 0).xml.match(/<clef\b/g)).toHaveLength(1);
  });

  it("every reading is by the staff's time: the other voice's note after the clef is under it, the one before is not — and so is the next measure", () => {
    const d = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="4"/><note xml:id="q" pname="c" oct="4" dur="4"/><note xml:id="r" pname="c" oct="3" dur="4"/><note xml:id="s" pname="c" oct="3" dur="4"/>`));
    d.run(new InlineClefCommand("b", F));
    expect(["p", "q", "r", "s", "a", "b"].map(d.clefAt)).toEqual(["G2", "G2", "F4", "F4", "G2", "F4"]);
    expect(resolveContexts(d.score)[1]!.get(1)!.clef).toMatchObject({ shape: "F", line: 4 });
  });

  it("from the other voice: the clef already in force there is refused as such; another one is that voice's own change", () => {
    const d = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="4"/><note xml:id="q" pname="c" oct="4" dur="4"/><note xml:id="r" pname="c" oct="3" dur="4"/><note xml:id="s" pname="c" oct="3" dur="4"/>`));
    d.run(new InlineClefCommand("b", F));
    expect(() => d.run(new InlineClefCommand("s", F))).toThrow(/already in force/);
    expect(d.run(new InlineClefCommand("s", { shape: "G", line: 2 })).made).toBe("set");
    expect(docVoices(d.score)).toEqual(["a [F4] b", "p q r [G2] s"]);
    expect(d.clefAt("s")).toBe("G2");
    // …and voice 1 needs no copy of ITS OWN clef, voice 2 none where it has its own: one copy each way, at most
    const xml = synthesizeTile(d.score, resolveContexts(d.score), 0).xml;
    expect(xml.match(/copyof=/g)).toHaveLength(1); // voice 2 gets voice 1's F before r; voice 1 has no event at or after s's moment
  });

  it("two changes pass while the other voice holds: its next note gets the LATER one only", () => {
    const d = open(doc(`<note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="c" oct="4" dur="4"/><note xml:id="c" pname="c" oct="5" dur="4"/><note xml:id="e" pname="c" oct="5" dur="4"/>`, `<note xml:id="p" pname="c" oct="4" dur="2" dots="1"/><note xml:id="q" pname="c" oct="5" dur="4"/>`));
    d.run(new InlineClefCommand("b", F));
    d.run(new InlineClefCommand("c", { shape: "C", line: 3 }));
    const copies = synthesizeTile(d.score, resolveContexts(d.score), 0).xml.match(/<clef copyof[^>]*>/g) ?? [];
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatch(/shape="C" line="3"/);
    expect(d.clefAt("q")).toBe("C3");
  });

  it("a copy is not the document's: added and taken out again, the bytes are the same; a file with copies opens without them, and saves the same file again", () => {
    const d = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="2"/><note xml:id="q" pname="c" oct="3" dur="2"/>`));
    d.run(new InlineClefCommand("b", F));
    const plain = d.snapshot();
    const added = addClefCopies(d.score.measures[0]!);
    expect(added).toHaveLength(1);
    removeClefCopies(added);
    expect(d.snapshot()).toBe(plain);
    const saved = withClefCopies(d.score.measures, () => serialize(d.score.scoreEl));
    expect(saved).toMatch(/copyof=/);
    expect(d.snapshot()).toBe(plain);
    const again = buildScore(parse(saved));
    expect(serialize(again.scoreEl)).toBe(plain);
    expect(withClefCopies(again.measures, () => serialize(again.scoreEl))).toBe(saved);
  });

  it("a file that has the clef in both voices already, unmarked (another program's way), is left as it is: no copy, nothing dropped", () => {
    const both = doc(`<note xml:id="a" pname="c" oct="5" dur="2"/><clef xml:id="k1" shape="F" line="4"/><note xml:id="b" pname="c" oct="4" dur="2"/>`, `<note xml:id="p" pname="c" oct="4" dur="2"/><clef xml:id="k2" shape="F" line="4"/><note xml:id="q" pname="c" oct="3" dur="2"/>`);
    const d = open(both);
    expect(docVoices(d.score)).toEqual(["a [F4] b", "p [F4] q"]);
    expect(addClefCopies(d.score.measures[0]!)).toHaveLength(0);
    expect(resolveContexts(d.score)[1]!.get(1)!.clef).toMatchObject({ shape: "F", line: 4 });
  });

  it("removing the clef takes its effect from every voice at once — there is nothing else to remove", () => {
    const d = open(doc(V1, `<note xml:id="p" pname="c" oct="4" dur="2"/><note xml:id="q" pname="c" oct="3" dur="2"/>`));
    const opened = d.snapshot();
    d.run(new InlineClefCommand("b", F));
    expect(d.run(new InlineClefCommand("b", { shape: "G", line: 2 })).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    expect(synthesizeTile(d.score, resolveContexts(d.score), 0).xml).not.toMatch(/<clef\b/);
    expect(d.clefAt("q")).toBe("G2");
  });
});

// The piece's first measure (2026-12-02; five pieces of op. 68 start the lower staff in one clef and change before
// its first note): there the measure's clef is the staff's own, and a clef before the first event is a change from it.
describe("a clef before the piece's first note", () => {
  const TWO = `<note xml:id="p" pname="c" oct="4" dur="2"/><note xml:id="q" pname="c" oct="3" dur="2"/>`;
  it("written before the first event, after the staff's own: every voice reads it from the first moment, and the next measure begins under it", () => {
    const d = open(doc(V1, TWO, `<note xml:id="n1" pname="c" oct="4" dur="1"/>`));
    const opened = d.snapshot();
    expect(d.run(new InlineClefCommand("a", F)).made).toBe("set");
    expect(docVoices(d.score)).toEqual(["[F4] a b", "p q"]);
    expect(findAll(d.score.scoreEl, "staffDef")[0]!.attrs["clef.shape"]).toBe("G"); // the staff's own clef is still the staff's
    expect(["a", "b", "p", "q", "n1"].map(d.clefAt)).toEqual(["F4", "F4", "F4", "F4", "F4"]);
    expect(resolveContexts(d.score)[0]!.get(1)!.clef).toMatchObject({ shape: "G", line: 2 }); // what the measure BEGINS with: the tile draws it, then the change
    expect(resolveContexts(d.score)[1]!.get(1)!.clef).toMatchObject({ shape: "F", line: 4 });
    // the tile: the change in the voice that has it, a hidden copy in the other, before its first note
    const xml = synthesizeTile(d.score, resolveContexts(d.score), 0).xml;
    expect(xml).toMatch(/<staffDef[^>]*clef\.shape="G"/);
    expect(xml).toMatch(/<layer n="1"[^>]*>\s*<clef[^>]*shape="F"[^>]*\/>\s*<note[^>]*xml:id="a"/);
    expect(xml).toMatch(/<layer n="2"[^>]*>\s*<clef copyof="#[^"]+" shape="F" line="4" visible="false"\/>\s*<note[^>]*xml:id="p"/);
    // another clef there replaces it; the staff's own takes it away; undone, the bytes come back
    expect(d.run(new InlineClefCommand("a", { shape: "C", line: 3 })).made).toBe("changed");
    expect(d.run(new InlineClefCommand("a", { shape: "G", line: 2 })).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    d.undo(); d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("refused, and nothing changed: the staff's own clef asked for where there is no change — and the first event of any later measure, where the clef is the measure's", () => {
    const d = open(doc(V1, TWO, `<note xml:id="n1" pname="c" oct="4" dur="1"/>`));
    const opened = d.snapshot();
    expect(() => d.run(new InlineClefCommand("a", { shape: "G", line: 2 }))).toThrow(/already in force/);
    expect(() => d.run(new InlineClefCommand("n1", F))).toThrow(/the clef is the measure's/);
    expect(d.snapshot()).toBe(opened);
  });

  it("the second voice's first note can carry it as well: the first voice reads it from the same moment", () => {
    const d = open(doc(V1, TWO));
    d.run(new InlineClefCommand("p", F));
    expect(docVoices(d.score)).toEqual(["a b", "[F4] p q"]);
    expect(["a", "p"].map(d.clefAt)).toEqual(["F4", "F4"]);
  });
});

// The piece's last measure (the user, 2026-12-05: a change of clef "at the end of the last measure … when we have a da
// capo or a da segno"): the clef the music goes back to. In the file it is what a change at a barline has always been —
// a clef that ends a voice — and after the last measure no caret could ask for one.
describe("a clef after the piece's last note", () => {
  const TWO = `<note xml:id="p" pname="c" oct="4" dur="2"/><note xml:id="q" pname="c" oct="3" dur="2"/>`;
  const LAST = `<note xml:id="n1" pname="c" oct="4" dur="2"/><note xml:id="n2" pname="e" oct="4" dur="2"/>`;
  const LOW = `<note xml:id="o1" pname="c" oct="3" dur="1"/>`;
  const voicesOf = (score: CoreScore, measureIndex: number): string[] => findAll(score.measures[measureIndex]!, "layer").map(voice);
  const staffOf = (score: CoreScore, measureIndex: number) => findAll(score.measures[measureIndex]!, "staff")[0]!;
  const C3 = { shape: "C", line: 3 };
  const G = { shape: "G", line: 2 };

  it("written last in the staff's first voice: nothing before it reads it, the tile has it after the note; another replaces it, the clef of the last note takes it away; undone, the bytes come back", () => {
    const d = open(doc(V1, TWO, LAST, LOW));
    const opened = d.snapshot();
    expect(d.run(new EndClefCommand(1, 1, F)).made).toBe("set");
    expect(voicesOf(d.score, 1)).toEqual(["n1 n2 [F4]", "o1"]);
    expect(["a", "b", "p", "n1", "n2", "o1"].map(d.clefAt)).toEqual(["G2", "G2", "G2", "G2", "G2", "G2"]);
    expect(resolveContexts(d.score).map((c) => c.get(1)!.clef.shape)).toEqual(["G", "G"]);
    // the tile of the last measure: the clef after its last note, and no copy in the other voice (nothing there comes after it)
    const xml = synthesizeTile(d.score, resolveContexts(d.score), 1).xml;
    expect(xml).toMatch(/<note[^>]*xml:id="n2"[^>]*\/>\s*<clef[^>]*shape="F"[^>]*line="4"[^>]*\/>\s*<\/layer>/);
    expect(xml).not.toMatch(/copyof/);
    // a file: saved with the copies a save makes (none here), opened again, the same bytes
    const saved = withClefCopies(d.score.measures, () => d.snapshot());
    expect(saved).toBe(d.snapshot());
    const again = scoreFrom(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei"><music><body><mdiv>${saved}</mdiv></body></music></mei>`).score;
    dropClefCopies(again.scoreEl);
    expect(serialize(again.scoreEl)).toBe(saved);
    expect(d.run(new EndClefCommand(1, 1, C3)).made).toBe("changed");
    expect(voicesOf(d.score, 1)).toEqual(["n1 n2 [C3]", "o1"]);
    expect(d.run(new EndClefCommand(1, 1, G)).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    d.undo(); d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("the clef in force at the end is the measure's last change inside: that one is refused, the staff's own is a change", () => {
    const d = open(doc(V1, TWO, LAST, LOW));
    d.run(new InlineClefCommand("n2", F)); // the last note is under the bass clef
    expect(() => d.run(new EndClefCommand(1, 1, F))).toThrow(/already in force/);
    expect(d.run(new EndClefCommand(1, 1, G)).made).toBe("set"); // back to the treble for the da capo
    expect(voicesOf(d.score, 1)).toEqual(["n1 [F4] n2 [G2]", "o1"]);
    expect(d.clefAt("n2")).toBe("F4");
    expect(d.run(new EndClefCommand(1, 1, F)).made).toBe("removed");
    expect(voicesOf(d.score, 1)).toEqual(["n1 [F4] n2", "o1"]);
  });

  it("a file that ends ANOTHER voice with a clef: that one is changed, and taken away — there are never two", () => {
    const d = open(doc(V1, TWO, LAST, `${LOW}<clef xml:id="k" shape="F" line="4"/>`));
    expect(d.run(new EndClefCommand(1, 1, C3)).made).toBe("changed");
    expect(voicesOf(d.score, 1)).toEqual(["n1 n2", "o1 [C3]"]);
    expect(d.run(new EndClefCommand(1, 1, G)).made).toBe("removed");
    expect(voicesOf(d.score, 1)).toEqual(["n1 n2", "o1"]);
  });

  it("refused, and nothing changed: a measure that is not the last (the clef is the next measure's), the clef already in force, a staff that is not there", () => {
    const d = open(doc(V1, TWO, LAST, LOW));
    const opened = d.snapshot();
    expect(() => d.run(new EndClefCommand(0, 1, F))).toThrow(/the next measure's/);
    expect(() => d.run(new EndClefCommand(1, 1, G))).toThrow(/already in force/);
    expect(() => d.run(new EndClefCommand(1, 2, F))).toThrow(/no staff 2/);
    expect(() => d.run(new EndClefCommand(5, 1, F))).toThrow(/no measure/);
    expect(d.snapshot()).toBe(opened);
    // …and the clef that IS written there, asked for again: no step that changes nothing
    d.run(new EndClefCommand(1, 1, F));
    const withF = d.snapshot();
    expect(() => d.run(new EndClefCommand(1, 1, F))).toThrow(/already written there/);
    expect(d.snapshot()).toBe(withF);
  });

  it("a measure added after it begins under it, and a clef picked at that measure changes this very element", () => {
    const d = open(doc(V1, TWO, LAST, LOW));
    d.run(new EndClefCommand(1, 1, F));
    const id = clefEndingVoice(staffOf(d.score, 1))!.el.attrs["xml:id"];
    d.run(new InsertMeasuresCommand(2, 1));
    expect(d.score.measures.length).toBe(3);
    expect(resolveContexts(d.score).map((c) => `${c.get(1)!.clef.shape}${c.get(1)!.clef.line}`)).toEqual(["G2", "G2", "F4"]);
    expect(() => d.run(new EndClefCommand(1, 1, C3))).toThrow(/the next measure's/); // no longer the last: one way to write it
    d.run(new ChangeContextCommand(2, { clef: C3, staffN: 1 }));
    expect(voicesOf(d.score, 1)).toEqual(["n1 n2 [C3]", "o1"]);
    expect(clefEndingVoice(staffOf(d.score, 1))!.el.attrs["xml:id"]).toBe(id);
    expect(findAll(d.score.scoreEl, "clef").length).toBe(1);
  });

  it("it stays last: the last note shortened and the rest that fills it, a note entered on that rest, the last notes beamed by hand", () => {
    const FIVE = `<note xml:id="n1" pname="c" oct="4" dur="4"/><note xml:id="n2" pname="d" oct="4" dur="4"/><note xml:id="n3" pname="e" oct="4" dur="4"/><note xml:id="n4" pname="f" oct="4" dur="4"/>`;
    const d = open(doc(V1, TWO, FIVE, LOW));
    d.run(new EndClefCommand(1, 1, F));
    const last = () => voicesOf(d.score, 1)[0]!;
    d.run(new ChangeDurationCommand("n4", "8", 0, frac(4, 4)));
    expect(last()).toMatch(/ \[F4\]$/);
    const filled = buildEventIndex(d.score).eventsAt(1, 1, 1);
    expect(filled.length).toBe(5); // the eighth and the rest that fills its other half
    const entered = d.run(new ReplaceEntryCommand(filled[4]!, { kind: "note", pname: "g", oct: 4, dur: "8" }, frac(4, 4)));
    expect(last()).toMatch(/ \[F4\]$/);
    d.run(new JoinBeamCommand(["n4", entered.enteredId!]));
    expect(last()).toMatch(/ \[F4\]$/);
    expect(clefEndingVoice(staffOf(d.score, 1))).not.toBeNull();
    expect(["n1", "n4", entered.enteredId!].map(d.clefAt)).toEqual(["G2", "G2", "G2"]);
  });
});

