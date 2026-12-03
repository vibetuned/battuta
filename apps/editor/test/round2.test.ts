/**
 * The second transcription round (2026-12-02: Schumann's op. 68 again and
 * Concone's op. 9), through the session — what the core's own tests hold
 * for each rule, here as the editor saves, draws and remembers it.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { findAll, synthesizeTile } from "@battuta/core";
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

describe("a tempo that changes inside the piece (the + beside the tempo button)", () => {
  const TWO = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0" midi.bpm="120"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>${[1, 2, 3].map((n) => `<measure n="${n}" xml:id="m${n}"${n === 3 ? ' right="rptend"' : ""}${n === 2 ? ' left="rptstart"' : ""}><staff n="1"><layer n="1"><note xml:id="n${n}a" pname="c" oct="5" dur="2"/><note xml:id="n${n}b" pname="d" oct="5" dur="2"/></layer></staff></measure>`).join("")}</section></score></mdiv></body></music></mei>`;

  it("what the header reads at a note, what is saved, and what the lane reads there — the words, never the mark", () => {
    const s = new DocumentSession(TWO);
    expect(s.tempoAt("n2a")).toBeNull();
    expect(s.setTempoAt("n2a", { value: 80, unit: { dur: "4", dots: 1 } })).toBe("set");
    expect(s.tempoAt("n2a")).toEqual({ value: 80, unit: { dur: "4", dots: 1 } });
    expect(s.tempo()).toBe(120); // the piece's own tempo is not this one's
    expect(s.saveDocument()).toMatch(/<tempo\b[^>]*startid="#n2a"[^>]*midi\.bpm="120"[^>]*mm="80"[^>]*mm\.unit="4"[^>]*mm\.dots="1"[^>]*><rend[^>]*type="metronome"[^>]*>\uECA5\uECB7<\/rend> = 80<\/tempo>/);
    expect(s.wordsAt("n2a", "tempo")).toBe("");
    const again = new DocumentSession(s.saveDocument());
    expect(again.tempoAt("n2a")).toEqual({ value: 80, unit: { dur: "4", dots: 1 } });
    expect(again.saveDocument()).toBe(s.saveDocument());
    s.undo();
    expect(s.tempoAt("n2a")).toBeNull();
  });

  it("the page view and what the player is given both carry it — with the piece's repeats written out, too", () => {
    const s = new DocumentSession(TWO);
    s.setTempoAt("n2a", { value: 60, unit: { dur: "4", dots: 0 } });
    expect(s.serializeForPageView()).toMatch(/<tempo\b[^>]*startid="#n2a"[^>]*midi\.bpm="60"/);
    const played = s.serializeForPlayback();
    expect(played.expand).not.toBeNull(); // this piece has a repeat: the player gets the expansion's own section
    expect(played.xml).toMatch(/<tempo\b[^>]*startid="#n2a"[^>]*midi\.bpm="60"/);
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

describe("a hairpin that starts or ends inside a note (Concone, 44 places: the grid's ½→ and →½)", () => {
  // m1: a whole note; m2: a half and a half, under each a whole measure of the left hand
  const HELD = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="1"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="b" pname="d" oct="5" dur="2"/><note xml:id="c" pname="c" oct="5" dur="2"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const hairpins = (xml: string) => (xml.match(/<hairpin\b[^>]*>/g) ?? []).map((h) => h.replace(/\s(xml:id|staff)="[^"]*"/g, "").replace(/^<hairpin\s+|\s*\/>$/g, ""));

  it("the > of a held note starts at its middle: saved by its beat, read back, lit in the grid, drawn in both tiles — and the same cell moves it on, beat by beat, and back to the note", () => {
    const s = new DocumentSession(HELD);
    s.cycleHairpin("a", "c");
    s.cycleHairpin("a", "c");
    const onTheNote = s.saveDocument();
    expect([s.hairpinMidAt("a", "from"), s.hairpinMidAt("c", "to")]).toEqual([false, false]);
    expect(s.hairpinMid("a", "from")).toEqual({ beat: "3", middle: true, next: "2" });
    const saved = s.saveDocument();
    expect(hairpins(saved)).toEqual(['form="dim" tstamp="3" endid="#c"']);
    expect(s.hairpinMidAt("a", "from")).toBe(true);
    const again = new DocumentSession(saved);
    expect(again.hairpinMidAt("a", "from")).toBe(true);
    expect(again.saveDocument()).toBe(saved);
    expect(hairpins(synthesizeTile(s.score, s.contexts, 0).xml)).toEqual(['form="dim" tstamp="3" tstamp2="0m+5"']);
    expect(hairpins(synthesizeTile(s.score, s.contexts, 1).xml)).toEqual(['form="dim" tstamp="0" endid="#c"']);
    // the whole note's other places (2026-12-02, later): the beats inside it, as they sound — then the note
    expect(s.hairpinMid("a", "from")).toEqual({ beat: "2", middle: false, next: "4" });
    expect(s.hairpinMid("a", "from").beat).toBe("4");
    expect(hairpins(s.saveDocument())).toEqual(['form="dim" tstamp="4" endid="#c"']);
    expect(s.hairpinMid("a", "from")).toEqual({ beat: null, middle: false, next: "3" });
    expect(s.saveDocument()).toBe(onTheNote);
    s.undo(); s.undo(); s.undo();
    expect(s.saveDocument()).toBe(saved);
  });

  it("both ends inside notes: by time at both, the two notes named — saved, read back, lit under both cells, drawn in both tiles, and taken off by the hairpin key", () => {
    const s = new DocumentSession(HELD);
    s.cycleHairpin("a", "c");
    s.hairpinMid("a", "from");
    expect(s.hairpinMid("c", "to")).toEqual({ beat: "4", middle: true, next: null });
    const saved = s.saveDocument();
    expect(hairpins(saved)).toEqual(['form="cres" tstamp="3" tstamp2="1m+4" plist="#a #c"']);
    const again = new DocumentSession(saved);
    expect([again.hairpinMidAt("a", "from"), again.hairpinMidAt("c", "to"), again.hairpinMidAt("b", "to")]).toEqual([true, true, false]);
    expect(again.saveDocument()).toBe(saved);
    expect(hairpins(synthesizeTile(s.score, s.contexts, 0).xml)).toEqual(['form="cres" tstamp="3" tstamp2="0m+5" plist="#a #c"']);
    expect(hairpins(synthesizeTile(s.score, s.contexts, 1).xml)).toEqual(['form="cres" tstamp="0" tstamp2="0m+4" plist="#a #c"']);
    again.cycleHairpin("a", "c");
    again.cycleHairpin("a", "c");
    expect(hairpins(again.saveDocument())).toEqual([]);
  });

  it("the < that runs on into the next bar ends inside its note: a measure put between keeps it there, and the hairpin key on the two notes takes it off", () => {
    const s = new DocumentSession(HELD);
    s.cycleHairpin("a", "c");
    expect(s.hairpinMid("c", "to")).toEqual({ beat: "4", middle: true, next: null });
    expect(hairpins(s.saveDocument())).toEqual(['form="cres" startid="#a" tstamp2="1m+4"']);
    expect(hairpins(synthesizeTile(s.score, s.contexts, 1).xml)).toEqual(['form="cres" tstamp2="0m+4" tstamp="0"']);
    s.insertMeasures(1, 1);
    expect(hairpins(s.saveDocument())).toEqual(['form="cres" startid="#a" tstamp2="2m+4"']);
    expect(s.hairpinMidAt("c", "to")).toBe(true);
    s.undo();
    expect(hairpins(s.saveDocument())).toEqual(['form="cres" startid="#a" tstamp2="1m+4"']);
    s.cycleHairpin("a", "c");
    s.cycleHairpin("a", "c");
    expect(hairpins(s.saveDocument())).toEqual([]);
  });

  it("refused where there is no hairpin on the note, and nothing changes — no undo step", () => {
    const s = new DocumentSession(HELD);
    const opened = s.saveDocument();
    expect(() => s.hairpinMid("b", "to")).toThrow(/no hairpin ends on this note/);
    expect(() => s.hairpinMid("b", "from")).toThrow(/no hairpin starts on this note/);
    expect(s.saveDocument()).toBe(opened);
    expect(s.stack.top).toBeNull();
  });
});

// The same day, later: what the first build of these rules left as "cannot be written" and the user had built.
describe("the gaps the first build left: a rest under a beam, a tremolo's slashes, a tempo played and not printed, a clef before the first note, one finger of a stack, the dedication", () => {
  const one = (layer: string, more = "", head = "") => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">${head}<music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0" midi.bpm="120"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1">${layer}</layer></staff>${more}</measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="z" pname="c" oct="5" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const E = (id: string, more = "") => `<note xml:id="${id}" pname="e" oct="5" dur="8"${more}/>`;
  /** The file as saved, on one line and without the ids the editor gave: what the rules wrote, to read. */
  const flat = (xml: string) => xml.replace(/>\s+</g, "><").replace(/ xml:id="bt-[^"]*"/g, "");

  it("a hand beam takes the rest between its notes along; the rests at the selection's edges stay outside it", () => {
    const s = new DocumentSession(one(`<rest xml:id="r0" dur="8"/>${E("a")}<rest xml:id="r1" dur="8"/>${E("b")}${E("c")}<rest xml:id="r2" dur="8"/><rest xml:id="r3" dur="4"/>`));
    expect(s.joinBeam(["r0", "a", "r1", "b", "c", "r2"])).toEqual({ count: 3, over: false });
    expect(flat(s.saveDocument())).toMatch(/<rest xml:id="r0" dur="8"\/><beam><note xml:id="a"[^>]*\/><rest xml:id="r1" dur="8"\/><note xml:id="b"[^>]*\/><note xml:id="c"[^>]*\/><\/beam><rest xml:id="r2" dur="8"\/>/);
    const saved = s.saveDocument();
    expect(new DocumentSession(saved).saveDocument()).toBe(saved);
    s.undo();
    expect(s.saveDocument()).not.toMatch(/<beam/);
  });

  it("the ornament's shift key on a tremolo steps its slashes: one more each press, and after three, one", () => {
    const s = new DocumentSession(one(`<bTrem xml:id="t" unitdur="16"><note xml:id="q" pname="e" oct="5" dur="4"/></bTrem><note xml:id="h" pname="e" oct="5" dur="2" dots="1"/>`));
    const unit = () => /<bTrem[^>]*unitdur="(\d+)"/.exec(s.saveDocument())![1];
    expect([s.cycleOrnamentAccid("q"), unit()]).toEqual(["tremolo: 3 slashes", "32"]);
    expect([s.cycleOrnamentAccid("q"), unit()]).toEqual(["tremolo: 1 slash", "8"]);
    expect([s.cycleOrnamentAccid("q"), unit()]).toEqual(["tremolo: 2 slashes", "16"]);
    s.undo();
    expect(unit()).toBe("8");
    expect(() => s.cycleOrnamentAccid("h")).toThrow(/no trill, mordent, turn or tremolo on this note/);
  });

  it("a tempo in parentheses is played and not printed: saved with its speed and no text, read back as hidden, heard by the playback's own reading", () => {
    const s = new DocumentSession(one(`<note xml:id="a" pname="e" oct="5" dur="2"/><note xml:id="b" pname="e" oct="5" dur="2"/>`));
    expect(s.setTempoAt("b", { value: 72, unit: { dur: "4", dots: 0 }, hidden: true })).toBe("set");
    const saved = s.saveDocument();
    expect(saved).toMatch(/<tempo\b[^>]*startid="#b"[^>]*midi\.bpm="72"[^>]*\/>/);
    expect(saved).not.toMatch(/type="metronome"/);
    expect(s.tempoAt("b")).toEqual({ value: 72, unit: { dur: "4", dots: 0 }, hidden: true });
    const again = new DocumentSession(saved);
    expect(again.tempoAt("b")).toMatchObject({ value: 72, hidden: true });
    expect(again.saveDocument()).toBe(saved);
    // it is no cell of the flip grid: nothing of it is on the page to turn
    expect(s.flippable("b").map((f) => f.kind)).not.toContain("tempo");
    // printed after all — the same element — and taken away
    expect(s.setTempoAt("b", { value: 72, unit: { dur: "4", dots: 0 } })).toBe("changed");
    expect(s.tempoAt("b")).toEqual({ value: 72, unit: { dur: "4", dots: 0 } });
    expect(s.setTempoAt("b", null)).toBe("removed");
    expect(s.saveDocument()).not.toMatch(/<tempo/);
  });

  it("a clef before the piece's first note stands after the staff's own, and the staff's own chosen there again takes it away; a later measure's first note still refuses", () => {
    const s = new DocumentSession(one(`<note xml:id="a" pname="e" oct="3" dur="2"/><note xml:id="b" pname="e" oct="3" dur="2"/>`));
    expect(s.clefFrom("a", { shape: "F", line: 4 })).toBe("set");
    const saved = s.saveDocument();
    expect(flat(saved)).toMatch(/<staffDef n="1" lines="5" clef\.shape="G" clef\.line="2"\/>/);
    expect(flat(saved)).toMatch(/<layer n="1"><clef [^>]*shape="F"[^>]*line="4"[^>]*\/><note xml:id="a"/);
    expect(s.clefAt("a")).toMatchObject({ shape: "F", line: 4 });
    expect(new DocumentSession(saved).saveDocument()).toBe(saved);
    expect(s.clefFrom("a", { shape: "G", line: 2 })).toBe("removed");
    expect(s.saveDocument()).not.toMatch(/<clef /);
    expect(() => s.clefFrom("z", { shape: "F", line: 4 })).toThrow(/the clef is the measure's/);
  });

  it("one finger of a stack turned by itself: the grid has a cell for each, and the stack's own cell still turns them all", () => {
    const s = new DocumentSession(one(`<note xml:id="a" pname="e" oct="5" dur="1"/>`, `<fing xml:id="f1" startid="#a" staff="1" place="above">1</fing><fing xml:id="f2" startid="#a" staff="1" place="above">3</fing>`));
    expect(s.flippable("a").filter((f) => f.kind === "fingering").map((f) => [f.label, f.part, f.side])).toEqual([["fingering 1 3", undefined, "above"], ["finger 1", 0, "above"], ["finger 3", 1, "above"]]);
    expect(s.flipPlace("a", "fingering", [], 1)).toBe("finger 3 below");
    expect(flat(s.saveDocument())).toMatch(/<fing xml:id="f1"[^>]*place="above">1<\/fing><fing xml:id="f2"[^>]*place="below">3<\/fing>/);
    s.undo();
    expect(s.flipPlace("a", "fingering")).toBe("fingering below");
    expect(flat(s.saveDocument())).toMatch(/<fing xml:id="f1"[^>]*place="below">1<\/fing><fing xml:id="f2"[^>]*place="below">3<\/fing>/);
  });

  it("the dedication is one more text of the title box: written with the others as one step, read back, and left alone by a retitle", () => {
    const s = new DocumentSession(one(`<note xml:id="a" pname="e" oct="5" dur="1"/>`, "", `<meiHead><fileDesc><titleStmt><title>Nordisches Lied</title></titleStmt><pubStmt/></fileDesc></meiHead>`));
    const opened = s.saveDocument();
    expect(s.dedication()).toBe("");
    s.setScoreText("R. Schumann", "", { text: "Nordisches Lied", subtitle: undefined }, "(Gruß an G.)");
    expect(flat(s.saveDocument())).toMatch(/<titleStmt><title>Nordisches Lied<\/title><title type="dedication">\(Gruß an G\.\)<\/title><composer>R\. Schumann<\/composer><\/titleStmt>/);
    expect([s.title(), s.subtitle(), s.dedication(), s.composer()]).toEqual(["Nordisches Lied", "", "(Gruß an G.)", "R. Schumann"]);
    s.setTitle("Nordisches Lied.", "Im Volkston");
    expect(flat(s.saveDocument())).toMatch(/<title>Nordisches Lied\.<\/title><title type="subordinate">Im Volkston<\/title><title type="dedication">\(Gruß an G\.\)<\/title><composer>/);
    s.undo(); s.undo();
    expect(s.saveDocument()).toBe(opened);
  });
});
