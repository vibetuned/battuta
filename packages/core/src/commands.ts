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
  constructor(ids: string[], private readonly octaves: number) {
    super(ids);
    this.label = `transpose ${octaves > 0 ? "+" : ""}${octaves} octave`;
  }
  protected mutate(note: CoreElement): void {
    if (note.attrs["oct"] !== undefined) {
      note.attrs["oct"] = String(Number(note.attrs["oct"]) + this.octaves);
    }
  }
}

/** Set an accidental, or remove it when it is already the requested one. */
export class ToggleAccidentalCommand extends AttrCommand {
  readonly label: string;
  constructor(ids: string[], private readonly accid: "s" | "f" | "n" | "x") {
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
export function chordNotes(score: CoreScore, index: EventIndex, chordId: string): { id: string; pname: string; oct: string; accid?: string }[] {
  const ref = index.byId.get(chordId);
  if (!ref || ref.tag !== "chord") return [];
  const measure = score.measures[ref.measureIndex];
  const chord = measure && locateById(measure, chordId)?.el;
  if (!chord) return [];
  return childElements(chord)
    .filter((c) => c.tag === "note")
    .map((n) => ({ id: n.attrs["xml:id"] ?? "", pname: n.attrs["pname"] ?? "", oct: n.attrs["oct"] ?? "", ...(writtenAccid(n) ? { accid: writtenAccid(n)! } : {}) }));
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
    private readonly accid: "s" | "f" | "n" | "x",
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
  replacement: CoreElement;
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
    return this.mementos.map((m) => m.replacement.attrs["xml:id"]!);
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
      parent.children[m.at] = m.original;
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

/**
 * Set the document title — <meiHead>/<fileDesc>/<titleStmt>/<title> text,
 * creating the chain when a file lacks it. Operates on the DOCUMENT root
 * (metadata lives outside the score, which is all CommandContext carries),
 * so the session passes its root in. Dirty region is empty: tiles never
 * draw the title; page view picks it up from the version bump.
 */
export class SetTitleCommand implements Command {
  readonly label: string;
  private memento: { title: CoreElement; before: (CoreElement | string)[]; created: { parent: CoreElement; el: CoreElement } | null } | null = null;

  constructor(
    private readonly root: CoreElement,
    private readonly text: string,
  ) {
    this.label = `title "${text}"`;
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
    this.memento = { title, before: [...title.children], created };
    title.children = this.text === "" ? [] : [this.text];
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
      this.memento.title.children = this.memento.before;
    }
    return [];
  }
}

/**
 * Set the score tempo — @midi.bpm on the initial <scoreDef>. Verovio's
 * timemap follows the attribute, so playback speed tracks the document
 * (the app's ×-multiplier stacks on top). Nothing is engraved for it, so
 * the dirty region is empty, like the title.
 */
export class SetTempoCommand implements Command {
  readonly label: string;
  /** The scoreDef's attributes as they were, whole: revert restores their order. */
  private before: Record<string, string> | null = null;

  constructor(private readonly bpm: number | null) {
    if (bpm !== null && (!Number.isFinite(bpm) || bpm <= 0)) throw new Error(`tempo must be a positive number of beats per minute, got ${bpm}`);
    this.label = bpm === null ? "tempo removed" : `tempo ${bpm} bpm`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const attrs = ctx.score.scoreDef.attrs;
    this.before = { ...attrs };
    if (this.bpm === null) delete attrs["midi.bpm"];
    else attrs["midi.bpm"] = String(this.bpm);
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
