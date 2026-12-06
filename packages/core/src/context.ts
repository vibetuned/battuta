/**
 * Effective-context resolver: for every (measure, staff) pair, the clef, key
 * signature, meter, staff lines, and transposition in force at that point.
 *
 * This is the correctness backbone of tiled rendering (DESIGN.md risk #1):
 * a measure rendered in isolation with the wrong context renders wrong
 * pitches convincingly. Sources handled, in flow order:
 *   - the initial <scoreDef>/<staffDef>s (attribute or child-element form)
 *   - <scoreDef>/<staffDef> elements interleaved between measures
 *   - inline <clef> elements inside a measure's layers (the context of
 *     FOLLOWING measures; the measure containing the clef renders it itself)
 *
 * Granularity is per measure: a mid-measure clef change affects the next
 * measure's context. Sub-measure context (for caret/pitch logic) is Phase 2+.
 */
import { CoreElement, childElements, findAll, hashString } from "./xml.js";
import { CoreScore } from "./score.js";
import { clefAtEnd, clefEndingVoice } from "./clefs.js";

export interface ClefContext {
  shape: string;
  line: number;
  /** Octave displacement (8, 15) and its direction, e.g. G-clef ottava bassa. */
  dis?: number;
  disPlace?: "above" | "below";
}
export interface MeterContext {
  count?: string;
  unit?: string;
  sym?: string;
}
export interface StaffContext {
  n: number;
  lines: number;
  clef: ClefContext;
  /** MEI keysig value: "0", "3s", "2f", … */
  keysig: string;
  meter: MeterContext;
  /** Chromatic/diatonic transposition of a transposing staff, if any. */
  transSemi?: number;
  transDiat?: number;
}

/** Contexts for one measure, keyed by staff @n. */
export type MeasureContext = ReadonlyMap<number, StaffContext>;

const DEFAULT_CLEF: ClefContext = { shape: "G", line: 2 };

function readClefFrom(el: CoreElement, attrPrefix: string): Partial<ClefContext> | null {
  const a = el.attrs;
  const shape = a[`${attrPrefix}shape`];
  const line = a[`${attrPrefix}line`];
  if (!shape && !line) return null;
  const clef: Partial<ClefContext> = {};
  if (shape) clef.shape = shape;
  if (line) clef.line = Number(line);
  const dis = a[`${attrPrefix}dis`];
  if (dis) clef.dis = Number(dis);
  const disPlace = a[`${attrPrefix}dis.place`];
  if (disPlace === "above" || disPlace === "below") clef.disPlace = disPlace;
  return clef;
}

/** A <clef> element's clef (its own @shape, @line, @dis, @dis.place) — null when it names none. */
export function inlineClef(el: CoreElement): ClefContext | null {
  const clef = readClefFrom(el, "");
  return clef ? ({ ...DEFAULT_CLEF, ...clef } as ClefContext) : null;
}

/** Read clef from a def element: clef.* attributes or a <clef> child. */
function readClef(def: CoreElement): Partial<ClefContext> | null {
  const fromAttrs = readClefFrom(def, "clef.");
  if (fromAttrs) return fromAttrs;
  const child = childElements(def).find((c) => c.tag === "clef");
  return child ? readClefFrom(child, "") : null;
}

/** Read key signature: @keysig (MEI 5) / @key.sig (MEI 4) / <keySig @sig>. */
function readKeysig(def: CoreElement): string | null {
  const a = def.attrs["keysig"] ?? def.attrs["key.sig"];
  if (a) return a;
  const child = childElements(def).find((c) => c.tag === "keySig");
  return child?.attrs["sig"] ?? null;
}

/** Read meter: meter.* attributes or a <meterSig> child. */
function readMeter(def: CoreElement): MeterContext | null {
  const meter: MeterContext = {};
  const a = def.attrs;
  if (a["meter.count"]) meter.count = a["meter.count"];
  if (a["meter.unit"]) meter.unit = a["meter.unit"];
  if (a["meter.sym"]) meter.sym = a["meter.sym"];
  if (meter.count || meter.unit || meter.sym) return meter;
  const child = childElements(def).find((c) => c.tag === "meterSig");
  if (!child) return null;
  const m: MeterContext = {};
  if (child.attrs["count"]) m.count = child.attrs["count"];
  if (child.attrs["unit"]) m.unit = child.attrs["unit"];
  if (child.attrs["sym"]) m.sym = child.attrs["sym"];
  return m.count || m.unit || m.sym ? m : null;
}

interface ResolverState {
  staves: Map<number, StaffContext>;
}

function applyStaffDef(state: ResolverState, def: CoreElement, scoreKeysig: string | null, scoreMeter: MeterContext | null): void {
  const n = Number(def.attrs["n"] ?? "1");
  const existing = state.staves.get(n);
  const ctx: StaffContext = existing ?? {
    n,
    lines: 5,
    clef: { ...DEFAULT_CLEF },
    keysig: scoreKeysig ?? "0",
    meter: scoreMeter ? { ...scoreMeter } : {},
  };
  if (def.attrs["lines"]) ctx.lines = Number(def.attrs["lines"]);
  const clef = readClef(def);
  if (clef) ctx.clef = { ...DEFAULT_CLEF, ...clef } as ClefContext;
  const keysig = readKeysig(def);
  if (keysig) ctx.keysig = keysig;
  const meter = readMeter(def);
  if (meter) ctx.meter = { ...meter };
  if (def.attrs["trans.semi"]) ctx.transSemi = Number(def.attrs["trans.semi"]);
  if (def.attrs["trans.diat"]) ctx.transDiat = Number(def.attrs["trans.diat"]);
  state.staves.set(n, ctx);
}

function applyScoreDef(state: ResolverState, def: CoreElement): void {
  const keysig = readKeysig(def);
  const meter = readMeter(def);
  // Score-level context applies to every staff; per-staffDef values override.
  for (const ctx of state.staves.values()) {
    if (keysig) ctx.keysig = keysig;
    if (meter) ctx.meter = { ...meter };
  }
  for (const staffDef of findAll(def, "staffDef")) {
    applyStaffDef(state, staffDef, keysig, meter);
  }
}

/** Post-measure pass: the last inline <clef> per staff sets the new state. */
function applyInlineClefs(state: ResolverState, measure: CoreElement): void {
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    const n = Number(staff.attrs["n"] ?? "1");
    const ctx = state.staves.get(n);
    if (!ctx) continue;
    const last = clefAtEnd(staff); // by the staff's time, whichever voice it is written in (clefs.ts)
    if (!last) continue;
    const clef = readClefFrom(last, "");
    if (clef) ctx.clef = { ...DEFAULT_CLEF, ...clef } as ClefContext;
  }
}

function snapshot(state: ResolverState): MeasureContext {
  const out = new Map<number, StaffContext>();
  for (const [n, ctx] of state.staves) {
    out.set(n, { ...ctx, clef: { ...ctx.clef }, meter: { ...ctx.meter } });
  }
  return out;
}

/**
 * Resolve the effective context in force at the START of every measure.
 * Returned array is indexed by measure index.
 */
export function resolveContexts(score: CoreScore): MeasureContext[] {
  const state: ResolverState = { staves: new Map() };
  applyScoreDef(state, score.scoreDef);

  const contexts: MeasureContext[] = [];
  for (const item of score.items) {
    if (item.kind === "def") {
      if (item.el.tag === "scoreDef") applyScoreDef(state, item.el);
      else applyStaffDef(state, item.el, null, null);
    } else {
      contexts[item.index] = snapshot(state);
      applyInlineClefs(state, item.el);
    }
  }
  return contexts;
}

const sameClef = (a: ClefContext, b: ClefContext): boolean => a.shape === b.shape && a.line === b.line && a.dis === b.dis && a.disPlace === b.disPlace;
const sameMeter = (a: MeterContext, b: MeterContext): boolean => a.count === b.count && a.unit === b.unit && a.sym === b.sym;

/** A clef as attributes: a `<clef>`'s own (no prefix), or a staffDef's (`clef.`). */
function clefAttrs(clef: ClefContext, prefix: string): Record<string, string> {
  const attrs: Record<string, string> = { [`${prefix}shape`]: clef.shape, [`${prefix}line`]: String(clef.line) };
  if (clef.dis) attrs[`${prefix}dis`] = String(clef.dis);
  if (clef.disPlace) attrs[`${prefix}dis.place`] = clef.disPlace;
  return attrs;
}

/**
 * Run `fn` with every `<staffDef>` that stands BETWEEN MEASURES said in a
 * form the engraver reads, and put the document back as it was.
 *
 * MEI lets a `<staffDef>` stand in the flow on its own — from here on this
 * staff has this clef, this key, this meter — and the resolver above has
 * always read one. Verovio does not ("Unsupported '<staffDef>' within
 * <section>"): drawn whole, the score went on as it was, while the tiles,
 * which carry the resolved context, had the change (found 2026-12-06 on
 * Borodin's trio: seven measures of the cello under an F clef in the edit
 * view and under a G clef in the page view). What it does read (rendered,
 * 6.2):
 *
 *  - a CLEF as the editor writes a change at a barline itself
 *    (context-edit.ts): a `<clef>` ending the staff's voice in the measure
 *    before, the small sign before the barline;
 *  - a KEY or a METER in a `<scoreDef><staffGrp><staffDef>` in the
 *    staffDef's place — inside a `<section>` of its own where that place
 *    is `<score>` itself, where a scoreDef is not read either. The staff
 *    alone changes; with a key, the engraver prints the signature of
 *    EVERY staff again, the others the one they had. The clef
 *    stands there too where it cannot end a voice: no measure before, none
 *    that holds the staff, or a scoreDef at the same barline that says the
 *    staff's clef first (the order is the file's).
 *
 * Only what CHANGES is said: for a definition that repeats what is in
 * force — and files do repeat it — the engraver draws the clef, the meter
 * or the key signature (on every staff) once more. The values are the
 * resolver's, in the attributes a tile's scoreDef has them in (tile.ts),
 * so the two views cannot read one definition two ways.
 *
 * Left as they are, and ignored by the engraver as before: a staffDef for
 * a staff the score does not have, one after the last measure, and what
 * else a staffDef may carry — a number of staff lines (the engraver takes
 * none in mid-score, in any form), a transposition, a label.
 *
 * For a text the ENGRAVER reads: the page view, playback, an export. A
 * saved file keeps what was written.
 */
export function withLooseStaffDefs<T>(score: CoreScore, fn: () => T): T {
  if (!score.items.some((i) => i.kind === "def" && i.el.tag === "staffDef")) return fn(); // almost every score

  /** Where each one stands. */
  const parentOf = new Map<CoreElement, CoreElement>();
  const find = (el: CoreElement): void => {
    for (const c of childElements(el)) {
      if (c.tag === "staffDef") parentOf.set(c, el);
      else if (c.tag !== "measure" && c.tag !== "scoreDef") find(c);
    }
  };
  find(score.scoreEl);

  const staffOf = (measure: CoreElement, n: number): CoreElement | undefined => childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === n);
  const voiceOf = (measure: CoreElement, n: number): CoreElement | undefined => {
    const staff = staffOf(measure, n);
    return staff && childElements(staff).find((c) => c.tag === "layer");
  };

  // The walk is the resolver's, and reads the document as it is: what is to be changed is noted, and done after it.
  // Each change returns what undoes it.
  const changes: (() => () => void)[] = [];
  const endVoiceWith = (measure: CoreElement, n: number, clef: ClefContext) => (): (() => void) => {
    const el: CoreElement = { tag: "clef", attrs: clefAttrs(clef, ""), children: [] };
    const staff = staffOf(measure, n)!;
    const old = clefEndingVoice(staff); // a clef already ends the voice, and the staffDef changes it again: one sign
    const into = old?.parent ?? voiceOf(measure, n)!;
    if (old) into.children[into.children.indexOf(old.el)] = el;
    else into.children.push(el);
    return () => {
      const at = into.children.indexOf(el);
      if (old) into.children[at] = old.el;
      else into.children.splice(at, 1);
    };
  };
  const standIn = (def: CoreElement, parent: CoreElement, attrs: Record<string, string>) => (): (() => void) => {
    const scoreDef: CoreElement = { tag: "scoreDef", attrs: {}, children: [{ tag: "staffGrp", attrs: {}, children: [{ tag: "staffDef", attrs: { n: def.attrs["n"] ?? "1", ...attrs }, children: [] }] }] };
    const el: CoreElement = parent.tag === "score" ? { tag: "section", attrs: {}, children: [scoreDef] } : scoreDef;
    parent.children[parent.children.indexOf(def)] = el;
    return () => {
      parent.children[parent.children.indexOf(el)] = def;
    };
  };

  const state: ResolverState = { staves: new Map() };
  applyScoreDef(state, score.scoreDef);
  let before: CoreElement | null = null; // the measure before the barline the walk stands at
  let leaves = new Map<number, ClefContext>(); // each staff's clef as that measure leaves it
  const ending = new Map<number, ClefContext>(); // at this barline: the clef a staff's voice is to end with
  const late = new Set<number>(); // at this barline: the staves whose clef stands in a scoreDef — a later one cannot stand before it
  let left = score.measures.length; // measures still to come

  for (const item of score.items) {
    if (item.kind === "measure") {
      for (const [n, clef] of ending) if (before && !sameClef(clef, leaves.get(n) ?? clef)) changes.push(endVoiceWith(before, n, clef)); // not when it is back on the clef it had
      ending.clear();
      late.clear();
      applyInlineClefs(state, item.el);
      before = item.el;
      leaves = new Map([...state.staves].map(([n, s]) => [n, { ...s.clef }]));
      left--;
      continue;
    }
    if (item.el.tag === "scoreDef") {
      const clefs = new Map([...state.staves].map(([n, s]) => [n, s.clef]));
      applyScoreDef(state, item.el);
      for (const [n, s] of state.staves) if (s.clef !== clefs.get(n)) late.add(n); // it says this staff's clef (a clef read is a new object)
      continue;
    }
    const def = item.el;
    const n = Number(def.attrs["n"] ?? "1");
    const had = state.staves.get(n);
    const was = had && { clef: { ...had.clef }, keysig: had.keysig, meter: { ...had.meter } };
    applyStaffDef(state, def, null, null);
    const parent = parentOf.get(def);
    if (!was || !parent || left === 0) continue; // a staff the score does not have; nothing after it to draw
    const now = state.staves.get(n)!;
    const attrs: Record<string, string> = {};
    if (!sameClef(was.clef, now.clef)) {
      if (before && !late.has(n) && voiceOf(before, n)) ending.set(n, { ...now.clef });
      else {
        late.add(n);
        Object.assign(attrs, clefAttrs(now.clef, "clef."));
      }
    }
    if (was.keysig !== now.keysig) attrs["keysig"] = now.keysig;
    if (!sameMeter(was.meter, now.meter)) {
      if (now.meter.count) attrs["meter.count"] = now.meter.count;
      if (now.meter.unit) attrs["meter.unit"] = now.meter.unit;
      if (now.meter.sym) attrs["meter.sym"] = now.meter.sym;
    }
    if (Object.keys(attrs).length > 0) changes.push(standIn(def, parent, attrs));
  }

  const undo: (() => void)[] = [];
  try {
    for (const change of changes) undo.push(change());
    return fn();
  } finally {
    for (const u of undo.reverse()) u();
  }
}

/** Stable hash of a measure context — part of every tile cache key. */
export function contextHash(ctx: MeasureContext): string {
  const staves = [...ctx.entries()]
    .sort(([a], [b]) => a - b)
    .map(([n, c]) =>
      [n, c.lines, c.clef.shape, c.clef.line, c.clef.dis ?? "", c.clef.disPlace ?? "", c.keysig, c.meter.count ?? "", c.meter.unit ?? "", c.meter.sym ?? "", c.transSemi ?? "", c.transDiat ?? ""].join(","),
    )
    .join(";");
  return hashString(staves);
}
