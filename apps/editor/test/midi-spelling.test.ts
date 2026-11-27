/**
 * The pitch played is the pitch saved.
 *
 * The Album campaign (2026-11-26) found MIDI entry saving another pitch
 * than the key pressed, without a word: 11 notes in 6 pieces. The speller
 * asks which accidentals stand BEFORE the event the note lands on, the
 * event was looked for among the staff's notes, and a rest — where entry
 * nearly always lands — was never found: every written accidental of the
 * measure then counted, the ones that come later included.
 *
 * Through the SESSION, the path a key takes: `spellMidi` at the event,
 * then `enterEvent` (or `addChordNote` for a second key held), then the
 * pass that writes `@accid.ges`. The two cases of the report are built from
 * the measures it names: voice 1 as the app saved it, voice 2 rebuilt as
 * rests of the lengths the print's voice has (how it stood in the app
 * before the entry was not recorded); the property presses every key of two octaves on every
 * event of a set of measures and reads what the saved note sounds.
 *
 * The session parses with the browser's DOMParser; ./domParser stands in.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { DocumentSession } from "../src/session";
import { installDomParser } from "./domParser";

beforeAll(installDomParser);

const doc = (keysig: string, meter: [number, number], staff: string) => `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="${meter[0]}" meter.unit="${meter[1]}" keysig="${keysig}"><staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp></scoreDef>
<section><measure n="1" xml:id="m1"><staff n="1">${staff}</staff></measure></section></score></mdiv></body></music></mei>`;

const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ALTER: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };

/** The attributes of the element with this id, as saved. */
function saved(s: DocumentSession, id: string): Record<string, string> | null {
  const tag = new RegExp(`<[a-zA-Z]+\\b[^>]*\\bxml:id="${id}"[^>]*>`).exec(s.saveDocument())?.[0];
  if (!tag) return null;
  return Object.fromEntries([...tag.matchAll(/([\w.:]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
}
/** What a saved note sounds: its written accidental, else its gestural one, else none. */
function sounds(note: Record<string, string>): number {
  const accid = note["accid"] ?? note["accid.ges"];
  return (Number(note["oct"]) + 1) * 12 + STEP[note["pname"]!]! + (accid === undefined ? 0 : ALTER[accid]!);
}
/** Press a key on an event, as the editor does; the saved note, or null when the entry is refused. */
function press(s: DocumentSession, targetId: string, midi: number): Record<string, string> | null {
  const { pname, oct, accid } = s.spellMidi(midi, targetId);
  let entered: string | null;
  try {
    entered = s.enterEvent(targetId, { kind: "note", pname, oct, ...(accid && { accid }), dur: "16" });
  } catch {
    return null;
  }
  return entered ? saved(s, entered) : null;
}

// Album für die Jugend no. 40, m57 (A major): voice 1 as battuta saved it — D♯4 on its third eighth.
const NO40_M57 = `<layer n="1"><beam><note xml:id="v1" dur="8" pname="b" oct="4"/><note xml:id="v2" dur="8" pname="b" oct="3"/><note xml:id="v3" dur="8" pname="d" oct="4" accid="s"/></beam><beam><note xml:id="v4" dur="8" pname="e" oct="4"/><note xml:id="v5" dur="8" pname="f" oct="4"/><note xml:id="v6" dur="8" pname="g" oct="4"/></beam></layer>`;
// No. 41, m15 (F major): voice 1's last chord has F♯4, on the last eighth.
const NO41_M15 = `<layer n="1"><chord xml:id="c1" dur="4"><note pname="c" oct="4"/><note pname="f" oct="4"/><note pname="c" oct="5"/></chord><chord xml:id="c2" dur="4"><note pname="d" oct="4"/><note pname="f" oct="4"/><note pname="d" oct="5"/></chord><chord xml:id="c3" dur="4" dots="1"><note pname="c" oct="4"/><note pname="g" oct="4"/></chord><chord xml:id="c4" dur="8"><note pname="c" oct="4"/><note xml:id="fs" pname="f" oct="4" accid="s"/><note pname="a" oct="4"/></chord></layer>`;
const rests = (...durs: string[]) => `<layer n="2">${durs.map((d, i) => `<rest xml:id="r${i + 1}" dur="${d}"/>`).join("")}</layer>`;

describe("the report's cases", () => {
  it("no. 40 m57: D♯ played onto voice 2's first rest is saved as D♯ — voice 1's D♯ comes later", () => {
    const s = new DocumentSession(doc("3s", [6, 8], NO40_M57 + rests("8", "8", "8", "8", "8", "8")));
    expect(s.spellMidi(63, "r1")).toEqual({ pname: "d", oct: 4, accid: "s" });
    expect(sounds(press(s, "r1", 63)!)).toBe(63);
  });

  it("no. 41 m15: F played on beat 3 gets no ♮ for an F♯ that only comes on the last eighth", () => {
    const s = new DocumentSession(doc("1f", [4, 4], NO41_M15 + rests("2", "4", "8", "8")));
    expect(s.spellMidi(65, "r2")).toEqual({ pname: "f", oct: 4 });
    const note = press(s, "r2", 65)!;
    expect(note["accid"]).toBeUndefined();
    expect(sounds(note)).toBe(65);
  });

  it("…and after the F♯, on the same eighth in the voice below it, F does need its ♮", () => {
    const s = new DocumentSession(doc("1f", [4, 4], NO41_M15 + rests("2", "4", "8", "8")));
    expect(s.spellMidi(65, "r4")).toEqual({ pname: "f", oct: 4, accid: "n" });
    expect(sounds(press(s, "r4", 65)!)).toBe(65);
  });
});

/** Measures with accidentals standing around the events a key can land on. */
const MEASURES: { name: string; keysig: string; meter: [number, number]; staff: string }[] = [
  { name: "no. 40 m57, voice 2 empty", keysig: "3s", meter: [6, 8], staff: NO40_M57 + rests("8", "8", "8", "8", "8", "8") },
  { name: "no. 41 m15, voice 2 empty", keysig: "1f", meter: [4, 4], staff: NO41_M15 + rests("2", "4", "8", "8") },
  { name: "a new voice (a measure rest) under accidentals on every beat", keysig: "0", meter: [4, 4], staff: `<layer n="1"><note xml:id="a1" pname="f" oct="4" dur="4" accid="s"/><note xml:id="a2" pname="b" oct="4" dur="4" accid="f"/><note xml:id="a3" pname="f" oct="4" dur="4" accid="n"/><note xml:id="a4" pname="c" oct="5" dur="4" accid="s"/></layer><layer n="2"><mRest xml:id="mr"/></layer>` },
  { name: "the accidentals in the voice BELOW, flats in the key", keysig: "2f", meter: [4, 4], staff: `<layer n="1"><rest xml:id="r1" dur="4"/><rest xml:id="r2" dur="4"/><rest xml:id="r3" dur="4"/><rest xml:id="r4" dur="4"/></layer><layer n="2"><note xml:id="b1" pname="e" oct="4" dur="4" accid="n"/><note xml:id="b2" pname="f" oct="4" dur="4" accid="s"/><note xml:id="b3" pname="b" oct="4" dur="4" accid="n"/><note xml:id="b4" pname="e" oct="4" dur="4" accid="f"/></layer>` },
  { name: "a tuplet, a space, a grace note and a chord", keysig: "1s", meter: [4, 4], staff: `<layer n="1"><note xml:id="g0" pname="c" oct="5" dur="8" grace="unacc" accid="s"/><note xml:id="a1" pname="d" oct="5" dur="4"/><tuplet xml:id="tp" num="3" numbase="2"><note xml:id="t1" pname="f" oct="4" dur="8" accid="n"/><rest xml:id="t2" dur="8"/><note xml:id="t3" pname="g" oct="4" dur="8" accid="s"/></tuplet><chord xml:id="ch" dur="4"><note xml:id="h1" pname="e" oct="4" accid="f"/><note xml:id="h2" pname="g" oct="4"/></chord><rest xml:id="r4" dur="4"/></layer><layer n="2"><space xml:id="s1" dur="4"/><rest xml:id="q2" dur="4"/><space xml:id="s3" dur="4"/><rest xml:id="q4" dur="4"/></layer>` },
];
const KEYS = Array.from({ length: 25 }, (_, i) => 55 + i); // G3 … G5

describe("every key, on every event", () => {
  for (const m of MEASURES) {
    it(`${m.name}: the saved note sounds the key pressed`, () => {
      const xml = doc(m.keysig, m.meter, m.staff);
      const targets = [...xml.matchAll(/<(note|chord|rest|mRest|space)\b[^>]*\bdur="[^"]*"[^>]*\bxml:id="([^"]+)"|<(note|chord|rest|mRest|space)\b[^>]*\bxml:id="([^"]+)"/g)].map((t) => ({ tag: (t[1] ?? t[3])!, id: (t[2] ?? t[4])! }));
      const wrong: string[] = [];
      const applied = new Map<string, number>();
      for (const target of targets) {
        for (const midi of KEYS) {
          const s = new DocumentSession(xml);
          if (!s.index.byId.has(target.id)) continue; // a chord's own notes are not events
          const note = press(s, target.id, midi);
          if (!note) continue; // refused: nothing was saved
          applied.set(target.tag, (applied.get(target.tag) ?? 0) + 1);
          if (sounds(note) !== midi) wrong.push(`key ${midi} on <${target.tag} ${target.id}> saved ${note["pname"]}${note["oct"]} accid=${note["accid"] ?? "-"} ges=${note["accid.ges"] ?? "-"}`);
        }
      }
      expect(wrong).toEqual([]);
      // the property is about entries that happened: say how many, by what the key landed on
      expect([...applied.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(KEYS.length * 3);
    });
  }

  it("lands on every kind of event somewhere: a note, a chord, a rest, a measure rest, a space — and inside a tuplet", () => {
    const landed = new Set<string>();
    const ids = new Set<string>();
    for (const m of MEASURES) {
      const xml = doc(m.keysig, m.meter, m.staff);
      for (const t of xml.matchAll(/<(note|chord|rest|mRest|space)\b[^>]*\bxml:id="([^"]+)"/g)) {
        const s = new DocumentSession(xml);
        if (s.index.byId.has(t[2]!) && press(s, t[2]!, 64)) {
          landed.add(t[1]!);
          ids.add(t[2]!);
        }
      }
    }
    expect([...landed].sort()).toEqual(["chord", "mRest", "note", "rest", "space"]);
    expect(["t1", "t2", "t3"].filter((id) => !ids.has(id))).toEqual([]); // the tuplet's own events
  });
});

describe("a second key held (a chord)", () => {
  it("the note added sounds its key, whatever stands later in the measure", () => {
    const wrong: string[] = [];
    let added = 0;
    for (const m of MEASURES) {
      const xml = doc(m.keysig, m.meter, m.staff);
      const firstRest = /<(?:rest|mRest)\b[^>]*\bxml:id="([^"]+)"/.exec(xml)?.[1];
      if (!firstRest) continue;
      for (const midi of KEYS) {
        const s = new DocumentSession(xml);
        const first = s.spellMidi(60, firstRest);
        let held: string | null;
        try {
          held = s.enterEvent(firstRest, { kind: "note", pname: first.pname, oct: first.oct, ...(first.accid && { accid: first.accid }), dur: "16" });
        } catch {
          continue;
        }
        if (!held || midi === 60) continue;
        const { pname, oct, accid } = s.spellMidi(midi, held, true);
        let chordId: string | null;
        try {
          chordId = s.addChordNote(held, pname, oct, accid);
        } catch {
          continue;
        }
        // the chord is the held note and the one added: C and C♯ share a letter, so tell them apart by id
        const mine = chordId ? s.chordNotes(chordId).find((n) => n.id !== held) : undefined;
        const note = mine ? saved(s, mine.id) : null;
        if (!note) continue;
        added++;
        if (sounds(note) !== midi) wrong.push(`${m.name}: key ${midi} saved ${note["pname"]}${note["oct"]} accid=${note["accid"] ?? "-"} ges=${note["accid.ges"] ?? "-"}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(added).toBeGreaterThan(KEYS.length * 3);
  });
});
