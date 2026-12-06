/**
 * A `<staffDef>` standing between measures, as the text for a whole-score
 * drawing has it (`withLooseStaffDefs`, context.ts). The engraver's side —
 * which forms Verovio reads — is in the editor's `page-text.test.ts`.
 */
import { describe, it, expect } from "vitest";
import { withLooseStaffDefs, resolveContexts, serialize, childElements, type CoreElement, type CoreScore } from "../src/index.js";
import { scoreFrom, mei, measure } from "./helpers.js";

const text = (score: CoreScore): string => serialize(score.scoreEl);
const drawn = (score: CoreScore): string => withLooseStaffDefs(score, () => text(score));
const count = (s: string, what: string): number => s.split(what).length - 1;
/** The children of a staff's first voice in a measure, as text. */
const voice = (score: CoreScore, measureIndex: number, staffN: number): string => {
  const staff = childElements(score.measures[measureIndex]!).find((c) => c.tag === "staff" && c.attrs["n"] === String(staffN))!;
  const layer = childElements(staff).find((c) => c.tag === "layer")!;
  return layer.children.map((c) => (typeof c === "string" ? "" : serialize(c as CoreElement))).join("");
};
const WRAPPED = (staffDef: string): string => `<scoreDef><staffGrp>${staffDef}</staffGrp></scoreDef>`;

describe("a staffDef between measures, in the text a whole score is drawn from", () => {
  it("a clef change ends the staff's voice in the measure before, as the editor writes one", () => {
    const { score } = scoreFrom(mei(`${measure(1)} ${measure(2)} <staffDef n="2" lines="5" clef.shape="C" clef.line="3"/> ${measure(3)}`));
    const before = text(score);
    const inside = withLooseStaffDefs(score, () => ({ all: text(score), m2: voice(score, 1, 2), m1: voice(score, 0, 2), other: voice(score, 1, 1) }));
    expect(inside.m2.endsWith(`<clef shape="C" line="3"/>`)).toBe(true);
    expect(count(inside.all, "<clef ")).toBe(1); // …and nowhere else
    expect(inside.m1).not.toContain("<clef");
    expect(inside.other).not.toContain("<clef");
    expect(count(inside.all, "<scoreDef")).toBe(1); // the score's own: nothing was wrapped
    expect(text(score)).toBe(before); // the document is as it was
  });

  it("a clef, a key or a meter that is only said again adds nothing", () => {
    const { score } = scoreFrom(mei(`${measure(1)} <staffDef n="2" lines="5" clef.shape="F" clef.line="4" keysig="0" meter.count="4" meter.unit="4"/> ${measure(2)}`));
    expect(drawn(score)).toBe(text(score));
  });

  it("a key or a meter change stands in a scoreDef, in the attributes a tile says it in", () => {
    const { score } = scoreFrom(mei(`${measure(1)} <staffDef n="2" keysig="2s"/> ${measure(2)} <staffDef n="1"><meterSig count="3" unit="4"/></staffDef> ${measure(3)}`));
    const before = text(score);
    const out = drawn(score);
    expect(out).toContain(WRAPPED(`<staffDef n="2" keysig="2s"/>`));
    expect(out).toContain(WRAPPED(`<staffDef n="1" meter.count="3" meter.unit="4"/>`));
    expect(count(out, "<staffDef")).toBe(4); // the score's two and the two wrapped: neither is there loose as well
    expect(out).not.toContain("<clef");
    expect(text(score)).toBe(before);
  });

  it("a staffDef with a new clef and a new key: the clef before the barline, the key in the scoreDef without it", () => {
    const { score } = scoreFrom(mei(`${measure(1)} <staffDef n="2" clef.shape="G" clef.line="2" keysig="1f"/> ${measure(2)}`));
    const inside = withLooseStaffDefs(score, () => ({ all: text(score), m1: voice(score, 0, 2) }));
    expect(inside.m1.endsWith(`<clef shape="G" line="2"/>`)).toBe(true);
    expect(inside.all).toContain(WRAPPED(`<staffDef n="2" keysig="1f"/>`));
  });

  it("with no measure before it, or none that holds the staff, the clef stands in the scoreDef", () => {
    const first = scoreFrom(mei(`<staffDef n="2" clef.shape="C" clef.line="3"/> ${measure(1)}`)).score;
    expect(drawn(first)).toContain(WRAPPED(`<staffDef n="2" clef.shape="C" clef.line="3"/>`));
    const alone = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="1" xml:id="a"/></layer></staff></measure>`;
    const absent = scoreFrom(mei(`${alone} <staffDef n="2" clef.shape="C" clef.line="3" clef.dis="8" clef.dis.place="below"/> ${measure(2)}`)).score;
    const out = drawn(absent);
    expect(out).toContain(WRAPPED(`<staffDef n="2" clef.shape="C" clef.line="3" clef.dis="8" clef.dis.place="below"/>`));
    expect(out).not.toContain("<clef ");
  });

  it("directly in <score>, between two sections, the scoreDef has a section of its own (the engraver reads none in <score>)", () => {
    const { score } = scoreFrom(mei(`${measure(1)}</section><staffDef n="2" keysig="1f"/><section>${measure(2)}`));
    const before = text(score);
    expect(drawn(score)).toContain(`</section><section>${WRAPPED(`<staffDef n="2" keysig="1f"/>`)}</section><section>`);
    expect(text(score)).toBe(before);
  });

  it("a staff the score does not have, and a staffDef after the last measure, are left as they are", () => {
    const stray = scoreFrom(mei(`${measure(1)} <staffDef n="6" lines="5" clef.shape="C" clef.line="3" keysig="3f"/> ${measure(2)}`)).score;
    expect(drawn(stray)).toBe(text(stray));
    const last = scoreFrom(mei(`${measure(1)} <staffDef n="2" clef.shape="C" clef.line="3" keysig="3f"/>`)).score;
    expect(drawn(last)).toBe(text(last));
  });

  it("a clef that already ends the voice gives way to the staffDef's, and comes back", () => {
    const m1 = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note pname="c" oct="4" dur="1" xml:id="a"/></layer></staff><staff n="2"><layer n="1"><note pname="c" oct="3" dur="1" xml:id="b"/><clef xml:id="old" shape="C" line="4"/></layer></staff></measure>`;
    const { score } = scoreFrom(mei(`${m1} <staffDef n="2" clef.shape="G" clef.line="2"/> ${measure(2)}`));
    expect(resolveContexts(score)[1]!.get(2)!.clef).toEqual({ shape: "G", line: 2 });
    const before = text(score);
    const inside = withLooseStaffDefs(score, () => voice(score, 0, 2));
    expect(count(inside, "<clef")).toBe(1);
    expect(inside.endsWith(`<clef shape="G" line="2"/>`)).toBe(true);
    expect(text(score)).toBe(before);
    expect(voice(score, 0, 2)).toContain(`xml:id="old"`);
  });

  it("two staffDefs at one barline: the staff ends on the last one's clef, and on none when that is the clef it had", () => {
    const there = scoreFrom(mei(`${measure(1)} <staffDef n="2" clef.shape="G" clef.line="2"/> <staffDef n="2" clef.shape="C" clef.line="3"/> ${measure(2)}`)).score;
    const inside = withLooseStaffDefs(there, () => voice(there, 0, 2));
    expect(count(inside, "<clef")).toBe(1);
    expect(inside.endsWith(`<clef shape="C" line="3"/>`)).toBe(true);
    const back = scoreFrom(mei(`${measure(1)} <staffDef n="2" clef.shape="G" clef.line="2"/> <staffDef n="2" clef.shape="F" clef.line="4"/> ${measure(2)}`)).score;
    expect(drawn(back)).toBe(text(back));
  });

  it("after a scoreDef at the same barline that sets the staff's clef, the staffDef's clef stands in its scoreDef too (the order is the file's)", () => {
    const { score } = scoreFrom(mei(`${measure(1)} ${WRAPPED(`<staffDef n="2" clef.shape="G" clef.line="2"/>`)} <staffDef n="2" clef.shape="C" clef.line="3"/> ${measure(2)}`));
    const inside = withLooseStaffDefs(score, () => ({ all: text(score), m1: voice(score, 0, 2) }));
    expect(inside.m1).not.toContain("<clef");
    expect(inside.all).toContain(WRAPPED(`<staffDef n="2" clef.shape="G" clef.line="2"/>`) + WRAPPED(`<staffDef n="2" clef.shape="C" clef.line="3"/>`));
  });

  it("a score with none is not touched, and the document comes back when the reader throws", () => {
    const plain = scoreFrom(mei(`${measure(1)} <scoreDef keysig="3s"/> ${measure(2)}`)).score;
    expect(drawn(plain)).toBe(text(plain));
    const { score } = scoreFrom(mei(`${measure(1)} <staffDef n="2" clef.shape="C" clef.line="3" keysig="1f"/> ${measure(2)}`));
    const before = text(score);
    expect(() =>
      withLooseStaffDefs(score, () => {
        throw new Error("the reader failed");
      }),
    ).toThrow("the reader failed");
    expect(text(score)).toBe(before);
  });

  it("what the text says is what the resolver reads from the document: clef, key and meter of every staff of every measure", () => {
    const body = `${measure(1)} <staffDef n="2" clef.shape="C" clef.line="3" keysig="1f"/> ${measure(2)} <staffDef n="1" meter.count="3" meter.unit="4"/> <staffDef n="2" clef.shape="F" clef.line="4"/> ${measure(3)} ${measure(4)}`;
    const { score, contexts } = scoreFrom(mei(body));
    // read the text back WITHOUT the staffDefs still standing loose in it — as the engraver does, which ignores them
    const engraverReads = (el: CoreElement): CoreElement => ({
      ...el,
      children: el.children.filter((c) => typeof c === "string" || !(c.tag === "staffDef" && el.tag !== "staffGrp")).map((c) => (typeof c === "string" ? c : engraverReads(c))),
    });
    const out = withLooseStaffDefs(score, () => serialize(engraverReads(score.scoreEl)));
    expect(count(out, "<staffDef")).toBe(4); // the score's two, and the two that change a key or a meter
    const reread = scoreFrom(`<mei xmlns="http://www.music-encoding.org/ns/mei"><music><body><mdiv>${out}</mdiv></body></music></mei>`);
    expect(reread.contexts.length).toBe(4);
    const said = (ctxs: typeof contexts): string => ctxs.map((c) => [...c.values()].map((s) => `${s.n}:${s.clef.shape}${s.clef.line} ${s.keysig} ${s.meter.count}/${s.meter.unit}`).join(" | ")).join("\n");
    expect(said(reread.contexts)).toBe(said(contexts));
  });
});
