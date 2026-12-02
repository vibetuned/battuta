/**
 * Pickups and short measures (phase 14, slice 3; the Album campaign,
 * 2026-11-26: 28 pieces had their upbeat and their short last bar padded
 * with rests, and their measure numbers ran one ahead of the print).
 *
 * The user's decisions (2026-11-27): one toggle on the caret's measure; an
 * opening pickup is measure 0; a short measure holds no measure rest.
 */
import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, findAll, childElements, frac, layerDuration, fCmp, validateMeasureDurations, resolveContexts, copyBlock, planPasteReplace,
  ShortMeasureCommand, AddVoiceCommand, AddStaffCommand, MeasureRepeatCycleCommand, type CoreElement, type CommandContext,
} from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const FOUR = () => frac(4, 4);
const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });
const m = (n: number, staff1: string, staff2 = `<layer n="1"><mRest xml:id="m${n}s2r"/></layer>`) => `<measure n="${n}" xml:id="m${n}"><staff n="1">${staff1}</staff><staff n="2">${staff2}</staff></measure>`;
const FULL = (n: number) => m(n, `<layer n="1"><note xml:id="m${n}n" pname="c" oct="4" dur="1"/></layer>`);
/** A layer's events as "tag/dur" (dots as "."). */
const layerText = (layer: CoreElement) => childElements(layer).map((e) => `${e.tag}${e.attrs["pname"] ?? ""}/${e.attrs["dur"] ?? "-"}${e.attrs["dots"] ? "." : ""}`).join(" ");
const layers = (score: ReturnType<typeof scoreFrom>["score"], measureIndex: number) => findAll(score.measures[measureIndex]!, "layer").map(layerText);
const numbers = (score: ReturnType<typeof scoreFrom>["score"]) => score.measures.map((x) => x.attrs["n"]);

describe("ShortMeasureCommand", () => {
  it("an opening pickup: the rests every voice begins with go, the measure is marked and becomes 0; undone, the bytes come back", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest xml:id="r" dur="2" dots="1"/><note xml:id="up" pname="g" oct="4" dur="4"/></layer>`)} ${FULL(2)} ${FULL(3)}`));
    const before = serialize(score.scoreEl);
    const cmd = new ShortMeasureCommand(0, FOUR);
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("pickup");
    expect(layers(score, 0)).toEqual(["noteg/4", "rest/4"]); // the other staff's measure rest is written out at the pickup's length
    expect(score.measures[0]!.attrs["metcon"]).toBe("false");
    expect(numbers(score)).toEqual(["0", "1", "2"]);
    expect(findAll(score.measures[0]!, "mRest")).toHaveLength(0);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    cmd.apply(ctxFor(score)); // redone: the same ids
    const once = serialize(score.scoreEl);
    cmd.revert(ctxFor(score));
    cmd.apply(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(once);
  });

  it("a short close: with no rests in common at the start, the ones at the END go — and the numbers stay", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${m(2, `<layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><rest xml:id="r" dur="2"/></layer>`, `<layer n="1"><note xml:id="b" pname="c" oct="3" dur="4"/><rest xml:id="r2" dur="4"/><rest xml:id="r3" dur="2"/></layer>`)}`));
    const cmd = new ShortMeasureCommand(1, FOUR);
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("close");
    expect(layers(score, 1)).toEqual(["notec/2", "notec/4 rest/4"]);
    expect(score.measures[1]!.attrs["metcon"]).toBe("false");
    expect(numbers(score)).toEqual(["1", "2"]);
  });

  it("a clef that ends the voice — the next measure's, stored here — is not an event: the rests before it are cut, and it stays last (round 2: refused in Nos. 13 and 23)", () => {
    const withClef = (n: number) => m(n, `<layer n="1"><note xml:id="a${n}" pname="c" oct="4" dur="4"/><rest xml:id="p${n}" dur="4"/><rest xml:id="q${n}" dur="2"/><clef xml:id="k${n}" shape="F" line="4"/></layer>`, `<layer n="1"><note xml:id="b${n}" pname="c" oct="3" dur="4"/><rest dur="4"/><rest dur="2"/></layer>`);
    const { score } = scoreFrom(mei(FULL(1) + withClef(2) + FULL(3)));
    const before = serialize(score.scoreEl);
    const cmd = new ShortMeasureCommand(1, FOUR);
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("close");
    const voice = findAll(score.measures[1]!, "layer")[0]!;
    expect(childElements(voice).map((c) => c.tag)).toEqual(["note", "clef"]);
    // filled out again: the rests come back BEFORE the clef, which still ends the voice
    const fill = new ShortMeasureCommand(1, FOUR);
    fill.apply(ctxFor(score));
    expect(childElements(voice).map((c) => c.tag)).toEqual(["note", "rest", "clef"]);
    expect(layerDuration(voice).total).toEqual(frac(1, 1));
    fill.revert(ctxFor(score));
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the cut is what ALL voices share: a rest longer than it keeps what is left, next to the notes", () => {
    // staff 1 rests for three quarters, staff 2 for two: the pickup is a half measure
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest dur="2" dots="1"/><note pname="g" oct="4" dur="4"/></layer>`, `<layer n="1"><rest dur="2"/><note pname="c" oct="3" dur="2"/></layer>`)} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(score));
    expect(layers(score, 0)).toEqual(["rest/4 noteg/4", "notec/2"]);
  });

  it("two voices in a staff both count, and a rest inside a beam or a tuplet is not the measure's edge", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest dur="2"/><note pname="g" oct="4" dur="2"/></layer><layer n="2"><rest dur="2"/><beam><rest dur="8"/><note pname="e" oct="4" dur="8"/></beam><note pname="e" oct="4" dur="4"/></layer>`)} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(score));
    expect(layers(score, 0)).toEqual(["noteg/2", "beam/- notee/4", "rest/2"]);
  });

  it("refuses, with the reason, and changes nothing: an empty measure, and a full one", () => {
    for (const [body, why] of [
      [`${m(1, `<layer n="1"><mRest xml:id="e"/></layer>`)} ${FULL(2)}`, /nothing is entered/],
      [`${m(1, `<layer n="1"><rest dur="2"/><rest dur="2"/></layer>`)} ${FULL(2)}`, /nothing is entered/],
      [`${m(1, `<layer n="1"><note pname="c" oct="4" dur="2"/><rest dur="4"/><note pname="d" oct="4" dur="4"/></layer>`, `<layer n="1"><note pname="c" oct="3" dur="1"/></layer>`)} ${FULL(2)}`, /no rests in common/],
    ] as [string, RegExp][]) {
      const { score } = scoreFrom(mei(body));
      const before = serialize(score.scoreEl);
      expect(() => new ShortMeasureCommand(0, FOUR).apply(ctxFor(score))).toThrow(why);
      expect(serialize(score.scoreEl)).toBe(before);
    }
  });

  it("the same toggle fills a short measure out again: a pickup at its start, with its number back; any other at its end", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest dur="2" dots="1"/><note pname="g" oct="4" dur="4"/></layer>`)} ${m(2, `<layer n="1"><note pname="c" oct="5" dur="2"/><rest dur="2"/></layer>`, `<layer n="1"><note pname="c" oct="3" dur="2"/><rest dur="2"/></layer>`)}`));
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(score));
    new ShortMeasureCommand(1, FOUR).apply(ctxFor(score));
    expect(numbers(score)).toEqual(["0", "1"]);
    const back0 = new ShortMeasureCommand(0, FOUR);
    back0.apply(ctxFor(score));
    expect(back0.made).toBe("full");
    expect(layers(score, 0)).toEqual(["rest/2. noteg/4", "rest/2. rest/4"]);
    expect(score.measures[0]!.attrs["metcon"]).toBeUndefined();
    expect(numbers(score)).toEqual(["1", "2"]);
    new ShortMeasureCommand(1, FOUR).apply(ctxFor(score));
    expect(layers(score, 1)).toEqual(["notec/2 rest/2", "notec/2 rest/2"]);
    for (const measure of score.measures) {
      expect(validateMeasureDurations(measure, { count: "4", unit: "4" })).toHaveLength(0);
      for (const layer of findAll(measure, "layer")) expect(fCmp(layerDuration(layer).total, frac(4, 4))).toBe(0);
    }
  });

  it("numbers that are not plain numbers are left alone", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest dur="2" dots="1"/><note pname="g" oct="4" dur="4"/></layer>`).replace('n="1" xml:id="m1"', 'n="1a" xml:id="m1"')} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(score));
    expect(numbers(score)).toEqual(["1a", "2"]);
    expect(score.measures[0]!.attrs["metcon"]).toBe("false");
  });
});

// A short measure's rule — its voices all as long as it is, and no measure
// rest in it — has to hold after the toggle too: `metcon="false"` is exempt
// from the duration check, so nothing else would say (2026-11-27).
describe("a short measure stays one, whatever is done around it", () => {
  const PICKUP = m(1, `<layer n="1"><rest dur="2" dots="1"/><note xml:id="up" pname="g" oct="4" dur="4"/></layer>`);
  const withPickup = () => {
    const { score } = scoreFrom(mei(`${PICKUP} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(score));
    return score;
  };

  it("a voice added over it gets rests of ITS length, and a measure rest everywhere else", () => {
    const score = withPickup();
    new AddVoiceCommand(1, 0).apply(ctxFor(score));
    expect(layers(score, 0)).toEqual(["noteg/4", "rest/4", "rest/4"]);
    expect(layers(score, 1)).toContain("mRest/-");
  });

  it("a staff added too", () => {
    const score = withPickup();
    new AddStaffCommand().apply(ctxFor(score));
    expect(layers(score, 0)).toEqual(["noteg/4", "rest/4", "rest/4"]);
  });

  it("a measure repeat stands for a whole measure: refused in a short one, and nothing changes", () => {
    const score = withPickup();
    const before = serialize(score.scoreEl);
    expect(() => new MeasureRepeatCycleCommand(0, 1, 1).apply(ctxFor(score))).toThrow(/short/);
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a paste is held to the short measure's own length: a full measure is refused there, its own upbeat is not", () => {
    const score = withPickup();
    const contexts = resolveContexts(score);
    const full = copyBlock(score, contexts, { measureFrom: 1, measureTo: 1, staffFrom: 1, staffTo: 1 })!;
    const plan = planPasteReplace(score, contexts, full, 0, 1);
    expect(plan.ok).toBe(false);
    expect(plan.ok ? "" : plan.reason).toMatch(/1\/4/); // …the target measure holds a quarter
    const upbeat = copyBlock(score, contexts, { measureFrom: 0, measureTo: 0, staffFrom: 1, staffTo: 1 })!;
    expect(planPasteReplace(score, contexts, upbeat, 0, 1).ok).toBe(true);
    expect(planPasteReplace(score, contexts, upbeat, 1, 1).ok).toBe(false); // and an upbeat does not fill a full measure
  });

  it("filled out: a voice that holds a measure rest — a pickup from another tool — is left as it is", () => {
    const { score } = scoreFrom(mei(`${PICKUP.replace('<measure n="1"', '<measure metcon="false" n="1"').replace('<rest dur="2" dots="1"/>', "")} ${FULL(2)}`));
    const cmd = new ShortMeasureCommand(0, FOUR);
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("full");
    expect(layers(score, 0)).toEqual(["rest/2. noteg/4", "mRest/-"]);
    for (const measure of score.measures) expect(validateMeasureDurations(measure, { count: "4", unit: "4" })).toHaveLength(0);
  });

  it("a mark on a rest the cut would take is not left hanging: refused, with the reason", () => {
    const body = `${m(1, `<layer n="1"><rest xml:id="lead" dur="2" dots="1"/><note xml:id="up" pname="g" oct="4" dur="4"/></layer>`).replace("</measure>", `<fermata xml:id="f" staff="1" startid="#lead"/></measure>`)} ${FULL(2)}`;
    const { score } = scoreFrom(mei(body));
    const before = serialize(score.scoreEl);
    expect(() => new ShortMeasureCommand(0, FOUR).apply(ctxFor(score))).toThrow(/mark|fermata/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

