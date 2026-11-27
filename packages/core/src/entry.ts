/**
 * Note entry — overwrite-mode commands, all duration-invariant by
 * construction: entering an event REPLACES written time at the caret.
 *  - equal duration: swap in place (beams stay intact)
 *  - shorter: swap + fill the remainder with rests
 *  - longer: consume following siblings in the same container; the last
 *    partially-consumed event is replaced by rests for its remainder.
 *    Crossing a beam/tuplet/measure boundary refuses loudly (like paste).
 * mRest targets are replaced against the measure capacity.
 */
import { CoreElement, childElements } from "./xml.js";
import { swellPartner } from "./swell.js";
import { refreshScore, staffForMark, type CoreScore } from "./score.js";
import { Command, CommandContext, DirtyRegion } from "./commands.js";
import { EVENT_TAGS, type EventIndex } from "./events.js";
import { Fraction, fAdd, fCmp, fMul, frac, eventDuration, decomposeDuration } from "./durations.js";
import { MintedIds, type Mint } from "./ids.js";
import { writtenAccid, gesturalAccid, accidChild, setAccid } from "./accidentals.js";

export interface EntrySpec {
  kind: "note" | "rest";
  pname?: string;
  oct?: number;
  accid?: string;
  dur: string;
  dots?: number;
  /** Extra attributes copied onto the created event (artic, tie, stem.dir —
   * used when re-entering an event to change its duration in place). */
  carry?: Record<string, string>;
}

const specDuration = (spec: { dur: string; dots?: number }): Fraction => {
  const base = spec.dur === "breve" ? frac(2, 1) : frac(1, Number(spec.dur));
  const dots = spec.dots ?? 0;
  return { num: base.num * (2 ** (dots + 1) - 1), den: base.den * 2 ** dots };
};

const makeEvent = (spec: EntrySpec, mint: Mint): CoreElement => {
  const attrs: Record<string, string> = { ...(spec.carry ?? {}), "xml:id": mint(), dur: spec.dur };
  delete attrs["dots"];
  if (spec.dots) attrs["dots"] = String(spec.dots);
  if (spec.kind === "note") {
    attrs["pname"] = spec.pname ?? "c";
    attrs["oct"] = String(spec.oct ?? 4);
    delete attrs["accid"];
    if (spec.accid) attrs["accid"] = spec.accid;
  }
  return { tag: spec.kind, attrs, children: [] };
};

/** Silence of a given length. `hidden`: spaces, not rests — what is left of a hidden rest stays hidden. */
const makeRests = (value: Fraction, mint: Mint, hidden = false): CoreElement[] =>
  decomposeDuration(value).map((d) => {
    const attrs: Record<string, string> = { "xml:id": mint(), dur: d.dur };
    if (d.dots) attrs["dots"] = String(d.dots);
    return { tag: hidden ? "space" : "rest", attrs, children: [] };
  });
/** Was the time a remainder is left over from HIDDEN — is the last event taken a space? (2026-11-27: a
 * note typed on a hidden rest, or a dot that took part of one, left visible rests behind it.) */
const leftFromSpace = (taken: CoreElement[]): boolean => taken[taken.length - 1]?.tag === "space";

function locateWithParent(root: CoreElement, id: string): { el: CoreElement; parent: CoreElement; at: number } | null {
  for (let i = 0; i < root.children.length; i++) {
    const c = root.children[i];
    if (c === undefined || typeof c === "string") continue;
    if (c.attrs["xml:id"] === id) return { el: c, parent: root, at: i };
    const hit = locateWithParent(c, id);
    if (hit) return hit;
  }
  return null;
}

interface SpliceMemento {
  parent: CoreElement;
  at: number;
  removed: CoreElement[];
  inserted: CoreElement[];
}

/**
 * Replace the event with the given id by a new entry of possibly different
 * written duration. `capacity` is the measure's notated capacity (for mRest
 * targets). Throws (before mutating) when the entry cannot fit.
 */
export class ReplaceEntryCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private memento: SpliceMemento | null = null;
  /** id of the entered event (for caret placement after apply). */
  enteredId: string | null = null;

  constructor(
    private readonly targetId: string,
    private readonly spec: EntrySpec,
    private readonly capacity: Fraction,
  ) {
    this.label = `enter ${spec.kind} ${spec.pname ?? ""}${spec.dur}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("entry target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("entry measure not found");
    const hit = locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("entry target not in measure");

    if (hit.el.attrs["grace"]) {
      // A grace note takes no time: a note entered on it gives it that pitch
      // and nothing else — it stays the grace it is, where it is, at the
      // value it is drawn with (until 2026-11-27 it was replaced by a real
      // note, which took its time out of the main note after it).
      if (this.spec.kind !== "note" || !this.spec.pname || this.spec.oct === undefined) throw new Error("a grace note cannot become a rest — delete it instead");
      if (hit.el.tag !== "note") throw new Error("a grace chord takes no new pitch — move its notes with the step keys, or delete it");
      const repitched: CoreElement = { ...hit.el, attrs: { ...hit.el.attrs, pname: this.spec.pname, oct: String(this.spec.oct) } };
      if (this.spec.accid) repitched.attrs["accid"] = this.spec.accid;
      else delete repitched.attrs["accid"];
      delete repitched.attrs["accid.ges"]; // the pass over the accidentals writes what the new pitch sounds
      hit.parent.children.splice(hit.at, 1, repitched);
      this.memento = { parent: hit.parent, at: hit.at, removed: [hit.el], inserted: [repitched] };
      this.enteredId = repitched.attrs["xml:id"] ?? null;
      return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    }

    const entryDur = specDuration(this.spec);
    const targetDur = hit.el.tag === "mRest" || hit.el.tag === "mSpace" || hit.el.tag === "mRpt" || hit.el.tag === "mRpt2" ? this.capacity : eventDuration(hit.el);
    if (targetDur === null) throw new Error("target duration unknown; cannot enter here");

    const removed: CoreElement[] = [hit.el];
    let covered = targetDur;
    // Consume following events in the SAME container until covered.
    let cursor = hit.at + 1;
    while (fCmp(covered, entryDur) < 0) {
      const next = hit.parent.children[cursor];
      if (next !== undefined && typeof next !== "string" && next.tag === "clef") throw new Error("a clef change stands in the time this would take — remove it first (the clef select, on the note after it)");
      if (next !== undefined && typeof next !== "string" && next.tag === "barLine") throw new Error("a barline stands in the time this would take — remove it first (the barline key, on the note after it)");
      if (next === undefined || typeof next === "string" || !EVENT_TAGS.has(next.tag)) {
        throw new Error("entry crosses a beam/tuplet/measure boundary");
      }
      const d = next.tag === "mRest" || next.tag === "mSpace" ? this.capacity : eventDuration(next);
      if (d === null) throw new Error("cannot consume an event of unknown duration");
      removed.push(next);
      covered = fAdd(covered, d);
      cursor++;
    }
    const remainder = fAdd(covered, { num: -entryDur.num, den: entryDur.den });
    const entered = makeEvent(this.spec, this.minted.next);
    const inserted = [entered, ...makeRests(remainder, this.minted.next, leftFromSpace(removed))];

    hit.parent.children.splice(hit.at, removed.length, ...inserted);
    this.memento = { parent: hit.parent, at: hit.at, removed, inserted };
    this.enteredId = entered.attrs["xml:id"] ?? null;
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return [];
  }
}

/**
 * Change the written duration of an event IN PLACE — note, rest, or chord
 * (children and all ids preserved). Shorter fills the freed time with rests;
 * longer consumes following siblings, refusing at container boundaries —
 * the same splice semantics as entry, without rebuilding the element.
 */
export class ChangeDurationCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private memento: SpliceMemento | null = null;

  constructor(
    private readonly targetId: string,
    private readonly dur: string,
    private readonly dots: number,
    private readonly capacity: Fraction,
  ) {
    this.label = `duration ${dur}${dots ? "." : ""}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("duration target not found");
    if (ref.tag === "mRest" || ref.tag === "mSpace") throw new Error("a whole-measure rest has no written duration — enter into it instead");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("duration target not in measure");
    if (hit.el.attrs["grace"]) {
      // A grace note takes no time: its written value is how it is drawn, and
      // changing it takes nothing from what follows (until 2026-11-27 it was
      // lengthened out of its main note — an eighth grace before an eighth
      // could not be written, and trying destroyed the main note).
      const drawn: CoreElement = { ...hit.el, attrs: { ...hit.el.attrs, dur: this.dur } };
      if (this.dots) drawn.attrs["dots"] = String(this.dots);
      else delete drawn.attrs["dots"];
      hit.parent.children.splice(hit.at, 1, drawn);
      this.memento = { parent: hit.parent, at: hit.at, removed: [hit.el], inserted: [drawn] };
      return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    }
    const oldDur = eventDuration(hit.el);
    if (oldDur === null) throw new Error("target duration unknown");
    const newDur = specDuration({ dur: this.dur, dots: this.dots });

    const removed: CoreElement[] = [hit.el];
    let covered = oldDur;
    let cursor = hit.at + 1;
    while (fCmp(covered, newDur) < 0) {
      const next = hit.parent.children[cursor];
      if (next !== undefined && typeof next !== "string" && next.tag === "clef") throw new Error("a clef change stands in the time this would take — remove it first (the clef select, on the note after it)");
      if (next !== undefined && typeof next !== "string" && next.tag === "barLine") throw new Error("a barline stands in the time this would take — remove it first (the barline key, on the note after it)");
      if (next === undefined || typeof next === "string" || !EVENT_TAGS.has(next.tag)) {
        throw new Error("duration change crosses a beam/tuplet/measure boundary");
      }
      const d = next.tag === "mRest" || next.tag === "mSpace" ? this.capacity : eventDuration(next);
      if (d === null) throw new Error("cannot consume an event of unknown duration");
      removed.push(next);
      covered = fAdd(covered, d);
      cursor++;
    }
    const remainder = fAdd(covered, { num: -newDur.num, den: newDur.den });
    const changed: CoreElement = { ...hit.el, attrs: { ...hit.el.attrs, dur: this.dur } };
    if (this.dots) changed.attrs["dots"] = String(this.dots);
    else delete changed.attrs["dots"];
    const inserted = [changed, ...makeRests(remainder, this.minted.next, leftFromSpace(removed))];
    hit.parent.children.splice(hit.at, removed.length, ...inserted);
    this.memento = { parent: hit.parent, at: hit.at, removed, inserted };
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return [];
  }
}

/** Written pitch identity used by merge (chords compare pitch multisets). */
function pitchKey(el: CoreElement): string | null {
  if (el.tag === "rest") return "rest";
  if (el.tag === "note") return `${el.attrs["pname"]}/${el.attrs["oct"]}/${writtenAccid(el) ?? ""}`;
  if (el.tag === "chord") {
    return childElements(el)
      .filter((c) => c.tag === "note")
      .map((n) => `${n.attrs["pname"]}/${n.attrs["oct"]}/${writtenAccid(n) ?? ""}`)
      .sort()
      .join("+");
  }
  return null;
}

/**
 * Merge the event at id with the NEXT sibling event: same pitch (notes),
 * both rests, or identical chord pitch-sets; the summed duration must be a
 * single written value (dur + one dot). Keeps the first event's identity;
 * the inner tie pair dissolves, outer tie ends are preserved.
 */
export class MergeEventsCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "merge with next";
  private memento: SpliceMemento | null = null;

  constructor(
    private readonly targetId: string,
    /** Measure capacity: two rests summing to it collapse into an mRest. */
    private readonly capacity?: Fraction,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("merge target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("merge target not in measure");
    const next = hit.parent.children[hit.at + 1];
    if (next === undefined || typeof next === "string" || !EVENT_TAGS.has(next.tag)) {
      throw new Error("nothing mergeable follows (same beam/measure required)");
    }
    const a = hit.el;
    const b = next;
    const ka = pitchKey(a);
    const kb = pitchKey(b);
    if (ka === null || kb === null || a.tag !== b.tag) throw new Error("merge needs two notes, two rests, or two chords");
    // A grace note takes no time, so there is nothing of it to add: merged with
    // its main note of the same pitch, the pair came out as ONE grace and the
    // measure a note short (found 2026-11-27, aiming every command at a grace).
    if (a.attrs["grace"] || b.attrs["grace"]) throw new Error("a grace note is not merged — delete it, or take it out of the cycle with m on the pair");
    if (ka !== kb) throw new Error("merge requires the same pitch");
    const da = eventDuration(a);
    const db = eventDuration(b);
    if (!da || !db) throw new Error("cannot merge events of unknown duration");
    const sum = fAdd(da, db);
    // Two rests filling the whole measure collapse into an mRest.
    if (a.tag === "rest" && this.capacity && fCmp(sum, this.capacity) === 0 && hit.parent.tag === "layer" && hit.parent.children.filter((c) => typeof c !== "string" && EVENT_TAGS.has(c.tag)).length === 2) {
      const mRest: CoreElement = { tag: "mRest", attrs: { "xml:id": a.attrs["xml:id"] ?? this.minted.next() }, children: [] };
      hit.parent.children.splice(hit.at, 2, mRest);
      this.memento = { parent: hit.parent, at: hit.at, removed: [a, b], inserted: [mRest] };
      return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    }
    const parts = decomposeDuration(sum);
    if (parts.length !== 1) throw new Error(`${"combined duration is not a single written value"}`);
    const merged = { ...a, attrs: { ...a.attrs }, children: a.children.map((c) => (typeof c === "string" ? c : { ...c, attrs: { ...c.attrs } })) };
    merged.attrs["dur"] = parts[0]!.dur;
    if (parts[0]!.dots) merged.attrs["dots"] = String(parts[0]!.dots);
    else delete merged.attrs["dots"];
    // Ties: the pair between a and b dissolves; outer ends survive.
    const aIn = a.attrs["tie"] === "t" || a.attrs["tie"] === "m";
    const bOut = b.attrs["tie"] === "i" || b.attrs["tie"] === "m";
    if (aIn && bOut) merged.attrs["tie"] = "m";
    else if (aIn) merged.attrs["tie"] = "t";
    else if (bOut) merged.attrs["tie"] = "i";
    else delete merged.attrs["tie"];
    hit.parent.children.splice(hit.at, 2, merged);
    this.memento = { parent: hit.parent, at: hit.at, removed: [a, b], inserted: [merged] };
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return [];
  }
}

/**
 * Split the event at id into two halves in place: dur doubles, dots stay
 * (a dotted half becomes two dotted quarters). The first half keeps the
 * event's identity; ties redistribute (t stays on the first, i moves to
 * the second). mRest targets are refused — enter into them instead.
 */
export class SplitEventCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "split in half";
  private memento: SpliceMemento | null = null;

  constructor(
    private readonly targetId: string,
    /** Measure capacity: lets an mRest split into two half-measure rests. */
    private readonly capacity?: Fraction,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("split target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("split target not in measure");
    const el = hit.el;
    if (el.tag === "mRest" || el.tag === "mSpace") {
      if (!this.capacity) throw new Error("cannot split a whole-measure rest without the measure capacity");
      // mRest -> two half-capacity rest runs (odd meters may need several
      // rests per half); the first rest keeps the mRest's identity.
      const half = frac(this.capacity.num, this.capacity.den * 2);
      const rests = [...makeRests(half, this.minted.next), ...makeRests(half, this.minted.next)];
      if (rests[0]) rests[0].attrs["xml:id"] = el.attrs["xml:id"] ?? rests[0].attrs["xml:id"]!;
      hit.parent.children.splice(hit.at, 1, ...rests);
      this.memento = { parent: hit.parent, at: hit.at, removed: [el], inserted: rests };
      return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    }
    if (!EVENT_TAGS.has(el.tag)) throw new Error("split target is not an event");
    const dur = el.attrs["dur"];
    if (!dur) throw new Error("cannot split an event without a written duration");
    const halfDur = dur === "long" ? "breve" : dur === "breve" ? "1" : String(Number(dur) * 2);
    if (Number(halfDur) > 128) throw new Error("cannot split below a 128th");

    const clone = (e: CoreElement): CoreElement => {
      const copy: CoreElement = { tag: e.tag, attrs: { ...e.attrs, "xml:id": this.minted.next() }, children: e.children.map((c) => (typeof c === "string" ? c : clone(c))) };
      return copy;
    };
    const first = { ...el, attrs: { ...el.attrs }, children: el.children };
    const second = clone(el);
    first.attrs["dur"] = halfDur;
    second.attrs["dur"] = halfDur;
    // Ties: incoming stays on the first half, outgoing moves to the second.
    const tie = el.attrs["tie"];
    delete first.attrs["tie"];
    delete second.attrs["tie"];
    if (tie === "t" || tie === "m") first.attrs["tie"] = "t";
    if (tie === "i" || tie === "m") second.attrs["tie"] = "i";
    hit.parent.children.splice(hit.at, 1, first, second);
    this.memento = { parent: hit.parent, at: hit.at, removed: [el], inserted: [first, second] };
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return [];
  }
}

/** Add a pitch to the event at id: a note becomes a chord; a chord grows. */
export class AddChordNoteCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private memento: { parent: CoreElement; at: number; before: CoreElement; after: CoreElement } | null = null;
  /** Id of the chord after apply — promotion gives the chord a NEW id, so
   * callers stacking further pitches must retarget through this. */
  resultId: string | null = null;

  constructor(
    private readonly targetId: string,
    private readonly pname: string,
    private readonly oct: number,
    private readonly accid?: string,
  ) {
    this.label = `chord +${pname}${oct}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("chord target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("chord target not in measure");
    const el = hit.el;
    if (el.tag !== "note" && el.tag !== "chord") throw new Error("can only build chords on notes");

    const newNote: CoreElement = { tag: "note", attrs: { "xml:id": this.minted.next(), pname: this.pname, oct: String(this.oct) }, children: [] };
    if (this.accid) newNote.attrs["accid"] = this.accid;

    let after: CoreElement;
    if (el.tag === "note") {
      // Promote to a chord; duration/dots move to the chord.
      const chordAttrs: Record<string, string> = { "xml:id": this.minted.next() };
      // …and what makes a grace of it: the CHORD is the grace then, and takes no time
      for (const k of ["dur", "dots", "stem.dir", "grace", "grace.time", "stem.mod", "staff"]) {
        if (el.attrs[k] !== undefined) chordAttrs[k] = el.attrs[k]!;
      }
      const first = { ...el, attrs: { ...el.attrs } };
      for (const k of ["dur", "dots", "grace", "grace.time", "stem.mod", "staff"]) delete first.attrs[k];
      after = { tag: "chord", attrs: chordAttrs, children: [first, newNote] };
    } else {
      const exists = childElements(el).some((n) => n.tag === "note" && n.attrs["pname"] === this.pname && n.attrs["oct"] === String(this.oct));
      if (exists) throw new Error("pitch already in chord");
      after = { ...el, attrs: { ...el.attrs }, children: [...el.children, newNote] };
    }
    hit.parent.children[hit.at] = after;
    this.memento = { parent: hit.parent, at: hit.at, before: el, after };
    this.resultId = after.attrs["xml:id"] ?? null;
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) this.memento.parent.children[this.memento.at] = this.memento.before;
    return [];
  }
}

/** The notes an event ties with: the note itself, or a chord's notes. */
function tieNotes(el: CoreElement): CoreElement[] {
  if (el.tag === "note") return [el];
  if (el.tag === "chord") return childElements(el).filter((c) => c.tag === "note");
  return [];
}

/**
 * The tie links between two neighbouring events: each note of `a` paired
 * with the note of `b` at the same written pitch (pname + oct, as playback
 * reads a tie; the same accidental is preferred when a chord holds both).
 * A chord ties only the pitches it shares with its neighbour.
 */
function tiePairs(a: CoreElement, b: CoreElement): [CoreElement, CoreElement][] {
  const free = tieNotes(b);
  const pairs: [CoreElement, CoreElement][] = [];
  for (const na of tieNotes(a)) {
    const same = free.filter((nb) => nb.attrs["pname"] === na.attrs["pname"] && nb.attrs["oct"] === na.attrs["oct"]);
    const nb = same.find((n) => writtenAccid(n) === writtenAccid(na)) ?? same[0];
    if (!nb) continue;
    free.splice(free.indexOf(nb), 1);
    pairs.push([na, nb]);
  }
  return pairs;
}

type TieMemento = { el: CoreElement; attrs: Record<string, string> };
/** Semitones of the accidentals a tie compares (written on the held note, written or gestural on the first). */
const TIE_ALTER: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };

/**
 * Toggle tie links as one: all present → remove them, else add the missing
 * ones. Chain-aware: a note can terminate one tie AND initiate the next
 * (n_n_n) — that's @tie="m" — so whatever a note does with its other side,
 * outside these links, stays. The link a→b exists iff a initiates (i|m) and
 * b terminates (m|t).
 */
function toggleTieLinks(pairs: [CoreElement, CoreElement][]): TieMemento[] {
  const tiedIn = (v: string | undefined) => v === "t" || v === "m";
  const tiedOut = (v: string | undefined) => v === "i" || v === "m";
  const linked = pairs.every(([a, b]) => tiedOut(a.attrs["tie"]) && tiedIn(b.attrs["tie"]));
  const sides = new Map<CoreElement, { in: boolean; out: boolean }>();
  for (const [a, b] of pairs) {
    sides.set(a, { in: sides.get(a)?.in ?? false, out: true });
    sides.set(b, { in: true, out: sides.get(b)?.out ?? false });
  }
  // A tie made takes the written accidental off the note it holds, when the
  // sign only repeats what the first note sounds: the held note IS the first
  // one, and an engraver prints no accidental on it (the user, 2026-11-26 —
  // the Album campaign found 24 of them, each entered after a barline with
  // the sign it needed there and tied afterwards). A sign that says anything
  // else stays. The pass over the accidentals then lets the held note follow
  // its first, and, the tie taken away again, writes the sign back.
  const semitones = (accid: string | undefined): number | undefined => (accid === undefined ? 0 : TIE_ALTER[accid]);
  const unsign = new Set<CoreElement>();
  if (!linked) {
    for (const [a, b] of pairs) {
      const held = writtenAccid(b);
      if (held !== undefined && TIE_ALTER[held] !== undefined && TIE_ALTER[held] === semitones(writtenAccid(a) ?? gesturalAccid(a))) unsign.add(b);
    }
  }
  const mementos: TieMemento[] = [];
  for (const [el, side] of sides) {
    const before = el.attrs["tie"];
    mementos.push({ el, attrs: { ...el.attrs } });
    const into = linked ? tiedIn(before) && !side.in : tiedIn(before) || side.in;
    const out = linked ? tiedOut(before) && !side.out : tiedOut(before) || side.out;
    const tie = into && out ? "m" : into ? "t" : out ? "i" : undefined;
    if (tie) el.attrs["tie"] = tie;
    else delete el.attrs["tie"];
    if (unsign.has(el)) {
      const child = accidChild(el);
      if (child) mementos.push({ el: child, attrs: { ...child.attrs } });
      setAccid(el, "accid", undefined);
    }
  }
  return mementos;
}

/** Undo toggleTieLinks byte-identically (attribute order included). */
function revertTieLinks(mementos: TieMemento[]): void {
  for (const m of [...mementos].reverse()) {
    for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
    Object.assign(m.el.attrs, m.attrs);
  }
}

/**
 * Toggle a tie between the event at id and the next event in its layer. A
 * chord ties each pitch it shares with its neighbour (chord or note).
 */
export class ToggleTieCommand implements Command {
  readonly label = "toggle tie";
  private mementos: TieMemento[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("tie target not found");
    const events = ctx.index.eventsAt(ref.measureIndex, ref.staffN, ref.layerN);
    const nextId = events[ref.eventIndex + 1];
    // Ties may also cross into the next measure's first event.
    const nextRef = nextId
      ? ctx.index.byId.get(nextId)
      : (() => {
          const ids = ctx.index.eventsAt(ref.measureIndex + 1, ref.staffN, ref.layerN);
          return ids[0] ? ctx.index.byId.get(ids[0]) : undefined;
        })();
    if (!nextRef) throw new Error("no following event to tie to");
    const findEl = (r: { measureIndex: number }, id: string) => {
      const m = ctx.score.measures[r.measureIndex];
      return m ? locateWithParent(m, id)?.el : undefined;
    };
    const el = findEl(ref, this.targetId);
    const next = findEl(nextRef, nextRef.id);
    if (!el || !next) throw new Error("tie endpoints not found");
    if (!tieNotes(el).length || !tieNotes(next).length) throw new Error("ties connect notes and chords");
    const pairs = tiePairs(el, next);
    if (!pairs.length) {
      throw new Error(el.tag === "note" && next.tag === "note" ? "tie requires the same pitch on both notes" : "tie requires the same pitch on both sides (the chords share none)");
    }
    this.mementos = toggleTieLinks(pairs);
    return [
      { measureIndex: ref.measureIndex, staffN: ref.staffN },
      { measureIndex: nextRef.measureIndex, staffN: nextRef.staffN },
    ];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    revertTieLinks(this.mementos);
    return [];
  }
}

/**
 * Toggle a tie CHAIN over a run of same-pitch notes, any number of measures
 * apart (a note held across measures is a chain of ties, never one curve
 * skipping content). Uses proper MEI @tie values: i (initial), m (medial),
 * t (terminal) — and merges with ties continuing beyond the run's edges.
 * A run of chords ties each pitch every pair of neighbours shares. One
 * command = one undo step for the whole chain.
 */
export class ChainTieCommand implements Command {
  readonly label = "toggle tie chain";
  private mementos: TieMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    if (this.ids.length < 2) throw new Error("a tie chain needs at least two notes");
    const refs = this.ids.map((id) => {
      const r = ctx.index.byId.get(id);
      if (!r) throw new Error("tie target not found");
      return r;
    });
    const els = refs.map((r, i) => {
      const m = ctx.score.measures[r.measureIndex];
      const el = m && locateWithParent(m, this.ids[i]!)?.el;
      if (!el) throw new Error("tie target not found");
      if (!tieNotes(el).length) throw new Error("ties connect notes and chords");
      return el;
    });
    const pairs: [CoreElement, CoreElement][] = [];
    for (let i = 1; i < refs.length; i++) {
      const a = refs[i - 1]!, b = refs[i]!;
      if (a.staffN !== b.staffN || a.layerN !== b.layerN) throw new Error("a tie chain stays in one staff and layer");
      const consecutive =
        (b.measureIndex === a.measureIndex && b.eventIndex === a.eventIndex + 1) ||
        (b.measureIndex === a.measureIndex + 1 && b.eventIndex === 0 && a.eventIndex === ctx.index.eventsAt(a.measureIndex, a.staffN, a.layerN).length - 1);
      if (!consecutive) throw new Error(`tie chain must be consecutive notes (gap after note ${i})`);
      const link = tiePairs(els[i - 1]!, els[i]!);
      if (!link.length) throw new Error(`tie requires the same pitch along the chain (${els[i]!.tag} ${i + 1} differs)`);
      pairs.push(...link);
    }
    this.region = refs.map((r) => ({ measureIndex: r.measureIndex, staffN: r.staffN }));
    // Same run again unties it, preserving ties that continue past its edges.
    this.mementos = toggleTieLinks(pairs);
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    revertTieLinks(this.mementos);
    return this.region;
  }
}

/**
 * Toggle a slur between two events, any number of measures apart. The
 * <slur> control event lives in the START event's measure (standard MEI) —
 * tile synthesis segments boundary-crossing curves into continuation stubs,
 * so the document keeps the real element and save stays a plain serialize.
 */
export class ToggleSlurCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "toggle slur";
  private memento: { measure: CoreElement; at: number; el: CoreElement; added: boolean } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly startId: string,
    private readonly endId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
    let a = ctx.index.byId.get(this.startId);
    let b = ctx.index.byId.get(this.endId);
    if (!a || !b) throw new Error("slur endpoints not found");
    if (a.id === b.id) throw new Error("a slur needs two different events");
    // Cross-staff slurs are legal (piano hand-crossing lines); MEI takes
    // both staves in @staff and Verovio resolves the endpoints itself.
    if (a.tag === "rest" || a.tag === "mRest" || b.tag === "rest" || b.tag === "mRest") throw new Error("slurs connect notes or chords");
    if (a.measureIndex > b.measureIndex || (a.measureIndex === b.measureIndex && a.eventIndex > b.eventIndex)) [a, b] = [b, a];
    const measure = ctx.score.measures[a.measureIndex];
    if (!measure) throw new Error("start measure not found");
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) {
      this.region.push({ measureIndex: m, staffN: a.staffN });
      if (b.staffN !== a.staffN) this.region.push({ measureIndex: m, staffN: b.staffN });
    }
    const at = measure.children.findIndex(
      (c) => typeof c !== "string" && c.tag === "slur" && deref(c.attrs["startid"]) === a!.id && deref(c.attrs["endid"]) === b!.id,
    );
    if (at >= 0) {
      this.memento = { measure, at, el: measure.children[at] as CoreElement, added: false };
      measure.children.splice(at, 1);
    } else {
      // the staves its two ends are DRAWN on (a cross-staff note is drawn on the other one)
      const staff = a.drawnStaffN === b.drawnStaffN ? String(a.drawnStaffN) : `${Math.min(a.drawnStaffN, b.drawnStaffN)} ${Math.max(a.drawnStaffN, b.drawnStaffN)}`;
      const el: CoreElement = {
        tag: "slur",
        attrs: { "xml:id": this.minted.next(), startid: `#${a.id}`, endid: `#${b.id}`, staff },
        children: [],
      };
      measure.children.push(el);
      this.memento = { measure, at: measure.children.length - 1, el, added: true };
    }
    // New measures array -> the tile span-end index rebuilds (it caches per
    // score.measures identity; a stale index would drop the incoming stub).
    refreshScore(ctx.score);
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const { measure, at, el, added } = this.memento;
    if (added) {
      const i = measure.children.indexOf(el);
      if (i >= 0) measure.children.splice(i, 1);
    } else {
      measure.children.splice(at, 0, el);
    }
    refreshScore(ctx.score);
    return this.region;
  }
}

/** Toggle an articulation (@artic space-separated list) on notes/chords. */
export class ToggleArticCommand implements Command {
  readonly label: string;
  /** Each event's attributes as they were, whole: revert restores their order. */
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];

  constructor(
    private readonly ids: string[],
    private readonly artic: string,
  ) {
    this.label = `toggle ${artic}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    const dirty: DirtyRegion[] = [];
    // the notes and chords among the ids (a rest in a run is passed over)
    const targets: { el: CoreElement; region: DirtyRegion }[] = [];
    for (const id of this.ids) {
      const ref = ctx.index.byId.get(id);
      if (!ref || (ref.tag !== "note" && ref.tag !== "chord")) continue;
      const measure = ctx.score.measures[ref.measureIndex];
      const el = measure && locateWithParent(measure, id)?.el;
      if (el) targets.push({ el, region: { measureIndex: ref.measureIndex, staffN: ref.staffN } });
    }
    const marks = (el: CoreElement): string[] => (el.attrs["artic"] ?? "").split(/\s+/).filter(Boolean);
    // One mark for the whole run: it comes off when every note has it, and otherwise goes on those that
    // lack it — a note that had it is not toggled off by its neighbours getting it. One note toggles.
    const off = targets.length > 0 && targets.every((t) => marks(t.el).includes(this.artic));
    for (const { el, region } of targets) {
      const list = marks(el);
      const at = list.indexOf(this.artic);
      if (off ? at < 0 : at >= 0) continue; // already as the run will be
      this.mementos.push({ el, before: { ...el.attrs } });
      if (off) list.splice(at, 1);
      else list.push(this.artic);
      if (list.length) el.attrs["artic"] = list.join(" ");
      else delete el.attrs["artic"];
      dirty.push(region);
    }
    return dirty;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.el.attrs = { ...m.before };
    return [];
  }
}

/** Cycle the <dynam> anchored at the event: none -> p -> f -> none. */
/**
 * Toggle fingering on a note/chord — <fing startid place="above"> control
 * events, text = the finger number; several stack vertically (Verovio
 * renders them; <fingGrp> is unsupported there, so plural = plural <fing>).
 *  - plain (additive=false): SET the fingering — replaces whatever is
 *    there; the same single number again removes it.
 *  - additive=true: add one more finger; an already-present number is
 *    removed instead (per-number toggle within the set).
 */
/** The fing texts anchored at an event (for the finger-change editor). */
export function fingTextsAt(measure: CoreElement, targetId: string): string[] {
  return childElements(measure)
    .filter((c) => c.tag === "fing" && (c.attrs["startid"] ?? "").replace(/^#/, "") === targetId)
    .map((el) => el.children.filter((c): c is string => typeof c === "string").join(""));
}

/**
 * The hidden rest: a rest becomes a `<space>` — time that passes and is not
 * drawn — and a space a rest, under the same id, with its length, in its
 * place (phase 14, slice 5; the Album campaign: 394 rests in 36 pieces
 * stand in the print as nothing, a second voice that sings for part of a
 * measure, and were saved as visible rests).
 *
 * Several ids are ONE toggle: every rest among them is hidden while any is
 * visible, and all are shown when all are hidden; the notes of a run are
 * passed over. A whole-measure rest is refused: a voice silent for whole
 * measures is taken out of them, not hidden.
 */
export class ToggleSpaceCommand implements Command {
  readonly label = "hide / show rest";
  /** What the last apply did. */
  made: "hidden" | "shown" | null = null;
  private mementos: { parent: CoreElement; at: number; before: CoreElement; after: CoreElement }[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.region = [];
    this.made = null;
    const targets: { parent: CoreElement; at: number; el: CoreElement; region: DirtyRegion }[] = [];
    for (const id of this.ids) {
      const ref = ctx.index.byId.get(id);
      const measure = ref && ctx.score.measures[ref.measureIndex];
      const hit = measure && locateWithParent(measure, id);
      if (!ref || !hit) continue;
      if (hit.el.tag === "mRest" || hit.el.tag === "mSpace") {
        if (this.ids.length === 1) throw new Error("a whole-measure rest is not hidden — a voice silent for whole measures is taken out of them (the voice menu: remove this voice, from this measure on)");
        continue;
      }
      if (hit.el.tag !== "rest" && hit.el.tag !== "space") continue;
      targets.push({ parent: hit.parent, at: hit.at, el: hit.el, region: { measureIndex: ref.measureIndex, staffN: ref.staffN } });
    }
    if (targets.length === 0) throw new Error("only a rest is hidden or shown — there is none here");
    const hide = targets.some((t) => t.el.tag === "rest");
    for (const t of targets) {
      if ((t.el.tag === "rest") !== hide) continue; // already as the run will be
      const after: CoreElement = { ...t.el, tag: hide ? "space" : "rest", attrs: { ...t.el.attrs } };
      t.parent.children[t.at] = after;
      this.mementos.push({ parent: t.parent, at: t.at, before: t.el, after });
      this.region.push(t.region);
    }
    this.made = hide ? "hidden" : "shown";
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.parent.children[m.at] = m.before;
    return this.region;
  }
}

/**
 * The side of the staff a NEW fingering takes, where the print would put it
 * (phase 14, slice 7; every one of the Album campaign's 43 pieces has the
 * left hand's and the lower voice's fingerings below the staff): below, when
 * the note stands on the bottom staff of a braced group — a keyboard's left
 * hand — or in a voice other than its staff's first; above otherwise. A
 * fingering already on the note says more: the session asks this only for a
 * note that has none.
 */
export function fingSide(score: CoreScore, index: EventIndex, targetId: string): "above" | "below" {
  const ref = index.byId.get(targetId);
  if (!ref) return "above";
  const measure = score.measures[ref.measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
  const voices = staff ? childElements(staff).filter((c) => c.tag === "layer").map((l) => Number(l.attrs["n"] ?? "1")) : [];
  if (voices.length > 1 && ref.layerN !== Math.min(...voices)) return "below";
  const braced = (grp: CoreElement): boolean => {
    for (const c of childElements(grp)) {
      if (c.tag !== "staffGrp") continue;
      const staves = childElements(c).filter((d) => d.tag === "staffDef").map((d) => Number(d.attrs["n"] ?? "1"));
      if (c.attrs["symbol"] === "brace" && staves.length > 1 && staves[staves.length - 1] === ref.staffN) return true;
      if (braced(c)) return true;
    }
    return false;
  };
  return braced(score.scoreDef) ? "below" : "above";
}

/**
 * The flip key: the marks of a note that take a side of the staff change
 * sides — its fingerings, all of them together; with none, its fermata
 * (below, it is drawn inverted); with neither, the dynamic or the hairpin
 * that starts on it; then its direction; then its tempo word. Each
 * element's attributes are restored whole on revert.
 */
export class FlipPlaceCommand implements Command {
  readonly label = "flip to the other side of the staff";
  /** What the last apply did: "fingering below", "fermata above" … */
  said = "";
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("flip target not found");
    const on = (tag: string) => childElements(measure).filter((c) => c.tag === tag && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId);
    const flip = (els: CoreElement[], what: string, standing: "above" | "below", inverted = false): void => {
      const to = (els[0]!.attrs["place"] ?? standing) === "below" ? "above" : "below";
      for (const el of els) {
        this.mementos.push({ el, before: { ...el.attrs } });
        el.attrs["place"] = to;
        if (inverted) {
          if (to === "below") el.attrs["form"] = "inv";
          else delete el.attrs["form"];
        }
      }
      this.said = `${what} ${to}`;
    };
    const fings = on("fing");
    const fermatas = on("fermata");
    // a swell under one note is two hairpins, and the second names no note (swell.ts): it turns with the first
    const hairpins = on("hairpin").flatMap((h) => { const second = swellPartner(measure, h); return second ? [h, second] : [h]; });
    const dynamics = [...on("dynam"), ...hairpins];
    const directions = on("dir");
    const tempos = on("tempo");
    if (fings.length) flip(fings, "fingering", "above");
    else if (fermatas.length) flip(fermatas, "fermata", "above", true);
    else if (dynamics.length) flip(dynamics, dynamics[0]!.tag === "dynam" ? "dynamic" : "hairpin", "below");
    else if (directions.length) flip(directions, "direction", "below");
    else if (tempos.length) flip(tempos, "tempo word", "above");
    else throw new Error("nothing on this note takes a side of the staff (a fingering, a fermata, a dynamic, words)");
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.el.attrs = { ...m.before };
    return this.region;
  }
}

/**
 * Breath marks: none → `<breath>` (the comma) → `<caesura>` → none, after the
 * note or chord they follow (phase 14, slice 7; ten pieces of the Album
 * campaign, 22 times, with no command for either).
 */
export class BreathCycleCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "breath mark / caesura";
  /** What the note carries after the last apply. */
  made: "breath" | "caesura" | null = null;
  private memento: { measure: CoreElement; before: CoreElement["children"] } | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("breath mark target not found");
    const mine = (c: CoreElement | string): c is CoreElement => typeof c !== "string" && (c.tag === "breath" || c.tag === "caesura") && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId;
    const has = measure.children.find(mine);
    // A breath mark follows a note — none is WRITTEN on a rest. But one can stand on a rest: a mark of
    // the moment stays when the note under it is deleted (stranded.ts), and its own key has to be able
    // to take it off there: on a rest that has one, the key removes it.
    const sounding = ref.tag === "note" || ref.tag === "chord";
    if (!sounding && !has) throw new Error("a breath mark follows a note or a chord");
    this.made = !sounding ? null : !has ? "breath" : has.tag === "breath" ? "caesura" : null;
    this.memento = { measure, before: [...measure.children] };
    measure.children = measure.children.filter((c) => !mine(c));
    if (this.made) measure.children.push({ tag: this.made, attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}` }, children: [] });
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) this.memento.measure.children = [...this.memento.before];
    return this.region;
  }
}

/**
 * One fingering of a note's stack rewritten in place — the finger-change
 * keys on a note that has several (phase 14; the Album campaign's bug 8: a
 * change like 4-5 was refused wherever a second finger stood on the note —
 * twelve times, and each time the print has the change on the LAST one of
 * the stack). The `<fing>` keeps its id and its place among the others;
 * the last one with the text `from` is the one rewritten.
 */
export class ChangeFingCommand implements Command {
  readonly label: string;
  private memento: { el: CoreElement; before: CoreElement["children"] } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly from: string,
    private readonly to: string,
  ) {
    this.label = `fingering ${from} → ${to}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = null;
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("fingering target not found");
    const textOf = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("");
    const mine = childElements(measure).filter((c) => c.tag === "fing" && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId && textOf(c) === this.from);
    const el = mine[mine.length - 1];
    if (!el) throw new Error(`no fingering ${this.from} on this note`);
    this.memento = { el, before: [...el.children] };
    el.children = [this.to];
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) this.memento.el.children = [...this.memento.before];
    return this.region;
  }
}

export class ToggleFingCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private removed: { at: number; el: CoreElement }[] = [];
  private addedEl: CoreElement | null = null;
  private measure: CoreElement | null = null;
  private region: DirtyRegion[] = [];
  /** A row's text as it was, when this press lengthened one. */
  private rowBefore: { el: CoreElement; children: CoreElement["children"] } | null = null;

  constructor(
    private readonly targetId: string,
    private readonly finger: string,
    private readonly additive = false,
    /** The side a NEW fingering takes when the note has none yet (`fingSide` says where the print would put it); one added to a stack takes the stack's. */
    private readonly place: "above" | "below" = "above",
  ) {
    this.label = `${additive ? "add" : "set"} fingering ${finger}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("fingering target not found");
    if (ref.tag !== "note" && ref.tag !== "chord") throw new Error("fingering attaches to notes or chords");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    this.removed = [];
    this.addedEl = null;
    this.rowBefore = null;
    this.measure = measure;
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const mine: { at: number; el: CoreElement }[] = [];
    measure.children.forEach((c, at) => {
      if (typeof c !== "string" && c.tag === "fing" && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId) mine.push({ at, el: c });
    });
    const textOf = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("");
    const hit = mine.find((m) => textOf(m.el) === this.finger);
    const remove = (entries: { at: number; el: CoreElement }[]) => {
      for (const e of [...entries].sort((a, b) => b.at - a.at)) {
        measure.children.splice(e.at, 1);
        this.removed.push(e);
      }
    };
    const side = this.additive ? (mine[0]?.el.attrs["place"] ?? this.place) : this.place;
    const add = () => {
      const fing: CoreElement = { tag: "fing", attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}`, place: side }, children: [this.finger] };
      measure.children.push(fing);
      this.addedEl = fing;
    };
    // A ROW — one fingering whose text is several fingers, "131" over an ornament (signs.ts, FingerRowCommand) —
    // takes one more at its end, and may repeat a finger: there is no number in it to toggle off.
    const row = this.additive && mine.length === 1 && /^[1-5]{2,}$/.test(textOf(mine[0]!.el)) ? mine[0]!.el : null;
    if (row) {
      this.rowBefore = { el: row, children: [...row.children] };
      row.children = [textOf(row) + this.finger];
    } else if (this.additive) {
      if (hit) remove([hit]);
      else add();
    } else {
      if (hit && mine.length === 1) remove([hit]); // same single number -> off
      else {
        remove(mine);
        add();
      }
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.rowBefore) this.rowBefore.el.children = [...this.rowBefore.children];
    const measure = this.measure;
    if (!measure) return [];
    if (this.addedEl) {
      const i = measure.children.indexOf(this.addedEl);
      if (i >= 0) measure.children.splice(i, 1);
    }
    // Removals were recorded high-to-low; restore low-to-high.
    for (const r of [...this.removed].reverse()) measure.children.splice(r.at, 0, r.el);
    return this.region;
  }
}

/**
 * Cycle a hairpin over [startId, endId]: none -> crescendo -> decrescendo
 * -> none. The <hairpin> lives in the START measure (a span control event
 * — tile segmentation stubs it across boundaries like slurs). One undo
 * step per press.
 */
export class CycleHairpinCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "cycle hairpin";
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly startId: string,
    private readonly endId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
    let a = ctx.index.byId.get(this.startId);
    let b = ctx.index.byId.get(this.endId);
    if (!a || !b) throw new Error("hairpin endpoints not found");
    if (a.id === b.id) throw new Error("a hairpin needs two different events");
    if (a.staffN !== b.staffN || a.layerN !== b.layerN) throw new Error("hairpin endpoints must share a staff and layer");
    if (a.measureIndex > b.measureIndex || (a.measureIndex === b.measureIndex && a.eventIndex > b.eventIndex)) [a, b] = [b, a];
    const measure = ctx.score.measures[a.measureIndex];
    if (!measure) throw new Error("start measure not found");
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) this.region.push({ measureIndex: m, staffN: a.staffN });
    const existing = childElements(measure).find(
      (c) => c.tag === "hairpin" && deref(c.attrs["startid"]) === a!.id && deref(c.attrs["endid"]) === b!.id,
    ) ?? null;
    if (!existing) {
      const hairpin: CoreElement = {
        tag: "hairpin",
        attrs: { "xml:id": this.minted.next(), staff: String(a.drawnStaffN), form: "cres", startid: `#${a.id}`, endid: `#${b.id}` },
        children: [],
      };
      measure.children.push(hairpin);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: hairpin };
    } else if (existing.attrs["form"] === "cres") {
      const at = measure.children.indexOf(existing);
      const next: CoreElement = { ...existing, attrs: { ...existing.attrs, form: "dim" }, children: [...existing.children] };
      measure.children[at] = next;
      this.memento = { measure, at, before: existing, after: next };
    } else {
      const at = measure.children.indexOf(existing);
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: existing, after: null };
    }
    // New measures array -> the tile span-end index rebuilds (stale index
    // would drop the incoming stub on the end tile — the slur lesson).
    refreshScore(ctx.score);
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    refreshScore(ctx.score);
    return this.region;
  }
}

export type MarkKind = "fermata" | "coda";
/** The repeat marks the coda key cycles, by name (1.3.8: the pen writes one). */
export type RepeatMark = "coda" | "toCoda" | "segno" | "fine" | "dalSegno" | "daCapo";
const REPEAT_MARK_INDEX: Record<RepeatMark, number> = { coda: 0, toCoda: 1, segno: 2, fine: 3, dalSegno: 4, daCapo: 5 };

/**
 * The o-key cycle, in order. "To Coda" shares func="coda" with the coda
 * SIGN — MEI has no separate func — the TEXT CONTENT is the difference:
 * bare = the 𝄌 destination glyph, text = the jump-out marker (Verovio
 * renders whichever is present).
 */
const REPEAT_MARKS: { func: string; text?: string }[] = [
  { func: "coda" },
  { func: "coda", text: "To Coda" },
  { func: "segno" },
  { func: "fine" },
  { func: "dalSegno" },
  { func: "daCapo" },
];

const markText = (el: CoreElement): string => el.children.filter((c): c is string => typeof c === "string").join("");

/** Which cycle state an existing repeatMark is in (-1 = unknown). */
const repeatMarkState = (el: CoreElement): number => REPEAT_MARKS.findIndex((m) => m.func === el.attrs["func"] && (m.text ?? "") === markText(el).trim());

/**
 * Toggle a single mark on an event: fermata (<fermata>) or coda
 * (<repeatMark func="coda"> — MEI 5's repeat-mark element, which Verovio
 * renders). Same shape as the dynam toggle: one control event anchored by
 * startid in the event's measure.
 */
export class ToggleMarkCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  /**
   * `to`, with the coda kind: that repeat mark by name instead of the next in
   * the cycle — off when the event has it already, replacing another.
   */
  constructor(
    private readonly targetId: string,
    private readonly kind: MarkKind,
    private readonly to?: RepeatMark,
  ) {
    this.label = to && kind === "coda" ? `repeat mark ${to}` : `toggle ${kind}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error(`${this.kind} target not found`);
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    const tag = this.kind === "fermata" ? "fermata" : "repeatMark";
    const existing = childElements(measure).find(
      (c) => c.tag === tag && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId,
    ) ?? null;
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const state = existing && this.kind === "coda" ? repeatMarkState(existing) : -1;
    const wanted = this.kind === "coda" && this.to ? REPEAT_MARK_INDEX[this.to] : -1;
    const replaceWith = (nextMark: { func: string; text?: string }) => {
      const at = measure.children.indexOf(existing!);
      const next: CoreElement = { ...existing!, attrs: { ...existing!.attrs, func: nextMark.func }, children: nextMark.text ? [nextMark.text] : [] };
      measure.children[at] = next;
      this.memento = { measure, at, before: existing, after: next };
    };
    if (existing && wanted >= 0 && wanted !== state) {
      replaceWith(REPEAT_MARKS[wanted]!);
    } else if (existing && wanted < 0 && this.kind === "coda" && state >= 0 && state < REPEAT_MARKS.length - 1) {
      // the repeat-mark key cycles: coda -> To Coda -> segno -> fine ->
      // dal segno -> da capo -> off
      replaceWith(REPEAT_MARKS[state + 1]!);
    } else if (existing) {
      const at = measure.children.indexOf(existing);
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: existing, after: null };
    } else {
      const attrs: Record<string, string> = { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}` };
      const mark = this.kind === "coda" ? REPEAT_MARKS[Math.max(wanted, 0)]! : null;
      if (mark) attrs["func"] = mark.func;
      const el: CoreElement = { tag, attrs, children: mark?.text ? [mark.text] : [] };
      measure.children.push(el);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: el };
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    return this.region;
  }
}

export type OrnamentState = "none" | "arpeg" | "btrem" | "trill" | "mordent" | "turn";

/**
 * One key circles the five ornaments: arpeggio → tremolo → trill →
 * mordent → turn → none. Arpeggio only makes sense on chords (single notes
 * skip straight to tremolo). Mixed encodings, hidden behind the cycle:
 * arpeg/trill/mordent/turn are startid control events; tremolo WRAPS the
 * event in <bTrem unitdur="16"> (ids untouched — the index walks
 * containers). Given `to`, the command goes straight to that ornament
 * instead (the pen writes one by name, 2026-11-02) — and off, when the
 * event has it already, as the other marks toggle.
 */
export class OrnamentCycleCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private steps: (
    | { op: "removeControl"; measure: CoreElement; at: number; el: CoreElement }
    | { op: "addControl"; measure: CoreElement; el: CoreElement }
    | { op: "wrap"; parent: CoreElement; at: number; wrapper: CoreElement }
    | { op: "unwrap"; parent: CoreElement; at: number; wrapper: CoreElement }
  )[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly to?: Exclude<OrnamentState, "none">,
  ) {
    this.label = to ? `ornament ${to}` : "cycle ornament";
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.steps = [];
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("ornament target not found");
    if (ref.tag !== "note" && ref.tag !== "chord") throw new Error("ornaments attach to notes or chords");
    if (this.to === "arpeg" && ref.tag !== "chord") throw new Error("an arpeggio needs a chord");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!measure || !hit) throw new Error("ornament target not in measure");
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
    // (a bracket beside a chord is an <arpeg order="nonarp"> too: not an ornament, and the bracket key's)
    const control = (tag: string) => childElements(measure).find((c) => c.tag === tag && deref(c.attrs["startid"]) === this.targetId && !(tag === "arpeg" && c.attrs["order"] === "nonarp")) ?? null;

    // A delayed turn — played after the note, drawn after it — is the turn's next step on the key
    // (the user, 2026-11-27: "the cycle"); by name (the pen's `to`) a turn is the plain one.
    type Step = OrnamentState | "delayed";
    const current: Step =
      hit.parent.tag === "bTrem" ? "btrem"
      : control("arpeg") ? "arpeg"
      : control("trill") ? "trill"
      : control("mordent") ? "mordent"
      : control("turn") ? (control("turn")!.attrs["delayed"] === "true" ? "delayed" : "turn")
      : "none";
    const order: Step[] = ref.tag === "chord" ? ["none", "arpeg", "btrem", "trill", "mordent", "turn", "delayed"] : ["none", "btrem", "trill", "mordent", "turn", "delayed"];
    const next: Step = this.to ? (this.to === current ? "none" : this.to) : order[(order.indexOf(current) + 1) % order.length]!;

    const removeControl = (tag: string) => {
      const el = control(tag)!;
      const at = measure.children.indexOf(el);
      measure.children.splice(at, 1);
      this.steps.push({ op: "removeControl", measure, at, el });
    };
    const addControl = (tag: string, extra: Record<string, string> = {}) => {
      const el: CoreElement = { tag, attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}`, ...extra }, children: [] };
      measure.children.push(el);
      this.steps.push({ op: "addControl", measure, el });
    };
    // leave the current state…
    if (current === "arpeg") removeControl("arpeg");
    else if (current === "trill") removeControl("trill");
    else if (current === "mordent") removeControl("mordent");
    else if (current === "turn" || current === "delayed") removeControl("turn");
    else if (current === "btrem") {
      const wrapper = hit.parent;
      const gp = locateWithParent(measure, wrapper.attrs["xml:id"] ?? "");
      if (!gp) throw new Error("tremolo wrapper not found");
      gp.parent.children.splice(gp.at, 1, ...wrapper.children);
      this.steps.push({ op: "unwrap", parent: gp.parent, at: gp.at, wrapper });
    }
    // …and enter the next one
    if (next === "arpeg") addControl("arpeg");
    else if (next === "trill") addControl("trill");
    else if (next === "mordent") addControl("mordent", { form: "upper" });
    else if (next === "turn") addControl("turn");
    else if (next === "delayed") addControl("turn", { delayed: "true" });
    else if (next === "btrem") {
      const fresh = locateWithParent(measure, this.targetId)!;
      const wrapper: CoreElement = { tag: "bTrem", attrs: { "xml:id": this.minted.next(), unitdur: "16" }, children: [fresh.el] };
      fresh.parent.children.splice(fresh.at, 1, wrapper);
      this.steps.push({ op: "wrap", parent: fresh.parent, at: fresh.at, wrapper });
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const s of [...this.steps].reverse()) {
      if (s.op === "removeControl") s.measure.children.splice(s.at, 0, s.el);
      else if (s.op === "addControl") {
        const i = s.measure.children.indexOf(s.el);
        if (i >= 0) s.measure.children.splice(i, 1);
      } else if (s.op === "wrap") {
        s.parent.children.splice(s.at, 1, ...s.wrapper.children);
      } else {
        s.parent.children.splice(s.at, s.wrapper.children.length, s.wrapper);
      }
    }
    return this.region;
  }
}

/**
 * Cycle a two-note pair (different pitches, adjacent, same container) into
 * grace + main: none → acciaccatura (slashed) → appoggiatura → none. The
 * grace note keeps its written duration but counts zero time, so its time
 * FOLDS into the main note (like a merge); un-gracing gives it back. The
 * fold requires the sum / difference to be one written duration.
 */
/** The marks that stand on their own in a measure, beside the event they start on, and go as one element. */
export const CONTROL_MARK_TAGS: ReadonlySet<string> = new Set(["dynam", "fing", "fermata", "trill", "mordent", "turn", "arpeg", "repeatMark"]);

/**
 * Remove one such mark by its id — a dynamic, a fingering, a fermata, an
 * ornament, a repeat mark — whatever its state (the pen's eraser,
 * 2026-11-02; the keys toggle by the event instead). Not a pedal, which
 * is two elements, nor what is an attribute of its note (an articulation,
 * an accidental, a dot).
 */
export class RemoveControlCommand implements Command {
  readonly label: string;
  private memento: { measure: CoreElement; at: number; el: CoreElement } | null = null;
  private region: DirtyRegion[] = [];
  /** The event the mark was on, once removed. */
  startId: string | null = null;

  constructor(private readonly id: string) {
    this.label = "remove mark";
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = null;
    for (let m = 0; m < ctx.score.measures.length; m++) {
      const measure = ctx.score.measures[m]!;
      const at = measure.children.findIndex((c) => typeof c !== "string" && c.attrs["xml:id"] === this.id);
      if (at < 0) continue;
      const el = measure.children[at] as CoreElement;
      if (!CONTROL_MARK_TAGS.has(el.tag)) throw new Error(`${el.tag} is not a mark that can be removed on its own`);
      measure.children.splice(at, 1);
      this.memento = { measure, at, el };
      this.startId = (el.attrs["startid"] ?? "").replace(/^#/, "") || null;
      this.region = [{ measureIndex: m, staffN: Number(el.attrs["staff"] ?? "1") }];
      return this.region;
    }
    throw new Error(`no mark "${this.id}"`);
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) this.memento.measure.children.splice(this.memento.at, 0, this.memento.el);
    return this.region;
  }
}

/**
 * The grace cycle on two adjacent events (the `m` key on a pair of different
 * pitch): the FIRST becomes a grace of the note after it — slashed
 * (acciaccatura) → plain (appoggiatura) → none. A grace takes no time, so
 * on the way in the first event's written time goes to the note it leans
 * on, and on the way out that note hands it back; the measure's length
 * never changes.
 *
 * Either event may be a chord (2026-11-27; the Album campaign's bug 6 — a
 * grace before a chord, and a grace chord, were refused 20 times). The note
 * leaned on is the next one that is not itself a grace, so a note before a
 * grace joins its group, and groups of any length are built a pair at a
 * time.
 */
export class ToggleGraceCommand implements Command {
  readonly label = "cycle grace note";
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly firstId: string,
    private readonly secondId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    const a = ctx.index.byId.get(this.firstId);
    const b = ctx.index.byId.get(this.secondId);
    if (!a || !b) throw new Error("grace pair not found");
    if (a.measureIndex !== b.measureIndex || a.staffN !== b.staffN || a.layerN !== b.layerN) throw new Error("grace pair must sit in one measure, staff, and voice");
    const measure = ctx.score.measures[a.measureIndex]!;
    const h1 = locateWithParent(measure, this.firstId);
    const h2 = locateWithParent(measure, this.secondId);
    if (!h1 || !h2) throw new Error("grace pair not found");
    if (h1.parent !== h2.parent || h2.at !== h1.at + 1) throw new Error("grace pair must be adjacent notes");
    const pitched = (e: CoreElement): boolean => e.tag === "note" || e.tag === "chord";
    if (!pitched(h1.el) || !pitched(h2.el)) throw new Error("a grace and the note it leans on are notes or chords");
    this.region = [{ measureIndex: a.measureIndex, staffN: a.staffN }];
    const grace = h1.el;
    // The note the grace leans on: the next one that is not itself a grace.
    // When the second of the pair IS a grace, the first joins its group — and
    // its time goes to the group's main note, never to the grace beside it
    // (which takes none; until 2026-11-27 it went there, and the measure
    // came out short).
    let main: CoreElement | undefined;
    for (let i = h2.at; i < h2.parent.children.length; i++) {
      const c = h2.parent.children[i];
      if (c === undefined || typeof c === "string") continue;
      if (!pitched(c)) break;
      if (!c.attrs["grace"]) {
        main = c;
        break;
      }
    }
    if (!main) throw new Error("a grace note needs a note after it to lean on");
    this.mementos.push({ el: grace, before: { ...grace.attrs } }, { el: main, before: { ...main.attrs } });
    const written = (el: CoreElement): Fraction => {
      const base = el.attrs["dur"] === "breve" ? frac(2, 1) : frac(1, Number(el.attrs["dur"]));
      const dots = Number(el.attrs["dots"] ?? "0");
      return { num: base.num * (2 ** (dots + 1) - 1), den: base.den * 2 ** dots };
    };
    const asSingle = (v: Fraction, what: string): { dur: string; dots?: number } => {
      if (v.num <= 0) throw new Error(`${what}: nothing left for the main note`);
      const parts = decomposeDuration(v);
      if (parts.length !== 1) throw new Error(`${what}: not one written duration`);
      return parts[0]!;
    };
    const state = grace.attrs["grace"] === "unacc" ? "unacc" : grace.attrs["grace"] === "acc" ? "acc" : "none";
    if (state === "none") {
      const sum = asSingle(fAdd(written(grace), written(main)), "grace fold");
      main.attrs["dur"] = sum.dur;
      if (sum.dots) main.attrs["dots"] = String(sum.dots);
      else delete main.attrs["dots"];
      grace.attrs["grace"] = "unacc";
      grace.attrs["stem.mod"] = "1slash";
    } else if (state === "unacc") {
      grace.attrs["grace"] = "acc";
      delete grace.attrs["stem.mod"];
    } else {
      const rest = asSingle(fAdd(written(main), { num: -written(grace).num, den: written(grace).den }), "grace unfold");
      main.attrs["dur"] = rest.dur;
      if (rest.dots) main.attrs["dots"] = String(rest.dots);
      else delete main.attrs["dots"];
      delete grace.attrs["grace"];
      delete grace.attrs["stem.mod"];
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.el.attrs = { ...m.before };
    return this.region;
  }
}

/**
 * Toggle a pedal line over [startId, endId]: <pedal dir="down"> at the
 * start, <pedal dir="up"> at the end — each anchored in its own measure.
 *
 * Since a sign can stand on one event alone (alone.ts, 2026-11-27) an end
 * may be there already, and an end may be a CHANGE (`dir="bounce"`: the
 * release of one pedal and the Ped. of the next in one sign):
 *  - the pedal STANDS when the start has a Ped. or a change and the end a
 *    release or a change: the key takes it away — a Ped. and a release
 *    go, a change keeps the half that is the other pedal's (it becomes a
 *    release at the start, a Ped. at the end);
 *  - else the key writes what is missing: a Ped. alone at the start gets
 *    its release at the end.
 */
export class TogglePedalCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "toggle pedal";
  private removed: { measure: CoreElement; at: number; el: CoreElement }[] = [];
  private added: { measure: CoreElement; el: CoreElement }[] = [];
  private turned: { el: CoreElement; before: Record<string, string> }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly startId: string,
    private readonly endId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.removed = [];
    this.added = [];
    this.turned = [];
    const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
    let a = ctx.index.byId.get(this.startId);
    let b = ctx.index.byId.get(this.endId);
    if (!a || !b) throw new Error("pedal endpoints not found");
    if (a.id === b.id) throw new Error("a pedal needs two different events");
    if (a.staffN !== b.staffN) throw new Error("pedal endpoints must share a staff");
    if (a.measureIndex > b.measureIndex || (a.measureIndex === b.measureIndex && a.eventIndex > b.eventIndex)) [a, b] = [b, a];
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) this.region.push({ measureIndex: m, staffN: a.staffN });
    const mA = ctx.score.measures[a.measureIndex]!;
    const mB = ctx.score.measures[b.measureIndex]!;
    const sign = (measure: CoreElement, id: string, dir: "down" | "up") =>
      childElements(measure).find((c) => c.tag === "pedal" && (c.attrs["dir"] === dir || c.attrs["dir"] === "bounce") && deref(c.attrs["startid"]) === id) ?? null;
    const down = sign(mA, a.id, "down");
    const up = sign(mB, b.id, "up");
    if (down && up) {
      for (const [measure, el, keeps] of [[mA, down, "up"], [mB, up, "down"]] as const) {
        if (el.attrs["dir"] === "bounce") {
          // the change keeps the half that is the neighbouring pedal's
          this.turned.push({ el, before: { ...el.attrs } });
          el.attrs["dir"] = keeps;
          continue;
        }
        const at = measure.children.indexOf(el);
        measure.children.splice(at, 1);
        this.removed.push({ measure, at, el });
      }
    } else {
      for (const [measure, id, dir, there] of [[mA, a.id, "down", down], [mB, b.id, "up", up]] as const) {
        if (there) continue;
        const el: CoreElement = { tag: "pedal", attrs: { "xml:id": this.minted.next(), staff: String(staffForMark(ctx.score, "pedal", a.drawnStaffN)), startid: `#${id}`, dir }, children: [] };
        measure.children.push(el);
        this.added.push({ measure, el });
      }
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const ad of [...this.added].reverse()) {
      const i = ad.measure.children.indexOf(ad.el);
      if (i >= 0) ad.measure.children.splice(i, 1);
    }
    for (const r of [...this.removed].reverse()) r.measure.children.splice(r.at, 0, r.el);
    for (const t of [...this.turned].reverse()) {
      for (const k of Object.keys(t.el.attrs)) delete t.el.attrs[k];
      Object.assign(t.el.attrs, t.before);
    }
    return this.region;
  }
}

/**
 * Simile: replace one BEAT at the target with <beatRpt/> (the slash),
 * consuming events exactly like overwrite entry; on a beatRpt target the
 * toggle turns it back into a one-beat rest. The duration model treats
 * beatRpt as an unresolved beat (validation skips such layers).
 */
export class BeatRepeatCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "toggle simile";
  private memento: SpliceMemento | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly beat: Fraction,
    private readonly unitDur: string,
    private readonly capacity: Fraction,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("simile target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    const hit = measure && locateWithParent(measure, this.targetId);
    if (!hit) throw new Error("simile target not in measure");
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    if (hit.el.tag === "beatRpt") {
      const rest: CoreElement = { tag: "rest", attrs: { "xml:id": this.minted.next(), dur: this.unitDur }, children: [] };
      hit.parent.children.splice(hit.at, 1, rest);
      this.memento = { parent: hit.parent, at: hit.at, removed: [hit.el], inserted: [rest] };
      return this.region;
    }
    const targetDur = hit.el.tag === "mRest" || hit.el.tag === "mSpace" || hit.el.tag === "mRpt" || hit.el.tag === "mRpt2" ? this.capacity : eventDuration(hit.el);
    if (targetDur === null) throw new Error("cannot read the target's duration");
    const removed: CoreElement[] = [hit.el];
    let covered = targetDur;
    let cursor = hit.at + 1;
    while (fCmp(covered, this.beat) < 0) {
      const next = hit.parent.children[cursor];
      if (next === undefined || typeof next === "string" || !EVENT_TAGS.has(next.tag)) {
        throw new Error("simile crosses a beam/tuplet/measure boundary");
      }
      const d = eventDuration(next);
      if (d === null) throw new Error("cannot consume an event of unknown duration");
      removed.push(next);
      covered = fAdd(covered, d);
      cursor++;
    }
    const remainder = fAdd(covered, { num: -this.beat.num, den: this.beat.den });
    const beatRpt: CoreElement = { tag: "beatRpt", attrs: { "xml:id": this.minted.next() }, children: [] };
    const inserted = [beatRpt, ...makeRests(remainder, this.minted.next)];
    hit.parent.children.splice(hit.at, removed.length, ...inserted);
    this.memento = { parent: hit.parent, at: hit.at, removed, inserted };
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return this.region;
  }
}

/**
 * Measure-repeat cycle at (measure, staff, voice): content → % (mRpt) →
 * %% (mRpt2, claiming the NEXT measure with an mSpace) → empty (mRest).
 * The original content comes back with undo, not by cycling.
 */
export class MeasureRepeatCycleCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "cycle measure repeat";
  private mementos: { layer: CoreElement; before: (CoreElement | string)[] }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly measureIndex: number,
    private readonly staffN: number,
    private readonly layerN: number,
  ) {}

  private layerAt(ctx: CommandContext, m: number): CoreElement | null {
    const measure = ctx.score.measures[m];
    if (!measure) return null;
    const staff = childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === this.staffN);
    if (!staff) return null;
    return childElements(staff).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === this.layerN) ?? null;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    const layer = this.layerAt(ctx, this.measureIndex);
    if (!layer) throw new Error("no voice here for a measure repeat");
    if (ctx.score.measures[this.measureIndex]?.attrs["metcon"] === "false") throw new Error("a measure repeat stands for a whole measure — this one is short (alt+p fills it out)");
    const swap = (l: CoreElement, tag: string) => {
      this.mementos.push({ layer: l, before: l.children });
      l.children = [{ tag, attrs: { "xml:id": this.minted.next() }, children: [] }];
    };
    const kids = childElements(layer);
    const single = kids.length === 1 ? kids[0]!.tag : "";
    this.region = [{ measureIndex: this.measureIndex, staffN: this.staffN }];
    if (single === "mRpt") {
      const next = this.layerAt(ctx, this.measureIndex + 1);
      if (!next) throw new Error("%% needs a following measure with this voice");
      swap(layer, "mRpt2");
      swap(next, "mSpace");
      this.region.push({ measureIndex: this.measureIndex + 1, staffN: this.staffN });
    } else if (single === "mRpt2") {
      swap(layer, "mRest");
      const next = this.layerAt(ctx, this.measureIndex + 1);
      const nextKids = next ? childElements(next) : [];
      if (next && nextKids.length === 1 && nextKids[0]!.tag === "mSpace") {
        swap(next, "mRest");
        this.region.push({ measureIndex: this.measureIndex + 1, staffN: this.staffN });
      }
    } else {
      swap(layer, "mRpt");
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.layer.children = m.before;
    return this.region;
  }
}

/** Written values, longest first: a triplet's members are one step shorter than the event it is made from. */
const TUPLET_VALUES = ["breve", "1", "2", "4", "8", "16", "32", "64", "128"];

/**
 * Tuplets from a selection: 3 events → triplet (3:2), 6 → sextuplet (6:4).
 * Wrapping shrinks the run to numbase/num of its written time, so the
 * freed time becomes rests AFTER the tuplet (duration invariant intact);
 * a selection inside an existing tuplet unwraps it, consuming those rests
 * back. Refuses runs whose freed time is not expressible as rests
 * (mixed-duration corner cases) and unwraps without enough rests after.
 *
 * ONE event (2026-11-27; the Album campaign's bug 5 — three events typed
 * at full value do not fit a measure's last beat, and 23 triplets were
 * saved as rests): the event becomes a triplet that fills exactly its own
 * time — itself at half its value as the first member, keeping its id and
 * everything on it, and two rests of that value after it. A quarter rest
 * is three eighth rests in the time of two. Inside the tuplet the editor
 * already does the rest: a note on each member, a longer value that takes
 * the next member, a merge, a dot. And its reverse: a tuplet that holds
 * only rests folds into rests of the time it fills, needing nothing after
 * it — so a triplet at the end of a measure can be taken away again.
 */
export class TupletCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "toggle tuplet";
  private memento: SpliceMemento | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    if (this.ids.length === 0) throw new Error("nothing selected");
    const refs = this.ids.map((id) => {
      const r = ctx.index.byId.get(id);
      if (!r) throw new Error("tuplet target not found");
      return r;
    });
    const first = refs[0]!;
    if (!refs.every((r) => r.measureIndex === first.measureIndex && r.staffN === first.staffN && r.layerN === first.layerN)) {
      throw new Error("a tuplet lives in one measure, staff, and voice");
    }
    const measure = ctx.score.measures[first.measureIndex]!;
    const hits = this.ids.map((id) => {
      const h = locateWithParent(measure, id);
      if (!h) throw new Error("tuplet target not in measure");
      return h;
    });
    this.region = [{ measureIndex: first.measureIndex, staffN: first.staffN }];
    const parent = hits[0]!.parent;

    if (parent.tag === "tuplet") {
      // ---- unwrap ----
      const tupletHit = locateWithParent(measure, parent.attrs["xml:id"] ?? "");
      if (!tupletHit) throw new Error("tuplet wrapper not found");
      const num = Number(parent.attrs["num"] ?? "3");
      const numbase = Number(parent.attrs["numbase"] ?? "2");
      const events = childElements(parent).filter((c) => EVENT_TAGS.has(c.tag));
      let written = frac(0, 1);
      for (const e of events) {
        const d = eventDuration(e);
        if (d === null) throw new Error("cannot read a tuplet member's duration");
        written = fAdd(written, d);
      }
      const occupies = fMul(written, frac(numbase, num));
      if (events.length > 0 && events.every((e) => e.tag === "rest")) {
        // ---- fold: only rests in it — rests of the time it fills, nothing after it needed ----
        let folded: CoreElement[];
        try {
          folded = makeRests(occupies, this.minted.next);
        } catch {
          throw new Error("this tuplet's time cannot be written as rests");
        }
        tupletHit.parent.children.splice(tupletHit.at, 1, ...folded);
        this.memento = { parent: tupletHit.parent, at: tupletHit.at, removed: [tupletHit.el], inserted: folded };
        return this.region;
      }
      let extra = fAdd(written, { num: -occupies.num, den: occupies.den });
      // consume following RESTS in the tuplet's container for the growth
      const removed: CoreElement[] = [tupletHit.el];
      let cursor = tupletHit.at + 1;
      while (fCmp(extra, frac(0, 1)) > 0) {
        const next = tupletHit.parent.children[cursor];
        if (next === undefined || typeof next === "string" || next.tag !== "rest") {
          throw new Error("unwrapping needs the tuplet's freed time back as rests after it — or empty it (delete its notes) and it folds into a rest");
        }
        const d = eventDuration(next);
        if (d === null) throw new Error("cannot consume a rest of unknown duration");
        removed.push(next);
        extra = fAdd(extra, { num: -d.num, den: d.den });
        cursor++;
      }
      // extra <= 0: overshoot becomes rests again after the unwrapped run
      const overshoot = { num: -extra.num, den: extra.den };
      const inserted = [...parent.children.filter((c): c is CoreElement => typeof c !== "string"), ...makeRests(overshoot, this.minted.next)];
      tupletHit.parent.children.splice(tupletHit.at, removed.length, ...inserted);
      this.memento = { parent: tupletHit.parent, at: tupletHit.at, removed, inserted };
      return this.region;
    }

    if (hits.length === 1) {
      // ---- one event: a triplet filling its own time ----
      const { el, at } = hits[0]!;
      if (el.tag === "mRest") throw new Error("a triplet cannot be made of a measure rest — enter a rest of the triplet's length first");
      if (el.tag !== "note" && el.tag !== "chord" && el.tag !== "rest") throw new Error("a triplet is made of a note, a chord or a rest — or of 3 or 6 selected");
      if (el.attrs["grace"]) throw new Error("a grace note takes no time to divide");
      const dur = el.attrs["dur"];
      if (!dur) throw new Error("a triplet needs a written duration to divide");
      if (Number(el.attrs["dots"] ?? "0") > 0) throw new Error("a dotted value divides in three by itself — a triplet needs a plain one");
      const member = TUPLET_VALUES[TUPLET_VALUES.indexOf(dur) + 1];
      if (TUPLET_VALUES.indexOf(dur) < 0 || !member) throw new Error(`no shorter value than ${dur} to make a triplet of`);
      // a copy at the member's value: the element itself goes back untouched on revert
      const first: CoreElement = { ...el, attrs: { ...el.attrs, dur: member } };
      const rest = (): CoreElement => ({ tag: "rest", attrs: { "xml:id": this.minted.next(), dur: member }, children: [] });
      const tuplet: CoreElement = { tag: "tuplet", attrs: { "xml:id": this.minted.next(), num: "3", numbase: "2" }, children: [first, rest(), rest()] };
      parent.children.splice(at, 1, tuplet);
      this.memento = { parent, at, removed: [el], inserted: [tuplet] };
      return this.region;
    }

    // ---- wrap ----
    if (!hits.every((h) => h.parent === parent)) throw new Error("tuplet members must share a container");
    const sorted = [...hits].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.at !== sorted[0]!.at + i) throw new Error("tuplet members must be consecutive");
    }
    const ratio = this.ids.length === 3 ? { num: 3, numbase: 2 } : this.ids.length === 6 ? { num: 6, numbase: 4 } : null;
    if (!ratio) throw new Error("select 3 notes for a triplet or 6 for a sextuplet");
    let written = frac(0, 1);
    for (const h of sorted) {
      const d = eventDuration(h.el);
      if (d === null) throw new Error("tuplet members need written durations");
      written = fAdd(written, d);
    }
    const freed = fMul(written, frac(ratio.num - ratio.numbase, ratio.num));
    let rests: CoreElement[];
    try {
      rests = makeRests(freed, this.minted.next);
    } catch {
      throw new Error("this run's freed time cannot be written as rests — use equal durations");
    }
    const members = sorted.map((h) => h.el);
    const tuplet: CoreElement = { tag: "tuplet", attrs: { "xml:id": this.minted.next(), num: String(ratio.num), numbase: String(ratio.numbase) }, children: members };
    const inserted = [tuplet, ...rests];
    parent.children.splice(sorted[0]!.at, members.length, ...inserted);
    this.memento = { parent, at: sorted[0]!.at, removed: members, inserted };
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return this.region;
  }
}

export class CycleDynamCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "cycle dynamic";
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;

  /** Default = the volume cycle; the attack-intensity key passes
   * ["sf", "sfz", "rinf", "rfz"]. One <dynam> per note: a text from
   * OUTSIDE the given cycle is removed first (press again to start). */
  constructor(
    private readonly targetId: string,
    private readonly cycle: string[] = ["p", "mp", "mf", "f"],
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("dynamic target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    const existing = childElements(measure).find((c) => c.tag === "dynam" && c.attrs["startid"] === `#${this.targetId}`) ?? null;
    const value = existing?.children[0];
    // Through the cycle, then off: none -> [0] -> … -> [last] -> none.
    const NEXT: Record<string, string> = {};
    for (let i = 0; i + 1 < this.cycle.length; i++) NEXT[this.cycle[i]!] = this.cycle[i + 1]!;
    if (!existing) {
      const dynam: CoreElement = { tag: "dynam", attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}` }, children: [this.cycle[0]!] };
      measure.children.push(dynam);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: dynam };
    } else if (typeof value === "string" && NEXT[value]) {
      const at = measure.children.indexOf(existing);
      const next: CoreElement = { ...existing, attrs: { ...existing.attrs }, children: [NEXT[value]!] };
      measure.children[at] = next;
      this.memento = { measure, at, before: existing, after: next };
    } else {
      const at = measure.children.indexOf(existing);
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: existing, after: null };
    }
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    return [];
  }
}

/** Toggle a <dynam> anchored at the event (same value toggles off). */
/**
 * Give an event the dynamic of this name — the dynamics grid's write (the
 * user, 2026-11-27; the Album campaign: 127 dynamics in 31 pieces, fp, pp,
 * ff and sfp, that no key wrote). A note carries ONE dynamic, as the cycle
 * keys have it: the one it has becomes this one, under the same id and on
 * the same side; asked for the one it has, the dynamic is taken off;
 * with none, it is written. `made` says which.
 */
export class SetDynamCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  made: "set" | "changed" | "removed" | null = null;
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly value: string,
  ) {
    this.label = `dynamic ${value}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("dynamic target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    const on = childElements(measure).filter((c) => c.tag === "dynam" && c.attrs["startid"] === `#${this.targetId}`);
    const same = on.find((c) => c.children.length === 1 && c.children[0] === this.value);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    if (same) {
      const at = measure.children.indexOf(same);
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: same, after: null };
      this.made = "removed";
    } else if (on[0]) {
      const at = measure.children.indexOf(on[0]);
      const next: CoreElement = { ...on[0], attrs: { ...on[0].attrs }, children: [this.value] };
      measure.children[at] = next;
      this.memento = { measure, at, before: on[0], after: next };
      this.made = "changed";
    } else {
      const dynam: CoreElement = { tag: "dynam", attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}` }, children: [this.value] };
      measure.children.push(dynam);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: dynam };
      this.made = "set";
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    return this.region;
  }
}

export class ToggleDynamCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private memento: { measure: CoreElement; at: number; el: CoreElement; added: boolean } | null = null;

  constructor(
    private readonly targetId: string,
    private readonly value: string,
  ) {
    this.label = `dynamic ${value}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("dynamic target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    const existing = childElements(measure).find(
      (c) => c.tag === "dynam" && c.attrs["startid"] === `#${this.targetId}` && c.children.length === 1 && c.children[0] === this.value,
    );
    if (existing) {
      const at = measure.children.indexOf(existing);
      measure.children.splice(at, 1);
      this.memento = { measure, at, el: existing, added: false };
    } else {
      const dynam: CoreElement = {
        tag: "dynam",
        attrs: { "xml:id": this.minted.next(), staff: String(ref.drawnStaffN), startid: `#${this.targetId}` },
        children: [this.value],
      };
      measure.children.push(dynam);
      this.memento = { measure, at: measure.children.length - 1, el: dynam, added: true };
    }
    return [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    if (m.added) m.measure.children.splice(m.measure.children.indexOf(m.el), 1);
    else m.measure.children.splice(m.at, 0, m.el);
    return [];
  }
}
