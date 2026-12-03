/**
 * Words on the score — two kinds over one shape:
 *  - a direction (<dir place="below">dolce</dir>): cresc., rit., sempre legato…
 *  - a tempo word (<tempo place="above">Lento</tempo>)
 * Both are startid-anchored control events in the event's measure, as a
 * chord symbol is (harm.ts): tiles, copy and paste and undo treat them as
 * any other mark, and they belong to the MOMENT — a note retyped under one
 * leaves it standing (stranded.ts).
 *
 * The Album campaign, 2026-11-26: 230 text directions and tempo words in
 * all 43 pieces, and nothing in the core wrote either. The user,
 * 2026-11-27: a lane for them. This is the lane's write and its read; the
 * lane itself is a plugin over a message, as lyrics and harmony are.
 *
 * Free text: there is no grammar to hold a writer to, as there is none
 * for a syllable.
 *
 * A tempo may also carry a METRONOME MARK — a tempo that changes inside
 * the piece (2026-12-02, `SetTempoAtCommand`): the same `<tempo>`, its
 * @midi.bpm (and @mm, @mm.unit) the speed, and after its words the mark
 * as it is drawn, beginning with a `<rend type="metronome">`. So the
 * words here are what stands BEFORE that rend: this file reads and writes
 * them and leaves the mark alone, and the mark's command leaves the words.
 */
import { CoreElement, childElements } from "./xml.js";
import { Command, CommandContext, DirtyRegion } from "./commands.js";
import { MintedIds } from "./ids.js";
import { refreshScore, staffForMark } from "./score.js";

/** Which of the two: a direction, or a tempo word. */
export type WordsKind = "direction" | "tempo";

const TAG: Record<WordsKind, string> = { direction: "dir", tempo: "tempo" };
const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
/** All the text an element holds, its children's too (a file may wrap words in <rend>). */
const textOf = (el: CoreElement): string => el.children.map((c) => (typeof c === "string" ? c : textOf(c))).join("");
const find = (measure: CoreElement, targetId: string, kind: WordsKind): CoreElement | null =>
  childElements(measure).find((c) => c.tag === TAG[kind] && deref(c.attrs["startid"]) === targetId) ?? null;

/** Where a tempo's metronome mark begins among its children (-1: it has none). */
export const markAt = (el: CoreElement): number => el.children.findIndex((c) => typeof c !== "string" && c.tag === "rend" && c.attrs["type"] === "metronome");
/** The words an element holds — for a tempo with a metronome mark, what stands before the mark. */
export function wordsOf(el: CoreElement): string {
  const at = markAt(el);
  return (at < 0 ? el.children : el.children.slice(0, at)).map((c) => (typeof c === "string" ? c : textOf(c))).join("").trim();
}

/** The words of this kind hung on the event, or "". */
export function wordsAt(measure: CoreElement, targetId: string, kind: WordsKind): string {
  const el = find(measure, targetId, kind);
  return el ? wordsOf(el) : "";
}

/**
 * Write (create or replace) or clear (empty text) the words of one kind at
 * an event. A direction goes below its staff, a tempo word above; one that
 * is already there keeps its side, its id and its other attributes, and
 * only its text changes. The same text again changes nothing.
 */
export class SetWordsCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private readonly text: string;
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];
  private lined = false;

  constructor(
    private readonly targetId: string,
    text: string,
    private readonly kind: WordsKind,
  ) {
    this.text = text.trim();
    this.label = `${kind === "tempo" ? "tempo" : "direction"} "${this.text}"`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    const ref = ctx.index.byId.get(this.targetId);
    if (!ref) throw new Error("words target not found");
    const measure = ctx.score.measures[ref.measureIndex];
    if (!measure) throw new Error("measure not found");
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const existing = find(measure, this.targetId, this.kind);
    // a tempo's metronome mark is not its words: it stays, whatever is done to them
    const mark = existing && markAt(existing) >= 0 ? existing.children.slice(markAt(existing)) : [];
    // as it stands — asked first: a tempo that is played and not printed ("(72)" on a bare note, 2026-12-02) has no
    // words, and an empty box entered over it must not take it away
    if (existing && wordsOf(existing) === this.text) return this.region;
    // (a speed carried UNPRINTED beside words is the element's, as a file's own @midi.bpm was before that day: with
    // the words gone and no mark drawn, nothing of the tempo is on the page, and the element goes)
    if (existing && this.text === "" && mark.length === 0) {
      const at = measure.children.indexOf(existing);
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: existing, after: null };
    } else if (existing) {
      const at = measure.children.indexOf(existing);
      const next: CoreElement = { ...existing, attrs: { ...existing.attrs }, children: this.text === "" ? mark : mark.length ? [`${this.text} `, ...mark] : [this.text] };
      measure.children[at] = next;
      this.memento = { measure, at, before: existing, after: next };
    } else if (this.text !== "") {
      const el: CoreElement = {
        tag: TAG[this.kind],
        attrs: { "xml:id": this.minted.next(), staff: String(staffForMark(ctx.score, TAG[this.kind], ref)), startid: `#${this.targetId}`, place: this.kind === "tempo" ? "above" : "below" },
        children: [this.text],
      };
      measure.children.push(el);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: el };
    }
    // a direction with a dashed line to a later note is a span the tiles keep an index of (tile.ts): the
    // element changed or went, so the index is rebuilt — and every measure the line reaches is drawn again
    this.lined = this.memento?.before?.attrs["endid"] !== undefined;
    if (this.lined) {
      refreshScore(ctx.score);
      this.region = reach(ctx, ref.measureIndex, ref.staffN, this.memento!.before!);
    }
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    if (this.lined) refreshScore(ctx.score);
    return this.region;
  }
}

/** The measures a direction's dashed line runs through, from its own to the one its end note is in: all of them are drawn again. */
function reach(ctx: CommandContext, measureIndex: number, staffN: number, el: CoreElement): DirtyRegion[] {
  const end = ctx.index.byId.get((el.attrs["endid"] ?? "").replace(/^#/, ""));
  const out: DirtyRegion[] = [];
  for (let m = measureIndex; m <= Math.max(measureIndex, end?.measureIndex ?? measureIndex); m++) out.push({ measureIndex: m, staffN });
  return out;
}
