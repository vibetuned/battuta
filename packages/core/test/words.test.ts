/**
 * Words on the score: a direction and a tempo word (words.ts) — the write
 * and the read of the lane the user asked for on 2026-11-27. The Album
 * campaign: 230 of them in 43 pieces, and nothing in the core wrote one.
 */
import { describe, it, expect } from "vitest";
import { buildEventIndex, serialize, childElements, SetWordsCommand, wordsAt, DeleteToRestsCommand, WithNothingStranded, CommandStack, type CommandContext, type CoreScore } from "../src/index.js";
import { scoreFrom, mei } from "./helpers.js";

const BODY = `<measure n="1" xml:id="m1">
  <staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="f" oct="5" dur="2"/></layer></staff>
  <staff n="2"><layer n="1"><note xml:id="l" pname="c" oct="3" dur="1"/></layer></staff>
</measure>`;
const ctxFor = (score: CoreScore): CommandContext => ({ score, index: buildEventIndex(score) });
const words = (score: CoreScore): string[] => childElements(score.measures[0]!).filter((c) => c.tag === "dir" || c.tag === "tempo").map((c) => `${c.tag}:${c.children.join("")}@${c.attrs["startid"]}/${c.attrs["staff"]}:${c.attrs["place"]}`);

describe("SetWordsCommand", () => {
  it("a direction goes below its staff, a tempo word above; each is read back by its kind", () => {
    const { score } = scoreFrom(mei(BODY));
    const before = serialize(score.scoreEl);
    const dir = new SetWordsCommand("a", "dolce", "direction");
    dir.apply(ctxFor(score));
    const tempo = new SetWordsCommand("a", "Lento", "tempo");
    tempo.apply(ctxFor(score));
    new SetWordsCommand("l", "sempre legato", "direction").apply(ctxFor(score));
    expect(words(score)).toEqual(["dir:dolce@#a/1:below", "tempo:Lento@#a/1:above", "dir:sempre legato@#l/2:below"]);
    const m = score.measures[0]!;
    expect([wordsAt(m, "a", "direction"), wordsAt(m, "a", "tempo"), wordsAt(m, "b", "direction"), wordsAt(m, "l", "direction")]).toEqual(["dolce", "Lento", "", "sempre legato"]);
    tempo.revert(ctxFor(score));
    expect(words(score)).toEqual(["dir:dolce@#a/1:below", "dir:sempre legato@#l/2:below"]);
    new SetWordsCommand("l", "", "direction").apply(ctxFor(score));
    dir.revert(ctxFor(score));
    expect(serialize(score.scoreEl)).toBe(before);
  });

  it("other text changes the words under the same id, keeping what else the element has; the same text changes nothing; empty text takes them off", () => {
    const { score } = scoreFrom(mei(BODY.replace("</measure>", `<tempo xml:id="t" staff="1" startid="#a" place="above" mm="60" mm.unit="4" midi.bpm="60">Adagio</tempo></measure>`)));
    const snap = () => serialize(score.scoreEl);
    const start = snap();
    const same = new SetWordsCommand("a", " Adagio ", "tempo"); // the lane hands over what was typed: spaces are not words
    same.apply(ctxFor(score));
    expect(snap()).toBe(start);
    const change = new SetWordsCommand("a", "Lento", "tempo");
    change.apply(ctxFor(score));
    const t = childElements(score.measures[0]!).find((c) => c.tag === "tempo")!;
    expect([t.attrs["xml:id"], t.attrs["mm"], t.attrs["mm.unit"], t.attrs["midi.bpm"], t.children]).toEqual(["t", "60", "4", "60", ["Lento"]]);
    change.revert(ctxFor(score));
    expect(snap()).toBe(start);
    const off = new SetWordsCommand("a", "", "tempo");
    off.apply(ctxFor(score));
    expect(words(score)).toEqual([]);
    off.revert(ctxFor(score));
    expect(snap()).toBe(start);
  });

  it("words a file wrapped in <rend> are read whole", () => {
    const { score } = scoreFrom(mei(BODY.replace("</measure>", `<dir xml:id="d" staff="1" startid="#b" place="below"><rend fontstyle="italic">poco </rend>rit.</dir></measure>`)));
    expect(wordsAt(score.measures[0]!, "b", "direction")).toBe("poco rit.");
  });

  it("they are of the moment: the note under them deleted, they stand on the rest (stranded.ts)", () => {
    const { score } = scoreFrom(mei(BODY));
    new SetWordsCommand("a", "dolce", "direction").apply(ctxFor(score));
    new SetWordsCommand("a", "Lento", "tempo").apply(ctxFor(score));
    new CommandStack().execute(ctxFor(score), new WithNothingStranded(new DeleteToRestsCommand(["a"])));
    const rest = buildEventIndex(score).eventsAt(0, 1, 1)[0]!;
    expect(buildEventIndex(score).byId.get(rest)!.tag).toBe("rest");
    expect([wordsAt(score.measures[0]!, rest, "direction"), wordsAt(score.measures[0]!, rest, "tempo")]).toEqual(["dolce", "Lento"]);
  });
});
