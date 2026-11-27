/**
 * Invisible rests (phase 14, slice 5; the Album campaign, 2026-11-26: 394
 * rests in 36 pieces stand in the print as nothing — a second voice that
 * sings for half a measure — and were saved as visible rests). In the file
 * such a rest is `<space>`; PLANNING.md has the design.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, findAll, childElements, validateMeasureDurations, resolveContexts, synthesizeTile, ToggleSpaceCommand, type CommandContext } from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const ctxFor = (score: ReturnType<typeof scoreFrom>["score"]): CommandContext => ({ score, index: buildEventIndex(score) });
// no. 1 m8, the second voice of the upper staff: half a measure of nothing, three eighths, an eighth of nothing
const VOICE2 = `<rest xml:id="r1" dur="2"/><note xml:id="a" pname="a" oct="4" dur="8"/><note xml:id="c" pname="c" oct="5" dur="8"/><note xml:id="b" pname="b" oct="4" dur="8"/><rest xml:id="r2" dur="8"/>`;
const doc = (voice2 = VOICE2) => scoreFrom(mei(`<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="top" pname="d" oct="5" dur="1"/></layer><layer n="2">${voice2}</layer></staff><staff n="2"><layer n="1"><mRest xml:id="mr"/></layer></staff></measure>`));
const voice2 = (score: ReturnType<typeof doc>["score"]) => childElements(findAll(score.measures[0]!, "layer")[1]!).map((e) => `${e.tag}:${e.attrs["xml:id"]}/${e.attrs["dur"]}`).join(" ");

describe("ToggleSpaceCommand", () => {
  it("a rest becomes a space under the same id, with its length, in its place — and back; each step reverts to the byte", () => {
    const { score } = doc();
    const before = serialize(score.scoreEl);
    const hide = new ToggleSpaceCommand(["r1"]);
    hide.apply(ctxFor(score));
    expect(hide.made).toBe("hidden");
    expect(voice2(score)).toBe("space:r1/2 note:a/8 note:c/8 note:b/8 rest:r2/8");
    expect(validateMeasureDurations(score.measures[0]!, { count: "4", unit: "4" })).toHaveLength(0);
    expect(buildEventIndex(score).byId.get("r1")?.tag).toBe("space"); // still an event the caret can stand on
    hide.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
    hide.apply(ctxFor(score));
    const show = new ToggleSpaceCommand(["r1"]);
    show.apply(ctxFor(score));
    expect(show.made).toBe("shown");
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("a run is one: every rest of it is hidden while any is visible, and all are shown when all are hidden; its notes are passed over", () => {
    const { score } = doc();
    new ToggleSpaceCommand(["r1"]).apply(ctxFor(score)); // one of the two already hidden
    const all = new ToggleSpaceCommand(["r1", "a", "c", "b", "r2"]);
    all.apply(ctxFor(score));
    expect([all.made, voice2(score)]).toEqual(["hidden", "space:r1/2 note:a/8 note:c/8 note:b/8 space:r2/8"]);
    const back = new ToggleSpaceCommand(["r1", "a", "c", "b", "r2"]);
    back.apply(ctxFor(score));
    expect([back.made, voice2(score)]).toEqual(["shown", "rest:r1/2 note:a/8 note:c/8 note:b/8 rest:r2/8"]);
  });

  it("refuses, with the reason, and changes nothing: a note, and a whole-measure rest (with the way round it)", () => {
    const { score } = doc();
    const before = serialize(score.scoreEl);
    expect(() => new ToggleSpaceCommand(["a"]).apply(ctxFor(score))).toThrow(/rest/);
    expect(() => new ToggleSpaceCommand(["mr"]).apply(ctxFor(score))).toThrow(/voice/);
    expect(serialize(score.scoreEl)).toBe(before);
  });
});

describe("a space in edit view: the tile's slice shows it as a rest marked as one", () => {
  it("the tile hands Verovio a rest of type space under the space's id; the document keeps the space", () => {
    const { score } = doc();
    new ToggleSpaceCommand(["r1"]).apply(ctxFor(score));
    const tile = synthesizeTile(score, resolveContexts(score), 0);
    expect(tile.xml).toMatch(/<rest [^>]*type="space"[^>]*xml:id="r1"|<rest [^>]*xml:id="r1"[^>]*type="space"/);
    expect(tile.xml).not.toMatch(/<space\b/);
    expect(serialize(score.scoreEl)).toMatch(/<space [^>]*xml:id="r1"/);
    expect(serialize(score.scoreEl)).not.toMatch(/type="space"/);
  });

  it("a hidden rest and a visible one make different tiles: the key changes with the toggle", () => {
    const { score } = doc();
    const visible = synthesizeTile(score, resolveContexts(score), 0).key;
    new ToggleSpaceCommand(["r1"]).apply(ctxFor(score));
    expect(synthesizeTile(score, resolveContexts(score), 0).key).not.toBe(visible);
  });
});
