/**
 * The ossia (ossia.ts, score.ts): an alternative text for one staff of one
 * measure, MEI's `<ossia>` in the file and held beside the tree in the
 * editor. The user, 2026-11-27: per staff and per measure, for the whole
 * staff; drawn small above the measure it replaces, and swapped in by a
 * click; never in the page view.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, ensureIds, resolveContexts, CommandStack, frac,
  MakeOssiaCommand, RemoveOssiaCommand, SwapOssiaCommand, ossiaAt, ossiaStaves, synthesizeOssiaTile, withOssias,
  WithGesturalAccidentals, WithNothingStranded, syncGesturalAccidentals,
  ReplaceEntryCommand, ToggleDynamCommand, ToggleFingCommand, ToggleSlurCommand, DeleteMeasuresCommand, synthesizeTile, CycleBarlinesCommand, InlineBarlineCommand, HairpinAloneCommand,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (staff1: string, extra = "", second = ""): string => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="1s"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1">${staff1}<staff n="2"><layer n="1"><note xml:id="l1" pname="c" oct="3" dur="1"/></layer></staff>${extra}</measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="g" oct="4" dur="1"/></layer></staff><staff n="2"><layer n="1"><note xml:id="l2" pname="c" oct="3" dur="1"/></layer></staff>${second}</measure></section></score></mdiv></body></music></mei>`;
const MAIN = `<layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer>`;
const PLAIN = `<staff n="1">${MAIN}</staff>`;
/** As MEI writes one: the alternative and the main text both inside the <ossia>, in the staff. */
const WITH = `<staff n="1"><ossia xml:id="os"><oLayer xml:id="ol"><note xml:id="o1" pname="e" oct="4" dur="4"/><note xml:id="o2" pname="f" oct="4" dur="4"/><note xml:id="o3" pname="g" oct="4" dur="2"/></oLayer>${MAIN}</ossia></staff>`;
const WITH_MARKS = `<fing xml:id="fo" staff="1" startid="#o1" place="above">3</fing><slur xml:id="so" staff="1" startid="#o1" endid="#o3"/><dynam xml:id="dm" staff="1" startid="#a">p</dynam>`;

function open(xml: string) {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  syncGesturalAccidentals(score, resolveContexts(score));
  const stack = new CommandStack();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return {
    score,
    /** The document as it is SAVED: the ossias in their staves. */
    saved: () => withOssias(score, () => serialize(score.scoreEl)),
    /** The document as every command and Verovio see it: the main text. */
    tree: () => serialize(score.scoreEl),
    run: <T extends Command>(cmd: T): T => (stack.execute(ctx(), new WithGesturalAccidentals(new WithNothingStranded(cmd))), cmd),
    undo: () => void stack.undo(ctx()),
    redo: () => void stack.redo(ctx()),
  };
}
const voice = (score: CoreScore): string => findAll(findAll(score.measures[0]!, "staff")[0]!, "note").map((n) => n.attrs["xml:id"]).join(" ");
const marks = (score: CoreScore): string => childElements(score.measures[0]!).filter((c) => c.tag !== "staff").map((c) => c.attrs["xml:id"]).join(" ");

describe("a file's ossia is held beside the tree, and saved as the file had it", () => {
  it("the staff holds its own voices again — what every command and Verovio meet — and the alternative, with its marks, is set aside", () => {
    const d = open(doc(WITH, WITH_MARKS));
    expect(childElements(findAll(d.score.measures[0]!, "staff")[0]!).map((c) => c.tag)).toEqual(["layer"]);
    expect([voice(d.score), marks(d.score)]).toEqual(["a b", "dm"]); // the alternative's fingering and slur went with it; the main text's dynamic stays
    expect(buildEventIndex(d.score).eventsAt(0, 1, 1)).toEqual(["a", "b"]);
    const held = ossiaAt(d.score, 0, 1)!;
    expect([held.layers.map((l) => l.tag), held.marks.map((m) => m.attrs["xml:id"]), ossiaStaves(d.score, 0), ossiaStaves(d.score, 1)]).toEqual([["oLayer"], ["fo", "so"], [1], []]);
    expect(d.tree()).not.toMatch(/ossia|oLayer|"o1"/);
    expect(synthesizeTile(d.score, resolveContexts(d.score), 0).xml).not.toMatch(/ossia|oLayer/); // a tile is the main text
  });

  it("saved: the <ossia> in the MEASURE, the alternative as its own small staff before the main text's, its marks in the measure — and loaded again it is the same file", () => {
    // (the file here came in the in-staff form battuta wrote until 2026-12-02 — other programs drew such a staff
    // empty — and is saved in the form they draw whole)
    const d = open(doc(WITH, WITH_MARKS));
    const saved = d.saved();
    expect(saved).toMatch(/<measure n="1" xml:id="m1"><ossia xml:id="os"><oStaff n="1"><layer xml:id="ol">.*<\/layer><\/oStaff><staff n="1"[^>]*><layer n="1"[^>]*>.*<\/layer><\/staff><\/ossia><staff n="2"/s);
    expect(saved).not.toMatch(/oLayer/);
    expect(saved).toMatch(/<fing xml:id="fo"/);
    expect(d.tree()).not.toMatch(/ossia/); // and the tree is as it was: saving leaves nothing behind
    const again = scoreFrom(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv>${saved}</mdiv></body></music></mei>`).score;
    expect(withOssias(again, () => serialize(again.scoreEl))).toBe(saved);
    // read from the measure-level form it is the same score: the staff the measure's own child, the alternative held
    expect(childElements(again.measures[0]!).filter((c) => c.tag !== "dynam").map((c) => c.tag)).toEqual(["staff", "staff"]);
    expect(ossiaAt(again, 0, 1)!.layers.map((l) => l.tag)).toEqual(["oLayer"]);
    expect(ossiaAt(again, 0, 1)!.marks.map((m) => m.attrs["xml:id"])).toEqual(["fo", "so"]);
    expect(buildEventIndex(again).eventsAt(0, 1, 1)).toEqual(["a", "b"]);
  });

  it("a file in the measure-level form keeps what its <ossia> and <oStaff> carried: their ids, and a second alternative, written back as they came", () => {
    const measureForm = doc(`<ossia xml:id="os"><oStaff xml:id="ost" n="1"><layer xml:id="ol"><note xml:id="o1" pname="e" oct="4" dur="1"/></layer></oStaff><oStaff xml:id="ost2" n="1"><layer><note xml:id="q1" pname="f" oct="4" dur="1"/></layer></oStaff>${PLAIN}</ossia>`);
    const d = open(measureForm);
    expect(buildEventIndex(d.score).eventsAt(0, 1, 1)).toEqual(["a", "b"]);
    const saved = d.saved();
    expect(saved).toMatch(/<ossia xml:id="os"><oStaff xml:id="ost" n="1"><layer xml:id="ol"><note xml:id="o1"[^>]*\/><\/layer><\/oStaff><oStaff xml:id="ost2" n="1">.*<\/oStaff><staff n="1"/s);
    const again = scoreFrom(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv>${saved}</mdiv></body></music></mei>`).score;
    expect(withOssias(again, () => serialize(again.scoreEl))).toBe(saved);
  });
});

describe("MakeOssiaCommand, RemoveOssiaCommand", () => {
  it("made: a copy of the staff's voices under ids of its own, set aside; the main text is not touched; refused where there is one", () => {
    const d = open(doc(PLAIN));
    const tree = d.tree();
    const saved = d.saved();
    d.run(new MakeOssiaCommand(0, 1));
    const held = ossiaAt(d.score, 0, 1)!;
    expect(d.tree()).toBe(tree);
    expect(findAll(held.layers[0]!, "note").map((n) => `${n.attrs["pname"]}${n.attrs["oct"]}/${n.attrs["dur"]}`)).toEqual(["c5/2", "d5/2"]);
    expect(findAll(held.layers[0]!, "note").some((n) => n.attrs["xml:id"] === "a" || n.attrs["xml:id"] === "b")).toBe(false);
    expect(() => d.run(new MakeOssiaCommand(0, 1))).toThrow(/already/);
    const made = d.saved();
    d.undo();
    expect([ossiaAt(d.score, 0, 1), d.saved()]).toEqual([null, saved]);
    d.redo();
    expect(d.saved()).toBe(made); // the same ids on a redo
  });

  it("removed: what is held is dropped, and undo brings it back as it was", () => {
    const d = open(doc(WITH, WITH_MARKS));
    const saved = d.saved();
    d.run(new RemoveOssiaCommand(0, 1));
    expect([ossiaAt(d.score, 0, 1), /ossia/.test(d.saved())]).toEqual([null, false]);
    expect(() => d.run(new RemoveOssiaCommand(0, 1))).toThrow(/no ossia/);
    d.undo();
    expect(d.saved()).toBe(saved);
  });
});

describe("SwapOssiaCommand: the click on the small one", () => {
  it("the alternative becomes the staff's text, with its marks; the main text and its marks are the ones held — and back", () => {
    const d = open(doc(WITH, WITH_MARKS));
    const saved = d.saved();
    d.run(new SwapOssiaCommand(0, 1));
    expect([voice(d.score), marks(d.score)]).toEqual(["o1 o2 o3", "fo so"]);
    expect(buildEventIndex(d.score).eventsAt(0, 1, 1)).toEqual(["o1", "o2", "o3"]);
    const held = ossiaAt(d.score, 0, 1)!;
    expect([findAll(held.layers[0]!, "note").map((n) => n.attrs["xml:id"]), held.marks.map((m) => m.attrs["xml:id"])]).toEqual([["a", "b"], ["dm"]]);
    d.run(new SwapOssiaCommand(0, 1));
    expect([voice(d.score), marks(d.score)]).toEqual(["a b", "dm"]);
    d.undo();
    d.undo();
    expect(d.saved()).toBe(saved);
  });

  it("swapped in, it is the text every key works on: a note typed into it, a mark put on it — and the main text, held, is as it was", () => {
    const d = open(doc(WITH));
    d.run(new SwapOssiaCommand(0, 1));
    d.run(new ReplaceEntryCommand("o3", { kind: "note", pname: "a", oct: 4, dur: "2" }, frac(1, 1)));
    d.run(new ToggleFingCommand("o1", "2", false));
    d.run(new SwapOssiaCommand(0, 1));
    const held = ossiaAt(d.score, 0, 1)!;
    expect(findAll(held.layers[0]!, "note").map((n) => n.attrs["pname"])).toEqual(["e", "f", "a"]); // the alternative, as changed
    expect(held.marks.map((m) => m.tag)).toEqual(["fing"]);
    expect([voice(d.score), marks(d.score)]).toEqual(["a b", ""]);
    for (let i = 0; i < 4; i++) d.undo();
    expect(voice(d.score)).toBe("a b");
    expect(findAll(ossiaAt(d.score, 0, 1)!.layers[0]!, "note").map((n) => n.attrs["pname"])).toEqual(["e", "f", "g"]); // and unwound, it is the file's again
  });

  it("the notes that come in sound what the page says: an F in one sharp is F♯", () => {
    const d = open(doc(WITH));
    d.run(new SwapOssiaCommand(0, 1));
    expect(findAll(d.score.measures[0]!, "note").find((n) => n.attrs["xml:id"] === "o2")!.attrs["accid.ges"]).toBe("s");
  });

  it("a mark that reaches out of the measure is not the ossia's to keep: a slur into the next measure goes, a dynamic stays at its moment", () => {
    const d = open(doc(WITH, `<slur xml:id="out" staff="1" startid="#b" endid="#z"/><dynam xml:id="dm" staff="1" startid="#a">p</dynam>`));
    d.run(new ToggleSlurCommand("a", "b")); // wholly on the main text: it travels with it
    d.run(new SwapOssiaCommand(0, 1));
    expect(marks(d.score)).toBe(""); // "out" named a note that left the page, and is of the note: gone (one undo brings it back)
    expect(ossiaAt(d.score, 0, 1)!.marks.map((m) => m.tag).sort()).toEqual(["dynam", "slur"]);
    d.undo();
    expect(marks(d.score).split(" ").sort().join(" ")).toMatch(/dm.*out|out.*dm/);
  });
});

describe("undo through a swap, and a text that is set aside", () => {
  it("a command run on the text that was swapped in is undone in BOTH places: the held text is not left changed", () => {
    // (the first build wrapped the held layers in new elements sharing their children: a command that spliced
    // into them and whose undo put a fresh array back left the held one changed)
    const d = open(doc(WITH.replace(`<note xml:id="o3" pname="g" oct="4" dur="2"/>`, `<note xml:id="o3" pname="g" oct="4" dur="2"/>`), "", ""));
    const saved = d.saved();
    d.run(new SwapOssiaCommand(0, 1));
    const swapped = d.saved();
    // a barline inside the measure before o3 — the lower staff holds a whole note there, so write it on one: a note typed, a slur, a dynamic
    d.run(new ReplaceEntryCommand("o2", { kind: "note", pname: "a", oct: 4, dur: "4" }, frac(1, 1)));
    d.run(new CycleBarlinesCommand(0, null));
    d.run(new ToggleDynamCommand("o1", "f"));
    d.undo();
    d.undo();
    d.undo();
    expect(d.saved()).toBe(swapped);
    d.undo();
    expect(d.saved()).toBe(saved);
  });

  it("an inside barline written into the swapped-in text and undone leaves the file as it was", () => {
    const TWO = doc(`<staff n="1"><ossia xml:id="os"><oLayer xml:id="ol"><note xml:id="o1" pname="e" oct="4" dur="2"/><note xml:id="o2" pname="g" oct="4" dur="2"/></oLayer>${MAIN}</ossia></staff>`).replace(`<note xml:id="l1" pname="c" oct="3" dur="1"/>`, `<note xml:id="l1" pname="c" oct="3" dur="2"/><note xml:id="l1b" pname="e" oct="3" dur="2"/>`);
    const d = open(TWO);
    const saved = d.saved();
    d.run(new SwapOssiaCommand(0, 1));
    const inside = d.run(new InlineBarlineCommand("o2"));
    expect(inside.made).toBe("dbl");
    expect(d.saved()).toMatch(/<barLine/);
    d.undo();
    d.undo();
    expect(d.saved()).toBe(saved); // no barline left in the text that went back to being held
  });

  it("set aside, a text is tied to nothing outside its measure: the tie over the barline comes off both notes, and a swap back leaves no half of it", () => {
    const TIED = doc(`<staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="g" oct="4" dur="2" tie="i"/></layer></staff>`).replace(`<note xml:id="z" pname="g" oct="4" dur="1"/>`, `<note xml:id="z" pname="g" oct="4" dur="1" tie="t"/>`);
    const d = open(TIED);
    const saved = d.saved();
    const tiesIn = () => [...d.saved().matchAll(/<note[^>]*xml:id="(\w+)"[^>]*tie="(\w)"/g)].map((m) => `${m[1]}:${m[2]}`).join(" ");
    expect(tiesIn()).toBe("b:i z:t");
    d.run(new MakeOssiaCommand(0, 1));
    expect(tiesIn()).toBe("b:i z:t"); // the main text keeps its tie; the copy, held, has none (it has ids of its own: not listed)
    expect(findAll(ossiaAt(d.score, 0, 1)!.layers[0]!, "note").map((n) => n.attrs["tie"])).toEqual([undefined, undefined]);
    d.run(new SwapOssiaCommand(0, 1));
    expect(tiesIn()).toBe(""); // b went aside untied, and z, its other half, was untied by the pass
    d.run(new SwapOssiaCommand(0, 1));
    expect(tiesIn()).toBe(""); // back: no half tie on either note — the tie is to be made again
    for (let i = 0; i < 3; i++) d.undo();
    expect(d.saved()).toBe(saved); // and undo gives every bit of it back
  });
});

describe("around it", () => {
  it("its measure deleted, it goes with the measure — and comes back with it", () => {
    const d = open(doc(WITH, WITH_MARKS));
    const saved = d.saved();
    d.run(new DeleteMeasuresCommand(0, 1));
    expect(/ossia/.test(d.saved())).toBe(false);
    d.undo();
    expect(d.saved()).toBe(saved);
  });

  it("the small drawing: that one staff, the alternative in the main text's place, its marks with it — and none where there is no ossia", () => {
    const d = open(doc(WITH, WITH_MARKS));
    const tile = synthesizeOssiaTile(d.score, resolveContexts(d.score), 0, 1)!;
    expect(tile.xml).toMatch(/<staffDef n="1" lines="5" clef.shape="G" clef.line="2"\/>/);
    expect((tile.xml.match(/<staff\b/g) ?? []).length).toBe(1);
    expect(tile.xml).toMatch(/<layer n="1"><note xml:id="o1"/);
    expect(tile.xml).toMatch(/<fing xml:id="fo" staff="1"/);
    expect(tile.xml).not.toMatch(/oLayer|"a"/);
    expect(synthesizeOssiaTile(d.score, resolveContexts(d.score), 1, 1)).toBeNull();
    d.run(new ToggleDynamCommand("a", "f"));
    expect(synthesizeOssiaTile(d.score, resolveContexts(d.score), 0, 1)!.key).toBe(tile.key); // an edit of the main text is no new drawing of the ossia
  });
});

/** A swap says what the text it set aside could not keep (2026-12-02; the second round: a tie into the swapped bar went without a word). */
describe("what a swap could not keep is counted", () => {
  it("a tie over the barline and a slur into the next measure: one of each; inside the measure, nothing", () => {
    const tied = `<staff n="1"><ossia xml:id="os"><oLayer xml:id="ol"><note xml:id="o1" pname="e" oct="4" dur="1"/></oLayer><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="g" oct="4" dur="2" tie="i"/></layer></ossia></staff>`;
    const d = open(doc(tied, `<slur xml:id="s1" staff="1" startid="#a" endid="#z"/><slur xml:id="s2" staff="1" startid="#a" endid="#b"/>`).replace(`<note xml:id="z" pname="g" oct="4" dur="1"/>`, `<note xml:id="z" pname="g" oct="4" dur="1" tie="t"/>`));
    const before = d.saved();
    expect(d.run(new SwapOssiaCommand(0, 1)).lost).toEqual({ ties: 1, spans: 1 });
    expect(d.run(new SwapOssiaCommand(0, 1)).lost).toEqual({ ties: 0, spans: 0 }); // the ossia's own text had nothing crossing
    d.undo(); d.undo();
    expect(d.saved()).toBe(before);
  });
});

/**
 * The third transcription round (2026-12-05): a dynamic on an ossia note was
 * drawn under the MAIN staff, a fermata on an ossia's rest beside the main
 * rest's. The marks went into the file with the main staff's number — an
 * `<oStaff>` has none of its own — and a reader draws a mark by the staff
 * its `@staff` names. Without one, by the staff its note stands in
 * (spikes/verify-core-tiles.mjs draws it).
 */
describe("an ossia's marks in the file name their note, and no staff", () => {
  const MEASURE_FORM = `<ossia xml:id="os"><oStaff n="1"><layer xml:id="ol"><note xml:id="o1" pname="e" oct="4" dur="2"/><rest xml:id="o2" dur="2"/></layer></oStaff>${PLAIN}</ossia>`;
  const reopened = (saved: string) => scoreFrom(`<?xml version="1.0" encoding="UTF-8"?><mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv>${saved}</mdiv></body></music></mei>`).score;
  const tagOf = (xml: string, id: string): string => new RegExp(`<[a-zA-Z]+ xml:id="${id}"[^>]*>`).exec(xml)?.[0] ?? "";

  it("a file that gave them the main staff's number (battuta's own until now) is read, and saved without it — the main text's marks keep theirs", () => {
    const d = open(doc(MEASURE_FORM, `<dynam xml:id="do" staff="1" startid="#o1">f</dynam><fermata xml:id="fo" staff="1" startid="#o2"/><dynam xml:id="dm" staff="1" startid="#a">p</dynam>`));
    const saved = d.saved();
    expect([tagOf(saved, "do"), tagOf(saved, "fo"), tagOf(saved, "dm")]).toEqual([`<dynam xml:id="do" startid="#o1">`, `<fermata xml:id="fo" startid="#o2"/>`, `<dynam xml:id="dm" staff="1" startid="#a">`]);
    // held, each has its staff's number, as every mark of the editor has: the small drawing and a swap go by it
    expect(ossiaAt(d.score, 0, 1)!.marks.map((m) => m.attrs["staff"])).toEqual(["1", "1"]);
    expect(d.tree()).not.toMatch(/"do"|"fo"/); // saving left nothing behind
  });

  it("read again it is the same score, and saved again the same file", () => {
    const d = open(doc(MEASURE_FORM, `<dynam xml:id="do" staff="1" startid="#o1">f</dynam><fermata xml:id="fo" staff="1" startid="#o2"/>`));
    const saved = d.saved();
    const again = reopened(saved);
    expect(ossiaAt(again, 0, 1)!.marks.map((m) => [m.attrs["xml:id"], m.attrs["staff"]])).toEqual([["do", "1"], ["fo", "1"]]);
    expect(Object.keys(ossiaAt(again, 0, 1)!.marks[0]!.attrs)).toEqual(["xml:id", "staff", "startid"]); // the number where a mark of the editor has it
    expect(withOssias(again, () => serialize(again.scoreEl))).toBe(saved);
  });

  it("swapped in, they are the main text's marks and carry the number; the marks set aside in their place go without — and back", () => {
    const d = open(doc(MEASURE_FORM, `<dynam xml:id="do" staff="1" startid="#o1">f</dynam><dynam xml:id="dm" staff="1" startid="#a">p</dynam>`));
    const before = d.saved();
    d.run(new SwapOssiaCommand(0, 1));
    const swapped = d.saved();
    expect([tagOf(swapped, "do"), tagOf(swapped, "dm")]).toEqual([`<dynam xml:id="do" staff="1" startid="#o1">`, `<dynam xml:id="dm" startid="#a">`]);
    // a mark put on the text that was swapped in is written like the others once it is set aside again
    d.run(new ToggleFingCommand("o1", "2"));
    d.run(new SwapOssiaCommand(0, 1));
    expect(d.saved()).toMatch(/<fing xml:id="[^"]+" startid="#o1"[^>]*>2<\/fing>/);
    d.undo(); d.undo(); d.undo();
    expect(d.saved()).toBe(before);
  });

  it("a mark placed by TIME keeps its number — without one it is not drawn at all — and so does the half of a swell that names the note: the two stay together", () => {
    const d = open(doc(MEASURE_FORM));
    d.run(new SwapOssiaCommand(0, 1));
    d.run(new HairpinAloneCommand("o1", "swell"));
    d.run(new ToggleDynamCommand("o1", "f"));
    d.run(new SwapOssiaCommand(0, 1));
    const saved = d.saved();
    const hairpins = saved.match(/<hairpin\b[^>]*>/g) ?? [];
    expect(hairpins.length).toBe(2);
    expect(hairpins.every((h) => /staff="1"/.test(h))).toBe(true);
    expect(hairpins.filter((h) => /startid=/.test(h)).length).toBe(1);
    expect(saved).toMatch(/<dynam xml:id="[^"]+" startid="#o1">f<\/dynam>/); // the dynamic beside them names its note: no number
    const again = reopened(saved);
    expect(withOssias(again, () => serialize(again.scoreEl))).toBe(saved);
  });

  it("a mark that says ANOTHER staff was put by that staff on purpose: it keeps its word", () => {
    const d = open(doc(MEASURE_FORM, `<dynam xml:id="do" staff="2" startid="#o1">f</dynam>`));
    expect(tagOf(d.saved(), "do")).toBe(`<dynam xml:id="do" staff="2" startid="#o1">`);
  });

  it("a file that came with no number on them is read the same, and saved as it came", () => {
    const d = open(doc(MEASURE_FORM, `<dynam xml:id="do" startid="#o1">f</dynam>`));
    expect(ossiaAt(d.score, 0, 1)!.marks.map((m) => m.attrs["staff"])).toEqual(["1"]);
    expect(tagOf(d.saved(), "do")).toBe(`<dynam xml:id="do" startid="#o1">`);
  });
});
