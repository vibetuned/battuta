/**
 * Spans on ONE note (alone.ts; the user, 2026-11-27, to the design of
 * that day: "Ok"): the Album campaign's bug 12 and three rows of its
 * table — a "Ped." with no release and the pedal change on one chord, a
 * slur or a tie into or out of an ending, a hairpin or a swell under one
 * note. Each form was rendered in Verovio before it was written.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, childElements, ensureIds, CommandStack,
  PedalSignCommand, TogglePedalCommand, WithNothingStranded, WithGesturalAccidentals,
  OpenArcCommand, DeleteToRestsCommand, resolveContexts, synthesizeTile,
  AddChordNoteCommand, HairpinAloneCommand, HairpinMidCommand, hairpinInsideAt as hairpinMidAt, midBeat, insideBeats, insideOf, swellPartner, CycleHairpinCommand, InsertMeasuresCommand, flippableAt, hairpinAloneOf, FlipPlaceCommand, MergeEventsCommand, frac, ShortMeasureCommand, BarlineFermataCommand,
  RemoveControlCommand, MakeOssiaCommand, SwapOssiaCommand, withOssias, RemoveStaffCommand, ReplaceEntryCommand,
  DirExtenderCommand, SetWordsCommand, DeleteMeasuresCommand, RemoveVoiceCommand, DuplicateMeasuresCommand, PasteReplaceMeasuresCommand, copyBlock,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (measures: string[], meter: [number, number] = [4, 4]): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="${meter[0]}" meter.unit="${meter[1]}" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>${measures.map((layer, i) => `<measure n="${i + 1}" xml:id="m${i + 1}"><staff n="1"><layer n="1">${layer}</layer></staff></measure>`).join("")}</section></score></mdiv></body></music></mei>`;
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
/** The marks of a kind in a measure, each as "attr=value …" of the attributes named. */
const marks = (score: CoreScore, tag: string, attrs: string[], m = 0): string[] =>
  childElements(score.measures[m]!).filter((c) => c.tag === tag).map((c) => attrs.map((k) => `${k}=${c.attrs[k] ?? "-"}`).join(" "));
const pedals = (score: CoreScore, m = 0): string => marks(score, "pedal", ["dir", "startid"], m).map((s) => s.replace("dir=", "").replace(" startid=#", "@")).join(" ");

describe("the pedal key on one note: Ped. → ✱Ped. → ✱ → none", () => {
  it("each press is one sign on that note, and the fourth leaves the file as it was", () => {
    const d = open(doc([FOUR]));
    const opened = d.snapshot();
    const seen: string[] = [];
    const made: (string | null)[] = [];
    for (let i = 0; i < 4; i++) {
      made.push(d.run(new PedalSignCommand("b")).made);
      seen.push(pedals(d.score) || "none");
    }
    expect(made).toEqual(["down", "bounce", "up", null]);
    expect(seen).toEqual(["down@b", "bounce@b", "up@b", "none"]);
    expect(d.snapshot()).toBe(opened);
  });

  it("a Ped. with no release, and the next Ped. with none before it: the print's \"Ped. Ped.\"", () => {
    const d = open(doc([FOUR]));
    d.run(new PedalSignCommand("a"));
    d.run(new PedalSignCommand("c"));
    expect(pedals(d.score)).toBe("down@a down@c");
    expect(marks(d.score, "pedal", ["staff"])).toEqual(["staff=1", "staff=1"]);
  });

  it("undo and redo, to the byte, with the same ids", () => {
    const d = open(doc([FOUR]));
    const states = [d.snapshot()];
    for (let i = 0; i < 3; i++) { d.run(new PedalSignCommand("b")); states.push(d.snapshot()); }
    for (let i = 2; i >= 0; i--) { d.undo(); expect(d.snapshot()).toBe(states[i]); }
    for (let i = 1; i <= 3; i++) { d.redo(); expect(d.snapshot()).toBe(states[i]); }
  });

  it("a release and a Ped. stacked on one note — what two runs that meet leave — become the change in one press", () => {
    const d = open(doc([FOUR]));
    d.run(new TogglePedalCommand("a", "b"));
    d.run(new TogglePedalCommand("b", "d"));
    expect(pedals(d.score)).toBe("down@a up@b down@b up@d");
    expect(d.run(new PedalSignCommand("b")).made).toBe("bounce");
    expect(pedals(d.score)).toBe("down@a bounce@b up@d");
    d.undo();
    expect(pedals(d.score)).toBe("down@a up@b down@b up@d");
  });

  it("a rest takes a sign too (a release printed in a silence), and an id that is no event is refused", () => {
    const d = open(doc([`<note xml:id="a" pname="c" oct="5" dur="2"/><rest xml:id="r" dur="2"/>`]));
    d.run(new PedalSignCommand("r"));
    expect(pedals(d.score)).toBe("down@r");
    expect(() => d.run(new PedalSignCommand("nope"))).toThrow(/pedal target not found/);
  });
});

describe("the pedal key on a run, where a change stands at one of its ends", () => {
  const changed = () => {
    const d = open(doc([FOUR]));
    d.run(new TogglePedalCommand("a", "b"));
    d.run(new TogglePedalCommand("b", "d"));
    d.run(new PedalSignCommand("b")); // down@a bounce@b up@d
    return d;
  };

  it("the first pedal taken away: its Ped. goes, and the change is a Ped. again — the second pedal is whole", () => {
    const d = changed();
    d.run(new TogglePedalCommand("a", "b"));
    expect(pedals(d.score)).toBe("down@b up@d");
    d.undo();
    expect(pedals(d.score)).toBe("down@a bounce@b up@d");
  });

  it("the second pedal taken away: its release goes, and the change is the first one's release again", () => {
    const d = changed();
    d.run(new TogglePedalCommand("b", "d"));
    expect(pedals(d.score)).toBe("down@a up@b");
    d.undo();
    expect(pedals(d.score)).toBe("down@a bounce@b up@d");
  });

  it("a Ped. that stands alone at the run's first note gets its release at the last — the key writes what is missing", () => {
    const d = open(doc([FOUR]));
    d.run(new PedalSignCommand("a"));
    const lone = d.snapshot();
    d.run(new TogglePedalCommand("a", "c"));
    expect(pedals(d.score)).toBe("down@a up@c");
    d.run(new TogglePedalCommand("a", "c")); // …and now it stands: the same selection takes it away, both ends
    expect(pedals(d.score)).toBe("");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(lone);
  });
});

/**
 * A slur or a tie that is open at one end: OUT of a note to its measure's
 * barline (the arc that leaves a first ending for the repeat), or IN to a
 * note from the barline (the arc that arrives in a second ending). The
 * true link — a tie from before the first ending to the note in the
 * second — was rendered: Verovio draws it as one arc across the whole
 * first ending.
 */
describe("an open slur, an open tie: out to the barline → in from the barline → none", () => {
  const arcs = (score: CoreScore, tag: string, m = 0) => marks(score, tag, ["startid", "tstamp2", "tstamp", "endid", "staff"], m);

  it("the slur's three presses: one element, anchored on the note and on a beat, and the file back to the byte", () => {
    const d = open(doc([FOUR]));
    const opened = d.snapshot();
    expect(d.run(new OpenArcCommand("c", "slur")).made).toBe("out");
    expect(arcs(d.score, "slur")).toEqual(["startid=#c tstamp2=0m+5 tstamp=- endid=- staff=1"]);
    const out = d.snapshot();
    expect(d.run(new OpenArcCommand("c", "slur")).made).toBe("in");
    expect(arcs(d.score, "slur")).toEqual(["startid=- tstamp2=- tstamp=0 endid=#c staff=1"]);
    expect(d.run(new OpenArcCommand("c", "slur")).made).toBeNull();
    expect(d.snapshot()).toBe(opened);
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(out);
    d.redo();
    expect(arcs(d.score, "slur")).toEqual(["startid=- tstamp2=- tstamp=0 endid=#c staff=1"]);
  });

  it("a tie on a chord is one tie for each of its notes; a slur is one, on the chord", () => {
    const d = open(doc([`<note xml:id="a" pname="c" oct="5" dur="2"/><chord xml:id="ch" dur="2"><note xml:id="x" pname="e" oct="4"/><note xml:id="y" pname="g" oct="4"/></chord>`]));
    d.run(new OpenArcCommand("ch", "tie"));
    expect(arcs(d.score, "tie")).toEqual(["startid=#x tstamp2=0m+5 tstamp=- endid=- staff=1", "startid=#y tstamp2=0m+5 tstamp=- endid=- staff=1"]);
    d.run(new OpenArcCommand("ch", "slur"));
    expect(arcs(d.score, "slur")).toEqual(["startid=#ch tstamp2=0m+5 tstamp=- endid=- staff=1"]);
    d.run(new OpenArcCommand("ch", "tie")); // in: both again
    expect(arcs(d.score, "tie")).toEqual(["startid=- tstamp2=- tstamp=0 endid=#x staff=1", "startid=- tstamp2=- tstamp=0 endid=#y staff=1"]);
    expect(arcs(d.score, "slur")).toHaveLength(1); // the slur is its own: the tie's cycle does not touch it
  });

  it("the barline's beat is counted from what the measure HOLDS: 6/8, a 5/8 ending, a pickup of one eighth", () => {
    const eighths = (n: number, p: string) => Array.from({ length: n }, (_, i) => `<note xml:id="${p}${i}" pname="c" oct="5" dur="8"/>`).join("");
    const d = open(doc([eighths(6, "f"), eighths(5, "s"), eighths(1, "u")], [6, 8]));
    d.run(new OpenArcCommand("f5", "slur"));
    d.run(new OpenArcCommand("s2", "slur"));
    d.run(new OpenArcCommand("u0", "tie"));
    expect(arcs(d.score, "slur", 0)[0]).toMatch(/tstamp2=0m\+7 /);
    expect(arcs(d.score, "slur", 1)[0]).toMatch(/tstamp2=0m\+6 /);
    expect(arcs(d.score, "tie", 2)[0]).toMatch(/tstamp2=0m\+2 /);
  });

  it("…and from the longest voice, where the note's own voice stops short", () => {
    const d = open(doc([FOUR]).replace("</layer></staff>", `</layer><layer n="2"><note xml:id="low" pname="c" oct="4" dur="2"/></layer></staff>`));
    d.run(new OpenArcCommand("low", "tie"));
    expect(arcs(d.score, "tie")[0]).toMatch(/startid=#low tstamp2=0m\+5 /);
  });

  it("refused on a rest, and nothing changes", () => {
    const d = open(doc([`<note xml:id="a" pname="c" oct="5" dur="2"/><rest xml:id="r" dur="2"/>`]));
    const before = d.snapshot();
    expect(() => d.run(new OpenArcCommand("r", "slur"))).toThrow(/an open slur leaves a note, or arrives at one/);
    expect(d.snapshot()).toBe(before);
  });

  it("a tile draws the arc once — and the tile after it draws none of it", () => {
    const d = open(doc([FOUR, FOUR.replace(/xml:id="/g, 'xml:id="n')]));
    d.run(new OpenArcCommand("nc", "tie"));
    d.run(new OpenArcCommand("nc", "tie")); // in, on a note of measure 2
    d.run(new OpenArcCommand("d", "slur")); // out, on the last note of measure 1
    const tile = (m: number) => synthesizeTile(d.score, resolveContexts(d.score), m).xml;
    expect(tile(1).match(/<tie\b/g)).toHaveLength(1);
    expect(tile(1)).toMatch(/<tie\b[^>]*tstamp="0"[^>]*endid="#nc"|<tie\b[^>]*endid="#nc"[^>]*tstamp="0"/);
    expect(tile(1)).not.toMatch(/<slur\b/); // the slur that leaves measure 1 does not arrive in measure 2
    expect(tile(0).match(/<slur\b/g)).toHaveLength(1);
    expect(tile(0)).not.toMatch(/<tie\b/);
  });

  it("an open tie is no link: the same pitch after the barline keeps the accidental the print gives it", () => {
    const d = open(doc([`<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="f" oct="5" dur="2" accid="s"/>`, `<note xml:id="c" pname="f" oct="5" dur="2" accid="s"/><note xml:id="e" pname="g" oct="5" dur="2"/>`]));
    const stack = new CommandStack();
    const run = (cmd: Command) => stack.execute(d.ctx(), new WithGesturalAccidentals(new WithNothingStranded(cmd)));
    const accid = (id: string) => d.ctx().index.byId.get(id) && serialize(d.score.scoreEl).match(new RegExp(`<note xml:id="${id}"[^>]*>`))![0];
    const before = accid("c");
    run(new OpenArcCommand("b", "tie"));
    expect(accid("c")).toBe(before);
    run(new OpenArcCommand("c", "tie"));
    run(new OpenArcCommand("c", "tie")); // in, on the note after the barline
    expect(accid("c")).toBe(before);
  });

  it("the arc goes with its note: the note deleted, no slur and no tie is left naming nothing", () => {
    const d = open(doc([FOUR]));
    d.run(new OpenArcCommand("d", "slur"));
    d.run(new OpenArcCommand("d", "tie"));
    d.run(new DeleteToRestsCommand(["d"]));
    expect(arcs(d.score, "slur")).toEqual([]);
    expect(arcs(d.score, "tie")).toEqual([]);
    d.undo();
    expect(arcs(d.score, "slur")).toHaveLength(1);
    expect(arcs(d.score, "tie")).toHaveLength(1);
  });
});

/**
 * A hairpin under ONE note (65 times in the campaign, 19 pieces): it ends
 * where the note ends — by time, there being no second note. A swell is
 * two, and its second half names no note (swell.ts).
 */
describe("a hairpin under one note, and the swell", () => {
  const HALVES = `<note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/>`;
  const hp = (score: CoreScore, m = 0) => marks(score, "hairpin", ["form", "startid", "tstamp", "tstamp2", "staff"], m).map((x) => x.replace(/\b\w+=/g, "")).join(" | ");

  it("a crescendo from the note to where it ends; the same again takes it off; another form replaces it", () => {
    const d = open(doc([HALVES]));
    const opened = d.snapshot();
    expect(d.run(new HairpinAloneCommand("b", "cres")).made).toBe("set");
    expect(hp(d.score)).toBe("cres #b - 0m+5 1");
    expect(d.run(new HairpinAloneCommand("b", "dim")).made).toBe("changed");
    expect(hp(d.score)).toBe("dim #b - 0m+5 1");
    expect(d.run(new HairpinAloneCommand("b", "dim")).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    d.undo();
    expect(hp(d.score)).toBe("dim #b - 0m+5 1");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(opened);
    d.redo();
    expect(hp(d.score)).toBe("cres #b - 0m+5 1");
  });

  it("a swell: a crescendo to the note's middle and a decrescendo from there to its end", () => {
    const d = open(doc([HALVES]));
    d.run(new HairpinAloneCommand("a", "swell"));
    expect(hp(d.score)).toBe("cres #a - 0m+2 1 | dim - 2 0m+3 1");
    expect(hairpinAloneOf(d.score.measures[0]!, "a")?.form).toBe("swell");
    expect(d.run(new HairpinAloneCommand("a", "cres")).made).toBe("changed"); // both halves go for the one
    expect(hp(d.score)).toBe("cres #a - 0m+3 1");
  });

  it("the beats are the meter's: a dotted quarter in 6/8 is three eighths, and its swell turns after one and a half", () => {
    const d = open(doc([`<note xml:id="a" pname="c" oct="5" dur="4" dots="1"/><note xml:id="b" pname="d" oct="5" dur="4" dots="1"/>`], [6, 8]));
    d.run(new HairpinAloneCommand("b", "swell"));
    expect(hp(d.score)).toBe("cres #b - 0m+5.5 1 | dim - 5.5 0m+7 1");
  });

  it("a whole-measure rest has no written length: refused, and nothing changes", () => {
    const d = open(doc([`<mRest xml:id="r"/>`]));
    const before = d.snapshot();
    expect(() => d.run(new HairpinAloneCommand("r", "cres"))).toThrow(/needs a note, a chord or a rest with a written length/);
    expect(d.snapshot()).toBe(before);
  });

  it("the flip key turns a swell over whole", () => {
    const d = open(doc([HALVES]));
    d.run(new HairpinAloneCommand("a", "swell"));
    d.run(new FlipPlaceCommand("a"));
    expect(marks(d.score, "hairpin", ["form", "place"])).toEqual(["form=cres place=above", "form=dim place=above"]);
    expect(hairpinAloneOf(d.score.measures[0]!, "a")?.form).toBe("swell");
  });

  it("the note deleted: the swell stays at its moment, whole, on the rest that took the note's place — and the grid's write takes it off there", () => {
    const d = open(doc([HALVES]));
    d.run(new HairpinAloneCommand("a", "swell"));
    d.run(new DeleteToRestsCommand(["a"]));
    const rest = d.ctx().index.eventsAt(0, 1, 1)[0]!;
    expect(hairpinAloneOf(d.score.measures[0]!, rest)?.form).toBe("swell");
    expect(d.run(new HairpinAloneCommand(rest, "swell")).made).toBe("removed");
    expect(hp(d.score)).toBe("");
  });

  it("the note merged into the one before it — nothing starts at its moment any more: the swell goes, whole, and undo brings both halves back", () => {
    const d = open(doc([FOUR.replace('pname="d"', 'pname="c"')])); // a and b of one pitch: they merge
    d.run(new HairpinAloneCommand("b", "swell"));
    const withSwell = d.snapshot();
    d.run(new MergeEventsCommand("a", frac(1, 1)));
    expect(d.ctx().index.byId.has("b")).toBe(false);
    expect(hp(d.score)).toBe("");
    d.undo();
    expect(d.snapshot()).toBe(withSwell);
  });

  it("a voice removed takes its swell whole — no half is left with nothing under it", () => {
    const d = open(doc([HALVES]).replace("</layer></staff>", `</layer><layer n="2"><note xml:id="low" pname="c" oct="4" dur="1"/></layer></staff>`));
    d.run(new HairpinAloneCommand("low", "swell"));
    d.run(new HairpinAloneCommand("a", "cres"));
    d.run(new RemoveVoiceCommand(1, 2));
    expect(hp(d.score)).toBe("cres #a - 0m+3 1");
    d.undo();
    expect(hairpinAloneOf(d.score.measures[0]!, "low")?.form).toBe("swell");
  });

  it("two voices of one staff swelling over the same beats: each has its own two halves", () => {
    const d = open(doc([HALVES]).replace("</layer></staff>", `</layer><layer n="2"><note xml:id="low" pname="c" oct="4" dur="2"/><rest xml:id="lr" dur="2"/></layer></staff>`));
    d.run(new HairpinAloneCommand("a", "swell"));
    d.run(new HairpinAloneCommand("low", "swell"));
    expect(marks(d.score, "hairpin", ["form"])).toHaveLength(4);
    d.run(new HairpinAloneCommand("a", "swell")); // the upper one off
    expect(hairpinAloneOf(d.score.measures[0]!, "low")?.form).toBe("swell");
    expect(hairpinAloneOf(d.score.measures[0]!, "a")).toBeNull();
  });

  it("a measure duplicated, and a measure copied and pasted: the copy has the swell whole, on its own note", () => {
    const d = open(doc([HALVES, `<mRest xml:id="r2"/>`]));
    d.run(new HairpinAloneCommand("a", "swell"));
    const frag = copyBlock(d.score, resolveContexts(d.score), { measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 1 })!;
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 1));
    const pasted = d.ctx().index.eventsAt(1, 1, 1)[0]!;
    expect(pasted).not.toBe("a");
    expect(hairpinAloneOf(d.score.measures[1]!, pasted)?.form).toBe("swell");
    // pasting over it again takes the old one whole and leaves the new one whole: two hairpins, not three
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 1));
    expect(marks(d.score, "hairpin", ["form"], 1)).toEqual(["form=cres", "form=dim"]);
    d.run(new DuplicateMeasuresCommand(0, 1));
    const copy = d.ctx().index.eventsAt(1, 1, 1)[0]!;
    expect(hairpinAloneOf(d.score.measures[1]!, copy)?.form).toBe("swell");
    expect(hairpinAloneOf(d.score.measures[0]!, "a")?.form).toBe("swell");
  });

  it("the pen's eraser does not take a hairpin at all (it removes the marks that stand on one note by themselves): it cannot leave half a swell", () => {
    const d = open(doc([HALVES]));
    d.run(new HairpinAloneCommand("a", "swell"));
    const withSwell = d.snapshot();
    for (const el of childElements(d.score.measures[0]!).filter((c) => c.tag === "hairpin")) {
      expect(() => d.run(new RemoveControlCommand(el.attrs["xml:id"]!))).toThrow(/hairpin is not a mark that can be removed on its own/);
    }
    expect(d.snapshot()).toBe(withSwell);
  });

  it("an ossia swapped in sets the measure's swell aside WHOLE with its text, and gives it back whole", () => {
    const d = open(doc([HALVES]));
    d.run(new HairpinAloneCommand("a", "swell"));
    d.run(new MakeOssiaCommand(0, 1));
    const saved = () => withOssias(d.score, () => serialize(d.score.scoreEl));
    const before = saved();
    d.run(new SwapOssiaCommand(0, 1)); // the copy is the measure's text now: it has no swell, and none is left behind
    expect(hp(d.score)).toBe("");
    expect(saved().match(/<hairpin\b/g)).toHaveLength(2); // both halves are in the file, with the text set aside
    d.run(new SwapOssiaCommand(0, 1));
    expect(hairpinAloneOf(d.score.measures[0]!, "a")?.form).toBe("swell");
    expect(saved()).toBe(before);
  });

  it("it never leaves its measure: its own tile draws it, the next draws none of it", () => {
    const d = open(doc([HALVES, HALVES.replace(/xml:id="/g, 'xml:id="n')]));
    d.run(new HairpinAloneCommand("b", "swell"));
    const tile = (m: number) => synthesizeTile(d.score, resolveContexts(d.score), m).xml;
    expect(tile(0).match(/<hairpin\b/g)).toHaveLength(2);
    expect(tile(1)).not.toMatch(/<hairpin\b/);
  });
});

/**
 * These marks live in pickups and short endings, and the guide has the
 * notes entered first and the measure cut afterwards (alt+c). A mark
 * that stands on a beat has to follow the measure's time when it is cut.
 */
describe("marks placed by a beat follow a measure that is cut short, and filled out again", () => {
  const cut = (m: number) => new ShortMeasureCommand(m, () => frac(1, 1));
  const beatsOf = (score: CoreScore, m = 0): string =>
    childElements(score.measures[m]!).filter((c) => c.tag !== "staff").map((c) => `${c.tag}${c.attrs["form"] ? ":" + c.attrs["form"] : ""} ${c.attrs["tstamp"] ?? "-"}→${c.attrs["tstamp2"] ?? "-"}`).join(" | ");

  it("a pickup: the swell written on the upbeat BEFORE the cut is still the upbeat's swell after it — and after the measure is filled out again", () => {
    const d = open(doc([`<rest xml:id="r1" dur="2"/><rest xml:id="r2" dur="4"/><note xml:id="u" pname="g" oct="4" dur="4"/>`, FOUR]));
    d.run(new HairpinAloneCommand("u", "swell"));
    d.run(new OpenArcCommand("u", "tie"));
    d.run(new OpenArcCommand("u", "slur"));
    d.run(new OpenArcCommand("u", "slur")); // in, from the barline: tstamp 0
    const full = d.snapshot();
    expect(beatsOf(d.score)).toBe("hairpin:cres -→0m+4.5 | hairpin:dim 4.5→0m+5 | tie -→0m+5 | slur 0→-");
    expect(d.run(cut(0)).made).toBe("pickup");
    expect(beatsOf(d.score)).toBe("hairpin:cres -→0m+1.5 | hairpin:dim 1.5→0m+2 | tie -→0m+2 | slur 0→-");
    expect(hairpinAloneOf(d.score.measures[0]!, "u")?.form).toBe("swell");
    expect(d.run(cut(0)).made).toBe("full"); // the first measure is filled at its start
    expect(beatsOf(d.score)).toBe("hairpin:cres -→0m+4.5 | hairpin:dim 4.5→0m+5 | tie -→0m+5 | slur 0→-");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(full);
  });

  it("a short close: the arc out of the last note and the fermata over the barline stand on the barline, and go where it goes", () => {
    const d = open(doc([FOUR, `<note xml:id="x" pname="c" oct="5" dur="2"/><rest xml:id="r" dur="2"/>`]));
    d.run(new OpenArcCommand("x", "slur"));
    d.run(new HairpinAloneCommand("x", "cres")); // to beat 3, where the note ends: inside the measure either way
    const before = d.snapshot();
    expect(beatsOf(d.score, 1)).toBe("slur -→0m+5 | hairpin:cres -→0m+3");
    expect(d.run(cut(1)).made).toBe("close");
    expect(beatsOf(d.score, 1)).toBe("slur -→0m+3 | hairpin:cres -→0m+3");
    // the fermata over the barline, written on the short measure, is found by its key after the measure is filled out
    d.run(new BarlineFermataCommand("x"));
    expect(beatsOf(d.score, 1)).toBe("slur -→0m+3 | hairpin:cres -→0m+3 | fermata 3→-");
    expect(d.run(cut(1)).made).toBe("full");
    // the barline is at beat 5 again: the slur and the fermata are on it; the hairpin under the note ends where the note does
    expect(beatsOf(d.score, 1)).toBe("slur -→0m+5 | hairpin:cres -→0m+3 | fermata 5→-");
    d.undo(); d.undo(); d.undo();
    expect(d.snapshot()).toBe(before);
  });
});

/**
 * Where a pedal sign is drawn (the campaign, three pieces): entered on a
 * right-hand note — where it sits in time — it was drawn under the upper
 * staff; the print has every pedal sign under the left hand's.
 */
describe("a pedal sign stands under the lower staff of a brace, whichever hand's note it is written on", () => {
  const PIANO = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${FOUR}</layer></staff><staff n="2"><layer n="1"><note xml:id="l" pname="c" oct="3" dur="1"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><mRest xml:id="r1"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="r2"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const where = (score: CoreScore, m = 0) => marks(score, "pedal", ["dir", "staff"], m).map((x) => x.replace(/\w+=/g, "")).join(" | ");

  it("one sign, and a run: written on right-hand notes, drawn under the left hand's staff", () => {
    const d = open(PIANO);
    d.run(new PedalSignCommand("a"));
    d.run(new TogglePedalCommand("b", "d"));
    expect(where(d.score)).toBe("down 2 | down 2 | up 2");
  });

  it("on one staff alone, and on the lower staff itself, it is that staff's", () => {
    const d = open(doc([FOUR]));
    d.run(new PedalSignCommand("a"));
    expect(where(d.score)).toBe("down 1");
    const p = open(PIANO);
    p.run(new PedalSignCommand("l"));
    expect(where(p.score)).toBe("down 2");
  });

  it("an edit does not move it back: the note retyped, the measure copied and pasted, the sign is still under the lower staff", () => {
    const d = open(PIANO);
    d.run(new PedalSignCommand("a"));
    d.run(new ReplaceEntryCommand("a", { kind: "note", pname: "e", oct: 5, dur: "4" }, frac(1, 1)));
    expect(where(d.score)).toBe("down 2");
    const frag = copyBlock(d.score, resolveContexts(d.score), { measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 1 })!;
    d.run(new PasteReplaceMeasuresCommand(frag, 1, 1));
    expect(where(d.score, 1)).toBe("down 2");
  });

  it("the lower staff removed: the sign goes to its note's staff, it is not thrown away — and undo puts it back under the lower one", () => {
    const d = open(PIANO);
    d.run(new PedalSignCommand("a"));
    const before = d.snapshot();
    d.run(new RemoveStaffCommand(2));
    expect(where(d.score)).toBe("down 1");
    d.undo();
    expect(d.snapshot()).toBe(before);
  });
});

describe("a grace note takes no time", () => {
  it("the beats of a measure that has one are the beats of its notes: the hairpin's end, the arc's barline", () => {
    const d = open(doc([`<note xml:id="g" grace="unacc" pname="b" oct="4" dur="8"/><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/>`]));
    d.run(new HairpinAloneCommand("b", "cres"));
    d.run(new OpenArcCommand("b", "slur"));
    expect(marks(d.score, "hairpin", ["tstamp2"])).toEqual(["tstamp2=0m+5"]);
    expect(marks(d.score, "slur", ["tstamp2"])).toEqual(["tstamp2=0m+5"]);
    expect(() => d.run(new HairpinAloneCommand("g", "cres"))).toThrow(/a written length/);
  });
});

/** "cresc. - - -": a direction's dashed line to a later note (the campaign: 4 times, 3 pieces). */
describe("a direction's dashed line", () => {
  const dirs = (score: CoreScore, m = 0) => childElements(score.measures[m]!).filter((c) => c.tag === "dir" || c.tag === "tempo").map((c) => `${c.tag} "${c.children.join("")}" ${c.attrs["startid"] ?? "-"}→${c.attrs["endid"] ?? "-"}${c.attrs["extender"] === "true" ? " dashed" : ""}`).join(" | ");
  const two = () => open(doc([FOUR, FOUR.replace(/xml:id="/g, 'xml:id="n')]));

  it("the words first, then a selection from their note to where the line ends: set, moved to another end, taken away — the file back to the byte", () => {
    const d = two();
    d.run(new SetWordsCommand("b", "cresc.", "direction"));
    const words = d.snapshot();
    expect(d.run(new DirExtenderCommand("b", "nc")).made).toBe("set");
    expect(dirs(d.score)).toBe('dir "cresc." #b→#nc dashed');
    expect(d.run(new DirExtenderCommand("nd", "b")).made).toBe("moved"); // either order of ends
    expect(dirs(d.score)).toBe('dir "cresc." #b→#nd dashed');
    expect(d.run(new DirExtenderCommand("b", "nd")).made).toBe("removed");
    expect(d.snapshot()).toBe(words);
    d.undo();
    expect(dirs(d.score)).toBe('dir "cresc." #b→#nd dashed');
  });

  it("the tile it starts in draws the words and the line to its edge; the tile it ends in, the line alone — the words are printed once", () => {
    const d = two();
    d.run(new SetWordsCommand("b", "cresc.", "direction"));
    d.run(new DirExtenderCommand("b", "nc"));
    const tile = (m: number) => synthesizeTile(d.score, resolveContexts(d.score), m).xml;
    expect(tile(0)).toMatch(/<dir\b[^>]*extender="true"[^>]*>cresc\.<\/dir>/);
    expect(tile(0)).toMatch(/<dir\b[^>]*tstamp2="0m\+5"/); // to the tile's edge: its end note is not in it
    expect(tile(0)).not.toMatch(/endid="#nc"/);
    expect(tile(1)).toMatch(/<dir\b[^>]*endid="#nc"[^>]*\/>|<dir\b[^>]*endid="#nc"[^>]*><\/dir>/);
    expect(tile(1)).not.toMatch(/cresc/);
    d.run(new DirExtenderCommand("b", "nc")); // taken away: the second tile has nothing of it
    expect(tile(1)).not.toMatch(/<dir\b/);
  });

  it("the words changed keep their line; the words cleared take it with them, and the tile after has nothing of it", () => {
    const d = two();
    d.run(new SetWordsCommand("b", "cresc.", "direction"));
    d.run(new DirExtenderCommand("b", "nc"));
    d.run(new SetWordsCommand("b", "dim.", "direction"));
    expect(dirs(d.score)).toBe('dir "dim." #b→#nc dashed');
    d.run(new SetWordsCommand("b", "", "direction"));
    expect(dirs(d.score)).toBe("");
    expect(synthesizeTile(d.score, resolveContexts(d.score), 1).xml).not.toMatch(/<dir\b/);
  });

  it("the note the line ends on goes with nothing in its place: the line goes, the words stay", () => {
    const d = open(doc([FOUR.replace('pname="f"', 'pname="e"')])); // c and d of one pitch: they merge
    d.run(new SetWordsCommand("a", "cresc.", "direction"));
    d.run(new DirExtenderCommand("a", "d"));
    d.run(new MergeEventsCommand("c", frac(1, 1)));
    expect(d.ctx().index.byId.has("d")).toBe(false);
    expect(dirs(d.score)).toBe('dir "cresc." #a→-');
    d.undo();
    expect(dirs(d.score)).toBe('dir "cresc." #a→#d dashed');
  });

  it("the measure the line ends in is deleted: the words stay on their note, and the line — which has nowhere to end — goes", () => {
    const d = two();
    d.run(new SetWordsCommand("b", "cresc.", "direction"));
    d.run(new DirExtenderCommand("b", "nc"));
    const before = d.snapshot();
    d.run(new DeleteMeasuresCommand(1, 1));
    expect(dirs(d.score)).toBe('dir "cresc." #b→-');
    d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("refused with no direction on the first note — and for a tempo word, whose line the engraver does not draw", () => {
    const d = two();
    const before = d.snapshot();
    expect(() => d.run(new DirExtenderCommand("b", "nc"))).toThrow(/no direction on the first selected note/);
    expect(() => d.run(new DirExtenderCommand("b", "b"))).toThrow(/to a LATER note/);
    expect(d.snapshot()).toBe(before);
    d.run(new SetWordsCommand("b", "Etwas langsamer.", "tempo"));
    expect(() => d.run(new DirExtenderCommand("b", "nc"))).toThrow(/a tempo word's dashed line is not drawn/);
  });
});

// The second round, 2026-12-02 (Concone: 44 places, 14 lessons). An end inside a note is written by TIME — at the
// beat the note's middle falls on — and the other end keeps its note. Each form was rendered in Verovio, in
// one-measure tiles and in a slice of three, before it was written.
describe("a hairpin that starts or ends at the middle of a note", () => {
  // m1: a whole note. m2: two halves. m3: two halves.
  const WHOLE = `<note xml:id="a" pname="e" oct="5" dur="1"/>`;
  const two = (x: string, y: string) => `<note xml:id="${x}" pname="e" oct="5" dur="2"/><note xml:id="${y}" pname="d" oct="5" dur="2"/>`;
  const three = () => open(doc([WHOLE, two("b", "c"), two("d", "e")]));
  const hp = (score: CoreScore, m = 0) => marks(score, "hairpin", ["form", "startid", "tstamp", "endid", "tstamp2"], m).map((x) => x.replace(/\b\w+=/g, "")).join(" | ");
  const tileHairpins = (score: CoreScore, m: number) => (synthesizeTile(score, resolveContexts(score), m).xml.match(/<hairpin [^>]*>/g) ?? []).map((h) => h.replace(/\s(xml:id|staff)="[^"]*"/g, "").replace(/^<hairpin\s+|\/>$/g, "").trim());

  it("from the middle: the hairpin that starts on the note starts at the beat its middle falls on — the same again puts it back, to the byte", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new CycleHairpinCommand("a", "c")); // a decrescendo
    const onTheNote = d.snapshot();
    expect(hp(d.score)).toBe("dim #a - #c -");
    expect(midBeat(d.score, d.ctx().index.byId.get("a")!)).toBe("3");
    expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "3", middle: true, next: "2" });
    expect(hp(d.score)).toBe("dim - 3 #c -");
    // the beat stands where the note's name stood: the file keeps its order
    expect(d.snapshot()).toBe(onTheNote.replace('startid="#a"', 'tstamp="3"'));
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get("a")!, "from")?.el.attrs["endid"]).toBe("#c");
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get("a")!, "to")).toBeNull();
    // the same again (2026-12-02, later): the beats of the measure inside the note, in the order they sound — then the note
    expect(insideBeats(d.score, d.ctx().index.byId.get("a")!)).toEqual(["3", "2", "4"]);
    expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "2", middle: false, next: "4" });
    expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "4", middle: false, next: null });
    expect(hp(d.score)).toBe("dim - 4 #c -");
    expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: null, middle: false, next: "3" });
    expect(d.snapshot()).toBe(onTheNote);
    d.undo();
    expect(hp(d.score)).toBe("dim - 4 #c -");
    d.undo(); d.undo(); d.undo();
    expect(d.snapshot()).toBe(onTheNote);
    d.redo();
    expect(hp(d.score)).toBe("dim - 3 #c -");
  });

  it("where inside: the middle first, then the measure's beats inside the note — a half has its middle and no more, a dotted half in 3/4 has 2.5, 2 and 3", () => {
    const d = three();
    const places = (id: string) => insideBeats(d.score, d.ctx().index.byId.get(id)!);
    expect([places("a"), places("b"), places("c")]).toEqual([["3", "2", "4"], ["2"], ["4"]]);
    const w = open(doc([`<note xml:id="h" pname="e" oct="5" dur="2" dots="1"/>`], [3, 4]));
    expect(insideBeats(w.score, w.ctx().index.byId.get("h")!)).toEqual(["2.5", "2", "3"]);
    const q = open(doc([`<note xml:id="q1" pname="e" oct="5" dur="4"/><note xml:id="q2" pname="e" oct="5" dur="4" dots="1"/><note xml:id="q3" pname="e" oct="5" dur="8"/><rest xml:id="q4" dur="4"/>`]));
    const at = (id: string) => insideBeats(q.score, q.ctx().index.byId.get(id)!);
    expect([at("q1"), at("q2"), at("q3"), at("q4")]).toEqual([["1.5"], ["2.75", "3"], ["3.75"], ["4.5"]]);
  });

  it("to the middle: the hairpin that ends on the note ends at the beat its middle falls on, a measure on — and back", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c")); // c: the second half of m2, its middle on beat 4
    const onTheNote = d.snapshot();
    expect(d.run(new HairpinMidCommand("c", "to")).made).toEqual({ beat: "4", middle: true, next: null });
    expect(hp(d.score)).toBe("cres #a - - 1m+4");
    expect(d.snapshot()).toBe(onTheNote.replace('endid="#c"', 'tstamp2="1m+4"'));
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get("c")!, "to")?.el.attrs["startid"]).toBe("#a");
    // a half note has its middle and no other place: the same again is the note, as it was before the beats
    expect(d.run(new HairpinMidCommand("c", "to")).made).toEqual({ beat: null, middle: false, next: "4" });
    expect(d.snapshot()).toBe(onTheNote);
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(onTheNote);
  });

  it("the turn inside a held note, as Concone prints it: the < ends at its middle and the > starts there", () => {
    const d = open(doc([two("p", "q"), WHOLE, two("d", "e")]));
    d.run(new CycleHairpinCommand("q", "a"));
    d.run(new CycleHairpinCommand("a", "d"));
    d.run(new CycleHairpinCommand("a", "d"));
    d.run(new HairpinMidCommand("a", "to"));
    d.run(new HairpinMidCommand("a", "from"));
    expect(hp(d.score, 0)).toBe("cres #q - - 1m+3");
    expect(hp(d.score, 1)).toBe("dim - 3 #d -");
    const ref = d.ctx().index.byId.get("a")!;
    expect([!!hairpinMidAt(d.score, ref, "from"), !!hairpinMidAt(d.score, ref, "to")]).toEqual([true, true]);
  });

  it("under one note: the hairpin stops at the note's middle — the same again runs it to the note's end; a swell turns there already", () => {
    const d = three();
    d.run(new HairpinAloneCommand("a", "cres"));
    expect(hp(d.score)).toBe("cres #a - - 0m+5");
    expect(d.run(new HairpinMidCommand("a", "to")).made?.beat).toBe("3");
    expect(hp(d.score)).toBe("cres #a - - 0m+3");
    expect(hairpinAloneOf(d.score.measures[0]!, "a")?.form).toBe("cres"); // the grid's < still takes it off
    // "the < is printed under the first beat of the dotted half only" (Concone): the same again, beat 2 — then 4, then the note's end
    expect(d.run(new HairpinMidCommand("a", "to")).made).toEqual({ beat: "2", middle: false, next: "4" });
    expect(hp(d.score)).toBe("cres #a - - 0m+2");
    d.run(new HairpinMidCommand("a", "to"));
    expect(hp(d.score)).toBe("cres #a - - 0m+4");
    expect(d.run(new HairpinMidCommand("a", "to")).made?.beat).toBeNull();
    expect(hp(d.score)).toBe("cres #a - - 0m+5");
    d.run(new HairpinAloneCommand("a", "swell"));
    expect(() => d.run(new HairpinMidCommand("a", "to"))).toThrow(/a swell turns at the middle of its note already/);
  });

  it("refuses what it cannot write, and changes nothing: no hairpin there, a swell, a note with no length", () => {
    const d = three();
    const empty = d.snapshot();
    expect(() => d.run(new HairpinMidCommand("a", "from"))).toThrow(/no hairpin starts on this note/);
    expect(() => d.run(new HairpinMidCommand("a", "to"))).toThrow(/no hairpin ends on this note/);
    expect(d.snapshot()).toBe(empty);
    d.run(new HairpinAloneCommand("a", "swell"));
    const swell = d.snapshot();
    expect(() => d.run(new HairpinMidCommand("a", "from"))).toThrow(/a swell turns at the middle of its note already/);
    expect(() => d.run(new HairpinMidCommand("a", "to"))).toThrow(/a swell turns at the middle of its note already/);
    expect(d.snapshot()).toBe(swell);
    const g = open(doc([`<note xml:id="g" pname="d" oct="5" dur="8" grace="unacc"/>${FOUR}`, FOUR.replace(/xml:id="(\w)"/g, 'xml:id="$1$1"')]));
    g.run(new CycleHairpinCommand("g", "aa"));
    expect(() => g.run(new HairpinMidCommand("g", "from"))).toThrow(/only a note, a chord or a rest with a written length has a middle/);
  });

  // The same day, later: "one end stays on a note" was the first build's refusal. By time at both ends the hairpin
  // names no note where a reader draws from — so it names its two notes in @plist, and is found by them.
  describe("both ends inside notes", () => {
    const full = (score: CoreScore, m = 0) => marks(score, "hairpin", ["form", "startid", "tstamp", "endid", "tstamp2", "plist"], m).map((x) => x.replace(/\b\w+=/g, "")).join(" | ");
    const both = () => {
      const d = three();
      d.run(new CycleHairpinCommand("a", "c"));
      d.run(new HairpinMidCommand("a", "from"));
      d.run(new HairpinMidCommand("c", "to"));
      return d;
    };

    it("the second end goes inside too: by time at both ends, and the two notes named — either order of the two cells writes the same hairpin", () => {
      const d = both();
      expect(full(d.score)).toBe("cres - 3 - 1m+4 #a #c");
      const ref = (id: string) => d.ctx().index.byId.get(id)!;
      expect([hairpinMidAt(d.score, ref("a"), "from")?.el, hairpinMidAt(d.score, ref("c"), "to")?.el].map((el) => el && insideOf(el))).toEqual([["a", "c"], ["a", "c"]]);
      expect([hairpinMidAt(d.score, ref("a"), "to"), hairpinMidAt(d.score, ref("c"), "from"), hairpinMidAt(d.score, ref("b"), "to")]).toEqual([null, null, null]);
      const other = three();
      other.run(new CycleHairpinCommand("a", "c"));
      other.run(new HairpinMidCommand("c", "to"));
      other.run(new HairpinMidCommand("a", "from"));
      expect(full(other.score)).toBe("cres - 3 - 1m+4 #a #c");
      // undone to the byte, one step each
      d.undo(); d.undo();
      expect(full(d.score)).toBe("cres #a - #c - -");
      d.redo(); d.redo();
      expect(full(d.score)).toBe("cres - 3 - 1m+4 #a #c");
    });

    it("each end goes on stepping, and comes back to its note: the hairpin names that note again, and the other end stays where it was", () => {
      const d = both();
      expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "2", middle: false, next: "4" });
      expect(full(d.score)).toBe("cres - 2 - 1m+4 #a #c");
      d.run(new HairpinMidCommand("a", "from"));
      expect(d.run(new HairpinMidCommand("a", "from")).made?.beat).toBeNull();
      expect(full(d.score)).toBe("cres #a - - 1m+4 -"); // as "to" alone writes it: no @plist
      d.run(new HairpinMidCommand("a", "from"));
      expect(full(d.score)).toBe("cres - 3 - 1m+4 #a #c");
      expect(d.run(new HairpinMidCommand("c", "to")).made?.beat).toBeNull(); // a half: its middle, then the note
      expect(full(d.score)).toBe("cres - 3 #c - -");
    });

    it("the hairpin key on its two notes finds it — a decrescendo, then gone, never a second over it — and the flip key turns it from the note it starts inside", () => {
      const d = both();
      d.run(new CycleHairpinCommand("a", "c"));
      expect(full(d.score)).toBe("dim - 3 - 1m+4 #a #c");
      expect(flippableAt(d.score, d.ctx().index, "a").map((f) => f.kind)).toContain("hairpin");
      d.run(new FlipPlaceCommand("a", "hairpin"));
      expect(marks(d.score, "hairpin", ["place"])).toEqual(["place=above"]);
      d.undo();
      d.run(new CycleHairpinCommand("a", "c"));
      expect(full(d.score)).toBe("");
      d.undo();
      expect(full(d.score)).toBe("dim - 3 - 1m+4 #a #c");
    });

    it("inside ONE note: the grid's hairpin with both ends moved in — bounded by each other, lit and taken off by the grid's cell", () => {
      const d = three();
      d.run(new HairpinAloneCommand("a", "dim"));
      expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "3", middle: true, next: "2" });
      expect(full(d.score)).toBe("dim - 3 - 0m+5 #a");
      expect(hairpinAloneOf(d.score.measures[0]!, "a")).toMatchObject({ form: "dim" });
      // its end comes in: only the places after its start
      expect(d.run(new HairpinMidCommand("a", "to")).made).toEqual({ beat: "4", middle: false, next: null });
      expect(full(d.score)).toBe("dim - 3 - 0m+4 #a");
      // and its start now has only the places before its end
      expect(d.run(new HairpinMidCommand("a", "from")).made).toEqual({ beat: "2", middle: false, next: null });
      expect(full(d.score)).toBe("dim - 2 - 0m+4 #a");
      expect(d.run(new HairpinMidCommand("a", "to")).made?.beat).toBeNull(); // past its last place: to the note's end
      expect(full(d.score)).toBe("dim - 2 - 0m+5 #a");
      expect(d.run(new HairpinMidCommand("a", "from")).made?.beat).toBe("4"); // its end out of the way, the last place is open again
      expect(d.run(new HairpinMidCommand("a", "from")).made?.beat).toBeNull();
      expect(full(d.score)).toBe("dim #a - - 0m+5 -"); // the grid's own again
      d.run(new HairpinMidCommand("a", "from"));
      d.run(new HairpinAloneCommand("a", "dim")); // the cell it is lit under takes it off
      expect(full(d.score)).toBe("");
    });

    it("Concone's turn with BOTH hairpins by time is no swell: the < that ends inside the held note is still found there, and each is taken off by itself", () => {
      // p: a half, then the held half q. The < runs from p to the middle of q; the > lies inside q from its middle on.
      const d = open(doc([two("p", "q"), WHOLE]));
      d.run(new CycleHairpinCommand("p", "q"));
      d.run(new HairpinMidCommand("q", "to"));
      d.run(new HairpinAloneCommand("q", "dim"));
      d.run(new HairpinMidCommand("q", "from"));
      expect(full(d.score)).toBe("cres #p - - 0m+4 - | dim - 4 - 0m+5 #q");
      const m = d.score.measures[0]!;
      const [first, second] = childElements(m).filter((c) => c.tag === "hairpin");
      // the same shape a swell under p would have, but for the note the second one names
      expect(swellPartner(m, first!)).toBeNull();
      expect(hairpinAloneOf(m, "p")).toMatchObject({ form: "cres", els: [first] });
      expect(hairpinAloneOf(m, "q")).toMatchObject({ form: "dim", els: [second] });
      expect(hairpinMidAt(d.score, d.ctx().index.byId.get("q")!, "to")?.el).toBe(first);
      // the hairpin key on p–q changes the <, and writes no second one over it
      d.run(new CycleHairpinCommand("p", "q"));
      expect(full(d.score)).toBe("dim #p - - 0m+4 - | dim - 4 - 0m+5 #q");
      d.run(new CycleHairpinCommand("p", "q"));
      expect(full(d.score)).toBe("dim - 4 - 0m+5 #q");
      d.undo(); d.undo();
      // the > goes by the grid's cell on q, and the < stays
      d.run(new HairpinAloneCommand("q", "dim"));
      expect(full(d.score)).toBe("cres #p - - 0m+4 -");
    });

    it("a note under an end is deleted: the rest in its place is named, and the hairpin is found from it; the measure it ends in deleted, it goes", () => {
      const d = both();
      const before = d.snapshot();
      d.run(new DeleteToRestsCommand(["c"]));
      const rest = d.ctx().index.eventsAt(1, 1, 1)[1]!;
      expect(full(d.score)).toBe(`cres - 3 - 1m+4 #a #${rest}`);
      expect(hairpinMidAt(d.score, d.ctx().index.byId.get(rest)!, "to")).not.toBeNull();
      d.run(new CycleHairpinCommand("a", rest));
      d.run(new CycleHairpinCommand("a", rest));
      expect(full(d.score)).toBe("");
      d.undo(); d.undo(); d.undo();
      expect(d.snapshot()).toBe(before);
      d.run(new InsertMeasuresCommand(1, 1));
      expect(full(d.score)).toBe("cres - 3 - 2m+4 #a #c");
      d.undo();
      d.run(new DeleteMeasuresCommand(1, 1));
      expect(full(d.score)).toBe("");
      d.undo();
      expect(d.snapshot()).toBe(before);
    });

    it("copied with both its notes, under their copies' names — and left behind by a copy of one", () => {
      const d = both();
      const contexts = resolveContexts(d.score);
      expect(copyBlock(d.score, contexts, { measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 1 })!.controls).toHaveLength(0);
      expect(copyBlock(d.score, contexts, { measureFrom: 1, measureTo: 1, staffFrom: 1, staffTo: 1 })!.controls).toHaveLength(0);
      expect(copyBlock(d.score, contexts, { measureFrom: 0, measureTo: 1, staffFrom: 1, staffTo: 1 })!.controls.map((c) => c.el.attrs["plist"])).toEqual(["#a #c"]);
      d.run(new DuplicateMeasuresCommand(0, 2));
      const copy = marks(d.score, "hairpin", ["tstamp", "tstamp2", "plist"], 2)[0]!;
      const [a2, c2] = [d.ctx().index.eventsAt(2, 1, 1)[0]!, d.ctx().index.eventsAt(3, 1, 1)[1]!];
      expect(copy).toBe(`tstamp=3 tstamp2=1m+4 plist=#${a2} #${c2}`);
      expect(full(d.score)).toBe("cres - 3 - 1m+4 #a #c");
      // …and each is the one its own two notes' key reaches: the copy turned, the original as it was — no second one written over either
      d.run(new CycleHairpinCommand(a2, c2));
      expect([full(d.score, 0), marks(d.score, "hairpin", ["form", "plist"], 2)]).toEqual(["cres - 3 - 1m+4 #a #c", [`form=dim plist=#${a2} #${c2}`]]);
      d.run(new CycleHairpinCommand("a", "c"));
      expect([marks(d.score, "hairpin", ["form", "plist"], 0), marks(d.score, "hairpin", ["form", "plist"], 2)]).toEqual([["form=dim plist=#a #c"], [`form=dim plist=#${a2} #${c2}`]]);
      d.undo(); d.undo();
      d.undo();
      d.run(new DuplicateMeasuresCommand(0, 1)); // one of its notes: the copy has none, and the original still ends where it did
      expect([full(d.score, 0), full(d.score, 1)]).toEqual(["cres - 3 - 2m+4 #a #c", ""]);
    });

    it("pasted with both its notes: the paste's hairpin names the pasted notes, and their key reaches it", () => {
      const d = both();
      const frag = copyBlock(d.score, resolveContexts(d.score), { measureFrom: 0, measureTo: 1, staffFrom: 1, staffTo: 1 })!;
      d.run(new DuplicateMeasuresCommand(1, 2)); // room after the two: measures 2 and 3 to paste over
      expect(marks(d.score, "hairpin", ["plist"], 2)).toEqual([]);
      d.run(new PasteReplaceMeasuresCommand(frag, 2, 1));
      const [a2, c2] = [d.ctx().index.eventsAt(2, 1, 1)[0]!, d.ctx().index.eventsAt(3, 1, 1)[1]!];
      expect([a2, c2].some((id) => id === "a" || id === "c")).toBe(false);
      expect(marks(d.score, "hairpin", ["form", "tstamp", "tstamp2", "plist"], 2)).toEqual([`form=cres tstamp=3 tstamp2=1m+4 plist=#${a2} #${c2}`]);
      const ref = (id: string) => d.ctx().index.byId.get(id)!;
      expect([hairpinMidAt(d.score, ref(a2), "from"), hairpinMidAt(d.score, ref(c2), "to")].every((h) => h !== null)).toBe(true);
      d.run(new CycleHairpinCommand(a2, c2));
      expect([full(d.score, 0), marks(d.score, "hairpin", ["form"], 2)]).toEqual(["cres - 3 - 1m+4 #a #c", ["form=dim"]]);
    });

    it("two staves, each with a hairpin that ends by time at the same beat: each note's cell finds its own (found by the property pool)", () => {
      // the upper staff: a hairpin from a quarter to the middle of a half note (beat 4); the lower: both ends inside its two half notes
      const upper = `<note xml:id="u1" pname="c" oct="5" dur="4"/><note xml:id="u2" pname="d" oct="5" dur="4"/><note xml:id="u3" pname="e" oct="5" dur="2"/>`;
      const lower = `<note xml:id="l1" pname="c" oct="3" dur="2"/><note xml:id="l2" pname="d" oct="3" dur="2"/>`;
      const d = open(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${upper}</layer></staff><staff n="2"><layer n="1">${lower}</layer></staff></measure></section></score></mdiv></body></music></mei>`);
      d.run(new CycleHairpinCommand("l1", "l2"));
      d.run(new HairpinMidCommand("l1", "from"));
      d.run(new HairpinMidCommand("l2", "to"));
      d.run(new CycleHairpinCommand("u2", "u3")); // the upper staff's is written first in the measure's order below only if it came first: here it comes second…
      d.run(new HairpinMidCommand("u3", "to"));
      const ref = (id: string) => d.ctx().index.byId.get(id)!;
      const staffOf = (id: string, end: "from" | "to") => hairpinMidAt(d.score, ref(id), end)?.el.attrs["staff"] ?? null;
      expect([staffOf("u3", "to"), staffOf("l2", "to"), staffOf("l1", "from")]).toEqual(["1", "2", "2"]);
      // …and the other order in the file: the upper staff's hairpin first among the measure's marks, as the pool had it
      const m = d.score.measures[0]!;
      const pins = m.children.filter((c): c is CoreElement => typeof c !== "string" && c.tag === "hairpin");
      expect(pins.map((h) => h.attrs["staff"])).toEqual(["2", "1"]);
      m.children = [...m.children.filter((c) => !pins.includes(c as CoreElement)), pins[1]!, pins[0]!];
      expect([staffOf("u3", "to"), staffOf("l2", "to"), staffOf("l1", "from")]).toEqual(["1", "2", "2"]);
      // the hairpin key on the lower staff's two notes turns the lower staff's, and leaves the upper one
      d.run(new CycleHairpinCommand("l1", "l2"));
      expect(marks(d.score, "hairpin", ["staff", "form"]).sort()).toEqual(["staff=1 form=cres", "staff=2 form=dim"]);
    });

    it("inside ONE note, duplicated: the copy's hairpin names the copy's note, and the grid's cell under that note takes it off", () => {
      const d = three();
      d.run(new HairpinAloneCommand("a", "cres"));
      d.run(new HairpinMidCommand("a", "from"));
      d.run(new HairpinMidCommand("a", "to"));
      const one = marks(d.score, "hairpin", ["form", "tstamp", "tstamp2", "plist"], 0);
      expect(one).toHaveLength(1);
      expect(one[0]).toMatch(/plist=#a$/);
      d.run(new DuplicateMeasuresCommand(0, 1));
      const a2 = d.ctx().index.eventsAt(1, 1, 1)[0]!;
      expect(marks(d.score, "hairpin", ["form", "tstamp", "tstamp2", "plist"], 1)).toEqual([one[0]!.replace("#a", `#${a2}`)]);
      expect(hairpinAloneOf(d.score.measures[1]!, a2)?.form).toBe("cres");
      expect(d.run(new HairpinAloneCommand(a2, "cres")).made).toBe("removed");
      expect([marks(d.score, "hairpin", ["form"], 0), marks(d.score, "hairpin", ["form"], 1)]).toEqual([["form=cres"], []]);
    });
  });

  it("a note a hairpin names is made a chord afterwards: the chord is the event, and the keys still find the hairpin (found by the property pool)", () => {
    // by time at both ends: named in @plist
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("a", "from"));
    d.run(new HairpinMidCommand("c", "to"));
    d.run(new AddChordNoteCommand("a", "c", 5));
    const chord = d.ctx().index.eventsAt(0, 1, 1)[0]!;
    expect(chord).not.toBe("a");
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get(chord)!, "from")).not.toBeNull();
    d.run(new CycleHairpinCommand(chord, "c"));
    expect(marks(d.score, "hairpin", ["form", "plist"])).toEqual(["form=dim plist=#a #c"]);
    d.run(new CycleHairpinCommand(chord, "c"));
    expect(marks(d.score, "hairpin", ["form"])).toEqual([]);
    // on its two notes: the key wrote a second hairpin over such a one until this day
    const e = three();
    e.run(new CycleHairpinCommand("a", "c"));
    e.run(new AddChordNoteCommand("a", "c", 5));
    const ch = e.ctx().index.eventsAt(0, 1, 1)[0]!;
    e.run(new CycleHairpinCommand(ch, "c"));
    expect(marks(e.score, "hairpin", ["form", "startid", "endid"])).toEqual(["form=dim startid=#a endid=#c"]);
    // under one note alone: the grid's cell on the chord takes it off
    const f = three();
    f.run(new HairpinAloneCommand("a", "cres"));
    f.run(new AddChordNoteCommand("a", "c", 5));
    const fc = f.ctx().index.eventsAt(0, 1, 1)[0]!;
    expect(hairpinAloneOf(f.score.measures[0]!, fc)?.form).toBe("cres");
    f.run(new HairpinAloneCommand(fc, "cres"));
    expect(marks(f.score, "hairpin", ["form"])).toEqual([]);
  });

  it("the note under an end is changed afterwards: the end stays at its beat, and is still that note's while the note sounds there", () => {
    // a: a whole note, its hairpin starting at beat 3 (its middle). Made a dotted half, beat 3 is no longer its middle — it is still inside it.
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("a", "from"));
    d.run(new ReplaceEntryCommand("a", { kind: "note", pname: "e", oct: 5, dur: "2", dots: 1 }));
    expect(hp(d.score)).toBe("cres - 3 #c -");
    const a = d.ctx().index.eventsAt(0, 1, 1)[0]!;
    expect(midBeat(d.score, d.ctx().index.byId.get(a)!)).toBe("2.5");
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get(a)!, "from")).not.toBeNull();
    // the hairpin key still finds it — a decrescendo, never a second one over it
    d.run(new CycleHairpinCommand(a, "c"));
    expect(hp(d.score)).toBe("dim - 3 #c -");
    // and the cell moves it on from where it is: beat 3 is the dotted half's last place
    expect(d.run(new HairpinMidCommand(a, "from")).made?.beat).toBeNull();
    expect(hp(d.score)).toBe(`dim #${a} - #c -`);
  });

  it("the hairpin key on the same two notes finds it: a decrescendo, then gone — never a second hairpin over it", () => {
    for (const [end, at] of [["from", "a"], ["to", "c"]] as const) {
      const d = three();
      d.run(new CycleHairpinCommand("a", "c"));
      d.run(new HairpinMidCommand(at, end));
      d.run(new CycleHairpinCommand("a", "c"));
      expect(hp(d.score), end).toBe(end === "from" ? "dim - 3 #c -" : "dim #a - - 1m+4");
      d.run(new CycleHairpinCommand("a", "c"));
      expect(hp(d.score), end).toBe("");
      d.undo();
      expect(hp(d.score), end).toBe(end === "from" ? "dim - 3 #c -" : "dim #a - - 1m+4");
    }
  });

  it("in the tiles: one that ends by time a measure on stops at the edge of its own tile, and arrives in the tile it ends in up to its beat", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("c", "to"));
    expect(tileHairpins(d.score, 0)).toEqual(['form="cres" startid="#a" tstamp2="0m+5"']);
    expect(tileHairpins(d.score, 1)).toEqual(['form="cres" tstamp2="0m+4" tstamp="0"']);
    expect(tileHairpins(d.score, 2)).toEqual([]);
    // a slice that holds both measures has it whole, as the file does
    expect((synthesizeTile(d.score, resolveContexts(d.score), 0, 2).xml.match(/<hairpin [^>]*>/g) ?? []).join("")).toContain('tstamp2="1m+4"');
    // and one that starts by time: from its beat to the tile's edge, and in from the barline to its note
    d.run(new HairpinMidCommand("c", "to"));
    d.run(new HairpinMidCommand("a", "from"));
    expect(tileHairpins(d.score, 0)).toEqual(['form="cres" tstamp="3" tstamp2="0m+5"']);
    expect(tileHairpins(d.score, 1)).toEqual(['form="cres" tstamp="0" endid="#c"']);
  });

  it("measures put between its ends, or taken out: it still ends in the measure it ended in — and goes with that measure", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("c", "to"));
    const before = d.snapshot();
    d.run(new InsertMeasuresCommand(1, 2));
    expect(hp(d.score)).toBe("cres #a - - 3m+4");
    expect(tileHairpins(d.score, 3)).toEqual(['form="cres" tstamp2="0m+4" tstamp="0"']);
    d.run(new DeleteMeasuresCommand(1, 1));
    expect(hp(d.score)).toBe("cres #a - - 2m+4");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(before);
    d.redo();
    expect(hp(d.score)).toBe("cres #a - - 3m+4");
    d.undo();
    // the measure it ends in is deleted: the hairpin goes, as one does whose last note went
    d.run(new DeleteMeasuresCommand(1, 1));
    expect(hp(d.score)).toBe("");
    d.undo();
    expect(d.snapshot()).toBe(before);
    // a measure put BEFORE both, or after both, changes nothing of it
    d.run(new InsertMeasuresCommand(0, 1));
    expect(hp(d.score, 1)).toBe("cres #a - - 1m+4");
    d.run(new InsertMeasuresCommand(4, 1));
    expect(hp(d.score, 1)).toBe("cres #a - - 1m+4");
  });

  it("a copy that leaves the measure it ends in behind leaves it behind too; a copy of both measures has it", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("c", "to"));
    const contexts = resolveContexts(d.score);
    expect(copyBlock(d.score, contexts, { measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 1 })!.controls).toHaveLength(0);
    expect(copyBlock(d.score, contexts, { measureFrom: 0, measureTo: 1, staffFrom: 1, staffTo: 1 })!.controls.map((c) => c.el.attrs["tstamp2"])).toEqual(["1m+4"]);
    d.run(new DuplicateMeasuresCommand(0, 1)); // m1 alone: its copy has no hairpin, and the original still ends in what was m2
    expect([hp(d.score, 0), hp(d.score, 1)]).toEqual(["cres #a - - 2m+4", ""]);
    d.undo();
    d.run(new DuplicateMeasuresCommand(0, 2)); // both: the copy has one of its own, a measure on
    expect(hp(d.score, 0)).toBe("cres #a - - 1m+4");
    expect(marks(d.score, "hairpin", ["tstamp2"], 2)).toEqual(["tstamp2=1m+4"]);
  });

  it("the measure it ends in is cut to an upbeat: its end moves with that measure's time", () => {
    // m2: a quarter rest, then a dotted half — its middle on beat 3.5; the rest cut, on beat 2.5
    const d = open(doc([WHOLE, `<rest xml:id="r" dur="4"/><note xml:id="h" pname="d" oct="5" dur="2" dots="1"/>`]));
    d.run(new CycleHairpinCommand("a", "h"));
    d.run(new HairpinMidCommand("h", "to"));
    expect(hp(d.score)).toBe("cres #a - - 1m+3.5");
    const full = d.snapshot();
    d.run(new ShortMeasureCommand(1, () => frac(1, 1)));
    expect(hp(d.score)).toBe("cres #a - - 1m+2.5");
    expect(hairpinMidAt(d.score, d.ctx().index.byId.get("h")!, "to")).not.toBeNull();
    d.undo();
    expect(d.snapshot()).toBe(full);
  });

  it("what goes with its notes: the note it names taken away takes it or hands it on, and the flip key turns it from the note it starts inside", () => {
    const d = three();
    d.run(new CycleHairpinCommand("a", "c"));
    d.run(new HairpinMidCommand("a", "from"));
    expect(flippableAt(d.score, d.ctx().index, "a").map((f) => f.kind)).toContain("hairpin");
    d.run(new FlipPlaceCommand("a", "hairpin"));
    expect(marks(d.score, "hairpin", ["place"])).toEqual(["place=above"]);
    d.undo();
    // the note it ENDS on becomes a rest: the hairpin is of the moment, and ends on the rest
    d.run(new DeleteToRestsCommand(["c"]));
    const rest = d.ctx().index.eventsAt(1, 1, 1)[1]!;
    expect(hp(d.score)).toBe(`dim - 3 #${rest} -`.replace("dim", "cres"));
    d.undo();
    expect(hp(d.score)).toBe("cres - 3 #c -");
  });
});
