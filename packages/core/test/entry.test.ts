import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, frac, fEq, decomposeDuration, validateMeasureDurations, findAll,
  ReplaceEntryCommand, AddChordNoteCommand, ToggleTieCommand, ChainTieCommand, ToggleSlurCommand, ToggleArticCommand, ToggleDynamCommand,
  MergeEventsCommand, SplitEventCommand, CycleDynamCommand, CycleHairpinCommand, ChangeDurationCommand, ToggleFingCommand, ToggleMarkCommand, OrnamentCycleCommand, RemoveControlCommand, ToggleGraceCommand, TogglePedalCommand, BeatRepeatCommand, MeasureRepeatCycleCommand, TupletCommand,
  DeleteToRestsCommand,
  ChangeFingCommand,
  type CommandContext,
} from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });
const CAP = frac(4, 4);

const BODY = `
  <measure n="1" xml:id="m1">
    <staff n="1"><layer n="1"><note pname="c" oct="4" dur="4" xml:id="q1"/><note pname="d" oct="4" dur="4" xml:id="q2"/><note pname="e" oct="4" dur="2" xml:id="h1"/></layer></staff>
    <staff n="2"><layer n="1"><mRest xml:id="mr1"/></layer></staff>
  </measure>
  <measure n="2" xml:id="m2">
    <staff n="1"><layer n="1"><note pname="c" oct="4" dur="1" xml:id="w1"/></layer></staff>
    <staff n="2"><layer n="1"><beam><note pname="c" oct="3" dur="8" xml:id="b1"/><note pname="d" oct="3" dur="8" xml:id="b2"/></beam><note pname="e" oct="3" dur="2" xml:id="h2"/><rest dur="4" xml:id="r1"/></layer></staff>
  </measure>`;

const validAll = (score: ReturnType<typeof scoreFrom>["score"]) => {
  for (const m of score.measures) expect(validateMeasureDurations(m, { count: "4", unit: "4" })).toHaveLength(0);
};

describe("decomposeDuration", () => {
  it("decomposes into plain and single-dotted values, largest first", () => {
    expect(decomposeDuration(frac(1, 4))).toEqual([{ dur: "4" }]);
    expect(decomposeDuration(frac(3, 8))).toEqual([{ dur: "4", dots: 1 }]);
    expect(decomposeDuration(frac(5, 8))).toEqual([{ dur: "2" }, { dur: "8" }]);
    expect(decomposeDuration(frac(7, 8))).toEqual([{ dur: "2", dots: 1 }, { dur: "8" }]);
    expect(decomposeDuration(frac(0, 1))).toEqual([]);
  });
});

describe("ReplaceEntryCommand", () => {
  it("equal duration: swaps in place", () => {
    const { score } = scoreFrom(mei(BODY));
    const cmd = new ReplaceEntryCommand("q1", { kind: "note", pname: "g", oct: 4, dur: "4" }, CAP);
    cmd.apply(ctxFor(score));
    const layer = findAll(score.measures[0]!, "note");
    expect(layer[0]!.attrs["pname"]).toBe("g");
    expect(layer).toHaveLength(3);
    validAll(score);
  });

  it("shorter: fills the remainder with rests", () => {
    const { score } = scoreFrom(mei(BODY));
    new ReplaceEntryCommand("w1", { kind: "note", pname: "a", oct: 4, dur: "4" }, CAP).apply(ctxFor(score));
    const m2s1 = score.measures[1]!;
    expect(findAll(m2s1, "note").some((n) => n.attrs["pname"] === "a" && n.attrs["dur"] === "4")).toBe(true);
    expect(findAll(m2s1, "rest").map((r) => `${r.attrs["dur"]}${r.attrs["dots"] ?? ""}`)).toContain("21");
    validAll(score);
  });

  it("longer: consumes following events, filling any partial remainder", () => {
    const { score } = scoreFrom(mei(BODY));
    new ReplaceEntryCommand("q1", { kind: "note", pname: "g", oct: 4, dur: "2" }, CAP).apply(ctxFor(score));
    const notes = findAll(score.measures[0]!, "note");
    expect(notes.map((n) => n.attrs["pname"])).toEqual(["g", "e"]); // d consumed
    validAll(score);

    const { score: s2 } = scoreFrom(mei(BODY));
    new ReplaceEntryCommand("q2", { kind: "note", pname: "g", oct: 4, dur: "2", dots: 1 }, CAP).apply(ctxFor(s2)); // q2(1/4)+h1(1/2)=3/4 exactly
    expect(findAll(s2.measures[0]!, "note").map((n) => n.attrs["pname"])).toEqual(["c", "g"]);
    validAll(s2);
  });

  it("refuses to cross a beam boundary", () => {
    const { score } = scoreFrom(mei(BODY));
    // h2 (1/2) followed by rest (1/4) = 3/4 available at top level; a whole
    // note would need to consume past the layer end.
    expect(() => new ReplaceEntryCommand("h2", { kind: "note", pname: "c", oct: 3, dur: "1" }, CAP).apply(ctxFor(score))).toThrow(/boundary/);
    // b1 is inside a beam; entering a half note there must not eat h2.
    expect(() => new ReplaceEntryCommand("b1", { kind: "note", pname: "c", oct: 3, dur: "2" }, CAP).apply(ctxFor(score))).toThrow(/boundary/);
  });

  it("replaces an mRest against the measure capacity", () => {
    const { score } = scoreFrom(mei(BODY));
    const cmd = new ReplaceEntryCommand("mr1", { kind: "note", pname: "f", oct: 3, dur: "4" }, CAP);
    cmd.apply(ctxFor(score));
    const staff2 = findAll(score.measures[0]!, "staff").find((s) => s.attrs["n"] === "2")!;
    expect(findAll(staff2, "note")).toHaveLength(1);
    expect(findAll(staff2, "rest").map((r) => `${r.attrs["dur"]}${r.attrs["dots"] ?? ""}`)).toEqual(["21"]);
    validAll(score);
    expect(cmd.enteredId).toBeTruthy();
  });

  it("carry attributes survive re-entry (postfix dot keeps artic/tie)", () => {
    const { score } = scoreFrom(mei(BODY));
    new ToggleArticCommand(["q1"], "stacc").apply(ctxFor(score));
    const cmd = new ReplaceEntryCommand("q1", { kind: "note", pname: "c", oct: 4, dur: "8", carry: { artic: "stacc" } }, CAP);
    cmd.apply(ctxFor(score));
    const entered = findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === cmd.enteredId)!;
    expect(entered.attrs["artic"]).toBe("stacc");
    expect(entered.attrs["dur"]).toBe("8");
    validAll(score);
  });

  it("apply-then-revert restores the document byte-identically", () => {
    const { score } = scoreFrom(mei(BODY));
    const before = score.measures.map((m) => serialize(m)).join();
    const cmd = new ReplaceEntryCommand("w1", { kind: "rest", dur: "8" }, CAP);
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(score.measures.map((m) => serialize(m)).join()).toBe(before);
  });
});

describe("AddChordNoteCommand", () => {
  it("promotes a note to a chord (duration moves to the chord)", () => {
    const { score } = scoreFrom(mei(BODY));
    new AddChordNoteCommand("q1", "e", 4).apply(ctxFor(score));
    const chord = findAll(score.measures[0]!, "chord")[0]!;
    expect(chord.attrs["dur"]).toBe("4");
    const notes = findAll(chord, "note");
    expect(notes).toHaveLength(2);
    expect(notes.every((n) => n.attrs["dur"] === undefined)).toBe(true);
    validAll(score);
  });

  it("grows an existing chord and rejects duplicate pitches", () => {
    const { score } = scoreFrom(mei(BODY));
    new AddChordNoteCommand("q1", "e", 4).apply(ctxFor(score));
    const chordId = findAll(score.measures[0]!, "chord")[0]!.attrs["xml:id"]!;
    new AddChordNoteCommand(chordId, "g", 4).apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "chord")[0]!.children).toHaveLength(3);
    expect(() => new AddChordNoteCommand(chordId, "g", 4).apply(ctxFor(score))).toThrow(/already/);
  });
});

describe("ToggleTieCommand", () => {
  it("ties equal pitches (also across the barline) and toggles off", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="g" oct="4" dur="2" xml:id="a"/><note pname="g" oct="4" dur="2" xml:id="b"/></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note pname="g" oct="4" dur="1" xml:id="c"/></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`;
    const { score } = scoreFrom(mei(body));
    const find = (id: string) => findAll(score.measures[0]!, "note").concat(findAll(score.measures[1]!, "note")).find((n) => n.attrs["xml:id"] === id)!;
    new ToggleTieCommand("a").apply(ctxFor(score));
    expect(find("a").attrs["tie"]).toBe("i");
    expect(find("b").attrs["tie"]).toBe("t");
    new ToggleTieCommand("a").apply(ctxFor(score));
    expect(find("a").attrs["tie"]).toBeUndefined();
    new ToggleTieCommand("b").apply(ctxFor(score)); // b -> c crosses the barline
    expect(find("b").attrs["tie"]).toBe("i");
    expect(find("c").attrs["tie"]).toBe("t");
  });

  it("refuses ties between different pitches", () => {
    const { score } = scoreFrom(mei(BODY));
    expect(() => new ToggleTieCommand("q1").apply(ctxFor(score))).toThrow(/same pitch/);
  });

  it("tie after tie builds a chain (n_n_n = i, m, t), not a disconnect", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
        <note pname="g" oct="4" dur="4" xml:id="a"/><note pname="g" oct="4" dur="4" xml:id="b"/>
        <note pname="g" oct="4" dur="4" xml:id="c"/><rest dur="4" xml:id="r"/>
      </layer></staff></measure>`;
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const find = (id: string) => findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === id)!;
    const first = new ToggleTieCommand("a");
    const second = new ToggleTieCommand("b");
    first.apply(ctxFor(score));
    second.apply(ctxFor(score)); // the shared note must become "m"
    expect(find("a").attrs["tie"]).toBe("i");
    expect(find("b").attrs["tie"]).toBe("m");
    expect(find("c").attrs["tie"]).toBe("t");
    // untoggle the FIRST link: the second stays intact
    const third = new ToggleTieCommand("a");
    third.apply(ctxFor(score));
    expect(find("a").attrs["tie"]).toBeUndefined();
    expect(find("b").attrs["tie"]).toBe("i");
    expect(find("c").attrs["tie"]).toBe("t");
    // byte-identical unwind through the mementos
    third.revert(ctxFor(score));
    second.revert(ctxFor(score));
    first.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("untying the middle link splits a chain into two valid ties", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
        <note pname="g" oct="4" dur="8" xml:id="a" tie="i"/><note pname="g" oct="4" dur="8" xml:id="b" tie="m"/>
        <note pname="g" oct="4" dur="8" xml:id="c" tie="m"/><note pname="g" oct="4" dur="8" xml:id="d" tie="t"/>
        <rest dur="2" xml:id="r"/>
      </layer></staff></measure>`;
    const { score } = scoreFrom(mei(body));
    const find = (id: string) => findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === id)!;
    new ToggleTieCommand("b").apply(ctxFor(score)); // remove b -> c
    expect(find("a").attrs["tie"]).toBe("i");
    expect(find("b").attrs["tie"]).toBe("t");
    expect(find("c").attrs["tie"]).toBe("i");
    expect(find("d").attrs["tie"]).toBe("t");
  });

  const chords = `
    <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <chord dur="2" xml:id="x"><note pname="c" oct="4" xml:id="x1"/><note pname="e" oct="4" xml:id="x2"/><note pname="g" oct="4" xml:id="x3"/></chord>
      <chord dur="2" xml:id="y"><note pname="c" oct="4" xml:id="y1"/><note pname="f" oct="4" xml:id="y2"/><note pname="g" oct="4" xml:id="y3"/></chord>
    </layer></staff></measure>
    <measure n="2" xml:id="m2"><staff n="1"><layer n="1">
      <note pname="g" oct="4" dur="2" xml:id="z"/><chord dur="2" xml:id="w"><note pname="a" oct="4" xml:id="w1"/><note pname="b" oct="4" xml:id="w2"/></chord>
    </layer></staff></measure>`;
  const tieOf = (score: ReturnType<typeof scoreFrom>["score"]) => (id: string) =>
    findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["tie"];

  it("ties a chord to the next chord on every pitch they share", () => {
    const { score } = scoreFrom(mei(chords));
    const before = serialize(score.scoreEl);
    const tie = tieOf(score);
    const cmd = new ToggleTieCommand("x");
    cmd.apply(ctxFor(score));
    expect([tie("x1"), tie("x2"), tie("x3")]).toEqual(["i", undefined, "i"]);
    expect([tie("y1"), tie("y2"), tie("y3")]).toEqual(["t", undefined, "t"]);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    // applied twice it toggles off, byte-identically
    new ToggleTieCommand("x").apply(ctxFor(score));
    new ToggleTieCommand("x").apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("ties a chord to a note across the barline, chaining with the tie before it", () => {
    const { score } = scoreFrom(mei(chords));
    const tie = tieOf(score);
    new ToggleTieCommand("x").apply(ctxFor(score));
    new ToggleTieCommand("y").apply(ctxFor(score)); // y -> z: only g is shared
    expect([tie("y1"), tie("y2"), tie("y3"), tie("z")]).toEqual(["t", undefined, "m", "t"]);
    // untying x -> y removes both its links; y's g stays tied on to z
    new ToggleTieCommand("x").apply(ctxFor(score));
    expect([tie("x1"), tie("x3"), tie("y1"), tie("y3"), tie("z")]).toEqual([undefined, undefined, undefined, "i", "t"]);
  });

  it("refuses a chord that shares no pitch with its neighbour", () => {
    const { score } = scoreFrom(mei(chords));
    expect(() => new ToggleTieCommand("z").apply(ctxFor(score))).toThrow(/same pitch/);
  });
});

// The Album campaign (2026-11-26): a note entered by MIDI after a barline
// gets the accidental it needs there; tied afterwards to the same note of
// the measure before, it kept the sign — 24 times in 12 pieces — and an
// engraver does not print it: the tied note is the first one, held. The
// user's decision that day: the tie takes the sign off.
describe("a tie takes the accidental off the note it holds", () => {
  const tied = (second: string, first = `<note pname="f" oct="4" dur="1" xml:id="a" accid="s"/>`) => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">${first}</layer></staff><staff n="2"><layer n="1"><mRest xml:id="x1"/></layer></staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1">${second}</layer></staff><staff n="2"><layer n="1"><mRest xml:id="x2"/></layer></staff></measure>`));
    const note = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!;
    return { score, note };
  };

  it("across the barline: the F♯ held loses its ♯; the tie undone, the document is as it was", () => {
    const { score, note } = tied(`<note pname="f" oct="4" dur="2" xml:id="b" accid="s"/><note pname="f" oct="4" dur="2" xml:id="c"/>`);
    const before = serialize(score.scoreEl);
    const cmd = new ToggleTieCommand("a");
    cmd.apply(ctxFor(score));
    expect([note("a").attrs["tie"], note("b").attrs["tie"], note("b").attrs["accid"]]).toEqual(["i", "t", undefined]);
    expect(note("a").attrs["accid"]).toBe("s"); // the note that starts it keeps its own
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a sign that says something else stays: F♯ to an F written ♮ is not the same note", () => {
    const { score, note } = tied(`<note pname="f" oct="4" dur="1" xml:id="b" accid="n"/>`);
    new ToggleTieCommand("a").apply(ctxFor(score));
    expect(note("b").attrs["accid"]).toBe("n");
  });

  it("the first note's pitch may come from the key or an earlier sign (its gestural accidental)", () => {
    // under one flat the B of measure 1 is flat by the key; the B of measure 2 was written flat
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="b" oct="4" dur="1" xml:id="a" accid.ges="f"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="x1"/></layer></staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note pname="b" oct="4" dur="1" xml:id="b" accid="f"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="x2"/></layer></staff></measure>`, `meter.count="4" meter.unit="4" keysig="1f"`));
    new ToggleTieCommand("a").apply(ctxFor(score));
    expect(findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === "b")!.attrs["accid"]).toBeUndefined();
  });

  it("in an <accid> child too, and back", () => {
    const { score, note } = tied(`<note pname="f" oct="4" dur="1" xml:id="b"><accid xml:id="bx" accid="s"/></note>`);
    const before = serialize(score.scoreEl);
    const cmd = new ToggleTieCommand("a");
    cmd.apply(ctxFor(score));
    expect(findAll(note("b"), "accid")[0]!.attrs["accid"]).toBeUndefined();
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a run tied with one key (ChainTie): every held note loses its sign", () => {
    const { score, note } = tied(`<note pname="f" oct="4" dur="2" xml:id="b" accid="s"/><note pname="f" oct="4" dur="2" xml:id="c"/>`);
    new ChainTieCommand(["a", "b", "c"]).apply(ctxFor(score));
    expect([note("b").attrs["tie"], note("b").attrs["accid"], note("c").attrs["tie"]]).toEqual(["m", undefined, "t"]);
  });
});

describe("CycleDynamCommand intensity cycle", () => {
  it("cycles sf -> sfz -> rinf -> rfz -> off and unwinds byte-identically", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
        <note pname="c" oct="4" dur="1" xml:id="n1"/>
      </layer></staff></measure>`;
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const INTENSITY = ["sf", "sfz", "rinf", "rfz"];
    const dynText = () => findAll(score.measures[0]!, "dynam").map((d) => d.children.join(""));
    const cmds: CycleDynamCommand[] = [];
    for (const want of INTENSITY) {
      const cmd = new CycleDynamCommand("n1", INTENSITY);
      cmd.apply(ctxFor(score));
      cmds.push(cmd);
      expect(dynText()).toEqual([want]);
    }
    const off = new CycleDynamCommand("n1", INTENSITY);
    off.apply(ctxFor(score));
    cmds.push(off);
    expect(dynText()).toEqual([]);
    for (const cmd of cmds.reverse()) cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a foreign dynam text (volume f) is removed first, then the cycle starts", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
        <note pname="c" oct="4" dur="1" xml:id="n1"/>
      </layer></staff><dynam xml:id="d1" startid="#n1">f</dynam></measure>`;
    const { score } = scoreFrom(mei(body));
    const INTENSITY = ["sf", "sfz", "rinf", "rfz"];
    const dynText = () => findAll(score.measures[0]!, "dynam").map((d) => d.children.join(""));
    new CycleDynamCommand("n1", INTENSITY).apply(ctxFor(score));
    expect(dynText()).toEqual([]); // one dynam per note: clear the f first
    new CycleDynamCommand("n1", INTENSITY).apply(ctxFor(score));
    expect(dynText()).toEqual(["sf"]);
  });
});

describe("MergeEventsCommand / SplitEventCommand", () => {
  const MERGE_BODY = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="4" xml:id="c1"/><note pname="c" oct="4" dur="4" xml:id="c2"/><note pname="c" oct="4" dur="8" xml:id="c3"/><note pname="d" oct="4" dur="8" xml:id="d1"/><rest dur="8" xml:id="r1"/><rest dur="8" xml:id="r2"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="e" oct="3" dur="2" xml:id="h1" tie="t"/><note pname="e" oct="3" dur="4" xml:id="h2"/><rest dur="4" xml:id="r3"/></layer></staff>
    </measure>`;

  it("merges same-pitch pairs into single written durations", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    new MergeEventsCommand("c1").apply(ctxFor(score)); // 1/4+1/4 -> 1/2
    const c1 = findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === "c1")!;
    expect(c1.attrs["dur"]).toBe("2");
    expect(findAll(score.measures[0]!, "note").some((n) => n.attrs["xml:id"] === "c2")).toBe(false);
    validAll(score);
    // now c1(1/2) + c3(1/8) = 5/8: not a single written value
    expect(() => new MergeEventsCommand("c1").apply(ctxFor(score))).toThrow(/single written/);
  });

  it("merges into dotted values and merges rests", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    new MergeEventsCommand("c2").apply(ctxFor(score)); // 1/4+1/8 -> dotted quarter
    const c2 = findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === "c2")!;
    expect(c2.attrs["dur"]).toBe("4");
    expect(c2.attrs["dots"]).toBe("1");
    new MergeEventsCommand("r1").apply(ctxFor(score));
    const r1 = findAll(score.measures[0]!, "rest").find((r) => r.attrs["xml:id"] === "r1")!;
    expect(r1.attrs["dur"]).toBe("4");
    validAll(score);
  });

  it("refuses different pitches and mixed note/rest pairs", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    expect(() => new MergeEventsCommand("c3").apply(ctxFor(score))).toThrow(/same pitch/);
    expect(() => new MergeEventsCommand("d1").apply(ctxFor(score))).toThrow(/two notes, two rests/);
    expect(() => new MergeEventsCommand("h2").apply(ctxFor(score))).toThrow(/two notes, two rests/);
  });

  it("preserves outer tie ends when merging", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    new MergeEventsCommand("h1").apply(ctxFor(score)); // h1 tie="t" + h2 -> keeps "t"
    const h1 = findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === "h1")!;
    expect(h1.attrs["dur"]).toBe("2");
    expect(h1.attrs["dots"]).toBe("1");
    expect(h1.attrs["tie"]).toBe("t");
  });

  it("split halves in place, keeps identity, redistributes ties", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    new SplitEventCommand("h1").apply(ctxFor(score)); // dotted? no: plain 1/2 tie=t
    const notes = findAll(score.measures[0]!, "note").filter((n) => n.attrs["pname"] === "e");
    expect(notes[0]!.attrs["xml:id"]).toBe("h1");
    expect(notes[0]!.attrs["dur"]).toBe("4");
    expect(notes[0]!.attrs["tie"]).toBe("t"); // incoming tie stays on first half
    expect(notes[1]!.attrs["dur"]).toBe("4");
    expect(notes[1]!.attrs["xml:id"]).not.toBe("h1");
    expect(notes[1]!.attrs["tie"]).toBeUndefined();
    validAll(score);
  });

  it("split keeps dots (dotted half -> two dotted quarters) and splits chords", () => {
    const body = `<measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="g" oct="4" dur="2" dots="1" xml:id="dh"/><chord dur="4" xml:id="ch"><note pname="c" oct="4" xml:id="cn1"/><note pname="e" oct="4" xml:id="cn2"/></chord></layer></staff>
      <staff n="2"><layer n="1"><mRest xml:id="mr"/></layer></staff>
    </measure>`;
    const { score } = scoreFrom(mei(body));
    new SplitEventCommand("dh").apply(ctxFor(score));
    const gs = findAll(score.measures[0]!, "note").filter((n) => n.attrs["pname"] === "g");
    expect(gs.map((n) => `${n.attrs["dur"]}.${n.attrs["dots"]}`)).toEqual(["4.1", "4.1"]);
    new SplitEventCommand("ch").apply(ctxFor(score));
    const chords = findAll(score.measures[0]!, "chord");
    expect(chords).toHaveLength(2);
    expect(chords.map((c) => c.attrs["dur"])).toEqual(["8", "8"]);
    // cloned chord notes get fresh ids
    const ids = chords.flatMap((c) => findAll(c, "note").map((n) => n.attrs["xml:id"]));
    expect(new Set(ids).size).toBe(4);
    validAll(score);
    expect(() => new SplitEventCommand("mr").apply(ctxFor(score))).toThrow(/whole-measure/);
  });

  it("splits an mRest into half-capacity rests and merges them back (new measures)", () => {
    const body = `<measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><mRest xml:id="mr"/></layer></staff>
      <staff n="2"><layer n="1"><mRest xml:id="mr2"/></layer></staff>
    </measure>`;
    const { score } = scoreFrom(mei(body));
    // 4/4: mRest -> two half rests; the first keeps the mRest's id
    new SplitEventCommand("mr", frac(4, 4)).apply(ctxFor(score));
    const staff1 = findAll(score.measures[0]!, "staff")[0]!;
    expect(findAll(staff1, "rest").map((r) => `${r.attrs["dur"]}`)).toEqual(["2", "2"]);
    expect(findAll(staff1, "rest")[0]!.attrs["xml:id"]).toBe("mr");
    validAll(score);
    // merging the two half rests back collapses into an mRest again
    new MergeEventsCommand("mr", frac(4, 4)).apply(ctxFor(score));
    expect(findAll(staff1, "rest")).toHaveLength(0);
    expect(findAll(staff1, "mRest")).toHaveLength(1);
    expect(findAll(staff1, "mRest")[0]!.attrs["xml:id"]).toBe("mr");
    validAll(score);
    // without capacity, mRest split still refuses
    expect(() => new SplitEventCommand("mr2").apply(ctxFor(score))).toThrow(/capacity/);
  });

  it("mRest split handles compound meters (6/8 -> two dotted-quarter rests)", () => {
    const body = `<measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><mRest xml:id="mr"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;
    const { score } = scoreFrom(mei(body, `meter.count="6" meter.unit="8" keysig="0"`));
    new SplitEventCommand("mr", frac(6, 8)).apply(ctxFor(score));
    const staff1 = findAll(score.measures[0]!, "staff")[0]!;
    expect(findAll(staff1, "rest").map((r) => `${r.attrs["dur"]}${r.attrs["dots"] ?? ""}`)).toEqual(["41", "41"]);
    for (const m of score.measures) expect(validateMeasureDurations(m, { count: "6", unit: "8" })).toHaveLength(0);
  });

  it("merge undoes split byte-identically and vice versa", () => {
    const { score } = scoreFrom(mei(MERGE_BODY));
    const before = score.measures.map((m) => serialize(m)).join();
    const split = new SplitEventCommand("c1");
    split.apply(ctxFor(score));
    split.revert(ctxFor(score));
    expect(score.measures.map((m) => serialize(m)).join()).toBe(before);
    const merge = new MergeEventsCommand("c1");
    merge.apply(ctxFor(score));
    merge.revert(ctxFor(score));
    expect(score.measures.map((m) => serialize(m)).join()).toBe(before);
  });
});

describe("ChangeDurationCommand", () => {
  it("dots a CHORD in place: children and ids preserved, time consumed", () => {
    const body = `<measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><chord dur="4" xml:id="ch"><note pname="c" oct="4" xml:id="cn1"/><note pname="e" oct="4" xml:id="cn2"/></chord><rest dur="4" xml:id="r1"/><rest dur="2" xml:id="r2"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;
    const { score } = scoreFrom(mei(body));
    const cmd = new ChangeDurationCommand("ch", "4", 1, frac(4, 4));
    cmd.apply(ctxFor(score));
    const chord = findAll(score.measures[0]!, "chord")[0]!;
    expect(chord.attrs["xml:id"]).toBe("ch"); // same identity
    expect(chord.attrs["dur"]).toBe("4");
    expect(chord.attrs["dots"]).toBe("1");
    expect(findAll(chord, "note").map((n) => n.attrs["xml:id"])).toEqual(["cn1", "cn2"]);
    // dotted quarter consumed an eighth from r1 (1/4): remainder 1/8
    expect(findAll(score.measures[0]!, "rest").map((r) => r.attrs["dur"])).toEqual(["8", "2"]);
    validAll(score);
    cmd.revert(ctxFor(score));
    expect(findAll(score.measures[0]!, "rest").map((r) => r.attrs["dur"])).toEqual(["4", "2"]);
    validAll(score);
  });

  it("un-dotting releases time as rests; boundaries refuse", () => {
    const body = `<measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" dots="1" xml:id="dh"/><note pname="d" oct="4" dur="4" xml:id="q"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;
    const { score } = scoreFrom(mei(body));
    new ChangeDurationCommand("dh", "2", 0, frac(4, 4)).apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "rest").map((r) => r.attrs["dur"])).toEqual(["4"]);
    validAll(score);
    // q is the last event: dotting it would cross the measure end
    expect(() => new ChangeDurationCommand("q", "4", 1, frac(4, 4)).apply(ctxFor(score))).toThrow(/boundary/);
  });
});

describe("artic + dynam", () => {
  it("toggles articulation values in the @artic list", () => {
    const { score } = scoreFrom(mei(BODY));
    const noteOf = () => findAll(score.measures[0]!, "note")[0]!;
    new ToggleArticCommand(["q1"], "stacc").apply(ctxFor(score));
    expect(noteOf().attrs["artic"]).toBe("stacc");
    new ToggleArticCommand(["q1"], "acc").apply(ctxFor(score));
    expect(noteOf().attrs["artic"]).toBe("stacc acc");
    new ToggleArticCommand(["q1"], "stacc").apply(ctxFor(score));
    expect(noteOf().attrs["artic"]).toBe("acc");
  });

  it("cycles a dynam none -> p -> mp -> mf -> f -> none with clean reverts", () => {
    const { score } = scoreFrom(mei(BODY));
    const dynams = () => findAll(score.measures[0]!, "dynam").map((d) => d.children[0]);
    const cmds: CycleDynamCommand[] = [];
    const step = () => {
      const c = new CycleDynamCommand("q1");
      c.apply(ctxFor(score));
      cmds.push(c);
    };
    for (const want of [["p"], ["mp"], ["mf"], ["f"], []] as const) {
      step();
      expect(dynams()).toEqual(want);
    }
    for (const want of [["f"], ["mf"], ["mp"], ["p"], []] as const) {
      cmds.pop()!.revert(ctxFor(score));
      expect(dynams()).toEqual(want);
    }
  });

  it("adds and removes a dynam anchored to the note", () => {
    const { score } = scoreFrom(mei(BODY));
    new ToggleDynamCommand("q1", "f").apply(ctxFor(score));
    const dynam = findAll(score.measures[0]!, "dynam")[0]!;
    expect(dynam.attrs["startid"]).toBe("#q1");
    expect(dynam.children[0]).toBe("f");
    new ToggleDynamCommand("q1", "f").apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "dynam")).toHaveLength(0);
  });
});

// The guide's selection page: a run is what an articulation applies to. The keys
// took one note (2026-11-27: with staccato and accent now answering outside
// input mode, eight notes selected and one marked was plain to see).
describe("ToggleArticCommand on a run: one mark for all of it", () => {
  const run = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="4" xml:id="a"/><note artic="stacc" pname="d" oct="4" dur="4" xml:id="b"/><rest dur="4" xml:id="r"/><chord dur="4" xml:id="c"><note pname="e" oct="4"/><note pname="g" oct="4"/></chord></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`;
  const artics = (score: ReturnType<typeof scoreFrom>["score"]) => ["a", "b", "c"].map((id) => [...findAll(score.measures[0]!, "note"), ...findAll(score.measures[0]!, "chord")].find((e) => e.attrs["xml:id"] === id)!.attrs["artic"] ?? "-");

  it("some have it, some do not: all get it — the ones that had it are not toggled off; rests are passed over", () => {
    const { score } = scoreFrom(mei(run));
    const before = serialize(score.scoreEl);
    const cmd = new ToggleArticCommand(["a", "b", "r", "c"], "stacc");
    cmd.apply(ctxFor(score));
    expect(artics(score)).toEqual(["stacc", "stacc", "stacc"]);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("all have it: it comes off all; another mark on a note stays", () => {
    const { score } = scoreFrom(mei(run.replace('<note pname="c" oct="4" dur="4" xml:id="a"/>', '<note artic="ten stacc" pname="c" oct="4" dur="4" xml:id="a"/>').replace('<chord dur="4" xml:id="c">', '<chord artic="stacc" dur="4" xml:id="c">')));
    new ToggleArticCommand(["a", "b", "r", "c"], "stacc").apply(ctxFor(score));
    expect(artics(score)).toEqual(["ten", "-", "-"]);
  });

  it("one note toggles, as it always did", () => {
    const { score } = scoreFrom(mei(run));
    new ToggleArticCommand(["b"], "stacc").apply(ctxFor(score));
    expect(artics(score)).toEqual(["-", "-", "-"]);
  });
});

describe("ToggleSlurCommand", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" xml:id="a1"/><note pname="d" oct="4" dur="2" xml:id="a2"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="b1"/></layer></staff>
    </measure>
    <measure n="2" xml:id="m2">
      <staff n="1"><layer n="1"><rest dur="2" xml:id="r1"/><note pname="e" oct="4" dur="2" xml:id="a3"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="d" oct="3" dur="1" xml:id="b2"/></layer></staff>
    </measure>
    <measure n="3" xml:id="m3">
      <staff n="1"><layer n="1"><note pname="f" oct="4" dur="1" xml:id="a4"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="e" oct="3" dur="1" xml:id="b3"/></layer></staff>
    </measure>`;

  it("adds a cross-measure slur in the START measure, toggles off byte-identically", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const cmd = new ToggleSlurCommand("a1", "a4");
    const dirty = cmd.apply(ctxFor(score));
    const slurs = findAll(score.measures[0]!, "slur");
    expect(slurs).toHaveLength(1);
    expect(slurs[0]!.attrs["startid"]).toBe("#a1");
    expect(slurs[0]!.attrs["endid"]).toBe("#a4");
    expect(slurs[0]!.attrs["staff"]).toBe("1");
    expect(findAll(score.measures[2]!, "slur")).toHaveLength(0); // element lives with its start
    expect(dirty.map((d) => d.measureIndex)).toEqual([0, 1, 2]); // every measure the curve passes over
    // same pair again -> removes (via a fresh command, like the UI would)
    new ToggleSlurCommand("a1", "a4").apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("normalizes reversed endpoints and revert restores removals in place", () => {
    const { score } = scoreFrom(mei(body));
    new ToggleSlurCommand("a4", "a1").apply(ctxFor(score)); // reversed
    expect(findAll(score.measures[0]!, "slur")[0]!.attrs["startid"]).toBe("#a1");
    const snap = serialize(score.scoreEl);
    const off = new ToggleSlurCommand("a1", "a4");
    off.apply(ctxFor(score)); // removes
    off.revert(ctxFor(score)); // puts it back at the same index
    expect(serialize(score.scoreEl)).toBe(snap);
  });

  it("refuses rests and self-slurs", () => {
    const { score } = scoreFrom(mei(body));
    expect(() => new ToggleSlurCommand("a2", "r1").apply(ctxFor(score))).toThrow(/notes or chords/);
    expect(() => new ToggleSlurCommand("a1", "a1").apply(ctxFor(score))).toThrow(/two different/);
  });

  it("cross-staff slurs are legal: @staff lists both, byte-identical unwind", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const cmd = new ToggleSlurCommand("a1", "b2");
    cmd.apply(ctxFor(score));
    const slur = findAll(score.measures[0]!, "slur").find((s) => s.attrs["startid"] === "#a1");
    expect(slur?.attrs["staff"]).toBe("1 2");
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("ChainTieCommand", () => {
  const held = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="d" oct="4" dur="2" xml:id="h0"/><note pname="c" oct="4" dur="2" xml:id="h1"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="k1"/></layer></staff>
    </measure>
    <measure n="2" xml:id="m2">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="1" xml:id="h2"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="k2"/></layer></staff>
    </measure>
    <measure n="3" xml:id="m3">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" xml:id="h3"/><note pname="e" oct="4" dur="2" xml:id="h4"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="k3"/></layer></staff>
    </measure>`;

  it("ties a run across measures with i/m/t and unties byte-identically", () => {
    const { score } = scoreFrom(mei(held));
    const before = serialize(score.scoreEl);
    new ChainTieCommand(["h1", "h2", "h3"]).apply(ctxFor(score));
    const attr = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["tie"];
    expect([attr("h1"), attr("h2"), attr("h3")]).toEqual(["i", "m", "t"]);
    // same run again -> untie
    new ChainTieCommand(["h1", "h2", "h3"]).apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("merges with ties continuing beyond the run's edges", () => {
    const { score } = scoreFrom(mei(held));
    new ChainTieCommand(["h1", "h2"]).apply(ctxFor(score)); // h1=i h2=t
    new ChainTieCommand(["h2", "h3"]).apply(ctxFor(score)); // h2 continues both ways
    const attr = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["tie"];
    expect([attr("h1"), attr("h2"), attr("h3")]).toEqual(["i", "m", "t"]);
    // untying the middle pair preserves the outer halves
    new ChainTieCommand(["h2", "h3"]).apply(ctxFor(score));
    expect([attr("h1"), attr("h2"), attr("h3")]).toEqual(["i", "t", undefined]);
  });

  it("refuses pitch changes, gaps, and non-notes", () => {
    const { score } = scoreFrom(mei(held));
    expect(() => new ChainTieCommand(["h3", "h4"]).apply(ctxFor(score))).toThrow(/same pitch/);
    expect(() => new ChainTieCommand(["h1", "h3"]).apply(ctxFor(score))).toThrow(/consecutive/);
    expect(() => new ChainTieCommand(["h1", "k2"]).apply(ctxFor(score))).toThrow(/one staff/);
    expect(() => new ChainTieCommand(["h1"]).apply(ctxFor(score))).toThrow(/at least two/);
  });

  it("revert restores prior tie attrs exactly", () => {
    const { score } = scoreFrom(mei(held));
    new ChainTieCommand(["h1", "h2"]).apply(ctxFor(score));
    const snap = serialize(score.scoreEl);
    const cmd = new ChainTieCommand(["h2", "h3"]);
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
  });

  it("chains chords pitch by pitch, and the same run unties them", () => {
    const body = `
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1">
        <chord dur="1" xml:id="p"><note pname="c" oct="4" xml:id="p1"/><note pname="e" oct="4" xml:id="p2"/></chord>
      </layer></staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1">
        <chord dur="1" xml:id="q"><note pname="c" oct="4" xml:id="q1"/><note pname="e" oct="4" xml:id="q2"/><note pname="g" oct="4" xml:id="q3"/></chord>
      </layer></staff></measure>
      <measure n="3" xml:id="m3"><staff n="1"><layer n="1">
        <chord dur="2" xml:id="r"><note pname="c" oct="4" xml:id="r1"/><note pname="g" oct="4" xml:id="r2"/></chord><note pname="d" oct="4" dur="2" xml:id="s"/>
      </layer></staff></measure>`;
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const tie = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["tie"];
    new ChainTieCommand(["p", "q", "r"]).apply(ctxFor(score));
    expect([tie("p1"), tie("p2")]).toEqual(["i", "i"]);
    expect([tie("q1"), tie("q2"), tie("q3")]).toEqual(["m", "t", "i"]);
    expect([tie("r1"), tie("r2")]).toEqual(["t", "t"]);
    new ChainTieCommand(["p", "q", "r"]).apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    expect(() => new ChainTieCommand(["r", "s"]).apply(ctxFor(score))).toThrow(/same pitch/);
  });
});

describe("ToggleFingCommand", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" xml:id="f1"/><rest dur="2" xml:id="fr"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="f2"/></layer></staff>
    </measure>`;
  const fings = (score: ReturnType<typeof scoreFrom>["score"]) =>
    findAll(score.measures[0]!, "fing").map((f) => f.children.filter((c) => typeof c === "string").join(""));

  it("sets, replaces, and toggles off a fingering", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    new ToggleFingCommand("f1", "3").apply(ctxFor(score));
    expect(fings(score)).toEqual(["3"]);
    const el = findAll(score.measures[0]!, "fing")[0]!;
    expect(el.attrs["startid"]).toBe("#f1");
    expect(el.attrs["place"]).toBe("above");
    new ToggleFingCommand("f1", "2").apply(ctxFor(score)); // replace
    expect(fings(score)).toEqual(["2"]);
    new ToggleFingCommand("f1", "2").apply(ctxFor(score)); // same again -> off
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("additive adds and removes single fingers; plain set collapses the pile", () => {
    const { score } = scoreFrom(mei(body));
    new ToggleFingCommand("f1", "1").apply(ctxFor(score));
    new ToggleFingCommand("f1", "3", true).apply(ctxFor(score));
    new ToggleFingCommand("f1", "5", true).apply(ctxFor(score));
    expect(fings(score)).toEqual(["1", "3", "5"]);
    new ToggleFingCommand("f1", "3", true).apply(ctxFor(score)); // remove just the 3
    expect(fings(score)).toEqual(["1", "5"]);
    new ToggleFingCommand("f1", "2").apply(ctxFor(score)); // plain set replaces the pile
    expect(fings(score)).toEqual(["2"]);
  });

  it("reverts byte-identically and refuses rests", () => {
    const { score } = scoreFrom(mei(body));
    new ToggleFingCommand("f1", "1").apply(ctxFor(score));
    new ToggleFingCommand("f1", "4", true).apply(ctxFor(score));
    const snap = serialize(score.scoreEl);
    const cmd = new ToggleFingCommand("f1", "2"); // replaces both
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
    expect(() => new ToggleFingCommand("fr", "1").apply(ctxFor(score))).toThrow(/notes or chords/);
  });
});

describe("CycleHairpinCommand", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" xml:id="h1"/><note pname="d" oct="4" dur="2" xml:id="h2"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="k1"/></layer></staff>
    </measure>
    <measure n="2" xml:id="m2">
      <staff n="1"><layer n="1"><note pname="e" oct="4" dur="1" xml:id="h3"/></layer></staff>
      <staff n="2"><layer n="1"><note pname="d" oct="3" dur="1" xml:id="k2"/></layer></staff>
    </measure>`;
  const pins = (score: ReturnType<typeof scoreFrom>["score"]) =>
    findAll(score.measures[0]!, "hairpin").map((h) => `${h.attrs["form"]}:${h.attrs["startid"]}→${h.attrs["endid"]}`);

  it("cycles none → cres → dim → none over a cross-measure pair", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    new CycleHairpinCommand("h1", "h3").apply(ctxFor(score));
    expect(pins(score)).toEqual(["cres:#h1→#h3"]);
    expect(findAll(score.measures[0]!, "hairpin")[0]!.attrs["staff"]).toBe("1");
    new CycleHairpinCommand("h1", "h3").apply(ctxFor(score));
    expect(pins(score)).toEqual(["dim:#h1→#h3"]);
    new CycleHairpinCommand("h1", "h3").apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  // "refuses mixed staves" until 2026-12-02: the user approved a hairpin across voices and staves that day (the
  // second transcription round, ten refusals in two albums) — signs.test.ts has the cases; here, what is still refused.
  it("normalizes reversed endpoints, reverts byte-identically, takes two staves, refuses two events that start together", () => {
    const { score } = scoreFrom(mei(body));
    new CycleHairpinCommand("h3", "h1").apply(ctxFor(score)); // reversed
    expect(pins(score)).toEqual(["cres:#h1→#h3"]);
    const snap = serialize(score.scoreEl);
    const cmd = new CycleHairpinCommand("h1", "h3"); // -> dim
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
    new CycleHairpinCommand("k2", "h2").apply(ctxFor(score)); // staff 1's second half to staff 2's next measure, picked backwards
    expect(pins(score)).toEqual(["cres:#h1→#h3", "cres:#h2→#k2"]);
    expect(() => new CycleHairpinCommand("h1", "k1").apply(ctxFor(score))).toThrow(/start at the same moment/);
    expect(() => new CycleHairpinCommand("h1", "h1").apply(ctxFor(score))).toThrow(/two different/);
  });
});

describe("single markings (fermata, coda, ornament cycle)", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" xml:id="k1"/><chord dur="2" xml:id="kc"><note pname="e" oct="4" xml:id="kc1"/><note pname="g" oct="4" xml:id="kc2"/></chord></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;

  it("fermata and coda toggle on/off byte-identically", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    new ToggleMarkCommand("k1", "fermata").apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "fermata")).toHaveLength(1);
    new ToggleMarkCommand("k1", "coda").apply(ctxFor(score));
    const rm = findAll(score.measures[0]!, "repeatMark");
    expect(rm).toHaveLength(1);
    expect(rm[0]!.attrs["func"]).toBe("coda");
    new ToggleMarkCommand("k1", "fermata").apply(ctxFor(score));
    for (let i = 0; i < 6; i++) new ToggleMarkCommand("k1", "coda").apply(ctxFor(score)); // walk To Coda…daCapo -> off
    expect(serialize(score.scoreEl)).toBe(before);
  });

  const ornamentState = (score: ReturnType<typeof scoreFrom>["score"]) => {
    const m = score.measures[0]!;
    for (const tag of ["arpeg", "trill", "mordent", "turn"]) if (findAll(m, tag).length) return tag;
    const idx = buildEventIndex(score);
    return findAll(m, "bTrem").length ? "btrem" : idx.byId.has("k1") ? "none" : "gone";
  };

  it("a repeat mark by name goes straight there, replaces another, and the same again takes it off", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const rm = () => findAll(score.measures[0]!, "repeatMark");
    const cmd = new ToggleMarkCommand("k1", "coda", "segno");
    expect(cmd.label).toBe("repeat mark segno");
    cmd.apply(ctxFor(score));
    expect(rm()).toHaveLength(1);
    expect(rm()[0]!.attrs["func"]).toBe("segno");
    new ToggleMarkCommand("k1", "coda", "toCoda").apply(ctxFor(score)); // replaces
    expect(rm()).toHaveLength(1);
    expect(rm()[0]!.attrs["func"]).toBe("coda");
    expect(rm()[0]!.children).toEqual(["To Coda"]);
    new ToggleMarkCommand("k1", "coda", "fine").apply(ctxFor(score));
    expect(rm()[0]!.attrs["func"]).toBe("fine");
    expect(rm()[0]!.children).toEqual([]);
    const off = new ToggleMarkCommand("k1", "coda", "fine");
    off.apply(ctxFor(score));
    expect(rm()).toHaveLength(0);
    expect(serialize(score.scoreEl)).toBe(before);
    off.revert(ctxFor(score));
    expect(rm()[0]!.attrs["func"]).toBe("fine");
    new ToggleMarkCommand("k1", "coda").apply(ctxFor(score)); // the key still cycles: fine -> dal segno
    expect(rm()[0]!.attrs["func"]).toBe("dalSegno");
  });

  it("the ornament key circles tremolo → trill → mordent → turn → delayed turn → off on a note", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const state = () => ornamentState(score);
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect(state()).toBe("btrem");
    expect(buildEventIndex(score).byId.get("k1")?.eventIndex).toBe(0); // still indexed through the wrapper
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect(state()).toBe("trill");
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect(state()).toBe("mordent");
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect(state()).toBe("turn");
    // the delayed turn, the cycle's last step since 2026-11-27 (the user: "the cycle"): a turn still, marked delayed
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect([state(), findAll(score.measures[0]!, "turn")[0]?.attrs["delayed"]]).toEqual(["turn", "true"]);
    new OrnamentCycleCommand("k1").apply(ctxFor(score));
    expect(state()).toBe("none");
    expect(serialize(score.scoreEl)).toBe(before); // full circle = untouched
  });

  it("an ornament by name goes straight there, the same again takes it off, and the arpeggio needs a chord", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const state = () => ornamentState(score);
    const cmd = new OrnamentCycleCommand("k1", "trill");
    expect(cmd.label).toBe("ornament trill");
    cmd.apply(ctxFor(score));
    expect(state()).toBe("trill");
    new OrnamentCycleCommand("k1", "turn").apply(ctxFor(score)); // replaces the trill
    expect(state()).toBe("turn");
    expect(findAll(score.measures[0]!, "trill")).toHaveLength(0);
    new OrnamentCycleCommand("k1", "turn").apply(ctxFor(score)); // off
    expect(state()).toBe("none");
    expect(serialize(score.scoreEl)).toBe(before);
    expect(() => new OrnamentCycleCommand("k1", "arpeg").apply(ctxFor(score))).toThrow(/an arpeggio needs a chord/);
    new OrnamentCycleCommand("kc", "arpeg").apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "arpeg")).toHaveLength(1);
  });

  it("a mark that stands on its own is removed by its id and put back by revert; an event or an unknown id is refused", () => {
    const { score } = scoreFrom(mei(body));
    new OrnamentCycleCommand("k1", "mordent").apply(ctxFor(score));
    new ToggleMarkCommand("k1", "fermata").apply(ctxFor(score));
    const snap = serialize(score.scoreEl);
    const id = findAll(score.measures[0]!, "mordent")[0]!.attrs["xml:id"]!;
    const cmd = new RemoveControlCommand(id);
    cmd.apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "mordent")).toHaveLength(0);
    expect(findAll(score.measures[0]!, "fermata")).toHaveLength(1);
    expect(cmd.startId).toBe("k1");
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
    expect(() => new RemoveControlCommand("k1").apply(ctxFor(score))).toThrow(/no mark "k1"/);
    expect(() => new RemoveControlCommand("nope").apply(ctxFor(score))).toThrow(/no mark "nope"/);
  });

  it("chords start the cycle at the arpeggio; revert restores exactly", () => {
    const { score } = scoreFrom(mei(body));
    new OrnamentCycleCommand("kc").apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "arpeg")).toHaveLength(1);
    const snap = serialize(score.scoreEl);
    const cmd = new OrnamentCycleCommand("kc"); // arpeg -> btrem (remove + wrap)
    cmd.apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "bTrem")).toHaveLength(1);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
  });
});

describe("grace cycle, pedal, coda/segno cycle", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="d" oct="4" dur="4" xml:id="g1"/><note pname="c" oct="4" dur="4" xml:id="g2"/><note pname="e" oct="4" dur="2" xml:id="g3"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;

  it("m-pair cycles acciaccatura → appoggiatura → none, folding time into the main note", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const attrs = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs;
    new ToggleGraceCommand("g1", "g2").apply(ctxFor(score));
    expect(attrs("g1")["grace"]).toBe("unacc");
    expect(attrs("g1")["stem.mod"]).toBe("1slash");
    expect(attrs("g2")["dur"]).toBe("2"); // quarter + quarter folded into a half
    // the measure still sums correctly (grace counts zero)
    expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
    new ToggleGraceCommand("g1", "g2").apply(ctxFor(score));
    expect(attrs("g1")["grace"]).toBe("acc");
    expect(attrs("g1")["stem.mod"]).toBeUndefined();
    new ToggleGraceCommand("g1", "g2").apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before); // full circle
  });

  it("refuses non-adjacent pairs and unfoldable sums; revert is exact", () => {
    const { score } = scoreFrom(mei(body));
    expect(() => new ToggleGraceCommand("g1", "g3").apply(ctxFor(score))).toThrow(/adjacent/);
    // quarter + half = dotted half — single written duration, allowed
    const cmd = new ToggleGraceCommand("g2", "g3");
    const snap = serialize(score.scoreEl);
    cmd.apply(ctxFor(score));
    expect(findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === "g3")!.attrs["dots"]).toBe("1");
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(snap);
  });

  it("pedal toggles a down/up pair over a cross-measure range", () => {
    const two = scoreFrom(mei(`${body.replace('xml:id="m1"', 'xml:id="p1"')}
      <measure n="2" xml:id="p2">
        <staff n="1"><layer n="1"><note pname="f" oct="4" dur="1" xml:id="g9"/></layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    const { score } = two;
    const before = serialize(score.scoreEl);
    new TogglePedalCommand("g1", "g9").apply(ctxFor(score));
    const downs = findAll(score.measures[0]!, "pedal");
    const ups = findAll(score.measures[1]!, "pedal");
    expect(downs).toHaveLength(1);
    expect(downs[0]!.attrs["dir"]).toBe("down");
    expect(ups[0]!.attrs["dir"]).toBe("up");
    new TogglePedalCommand("g9", "g1").apply(ctxFor(score)); // reversed order still matches
    expect(serialize(score.scoreEl)).toBe(before);
  });

});

describe("simile and measure repeats", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="4" xml:id="s1"/><note pname="d" oct="4" dur="8" xml:id="s2"/><note pname="e" oct="4" dur="8" xml:id="s3"/><note pname="f" oct="4" dur="2" xml:id="s4"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>
    <measure n="2" xml:id="m2">
      <staff n="1"><layer n="1"><note pname="g" oct="4" dur="1" xml:id="s5"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>
    <measure n="3" xml:id="m3">
      <staff n="1"><layer n="1"><mRest xml:id="s6"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;
  const beat = frac(1, 4);

  it("simile replaces exactly one beat (consuming sub-beat events) and toggles back to a rest", () => {
    const { score } = scoreFrom(mei(body));
    // s2+s3 (two eighths) = one beat: both consumed by the slash
    new BeatRepeatCommand("s2", beat, "4", frac(4, 4)).apply(ctxFor(score));
    const index = buildEventIndex(score);
    const ids = index.eventsAt(0, 1, 1);
    expect(index.byId.get(ids[1]!)?.tag).toBe("beatRpt");
    expect(ids).toHaveLength(3); // quarter, beatRpt, half
    expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
    // toggle off -> a one-beat rest
    new BeatRepeatCommand(ids[1]!, beat, "4", frac(4, 4)).apply(ctxFor(score));
    const after = buildEventIndex(score).eventsAt(0, 1, 1);
    expect(buildEventIndex(score).byId.get(after[1]!)?.tag).toBe("rest");
  });

  it("simile refuses to cross the barline; revert is byte-identical", () => {
    const { score } = scoreFrom(mei(body));
    expect(() => new BeatRepeatCommand("s4", frac(1, 1), "1", frac(4, 4)).apply(ctxFor(score))).toThrow(/boundary/);
    const before = serialize(score.scoreEl);
    const cmd = new BeatRepeatCommand("s1", beat, "4", frac(4, 4));
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("measure repeat cycles content → % → %% (+mSpace next) → empty", () => {
    const { score } = scoreFrom(mei(body));
    const pos = { measureIndex: 1, staffN: 1, layerN: 1 };
    const layerTags = (m: number) => {
      const idx = buildEventIndex(score);
      return idx.eventsAt(m, 1, 1).map((id) => idx.byId.get(id)!.tag);
    };
    new MeasureRepeatCycleCommand(pos.measureIndex, pos.staffN, pos.layerN).apply(ctxFor(score));
    expect(layerTags(1)).toEqual(["mRpt"]);
    new MeasureRepeatCycleCommand(pos.measureIndex, pos.staffN, pos.layerN).apply(ctxFor(score));
    expect(layerTags(1)).toEqual(["mRpt2"]);
    expect(layerTags(2)).toEqual(["mSpace"]);
    new MeasureRepeatCycleCommand(pos.measureIndex, pos.staffN, pos.layerN).apply(ctxFor(score));
    expect(layerTags(1)).toEqual(["mRest"]);
    expect(layerTags(2)).toEqual(["mRest"]);
    // every state satisfied the duration invariant along the way
    expect(validateMeasureDurations(score.measures[1]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
  });

  it("%% at the last measure refuses; reverts restore exactly", () => {
    const { score } = scoreFrom(mei(body));
    new MeasureRepeatCycleCommand(2, 1, 1).apply(ctxFor(score)); // mRpt on m3
    const snap = serialize(score.scoreEl);
    expect(() => new MeasureRepeatCycleCommand(2, 1, 1).apply(ctxFor(score))).toThrow(/following measure/);
    expect(serialize(score.scoreEl)).toBe(snap);
    const cmd = new MeasureRepeatCycleCommand(1, 1, 1);
    const before2 = serialize(score.scoreEl);
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before2);
  });

  it("the o cycle walks coda → To Coda → segno → fine → dalSegno → daCapo → off", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const states = () =>
      findAll(score.measures[0]!, "repeatMark").map((r) => `${r.attrs["func"]}:${r.children.filter((c) => typeof c === "string").join("")}`);
    // To Coda shares func="coda" with the sign — the text is the difference
    const expected = ["coda:", "coda:To Coda", "segno:", "fine:", "dalSegno:", "daCapo:"];
    for (const want of expected) {
      new ToggleMarkCommand("s1", "coda").apply(ctxFor(score));
      expect(states()).toEqual([want]);
    }
    new ToggleMarkCommand("s1", "coda").apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("TupletCommand", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1"><note pname="c" oct="4" dur="4" xml:id="t1"/><note pname="d" oct="4" dur="4" xml:id="t2"/><note pname="e" oct="4" dur="4" xml:id="t3"/><rest dur="4" xml:id="t4"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;
  const sextBody = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1">${[1, 2, 3, 4, 5, 6].map((i) => `<note pname="c" oct="4" dur="8" xml:id="x${i}"/>`).join("")}<note pname="g" oct="4" dur="4" xml:id="x7"/></layer></staff>
      <staff n="2"><layer n="1"><mRest/></layer></staff>
    </measure>`;

  it("3 quarters become a 3:2 triplet with the freed quarter as a rest", () => {
    const { score } = scoreFrom(mei(body));
    new TupletCommand(["t1", "t2", "t3"]).apply(ctxFor(score));
    const tuplets = findAll(score.measures[0]!, "tuplet");
    expect(tuplets).toHaveLength(1);
    expect(tuplets[0]!.attrs["num"]).toBe("3");
    expect(tuplets[0]!.attrs["numbase"]).toBe("2");
    expect(findAll(tuplets[0]!, "note")).toHaveLength(3);
    expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
    const index = buildEventIndex(score);
    expect(index.byId.get("t2")?.eventIndex).toBe(1); // members still indexed
  });

  it("6 eighths become a 6:4 sextuplet; unwrap restores byte-identically", () => {
    const { score } = scoreFrom(mei(sextBody));
    const before = serialize(score.scoreEl);
    new TupletCommand(["x1", "x2", "x3", "x4", "x5", "x6"]).apply(ctxFor(score));
    const tuplet = findAll(score.measures[0]!, "tuplet")[0]!;
    expect(tuplet.attrs["num"]).toBe("6");
    expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
    // selection inside the tuplet unwraps: freed rest consumed back
    new TupletCommand(["x1", "x2", "x3", "x4", "x5", "x6"]).apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("refuses wrong counts, non-consecutive runs, and unwraps without rests", () => {
    const { score } = scoreFrom(mei(body));
    expect(() => new TupletCommand(["t1", "t2"]).apply(ctxFor(score))).toThrow(/3 notes.*6/);
    expect(() => new TupletCommand(["t1", "t2", "t4"]).apply(ctxFor(score))).toThrow(/consecutive/);
    // wrap, then delete the freed rest so the unwrap has nothing to consume
    new TupletCommand(["t1", "t2", "t3"]).apply(ctxFor(score));
    const idx = buildEventIndex(score);
    const layer = idx.eventsAt(0, 1, 1);
    // consume the two trailing rests by entering a half note over them
    const restId = layer[3]!;
    new ReplaceEntryCommand(restId, { kind: "note", pname: "g", oct: 4, dur: "2" }, frac(4, 4)).apply(ctxFor(score));
    expect(() => new TupletCommand(["t1", "t2", "t3"]).apply(ctxFor(score))).toThrow(/rests after/);
  });

  it("apply-then-revert is byte-identical (both directions)", () => {
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    const wrap = new TupletCommand(["t1", "t2", "t3"]);
    wrap.apply(ctxFor(score));
    const wrapped = serialize(score.scoreEl);
    const un = new TupletCommand(["t1", "t2", "t3"]);
    un.apply(ctxFor(score));
    un.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(wrapped);
    wrap.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

// The Album campaign (2026-11-26), bug 5: a tuplet was made only FROM three
// or six events typed at full value — which, on the last beat, do not fit
// the measure: 23 triplets in 4 pieces were saved as rests. The tuplet key
// on ONE event makes the triplet where it stands (PLANNING.md, phase 14,
// slice 3: the design).
describe("TupletCommand on one event: a triplet that fills the event's own time", () => {
  const measure = (layer: string) => scoreFrom(mei(`
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1">${layer}</layer></staff>
      <staff n="2"><layer n="1"><mRest xml:id="mr"/></layer></staff>
    </measure>`)).score;
  const layerOf = (score: ReturnType<typeof measure>) => serialize(findAll(score.measures[0]!, "layer")[0]!).replace(/\n\s*/g, "");
  const valid = (score: ReturnType<typeof measure>) => expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);

  it("the quarter rest that ends the measure becomes three eighth rests in the time of two; undone, the bytes come back", () => {
    const score = measure(`<note pname="c" oct="4" dur="2" dots="1" xml:id="h"/><rest dur="4" xml:id="r"/>`);
    const before = serialize(score.scoreEl);
    const cmd = new TupletCommand(["r"]);
    cmd.apply(ctxFor(score));
    const tuplet = findAll(score.measures[0]!, "tuplet")[0]!;
    expect([tuplet.attrs["num"], tuplet.attrs["numbase"]]).toEqual(["3", "2"]);
    const members = findAll(tuplet, "rest");
    expect(members.map((m) => m.attrs["dur"])).toEqual(["8", "8", "8"]);
    expect(members[0]!.attrs["xml:id"]).toBe("r"); // the event itself is the first member: the caret stays on it
    valid(score);
    expect(buildEventIndex(score).eventsAt(0, 1, 1)).toHaveLength(4); // the half, and three members to type on
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    cmd.apply(ctxFor(score)); // redone: the same ids
    expect(findAll(findAll(score.measures[0]!, "tuplet")[0]!, "rest").map((m) => m.attrs["xml:id"])).toEqual(members.map((m) => m.attrs["xml:id"]));
  });

  it("a note keeps what it is — id, pitch, marks — at half its value, with two rests after it", () => {
    const score = measure(`<note artic="stacc" pname="g" oct="4" dur="2" xml:id="n"/><rest dur="2" xml:id="r"/>`);
    new TupletCommand(["n"]).apply(ctxFor(score));
    expect(layerOf(score)).toMatch(/<tuplet [^>]*num="3" numbase="2"[^>]*><note artic="stacc" pname="g" oct="4" dur="4" xml:id="n"\/><rest [^>]*dur="4"\/><rest [^>]*dur="4"\/><\/tuplet><rest dur="2" xml:id="r"\/>/);
    valid(score);
  });

  it("a chord too", () => {
    const score = measure(`<chord dur="4" xml:id="c"><note pname="c" oct="4" xml:id="c1"/><note pname="e" oct="4" xml:id="c2"/></chord><rest dur="2" dots="1" xml:id="r"/>`);
    new TupletCommand(["c"]).apply(ctxFor(score));
    const tuplet = findAll(score.measures[0]!, "tuplet")[0]!;
    expect(findAll(tuplet, "chord")[0]!.attrs["dur"]).toBe("8");
    expect(findAll(tuplet, "rest").map((m) => m.attrs["dur"])).toEqual(["8", "8"]);
    valid(score);
  });

  it("refuses, with the reason, and changes nothing: a dotted value, a measure rest, a grace note, the shortest value", () => {
    const cases: [string, string, RegExp][] = [
      [`<rest dur="4" dots="1" xml:id="x"/><rest dur="8"/><rest dur="2"/>`, "x", /dotted/],
      [`<mRest xml:id="x"/>`, "x", /measure rest/],
      [`<note pname="c" oct="4" dur="8" grace="unacc" xml:id="x"/><note pname="d" oct="4" dur="1" xml:id="y"/>`, "x", /grace/],
      [`<rest dur="128" xml:id="x"/><rest dur="2"/>`, "x", /no shorter value/],
    ];
    for (const [layer, id, why] of cases) {
      const score = measure(layer);
      const before = serialize(score.scoreEl);
      expect(() => new TupletCommand([id]).apply(ctxFor(score))).toThrow(why);
      expect(serialize(score.scoreEl)).toBe(before);
    }
  });

  it("a tuplet that holds only rests folds back into the time it fills — at the end of a measure too, where nothing could take it away", () => {
    const score = measure(`<note pname="c" oct="4" dur="2" dots="1" xml:id="h"/><tuplet num="3" numbase="2" xml:id="tp"><rest dur="8" xml:id="a"/><rest dur="8" xml:id="b"/><rest dur="8" xml:id="c"/></tuplet>`);
    const before = serialize(score.scoreEl);
    const cmd = new TupletCommand(["b"]);
    cmd.apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "tuplet")).toHaveLength(0);
    expect(findAll(findAll(score.measures[0]!, "layer")[0]!, "rest").map((r) => r.attrs["dur"])).toEqual(["4"]);
    valid(score);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("made and folded: a rest goes there and back", () => {
    const score = measure(`<note pname="c" oct="4" dur="2" dots="1" xml:id="h"/><rest dur="4" xml:id="r"/>`);
    new TupletCommand(["r"]).apply(ctxFor(score));
    new TupletCommand(["r"]).apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "tuplet")).toHaveLength(0);
    expect(findAll(findAll(score.measures[0]!, "layer")[0]!, "rest").map((r) => r.attrs["dur"])).toEqual(["4"]);
  });

  it("a tuplet with notes in it and no rest after still says why it cannot be unwrapped — and how", () => {
    const score = measure(`<note pname="c" oct="4" dur="2" dots="1" xml:id="h"/><tuplet num="3" numbase="2" xml:id="tp"><note pname="e" oct="4" dur="8" xml:id="a"/><rest dur="8" xml:id="b"/><rest dur="8" xml:id="c"/></tuplet>`);
    expect(() => new TupletCommand(["a"]).apply(ctxFor(score))).toThrow(/rests after it|empty/);
  });
});

// The Album campaign (2026-11-26), bug 6 — and what probing it found: the
// editor treated a grace note as if it took the time it is written with.
// The duration keys and the dot lengthened it out of its main note, a typed
// letter replaced it and its main note, Delete left a rest that took time,
// a second key made a chord that took time, and a note folded before a
// grace gave its time to the grace. One rule (PLANNING.md, phase 14, slice
// 4): a grace note takes no time.
describe("a grace note takes no time", () => {
  const measure = (layer: string) => scoreFrom(mei(`
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1">${layer}</layer></staff>
      <staff n="2"><layer n="1"><mRest xml:id="mr"/></layer></staff>
    </measure>`)).score;
  type S = ReturnType<typeof measure>;
  const el = (score: S, id: string) => [...findAll(score.measures[0]!, "note"), ...findAll(score.measures[0]!, "chord"), ...findAll(score.measures[0]!, "rest")].find((e) => e.attrs["xml:id"] === id);
  const valid = (score: S) => expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" }, 1)).toHaveLength(0);
  /** A slashed sixteenth D before a quarter C, and the rest of a 4/4 measure. */
  const GRACED = `<note xml:id="g" pname="d" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="4"/><note xml:id="x" pname="e" oct="5" dur="4"/><rest xml:id="r" dur="2"/>`;
  /** Apply, look, revert to the byte. */
  const run = (score: S, cmd: { apply(c: CommandContext): unknown; revert(c: CommandContext): unknown }, look: () => void) => {
    const before = serialize(score.scoreEl);
    cmd.apply(ctxFor(score));
    look();
    valid(score);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  };

  it("the duration keys change how it is drawn, and nothing else: an eighth grace before the same quarter", () => {
    const score = measure(GRACED);
    run(score, new ChangeDurationCommand("g", "8", 0, CAP), () => {
      expect([el(score, "g")!.attrs["dur"], el(score, "g")!.attrs["grace"]]).toEqual(["8", "unacc"]);
      expect([el(score, "n")!.attrs["pname"], el(score, "n")!.attrs["dur"]]).toEqual(["c", "4"]); // the main note is there, whole
    });
  });

  it("the dot too", () => {
    const score = measure(GRACED);
    run(score, new ChangeDurationCommand("g", "16", 1, CAP), () => {
      expect(el(score, "g")!.attrs["dots"]).toBe("1");
      expect(el(score, "n")!.attrs["dur"]).toBe("4");
    });
  });

  it("a note entered on it gives it that pitch: it stays the same grace, and its main note stays", () => {
    const score = measure(GRACED);
    const cmd = new ReplaceEntryCommand("g", { kind: "note", pname: "f", oct: 5, accid: "s", dur: "4" }, CAP);
    run(score, cmd, () => {
      const g = el(score, "g")!;
      expect([g.attrs["pname"], g.attrs["oct"], g.attrs["accid"], g.attrs["dur"], g.attrs["grace"], g.attrs["stem.mod"]]).toEqual(["f", "5", "s", "16", "unacc", "1slash"]);
      expect(cmd.enteredId).toBe("g");
      expect(el(score, "n")!.attrs["dur"]).toBe("4");
    });
  });

  it("a rest entered on it is refused, and nothing changes", () => {
    const score = measure(GRACED);
    const before = serialize(score.scoreEl);
    expect(() => new ReplaceEntryCommand("g", { kind: "rest", dur: "16" }, CAP).apply(ctxFor(score))).toThrow(/grace/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("Delete takes it away and leaves nothing in its place — with another note deleted in the same step, too", () => {
    const score = measure(GRACED);
    run(score, new DeleteToRestsCommand(["g"]), () => {
      expect(el(score, "g")).toBeUndefined();
      expect(findAll(findAll(score.measures[0]!, "layer")[0]!, "rest")).toHaveLength(1); // the half rest that was there
    });
    run(score, new DeleteToRestsCommand(["g", "x"]), () => {
      expect(el(score, "g")).toBeUndefined();
      expect(el(score, "n")!.attrs["dur"]).toBe("4");
    });
  });

  it("a second note added to it makes a grace CHORD: the chord is the grace", () => {
    const score = measure(GRACED);
    const cmd = new AddChordNoteCommand("g", "f", 5);
    run(score, cmd, () => {
      const chord = findAll(score.measures[0]!, "chord")[0]!;
      expect([chord.attrs["grace"], chord.attrs["stem.mod"], chord.attrs["dur"]]).toEqual(["unacc", "1slash", "16"]);
      expect(findAll(chord, "note").map((n) => n.attrs["grace"])).toEqual([undefined, undefined]);
    });
  });

  describe("m (ToggleGrace)", () => {
    it("a note before a CHORD: the chord takes its time and the note is its grace; slashed → plain → none, back to the bytes", () => {
      const score = measure(`<note xml:id="a" pname="c" oct="5" dur="8"/><chord xml:id="c" dur="8"><note xml:id="c1" pname="g" oct="4"/><note xml:id="c2" pname="b" oct="4"/></chord><rest xml:id="r" dur="2" dots="1"/>`);
      const original = serialize(score.scoreEl);
      new ToggleGraceCommand("a", "c").apply(ctxFor(score));
      expect([el(score, "a")!.attrs["grace"], el(score, "a")!.attrs["stem.mod"], el(score, "c")!.attrs["dur"]]).toEqual(["unacc", "1slash", "4"]);
      valid(score);
      new ToggleGraceCommand("a", "c").apply(ctxFor(score));
      expect([el(score, "a")!.attrs["grace"], el(score, "a")!.attrs["stem.mod"]]).toEqual(["acc", undefined]);
      new ToggleGraceCommand("a", "c").apply(ctxFor(score));
      expect(serialize(score.scoreEl)).toBe(original);
    });

    it("a chord before a note, and a chord before a chord: a grace chord", () => {
      for (const main of [`<note xml:id="m" pname="a" oct="4" dur="4" dots="1"/>`, `<chord xml:id="m" dur="4" dots="1"><note pname="a" oct="4"/><note pname="c" oct="5"/></chord>`]) {
        const score = measure(`<chord xml:id="gc" dur="8"><note pname="e" oct="5"/><note pname="g" oct="5"/></chord>${main}<rest xml:id="r" dur="2"/>`);
        run(score, new ToggleGraceCommand("gc", "m"), () => {
          expect([el(score, "gc")!.attrs["grace"], el(score, "m")!.attrs["dur"], el(score, "m")!.attrs["dots"]]).toEqual(["unacc", "2", undefined]);
        });
      }
    });

    it("a note before a grace joins the group: its time goes to the note the group leans on, not to the grace", () => {
      // a sixteenth, then the slashed grace, then the main note a dotted eighth: p's sixteenth makes it a quarter
      const score = measure(`<note xml:id="p" pname="e" oct="5" dur="16"/><note xml:id="g" pname="d" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="8" dots="1"/><rest xml:id="r" dur="2" dots="1"/>`);
      run(score, new ToggleGraceCommand("p", "g"), () => {
        expect([el(score, "p")!.attrs["grace"], el(score, "g")!.attrs["dur"], el(score, "g")!.attrs["grace"]]).toEqual(["unacc", "16", "unacc"]);
        expect([el(score, "n")!.attrs["dur"], el(score, "n")!.attrs["dots"]]).toEqual(["4", undefined]);
      });
    });

    it("…and leaves it the same way: cycled to none, the main note hands its time back", () => {
      const score = measure(`<note xml:id="p" pname="e" oct="5" dur="16"/><note xml:id="g" pname="d" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="8" dots="1"/><rest xml:id="r" dur="2" dots="1"/>`);
      const original = serialize(score.scoreEl);
      for (let i = 0; i < 3; i++) {
        new ToggleGraceCommand("p", "g").apply(ctxFor(score));
        valid(score);
      }
      expect(serialize(score.scoreEl)).toBe(original);
    });

    it("a merge with a grace on either side is refused: the grace and its main note of the same pitch are two notes", () => {
      const score = measure(`<note xml:id="g" pname="c" oct="5" dur="16" grace="unacc" stem.mod="1slash"/><note xml:id="n" pname="c" oct="5" dur="4"/><note xml:id="x" pname="c" oct="5" dur="4"/><rest xml:id="r" dur="2"/>`);
      const before = serialize(score.scoreEl);
      expect(() => new MergeEventsCommand("g", CAP).apply(ctxFor(score))).toThrow(/grace/);
      expect(serialize(score.scoreEl)).toBe(before);
      new MergeEventsCommand("n", CAP).apply(ctxFor(score)); // two real notes of one pitch still merge
      expect(el(score, "n")!.attrs["dur"]).toBe("2");
      valid(score);
    });

    it("refuses a grace with nothing to lean on", () => {
      const score = measure(`<rest xml:id="r" dur="2" dots="1"/><note xml:id="p" pname="e" oct="5" dur="8"/><note xml:id="g" pname="d" oct="5" dur="8" grace="unacc"/>`);
      const before = serialize(score.scoreEl);
      expect(() => new ToggleGraceCommand("p", "g").apply(ctxFor(score))).toThrow(/lean|main/);
      expect(serialize(score.scoreEl)).toBe(before);
    });
  });
});

// The Album campaign (2026-11-26), bug 8: a finger change (4-5) was refused
// on a note with more than one fingering — twelve times, and in all twelve
// the print has the change on the LAST fingering of the stack.
describe("ChangeFingCommand: one fingering of a stack rewritten in place", () => {
  const stacked = () => scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><chord xml:id="c" dur="1"><note pname="d" oct="4"/><note pname="d" oct="5"/></chord></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff>
    <fing xml:id="f1" staff="1" startid="#c" place="above">1</fing><fing xml:id="f2" staff="1" startid="#c" place="above">4</fing></measure>`)).score;
  const texts = (score: ReturnType<typeof stacked>) => findAll(score.measures[0]!, "fing").map((f) => f.children.join(""));

  it("the last 4 of the stack becomes 4-5: same element, same place; undone to the byte", () => {
    const score = stacked();
    const before = serialize(score.scoreEl);
    const cmd = new ChangeFingCommand("c", "4", "4-5");
    cmd.apply(ctxFor(score));
    expect(texts(score)).toEqual(["1", "4-5"]);
    expect(findAll(score.measures[0]!, "fing")[1]!.attrs["xml:id"]).toBe("f2");
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("refuses a fingering the note does not have, and changes nothing", () => {
    const score = stacked();
    const before = serialize(score.scoreEl);
    expect(() => new ChangeFingCommand("c", "3", "3-5").apply(ctxFor(score))).toThrow(/no fingering/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

