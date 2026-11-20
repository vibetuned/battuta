/**
 * Property tests (PLANNING.md cross-cutting practices): every command must
 * satisfy apply-then-revert identity. Random command sequences — including
 * interleaved undo/redo — fully unwound must yield a byte-identical document,
 * and a redo must be the edit it was, ids included.
 * Runs against the committed corpus (the Bach chorale, the hand-made context
 * fixture) and a small score written here for what those two lack (chords,
 * a tuplet, rests, marks, an ending, attributes in an unusual order).
 *
 * Phase 12, slice 1: these tests skipped themselves wherever the corpus was
 * missing — CI included; the snapshot was the measures only; the generator
 * stopped one short of the pool; and three kinds threw on every attempt, so
 * being in the pool was not being tested. The last test counts.
 */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEventIndex, serialize, ensureIds, resolveContexts, CommandStack, copyBlock, planPasteReplace,
  TransposeStepCommand, TransposeOctaveCommand, ToggleAccidentalCommand, DeleteToRestsCommand,
  PasteReplaceMeasuresCommand, InsertMeasuresCommand, DeleteMeasuresCommand, DuplicateMeasuresCommand, AddStaffCommand, RemoveStaffCommand, AddVoiceCommand, RemoveVoiceCommand, ToggleRepeatCommand,
  ReplaceEntryCommand, AddChordNoteCommand, ToggleTieCommand, ToggleSlurCommand, ToggleArticCommand, ToggleDynamCommand,
  ChainTieCommand, ChordNoteAccidentalCommand, ToggleFingCommand, CycleHairpinCommand, ToggleMarkCommand, OrnamentCycleCommand, ToggleGraceCommand, TogglePedalCommand, ToggleVoltaCommand, BeatRepeatCommand, MeasureRepeatCycleCommand, TupletCommand, SetHarmCommand, AutoBeamCommand, UnbeamMeasuresCommand, chordNotes, MergeEventsCommand, SplitEventCommand, ChangeContextCommand, planContextChange,
  validateMeasureDurations, frac,
  SetPitchesCommand, collectPitchEvents,
  type Command, type CommandContext, type CoreScore,
} from "../src/index.js";
import { ChangeDurationCommand, ToggleEndRepeatCommand, SetSylCommand, CycleDynamCommand, RemoveControlCommand, CycleStaffGroupCommand, SetTempoCommand, RegenerateIdsCommand } from "../src/index.js";
import { childElements } from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
// The corpus is committed (fixtures/README.md): without it this file fails.
const choraleXml = readFileSync(join(fixtures, "Bach-JS_Ein_feste_Burg.mei"), "utf8");
const syntheticXml = readFileSync(join(fixtures, "synthetic-context-changes.mei"), "utf8");

/** What the two corpus scores lack: a chord, a tuplet, rests, an mRest,
 * marks hung on notes, an ending — and the attributes a toggle removes
 * written FIRST (a revert that re-adds one at the end is then visible). */
const varietyXml = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score xml:id="v-score">
<scoreDef midi.bpm="90" xml:id="v-sd" meter.count="4" meter.unit="4" keysig="1s">
  <staffGrp xml:id="v-sg"><staffDef xml:id="v-sd1" n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef xml:id="v-sd2" n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp>
</scoreDef>
<section xml:id="v-sec">
<measure left="rptstart" n="1" xml:id="v-m1">
  <staff n="1" xml:id="v-m1s1"><layer n="1" xml:id="v-m1l1">
    <chord xml:id="v-c1" dur="4"><note xml:id="v-c1a" pname="c" oct="4"/><note xml:id="v-c1b" pname="e" oct="4"/></chord>
    <note artic="stacc" xml:id="v-n1" pname="g" oct="4" dur="4"/>
    <note xml:id="v-n2" pname="g" oct="4" dur="4"/>
    <rest xml:id="v-r1" dur="4"/>
  </layer></staff>
  <staff n="2" xml:id="v-m1s2"><layer n="1" xml:id="v-m1l2"><mRest xml:id="v-mr1"/></layer></staff>
  <dynam xml:id="v-dy1" staff="1" startid="#v-n1">p</dynam>
  <fermata xml:id="v-fe1" staff="1" startid="#v-n2"/>
</measure>
<measure n="2" xml:id="v-m2">
  <staff n="1" xml:id="v-m2s1"><layer n="1" xml:id="v-m2l1">
    <tuplet xml:id="v-t1" num="3" numbase="2"><note xml:id="v-n3" pname="a" oct="4" dur="8"/><note xml:id="v-n4" pname="b" oct="4" dur="8"/><note xml:id="v-n5" pname="c" oct="5" dur="8"/></tuplet>
    <note xml:id="v-n6" pname="d" oct="5" dur="4"/>
    <note xml:id="v-n7" pname="d" oct="5" dur="2"/>
  </layer></staff>
  <staff n="2" xml:id="v-m2s2"><layer n="1" xml:id="v-m2l2"><note xml:id="v-n8" pname="c" oct="3" dur="2"/><note xml:id="v-n9" pname="c" oct="3" dur="2"/></layer></staff>
  <slur xml:id="v-sl1" staff="1" startid="#v-n6" endid="#v-n7"/>
  <fing xml:id="v-fg1" staff="1" startid="#v-n6" place="above">2</fing>
</measure>
<ending n="1" xml:id="v-e1">
<measure right="rptend" n="3" xml:id="v-m3">
  <staff n="1" xml:id="v-m3s1"><layer n="1" xml:id="v-m3l1">
    <beam xml:id="v-b1"><note xml:id="v-n10" pname="e" oct="5" dur="8"/><note xml:id="v-n11" pname="d" oct="5" dur="8"/><note xml:id="v-n12" pname="c" oct="5" dur="8"/><note xml:id="v-n13" pname="b" oct="4" dur="8"/></beam>
    <note xml:id="v-n14" pname="a" oct="4" dur="2"/>
  </layer></staff>
  <staff n="2" xml:id="v-m3s2"><layer n="1" xml:id="v-m3l2"><note xml:id="v-n15" pname="f" oct="3" dur="2"/><note xml:id="v-n16" pname="g" oct="3" dur="2"/></layer></staff>
</measure>
</ending>
<measure n="4" xml:id="v-m4">
  <staff n="1" xml:id="v-m4s1"><layer n="1" xml:id="v-m4l1">
    <note xml:id="v-n17" pname="g" oct="4" dur="4"><verse n="1" xml:id="v-v1"><syl xml:id="v-sy1">la</syl></verse></note>
    <note xml:id="v-n18" pname="g" oct="4" dur="4"/><rest xml:id="v-r2" dur="4"/><rest xml:id="v-r3" dur="4"/>
  </layer></staff>
  <staff n="2" xml:id="v-m4s2"><layer n="1" xml:id="v-m4l2"><note xml:id="v-n19" pname="c" oct="3" dur="1"/></layer></staff>
</measure>
</section></score></mdiv></body></music></mei>`;

const DOCS = [
  { name: "chorale", xml: choraleXml },
  { name: "context fixture", xml: syntheticXml },
  { name: "variety", xml: varietyXml },
] as const;

/** A document as the editor holds it: every element identified at load. The
 * snapshot is the WHOLE score — the definitions, the flow, the endings —
 * not the measures alone (a revert that left a scoreDef changed passed). */
function fresh(xml: string): { score: CoreScore; snapshot: () => string } {
  const { score } = scoreFrom(xml);
  ensureIds(score.scoreEl);
  return { score, snapshot: () => serialize(score.scoreEl) };
}
const freshChorale = () => fresh(choraleXml);
/** What the editor's session does after every execute, undo and redo:
 * anything in a measure still without an id gets one. */
const settle = (score: CoreScore): void => {
  for (const m of score.measures) ensureIds(m);
};
const ctxOf = (score: CoreScore): CommandContext => ({ score, index: buildEventIndex(score) });

/** Where two serializations part, as a window a person can read — null when
 * they are the same. (expect().toBe on two whole scores prints both.) */
function firstDifference(actual: string, expected: string): string | null {
  if (actual === expected) return null;
  let i = 0;
  while (i < actual.length && i < expected.length && actual[i] === expected[i]) i++;
  const from = Math.max(0, i - 70);
  return `at ${i}: expected …${expected.slice(from, i + 90)}… got …${actual.slice(from, i + 90)}…`;
}
const expectSame = (actual: string, expected: string, what: string): void => {
  const diff = firstDifference(actual, expected);
  if (diff) throw new Error(`${what} — ${diff}`);
};

/** Descriptor -> concrete command against the CURRENT document state. */
interface CmdDescriptor {
  kind: number;
  targetSeeds: number[];
  param: number;
}

function makeCommand(ctx: CommandContext, d: CmdDescriptor): Command | null {
  const candidates = [...ctx.index.byId.values()].filter((r) => r.tag === "note" || r.tag === "chord").map((r) => r.id);
  if (candidates.length === 0) return null;
  const ids = [...new Set(d.targetSeeds.map((s) => candidates[s % candidates.length]!))];
  const nMeasures = ctx.score.measures.length;
  const m = d.param % nMeasures;
  const PNAMES = ["c", "d", "e", "f", "g", "a", "b"] as const;
  // The generator draws 0 … KINDS-1 and every number is a case: a kind with
  // no case throws below (this was `% 12` for a while and cases 12+ were
  // dead; then `% 35` over a generator that stopped at 33).
  switch (d.kind) {
    case 0: return new TransposeStepCommand(ids, (d.param % 5) - 2 || 1);
    case 1: return new TransposeOctaveCommand(ids, d.param % 2 === 0 ? 1 : -1);
    case 2: return new ToggleAccidentalCommand(ids, (["s", "f", "n"] as const)[d.param % 3]!);
    case 3: return new DeleteToRestsCommand(ids);
    case 4: return new InsertMeasuresCommand(m, (d.param % 2) + 1);
    case 5: return nMeasures > 2 ? new DeleteMeasuresCommand(Math.min(m, nMeasures - 2), 1) : null;
    case 6: {
      // Copy a random block, paste it at a random valid target (replace).
      const contexts = resolveContexts(ctx.score);
      const seedA = d.targetSeeds[0] ?? 0;
      const from = seedA % nMeasures;
      const count = Math.min((d.param % 2) + 1, nMeasures - from);
      const frag = copyBlock(ctx.score, contexts, { measureFrom: from, measureTo: from + count - 1, staffFrom: 1, staffTo: 1 });
      if (!frag) return null;
      const at = (d.targetSeeds[1] ?? 0) % Math.max(1, nMeasures - frag.measureCount + 1);
      const staffN = ((d.targetSeeds[2] ?? 0) % 2) + 1;
      const plan = planPasteReplace(ctx.score, contexts, frag, at, staffN);
      return plan.ok ? new PasteReplaceMeasuresCommand(frag, at, staffN) : null;
    }
    case 7: return new DuplicateMeasuresCommand(m, 1);
    case 8: {
      const allEvents = [...ctx.index.byId.values()].map((r) => r.id);
      const target = allEvents[(d.targetSeeds[0] ?? 0) % allEvents.length]!;
      const kind = d.param % 3 === 0 ? "rest" as const : "note" as const;
      return new ReplaceEntryCommand(target, { kind, pname: PNAMES[d.param % 7]!, oct: 3 + (d.param % 3), dur: ["1", "2", "4", "8", "16"][d.param % 5]!, ...(d.param % 4 === 0 ? { dots: 1 } : {}) }, frac(4, 4));
    }
    case 9: return new AddChordNoteCommand(ids[0]!, PNAMES[d.param % 7]!, 3 + (d.param % 3));
    case 10: return new ToggleTieCommand(ids[0]!);
    case 11: return new ToggleArticCommand(ids, ["stacc", "acc", "ten"][d.param % 3]!);
    case 12: return new ToggleDynamCommand(ids[0]!, ["p", "f", "mf"][d.param % 3]!);
    case 13: {
      const allEvents = [...ctx.index.byId.values()].map((r) => r.id);
      return new MergeEventsCommand(allEvents[(d.targetSeeds[0] ?? 0) % allEvents.length]!);
    }
    case 14: {
      const spec = d.param % 3 === 0
        ? { keysig: ["0", "2s", "3f", "5s"][d.param % 4]! }
        : d.param % 3 === 1
          ? { clef: { shape: ["G", "F", "C"][d.param % 3]!, line: [2, 4, 3][d.param % 3]! }, staffN: (d.param % 2) + 1 }
          : { meter: { count: String((d.param % 6) + 2), unit: ["4", "8"][d.param % 2]! } };
      // Now and then, past the plan: a key with a clef on a staff that is
      // not there — the command throws, and must have written nothing.
      if (d.param % 11 === 0) return new ChangeContextCommand(m, { keysig: "3f", clef: { shape: "F", line: 4 }, staffN: 9 });
      const contexts = resolveContexts(ctx.score);
      const plan = planContextChange(ctx.score, contexts, m, spec);
      return plan.ok ? new ChangeContextCommand(m, spec) : null;
    }
    case 15: {
      const other = candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!;
      return new ToggleSlurCommand(ids[0]!, other); // invalid pairs throw -> no-op
    }
    case 16: {
      // A run of consecutive events from a random start (mostly refused —
      // pitch/kind rules — which is exactly what the no-op fuzz wants).
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      const at = (d.targetSeeds[0] ?? 0) % all.length;
      return new ChainTieCommand(all.slice(at, at + 2 + (d.param % 3)));
    }
    case 17: {
      const chords = [...ctx.index.byId.values()].filter((r) => r.tag === "chord").map((r) => r.id);
      if (chords.length === 0) return null;
      const chordId = chords[(d.targetSeeds[0] ?? 0) % chords.length]!;
      const notes = chordNotes(ctx.score, ctx.index, chordId);
      if (notes.length === 0) return null;
      const note = notes[(d.targetSeeds[1] ?? 0) % notes.length]!;
      return new ChordNoteAccidentalCommand(chordId, note.id, (["s", "f", "n"] as const)[d.param % 3]!);
    }
    case 18:
      // add/remove staff; removing staff 1 or the last staff throws -> no-op
      return d.param % 2 === 0 ? new AddStaffCommand() : new RemoveStaffCommand((d.param % 4) + 1);
    case 19: return new ToggleFingCommand(ids[0]!, String((d.param % 5) + 1), d.param % 2 === 0);
    case 20: return d.param % 3 === 0 ? new UnbeamMeasuresCommand([m]) : new AutoBeamCommand([m, (m + 1) % nMeasures]);
    case 21: {
      const other = candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!;
      return new CycleHairpinCommand(ids[0]!, other); // invalid pairs throw -> no-op
    }
    case 22: return new ToggleRepeatCommand(m, Math.min(m + (d.param % 3), nMeasures - 1));
    case 24: return new ToggleMarkCommand(ids[0]!, d.param % 2 === 0 ? "fermata" : "coda");
    case 25: return new OrnamentCycleCommand(ids[0]!);
    case 26: {
      const other = candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!;
      return new ToggleGraceCommand(ids[0]!, other); // non-adjacent pairs throw -> no-op
    }
    case 27: {
      const other = candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!;
      return new TogglePedalCommand(ids[0]!, other);
    }
    case 28: return new ToggleVoltaCommand(m, Math.min(m + (d.param % 2), nMeasures - 1), (d.param % 3) + 1);
    case 29: {
      const allEvents = [...ctx.index.byId.values()].map((r) => r.id);
      return new BeatRepeatCommand(allEvents[(d.targetSeeds[0] ?? 0) % allEvents.length]!, frac(1, 4), "4", frac(4, 4));
    }
    case 30: return new MeasureRepeatCycleCommand(m, (d.param % 2) + 1, 1);
    case 32: {
      const texts = ["Cmaj7", "G/B", "V65", "vii°7/vi", ""];
      return new SetHarmCommand(ids[0]!, texts[d.param % texts.length]!, d.param % 2 === 0 ? "chord" : "rna");
    }
    case 33: {
      // Pitch content written onto a random measure-range: a diatonic
      // shift, built from the document it is about to write to, so the
      // arity matches by construction. (The reflection FORMS left core
      // with their plugin in slice 2 — this case exercises the command,
      // not a feature's theory.)
      const to = Math.min(m + (d.param % 2), nMeasures - 1);
      const seqs = collectPitchEvents(ctx.score, ctx.index, m, to, 1, 9);
      const PNAMES = ["c", "d", "e", "f", "g", "a", "b"];
      const step = (d.param % 5) - 2;
      const targets = seqs.flatMap((seq) =>
        seq.map((ev) => ({
          eventId: ev.eventId,
          pitches: ev.pitches.map((p) => {
            const diatonic = p.oct * 7 + PNAMES.indexOf(p.pname) + step;
            return { ...p, pname: PNAMES[((diatonic % 7) + 7) % 7]!, oct: Math.floor(diatonic / 7) };
          }),
        })),
      );
      if (targets.length === 0) return new TransposeOctaveCommand(ids, 1); // nothing pitched: any command keeps the pool moving
      return new SetPitchesCommand(targets, "shift");
    }
    case 31: {
      // a consecutive run of 3 events (wrap) or whatever sits at the seed
      // (unwrap when inside a tuplet); invalid runs throw -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      const at = (d.targetSeeds[0] ?? 0) % all.length;
      return new TupletCommand(all.slice(at, at + 3));
    }
    case 23:
      // add/remove voice from a random measure; invalid removals throw -> no-op
      return d.param % 2 === 0 ? new AddVoiceCommand((d.param % 2) + 1, m) : new RemoveVoiceCommand((d.param % 2) + 1, (d.param % 3) + 1, m);
    case 34: {
      const allEvents = [...ctx.index.byId.values()].map((r) => r.id);
      return new SplitEventCommand(allEvents[(d.targetSeeds[0] ?? 0) % allEvents.length]!);
    }
    case 35: {
      const allEvents = [...ctx.index.byId.values()].map((r) => r.id);
      return new ChangeDurationCommand(allEvents[(d.targetSeeds[0] ?? 0) % allEvents.length]!, ["1", "2", "4", "8", "16"][d.param % 5]!, d.param % 4 === 0 ? 1 : 0, frac(4, 4));
    }
    case 36: return new ToggleEndRepeatCommand(m);
    case 37: {
      const texts = ["la", "", "glo", "ri", "a"];
      return new SetSylCommand(ids[0]!, { text: texts[d.param % texts.length]!, ...(d.param % 3 === 0 ? { wordpos: "i", con: "d" } : {}) });
    }
    case 38: return d.param % 2 === 0 ? new CycleDynamCommand(ids[0]!) : new CycleDynamCommand(ids[0]!, ["sf", "sfz", "rinf", "rfz"]);
    case 39: {
      // A mark hung on a note (whatever kind sits in the measures), by id.
      const marks = ctx.score.measures.flatMap((ms) => childElements(ms).filter((c) => c.attrs["startid"] && c.attrs["xml:id"]).map((c) => c.attrs["xml:id"]!));
      if (marks.length === 0) return null;
      return new RemoveControlCommand(marks[(d.targetSeeds[0] ?? 0) % marks.length]!);
    }
    case 40: return new CycleStaffGroupCommand(1, 2);
    case 41: return new SetTempoCommand(d.param % 3 === 0 ? null : 60 + (d.param % 120));
    case 42: return new RegenerateIdsCommand();
    default:
      throw new Error(`kind ${d.kind} has no case: KINDS and the switch disagree`);
  }
}

/** One more than the last case above. */
const KINDS = 43;
/** The first command class a kind builds, for a failure a person can read. */
const KIND_NAMES = ["TransposeStep", "TransposeOctave", "ToggleAccidental", "DeleteToRests", "InsertMeasures", "DeleteMeasures", "PasteReplaceMeasures", "DuplicateMeasures", "ReplaceEntry", "AddChordNote", "ToggleTie", "ToggleArtic", "ToggleDynam", "MergeEvents", "ChangeContext", "ToggleSlur", "ChainTie", "ChordNoteAccidental", "AddStaff/RemoveStaff", "ToggleFing", "AutoBeam/Unbeam", "CycleHairpin", "ToggleRepeat", "AddVoice/RemoveVoice", "ToggleMark", "OrnamentCycle", "ToggleGrace", "TogglePedal", "ToggleVolta", "BeatRepeat", "MeasureRepeatCycle", "Tuplet", "SetHarm", "SetPitches", "SplitEvent", "ChangeDuration", "ToggleEndRepeat", "SetSyl", "CycleDynam", "RemoveControl", "CycleStaffGroup", "SetTempo", "RegenerateIds"];

const cmdArb = fc.record({
  kind: fc.integer({ min: 0, max: KINDS - 1 }),
  targetSeeds: fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
  param: fc.nat(),
});

/** Runs per property. CI takes the default; a longer hunt is
 * `BATTUTA_PROPERTY_RUNS=5000 npx vitest run --root packages/core test/property.test.ts`. */
const RUNS = Number(process.env["BATTUTA_PROPERTY_RUNS"] ?? 100);

/** A document of the three, by name (the counterexample then prints a word, not a score). */
const docArb = fc.integer({ min: 0, max: DOCS.length - 1 }).map((i) => DOCS[i]!.name);
const xmlOf = (name: string): string => DOCS.find((d) => d.name === name)!.xml;

describe("command properties (fast-check)", () => {
  it("random command sequences fully unwound restore the document byte-identically", () => {
    fc.assert(
      fc.property(docArb, fc.array(cmdArb, { minLength: 1, maxLength: 12 }), (doc, descriptors) => {
        const { score, snapshot } = fresh(xmlOf(doc));
        const original = snapshot();
        const stack = new CommandStack();
        for (const d of descriptors) {
          const ctx = ctxOf(score);
          const cmd = makeCommand(ctx, d);
          try {
            if (cmd) stack.execute(ctx, cmd);
          } catch { /* refused entries (boundaries, pitch rules) are no-ops */ }
          settle(score);
        }
        while (stack.canUndo) stack.undo(ctxOf(score));
        expectSame(snapshot(), original, "unwound");
      }),
      { numRuns: RUNS },
    );
  });

  it("every command sequence preserves the duration invariant on every measure", () => {
    fc.assert(
      fc.property(fc.array(cmdArb, { minLength: 1, maxLength: 10 }), (descriptors) => {
        const { score } = freshChorale();
        const stack = new CommandStack();
        for (const d of descriptors) {
          const ctx = ctxOf(score);
          const cmd = makeCommand(ctx, d);
          try {
            if (cmd) stack.execute(ctx, cmd);
          } catch { /* refused entries are no-ops */ }
          const contexts = resolveContexts(score);
          score.measures.forEach((m, i) => {
            for (const [staffN, staffCtx] of contexts[i]!) {
              const problems = validateMeasureDurations(m, staffCtx.meter, staffN);
              expect(problems).toHaveLength(0);
            }
          });
        }
      }),
      { numRuns: Math.ceil(RUNS * 0.4) },
    );
  });

  it("interleaved execute/undo/redo sequences unwind to the original document", () => {
    const opArb = fc.oneof(
      fc.record({ op: fc.constant("execute" as const), cmd: cmdArb }),
      fc.record({ op: fc.constant("undo" as const) }),
      fc.record({ op: fc.constant("redo" as const) }),
    );
    fc.assert(
      fc.property(docArb, fc.array(opArb, { minLength: 2, maxLength: 20 }), (doc, ops) => {
        const { score, snapshot } = fresh(xmlOf(doc));
        const original = snapshot();
        const stack = new CommandStack();
        for (const op of ops) {
          const ctx = ctxOf(score);
          if (op.op === "execute") {
            const cmd = makeCommand(ctx, op.cmd);
            try {
              if (cmd) stack.execute(ctx, cmd);
            } catch { /* refused entries are no-ops */ }
          } else if (op.op === "undo") stack.undo(ctx);
          else stack.redo(ctx);
          settle(score);
        }
        while (stack.canUndo) stack.undo(ctxOf(score));
        expectSame(snapshot(), original, "unwound");
      }),
      { numRuns: RUNS },
    );
  });

  it("redo is the edit it was: undone one by one and redone one by one, every state comes back, ids included", () => {
    fc.assert(
      fc.property(docArb, fc.array(cmdArb, { minLength: 1, maxLength: 8 }), (doc, descriptors) => {
        const { score, snapshot } = fresh(xmlOf(doc));
        const states = [snapshot()]; // states[i] = the document after i commands
        const stack = new CommandStack();
        for (const d of descriptors) {
          const ctx = ctxOf(score);
          const cmd = makeCommand(ctx, d);
          try {
            if (!cmd) continue;
            stack.execute(ctx, cmd);
          } catch {
            continue; // refused: not on the stack
          }
          settle(score);
          states.push(snapshot());
        }
        for (let i = states.length - 2; i >= 0; i--) {
          stack.undo(ctxOf(score));
          settle(score);
          expectSame(snapshot(), states[i]!, `undo to state ${i}`);
        }
        for (let i = 1; i < states.length; i++) {
          stack.redo(ctxOf(score));
          settle(score);
          expectSame(snapshot(), states[i]!, `redo to state ${i}`);
        }
      }),
      { numRuns: RUNS },
    );
  });

  // Deterministic, and the one that counts: a kind in the pool that never
  // applies is not tested by anything above. For each kind and in EACH
  // document, look for a descriptor that changes it; that edit must revert
  // to the byte and redo to the byte, and a refusal must leave nothing
  // behind. A kind must apply in one document at least. Every kind and
  // document is tried, so one run names all that fail.
  it("every command kind applies somewhere — and there reverts and redoes to the byte", () => {
    let seed = 20261120;
    const rnd = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff);
    const never: string[] = [];
    const problems: string[] = [];
    for (let kind = 0; kind < KINDS; kind++) {
      let applied = false;
      for (const doc of DOCS) {
        let done = false; // applied and checked, or failed: this document is settled
        const { score, snapshot } = fresh(doc.xml);
        const original = snapshot();
        const stack = new CommandStack();
        const check = (what: string, expected: string): boolean => {
          const diff = firstDifference(snapshot(), expected);
          if (diff) problems.push(`${KIND_NAMES[kind]} on the ${doc.name}: ${what} — ${diff}`);
          return diff === null;
        };
        for (let attempt = 0; attempt < 80 && !done; attempt++) {
          const d: CmdDescriptor = { kind, targetSeeds: [rnd(), rnd(), rnd(), rnd()], param: rnd() };
          const ctx = ctxOf(score);
          const cmd = makeCommand(ctx, d);
          if (!cmd) continue;
          try {
            stack.execute(ctx, cmd);
          } catch {
            if (!check("refused, and left a change behind", original)) done = true;
            continue;
          }
          settle(score);
          const after = snapshot();
          stack.undo(ctxOf(score));
          settle(score);
          if (!check("revert", original)) { done = true; break; }
          if (after === original) continue; // applied, and changed nothing: keep looking
          done = true;
          applied = true;
          stack.redo(ctxOf(score));
          settle(score);
          if (!check("redo", after)) break;
          stack.undo(ctxOf(score));
          settle(score);
          check("revert after redo", original);
        }
      }
      if (!applied) never.push(KIND_NAMES[kind]!);
    }
    // One assertion, so a run shows both lists.
    expect({ "did not revert or redo to the byte": problems, "changed no document in any attempt": never }).toEqual({ "did not revert or redo to the byte": [], "changed no document in any attempt": [] });
  });
});
