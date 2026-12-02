/**
 * Which side of the staff a mark takes (phase 14, slice 7; the Album
 * campaign, 2026-11-26: every one of its 43 pieces prints the left hand's
 * and the lower voice's fingerings BELOW the staff, and battuta wrote every
 * fingering above), and breath marks. PLANNING.md has the design.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, findAll, childElements, fingSide, ToggleAccidentalCommand, ToggleFingCommand, ToggleMarkCommand, ToggleDynamCommand, SetDynamCommand, SetWordsCommand, ToggleEncloseCommand, FlipPlaceCommand, BreathCycleCommand, type CommandContext } from "../src/index.js";
import { flippableAt, CycleHairpinCommand, ToggleSlurCommand } from "../src/index.js";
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
