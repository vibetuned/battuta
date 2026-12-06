/**
 * @battuta/core — MEI document core.
 *
 * Constraints (enforced by tsconfig: lib=[ES2022], types=[]):
 *  - No DOM, no I/O, no framework imports. Pure logic over a serializable API.
 *  - Every element keeps its xml:id; ids are the universal currency.
 */

export const CORE_VERSION = "0.1.0";

export { fromDom, serialize, serializeDocument, serializePretty, deepClone, findFirst, findAll, childElements, hashString, COMMENT_TAG, PI_TAG } from "./xml.js";
export type { CoreElement, DomLikeElement, DomLikeNode } from "./xml.js";

export { buildScore, refreshScore } from "./score.js";
export type { CoreScore, ScoreItem, DefItem, MeasureItem } from "./score.js";

export { frac, fAdd, fMul, fEq, fCmp, F0, eventDuration, layerDuration, meterCapacity, validateMeasureDurations, decomposeDuration } from "./durations.js";
export type { Fraction, LayerDuration, DurationProblem } from "./durations.js";

export { ReplaceEntryCommand, AddChordNoteCommand, ToggleTieCommand, ChainTieCommand, ToggleSlurCommand, ToggleArticCommand, ToggleDynamCommand, SetDynamCommand, MergeEventsCommand, SplitEventCommand, CycleDynamCommand, CycleHairpinCommand, ChangeDurationCommand, ToggleFingCommand, ChangeFingCommand, ToggleSpaceCommand, fingSide, ToggleMarkCommand, OrnamentCycleCommand, RemoveControlCommand, CONTROL_MARK_TAGS, ToggleGraceCommand, TogglePedalCommand, fingTextsAt, midBeat, hairpinInsideAt, insideBeats } from "./entry.js";
export type { EntrySpec, MarkKind, OrnamentState, RepeatMark } from "./entry.js";

export { normalizeBlock, copyBlock, fragmentToText, materializeStaff, findStaffInMeasure } from "./clipboard.js";
export type { BlockSelection, ClipboardFragment, ClipboardStaff } from "./clipboard.js";

export { SetHarmCommand, harmTextAt, isChordSymbol, isRomanNumeral, isHarmText } from "./harm.js";
export { SetWordsCommand, wordsAt, type WordsKind } from "./words.js";
export { JoinBeamCommand, BreakBeamCommand } from "./handbeam.js";
export { CrossStaffCommand, crossStaffRun, CycleLineCommand, ToggleVoiceTieCommand, ToggleArpegAcrossCommand, ChordNoteStaffCommand } from "./cross.js";
export { OrnamentAccidCycleCommand, BarlineFermataCommand, BracketCycleCommand, InlineBarlineCommand, barlineBefore, CycleBarlinesCommand, ToggleEncloseCommand, EditorialHairpinCommand, FingerRowCommand, AfterGraceCommand, ChordNoteOctaveCommand, TupletNumberCommand, SetScoreTextCommand, SetTempoAtCommand, InlineClefCommand, EndClefCommand } from "./signs.js";
export { RemoveStrandedMarksCommand } from "./repair.js";
export { MakeOssiaCommand, RemoveOssiaCommand, SwapOssiaCommand, synthesizeOssiaTile } from "./ossia.js";
export { withOssias, ossiaAt, ossiaStaves, type OssiaHeld } from "./score.js";
export { SetSylCommand, sylAt } from "./lyrics.js";
export { notationFacts } from "./playback.js";
export type { NotationFacts, NoteMark } from "./playback.js";
export type { SylValue } from "./lyrics.js";
export { CycleStaffGroupCommand } from "./staffgroup.js";
export type { StaffGroupState } from "./staffgroup.js";
export type { HarmKind } from "./harm.js";

export { planContextChange, ChangeContextCommand, clefInForce } from "./context-edit.js";
export type { ContextChangeSpec, ClefSpec, ContextPlan } from "./context-edit.js";

export { measureNumbers, planPasteReplace, PasteReplaceMeasuresCommand, InsertMeasuresCommand, DeleteMeasuresCommand, DuplicateMeasuresCommand, AddVoiceCommand, CycleBarlineCommand, RemoveVoiceCommand, ToggleRepeatCommand, ToggleEndRepeatCommand, emptyMeasureLike } from "./arrange.js";
export { ShortMeasureCommand } from "./pickup.js";
export type { PastePlan } from "./arrange.js";

export { AutoBeamCommand, UnbeamMeasuresCommand, UnbeamThen, measuresOf, beamGroup } from "./beam.js";

export { resolveContexts, withLooseStaffDefs, contextHash, inlineClef } from "./context.js";
export type { MeasureContext, StaffContext, ClefContext, MeterContext } from "./context.js";

export { synthesizeTile, synthesizeScoreDef, synthesizeRowHeader } from "./tile.js";
export type { TileSlice, TileHeader, TileHeaderSpec } from "./tile.js";

export { newId, ensureIds } from "./ids.js";

export { EVENT_TAGS, EventIndex, buildEventIndex, caretLeft, caretRight, caretVertical, eventRange } from "./events.js";
export type { CaretPosition, EventRef } from "./events.js";

// The serial forms that used to sit beside these left for
// @battuta/plugin-reflection (slice 2): no MEI knowledge, so not core's.
export { SetPitchesCommand, collectPitchEvents } from "./pitches.js";
export type { PitchEvent, Pitch } from "./pitches.js";
export { buildExpansion } from "./expansion.js";
export { keyFifths, writtenAccid, gesturalAccid, syncGesturalAccidentals, soundingBefore, WithGesturalAccidentals, alterationsBefore, spellMidi, RespellCommand } from "./accidentals.js";
export { WithNothingStranded, strandedBefore, takeStranded, restoreStranded, type StrandedBefore, type Stranded } from "./stranded.js";
export type { ExpansionPlan } from "./expansion.js";
export { CommandStack, TransposeStepCommand, TransposeOctaveCommand, ToggleAccidentalCommand, ChordNoteAccidentalCommand, chordNotes, DeleteToRestsCommand, RegenerateIdsCommand, SetTitleCommand, SetTempoCommand, composerOf, dedicationOf, footnoteOf } from "./commands.js";
export type { Command, CommandContext, DirtyRegion } from "./commands.js";
export { isShort, shortLength, silenceIn } from "./short.js";
export { PedalSignCommand, OpenArcCommand, HairpinAloneCommand, HairpinMidCommand, DirExtenderCommand } from "./alone.js";
export { swellPartner, hairpinAloneOf, isHairpinAlone, beatOfTstamp2, reachOf, insideOf } from "./swell.js";
export { staffForMark } from "./score.js";
export { parseTempoMark, tempoMarkText, tempoMarkOf, quarterBpm, type TempoUnit, type TempoMark } from "./commands.js";
export { addClefCopies, removeClefCopies, withClefCopies, dropClefCopies, isClefCopy, clefInForceAt, clefAtEnd, clefEndingVoice, lastClefInside } from "./clefs.js";
export type { AutoAccidentals } from "./accidentals.js";
export { FlipPlaceCommand, flippableAt, type FlipKind, type Flippable } from "./flip.js";
export { metronomeText } from "./commands.js";
export { wordsOf, markAt } from "./words.js";
export { TupletCommand } from "./tuplet.js";
export { MeasureRepeatCycleCommand, BeatRepeatCommand, BreathCycleCommand, ToggleVoltaCommand, AddStaffCommand, RemoveStaffCommand } from "./seldom.js";
