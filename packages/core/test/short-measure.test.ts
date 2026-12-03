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
  ShortMeasureCommand, AddVoiceCommand, AddStaffCommand, MeasureRepeatCycleCommand, InsertMeasuresCommand, DeleteMeasuresCommand, ToggleVoltaCommand, ChangeContextCommand, measureNumbers, type CoreElement, type CommandContext,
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


describe("a rest the print has at the edge of a short measure: the caret says which (the second round, 2026-12-02)", () => {
  // a pickup of "eighth rest, eighth note", typed after the padding; and a short close of "quarter note, quarter rest"
  const PICKUP = `<layer n="1"><rest xml:id="pad" dur="2" dots="1"/><rest xml:id="printed" dur="8"/><note xml:id="up" pname="g" oct="4" dur="8"/></layer>`;
  const CLOSE = `<layer n="1"><note xml:id="last" pname="c" oct="4" dur="4"/><rest xml:id="printed" dur="4"/><rest xml:id="pad" dur="2"/></layer>`;

  it("the caret on a note: every rest at the edge goes, as it always did", () => {
    const { score } = scoreFrom(mei(`${m(1, PICKUP)} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR, "up").apply(ctxFor(score));
    expect(layers(score, 0)).toEqual(["noteg/8", "rest/8"]);
  });

  it("the caret on the printed rest of a pickup: the cut stops in front of it — the rest keeps its id; undo to the byte", () => {
    const { score } = scoreFrom(mei(`${m(1, PICKUP)} ${FULL(2)}`));
    const before = serialize(score.scoreEl);
    const cmd = new ShortMeasureCommand(0, FOUR, "printed");
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("pickup");
    expect(layers(score, 0)).toEqual(["rest/8 noteg/8", "rest/4"]);
    expect(findAll(score.measures[0]!, "rest")[0]!.attrs["xml:id"]).toBe("printed");
    expect(numbers(score)).toEqual(["0", "1"]);
    cmd.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("the caret on the printed rest of a short close: the cut starts behind it", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${m(2, CLOSE)}`));
    const cmd = new ShortMeasureCommand(1, FOUR, "printed");
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("close");
    expect(layers(score, 1)).toEqual(["notec/4 rest/4", "rest/2"]);
  });

  it("nothing beyond the caret's rest on its side — it is the voice's first event: the other edge is cut", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest xml:id="printed" dur="8"/><note xml:id="up" pname="g" oct="4" dur="8"/><rest xml:id="pad" dur="2" dots="1"/></layer>`)} ${FULL(2)}`));
    const cmd = new ShortMeasureCommand(0, FOUR, "printed");
    cmd.apply(ctxFor(score));
    expect(cmd.made).toBe("close");
    expect(layers(score, 0)).toEqual(["rest/8 noteg/8", "rest/4"]);
  });

  it("another voice sounds through the padding: the cut is still only what all of them rest — the caret can keep more, never take more", () => {
    const two = `<layer n="1"><rest xml:id="pad" dur="2"/><rest xml:id="printed" dur="4"/><note xml:id="up" pname="g" oct="4" dur="4"/></layer><layer n="2"><rest xml:id="p2" dur="4"/><note xml:id="low" pname="c" oct="4" dur="2" dots="1"/></layer>`;
    const { score } = scoreFrom(mei(`${m(1, two)} ${FULL(2)}`));
    new ShortMeasureCommand(0, FOUR, "printed").apply(ctxFor(score));
    expect(layers(score, 0).slice(0, 2)).toEqual(["rest/4 rest/4 noteg/4", "notec/2."]);
  });

  it("a rest between notes is at no edge, and a voice that only rests says nothing: both as with the caret on a note", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest xml:id="pad" dur="2"/><note xml:id="a" pname="g" oct="4" dur="8"/><rest xml:id="mid" dur="8"/><note xml:id="b" pname="a" oct="4" dur="4"/></layer>`, `<layer n="1"><rest xml:id="low" dur="1"/></layer>`)} ${FULL(2)}`));
    const plain = scoreFrom(serialize(score.scoreEl)).score;
    new ShortMeasureCommand(0, FOUR).apply(ctxFor(plain));
    for (const id of ["mid", "low"]) {
      const again = scoreFrom(serialize(score.scoreEl)).score;
      new ShortMeasureCommand(0, FOUR, id).apply(ctxFor(again));
      expect(layers(again, 0)).toEqual(layers(plain, 0));
    }
  });

  it("refused, and nothing changed: the caret's rest is all the silence there is", () => {
    const { score } = scoreFrom(mei(`${m(1, `<layer n="1"><rest xml:id="printed" dur="4"/><note xml:id="n" pname="g" oct="4" dur="2" dots="1"/></layer>`)} ${FULL(2)}`));
    const before = serialize(score.scoreEl);
    expect(() => new ShortMeasureCommand(0, FOUR, "printed").apply(ctxFor(score))).toThrow(/beyond the caret's rest, which is kept/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

// A bar the print splits in two — a short close, a repeat sign or a double
// bar, the upbeat of what follows — is ONE bar: its second part takes the
// number of the first (the second round, 2026-12-02: 17 pieces of op. 68 and
// three of Concone ran one number ahead of the print from there on).
describe("two short measures in a row that fill one measure count as one bar", () => {
  const UPBEAT = (n: number) => m(n, `<layer n="1"><rest xml:id="u${n}r" dur="2" dots="1"/><note xml:id="u${n}" pname="g" oct="4" dur="4"/></layer>`);
  const CLOSE = (n: number) => m(n, `<layer n="1"><note xml:id="c${n}" pname="c" oct="5" dur="2" dots="1"/><rest xml:id="c${n}r" dur="4"/></layer>`);
  /** A measure already short: `length` quarters, of four. */
  const SHORT = (n: number, length: 1 | 2 | 3) => `<measure n="${n}" xml:id="m${n}" metcon="false"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="${length === 1 ? "4" : "2"}"${length === 3 ? ' dots="1"' : ""}/></layer></staff><staff n="2"><layer n="1"><rest dur="${length === 1 ? "4" : "2"}"${length === 3 ? ' dots="1"' : ""}/></layer></staff></measure>`;
  const cut = (score: ReturnType<typeof scoreFrom>["score"], at: number) => {
    const cmd = new ShortMeasureCommand(at, FOUR);
    cmd.apply(ctxFor(score));
    return cmd;
  };

  it("alt+c on the close, then on the upbeat after it: the upbeat takes the close's number and every later measure is one less; undone, the bytes come back", () => {
    const { score } = scoreFrom(mei(`${UPBEAT(1)} ${FULL(2)} ${CLOSE(3)} ${UPBEAT(4)} ${FULL(5)} ${FULL(6)}`));
    cut(score, 0);
    expect(numbers(score)).toEqual(["0", "1", "2", "3", "4", "5"]);
    cut(score, 2); // a short measure on its own: nothing to count again
    expect(numbers(score)).toEqual(["0", "1", "2", "3", "4", "5"]);
    const before = serialize(score.scoreEl);
    const second = cut(score, 3);
    expect(second.made).toBe("pickup");
    expect(numbers(score)).toEqual(["0", "1", "2", "2", "3", "4"]);
    second.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    second.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["0", "1", "2", "2", "3", "4"]);
  });

  it("the other order — the upbeat first, then the close before it — ends the same; and filling either out gives each its number back", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${CLOSE(2)} ${UPBEAT(3)} ${FULL(4)}`));
    cut(score, 2);
    expect(numbers(score)).toEqual(["1", "2", "3", "4"]);
    cut(score, 1);
    expect(numbers(score)).toEqual(["1", "2", "2", "3"]);
    const fill = cut(score, 1);
    expect(fill.made).toBe("full");
    expect(numbers(score)).toEqual(["1", "2", "3", "4"]);
  });

  it("lengths that do not make a measure — 2/4 and 1/4 of 4/4 — are two bars, as before", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${SHORT(2, 2)} ${SHORT(3, 1)} ${FULL(4)}`));
    expect(measureNumbers(score, 1)).toEqual(["1", "2", "3", "4"]);
  });

  it("four halves in a row are two bars: a measure that completes one cannot begin the next", () => {
    const { score } = scoreFrom(mei(`${SHORT(1, 2)} ${SHORT(2, 2)} ${SHORT(3, 2)} ${SHORT(4, 2)} ${FULL(5)}`));
    expect(measureNumbers(score, 1)).toEqual(["1", "1", "2", "2", "3"]);
    // 3/4, 1/4, 3/4: the middle one completes the first and is not the third's upbeat
    const three = scoreFrom(mei(`${SHORT(1, 3)} ${SHORT(2, 1)} ${SHORT(3, 3)} ${FULL(4)}`)).score;
    expect(measureNumbers(three, 1)).toEqual(["1", "1", "2", "3"]);
  });

  it("a first and a second ending that happen to add up are alternatives, not one bar; a second ending and the upbeat after it are one", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} <ending n="1">${SHORT(2, 2)}</ending><ending n="2">${SHORT(3, 2)}</ending> ${FULL(4)}`));
    expect(measureNumbers(score, 1)).toEqual(["1", "2", "3", "4"]);
    const after = scoreFrom(mei(`${FULL(1)} <ending n="1">${SHORT(2, 3)}</ending><ending n="2">${SHORT(3, 3)}</ending> ${SHORT(4, 1)} ${FULL(5)}`)).score;
    expect(measureNumbers(after, 1)).toEqual(["1", "2", "3", "3", "4"]);
    const inside = scoreFrom(mei(`${FULL(1)} <ending n="1">${SHORT(2, 3)} ${SHORT(3, 1)}</ending> ${FULL(4)}`)).score; // both parts in the one ending
    expect(measureNumbers(inside, 1)).toEqual(["1", "2", "2", "3"]);
  });

  it("the meter that counts is the one in force: 2/4 and 1/4 are one bar of 3/4", () => {
    const { score } = scoreFrom(mei(`${SHORT(1, 2)} ${SHORT(2, 1)} ${FULL(3)}`, `meter.count="3" meter.unit="4" keysig="0"`));
    expect(measureNumbers(score, 1)).toEqual(["1", "1", "2"]);
  });

  it("measures added and deleted count the same way: the pair stays one bar, and a part left alone has its own number again", () => {
    const { score } = scoreFrom(mei(`${SHORT(0, 1)} ${FULL(1)} ${SHORT(2, 3)} ${SHORT(3, 1)} ${FULL(4)}`));
    const before = serialize(score.scoreEl);
    const add = new InsertMeasuresCommand(1, 2);
    add.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["0", "1", "2", "3", "4", "4", "5"]);
    add.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    const del = new DeleteMeasuresCommand(2, 1); // the close goes: its upbeat is a bar of its own
    del.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["0", "1", "2", "3"]);
    del.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("cut first, bracketed afterwards: two halves are one bar until each is an ending of its own — and one again when a bracket goes", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${SHORT(2, 2)} ${SHORT(3, 2)} ${FULL(4)}`)); // a file's own numbers: every measure counted
    const first = new ToggleVoltaCommand(1, 1, 1);
    first.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["1", "2", "2", "3"]); // one half in an ending, the other after it: they follow one another
    const before = serialize(score.scoreEl);
    const second = new ToggleVoltaCommand(2, 2, 2);
    second.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["1", "2", "3", "4"]); // a first and a second ending: alternatives
    second.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    second.apply(ctxFor(score));
    new ToggleVoltaCommand(2, 2, 2).apply(ctxFor(score)); // the second bracket taken off
    expect(numbers(score)).toEqual(["1", "2", "2", "3"]);
    new ToggleVoltaCommand(1, 1, 1).apply(ctxFor(score)); // and the first
    expect(numbers(score)).toEqual(["1", "2", "2", "3"]);
    expect(findAll(score.scoreEl, "ending")).toHaveLength(0);
  });

  it("a meter set afterwards counts again: 2/4 and 1/4 are two bars of 4/4 and one of 3/4; undone, the bytes come back", () => {
    const { score } = scoreFrom(mei(`${FULL(1)} ${SHORT(2, 2)} ${SHORT(3, 1)} ${SHORT(4, 3)}`));
    const before = serialize(score.scoreEl);
    const meter = new ChangeContextCommand(1, { meter: { count: "3", unit: "4" } });
    meter.apply(ctxFor(score));
    expect(numbers(score)).toEqual(["1", "2", "2", "3"]);
    meter.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    expect(numbers(score)).toEqual(["1", "2", "3", "4"]);
  });

  it("a file whose numbers are not plain, or that has none, is given none by alt+c", () => {
    const named = scoreFrom(mei(`${FULL(1).replace('n="1" xml:id="m1"', 'n="1a" xml:id="m1"')} ${SHORT(2, 3)} ${UPBEAT(3)} ${FULL(4)}`)).score;
    cut(named, 2);
    expect(numbers(named)).toEqual(["1a", "2", "3", "4"]);
    const bare = scoreFrom(mei(`${FULL(1)} ${SHORT(2, 3)} ${UPBEAT(3)} ${FULL(4)}`).replace(/<measure n="\d+"/g, "<measure")).score;
    cut(bare, 2);
    expect(numbers(bare)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
