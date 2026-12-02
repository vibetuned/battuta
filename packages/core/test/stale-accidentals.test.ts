/**
 * The app takes back its own accidentals (accidentals.ts, `AutoAccidentals`;
 * 2026-12-02 — the second transcription round, twelve pieces: a ♮ the app
 * had written to keep a pitch stayed after a later edit made it
 * unnecessary). The user: "we should try to keep it if is forced and is a
 * valid notation" — so a sign a person pressed, and every sign a file came
 * with, is never taken back.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  buildEventIndex, serialize, findAll, ensureIds, CommandStack, frac,
  ToggleAccidentalCommand, RespellCommand, CrossStaffCommand, ToggleEncloseCommand,
  WithGesturalAccidentals, WithNothingStranded, syncGesturalAccidentals, resolveContexts, type AutoAccidentals, type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const doc = (staves: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp>${staves.map((_, i) => `<staffDef n="${i + 1}" lines="5" clef.shape="${i ? "F" : "G"}" clef.line="${i ? 4 : 2}"/>`).join("")}</staffGrp></scoreDef>
<section><measure n="1" xml:id="m1">${staves.map((s, i) => `<staff n="${i + 1}"><layer n="1">${s}</layer></staff>`).join("")}</measure></section></score></mdiv></body></music></mei>`;
const FOUR_E = `<note xml:id="n1" pname="e" oct="4" dur="4"/><note xml:id="n2" pname="e" oct="4" dur="4"/><note xml:id="n3" pname="e" oct="4" dur="4"/><note xml:id="n4" pname="d" oct="4" dur="4"/>`;

/** `memory`: the session's memory of the app's own signs (as the editor runs every edit), or none (as before). */
function open(xml: string, memory = true) {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  syncGesturalAccidentals(score, resolveContexts(score)); // as opening a file does: every note says what it sounds
  const stack = new CommandStack();
  const auto: AutoAccidentals = new Map();
  const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
  return {
    score, auto,
    run: <T extends Command>(cmd: T): T => (stack.execute(ctx(), new WithGesturalAccidentals(new WithNothingStranded(cmd), memory ? auto : undefined)), cmd),
    undo: () => void stack.undo(ctx()),
    redo: () => void stack.redo(ctx()),
    snapshot: () => serialize(score.scoreEl),
  };
}
const signs = (score: CoreScore): string =>
  findAll(score.measures[0]!, "note").map((n) => `${n.attrs["pname"]}${n.attrs["accid"] ?? findAll(n, "accid").map((a) => a.attrs["accid"] ?? "").join("")}`).join(" ");

describe("a sign the app wrote to keep a pitch goes when an edit makes it unnecessary", () => {
  it("E♭ E E♭ with the first respelled D♯ — the E's ♮, written by the app when the flat came, goes with the flat", () => {
    const d = open(doc([FOUR_E]));
    d.run(new ToggleAccidentalCommand(["n1"], "f")); // the app writes ♮ on the next E, to keep it an E
    expect(signs(d.score)).toBe("ef en e d");
    d.run(new ToggleAccidentalCommand(["n3"], "f"));
    expect(signs(d.score)).toBe("ef en ef d");
    d.run(new RespellCommand("n1")); // E♭ → D♯: no flat stands before the E any more
    expect(signs(d.score)).toBe("ds e ef dn"); // …and the D after it gets the ♮ it needs now
    d.undo();
    expect(signs(d.score)).toBe("ef en ef d");
    d.redo();
    expect(signs(d.score)).toBe("ds e ef dn");
  });

  it("…which, without the memory of whose sign it is, stayed (as it did until 2026-12-02)", () => {
    const d = open(doc([FOUR_E]), false);
    d.run(new ToggleAccidentalCommand(["n1"], "f"));
    d.run(new ToggleAccidentalCommand(["n3"], "f"));
    d.run(new RespellCommand("n1"));
    expect(signs(d.score)).toBe("ds en ef dn");
  });

  it("three notes drawn on the other staff ONE AT A TIME, last first: the same signs as moving them together", () => {
    const upper = `<note xml:id="a" pname="f" oct="3" dur="4"/><note xml:id="b" pname="f" oct="3" dur="4"/><note xml:id="c" pname="f" oct="3" dur="4"/><note xml:id="d" pname="g" oct="3" dur="4"/>`;
    const lower = `<note xml:id="l0" pname="f" oct="3" dur="8" accid="s"/><rest dur="8"/><rest dur="4"/><rest dur="2"/>`;
    const moved = (score: CoreScore) => signs(score).split(" ").slice(0, 3).join(" ");
    const together = open(doc([upper, lower]));
    together.run(new CrossStaffCommand(["a", "b", "c"], 2));
    const one = open(doc([upper, lower]));
    for (const id of ["c", "b", "a"]) one.run(new CrossStaffCommand([id], 2));
    expect(moved(one.score)).toBe(moved(together.score));
    // and each step of it undoes to what stood before it
    one.undo();
    expect(moved(one.score)).toBe("f fn f"); // a at home again: b's ♮ is the one that is needed, c's is not
    const before = open(doc([upper, lower]), false);
    for (const id of ["c", "b", "a"]) before.run(new CrossStaffCommand([id], 2));
    expect(moved(before.score)).toBe("f fn fn"); // (until 2026-12-02: c kept the ♮ b had made redundant)
  });
});

describe("…and nothing else is ever taken back", () => {
  it("a sign a person pressed stays, needed or not: a courtesy ♮, and one that was needed when it was pressed", () => {
    const courtesy = open(doc([FOUR_E]));
    courtesy.run(new ToggleAccidentalCommand(["n2"], "n")); // forced: nothing needs it
    courtesy.run(new ToggleAccidentalCommand(["n1"], "f"));
    courtesy.run(new ToggleAccidentalCommand(["n1"], "f")); // and off again
    expect(signs(courtesy.score)).toBe("e en e d");
    const needed = open(doc([FOUR_E.replace(`xml:id="n1" pname="e" oct="4" dur="4"`, `xml:id="n1" pname="e" oct="4" dur="4" accid="f"`).replace(`xml:id="n2" pname="e" oct="4" dur="4"`, `xml:id="n2" pname="e" oct="4" dur="4" accid="f"`)]));
    needed.run(new ToggleAccidentalCommand(["n2"], "n")); // a person makes the second E natural: needed, and theirs
    needed.run(new RespellCommand("n1"));
    // the person's ♮ stays although nothing needs it now — outside the rule on purpose: nobody knows it was only
    // needed. (The ♭ after it is the app's, written when that ♮ came, and still needed because of it.)
    expect(signs(needed.score)).toBe("ds en ef dn");
  });

  it("a file's own courtesy ♮ that an edit makes NEEDED and its inverse makes unneeded again is still there", () => {
    const d = open(doc([FOUR_E.replace(`xml:id="n2" pname="e" oct="4" dur="4"`, `xml:id="n2" pname="e" oct="4" dur="4" accid="n"`)]));
    const file = d.snapshot();
    d.run(new ToggleAccidentalCommand(["n1"], "f"));
    expect(signs(d.score)).toBe("ef en e d");
    d.run(new ToggleAccidentalCommand(["n1"], "f"));
    expect(d.snapshot()).toBe(file);
  });

  it("an app's sign that a person then changes, or puts in parentheses, is theirs from then on", () => {
    const d = open(doc([FOUR_E]));
    d.run(new ToggleAccidentalCommand(["n1"], "f"));
    expect(d.auto.has("n2")).toBe(true);
    d.run(new ToggleEncloseCommand("n2")); // (♮): an editor's sign now
    d.run(new RespellCommand("n1"));
    expect(findAll(d.score.measures[0]!, "accid").map((a) => `${a.attrs["accid"]}${a.attrs["enclose"] ? "()" : ""}`)).toContain("n()");
    expect(d.auto.has("n2")).toBe(false);
  });

  it("undo gives the memory back with the document: a sign taken back and restored is still the app's", () => {
    const d = open(doc([FOUR_E]));
    d.run(new ToggleAccidentalCommand(["n1"], "f"));
    d.run(new RespellCommand("n1"));
    expect(d.auto.has("n2")).toBe(false);
    d.undo();
    expect(d.auto.get("n2")).toBe("n");
    d.undo();
    expect(d.auto.size).toBe(0);
    expect(signs(d.score)).toBe("e e e d");
  });
});

/**
 * The gate the rule is held to: an edit and its inverse, as two commands,
 * leave every written accidental of the document as it was — on the
 * documents the property tests run on, for every note of them.
 */
describe("an edit and its inverse leave the written accidentals as they were", () => {
  const fixtures = (name: string) => readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url), "utf8");
  /** Every written accidental but `not`'s own. */
  const written = (score: CoreScore, not: string): string => score.measures.map((m) => findAll(m, "note").map((n) => (n.attrs["xml:id"] === not ? "·" : `${n.attrs["accid"] ?? ""}${findAll(n, "accid").map((a) => a.attrs["accid"] ?? "").join("")}`)).join(",")).join("|");
  for (const name of ["Bach-JS_Ein_feste_Burg.mei"]) {
    it(`${name}: a flat put on every note in turn, and taken off again`, () => {
      const d = open(fixtures(name));
      // (a note that carries a written sign of its own is left out: the key would change that sign, not add one)
      const signed = new Set(d.score.measures.flatMap((m) => findAll(m, "note")).filter((n) => n.attrs["accid"] !== undefined || findAll(n, "accid").some((a) => a.attrs["accid"] !== undefined)).map((n) => n.attrs["xml:id"]));
      const ids = [...buildEventIndex(d.score).byId.values()].filter((r) => r.tag === "note" && !signed.has(r.id)).map((r) => r.id);
      const differ: string[] = [];
      let wrote = 0;
      const whole = written(d.score, "");
      for (const id of ids) {
        const start = written(d.score, id);
        d.run(new ToggleAccidentalCommand([id], "f"));
        if (written(d.score, id) !== start) wrote++; // the app wrote a sign on another note, to keep its pitch
        d.run(new ToggleAccidentalCommand([id], "f"));
        if (written(d.score, id) !== start || written(d.score, "") !== whole) differ.push(id); // the others' signs, and its own
        d.undo(); d.undo();
      }
      expect(differ).toEqual([]);
      expect(ids.length).toBeGreaterThan(50);
      expect(wrote).toBeGreaterThan(5); // …or the gate proved nothing: the first press has to write signs for the second to take back
    });
  }
});
