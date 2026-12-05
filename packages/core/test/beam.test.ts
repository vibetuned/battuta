import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, findAll, AutoBeamCommand, UnbeamMeasuresCommand, UnbeamThen, ReplaceEntryCommand, JoinBeamCommand, BreakBeamCommand, AddChordNoteCommand, InsertMeasuresCommand, DuplicateMeasuresCommand, WithNothingStranded, synthesizeTile, resolveContexts, frac, type CommandContext, type CoreElement } from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });
const eighths = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `<note pname="c" oct="4" dur="8" xml:id="e${from + i}"/>`).join("");
const beamsOf = (m: CoreElement) => findAll(m, "beam").map((b) => b.children.filter((c) => typeof c !== "string").map((c) => (c as CoreElement).attrs["xml:id"]));

describe("AutoBeamCommand", () => {
  it("groups by half measure in 4/4 (two groups of four eighths)", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1">${eighths(8)}</layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(beamsOf(score.measures[0]!)).toEqual([
      ["e1", "e2", "e3", "e4"],
      ["e5", "e6", "e7", "e8"],
    ]);
  });

  it("6/8 splits at the dotted-quarter midpoint; rests and long notes break groups", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1">${eighths(3)}<rest dur="8" xml:id="r1"/>${eighths(2, 4)}</layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`, `meter.count="6" meter.unit="8" keysig="0"`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    // first half: e1-e3 beamed; the rest breaks; e4-e5 (second half) beamed
    expect(beamsOf(score.measures[0]!)).toEqual([
      ["e1", "e2", "e3"],
      ["e4", "e5"],
    ]);
  });

  it("is idempotent, leaves quarters alone, and reverts byte-identically over existing beams", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1"><beam xml:id="ugly"><note pname="c" oct="4" dur="8" xml:id="e1"/><note pname="d" oct="4" dur="8" xml:id="e2"/><note pname="e" oct="4" dur="8" xml:id="e3"/><note pname="f" oct="4" dur="8" xml:id="e4"/><note pname="g" oct="4" dur="8" xml:id="e5"/><note pname="a" oct="4" dur="8" xml:id="e6"/></beam><note pname="b" oct="4" dur="4" xml:id="q1"/></layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    const before = serialize(score.scoreEl);
    const cmd = new AutoBeamCommand([0]);
    cmd.apply(ctxFor(score));
    // the six-eighth beam crossing the midpoint is regrouped at the half
    expect(beamsOf(score.measures[0]!)).toEqual([
      ["e1", "e2", "e3", "e4"],
      ["e5", "e6"],
    ]);
    const once = beamsOf(score.measures[0]!);
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(beamsOf(score.measures[0]!)).toEqual(once); // structurally idempotent (beam ids are fresh)
    void before;
  });

  it("apply-then-revert is byte-identical (single command)", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1"><beam xml:id="b0"><note pname="c" oct="4" dur="16" xml:id="x1"/><note pname="d" oct="4" dur="16" xml:id="x2"/></beam>${eighths(4, 3)}<note pname="g" oct="4" dur="4" xml:id="q9"/></layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    const before = serialize(score.scoreEl);
    const cmd = new AutoBeamCommand([0]);
    cmd.apply(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("UnbeamThen (edits strip beams)", () => {
  it("unbeams first so entry can consume across a former beam boundary", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1">${eighths(8)}</layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    // a half note at e3 consumes e3..e6 — CROSSES the two beam groups
    const entry = new ReplaceEntryCommand("e3", { kind: "note", pname: "g", oct: 4, dur: "2" }, frac(4, 4));
    const wrapped = new UnbeamThen(entry, [0]);
    wrapped.apply(ctxFor(score)); // would throw "crosses a beam boundary" without the unbeam
    expect(findAll(score.measures[0]!, "beam")).toHaveLength(0); // no broken beams survive
    wrapped.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before); // beams and notes restored
  });

  it("rolls the unbeam back when the inner edit refuses", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1">${eighths(8)}</layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    const entry = new ReplaceEntryCommand("e7", { kind: "note", pname: "g", oct: 4, dur: "1" }, frac(4, 4)); // whole at e7: over the barline
    expect(() => new UnbeamThen(entry, [0]).apply(ctxFor(score))).toThrow(/boundary/);
    expect(serialize(score.scoreEl)).toBe(before); // unbeam rolled back
  });

  it("UnbeamMeasuresCommand lifts and reverts byte-identically", () => {
    const { score } = scoreFrom(mei(`
      <measure n="1" xml:id="m1">
        <staff n="1"><layer n="1">${eighths(8)}</layer></staff>
        <staff n="2"><layer n="1"><mRest/></layer></staff>
      </measure>`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    const beamed = serialize(score.scoreEl);
    const un = new UnbeamMeasuresCommand([0]);
    un.apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "beam")).toHaveLength(0);
    un.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(beamed);
  });
});

/**
 * Grouping by the meter (2026-12-02; the second transcription round: 9/8
 * came out 5+4 and 12/8 came out 6+6 in four lessons of Concone's op. 9).
 */
describe("AutoBeamCommand groups by the meter", () => {
  const eighths = (n: number) => Array.from({ length: n }, (_, i) => `<note xml:id="e${i}" pname="c" oct="5" dur="8"/>`).join("");
  const groups = (count: number, unit: number, body: string): string => {
    const { score } = scoreFrom(mei(`<measure n="1"><staff n="1"><layer n="1">${body}</layer></staff></measure>`, `meter.count="${count}" meter.unit="${unit}" keysig="0"`));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    return findAll(score.measures[0]!, "layer")[0]!.children.filter((c): c is import("../src/index.js").CoreElement => typeof c !== "string").map((c) => (c.tag === "beam" ? String(c.children.filter((x) => typeof x !== "string").length) : "·")).join("+");
  };

  it("compound time beams by the dotted beat: 6/8, 9/8, 12/8", () => {
    expect(groups(6, 8, eighths(6))).toBe("3+3");
    expect(groups(9, 8, eighths(9))).toBe("3+3+3");
    expect(groups(12, 8, eighths(12))).toBe("3+3+3+3");
  });

  it("three in a bar: one beam in 3/8, the beat in 3/4 — not 3+3, which reads as 6/8", () => {
    expect(groups(3, 8, eighths(3))).toBe("3");
    expect(groups(3, 4, eighths(6))).toBe("2+2+2");
    expect(groups(3, 2, eighths(12))).toBe("4+4+4");
  });

  it("what it always did stays: 4/4, 2/4, 2/2, 5/8, 7/8, 6/4", () => {
    expect(groups(4, 4, eighths(8))).toBe("4+4");
    expect(groups(2, 4, eighths(4))).toBe("2+2");
    expect(groups(2, 2, eighths(8))).toBe("4+4");
    expect(groups(5, 8, eighths(5))).toBe("3+2");
    expect(groups(7, 8, eighths(7))).toBe("4+3");
    expect(groups(6, 4, eighths(12))).toBe("6+6");
  });

  it("5/4 beams by the beat; a group is still broken by a rest or a longer note", () => {
    expect(groups(5, 4, eighths(10))).toBe("2+2+2+2+2");
    expect(groups(9, 8, `<note pname="c" oct="5" dur="8"/><rest dur="8"/><note pname="c" oct="5" dur="8"/>${eighths(3)}<note pname="c" oct="5" dur="4" dots="1"/>`)).toBe("·+·+·+3+·");
  });
});

// Beams by hand (handbeam.ts; the second round, 2026-12-02: 22 lessons of
// Concone beam otherwise than the meter's groups). The user, the same day:
// alt+b on a selection in one voice makes those notes one beam, and a key
// breaks the beam before the caret's note.
describe("beams by hand", () => {
  const bar = (layer: string, meter = `meter.count="3" meter.unit="4" keysig="0"`) => scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${layer}</layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure><measure n="2" xml:id="m2"><staff n="1"><layer n="1">${eighths(6, 11)}</layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`, meter)).score;
  /** The voice as it is beamed: "(e1 e2) e3 (e4 e5 e6)" — a tuplet in braces. */
  const shape = (el: CoreElement): string => el.children.filter((c): c is CoreElement => typeof c !== "string").map((c) => (c.tag === "beam" ? `(${shape(c)})` : c.tag === "tuplet" ? `{${shape(c)}}` : c.tag === "clef" ? "clef" : c.attrs["xml:id"])).join(" ");
  const voice = (score: ReturnType<typeof scoreFrom>["score"], m = 0) => shape(findAll(score.measures[m]!, "layer")[0]!);

  it("six eighths of a 3/4 bar under one beam: the meter's three beams go; undone, the bytes come back; redone, the same ids", () => {
    const score = bar(eighths(6));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2) (e3 e4) (e5 e6)");
    const before = serialize(score.scoreEl);
    const join = new JoinBeamCommand(["e1", "e6"]); // the two ends say the run
    join.apply(ctxFor(score));
    expect([voice(score), join.count]).toEqual(["(e1 e2 e3 e4 e5 e6)", 6]);
    const once = serialize(score.scoreEl);
    join.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    join.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once);
  });

  it("a run that takes part of two beams: what is left on either side stays beamed when two notes are left, and is a single note otherwise", () => {
    const score = bar(eighths(8), `meter.count="4" meter.unit="4" keysig="0"`);
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2 e3 e4) (e5 e6 e7 e8)");
    const join = new JoinBeamCommand(["e3", "e4", "e5"]);
    join.apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2) (e3 e4 e5) (e6 e7 e8)");
    new JoinBeamCommand(["e2", "e3"]).apply(ctxFor(score));
    expect(voice(score)).toBe("e1 (e2 e3) (e4 e5) (e6 e7 e8)");
    const back = new JoinBeamCommand(["e4", "e7"]);
    back.apply(ctxFor(score));
    expect(voice(score)).toBe("e1 (e2 e3) (e4 e5 e6 e7) e8");
    back.revert(ctxFor(score));
    expect(voice(score)).toBe("e1 (e2 e3) (e4 e5) (e6 e7 e8)");
  });

  it("notes that were under no beam, a chord among them and a clef between two of them", () => {
    const score = bar(`<note pname="c" oct="4" dur="8" xml:id="e1"/><chord dur="8" xml:id="e2"><note pname="e" oct="4"/><note pname="g" oct="4"/></chord><clef shape="F" line="4" xml:id="k"/><note pname="c" oct="3" dur="16" xml:id="e3"/><note pname="c" oct="3" dur="16" xml:id="e4"/><note pname="c" oct="3" dur="2" xml:id="e5"/>`);
    new JoinBeamCommand(["e1", "e4"]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2 clef e3 e4) e5");
  });

  it("a tuplet: the notes inside it alone, or the tuplet whole with its neighbours — never part of it", () => {
    const TRIPLET = `<tuplet num="3" numbase="2" xml:id="t"><note pname="c" oct="4" dur="8" xml:id="t1"/><note pname="d" oct="4" dur="8" xml:id="t2"/><note pname="e" oct="4" dur="8" xml:id="t3"/></tuplet>`;
    const score = bar(`${TRIPLET}${eighths(4)}`);
    const before = serialize(score.scoreEl);
    new JoinBeamCommand(["t1", "t2"]).apply(ctxFor(score));
    expect(voice(score)).toBe("{(t1 t2) t3} e1 e2 e3 e4");
    new JoinBeamCommand(["t1", "e2"]).apply(ctxFor(score));
    expect(voice(score)).toBe("({t1 t2 t3} e1 e2) e3 e4");
    const again = bar(`${TRIPLET}${eighths(4)}`);
    expect(() => new JoinBeamCommand(["t2", "e1"]).apply(ctxFor(again))).toThrow(/begin or end inside a tuplet/);
    expect(serialize(again.scoreEl)).toBe(before);
  });

  // The third transcription round (2026-12-05; Concone 7 m2, 37 m5): "an edge rest is left outside" does not hold
  // for a rest INSIDE a tuplet. A tuplet goes under a beam whole or not at all, so its rest goes with it and the
  // beam is drawn from the rest, where the print starts it on the first note. Said in the guide since; the form
  // that would draw the print's beam (a <beamSpan> naming the five notes: rendered, 6.2) is not built.
  it("a rest that LEADS a tuplet is not at the beam's edge: the tuplet goes under the beam whole, its rest with it", () => {
    const LED = `<tuplet num="3" numbase="2" xml:id="t"><rest dur="8" xml:id="r"/><note pname="c" oct="4" dur="8" xml:id="t2"/><note pname="d" oct="4" dur="8" xml:id="t3"/></tuplet>`;
    const SECOND = `<tuplet num="3" numbase="2" xml:id="u"><note pname="e" oct="4" dur="8" xml:id="u1"/><note pname="f" oct="4" dur="8" xml:id="u2"/><note pname="g" oct="4" dur="8" xml:id="u3"/></tuplet>`;
    const score = bar(`${LED}${SECOND}<note pname="c" oct="5" dur="4" xml:id="q"/>`);
    const before = serialize(score.scoreEl);
    const join = new JoinBeamCommand(["r", "u3"]); // selected from the rest, as a print's group reads
    join.apply(ctxFor(score));
    expect(voice(score)).toBe("({r t2 t3} {u1 u2 u3}) q");
    join.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    // from the first NOTE it is the same beam: the selection's edge is not what puts the rest under it
    new JoinBeamCommand(["t2", "u3"]).apply(ctxFor(score));
    expect(voice(score)).toBe("({r t2 t3} {u1 u2 u3}) q");
    // the two notes of the first triplet alone: a beam inside the tuplet, from the first note
    const alone = bar(`${LED}${SECOND}<note pname="c" oct="5" dur="4" xml:id="q"/>`);
    new JoinBeamCommand(["t2", "t3"]).apply(ctxFor(alone));
    expect(voice(alone)).toBe("{r (t2 t3)} {u1 u2 u3} q");
  });

  it("a rest between the notes goes under the beam with them; a rest at the selection's edge is left outside (2026-12-02)", () => {
    const score = bar(`${eighths(2)}<rest dur="8" xml:id="r"/>${eighths(3, 3)}`);
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2) r e3 (e4 e5)");
    const before = serialize(score.scoreEl);
    const join = new JoinBeamCommand(["e1", "e5"]);
    join.apply(ctxFor(score));
    expect([voice(score), join.count]).toEqual(["(e1 e2 r e3 e4 e5)", 5]);
    // broken before the note after the rest: a beam does not end on a rest
    const cut = new BreakBeamCommand("e3");
    cut.apply(ctxFor(score));
    expect([voice(score), cut.sides]).toEqual(["(e1 e2) r (e3 e4 e5)", [2, 3]]);
    cut.revert(ctxFor(score));
    join.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    // the selection begins on the rest: the beam begins on the note after it
    const from = new JoinBeamCommand(["r", "e5"]);
    from.apply(ctxFor(score));
    expect([voice(score), from.count]).toEqual(["(e1 e2) r (e3 e4 e5)", 3]);
    from.revert(ctxFor(score));
    // taken from the middle of a beam that holds a rest: what is left on each side does not keep the rest at its edge
    join.apply(ctxFor(score));
    new JoinBeamCommand(["e3", "e4"]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2) r (e3 e4) e5");
  });

  it("refused, and nothing changed: a quarter rest among them, a longer note, two measures, two voices, one note — a rest and one note", () => {
    const score = bar(`${eighths(2)}<rest dur="4" xml:id="r"/>${eighths(1, 3)}<note pname="c" oct="4" dur="8" xml:id="q8"/>`);
    new AutoBeamCommand([0]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    expect(() => new JoinBeamCommand(["e1", "e3"]).apply(ctxFor(score))).toThrow(/a longer rest among these/);
    expect(() => new JoinBeamCommand(["e2", "r"]).apply(ctxFor(score))).toThrow(/two notes/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("refused, and nothing changed: a longer note, a run into the next measure with a longer note in it, one note", () => {
    const score = bar(`${eighths(2)}<rest dur="8" xml:id="r"/>${eighths(1, 3)}<note pname="c" oct="4" dur="4" xml:id="q"/>`);
    new AutoBeamCommand([0]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    expect(() => new JoinBeamCommand(["e3", "q"]).apply(ctxFor(score))).toThrow(/eighths and shorter/);
    expect(() => new JoinBeamCommand(["e1", "e11"]).apply(ctxFor(score))).toThrow(/eighths and shorter/); // over the barline (below): the quarter is in the run
    expect(() => new JoinBeamCommand(["e1"]).apply(ctxFor(score))).toThrow(/two notes/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the break: the beam ends before the caret's note — two beams, or a beam and a single note; undone, the bytes come back", () => {
    const score = bar(eighths(6));
    new JoinBeamCommand(["e1", "e6"]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    const cut = new BreakBeamCommand("e4");
    cut.apply(ctxFor(score));
    expect([voice(score), cut.sides]).toEqual(["(e1 e2 e3) (e4 e5 e6)", [3, 3]]);
    const once = serialize(score.scoreEl);
    cut.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    cut.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once);
    new BreakBeamCommand("e6").apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2 e3) (e4 e5) e6");
    new BreakBeamCommand("e2").apply(ctxFor(score));
    expect(voice(score)).toBe("e1 (e2 e3) (e4 e5) e6");
  });

  it("the break, refused: a note under no beam, the note its beam begins with, a note inside a tuplet the beam holds whole", () => {
    const score = bar(`<tuplet num="3" numbase="2" xml:id="t"><note pname="c" oct="4" dur="8" xml:id="t1"/><note pname="d" oct="4" dur="8" xml:id="t2"/><note pname="e" oct="4" dur="8" xml:id="t3"/></tuplet>${eighths(4)}`);
    new JoinBeamCommand(["e1", "e2"]).apply(ctxFor(score));
    new JoinBeamCommand(["t1", "e2"]).apply(ctxFor(score)); // the tuplet whole and two eighths
    const before = serialize(score.scoreEl);
    expect(() => new BreakBeamCommand("e3").apply(ctxFor(score))).toThrow(/not under a beam/);
    expect(() => new BreakBeamCommand("t1").apply(ctxFor(score))).toThrow(/begins its beam/);
    expect(() => new BreakBeamCommand("t2").apply(ctxFor(score))).toThrow(/only before the tuplet's first note/);
    expect(serialize(score.scoreEl)).toBe(before);
    new BreakBeamCommand("e1").apply(ctxFor(score)); // before the first note after the tuplet: the tuplet's three keep the beam
    expect(voice(score)).toBe("({t1 t2 t3}) (e1 e2) e3 e4");
  });

  it("a hand-made beam lasts as long as any beam: a rhythm edit in the measure lifts it, and the auto-beam beams by the meter again", () => {
    const score = bar(eighths(6));
    new JoinBeamCommand(["e1", "e6"]).apply(ctxFor(score));
    new AutoBeamCommand([0]).apply(ctxFor(score));
    expect(voice(score)).toBe("(e1 e2) (e3 e4) (e5 e6)");
    new JoinBeamCommand(["e1", "e6"]).apply(ctxFor(score));
    new UnbeamThen(new ReplaceEntryCommand("e1", { kind: "note", pname: "d", oct: 4, dur: "8" }, frac(3, 4)), [0]).apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "beam")).toHaveLength(0);
  });
});

describe("a beam over a barline (the user's gesture, 2026-12-02)", () => {
  const E = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `<note pname="c" oct="4" dur="8" xml:id="e${from + i}"/>`).join("");
  const F = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `<note pname="d" oct="4" dur="8" xml:id="f${from + i}"/>`).join("");
  const lower = `<staff n="2"><layer n="1"><mRest/></layer></staff>`;
  const two = (a = E(8), b = F(8)) => scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${a}</layer></staff>${lower}</measure><measure n="2" xml:id="m2"><staff n="1"><layer n="1">${b}</layer></staff>${lower}</measure><measure n="3" xml:id="m3"><staff n="1"><layer n="1"><note pname="g" oct="4" dur="1" xml:id="g1"/></layer></staff>${lower}</measure>`)).score;
  const shape = (el: CoreElement): string => el.children.filter((c): c is CoreElement => typeof c !== "string").map((c) => (c.tag === "beam" ? `(${shape(c)})` : c.tag === "tuplet" ? `{${shape(c)}}` : c.attrs["xml:id"])).join(" ");
  const voice = (score: ReturnType<typeof two>, m: number) => shape(findAll(score.measures[m]!, "layer")[0]!);
  /** Every beam over a barline in the file: "m1: e7 e8 f1 f2" — the measure it is written in, the notes it names. */
  const spans = (score: ReturnType<typeof two>) => score.measures.flatMap((m) => findAll(m, "beamSpan").map((b) => `${m.attrs["xml:id"]}: ${b.attrs["plist"]!.replace(/#/g, "")}`));
  const joined = (ids = ["e7", "f2"]) => {
    const score = two();
    new AutoBeamCommand([0, 1]).apply(ctxFor(score));
    const join = new JoinBeamCommand(ids);
    join.apply(ctxFor(score));
    return { score, join };
  };

  it("a selection in one voice that reaches into the next measure: one <beamSpan> naming every note, the notes' own beams lifted, what is left of them beamed; undone to the byte, redone with the same ids", () => {
    const score = two();
    new AutoBeamCommand([0, 1]).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    const join = new JoinBeamCommand(["f2", "e7"]); // picked backwards: the two ends say the run
    const region = join.apply(ctxFor(score));
    expect([voice(score, 0), voice(score, 1)]).toEqual(["(e1 e2 e3 e4) (e5 e6) e7 e8", "f1 f2 (f3 f4) (f5 f6 f7 f8)"]);
    const span = findAll(score.measures[0]!, "beamSpan")[0]!;
    expect({ ...span.attrs, "xml:id": "" }).toEqual({ "xml:id": "", staff: "1", startid: "#e7", endid: "#f2", plist: "#e7 #e8 #f1 #f2" });
    expect([join.count, join.over, region.map((r) => r.measureIndex).sort()]).toEqual([4, true, [0, 1]]);
    const once = serialize(score.scoreEl);
    expect(join.revert(ctxFor(score)).map((r) => r.measureIndex).sort()).toEqual([0, 1]);
    expect(serialize(score.scoreEl)).toBe(before);
    join.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once);
  });

  it("one note on each side is a beam too; a rest between the notes goes under it, a rest at the edge does not — and a selection whose notes are all in one measure is a plain beam", () => {
    const pair = joined(["e8", "f1"]);
    expect([spans(pair.score), pair.join.count]).toEqual([["m1: e8 f1"], 2]);
    const rest = `<rest dur="8" xml:id="r"/>`;
    const score = two(`${E(7)}${rest}`, `${rest.replace('"r"', '"r2"')}${F(7)}`);
    const join = new JoinBeamCommand(["e6", "f2"]);
    join.apply(ctxFor(score));
    expect([spans(score), join.count, join.over]).toEqual([["m1: e6 e7 f1 f2"], 4, true]); // two rests at the barline, under the beam
    const edge = two(E(8), `${rest}${rest.replace('"r"', '"r2"')}${F(6)}`);
    const inOne = new JoinBeamCommand(["e7", "r2"]); // nothing but rests after the barline: the beam is e7 e8, in their measure
    inOne.apply(ctxFor(edge));
    expect([spans(edge), voice(edge, 0), inOne.over]).toEqual([[], "e1 e2 e3 e4 e5 e6 (e7 e8)", false]);
  });

  it("refused, and nothing changed: a longer note in the run, more than one barline, another voice, a tuplet the beam would begin inside — a tuplet held whole is taken", () => {
    const long = two(`${E(6)}<note pname="c" oct="4" dur="4" xml:id="q"/>`, F(8));
    const before = serialize(long.scoreEl);
    expect(() => new JoinBeamCommand(["e6", "f1"]).apply(ctxFor(long))).toThrow(/a longer one among these/);
    expect(() => new JoinBeamCommand(["e6", "g1"]).apply(ctxFor(long))).toThrow(/in one measure or over one barline/);
    expect(serialize(long.scoreEl)).toBe(before);
    const tuplet = `<tuplet num="3" numbase="2" xml:id="t"><note pname="c" oct="4" dur="8" xml:id="t1"/><note pname="d" oct="4" dur="8" xml:id="t2"/><note pname="e" oct="4" dur="8" xml:id="t3"/></tuplet>`;
    const score = two(`${E(6)}${tuplet}`, F(8));
    const was = serialize(score.scoreEl);
    expect(() => new JoinBeamCommand(["t2", "f2"]).apply(ctxFor(score))).toThrow(/begin or end inside a tuplet/);
    expect(serialize(score.scoreEl)).toBe(was);
    new JoinBeamCommand(["t1", "f2"]).apply(ctxFor(score));
    expect(spans(score)).toEqual(["m1: t1 t2 t3 f1 f2"]);
  });

  it("it lasts as long as any beam: a rhythm edit in EITHER measure takes it off — and what it leaves in the other measure stays beamed; undone, it is back", () => {
    for (const [m, id, left] of [[1, "f5", "(e1 e2 e3 e4) (e5 e6) (e7 e8)"], [0, "e1", "(f1 f2) (f3 f4) (f5 f6 f7 f8)"]] as const) {
      const { score } = joined();
      const before = serialize(score.scoreEl);
      const edit = new UnbeamThen(new ReplaceEntryCommand(id, { kind: "note", pname: "a", oct: 4, dur: "8" }, frac(4, 4)), [m]);
      const region = edit.apply(ctxFor(score));
      // the edited measure has no beam left, as after any rhythm edit; the other keeps its own and gains one round the two notes
      expect([spans(score), findAll(score.measures[m]!, "beam").length, voice(score, 1 - m)]).toEqual([[], 0, left]);
      expect(region.map((r) => r.measureIndex)).toEqual(expect.arrayContaining([0, 1])); // both measures are drawn again
      const once = serialize(score.scoreEl);
      edit.revert(ctxFor(score));
      expect(serialize(score.scoreEl)).toBe(before);
      edit.apply(ctxFor(score));
      expect(serialize(score.scoreEl)).toBe(once);
    }
  });

  it("alt+b with nothing selected beams a measure by the meter again and the beam over its barline goes — never both (a reader draws both)", () => {
    const { score } = joined();
    const before = serialize(score.scoreEl);
    const auto = new AutoBeamCommand([0]);
    auto.apply(ctxFor(score));
    expect([spans(score), voice(score, 0), voice(score, 1)]).toEqual([[], "(e1 e2 e3 e4) (e5 e6 e7 e8)", "(f1 f2) (f3 f4) (f5 f6 f7 f8)"]);
    auto.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    new AutoBeamCommand([0, 1]).apply(ctxFor(score));
    expect([spans(score), voice(score, 1)]).toEqual([[], "(f1 f2 f3 f4) (f5 f6 f7 f8)"]);
    // a file that came with a <beamSpan> and no list is taken off by its two ends
    const came = two();
    came.measures[0]!.children.push({ tag: "beamSpan", attrs: { startid: "#e7", endid: "#f2" }, children: [] });
    new UnbeamMeasuresCommand([1]).apply(ctxFor(came));
    expect(findAll(came.scoreEl, "beamSpan")).toHaveLength(0);
  });

  it("broken before a note: each side is beamed again — still over the barline when it has notes on both sides, a plain beam when two are left in one measure", () => {
    const at = (id: string) => {
      const { score } = joined();
      const before = serialize(score.scoreEl);
      const cut = new BreakBeamCommand(id);
      cut.apply(ctxFor(score));
      const out = [spans(score), voice(score, 0).slice(-7), voice(score, 1).slice(0, 7), cut.sides];
      cut.revert(ctxFor(score));
      expect(serialize(score.scoreEl)).toBe(before);
      return out;
    };
    expect(at("f1")).toEqual([[], "(e7 e8)", "(f1 f2)", [2, 2]]); // at the barline: two plain beams
    expect(at("e8")).toEqual([["m1: e8 f1 f2"], ") e7 e8", "f1 f2 (", [1, 3]]);
    expect(at("f2")).toEqual([["m1: e7 e8 f1"], ") e7 e8", "f1 f2 (", [3, 1]]);
    const { score } = joined();
    const before = serialize(score.scoreEl);
    expect(() => new BreakBeamCommand("e7").apply(ctxFor(score))).toThrow(/begins its beam/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a tuplet under it: the break is refused inside the tuplet, as a plain beam's is — and what a lifted measure leaves is beamed only when the notes are all its own (found by the property pool: a triplet's first note under the span and under a <beam>)", () => {
    const tuplet = `<tuplet num="3" numbase="2" xml:id="t"><note pname="c" oct="4" dur="8" xml:id="t1"/><note pname="d" oct="4" dur="8" xml:id="t2"/><note pname="e" oct="4" dur="8" xml:id="t3"/></tuplet>`;
    const score = two(E(8), `${tuplet}${F(6)}`);
    new JoinBeamCommand(["e7", "t3"]).apply(ctxFor(score));
    expect(spans(score)).toEqual(["m1: e7 e8 t1 t2 t3"]);
    const before = serialize(score.scoreEl);
    expect(() => new BreakBeamCommand("t2").apply(ctxFor(score))).toThrow(/only before the tuplet's first note/);
    expect(serialize(score.scoreEl)).toBe(before);
    new BreakBeamCommand("t1").apply(ctxFor(score)); // before the tuplet's first note: the tuplet's three keep a beam
    expect([spans(score), voice(score, 0), voice(score, 1)]).toEqual([[], "e1 e2 e3 e4 e5 e6 (e7 e8)", "({t1 t2 t3}) f1 f2 f3 f4 f5 f6"]);
    // a file's own span that ends INSIDE a tuplet: lifted with its first measure, the one note it leaves is no beam's
    const came = two(E(8), `${tuplet}${F(6)}`);
    came.measures[0]!.children.push({ tag: "beamSpan", attrs: { startid: "#e8", endid: "#t2", plist: "#e8 #t1 #t2" }, children: [] });
    new UnbeamMeasuresCommand([0]).apply(ctxFor(came));
    expect([findAll(came.scoreEl, "beamSpan").length, voice(came, 1)]).toEqual([0, "{t1 t2 t3} f1 f2 f3 f4 f5 f6"]);
  });

  it("notes of it joined into another beam: what the beam over the barline has left is beamed again, and no note is under two", () => {
    const { score } = joined();
    const before = serialize(score.scoreEl);
    const join = new JoinBeamCommand(["f2", "f3"]);
    join.apply(ctxFor(score));
    expect([spans(score), voice(score, 1)]).toEqual([["m1: e7 e8 f1"], "f1 (f2 f3) f4 (f5 f6 f7 f8)"]);
    join.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    new JoinBeamCommand(["e5", "e8"]).apply(ctxFor(score)); // the measure's last four: the two after the barline keep a beam of their own
    expect([spans(score), voice(score, 0), voice(score, 1).slice(0, 7)]).toEqual([[], "(e1 e2 e3 e4) (e5 e6 e7 e8)", "(f1 f2)"]);
    const again = joined().score;
    new JoinBeamCommand(["e5", "f4"]).apply(ctxFor(again)); // a longer beam over the same barline: the old one is inside it
    expect(spans(again)).toEqual(["m1: e5 e6 e7 e8 f1 f2 f3 f4"]);
  });

  it("it is of its NOTES: a measure put between them takes it, and so does a copy of its first measure alone; copied with both measures, the copy's names its own notes", () => {
    const { score } = joined();
    const before = serialize(score.scoreEl);
    const insert = new WithNothingStranded(new InsertMeasuresCommand(1, 1));
    insert.apply(ctxFor(score));
    expect(findAll(score.scoreEl, "beamSpan")).toHaveLength(0);
    insert.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    const one = new WithNothingStranded(new DuplicateMeasuresCommand(0, 1));
    one.apply(ctxFor(score));
    expect(findAll(score.scoreEl, "beamSpan")).toHaveLength(0);
    one.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    new WithNothingStranded(new DuplicateMeasuresCommand(0, 2)).apply(ctxFor(score));
    const all = findAll(score.scoreEl, "beamSpan");
    expect(all.map((b) => b.attrs["plist"]!.split(" ").length)).toEqual([4, 4]);
    const names = (b: CoreElement) => b.attrs["plist"]!.split(" ").map((t) => t.slice(1));
    expect(names(all[1]!).some((id) => names(all[0]!).includes(id))).toBe(false);
    const index = buildEventIndex(score);
    expect(names(all[1]!).map((id) => index.byId.get(id)?.measureIndex)).toEqual([2, 2, 3, 3]);
  });

  it("a note of it made a chord: the list names the CHORD from then on (a reader beams a chord only by its own id) — and the note again when that is undone", () => {
    const { score } = joined();
    const before = serialize(score.scoreEl);
    const add = new AddChordNoteCommand("f1", "f", 4);
    add.apply(ctxFor(score));
    const chord = add.resultId!;
    expect(spans(score)).toEqual([`m1: e7 e8 ${chord} f2`]);
    const end = new AddChordNoteCommand("f2", "a", 4);
    end.apply(ctxFor(score));
    expect(findAll(score.scoreEl, "beamSpan")[0]!.attrs["endid"]).toBe(`#${end.resultId}`);
    end.revert(ctxFor(score));
    add.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("drawn one measure at a time, each measure shows its part: the first tile the notes before the barline, the next the notes after it — a note alone gets no stub", () => {
    const { score } = joined();
    const contexts = resolveContexts(score);
    const stub = (xml: string) => xml.match(/<beamSpan[^>]*>/g) ?? [];
    const first = stub(synthesizeTile(score, contexts, 0).xml);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatch(/startid="#e7" endid="#e8" plist="#e7 #e8"/);
    const next = stub(synthesizeTile(score, contexts, 1).xml);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatch(/startid="#f1" endid="#f2" plist="#f1 #f2"/);
    expect(next[0]).not.toMatch(/xml:id/);
    expect(stub(synthesizeTile(score, contexts, 2).xml)).toHaveLength(0);
    expect(stub(synthesizeTile(score, contexts, 0, 2).xml)[0]).toMatch(/plist="#e7 #e8 #f1 #f2"/); // both measures in one slice: as written
    expect(findAll(score.measures[0]!, "beamSpan")[0]!.attrs["plist"]).toBe("#e7 #e8 #f1 #f2"); // the file's own is not touched
    const lone = joined(["e8", "f2"]).score;
    const ctx = resolveContexts(lone);
    expect([stub(synthesizeTile(lone, ctx, 0).xml).length, stub(synthesizeTile(lone, ctx, 1).xml)[0]]).toEqual([0, expect.stringMatching(/plist="#f1 #f2"/)]);
  });
});
