/**
 * What hangs on a note goes with it — and what belongs to the moment stays
 * (stranded.ts).
 *
 * Found 2026-11-27, probing the breath mark: nine edits took a note away
 * and left the marks that named it in the file, naming nothing, and a tie
 * written on the notes left half. The user, the same day: what belongs to
 * the moment is carried to what now starts there, and what is about the
 * note goes with it — "the important thing is being consistent": a
 * fingering, an ornament, a slur, a tie and a voice-leading line go; every
 * other kind stays. Every case
 * here runs as the editor runs an edit — the command inside
 * WithNothingStranded inside the pass over the accidentals — and is undone
 * to the byte.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, frac, CommandStack, ensureIds,
  WithGesturalAccidentals, WithNothingStranded, syncGesturalAccidentals, resolveContexts,
  DeleteToRestsCommand, ReplaceEntryCommand, ChangeDurationCommand, MergeEventsCommand, MeasureRepeatCycleCommand, BeatRepeatCommand,
  DeleteMeasuresCommand, InsertMeasuresCommand, TransposeStepCommand, AddChordNoteCommand, RemoveStrandedMarksCommand,
  type Command, type CommandContext, type CoreScore, type DirtyRegion,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (measures: string, keysig = "0"): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="${keysig}"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>${measures}</section></score></mdiv></body></music></mei>`;

/** Four quarters with every kind of mark on them, and a second measure: a
 * slur a–b, a hairpin a–c, a pedal a–c, and on `a` a dynamic, a fermata, a
 * fingering and a breath mark; on `d` a fingering; a slur c–e over the
 * barline; c–d–e tied. */
const MARKED = doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
  <note xml:id="a" pname="e" oct="5" dur="4"/><note xml:id="b" pname="f" oct="5" dur="4"/><note xml:id="c" pname="g" oct="5" dur="4" tie="i"/><note xml:id="d" pname="g" oct="5" dur="4" tie="m"/>
</layer></staff>
  <slur xml:id="sl-ab" staff="1" startid="#a" endid="#b"/>
  <dynam xml:id="dy-a" staff="1" startid="#a">p</dynam>
  <hairpin xml:id="hp-ac" staff="1" form="cres" startid="#a" endid="#c"/>
  <pedal xml:id="pd-ac" staff="1" dir="down" startid="#a" endid="#c"/>
  <fermata xml:id="fe-a" staff="1" startid="#a"/>
  <fing xml:id="fg-a" staff="1" startid="#a" place="above">3</fing>
  <breath xml:id="br-a" staff="1" startid="#a"/>
  <fing xml:id="fg-d" staff="1" startid="#d" place="above">2</fing>
  <slur xml:id="sl-ce" staff="1" startid="#c" endid="#e"/>
</measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1">
  <note xml:id="e" pname="g" oct="5" dur="2" tie="t"/><chord xml:id="ch" dur="2"><note xml:id="x" pname="c" oct="5"/><note xml:id="y" pname="e" oct="5"/></chord>
</layer></staff>
  <fermata xml:id="fe-ch" staff="1" startid="#ch"/>
</measure>`);

interface Doc {
  score: CoreScore;
  stack: CommandStack;
  snapshot: () => string;
  run: (make: (ctx: CommandContext) => Command) => DirtyRegion[];
  undo: () => void;
  redo: () => void;
}
/** A document as the editor holds it, and an edit as the editor runs it. */
function open(xml: string): Doc {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  syncGesturalAccidentals(score, resolveContexts(score));
  const stack = new CommandStack();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return {
    score, stack,
    snapshot: () => serialize(score.scoreEl),
    run: (make) => stack.execute(ctx(), new WithGesturalAccidentals(new WithNothingStranded(make(ctx())))),
    undo: () => void stack.undo(ctx()),
    redo: () => void stack.redo(ctx()),
  };
}
const marks = (score: CoreScore): string[] => score.measures.flatMap((m) => childElements(m).filter((c) => c.tag !== "staff").map((c) => c.attrs["xml:id"]!)).sort();
const ties = (score: CoreScore): string => score.measures.flatMap((m) => findAll(m, "note")).filter((n) => n.attrs["tie"]).map((n) => `${n.attrs["xml:id"]}:${n.attrs["tie"]}`).join(" ");
/** The marks that name a note that is not in the document. */
function naming(score: CoreScore): string[] {
  const ids = new Set<string>();
  const walk = (el: (typeof score)["scoreEl"]): void => {
    if (el.attrs["xml:id"]) ids.add(el.attrs["xml:id"]);
    for (const c of childElements(el)) walk(c);
  };
  walk(score.scoreEl);
  const out: string[] = [];
  for (const m of score.measures) {
    for (const c of childElements(m)) {
      for (const a of ["startid", "endid"]) {
        const ref = c.attrs[a]?.replace(/^#/, "");
        if (ref !== undefined && !ids.has(ref)) out.push(`${c.tag}.${a}→${ref}`);
      }
    }
  }
  return out;
}
const ALL = ["br-a", "dy-a", "fe-a", "fe-ch", "fg-a", "fg-d", "hp-ac", "pd-ac", "sl-ab", "sl-ce"];
const without = (...gone: string[]): string[] => ALL.filter((id) => !gone.includes(id));
const CAP = frac(4, 4);
/** What a mark hangs on now: the tag of the element its @startid (or @endid) names. */
function hangsOn(score: CoreScore, markId: string, end: "startid" | "endid" = "startid"): string | undefined {
  const mark = score.measures.flatMap((m) => childElements(m)).find((c) => c.attrs["xml:id"] === markId);
  const ref = mark?.attrs[end]?.replace(/^#/, "");
  const find = (el: CoreScore["scoreEl"]): CoreScore["scoreEl"] | undefined => (el.attrs["xml:id"] === ref ? el : childElements(el).map(find).find((x) => x !== undefined));
  return ref === undefined ? undefined : find(score.scoreEl)?.tag;
}

/**
 * Each edit that takes a note away: what goes with the note (its
 * fingering, a slur), what is carried to what took its place — `x` a
 * mark's start, `x>` its end — and the ties as it leaves them.
 */
const EDITS: { name: string; make: (ctx: CommandContext) => Command; gone: string[]; carried?: Record<string, string>; ties: string }[] = [
  { name: "delete to rests — a note with seven marks on it: its fingering and its slur go; the dynamic, the fermata, the breath mark, the hairpin and the pedal stand on the rest", make: () => new DeleteToRestsCommand(["a"]), gone: ["fg-a", "sl-ab"], carried: { "dy-a": "rest", "fe-a": "rest", "br-a": "rest", "hp-ac": "rest", "pd-ac": "rest" }, ties: "c:i d:m e:t" },
  { name: "delete to rests — the END of a slur: the whole slur goes", make: () => new DeleteToRestsCommand(["b"]), gone: ["sl-ab"], ties: "c:i d:m e:t" },
  { name: "delete to rests — the first note of a tie chain: the next one starts it; the hairpin and the pedal that ENDED on it end on the rest", make: () => new DeleteToRestsCommand(["c"]), gone: ["sl-ce"], carried: { "hp-ac>": "rest", "pd-ac>": "rest" }, ties: "d:i e:t" },
  { name: "delete to rests — the middle of a tie chain: both halves come off", make: () => new DeleteToRestsCommand(["d"]), gone: ["fg-d"], ties: "" },
  { name: "delete to rests — the last note of a tie chain, over the barline", make: () => new DeleteToRestsCommand(["e"]), gone: ["sl-ce"], ties: "c:i d:t" },
  { name: "delete to rests — a chord: its fermata stands on the rest", make: () => new DeleteToRestsCommand(["ch"]), gone: [], carried: { "fe-ch": "rest" }, ties: "c:i d:m e:t" },
  { name: "a note entered over a note: the new note has what was of the moment, and neither the fingering nor the slur", make: () => new ReplaceEntryCommand("a", { kind: "note", pname: "c", oct: 5, dur: "4" }, CAP), gone: ["fg-a", "sl-ab"], carried: { "dy-a": "note", "fe-a": "note", "br-a": "note", "hp-ac": "note", "pd-ac": "note" }, ties: "c:i d:m e:t" },
  { name: "a rest entered over a note", make: () => new ReplaceEntryCommand("d", { kind: "rest", dur: "4" }, CAP), gone: ["fg-d"], ties: "" },
  { name: "a note entered over a chord: the fermata is the note's", make: () => new ReplaceEntryCommand("ch", { kind: "note", pname: "c", oct: 5, dur: "2" }, CAP), gone: [], carried: { "fe-ch": "note" }, ties: "c:i d:m e:t" },
  { name: "a neighbour made longer — it takes the note after it: nothing starts there any more, and what ended on it goes", make: () => new ChangeDurationCommand("b", "2", 0, CAP), gone: ["hp-ac", "pd-ac", "sl-ce"], ties: "d:i e:t" },
  { name: "a measure repeat — everything on the measure's notes: nothing starts at their moments any more", make: () => new MeasureRepeatCycleCommand(0, 1, 1), gone: ["br-a", "dy-a", "fe-a", "fg-a", "fg-d", "hp-ac", "pd-ac", "sl-ab", "sl-ce"], ties: "" },
  { name: "a beat repeat", make: () => new BeatRepeatCommand("b", frac(1, 4), "4", CAP), gone: ["sl-ab"], ties: "c:i d:m e:t" },
  { name: "a measure deleted under the far end of a slur and of a tie", make: () => new DeleteMeasuresCommand(1, 1), gone: ["fe-ch", "sl-ce"], ties: "c:i d:t" },
];

describe("an edit that takes a note away takes what hung on it", () => {
  for (const edit of EDITS) {
    it(edit.name, () => {
      const d = open(MARKED);
      const opened = d.snapshot();
      expect(marks(d.score)).toEqual(ALL);
      d.run(edit.make);
      expect(naming(d.score)).toEqual([]); // nothing names a note that is gone…
      expect(marks(d.score)).toEqual(without(...edit.gone)); // …and nothing else went
      for (const [id, tag] of Object.entries(edit.carried ?? {})) expect(`${id} on a ${id.endsWith(">") ? hangsOn(d.score, id.slice(0, -1), "endid") : hangsOn(d.score, id)}`).toBe(`${id} on a ${tag}`);
      expect(ties(d.score)).toBe(edit.ties);
      const after = d.snapshot();
      d.undo();
      expect(d.snapshot()).toBe(opened); // one undo step, to the byte
      d.redo();
      expect(d.snapshot()).toBe(after);
    });
  }

  it("a merge keeps the first note: the second's fingering goes, the tie runs on from the one note", () => {
    const d = open(MARKED);
    const opened = d.snapshot();
    d.run(() => new MergeEventsCommand("c"));
    expect(naming(d.score)).toEqual([]);
    expect(marks(d.score)).toEqual(without("fg-d"));
    expect(ties(d.score)).toBe("c:i e:t");
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });
});

// Whatever is not about the note is of the moment, whoever wrote it: a word
// and a tempo a file came with, a chord symbol and a numeral from the
// harmony lane, a repeat mark — and a kind the editor has never heard of.
describe("whatever names the note — the keys' marks or not", () => {
  const WORDS = doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="2"/><chord xml:id="b" dur="2"><note xml:id="b1" pname="c" oct="5"/><note xml:id="b2" pname="e" oct="5"/></chord></layer></staff>
  <harm xml:id="chord" staff="1" place="above" startid="#a">Cmaj7</harm>
  <harm xml:id="numeral" staff="1" place="below" type="rna" startid="#a">IV</harm>
  <repeatMark xml:id="coda" staff="1" func="coda" startid="#a"/>
  <dir xml:id="word" staff="1" place="above" startid="#a">dolce</dir>
  <tempo xml:id="tempo" staff="1" place="above" startid="#a">Lento</tempo>
  <dir xml:id="word-and-beat" staff="1" place="above" startid="#a" tstamp="1">espr.</dir>
  <dir xml:id="beat-only" staff="1" place="above" tstamp="1">cresc.</dir>
  <tempo xml:id="tempo-beat-only" staff="1" place="above" tstamp="1">Adagio</tempo>
  <reh xml:id="unheard-of" staff="1" startid="#a">A</reh>
  <trill xml:id="trill" staff="1" startid="#b"/>
  <arpeg xml:id="arpeg" staff="1" startid="#b"/>
</measure>`);
  const EVERY = ["arpeg", "beat-only", "chord", "coda", "numeral", "tempo", "tempo-beat-only", "trill", "unheard-of", "word", "word-and-beat"];

  it("a chord symbol, a numeral, a repeat mark, a word, a tempo, a word with a beat as well, a kind unheard of — all stand on the rest; what stands on a beat alone is not touched", () => {
    const d = open(WORDS);
    const opened = d.snapshot();
    expect(marks(d.score)).toEqual(EVERY);
    d.run(() => new DeleteToRestsCommand(["a"]));
    expect(naming(d.score)).toEqual([]);
    expect(marks(d.score)).toEqual(EVERY);
    for (const id of ["chord", "numeral", "coda", "word", "tempo", "word-and-beat", "unheard-of"]) expect(`${id} on a ${hangsOn(d.score, id)}`).toBe(`${id} on a rest`);
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("what joins two notes goes when either goes: a voice-leading line, as a slur", () => {
    const d = open(doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="f" oct="5" dur="2"/></layer></staff>
  <gliss xml:id="lead" staff="1" startid="#a" endid="#b" lform="dotted"/>
</measure>`));
    d.run(() => new DeleteToRestsCommand(["b"]));
    expect(marks(d.score)).toEqual([]);
    d.undo();
    expect(marks(d.score)).toEqual(["lead"]);
  });

  it("an ornament and an arpeggio on a chord go with the chord", () => {
    const d = open(WORDS);
    d.run(() => new DeleteToRestsCommand(["b"]));
    expect(naming(d.score)).toEqual([]);
    expect(marks(d.score)).toEqual(EVERY.filter((id) => id !== "trill" && id !== "arpeg"));
  });
});

describe("what belongs to the moment stays at its moment", () => {
  const note = (score: CoreScore, id: string) => score.measures.flatMap((m) => findAll(m, "note")).find((n) => n.attrs["xml:id"] === id);

  it("deleted, then typed again: the dynamic and the fermata are on the new note — a pitch corrected by retyping keeps them", () => {
    const d = open(MARKED);
    d.run(() => new DeleteToRestsCommand(["a"]));
    const rest = d.score.measures[0]!.children.flatMap((c) => (typeof c === "string" ? [] : findAll(c, "rest")))[0]!.attrs["xml:id"]!;
    d.run(() => new ReplaceEntryCommand(rest, { kind: "note", pname: "d", oct: 5, dur: "4" }, CAP));
    expect(naming(d.score)).toEqual([]);
    expect([hangsOn(d.score, "dy-a"), hangsOn(d.score, "fe-a")]).toEqual(["note", "note"]);
    d.undo();
    expect([hangsOn(d.score, "dy-a"), hangsOn(d.score, "fe-a")]).toEqual(["rest", "rest"]);
    d.undo();
    expect([hangsOn(d.score, "dy-a"), hangsOn(d.score, "fe-a")]).toEqual(["note", "note"]);
    expect(note(d.score, "a")).toBeDefined();
  });

  const TWO = (extra: string, layer1: string, layer2 = `<note xml:id="low" pname="c" oct="4" dur="1"/>`) => doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${layer1}</layer><layer n="2">${layer2}</layer></staff>${extra}</measure>`);

  it("nothing starts there any more — a longer note covers the moment: the dynamic goes with the note", () => {
    const d = open(TWO(`<dynam xml:id="dy" staff="1" startid="#b">f</dynam>`, `<note xml:id="a" pname="e" oct="5" dur="4"/><note xml:id="b" pname="f" oct="5" dur="4"/><rest xml:id="r" dur="2"/>`));
    d.run(() => new ChangeDurationCommand("a", "2", 0, CAP)); // a takes b
    expect(marks(d.score)).toEqual([]);
  });

  it("the same voice, not whatever sounds at that moment: the other voice's note is not its heir", () => {
    const d = open(TWO(`<dynam xml:id="dy" staff="1" startid="#a">f</dynam>`, `<note xml:id="a" pname="e" oct="5" dur="1"/>`));
    d.run(() => new DeleteToRestsCommand(["a"]));
    expect(hangsOn(d.score, "dy")).toBe("rest");
  });

  it("a grace note stands at its main note's moment, before it: the main note deleted, the dynamic is on the rest and not on the grace", () => {
    const d = open(TWO(`<dynam xml:id="dy" staff="1" startid="#main">f</dynam>`, `<note xml:id="g" pname="d" oct="5" dur="8" grace="acc"/><note xml:id="main" pname="e" oct="5" dur="1"/>`));
    d.run(() => new DeleteToRestsCommand(["main"]));
    expect(hangsOn(d.score, "dy")).toBe("rest");
  });

  it("inside a triplet, the moment is counted in the triplet's time", () => {
    const d = open(TWO(`<fermata xml:id="fe" staff="1" startid="#t3"/>`, `<tuplet num="3" numbase="2"><note xml:id="t1" pname="e" oct="5" dur="4"/><note xml:id="t2" pname="f" oct="5" dur="4"/><note xml:id="t3" pname="g" oct="5" dur="4"/></tuplet><note xml:id="h" pname="a" oct="5" dur="2"/>`));
    const opened = d.snapshot();
    d.run(() => new DeleteToRestsCommand(["t3"]));
    expect(naming(d.score)).toEqual([]);
    expect(hangsOn(d.score, "fe")).toBe("rest");
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("a mark on one note OF a chord: the chord replaced, it is on what replaced it", () => {
    const d = open(TWO(`<dynam xml:id="dy" staff="1" startid="#x">f</dynam>`, `<chord xml:id="ch" dur="1"><note xml:id="x" pname="c" oct="5"/><note xml:id="y" pname="e" oct="5"/></chord>`));
    d.run(() => new ReplaceEntryCommand("ch", { kind: "note", pname: "g", oct: 5, dur: "1" }, CAP));
    expect(hangsOn(d.score, "dy")).toBe("note");
    d.run(() => new AddChordNoteCommand(d.score.measures[0]!.children.flatMap((c) => (typeof c === "string" ? [] : findAll(c, "note"))).find((n) => n.attrs["pname"] === "g")!.attrs["xml:id"]!, "b", 5));
    expect(naming(d.score)).toEqual([]); // a note grown into a chord strands nothing either
  });
});

describe("only what the edit itself stranded", () => {
  const ORPHANED = doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
  <note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="f" oct="5" dur="2"/>
</layer></staff>
  <fermata xml:id="lost" staff="1" startid="#nobody"/>
  <slur xml:id="half" staff="1" startid="#a" endid="#nobody"/>
  <fing xml:id="fg-b" staff="1" startid="#b" place="above">1</fing>
</measure>`);

  it("a file that came with marks naming nothing keeps them — through an edit elsewhere, and through one that takes other notes", () => {
    const d = open(ORPHANED);
    d.run(() => new TransposeStepCommand(["b"], 1));
    expect(marks(d.score)).toEqual(["fg-b", "half", "lost"]);
    d.run(() => new DeleteToRestsCommand(["b"]));
    expect(marks(d.score)).toEqual(["half", "lost"]); // b's fingering went with b; the two that named nobody are not this edit's
    d.run(() => new DeleteToRestsCommand(["a"]));
    expect(marks(d.score)).toEqual(["half", "lost"]); // "half" never resolved: it stays as it came
  });

  it("an edit that takes nothing away takes no mark: transposing, with every mark in place", () => {
    const d = open(MARKED);
    d.run(() => new TransposeStepCommand(["a", "b"], 1));
    expect(marks(d.score)).toEqual(ALL);
    expect(ties(d.score)).toBe("c:i d:m e:t");
  });

  it("a tie that had no note to go to before the edit is left as it is (one into a second ending)", () => {
    const d = open(doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="g" oct="5" dur="2" tie="i"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="c" pname="a" oct="5" dur="1"/></layer></staff></measure>
<measure n="3" xml:id="m3"><staff n="1"><layer n="1"><note xml:id="e" pname="g" oct="5" dur="1" tie="t"/></layer></staff></measure>`));
    d.run(() => new DeleteToRestsCommand(["a"]));
    d.run(() => new DeleteToRestsCommand(["c"]));
    expect(ties(d.score)).toBe("b:i e:t");
  });

  it("a tie whose other note is still in the document, no longer next to it, is not this pass's to judge (a measure put between)", () => {
    const d = open(MARKED);
    d.run(() => new InsertMeasuresCommand(1, 1));
    expect(ties(d.score)).toBe("c:i d:m e:t");
    expect(marks(d.score)).toEqual(ALL);
  });
});

describe("the repair, for a file that came with marks naming nothing (RemoveStrandedMarksCommand)", () => {
  const CAME = doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="f" oct="5" dur="2"/></layer></staff>
  <fermata xml:id="lost" staff="1" startid="#nobody"/>
  <slur xml:id="half" staff="1" startid="#a" endid="#nobody"/>
  <dir xml:id="on-a-beat" staff="1" place="above" startid="#nobody" tstamp="1">dolce</dir>
  <hairpin xml:id="one-end-on-a-beat" staff="1" form="cres" startid="#nobody" tstamp="1" endid="#nobody2"/>
  <fing xml:id="fg-b" staff="1" startid="#b" place="above">1</fing>
  <tempo xml:id="beat-only" staff="1" tstamp="1">Lento</tempo>
</measure>`);

  it("removes each mark that names a note which is not there; one that also stands on a beat keeps the beat and loses the dead reference", () => {
    const d = open(CAME);
    const opened = d.snapshot();
    const repair = new RemoveStrandedMarksCommand();
    d.run(() => repair);
    expect([repair.removed, repair.mended]).toEqual([3, 1]); // the fermata, the slur, the hairpin with one end nowhere — and the word, mended
    expect(marks(d.score)).toEqual(["beat-only", "fg-b", "on-a-beat"]);
    expect(naming(d.score)).toEqual([]);
    const word = childElements(d.score.measures[0]!).find((c) => c.attrs["xml:id"] === "on-a-beat")!;
    expect([word.attrs["startid"], word.attrs["tstamp"], word.children]).toEqual([undefined, "1", ["dolce"]]);
    const after = d.snapshot();
    d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(d.snapshot()).toBe(after);
  });

  it("a sound file is refused, and nothing is left to undo", () => {
    const d = open(MARKED);
    const opened = d.snapshot();
    expect(() => d.run(() => new RemoveStrandedMarksCommand())).toThrow(/no mark/);
    expect(d.snapshot()).toBe(opened);
    expect(d.stack.canUndo).toBe(false);
  });
});

describe("a note no longer held from another keeps its pitch", () => {
  // C♯ in the first measure, tied over the barline: the held note carries no sign (it IS the first note)
  const HELD = doc(`
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="r" pname="e" oct="5" dur="2"/><note xml:id="first" pname="c" oct="5" dur="2" accid="s" tie="i"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="held" pname="c" oct="5" dur="2" tie="t"/><note xml:id="after" pname="c" oct="5" dur="2"/></layer></staff></measure>`);
  const note = (score: CoreScore, id: string) => score.measures.flatMap((m) => findAll(m, "note")).find((n) => n.attrs["xml:id"] === id)!;

  it("the first note deleted: the held one is a note of its own — no tie, and the ♯ it sounded written on it", () => {
    const d = open(HELD);
    const opened = d.snapshot();
    expect(note(d.score, "held").attrs["accid.ges"]).toBe("s"); // as opened: it sounds its first note
    expect(note(d.score, "after").attrs["accid.ges"]).toBeUndefined(); // and the C after it is natural, by the barline
    d.run(() => new DeleteToRestsCommand(["first"]));
    const held = note(d.score, "held");
    expect(held.attrs["tie"]).toBeUndefined();
    expect(held.attrs["accid"]).toBe("s");
    expect(held.attrs["accid.ges"]).toBeUndefined();
    expect(note(d.score, "after").attrs["accid"]).toBe("n"); // the C after it was natural, and stays so: said on the page
    d.undo();
    expect(d.snapshot()).toBe(opened);
  });
});

describe("what is drawn again", () => {
  it("every measure a taken span crossed", () => {
    const d = open(MARKED);
    const dirty = d.run(() => new DeleteToRestsCommand(["c"]));
    expect(dirty.map((r) => `${r.measureIndex}/${r.staffN}`).sort()).toEqual(["0/1", "1/1"]); // the slur c–e reached into the second measure
  });
});
