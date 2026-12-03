/**
 * The tempo's note value (the Album campaign: 19 pieces give their M.M.
 * in halves, eighths or dotted quarters; the tempo took quarters only,
 * and they were entered doubled or halved — the user, 2026-11-27, to
 * the list of what was left: "you can continue").
 */
import { describe, it, expect } from "vitest";
import { serialize, CommandStack, buildEventIndex, SetTempoCommand, parseTempoMark, tempoMarkText, tempoMarkOf, quarterBpm, type CommandContext } from "../src/index.js";
import { ensureIds, childElements, SetTempoAtCommand, SetWordsCommand, wordsAt, FlipPlaceCommand, flippableAt, DirExtenderCommand, WithNothingStranded, type Command, type CoreScore } from "../src/index.js";
import { buildScore, synthesizeTile, resolveContexts, SetScoreTextCommand, SetTitleCommand, composerOf, footnoteOf, dedicationOf } from "../src/index.js";
import { scoreFrom, mei, measure, parse } from "./helpers.js";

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

/**
 * A tempo that changes inside the piece (the user, 2026-12-02: "a small +
 * in the side of tempo that will add a tempo where the caret is").
 */
describe("a tempo change at an event", () => {
  const TWO = `<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer></staff><staff n="2"><layer n="1"><note xml:id="l" pname="c" oct="3" dur="1"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="c" pname="e" oct="5" dur="2"/><note xml:id="d" pname="f" oct="5" dur="2"/></layer></staff><staff n="2"><layer n="1"><note xml:id="l2" pname="c" oct="3" dur="2"/><note xml:id="l3" pname="g" oct="3" dur="2"/></layer></staff></measure>`;
  function at() {
    const { score } = scoreFrom(mei(TWO));
    ensureIds(score.scoreEl);
    const stack = new CommandStack();
    const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
    return {
      score,
      run: <T extends Command>(cmd: T): T => (stack.execute(ctx(), new WithNothingStranded(cmd)), cmd),
      undo: () => void stack.undo(ctx()),
      snapshot: () => serialize(score.scoreEl),
      tempos: (m: number) => tempos(score, m),
    };
  }
  /** The tempos of a measure: its attributes of speed, then its children — a string in quotes, the mark's note as [note]. */
  const tempos = (score: CoreScore, m: number): string =>
    childElements(score.measures[m]!).filter((c) => c.tag === "tempo").map((t) => `${["staff", "startid", "midi.bpm", "mm", "mm.unit", "mm.dots"].map((k) => t.attrs[k] ?? "-").join(" ")} :: ${t.children.map((c) => (typeof c === "string" ? `"${c}"` : c.attrs["type"] === "metronome" ? "[note]" : "<?>")).join(" ")}`).join(" | ");
  const mark = (text: string) => parseTempoMark(text)!;

  it("on a note with no tempo words: a mark of its own, above the top staff, with the speed that plays — set, changed, removed, the file back to the byte", () => {
    const d = at();
    const opened = d.snapshot();
    expect(d.run(new SetTempoAtCommand("c", mark("60"))).made).toBe("set");
    expect(d.tempos(1)).toBe('1 #c 60 - - - :: [note] " = 60"');
    expect(d.run(new SetTempoAtCommand("c", mark("4.=80"))).made).toBe("changed");
    expect(d.tempos(1)).toBe('1 #c 120 80 4 1 :: [note] " = 80"');
    expect(tempoMarkOf(childElements(d.score.measures[1]!).find((c) => c.tag === "tempo")!)).toEqual({ value: 80, unit: { dur: "4", dots: 1 } });
    expect(d.run(new SetTempoAtCommand("c", null)).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    d.undo();
    expect(d.tempos(1)).toBe('1 #c 120 80 4 1 :: [note] " = 80"');
  });

  it("in parentheses it is played and not printed (2026-12-02): the speed and no mark — beside the note's words, or with nothing at all; printed again, and taken away", () => {
    expect(parseTempoMark("(72)")).toEqual({ value: 72, unit: { dur: "4", dots: 0 }, hidden: true });
    expect(parseTempoMark(" ( 2=66 ) ")).toEqual({ value: 66, unit: { dur: "2", dots: 0 }, hidden: true });
    expect([parseTempoMark("(72"), parseTempoMark("72)"), parseTempoMark("()")]).toEqual([null, null, null]);
    expect([tempoMarkText(mark("(72)")), tempoMarkText(mark("(4.=54)")), tempoMarkText(mark("72"))]).toEqual(["(72)", "(4.=54)", "72"]);
    const d = at();
    const opened = d.snapshot();
    // on a bare note: an element that carries the speed and draws nothing
    expect(d.run(new SetTempoAtCommand("c", mark("(60)"))).made).toBe("set");
    expect(d.tempos(1)).toBe("1 #c 60 - - - :: ");
    // …which an empty tempo box entered on that note leaves alone: it has no words to take
    const silent = d.snapshot();
    d.run(new SetWordsCommand("c", "", "tempo"));
    expect(d.snapshot()).toBe(silent);
    // printed after all, and hidden again — the same element
    expect(d.run(new SetTempoAtCommand("c", mark("2=40"))).made).toBe("changed");
    expect(d.tempos(1)).toBe('1 #c 80 40 2 - :: [note] " = 40"');
    d.run(new SetTempoAtCommand("c", mark("(2=40)")));
    expect(d.tempos(1)).toBe("1 #c 80 40 2 - :: ");
    expect(d.run(new SetTempoAtCommand("c", null)).made).toBe("removed");
    expect(d.snapshot()).toBe(opened);
    // on a note with words — "Più lento" and no number in the print: the words as they were, and the speed
    d.run(new SetWordsCommand("c", "Più lento", "tempo"));
    const words = d.snapshot();
    d.run(new SetTempoAtCommand("c", mark("(52)")));
    expect(d.tempos(1)).toBe('1 #c 52 - - - :: "Più lento"');
    // the words cleared in the lane: nothing of the tempo is printed any more, and the element goes — the speed with it
    // (words.test.ts: "empty text takes them off", a file's own @midi.bpm among what goes)
    d.run(new SetWordsCommand("c", "", "tempo"));
    expect(d.tempos(1)).toBe("");
    d.undo();
    d.run(new SetTempoAtCommand("c", null));
    expect(d.snapshot()).toBe(words);
  });

  it("written from the LEFT hand's note, it still stands above the top staff", () => {
    const d = at();
    d.run(new SetTempoAtCommand("l3", mark("2=40")));
    expect(d.tempos(1)).toBe('1 #l3 80 40 2 - :: [note] " = 40"');
  });

  it("on a note that has tempo words — the campaign's case, No. 40's Fuge — the mark follows the words on the same element, and the words are still the words", () => {
    const d = at();
    d.run(new SetWordsCommand("c", "Lebhaft, doch nicht zu schnell.", "tempo"));
    const words = d.snapshot();
    d.run(new SetTempoAtCommand("c", mark("4.=80")));
    expect(d.tempos(1)).toBe('1 #c 120 80 4 1 :: "Lebhaft, doch nicht zu schnell. " [note] " = 80"');
    expect(wordsAt(d.score.measures[1]!, "c", "tempo")).toBe("Lebhaft, doch nicht zu schnell."); // what the lane opens on
    // the lane changes the words: the mark stays, and nothing of it has become text
    d.run(new SetWordsCommand("c", "Lebhaft.", "tempo"));
    expect(d.tempos(1)).toBe('1 #c 120 80 4 1 :: "Lebhaft. " [note] " = 80"');
    // the lane writing the same words again changes nothing
    const same = d.snapshot();
    d.run(new SetWordsCommand("c", "Lebhaft.", "tempo"));
    expect(d.snapshot()).toBe(same);
    // the mark taken away: the words as they were written
    d.undo();
    d.undo();
    d.run(new SetTempoAtCommand("c", null));
    expect(d.snapshot()).toBe(words);
  });

  it("the words cleared in the lane: the mark stays, alone; the mark taken away too: nothing is left", () => {
    const d = at();
    const opened = d.snapshot();
    d.run(new SetWordsCommand("c", "Langsamer", "tempo"));
    d.run(new SetTempoAtCommand("c", mark("60")));
    d.run(new SetWordsCommand("c", "", "tempo"));
    expect(d.tempos(1)).toMatch(/^1 #c 60 - - - :: \[note\] " = 60"$/);
    d.run(new SetTempoAtCommand("c", null));
    expect(d.tempos(1)).toBe("");
    for (let i = 0; i < 4; i++) d.undo();
    expect(d.snapshot()).toBe(opened);
  });

  it("the flip key turns it, and a dashed line is still refused for a tempo", () => {
    const d = at();
    d.run(new SetTempoAtCommand("c", mark("60")));
    expect(flippableAt(d.score, buildEventIndex(d.score), "c").map((f) => f.kind)).toContain("tempo");
    expect(d.run(new FlipPlaceCommand("c", "tempo")).said).toBe("tempo word below");
    expect(() => d.run(new DirExtenderCommand("c", "d"))).toThrow(/a tempo word's dashed line is not drawn/);
  });

  it("refused at the piece's first note — there the tempo is the piece's own — and where there is none to take away; nothing changes", () => {
    const d = at();
    const before = d.snapshot();
    expect(() => d.run(new SetTempoAtCommand("a", mark("60")))).toThrow(/the piece's own — set it with the tempo button/);
    expect(() => d.run(new SetTempoAtCommand("l", mark("60")))).toThrow(/the piece's own/);
    expect(() => d.run(new SetTempoAtCommand("c", null))).toThrow(/no tempo change on this note/);
    d.run(new SetWordsCommand("d", "rit.", "tempo"));
    const withWords = d.snapshot();
    expect(() => d.run(new SetTempoAtCommand("d", null))).toThrow(/no tempo change on this note/); // words alone are no tempo change
    expect(d.snapshot()).toBe(withWords);
    d.undo();
    expect(d.snapshot()).toBe(before);
    expect(d.run(new SetTempoAtCommand("b", mark("60"))).made).toBe("set"); // a later note of the first measure is fine
  });
});

describe("SetScoreTextCommand: the composer line and the footnote (the second round, 2026-12-02)", () => {
  const WITH_HEAD = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>Leçon 1</title><title type="subordinate">Übungen</title></titleStmt><pubStmt/></fileDesc></meiHead><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="1"/></layer></staff></measure></section></score></mdiv></body></music></mei>`;
  const NO_HEAD = WITH_HEAD.replace(/<meiHead>.*<\/meiHead>/, "");
  const opened = (xml: string) => {
    const root = parse(xml);
    const score = buildScore(root);
    const ctx = (): CommandContext => ({ score, index: buildEventIndex(score) });
    return { score, root, ctx, text: () => serialize(root) };
  };

  it("the composer after the titles, the footnote first in the score's definition; read back; undone and redone to the byte", () => {
    const d = opened(WITH_HEAD);
    const before = d.text();
    const cmd = new SetScoreTextCommand(d.root, "J. Concone, Op. 9", "*) Wer nicht die ganze Periode…");
    cmd.apply(d.ctx());
    expect(d.text()).toMatch(/<titleStmt><title>Leçon 1<\/title><title type="subordinate">Übungen<\/title><composer>J\. Concone, Op\. 9<\/composer><\/titleStmt>/);
    expect(d.text()).toMatch(/<scoreDef[^>]*><pgFoot xml:id="[^"]+" func="first"><rend xml:id="[^"]+" halign="left" fontsize="small">\*\) Wer nicht die ganze Periode…<\/rend><\/pgFoot><staffGrp>/);
    expect([composerOf(d.root), footnoteOf(d.score.scoreDef)]).toEqual(["J. Concone, Op. 9", "*) Wer nicht die ganze Periode…"]);
    const written = d.text();
    cmd.revert(d.ctx());
    expect(d.text()).toBe(before);
    cmd.apply(d.ctx());
    expect(d.text()).toBe(written); // the same ids
  });

  it("undefined leaves a text, \"\" takes it away, the same text changes nothing", () => {
    const d = opened(WITH_HEAD);
    new SetScoreTextCommand(d.root, "J. Concone", "*) a note").apply(d.ctx());
    const both = d.text();
    new SetScoreTextCommand(d.root, undefined, "*) a note").apply(d.ctx());
    new SetScoreTextCommand(d.root, "J. Concone", undefined).apply(d.ctx());
    expect(d.text()).toBe(both);
    new SetScoreTextCommand(d.root, "", undefined).apply(d.ctx());
    expect([composerOf(d.root), footnoteOf(d.score.scoreDef)]).toEqual(["", "*) a note"]);
    new SetScoreTextCommand(d.root, undefined, "").apply(d.ctx());
    expect(d.text()).not.toMatch(/composer|pgFoot/);
  });

  it("a file with no header at all: the header is made, with an empty title; undone, it is gone again", () => {
    const d = opened(NO_HEAD);
    const before = d.text();
    const cmd = new SetScoreTextCommand(d.root, "J. Concone", undefined);
    cmd.apply(d.ctx());
    expect(d.text()).toMatch(/<meiHead><fileDesc><titleStmt><title\/><composer>J\. Concone<\/composer><\/titleStmt><\/fileDesc><\/meiHead><music>/);
    cmd.revert(d.ctx());
    expect(d.text()).toBe(before);
  });

  it("with the title's own command it is one step: all four texts, and one revert", () => {
    const d = opened(WITH_HEAD);
    const before = d.text();
    const cmd = new SetScoreTextCommand(d.root, "J. Concone", "*) a note", new SetTitleCommand(d.root, "Leçon 2", "Vocalises"));
    cmd.apply(d.ctx());
    expect(d.text()).toMatch(/<title>Leçon 2<\/title><title type="subordinate">Vocalises<\/title><composer>J\. Concone<\/composer>/);
    cmd.revert(d.ctx());
    expect(d.text()).toBe(before);
  });

  it("refused, and nothing changed — the title neither: a file that brings a page footer of its own", () => {
    const d = opened(WITH_HEAD.replace("<staffGrp>", `<pgFoot><rend halign="center">Edition Peters</rend><rend halign="right">7</rend></pgFoot><staffGrp>`));
    const before = d.text();
    expect(footnoteOf(d.score.scoreDef)).toBe("");
    expect(() => new SetScoreTextCommand(d.root, undefined, "*) a note", new SetTitleCommand(d.root, "x")).apply(d.ctx())).toThrow(/a page footer of its own/);
    expect(d.text()).toBe(before);
    new SetScoreTextCommand(d.root, "J. Concone", undefined).apply(d.ctx()); // the composer is not the footer's business
    expect(composerOf(d.root)).toBe("J. Concone");
  });

  it("the dedication (the same day, later): one more title of the statement, after the subtitle and before the composer; read back; undone to the byte", () => {
    const d = opened(WITH_HEAD);
    const before = d.text();
    const cmd = new SetScoreTextCommand(d.root, "R. Schumann", undefined, null, "(Gruß an G.)");
    cmd.apply(d.ctx());
    expect(d.text()).toMatch(/<titleStmt><title>Leçon 1<\/title><title type="subordinate">Übungen<\/title><title type="dedication">\(Gruß an G\.\)<\/title><composer>R\. Schumann<\/composer><\/titleStmt>/);
    expect([dedicationOf(d.root), composerOf(d.root)]).toEqual(["(Gruß an G.)", "R. Schumann"]);
    const written = d.text();
    cmd.revert(d.ctx());
    expect(d.text()).toBe(before);
    cmd.apply(d.ctx());
    expect(d.text()).toBe(written);
    // the same text changes nothing; another replaces it in its place; the composer is left where undefined
    new SetScoreTextCommand(d.root, undefined, undefined, null, "(Gruß an G.)").apply(d.ctx());
    expect(d.text()).toBe(written);
    new SetScoreTextCommand(d.root, undefined, undefined, null, "À Mlle. X").apply(d.ctx());
    expect(d.text()).toMatch(/<title type="subordinate">Übungen<\/title><title type="dedication">À Mlle\. X<\/title><composer>R\. Schumann<\/composer>/);
    // a subtitle written afterwards still stands BEFORE it, and a retitle leaves it alone
    new SetTitleCommand(d.root, "Leçon 3", "").apply(d.ctx());
    expect(d.text()).toMatch(/<titleStmt><title>Leçon 3<\/title><title type="dedication">À Mlle\. X<\/title><composer>/);
    new SetTitleCommand(d.root, "Leçon 3", "Vocalises").apply(d.ctx());
    expect(d.text()).toMatch(/<title>Leçon 3<\/title><title type="subordinate">Vocalises<\/title><title type="dedication">À Mlle\. X<\/title><composer>/);
    // "" takes it away, and only it
    new SetScoreTextCommand(d.root, undefined, undefined, null, "").apply(d.ctx());
    expect(d.text()).toMatch(/<title>Leçon 3<\/title><title type="subordinate">Vocalises<\/title><composer>R\. Schumann<\/composer>/);
    expect(dedicationOf(d.root)).toBe("");
  });

  it("a dedication in a file with no header at all: the header is made, an empty title first; undone, it is gone again", () => {
    const d = opened(NO_HEAD);
    const before = d.text();
    const cmd = new SetScoreTextCommand(d.root, "R. Schumann", undefined, null, "(Gruß an G.)");
    cmd.apply(d.ctx());
    expect(d.text()).toMatch(/<meiHead><fileDesc><titleStmt><title\/><title type="dedication">\(Gruß an G\.\)<\/title><composer>R\. Schumann<\/composer><\/titleStmt><\/fileDesc><\/meiHead><music>/);
    cmd.revert(d.ctx());
    expect(d.text()).toBe(before);
  });

  it("a tile is given neither: the footer is stripped with the page's other furniture", () => {
    const d = opened(WITH_HEAD);
    new SetScoreTextCommand(d.root, "J. Concone", "*) a note").apply(d.ctx());
    expect(synthesizeTile(d.score, resolveContexts(d.score), 0).xml).not.toMatch(/pgFoot|a note/);
  });
});
