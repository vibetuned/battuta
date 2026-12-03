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
import { childElements, findAll, WithGesturalAccidentals, WithNothingStranded, RemoveStrandedMarksCommand, SetDynamCommand, SetWordsCommand, CrossStaffCommand, ChordNoteStaffCommand, JoinBeamCommand, BreakBeamCommand, HairpinMidCommand, CycleLineCommand, ToggleEncloseCommand, EditorialHairpinCommand, PedalSignCommand, OpenArcCommand, HairpinAloneCommand, FingerRowCommand, AfterGraceCommand, ChordNoteOctaveCommand, DirExtenderCommand, SetTempoAtCommand, TupletNumberCommand, SetScoreTextCommand, parseTempoMark, ToggleVoiceTieCommand, ToggleArpegAcrossCommand, OrnamentAccidCycleCommand, BarlineFermataCommand, BracketCycleCommand, InlineBarlineCommand, CycleBarlinesCommand, MakeOssiaCommand, SwapOssiaCommand, RemoveOssiaCommand, ossiaAt, withOssias, syncGesturalAccidentals, writtenAccid, gesturalAccid, ShortMeasureCommand, meterCapacity, RespellCommand, CycleBarlineCommand, ChangeFingCommand, ToggleSpaceCommand, FlipPlaceCommand, BreathCycleCommand } from "../src/index.js";
import { hairpinAloneOf, hairpinInsideAt, InlineClefCommand, type CoreElement } from "../src/index.js";
import { scoreFrom } from "./helpers.js";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
// The corpus is committed (fixtures/README.md): without it this file fails.
const choraleXml = readFileSync(join(fixtures, "Bach-JS_Ein_feste_Burg.mei"), "utf8");
const syntheticXml = readFileSync(join(fixtures, "synthetic-context-changes.mei"), "utf8");

/** What the two corpus scores lack: a chord, a tuplet, rests, an mRest,
 * marks hung on notes, one that names no note, a tie, an ending, a braced pair of staves (a chord note
 * goes to the brace's other staff) — and the attributes a toggle removes
 * written FIRST (a revert that re-adds one at the end is then visible). */
const varietyXml = `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score xml:id="v-score">
<scoreDef midi.bpm="90" xml:id="v-sd" meter.count="4" meter.unit="4" keysig="1s">
  <staffGrp symbol="brace" xml:id="v-sg"><staffDef xml:id="v-sd1" n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef xml:id="v-sd2" n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp>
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
  <staff n="2" xml:id="v-m2s2"><layer n="1" xml:id="v-m2l2"><note tie="i" xml:id="v-n8" pname="c" oct="3" dur="2"/><note tie="t" xml:id="v-n9" pname="c" oct="3" dur="2"/></layer></staff>
  <slur xml:id="v-sl1" staff="1" startid="#v-n6" endid="#v-n7"/>
  <fing xml:id="v-fg1" staff="1" startid="#v-n6" place="above">2</fing>
  <hairpin xml:id="v-hp1" staff="1" form="cres" startid="#v-n6" endid="#v-n7" place="below"/>
  <fing xml:id="v-fg2" staff="1" startid="#v-n6" place="above">3</fing>
  <dir xml:id="v-dr1" staff="1" startid="#v-n3" place="below">dolce</dir>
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
  <fing xml:id="v-fg0" staff="1" startid="#v-gone" place="above">4</fing>
  <trill xml:id="v-tr1" staff="1" startid="#v-n18"/>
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
  // as the document is SAVED: an ossia is held beside the tree (ossia.ts), and a command that makes, swaps or
  // drops one has to be undone to the byte there too
  return { score, snapshot: () => withOssias(score, () => serialize(score.scoreEl)) };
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
    case 43: {
      // the tuplet key on ONE event: a triplet filling its time (a plain note, chord or rest), or —
      // inside a tuplet — the unwrap or the fold; a dotted value, a measure rest, a grace throw -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new TupletCommand([all[(d.targetSeeds[0] ?? 0) % all.length]!]);
    }
    case 44: {
      // the short-measure toggle on any measure: a pickup or a short close where the voices share
      // rests at an edge, filled out again where it is short; a full or an empty measure throws -> no-op
      const at = (d.targetSeeds[0] ?? 0) % ctx.score.measures.length;
      const contexts = resolveContexts(ctx.score);
      return new ShortMeasureCommand(at, (staffN) => meterCapacity(contexts[at]?.get(staffN)?.meter ?? {}) ?? frac(4, 4));
    }
    case 45: {
      // respell one note — a single note, or one note of a chord; D, G and A, a tied note and a rest throw -> no-op
      const refs = [...ctx.index.byId.values()].filter((r) => r.tag === "note" || r.tag === "chord");
      const ref = refs[(d.targetSeeds[0] ?? 0) % refs.length];
      if (!ref) return null;
      if (ref.tag === "note") return new RespellCommand(ref.id);
      const chord = findAll(ctx.score.measures[ref.measureIndex]!, "chord").find((c) => c.attrs["xml:id"] === ref.id);
      const notes = chord ? childElements(chord).filter((n) => n.tag === "note") : [];
      const pick = notes[d.param % Math.max(1, notes.length)]?.attrs["xml:id"];
      return pick ? new RespellCommand(ref.id, pick) : null;
    }
    case 46: return new CycleBarlineCommand((d.targetSeeds[0] ?? 0) % ctx.score.measures.length); // a repeat sign there throws -> no-op
    case 47: {
      // one fingering of a note rewritten in place: a plain finger takes a change, a change loses it; no fingering in the score -> no-op
      const fings = ctx.score.measures.flatMap((m) => childElements(m).filter((c) => c.tag === "fing"));
      const fing = fings[(d.targetSeeds[0] ?? 0) % Math.max(1, fings.length)];
      const text = fing?.children.filter((c): c is string => typeof c === "string").join("") ?? "";
      const target = (fing?.attrs["startid"] ?? "").replace(/^#/, "");
      if (!fing || !/^[1-5](-[1-5])?$/.test(text) || !ctx.index.byId.has(target)) return null;
      return new ChangeFingCommand(target, text, text.includes("-") ? text[0]! : `${text}-${(d.param % 5) + 1}`);
    }
    case 48: {
      // hide or show rests: one event, or a run of three as one; a note alone or a whole-measure rest throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      const at = (d.targetSeeds[0] ?? 0) % all.length;
      return new ToggleSpaceCommand(d.param % 2 ? all.slice(at, at + 3) : [all[at]!]);
    }
    case 49: {
      // flip the marks of a note to the other side of the staff; a note with none throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      // …and now and then ONE finger of a stack by itself (2026-12-02); a note with no such finger throws -> no-op
      if (d.param % 4 === 3) return new FlipPlaceCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, "fingering", [], (d.targetSeeds[1] ?? 0) % 3);
      return new FlipPlaceCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 50: {
      // breath mark -> caesura -> none after a note; a rest throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new BreathCycleCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 51:
      // the repair: marks that name no note; a sound document throws -> no-op
      return new RemoveStrandedMarksCommand();
    case 64: {
      // the ossia of one staff of one measure: made where there is none; else swapped with the main text, or dropped
      const m = (d.targetSeeds[0] ?? 0) % ctx.score.measures.length;
      const staves = ctx.index.stavesPerMeasure.get(m) ?? [1];
      const n = staves[(d.targetSeeds[1] ?? 0) % staves.length] ?? 1;
      if (!ossiaAt(ctx.score, m, n)) return new MakeOssiaCommand(m, n);
      return d.param % 3 ? new SwapOssiaCommand(m, n) : new RemoveOssiaCommand(m, n);
    }
    case 63: {
      // the barline key's one cycle: the measure's own, then inside the measure before an event
      const all = [...ctx.index.byId.values()];
      const pick = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      return new CycleBarlinesCommand(pick.measureIndex, d.param % 4 ? pick.id : null);
    }
    case 62: {
      // a barline inside a measure, before an event, on every staff: double, final, none; a measure's first event, or a staff in mid-note there, throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new InlineBarlineCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 61: {
      // the bracket beside a chord: whole, each pair of neighbours, none; anything but a chord throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new BracketCycleCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 60: {
      // a fermata over the barline, asked for on a voice's last event; any other event throws -> no-op
      const all = [...ctx.index.byId.values()];
      const pick = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      const events = ctx.index.eventsAt(pick.measureIndex, pick.staffN, pick.layerN);
      return new BarlineFermataCommand(d.param % 3 ? events[events.length - 1]! : pick.id);
    }
    case 59: {
      // the accidental of an event's ornament — on a tremolo, its slashes (2026-12-02; two picks in three are a
      // tremolo's note, where there is one); with no trill, mordent, turn or tremolo it throws -> no-op
      const trems = findAll(ctx.score.scoreEl, "bTrem").flatMap((t) => childElements(t)).map((n) => n.attrs["xml:id"]).filter((id): id is string => id !== undefined && ctx.index.byId.has(id));
      const all = trems.length && d.param % 3 !== 0 ? trems : [...ctx.index.byId.values()].map((r) => r.id);
      return new OrnamentAccidCycleCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 58: {
      // one arpeggio through two or three events of a measure; unless they are notes that start together it throws -> no-op
      const all = [...ctx.index.byId.values()];
      const first = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      const same = all.filter((r) => r.measureIndex === first.measureIndex && r.id !== first.id);
      const picks = [first.id, ...[d.targetSeeds[1] ?? 0, d.targetSeeds[2] ?? 0].slice(0, 1 + (d.param % 2)).map((seed) => same[seed % Math.max(1, same.length)]?.id).filter((id): id is string => id !== undefined)];
      return new ToggleArpegAcrossCommand(picks);
    }
    case 57: {
      // a tie between two voices; anything but two notes of one pitch, one after the other, in different voices throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new ToggleVoiceTieCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, all[(d.targetSeeds[1] ?? 0) % all.length]!);
    }
    case 56: {
      // editorial parentheses on an event's accidentals, else its dynamic; with neither it throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new ToggleEncloseCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 55: {
      // a line from note to note (a <gliss>), cycling its form; anything but two notes one after the other throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new CycleLineCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, all[(d.targetSeeds[1] ?? 0) % all.length]!);
    }
    case 54: {
      // cross-staff: one to three events of a voice drawn on another staff of their measure — or home again;
      // rests are passed over, the notes' own staff and a measure without the other throw -> no-op
      const all = [...ctx.index.byId.values()];
      const first = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      const run = ctx.index.eventsAt(first.measureIndex, first.staffN, first.layerN).slice(first.eventIndex, first.eventIndex + 1 + (d.param % 3));
      const staves = ctx.index.stavesPerMeasure.get(first.measureIndex) ?? [];
      // the rests among them go along (2026-12-02), as the gesture's run names them
      return new CrossStaffCommand(run, staves[(d.targetSeeds[1] ?? 0) % Math.max(1, staves.length)] ?? 1, run.filter((id) => ctx.index.byId.get(id)?.tag === "rest"));
    }
    case 53: {
      // words on an event: a direction or a tempo word written, changed, or (empty) cleared
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new SetWordsCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, ["dolce", "Lento", "", "cresc."][d.param % 4]!, d.param % 8 < 4 ? "direction" : "tempo");
    }
    case 52: {
      // the dynamics grid's write: one dynamic on an event, by name
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new SetDynamCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, ["pp", "p", "ff", "fp", "sfp", "fz"][d.param % 6]!);
    }
    case 65: {
      // an editorial hairpin: the hairpin on two events dashed, or solid again — one that stands in the document
      // (the variety has one; kind 21 makes more), else any two events, where it throws -> no-op
      const standing = ctx.score.measures.flatMap((measure) => childElements(measure)).filter((c) => c.tag === "hairpin" && c.attrs["startid"] && c.attrs["endid"]);
      const one = standing.length && d.param % 4 !== 0 ? standing[(d.targetSeeds[0] ?? 0) % standing.length]! : null;
      if (one) return new EditorialHairpinCommand(one.attrs["startid"]!.slice(1), one.attrs["endid"]!.slice(1));
      return new EditorialHairpinCommand(ids[0]!, candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!);
    }
    case 66: {
      // the pedal key on one event: Ped. → ✱Ped. → ✱ → none, whatever it carries
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new PedalSignCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 67: {
      // an open slur or tie on one event: out → in → none; on a rest it throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new OpenArcCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, d.param % 2 === 0 ? "slur" : "tie");
    }
    case 68: {
      // a hairpin under one event — a crescendo, a decrescendo, a swell: set, changed or taken off; a whole-measure rest throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new HairpinAloneCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, (["cres", "dim", "swell"] as const)[d.param % 3]!);
    }
    case 69: {
      // fingers in a row ↔ stacked; a note with no fingering, one finger or a change of finger throws -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      return new FingerRowCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!);
    }
    case 70: {
      // a small note after a note: an event and the one after it in its voice; rests, the last event and
      // a sum that is not one written value throw -> no-op
      const all = [...ctx.index.byId.values()];
      const first = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      const row = ctx.index.eventsAt(first.measureIndex, first.staffN, first.layerN);
      return new AfterGraceCommand(first.id, row[first.eventIndex + 1] ?? first.id);
    }
    case 71: {
      // one note of a chord by an octave; anything but a chord, and an octave the chord already has, throw -> no-op
      const chords = [...ctx.index.byId.values()].filter((r) => r.tag === "chord");
      const chord = chords[(d.targetSeeds[0] ?? 0) % Math.max(1, chords.length)];
      if (!chord) return new ChordNoteOctaveCommand(ids[0]!, ids[0]!, 1);
      const notes = findAll(ctx.score.measures[chord.measureIndex]!, "chord").find((c) => c.attrs["xml:id"] === chord.id)?.children.filter((c): c is import("../src/index.js").CoreElement => typeof c !== "string" && c.tag === "note") ?? [];
      return new ChordNoteOctaveCommand(chord.id, notes[(d.targetSeeds[1] ?? 0) % Math.max(1, notes.length)]?.attrs["xml:id"] ?? chord.id, d.param % 2 === 0 ? 1 : -1);
    }
    case 72: {
      // a direction's dashed line to a later event; with no direction on the first it throws -> no-op
      // (kind 53 writes directions)
      const withWords = ctx.score.measures.flatMap((measure) => childElements(measure)).filter((c) => c.tag === "dir" && c.attrs["startid"]);
      const from = withWords.length && d.param % 4 !== 0 ? withWords[(d.targetSeeds[0] ?? 0) % withWords.length]!.attrs["startid"]!.slice(1) : ids[0]!;
      return new DirExtenderCommand(from, candidates[(d.targetSeeds[1] ?? 1) % candidates.length]!);
    }
    case 73: {
      // a tempo change at an event: set, changed, or taken away; the score's first event and "none to take away" throw -> no-op
      const all = [...ctx.index.byId.values()].map((r) => r.id);
      const text = ["60", "2=40", "4.=80", "8=96", "(72)", "(2=40)"][d.param % 6]!; // in parentheses: played, not printed
      return new SetTempoAtCommand(all[(d.targetSeeds[0] ?? 0) % all.length]!, d.param % 5 === 0 ? null : parseTempoMark(text));
    }
    case 74: {
      // a tuplet's number hidden or shown, from notes of it; no note of a tuplet among them throws -> no-op
      // (kinds 31 and 43 make tuplets)
      const inTuplets = ctx.score.measures.flatMap((measure) => findAll(measure, "tuplet")).flatMap((t) => [...findAll(t, "note"), ...findAll(t, "chord")]).map((n) => n.attrs["xml:id"]).filter((id): id is string => id !== undefined && ctx.index.byId.has(id));
      return new TupletNumberCommand(inTuplets.length && d.param % 4 !== 0 ? d.targetSeeds.map((seed) => inTuplets[seed % inTuplets.length]!) : ids);
    }
    case 75: return new ToggleAccidentalCommand(ids, (["x", "ff"] as const)[d.param % 2]!); // the double ones, which the pass over the accidentals has to carry too
    case 76: {
      // the short measure with the caret on a rest of it, which the cut keeps; no rest in the measure -> as kind 44
      const rests = [...ctx.index.byId.values()].filter((r) => r.measureIndex === m && (r.tag === "rest" || r.tag === "space"));
      return new ShortMeasureCommand(m, () => frac(4, 4), rests[(d.targetSeeds[0] ?? 0) % Math.max(1, rests.length)]?.id);
    }
    case 77: return new SetScoreTextCommand(ctx.score.scoreEl, undefined, ["", "*) a note", "*) another"][d.param % 3]!); // the footnote (the score's definition); the composer line is the file header's, which this pool does not hold
    case 78: {
      // one note of a chord on the other staff of the brace, or back; anything but a chord, a staff outside a brace, and the chord's last note at home throw -> no-op
      const chords = [...ctx.index.byId.values()].filter((r) => r.tag === "chord");
      const chord = chords[(d.targetSeeds[0] ?? 0) % Math.max(1, chords.length)];
      if (!chord) return new ChordNoteStaffCommand(ids[0]!, ids[0]!);
      const notes = findAll(ctx.score.measures[chord.measureIndex]!, "chord").find((c) => c.attrs["xml:id"] === chord.id)?.children.filter((c): c is import("../src/index.js").CoreElement => typeof c !== "string" && c.tag === "note") ?? [];
      return new ChordNoteStaffCommand(chord.id, notes[(d.targetSeeds[1] ?? 0) % Math.max(1, notes.length)]?.attrs["xml:id"] ?? chord.id);
    }
    case 79: {
      // a beam by hand over two to four events of a voice; a rest or a longer note among them, and part of a tuplet, throw -> no-op
      const all = [...ctx.index.byId.values()];
      const first = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      // one pick in three reaches over the barline, to the first or the second event of the voice's next measure (2026-12-02)
      const next = d.param % 3 === 0 ? ctx.index.eventsAt(first.measureIndex + 1, first.staffN, first.layerN)[(d.targetSeeds[1] ?? 0) % 2] : undefined;
      if (next) return new JoinBeamCommand([first.id, next]);
      return new JoinBeamCommand(ctx.index.eventsAt(first.measureIndex, first.staffN, first.layerN).slice(first.eventIndex, first.eventIndex + 2 + (d.param % 3)));
    }
    case 80: return new BreakBeamCommand(ids[(d.targetSeeds[0] ?? 0) % ids.length]!); // the beam ended before a note; one under no beam, or the first of its beam, throws -> no-op
    case 81: return new FlipPlaceCommand(ids[(d.targetSeeds[0] ?? 0) % ids.length]!, d.param % 2 === 0 ? "tie" : "articulation"); // the side of a note's tie or of its articulations: the attribute becomes an element and back; a note with neither throws -> no-op
    case 82: {
      // the end of a hairpin that stands on a note, at the note's middle — and back. Two picks in three are an end some
      // hairpin names (few notes are one); a note no hairpin starts or ends on, and one with no length, throw -> no-op
      // (…or, by time at both ends, in its @plist: the cell goes on from there)
      const ends = ctx.score.measures.flatMap((m) => childElements(m).filter((c) => c.tag === "hairpin").flatMap((c) => [c.attrs["startid"], c.attrs["endid"], ...(c.attrs["plist"] ?? "").split(/\s+/)])).filter((v): v is string => !!v).map((v) => v.slice(1)).filter((id) => ctx.index.byId.has(id));
      const from = ends.length && d.param % 3 !== 0 ? ends : ids;
      return new HairpinMidCommand(from[(d.targetSeeds[0] ?? 0) % from.length]!, (d.targetSeeds[1] ?? 0) % 2 === 0 ? "from" : "to");
    }
    case 83: {
      // a clef from an event on, in its voice — one pick in three the FIRST event of a measure, which is refused
      // (the clef is the measure's) but in the piece's first measure, where it stands after the staff's own (2026-12-02)
      const all = [...ctx.index.byId.values()];
      const pick = all[(d.targetSeeds[0] ?? 0) % all.length]!;
      const at = d.param % 3 === 0 ? ctx.index.eventsAt(d.param % 2 ? pick.measureIndex : 0, pick.staffN, pick.layerN)[0] ?? pick.id : pick.id;
      return new InlineClefCommand(at, ([{ shape: "G", line: 2 }, { shape: "F", line: 4 }, { shape: "C", line: 3 }] as const)[(d.targetSeeds[1] ?? 0) % 3]!);
    }
    default:
      throw new Error(`kind ${d.kind} has no case: KINDS and the switch disagree`);
  }
}

/** One more than the last case above. */
const KINDS = 84;
/** The first command class a kind builds, for a failure a person can read. */
const KIND_NAMES = ["TransposeStep", "TransposeOctave", "ToggleAccidental", "DeleteToRests", "InsertMeasures", "DeleteMeasures", "PasteReplaceMeasures", "DuplicateMeasures", "ReplaceEntry", "AddChordNote", "ToggleTie", "ToggleArtic", "ToggleDynam", "MergeEvents", "ChangeContext", "ToggleSlur", "ChainTie", "ChordNoteAccidental", "AddStaff/RemoveStaff", "ToggleFing", "AutoBeam/Unbeam", "CycleHairpin", "ToggleRepeat", "AddVoice/RemoveVoice", "ToggleMark", "OrnamentCycle", "ToggleGrace", "TogglePedal", "ToggleVolta", "BeatRepeat", "MeasureRepeatCycle", "Tuplet", "SetHarm", "SetPitches", "SplitEvent", "ChangeDuration", "ToggleEndRepeat", "SetSyl", "CycleDynam", "RemoveControl", "CycleStaffGroup", "SetTempo", "RegenerateIds", "TupletOnOne", "ShortMeasure", "Respell", "CycleBarline", "ChangeFing", "ToggleSpace", "FlipPlace", "BreathCycle", "RemoveStrandedMarks", "SetDynam", "SetWords", "CrossStaff", "CycleLine", "ToggleEnclose", "ToggleVoiceTie", "ToggleArpegAcross", "OrnamentAccidCycle", "BarlineFermata", "BracketCycle", "InlineBarline", "CycleBarlines", "MakeOssia/SwapOssia/RemoveOssia", "EditorialHairpin", "PedalSign", "OpenArc", "HairpinAlone", "FingerRow", "AfterGrace", "ChordNoteOctave", "DirExtender", "SetTempoAt", "TupletNumber", "ToggleAccidental(double)", "ShortMeasure(caret's rest)", "SetScoreText", "ChordNoteStaff", "JoinBeam", "BreakBeam", "FlipPlace(tie, articulation)", "HairpinMid", "InlineClef"];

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
      // each kind searches with draws of its own: until 2026-12-02 they shared one stream, and a kind that came to
      // apply sooner (the flip key, once a stem could be turned) moved every later kind's draws — a rare one
      // (a tie between two voices) then found no case in its attempts, with nothing about it changed
      seed = 20261120 + kind * 7919;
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
        for (let attempt = 0; attempt < 240 && !done; attempt++) {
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

// The Album campaign (2026-11-26). Everything above runs the commands BARE;
// the editor never does — the session wraps every edit in
// WithGesturalAccidentals, and that pass is where bug 3 lived: it read the
// page again after each edit, so an accidental entered in one voice changed
// the pitch of a later unmarked note in another. The user's decision that
// day: pitch survives every edit. So the pool runs once more, wrapped, on
// documents in step as an opened file is, and three things are held for
// every kind: the notes the command did not touch sound what they did; the
// edit reverts to the byte; and redone, it is the edit it was.
//
// "Did not touch" is found without asking the pass: the command is applied
// bare, looked at, and taken back — a note is touched when it is new, or
// its letter, octave or written accidental changed. One kind of note may
// change without being touched, by the rule itself (accidentals.ts) — a
// note held from another; a change of key signature is no exception (the
// user, 2026-11-27):
describe("through the pass every edit runs in (WithGesturalAccidentals)", () => {
  const SEMITONES: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2, ts: 3, tf: -3 };
  interface Seen {
    pname: string | undefined;
    oct: string | undefined;
    written: string | undefined;
    /** Semitones it sounds with: its written accidental, else its gestural one, else natural. */
    alter: number;
    keysig: string;
    /** Held from another note (@tie t/m, or the end of a <tie>): it is that note, and follows it. */
    tiedIn: boolean;
  }
  /** Every note with an id, as it stands. */
  function see(score: CoreScore): Map<string, Seen> {
    const contexts = resolveContexts(score);
    const tieEnds = new Set<string>();
    for (const m of score.measures) for (const t of findAll(m, "tie")) if (t.attrs["endid"]) tieEnds.add(t.attrs["endid"].replace(/^#/, ""));
    const out = new Map<string, Seen>();
    score.measures.forEach((measure, m) => {
      for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
        const keysig = contexts[m]?.get(Number(staff.attrs["n"] ?? "1"))?.keysig ?? "0";
        for (const note of findAll(staff, "note")) {
          const id = note.attrs["xml:id"];
          if (id === undefined) continue;
          const written = writtenAccid(note);
          const accid = written ?? gesturalAccid(note);
          const tie = note.attrs["tie"];
          out.set(id, { pname: note.attrs["pname"], oct: note.attrs["oct"], written, alter: accid === undefined ? 0 : (SEMITONES[accid] ?? NaN), keysig, tiedIn: tie === "t" || tie === "m" || tieEnds.has(id) });
        }
      }
    });
    return out;
  }
  const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const midiOf = (n: Seen): number => (Number(n.oct) + 1) * 12 + (STEPS[n.pname ?? ""] ?? NaN) + n.alter;
  function inStep(xml: string): { score: CoreScore; snapshot: () => string } {
    const doc = fresh(xml);
    syncGesturalAccidentals(doc.score, resolveContexts(doc.score));
    return doc;
  }
  interface Hanging {
    ids: Set<string>;
    /** Every reference of a measure's marks, `${mark id}.${attribute}` → the id it names — in the document or not. */
    refs: Map<string, string>;
    /** The tie halves that have their other half, `${note id}/in|out` → the other note. */
    halves: Map<string, string>;
    /** Every tie half written on a note, paired or not. */
    tied: Set<string>;
  }
  /** What hangs on notes, read without stranded.ts: the ties through the event
   * index, as the tie key pairs them — an event with the next of its voice. */
  function hanging(score: CoreScore): Hanging {
    const ids = new Set<string>();
    const byId = new Map<string, ReturnType<typeof findAll>[number]>();
    const walk = (el: CoreScore["scoreEl"]): void => {
      const id = el.attrs["xml:id"];
      if (id !== undefined) { ids.add(id); if (!byId.has(id)) byId.set(id, el); }
      for (const c of childElements(el)) walk(c);
    };
    walk(score.scoreEl);
    const refs = new Map<string, string>();
    for (const m of score.measures) {
      for (const c of childElements(m)) {
        if (c.tag === "staff" || c.attrs["xml:id"] === undefined) continue;
        for (const a of ["startid", "endid"]) {
          const to = c.attrs[a]?.replace(/^#/, "");
          if (to !== undefined) refs.set(`${c.attrs["xml:id"]}.${a}`, to);
        }
      }
    }
    const halves = new Map<string, string>();
    const tied = new Set<string>();
    const index = buildEventIndex(score);
    const notes = (id: string) => { const el = byId.get(id)!; return el.tag === "chord" ? childElements(el).filter((c) => c.tag === "note") : el.tag === "note" ? [el] : []; };
    for (const [key, events] of index.layers) {
      const [m, sN, lN] = key.split("/").map(Number) as [number, number, number];
      events.forEach((id, i) => {
        for (const n of notes(id)) {
          const t = n.attrs["tie"];
          if (t === "i" || t === "m") tied.add(`${n.attrs["xml:id"]}/out`);
          if (t === "t" || t === "m") tied.add(`${n.attrs["xml:id"]}/in`);
        }
        const next = events[i + 1] ?? index.eventsAt(m + 1, sN, lN)[0];
        if (next === undefined) return;
        const free = notes(next).filter((n) => n.attrs["tie"] === "t" || n.attrs["tie"] === "m");
        for (const a of notes(id)) {
          if (a.attrs["tie"] !== "i" && a.attrs["tie"] !== "m") continue;
          const at = free.findIndex((b) => b.attrs["pname"] === a.attrs["pname"] && b.attrs["oct"] === a.attrs["oct"]);
          if (at < 0) continue;
          const b = free.splice(at, 1)[0]!;
          halves.set(`${a.attrs["xml:id"]}/out`, b.attrs["xml:id"]!);
          halves.set(`${b.attrs["xml:id"]}/in`, a.attrs["xml:id"]!);
        }
      });
    }
    return { ids, refs, halves, tied };
  }

  /**
   * One command as the editor runs it. Null when it is not built or is
   * refused; else the notes that changed pitch without being touched, and
   * how many the pass WROTE an accidental on to keep them.
   */
  function runWrapped(score: CoreScore, stack: CommandStack, d: CmdDescriptor): { moved: string[]; kept: number; stranded: string[]; taken: number } | null {
    const ctx = ctxOf(score);
    const cmd = makeCommand(ctx, d);
    if (!cmd) return null;
    const was = see(score);
    const hungBefore = hanging(score);
    try {
      cmd.apply(ctx);
    } catch {
      return null;
    }
    const bare = see(score);
    const hungBare = hanging(score);
    const touched = new Set<string>();
    for (const [id, n] of bare) {
      const w = was.get(id);
      if (!w || w.pname !== n.pname || w.oct !== n.oct || w.written !== n.written) touched.add(id);
    }
    cmd.revert(ctx);
    stack.execute(ctxOf(score), new WithGesturalAccidentals(new WithNothingStranded(cmd))); // as the session composes them
    settle(score);
    // nothing that named a note before the edit names nothing after it, and no
    // note is left tied to one the edit took (stranded.ts)
    const hung = hanging(score);
    const stranded: string[] = [];
    for (const [ref, to] of hungBefore.refs) if (hungBefore.ids.has(to) && hung.refs.get(ref) === to && !hung.ids.has(to)) stranded.push(`${cmd.label}: ${ref} names ${to}, which is gone`);
    for (const [half, partner] of hungBefore.halves) if (!hung.ids.has(partner) && hung.tied.has(half) && !hung.halves.has(half)) stranded.push(`${cmd.label}: ${half} was tied with ${partner}, which is gone`);
    const count = (h: Hanging): number => h.refs.size + h.tied.size;
    const taken = count(hungBare) - count(hung);
    const moved: string[] = [];
    let kept = 0;
    for (const [id, n] of see(score)) {
      const w = was.get(id);
      // a note moved by whole octaves is changed, and held all the same: it takes its alteration with it
      const octave = w !== undefined && cmd.octaveMoved?.has(id) === true && w.pname === n.pname && w.written === (bare.get(id)?.written);
      // a respelled note has another letter, and the same key under it
      if (w && cmd instanceof RespellCommand && touched.has(id) && !n.tiedIn && !Number.isNaN(w.alter) && midiOf(n) !== midiOf(w)) moved.push(`${cmd.label}: ${id} was key ${midiOf(w)} (${w.pname}${w.oct}), now ${midiOf(n)} (${n.pname}${n.oct})`);
      if (!w || (touched.has(id) && !octave)) continue; // made or changed by the command: it reads the page
      if (n.tiedIn) continue; // held from another note: it follows that note
      if (Number.isNaN(w.alter)) continue; // an accidental not counted in semitones
      if (n.alter !== w.alter) moved.push(`${cmd.label}: ${id} (${w.pname}${w.oct}) sounded ${w.alter}, now ${n.alter}`);
      else if (n.written !== w.written) kept++;
    }
    return { moved, kept, stranded, taken };
  }

  /**
   * The hairpins no key can reach (2026-12-02: an end written by time names no note). One is reachable when the
   * hairpin key, on two events, would find it — its start on or inside one, its end on or inside another — or the
   * grid's cell on one event would: it lies under that event alone, or is the second half of its swell.
   */
  function unreachable(score: CoreScore): Set<CoreElement> {
    const index = buildEventIndex(score);
    const refs = [...index.byId.values()];
    const out = new Set<CoreElement>();
    // an end that NAMES something is another matter — a note that has since become a chord's is still named,
    // and still drawn from (the hairpin key on the chord does not find it: older than this property, and not its subject)
    const named = new Set<string>();
    (function walk(el: CoreElement): void {
      if (el.attrs["xml:id"] !== undefined) named.add(el.attrs["xml:id"]);
      childElements(el).forEach(walk);
    })(score.scoreEl);
    score.measures.forEach((measure, m) => {
      const here = refs.filter((r) => r.measureIndex === m);
      const alone = new Set(here.flatMap((r) => hairpinAloneOf(measure, r.id)?.els ?? []));
      for (const h of childElements(measure)) {
        if (h.tag !== "hairpin" || alone.has(h)) continue;
        const [s, e] = [h.attrs["startid"]?.slice(1), h.attrs["endid"]?.slice(1)];
        const starts = s !== undefined ? named.has(s) : here.some((r) => hairpinInsideAt(score, r, "from")?.el === h);
        const ends = e !== undefined ? named.has(e) : refs.some((r) => r.measureIndex >= m && hairpinInsideAt(score, r, "to")?.el === h);
        if (!starts || !ends) out.add(h);
      }
    });
    return out;
  }

  /**
   * Eighths on both sides of every barline — two voices on the upper staff of the first two measures, one below,
   * a triplet, a chord, rests at a barline: where a beam over a barline can be made (the three documents above
   * have one such place between them).
   */
  const eighthsXml = (() => {
    const run = (tag: string, n: number, pname = "c", oct = 4) => Array.from({ length: n }, (_, i) => `<note xml:id="${tag}${i + 1}" pname="${pname}" oct="${oct}" dur="8"/>`).join("");
    const m = (n: number, upper: string, second: string, lower: string) =>
      `<measure n="${n}" xml:id="q-m${n}"><staff n="1"><layer n="1">${upper}</layer>${second ? `<layer n="2">${second}</layer>` : ""}</staff><staff n="2"><layer n="1">${lower}</layer></staff></measure>`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><music><body><mdiv><score>
<scoreDef meter.count="4" meter.unit="4" keysig="0"><staffGrp symbol="brace"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>
<section>
${m(1, run("q-a", 8, "e", 5), run("q-v", 8, "g", 4), run("q-c", 8, "c", 3))}
${m(2, `<tuplet xml:id="q-t" num="3" numbase="2">${run("q-t", 3, "f", 5)}</tuplet>${run("q-b", 6, "d", 5)}`, run("q-w", 8, "a", 4), `${run("q-d", 6, "d", 3)}<rest xml:id="q-r1" dur="8"/><note xml:id="q-d7" pname="e" oct="3" dur="8"/>`)}
${m(3, `<chord xml:id="q-ch" dur="8"><note xml:id="q-ch1" pname="c" oct="5"/><note xml:id="q-ch2" pname="e" oct="5"/></chord>${run("q-e", 7, "g", 5)}`, "", `<rest xml:id="q-r2" dur="8"/>${run("q-f", 7, "f", 3)}`)}
${m(4, `${run("q-g", 4, "a", 5)}<note xml:id="q-h" pname="c" oct="5" dur="2"/>`, "", run("q-i", 8, "g", 3))}
</section></score></mdiv></body></music></mei>`;
  })();

  /** What is wrong with the beams over barlines in a document — nothing, after every edit and every undo (handbeam.ts). */
  function spanProblems(score: CoreScore): string[] {
    const out: string[] = [];
    const index = buildEventIndex(score);
    const at = new Map<string, { el: CoreElement; beamed: boolean }>();
    for (const measure of score.measures) {
      for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
        (function walk(el: CoreElement, beamed: boolean): void {
          const id = el.attrs["xml:id"];
          if (id !== undefined) at.set(id, { el, beamed });
          for (const c of childElements(el)) walk(c, beamed || el.tag === "beam");
        })(staff, false);
      }
    }
    const named = new Set<string>();
    score.measures.forEach((measure, m) => {
      for (const span of childElements(measure).filter((c) => c.tag === "beamSpan")) {
        const say = (what: string): void => void out.push(`${serialize(span)} in measure ${m + 1}: ${what}`);
        const names = (span.attrs["plist"] ?? "").split(/\s+/).filter(Boolean).map((t) => t.slice(1));
        const refs = names.map((id) => index.byId.get(id));
        const [a, b] = [refs[0], refs[refs.length - 1]];
        if (names.length < 2 || !a || !b || refs.some((r) => !r)) {
          say("names what is no event");
          continue;
        }
        if (span.attrs["startid"] !== `#${names[0]}` || span.attrs["endid"] !== `#${names[names.length - 1]}`) say("its ends are not its list's");
        if (a.measureIndex !== m || b.measureIndex !== m + 1) say(`starts in measure ${a.measureIndex + 1} and ends in ${b.measureIndex + 1}`);
        if (refs.some((r) => r!.staffN !== a.staffN || r!.layerN !== a.layerN)) say("names two voices");
        if (span.attrs["staff"] !== String(a.staffN)) say(`says staff ${span.attrs["staff"]}, and its voice is on staff ${a.staffN}`);
        const between = [...index.eventsAt(a.measureIndex, a.staffN, a.layerN).slice(a.eventIndex), ...(b.measureIndex > a.measureIndex ? index.eventsAt(b.measureIndex, a.staffN, a.layerN).slice(0, b.eventIndex + 1) : [])];
        const notes = between.filter((id) => ["note", "chord"].includes(at.get(id)?.el.tag ?? "") && !at.get(id)!.el.attrs["grace"]);
        if (notes.join(" ") !== names.join(" ")) say(`the notes between its ends are ${notes.join(" ")}`);
        for (const id of between) {
          const el = at.get(id)?.el;
          // a rest between its notes is under it (handbeam.ts) — shown or hidden (a <space>: alt+h on the rest)
          if (el && !["note", "chord", "rest", "space"].includes(el.tag)) say(`a ${el.tag} is under it`);
          if (el && !el.attrs["grace"] && Number(el.attrs["dur"] ?? "0") < 8) say(`${id} is longer than an eighth`);
        }
        for (const id of names) {
          if (at.get(id)?.beamed) say(`${id} is under a <beam> too: drawn twice`);
          if (named.has(id)) say(`${id} is under another beam over a barline too`);
          named.add(id);
        }
      }
    });
    return out;
  }

  it("random sequences: a beam over a barline names exactly the notes it joins, on either side of one barline, and none of them is under another beam — after every edit and every undo", () => {
    // the kinds the session runs behind an unbeam of their measures (session.ts: UnbeamThen), as it does
    const RHYTHM = new Set(["DeleteToRests", "ReplaceEntry", "MergeEvents", "Tuplet", "SplitEvent", "ChangeDuration", "TupletOnOne"].map((name) => KIND_NAMES.indexOf(name)));
    fc.assert(
      fc.property(fc.nat(), fc.array(cmdArb, { minLength: 1, maxLength: 8 }), (pick, descriptors) => {
        const { score, snapshot } = fresh(eighthsXml);
        const stack = new CommandStack();
        const opened = snapshot();
        const check = (when: string): void => {
          const problems = spanProblems(score);
          if (problems.length) throw new Error(`${when}: ${problems.slice(0, 3).join("; ")}`);
        };
        const run = (cmd: Command): void => {
          stack.execute(ctxOf(score), new WithGesturalAccidentals(new WithNothingStranded(cmd)));
          settle(score);
        };
        // one or two beams over barlines to begin with, each from one of the last three events of a measure to one
        // of the first three of the next; the measures beamed by the meter first, two runs in three
        let steps = 0;
        if (pick % 3 !== 0) {
          run(new AutoBeamCommand(score.measures.map((_, i) => i)));
          steps++;
        }
        for (const seed of [pick, pick >> 7].slice(0, 1 + (pick % 2))) {
          const index = buildEventIndex(score);
          const [m, staffN, layerN] = [seed % 3, 1 + ((seed >> 2) % 2), (seed >> 3) % 4 === 0 ? 2 : 1];
          const [before, after] = [index.eventsAt(m, staffN, layerN), index.eventsAt(m + 1, staffN, layerN)];
          const [a, b] = [before[before.length - 1 - ((seed >> 5) % 3)], after[(seed >> 9) % 3]];
          if (a === undefined || b === undefined) continue;
          try {
            run(new JoinBeamCommand([a, b]));
            steps++;
          } catch { /* a tuplet it would begin inside, a rest at both edges */ }
        }
        check("seeded");
        for (const d of descriptors) {
          const ctx = ctxOf(score);
          const cmd = makeCommand(ctx, d);
          if (!cmd) continue;
          let measures: number[] = [];
          if (RHYTHM.has(d.kind)) {
            // the measures it changes, as the session reads them off its target (measuresOf)
            try {
              measures = [...new Set(cmd.apply(ctx).map((r) => r.measureIndex))];
              cmd.revert(ctx);
            } catch {
              continue;
            }
          }
          try {
            run(RHYTHM.has(d.kind) ? new UnbeamThen(cmd, measures) : cmd);
          } catch {
            continue; // refused: a no-op
          }
          steps++;
          check(`after ${KIND_NAMES[d.kind]} (${stack.top?.label})`);
        }
        for (let i = 0; i < steps; i++) {
          stack.undo(ctxOf(score));
          settle(score);
          check(`undone to step ${steps - i - 1}`);
        }
        expectSame(snapshot(), opened, "all of it undone");
      }),
      { numRuns: RUNS },
    );
  });

  it("random sequences: no hairpin is left where no key reaches it — by the hairpin key on its two events, or the grid's cell on its one", () => {
    fc.assert(
      fc.property(docArb, fc.nat(), fc.array(cmdArb, { minLength: 1, maxLength: 8 }), (doc, pick, descriptors) => {
        const { score, snapshot } = inStep(xmlOf(doc));
        const stack = new CommandStack();
        // two runs in three begin with a hairpin by time at BOTH ends — few sequences write one by chance, and it
        // is the one that names no note where a reader draws from: what follows deletes, re-times, copies and cuts under it
        const opened = snapshot();
        let seeded = 0;
        if (pick % 3 !== 0) {
          const index = buildEventIndex(score);
          const all = [...index.byId.values()];
          const a = all[pick % all.length]!;
          const row = index.eventsAt(a.measureIndex, a.staffN, a.layerN);
          const b = row[a.eventIndex + 1 + (pick % 2)] ?? index.eventsAt(a.measureIndex + 1, a.staffN, a.layerN)[0];
          for (const cmd of b ? [new CycleHairpinCommand(a.id, b), new HairpinMidCommand(a.id, "from"), new HairpinMidCommand(b, "to")] : []) {
            try {
              stack.execute(ctxOf(score), new WithGesturalAccidentals(new WithNothingStranded(cmd)));
              seeded++;
            } catch {
              break; // a grace note, a whole-measure rest: no hairpin inside it
            }
          }
        }
        let lost = unreachable(score);
        let steps = 0;
        for (const d of descriptors) {
          const ran = runWrapped(score, stack, d);
          if (!ran) continue;
          steps++;
          const now = unreachable(score);
          const fresh = [...now].filter((h) => !lost.has(h));
          if (fresh.length) throw new Error(`after "${stack.top?.label}": ${fresh.map((h) => serialize(h)).join(" ")}`);
          lost = now;
        }
        for (let i = 0; i < steps + seeded; i++) stack.undo(ctxOf(score));
        settle(score);
        expectSame(snapshot(), opened, "all of it undone");
      }),
      { numRuns: RUNS },
    );
  });

  it("random sequences: no untouched note changes pitch, and the whole unwinds and redoes to the byte", () => {
    fc.assert(
      fc.property(docArb, fc.array(cmdArb, { minLength: 1, maxLength: 8 }), (doc, descriptors) => {
        const { score, snapshot } = inStep(xmlOf(doc));
        const states = [snapshot()];
        const stack = new CommandStack();
        for (const d of descriptors) {
          const ran = runWrapped(score, stack, d);
          if (!ran) continue;
          if (ran.moved.length) throw new Error(ran.moved.slice(0, 4).join("; "));
          if (ran.stranded.length) throw new Error(ran.stranded.slice(0, 4).join("; "));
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

  // Deterministic, as above: every kind, in every document, until it changes
  // something — and one count more, so the property is not about nothing:
  // the pass must have WRITTEN an accidental to keep a pitch, somewhere.
  it("every command kind, wrapped: untouched notes keep their pitch, and the edit reverts and redoes to the byte", () => {
    let seed = 20261126;
    const rnd = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff);
    const never: string[] = [];
    const problems: string[] = [];
    let kept = 0;
    let taken = 0;
    for (let kind = 0; kind < KINDS; kind++) {
      // each kind searches with draws of its own: until 2026-12-02 they shared one stream, and a kind that came to
      // apply sooner (the flip key, once a stem could be turned) moved every later kind's draws — a rare one
      // (a tie between two voices) then found no case in its attempts, with nothing about it changed
      seed = 20261120 + kind * 7919;
      let applied = false;
      for (const doc of DOCS) {
        const { score, snapshot } = inStep(doc.xml);
        const original = snapshot();
        const stack = new CommandStack();
        for (let attempt = 0; attempt < 240; attempt++) {
          const ran = runWrapped(score, stack, { kind, targetSeeds: [rnd(), rnd(), rnd(), rnd()], param: rnd() });
          if (!ran) {
            const diff = firstDifference(snapshot(), original);
            if (diff) { problems.push(`${KIND_NAMES[kind]} on the ${doc.name}: not built or refused, and left a change behind — ${diff}`); break; }
            continue;
          }
          const say = (what: string, expected: string): boolean => {
            const diff = firstDifference(snapshot(), expected);
            if (diff) problems.push(`${KIND_NAMES[kind]} on the ${doc.name}: ${what} — ${diff}`);
            return diff === null;
          };
          problems.push(...ran.moved.slice(0, 3).map((m) => `${KIND_NAMES[kind]} on the ${doc.name}: ${m}`));
          problems.push(...ran.stranded.slice(0, 3).map((m) => `${KIND_NAMES[kind]} on the ${doc.name}: ${m}`));
          kept += ran.kept;
          taken += ran.taken;
          const after = snapshot();
          stack.undo(ctxOf(score));
          settle(score);
          if (!say("revert", original)) break;
          if (after === original) continue; // applied, and changed nothing: keep looking
          applied = true;
          stack.redo(ctxOf(score));
          settle(score);
          if (!say("redo", after)) break;
          stack.undo(ctxOf(score));
          settle(score);
          say("revert after redo", original);
          break;
        }
      }
      if (!applied) never.push(KIND_NAMES[kind]!);
    }
    expect({ "changed a pitch it did not touch, or did not revert or redo to the byte": problems, "changed no document in any attempt": never }).toEqual({ "changed a pitch it did not touch, or did not revert or redo to the byte": [], "changed no document in any attempt": [] });
    expect(kept, "accidentals written to keep a pitch, over the whole run").toBeGreaterThan(0);
    expect(taken, "marks and tie halves taken with the note they hung on, over the whole run").toBeGreaterThan(0);
  });
});
