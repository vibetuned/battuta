/**
 * What hangs on a note goes with it, and what belongs to the moment stays —
 * through the session, as the editor runs an edit, and read back from the
 * file it saves.
 *
 * Found 2026-11-27: an edit that took a note away left its marks in the
 * saved file naming nothing, and a tie half on the note beside it; and a
 * duplicated measure's marks named the original's notes. The rule and its
 * cases are core's (stranded.ts, test/stranded.test.ts); this holds the
 * wiring — that EVERY edit the session runs goes through it.
 *
 * The session parses with the browser's DOMParser; ./domParser stands in.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);

const DOC = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section>
<measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="e" oct="5" dur="4"/><note xml:id="b" pname="f" oct="5" dur="4"/><note xml:id="c" pname="g" oct="5" dur="4"/><note xml:id="d" pname="g" oct="5" dur="4"/></layer></staff></measure>
<measure n="2" xml:id="m2"><staff n="1"><layer n="1"><note xml:id="e" pname="g" oct="5" dur="1"/></layer></staff></measure>
</section></score></mdiv></body></music></mei>`;

/** The marks the keys write, on the first note and around it: a slur a–b, a
 * hairpin and a pedal a–c, a dynamic, a fermata, a fingering and a breath
 * mark on a; c–d–e tied, the last over the barline. A pedal is TWO marks,
 * the press on its first note and the release on its last (entry.ts). */
const BUILT = ["slur", "dynam", "hairpin", "pedal", "pedal", "fermata", "fing", "breath"];
function marked(): DocumentSession {
  const s = new DocumentSession(DOC);
  s.toggleSlur("a", "b");
  s.cycleDynam("a");
  s.cycleHairpin("a", "c");
  s.togglePedal("a", "c");
  s.toggleMark("a", "fermata");
  s.toggleFing("a", "3", false);
  s.cycleBreath("a");
  s.toggleTie("c");
  s.toggleTie("d");
  return s;
}
interface Read {
  /** Marks whose reference names an id that is not in the file. */
  orphans: string[];
  /** Marks that name a note of ANOTHER measure with their start. */
  astray: string[];
  marks: string[];
  ties: string;
}
function read(s: DocumentSession): Read {
  const xml = s.saveDocument();
  const measures = [...xml.matchAll(/<measure\b[\s\S]*?<\/measure>/g)].map((m) => m[0]);
  const home = new Map<string, number>();
  measures.forEach((m, i) => { for (const x of m.matchAll(/xml:id="([^"]+)"/g)) if (!home.has(x[1]!)) home.set(x[1]!, i); });
  const out: Read = { orphans: [], astray: [], marks: [], ties: "" };
  measures.forEach((m, i) => {
    for (const c of m.matchAll(/<(slur|dynam|hairpin|pedal|fermata|fing|breath)\b([^>]*)>/g)) {
      out.marks.push(c[1]!);
      for (const r of c[2]!.matchAll(/(startid|endid)="#([^"]+)"/g)) {
        const at = home.get(r[2]!);
        if (at === undefined) out.orphans.push(`${c[1]}.${r[1]}`);
        else if (r[1] === "startid" && at !== i) out.astray.push(`${c[1]} of measure ${i + 1} names a note of measure ${at + 1}`);
      }
    }
  });
  out.ties = [...xml.matchAll(/<note\b[^>]*>/g)].map((n) => [/xml:id="([^"]+)"/.exec(n[0])?.[1], /\btie="([^"]+)"/.exec(n[0])?.[1]]).filter((t) => t[1]).map((t) => t.join(":")).join(" ");
  return out;
}

describe("the session's edits leave nothing hanging in the saved file", () => {
  it("as built by the keys: eight marks, and c–d–e tied", () => {
    expect(read(marked())).toEqual({ orphans: [], astray: [], marks: BUILT, ties: "c:i d:m e:t" });
  });

  // What is about the note goes with it: its slur and its fingering. Every
  // other mark is of the moment and stands on the rest that took the note's
  // place — the dynamic, the hairpin, the pedal's press (and its release, a
  // mark of its own on c), the fermata, the breath mark (the user,
  // 2026-11-27: "the important thing is being consistent").
  const STAYS = ["dynam", "hairpin", "pedal", "pedal", "fermata", "breath"];
  it("Delete on the note that carries them: the slur and the fingering go with it, the rest stays on the rest — one undo step", () => {
    const s = marked();
    const saved = s.saveDocument();
    s.deleteToRests(["a"]);
    expect(read(s)).toEqual({ orphans: [], astray: [], marks: STAYS, ties: "c:i d:m e:t" });
    s.undo();
    expect(s.saveDocument()).toBe(saved);
    s.redo();
    expect(read(s).marks).toEqual(STAYS);
  });

  it("a note typed over it: the new note has every mark of the moment — a pitch corrected by retyping keeps them", () => {
    const s = marked();
    const saved = s.saveDocument();
    const entered = s.enterEvent("a", { kind: "note", pname: "c", oct: 5, dur: "4" })!;
    expect(read(s)).toEqual({ orphans: [], astray: [], marks: STAYS, ties: "c:i d:m e:t" });
    expect([...s.saveDocument().matchAll(/<(dynam|fermata|breath|hairpin)\b[^>]*startid="#([^"]+)"/g)].map((m) => m[2])).toEqual([entered, entered, entered, entered]);
    s.undo();
    expect(s.saveDocument()).toBe(saved);
  });

  it("every mark left standing on the rest can be taken off there by its own key", () => {
    const s = marked();
    s.deleteToRests(["a"]);
    const rest = s.index.eventsAt(0, 1, 1)[0]!;
    expect(s.index.byId.get(rest)!.tag).toBe("rest");
    expect(read(s).marks).toEqual(STAYS);
    s.cycleDynam(rest); s.cycleDynam(rest); s.cycleDynam(rest); s.cycleDynam(rest); // p → mp → mf → f → off
    s.toggleMark(rest, "fermata");
    s.cycleBreath(rest);
    // the span keys ask whether a span stands on the selection's own ends before they trim its rests away
    expect([s.spanStands("hairpin", rest, "c"), s.spanStands("pedal", rest, "c"), s.spanStands("hairpin", "b", "c")]).toEqual([true, true, false]);
    s.cycleHairpin(rest, "c"); s.cycleHairpin(rest, "c"); // < → > → none
    s.togglePedal(rest, "c");
    expect(read(s)).toEqual({ orphans: [], astray: [], marks: [], ties: "c:i d:m e:t" });
  });

  it("the middle of the tied notes deleted: no tie is left reaching for it", () => {
    const s = marked();
    s.deleteToRests(["d"]);
    expect(read(s).ties).toBe("");
    expect(read(s).marks).toEqual(BUILT); // nothing hung on d
  });

  it("a note made longer over its neighbour: the spans that ended on the neighbour go, the rest stay", () => {
    const s = marked();
    s.changeDurationStep("b", 1); // a quarter → a half: it takes c
    expect(read(s)).toEqual({ orphans: [], astray: [], marks: ["slur", "dynam", "pedal", "fermata", "fing", "breath"], ties: "d:i e:t" }); // the hairpin ended on c and the pedal's release stood on it: nothing starts there any more
  });

  it("the second measure deleted: the tie into it ends a note earlier", () => {
    const s = marked();
    s.deleteMeasures(1, 1);
    expect(read(s)).toEqual({ orphans: [], astray: [], marks: BUILT, ties: "c:i d:t" });
  });

  it("the measure duplicated: the copy has the eight marks on its OWN notes", () => {
    const s = marked();
    const saved = s.saveDocument();
    s.duplicateMeasures(0, 1);
    const r = read(s);
    expect(r.orphans).toEqual([]);
    expect(r.astray).toEqual([]);
    expect(r.marks).toEqual([...BUILT, ...BUILT]);
    s.undo();
    expect(s.saveDocument()).toBe(saved);
  });
});
