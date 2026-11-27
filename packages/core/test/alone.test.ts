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
  HairpinAloneCommand, hairpinAloneOf, FlipPlaceCommand, MergeEventsCommand, frac, ShortMeasureCommand, BarlineFermataCommand,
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
