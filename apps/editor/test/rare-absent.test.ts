/**
 * The commands that load after startup (src/rare.ts), in the one state
 * every other test of the editor never sees: NOT THERE — not yet, or
 * never, because the chunk could not be fetched. test/setup.ts puts them
 * in place before any test runs; each case here takes a session and a
 * loader of its own, as the editor has them at the moment it starts.
 *
 *  - a method that needs them refuses before anything has changed: the
 *    same file, no undo step;
 *  - what does not need them does not wait: the measure's own barline;
 *  - a chunk that could not be fetched is asked for again, and the
 *    refusal says it could not be loaded — not "still loading". (Here the
 *    second try can succeed. In Chromium it cannot — a module that failed
 *    stays failed until the page is reloaded — which is why the refusal
 *    also says to save and reload; spikes/verify-rare.mjs has that page.)
 */
import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);
afterEach(() => {
  vi.doUnmock("@battuta/core/rare");
  vi.resetModules();
});

const DOC = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1"><layer n="1"><note xml:id="a" pname="c" oct="5" dur="2" accid="s"/><note xml:id="b" pname="d" oct="5" dur="2"/></layer></staff><staff n="2"><layer n="1"><note xml:id="c" pname="c" oct="3" dur="2"/><note xml:id="d" pname="d" oct="3" dur="2"/></layer></staff><trill xml:id="t" startid="#b" staff="1"/><dynam xml:id="dy" startid="#gone" staff="1">p</dynam></measure></section></score></mdiv></body></music></mei>`;

/** A session and a loader of their own: nothing installed, as at startup. */
async function atStartup() {
  vi.resetModules();
  const loader = await import("../src/rare");
  const { DocumentSession } = await import("../src/session");
  return { loader, session: new DocumentSession(DOC) };
}

type Session = Awaited<ReturnType<typeof atStartup>>["session"];
/** Every method of the session that runs one of those commands, each with arguments it would accept. */
const NEEDS: Record<string, (s: Session) => unknown> = {
  ossiaTile: (s) => s.ossiaTile(0, 1),
  makeOssia: (s) => s.makeOssia(0, 1),
  removeOssia: (s) => s.removeOssia(0, 1),
  swapOssia: (s) => s.swapOssia(0, 1),
  removeStrandedMarks: (s) => s.removeStrandedMarks(),
  cycleOrnamentAccid: (s) => s.cycleOrnamentAccid("b"),
  barlineFermata: (s) => s.barlineFermata("b"),
  cycleBracket: (s) => s.cycleBracket("b"),
  "cycleBarlines, a barline inside the measure": (s) => s.cycleBarlines(0, "b"),
  cycleLine: (s) => s.cycleLine("a", "b"),
  toggleEnclose: (s) => s.toggleEnclose("a"),
  editorialHairpin: (s) => s.editorialHairpin("a", "b"),
  pedalSign: (s) => s.pedalSign("a"),
  openArc: (s) => s.openArc("a", "slur"),
  hairpinAlone: (s) => s.hairpinAlone("a", "cres"),
  hairpinMid: (s) => s.hairpinMid("a", "from"),
  fingerRow: (s) => s.fingerRow("a"),
  afterGrace: (s) => s.afterGrace("a", "b"),
  chordNoteOctave: (s) => s.chordNoteOctave("a", "a", 1),
  chordNoteStaff: (s) => s.chordNoteStaff("a", "a"),
  joinBeam: (s) => s.joinBeam(["a", "b"]),
  breakBeam: (s) => s.breakBeam("b"),
  dirExtender: (s) => s.dirExtender("a", "b"),
  setTempoAt: (s) => s.setTempoAt("b", { value: 60, unit: { dur: "4", dots: 0 } }),
  toggleShortMeasure: (s) => s.toggleShortMeasure(0),
  tupletNumber: (s) => s.tupletNumber(["a"]),
  setScoreText: (s) => s.setScoreText("J. Concone", "*) a note"),
  flipPlace: (s) => s.flipPlace("a"),
  flippable: (s) => s.flippable("a"),
  toggleVoiceTie: (s) => s.toggleVoiceTie("a", "c"),
  toggleArpegAcross: (s) => s.toggleArpegAcross(["a", "c"]),
  crossStaff: (s) => s.crossStaff("c", "d"),
  clefFrom: (s) => s.clefFrom("b", { shape: "F", line: 4 }),
  clefAfterLast: (s) => s.clefAfterLast(0, 1, { shape: "F", line: 4 }),
  toggleTuplet: (s) => s.toggleTuplet(["a"]),
  simile: (s) => s.simile("b"),
  measureRepeat: (s) => s.measureRepeat({ measureIndex: 0, staffN: 1, layerN: 1, eventIndex: 0 }),
  cycleBreath: (s) => s.cycleBreath("a"),
  toggleVolta: (s) => s.toggleVolta(0, 0, 1),
  addStaff: (s) => s.addStaff(),
  removeStaff: (s) => s.removeStaff(2),
};

describe("the commands that load after startup, while they are not there", () => {
  it("every method that needs them refuses — and has changed nothing: the same file, the same version, nothing to undo", async () => {
    const { loader, session } = await atStartup();
    expect(loader.rareReady()).toBe(false);
    const file = session.saveDocument();
    const version = session.version;
    for (const [name, call] of Object.entries(NEEDS)) {
      expect(() => call(session), name).toThrow(/still loading — press it again in a moment/);
      expect(session.saveDocument(), `${name} changed the document`).toBe(file);
      expect(session.version, `${name} left a step`).toBe(version);
      expect(session.stack.top, `${name} left an undo step`).toBeNull();
    }
  });

  it("the list above is every method of the session that reaches them", async () => {
    const { readFileSync } = await import("node:fs");
    const text = readFileSync(new URL("../src/session.ts", import.meta.url), "utf8");
    const methods = new Set<string>();
    let method = "";
    for (const line of text.split("\n")) {
      const m = /^ {2}(?:async )?([a-zA-Z]+)\(/.exec(line);
      if (m) method = m[1]!;
      if (/\brare\(\)/.test(line)) methods.add(method);
    }
    expect([...methods].sort()).toEqual(Object.keys(NEEDS).map((k) => k.split(",")[0]!).sort());
  });

  it("the measure's own barline does not wait for them: alt+l as it was before the Album", async () => {
    const { session } = await atStartup();
    expect(session.cycleBarlines(0, null)).toEqual({ where: "measure", form: "dbl", inside: null });
    expect(session.cycleBarlines(0, null)).toEqual({ where: "measure", form: "end", inside: null });
    expect(session.cycleBarlines(0, null)).toEqual({ where: "measure", form: null, inside: null });
  });

  it("when they arrive, the same call runs — one undo step", async () => {
    const { loader, session } = await atStartup();
    expect(() => session.barlineFermata("b")).toThrow(/still loading/);
    expect(await loader.loadRare()).not.toBeNull();
    expect(loader.rareReady()).toBe(true);
    const file = session.saveDocument();
    expect(session.barlineFermata("b")).toBe("set");
    session.undo();
    expect(session.saveDocument()).toBe(file);
  });

  it("a chunk that could not be fetched: the refusal says so, the chunk is asked for again, and the next press finds it", async () => {
    vi.doMock("@battuta/core/rare", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { loader, session } = await atStartup();
    expect(await loader.loadRare(), "a failed load resolves — it is never an unhandled rejection").toBeNull();
    expect(loader.rareReady()).toBe(false);
    vi.doUnmock("@battuta/core/rare"); // the connection is back
    const file = session.saveDocument();
    expect(() => session.barlineFermata("b")).toThrow(/could not be loaded \(.+\) — press the key once more; if it still fails, save your work and reload the editor/s); // the reason is the import's own words
    expect(session.saveDocument()).toBe(file);
    expect(await loader.loadRare(), "the refused key asked for it again").not.toBeNull();
    expect(session.barlineFermata("b")).toBe("set");
  });

  it("a chunk that still cannot be fetched keeps saying so, and never says \"still loading\" once a try has failed", async () => {
    vi.doMock("@battuta/core/rare", () => {
      throw new Error("Failed to fetch dynamically imported module");
    });
    const { loader, session } = await atStartup();
    await loader.loadRare();
    for (let press = 0; press < 3; press++) {
      expect(() => session.barlineFermata("b")).toThrow(/could not be loaded/);
      await loader.loadRare(); // the try that press started has failed too
    }
  });
});
