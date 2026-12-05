/**
 * Score structure: locate the performed score and flatten its flow into an
 * ordered stream of definition changes and measures. This stream is what the
 * effective-context resolver consumes.
 */
import { CoreElement, childElements, findAll, findFirst } from "./xml.js";
import { swellPartner } from "./swell.js";
import { dropClefCopies } from "./clefs.js";

export interface DefItem {
  kind: "def";
  el: CoreElement; // <scoreDef> or <staffDef> appearing in the flow
}
export interface MeasureItem {
  kind: "measure";
  el: CoreElement;
  index: number; // 0-based index among measures
}
export type ScoreItem = DefItem | MeasureItem;

export interface CoreScore {
  /** The <score> element — the walk root for rebuilds after edits. */
  scoreEl: CoreElement;
  /** The initial <scoreDef> (staff structure, initial context). */
  scoreDef: CoreElement;
  /** Defs and measures in flow order, excluding the initial scoreDef. */
  items: ScoreItem[];
  /** Convenience view of just the measures, in order. */
  measures: CoreElement[];
  /** Parent element of each measure (for structural splices). */
  measureParent: Map<CoreElement, CoreElement>;
  /** Number of <mdiv>s found; only the first is loaded (Phase 1 limit). */
  mdivCount: number;
  /**
   * The ossias, held BESIDE the tree and not in it (ossia.ts): by the
   * `<staff>` element of the measure each is an alternative for. Nothing
   * that walks the score meets one; the file has them (`withOssias`).
   */
  ossias: Map<CoreElement, OssiaHeld>;
}

/** An alternative text for one staff of one measure, as it is held out of the tree. */
export interface OssiaHeld {
  /** The `<ossia>` element's own attributes (its id). */
  attrs: Record<string, string>;
  /** The alternative's voices, held as `<oLayer>` elements (the tag says "not the main text"; a save writes them as the `<oStaff>`'s layers). */
  layers: CoreElement[];
  /** The marks that hang on the alternative's notes, taken out of the measure with it. */
  marks: CoreElement[];
  /** The `<oStaff>`'s own attributes, when the file had one (its id). */
  staffAttrs?: Record<string, string>;
  /** What else the file's `<ossia>` held — a second alternative: kept, and written back as it came. */
  more?: CoreElement[];
}

/**
 * Build a CoreScore from an MEI root (<mei>, <music>, or <score>).
 * Headers can embed <incip> scores, so the search goes through <music> when
 * present. Critical-apparatus containers contribute only their preferred
 * child (<lem> over first <rdg>; <corr>/<reg> over first child of <choice>).
 */
/** Re-walk the score flow: rebuild items/measures/parents from scoreEl. */
export function refreshScore(score: CoreScore): void {
  const items: ScoreItem[] = [];
  const measures: CoreElement[] = [];
  const measureParent = new Map<CoreElement, CoreElement>();
  let initialScoreDef: CoreElement | null = null;

  const walk = (el: CoreElement): void => {
    for (const child of childElements(el)) {
      switch (child.tag) {
        case "measure":
          items.push({ kind: "measure", el: child, index: measures.length });
          measures.push(child);
          measureParent.set(child, el);
          break;
        case "scoreDef":
        case "staffDef":
          if (!initialScoreDef && child.tag === "scoreDef") initialScoreDef = child;
          else items.push({ kind: "def", el: child });
          break;
        case "app": {
          const pick = childElements(child).find((c) => c.tag === "lem") ?? childElements(child).find((c) => c.tag === "rdg");
          if (pick) walk(pick);
          break;
        }
        case "choice": {
          const kids = childElements(child);
          const pick = kids.find((c) => c.tag === "corr") ?? kids.find((c) => c.tag === "reg") ?? kids[0];
          if (pick) walk(pick);
          break;
        }
        default:
          // section, ending, expansion targets, editorial wrappers, …
          walk(child);
      }
    }
  };
  walk(score.scoreEl);

  if (!initialScoreDef) throw new Error("no <scoreDef> found in score");
  score.scoreDef = initialScoreDef;
  score.items = items;
  score.measures = measures;
  score.measureParent = measureParent;
}

export function buildScore(root: CoreElement): CoreScore {
  let scope = root.tag === "music" || root.tag === "score" ? root : findFirst(root, "music") ?? root;
  const mdivs = scope.tag === "score" ? [] : findAll(scope, "mdiv");
  const mdivCount = mdivs.length;
  if (mdivs.length > 0) scope = mdivs[0]!;
  const scoreEl = scope.tag === "score" ? scope : findFirst(scope, "score");
  if (!scoreEl) throw new Error("no <score> found");

  dropClefCopies(scoreEl); // the hidden clef copies a save writes for the engraver are made again when needed (clefs.ts)
  const score: CoreScore = {
    scoreEl,
    scoreDef: scoreEl, // placeholder; refreshScore sets the real one
    items: [],
    measures: [],
    measureParent: new Map(),
    mdivCount,
    ossias: new Map(),
  };
  refreshScore(score);
  liftOssias(score);
  return score;
}

const refsIn = (c: CoreElement): string[] => [c.attrs["startid"], c.attrs["endid"], ...(c.attrs["plist"] ?? "").split(/\s+/)].filter((r): r is string => !!r && r.startsWith("#")).map((r) => r.slice(1));

/** Every id under these elements. */
export function idsUnder(els: readonly CoreElement[]): Set<string> {
  const ids = new Set<string>();
  const walk = (el: CoreElement): void => {
    if (el.attrs["xml:id"] !== undefined) ids.add(el.attrs["xml:id"]);
    for (const c of el.children) if (typeof c !== "string") walk(c);
  };
  els.forEach(walk);
  return ids;
}

/** The marks that speak of the PART — how loud, and words — and not of one notehead. */
const OF_THE_PART = new Set(["dynam", "hairpin", "dir", "tempo", "harm"]);

/**
 * The staff a mark names, given its note: the staff the note is written in
 * (`staffN`) and the one it is drawn on (`drawnStaffN` — another, for a
 * cross-staff note). Everything that writes a mark's `@staff` from its note
 * asks here, so that an edit does not move the sign back.
 *
 *  - A sign that stands at the NOTEHEAD — a fingering, a fermata, an
 *    ornament, a slur's end — goes where the note is drawn.
 *  - A dynamic, a hairpin and words speak of the part: they stay by the
 *    staff the note is WRITTEN in (the second round, 2026-12-02: on a
 *    right hand drawn in the bass staff they went under the bass staff or
 *    across the system, silently — Leçons 8, 24, 25, 26, 50).
 *  - A PEDAL sign stands under the lower staff of a braced pair, whichever
 *    hand's note says when it goes down (the Album campaign, 2026-11-27:
 *    pedals entered on right-hand notes, where they sit in time, were drawn
 *    under the upper staff; the print has them under the left hand's).
 */
export function staffForMark(score: CoreScore, tag: string, at: { staffN: number; drawnStaffN: number }): number {
  if (OF_THE_PART.has(tag)) return at.staffN;
  const drawnStaffN = at.drawnStaffN;
  if (tag !== "pedal") return drawnStaffN;
  const lowest = (grp: CoreElement): number | null => {
    for (const c of childElements(grp)) {
      if (c.tag !== "staffGrp") continue;
      const staves = childElements(c).filter((d) => d.tag === "staffDef").map((d) => Number(d.attrs["n"] ?? "1"));
      if (c.attrs["symbol"] === "brace" && staves.length > 1 && staves.includes(drawnStaffN)) return staves[staves.length - 1]!;
      const deeper = lowest(c);
      if (deeper !== null) return deeper;
    }
    return null;
  };
  return lowest(score.scoreDef) ?? drawnStaffN;
}

/** The marks of a measure that hang wholly on these elements: every reference of theirs names something under them. */
export function marksOn(measure: CoreElement, els: readonly CoreElement[]): CoreElement[] {
  const ids = idsUnder(els);
  const on = childElements(measure).filter((c) => {
    if (c.tag === "staff") return false;
    const refs = refsIn(c);
    return refs.length > 0 && refs.every((r) => ids.has(r));
  });
  // the second half of a swell under one note names no note (swell.ts): it is where its first half is
  const halves = on.map((c) => swellPartner(measure, c)).filter((c): c is CoreElement => c !== null && !on.includes(c));
  return halves.length ? childElements(measure).filter((c) => on.includes(c) || halves.includes(c)) : on;
}

/**
 * An ossia's marks as the FILE has them (2026-12-05; the third transcription
 * round: a dynamic on an ossia note was drawn under the MAIN staff, and a
 * fermata on its rest beside the main rest's): without `@staff`. An
 * `<oStaff>` has no number of its own — the number a mark carried was the
 * main staff's — and a reader draws a mark by the staff its `@staff` names.
 * With none, Verovio draws it by the staff its note stands in, which is the
 * small one (6.2, rendered: a dynamic, a fingering, a fermata, words, a
 * tempo word, a hairpin, a slur, a tie, a trill, a breath mark, a pedal).
 *
 * Only a mark that NAMES its start note can go without: one placed by time
 * is not drawn at all with no staff. So the second half of a swell keeps
 * its number, and the first half keeps it too — the two stay together,
 * under the main staff (a limit, logged). A mark that says ANOTHER staff
 * was put by that staff on purpose, and keeps its word.
 *
 * Held, every mark has its staff's number, as every mark of the editor
 * has: `staffedMarks` gives it back when a file is read.
 */
function fileMarks(marks: readonly CoreElement[], staffN: string): CoreElement[] {
  const holder: CoreElement = { tag: "measure", attrs: {}, children: [...marks] };
  return marks.map((m) => {
    if (m.attrs["staff"] !== staffN || m.attrs["startid"] === undefined || swellPartner(holder, m)) return m;
    const { staff: _staff, ...attrs } = m.attrs;
    return { ...m, attrs };
  });
}
function staffedMarks(marks: readonly CoreElement[], staffN: string): void {
  for (const m of marks) {
    if (m.attrs["staff"] !== undefined) continue;
    // where a mark of the editor has it: after its id
    const { "xml:id": id, ...rest } = m.attrs;
    m.attrs = { ...(id !== undefined ? { "xml:id": id } : {}), staff: staffN, ...rest };
  }
}

/**
 * An ossia in the file is taken apart when a score is built: the main
 * text's staff is the measure's own child, where the whole editor expects
 * it, and the alternative, with the marks that hang on it, is held beside
 * the tree (`score.ossias`).
 *
 * MEI has two forms for one, and both are read:
 *  - in the MEASURE — `<ossia><oStaff n>…</oStaff><staff n>…</staff></ossia>`
 *    — which is what a save writes (2026-12-02): Verovio draws it whole,
 *    the alternative as a small staff above the main one, and so does any
 *    other program's plain render of the file;
 *  - in the STAFF — `<staff><ossia><oLayer/>…<layer/>…</ossia></staff>` —
 *    which battuta wrote until then. Verovio draws NOTHING of such a staff
 *    (6.2, rendered): the second transcription round found every ossia bar
 *    of a saved file empty, main melody included, outside the editor. A
 *    file in this form is read, and saved in the other.
 *
 * The editor itself never hands Verovio either: a tile, the page view and
 * playback are the main text.
 */
function liftOssias(score: CoreScore): void {
  for (const measure of score.measures) {
    // in the measure: the staff comes out into the ossia's place
    for (const ossia of childElements(measure)) {
      if (ossia.tag !== "ossia") continue;
      const staff = childElements(ossia).find((c) => c.tag === "staff");
      const oStaff = childElements(ossia).find((c) => c.tag === "oStaff");
      if (!staff || !oStaff) continue; // not an alternative to a staff of this measure: left as it came
      measure.children = measure.children.map((c) => (c === ossia ? staff : c));
      const layers = childElements(oStaff).filter((c) => c.tag === "layer");
      for (const layer of layers) layer.tag = "oLayer"; // held: not the measure's text
      const marks = marksOn(measure, layers);
      staffedMarks(marks, staff.attrs["n"] ?? "1");
      measure.children = measure.children.filter((c) => typeof c === "string" || !marks.includes(c));
      const more = childElements(ossia).filter((c) => c !== staff && c !== oStaff);
      score.ossias.set(staff, { attrs: { ...ossia.attrs }, layers, marks, staffAttrs: { ...oStaff.attrs }, ...(more.length ? { more } : {}) });
    }
    // in the staff (battuta's own files until 2026-12-02)
    for (const staff of childElements(measure)) {
      if (staff.tag !== "staff") continue;
      const ossia = childElements(staff).find((c) => c.tag === "ossia" && childElements(c).some((x) => x.tag === "oLayer"));
      if (!ossia) continue;
      const layers = childElements(ossia).filter((c) => c.tag === "oLayer");
      const main = childElements(ossia).filter((c) => c.tag !== "oLayer");
      staff.children = staff.children.flatMap((c) => (c === ossia ? main : [c]));
      const marks = marksOn(measure, layers);
      staffedMarks(marks, staff.attrs["n"] ?? "1");
      measure.children = measure.children.filter((c) => typeof c === "string" || !marks.includes(c));
      score.ossias.set(staff, { attrs: { ...ossia.attrs }, layers, marks });
    }
  }
}

/**
 * Run `fn` with every ossia back in the tree as a file has it — the
 * `<ossia>` in its staff's place in the measure, holding the alternative
 * as an `<oStaff>` and then the main text's `<staff>`, and its marks in
 * the measure, without a staff's number (`fileMarks`) — and take them out
 * again, exactly. This is how the
 * document is SAVED; nothing else may see the tree in this state.
 */
export function withOssias<T>(score: CoreScore, fn: () => T): T {
  const undo: (() => void)[] = [];
  for (const measure of score.measures) {
    for (const staff of childElements(measure)) {
      const held = staff.tag === "staff" ? score.ossias.get(staff) : undefined;
      if (!held) continue;
      const before = measure.children;
      // the alternative's voices are plain layers of its own small staff (shallow: only the tag differs)
      const oStaff: CoreElement = { tag: "oStaff", attrs: { ...(held.staffAttrs ?? { n: staff.attrs["n"] ?? "1" }) }, children: held.layers.map((l) => ({ ...l, tag: "layer" })) };
      const ossia: CoreElement = { tag: "ossia", attrs: { ...held.attrs }, children: [oStaff, ...(held.more ?? []), staff] };
      measure.children = [...before.map((c) => (c === staff ? ossia : c)), ...fileMarks(held.marks, staff.attrs["n"] ?? "1")];
      undo.push(() => {
        measure.children = before;
      });
    }
  }
  try {
    return fn();
  } finally {
    for (const u of undo.reverse()) u();
  }
}

/** Has this staff of this measure an ossia? */
export function ossiaAt(score: CoreScore, measureIndex: number, staffN: number): OssiaHeld | null {
  const measure = score.measures[measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === staffN);
  return (staff && score.ossias.get(staff)) ?? null;
}

/** The staves of a measure that have an ossia. */
export function ossiaStaves(score: CoreScore, measureIndex: number): number[] {
  const measure = score.measures[measureIndex];
  return measure ? childElements(measure).filter((c) => c.tag === "staff" && score.ossias.has(c)).map((c) => Number(c.attrs["n"] ?? "1")) : [];
}
