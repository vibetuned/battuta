import { describe, it, expect } from "vitest";
import {
  buildEventIndex, serialize, CommandStack,
  TransposeStepCommand, TransposeOctaveCommand, ToggleAccidentalCommand, ChordNoteAccidentalCommand, chordNotes, findAll, DeleteToRestsCommand, SetTitleCommand, SetTempoCommand,
  type CommandContext,
} from "../src/index.js";
import { scoreFrom, mei, parse } from "./helpers.js";

const BODY = `
  <measure n="1" xml:id="m1">
    <staff n="1"><layer n="1"><note pname="b" oct="4" dur="2" xml:id="n1" accid="f"/><note pname="c" oct="4" dur="2" xml:id="n2"/></layer></staff>
    <staff n="2"><layer n="1"><chord dur="1" xml:id="ch1"><note pname="c" oct="3" xml:id="ch1a"/><note pname="e" oct="3" xml:id="ch1b"/></chord></layer></staff>
  </measure>`;

function setup() {
  const { score } = scoreFrom(mei(BODY));
  const ctx: CommandContext = { score, index: buildEventIndex(score) };
  const snapshot = () => score.measures.map((m) => serialize(m)).join("\n");
  return { score, ctx, snapshot };
}

const noteAttrs = (ctx: CommandContext, id: string) => {
  const measure = ctx.score.measures[0]!;
  const find = (el: typeof measure): typeof measure | null => {
    for (const c of el.children) {
      if (typeof c === "string") continue;
      if (c.attrs["xml:id"] === id) return c;
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  };
  return find(measure)?.attrs;
};

describe("TransposeStepCommand", () => {
  it("carries the octave across the b/c boundary in both directions", () => {
    const { ctx } = setup();
    new TransposeStepCommand(["n1"], 1).apply(ctx); // b4 -> c5
    expect(noteAttrs(ctx, "n1")).toMatchObject({ pname: "c", oct: "5" });
    new TransposeStepCommand(["n2"], -1).apply(ctx); // c4 -> b3
    expect(noteAttrs(ctx, "n2")).toMatchObject({ pname: "b", oct: "3" });
  });

  it("drops explicit accidentals on step moves and restores them on revert", () => {
    const { ctx, snapshot } = setup();
    const before = snapshot();
    const cmd = new TransposeStepCommand(["n1"], 2);
    cmd.apply(ctx);
    expect(noteAttrs(ctx, "n1")!["accid"]).toBeUndefined();
    cmd.revert(ctx);
    expect(snapshot()).toBe(before);
  });

  it("transposes every note of a chord addressed by the chord id", () => {
    const { ctx } = setup();
    new TransposeStepCommand(["ch1"], 1).apply(ctx);
    expect(noteAttrs(ctx, "ch1a")).toMatchObject({ pname: "d", oct: "3" });
    expect(noteAttrs(ctx, "ch1b")).toMatchObject({ pname: "f", oct: "3" });
  });

  it("reports the touched measure×staff as dirty", () => {
    const { ctx } = setup();
    const dirty = new TransposeStepCommand(["n1", "ch1"], 1).apply(ctx);
    expect(dirty).toEqual([
      { measureIndex: 0, staffN: 1 },
      { measureIndex: 0, staffN: 2 },
    ]);
  });
});

describe("TransposeOctaveCommand / ToggleAccidentalCommand", () => {
  it("octave moves only touch @oct", () => {
    const { ctx } = setup();
    new TransposeOctaveCommand(["n1"], -1).apply(ctx);
    expect(noteAttrs(ctx, "n1")).toMatchObject({ pname: "b", oct: "3", accid: "f" });
  });

  it("toggling the same accidental twice removes it; a different one replaces it", () => {
    const { ctx } = setup();
    new ToggleAccidentalCommand(["n2"], "s").apply(ctx);
    expect(noteAttrs(ctx, "n2")!["accid"]).toBe("s");
    new ToggleAccidentalCommand(["n2"], "f").apply(ctx);
    expect(noteAttrs(ctx, "n2")!["accid"]).toBe("f");
    new ToggleAccidentalCommand(["n2"], "f").apply(ctx);
    expect(noteAttrs(ctx, "n2")!["accid"]).toBeUndefined();
  });
});

describe("DeleteToRestsCommand", () => {
  it("replaces a note with a rest of the same written duration", () => {
    const { ctx, snapshot } = setup();
    const before = snapshot();
    const cmd = new DeleteToRestsCommand(["n1"]);
    cmd.apply(ctx);
    const xml = snapshot();
    expect(xml).not.toContain(`xml:id="n1"`);
    expect(xml).toMatch(/<rest[^>]*dur="2"/);
    cmd.revert(ctx);
    expect(snapshot()).toBe(before);
  });

  it("replaces a whole chord with one rest", () => {
    const { ctx } = setup();
    new DeleteToRestsCommand(["ch1"]).apply(ctx);
    const xml = ctx.score.measures.map((m) => serialize(m)).join("");
    expect(xml).not.toContain("chord");
    expect(xml).toMatch(/<rest[^>]*dur="1"/);
  });
});

describe("CommandStack", () => {
  it("execute/undo/redo round-trips the document and clears redo on execute", () => {
    const { ctx, snapshot } = setup();
    const stack = new CommandStack();
    const s0 = snapshot();
    stack.execute(ctx, new TransposeStepCommand(["n1"], 1));
    const s1 = snapshot();
    stack.execute(ctx, new DeleteToRestsCommand(["n2"]));
    expect(stack.undoDepth).toBe(2);

    stack.undo(ctx);
    expect(snapshot()).toBe(s1);
    stack.undo(ctx);
    expect(snapshot()).toBe(s0);
    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(true);

    stack.redo(ctx);
    expect(snapshot()).toBe(s1);
    stack.execute(ctx, new TransposeOctaveCommand(["n1"], 1));
    expect(stack.canRedo).toBe(false); // redo history cleared
  });
});

describe("ChordNoteAccidentalCommand", () => {
  const body = `
    <measure n="1" xml:id="m1">
      <staff n="1"><layer n="1">
        <chord dur="2" xml:id="ch1"><note pname="c" oct="4" xml:id="cn1"/><note pname="e" oct="4" xml:id="cn2"/><note pname="g" oct="4" xml:id="cn3"/></chord>
        <note pname="d" oct="4" dur="2" xml:id="pl1"/>
      </layer></staff>
      <staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="b1"/></layer></staff>
    </measure>`;

  it("lists chord notes in document order (children are not indexed events)", () => {
    const { score } = scoreFrom(mei(body));
    const index = buildEventIndex(score);
    expect(chordNotes(score, index, "ch1").map((n) => `${n.pname}${n.oct}`)).toEqual(["c4", "e4", "g4"]);
    expect(chordNotes(score, index, "pl1")).toEqual([]); // notes have no picker
    expect(index.byId.has("cn2")).toBe(false); // the reason this API exists
  });

  it("toggles the accidental on ONE chord note, leaving siblings alone", () => {
    const { score } = scoreFrom(mei(body));
    const ctx = () => ({ score, index: buildEventIndex(score) });
    const before = serialize(score.scoreEl);
    new ChordNoteAccidentalCommand("ch1", "cn2", "s").apply(ctx());
    const attrs = (id: string) => findAll(score.scoreEl, "note").find((n) => n.attrs["xml:id"] === id)!.attrs["accid"];
    expect([attrs("cn1"), attrs("cn2"), attrs("cn3")]).toEqual([undefined, "s", undefined]);
    // same accid again -> off; document byte-identical
    new ChordNoteAccidentalCommand("ch1", "cn2", "s").apply(ctx());
    expect(serialize(score.scoreEl)).toBe(before);
    // apply + revert is byte-identical too
    const cmd = new ChordNoteAccidentalCommand("ch1", "cn3", "f");
    cmd.apply(ctx());
    cmd.revert(ctx());
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("refuses unknown chords and foreign notes", () => {
    const { score } = scoreFrom(mei(body));
    const ctx = () => ({ score, index: buildEventIndex(score) });
    expect(() => new ChordNoteAccidentalCommand("pl1", "cn1", "s").apply(ctx())).toThrow(/chord not found/);
    expect(() => new ChordNoteAccidentalCommand("ch1", "b1", "s").apply(ctx())).toThrow(/not found in the chord/);
  });
});

describe("SetTitleCommand", () => {
  it("replaces an existing title and unwinds byte-identically", () => {
    const root = parse(`<mei><meiHead><fileDesc><titleStmt><title>Old</title></titleStmt></fileDesc></meiHead><music/></mei>`);
    const before = serialize(root);
    const ctx = { score: undefined as never, index: undefined as never };
    const cmd = new SetTitleCommand(root, "New Name");
    cmd.apply(ctx);
    expect(serialize(root)).toContain("<title>New Name</title>");
    cmd.revert(ctx);
    expect(serialize(root)).toBe(before);
  });

  it("creates the whole meiHead chain before <music> and removes it on revert", () => {
    const root = parse(`<mei><music/></mei>`);
    const before = serialize(root);
    const ctx = { score: undefined as never, index: undefined as never };
    const cmd = new SetTitleCommand(root, "Fresh");
    cmd.apply(ctx);
    const out = serialize(root);
    expect(out).toContain("<meiHead><fileDesc><titleStmt><title>Fresh</title></titleStmt></fileDesc></meiHead>");
    expect(out.indexOf("meiHead")).toBeLessThan(out.indexOf("music"));
    cmd.revert(ctx);
    expect(serialize(root)).toBe(before);
  });

  it("clearing to empty text keeps the element and restores the old text on revert", () => {
    const root = parse(`<mei><meiHead><fileDesc><titleStmt><title>Kept</title></titleStmt></fileDesc></meiHead><music/></mei>`);
    const before = serialize(root);
    const cmd = new SetTitleCommand(root, "");
    const ctx = { score: undefined as never, index: undefined as never };
    cmd.apply(ctx);
    expect(serialize(root)).toContain("<title/>");
    cmd.revert(ctx);
    expect(serialize(root)).toBe(before);
  });
});

describe("SetTempoCommand", () => {
  it("sets @midi.bpm on the scoreDef and unwinds byte-identically", () => {
    const { score, ctx } = setup();
    const before = serialize(score.scoreDef);
    const cmd = new SetTempoCommand(96);
    cmd.apply(ctx);
    expect(score.scoreDef.attrs["midi.bpm"]).toBe("96");
    cmd.revert(ctx);
    expect(serialize(score.scoreDef)).toBe(before);
  });

  it("replaces an existing tempo and restores it on revert", () => {
    const { score, ctx } = setup();
    score.scoreDef.attrs["midi.bpm"] = "72";
    const cmd = new SetTempoCommand(180);
    cmd.apply(ctx);
    expect(score.scoreDef.attrs["midi.bpm"]).toBe("180");
    cmd.revert(ctx);
    expect(score.scoreDef.attrs["midi.bpm"]).toBe("72");
  });

  it("null removes the tempo; revert brings it back", () => {
    const { score, ctx } = setup();
    score.scoreDef.attrs["midi.bpm"] = "72";
    const cmd = new SetTempoCommand(null);
    cmd.apply(ctx);
    expect(score.scoreDef.attrs["midi.bpm"]).toBeUndefined();
    cmd.revert(ctx);
    expect(score.scoreDef.attrs["midi.bpm"]).toBe("72");
  });

  it("rejects non-positive and non-finite values", () => {
    expect(() => new SetTempoCommand(0)).toThrow(/positive/);
    expect(() => new SetTempoCommand(-60)).toThrow(/positive/);
    expect(() => new SetTempoCommand(NaN)).toThrow(/positive/);
  });
});

// Phase 12, slice 2.
describe("CommandStack: redo is the edit it was", () => {
  it("a note deleted to a rest comes back under the SAME id when redone, so a later command still finds it", () => {
    const { score, snapshot } = setup();
    const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
    const stack = new CommandStack();
    stack.execute(ctx(), new DeleteToRestsCommand(["n1"]));
    const restId = findAll(score.measures[0]!, "rest")[0]!.attrs["xml:id"]!;
    const afterDelete = snapshot();
    // A second command addresses what the first one created, by id.
    stack.execute(ctx(), new DeleteToRestsCommand([restId]));
    stack.undo(ctx());
    stack.undo(ctx());
    stack.redo(ctx());
    expect(findAll(score.measures[0]!, "rest")[0]!.attrs["xml:id"]).toBe(restId);
    expect(snapshot()).toBe(afterDelete);
    expect(() => stack.redo(ctx())).not.toThrow();
    expect(stack.canRedo).toBe(false);
    expect(stack.undoDepth).toBe(2);
  });

  it("a command that throws while being redone stays on the redo stack", () => {
    const { score, snapshot } = setup();
    const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
    const stack = new CommandStack();
    let applies = 0;
    stack.execute(ctx(), {
      label: "throws the second time",
      apply: () => {
        if (++applies > 1) throw new Error("no");
        return [];
      },
      revert: () => [],
    });
    const before = snapshot();
    stack.undo(ctx());
    expect(() => stack.redo(ctx())).toThrow("no");
    expect(stack.canRedo).toBe(true); // still there: it left BOTH stacks before
    expect(stack.undoDepth).toBe(0);
    expect(snapshot()).toBe(before);
  });

  it("a command that throws while being undone stays on the undo stack", () => {
    const { score } = setup();
    const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
    const stack = new CommandStack();
    stack.execute(ctx(), { label: "cannot revert", apply: () => [], revert: () => { throw new Error("no"); } });
    expect(() => stack.undo(ctx())).toThrow("no");
    expect(stack.undoDepth).toBe(1);
    expect(stack.canRedo).toBe(false);
  });
});
