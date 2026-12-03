/**
 * Beams by hand (the second round, 2026-12-02: 22 lessons of Concone beam
 * otherwise than the meter's groups — six eighths of a 3/4 bar under one
 * beam, a beam broken where a phrase begins — and the only beams there were
 * are AutoBeamCommand's).
 *
 * the part of core that loads after startup — rare.ts.
 *
 *  - JoinBeamCommand: the notes of a selection, in ONE voice, under one
 *    beam — in one measure, or over ONE barline (the user's gesture, "A",
 *    2026-12-02: the same key on a selection that reaches into the next
 *    measure). The beams those notes were under are lifted; what is left
 *    of them on either side stays beamed when two notes are left.
 *  - BreakBeamCommand: the beam the caret's note is under ends before that
 *    note; each side stays a beam when it has two notes.
 *
 * In one measure both write plain <beam> elements, as the auto-beam does —
 * nothing in the file says a beam was made by hand. So they last as long
 * as any beam: a rhythm edit in the measure lifts its beams (UnbeamThen),
 * and alt+b with no selection — or the cross-staff gesture — beams the
 * measure by the meter again. A REST between the notes goes under the beam
 * with them (the user, 2026-12-02; Verovio draws the beam over it) — a
 * beam begins and ends on a note, so a rest at the edge of a selection is
 * left outside it.
 *
 * Over a barline no <beam> can hold the notes — they are in two measures —
 * and the file says it with a `<beamSpan>` in the measure the beam starts
 * in: `startid`, `endid`, and in `plist` every note and chord under it, in
 * order. Rendered, Verovio 6.2 (2026-12-02): ONE beam across the barline
 * in the page view, two halves when a system ends between the measures;
 * exactly the listed notes are beamed — one left out keeps its flag under
 * the beam, and a chord is beamed only when the list names the CHORD (so
 * a note made a chord's first hands its place in the list to the chord:
 * AddChordNoteCommand); beside the notes' own <beam>s both are drawn, so
 * those are lifted, and whatever lifts a measure's beams takes the span
 * with them (beam.ts: `takeSpans`). A view that draws one measure at a
 * time shows each measure's part (tile.ts: `clipBeamSpan`). It is of the
 * NOTES (stranded.ts): it goes when one of them goes, and when a measure
 * is put between its two.
 *
 * Joining or breaking notes that are under a beam over a barline takes
 * that beam apart the same way a <beam> is: each run of notes it leaves
 * is beamed again — still over the barline when it has notes on both
 * sides, a plain <beam> when two are left in one measure.
 *
 * Outside: a beam inside a beam, a beam that begins or ends inside a
 * tuplet it does not hold whole, and a beam over MORE than one barline.
 */
import { CoreElement, childElements } from "./xml.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { MintedIds, type Mint } from "./ids.js";
import { beamNotes, spanNotes } from "./beam.js";

/**
 * One change to the tree, in the order made: a beam lifted out of its parent ("lift") or put round
 * `el.children` ("wrap"); a beam over a barline taken out of its measure ("take") or put in it ("put").
 */
interface Step {
  op: "lift" | "wrap" | "take" | "put";
  parent: CoreElement;
  at: number;
  el: CoreElement;
}

const isEl = (c: CoreElement | string | undefined): c is CoreElement => c !== undefined && typeof c !== "string";
const sounding = (el: CoreElement): boolean => (el.tag === "note" || el.tag === "chord") && !el.attrs["grace"];
/** The notes and chords under an element (itself too) that a beam counts: not the grace notes. */
function notesUnder(el: CoreElement): CoreElement[] {
  if (el.tag === "note" || el.tag === "chord") return sounding(el) ? [el] : [];
  return childElements(el).flatMap(notesUnder);
}
const holds = (el: CoreElement, ids: ReadonlySet<string>): boolean => (el.attrs["xml:id"] !== undefined && ids.has(el.attrs["xml:id"])) || childElements(el).some((c) => holds(c, ids));
const last = <T>(list: T[]): T => list[list.length - 1]!;

function lift(parent: CoreElement, at: number, steps: Step[]): void {
  const beam = parent.children[at] as CoreElement;
  parent.children.splice(at, 1, ...beam.children);
  steps.push({ op: "lift", parent, at, el: beam });
}

/** A beam round `len` children of `parent` from `at` — the clefs and the rests at its edges left outside; nothing when fewer than two notes are under it. */
function wrap(parent: CoreElement, at: number, len: number, id: () => string, steps: Step[]): boolean {
  const out = (i: number) => { const tag = (parent.children[i] as CoreElement | undefined)?.tag; return tag === "clef" || tag === "rest"; };
  while (len > 0 && out(at)) { at++; len--; }
  while (len > 0 && out(at + len - 1)) len--;
  const children = parent.children.slice(at, at + len);
  if (children.filter(isEl).flatMap(notesUnder).length < 2) return false;
  const beam: CoreElement = { tag: "beam", attrs: { "xml:id": id() }, children };
  parent.children.splice(at, len, beam);
  steps.push({ op: "wrap", parent, at, el: beam });
  return true;
}

function undo(steps: Step[]): void {
  for (const s of [...steps].reverse()) {
    if (s.op === "wrap") s.parent.children.splice(s.at, 1, ...s.el.children);
    else if (s.op === "lift") s.parent.children.splice(s.at, s.el.children.length, s.el);
    else if (s.op === "take") s.parent.children.splice(s.at, 0, s.el);
    else s.parent.children.splice(s.at, 1);
  }
}

/** The layer an event of the index is in. */
function layerOf(ctx: CommandContext, ref: { measureIndex: number; staffN: number; layerN: number }): CoreElement | undefined {
  const staff = childElements(ctx.score.measures[ref.measureIndex]!).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
  return staff && childElements(staff).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === ref.layerN);
}

/** The elements from `root` down to the one with this id, `root` first; null when it is not under it. */
function pathTo(root: CoreElement, id: string): CoreElement[] | null {
  if (root.attrs["xml:id"] === id) return [root];
  for (const c of childElements(root)) {
    const below = pathTo(c, id);
    if (below) return [root, ...below];
  }
  return null;
}

/** The measure a note is in: by the index, and for what a file names that is no event (a note inside a chord) by looking. */
const measureOf = (ctx: CommandContext, id: string): number => ctx.index.byId.get(id)?.measureIndex ?? ctx.score.measures.findIndex((m) => holds(m, new Set([id])));

/**
 * Take off every beam over a barline that names one of these notes, and
 * return what each leaves: its other notes, in the runs the taken ones cut
 * them into (`cut`: a run also ends before this note).
 */
function takeSpansOver(ctx: CommandContext, ids: ReadonlySet<string>, steps: Step[], touched: Set<number>, cut?: string): { staff: string | undefined; runs: string[][] }[] {
  const left: { staff: string | undefined; runs: string[][] }[] = [];
  ctx.score.measures.forEach((measure, m) => {
    for (let i = measure.children.length - 1; i >= 0; i--) {
      const span = measure.children[i];
      if (!isEl(span) || span.tag !== "beamSpan") continue;
      const names = spanNotes(span);
      if (!names.some((id) => ids.has(id))) continue;
      measure.children.splice(i, 1);
      steps.push({ op: "take", parent: measure, at: i, el: span });
      const runs: string[][] = [[]];
      for (const id of names) {
        if (id === cut || (ids.has(id) && cut === undefined)) runs.push([]);
        if (!ids.has(id) || cut !== undefined) last(runs).push(id);
      }
      left.push({ staff: span.attrs["staff"], runs });
      touched.add(m);
      for (const id of names) touched.add(measureOf(ctx, id));
    }
  });
  return left;
}

/** Beam each of these runs of notes: over the barline (a `<beamSpan>`) when it has notes on both sides of one, a `<beam>` when two are in one measure. */
function beamRuns(ctx: CommandContext, runs: string[][], staff: string | undefined, mint: Mint, steps: Step[], touched: Set<number>): void {
  for (const run of runs) {
    const [m, end] = [measureOf(ctx, run[0] ?? ""), measureOf(ctx, last(run) ?? "")];
    const measure = ctx.score.measures[m];
    if (run.length < 2 || !measure || end < m) continue;
    if (m === end) {
      const slot = beamNotes(measure, run, mint);
      if (slot) steps.push({ op: "wrap", parent: slot.parent, at: slot.at, el: slot.beam });
    } else {
      const el: CoreElement = { tag: "beamSpan", attrs: { "xml:id": mint(), ...(staff !== undefined ? { staff } : {}), startid: `#${run[0]}`, endid: `#${last(run)}`, plist: run.map((id) => `#${id}`).join(" ") }, children: [] };
      steps.push({ op: "put", parent: measure, at: measure.children.length, el });
      measure.children.push(el);
    }
    touched.add(m).add(end);
  }
}

/** Said with the two refusals a hand reaches when it wanted the measure beamed by the meter, as alt+b on a selection did until 2026-12-02. */
const BY_METER = " (with nothing selected, alt+b beams the measure by the meter)";

export class JoinBeamCommand implements Command {
  readonly label = "beam these notes";
  /** How many notes the last apply put under the one beam. */
  count = 0;
  /** Whether that beam goes over a barline. */
  over = false;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private steps: Step[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.steps = [];
    const refs = this.ids.map((id) => ctx.index.byId.get(id)).filter((r) => r !== undefined).sort((a, b) => a.measureIndex - b.measureIndex || a.eventIndex - b.eventIndex);
    const [lo, hi] = [refs[0], last(refs)];
    if (!lo || !hi || refs.length < this.ids.length || refs.some((r) => r.staffN !== lo.staffN || r.layerN !== lo.layerN) || hi.measureIndex - lo.measureIndex > 1) throw new Error("a beam joins notes of one voice, in one measure or over one barline");
    // everything from the first note picked to the last, in each measure: what stands between them goes under the beam too
    const parts: { layer: CoreElement; run: string[] }[] = [];
    for (let m = lo.measureIndex; m <= hi.measureIndex; m++) {
      const layer = layerOf(ctx, { ...lo, measureIndex: m });
      if (!layer) throw new Error("the voice was not found");
      const row = ctx.index.eventsAt(m, lo.staffN, lo.layerN);
      parts.push({ layer, run: row.slice(m === lo.measureIndex ? lo.eventIndex : 0, m === hi.measureIndex ? hi.eventIndex + 1 : row.length) });
    }
    const at = (part: { layer: CoreElement }, id: string): CoreElement => last(pathTo(part.layer, id)!);
    // a beam begins and ends on a note: the rests at the selection's edges are not the beam's
    for (const edge of [0, -1] as const) {
      for (let part = parts.at(edge); part; part = parts.at(edge)) {
        const id = part.run.at(edge);
        if (id !== undefined && at(part, id).tag !== "rest") break;
        if (id === undefined) parts.splice(edge, 1);
        else part.run.splice(edge, 1);
      }
    }
    const els = parts.flatMap((part) => part.run.map((id) => at(part, id)));
    const notes = els.filter(sounding);
    if (els.some((e) => e.tag !== "note" && e.tag !== "chord" && e.tag !== "rest")) throw new Error(`only notes, chords and the rests between them go under a beam${BY_METER}`);
    if (els.some((e) => !e.attrs["grace"] && Number(e.attrs["dur"] ?? "0") < 8)) throw new Error(`a beam joins eighths and shorter notes — there is a longer ${els.some((e) => e.tag === "rest" && Number(e.attrs["dur"] ?? "0") < 8) ? "rest" : "one"} among these${BY_METER}`);
    if (notes.length < 2) throw new Error("a beam needs two notes");
    const mine = new Set(parts.flatMap((part) => part.run));
    const touched = new Set<number>();
    try {
      // a beam over a barline that has one of these notes goes, and what it leaves is beamed again below
      const spans = takeSpansOver(ctx, mine, this.steps, touched);
      // the beams these notes are under go — and what is left of each, on either side, is beamed again below
      const lifted: CoreElement[][] = [];
      const liftIn = (el: CoreElement): void => {
        for (let i = 0; i < el.children.length; i++) {
          const c = el.children[i];
          if (!isEl(c) || !holds(c, mine)) continue;
          if (c.tag !== "beam") {
            liftIn(c);
            continue;
          }
          if (childElements(c).some(function nested(d): boolean { return d.tag === "beam" || childElements(d).some(nested); })) throw new Error("these notes are under a beam inside a beam — alt+b with nothing selected beams the measure again first");
          lifted.push(c.children.filter(isEl));
          lift(el, i, this.steps);
          i += c.children.length - 1; // no beam is left under it
        }
      };
      for (const part of parts) liftIn(part.layer);
      const TUPLET = "the beam would begin or end inside a tuplet — select the tuplet whole, or only notes inside it";
      const only = parts.length === 1 ? parts[0] : undefined;
      if (only) {
        // the run's notes under one parent — the layer, or the tuplet that holds them all — whole tuplets among them
        const paths = only.run.map((id) => pathTo(only.layer, id)!);
        let depth = 0;
        while (paths.every((p) => p.length > depth + 2 && p[depth + 1] === paths[0]![depth + 1])) depth++;
        const parent = paths[0]![depth]!;
        const from = parent.children.indexOf(paths[0]![depth + 1]!);
        const to = parent.children.indexOf(last(paths)[depth + 1]!);
        const inside = parent.children.slice(from, to + 1).filter(isEl);
        if (inside.flatMap(notesUnder).some((n) => !mine.has(n.attrs["xml:id"] ?? ""))) throw new Error(TUPLET);
        wrap(parent, from, to - from + 1, this.minted.next, this.steps);
      } else {
        // over the barline the beam holds whole children of each voice: a tuplet whole, or none of it
        for (const part of parts) {
          const top = (id: string): number => part.layer.children.indexOf(pathTo(part.layer, id)![1]!);
          const inside = part.layer.children.slice(top(part.run[0]!), top(last(part.run)) + 1).filter(isEl);
          if (inside.flatMap(notesUnder).some((n) => !mine.has(n.attrs["xml:id"] ?? ""))) throw new Error(TUPLET);
        }
        beamRuns(ctx, [notes.map((n) => n.attrs["xml:id"]!)], String(lo.staffN), this.minted.next, this.steps, touched);
      }
      // what the lifted beams still hold on either side of the run: beamed, when two notes are left there
      const all = parts.flatMap((part) => [part.layer, ...childElements(part.layer).flatMap(function below(e): CoreElement[] { return [e, ...childElements(e).flatMap(below)]; })]);
      for (const kids of lifted) {
        let group: CoreElement[] = [];
        const flush = () => {
          const p = group[0] && all.find((e) => e.children.includes(group[0]!));
          if (p) wrap(p, p.children.indexOf(group[0]!), p.children.indexOf(last(group)) - p.children.indexOf(group[0]!) + 1, this.minted.next, this.steps);
          group = [];
        };
        for (const k of kids) {
          if (holds(k, mine)) flush();
          else group.push(k);
        }
        flush();
      }
      for (const span of spans) beamRuns(ctx, span.runs, span.staff, this.minted.next, this.steps, touched);
    } catch (e) {
      undo(this.steps);
      this.steps = [];
      throw e;
    }
    this.count = notes.length;
    this.over = measureOf(ctx, notes[0]!.attrs["xml:id"]!) !== measureOf(ctx, last(notes).attrs["xml:id"]!);
    for (let m = lo.measureIndex; m <= hi.measureIndex; m++) touched.add(m);
    this.region = [...touched].filter((m) => m >= 0).map((m) => ({ measureIndex: m, staffN: lo.staffN }));
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    undo(this.steps);
    return this.region;
  }
}

export class BreakBeamCommand implements Command {
  readonly label = "break the beam";
  /** The notes left on each side of the break by the last apply. */
  sides: [number, number] = [0, 0];
  private readonly minted = new MintedIds();
  private steps: Step[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.steps = [];
    const ref = ctx.index.byId.get(this.targetId);
    const layer = ref && layerOf(ctx, ref);
    const path = layer && pathTo(layer, this.targetId);
    if (!ref || !path) throw new Error("no note here");
    const BEGINS = "this note begins its beam — put the caret on the note the next beam starts with";
    let b = path.length - 1;
    while (b > 0 && path[b]!.tag !== "beam") b--;
    const TUPLET = "inside a tuplet the beam breaks only before the tuplet's first note";
    if (b < 1 && sounding(last(path))) {
      // under no <beam>: a beam over a barline, when one names it — ended before this note, each side beamed again
      const mine = new Set([this.targetId]);
      if (notesUnder(path[1]!)[0] !== last(path) && ctx.score.measures.some((m) => childElements(m).some((c) => c.tag === "beamSpan" && spanNotes(c).some((id) => mine.has(id))))) throw new Error(TUPLET);
      const touched = new Set<number>([ref.measureIndex]);
      const [span] = takeSpansOver(ctx, mine, this.steps, touched, this.targetId);
      if (span && span.runs[0]!.length === 0) {
        undo(this.steps);
        this.steps = [];
        throw new Error(BEGINS);
      }
      if (span) {
        beamRuns(ctx, span.runs, span.staff, this.minted.next, this.steps, touched);
        this.sides = [span.runs[0]!.length, span.runs[1]?.length ?? 0];
        this.region = [...touched].filter((m) => m >= 0).map((m) => ({ measureIndex: m, staffN: ref.staffN }));
        return this.region;
      }
    }
    if (b < 1 || !sounding(last(path))) throw new Error("this note is not under a beam");
    const [parent, beam, child] = [path[b - 1]!, path[b]!, path[b + 1]!];
    const k = beam.children.indexOf(child);
    const count = (part: (CoreElement | string)[]) => part.filter(isEl).flatMap(notesUnder).length;
    if (notesUnder(child)[0] !== last(path)) throw new Error(TUPLET);
    const left = count(beam.children.slice(0, k));
    if (left === 0) throw new Error(BEGINS);
    const right = count(beam.children.slice(k));
    const at = parent.children.indexOf(beam);
    const len = beam.children.length;
    lift(parent, at, this.steps);
    // the later side first: the earlier one's place does not move
    wrap(parent, at + k, len - k, this.minted.next, this.steps);
    wrap(parent, at, k, this.minted.next, this.steps);
    this.sides = [left, right];
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    undo(this.steps);
    return this.region;
  }
}
