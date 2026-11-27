/**
 * Respell: one note under its other name, sounding what it did (phase 14,
 * slice 5; the Album campaign's bug 7, 2026-11-26 — a MIDI key under flats
 * enters A♭ where the print has G♯, and nothing could give one note of a
 * chord another letter: 36 notes in 12 pieces were saved enharmonically,
 * and a tie into such a note was refused). The user, 2026-11-27: "Ok for
 * bug 7" — one key, on a chord the picker asks which note.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, findAll, writtenAccid, gesturalAccid, syncGesturalAccidentals, WithGesturalAccidentals, RespellCommand, type CommandContext } from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const inKey = (keysig: string) => `meter.count="4" meter.unit="4" keysig="${keysig}"`;
const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ALTER: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };

/** One staff, one voice, in step as an opened file is. */
function opened(keysig: string, layer: string) {
  const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1">${layer}</layer></staff><staff n="2"><layer n="1"><mRest xml:id="x"/></layer></staff></measure>`, inKey(keysig)));
  syncGesturalAccidentals(score, contexts);
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  const note = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!;
  /** letter+octave, [written, gestural], and the MIDI key it sounds. */
  const read = (id: string) => {
    const n = note(id);
    const accid = writtenAccid(n) ?? gesturalAccid(n);
    return { name: `${n.attrs["pname"]}${n.attrs["oct"]}`, written: writtenAccid(n), midi: (Number(n.attrs["oct"]) + 1) * 12 + STEP[n.attrs["pname"]!]! + (accid === undefined ? 0 : ALTER[accid]!) };
  };
  /** As the editor runs it: through the pass over the accidentals. */
  const respell = (eventId: string, noteId?: string) => {
    const cmd = new WithGesturalAccidentals(new RespellCommand(eventId, noteId));
    const before = serialize(score.scoreEl);
    cmd.apply(ctx());
    return { undone: () => (cmd.revert(ctx()), serialize(score.scoreEl) === before) };
  };
  return { score, ctx, read, respell };
}

describe("RespellCommand", () => {
  it("A♭ under one flat becomes G♯, the same key; again, and it is A♭ as it was", () => {
    const d = opened("1f", `<note xml:id="n" pname="a" oct="4" dur="1" accid="f"/>`);
    const original = serialize(d.score.scoreEl);
    d.respell("n");
    expect(d.read("n")).toEqual({ name: "g4", written: "s", midi: 68 });
    d.respell("n");
    expect(d.read("n")).toEqual({ name: "a4", written: "f", midi: 68 });
    expect(serialize(d.score.scoreEl)).toBe(original);
  });

  it("one respell is one undo step, to the byte", () => {
    const d = opened("1f", `<note xml:id="n" pname="a" oct="4" dur="1" accid="f"/>`);
    expect(d.respell("n").undone()).toBe(true);
  });

  it("a sign is written only where the page needs one: B♯ in C is a plain C, and C under seven sharps needs its ♮", () => {
    const c = opened("0", `<note xml:id="n" pname="b" oct="3" dur="1" accid="s"/>`);
    c.respell("n");
    expect(c.read("n")).toEqual({ name: "c4", written: undefined, midi: 60 }); // the octave line is crossed with it
    const sharps = opened("7s", `<note xml:id="n" pname="b" oct="3" dur="1"/>`); // B♯ by the key
    sharps.respell("n");
    expect(sharps.read("n")).toEqual({ name: "c4", written: "n", midi: 60 });
  });

  it("E♯ ↔ F, C♭ ↔ B, F♭ ↔ E: the white keys that have a second plain name", () => {
    for (const [layer, name, midi] of [
      [`<note xml:id="n" pname="f" oct="4" dur="1"/>`, "e4", 65],
      [`<note xml:id="n" pname="b" oct="4" dur="1"/>`, "c5", 71],
      [`<note xml:id="n" pname="e" oct="4" dur="1"/>`, "f4", 64],
    ] as [string, string, number][]) {
      const d = opened("0", layer);
      d.respell("n");
      expect([d.read("n").name, d.read("n").midi]).toEqual([name, midi]);
    }
  });

  it("the notes after it keep their pitch (the pass): an A that read this A♭ gets its own flat", () => {
    const d = opened("0", `<note xml:id="n" pname="a" oct="4" dur="2" accid="f"/><note xml:id="after" pname="a" oct="4" dur="2"/>`);
    expect(d.read("after").midi).toBe(68);
    d.respell("n");
    expect(d.read("n")).toEqual({ name: "g4", written: "s", midi: 68 });
    expect(d.read("after")).toEqual({ name: "a4", written: "f", midi: 68 });
  });

  it("one note of a chord, named: the others are not touched", () => {
    const d = opened("1f", `<chord xml:id="c" dur="1"><note xml:id="c1" pname="a" oct="4" accid="f"/><note xml:id="c2" pname="d" oct="5"/><note xml:id="c3" pname="f" oct="5" accid="s"/></chord>`);
    expect(d.respell("c", "c1").undone()).toBe(true);
    d.respell("c", "c1");
    expect([d.read("c1"), d.read("c2").name, d.read("c3")]).toEqual([{ name: "g4", written: "s", midi: 68 }, "d5", { name: "f5", written: "s", midi: 78 }]);
  });

  it("a note with a double accidental comes back to a plain name", () => {
    const d = opened("0", `<note xml:id="n" pname="f" oct="4" dur="1" accid="x"/>`);
    d.respell("n");
    expect(d.read("n")).toEqual({ name: "g4", written: undefined, midi: 67 });
  });

  it("refuses, with the reason, and changes nothing", () => {
    const cases: [string, string, string | undefined, RegExp][] = [
      // D, G and A have no second name without a double accidental
      [`<note xml:id="n" pname="d" oct="4" dur="1"/>`, "n", undefined, /no other name/],
      // a tie holds one name on both sides
      [`<note xml:id="n" pname="a" oct="4" dur="2" accid="f" tie="i"/><note xml:id="m" pname="a" oct="4" dur="2" tie="t"/>`, "n", undefined, /tie/],
      [`<note xml:id="n" pname="a" oct="4" dur="2" accid="f" tie="i"/><note xml:id="m" pname="a" oct="4" dur="2" tie="t"/>`, "m", undefined, /tie/],
      // the chord already has a note written there
      [`<chord xml:id="c" dur="1"><note xml:id="c0" pname="g" oct="4" accid="n"/><note xml:id="c1" pname="a" oct="4" accid="f"/></chord>`, "c", "c1", /already/],
      // a chord, and no note named
      [`<chord xml:id="c" dur="1"><note xml:id="c0" pname="e" oct="4"/><note xml:id="c1" pname="a" oct="4" accid="f"/></chord>`, "c", undefined, /which note/],
      // a rest
      [`<rest xml:id="r" dur="1"/>`, "r", undefined, /note/],
    ];
    for (const [layer, eventId, noteId, why] of cases) {
      const d = opened("0", layer);
      const before = serialize(d.score.scoreEl);
      expect(() => new RespellCommand(eventId, noteId).apply(d.ctx())).toThrow(why);
      expect(serialize(d.score.scoreEl)).toBe(before);
    }
  });

  it("a <tie> element counts as a tie too", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="n" pname="a" oct="4" dur="2" accid="f"/><note xml:id="m" pname="a" oct="4" dur="2"/></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff><tie startid="#n" endid="#m"/></measure>`, inKey("0")));
    syncGesturalAccidentals(score, contexts);
    expect(() => new RespellCommand("n").apply({ score, index: buildEventIndex(score) })).toThrow(/tie/);
  });
});
