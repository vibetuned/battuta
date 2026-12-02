/**
 * The second transcription round (2026-12-02: Schumann's op. 68 again and
 * Concone's op. 9), through the session — what the core's own tests hold
 * for each rule, here as the editor saves, draws and remembers it.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { findAll } from "@battuta/core";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);

const doc = (voices: string[], lower: string | null = null) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/>${lower === null ? "" : `<staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>`}</staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1">${voices.map((v, i) => `<layer n="${i + 1}">${v}</layer>`).join("")}</staff>${lower === null ? "" : `<staff n="2"><layer n="1">${lower}</layer></staff>`}</measure>
<measure n="2" xml:id="m2"><staff n="1">${voices.map((_, i) => `<layer n="${i + 1}"><mRest/></layer>`).join("")}</staff>${lower === null ? "" : `<staff n="2"><layer n="1"><mRest/></layer></staff>`}</measure></section></score></mdiv></body></music></mei>`;
const FOUR = (p: string, o: number) => ["1", "2", "3", "4"].map((i) => `<note xml:id="${p}${i}" pname="c" oct="${o}" dur="4"/>`).join("");
const clefs = (xml: string) => (xml.match(/<clef\b[^>]*>/g) ?? []).map((c) => (/copyof=/.test(c) ? "copy" : "clef"));

describe("a clef inside a measure, in a staff of two voices", () => {
  it("the file is saved with a hidden copy in the other voice, the page view is drawn with it, and the document holds the clef once — opened again and saved, the same file", () => {
    const s = new DocumentSession(doc([FOUR("a", 5), FOUR("b", 4)]));
    s.clefFrom("a3", { shape: "F", line: 4 });
    const inMemory = () => s.score.measures.flatMap((m) => findAll(m, "clef")).length;
    expect(inMemory()).toBe(1);
    const saved = s.saveDocument();
    expect(clefs(saved)).toEqual(["clef", "copy"]);
    expect(saved).toMatch(/<note[^>]*xml:id="b2"[^>]*\/>\s*<clef copyof="#[^"]+" shape="F" line="4" visible="false"\/>\s*<note[^>]*xml:id="b3"/);
    expect(clefs(s.serializeForPageView())).toEqual(["clef", "copy"]);
    expect(inMemory()).toBe(1); // saving and drawing left nothing behind
    const again = new DocumentSession(saved);
    expect(again.score.measures.flatMap((m) => findAll(m, "clef")).length).toBe(1);
    expect(again.saveDocument()).toBe(saved);
    // the other voice reads the clef: what the pen and the clef box ask
    expect([again.clefAt("b2")?.shape, again.clefAt("b3")?.shape]).toEqual(["G", "F"]);
  });
});

describe("the app takes back its own accidentals, and only those", () => {
  const signs = (s: DocumentSession) => s.index.eventsAt(0, 1, 1).map((id) => { const p = s.pitchOf(id); const n = s.score.measures[0] && findAll(s.score.measures[0], "note").find((x) => x.attrs["xml:id"] === id); return `${p?.pname}${n?.attrs["accid"] ?? (n ? findAll(n, "accid").map((a) => a.attrs["accid"] ?? "").join("") : "")}`; }).join(" ");
  const RESTS = `<rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="4"/><rest xml:id="r3" dur="4"/><rest xml:id="r4" dur="4"/>`;

  it("E♭ E E♭ played in, the first respelled D♯: the ♮ the editor spelled the E with is gone — the print has none", () => {
    const s = new DocumentSession(doc([RESTS]));
    // as a MIDI keyboard enters them: each key spelled where it lands (spellMidi), the sign the editor's own
    for (const [slot, midi] of [["r1", 63], ["r2", 64], ["r3", 63]] as const) {
      const at = s.index.eventsAt(0, 1, 1)[["r1", "r2", "r3"].indexOf(slot)]!;
      const spelled = s.spellMidi(midi, at);
      s.enterEvent(at, { kind: "note", pname: spelled.pname, oct: spelled.oct, ...(spelled.accid && { accid: spelled.accid }), dur: "4" }, true);
    }
    const first = s.index.eventsAt(0, 1, 1)[0]!;
    const before = signs(s);
    s.respell(first);
    expect([before, signs(s)]).toEqual(["ef en ef undefined", "ds e ef undefined"]);
    s.undo();
    expect(signs(s)).toBe(before);
  });

  it("the same notes with the ♮ pressed by a person (the accidental key) keep it: a forced sign is not the editor's to remove", () => {
    const s = new DocumentSession(doc([`<note xml:id="n1" pname="e" oct="4" dur="4" accid="f"/><note xml:id="n2" pname="e" oct="4" dur="4" accid="f"/><rest dur="2"/>`]));
    s.toggleAccidental(["n2"], "n");
    s.respell("n1");
    expect(signs(s).split(" ").slice(0, 2).join(" ")).toBe("ds en");
  });
});

describe("a key change and the change back", () => {
  it("the ♮ a new key signature printed to keep a note goes when the old key comes back — the editor's own sign; a reload makes it the file's, and it stays", () => {
    // (the guide said the opposite until 2026-12-02: "changing the key back does not take those accidentals away")
    const F = doc([`<note xml:id="a" pname="f" oct="4" dur="2"/><note xml:id="b" pname="f" oct="4" dur="2"/>`]);
    const naturals = (s: DocumentSession) => (s.saveDocument().match(/accid="n"/g) ?? []).length;
    const s = new DocumentSession(F);
    s.changeContext(0, { keysig: "1s" });
    expect(naturals(s)).toBe(1); // the first F keeps its pitch under one sharp
    s.changeContext(0, { keysig: "0" });
    expect(naturals(s)).toBe(0);
    s.undo();
    expect(naturals(s)).toBe(1);
    // saved under the sharp and opened again: the ♮ is the file's now
    const reopened = new DocumentSession(s.saveDocument());
    reopened.changeContext(0, { keysig: "0" });
    expect(naturals(reopened)).toBe(1);
  });
});

describe("the flip key's choices, and a hairpin to a rest", () => {
  it("what a note offers, and the dynamic of a fingered note put above", () => {
    const s = new DocumentSession(doc([FOUR("a", 5)]));
    s.toggleFing("a1", "3", false);
    s.setDynam("a1", "f");
    expect(s.flippable("a1").map((f) => `${f.kind}:${f.side}`)).toEqual(["fingering:above", "dynamic:below", "stem:auto"]);
    expect(s.flipPlace("a1", "dynamic")).toBe("dynamic above");
    expect(s.saveDocument()).toMatch(/<dynam\b[^>]*place="above"[^>]*>f<\/dynam>/);
    expect(s.saveDocument()).toMatch(/<fing\b[^>]*place="above"/);
    s.undo();
    expect(s.flippable("a1")[1]).toMatchObject({ kind: "dynamic", side: "below" });
  });

  it("a hairpin from a note to the rest after it is written, and stands (the key finds it there again to turn or remove it)", () => {
    const s = new DocumentSession(doc([`<note xml:id="n" pname="c" oct="5" dur="2"/><rest xml:id="r" dur="2"/>`]));
    s.cycleHairpin("n", "r");
    expect(s.saveDocument()).toMatch(/<hairpin\b[^>]*startid="#n"[^>]*endid="#r"/);
    expect(s.spanStands("hairpin", "n", "r")).toBe(true);
  });
});

describe("the ossia's file", () => {
  it("a file in the form battuta saved until 2026-12-02 opens with its ossia, and is saved in the measure-level form other programs draw", () => {
    const old = doc([`<note xml:id="x" pname="c" oct="5" dur="1"/>`]).replace(`<staff n="1"><layer n="1"><note xml:id="x" pname="c" oct="5" dur="1"/></layer></staff>`, `<staff n="1"><ossia><oLayer n="1"><note xml:id="o" pname="e" oct="5" dur="1"/></oLayer><layer n="1"><note xml:id="x" pname="c" oct="5" dur="1"/></layer></ossia></staff>`);
    const s = new DocumentSession(old);
    expect(s.ossiaStaves(0)).toEqual([1]);
    expect(s.index.eventsAt(0, 1, 1)).toEqual(["x"]);
    const saved = s.saveDocument();
    expect(saved.replace(/>\s+</g, "><")).toMatch(/<measure[^>]*xml:id="m1"[^>]*><ossia[^>]*><oStaff n="1"><layer n="1"[^>]*><note xml:id="o"[^>]*\/><\/layer><\/oStaff><staff n="1"[^>]*><layer n="1"[^>]*><note xml:id="x"[^>]*\/><\/layer><\/staff><\/ossia>/);
    expect(saved).not.toMatch(/oLayer/);
    const again = new DocumentSession(saved);
    expect(again.ossiaStaves(0)).toEqual([1]);
    expect(again.saveDocument()).toBe(saved);
  });
});
