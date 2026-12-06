/**
 * DocumentSession: one open MEI document plus its derived state (contexts,
 * event index, undo stack). All mutations go through execute()/undo()/redo(),
 * which rebuild the index and bump the version — React re-renders off the
 * version, and tiles re-render off cache-key changes alone.
 */
import {
  caretRight,
  buildScore, resolveContexts, buildEventIndex, ensureIds, fromDom, serialize, serializeDocument, childElements, findAll, meterCapacity, frac, fAdd, fMul, fCmp, eventDuration,
  CommandStack, TransposeStepCommand, TransposeOctaveCommand, ToggleAccidentalCommand, ChordNoteAccidentalCommand, chordNotes, DeleteToRestsCommand, RegenerateIdsCommand, SetDynamCommand, wordsAt,
  copyBlock, planPasteReplace, PasteReplaceMeasuresCommand, InsertMeasuresCommand, DeleteMeasuresCommand, DuplicateMeasuresCommand, AddVoiceCommand, CycleBarlineCommand, ChangeFingCommand, ToggleSpaceCommand, fingSide, RemoveVoiceCommand, ToggleRepeatCommand, ToggleEndRepeatCommand,   harmTextAt, SetSylCommand, sylAt, type SylValue, CycleStaffGroupCommand, type StaffGroupState, SetTitleCommand, composerOf, dedicationOf, footnoteOf, markAt, SetTempoCommand, fingTextsAt, buildExpansion, SetPitchesCommand, collectPitchEvents, notationFacts, ReplaceEntryCommand,
  WithGesturalAccidentals, WithNothingStranded, clefInForce, ossiaStaves, withOssias, withLooseStaffDefs, syncGesturalAccidentals, alterationsBefore, spellMidi, keyFifths, RespellCommand,
  type PitchEvent, type NotationFacts, AddChordNoteCommand, ToggleTieCommand, ChainTieCommand, ToggleSlurCommand, ToggleArticCommand, ToggleDynamCommand, MergeEventsCommand, SplitEventCommand, CycleDynamCommand, CycleHairpinCommand, ChangeDurationCommand, ToggleFingCommand, ToggleMarkCommand, OrnamentCycleCommand, ToggleGraceCommand, TogglePedalCommand, AutoBeamCommand, UnbeamThen, measuresOf, ChangeContextCommand, planContextChange,
  type CoreScore, type MeasureContext, type EventIndex, type Command, type DirtyRegion, type DomLikeElement, type DomLikeNode,
  type BlockSelection, type ClipboardFragment, type PastePlan, type EntrySpec, type MarkKind, type HarmKind, type WordsKind, type CoreElement, type CaretPosition, type ContextChangeSpec, type ClefSpec, type ClefContext, hairpinAloneOf, hairpinInsideAt, tempoMarkOf, tempoMarkText, type TempoUnit, type TempoMark, withClefCopies, type AutoAccidentals, type FlipKind, type Flippable } from "@battuta/core";
import { rare } from "./rare";

/**
 * Where the caret goes after an entry, and whether a measure must be
 * appended first: the next event while there is one; at the last event of
 * the last measure, the first event of a measure to come. A voice that
 * merely ends before the last measure stays where it is.
 */
export function planAdvance(index: Parameters<typeof caretRight>[0], score: Parameters<typeof caretRight>[1], pos: CaretPosition): { caret: CaretPosition; grow: boolean } {
  const next = caretRight(index, score, pos);
  if (next) return { caret: next, grow: false };
  if (pos.measureIndex !== score.measures.length - 1) return { caret: pos, grow: false };
  return { caret: { measureIndex: score.measures.length, staffN: pos.staffN, layerN: pos.layerN, eventIndex: 0 }, grow: true };
}

/** SMuFL's metronome notes (U+ECA2…): what a tempo mark's unit is drawn with. */
const METRONOME_NOTE: Record<TempoUnit["dur"], string> = { "1": "\uECA2", "2": "\uECA3", "4": "\uECA5", "8": "\uECA7", "16": "\uECA9" };
const METRONOME_DOT = "\uECB7";

export class DocumentSession {
  readonly score: CoreScore;
  contexts: MeasureContext[];
  index: EventIndex;
  readonly stack = new CommandStack();
  /**
   * The written accidentals that are the app's own — one the accidentals pass wrote to keep a pitch, one a played
   * key was spelled with — by note id (core's `AutoAccidentals`). Only these are taken back when a later edit
   * makes them unnecessary; a sign a person pressed, or a file came with, is never in here. A session's memory.
   */
  private readonly ownAccidentals: AutoAccidentals = new Map();
  version = 0;
  /** performance.now() at the start of the latest edit (for the latency HUD). */
  lastEditStart = 0;
  lastDirty: DirtyRegion[] = [];

  /** staff element id -> model position (drag hit-testing). */
  readonly staffRefById = new Map<string, { measureIndex: number; staffN: number }>();
  /** `${measureIndex}/${staffN}` -> staff element id (block highlighting). */
  readonly staffIdByPos = new Map<string, string>();

  /** Full document tree (meiHead and all) — the save target. */
  readonly root: CoreElement;
  /** Document prologue: xml-model PIs, license comments (preserved). */
  readonly prologue: CoreElement[] = [];

  constructor(xml: string) {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    const err = doc.querySelector("parsererror");
    if (err) throw new Error("MEI parse error: " + err.textContent);
    const prologueComments: CoreElement[] = [];
    for (let i = 0; i < doc.childNodes.length; i++) {
      const node = doc.childNodes.item(i) as unknown as DomLikeNode & { nodeName: string };
      if (!node || node === (doc.documentElement as unknown as DomLikeNode)) continue;
      // Skip the source's own <?xml?> declaration; saves write a fresh one.
      if (node.nodeType === 7 && node.nodeName !== "xml") this.prologue.push({ tag: "#pi", attrs: { target: node.nodeName }, children: [node.nodeValue ?? ""] });
      else if (node.nodeType === 8) prologueComments.push({ tag: "#comment", attrs: {}, children: [node.nodeValue ?? ""] });
    }
    this.root = fromDom(doc.documentElement as unknown as DomLikeElement);
    // Verovio rejects comments BEFORE the root element (PIs are fine), so
    // prologue comments are preserved by moving them just inside <mei> —
    // content kept verbatim, placement adjusted for compatibility.
    this.root.children.unshift(...prologueComments);
    this.score = buildScore(this.root);
    ensureIds(this.score.scoreDef);
    for (const m of this.score.measures) ensureIds(m);
    // an ossia the file came with is held beside the tree: its elements get ids as the rest do
    for (const held of this.score.ossias.values()) for (const el of [...held.layers, ...held.marks]) ensureIds(el);
    this.contexts = resolveContexts(this.score);
    // Sounding accidentals into the document, as ids are: silently, on
    // open — a file saved without them (by an older battuta, by hand)
    // gets them with its next save, and plays right meanwhile.
    syncGesturalAccidentals(this.score, this.contexts);
    this.index = buildEventIndex(this.score);
    this.reindexStaves();
  }

  /** Serialize the FULL document (edits, meiHead, unknown content, ids). */
  saveDocument(): string {
    // with the ossias back in their staves, as the file has them (core's score.ts): the tree itself never holds one
    // …and a clef inside a measure is written into every voice of its staff, the copies hidden and marked
    // (core's clefs.ts): the form other programs read right. They are dropped again when the file is opened.
    return withClefCopies(this.score.measures, () => withOssias(this.score, () => serializeDocument(this.root, this.prologue)));
  }

  /** The staves of a measure that have an ossia — an alternative text, held beside the document (core's ossia.ts). */
  ossiaStaves(measureIndex: number): number[] {
    return ossiaStaves(this.score, measureIndex);
  }
  /** The small drawing of a staff's ossia: what to render, and its key. Null where there is none. */
  ossiaTile(measureIndex: number, staffN: number): { xml: string; key: string } | null {
    return rare().synthesizeOssiaTile(this.score, this.contexts, measureIndex, staffN);
  }
  /** Make an ossia of a staff's measure: a copy of its voices, to change after a swap. */
  makeOssia(measureIndex: number, staffN: number): DirtyRegion[] {
    return this.execute(new (rare().MakeOssiaCommand)(measureIndex, staffN));
  }
  removeOssia(measureIndex: number, staffN: number): DirtyRegion[] {
    return this.execute(new (rare().RemoveOssiaCommand)(measureIndex, staffN));
  }
  /** The ossia and the main text change places: the ossia is then the text every key works on. */
  /** The ossia and the main text change places. Says what the text set aside could not keep: ties across the barlines, spans to notes outside the measure. */
  swapOssia(measureIndex: number, staffN: number): { ties: number; spans: number } {
    const cmd = new (rare().SwapOssiaCommand)(measureIndex, staffN);
    this.execute(cmd);
    return cmd.lost;
  }

  private reindexStaves(): void {
    this.staffRefById.clear();
    this.staffIdByPos.clear();
    this.score.measures.forEach((measure, m) => {
      for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
        const id = staff.attrs["xml:id"];
        const n = Number(staff.attrs["n"] ?? "1");
        if (id) {
          this.staffRefById.set(id, { measureIndex: m, staffN: n });
          this.staffIdByPos.set(`${m}/${n}`, id);
        }
      }
    });
  }

  private afterMutation(dirty: DirtyRegion[] | null): DirtyRegion[] {
    if (!dirty) return [];
    // Pasted/edited content can carry inline clefs and structure changes
    // shift measures, so contexts are re-resolved after every command.
    this.contexts = resolveContexts(this.score);
    this.index = buildEventIndex(this.score);
    for (const m of this.score.measures) ensureIds(m); // pasted/inserted content
    this.reindexStaves();
    this.lastDirty = dirty;
    this.version++;
    return dirty;
  }

  execute(cmd: Command): DirtyRegion[] {
    this.lastEditStart = performance.now();
    // Every edit keeps @accid.ges in step, inside the same undo step — and,
    // before the accidentals are read, takes out the marks and the tie halves
    // left hanging on a note it took away (core's stranded.ts).
    return this.afterMutation(this.stack.execute({ score: this.score, index: this.index }, new WithGesturalAccidentals(new WithNothingStranded(cmd), this.ownAccidentals)));
  }

  undo(): DirtyRegion[] {
    this.lastEditStart = performance.now();
    return this.afterMutation(this.stack.undo({ score: this.score, index: this.index }));
  }

  redo(): DirtyRegion[] {
    this.lastEditStart = performance.now();
    return this.afterMutation(this.stack.redo({ score: this.score, index: this.index }));
  }

  transposeStep(ids: string[], steps: number): DirtyRegion[] {
    return this.execute(new TransposeStepCommand(ids, steps));
  }
  transposeOctave(ids: string[], octaves: number): DirtyRegion[] {
    return this.execute(new TransposeOctaveCommand(ids, octaves));
  }
  toggleAccidental(ids: string[], accid: "s" | "f" | "n" | "x" | "ff"): DirtyRegion[] {
    return this.execute(new ToggleAccidentalCommand(ids, accid));
  }
  chordNotes(chordId: string): { id: string; pname: string; oct: string; accid?: string; staff?: string }[] {
    return chordNotes(this.score, this.index, chordId);
  }
  /** A note's written pitch — a chord's note its own — or null for anything else (the stylus's `nearestNote.pitch`). */
  pitchOf(id: string): { pname: string; oct: number; accid?: string } | null {
    const ref = this.index.byId.get(id);
    const measures = ref ? [this.score.measures[ref.measureIndex]] : this.score.measures;
    for (const m of measures) {
      const n = m && findAll(m, "note").find((e) => e.attrs["xml:id"] === id);
      if (!n) continue;
      const pname = n.attrs["pname"], oct = n.attrs["oct"];
      if (!pname || !oct) return null;
      return { pname, oct: Number(oct), ...(n.attrs["accid"] && { accid: n.attrs["accid"] }) };
    }
    return null;
  }
  chordNoteAccidental(chordId: string, noteId: string, accid: "s" | "f" | "n" | "x" | "ff"): DirtyRegion[] {
    return this.execute(new ChordNoteAccidentalCommand(chordId, noteId, accid));
  }
  /** Repair tool: fresh random ids everywhere, references rewritten. */
  regenerateIds(): number {
    const cmd = new RegenerateIdsCommand();
    this.execute(cmd);
    return cmd.count;
  }
  /** The repair for a file that came with marks naming no note: how many were removed, and how many kept on their beat with the dead reference taken off. Throws when there is none. */
  removeStrandedMarks(): { removed: number; mended: number } {
    const cmd = new (rare().RemoveStrandedMarksCommand)();
    this.execute(cmd);
    return { removed: cmd.removed, mended: cmd.mended };
  }
  deleteToRests(ids: string[]): DirtyRegion[] {
    return this.execute(new UnbeamThen(new DeleteToRestsCommand(ids), measuresOf(this.score, this.index, ids)));
  }

  copyBlock(block: BlockSelection): ClipboardFragment | null {
    return copyBlock(this.score, this.contexts, block);
  }
  planPaste(frag: ClipboardFragment, measureIndex: number, staffN: number): PastePlan {
    return planPasteReplace(this.score, this.contexts, frag, measureIndex, staffN);
  }
  pasteReplace(frag: ClipboardFragment, measureIndex: number, staffN: number): DirtyRegion[] {
    return this.execute(new PasteReplaceMeasuresCommand(frag, measureIndex, staffN));
  }
  insertMeasures(at: number, count = 1): DirtyRegion[] {
    return this.execute(new InsertMeasuresCommand(at, count));
  }
  /**
   * The caret after an entry: the next event — or, at the end of the score,
   * the first event of a measure appended so the writing flows (the user,
   * 2026-11-05: a note entered at the end makes a new measure). `grew` says
   * a measure was added, for the caller to re-render; a voice that merely
   * ends before the last measure is left where it is.
   */
  advanceAfterEntry(pos: CaretPosition): { caret: CaretPosition; grew: boolean } {
    const plan = planAdvance(this.index, this.score, pos);
    if (plan.grow) this.insertMeasures(this.score.measures.length, 1);
    return { caret: plan.caret, grew: plan.grow };
  }
  deleteMeasures(at: number, count = 1): DirtyRegion[] {
    return this.execute(new DeleteMeasuresCommand(at, count));
  }
  duplicateMeasures(at: number, count = 1): DirtyRegion[] {
    return this.execute(new DuplicateMeasuresCommand(at, count));
  }
  toggleRepeat(from: number, to: number): DirtyRegion[] {
    const cmd = new ToggleRepeatCommand(from, to);
    const dirty = this.execute(cmd);
    this.replacedBarline = cmd.replaced;
    return dirty;
  }
  /** End-repeat barline toggle on one measure; returns whether it is ON. */
  toggleEndRepeat(measureIndex: number): boolean {
    const cmd = new ToggleEndRepeatCommand(measureIndex);
    this.execute(cmd);
    this.replacedBarline = cmd.replaced;
    return cmd.on;
  }
  /** The barline the last end-repeat toggle took the place of, if any ("dbl", "end"). */
  replacedBarline: string | undefined = undefined;
  /** The barline key: the measure's right barline, single → double → final → single. Says what it left. */
  cycleBarline(measureIndex: number): "dbl" | "end" | null {
    const cmd = new CycleBarlineCommand(measureIndex);
    this.execute(cmd);
    return cmd.made;
  }
  /** Hide or show rests (rest ↔ space), several as one; says which it did. */
  toggleSpace(ids: string[]): "hidden" | "shown" {
    const cmd = new ToggleSpaceCommand(ids);
    this.execute(cmd);
    return cmd.made!;
  }
  /** A tuplet's number hidden or shown, from any note of it; several tuplets as one. Says which it did, and for how many. */
  tupletNumber(ids: string[]): { made: "hidden" | "shown"; count: number } {
    const cmd = new (rare().TupletNumberCommand)(ids);
    this.execute(cmd);
    return { made: cmd.made!, count: cmd.count };
  }
  /** One fingering of a note's stack rewritten in place (the last one with that text). */
  changeFing(targetId: string, from: string, to: string): DirtyRegion[] {
    return this.execute(new ChangeFingCommand(targetId, from, to));
  }
  /**
   * The short-measure toggle on one measure: cut to a pickup (the rests all
   * voices share at its start) or a short close (those at its end), or — a
   * short measure — filled out again. Says which it made. `keepId`: the
   * caret's event — a rest at the measure's edge that the print has, and
   * the cut leaves (core's ShortMeasureCommand).
   */
  toggleShortMeasure(measureIndex: number, keepId?: string): "pickup" | "close" | "full" {
    const cmd = new (rare().ShortMeasureCommand)(measureIndex, (staffN) => meterCapacity(this.contexts[measureIndex]?.get(staffN)?.meter ?? {}) || frac(4, 4), keepId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** Adds a voice (layer) to the staff from a measure onward; returns n. */
  addVoice(staffN: number, from = 0): number {
    const cmd = new AddVoiceCommand(staffN, from);
    this.execute(cmd);
    return cmd.layerN;
  }
  removeVoice(staffN: number, layerN: number, from = 0): DirtyRegion[] {
    return this.execute(new RemoveVoiceCommand(staffN, layerN, from));
  }
  /** Adds a staff below the existing ones; returns its number. */
  addStaff(): number {
    const cmd = new (rare().AddStaffCommand)();
    this.execute(cmd);
    return cmd.staffN;
  }
  removeStaff(staffN: number): DirtyRegion[] {
    return this.execute(new (rare().RemoveStaffCommand)(staffN));
  }
  get staffCount(): number {
    return this.index.stavesPerMeasure.get(0)?.length ?? 0;
  }

  /** Overwrite-mode entry at the event; returns the entered event's id. */
  enterEvent(targetId: string, spec: EntrySpec, spelled = false): string | null {
    const ref = this.index.byId.get(targetId);
    const capacity = (ref && meterCapacity(this.contexts[ref.measureIndex]?.get(ref.staffN)?.meter ?? {})) || frac(4, 4);
    const cmd = new ReplaceEntryCommand(targetId, spec, capacity);
    // Rhythm edits unbeam their measure first (UnbeamThen): entry never
    // fights beam boundaries, no broken beams survive — alt+b re-beams.
    this.execute(new UnbeamThen(cmd, measuresOf(this.score, this.index, [targetId])));
    // `spelled`: the accidental is the app's own spelling of a played key (spellMidi), not a sign someone pressed
    if (spelled && spec.kind === "note" && spec.accid && cmd.enteredId) this.ownAccidentals.set(cmd.enteredId, spec.accid);
    return cmd.enteredId;
  }
  /**
   * Respell one note — or, with `noteId`, one note of a chord — under its
   * other name, the same key (G♯ ↔ A♭). Says what it did: "A♭4 → G♯4".
   */
  respell(eventId: string, noteId?: string): string {
    const cmd = new RespellCommand(eventId, noteId);
    this.execute(cmd);
    return cmd.said;
  }
  /**
   * The octave a letter typed ONTO a note or a chord goes in: the first one
   * where it stands above the event's top note, so a chord is typed from its
   * bass upward — c, E, G is C E G (the guide's own example; until
   * 2026-11-27 the letter went to the octave nearest the pitch before the
   * caret, either side, and the G landed under the C). Null when the event
   * has no pitch to stand on.
   */
  octaveAbove(eventId: string, pname: string): number | null {
    const PN = ["c", "d", "e", "f", "g", "a", "b"];
    const ref = this.index.byId.get(eventId);
    const notes = ref?.tag === "chord" ? this.chordNotes(eventId).map((n) => ({ pname: n.pname, oct: Number(n.oct) })) : ref?.tag === "note" ? [this.pitchOf(eventId)].filter((n): n is NonNullable<typeof n> => n !== null) : [];
    const at = PN.indexOf(pname);
    if (notes.length === 0 || at < 0) return null;
    const top = Math.max(...notes.map((n) => n.oct * 7 + PN.indexOf(n.pname)));
    return Math.floor((top - at) / 7) + 1;
  }
  /** Returns the resulting chord's id (promotion assigns a new one). */
  addChordNote(targetId: string, pname: string, oct: number, accid?: string, spelled = false): string | null {
    const cmd = new AddChordNoteCommand(targetId, pname, oct, accid);
    this.execute(cmd);
    if (spelled && accid && cmd.resultId) {
      const added = chordNotes(this.score, this.index, cmd.resultId).find((n) => n.pname === pname && n.oct === String(oct));
      if (added?.id) this.ownAccidentals.set(added.id, accid);
    }
    return cmd.resultId;
  }
  toggleTie(targetId: string): DirtyRegion[] {
    return this.execute(new ToggleTieCommand(targetId));
  }
  toggleSlur(startId: string, endId: string): DirtyRegion[] {
    return this.execute(new ToggleSlurCommand(startId, endId));
  }
  tieChain(ids: string[]): DirtyRegion[] {
    return this.execute(new ChainTieCommand(ids));
  }
  toggleArtic(ids: string[], artic: string): DirtyRegion[] {
    return this.execute(new ToggleArticCommand(ids, artic));
  }
  toggleDynam(targetId: string, value: string): DirtyRegion[] {
    return this.execute(new ToggleDynamCommand(targetId, value));
  }
  /**
   * Does a hairpin, or a pedal, already run from one event to another? The
   * span keys ask before they trim a selection's rests away: a span of the
   * moment may START or END on a rest (the note that was there deleted), and
   * its key has to reach it there to take it off.
   */
  spanStands(tag: "hairpin" | "pedal", startId: string, endId: string): boolean {
    const a = this.index.byId.get(startId);
    const b = this.index.byId.get(endId);
    const mA = a && this.score.measures[a.measureIndex];
    const mB = b && this.score.measures[b.measureIndex];
    if (!mA || !mB) return false;
    const on = (m: CoreElement, id: string, test: (c: CoreElement) => boolean) => childElements(m).some((c) => c.tag === tag && c.attrs["startid"] === `#${id}` && test(c));
    // a pedal stands when its start has a Ped. and its end a release — a change (`bounce`) is both at once
    return tag === "hairpin" ? on(mA, startId, (c) => c.attrs["endid"] === `#${endId}`) : on(mA, startId, (c) => c.attrs["dir"] === "down" || c.attrs["dir"] === "bounce") && on(mB, endId, (c) => c.attrs["dir"] === "up" || c.attrs["dir"] === "bounce");
  }
  /** The dynamics grid's write: the event's one dynamic becomes `value` — or goes, when it is that already. */
  setDynam(targetId: string, value: string): "set" | "changed" | "removed" {
    const cmd = new SetDynamCommand(targetId, value);
    this.execute(cmd);
    return cmd.made!;
  }
  /** The dynamic an event carries (the first, should a file have given it two), or null. */
  dynamAt(targetId: string): string | null {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    const el = measure && childElements(measure).find((c) => c.tag === "dynam" && c.attrs["startid"] === `#${targetId}`);
    const text = el?.children[0];
    return typeof text === "string" ? text : null;
  }
  /**
   * The dot key on an already-entered note/rest: none → one → two → three →
   * none, by re-entering it in place (the overwrite machinery
   * consumes/releases the duration difference). The SECOND dot and the THIRD
   * (2026-12-02: Concone prints three, in three lessons) are added only when
   * their time comes out of rests that follow — where a note follows, or the
   * barline, or the dot would cross a beam or a tuplet, the key takes the
   * dots off, as it did when it only toggled: pressing it to un-dot a note
   * must not cost the note beside it, and the key is never stuck on a dot.
   * Returns the event id and the dots it has now, or throws.
   * (Until 2026-11-26 it toggled 0 ↔ 1; the guide said a second press adds
   * a second dot, and the Album campaign wrote no. 17's double dots as ties.)
   */
  toggleDot(targetId: string): { id: string | null; dots: number } {
    const ref = this.index.byId.get(targetId);
    if (!ref || (ref.tag !== "note" && ref.tag !== "rest" && ref.tag !== "chord")) {
      throw new Error("dot applies to a note, rest, or chord");
    }
    const measure = this.score.measures[ref.measureIndex];
    const el = measure && findAll(measure, ref.tag).find((e) => e.attrs["xml:id"] === targetId);
    if (!el || !el.attrs["dur"]) throw new Error("dot target has no written duration");
    const dur = el.attrs["dur"];
    // In-place duration change: the element (and chord children) keep their
    // ids, so the caret and lastEntered stay valid without re-pointing.
    const set = (dots: number): void => {
      this.execute(new UnbeamThen(new ChangeDurationCommand(targetId, dur, dots, this.capacityAt(targetId)), measuresOf(this.score, this.index, [targetId])));
    };
    const now = Number(el.attrs["dots"] ?? "0");
    if ((now === 1 || now === 2) && this.restsFollow(targetId, dur, now === 1 ? 4 : 8)) {
      try {
        set(now + 1);
        return { id: targetId, dots: now + 1 };
      } catch {
        // no room for the next dot: fall through and take the dots off
      }
    }
    const dots = now === 0 ? 1 : 0;
    set(dots);
    return { id: targetId, dots };
  }

  /** Is the time one more dot needs — a quarter of the plain value for the second, an eighth for the third — rests, right after the event in its layer? */
  private restsFollow(targetId: string, dur: string, part: 4 | 8): boolean {
    const ref = this.index.byId.get(targetId);
    const plain = eventDuration({ tag: "note", attrs: { dur }, children: [] });
    const measure = ref && this.score.measures[ref.measureIndex];
    if (!ref || !plain || !measure) return false;
    const need = fMul(plain, frac(1, part));
    const events = this.index.eventsAt(ref.measureIndex, ref.staffN, ref.layerN);
    let have = frac(0, 1);
    for (let i = ref.eventIndex + 1; i < events.length && fCmp(have, need) < 0; i++) {
      const rest = [...findAll(measure, "rest"), ...findAll(measure, "space")].find((e) => e.attrs["xml:id"] === events[i]); // shown or hidden
      const length = rest && eventDuration(rest);
      if (!length) return false; // a note, a chord, a measure rest: not ours to take
      have = fAdd(have, length);
    }
    return fCmp(have, need) >= 0;
  }

  /**
   * Halve or double the written duration in place (direction +1 = longer,
   * -1 = shorter) — same consume/release mechanics as the dot toggle. The
   * DOT IS CLEARED: a new base value starts plain, and carrying the dot
   * over surprised users (re-dot with the dot key if wanted). Returns the
   * resulting duration for entry-state sync.
   */
  changeDurationStep(targetId: string, direction: 1 | -1): { dur: string; dots: number } {
    const ref = this.index.byId.get(targetId);
    if (!ref || (ref.tag !== "note" && ref.tag !== "rest" && ref.tag !== "chord")) {
      throw new Error("duration applies to a note, rest, or chord");
    }
    const measure = this.score.measures[ref.measureIndex];
    const el = measure && findAll(measure, ref.tag).find((e) => e.attrs["xml:id"] === targetId);
    if (!el || !el.attrs["dur"]) throw new Error("target has no written duration");
    const order = ["breve", "1", "2", "4", "8", "16", "32", "64", "128"];
    const at = order.indexOf(el.attrs["dur"]);
    if (at < 0) throw new Error(`unknown duration ${el.attrs["dur"]}`);
    const next = order[at - direction];
    if (!next) throw new Error(direction > 0 ? "already the longest duration" : "already the shortest duration");
    this.execute(new UnbeamThen(new ChangeDurationCommand(targetId, next, 0, this.capacityAt(targetId)), measuresOf(this.score, this.index, [targetId])));
    return { dur: next, dots: 0 };
  }

  /** Change/add clef, key signature, or meter at a measure (validated). */
  changeContext(measureIndex: number, spec: ContextChangeSpec): void {
    const plan = planContextChange(this.score, this.contexts, measureIndex, spec);
    if (!plan.ok) throw new Error(plan.reason);
    this.execute(new ChangeContextCommand(measureIndex, spec));
  }

  /** The accidental of the event's trill, mordent or turn: the next step of its cycle, in words. */
  cycleOrnamentAccid(targetId: string): string {
    const cmd = new (rare().OrnamentAccidCycleCommand)(targetId);
    this.execute(cmd);
    return cmd.said;
  }
  /** A fermata over the barline, asked for on a voice's last event of its measure. */
  barlineFermata(targetId: string): "set" | "removed" {
    const cmd = new (rare().BarlineFermataCommand)(targetId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** The bracket beside a chord: whole, each pair of neighbours, none — where it stands, in words. */
  cycleBracket(targetId: string): string {
    const cmd = new (rare().BracketCycleCommand)(targetId);
    this.execute(cmd);
    return cmd.said;
  }
  /**
   * The barline key's one cycle (the user, 2026-11-27: "cycle between the options"): the measure's own — double,
   * final — then, with `eventId` an event past the measure's first, a barline inside the measure before it —
   * double, final — then none. `inside` says why it went no further, where no barline can stand there.
   */
  cycleBarlines(measureIndex: number, eventId: string | null): { where: "measure" | "inside"; form: "dbl" | "end" | null; inside: string | null } {
    // The measure's own barline needs nothing of the part of core that loads after startup (rare.ts) — only a
    // barline INSIDE the measure does: the key as it was before the Album never waits for a chunk.
    if (eventId === null) return { where: "measure", form: this.cycleBarline(measureIndex), inside: null };
    const cmd = new (rare().CycleBarlinesCommand)(measureIndex, eventId);
    this.execute(cmd);
    return { ...cmd.made, inside: cmd.inside };
  }
  /** A line from note to note (a `<gliss>`): none → solid → dotted → wavy → none. Either order; it runs from the note that comes first. */
  cycleLine(aId: string, bId: string): "solid" | "dotted" | "wavy" | null {
    const cmd = new (rare().CycleLineCommand)(aId, bId);
    this.execute(cmd);
    return cmd.made;
  }
  /** Editorial parentheses on the event's written accidentals, else its dynamic; what it did, in words. */
  toggleEnclose(targetId: string): string {
    const cmd = new (rare().ToggleEncloseCommand)(targetId);
    this.execute(cmd);
    return cmd.said;
  }
  /**
   * An editorial hairpin (the user, 2026-11-27: "we can use the classical lform=\"dashed\""): the hairpin that
   * stands on these two ends is drawn dashed, or solid again. The print has such a hairpin in parentheses, which
   * the engraver does not draw; a dashed one is the other sign for the same thing.
   */
  editorialHairpin(startId: string, endId: string): "dashed" | "solid" {
    const cmd = new (rare().EditorialHairpinCommand)(startId, endId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** A tie between two voices: a `<tie>` from the note that comes first to the one of its pitch in the other voice. */
  toggleVoiceTie(aId: string, bId: string): "tied" | "untied" {
    const cmd = new (rare().ToggleVoiceTieCommand)(aId, bId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** One arpeggio through events of several voices or staves that start together. */
  toggleArpegAcross(ids: string[]): "set" | "removed" {
    const cmd = new (rare().ToggleArpegAcrossCommand)(ids);
    this.execute(cmd);
    return cmd.made!;
  }

  /**
   * Cross-staff (the user, 2026-11-27: a selection across two staves and the
   * auto-beam key; nothing moves): the notes of `anchorId`'s voice, from it
   * as far as `otherId` — a note of another staff — reaches in time, are
   * drawn on that staff and beamed; all drawn there already, they come home.
   */
  crossStaff(anchorId: string, otherId: string): { made: "across" | "home"; count: number; rests: number; staffN: number } {
    const run = rare().crossStaffRun(this.score, this.index, anchorId, otherId);
    if (!run) throw new Error("select from a note of one staff to a note of the other");
    const cmd = new (rare().CrossStaffCommand)(run.ids, run.staffN, run.rests);
    this.execute(cmd);
    return { made: cmd.made!, count: run.ids.length, rests: run.rests.length, staffN: run.staffN };
  }

  /**
   * The clef FROM an event on, inside its measure (the user, 2026-11-27:
   * the clef select puts the clef where the caret is). Asked for the clef
   * already in force before it, the clef written there is taken away.
   */
  clefFrom(eventId: string, clef: ClefSpec): "set" | "changed" | "removed" {
    const cmd = new (rare().InlineClefCommand)(eventId, clef);
    this.execute(cmd);
    return cmd.made!;
  }
  /**
   * The clef AFTER the piece's last note, before the last barline (the
   * user, 2026-12-05: "mainly … when we have a da capo or a da segno") —
   * the clef the music goes back to. Asked for the clef the last note is
   * under, the clef written there is taken away.
   */
  clefAfterLast(measureIndex: number, staffN: number, clef: ClefSpec): "set" | "changed" | "removed" {
    const cmd = new (rare().EndClefCommand)(measureIndex, staffN, clef);
    this.execute(cmd);
    return cmd.made!;
  }
  /** The clef a reader is under at an event — its measure's, or one written before it in its voice. */
  clefAt(eventId: string): ClefContext | null {
    return clefInForce(this.score, this.contexts, this.index, eventId);
  }

  private capacityAt(targetId: string) {
    const ref = this.index.byId.get(targetId);
    return (ref && meterCapacity(this.contexts[ref.measureIndex]?.get(ref.staffN)?.meter ?? {})) || frac(4, 4);
  }
  cycleDynam(targetId: string, cycle?: string[]): DirtyRegion[] {
    return this.execute(new CycleDynamCommand(targetId, cycle));
  }
  cycleHairpin(startId: string, endId: string): DirtyRegion[] {
    return this.execute(new CycleHairpinCommand(startId, endId));
  }
  toggleMark(targetId: string, kind: MarkKind): DirtyRegion[] {
    return this.execute(new ToggleMarkCommand(targetId, kind));
  }
  cycleOrnament(targetId: string): DirtyRegion[] {
    return this.execute(new OrnamentCycleCommand(targetId));
  }
  toggleGrace(firstId: string, secondId: string): DirtyRegion[] {
    return this.execute(new ToggleGraceCommand(firstId, secondId));
  }
  togglePedal(startId: string, endId: string): DirtyRegion[] {
    return this.execute(new TogglePedalCommand(startId, endId));
  }
  /** A direction's dashed line ("cresc. - - -") from the note its words stand on to a later note: set, moved to another end, or — the same ends again — removed. */
  dirExtender(startId: string, endId: string): "set" | "moved" | "removed" {
    const cmd = new (rare().DirExtenderCommand)(startId, endId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** One note of a chord by an octave, the others where they are; the note keeps its sound (its accidental is written where the new octave has none). */
  chordNoteOctave(chordId: string, noteId: string, octaves: number): DirtyRegion[] {
    return this.execute(new (rare().ChordNoteOctaveCommand)(chordId, noteId, octaves));
  }
  /** One note of a chord drawn on the other staff of the brace, or back with its chord; the staff it is drawn on now. */
  chordNoteStaff(chordId: string, noteId: string): { made: "across" | "home"; staffN: number } {
    const cmd = new (rare().ChordNoteStaffCommand)(chordId, noteId);
    this.execute(cmd);
    return { made: cmd.made!, staffN: cmd.staffN };
  }
  /** The second of two neighbouring notes as a small note AFTER the first (a trill's close): plain → slashed → a note again. */
  afterGrace(firstId: string, secondId: string): "plain" | "slashed" | "note" {
    const cmd = new (rare().AfterGraceCommand)(firstId, secondId);
    this.execute(cmd);
    return cmd.made!;
  }
  /** The note's fingerings in a row ("131" over an ornament) ↔ stacked one above the other. Says which it left. */
  fingerRow(targetId: string): "row" | "stack" {
    const cmd = new (rare().FingerRowCommand)(targetId);
    this.execute(cmd);
    return cmd.made!;
  }
  /**
   * The grid's write for a hairpin under ONE event: a crescendo, a decrescendo or a swell from the event to where
   * it ends — the event's one becomes `form`, or goes when it is that already.
   */
  hairpinAlone(targetId: string, form: "cres" | "dim" | "swell"): "set" | "changed" | "removed" {
    const cmd = new (rare().HairpinAloneCommand)(targetId, form);
    this.execute(cmd);
    return cmd.made!;
  }
  /**
   * The hairpin that starts ("from") or ends ("to") on an event: that end INSIDE the event — at its middle, then,
   * the same again, at each beat inside it, then back on it. Says where it left the end (`beat` null: on the
   * note), and where the same again would put it.
   */
  hairpinMid(targetId: string, end: "from" | "to"): { beat: string | null; middle: boolean; next: string | null } {
    const cmd = new (rare().HairpinMidCommand)(targetId, end);
    this.execute(cmd);
    return cmd.made!;
  }
  /** Whether a hairpin starts ("from") or ends ("to") inside an event (the grid marks it). A reading: it waits for no chunk. */
  hairpinMidAt(targetId: string, end: "from" | "to"): boolean {
    const ref = this.index.byId.get(targetId);
    return !!ref && !!hairpinInsideAt(this.score, ref, end);
  }
  /** The hairpin an event carries alone, if any (the grid marks it). A reading: it waits for no chunk. */
  hairpinAloneAt(targetId: string): "cres" | "dim" | "swell" | null {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    return (measure && hairpinAloneOf(measure, targetId)?.form) ?? null;
  }
  /**
   * A slur or a tie open at one end, on one note: out to its measure's barline → in from the barline → none
   * (the arcs at a repeat and at an ending). Says what the note carries now.
   */
  openArc(targetId: string, kind: "slur" | "tie"): "out" | "in" | null {
    const cmd = new (rare().OpenArcCommand)(targetId, kind);
    this.execute(cmd);
    return cmd.made;
  }
  /** The pedal key on one event: its sign there — Ped. ("down") → ✱Ped. ("bounce") → ✱ ("up") → none. Says what it left. */
  pedalSign(targetId: string): "down" | "bounce" | "up" | null {
    const cmd = new (rare().PedalSignCommand)(targetId);
    this.execute(cmd);
    return cmd.made;
  }
  /** Simile slash: one beat (the meter's unit) becomes a <beatRpt/>. */
  simile(targetId: string): DirtyRegion[] {
    const ref = this.index.byId.get(targetId);
    const meter = (ref && this.contexts[ref.measureIndex]?.get(ref.staffN)?.meter) ?? {};
    const unit = meter.unit ?? "4";
    const capacity = meterCapacity(meter) || frac(4, 4);
    return this.execute(new (rare().BeatRepeatCommand)(targetId, frac(1, Number(unit)), unit, capacity));
  }
  measureRepeat(caret: CaretPosition): DirtyRegion[] {
    return this.execute(new (rare().MeasureRepeatCycleCommand)(caret.measureIndex, caret.staffN, caret.layerN));
  }
  /** The words of one kind at an event — a direction or a tempo word — or "". */
  wordsAt(targetId: string, kind: WordsKind): string {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    return measure ? wordsAt(measure, targetId, kind) : "";
  }
  harmAt(targetId: string, kind: HarmKind): string {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    return measure ? harmTextAt(measure, targetId, kind) : "";
  }
  /** Verse-1 syllable at the event (chords anchor on their first note). */
  sylAt(targetId: string): SylValue | null {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    return measure ? sylAt(measure, targetId) : null;
  }
  setSyl(targetId: string, value: SylValue): DirtyRegion[] {
    return this.execute(new SetSylCommand(targetId, value));
  }
  /** Cycle the staff-group symbol over a range: none → brace → bracket. */
  cycleStaffGroup(staffFrom: number, staffTo: number): StaffGroupState {
    const cmd = new CycleStaffGroupCommand(staffFrom, staffTo);
    this.execute(cmd);
    return cmd.result;
  }

  /** Rhythm edit: unbeams its measure first, like entry. */
  /**
   * The tuplet key. Three or six events: a triplet or a sextuplet of them.
   * ONE event: a triplet that fills its own time, the event its first
   * member — `member` is then the members' written value, for the input's
   * length (null otherwise). Inside a tuplet: the unwrap, or the fold.
   */
  toggleTuplet(ids: string[]): { member: string | null } {
    const outside = ids.length === 1 && !this.inTuplet(ids[0]!);
    this.execute(new UnbeamThen(new (rare().TupletCommand)(ids), measuresOf(this.score, this.index, ids)));
    if (!outside || !this.inTuplet(ids[0]!)) return { member: null };
    return { member: this.elementOf(ids[0]!)?.attrs["dur"] ?? null };
  }
  private elementOf(id: string): CoreElement | undefined {
    const ref = this.index.byId.get(id);
    const measure = ref && this.score.measures[ref.measureIndex];
    return measure ? findAll(measure, ref.tag).find((e) => e.attrs["xml:id"] === id) : undefined;
  }
  private inTuplet(id: string): boolean {
    const ref = this.index.byId.get(id);
    const measure = ref && this.score.measures[ref.measureIndex];
    return !!measure && findAll(measure, "tuplet").some((t) => findAll(t, ref.tag).some((e) => e.attrs["xml:id"] === id));
  }
  toggleVolta(from: number, to: number, n: number): DirtyRegion[] {
    return this.execute(new (rare().ToggleVoltaCommand)(from, to, n));
  }
  autoBeam(measureIndexes: number[]): DirtyRegion[] {
    return this.execute(new AutoBeamCommand(measureIndexes));
  }
  /** The notes of a run — one voice, in one measure or over one barline — under ONE beam, whatever the meter's groups; how many, and whether it goes over the barline. */
  joinBeam(ids: string[]): { count: number; over: boolean } {
    const cmd = new (rare().JoinBeamCommand)(ids);
    this.execute(cmd);
    return { count: cmd.count, over: cmd.over };
  }
  /** The beam a note is under, ended before it; the notes left on each side. */
  breakBeam(targetId: string): [number, number] {
    const cmd = new (rare().BreakBeamCommand)(targetId);
    this.execute(cmd);
    return cmd.sides;
  }
  /**
   * A fingering on a note or chord. One that is the note's FIRST goes where the print would put it —
   * below for a keyboard's left hand and for a lower voice, above otherwise (core's `fingSide`); one
   * added to a note that has some takes their side.
   */
  toggleFing(targetId: string, finger: string, additive: boolean): DirtyRegion[] {
    const side = this.fingAt(targetId).length === 0 ? fingSide(this.score, this.index, targetId) : this.fingSideAt(targetId);
    return this.execute(new ToggleFingCommand(targetId, finger, additive, side));
  }
  /** The side the note's fingerings stand on now ("above" when it has none, or none says). */
  private fingSideAt(targetId: string): "above" | "below" {
    const ref = this.index.byId.get(targetId);
    const measure = ref && this.score.measures[ref.measureIndex];
    const fing = measure && childElements(measure).find((c) => c.tag === "fing" && (c.attrs["startid"] ?? "").replace(/^#/, "") === targetId);
    return fing?.attrs["place"] === "below" ? "below" : "above";
  }
  /** The flip key: the note's fingerings — else its fermata, else its dynamic — to the other side of the staff. Says what it did. */
  /**
   * The flip key: one thing of the event that takes a side of the staff changes sides. `kind` says which — the
   * grid's pick; without it, the first there is. `also`: the rest of a selection, whose stems turn with it.
   * `part`: one finger of a stack by itself. Says what it did.
   */
  flipPlace(targetId: string, kind?: FlipKind, also: readonly string[] = [], part?: number): string {
    const cmd = new (rare().FlipPlaceCommand)(targetId, kind, also, part);
    this.execute(cmd);
    return cmd.said;
  }
  /** Everything of an event that takes a side of the staff, in the order the flip key offers it (the grid's cells). */
  flippable(targetId: string): Flippable[] {
    return rare().flippableAt(this.score, this.index, targetId);
  }
  /** Breath mark → caesura → none, after the note. Says what the note carries now. */
  cycleBreath(targetId: string): "breath" | "caesura" | null {
    const cmd = new (rare().BreathCycleCommand)(targetId);
    this.execute(cmd);
    return cmd.made;
  }
  /** The fing texts at an event ("3", "3-1", …) — for the finger-change keys. */
  fingAt(targetId: string): string[] {
    const ref = this.index.byId.get(targetId);
    const measure = ref ? this.score.measures[ref.measureIndex] : undefined;
    return measure ? fingTextsAt(measure, targetId) : [];
  }
  /** The notation facts a performance interprets: ties and marks (notated ids). */
  notationFacts(): NotationFacts {
    return notationFacts(this.score, this.index);
  }
  /** Pitched-event sequences of a block, one per (staff, layer) voice. */
  blockPitchEvents(block: BlockSelection): PitchEvent[][] {
    return collectPitchEvents(this.score, this.index, block.measureFrom, block.measureTo, block.staffFrom, block.staffTo);
  }
  setPitches(targets: PitchEvent[], label: string): DirtyRegion[] {
    return this.execute(new SetPitchesCommand(targets, label));
  }
  /** meiHead > fileDesc > titleStmt > title text ("" when absent). */
  title(): string {
    let el: CoreElement | undefined = this.root;
    for (const tag of ["meiHead", "fileDesc", "titleStmt", "title"]) {
      el = el ? childElements(el).find((c) => c.tag === tag) : undefined;
    }
    return el ? el.children.filter((c): c is string => typeof c === "string").join("") : "";
  }
  /** The subtitle: the title statement's `<title type="subordinate">`, "" when the file has none. */
  subtitle(): string {
    let el: CoreElement | undefined = this.root;
    for (const tag of ["meiHead", "fileDesc", "titleStmt"]) el = el ? childElements(el).find((c) => c.tag === tag) : undefined;
    const sub = el ? childElements(el).find((c) => c.tag === "title" && c.attrs["type"] === "subordinate") : undefined;
    return sub ? sub.children.filter((c): c is string => typeof c === "string").join("") : "";
  }
  /** The composer line the page's header prints at the right ("" when the file has none). */
  composer(): string {
    return composerOf(this.root);
  }
  /** The dedication the header prints under the title and the subtitle ("" when the file has none). */
  dedication(): string {
    return dedicationOf(this.root);
  }
  /** The footnote the first page prints at its foot ("" when the file has none, or a page footer of another make). */
  footnote(): string {
    return footnoteOf(this.score.scoreDef);
  }
  /**
   * The composer, the footnote and the dedication (undefined leaves one as it is, "" takes it away) — and, with a
   * `title`, the title and the subtitle too, all as ONE undo step: the title box writes its five texts together.
   */
  setScoreText(composer: string | undefined, footnote: string | undefined, title?: { text: string; subtitle?: string }, dedication?: string): DirtyRegion[] {
    return this.execute(new (rare().SetScoreTextCommand)(this.root, composer, footnote, title ? new SetTitleCommand(this.root, title.text, title.subtitle) : null, dedication));
  }
  /** The title, and — when given — the subtitle the page view prints under it ("" takes the subtitle away). One undo step. */
  setTitle(text: string, subtitle?: string): DirtyRegion[] {
    return this.execute(new SetTitleCommand(this.root, text, subtitle));
  }
  /**
   * The tempo change an event carries — a tempo that changes inside the piece — or null. A reading: the header
   * asks it at every render, and it waits for no chunk.
   */
  tempoAt(eventId: string): TempoMark | null {
    const ref = this.index.byId.get(eventId);
    const measure = ref && this.score.measures[ref.measureIndex];
    const el = measure && childElements(measure).find((c) => c.tag === "tempo" && c.attrs["startid"] === `#${eventId}`);
    const mark = el ? tempoMarkOf(el) : null;
    // a speed with no mark drawn beside it is played and not printed: "(72)"
    return mark && markAt(el!) < 0 ? { ...mark, hidden: true } : mark;
  }
  /**
   * A tempo change at an event (the "+" beside the tempo button): a metronome mark printed there — after the
   * event's tempo words, when it has some — with the speed that plays from that measure on. `null` takes it away.
   */
  setTempoAt(eventId: string, mark: TempoMark | null): "set" | "changed" | "removed" {
    const cmd = new (rare().SetTempoAtCommand)(eventId, mark);
    this.execute(cmd);
    return cmd.made!;
  }
  /** The score's metronome mark as the print gives it: its number and its note value (a quarter where the score names none). */
  tempoMark(): TempoMark | null {
    return tempoMarkOf(this.score.scoreDef);
  }
  /** scoreDef @midi.bpm — the score's own tempo (null when unset;
   * Verovio then plays at its 120 bpm default). */
  tempo(): number | null {
    const n = Number(this.score.scoreDef.attrs["midi.bpm"]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  setTempo(bpm: number | null, unit?: TempoUnit): DirtyRegion[] {
    return this.execute(new SetTempoCommand(bpm, unit));
  }
  /** Identity of the top undo command — compare against a saved mark to
   * know whether the document changed since the last save. */
  get editMark(): unknown {
    return this.stack.top;
  }
  mergeWithNext(targetId: string): DirtyRegion[] {
    return this.execute(new UnbeamThen(new MergeEventsCommand(targetId, this.capacityAt(targetId)), measuresOf(this.score, this.index, [targetId])));
  }
  splitInHalf(targetId: string): DirtyRegion[] {
    return this.execute(new UnbeamThen(new SplitEventCommand(targetId, this.capacityAt(targetId)), measuresOf(this.score, this.index, [targetId])));
  }

  /** Pitch of the nearest note at or before the position (octave guessing). */
  pitchNear(pos: CaretPosition): { pname: string; oct: number } | null {
    for (let m = pos.measureIndex; m >= 0; m--) {
      const events = this.index.eventsAt(m, pos.staffN, pos.layerN);
      const start = m === pos.measureIndex ? Math.min(pos.eventIndex, events.length - 1) : events.length - 1;
      for (let i = start; i >= 0; i--) {
        const id = events[i];
        const ref = id ? this.index.byId.get(id) : undefined;
        if (!ref || (ref.tag !== "note" && ref.tag !== "chord")) continue;
        const measure = this.score.measures[m];
        const el = measure && findAll(measure, ref.tag).find((e) => e.attrs["xml:id"] === id);
        const note = el && (el.tag === "note" ? el : findAll(el, "note")[0]);
        if (note?.attrs["pname"] && note.attrs["oct"]) return { pname: note.attrs["pname"], oct: Number(note.attrs["oct"]) };
      }
    }
    return null;
  }

  /**
   * The score element with the document tempo engraved: a synthesized
   * <tempo> marking (♩ = bpm) over the first measure, since @midi.bpm on
   * the scoreDef is playback metadata Verovio never draws. Copy-on-write
   * along the path to that measure — the document tree is only read.
   */
  private scoreElForRendering(): CoreElement {
    const bpm = this.tempo();
    if (bpm === null) return this.score.scoreEl;
    // The print's own unit where the score names one (@mm, @mm.unit): a half, an eighth, a dotted quarter —
    // drawn with the music font's metronome notes. A plain quarter is the ♩ it always was.
    const said = this.tempoMark();
    const text: CoreElement["children"] = said && !(said.unit.dur === "4" && said.unit.dots === 0)
      ? [{ tag: "rend", attrs: { fontfam: "smufl" }, children: [`${METRONOME_NOTE[said.unit.dur]}${said.unit.dots ? METRONOME_DOT : ""}`] }, ` = ${tempoMarkText({ value: said.value, unit: { dur: "4", dots: 0 } })}`]
      : [`♩ = ${bpm}`];
    const mark: CoreElement = { tag: "tempo", attrs: { tstamp: "1", place: "above", staff: "1", "midi.bpm": String(bpm) }, children: text };
    const inject = (el: CoreElement): CoreElement | null => {
      if (el.tag === "measure") return { ...el, children: [...el.children, mark] };
      for (let i = 0; i < el.children.length; i++) {
        const c = el.children[i];
        if (typeof c === "string" || c === undefined) continue;
        const replaced = inject(c);
        if (replaced) {
          const children = [...el.children];
          children[i] = replaced;
          return { ...el, children };
        }
      }
      return null;
    };
    return inject(this.score.scoreEl) ?? this.score.scoreEl;
  }

  /**
   * Serialize the CURRENT document (edits included) as a standalone MEI file
   * for the page view: initial scoreDef plus the flow (interleaved defs and
   * measures) in order. Header metadata is not carried over (Phase 4).
   */
  serializeForPageView(ossias = false): string {
    // Serialize the REAL score element — flattening score.items into a bare
    // section dropped structural containers like <ending> (volta brackets
    // never reached the page view). meiHead rides along: Verovio's page
    // header (title, composer) is generated from it.
    const head = childElements(this.root).find((c) => c.tag === "meiHead");
    // drawn with every voice carrying its staff's clef changes (core's clefs.ts), as a tile is — and, for the
    // PAGE (`ossias`), with its ossias as the file has them (2026-12-02: Verovio draws that form whole, the
    // alternative as a small staff above; until then the page showed the main text alone). What is played and
    // what a plugin exports (`ctx.document.mei()`) are the main text, as they were.
    const text = (): string =>
      [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">`,
        ...(head ? [serialize(head)] : []),
        `<music><body><mdiv>`,
        serialize(this.scoreElForRendering()),
        `</mdiv></body></music>`,
        `</mei>`,
      ].join("\n");
    // …and with what a `<staffDef>` between measures changes said in a form the engraver reads (core's
    // `withLooseStaffDefs`, 2026-12-06): Verovio ignores one, so the page drew on in the old clef where the
    // tiles, which carry the resolved context, had the new one. All three readers of this text are drawings
    // of the score — the page, playback, an export — so all three get it; a saved file does not.
    return withLooseStaffDefs(this.score, () => withClefCopies(this.score.measures, () => (ossias ? withOssias(this.score, text) : text())));
  }

  /**
   * Playback serialization: when the score carries repeat structure
   * (voltas, plain repeats, one D.S./D.C. jump), the measures are wrapped
   * in segment sections under a synthesized <expansion> so Verovio's
   * timemap follows the true form (`expand` option). Pure — the document
   * tree is only read; it already carries every sounding accidental
   * (@accid.ges, kept in step by every edit), which is what Verovio sounds.
   */
  serializeForPlayback(): { xml: string; expand: string | null } {
    const plan = buildExpansion(this.score);
    if (!plan) return { xml: this.serializeForPageView(), expand: null };
    const scoreEl: CoreElement = { tag: "score", attrs: {}, children: [this.score.scoreDef, plan.section] };
    const xml = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">`,
      `<music><body><mdiv>`,
      serialize(scoreEl),
      `</mdiv></body></music>`,
      `</mei>`,
    ].join("\n");
    return { xml, expand: plan.expandId };
  }

  /**
   * Spell a MIDI note for entry at an event (or, with `joins`, ADDED to it
   * as a chord note): the letter the key reads, with an accidental only
   * where the page needs one — the key signature and the measure's
   * accidentals before the event decide (and, for a note that joins a
   * chord, the chord's own).
   */
  spellMidi(midi: number, atId: string, joins = false): { pname: string; oct: number; accid?: string } {
    const ref = this.index.byId.get(atId);
    if (!ref) return spellMidi(midi, 0, () => 0);
    const fifths = keyFifths(this.contexts[ref.measureIndex]?.get(ref.staffN)?.keysig ?? "0");
    return spellMidi(midi, fifths, alterationsBefore(this.score, this.contexts, ref.measureIndex, ref.staffN, atId, joins));
  }
}
