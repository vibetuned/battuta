import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEventIndex, serialize, findAll, keyFifths, writtenAccid, gesturalAccid, syncGesturalAccidentals, WithGesturalAccidentals, alterationsBefore, spellMidi,
  ToggleAccidentalCommand, TransposeStepCommand, TransposeOctaveCommand, ToggleTieCommand, ReplaceEntryCommand, DeleteToRestsCommand, ChangeContextCommand, resolveContexts, type CoreElement,
} from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const inKey = (keysig: string) => `meter.count="4" meter.unit="4" keysig="${keysig}"`;
const noteIn = (root: CoreElement) => (id: string) => findAll(root, "note").find((n) => n.attrs["xml:id"] === id)!;
/** Sync a document, then read each note's gestural accidental. */
const gesOf = (body: string, keysig: string) => {
  const { score, contexts } = scoreFrom(mei(body, inKey(keysig)));
  syncGesturalAccidentals(score, contexts);
  const note = noteIn(score.scoreEl);
  return (id: string) => gesturalAccid(note(id));
};

describe("keyFifths", () => {
  it("reads MEI keysig values", () => {
    expect([keyFifths("0"), keyFifths("1f"), keyFifths("3s"), keyFifths("7f"), keyFifths("mixed")]).toEqual([0, -1, 3, -7, 0]);
  });
});

describe("syncGesturalAccidentals (@accid.ges in the document)", () => {
  it("gives unmarked notes their key signature, takes a wrong one away, leaves written ones alone", () => {
    const ges = gesOf(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="b" pname="b" oct="4" dur="4"/><note xml:id="c" pname="c" oct="5" dur="4"/>
      <note xml:id="bn" pname="b" oct="3" dur="4" accid="n"/><note xml:id="e" pname="e" oct="4" dur="4" accid.ges="f"/>
    </layer></staff></measure>`, "1f");
    expect([ges("b"), ges("c"), ges("bn"), ges("e")]).toEqual(["f", undefined, undefined, undefined]);
  });

  it("lets a written accidental hold for the rest of the measure — same letter and octave, any layer", () => {
    const ges = gesOf(`<measure n="1" xml:id="m1"><staff n="1">
      <layer n="1"><note xml:id="a1" pname="b" oct="4" dur="4" accid="n"/><note xml:id="a2" pname="b" oct="4" dur="4"/><note xml:id="a3" pname="b" oct="5" dur="2"/></layer>
      <layer n="2"><note xml:id="l2" pname="b" oct="4" dur="2"/><note xml:id="l2b" pname="b" oct="4" dur="2"/></layer>
    </staff></measure>
    <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="next" pname="b" oct="4" dur="1"/></layer></staff></measure>`, "1f");
    // l2 sounds WITH a1 (same onset, a1 first in layer order): the natural holds
    expect([ges("a2"), ges("a3"), ges("l2"), ges("l2b"), ges("next")]).toEqual([undefined, "f", undefined, undefined, "f"]);
  });

  it("carries a tie across the barline — @tie chains and <tie> elements — and reads <accid> children", () => {
    const ges = gesOf(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="w" pname="c" oct="5" dur="4"><accid accid="s"/></note><note xml:id="t1" pname="c" oct="5" dur="4" tie="i"/>
      <note xml:id="f1" pname="f" oct="4" dur="2" accid="s"/>
    </layer></staff><tie startid="#f1" endid="#f2"/></measure>
    <measure n="2" xml:id="m2"><staff n="1"><layer n="1">
      <note xml:id="t2" pname="c" oct="5" dur="4" tie="t"/><note xml:id="y" pname="c" oct="5" dur="4"/><note xml:id="f2" pname="f" oct="4" dur="2"/>
    </layer></staff></measure>`, "0");
    // the sharp holds to t1, the ties carry it (and f1's) over the barline, the next C is plain again
    expect([ges("w"), ges("t1"), ges("t2"), ges("y"), ges("f2")]).toEqual([undefined, "s", "s", undefined, "s"]);
  });

  it("follows key changes, chords and tuplets", () => {
    const ges = gesOf(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <chord xml:id="ch" dur="2"><note xml:id="cf" pname="f" oct="4"/><note xml:id="cc" pname="c" oct="5"/></chord>
      <tuplet num="3" numbase="2"><note xml:id="u1" pname="f" oct="4" dur="4" accid="n"/><note xml:id="u2" pname="f" oct="4" dur="4"/><note xml:id="u3" pname="g" oct="4" dur="4"/></tuplet>
    </layer></staff></measure>
    <scoreDef keysig="3f"/>
    <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="e" pname="e" oct="4" dur="1"/></layer></staff></measure>`, "2s");
    expect([ges("cf"), ges("cc"), ges("u2"), ges("u3"), ges("e")]).toEqual(["s", "s", undefined, undefined, "f"]);
  });

  it("writes into an <accid> child when the note has one, never beside it", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="b" pname="b" oct="4" dur="2" accid.ges="n"><accid xml:id="ac"/></note><note xml:id="a" pname="a" oct="4" dur="2"/>
    </layer></staff></measure>`, inKey("1f")));
    syncGesturalAccidentals(score, contexts);
    const b = noteIn(score.scoreEl)("b");
    expect(b.attrs["accid.ges"]).toBeUndefined();
    expect(findAll(b, "accid")[0]!.attrs["accid.ges"]).toBe("f");
    expect(syncGesturalAccidentals(score, contexts).mementos).toHaveLength(0); // in step: a second pass changes nothing
  });
});

describe("WithGesturalAccidentals (every edit keeps them in step)", () => {
  const body = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
    <note xml:id="n1" pname="b" oct="4" dur="4"/><note xml:id="n2" pname="b" oct="4" dur="4"/>
    <note xml:id="n3" pname="g" oct="4" dur="4"/><rest xml:id="r" dur="4"/>
  </layer></staff></measure>`;
  const setup = () => {
    const { score, contexts } = scoreFrom(mei(body, inKey("1f")));
    syncGesturalAccidentals(score, contexts);
    return { score, note: noteIn(score.scoreEl), ctx: () => ({ score, index: buildEventIndex(score) }) };
  };

  // Until 2026-11-26 this test held the opposite — "a written natural takes
  // the flat off the notes after it": the page was read again after every
  // edit. The user's decision that day, on the Album campaign's bug 3:
  // pitch survives every edit. The note the key was pressed on changes; the
  // ones after it sound what they did, and say so on the page.
  it("a written natural leaves the notes after it sounding what they did: the next B gets its flat written, in the same undo step", () => {
    const { score, note, ctx } = setup();
    const before = serialize(score.scoreEl);
    expect([gesturalAccid(note("n1")), gesturalAccid(note("n2"))]).toEqual(["f", "f"]);
    const cmd = new WithGesturalAccidentals(new ToggleAccidentalCommand(["n1"], "n"));
    cmd.apply(ctx());
    expect([writtenAccid(note("n1")), gesturalAccid(note("n1"))]).toEqual(["n", undefined]);
    expect([writtenAccid(note("n2")), gesturalAccid(note("n2"))]).toEqual(["f", undefined]);
    cmd.revert(ctx());
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("an entered note gets its gestural accidental with the entry", () => {
    const { note, ctx, score } = setup();
    const entry = new ReplaceEntryCommand("r", { kind: "note", pname: "b", oct: 4, dur: "4" });
    new WithGesturalAccidentals(entry).apply(ctx());
    const entered = findAll(score.scoreEl, "note").find((n) => !["n1", "n2", "n3"].includes(n.attrs["xml:id"]!))!;
    expect(gesturalAccid(entered)).toBe("f");
    expect(gesturalAccid(note("n3"))).toBeUndefined();
  });

  it("a step transposition re-derives it, the <accid> child included", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="x" pname="a" oct="4" dur="1"><accid accid="s"/></note>
    </layer></staff></measure>`, inKey("1f")));
    syncGesturalAccidentals(score, contexts);
    new WithGesturalAccidentals(new TransposeStepCommand(["x"], 1)).apply({ score, index: buildEventIndex(score) });
    const x = noteIn(score.scoreEl)("x");
    // a♯ up a step is a plain B: the key's flat, gestural, in the child
    expect([x.attrs["pname"], writtenAccid(x), gesturalAccid(x), x.attrs["accid"], x.attrs["accid.ges"]]).toEqual(["b", undefined, "f", undefined, undefined]);
  });

  it("toggles an accidental in the <accid> child, never a second one on the note", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="x" pname="f" oct="4" dur="1"><accid accid="s"/></note>
    </layer></staff></measure>`, inKey("0")));
    syncGesturalAccidentals(score, contexts);
    new WithGesturalAccidentals(new ToggleAccidentalCommand(["x"], "n")).apply({ score, index: buildEventIndex(score) });
    const x = noteIn(score.scoreEl)("x");
    expect([x.attrs["accid"], findAll(x, "accid")[0]!.attrs["accid"]]).toEqual([undefined, "n"]);
  });
});

// The Album campaign (2026-11-26), bug 3: entering E♭ in one voice turned the
// later unmarked E of another voice flat — its @accid.ges was read off the
// page again. The user's decision the same day: pitch survives EVERY edit.
describe("an edit keeps the pitch of the notes it does not touch", () => {
  /** One staff, one or two voices, synced as an opened file is. */
  const opened = (keysig: string, voice1: string, voice2 = "") => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${voice1}</layer>${voice2 ? `<layer n="2">${voice2}</layer>` : ""}</staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z1" pname="b" oct="4" dur="1"/></layer></staff></measure>`, inKey(keysig)));
    syncGesturalAccidentals(score, contexts);
    const note = noteIn(score.scoreEl);
    return {
      score,
      /** [written, gestural] of a note. */
      accids: (id: string) => [writtenAccid(note(id)), gesturalAccid(note(id))],
      run: (inner: ConstructorParameters<typeof WithGesturalAccidentals>[0]) => {
        const cmd = new WithGesturalAccidentals(inner);
        const ctx = () => ({ score, index: buildEventIndex(score) });
        const before = serialize(score.scoreEl);
        cmd.apply(ctx());
        return { revertsToTheByte: () => (cmd.revert(ctx()), serialize(score.scoreEl) === before) };
      },
    };
  };
  const BBB = `<note xml:id="n1" pname="b" oct="4" dur="4"/><note xml:id="n2" pname="b" oct="4" dur="4"/><note xml:id="n3" pname="b" oct="4" dur="4"/><rest xml:id="r" dur="4"/>`;

  it("a note entered with an accidental in another voice: the later note of the first voice gets its ♮", () => {
    // voice 1's E is on beat 2; voice 2's E♭ is entered on beat 1
    const d = opened("0", `<rest xml:id="q" dur="4"/><note xml:id="e" pname="e" oct="3" dur="4"/><rest xml:id="q2" dur="2"/>`, `<rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="4"/><rest xml:id="r3" dur="2"/>`);
    const edit = d.run(new ReplaceEntryCommand("r1", { kind: "note", pname: "e", oct: 3, accid: "f", dur: "4" }));
    expect(d.accids("e")).toEqual(["n", undefined]);
    expect(edit.revertsToTheByte()).toBe(true);
  });

  it("one sign serves the notes after it: the second B is written flat, the third reads it", () => {
    const d = opened("1f", BBB);
    d.run(new ToggleAccidentalCommand(["n1"], "n"));
    expect([d.accids("n1"), d.accids("n2"), d.accids("n3")]).toEqual([["n", undefined], ["f", undefined], [undefined, "f"]]);
  });

  it("an accidental taken away: the note it was on reads the page, the ones after it keep theirs", () => {
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="4" accid="s"/><note xml:id="n2" pname="f" oct="4" dur="4"/><note xml:id="n3" pname="f" oct="4" dur="2"/>`);
    expect(d.accids("n2")).toEqual([undefined, "s"]);
    const edit = d.run(new ToggleAccidentalCommand(["n1"], "s")); // the same again takes it off
    expect([d.accids("n1"), d.accids("n2"), d.accids("n3")]).toEqual([[undefined, undefined], ["s", undefined], [undefined, "s"]]);
    expect(edit.revertsToTheByte()).toBe(true);
  });

  it("the note that carried the accidental deleted: the sign moves to the next one", () => {
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="4" accid="s"/><note xml:id="n2" pname="f" oct="4" dur="4"/><note xml:id="n3" pname="f" oct="4" dur="2"/>`);
    const edit = d.run(new DeleteToRestsCommand(["n1"]));
    expect([d.accids("n2"), d.accids("n3")]).toEqual([["s", undefined], [undefined, "s"]]);
    expect(edit.revertsToTheByte()).toBe(true);
  });

  it("a note moved by a step is touched: it reads the page where it lands, and what it leaves keeps its sound", () => {
    // C major: F♯ F — the first goes up to a plain G (a step move drops the sign), the second stays F♯ and now says so
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="2" accid="s"/><note xml:id="n2" pname="f" oct="4" dur="2"/>`);
    d.run(new TransposeStepCommand(["n1"], 1));
    expect([noteIn(d.score.scoreEl)("n1").attrs["pname"], d.accids("n1")]).toEqual(["g", [undefined, undefined]]);
    expect(d.accids("n2")).toEqual(["s", undefined]);
  });

  // The user, 2026-11-26: a note moved by an octave keeps its alteration.
  it("a note moved by an OCTAVE takes its alteration with it: the F that read a ♯ lands as F♯, written", () => {
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="2" accid="s"/><note xml:id="n2" pname="f" oct="4" dur="2"/>`);
    const edit = d.run(new TransposeOctaveCommand(["n2"], 1));
    expect([noteIn(d.score.scoreEl)("n2").attrs["oct"], d.accids("n2")]).toEqual(["5", ["s", undefined]]);
    expect(edit.revertsToTheByte()).toBe(true);
  });

  it("…a note the key alters needs nothing where it lands, and a written sign travels on the note", () => {
    const d = opened("1f", `<note xml:id="n1" pname="b" oct="4" dur="2"/><note xml:id="n2" pname="c" oct="5" dur="2" accid="s"/>`);
    d.run(new TransposeOctaveCommand(["n1", "n2"], -1));
    expect([d.accids("n1"), d.accids("n2")]).toEqual([[undefined, "f"], ["s", undefined]]);
  });

  it("…and what it leaves behind keeps its own: the F♯ goes up, the F after it stays F♯ and says so", () => {
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="2" accid="s"/><note xml:id="n2" pname="f" oct="4" dur="2"/>`);
    d.run(new TransposeOctaveCommand(["n1"], 1));
    expect([d.accids("n1"), d.accids("n2")]).toEqual([["s", undefined], ["s", undefined]]);
  });

  it("a tie made: the held note's sign goes; the tie undone by the key, the sign comes back", () => {
    const d = opened("0", `<note xml:id="n1" pname="g" oct="4" dur="2" dots="1"/><note xml:id="n2" pname="b" oct="4" dur="4" accid="f"/>`);
    const z = noteIn(d.score.scoreEl)("z1");
    z.attrs["accid"] = "f"; // measure 2's B, entered with the flat it needs there
    d.run(new ToggleTieCommand("n2"));
    expect([z.attrs["tie"], d.accids("z1")]).toEqual(["t", [undefined, "f"]]);
    d.run(new ToggleTieCommand("n2")); // the same key again: untied, it is its own note and keeps its pitch
    expect([z.attrs["tie"], d.accids("z1")]).toEqual([undefined, ["f", undefined]]);
  });

  it("a note tied from another follows it, and is never written against it", () => {
    const d = opened("1f", `<note xml:id="n1" pname="b" oct="4" dur="2" tie="i"/><note xml:id="n2" pname="b" oct="4" dur="4" tie="t"/><note xml:id="n3" pname="b" oct="4" dur="4"/>`);
    d.run(new ToggleAccidentalCommand(["n1"], "n"));
    // the tied B is the same note held: natural with it, nothing written; the B after the tie keeps its flat
    expect([d.accids("n1"), d.accids("n2"), d.accids("n3")]).toEqual([["n", undefined], [undefined, undefined], ["f", undefined]]);
  });

  it("across a barline too: the tied note of the next measure follows", () => {
    const d = opened("1f", `<note xml:id="n1" pname="g" oct="4" dur="2" dots="1"/><note xml:id="n2" pname="b" oct="4" dur="4" tie="i"/>`);
    const z = noteIn(d.score.scoreEl)("z1");
    z.attrs["tie"] = "t";
    d.run(new ToggleAccidentalCommand(["n2"], "n"));
    expect(d.accids("z1")).toEqual([undefined, undefined]);
  });

  // Until 2026-11-27 this test held the opposite — the notes took the new
  // key: the first question had named the accidental keys only, and today's
  // behaviour was kept for the signature until the user was asked. Asked
  // with this very case — a piece in C has an F, the signature becomes one
  // sharp — the answer was: "stay F with a ♮ printed".
  it("a change of KEY SIGNATURE keeps the pitch too: the F stays F, with its ♮ printed", () => {
    const d = opened("0", `<note xml:id="n1" pname="f" oct="4" dur="4"/><note xml:id="n2" pname="b" oct="4" dur="4"/><note xml:id="n3" pname="f" oct="4" dur="2"/>`);
    const edit = d.run(new ChangeContextCommand(0, { keysig: "1s" }));
    // one sign serves the measure: the second F reads it; the B was never touched by the sharp
    expect([d.accids("n1"), d.accids("n2"), d.accids("n3")]).toEqual([["n", undefined], [undefined, undefined], [undefined, undefined]]);
    expect(edit.revertsToTheByte()).toBe(true);
  });

  it("…in every measure the new signature covers, and a note it agrees with needs nothing", () => {
    // from one flat to none: measure 1's B♭ and measure 2's B♭ each get their flat; back to one flat, they lose it? no —
    // a written sign is the user's now: the notes keep sounding B♭ either way
    const d = opened("1f", `<note xml:id="n1" pname="b" oct="4" dur="2"/><note xml:id="n2" pname="a" oct="4" dur="2"/>`);
    d.run(new ChangeContextCommand(0, { keysig: "0" }));
    expect([d.accids("n1"), d.accids("n2"), d.accids("z1")]).toEqual([["f", undefined], [undefined, undefined], ["f", undefined]]);
  });

  it("a note new to the document reads the page, as before", () => {
    const d = opened("1f", BBB);
    d.run(new ReplaceEntryCommand("r", { kind: "note", pname: "b", oct: 4, dur: "4" }));
    const entered = findAll(d.score.scoreEl, "note").find((n) => !["n1", "n2", "n3", "z1"].includes(n.attrs["xml:id"]!))!;
    expect([writtenAccid(entered), gesturalAccid(entered)]).toEqual([undefined, "f"]);
  });

  it("an id on two notes names neither: a note is never held to what its namesake sounded", () => {
    // under one flat: measure 1's second B reads the ♮ before it; measure 2's B, under the SAME id, reads the key's flat
    const { score, contexts } = scoreFrom(mei(`
      <measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="b" oct="4" dur="2" accid="n"/><note xml:id="dup" pname="b" oct="4" dur="2"/></layer></staff></measure>
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="dup" pname="b" oct="4" dur="2"/><note xml:id="c" pname="c" oct="5" dur="2"/></layer></staff></measure>`, inKey("1f")));
    syncGesturalAccidentals(score, contexts);
    const dups = () => findAll(score.scoreEl, "note").filter((n) => n.attrs["xml:id"] === "dup").map((n) => [writtenAccid(n), gesturalAccid(n)]);
    expect(dups()).toEqual([[undefined, undefined], [undefined, "f"]]);
    // an edit that touches neither: both still sound what they did, and nothing is written on either
    new WithGesturalAccidentals(new ToggleAccidentalCommand(["c"], "s")).apply({ score, index: buildEventIndex(score) });
    expect(dups()).toEqual([[undefined, undefined], [undefined, "f"]]);
  });

  it("opening a file stays a plain reading: nothing is written", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="n1" pname="b" oct="4" dur="2" accid="n"/><note xml:id="n2" pname="b" oct="4" dur="2" accid.ges="f"/>
    </layer></staff></measure>`, inKey("1f")));
    syncGesturalAccidentals(score, contexts); // the file says ♭ where the page reads ♮: the page wins, as it always did
    const note = noteIn(score.scoreEl);
    expect([writtenAccid(note("n2")), gesturalAccid(note("n2"))]).toEqual([undefined, undefined]);
  });
});

// The corpus is committed (fixtures/README.md); without it this fails.
const brandenburg = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/Bach-JS_BrandenburgConcert_No2_I_BWV1047.mei");
describe("against a real encoding", () => {
  it("re-derives every one of the Brandenburg's 971 encoded gestural accidentals, and adds none", () => {
    const { score } = scoreFrom(readFileSync(brandenburg, "utf8"));
    const notes = findAll(score.scoreEl, "note");
    const encoded = new Map(notes.map((n) => [n, gesturalAccid(n)]));
    for (const n of notes) delete n.attrs["accid.ges"];
    syncGesturalAccidentals(score, resolveContexts(score));
    const differ = notes.filter((n) => gesturalAccid(n) !== encoded.get(n));
    expect([...encoded.values()].filter(Boolean)).toHaveLength(971);
    expect(differ.map((n) => n.attrs["xml:id"])).toEqual([]);
  });
});

describe("spellMidi (MIDI entry)", () => {
  const plain = () => 0;
  const spell = (midi: number, keysig: string, at: (p: string, o: number) => number = (p) => (keysig === "1f" && p === "b" ? -1 : 0)) => spellMidi(midi, keyFifths(keysig), at);

  it("under one flat: B♭ is a plain B, B is B♮ written", () => {
    expect(spell(70, "1f")).toEqual({ pname: "b", oct: 4 });
    expect(spell(71, "1f")).toEqual({ pname: "b", oct: 4, accid: "n" });
    expect(spell(61, "1f")).toEqual({ pname: "c", oct: 4, accid: "s" }); // D minor's leading tone
    expect(spell(63, "1f")).toEqual({ pname: "e", oct: 4, accid: "f" });
  });

  it("in C: C♯ E♭ F♯ G♯ B♭, white keys plain", () => {
    expect([61, 63, 66, 68, 70].map((m) => spell(m, "0", plain)).map((p) => p.pname + p.accid)).toEqual(["cs", "ef", "fs", "gs", "bf"]);
    expect(spell(60, "0", plain)).toEqual({ pname: "c", oct: 4 });
  });

  it("sharp keys spell their own notes plain and the rest toward the key", () => {
    const d = (p: string) => (p === "f" || p === "c" ? 1 : 0);
    expect(spell(66, "2s", d)).toEqual({ pname: "f", oct: 4 });
    expect(spell(65, "2s", d)).toEqual({ pname: "f", oct: 4, accid: "n" });
    expect(spell(70, "2s", d)).toEqual({ pname: "a", oct: 4, accid: "s" }); // B minor's leading tone
    // a white key is its own letter: B major's G is G♮ (not F𝄪), E major's C is C♮ (not B♯)
    expect(spell(67, "5s", (p) => ("fcgda".includes(p) ? 1 : 0))).toEqual({ pname: "g", oct: 4, accid: "n" });
    expect(spell(60, "4s", (p) => ("fcgd".includes(p) ? 1 : 0))).toEqual({ pname: "c", oct: 4, accid: "n" });
    expect(spell(64, "6f", (p) => ("beadgc".includes(p) ? -1 : 0))).toEqual({ pname: "e", oct: 4, accid: "n" });
  });

  it("an accidental already in the measure wins: after B♮ under one flat, B is plain and B♭ needs its flat", () => {
    const afterNatural = () => 0;
    expect(spell(71, "1f", afterNatural)).toEqual({ pname: "b", oct: 4 });
    expect(spell(70, "1f", afterNatural)).toEqual({ pname: "b", oct: 4, accid: "f" });
  });

  it("octaves follow the letter (B♯3 / C♭5 sit across the octave line)", () => {
    expect(spell(60, "7s", () => 1)).toEqual({ pname: "b", oct: 3 }); // seven sharps: every letter sharp
    expect(spell(71, "7f", () => -1)).toEqual({ pname: "c", oct: 5 }); // seven flats: every letter flat
  });
});

describe("alterationsBefore", () => {
  it("reads the key, then written accidentals strictly before the event", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="n1" pname="b" oct="4" dur="4"/><note xml:id="n2" pname="b" oct="4" dur="4" accid="n"/>
      <note xml:id="n3" pname="g" oct="4" dur="4"/><note xml:id="n4" pname="b" oct="4" dur="4"/>
    </layer></staff></measure>`, inKey("1f")));
    buildEventIndex(score);
    expect(alterationsBefore(score, contexts, 0, 1, "n2")("b", 4)).toBe(-1);
    expect(alterationsBefore(score, contexts, 0, 1, "n4")("b", 4)).toBe(0);
    expect(alterationsBefore(score, contexts, 0, 1, "n4")("b", 3)).toBe(-1);
  });

  // The Album campaign (2026-11-26): the target was looked
  // for among the staff's NOTES, so a rest was never found and every written
  // accidental of the measure counted as "before" it — later ones included.
  const twoVoices = (voice2: string, voice1 = `<note xml:id="a1" pname="a" oct="4" dur="2"/><note xml:id="a2" pname="d" oct="4" dur="2" accid="s"/>`) => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${voice1}</layer><layer n="2">${voice2}</layer></staff></measure>`, inKey("0")));
    buildEventIndex(score);
    return (id: string) => alterationsBefore(score, contexts, 0, 1, id);
  };

  it("finds a rest: an accidental LATER in another voice is not before it", () => {
    const before = twoVoices(`<rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="4"/><rest xml:id="r3" dur="4"/><rest xml:id="r4" dur="4"/>`);
    expect(before("r1")("d", 4)).toBe(0);
    expect(before("r2")("d", 4)).toBe(0);
    expect(before("r4")("d", 4)).toBe(1); // the D♯ of beat 3 is before beat 4
  });

  it("finds a measure rest, a space, and a rest inside a tuplet", () => {
    expect(twoVoices(`<mRest xml:id="mr"/>`)("mr")("d", 4)).toBe(0);
    const spaced = twoVoices(`<space xml:id="s1" dur="2"/><space xml:id="s2" dur="4"/><space xml:id="s3" dur="4"/>`);
    expect(spaced("s1")("d", 4)).toBe(0);
    expect(spaced("s3")("d", 4)).toBe(1);
    const tuplet = twoVoices(`<rest xml:id="r1" dur="2"/><tuplet num="3" numbase="2"><rest xml:id="t1" dur="8"/><rest xml:id="t2" dur="8"/><rest xml:id="t3" dur="8"/></tuplet><rest xml:id="r2" dur="4"/>`);
    expect(tuplet("r1")("d", 4)).toBe(0);
    expect(tuplet("t2")("d", 4)).toBe(1); // inside beat 3, after its start
  });

  it("at the same moment, reads as the pass that writes @accid.ges does: an earlier voice is before, a later one is not", () => {
    // voice 1 has the D♯ on beat 1; voice 2's beat 1 comes after it on the page's reading
    const below = twoVoices(`<rest xml:id="r1" dur="1"/>`, `<note xml:id="a1" pname="d" oct="4" dur="1" accid="s"/>`);
    expect(below("r1")("d", 4)).toBe(1);
    // and voice 1's beat 1 is NOT after voice 2's D♯ of the same moment
    const above = twoVoices(`<note xml:id="b1" pname="d" oct="4" dur="1" accid="s"/>`, `<rest xml:id="r1" dur="1"/>`);
    expect(above("r1")("d", 4)).toBe(0);
  });

  it("a grace note's accidental is before the note it leans on", () => {
    const before = twoVoices(`<mRest xml:id="mr"/>`, `<note xml:id="g1" pname="d" oct="4" dur="8" grace="unacc" accid="s"/><note xml:id="a1" pname="e" oct="4" dur="1"/>`);
    expect(before("a1")("d", 4)).toBe(1);
    expect(before("g1")("d", 4)).toBe(0);
  });

  it("a note that JOINS an event (a chord note added) has the event's own accidentals before it", () => {
    // A major: the held C♮ is written; a C♯ added to it needs its sharp, the key no longer speaks for it
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">
      <note xml:id="held" pname="c" oct="4" dur="1" accid="n"/>
    </layer></staff></measure>`, inKey("3s")));
    buildEventIndex(score);
    expect(alterationsBefore(score, contexts, 0, 1, "held")("c", 4)).toBe(1); // taking its place: the key's C♯
    expect(alterationsBefore(score, contexts, 0, 1, "held", true)("c", 4)).toBe(0); // joining it: after its ♮
  });

  it("a target it cannot find is not guessed: no spelling is silent there, so the accidental is written", () => {
    const before = twoVoices(`<mRest xml:id="mr"/>`);
    expect(before("nowhere")("d", 4)).toBeNaN();
    expect(spellMidi(62, 0, before("nowhere"))).toEqual({ pname: "d", oct: 4, accid: "n" });
    expect(spellMidi(61, 0, before("nowhere"))).toEqual({ pname: "c", oct: 4, accid: "s" });
  });
});
