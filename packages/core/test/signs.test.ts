/**
 * Signs from the Album's "held" list, lifted by the user on 2026-11-27
 * (signs.ts; the delayed turn is the ornament cycle's, entry.ts): each
 * rendered in Verovio before it was written.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, ensureIds, CommandStack, frac,
  OrnamentCycleCommand, OrnamentAccidCycleCommand, BarlineFermataCommand, BracketCycleCommand, InlineBarlineCommand, CycleBarlinesCommand,
  EditorialHairpinCommand, CycleHairpinCommand, ToggleEncloseCommand, resolveContexts, synthesizeTile,
  barlineBefore,
  TupletNumberCommand, FingerRowCommand, ToggleFingCommand, ChangeFingCommand, FlipPlaceCommand, AfterGraceCommand, layerDuration, ChordNoteOctaveCommand, WithGesturalAccidentals,
  ShortMeasureCommand, DeleteToRestsCommand, ReplaceEntryCommand, WithNothingStranded, meterCapacity, validateMeasureDurations,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (upper: string, lower = `<note xml:id="l1" pname="c" oct="3" dur="2"/><note xml:id="l2" pname="g" oct="3" dur="2"/>`, meter = "4"): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="${meter}" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure></section></score></mdiv></body></music></mei>`;
const FOUR = `<note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="c" pname="e" oct="5" dur="4"/><note xml:id="d" pname="f" oct="5" dur="4"/>`;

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
    redo: () => void stack.redo(ctx()),
  };
}
const marks = (score: CoreScore, tag: string) => childElements(score.measures[0]!).filter((c) => c.tag === tag);

describe("the ornament key's cycle ends with a delayed turn", () => {
  it("… turn → delayed turn → none: the same element kind, marked delayed", () => {
    const d = open(doc(FOUR));
    const opened = d.snapshot();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      d.run(new OrnamentCycleCommand("a"));
      const m = childElements(d.score.measures[0]!).filter((c) => c.tag !== "staff").map((c) => `${c.tag}${c.attrs["delayed"] === "true" ? "(delayed)" : ""}`).join("+");
      seen.push(m || (findAll(d.score.measures[0]!, "bTrem").length ? "bTrem" : "none"));
    }
    expect(seen).toEqual(["bTrem", "trill", "mordent", "turn", "turn(delayed)", "none"]);
    expect(d.snapshot()).toBe(opened); // back where it started, to the byte
  });

  it("by name a turn is the plain one, and the same name takes off a delayed one too", () => {
    const d = open(doc(FOUR));
    d.run(new OrnamentCycleCommand("a", "turn"));
    expect(marks(d.score, "turn")[0]!.attrs["delayed"]).toBeUndefined();
  });
});

describe("OrnamentAccidCycleCommand: the accidental of a note's ornament", () => {
  it("a trill has an upper neighbour only: ♯, ♭, ♮ above, then none", () => {
    const d = open(doc(FOUR));
    d.run(new OrnamentCycleCommand("a", "trill"));
    const before = d.snapshot();
    const said = [1, 2, 3, 4].map(() => d.run(new OrnamentAccidCycleCommand("a")).said);
    expect(said).toEqual(["trill ♯ above", "trill ♭ above", "trill ♮ above", "trill: no accidental"]);
    expect(d.snapshot()).toBe(before);
  });

  it("a turn has both: above, then below — one at a time; undone to the byte", () => {
    const d = open(doc(FOUR));
    d.run(new OrnamentCycleCommand("a", "turn"));
    const before = d.snapshot();
    const said = [1, 2, 3, 4, 5].map(() => d.run(new OrnamentAccidCycleCommand("a")).said);
    expect(said).toEqual(["turn ♯ above", "turn ♭ above", "turn ♮ above", "turn ♯ below", "turn ♭ below"]);
    const turn = marks(d.score, "turn")[0]!;
    expect([turn.attrs["accidupper"], turn.attrs["accidlower"]]).toEqual([undefined, "f"]);
    for (let i = 0; i < 5; i++) d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("with no ornament on the note it refuses, and says how to get one", () => {
    const d = open(doc(FOUR));
    expect(() => d.run(new OrnamentAccidCycleCommand("a"))).toThrow(/ornament key writes one first/);
  });

  it("on a tremolo it steps the slashes: two as written, three, one, two — the unit counted from the note's own value; undone to the byte (2026-12-02)", () => {
    const d = open(doc(`<note xml:id="a" pname="c" oct="5" dur="4"/><note xml:id="e" pname="d" oct="5" dur="8"/><note xml:id="f" pname="d" oct="5" dur="8"/><note xml:id="h" pname="e" oct="5" dur="2"/>`));
    const unit = (id: string) => findAll(d.score.measures[0]!, "bTrem").find((t) => findAll(t, "note")[0]!.attrs["xml:id"] === id)!.attrs["unitdur"];
    d.run(new OrnamentCycleCommand("a", "btrem"));
    const before = d.snapshot();
    expect(unit("a")).toBe("16"); // a quarter in sixteenths: two slashes
    const said = [1, 2, 3].map(() => `${d.run(new OrnamentAccidCycleCommand("a")).said} (${unit("a")})`);
    expect(said).toEqual(["tremolo: 3 slashes (32)", "tremolo: 1 slash (8)", "tremolo: 2 slashes (16)"]);
    expect(d.snapshot()).toBe(before);
    d.undo(); d.undo();
    expect(unit("a")).toBe("32");
    // an eighth has a beam of its own: the unit as written draws ONE slash, and one slash more is a unit of 32
    d.run(new OrnamentCycleCommand("e", "btrem"));
    expect(unit("e")).toBe("16");
    expect(`${d.run(new OrnamentAccidCycleCommand("e")).said} (${unit("e")})`).toBe("tremolo: 2 slashes (32)");
    expect(`${d.run(new OrnamentAccidCycleCommand("e")).said} (${unit("e")})`).toBe("tremolo: 3 slashes (64)");
    expect(`${d.run(new OrnamentAccidCycleCommand("e")).said} (${unit("e")})`).toBe("tremolo: 1 slash (16)");
  });
});

describe("BarlineFermataCommand: a fermata over the barline", () => {
  it("on the measure's last note: a fermata on the beat past the last, on no note; again, it goes", () => {
    const d = open(doc(FOUR));
    const opened = d.snapshot();
    const set = d.run(new BarlineFermataCommand("d"));
    const f = marks(d.score, "fermata")[0]!;
    expect([set.made, f.attrs["tstamp"], f.attrs["startid"], f.attrs["staff"], f.attrs["place"]]).toEqual(["set", "5", undefined, "1", "above"]);
    const off = d.run(new BarlineFermataCommand("d"));
    expect([off.made, marks(d.score, "fermata").length]).toEqual(["removed", 0]);
    d.undo();
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("a short measure counts its own beats; a staff of half notes too; a note that is not the last refuses", () => {
    const d = open(doc(`<note xml:id="a" pname="c" oct="5" dur="4"/><rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="2"/>`, `<note xml:id="l1" pname="c" oct="3" dur="4"/><rest xml:id="lr1" dur="4"/><rest xml:id="lr2" dur="2"/>`));
    d.run(new ShortMeasureCommand(0, (staffN) => meterCapacity({ count: "4", unit: "4" }) ?? frac(1, 1))); // a pickup of one quarter
    const last = buildEventIndex(d.score).eventsAt(0, 1, 1).at(-1)!;
    d.run(new BarlineFermataCommand(last));
    expect(marks(d.score, "fermata")[0]!.attrs["tstamp"]).toBe("2"); // one quarter long: the barline is at beat 2
    const e = open(doc(FOUR));
    e.run(new BarlineFermataCommand("l2")); // the lower staff's last half note
    expect([marks(e.score, "fermata")[0]!.attrs["tstamp"], marks(e.score, "fermata")[0]!.attrs["staff"]]).toEqual(["5", "2"]);
    expect(() => e.run(new BarlineFermataCommand("b"))).toThrow(/last note or rest/);
  });

  it("it is on no note: deleting the last note leaves it standing", () => {
    const d = open(doc(FOUR));
    d.run(new BarlineFermataCommand("d"));
    d.run(new DeleteToRestsCommand(["d"]));
    expect(marks(d.score, "fermata").length).toBe(1);
  });
});

describe("BracketCycleCommand: the bracket beside the notes one finger or one hand takes", () => {
  const CHORD = doc(`<chord xml:id="ch" dur="1"><note xml:id="n3" pname="b" oct="4"/><note xml:id="n1" pname="d" oct="4"/><note xml:id="n2" pname="e" oct="4"/></chord>`, `<chord xml:id="two" dur="1"><note xml:id="t1" pname="c" oct="3"/><note xml:id="t2" pname="g" oct="3"/></chord>`);
  const brackets = (score: CoreScore) => marks(score, "arpeg").filter((c) => c.attrs["order"] === "nonarp").map((c) => `${c.attrs["startid"]}${c.attrs["plist"] ? ` [${c.attrs["plist"]}]` : ""} staff ${c.attrs["staff"]}`);

  it("the whole chord, then each pair of neighbours from the bottom — whatever order the notes are written in — then none; one element throughout", () => {
    const d = open(CHORD);
    const opened = d.snapshot();
    const said: string[] = [];
    const seen: string[][] = [];
    for (let i = 0; i < 4; i++) {
      said.push(d.run(new BracketCycleCommand("ch")).said);
      seen.push(brackets(d.score));
    }
    expect(said).toEqual(["bracket beside the whole chord", "bracket joining D4 and E4", "bracket joining E4 and B4", "bracket removed"]);
    expect(seen).toEqual([["#ch staff 1"], ["#n1 [#n1 #n2] staff 1"], ["#n2 [#n2 #n3] staff 1"], []]);
    expect(d.snapshot()).toBe(opened);
  });

  it("a chord of two notes has one bracket; a single note has none; the ornament key does not take a bracket for an arpeggio", () => {
    const d = open(CHORD);
    expect([d.run(new BracketCycleCommand("two")).said, d.run(new BracketCycleCommand("two")).said]).toEqual(["bracket beside the whole chord", "bracket removed"]);
    const e = open(doc(FOUR));
    expect(() => e.run(new BracketCycleCommand("a"))).toThrow(/notes of a chord/);
    d.run(new BracketCycleCommand("ch"));
    d.run(new OrnamentCycleCommand("ch")); // the arpeggio, beside the bracket
    expect(marks(d.score, "arpeg").map((c) => c.attrs["order"] ?? "arpeggio")).toEqual(["nonarp", "arpeggio"]);
  });

  it("the chord typed over: its bracket goes with it — it names the chord's notes", () => {
    const d = open(CHORD);
    d.run(new BracketCycleCommand("ch"));
    d.run(new BracketCycleCommand("ch")); // on D4 and E4
    d.run(new ReplaceEntryCommand("ch", { kind: "note", pname: "c", oct: 5, dur: "1" }, frac(1, 1)));
    expect(brackets(d.score)).toEqual([]);
  });
});

describe("InlineBarlineCommand: a barline inside a measure", () => {
  const shape = (score: CoreScore) => findAll(score.measures[0]!, "layer").map((l) => l.children.map((c) => (typeof c === "string" ? "" : c.tag === "barLine" ? `|${c.attrs["form"]}|` : c.attrs["xml:id"])).join(" "));

  it("before the caret's note, on EVERY staff at that moment: double, then final, then none", () => {
    const d = open(doc(FOUR));
    const opened = d.snapshot();
    const made: (string | null)[] = [];
    const seen: string[][] = [];
    for (let i = 0; i < 3; i++) {
      made.push(d.run(new InlineBarlineCommand("c")).made);
      seen.push(shape(d.score));
    }
    expect(made).toEqual(["dbl", "end", null]);
    expect(seen).toEqual([["a b |dbl| c d", "l1 |dbl| l2"], ["a b |end| c d", "l1 |end| l2"], ["a b c d", "l1 l2"]]);
    expect(d.snapshot()).toBe(opened);
    expect(validateMeasureDurations(d.score.measures[0]!, { count: "4", unit: "4" })).toEqual([]);
  });

  it("refused, changing nothing: at the measure's first note; where another staff is in the middle of a note", () => {
    const d = open(doc(FOUR));
    const opened = d.snapshot();
    expect(() => d.run(new InlineBarlineCommand("a"))).toThrow(/measure's own/);
    expect(() => d.run(new InlineBarlineCommand("b"))).toThrow(/staff 2 has no note or rest starting/); // the lower staff holds a half note there
    expect(d.snapshot()).toBe(opened);
  });

  it("a note is not lengthened over it: refused by name", () => {
    const d = open(doc(FOUR));
    d.run(new InlineBarlineCommand("c"));
    expect(() => d.run(new ReplaceEntryCommand("b", { kind: "note", pname: "d", oct: 5, dur: "2" }, frac(1, 1)))).toThrow(/a barline stands/);
  });
});

// The barline KEY is one cycle through all of them (the user: "cycle between the options"): a caret anywhere in a
// measure reaches the measure's own barline first, as it always did.
describe("CycleBarlinesCommand: the barline key's one cycle", () => {
  const read = (score: CoreScore) => `${score.measures[0]!.attrs["right"] ?? "single"} / ${findAll(score.measures[0]!, "layer")[0]!.children.map((c) => (typeof c === "string" ? "" : c.tag === "barLine" ? `|${c.attrs["form"]}|` : c.attrs["xml:id"])).join(" ")}`;

  it("past the measure's first note: the measure's double, its final, then inside the measure double and final, then none — each one undo step", () => {
    const d = open(doc(FOUR));
    const opened = d.snapshot();
    const seen: string[] = [];
    const states: string[] = [opened];
    for (let i = 0; i < 5; i++) {
      d.run(new CycleBarlinesCommand(0, "c"));
      seen.push(read(d.score));
      states.push(d.snapshot());
    }
    expect(seen).toEqual(["dbl / a b c d", "end / a b c d", "single / a b |dbl| c d", "single / a b |end| c d", "single / a b c d"]);
    expect(d.snapshot()).toBe(opened);
    for (let i = 4; i >= 0; i--) {
      d.undo();
      expect(d.snapshot()).toBe(states[i]);
    }
    d.redo();
    d.redo();
    d.redo();
    expect(d.snapshot()).toBe(states[3]); // the redo writes the same barlines, ids and all
  });

  it("on the measure's first note, or where another staff is in mid-note: the measure's three, as before — and it says why it went no further", () => {
    const d = open(doc(FOUR));
    const first = [1, 2, 3].map(() => (d.run(new CycleBarlinesCommand(0, null)), read(d.score)));
    expect(first).toEqual(["dbl / a b c d", "end / a b c d", "single / a b c d"]);
    const mid = [1, 2].map(() => (d.run(new CycleBarlinesCommand(0, "b")), read(d.score)));
    const last = d.run(new CycleBarlinesCommand(0, "b"));
    expect([...mid, read(d.score), last.made, /staff 2 has no note or rest starting/.test(last.inside ?? "")]).toEqual(["dbl / a b c d", "end / a b c d", "single / a b c d", { where: "measure", form: null }, true]);
  });
});

/**
 * An editorial hairpin (the user, 2026-11-27: "we can use the classical
 * lform=\"dashed\""): the print has it in parentheses, which Verovio does
 * not draw round a hairpin; a dashed hairpin is the other convention for
 * the same thing, and Verovio draws it.
 */
describe("an editorial hairpin is a dashed one", () => {
  const TWO = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="c" pname="e" oct="5" dur="2"/><note xml:id="d" pname="f" oct="5" dur="2"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const hairpin = (score: CoreScore) => marks(score, "hairpin")[0]!;

  it("the hairpin on the two ends becomes dashed, and solid again: one attribute, the file back to the byte", () => {
    const d = open(doc(FOUR));
    d.run(new CycleHairpinCommand("a", "d"));
    const solid = d.snapshot();
    const cmd = d.run(new EditorialHairpinCommand("a", "d"));
    expect(cmd.made).toBe("dashed");
    expect(hairpin(d.score).attrs).toMatchObject({ form: "cres", startid: "#a", endid: "#d", lform: "dashed" });
    const dashed = d.snapshot();
    expect(d.run(new EditorialHairpinCommand("a", "d")).made).toBe("solid");
    expect(d.snapshot()).toBe(solid);
    d.undo();
    expect(d.snapshot()).toBe(dashed);
    d.undo();
    expect(d.snapshot()).toBe(solid);
    d.redo();
    expect(d.snapshot()).toBe(dashed);
  });

  it("the ends in either order name the same hairpin", () => {
    const d = open(doc(FOUR));
    d.run(new CycleHairpinCommand("a", "d"));
    expect(d.run(new EditorialHairpinCommand("d", "a")).made).toBe("dashed");
    expect(hairpin(d.score).attrs["lform"]).toBe("dashed");
  });

  it("with no hairpin on those two ends it refuses, saying what it needs — and changes nothing", () => {
    const d = open(doc(FOUR));
    d.run(new CycleHairpinCommand("a", "d"));
    const before = d.snapshot();
    expect(() => d.run(new EditorialHairpinCommand("a", "c"))).toThrow(/no hairpin from the first of these notes to the last/);
    expect(() => d.run(new EditorialHairpinCommand("a", "a"))).toThrow(/no hairpin/);
    expect(d.snapshot()).toBe(before);
  });

  it("the hairpin key keeps the dash: a dashed crescendo turned into a decrescendo is still the editor's", () => {
    const d = open(doc(FOUR));
    d.run(new CycleHairpinCommand("a", "d"));
    d.run(new EditorialHairpinCommand("a", "d"));
    d.run(new CycleHairpinCommand("a", "d"));
    expect(hairpin(d.score).attrs).toMatchObject({ form: "dim", lform: "dashed" });
    d.run(new CycleHairpinCommand("a", "d")); // …and gone; a new one is solid
    d.run(new CycleHairpinCommand("a", "d"));
    expect(hairpin(d.score).attrs["lform"]).toBeUndefined();
  });

  it("a file's own line form: solid counts as none; any other is taken for the editor's and comes off; undo gives back exactly what the file had", () => {
    for (const [had, made, now] of [["solid", "dashed", "dashed"], ["dotted", "solid", undefined], ["dashed", "solid", undefined]] as const) {
      const d = open(doc(FOUR).replace("</staff></measure>", `</staff><hairpin xml:id="h" staff="1" form="cres" lform="${had}" startid="#a" endid="#d" place="below"/></measure>`));
      const before = d.snapshot();
      expect(d.run(new EditorialHairpinCommand("a", "d")).made, had).toBe(made);
      expect(hairpin(d.score).attrs["lform"], had).toBe(now);
      if (now) expect(Object.keys(hairpin(d.score).attrs), "the attribute stays where the file had it").toEqual(["xml:id", "staff", "form", "lform", "startid", "endid", "place"]);
      d.undo();
      expect(d.snapshot(), had).toBe(before);
    }
  });

  it("a hairpin over a barline: every measure it runs through is redrawn, and the tile that only CONTINUES it draws the continuation dashed", () => {
    const d = open(TWO);
    d.run(new CycleHairpinCommand("a", "d"));
    const second = () => synthesizeTile(d.score, resolveContexts(d.score), 1).xml;
    expect(second()).toMatch(/<hairpin\b/);
    expect(second()).not.toMatch(/lform/);
    const dirty = new EditorialHairpinCommand("a", "d").apply(d.ctx());
    expect(dirty.map((r) => r.measureIndex).sort()).toEqual([0, 1]);
    expect(second()).toMatch(/<hairpin\b[^>]*lform="dashed"/);
  });

  it("the parentheses key's refusal on a note with nothing to enclose says where an editorial hairpin is made", () => {
    const d = open(doc(FOUR));
    expect(() => d.run(new ToggleEncloseCommand("a"))).toThrow(/An editorial hairpin is drawn dashed: select it from its first note to its last/);
  });
});

/** Fingers in a row over one note: "131" over a mordent (the campaign: 12 times, 4 pieces, no way in). */
describe("fingers in a row", () => {
  const fings = (score: CoreScore) => marks(score, "fing").map((f) => `${f.children.join("")}${f.attrs["place"] === "below" ? "↓" : ""}`).join(" ");

  it("1, add 3, the row key, add 1: one fingering that reads 131 — the print's row; the key again makes a stack of three", () => {
    const d = open(doc(FOUR));
    d.run(new ToggleFingCommand("a", "1"));
    d.run(new ToggleFingCommand("a", "3", true));
    const stack = d.snapshot();
    expect(fings(d.score)).toBe("1 3");
    expect(d.run(new FingerRowCommand("a")).made).toBe("row");
    expect(fings(d.score)).toBe("13");
    const row = d.snapshot();
    d.run(new ToggleFingCommand("a", "1", true)); // on a row the add key writes at its end, and may repeat a finger
    expect(fings(d.score)).toBe("131");
    expect(d.run(new FingerRowCommand("a")).made).toBe("stack");
    expect(fings(d.score)).toBe("1 3 1");
    d.undo();
    expect(fings(d.score)).toBe("131");
    d.undo();
    expect(d.snapshot()).toBe(row);
    d.undo();
    expect(d.snapshot()).toBe(stack);
    d.redo(); d.redo();
    expect(fings(d.score)).toBe("131");
  });

  it("the row keeps the first fingering's side and id, and the flip key turns it over", () => {
    const d = open(doc(FOUR));
    d.run(new ToggleFingCommand("a", "2", false, "below"));
    d.run(new ToggleFingCommand("a", "3", true));
    const id = marks(d.score, "fing")[0]!.attrs["xml:id"];
    d.run(new FingerRowCommand("a"));
    expect(fings(d.score)).toBe("23↓");
    expect(marks(d.score, "fing")[0]!.attrs["xml:id"]).toBe(id);
    d.run(new FlipPlaceCommand("a"));
    expect(fings(d.score)).toBe("23");
  });

  it("what the other finger keys do with a row: setting a finger replaces it; a change of finger is refused by what it reads", () => {
    const d = open(doc(FOUR));
    d.run(new ToggleFingCommand("a", "1"));
    d.run(new ToggleFingCommand("a", "3", true));
    d.run(new FingerRowCommand("a"));
    d.run(new ToggleFingCommand("a", "4")); // set: whatever was there goes
    expect(fings(d.score)).toBe("4");
  });

  it("refused where there is nothing to turn: no fingering, one finger, a change of finger — and nothing changes", () => {
    const d = open(doc(FOUR));
    expect(() => d.run(new FingerRowCommand("a"))).toThrow(/no fingering on this note/);
    d.run(new ToggleFingCommand("a", "1"));
    const one = d.snapshot();
    expect(() => d.run(new FingerRowCommand("a"))).toThrow(/one finger is neither a row nor a stack/);
    d.run(new ChangeFingCommand("a", "1", "1-2"));
    d.run(new ToggleFingCommand("a", "3", true));
    expect(() => d.run(new FingerRowCommand("a"))).toThrow(/is a change of finger/);
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(one);
  });
});

/** A small note after a note: the close of a trill (the campaign: six in No. 33, at the end of measures). */
describe("a small note AFTER a note", () => {
  const CLOSE = `<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="s1" pname="c" oct="5" dur="8"/><note xml:id="s2" pname="d" oct="5" dur="8"/>`;
  const layer = (score: CoreScore) => findAll(score.measures[0]!, "layer")[0]!;
  const seen = (score: CoreScore) => childElements(layer(score)).map((n) => `${n.attrs["xml:id"]}:${n.attrs["dur"]}${n.attrs["dots"] ? "." : ""}${n.attrs["grace"] ? (n.attrs["stem.mod"] ? "(small/)" : "(small)") : ""}`).join(" ");
  const total = (score: CoreScore) => { const t = layerDuration(layer(score)).total; return `${t.num}/${t.den}`; };

  it("at a measure's END: the last note becomes a small note after the one before it, which takes its time — the measure is as long as it was", () => {
    const d = open(doc(CLOSE));
    const opened = d.snapshot();
    expect(d.run(new AfterGraceCommand("s1", "s2")).made).toBe("plain");
    expect(seen(d.score)).toBe("a:2 b:4 s1:4 s2:8(small)");
    expect(total(d.score)).toBe("1/1");
    // …and the one before it joins: its time goes to the nearest note that is not small
    expect(d.run(new AfterGraceCommand("b", "s1")).made).toBe("plain");
    expect(seen(d.score)).toBe("a:2 b:2 s1:4(small) s2:8(small)");
    expect(total(d.score)).toBe("1/1");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("the campaign's case: TWO small notes, beamed together, after a note that is outside their beam — the last pair, then the pair before it", () => {
    const d = open(doc(`<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="4"/><beam xml:id="bm"><note xml:id="s1" pname="c" oct="5" dur="8"/><note xml:id="s2" pname="d" oct="5" dur="8"/></beam>`));
    const opened = d.snapshot();
    const flat = () => findAll(layer(d.score), "note").map((n) => `${n.attrs["xml:id"]}:${n.attrs["dur"]}${n.attrs["grace"] ? "(small)" : ""}`).join(" ");
    d.run(new AfterGraceCommand("s1", "s2"));
    expect(d.run(new AfterGraceCommand("b", "s1")).made).toBe("plain"); // b is not in the beam s1 is in
    expect(flat()).toBe("a:2 b:2 s1:4(small) s2:8(small)");
    expect(total(d.score)).toBe("1/1");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("the cycle: plain, slashed, a note again — which takes its time back from the note before", () => {
    const d = open(doc(CLOSE));
    const opened = d.snapshot();
    const made = [1, 2, 3].map(() => d.run(new AfterGraceCommand("s1", "s2")).made);
    expect(made).toEqual(["plain", "slashed", "note"]);
    expect(d.snapshot()).toBe(opened);
    d.undo();
    expect(seen(d.score)).toBe("a:2 b:4 s1:4 s2:8(small/)");
  });

  it("refused when the note before it would not be ONE written value, when the two are not neighbours, and on a rest — nothing changes", () => {
    const d = open(doc(`<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="4" dots="1"/><note xml:id="s" pname="c" oct="5" dur="16"/><rest xml:id="r" dur="16"/>`));
    const before = d.snapshot();
    expect(() => d.run(new AfterGraceCommand("b", "s"))).toThrow(/would not be one written value/);
    expect(() => d.run(new AfterGraceCommand("a", "s"))).toThrow(/follows the note it belongs to directly/);
    expect(() => d.run(new AfterGraceCommand("s", "r"))).toThrow(/are notes or chords/);
    expect(d.snapshot()).toBe(before);
  });

  // Found 2026-12-02 by 3000 runs of the property pool (100 had not met it): the time handed over is the WRITTEN
  // one, and across a tuplet's edge that is not the same time on both sides — the measure came out 49/48 long.
  it("refused across a tuplet's edge, either way — the measure keeps its length; inside one tuplet it is the same key", () => {
    const TRIPLET = `<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="8"/><note xml:id="x" pname="d" oct="5" dur="8"/><tuplet xml:id="t" num="3" numbase="2"><note xml:id="t1" pname="e" oct="5" dur="8"/><note xml:id="t2" pname="f" oct="5" dur="8"/><note xml:id="t3" pname="g" oct="5" dur="8"/></tuplet>`;
    const d = open(doc(TRIPLET));
    const before = d.snapshot();
    expect(() => d.run(new AfterGraceCommand("x", "t1"))).toThrow(/both in one tuplet, or both outside/);
    expect(d.snapshot()).toBe(before);
    expect(total(d.score)).toBe("1/1");
    expect(d.run(new AfterGraceCommand("t1", "t2")).made).toBe("plain");
    expect(total(d.score)).toBe("1/1");
    const e = open(doc(`<tuplet xml:id="t" num="3" numbase="2"><note xml:id="t1" pname="e" oct="5" dur="8"/><note xml:id="t2" pname="f" oct="5" dur="8"/><note xml:id="t3" pname="g" oct="5" dur="8"/></tuplet><note xml:id="y" pname="d" oct="5" dur="8"/><note xml:id="z" pname="d" oct="5" dur="8"/><note xml:id="a" pname="c" oct="5" dur="2"/>`));
    expect(() => e.run(new AfterGraceCommand("t3", "y"))).toThrow(/both in one tuplet, or both outside/);
    expect(total(e.score)).toBe("1/1");
  });
});

/** One note of a chord by an octave (the campaign's bug 7, its last part). */
describe("one note of a chord by an octave", () => {
  const CHORD = `<note xml:id="lead" pname="f" oct="5" dur="2" accid="s"/><chord xml:id="ch" dur="2"><note xml:id="x" pname="c" oct="4"/><note xml:id="y" pname="e" oct="4"/><note xml:id="z" pname="f" oct="4"/></chord>`;
  const octs = (score: CoreScore) => findAll(score.measures[0]!, "chord")[0]!.children.filter((c): c is import("../src/index.js").CoreElement => typeof c !== "string").map((n) => `${n.attrs["pname"]}${n.attrs["oct"]}${n.attrs["accid"] ?? ""}${findAll(n, "accid").map((a) => a.attrs["accid"] ?? "").join("")}`).join(" ");

  it("that note moves, the others stay; undo and redo to the byte", () => {
    const d = open(doc(CHORD));
    const opened = d.snapshot();
    d.run(new ChordNoteOctaveCommand("ch", "y", 1));
    expect(octs(d.score)).toBe("c4 e5 f4");
    d.run(new ChordNoteOctaveCommand("ch", "x", -1));
    expect(octs(d.score)).toBe("c3 e5 f4");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(octs(d.score)).toBe("c4 e5 f4");
  });

  it("the note keeps its sound: an F moved up into the octave where an F♯ stands earlier in the measure gets its ♮ written", () => {
    const d = open(doc(CHORD));
    const stack = new CommandStack();
    stack.execute(d.ctx(), new WithGesturalAccidentals(new WithNothingStranded(new ChordNoteOctaveCommand("ch", "z", 1))));
    expect(octs(d.score)).toBe("c4 e4 f5n");
  });

  it("refused where the chord has that note already, on what is not a chord, and out of range — nothing changes", () => {
    const d = open(doc(`<chord xml:id="ch" dur="2"><note xml:id="x" pname="c" oct="4"/><note xml:id="y" pname="c" oct="5"/></chord><note xml:id="n" pname="d" oct="5" dur="2"/>`));
    const before = d.snapshot();
    expect(() => d.run(new ChordNoteOctaveCommand("ch", "x", 1))).toThrow(/the chord already has C5/);
    expect(() => d.run(new ChordNoteOctaveCommand("n", "n", 1))).toThrow(/this is not a chord/);
    expect(() => d.run(new ChordNoteOctaveCommand("ch", "nope", 1))).toThrow(/was not found/);
    expect(d.snapshot()).toBe(before);
  });
});

/**
 * A barline never goes inside a beam or a tuplet (2026-12-02; the second
 * transcription round, Concone's Leçon 49 m43: a double barline before a
 * tuplet was saved inside it, and Verovio ignores one there).
 */
describe("a barline inside a measure stands in front of a beam or a tuplet, never in it", () => {
  const upperLayer = (score: CoreScore) => findAll(score.measures[0]!, "layer")[0]!;
  const shape = (score: CoreScore): string => {
    const walk = (el: import("../src/index.js").CoreElement): string =>
      childElements(el).map((c) => (c.tag === "beam" || c.tag === "tuplet" ? `${c.tag}(${walk(c)})` : c.tag === "barLine" ? `|${c.attrs["form"]}|` : c.attrs["xml:id"])).join(" ");
    return walk(upperLayer(score));
  };
  const TUPLET = `<note xml:id="a" pname="c" oct="5" dur="2"/><tuplet xml:id="t" num="3" numbase="2"><note xml:id="b" pname="d" oct="5" dur="4"/><note xml:id="c" pname="e" oct="5" dur="4"/><note xml:id="d" pname="f" oct="5" dur="4"/></tuplet>`;
  const BEAMED = `<note xml:id="a" pname="c" oct="5" dur="2"/><beam xml:id="bm"><note xml:id="b" pname="d" oct="5" dur="8"/><note xml:id="c" pname="e" oct="5" dur="8"/><note xml:id="d" pname="f" oct="5" dur="8"/><note xml:id="e" pname="g" oct="5" dur="8"/></beam>`;

  it("before a tuplet's first note it is written in front of the tuplet; the key cycles that one — no second barline, and the file back to the byte", () => {
    const d = open(doc(TUPLET));
    const opened = d.snapshot();
    expect(d.run(new InlineBarlineCommand("b")).made).toBe("dbl");
    expect(shape(d.score)).toBe("a |dbl| tuplet(b c d)");
    expect(d.run(new InlineBarlineCommand("b")).made).toBe("end");
    expect(shape(d.score)).toBe("a |end| tuplet(b c d)");
    expect(d.run(new InlineBarlineCommand("b")).made).toBeNull();
    expect(d.snapshot()).toBe(opened);
    d.undo();
    expect(shape(d.score)).toBe("a |end| tuplet(b c d)");
  });

  it("the barline key's one cycle finds it there too: measure's double, final, then inside — double, final, none", () => {
    const d = open(doc(TUPLET));
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      const cmd = d.run(new CycleBarlinesCommand(0, "b"));
      seen.push(`${cmd.made.where}:${cmd.made.form}`);
    }
    expect(seen).toEqual(["measure:dbl", "measure:end", "inside:dbl", "inside:end", "inside:null"]);
    expect(findAll(d.score.measures[0]!, "barLine")).toHaveLength(0);
  });

  it("a file where an older battuta left it INSIDE the tuplet: the key finds that barline, and takes it out in front", () => {
    const d = open(doc(TUPLET.replace(`<tuplet xml:id="t" num="3" numbase="2">`, `<tuplet xml:id="t" num="3" numbase="2"><barLine xml:id="old" form="dbl"/>`), `<note xml:id="l1" pname="c" oct="3" dur="2"/><barLine form="dbl"/><note xml:id="l2" pname="g" oct="3" dur="2"/>`));
    const before = d.snapshot();
    expect(barlineBefore(d.score.measures[0]!, "b")?.attrs["xml:id"]).toBe("old");
    expect(d.run(new InlineBarlineCommand("b")).made).toBe("end");
    expect(shape(d.score)).toBe("a |end| tuplet(b c d)");
    d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("in the middle of a beam the beam is cut there; a half left with one note is no beam", () => {
    const EIGHTHS = `<note xml:id="l1" pname="c" oct="3" dur="2"/><note xml:id="l2" pname="g" oct="3" dur="8"/><note xml:id="l3" pname="g" oct="3" dur="8"/><note xml:id="l4" pname="g" oct="3" dur="8"/><note xml:id="l5" pname="g" oct="3" dur="8"/>`;
    const d = open(doc(BEAMED, EIGHTHS));
    const opened = d.snapshot();
    d.run(new InlineBarlineCommand("d"));
    expect(shape(d.score)).toBe("a beam(b c) |dbl| beam(d e)");
    d.undo();
    expect(d.snapshot()).toBe(opened);
    // before the beam's first note: in front of it, the beam whole
    const first = open(doc(BEAMED, EIGHTHS));
    first.run(new InlineBarlineCommand("b"));
    expect(shape(first.score)).toBe("a |dbl| beam(b c d e)");
    // after ONE note of the beam: that note is left bare — on the lower staff too, whose eighths are beamed here
    const low = open(doc(BEAMED, EIGHTHS.replace(`<note xml:id="l2"`, `<beam><note xml:id="l2"`) + "</beam>"));
    low.run(new InlineBarlineCommand("c"));
    expect(shape(low.score)).toBe("a b |dbl| beam(c d e)");
    const lower = findAll(low.score.measures[0]!, "layer")[1]!;
    expect(childElements(lower).map((c) => c.tag)).toEqual(["note", "note", "barLine", "beam"]);
  });

  it("refused in the middle of a tuplet — on any staff — and nothing changes", () => {
    const LOW = `<note xml:id="l1" pname="c" oct="3" dur="2"/><tuplet num="3" numbase="2"><note xml:id="l2" pname="g" oct="3" dur="4"/><note xml:id="l3" pname="g" oct="3" dur="4"/><note xml:id="l4" pname="g" oct="3" dur="4"/></tuplet>`;
    const d = open(doc(TUPLET, LOW));
    const before = d.snapshot();
    expect(() => d.run(new InlineBarlineCommand("c"))).toThrow(/a barline cannot stand inside a tuplet/);
    expect(d.snapshot()).toBe(before);
    // the upper staff could take it (plain quarters), the lower one is in the middle of its tuplet there
    const two = open(doc(`<note xml:id="a" pname="c" oct="5" dur="2"/><tuplet num="3" numbase="2"><note xml:id="b" pname="d" oct="5" dur="8"/><note xml:id="c" pname="e" oct="5" dur="8"/><note xml:id="d" pname="f" oct="5" dur="8"/></tuplet><note xml:id="e" pname="g" oct="5" dur="4"/>`, `<note xml:id="l1" pname="c" oct="3" dur="2"/><tuplet num="6" numbase="4">${[2, 3, 4, 5, 6, 7].map((i) => `<note xml:id="l${i}" pname="g" oct="3" dur="8"/>`).join("")}</tuplet>`));
    const twoBefore = two.snapshot();
    expect(() => two.run(new InlineBarlineCommand("e"))).toThrow(/a barline cannot stand inside a tuplet/);
    expect(two.snapshot()).toBe(twoBefore);
  });
});

describe("TupletNumberCommand: a tuplet's number hidden, from any note of it (the second round, 2026-12-02)", () => {
  const TRIPLETS = `<tuplet xml:id="t1" num="3" numbase="2"><note xml:id="a" pname="c" oct="5" dur="8"/><note xml:id="b" pname="d" oct="5" dur="8"/><note xml:id="c" pname="e" oct="5" dur="8"/></tuplet><tuplet xml:id="t2" num="3" numbase="2"><note xml:id="d" pname="f" oct="5" dur="8"/><rest xml:id="r" dur="8"/><note xml:id="e" pname="g" oct="5" dur="8"/></tuplet><note xml:id="q" pname="c" oct="5" dur="2"/>`;
  const tuplet = (score: CoreScore, id: string) => findAll(score.measures[0]!, "tuplet").find((t) => t.attrs["xml:id"] === id)!;

  it("hidden: the number and its bracket; the same again shows both; undo to the byte", () => {
    const d = open(doc(TRIPLETS));
    const opened = d.snapshot();
    const cmd = d.run(new TupletNumberCommand(["b"]));
    expect([cmd.made, cmd.count]).toEqual(["hidden", 1]);
    expect([tuplet(d.score, "t1").attrs["num.visible"], tuplet(d.score, "t1").attrs["bracket.visible"]]).toEqual(["false", "false"]);
    expect(tuplet(d.score, "t2").attrs["num.visible"]).toBeUndefined();
    const hidden = d.snapshot();
    expect(d.run(new TupletNumberCommand(["a"])).made).toBe("shown");
    expect(d.snapshot()).toBe(opened);
    d.undo();
    expect(d.snapshot()).toBe(hidden);
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(hidden);
  });

  it("several notes are one toggle: every tuplet among them is hidden while any shows its number", () => {
    const d = open(doc(TRIPLETS));
    d.run(new TupletNumberCommand(["a"]));
    const cmd = d.run(new TupletNumberCommand(["a", "b", "d", "e", "q"])); // t1 is hidden already, t2 is not; q stands in none
    expect([cmd.made, cmd.count]).toEqual(["hidden", 1]);
    expect(findAll(d.score.measures[0]!, "tuplet").map((t) => t.attrs["num.visible"])).toEqual(["false", "false"]);
    expect(d.run(new TupletNumberCommand(["c", "d"])).count).toBe(2); // all hidden: both shown
    expect(findAll(d.score.measures[0]!, "tuplet").map((t) => t.attrs["num.visible"])).toEqual([undefined, undefined]);
  });

  it("refused, and nothing changed: a note that stands in no tuplet", () => {
    const d = open(doc(TRIPLETS));
    const opened = d.snapshot();
    expect(() => d.run(new TupletNumberCommand(["q"]))).toThrow(/nothing here to hide: a rest, or a note of a tuplet/);
    expect(d.snapshot()).toBe(opened);
  });

  it("what a tile is given carries it: Verovio draws no number and no bracket", () => {
    const d = open(doc(TRIPLETS));
    d.run(new TupletNumberCommand(["a"]));
    const tile = synthesizeTile(d.score, resolveContexts(d.score), 0);
    expect(tile.xml).toMatch(/<tuplet\b[^>]*xml:id="t1"[^>]*num\.visible="false"[^>]*bracket\.visible="false"/);
  });
});

describe("a hairpin across voices or staves (refused until 2026-12-02: \"endpoints must share a staff and layer\")", () => {
  const VOICES = `<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer><layer n="2"><note xml:id="v1" pname="e" oct="4" dur="4"/><note xml:id="v2" pname="f" oct="4" dur="4"/><note xml:id="v3" pname="g" oct="4" dur="2"/>`;
  const hairpins = (score: CoreScore) => marks(score, "hairpin").map((h) => `${h.attrs["form"]} ${h.attrs["startid"]}→${h.attrs["endid"]} staff ${h.attrs["staff"]}`);

  it("two voices of one staff: from the one that sounds first to the other, whichever was picked first", () => {
    for (const [x, y] of [["a", "v3"], ["v3", "a"]] as const) {
      const d = open(doc(VOICES));
      const opened = d.snapshot();
      d.run(new CycleHairpinCommand(x, y));
      expect(hairpins(d.score)).toEqual(["cres #a→#v3 staff 1"]);
      d.run(new CycleHairpinCommand(x, y));
      expect(hairpins(d.score)).toEqual(["dim #a→#v3 staff 1"]);
      d.run(new CycleHairpinCommand(y, x));
      expect(hairpins(d.score)).toEqual([]);
      expect(d.snapshot()).toBe(opened);
    }
  });

  it("two staves: it is the staff's of the note that sounds first — and a later note of the upper staff is still the END", () => {
    const d = open(doc(VOICES));
    d.run(new CycleHairpinCommand("b", "l1")); // l1 starts the measure on staff 2; b is the upper staff's second half
    expect(hairpins(d.score)).toEqual(["cres #l1→#b staff 2"]);
    d.undo();
    d.run(new CycleHairpinCommand("v2", "l2"));
    expect(hairpins(d.score)).toEqual(["cres #v2→#l2 staff 1"]);
  });

  it("refused, and nothing changed: two events that start together", () => {
    const d = open(doc(VOICES));
    const opened = d.snapshot();
    expect(() => d.run(new CycleHairpinCommand("a", "v1"))).toThrow(/start at the same moment/);
    expect(() => d.run(new CycleHairpinCommand("b", "l2"))).toThrow(/start at the same moment/);
    expect(d.snapshot()).toBe(opened);
  });

  it("the tile holds it whole: both ends are in the measure it draws", () => {
    const d = open(doc(VOICES));
    d.run(new CycleHairpinCommand("v2", "l2"));
    expect(synthesizeTile(d.score, resolveContexts(d.score), 0).xml).toMatch(/<hairpin\b[^>]*startid="#v2"[^>]*endid="#l2"/);
  });
});
