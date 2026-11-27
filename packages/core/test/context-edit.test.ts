import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, resolveContexts, planContextChange, ChangeContextCommand, findAll, type CommandContext } from "../src/index.js";
import { scoreFrom, mei, measure } from "./helpers.js";

const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });

describe("ChangeContextCommand", () => {
  it("edits the INITIAL defs at measure 0 (attrs win, child elements removed)", () => {
    const xml = `<?xml version="1.0"?>
<mei xmlns="http://www.music-encoding.org/ns/mei">
  <music><body><mdiv><score>
    <scoreDef meter.count="4" meter.unit="4">
      <staffGrp>
        <staffDef n="1" lines="5" clef.shape="G" clef.line="2"><keySig sig="1f"/></staffDef>
        <staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>
      </staffGrp>
    </scoreDef>
    <section>${measure(1)} ${measure(2)}</section>
  </score></mdiv></body></music></mei>`;
    const { score } = scoreFrom(xml);
    new ChangeContextCommand(0, { keysig: "3s", meter: { count: "3", unit: "4" } }).apply(ctxFor(score));
    const contexts = resolveContexts(score);
    expect(contexts[0]!.get(1)!.keysig).toBe("3s");
    expect(contexts[0]!.get(2)!.keysig).toBe("3s");
    expect(contexts[0]!.get(1)!.meter).toEqual({ count: "3", unit: "4" });
    // the per-staff <keySig sig="1f"> override is gone
    expect(findAll(score.scoreDef, "keySig")).toHaveLength(0);
  });

  it("inserts an interleaved scoreDef mid-piece and merges repeated changes", () => {
    const { score } = scoreFrom(mei(`${measure(1)} ${measure(2)} ${measure(3)}`));
    new ChangeContextCommand(1, { keysig: "2f" }).apply(ctxFor(score));
    let contexts = resolveContexts(score);
    expect(contexts[0]!.get(1)!.keysig).toBe("0");
    expect(contexts[1]!.get(1)!.keysig).toBe("2f");
    expect(contexts[2]!.get(1)!.keysig).toBe("2f");
    // change the key again at the same spot: merges, no def stacking
    new ChangeContextCommand(1, { keysig: "4s" }).apply(ctxFor(score));
    contexts = resolveContexts(score);
    expect(contexts[1]!.get(1)!.keysig).toBe("4s");
    const defs = score.items.filter((i) => i.kind === "def");
    expect(defs).toHaveLength(1);
  });

  it("clef changes are staff-local via an INLINE clef before the barline", () => {
    const { score } = scoreFrom(mei(`${measure(1)} ${measure(2)}`));
    new ChangeContextCommand(1, { clef: { shape: "C", line: 3 }, staffN: 2 }).apply(ctxFor(score));
    const contexts = resolveContexts(score);
    expect(contexts[1]!.get(2)!.clef).toEqual({ shape: "C", line: 3 });
    expect(contexts[1]!.get(1)!.clef).toEqual({ shape: "G", line: 2 }); // untouched
    expect(contexts[0]!.get(2)!.clef).toEqual({ shape: "F", line: 4 }); // before: unchanged
    // the encoding survives full-document renders: an inline <clef> at the
    // end of the PREVIOUS measure's staff-2 layer (not a staffDef)
    const clefs = findAll(score.measures[0]!, "clef");
    expect(clefs).toHaveLength(1);
    expect(clefs[0]!.attrs["shape"]).toBe("C");
    expect(score.items.filter((i) => i.kind === "def")).toHaveLength(0);
    // changing again MERGES into the same inline clef (no stacking)
    new ChangeContextCommand(1, { clef: { shape: "F", line: 3 }, staffN: 2 }).apply(ctxFor(score));
    expect(findAll(score.measures[0]!, "clef")).toHaveLength(1);
    expect(resolveContexts(score)[1]!.get(2)!.clef).toEqual({ shape: "F", line: 3 });
  });

  it("meter plan refuses when existing content no longer fits, allows mRests", () => {
    const body = `
      ${measure(1)}
      <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><mRest/></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`;
    const { score, contexts } = scoreFrom(mei(body));
    // m1 holds whole notes: 3/4 would break it
    expect(planContextChange(score, contexts, 0, { meter: { count: "3", unit: "4" } }).ok).toBe(false);
    // m2 is all mRests: any meter fits
    expect(planContextChange(score, contexts, 1, { meter: { count: "7", unit: "8" } }).ok).toBe(true);
    // a keysig change never needs duration validation
    expect(planContextChange(score, contexts, 0, { keysig: "5s" }).ok).toBe(true);
  });

  it("apply-then-revert restores the document byte-identically (both paths)", () => {
    const xml = mei(`${measure(1)} ${measure(2)}`, `meter.count="4" meter.unit="4" keysig="1s"`);
    const { score } = scoreFrom(xml);
    const snap = () => serialize(score.scoreEl);
    const before = snap();
    const initial = new ChangeContextCommand(0, { keysig: "4f", meter: { count: "6", unit: "8" }, clef: { shape: "C", line: 4 }, staffN: 1 });
    initial.apply(ctxFor(score));
    initial.revert(ctxFor(score));
    expect(snap()).toBe(before);
    const mid = new ChangeContextCommand(1, { keysig: "4f", clef: { shape: "C", line: 4 }, staffN: 1 });
    mid.apply(ctxFor(score));
    mid.revert(ctxFor(score));
    expect(snap()).toBe(before);
  });
});

// Phase 12, slice 8.
describe("ChangeContextCommand: a refused change leaves the document as it found it", () => {
  const doc = () => scoreFrom(mei(`${measure(1)} ${measure(2)} ${measure(3)}`));

  it("the plan refuses a clef on a staff the score does not have", () => {
    const { score, contexts } = doc();
    expect(planContextChange(score, contexts, 0, { clef: { shape: "F", line: 4 }, staffN: 9 })).toMatchObject({ ok: false });
    expect(planContextChange(score, contexts, 2, { keysig: "3f", clef: { shape: "F", line: 4 }, staffN: 9 })).toMatchObject({ ok: false });
    expect(planContextChange(score, contexts, 2, { clef: { shape: "F", line: 4 }, staffN: 2 })).toEqual({ ok: true });
  });

  it("a key AND a clef on a missing staff: the command throws and has written nothing — at the first measure and later", () => {
    for (const at of [0, 1]) {
      const { score } = doc();
      const before = serialize(score.scoreEl);
      expect(() => new ChangeContextCommand(at, { keysig: "3f", clef: { shape: "F", line: 4 }, staffN: 9 }).apply(ctxFor(score))).toThrow();
      expect(serialize(score.scoreEl)).toBe(before);
    }
  });
});

// The Album campaign (2026-11-26): 17 pieces print C or ¢; the meter select
// wrote numerals. The symbol stands BESIDE the count and unit, so capacity and
// validation read what they always read.
describe("ChangeContextCommand: the meter's symbol (C, ¢)", () => {
  const BODY = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="4" dur="1"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="r1"/></layer></staff></measure>
    <measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="b" pname="d" oct="4" dur="1"/></layer></staff><staff n="2"><layer n="1"><mRest xml:id="r2"/></layer></staff></measure>`;
  const meterAt = (score: ReturnType<typeof scoreFrom>["score"], m: number) => resolveContexts(score)[m]!.get(1)!.meter;

  it("C at the first measure: 4/4 with the symbol; a plain 4/4 after it takes the symbol away again", () => {
    const { score } = scoreFrom(mei(BODY));
    const before = serialize(score.scoreEl);
    const cmd = new ChangeContextCommand(0, { meter: { count: "4", unit: "4", sym: "common" } });
    cmd.apply({ score, index: buildEventIndex(score) });
    expect(meterAt(score, 0)).toMatchObject({ count: "4", unit: "4", sym: "common" });
    cmd.revert({ score, index: buildEventIndex(score) });
    expect(serialize(score.scoreEl)).toBe(before);
    cmd.apply({ score, index: buildEventIndex(score) });
    new ChangeContextCommand(0, { meter: { count: "4", unit: "4" } }).apply({ score, index: buildEventIndex(score) });
    expect(meterAt(score, 0).sym).toBeUndefined();
  });

  it("¢ mid-piece: 2/2 with the symbol from that measure on, the first measure untouched; reverts to the byte", () => {
    const { score } = scoreFrom(mei(BODY));
    const before = serialize(score.scoreEl);
    const cmd = new ChangeContextCommand(1, { meter: { count: "2", unit: "2", sym: "cut" } });
    cmd.apply({ score, index: buildEventIndex(score) });
    expect(meterAt(score, 0).sym).toBeUndefined();
    expect(meterAt(score, 1)).toMatchObject({ count: "2", unit: "2", sym: "cut" });
    cmd.revert({ score, index: buildEventIndex(score) });
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the plan reads the count and the unit, as for any meter: a C over a 3/4 measure is refused", () => {
    const { score, contexts } = scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="2" dots="1"/></layer></staff><staff n="2"><layer n="1"><mRest/></layer></staff></measure>`, `meter.count="3" meter.unit="4" keysig="0"`));
    expect(planContextChange(score, contexts, 0, { meter: { count: "4", unit: "4", sym: "common" } }).ok).toBe(false);
  });
});

