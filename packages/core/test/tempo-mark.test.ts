/**
 * The tempo's note value (the Album campaign: 19 pieces give their M.M.
 * in halves, eighths or dotted quarters; the tempo took quarters only,
 * and they were entered doubled or halved — the user, 2026-11-27, to
 * the list of what was left: "you can continue").
 */
import { describe, it, expect } from "vitest";
import { serialize, CommandStack, buildEventIndex, SetTempoCommand, parseTempoMark, tempoMarkText, tempoMarkOf, quarterBpm, type CommandContext } from "../src/index.js";
import { scoreFrom, mei, measure } from "./helpers.js";

function open(attrs = `meter.count="4" meter.unit="4" keysig="0"`) {
  const { score } = scoreFrom(mei(measure(1, `<staff n="1"><layer n="1"><mRest/></layer></staff>`), attrs));
  const stack = new CommandStack();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return { score, run: (cmd: SetTempoCommand) => stack.execute(ctx(), cmd), undo: () => void stack.undo(ctx()), snapshot: () => serialize(score.scoreEl) };
}
const said = (score: { scoreDef: { attrs: Record<string, string> } }) => ["midi.bpm", "mm", "mm.unit", "mm.dots"].map((k) => `${k}=${score.scoreDef.attrs[k] ?? "-"}`).join(" ");

describe("a metronome mark as it is typed", () => {
  it("a number alone is quarters; a note value before it is the print's unit", () => {
    expect(parseTempoMark("120")).toEqual({ value: 120, unit: { dur: "4", dots: 0 } });
    expect(parseTempoMark("2=66")).toEqual({ value: 66, unit: { dur: "2", dots: 0 } });
    expect(parseTempoMark(" 4. = 54 ")).toEqual({ value: 54, unit: { dur: "4", dots: 1 } });
    expect(parseTempoMark("8=96")).toEqual({ value: 96, unit: { dur: "8", dots: 0 } });
    expect(parseTempoMark("16=200")).toEqual({ value: 200, unit: { dur: "16", dots: 0 } });
    for (const bad of ["", "fast", "3=60", "2=", "=60", "2=66=1", "-60", "0"]) expect(parseTempoMark(bad), bad).toBeNull();
  });

  it("…and what it comes to in quarters, which is what plays", () => {
    expect(quarterBpm(parseTempoMark("2=66")!)).toBe(132);
    expect(quarterBpm(parseTempoMark("8=96")!)).toBe(48);
    expect(quarterBpm(parseTempoMark("4.=54")!)).toBe(81);
    expect(quarterBpm(parseTempoMark("120")!)).toBe(120);
  });

  it("it is given back as it was typed", () => {
    for (const t of ["120", "2=66", "4.=54", "8=96"]) expect(tempoMarkText(parseTempoMark(t)!)).toBe(t);
  });
});

describe("the score's tempo, with the print's note value", () => {
  it("in quarters it is @midi.bpm and nothing else, as it always was", () => {
    const d = open();
    d.run(new SetTempoCommand(120));
    expect(said(d.score)).toBe("midi.bpm=120 mm=- mm.unit=- mm.dots=-");
    expect(tempoMarkOf(d.score.scoreDef)).toEqual({ value: 120, unit: { dur: "4", dots: 0 } });
  });

  it("a half note = 66: the print's number and unit are written, and @midi.bpm holds the same speed in quarters", () => {
    const d = open();
    const before = d.snapshot();
    d.run(new SetTempoCommand(66, { dur: "2", dots: 0 }));
    expect(said(d.score)).toBe("midi.bpm=132 mm=66 mm.unit=2 mm.dots=-");
    expect(tempoMarkOf(d.score.scoreDef)).toEqual({ value: 66, unit: { dur: "2", dots: 0 } });
    d.run(new SetTempoCommand(54, { dur: "4", dots: 1 }));
    expect(said(d.score)).toBe("midi.bpm=81 mm=54 mm.unit=4 mm.dots=1");
    d.undo(); d.undo();
    expect(d.snapshot()).toBe(before);
  });

  it("back to quarters, or removed: the unit goes with it — no stale mark is left to disagree with the speed", () => {
    const d = open();
    d.run(new SetTempoCommand(66, { dur: "2", dots: 0 }));
    d.run(new SetTempoCommand(100));
    expect(said(d.score)).toBe("midi.bpm=100 mm=- mm.unit=- mm.dots=-");
    d.run(new SetTempoCommand(54, { dur: "4", dots: 1 }));
    d.run(new SetTempoCommand(null));
    expect(said(d.score)).toBe("midi.bpm=- mm=- mm.unit=- mm.dots=-");
    expect(tempoMarkOf(d.score.scoreDef)).toBeNull();
  });

  it("a file that has only @midi.bpm reads as quarters; one whose @mm has no usable unit too", () => {
    expect(tempoMarkOf(open(`meter.count="4" meter.unit="4" midi.bpm="90"`).score.scoreDef)).toEqual({ value: 90, unit: { dur: "4", dots: 0 } });
    expect(tempoMarkOf(open(`meter.count="4" meter.unit="4" midi.bpm="90" mm="45"`).score.scoreDef)).toEqual({ value: 90, unit: { dur: "4", dots: 0 } });
  });
});
