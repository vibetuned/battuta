/**
 * The commands few sessions ever run — a second entry of the package,
 * `@battuta/core/rare`, so the editor can load them AFTER it has started
 * (the user, 2026-11-27: "lazy load please" — the startup bundle stood at
 * 497 of its 500 kB). Everything here is also exported from the package's
 * main entry, for tests and for anything that wants it at once; what makes
 * it lazy is that the editor's startup code imports none of it by name.
 *
 * To keep it so: a file listed here must not be imported by a file that is
 * not (cross.ts, signs.ts, ossia.ts, repair.ts, pickup.ts, tuplet.ts, seldom.ts import the rest of core, never
 * the other way), and a command the host's message table runs — it is
 * synchronous — cannot live here.
 */
export { JoinBeamCommand, BreakBeamCommand } from "./handbeam.js";
export { CrossStaffCommand, crossStaffRun, CycleLineCommand, ToggleVoiceTieCommand, ToggleArpegAcrossCommand, ChordNoteStaffCommand } from "./cross.js";
export { OrnamentAccidCycleCommand, BarlineFermataCommand, BracketCycleCommand, InlineBarlineCommand, CycleBarlinesCommand, ToggleEncloseCommand, EditorialHairpinCommand, FingerRowCommand, AfterGraceCommand, ChordNoteOctaveCommand, TupletNumberCommand, SetScoreTextCommand, SetTempoAtCommand, InlineClefCommand, EndClefCommand } from "./signs.js";
export { MakeOssiaCommand, RemoveOssiaCommand, SwapOssiaCommand, synthesizeOssiaTile } from "./ossia.js";
export { RemoveStrandedMarksCommand } from "./repair.js";
export { PedalSignCommand, OpenArcCommand, HairpinAloneCommand, HairpinMidCommand, DirExtenderCommand } from "./alone.js";
export { FlipPlaceCommand, flippableAt } from "./flip.js";
export { ShortMeasureCommand } from "./pickup.js";
export { TupletCommand } from "./tuplet.js";
export { MeasureRepeatCycleCommand, BeatRepeatCommand, BreathCycleCommand, ToggleVoltaCommand, AddStaffCommand, RemoveStaffCommand } from "./seldom.js";
