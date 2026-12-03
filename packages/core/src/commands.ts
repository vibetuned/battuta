/**
 * Command engine: every mutation is a command with apply/revert against the
 * document, reporting the dirty regions (measure × staff) it touched. Undo is
 * a stack of executed commands; one command = one undo step, however many
 * elements it touched (a transposed selection undoes atomically).
 *
 * Revert strategy: commands capture per-target mementos at apply time
 * (attribute snapshots, or the replaced element + its position), so
 * apply-then-revert restores the tree exactly — enforced by property tests.
 */
import { CoreElement, childElements } from "./xml.js";
import { CoreScore } from "./score.js";
import { EventIndex } from "./events.js";
import { MintedIds } from "./ids.js";
import { writtenAccid, setAccid, accidMemento, restoreAccidMemento, type AccidMemento } from "./accidentals.js";

export interface DirtyRegion {
  measureIndex: number;
  staffN: number;
}

export interface CommandContext {
  score: CoreScore;
  index: EventIndex;
}

export interface Command {
  readonly label: string;
  apply(ctx: CommandContext): DirtyRegion[];
  revert(ctx: CommandContext): DirtyRegion[];
  /**
   * The notes (ids) the last apply moved by whole octaves and nothing else.
   * A note moved so keeps the alteration it sounded with, where every other
   * note a command changes reads the page it lands on — the pass over the
   * accidentals asks for this (accidentals.ts; the user, 2026-11-26).
   */
  readonly octaveMoved?: ReadonlySet<string>;
}

/** Locate an element by id inside a measure, with its parent and position. */
function locateById(root: CoreElement, id: string): { el: CoreElement; parent: CoreElement; at: number } | null {
  for (let i = 0; i < root.children.length; i++) {
    const c = root.children[i];
    if (c === undefined || typeof c === "string") continue;
    if (c.attrs["xml:id"] === id) return { el: c, parent: root, at: i };
    const hit = locateById(c, id);
    if (hit) return hit;
  }
  return null;
}

function dirtyFor(ctx: CommandContext, ids: string[]): DirtyRegion[] {
  const seen = new Set<string>();
  const out: DirtyRegion[] = [];
  for (const id of ids) {
    const ref = ctx.index.byId.get(id);
    if (!ref) continue;
    const key = `${ref.measureIndex}/${ref.staffN}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ measureIndex: ref.measureIndex, staffN: ref.staffN });
    }
  }
  return out;
}

export function targetNotes(ctx: CommandContext, id: string): CoreElement[] {
  const ref = ctx.index.byId.get(id);
  if (!ref) return [];
  const measure = ctx.score.measures[ref.measureIndex];
  if (!measure) return [];
  const hit = locateById(measure, id);
  if (!hit) return [];
  if (hit.el.tag === "note") return [hit.el];
  if (hit.el.tag === "chord") return childElements(hit.el).filter((c) => c.tag === "note");
  return [];
}

/* ------------------------------------------------------------------ */

const PNAMES = ["c", "d", "e", "f", "g", "a", "b"] as const;

/** Snapshot-and-set attribute editing shared by the pitch commands. */
abstract class AttrCommand implements Command {
  abstract readonly label: string;
  protected mementos: AccidMemento[] = [];
  constructor(protected readonly ids: string[]) {}

  protected abstract mutate(note: CoreElement): void;

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    for (const id of this.ids) {
      for (const note of targetNotes(ctx, id)) {
        this.mementos.push(accidMemento(note));
        this.mutate(note);
      }
    }
    return dirtyFor(ctx, this.ids);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const m of this.mementos) restoreAccidMemento(m);
    return dirtyFor(ctx, this.ids);
  }
}

/** Diatonic step transpose (pname letter + octave carry). Pitch-only fast path. */
export class TransposeStepCommand extends AttrCommand {
  readonly label: string;
  constructor(ids: string[], private readonly steps: number) {
    super(ids);
    this.label = `transpose ${steps > 0 ? "+" : ""}${steps} step`;
  }
  protected mutate(note: CoreElement): void {
    const pname = note.attrs["pname"];
    const oct = Number(note.attrs["oct"] ?? "4");
    if (!pname) return;
    const at = PNAMES.indexOf(pname as (typeof PNAMES)[number]);
    if (at < 0) return;
    const absolute = oct * 7 + at + this.steps;
    note.attrs["pname"] = PNAMES[((absolute % 7) + 7) % 7]!;
    note.attrs["oct"] = String(Math.floor(absolute / 7));
    // A step move invalidates any explicit accidental; the key signature
    // governs the new pitch until the user sets one again.
    setAccid(note, "accid", undefined);
    setAccid(note, "accid.ges", undefined);
  }
}

export class TransposeOctaveCommand extends AttrCommand {
  readonly label: string;
  /** The notes moved, for the pass over the accidentals: an F that sounded F♯ lands as F♯. */
  readonly octaveMoved = new Set<string>();
  constructor(ids: string[], private readonly octaves: number) {
    super(ids);
    this.label = `transpose ${octaves > 0 ? "+" : ""}${octaves} octave`;
  }
  override apply(ctx: CommandContext): DirtyRegion[] {
    this.octaveMoved.clear();
    return super.apply(ctx);
  }
  protected mutate(note: CoreElement): void {
    if (note.attrs["oct"] !== undefined) {
      note.attrs["oct"] = String(Number(note.attrs["oct"]) + this.octaves);
      const id = note.attrs["xml:id"];
      if (id !== undefined) this.octaveMoved.add(id);
    }
  }
}

/** Set an accidental, or remove it when it is already the requested one. */
export class ToggleAccidentalCommand extends AttrCommand {
  readonly label: string;
  constructor(ids: string[], private readonly accid: "s" | "f" | "n" | "x" | "ff") {
    super(ids);
    this.label = `toggle accidental ${accid}`;
  }
  protected mutate(note: CoreElement): void {
    setAccid(note, "accid", writtenAccid(note) === this.accid ? undefined : this.accid);
    // the written one now says what it sounds; the session's sync writes
    // the gestural one back if taking the accidental away leaves one due
    setAccid(note, "accid.ges", undefined);
  }
}

/** The notes of a chord, in document order — chord children are not in the
 * event index, so pickers resolve them through the chord's own id. */
export function chordNotes(score: CoreScore, index: EventIndex, chordId: string): { id: string; pname: string; oct: string; accid?: string; staff?: string }[] {
  const ref = index.byId.get(chordId);
  if (!ref || ref.tag !== "chord") return [];
  const measure = score.measures[ref.measureIndex];
  const chord = measure && locateById(measure, chordId)?.el;
  if (!chord) return [];
  return childElements(chord)
    .filter((c) => c.tag === "note")
    .map((n) => ({ id: n.attrs["xml:id"] ?? "", pname: n.attrs["pname"] ?? "", oct: n.attrs["oct"] ?? "", ...(writtenAccid(n) ? { accid: writtenAccid(n)! } : {}), ...(n.attrs["staff"] ? { staff: n.attrs["staff"] } : {}) }));
}

/**
 * Toggle an accidental on ONE note of a chord (an all-notes accidental is
 * rarely what's meant — the chord id anchors the lookup because chord
 * children are not indexed events).
 */
export class ChordNoteAccidentalCommand implements Command {
  readonly label: string;
  private memento: AccidMemento | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly chordId: string,
    private readonly noteId: string,
    private readonly accid: "s" | "f" | "n" | "x" | "ff",
  ) {
    this.label = `toggle accidental ${accid} on chord note`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const ref = ctx.index.byId.get(this.chordId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    const chord = measure ? locateById(measure, this.chordId)?.el : undefined;
    if (!ref || !chord || chord.tag !== "chord") throw new Error("chord not found");
    const note = childElements(chord).find((c) => c.tag === "note" && c.attrs["xml:id"] === this.noteId);
    if (!note) throw new Error("note not found in the chord");
    this.memento = accidMemento(note);
    setAccid(note, "accid", writtenAccid(note) === this.accid ? undefined : this.accid);
    setAccid(note, "accid.ges", undefined);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) restoreAccidMemento(this.memento);
    return this.region;
  }
}

/* ------------------------------------------------------------------ */

interface ReplaceMemento {
  measureIndex: number;
  staffN: number;
  parentPath: number[]; // child indices from the measure to the parent
  at: number;
  original: CoreElement;
  /** The rest that took its place — null for a grace note, which is taken away and leaves nothing. */
  replacement: CoreElement | null;
}

function pathTo(root: CoreElement, target: CoreElement): number[] | null {
  if (root === target) return [];
  for (let i = 0; i < root.children.length; i++) {
    const c = root.children[i];
    if (c === undefined || typeof c === "string") continue;
    const sub = pathTo(c, target);
    if (sub) return [i, ...sub];
  }
  return null;
}

function resolvePath(root: CoreElement, path: number[]): CoreElement {
  let el = root;
  for (const i of path) el = el.children[i] as CoreElement;
  return el;
}

/** Replace notes/chords with rests of the same written duration. */
export class DeleteToRestsCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "delete to rests";
  private mementos: ReplaceMemento[] = [];
  constructor(private readonly ids: string[]) {}

  /** The rests that took the events' places, once applied, in the ids' order. */
  get replacedBy(): string[] {
    return this.mementos.flatMap((m) => (m.replacement ? [m.replacement.attrs["xml:id"]!] : []));
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    for (const id of this.ids) {
      const ref = ctx.index.byId.get(id);
      if (!ref || (ref.tag !== "note" && ref.tag !== "chord")) continue;
      const measure = ctx.score.measures[ref.measureIndex];
      if (!measure) continue;
      const hit = locateById(measure, id);
      if (!hit) continue;
      if (hit.el.attrs["grace"]) {
        // A grace note takes no time, so there is none to leave as a rest: it
        // is taken away (until 2026-11-27 it became a rest of its written
        // value, and the measure was too long by that much).
        const parentPath = pathTo(measure, hit.parent);
        if (!parentPath) continue;
        hit.parent.children.splice(hit.at, 1);
        this.mementos.push({ measureIndex: ref.measureIndex, staffN: ref.staffN, parentPath, at: hit.at, original: hit.el, replacement: null });
        continue;
      }
      const rest: CoreElement = { tag: "rest", attrs: { "xml:id": this.minted.next() }, children: [] };
      for (const attr of ["dur", "dots", "dur.ppq", "tstamp"]) {
        const v = hit.el.attrs[attr];
        if (v !== undefined) rest.attrs[attr] = v;
      }
      const parentPath = pathTo(measure, hit.parent);
      if (!parentPath) continue;
      hit.parent.children[hit.at] = rest;
      this.mementos.push({ measureIndex: ref.measureIndex, staffN: ref.staffN, parentPath, at: hit.at, original: hit.el, replacement: rest });
    }
    return this.mementos.map((m) => ({ measureIndex: m.measureIndex, staffN: m.staffN }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    // Revert in reverse order so nested/sibling positions stay valid.
    for (const m of [...this.mementos].reverse()) {
      const measure = ctx.score.measures[m.measureIndex];
      if (!measure) continue;
      const parent = resolvePath(measure, m.parentPath);
      if (m.replacement) parent.children[m.at] = m.original;
      else parent.children.splice(m.at, 0, m.original);
    }
    return this.mementos.map((m) => ({ measureIndex: m.measureIndex, staffN: m.staffN }));
  }
}

/* ------------------------------------------------------------------ */

export class CommandStack {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  execute(ctx: CommandContext, cmd: Command): DirtyRegion[] {
    const dirty = cmd.apply(ctx);
    this.undoStack.push(cmd);
    this.redoStack = [];
    return dirty;
  }

  /** A command that throws while being undone or redone STAYS where it was
   * (phase 12, slice 2): popped first and pushed nowhere, it left both
   * stacks — the edit could then be neither undone nor redone. */
  undo(ctx: CommandContext): DirtyRegion[] | null {
    const cmd = this.undoStack[this.undoStack.length - 1];
    if (!cmd) return null;
    const dirty = cmd.revert(ctx);
    this.undoStack.pop();
    this.redoStack.push(cmd);
    return dirty;
  }

  redo(ctx: CommandContext): DirtyRegion[] | null {
    const cmd = this.redoStack[this.redoStack.length - 1];
    if (!cmd) return null;
    const dirty = cmd.apply(ctx);
    this.redoStack.pop();
    this.undoStack.push(cmd);
    return dirty;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  get undoDepth(): number {
    return this.undoStack.length;
  }
  /** The command on top of the undo stack — an identity marker for
   * "has the document changed since X" (dirty tracking). */
  get top(): Command | null {
    return this.undoStack[this.undoStack.length - 1] ?? null;
  }
}

const textOf = (el: CoreElement | undefined): string => (el ? el.children.map((c) => (typeof c === "string" ? c : textOf(c))).join("") : "");
/** The title statement of a file — `meiHead/fileDesc/titleStmt` — or undefined. */
function titleStmtOf(root: CoreElement): CoreElement | undefined {
  let el: CoreElement | undefined = root;
  for (const tag of ["meiHead", "fileDesc", "titleStmt"]) el = el ? childElements(el).find((c) => c.tag === tag) : undefined;
  return el;
}
/** The composer line a file's header carries (`titleStmt/composer`), "" when it has none. */
export const composerOf = (root: CoreElement): string => textOf(titleStmtOf(root) && childElements(titleStmtOf(root)!).find((c) => c.tag === "composer"));
/** A dedication as this editor writes one (signs.ts, `SetScoreTextCommand`): one more `<title>` of the statement, of its own type. */
export const isDedication = (c: CoreElement): boolean => c.tag === "title" && c.attrs["type"] === "dedication";
/** The dedication line a file's header carries, "" when it has none. */
export const dedicationOf = (root: CoreElement): string => textOf(titleStmtOf(root) && childElements(titleStmtOf(root)!).find(isDedication));
/** A footnote as this editor writes one: a page footer for the first page, holding one run of text. */
export const isFootnote = (c: CoreElement): boolean => c.tag === "pgFoot" && c.attrs["func"] === "first" && childElements(c).length === 1 && childElements(c)[0]!.tag === "rend";
/** The footnote of a score (signs.ts writes it: `SetScoreTextCommand`), "" when it has none — or a page footer of another make. */
export const footnoteOf = (scoreDef: CoreElement): string => textOf(childElements(scoreDef).find(isFootnote));

/**
 * Set the document title — <meiHead>/<fileDesc>/<titleStmt>/<title> text,
 * creating the chain when a file lacks it. Operates on the DOCUMENT root
 * (metadata lives outside the score, which is all CommandContext carries),
 * so the session passes its root in. Dirty region is empty: tiles never
 * draw the title; page view picks it up from the version bump.
 */
export class SetTitleCommand implements Command {
  readonly label: string;
  private memento: { title: CoreElement; before: (CoreElement | string)[]; created: { parent: CoreElement; el: CoreElement } | null; stmt: { el: CoreElement; before: (CoreElement | string)[] } } | null = null;

  constructor(
    private readonly root: CoreElement,
    private readonly text: string,
    /**
     * The subtitle (2026-11-27; the Album campaign: five pieces print one under their title): a second
     * `<title type="subordinate">` in the title statement, which the page view's header prints under the title.
     * Undefined leaves whatever the file has; "" takes it away.
     */
    private readonly subtitle?: string,
  ) {
    this.label = `title "${text}"${subtitle ? ` — "${subtitle}"` : ""}`;
  }

  apply(_ctx: CommandContext): DirtyRegion[] {
    let created: { parent: CoreElement; el: CoreElement } | null = null;
    const ensure = (parent: CoreElement, tag: string, at: number): CoreElement => {
      const existing = childElements(parent).find((c) => c.tag === tag);
      if (existing) return existing;
      const el: CoreElement = { tag, attrs: {}, children: [] };
      parent.children.splice(Math.min(at, parent.children.length), 0, el);
      if (!created) created = { parent, el };
      return el;
    };
    // meiHead must precede <music>; nested pieces go first in their parent.
    const musicAt = this.root.children.findIndex((c) => typeof c !== "string" && c.tag === "music");
    const head = ensure(this.root, "meiHead", musicAt < 0 ? this.root.children.length : musicAt);
    const fileDesc = ensure(head, "fileDesc", 0);
    const titleStmt = ensure(fileDesc, "titleStmt", 0);
    const title = ensure(titleStmt, "title", 0);
    this.memento = { title, before: [...title.children], created, stmt: { el: titleStmt, before: [...titleStmt.children] } };
    title.children = this.text === "" ? [] : [this.text];
    if (this.subtitle !== undefined) {
      const sub = childElements(titleStmt).find((c) => c.tag === "title" && c !== title && c.attrs["type"] === "subordinate");
      if (this.subtitle === "") {
        if (sub) titleStmt.children.splice(titleStmt.children.indexOf(sub), 1);
      } else if (sub) {
        // a new element in its place: the one that stood there is what undo puts back
        titleStmt.children[titleStmt.children.indexOf(sub)] = { ...sub, attrs: { ...sub.attrs }, children: [this.subtitle] };
      } else {
        titleStmt.children.splice(titleStmt.children.indexOf(title) + 1, 0, { tag: "title", attrs: { type: "subordinate" }, children: [this.subtitle] });
      }
    }
    return [];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    if (this.memento.created) {
      // The topmost element this command created carries everything below
      // it — removing it restores the tree byte-identically.
      const { parent, el } = this.memento.created;
      const at = parent.children.indexOf(el);
      if (at >= 0) parent.children.splice(at, 1);
    } else {
      this.memento.stmt.el.children = [...this.memento.stmt.before];
      this.memento.title.children = this.memento.before;
    }
    return [];
  }
}

/** A metronome mark's note value, as MEI says it: `@mm.unit` (1, 2, 4, 8, 16) and whether it is dotted (`@mm.dots`). */
export interface TempoUnit {
  dur: "1" | "2" | "4" | "8" | "16";
  dots: 0 | 1;
}
export interface TempoMark {
  /** How many of the unit in a minute: the number the print gives. */
  value: number;
  unit: TempoUnit;
  /** Played and not printed (2026-12-02): typed in parentheses, "(72)" — a tempo change the print gives words for and no number. Only a change inside the piece can be this. */
  hidden?: boolean;
}
const isQuarter = (u: TempoUnit): boolean => u.dur === "4" && u.dots === 0;
const tidy = (n: number): string => String(Math.round(n * 1000) / 1000);

/** SMuFL's metronome notes (U+ECA2…): what a metronome mark's note value is drawn with, in the music font. */
const METRONOME_NOTE: Record<TempoUnit["dur"], string> = { "1": "\uECA2", "2": "\uECA3", "4": "\uECA5", "8": "\uECA7", "16": "\uECA9" };
const METRONOME_DOT = "\uECB7";

/**
 * A metronome mark as a `<tempo>` holds it to be drawn: the note in the
 * music font, then " = 66". The `<rend>` is marked `type="metronome"`, so
 * what stands before it in the element is the tempo's WORDS and what
 * starts with it is the mark (words.ts reads and writes around it).
 */
export function metronomeText(mark: TempoMark): (CoreElement | string)[] {
  return [{ tag: "rend", attrs: { fontfam: "smufl", type: "metronome" }, children: [`${METRONOME_NOTE[mark.unit.dur]}${mark.unit.dots ? METRONOME_DOT : ""}`] }, ` = ${tidy(mark.value)}`];
}

/** Quarter notes in a minute for a mark — what `@midi.bpm` says, and what every player reads. */
export function quarterBpm(mark: TempoMark): number {
  return mark.value * (4 / Number(mark.unit.dur)) * (mark.unit.dots ? 1.5 : 1);
}

/**
 * A metronome mark as it is typed: a number alone is quarters in a minute
 * ("120"); a note value before it, as MEI and every duration in a file
 * name one — 1 2 4 8 16, a dot for a dotted one — says the print's unit:
 * "2=66" a half note, "4.=54" a dotted quarter, "8=96" an eighth. In
 * parentheses — "(72)", "(2=66)" — it is `hidden`: played, not printed.
 * Null when the text is none of these.
 */
export function parseTempoMark(text: string): TempoMark | null {
  const m = /^\s*(\()?\s*(?:(16|1|2|4|8)(\.)?\s*=\s*)?(\d+(?:\.\d+)?)\s*(\))?\s*$/.exec(text);
  if (!m || !m[1] !== !m[5]) return null;
  const value = Number(m[4]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, unit: { dur: (m[2] ?? "4") as TempoUnit["dur"], dots: m[3] ? 1 : 0 }, ...(m[1] ? { hidden: true } : {}) };
}

/** The same mark as text, to type again: "66" for quarters, "2=66", "4.=54" — in parentheses when it is not printed. */
export function tempoMarkText(mark: TempoMark): string {
  const text = isQuarter(mark.unit) ? tidy(mark.value) : `${mark.unit.dur}${mark.unit.dots ? "." : ""}=${tidy(mark.value)}`;
  return mark.hidden ? `(${text})` : text;
}

/**
 * The metronome mark an element carries — the score definition for the
 * score's own, a `<tempo>` for a change inside the piece: `@mm` with its
 * unit where it names one, else `@midi.bpm` in quarters; null with neither.
 */
export function tempoMarkOf(scoreDef: CoreElement): TempoMark | null {
  const a = scoreDef.attrs;
  const mm = Number(a["mm"]);
  const dur = a["mm.unit"];
  if (a["mm"] !== undefined && Number.isFinite(mm) && mm > 0 && (dur === "1" || dur === "2" || dur === "4" || dur === "8" || dur === "16")) {
    return { value: mm, unit: { dur, dots: a["mm.dots"] === "1" ? 1 : 0 } };
  }
  const bpm = Number(a["midi.bpm"]);
  return a["midi.bpm"] !== undefined && Number.isFinite(bpm) && bpm > 0 ? { value: bpm, unit: { dur: "4", dots: 0 } } : null;
}

/**
 * The score's tempo. In quarters a minute it is `@midi.bpm` on the score
 * definition, as it always was. With another unit (2026-11-27; the Album
 * campaign: 19 pieces give their M.M. in halves, eighths or dotted
 * quarters, and were entered doubled or halved) the print's own number
 * and unit are written too — `@mm`, `@mm.unit`, `@mm.dots` — and
 * `@midi.bpm` holds the same speed in quarters, so nothing that plays or
 * reads the tempo changes: Verovio takes `@midi.bpm` where both stand,
 * and counts a dotted unit wrongly from `@mm` alone (measured, 6.2).
 * Verovio's timemap follows the attribute, so playback speed tracks the
 * document (the app's ×-multiplier stacks on top). Nothing is engraved
 * for it, so the dirty region is empty, like the title.
 */
export class SetTempoCommand implements Command {
  readonly label: string;
  /** The scoreDef's attributes as they were, whole: revert restores their order. */
  private before: Record<string, string> | null = null;

  constructor(
    private readonly bpm: number | null,
    private readonly unit: TempoUnit = { dur: "4", dots: 0 },
  ) {
    if (bpm !== null && (!Number.isFinite(bpm) || bpm <= 0)) throw new Error(`tempo must be a positive number of beats per minute, got ${bpm}`);
    this.label = bpm === null ? "tempo removed" : `tempo ${tempoMarkText({ value: bpm, unit })}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const attrs = ctx.score.scoreDef.attrs;
    this.before = { ...attrs };
    for (const k of ["mm", "mm.unit", "mm.dots"]) delete attrs[k];
    if (this.bpm === null) delete attrs["midi.bpm"];
    else if (isQuarter(this.unit)) attrs["midi.bpm"] = String(this.bpm);
    else {
      attrs["midi.bpm"] = tidy(quarterBpm({ value: this.bpm, unit: this.unit }));
      attrs["mm"] = String(this.bpm);
      attrs["mm.unit"] = this.unit.dur;
      if (this.unit.dots) attrs["mm.dots"] = "1";
    }
    return [];
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    if (this.before) ctx.score.scoreDef.attrs = { ...this.before };
    return [];
  }
}

/**
 * Give EVERY identified element in the score a fresh random id, rewriting
 * all #references (startid/endid/plist/sameas/…) to follow — the repair
 * for documents that accumulated duplicate ids under the old counter
 * scheme. Elements sharing a duplicated id each get a distinct fresh one;
 * references resolve to the FIRST occurrence (they were ambiguous before).
 */
export class RegenerateIdsCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "regenerate ids";
  /** How many ids were reassigned (set by apply). */
  count = 0;
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    this.count = 0;
    const map = new Map<string, string>();
    const walk = (el: CoreElement, fn: (e: CoreElement) => void): void => {
      fn(el);
      for (const c of childElements(el)) walk(c, fn);
    };
    walk(ctx.score.scoreEl, (el) => {
      const old = el.attrs["xml:id"];
      if (!old) return;
      this.mementos.push({ el, before: { ...el.attrs } });
      const fresh = this.minted.next();
      if (!map.has(old)) map.set(old, fresh); // first occurrence wins refs
      el.attrs["xml:id"] = fresh;
      this.count++;
    });
    walk(ctx.score.scoreEl, (el) => {
      let touched = false;
      let snapshot: Record<string, string> | null = null;
      for (const [k, v] of Object.entries(el.attrs)) {
        if (k === "xml:id" || !v.includes("#")) continue;
        const next = v
          .split(/\s+/)
          .map((tok) => (tok.startsWith("#") && map.has(tok.slice(1)) ? `#${map.get(tok.slice(1))!}` : tok))
          .join(" ");
        if (next !== v) {
          if (!touched && !this.mementos.some((m) => m.el === el)) snapshot = { ...el.attrs, [k]: v };
          touched = true;
          el.attrs[k] = next;
        }
      }
      if (snapshot) this.mementos.push({ el, before: snapshot });
    });
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.el.attrs = { ...m.before };
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }
}
