/**
 * Beaming policy: beams are FORMATTING, owned by the editor.
 *  - AutoBeamCommand groups a measure's beamable notes (eighth and shorter)
 *    into <beam> wrappers no longer than the meter's GROUP (`beamGroup`:
 *    the dotted beat in compound time, the beat in 3/4, 3/2 and 5/4, the
 *    whole measure in 3/8, half the measure otherwise; the onset decides
 *    the group); rests and longer notes break groups; runs shorter than two
 *    stay unbeamed. Existing beams are lifted first, so the command is
 *    idempotent and doubles as "rebeam".
 *  - UnbeamMeasuresCommand lifts every beam in the given measures. The
 *    session runs it in front of rhythm edits (UnbeamThen) so overwrite
 *    entry never fights beam boundaries and no broken beams survive an
 *    edit — re-beam with alt+b when the rhythm settles.
 * Event ids never change: beams only wrap/unwrap, so the caret, selection,
 * and the event index (which walks through beams) are unaffected.
 *
 * A beam over a BARLINE is another element — a `<beamSpan>` in the measure
 * it starts in, naming its notes (handbeam.ts) — and the same formatting:
 * whatever lifts a measure's beams takes off the one that has notes there
 * (`takeSpans`), or its notes would be beamed twice (rendered: both drawn).
 */
import { CoreElement, childElements } from "./xml.js";
import { CoreScore } from "./score.js";
import { resolveContexts } from "./context.js";
import { Command, CommandContext, DirtyRegion } from "./commands.js";
import { Fraction, F0, fAdd, fMul, fCmp, frac, eventDuration, meterCapacity } from "./durations.js";
import { MintedIds, type Mint } from "./ids.js";

export interface BeamSlot {
  parent: CoreElement;
  at: number;
  beam: CoreElement;
}

/** Duration of one layer child, tuplet scale applied (containers sum). */
function elementSpan(el: CoreElement, scale: Fraction): Fraction {
  if (el.tag === "tuplet") {
    const num = Number(el.attrs["num"] ?? "3");
    const numbase = Number(el.attrs["numbase"] ?? "2");
    scale = fMul(scale, frac(numbase, num));
  }
  if (el.tag === "note" || el.tag === "chord" || el.tag === "rest" || el.tag === "space") {
    return fMul(eventDuration(el) ?? F0, scale);
  }
  let total = F0;
  for (const c of childElements(el)) total = fAdd(total, elementSpan(c, scale));
  return total;
}

const beamable = (el: CoreElement): boolean =>
  (el.tag === "note" || el.tag === "chord") && !el.attrs["grace"] && Number(el.attrs["dur"] ?? "0") >= 8;

/** Lift every <beam> under el (beams inside tuplets included), inner-first. */
function liftBeams(el: CoreElement, out: BeamSlot[]): void {
  for (let i = 0; i < el.children.length; i++) {
    const c = el.children[i];
    if (c === undefined || typeof c === "string") continue;
    liftBeams(c, out);
    if (c.tag === "beam") {
      el.children.splice(i, 1, ...c.children);
      out.push({ parent: el, at: i, beam: c });
      i += c.children.length - 1;
    }
  }
}

/** A beam over a barline taken out of the measure it is written in. */
export interface SpanSlot {
  measure: CoreElement;
  at: number;
  el: CoreElement;
}

const under = (el: CoreElement, test: (e: CoreElement) => boolean): boolean => test(el) || childElements(el).some((c) => under(c, test));

/** The notes and chords a `<beamSpan>` beams, in order: its `@plist` — its two ends, when a file came with no list. */
export const spanNotes = (span: CoreElement): string[] =>
  (span.attrs["plist"] ?? `${span.attrs["startid"] ?? ""} ${span.attrs["endid"] ?? ""}`).split(/\s+/).filter((t) => t.startsWith("#")).map((t) => t.slice(1));

/**
 * A `<beam>` round the notes with these ids — in order, in one voice of
 * `measure` — when there are two: the voice's children from the one that
 * holds the first to the one that holds the last (the rests between them,
 * a whole tuplet). Nothing when a beam is already among them, or a note
 * that is not one of these.
 */
export function beamNotes(measure: CoreElement, ids: string[], mint: Mint): BeamSlot | null {
  if (ids.length < 2) return null;
  for (const staff of childElements(measure)) {
    for (const layer of staff.tag === "staff" ? childElements(staff) : []) {
      const at = (id: string): number => layer.children.findIndex((c) => typeof c !== "string" && under(c, (e) => e.attrs["xml:id"] === id));
      const [from, to] = [at(ids[0]!), at(ids[ids.length - 1]!)];
      if (layer.tag !== "layer" || from < 0 || to < from) continue;
      const children = layer.children.slice(from, to + 1);
      // …nor when a note that is not one of these would come under it: part of a tuplet (found by the property pool)
      const others = (el: CoreElement): boolean => (el.tag === "note" || el.tag === "chord" ? !el.attrs["grace"] && !ids.includes(el.attrs["xml:id"] ?? "") : childElements(el).some(others));
      if (children.some((c) => typeof c !== "string" && (under(c, (e) => e.tag === "beam") || others(c)))) return null;
      const beam: CoreElement = { tag: "beam", attrs: { "xml:id": mint() }, children };
      layer.children.splice(from, children.length, beam);
      return { parent: layer, at: from, beam };
    }
  }
  return null;
}

/**
 * Take off every beam over a barline that has a note in one of these
 * measures. What it leaves in a measure that is NOT among them stays
 * beamed, when two notes are left there — the rule a hand beam follows
 * (handbeam.ts). Returns the measures to draw again.
 */
function takeSpans(score: CoreScore, measureIndexes: number[], taken: SpanSlot[], created: BeamSlot[], mint: Mint): number[] {
  const touched = new Set<number>();
  score.measures.forEach((measure, m) => {
    for (let i = measure.children.length - 1; i >= 0; i--) {
      const span = measure.children[i];
      if (span === undefined || typeof span === "string" || span.tag !== "beamSpan") continue;
      // where each of its notes is: its own measure, then the ones after it
      const names = spanNotes(span);
      const home = names.map((id) => {
        for (let k = m; k < score.measures.length; k++) if (under(score.measures[k]!, (e) => e.attrs["xml:id"] === id)) return k;
        return -1;
      });
      if (!home.some((k) => measureIndexes.includes(k))) continue;
      measure.children.splice(i, 1);
      taken.push({ measure, at: i, el: span });
      for (const k of new Set(home)) {
        if (k < 0) continue;
        touched.add(k);
        if (measureIndexes.includes(k)) continue;
        const beam = beamNotes(score.measures[k]!, names.filter((_, j) => home[j] === k), mint);
        if (beam) created.push(beam);
      }
      touched.add(m);
    }
  });
  return [...touched];
}

const putSpans = (taken: SpanSlot[]): void => {
  for (const s of [...taken].reverse()) s.measure.children.splice(s.at, 0, s.el);
};

/**
 * Wrap half-measure runs in fresh beams. Two passes per container: plan the
 * runs against stable indices, then wrap back-to-front so earlier indices
 * stay valid (revert unwraps in exact reverse mutation order).
 */
function beamContainer(container: CoreElement, onset: { v: Fraction }, scale: Fraction, group: Fraction, created: BeamSlot[], mint: Mint): void {
  const runs: { at: number; len: number }[] = [];
  // `notes`: the beamable events of the run; `len`: its children, a clef
  // BETWEEN two of them included (a clef changes inside a beam in print, and
  // until 2026-11-27 one cut the beam in two); `trail`: clefs met since the
  // last note, the run's only if another note follows.
  let run = { at: -1, len: 0, notes: 0, trail: 0, half: -1 };
  const flush = () => {
    if (run.notes >= 2) runs.push({ at: run.at, len: run.len });
    run = { at: -1, len: 0, notes: 0, trail: 0, half: -1 };
  };
  for (let i = 0; i < container.children.length; i++) {
    const c = container.children[i];
    if (c === undefined || typeof c === "string") continue;
    if (c.tag === "clef") {
      if (run.notes) run.trail++;
      continue;
    }
    if (c.tag === "tuplet") {
      flush();
      const num = Number(c.attrs["num"] ?? "3");
      const numbase = Number(c.attrs["numbase"] ?? "2");
      beamContainer(c, onset, fMul(scale, frac(numbase, num)), group, created, mint);
      continue;
    }
    const span = elementSpan(c, scale);
    if (beamable(c)) {
      // which group the note starts in: ⌊onset / group⌋
      const halfIndex = Math.floor((onset.v.num * group.den) / (onset.v.den * group.num));
      if (run.notes && halfIndex !== run.half) flush();
      if (!run.notes) {
        run.at = i;
        run.half = halfIndex;
      } else {
        run.len += run.trail; // the clefs between the last note and this one are inside the beam
      }
      run.trail = 0;
      run.len++;
      run.notes++;
    } else {
      flush();
    }
    onset.v = fAdd(onset.v, span);
  }
  flush();
  for (const r of [...runs].reverse()) {
    const children = container.children.slice(r.at, r.at + r.len) as CoreElement[];
    const beam: CoreElement = { tag: "beam", attrs: { "xml:id": mint() }, children };
    container.children.splice(r.at, r.len, beam);
    created.push({ parent: container, at: r.at, beam });
  }
}

/** Lift every beam in the given measures (the "edits break beams" half). */
export class UnbeamMeasuresCommand implements Command {
  readonly label = "unbeam";
  /** The ids this command mints, the same on every apply (ids.ts): a beam round what a beam over a barline left. */
  private readonly minted = new MintedIds();
  private lifted: BeamSlot[] = [];
  private spans: SpanSlot[] = [];
  private created: BeamSlot[] = [];
  private touched: number[] = [];

  constructor(private readonly measureIndexes: number[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.lifted = [];
    this.spans = [];
    this.created = [];
    this.touched = takeSpans(ctx.score, this.measureIndexes, this.spans, this.created, this.minted.next);
    const out: DirtyRegion[] = this.touched.map((m) => ({ measureIndex: m, staffN: 0 }));
    for (const m of this.measureIndexes) {
      const measure = ctx.score.measures[m];
      if (!measure) continue;
      const before = this.lifted.length;
      for (const staff of childElements(measure).filter((c) => c.tag === "staff")) liftBeams(staff, this.lifted);
      if (this.lifted.length > before && !this.touched.includes(m)) out.push({ measureIndex: m, staffN: 0 });
    }
    return out;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const s of [...this.lifted].reverse()) s.parent.children.splice(s.at, s.beam.children.length, s.beam);
    for (const s of [...this.created].reverse()) s.parent.children.splice(s.at, 1, ...s.beam.children);
    putSpans(this.spans);
    return [...new Set([...this.measureIndexes, ...this.touched])].map((m) => ({ measureIndex: m, staffN: 0 }));
  }
}

/**
 * The longest a beam runs in a meter (2026-12-02; until then HALF the
 * measure whatever the meter — the second transcription round found 9/8
 * beamed 5+4 and 12/8 beamed 6+6, and 3/4 came out 3+3, which reads as
 * 6/8):
 *  - compound time, a count of 6, 9, 12…: the dotted beat, three units —
 *    3+3 in 6/8 (as before), 3+3+3 in 9/8, 3+3+3+3 in 12/8, and the dotted
 *    half in 6/4 (as before);
 *  - a count of three: the whole measure in 3/8 (three eighths under one
 *    beam), the beat in 3/4 (2+2+2) and in 3/2;
 *  - five or seven of a quarter or longer (5/4): the beat;
 *  - everything else — 2/4, 4/4, 2/2, 5/8, 7/8 — half the measure, as it
 *    always was.
 * A default, not a rule of the music: a print that beams six eighths of a
 * 3/4 bar together needs a beam joined by hand, which is not built.
 */
export function beamGroup(meter: { count?: string; unit?: string }, capacity: Fraction): Fraction {
  const count = Number(meter.count);
  const unit = Number(meter.unit);
  if (!Number.isInteger(count) || !Number.isInteger(unit) || unit <= 0) return fMul(capacity, frac(1, 2));
  if (count > 3 && count % 3 === 0) return frac(3, unit);
  if (count === 3) return unit >= 8 ? capacity : frac(1, unit);
  if (count % 2 === 1 && count > 3 && unit <= 4) return frac(1, unit);
  return fMul(capacity, frac(1, 2));
}

/** Re-beam whole measures: lift everything, then group by the meter (`beamGroup`). */
export class AutoBeamCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "auto-beam";
  private lifted: BeamSlot[] = [];
  private created: BeamSlot[] = [];
  private spans: SpanSlot[] = [];
  private touched: number[] = [];

  constructor(private readonly measureIndexes: number[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.lifted = [];
    this.created = [];
    this.spans = [];
    // a beam over a barline into or out of these measures goes first: by the meter, no beam crosses one
    this.touched = takeSpans(ctx.score, this.measureIndexes, this.spans, this.created, this.minted.next);
    const contexts = resolveContexts(ctx.score);
    for (const m of this.measureIndexes) {
      const measure = ctx.score.measures[m];
      if (!measure) continue;
      for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
        const staffN = Number(staff.attrs["n"] ?? "1");
        const meter = contexts[m]?.get(staffN)?.meter ?? {};
        const capacity = meterCapacity(meter);
        if (!capacity) continue; // free meter: nothing sensible to group by
        const group = beamGroup(meter, capacity);
        for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
          liftBeams(layer, this.lifted);
          beamContainer(layer, { v: F0 }, frac(1, 1), group, this.created, this.minted.next);
        }
      }
    }
    return this.region();
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const s of [...this.created].reverse()) s.parent.children.splice(s.at, 1, ...s.beam.children);
    for (const s of [...this.lifted].reverse()) s.parent.children.splice(s.at, s.beam.children.length, s.beam);
    putSpans(this.spans);
    return this.region();
  }

  private region(): DirtyRegion[] {
    return [...new Set([...this.measureIndexes, ...this.touched])].map((m) => ({ measureIndex: m, staffN: 0 }));
  }
}

/**
 * Session policy wrapper: unbeam the touched measures FIRST, then run the
 * rhythm edit — so overwrite entry can consume across former beam
 * boundaries, and no half-broken beams survive. One undo step.
 */
export class UnbeamThen implements Command {
  readonly label: string;
  private readonly unbeam: UnbeamMeasuresCommand;

  constructor(
    readonly inner: Command,
    measureIndexes: number[],
  ) {
    this.label = inner.label;
    this.unbeam = new UnbeamMeasuresCommand(measureIndexes);
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const r1 = this.unbeam.apply(ctx);
    try {
      const r2 = this.inner.apply(ctx);
      return [...r2, ...r1];
    } catch (e) {
      this.unbeam.revert(ctx);
      throw e;
    }
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    const r2 = this.inner.revert(ctx);
    const r1 = this.unbeam.revert(ctx);
    return [...r2, ...r1];
  }
}

/** Measures a set of event ids lives in (for the session's unbeam wrap). */
export function measuresOf(score: CoreScore, index: { byId: Map<string, { measureIndex: number }> }, ids: string[]): number[] {
  const out = new Set<number>();
  for (const id of ids) {
    const ref = index.byId.get(id);
    if (ref && ref.measureIndex < score.measures.length) out.add(ref.measureIndex);
  }
  return [...out];
}
