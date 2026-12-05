/**
 * Which side of the staff a mark takes (phase 14, slice 7; the Album
 * campaign, 2026-11-26: every one of its 43 pieces prints the left hand's
 * and the lower voice's fingerings BELOW the staff, and battuta wrote every
 * fingering above), and breath marks. PLANNING.md has the design.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, findAll, childElements, fingSide, AddChordNoteCommand, ToggleAccidentalCommand, ToggleFingCommand, ToggleMarkCommand, ToggleDynamCommand, SetDynamCommand, SetWordsCommand, ToggleEncloseCommand, FlipPlaceCommand, BreathCycleCommand, type CommandContext } from "../src/index.js";
import { flippableAt, CycleHairpinCommand, ToggleSlurCommand, ToggleTieCommand, ChainTieCommand, ToggleArticCommand, notationFacts, WithGesturalAccidentals, WithNothingStranded, resolveContexts, syncGesturalAccidentals, type CoreElement } from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });
// helpers.mei() braces two staves: a piano
const PIANO = `<measure n="1" xml:id="m1">
  <staff n="1"><layer n="1"><note xml:id="rh" pname="e" oct="5" dur="1"/></layer><layer n="2"><note xml:id="rh2" pname="c" oct="5" dur="1"/></layer></staff>
  <staff n="2"><layer n="1"><note xml:id="lh" pname="c" oct="3" dur="1"/></layer></staff>
</measure>`;
const controls = (score: ReturnType<typeof scoreFrom>["score"], tag: string) => childElements(score.measures[0]!).filter((c) => c.tag === tag);

describe("where a new fingering goes", () => {
  it("above for the right hand's first voice; below for its lower voice and for the left hand", () => {
    const { score } = scoreFrom(mei(PIANO));
    const index = buildEventIndex(score);
    expect([fingSide(score, index, "rh"), fingSide(score, index, "rh2"), fingSide(score, index, "lh")]).toEqual(["above", "below", "below"]);
  });

  it("a single staff has no left hand: above — its second voice, below", () => {
    const { score } = scoreFrom(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score><scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef><section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="1"/></layer><layer n="2"><note xml:id="b" pname="c" oct="5" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`);
    const index = buildEventIndex(score);
    expect([fingSide(score, index, "a"), fingSide(score, index, "b")]).toEqual(["above", "below"]);
  });

  it("the command writes the side it is given, and a finger added to a stack takes the stack's side", () => {
    const { score } = scoreFrom(mei(PIANO));
    new ToggleFingCommand("lh", "5", false, "below").apply(ctxFor(score));
    new ToggleFingCommand("lh", "3", true, "above").apply(ctxFor(score)); // asked above: the note's fingers are below
    expect(controls(score, "fing").map((f) => `${f.children.join("")}:${f.attrs["place"]}`)).toEqual(["5:below", "3:below"]);
    new ToggleFingCommand("rh", "1", false).apply(ctxFor(score)); // no side given: above, as it always was
    expect(controls(score, "fing").at(-1)!.attrs["place"]).toBe("above");
  });
});

describe("FlipPlaceCommand: the marks of a note that take a side change sides", () => {
  it("its fingerings, all together — and back; each flip reverts to the byte", () => {
    const { score } = scoreFrom(mei(PIANO));
    new ToggleFingCommand("rh", "1", false).apply(ctxFor(score));
    new ToggleFingCommand("rh", "3", true).apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    const flip = new FlipPlaceCommand("rh");
    flip.apply(ctxFor(score));
    expect([flip.said, controls(score, "fing").map((f) => f.attrs["place"])]).toEqual(["fingering below", ["below", "below"]]);
    flip.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    flip.apply(ctxFor(score));
    new FlipPlaceCommand("rh").apply(ctxFor(score));
    expect(controls(score, "fing").map((f) => f.attrs["place"])).toEqual(["above", "above"]);
  });

  it("with no fingering, its fermata: below it is drawn inverted, and above again it is as it was", () => {
    const { score } = scoreFrom(mei(PIANO));
    new ToggleMarkCommand("lh", "fermata").apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    new FlipPlaceCommand("lh").apply(ctxFor(score));
    expect([controls(score, "fermata")[0]!.attrs["place"], controls(score, "fermata")[0]!.attrs["form"]]).toEqual(["below", "inv"]);
    new FlipPlaceCommand("lh").apply(ctxFor(score));
    expect([controls(score, "fermata")[0]!.attrs["place"], controls(score, "fermata")[0]!.attrs["form"]]).toEqual(["above", undefined]);
    expect(before).not.toMatch(/place=/); // (it had no side written: above is the default)
  });

  it("with neither, the dynamic that starts on it; and it refuses a note with nothing that takes a side", () => {
    const { score } = scoreFrom(mei(PIANO));
    new ToggleDynamCommand("rh", "p").apply(ctxFor(score));
    new FlipPlaceCommand("rh").apply(ctxFor(score));
    expect(controls(score, "dynam")[0]!.attrs["place"]).toBe("above");
    const before = serialize(score.scoreEl);
    expect(() => new FlipPlaceCommand("lh").apply(ctxFor(score))).toThrow(/side/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("FlipPlaceCommand: one finger of a stack by itself (2026-12-02: a stack split above and below the note)", () => {
  const stacked = () => {
    const { score } = scoreFrom(mei(PIANO));
    new ToggleFingCommand("rh", "1", false).apply(ctxFor(score));
    new ToggleFingCommand("rh", "3", true).apply(ctxFor(score));
    new ToggleFingCommand("rh", "5", true).apply(ctxFor(score));
    return score;
  };
  const places = (score: ReturnType<typeof scoreFrom>["score"]) => controls(score, "fing").map((f) => `${f.children.join("")}:${f.attrs["place"]}`).join(" ");
  const cells = (score: ReturnType<typeof scoreFrom>["score"]) => flippableAt(score, buildEventIndex(score), "rh").filter((f) => f.kind === "fingering").map((f) => `${f.label}${f.part === undefined ? "" : `#${f.part}`}:${f.side}`);

  it("the grid lists the stack whole first, then each finger; a note with one finger has the one cell it always had", () => {
    const score = stacked();
    expect(cells(score)).toEqual(["fingering 1 3 5:above", "finger 1#0:above", "finger 3#1:above", "finger 5#2:above"]);
    const { score: single } = scoreFrom(mei(PIANO));
    new ToggleFingCommand("rh", "2", false).apply(ctxFor(single));
    expect(flippableAt(single, buildEventIndex(single), "rh").filter((f) => f.kind === "fingering").map((f) => [f.label, f.part])).toEqual([["fingering 2", undefined]]);
  });

  it("one finger goes below and the others stay; undone to the byte; the stack whole puts them together again", () => {
    const score = stacked();
    const before = serialize(score.scoreEl);
    const one = new FlipPlaceCommand("rh", "fingering", [], 0);
    one.apply(ctxFor(score));
    expect([one.said, places(score)]).toEqual(["finger 1 below", "1:below 3:above 5:above"]);
    expect(cells(score)).toEqual(["fingering 1 3 5:below", "finger 1#0:below", "finger 3#1:above", "finger 5#2:above"]);
    one.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    one.apply(ctxFor(score));
    // a finger added to a split stack takes the side of the stack's first, and moves nothing else
    new ToggleFingCommand("rh", "4", true).apply(ctxFor(score));
    expect(places(score)).toBe("1:below 3:above 5:above 4:below");
    // the stack whole: to the side its first finger is not on — all of them
    const whole = new FlipPlaceCommand("rh", "fingering");
    whole.apply(ctxFor(score));
    expect([whole.said, places(score)]).toEqual(["fingering above", "1:above 3:above 5:above 4:above"]);
  });

  it("refused, and nothing changed: a finger the stack does not have", () => {
    const score = stacked();
    const before = serialize(score.scoreEl);
    expect(() => new FlipPlaceCommand("rh", "fingering", [], 7).apply(ctxFor(score))).toThrow(/no such finger/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("BreathCycleCommand: none → breath → caesura → none, after the note", () => {
  it("cycles, each step reverting to the byte, and ends where it began", () => {
    const { score } = scoreFrom(mei(PIANO));
    const original = serialize(score.scoreEl);
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const before = serialize(score.scoreEl);
      const cmd = new BreathCycleCommand("rh");
      cmd.apply(ctxFor(score));
      seen.push([...controls(score, "breath").map(() => "breath"), ...controls(score, "caesura").map(() => "caesura")].join("+") || "none");
      cmd.revert(ctxFor(score));
      expect(serialize(score.scoreEl)).toBe(before);
      cmd.apply(ctxFor(score));
    }
    expect(seen).toEqual(["breath", "caesura", "none"]);
    expect(serialize(score.scoreEl)).toBe(original);
    expect(findAll(score.scoreEl, "breath")).toHaveLength(0);
  });

  it("the mark is the note's: anchored at it, on its staff; a rest is refused", () => {
    const { score } = scoreFrom(mei(PIANO.replace('<note xml:id="lh" pname="c" oct="3" dur="1"/>', '<rest xml:id="lh" dur="1"/>')));
    new BreathCycleCommand("rh2").apply(ctxFor(score));
    expect([controls(score, "breath")[0]!.attrs["startid"], controls(score, "breath")[0]!.attrs["staff"]]).toEqual(["#rh2", "1"]);
    expect(() => new BreathCycleCommand("lh").apply(ctxFor(score))).toThrow(/note/);
  });
});

// The Held list, lifted 2026-11-27; the gesture approved the same day. Verovio draws parentheses around an
// accidental and a dynamic (rendered); around a hairpin or a fingering it draws nothing, so none is written.
describe("ToggleEncloseCommand: editorial parentheses", () => {
  const SHARP = PIANO.replace(`<note xml:id="rh" pname="e" oct="5" dur="1"/>`, `<note xml:id="rh" pname="f" oct="5" dur="1" accid="s"/>`);
  const noteOf = (score: ReturnType<typeof scoreFrom>["score"], id: string) => findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === id)!;

  it("a written accidental: it moves into an <accid> element that takes the parentheses; again, they come off; reverted to the byte", () => {
    const { score } = scoreFrom(mei(SHARP));
    const before = serialize(score.scoreEl);
    const on = new ToggleEncloseCommand("rh");
    on.apply(ctxFor(score));
    const accid = childElements(noteOf(score, "rh")).find((c) => c.tag === "accid")!;
    expect([on.said, accid.attrs["accid"], accid.attrs["enclose"], noteOf(score, "rh").attrs["accid"]]).toEqual(["accidental in parentheses", "s", "paren", undefined]);
    const off = new ToggleEncloseCommand("rh");
    off.apply(ctxFor(score));
    expect([off.said, accid.attrs["enclose"]]).toEqual(["accidental out of parentheses", undefined]);
    off.revert(ctxFor(score));
    on.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("on a note that was made a chord's first: the chord's undo gives the note back as it was — no <accid> left in it (found by the property pool, 2026-12-02)", () => {
    // the chord's first note is a copy of the note that shares its children; the parentheses wrote their <accid> INTO
    // that list, and took it out of the copy's alone — so the note the chord's undo put back had it still
    const { score } = scoreFrom(mei(SHARP));
    const before = serialize(score.scoreEl);
    const chord = new AddChordNoteCommand("rh", "a", 5);
    chord.apply(ctxFor(score));
    const made = serialize(score.scoreEl);
    const chordId = buildEventIndex(score).eventsAt(0, 1, 1)[0]!;
    const on = new ToggleEncloseCommand(chordId);
    on.apply(ctxFor(score));
    expect(childElements(noteOf(score, "rh")).map((c) => `${c.tag} ${c.attrs["enclose"]}`)).toEqual(["accid paren"]);
    on.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(made);
    chord.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    // …and once more through a redo of both
    chord.apply(ctxFor(score));
    on.apply(ctxFor(score));
    on.revert(ctxFor(score));
    chord.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the accidental taken off: its parentheses go with it — none is left round nothing, where no key could reach it", () => {
    const { score } = scoreFrom(mei(SHARP));
    const before = serialize(score.scoreEl);
    const paren = new ToggleEncloseCommand("rh");
    paren.apply(ctxFor(score));
    const off = new ToggleAccidentalCommand(["rh"], "s"); // the same accidental again takes it off
    off.apply(ctxFor(score));
    const accid = childElements(noteOf(score, "rh")).find((c) => c.tag === "accid");
    expect([accid?.attrs["accid"], accid?.attrs["enclose"]]).toEqual([undefined, undefined]);
    off.revert(ctxFor(score));
    expect(childElements(noteOf(score, "rh")).find((c) => c.tag === "accid")!.attrs["enclose"]).toBe("paren");
    paren.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("with no accidental, the dynamic; with neither — a fingering alone, a hairpin — it refuses", () => {
    const { score } = scoreFrom(mei(PIANO));
    new SetDynamCommand("rh", "f").apply(ctxFor(score));
    const on = new ToggleEncloseCommand("rh");
    on.apply(ctxFor(score));
    expect([on.said, controls(score, "dynam")[0]!.attrs["enclose"]]).toEqual(["dynamic in parentheses", "paren"]);
    new ToggleFingCommand("lh", "5", false, "below").apply(ctxFor(score));
    const before = serialize(score.scoreEl);
    expect(() => new ToggleEncloseCommand("lh").apply(ctxFor(score))).toThrow(/nothing here takes parentheses/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("a breath mark that stands on a rest", () => {
  // It is of the moment: the note it followed deleted, it stays, on the rest (stranded.ts). Its key
  // writes none on a rest, and has to be able to take that one off.
  const WITH = PIANO.replace(`<note xml:id="lh" pname="c" oct="3" dur="1"/>`, `<rest xml:id="lh" dur="1"/>`).replace("</measure>", `<breath xml:id="br" staff="2" startid="#lh"/></measure>`);

  it("the key on that rest takes it off — and, with none there, still refuses to write one", () => {
    const { score } = scoreFrom(mei(WITH));
    const before = serialize(score.scoreEl);
    const off = new BreathCycleCommand("lh");
    off.apply(ctxFor(score));
    expect([off.made, controls(score, "breath").length, controls(score, "caesura").length]).toEqual([null, 0, 0]);
    off.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    off.apply(ctxFor(score));
    expect(() => new BreathCycleCommand("lh").apply(ctxFor(score))).toThrow(/follows a note/);
  });
});

describe("FlipPlaceCommand: words take a side too (the words lanes)", () => {
  it("a direction goes above and back; with a dynamic on the note the dynamic flips first; a tempo word flips when it is all the note has", () => {
    const { score } = scoreFrom(mei(PIANO));
    new SetWordsCommand("rh", "dolce", "direction").apply(ctxFor(score));
    new SetWordsCommand("lh", "Lento", "tempo").apply(ctxFor(score));
    const side = (tag: string) => controls(score, tag).map((c) => c.attrs["place"]);
    const flip = new FlipPlaceCommand("rh");
    flip.apply(ctxFor(score));
    expect([flip.said, side("dir")]).toEqual(["direction above", ["above"]]);
    flip.revert(ctxFor(score));
    expect(side("dir")).toEqual(["below"]);
    const tempo = new FlipPlaceCommand("lh");
    tempo.apply(ctxFor(score));
    expect([tempo.said, side("tempo")]).toEqual(["tempo word below", ["below"]]);
    new SetDynamCommand("rh", "p").apply(ctxFor(score));
    const first = new FlipPlaceCommand("rh");
    first.apply(ctxFor(score));
    expect([first.said, side("dir")]).toEqual(["dynamic above", ["below"]]);
  });
});

// The dynamics grid's write (the user, 2026-11-27: alt+p opens a grid; the
// Album campaign: 127 dynamics in 31 pieces — fp, pp, ff, sfp — no key wrote).
describe("SetDynamCommand: a note's one dynamic, by name", () => {
  const dynams = (score: ReturnType<typeof scoreFrom>["score"]) => controls(score, "dynam").map((d) => `${d.children.join("")}@${d.attrs["startid"]}${d.attrs["place"] ? `:${d.attrs["place"]}` : ""}`);

  it("with none it is written; another name changes the one it has, under the same id and on the same side; the same name takes it off", () => {
    const { score } = scoreFrom(mei(PIANO));
    const before = serialize(score.scoreEl);
    const set = new SetDynamCommand("rh", "fp");
    set.apply(ctxFor(score));
    expect([set.made, dynams(score)]).toEqual(["set", ["fp@#rh"]]);
    new FlipPlaceCommand("rh").apply(ctxFor(score)); // above: the side has to survive the change
    const id = controls(score, "dynam")[0]!.attrs["xml:id"];
    const change = new SetDynamCommand("rh", "pp");
    change.apply(ctxFor(score));
    expect([change.made, dynams(score), controls(score, "dynam")[0]!.attrs["xml:id"]]).toEqual(["changed", ["pp@#rh:above"], id]);
    change.revert(ctxFor(score));
    expect(dynams(score)).toEqual(["fp@#rh:above"]);
    change.apply(ctxFor(score));
    const off = new SetDynamCommand("rh", "pp");
    off.apply(ctxFor(score));
    expect([off.made, dynams(score)]).toEqual(["removed", []]);
    off.revert(ctxFor(score));
    expect(dynams(score)).toEqual(["pp@#rh:above"]);
    off.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("each note its own: another note's dynamic is not touched — and a rest takes one too", () => {
    const { score } = scoreFrom(mei(PIANO.replace(`<note xml:id="lh" pname="c" oct="3" dur="1"/>`, `<rest xml:id="lh" dur="1"/>`)));
    new SetDynamCommand("rh", "ff").apply(ctxFor(score));
    new SetDynamCommand("lh", "sfp").apply(ctxFor(score));
    new SetDynamCommand("rh", "f").apply(ctxFor(score));
    expect(dynams(score)).toEqual(["f@#rh", "sfp@#lh"]);
  });

  it("the cycle key goes on from what the grid wrote where it knows the name, and clears it where it does not", () => {
    const { score } = scoreFrom(mei(PIANO));
    new SetDynamCommand("rh", "mp").apply(ctxFor(score));
    new ToggleDynamCommand("lh", "p").apply(ctxFor(score));
    expect(dynams(score)).toEqual(["mp@#rh", "p@#lh"]);
  });
});

/**
 * Which mark turns (2026-12-02; the second transcription round: `k`
 * always turned a note's fingering first, so 142 dynamics, hairpins and
 * words of op. 68 could not be put above a fingered note — and Concone's
 * slurs, stems and tuplet numbers, 321 marks, could not be turned at all).
 * The user: "we can add a grid if they are multiple marks".
 */
describe("FlipPlaceCommand turns the mark it is told to — and a slur, a tuplet's number, a stem", () => {
  const ONE = `<measure n="1" xml:id="m1">
  <staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="4"/><note xml:id="b" pname="f" oct="5" dur="4"/><tuplet xml:id="tu" num="3" numbase="2"><note xml:id="t1" pname="g" oct="5" dur="8"/><note xml:id="t2" pname="g" oct="5" dur="8"/><note xml:id="t3" pname="g" oct="5" dur="8"/></tuplet><note xml:id="w" pname="c" oct="5" dur="4"/></layer></staff>
  <staff n="2"><layer n="1"><note xml:id="lh" pname="c" oct="3" dur="1"/></layer></staff>
</measure>`;
  const setUp = () => {
    const { score } = scoreFrom(mei(ONE));
    const run = (cmd: { apply(c: CommandContext): unknown }) => cmd.apply(ctxFor(score));
    run(new ToggleFingCommand("a", "3", false));
    run(new SetDynamCommand("a", "f"));
    run(new CycleHairpinCommand("a", "b"));
    run(new ToggleSlurCommand("a", "b"));
    return { score, run };
  };
  const sides = (score: ReturnType<typeof scoreFrom>["score"], id: string) => flippableAt(score, buildEventIndex(score), id).map((f) => `${f.kind}:${f.side}`).join(" ");

  it("lists everything of a note that takes a side, in the key's order, with the side each stands on", () => {
    const { score } = setUp();
    expect(sides(score, "a")).toBe("fingering:above dynamic:below hairpin:below slur:auto stem:auto");
    expect(flippableAt(score, buildEventIndex(score), "a").map((f) => f.label)).toEqual(["fingering 3", "dynamic f", "hairpin", "slur", "stem"]);
    expect(sides(score, "b")).toBe("slur:auto stem:auto"); // the slur ENDS here: it turns from either end
    expect(sides(score, "t2")).toBe("tuplet:auto stem:auto");
    expect(sides(score, "lh")).toBe(""); // a whole note has no stem, and nothing else is on it
  });

  it("the dynamic of a fingered note goes above, and the fingering stays where it is — the case the key could not reach", () => {
    const { score } = setUp();
    const before = serialize(score.scoreEl);
    const flip = new FlipPlaceCommand("a", "dynamic");
    flip.apply(ctxFor(score));
    expect(flip.said).toBe("dynamic above");
    expect(sides(score, "a")).toBe("fingering:above dynamic:above hairpin:below slur:auto stem:auto");
    // …and its hairpin too, on its own: a note's dynamic and its hairpin can both stand above
    const second = new FlipPlaceCommand("a", "hairpin");
    second.apply(ctxFor(score));
    expect(sides(score, "a")).toBe("fingering:above dynamic:above hairpin:above slur:auto stem:auto");
    second.revert(ctxFor(score));
    flip.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("with no mark named it turns the first there is, as it always did — the fingering", () => {
    const { score } = setUp();
    const flip = new FlipPlaceCommand("a");
    flip.apply(ctxFor(score));
    expect(flip.said).toBe("fingering below");
  });

  it("a slur, a tuplet's number and a stem are the engraver's unless the file says: above, below, the engraver's again", () => {
    const { score } = setUp();
    const before = serialize(score.scoreEl);
    const said = (id: string, kind: "slur" | "tuplet" | "stem") => [1, 2, 3].map(() => { const c = new FlipPlaceCommand(id, kind); c.apply(ctxFor(score)); return c.said; });
    expect(said("b", "slur")).toEqual(["slur above", "slur below", "slur where the engraver sets it"]);
    expect(said("t1", "tuplet")).toEqual(["tuplet number above", "tuplet number below", "tuplet number where the engraver sets it"]);
    expect(said("a", "stem")).toEqual(["stem up", "stem down", "stem as the engraver sets it"]);
    expect(serialize(score.scoreEl)).toBe(before);
    new FlipPlaceCommand("a", "slur").apply(ctxFor(score));
    new FlipPlaceCommand("t3", "tuplet").apply(ctxFor(score));
    expect(controls(score, "slur")[0]!.attrs["curvedir"]).toBe("above");
    expect(findAll(score.measures[0]!, "tuplet")[0]!.attrs).toMatchObject({ "num.place": "above", "bracket.place": "above" });
  });

  // The third transcription round (2026-12-05; Concone 47 m34): a slur is written in its FIRST note's measure, and
  // the key looked for one only in the measure of the note it was pressed on — the end note of a slur that came
  // over the barline offered its stem and nothing else.
  it("a slur over a barline turns from its END note too, two measures on as well — and each turn reverts to the byte", () => {
    const bar = (n: number, ids: [string, string]) => `<measure n="${n}" xml:id="m${n}"><staff n="1"><layer n="1"><note xml:id="${ids[0]}" pname="e" oct="5" dur="2"/><note xml:id="${ids[1]}" pname="d" oct="5" dur="2"/></layer></staff><staff n="2"><layer n="1"><rest xml:id="r${n}" dur="1"/></layer></staff></measure>`;
    const { score } = scoreFrom(mei(bar(1, ["a", "b"]) + bar(2, ["c", "d"]) + bar(3, ["e", "f"])));
    new ToggleSlurCommand("b", "c").apply(ctxFor(score)); // over one barline
    new ToggleSlurCommand("d", "f").apply(ctxFor(score)); // from the second measure to the END of the third
    const slurs = () => score.measures.map((m) => childElements(m).filter((x) => x.tag === "slur").map((x) => `${x.attrs["startid"]}→${x.attrs["endid"]}:${x.attrs["curvedir"] ?? "auto"}`).join(" "));
    expect(slurs()).toEqual(["#b→#c:auto", "#d→#f:auto", ""]); // each in its first note's measure
    const offered = (id: string) => flippableAt(score, buildEventIndex(score), id).map((f) => `${f.kind}:${f.side}`).join(" ");
    expect([offered("b"), offered("c"), offered("d"), offered("f")]).toEqual(["slur:auto stem:auto", "slur:auto stem:auto", "slur:auto stem:auto", "slur:auto stem:auto"]);
    expect(offered("e")).toBe("stem:auto"); // a note the slur only passes over has none of it
    const before = serialize(score.scoreEl);
    const flip = new FlipPlaceCommand("c", "slur");
    const region = flip.apply(ctxFor(score));
    expect(flip.said).toBe("slur above");
    expect(slurs()).toEqual(["#b→#c:above", "#d→#f:auto", ""]);
    expect(offered("c")).toBe("slur:above stem:auto"); // and the box shows the side it stands on now
    expect(region.map((r) => r.measureIndex).sort()).toEqual([0, 1]); // both tiles it runs through are drawn again
    flip.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    const far = new FlipPlaceCommand("f", "slur");
    far.apply(ctxFor(score));
    expect(slurs()).toEqual(["#b→#c:auto", "#d→#f:above", ""]);
    far.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    // with no kind named, the key takes the first thing there is: on an end note with nothing else, that slur
    const first = new FlipPlaceCommand("c");
    first.apply(ctxFor(score));
    expect(first.said).toBe("slur above");
  });

  it("the stems of a selection turn together — a beam's notes do not pull against each other", () => {
    const { score } = setUp();
    const flip = new FlipPlaceCommand("t1", "stem", ["t2", "t3", "lh"]);
    flip.apply(ctxFor(score));
    expect(["t1", "t2", "t3", "lh", "w"].map((id) => findAll(score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["stem.dir"] ?? "-")).toEqual(["up", "up", "up", "-", "-"]);
    flip.revert(ctxFor(score));
    expect(findAll(score.measures[0]!, "note").some((n) => n.attrs["stem.dir"] !== undefined)).toBe(false);
  });

  it("asked for a mark the note does not have, it refuses and says so", () => {
    const { score } = setUp();
    expect(() => new FlipPlaceCommand("b", "dynamic").apply(ctxFor(score))).toThrow(/this note has no dynamic to turn/);
    expect(() => new FlipPlaceCommand("lh").apply(ctxFor(score))).toThrow(/nothing on this note takes a side/);
  });
});

// The second round, 2026-12-02: a tie or an articulation on the wrong side
// of the notes, in part of 47 lessons, with no way to turn it — both are
// attributes of their note here, and an attribute has no side. The user,
// the same day: both join the k box, above → below → the engraver's.
describe("FlipPlaceCommand: a tie and an articulation take a side — as the element MEI has for it, and only while a side is written", () => {
  const q = (id: string, pname: string, extra = "") => `<note xml:id="${id}" pname="${pname}" oct="5" dur="4"${extra}/>`;
  const two = (m1: string, m2: string, controls = "") => scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${m1}</layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff>${controls}</measure><measure n="2" xml:id="m2"><staff n="1"><layer n="1">${m2}</layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`)).score;
  const ties = (score: ReturnType<typeof scoreFrom>["score"]) => score.measures.flatMap((m, i) => childElements(m).filter((c) => c.tag === "tie").map((c) => `m${i + 1}:${c.attrs["startid"]}>${c.attrs["endid"]} ${c.attrs["curvedir"]} staff ${c.attrs["staff"]}`));
  const attr = (score: ReturnType<typeof scoreFrom>["score"], name: string) => score.measures.flatMap((m) => findAll(m, "note")).map((n) => n.attrs[name] ?? "-").join(" ");
  const flip = (score: ReturnType<typeof scoreFrom>["score"], id: string, kind: "tie" | "articulation") => {
    const cmd = new FlipPlaceCommand(id, kind);
    cmd.apply(ctxFor(score));
    return cmd;
  };

  it("a tie: above — a <tie curvedir> in its first note's measure and no @tie on the two notes; below; the engraver's again — the two attributes, the file as it was", () => {
    const score = two(q("a", "c") + q("b", "c", ' tie="i"') + q("c", "c", ' tie="t"') + q("d", "e"), q("e", "c", ' dur="1"').replace(' dur="4"', ""));
    const before = serialize(score.scoreEl);
    expect(flippableAt(score, buildEventIndex(score), "b").find((f) => f.kind === "tie")).toEqual({ kind: "tie", side: "auto", label: "tie" });
    expect(flippableAt(score, buildEventIndex(score), "a").some((f) => f.kind === "tie")).toBe(false);
    const up = flip(score, "b", "tie");
    expect([up.said, ties(score), attr(score, "tie")]).toEqual(["tie above", ["m1:#b>#c above staff 1"], "- - - - -"]);
    expect(flippableAt(score, buildEventIndex(score), "c").find((f) => f.kind === "tie")?.side).toBe("above"); // it turns from either end
    const once = serialize(score.scoreEl);
    up.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    up.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once); // redone: the same id
    expect([flip(score, "c", "tie").said, ties(score)]).toEqual(["tie below", ["m1:#b>#c below staff 1"]]);
    expect([flip(score, "b", "tie").said, ties(score), attr(score, "tie")]).toEqual(["tie where the engraver sets it", [], "- i t - -"]);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a chain, a tie over the barline and a chord's ties: each link is its own element, and a note in the middle turns the tie it ends and the one it begins", () => {
    const score = two(q("a", "c") + q("b", "c", ' tie="i"') + q("c", "c", ' tie="m"') + `<chord xml:id="ch" dur="4"><note xml:id="d1" pname="c" oct="5" tie="m"/><note xml:id="d2" pname="e" oct="5" tie="i"/></chord>`, `<chord xml:id="ch2" dur="1"><note xml:id="e1" pname="c" oct="5" tie="t"/><note xml:id="e2" pname="e" oct="5" tie="t"/></chord>`);
    const before = serialize(score.scoreEl);
    flip(score, "b", "tie"); // the first link alone: the middle note still begins the next
    expect([ties(score), attr(score, "tie")]).toEqual([["m1:#b>#c above staff 1"], "- - i m i t t"]);
    const mid = flip(score, "ch", "tie"); // c→ch (an attribute still) and ch→ch2 (two pitches, over the barline): all above
    expect(ties(score)).toEqual(["m1:#b>#c above staff 1", "m1:#c>#d1 above staff 1", "m1:#d1>#e1 above staff 1", "m1:#d2>#e2 above staff 1"]);
    expect(attr(score, "tie")).toBe("- - - - - - -");
    expect(mid.said).toBe("ties above");
    mid.revert(ctxFor(score));
    expect([ties(score), attr(score, "tie")]).toEqual([["m1:#b>#c above staff 1"], "- - i m i t t"]);
    flip(score, "b", "tie");
    flip(score, "b", "tie");
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("what is heard and what is written on the held note do not change with the form: the same ties for playback, the same accidentals", () => {
    const score = two(q("a", "c") + q("b", "f", ' accid="s" tie="i"') + q("c", "f", ' accid.ges="s" tie="t"') + q("d", "f", ' accid.ges="s" tie="i"'), `<note xml:id="e" pname="f" oct="5" dur="1" accid.ges="s" tie="t"/>`);
    syncGesturalAccidentals(score, resolveContexts(score));
    const heard = () => [JSON.stringify(notationFacts(score, buildEventIndex(score)).ties), attr(score, "accid"), attr(score, "accid.ges")];
    const was = heard();
    for (const id of ["b", "e"]) new WithGesturalAccidentals(new WithNothingStranded(new FlipPlaceCommand(id, "tie"))).apply(ctxFor(score));
    expect(ties(score)).toEqual(["m1:#b>#c above staff 1", "m1:#d>#e above staff 1"]);
    expect(heard()).toEqual(was);
  });

  it("the tie key on a tie with a side takes the tie away — it is never written a second time beside the element; undone, the element is back where it stood", () => {
    const score = two(q("a", "c") + q("b", "c", ' tie="i"') + q("c", "c", ' tie="t"') + q("d", "c"), q("e", "c", ' dur="1"').replace(' dur="4"', ""), `<dynam xml:id="dy" staff="1" startid="#a">p</dynam>`);
    flip(score, "b", "tie");
    const sided = serialize(score.scoreEl);
    const off = new ToggleTieCommand("b");
    off.apply(ctxFor(score));
    expect([ties(score), attr(score, "tie")]).toEqual([[], "- - - - -"]);
    off.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(sided);
    // a chain over it: the link that is there stays as it is, the missing one is added — and the same again takes both
    const chain = new ChainTieCommand(["b", "c", "d"]);
    chain.apply(ctxFor(score));
    expect([ties(score), attr(score, "tie")]).toEqual([["m1:#b>#c above staff 1"], "- - i t -"]);
    new ChainTieCommand(["b", "c", "d"]).apply(ctxFor(score));
    expect([ties(score), attr(score, "tie")]).toEqual([[], "- - - - -"]);
  });

  it("an articulation: above — an <artic place> inside the note and no @artic; below; the engraver's again — the attribute, the file as it was. A chord's is the chord's", () => {
    const score = two(q("a", "c", ' artic="stacc"') + q("b", "d") + `<chord xml:id="ch" dur="2" artic="acc stacc"><note xml:id="c1" pname="c" oct="5"/><note xml:id="c2" pname="e" oct="5"/></chord>`, q("e", "c", ' dur="1"').replace(' dur="4"', ""));
    const before = serialize(score.scoreEl);
    const inside = (id: string) => (findAll(score.measures[0]!, id === "ch" ? "chord" : "note").find((n) => n.attrs["xml:id"] === id)!.children.filter((c): c is CoreElement => typeof c !== "string" && c.tag === "artic")).map((c) => `${c.attrs["artic"]} ${c.attrs["place"]}`);
    expect(flippableAt(score, buildEventIndex(score), "a").find((f) => f.kind === "articulation")).toEqual({ kind: "articulation", side: "auto", label: "staccato" });
    expect(flippableAt(score, buildEventIndex(score), "b").some((f) => f.kind === "articulation")).toBe(false);
    const up = flip(score, "a", "articulation");
    expect([up.said, inside("a"), attr(score, "artic")]).toEqual(["staccato above", ["stacc above"], "- - - - -"]);
    expect(flippableAt(score, buildEventIndex(score), "a").find((f) => f.kind === "articulation")?.side).toBe("above");
    const once = serialize(score.scoreEl);
    up.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    up.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once);
    expect([flip(score, "a", "articulation").said, inside("a")]).toEqual(["staccato below", ["stacc below"]]);
    expect([flip(score, "ch", "articulation").said, inside("ch")]).toEqual(["accent and staccato above", ["acc stacc above"]]);
    expect(findAll(score.measures[0]!, "chord")[0]!.attrs["artic"]).toBeUndefined();
    flip(score, "ch", "articulation");
    expect(flip(score, "ch", "articulation").said).toBe("accent and staccato where the engraver sets it");
    expect(flip(score, "a", "articulation").said).toBe("staccato where the engraver sets it");
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the articulation keys on a note whose marks have a side: a mark is added to the <artic>, taken from it — and with its last mark the element goes; playback reads them there", () => {
    const score = two(q("a", "c", ' artic="stacc"') + q("b", "d") + q("c", "e") + q("d", "f"), q("e", "c", ' dur="1"').replace(' dur="4"', ""));
    flip(score, "a", "articulation");
    flip(score, "a", "articulation"); // below
    const child = () => findAll(score.measures[0]!, "note")[0]!.children.filter((c): c is CoreElement => typeof c !== "string" && c.tag === "artic").map((c) => `${c.attrs["artic"]} ${c.attrs["place"]}`);
    expect(notationFacts(score, buildEventIndex(score)).marks["a"]).toEqual(["staccato"]);
    const add = new ToggleArticCommand(["a"], "ten");
    add.apply(ctxFor(score));
    expect([child(), attr(score, "artic")]).toEqual([["stacc ten below"], "- - - - -"]);
    expect(notationFacts(score, buildEventIndex(score)).marks["a"]).toEqual(["staccato", "tenuto"]);
    new ToggleArticCommand(["a"], "stacc").apply(ctxFor(score));
    const one = serialize(score.scoreEl);
    const last = new ToggleArticCommand(["a"], "ten");
    last.apply(ctxFor(score));
    expect([child(), attr(score, "artic")]).toEqual([[], "- - - - -"]);
    last.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(one);
    // a run: the mark comes off only when every note has it — the one with a side counts as having it
    new ToggleArticCommand(["a", "b"], "ten").apply(ctxFor(score));
    expect([child(), attr(score, "artic")]).toEqual([["ten below"], "- ten - - -"]);
    new ToggleArticCommand(["a", "b"], "ten").apply(ctxFor(score));
    expect([child(), attr(score, "artic")]).toEqual([[], "- - - - -"]);
  });
});
