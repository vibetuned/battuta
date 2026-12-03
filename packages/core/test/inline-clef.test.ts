/**
 * A clef inside a measure (phase 14, slice 6).
 *
 * The Album campaign, 2026-11-26: 21 pieces change clef between two notes
 * of a measure, and a clef could only be set at a barline. The user,
 * 2026-11-27: the clef select puts the clef where the caret is. In the
 * file it is a <clef> in the layer, before the event it takes effect at.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, resolveContexts, frac, CommandStack,
  InlineClefCommand, clefInForce, ChangeContextCommand, AutoBeamCommand, UnbeamMeasuresCommand,
  ReplaceEntryCommand, DeleteToRestsCommand,
  type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (m1: string, m2 = `<note xml:id="z" pname="c" oct="4" dur="1"/>`): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${m1}</layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1">${m2}</layer></staff></measure></section></score></mdiv></body></music></mei>`;
const FOUR = `<note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="g" oct="4" dur="4"/><note xml:id="c" pname="c" oct="4" dur="4"/><note xml:id="d" pname="g" oct="3" dur="4"/>`;
const EIGHT = [..."abcdefgh"].map((id) => `<note xml:id="${id}" pname="c" oct="4" dur="8"/>`).join("");
const F4 = { shape: "F", line: 4 } as const;
const G2 = { shape: "G", line: 2 } as const;
const C3 = { shape: "C", line: 3 } as const;

const ctxOf = (score: CoreScore): CommandContext => ({ score, index: buildEventIndex(score) });
const layer1 = (score: CoreScore, m = 0): string => findAll(score.measures[m]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? "" : c.tag === "clef" ? `[${c.attrs["shape"]}${c.attrs["line"]}]` : c.tag === "beam" ? `(${c.children.map((x) => (typeof x === "string" ? "" : x.tag === "clef" ? `[${x.attrs["shape"]}${x.attrs["line"]}]` : x.attrs["xml:id"])).join(" ")})` : c.attrs["xml:id"])).join(" ");
const under = (score: CoreScore, id: string): string => {
  const clef = clefInForce(score, resolveContexts(score), buildEventIndex(score), id)!;
  return `${clef.shape}${clef.line}`;
};

describe("InlineClefCommand: the clef from an event on", () => {
  it("writes a <clef> before the event; the notes before read the old clef, it and the notes after the new one — and so does the next measure", () => {
    const { score } = scoreFrom(doc(FOUR));
    const before = serialize(score.scoreEl);
    const cmd = new InlineClefCommand("c", F4);
    cmd.apply(ctxOf(score));
    expect(cmd.made).toBe("set");
    expect(layer1(score)).toBe("a b [F4] c d");
    expect(["a", "b", "c", "d", "z"].map((id) => under(score, id))).toEqual(["G2", "G2", "F4", "F4", "F4"]);
    expect(resolveContexts(score)[1]!.get(1)!.clef).toMatchObject({ shape: "F", line: 4 });
    expect(resolveContexts(score)[0]!.get(1)!.clef).toMatchObject({ shape: "G", line: 2 }); // the measure itself still STARTS in G
    cmd.revert(ctxOf(score));
    expect(serialize(score.scoreEl)).toBe(before);
    cmd.apply(ctxOf(score));
    expect(layer1(score)).toBe("a b [F4] c d");
  });

  it("asked for the clef in force just before it, the clef written there is taken away — and with none there it refuses", () => {
    const { score } = scoreFrom(doc(FOUR));
    const before = serialize(score.scoreEl);
    new InlineClefCommand("c", F4).apply(ctxOf(score));
    const back = new InlineClefCommand("c", G2);
    back.apply(ctxOf(score));
    expect(back.made).toBe("removed");
    expect(serialize(score.scoreEl)).toBe(before);
    back.revert(ctxOf(score));
    expect(layer1(score)).toBe("a b [F4] c d");
    expect(() => new InlineClefCommand("b", G2).apply(ctxOf(score))).toThrow(/already in force/);
    expect(layer1(score)).toBe("a b [F4] c d");
  });

  it("another clef in the same place replaces it, under the same id; a second change later in the measure reads the first", () => {
    const { score } = scoreFrom(doc(FOUR));
    new InlineClefCommand("b", F4).apply(ctxOf(score));
    const id = findAll(score.measures[0]!, "clef")[0]!.attrs["xml:id"];
    const again = new InlineClefCommand("b", C3);
    again.apply(ctxOf(score));
    expect(again.made).toBe("changed");
    expect(layer1(score)).toBe("a [C3] b c d");
    expect(findAll(score.measures[0]!, "clef")[0]!.attrs["xml:id"]).toBe(id);
    new InlineClefCommand("d", G2).apply(ctxOf(score)); // back to G for the last note: not the clef in force there (C3), so it is written
    expect(layer1(score)).toBe("a [C3] b c [G2] d");
    expect(["a", "b", "c", "d", "z"].map((x) => under(score, x))).toEqual(["G2", "C3", "C3", "G2", "G2"]);
    expect(() => new InlineClefCommand("d", C3).apply(ctxOf(score))).not.toThrow(); // C3 is in force before d's clef: that clef goes
    expect(layer1(score)).toBe("a [C3] b c d");
  });

  // (the piece's FIRST measure is the one exception since 2026-12-02 — a clef after the staff's own, before the
  // first note: test/clef-voices.test.ts — so the measure here is the second)
  it("refused at the first event of a measure: there the clef is the measure's", () => {
    const { score } = scoreFrom(doc(FOUR));
    const before = serialize(score.scoreEl);
    expect(() => new InlineClefCommand("z", F4).apply(ctxOf(score))).toThrow(/the measure's/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the clef a barline change writes at the END of the measure before is left alone, and still decides the next measure", () => {
    const { score } = scoreFrom(doc(FOUR));
    new ChangeContextCommand(1, { clef: { shape: "F", line: 4 }, staffN: 1 }).apply(ctxOf(score));
    expect(layer1(score)).toBe("a b c d [F4]");
    new InlineClefCommand("c", C3).apply(ctxOf(score));
    expect(layer1(score)).toBe("a b [C3] c d [F4]");
    expect(["b", "c", "d", "z"].map((x) => under(score, x))).toEqual(["G2", "C3", "C3", "F4"]);
  });
});

describe("a clef and the beams", () => {
  it("auto-beam runs a beam ACROSS a clef between two of its notes; a clef at a beam's edge stays outside it", () => {
    const { score } = scoreFrom(doc(EIGHT));
    new InlineClefCommand("c", F4).apply(ctxOf(score)); // inside the first half
    new InlineClefCommand("e", G2).apply(ctxOf(score)); // where the second half begins
    const before = serialize(score.scoreEl);
    const beam = new AutoBeamCommand([0]);
    beam.apply(ctxOf(score));
    expect(layer1(score)).toBe("(a b [F4] c d) [G2] (e f g h)");
    expect(["b", "c", "d", "e"].map((x) => under(score, x))).toEqual(["G2", "F4", "F4", "G2"]);
    beam.revert(ctxOf(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a clef set on a note INSIDE a beam goes inside it; unbeaming lifts it out with the notes, in place", () => {
    const { score } = scoreFrom(doc(EIGHT));
    new AutoBeamCommand([0]).apply(ctxOf(score));
    new InlineClefCommand("c", F4).apply(ctxOf(score));
    expect(layer1(score)).toBe("(a b [F4] c d) (e f g h)");
    const lift = new UnbeamMeasuresCommand([0]);
    lift.apply(ctxOf(score));
    expect(layer1(score)).toBe("a b [F4] c d e f g h");
    lift.revert(ctxOf(score));
    expect(layer1(score)).toBe("(a b [F4] c d) (e f g h)");
  });
});

describe("edits beside a clef leave it where it is", () => {
  const CAP = frac(4, 4);
  it("a note typed over the note after it, and that note deleted: the clef stays before what stands there", () => {
    const { score } = scoreFrom(doc(FOUR));
    new InlineClefCommand("c", F4).apply(ctxOf(score));
    new ReplaceEntryCommand("c", { kind: "note", pname: "e", oct: 3, dur: "4" }, CAP).apply(ctxOf(score));
    expect(findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? "" : c.tag)).join(" ")).toBe("note note clef note note");
    const stack = new CommandStack();
    stack.execute(ctxOf(score), new DeleteToRestsCommand([childElements(findAll(score.measures[0]!, "layer")[0]!)[3]!.attrs["xml:id"]!]));
    expect(findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? "" : c.tag)).join(" ")).toBe("note note clef rest note");
  });

  it("a longer note typed before it does not swallow the clef: refused, and nothing changed", () => {
    const { score } = scoreFrom(doc(FOUR));
    new InlineClefCommand("c", F4).apply(ctxOf(score));
    const before = serialize(score.scoreEl);
    expect(() => new ReplaceEntryCommand("b", { kind: "note", pname: "g", oct: 4, dur: "2" }, CAP).apply(ctxOf(score))).toThrow();
    expect(serialize(score.scoreEl)).toBe(before);
  });
});
