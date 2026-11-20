/**
 * Revert restores the ORDER of attributes (phase 12, slice 3).
 *
 * Byte-identical undo is the editor's promise. Five commands deleted an
 * attribute on apply and wrote it back on revert — which puts it at the END
 * of the element, so the undone document differed from the original
 * wherever the attribute had not been last: `left="rptstart" n="1"` came
 * back as `n="1" left="rptstart"`. The corpus never showed it (the fuzz
 * needed about 1,500 runs to meet such a measure), so each case is written
 * here with the toggled attribute FIRST in source order.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, ensureIds, CommandStack, ToggleRepeatCommand, ToggleEndRepeatCommand, ToggleVoltaCommand, ToggleArticCommand, SetTempoCommand, type Command, type CoreScore } from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (scoreDefAttrs: string, body: string): CoreScore => {
  const { score } = scoreFrom(`<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score xml:id="sc">
<scoreDef ${scoreDefAttrs}><staffGrp xml:id="sg"><staffDef xml:id="sd1" n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section xml:id="sec">${body}</section></score></mdiv></body></music></mei>`);
  ensureIds(score.scoreEl);
  return score;
};
const measure = (n: number, attrsFirst: string, layer = `<note xml:id="m${n}n1" pname="c" oct="4" dur="1"/>`): string =>
  `<measure ${attrsFirst} n="${n}" xml:id="m${n}"><staff n="1" xml:id="m${n}s"><layer n="1" xml:id="m${n}l">${layer}</layer></staff></measure>`;
const DEFS = `xml:id="def" meter.count="4" meter.unit="4" keysig="0"`;

/** Apply, check it changed something, undo: the same bytes — then redo and
 * undo again, which must be the same bytes too. */
function roundTrip(score: CoreScore, cmd: Command): void {
  const snapshot = (): string => serialize(score.scoreEl);
  const ctx = () => ({ score, index: buildEventIndex(score) });
  const original = snapshot();
  const stack = new CommandStack();
  stack.execute(ctx(), cmd);
  const after = snapshot();
  expect(after).not.toBe(original);
  stack.undo(ctx());
  expect(snapshot()).toBe(original);
  stack.redo(ctx());
  expect(snapshot()).toBe(after);
  stack.undo(ctx());
  expect(snapshot()).toBe(original);
}

describe("revert restores attribute order", () => {
  it("ToggleRepeat: left and right written before n", () => {
    roundTrip(doc(DEFS, measure(1, `left="rptstart" right="rptend"`)), new ToggleRepeatCommand(0, 0));
  });

  it("ToggleRepeat over a range: left on the first measure, right on the last", () => {
    roundTrip(doc(DEFS, measure(1, `left="rptstart"`) + measure(2, `right="rptend"`)), new ToggleRepeatCommand(0, 1));
  });

  it("ToggleEndRepeat: right written before n", () => {
    roundTrip(doc(DEFS, measure(1, `right="rptend"`) + measure(2, `type="x"`)), new ToggleEndRepeatCommand(0));
  });

  it("ToggleVolta unwrapping an ending: the closing barline written before n", () => {
    const score = doc(DEFS, measure(1, `type="x"`) + `<ending n="1" xml:id="e1">${measure(2, `right="rptend"`)}</ending>` + measure(3, `type="x"`));
    roundTrip(score, new ToggleVoltaCommand(1, 1, 1));
  });

  it("ToggleArtic: artic written before xml:id", () => {
    const score = doc(DEFS, measure(1, `type="x"`, `<note artic="stacc" xml:id="a1" pname="c" oct="4" dur="2"/><note xml:id="a2" pname="d" oct="4" dur="2"/>`));
    roundTrip(score, new ToggleArticCommand(["a1"], "stacc"));
  });

  it("SetTempo(null): midi.bpm written before the other definitions", () => {
    roundTrip(doc(`midi.bpm="90" ${DEFS}`, measure(1, `type="x"`)), new SetTempoCommand(null));
  });
});
