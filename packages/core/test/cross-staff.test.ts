/**
 * Cross-staff notes (cross.ts; phase 14, slice 9).
 *
 * The Album campaign, 2026-11-26: 108 notes, chords and beams in 16 pieces
 * cross to the other staff. The user, 2026-11-27: a selection across two
 * staves and the auto-beam key — and "nothing moves": a note stays in its
 * voice and says, with @staff, where it is drawn.
 *
 * The measure is No. 15's eleventh — the left hand's six eighths, the
 * first two printed on the upper staff — in E major, 6/8.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, resolveContexts, ensureIds, CommandStack,
  CrossStaffCommand, crossStaffRun, WithGesturalAccidentals, WithNothingStranded, syncGesturalAccidentals, alterationsBefore,
  ToggleFingCommand, ToggleDynamCommand, ToggleSlurCommand, AddChordNoteCommand, RemoveStaffCommand, AddStaffCommand,
  PasteReplaceMeasuresCommand, copyBlock, CycleLineCommand, DeleteToRestsCommand, ToggleVoiceTieCommand, ToggleArpegAcrossCommand,
  SetWordsCommand, CycleHairpinCommand, HairpinAloneCommand, ChordNoteStaffCommand, chordNotes,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (upper: string, lower: string, controls = "", keysig = "4s"): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="6" meter.unit="8" keysig="${keysig}"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff>${controls}</measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="u9" pname="e" oct="5" dur="2" dots="1"/></layer></staff><staff n="2"><layer n="1"><note xml:id="l9" pname="e" oct="3" dur="2" dots="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
const UPPER = `<note xml:id="u1" pname="g" oct="4" dur="4" dots="1"/><note xml:id="u2" pname="c" oct="5" dur="4" dots="1"/>`;
const LOWER = [["x1", "g", 4], ["x2", "f", 4], ["x3", "d", 4], ["x4", "f", 4], ["x5", "e", 4], ["x6", "c", 4]].map(([id, p, o]) => `<note xml:id="${id}" pname="${p}" oct="${o}" dur="8"/>`).join("");

function open(xml: string) {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  syncGesturalAccidentals(score, resolveContexts(score));
  const stack = new CommandStack();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return {
    score, stack, ctx,
    snapshot: () => serialize(score.scoreEl),
    run: (cmd: Command) => stack.execute(ctx(), new WithGesturalAccidentals(new WithNothingStranded(cmd))),
    undo: () => void stack.undo(ctx()),
    redo: () => void stack.redo(ctx()),
  };
}
const note = (score: CoreScore, id: string) => score.measures.flatMap((m) => [...findAll(m, "note"), ...findAll(m, "chord")]).find((n) => n.attrs["xml:id"] === id)!;
/** Staff 2's first voice as it is written: beams in parentheses, a note drawn on another staff marked ^n. */
const lower = (score: CoreScore): string => {
  const show = (c: ReturnType<typeof note>): string => (c.tag === "beam" ? `(${childElements(c).map(show).join(" ")})` : `${c.attrs["xml:id"]}${c.attrs["staff"] ? `^${c.attrs["staff"]}` : ""}`);
  return childElements(findAll(score.measures[0]!, "layer")[1]!).map(show).join(" ");
};

describe("the gesture: from a note of one voice to a note of the other staff", () => {
  it("the run is the voice's notes from the first-clicked one on, as far as the other staff's note LASTS", () => {
    const d = open(doc(UPPER, LOWER));
    const index = buildEventIndex(d.score);
    // u1 is a dotted quarter at the measure's start: it lasts through the first three eighths
    expect(crossStaffRun(d.score, index, "x1", "u1")).toEqual({ ids: ["x1", "x2", "x3"], rests: [], staffN: 1 });
    expect(crossStaffRun(d.score, index, "x2", "u1")).toEqual({ ids: ["x2", "x3"], rests: [], staffN: 1 }); // from the first-clicked note, not from the measure's start
    // u2 is the second dotted quarter: from x1 to the end of the measure
    expect(crossStaffRun(d.score, index, "x1", "u2")!.ids).toEqual(["x1", "x2", "x3", "x4", "x5", "x6"]);
    expect(crossStaffRun(d.score, index, "x5", "u2")!.ids).toEqual(["x5", "x6"]);
    // u1 is over before x5 starts: x5 alone
    expect(crossStaffRun(d.score, index, "x5", "u1")!.ids).toEqual(["x5"]);
    // a note of the next measure reaches into it
    expect(crossStaffRun(d.score, index, "x5", "u9")!.ids).toEqual(["x5", "x6", "l9"]);
    expect(crossStaffRun(d.score, index, "x1", "x3")).toBeNull(); // the same staff: an ordinary selection
  });

  it("eighths over eighths, as in the print: the note above the last one to move ends the run there", () => {
    const d = open(doc([..."abcdef"].map((c) => `<note xml:id="u${c}" pname="g" oct="5" dur="8"/>`).join(""), LOWER));
    expect(crossStaffRun(d.score, buildEventIndex(d.score), "x1", "ub")!.ids).toEqual(["x1", "x2"]);
  });
});

describe("CrossStaffCommand", () => {
  it("No. 15, measure 11: the first two eighths are drawn on the upper staff, in the left hand's voice, beamed with the third", () => {
    const d = open(doc(UPPER, LOWER));
    const opened = d.snapshot();
    const cmd = new CrossStaffCommand(["x1", "x2"], 1);
    d.run(cmd);
    expect(cmd.made).toBe("across");
    expect(lower(d.score)).toBe("(x1^1 x2^1 x3) (x4 x5 x6)");
    expect(findAll(d.score.measures[0]!, "layer")[0]!.children.length).toBe(2); // the upper staff's own voice is not touched
    const after = d.snapshot();
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(after);
  });

  it("the same again, on notes all drawn there, brings them home; on a mix it sends the rest across", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    const more = new CrossStaffCommand(["x1", "x2", "x3"], 1);
    d.run(more);
    expect([more.made, lower(d.score)]).toEqual(["across", "(x1^1 x2^1 x3^1) (x4 x5 x6)"]);
    const back = new CrossStaffCommand(["x1", "x2", "x3"], 1);
    d.run(back);
    expect([back.made, lower(d.score)]).toEqual(["home", "(x1 x2 x3) (x4 x5 x6)"]);
  });

  it("rests among them are passed over; with no note at all, or toward the notes' own staff, it refuses and changes nothing", () => {
    const d = open(doc(UPPER, `<rest xml:id="r1" dur="8"/><note xml:id="x2" pname="f" oct="4" dur="8"/><rest xml:id="r3" dur="8"/><rest xml:id="r4" dur="4" dots="1"/>`));
    const opened = d.snapshot();
    expect(() => d.run(new CrossStaffCommand(["r1", "r3"], 1))).toThrow(/no note or chord/);
    expect(() => d.run(new CrossStaffCommand(["x2"], 2))).toThrow(/own/);
    expect(() => d.run(new CrossStaffCommand(["x2"], 5))).toThrow(/no staff 5/);
    expect(d.snapshot()).toBe(opened);
    d.run(new CrossStaffCommand(["r1", "x2", "r3"], 1));
    expect(note(d.score, "x2").attrs["staff"]).toBe("1");
    expect(findAll(d.score.measures[0]!, "rest").every((r) => r.attrs["staff"] === undefined)).toBe(true);
  });
});

describe("the rests between the run's notes go with them (the second round, 2026-12-02: left behind in 19 pieces)", () => {
  // staff 2's voice: a rest, two eighths with a rest between them, a rest, a note, a rest that ends the measure
  const WITH_RESTS = `<rest xml:id="r0" dur="8"/><note xml:id="x1" pname="g" oct="4" dur="8"/><rest xml:id="r1" dur="8"/><note xml:id="x2" pname="f" oct="4" dur="8"/><note xml:id="x3" pname="e" oct="4" dur="8"/><rest xml:id="r2" dur="8"/>`;
  const rest = (score: CoreScore, id: string) => score.measures.flatMap((m) => findAll(m, "rest")).find((r) => r.attrs["xml:id"] === id)!;

  it("the run names them: the rests between its first and its last note — none before the first, none after the last", () => {
    const d = open(doc(UPPER, WITH_RESTS));
    const index = buildEventIndex(d.score);
    expect(crossStaffRun(d.score, index, "x1", "u2")).toEqual({ ids: ["x1", "x2", "x3"], rests: ["r1"], staffN: 1 });
    expect(crossStaffRun(d.score, index, "x2", "u2")).toEqual({ ids: ["x2", "x3"], rests: [], staffN: 1 });
    // u1 lasts three eighths: x1 is reached, the rest after it is not between two notes of the run
    expect(crossStaffRun(d.score, index, "x1", "u1")).toEqual({ ids: ["x1"], rests: [], staffN: 1 });
    // into the next measure: the rest that ends this one stands between x3 and l9
    expect(crossStaffRun(d.score, index, "x1", "u9")).toEqual({ ids: ["x1", "x2", "x3", "l9"], rests: ["r1", "r2"], staffN: 1 });
  });

  it("across: the rest is drawn where the notes are; the same again brings all of them home; undo and redo to the byte", () => {
    const d = open(doc(UPPER, WITH_RESTS));
    const opened = d.snapshot();
    const run = crossStaffRun(d.score, buildEventIndex(d.score), "x1", "u2")!;
    const cmd = new CrossStaffCommand(run.ids, run.staffN, run.rests);
    d.run(cmd);
    expect(cmd.made).toBe("across");
    expect(["r0", "r1", "r2"].map((id) => rest(d.score, id).attrs["staff"])).toEqual([undefined, "1", undefined]);
    expect(["x1", "x2", "x3"].map((id) => note(d.score, id).attrs["staff"])).toEqual(["1", "1", "1"]);
    const across = d.snapshot();
    const back = new CrossStaffCommand(run.ids, run.staffN, run.rests);
    d.run(back);
    expect(back.made).toBe("home");
    expect(rest(d.score, "r1").attrs["staff"]).toBeUndefined();
    d.undo();
    expect(d.snapshot()).toBe(across);
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(across);
  });

  it("a mark on such a rest names the staff the rest is drawn on, as a note's does", () => {
    const d = open(doc(UPPER, WITH_RESTS, `<fermata xml:id="f" staff="2" startid="#r1"/>`));
    const run = crossStaffRun(d.score, buildEventIndex(d.score), "x1", "u2")!;
    d.run(new CrossStaffCommand(run.ids, run.staffN, run.rests));
    expect(childElements(d.score.measures[0]!).find((c) => c.tag === "fermata")!.attrs["staff"]).toBe("1");
    expect(buildEventIndex(d.score).byId.get("r1")!.drawnStaffN).toBe(1);
  });
});

describe("its accidentals are read on the staff it is drawn on", () => {
  // C major. The upper staff has an F♯ on the first beat; the lower voice has an F natural an eighth later.
  const SHARP_ABOVE = doc(`<note xml:id="u1" pname="f" oct="4" dur="4" dots="1" accid="s"/><note xml:id="u2" pname="f" oct="4" dur="4" dots="1"/>`, `<note xml:id="x1" pname="c" oct="4" dur="8"/><note xml:id="x2" pname="f" oct="4" dur="8"/><note xml:id="x3" pname="d" oct="4" dur="8"/><rest xml:id="r" dur="4" dots="1"/>`, "", "0");

  it("sent across under a sharp of that staff, a natural F keeps its pitch: a ♮ is written on it — and the upper staff's own later F, natural no longer by that ♮, is said ♯", () => {
    const d = open(SHARP_ABOVE);
    const opened = d.snapshot();
    expect([note(d.score, "x2").attrs["accid"], note(d.score, "x2").attrs["accid.ges"], note(d.score, "u2").attrs["accid.ges"]]).toEqual([undefined, undefined, "s"]);
    d.run(new CrossStaffCommand(["x2"], 1));
    expect([note(d.score, "x2").attrs["staff"], note(d.score, "x2").attrs["accid"]]).toEqual(["1", "n"]); // read up there it would be F♯: it says what it is
    expect([note(d.score, "u2").attrs["accid"], note(d.score, "u2").attrs["accid.ges"]]).toEqual(["s", undefined]); // and u2, after that ♮ on its staff, says what IT is
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("a note typed in the lower voice is not read under the upper staff's sharp; one added to a chord drawn up there is", () => {
    const d = open(SHARP_ABOVE);
    const contexts = resolveContexts(d.score);
    // where x2 stands, on its own staff, an F is natural
    expect(alterationsBefore(d.score, contexts, 0, 2, "x2")("f", 4)).toBe(0);
    d.run(new CrossStaffCommand(["x2"], 1));
    // a note that takes x2's place is the voice's own, drawn at home: still natural…
    expect(alterationsBefore(d.score, resolveContexts(d.score), 0, 2, "x2")("f", 4)).toBe(0);
    // …and one that JOINS x2 is drawn with it, on the upper staff: there an F is what x2's ♮ made it
    expect(alterationsBefore(d.score, resolveContexts(d.score), 0, 2, "x2", true)("f", 4)).toBe(0);
    expect(alterationsBefore(d.score, resolveContexts(d.score), 0, 2, "x2", true)("g", 4)).toBe(0);
    // the lower staff no longer hears x2: after it, down there, nothing was written
    expect(alterationsBefore(d.score, resolveContexts(d.score), 0, 2, "x3")("f", 4)).toBe(0);
  });

  it("a sharp written on a note that is drawn above is the upper staff's: the lower staff's later F is not sharpened by it", () => {
    const d = open(doc(`<rest xml:id="u" dur="2" dots="1"/>`, `<note xml:id="x1" pname="f" oct="4" dur="8" accid="s" staff="1"/><note xml:id="x2" pname="f" oct="4" dur="8"/><rest xml:id="r" dur="2"/>`, "", "0"));
    expect(note(d.score, "x2").attrs["accid.ges"]).toBeUndefined(); // natural: the ♯ stands on the other staff
    d.run(new CrossStaffCommand(["x1"], 1)); // all drawn there: home
    expect(note(d.score, "x1").attrs["staff"]).toBeUndefined();
    expect(note(d.score, "x2").attrs["accid"]).toBe("n"); // x2 was natural and stays so, now said: the ♯ is its own staff's again
  });
});

// Until 2026-12-02 every mark named the staff its note was DRAWN on. The
// second round: a dynamic or words on a right hand drawn in the bass staff
// "go to the other staff, silently — under the bass staff or across the
// system" (Leçons 8, 24, 25, 26, 50). The rule since (the user's, the same
// day): a sign at the notehead goes where the note is drawn; a dynamic, a
// hairpin and words stay by the staff the note is WRITTEN in.
describe("what hangs on it: a sign at the notehead names the staff the note is drawn on, loudness and words the staff it is written in", () => {
  const staffOf = (score: CoreScore, tag: string, at = 0) => childElements(score.measures[at]!).filter((c) => c.tag === tag).map((c) => c.attrs["staff"]);

  it("marks already there: the fingering and the slur follow it across and home, the dynamic stays; marks written afterwards are written by the same rule", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new ToggleFingCommand("x1", "2", false, "below"));
    d.run(new ToggleSlurCommand("x1", "x3"));
    d.run(new ToggleDynamCommand("x1", "f"));
    expect([staffOf(d.score, "fing"), staffOf(d.score, "slur"), staffOf(d.score, "dynam")]).toEqual([["2"], ["2"], ["2"]]);
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    expect([staffOf(d.score, "fing"), staffOf(d.score, "slur"), staffOf(d.score, "dynam")]).toEqual([["1"], ["1 2"], ["2"]]); // the slur runs from the upper staff to the lower
    d.run(new ToggleDynamCommand("x2", "p")); // written while the note is across
    d.run(new ToggleFingCommand("x2", "3", false, "below"));
    expect([staffOf(d.score, "dynam"), staffOf(d.score, "fing")]).toEqual([["2", "2"], ["1", "1"]]);
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    expect([staffOf(d.score, "fing"), staffOf(d.score, "slur"), staffOf(d.score, "dynam")]).toEqual([["2", "2"], ["2"], ["2", "2"]]);
  });

  it("words, a hairpin and a swell on notes across: all by the staff the voice is written in; undone, the bytes come back", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2", "x3"], 1));
    const before = d.snapshot();
    d.run(new SetWordsCommand("x1", "dolce", "direction"));
    d.run(new CycleHairpinCommand("x1", "x3"));
    d.run(new HairpinAloneCommand("x2", "swell"));
    expect([staffOf(d.score, "dir"), staffOf(d.score, "hairpin")]).toEqual([["2"], ["2", "2", "2"]]);
    d.undo(); d.undo(); d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("a file from before the rule — a dynamic and a swell naming the staff the note is drawn on: the next alt+b on the note puts both halves by the written staff", () => {
    const stale = `<dynam xml:id="dy" staff="1" startid="#x1">p</dynam><hairpin xml:id="h1" staff="1" form="cres" startid="#x2" tstamp2="0m+2.5"/><hairpin xml:id="h2" staff="1" form="dim" tstamp="2.5" tstamp2="0m+3"/>`;
    const d = open(doc(UPPER, LOWER.replace('xml:id="x1"', 'xml:id="x1" staff="1"').replace('xml:id="x2"', 'xml:id="x2" staff="1"'), stale));
    const before = d.snapshot();
    d.run(new CrossStaffCommand(["x1", "x2"], 1)); // home
    expect([staffOf(d.score, "dynam"), staffOf(d.score, "hairpin")]).toEqual([["2"], ["2", "2"]]);
    d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("deleted, a note across leaves its dynamic on the rest — at home, as the dynamic already was", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    d.run(new ToggleDynamCommand("x2", "p"));
    d.run(new ToggleFingCommand("x2", "3", false, "below"));
    const dyn = () => childElements(d.score.measures[0]!).find((c) => c.tag === "dynam")!;
    expect(dyn().attrs["staff"]).toBe("2");
    d.run(new DeleteToRestsCommand(["x2"]));
    expect(buildEventIndex(d.score).byId.get(dyn().attrs["startid"]!.slice(1))).toMatchObject({ tag: "rest", staffN: 2, drawnStaffN: 2 });
    expect(dyn().attrs["staff"]).toBe("2");
    d.undo();
    expect([dyn().attrs["staff"], staffOf(d.score, "fing")]).toEqual(["2", ["1"]]);
  });

  it("a note that grows into a chord takes where it is drawn to the chord", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1"], 1));
    d.run(new AddChordNoteCommand("x1", "b", 4));
    const chord = findAll(d.score.measures[0]!, "chord")[0]!;
    expect([chord.attrs["staff"], childElements(chord).map((n) => n.attrs["staff"])]).toEqual(["1", [undefined, undefined]]);
  });
});

describe("the staves around it", () => {
  it("the staff it is drawn on removed: it comes home, its marks with it — and undo puts all of it back", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    d.run(new ToggleFingCommand("x1", "2", false, "below"));
    const before = d.snapshot();
    d.run(new RemoveStaffCommand(1));
    expect(findAll(d.score.measures[0]!, "staff").map((st) => st.attrs["n"])).toEqual(["2"]);
    expect([note(d.score, "x1").attrs["staff"], note(d.score, "x2").attrs["staff"]]).toEqual([undefined, undefined]);
    expect(childElements(d.score.measures[0]!).filter((c) => c.tag === "fing").map((c) => c.attrs["staff"])).toEqual(["2"]);
    d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("pasted onto the same staff it is still drawn across; pasted onto the staff it was drawn on, it is that staff's own", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    const frag = copyBlock(d.score, resolveContexts(d.score), { measureFrom: 0, measureTo: 0, staffFrom: 2, staffTo: 2 })!;
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 2));
    const pasted = findAll(findAll(d.score.measures[1]!, "staff")[1]!, "note");
    expect(pasted.map((n) => n.attrs["staff"])).toEqual(["1", "1", undefined, undefined, undefined, undefined]);
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 1));
    expect(findAll(findAll(d.score.measures[1]!, "staff")[0]!, "note").every((n) => n.attrs["staff"] === undefined)).toBe(true);
    void AddStaffCommand;
  });

  it("pasted with its marks: a fingering on a note across still names the staff the note is drawn on, and a slur from it both staves", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CrossStaffCommand(["x1", "x2"], 1));
    d.run(new ToggleFingCommand("x1", "2", false, "below"));
    d.run(new ToggleSlurCommand("x1", "x3"));
    d.run(new ToggleDynamCommand("x4", "p")); // a mark on a note at home, beside them
    d.run(new ToggleDynamCommand("x2", "f")); // and one on a note across: it names the staff the voice is written in
    const frag = copyBlock(d.score, resolveContexts(d.score), { measureFrom: 0, measureTo: 0, staffFrom: 2, staffTo: 2 })!;
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 2));
    const pasted = (tag: string) => childElements(d.score.measures[1]!).filter((c) => c.tag === tag).map((c) => c.attrs["staff"]);
    expect([pasted("fing"), pasted("slur"), pasted("dynam")]).toEqual([["1"], ["1 2"], ["2", "2"]]);
    // pasted onto the upper staff, the voice is written there: its dynamics go with it, and nothing is drawn across
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 1));
    expect([pasted("fing").filter((n) => n === "1").length >= 1, pasted("dynam").filter((n) => n === "1")]).toEqual([true, ["1", "1"]]);
  });
});

// The user, 2026-11-27: a line from note to note is a <gliss> — which Verovio
// draws, where it draws nothing for a <line> — "something like
// `<gliss staff="1" startid="#note-1" endid="#note-2" lform="solid" />`,
// remember that note one need to occurs before note 2".
describe("CycleLineCommand: a line from note to note", () => {
  const lines = (score: CoreScore) => score.measures.flatMap((m, i) => childElements(m).filter((c) => c.tag === "gliss").map((c) => `m${i + 1}:${c.attrs["startid"]}>${c.attrs["endid"]} staff ${c.attrs["staff"]} ${c.attrs["lform"]}`));

  it("between two staves, either order: it runs from the note that comes first, lives in its measure, and names both staves", () => {
    const d = open(doc(UPPER, LOWER));
    const opened = d.snapshot();
    const set = new CycleLineCommand("x5", "u1"); // u1 starts first
    d.run(set);
    expect([set.made, lines(d.score)]).toEqual(["solid", ["m1:#u1>#x5 staff 1 2 solid"]]);
    const after = d.snapshot();
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(after);
  });

  it("the key cycles its form under one id — solid, dotted, wavy — and then takes it away", () => {
    const d = open(doc(UPPER, LOWER));
    d.run(new CycleLineCommand("x1", "x3"));
    const id = childElements(d.score.measures[0]!).find((c) => c.tag === "gliss")!.attrs["xml:id"];
    const seen: (string | null)[] = [];
    for (let i = 0; i < 3; i++) {
      const next = new CycleLineCommand("x3", "x1"); // either order names the same line
      d.run(next);
      seen.push(next.made);
      if (next.made) expect(childElements(d.score.measures[0]!).find((c) => c.tag === "gliss")!.attrs["xml:id"]).toBe(id);
    }
    expect([seen, lines(d.score)]).toEqual([["dotted", "wavy", null], []]);
  });

  it("over a barline; from note to note only; two notes that start together are refused; and it goes with either note", () => {
    const d = open(doc(UPPER, `<rest xml:id="r" dur="8"/>${LOWER.replace(/<note xml:id="x1"[^>]*\/>/, "")}`));
    d.run(new CycleLineCommand("x6", "l9"));
    expect(lines(d.score)).toEqual(["m1:#x6>#l9 staff 2 solid"]);
    const before = d.snapshot();
    expect(() => d.run(new CycleLineCommand("r", "u1"))).toThrow(/note to note/);
    expect(() => d.run(new CycleLineCommand("u2", "x4"))).toThrow(/start together/); // both on the fourth eighth
    expect(d.snapshot()).toBe(before);
    d.run(new DeleteToRestsCommand(["l9"]));
    expect(lines(d.score)).toEqual([]); // what joins two notes goes when either goes (stranded.ts)
  });
});

// The Held list, lifted by the user on 2026-11-27, with a gesture approved for each ("ok for the list").
describe("ToggleVoiceTieCommand: a tie between two voices", () => {
  // No. 15, m10–11: the last eighth of the upper left-hand voice, G♯3, is held into the dotted half of the lower one
  const TWO = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="6" meter.unit="8" keysig="4s"><staffGrp><staffDef n="1" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="10" xml:id="m10"><staff n="1"><layer n="1"><rest xml:id="r1" dur="2"/><note xml:id="e5" pname="a" oct="3" dur="8"/><note xml:id="e6" pname="g" oct="3" dur="8"/></layer><layer n="2"><note xml:id="b10" pname="e" oct="3" dur="2" dots="1"/></layer></staff></measure>
<measure n="11" xml:id="m11"><staff n="1"><layer n="1"><note xml:id="f1" pname="g" oct="4" dur="2" dots="1"/></layer><layer n="2"><chord xml:id="b11" dur="2" dots="1"><note xml:id="b11a" pname="g" oct="3"/><note xml:id="b11b" pname="b" oct="3"/></chord></layer></staff></measure>
</section></score></mdiv></body></music></mei>`;
  const tiesOf = (score: CoreScore) => score.measures.flatMap((m, i) => childElements(m).filter((c) => c.tag === "tie").map((c) => `m${i + 1}:${c.attrs["startid"]}>${c.attrs["endid"]}`));

  it("from the note that comes first to the note of that pitch in the other voice — a chord's end is its note of the shared pitch; the same pair again unties", () => {
    const d = open(TWO);
    const opened = d.snapshot();
    const tie = new ToggleVoiceTieCommand("b11", "e6"); // either order
    d.run(tie);
    expect([tie.made, tiesOf(d.score)]).toEqual(["tied", ["m1:#e6>#b11a"]]);
    expect(note(d.score, "b11a").attrs["accid.ges"]).toBe("s"); // held: it sounds what its first note does
    const after = d.snapshot();
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(after);
    const off = new ToggleVoiceTieCommand("e6", "b11");
    d.run(off);
    expect([off.made, tiesOf(d.score)]).toEqual(["untied", []]);
  });

  it("refused, changing nothing: no pitch in common; one voice's own notes; two notes that start together", () => {
    const d = open(TWO);
    const opened = d.snapshot();
    expect(() => d.run(new ToggleVoiceTieCommand("e5", "b11"))).toThrow(/share none/);
    expect(() => d.run(new ToggleVoiceTieCommand("e5", "e6"))).toThrow(/one voice/);
    expect(() => d.run(new ToggleVoiceTieCommand("f1", "b11"))).toThrow(/start together|share none/);
    expect(d.snapshot()).toBe(opened);
  });

  it("a sign on the held note that only repeats its first note comes off, as the tie key takes it; untied, it is written back", () => {
    const d = open(TWO.replace(`<note xml:id="e6" pname="g" oct="3" dur="8"/>`, `<note xml:id="e6" pname="a" oct="3" dur="8" accid="s"/>`).replace(`<note xml:id="b11a" pname="g" oct="3"/>`, `<note xml:id="b11a" pname="a" oct="3" accid="s"/>`));
    const opened = d.snapshot();
    expect(note(d.score, "b11a").attrs["accid"]).toBe("s"); // A♯ in E major, written on both — the second after the barline
    d.run(new ToggleVoiceTieCommand("e6", "b11"));
    expect([note(d.score, "b11a").attrs["accid"], note(d.score, "b11a").attrs["accid.ges"]]).toEqual([undefined, "s"]); // held: no sign, and it still sounds A♯
    d.run(new ToggleVoiceTieCommand("e6", "b11"));
    expect(note(d.score, "b11a").attrs["accid"]).toBe("s"); // a note of its own again: its ♯ is said
    d.undo();
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("the first note deleted: the tie goes with it, and the held note keeps its pitch", () => {
    const d = open(TWO);
    d.run(new ToggleVoiceTieCommand("e6", "b11"));
    d.run(new DeleteToRestsCommand(["e6"]));
    expect(tiesOf(d.score)).toEqual([]);
    expect(note(d.score, "b11a").attrs["accid.ges"] ?? note(d.score, "b11a").attrs["accid"]).toBe("s");
  });
});

describe("ToggleArpegAcrossCommand: one arpeggio through several voices or staves", () => {
  const ARP = doc(`<chord xml:id="uc" dur="2" dots="1"><note xml:id="u1" pname="e" oct="4"/><note xml:id="u2" pname="c" oct="5"/></chord>`, `<chord xml:id="lc" dur="4" dots="1"><note xml:id="l1" pname="c" oct="3"/><note xml:id="l2" pname="g" oct="3"/></chord><note xml:id="ln" pname="e" oct="3" dur="4" dots="1"/>`);
  const arps = (score: CoreScore) => childElements(score.measures[0]!).filter((c) => c.tag === "arpeg").map((c) => `${c.attrs["startid"]} [${c.attrs["plist"]}] staff ${c.attrs["staff"]}`);

  it("two chords that start together, one on each staff: one arpeggio naming both, from the top; the same again takes it away", () => {
    const d = open(ARP);
    const opened = d.snapshot();
    const set = new ToggleArpegAcrossCommand(["lc", "uc"]);
    d.run(set);
    expect([set.made, arps(d.score)]).toEqual(["set", ["#uc [#uc #lc] staff 1 2"]]);
    const after = d.snapshot();
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(after);
    const off = new ToggleArpegAcrossCommand(["uc", "lc"]);
    d.run(off);
    expect([off.made, arps(d.score)]).toEqual(["removed", []]);
  });

  it("refused: notes that do not start together, a rest among them, one event alone", () => {
    const d = open(ARP);
    const opened = d.snapshot();
    expect(() => d.run(new ToggleArpegAcrossCommand(["uc", "ln"]))).toThrow(/start together/);
    expect(() => d.run(new ToggleArpegAcrossCommand(["uc"]))).toThrow(/two or more/);
    expect(d.snapshot()).toBe(opened);
  });

  it("either chord deleted: the arpeggio goes with it — it names every event it runs through", () => {
    const d = open(ARP);
    d.run(new ToggleArpegAcrossCommand(["uc", "lc"]));
    d.run(new DeleteToRestsCommand(["lc"])); // the one named in the list only
    expect(arps(d.score)).toEqual([]);
  });
});

// The second round, 2026-12-02: "a chord with one note on the other staff"
// in nine lessons of Concone and in op. 68 No. 23 (m29, m49, m51). alt+b
// moves a chord whole; this is ONE note of it, from the chord-note box.
describe("ChordNoteStaffCommand: one note of a chord drawn on the other staff of the brace", () => {
  const CHORD = `<chord xml:id="ch" dur="4" dots="1"><note xml:id="lo" pname="b" oct="3" accid="s"/><note xml:id="mid" pname="e" oct="4"/><note xml:id="hi" pname="b" oct="4"/></chord><note xml:id="u2" pname="c" oct="5" dur="4" dots="1"/>`;
  const staves = (score: CoreScore) => findAll(score.measures[0]!, "chord")[0]!.children.filter((c): c is import("../src/index.js").CoreElement => typeof c !== "string").map((n) => n.attrs["staff"]);

  it("the note says where it is drawn and stays in its chord; again brings it back; undo to the byte", () => {
    const d = open(doc(CHORD, LOWER));
    const before = d.snapshot();
    const across = new ChordNoteStaffCommand("ch", "lo");
    d.run(across);
    expect([across.made, across.staffN, staves(d.score)]).toEqual(["across", 2, ["2", undefined, undefined]]);
    expect(buildEventIndex(d.score).byId.get("ch")).toMatchObject({ tag: "chord", staffN: 1, drawnStaffN: 1 }); // the chord is where it was
    expect(chordNotes(d.score, buildEventIndex(d.score), "ch").map((n) => n.staff)).toEqual(["2", undefined, undefined]);
    const home = new ChordNoteStaffCommand("ch", "lo");
    d.run(home);
    expect([home.made, home.staffN, staves(d.score)]).toEqual(["home", 1, [undefined, undefined, undefined]]);
    d.undo();
    d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("from the lower staff it goes up: the other staff is the brace's other one", () => {
    const d = open(doc(UPPER, `<chord xml:id="ch" dur="2" dots="1"><note xml:id="lo" pname="e" oct="3"/><note xml:id="hi" pname="d" oct="4"/></chord>`));
    const cmd = new ChordNoteStaffCommand("ch", "hi");
    d.run(cmd);
    expect([cmd.staffN, staves(d.score)]).toEqual([1, [undefined, "1"]]);
  });

  it("its accidental is read on the staff it is drawn on: the B♯ gone below leaves the upper staff's later B without a ♮ to cancel it", () => {
    // in E major: B♯3 in the chord, then a B3 in the same voice — which needs a natural while the B♯ is on its staff
    const d = open(doc(`<chord xml:id="ch" dur="4" dots="1"><note xml:id="lo" pname="b" oct="3" accid="s"/><note xml:id="hi" pname="b" oct="4"/></chord><note xml:id="after" pname="b" oct="3" dur="4" dots="1"/>`, LOWER));
    d.run(new ToggleFingCommand("ch", "1", false, "above")); // any command: the pass runs
    const sign = () => note(d.score, "after").attrs["accid"] ?? findAll(note(d.score, "after"), "accid")[0]?.attrs["accid"];
    const sounds = () => note(d.score, "after").attrs["accid.ges"] ?? sign();
    const heard = sounds();
    d.run(new ChordNoteStaffCommand("ch", "lo"));
    expect(sounds() ?? "n").toBe(heard ?? "n"); // what is heard does not change — only what has to be written
    d.run(new ChordNoteStaffCommand("ch", "lo"));
    expect(sounds() ?? "n").toBe(heard ?? "n");
  });

  it("refused, and nothing changed: not a chord; a staff outside a brace; the last note of the chord still at home", () => {
    const d = open(doc(CHORD, LOWER));
    d.run(new ChordNoteStaffCommand("ch", "lo"));
    d.run(new ChordNoteStaffCommand("ch", "mid"));
    const before = d.snapshot();
    expect(() => d.run(new ChordNoteStaffCommand("ch", "hi"))).toThrow(/the whole chord on the other staff — alt\+b does that/);
    expect(() => d.run(new ChordNoteStaffCommand("u2", "u2"))).toThrow(/this is not a chord/);
    expect(() => d.run(new ChordNoteStaffCommand("ch", "nope"))).toThrow(/not found/);
    expect(d.snapshot()).toBe(before);
    const alone = open(doc(CHORD, LOWER).replace(' symbol="brace"', ""));
    const was = alone.snapshot();
    expect(() => alone.run(new ChordNoteStaffCommand("ch", "lo"))).toThrow(/not one of a braced pair/);
    expect(alone.snapshot()).toBe(was);
  });

  it("the staff it is drawn on removed: the note comes home with the others", () => {
    const d = open(doc(UPPER, `<chord xml:id="ch" dur="2" dots="1"><note xml:id="lo" pname="e" oct="3"/><note xml:id="hi" pname="d" oct="4"/></chord>`));
    d.run(new ChordNoteStaffCommand("ch", "hi"));
    const before = d.snapshot();
    d.run(new RemoveStaffCommand(1));
    expect(staves(d.score)).toEqual([undefined, undefined]);
    d.undo();
    expect(d.snapshot()).toBe(before);
  });
});
