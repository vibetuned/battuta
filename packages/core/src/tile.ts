/**
 * Tile slice synthesis: a standalone MEI document for a window of measures,
 * carrying the EFFECTIVE context for the window's first measure (from the
 * resolver), with cosmetic elements that must not appear on every tile
 * (instrument labels, page headers) stripped.
 */
import { CoreElement, childElements, deepClone, findAll, hashString, serialize } from "./xml.js";
import { CoreScore } from "./score.js";
import { MeasureContext, contextHash } from "./context.js";
import { addClefCopies } from "./clefs.js";
import { reachOf } from "./swell.js";
import { spanNotes } from "./beam.js";

const MEI_NS = "http://www.music-encoding.org/ns/mei";
const STRIP_TAGS = new Set(["label", "labelAbbr", "pgHead", "pgHead2", "pgFoot", "pgFoot2", "grpSym"]);
/** staffDef children replaced by the attribute form of the effective context. */
const STRIP_DEF_CHILDREN = new Set(["clef", "keySig", "meterSig", "meterSigGrp"]);

function stripCosmetics(el: CoreElement): void {
  el.children = el.children.filter((c) => typeof c === "string" || !STRIP_TAGS.has(c.tag));
  for (const c of childElements(el)) stripCosmetics(c);
}

/**
 * A hidden rest in EDIT view. In the document it is `<space>`, and Verovio
 * draws an empty group for one: nothing to see, nothing to click, no box for
 * the caret. The tile's slice — a copy made for the engraver — hands it a
 * rest in the space's place, under the same id, marked `type="space"`; the
 * render options carry the type into the SVG and the editor draws it faint.
 * The document, the saved file and page view keep the space. (A whole-measure
 * space is left as it is: it belongs to a two-measure repeat.)
 */
function ghostSpaces(el: CoreElement): void {
  for (const c of childElements(el)) {
    if (c.tag === "space" && c.attrs["dur"] !== undefined) {
      c.tag = "rest";
      c.attrs["type"] = "space";
    } else ghostSpaces(c);
  }
}

/**
 * Tile header: which orientation elements the tile draws besides the clef.
 * Hidden elements keep their VALUES in force (a hidden key signature still
 * spells pitches) — only the display is suppressed, so a bare tile reads
 * like a mid-system measure. The editor shows symbols (brackets/braces +
 * system line) only on the very first tile, the key signature only where it
 * changes, and the meter only where it changes.
 */
export interface TileHeaderSpec {
  clef: boolean;
  keysig: boolean;
  meter: boolean;
  symbols: boolean;
}
export type TileHeader = "full" | "bare" | TileHeaderSpec;

const headerSpec = (header: TileHeader): TileHeaderSpec =>
  header === "full"
    ? { clef: true, keysig: true, meter: true, symbols: true }
    : header === "bare"
      ? { clef: false, keysig: false, meter: false, symbols: false }
      : header;

const headerKey = (s: TileHeaderSpec): string => `c${s.clef ? 1 : 0}k${s.keysig ? 1 : 0}m${s.meter ? 1 : 0}s${s.symbols ? 1 : 0}`;

/** Build the tile's <scoreDef>: original staffGrp skeleton + effective attrs. */
export function synthesizeScoreDef(score: CoreScore, ctx: MeasureContext, header: TileHeader = "full"): CoreElement {
  const spec = headerSpec(header);
  const def = deepClone(score.scoreDef);
  stripCosmetics(def);
  // Score-level keysig/meter would fight the per-staff values; remove them.
  for (const key of Object.keys(def.attrs)) {
    if (key === "keysig" || key === "key.sig" || key.startsWith("meter.") || key.startsWith("key.")) delete def.attrs[key];
  }
  const apply = (el: CoreElement): void => {
    if (el.tag === "staffDef") {
      const n = Number(el.attrs["n"] ?? "1");
      const staff = ctx.get(n);
      if (staff) {
        el.children = el.children.filter((c) => typeof c === "string" || !STRIP_DEF_CHILDREN.has(c.tag));
        for (const key of Object.keys(el.attrs)) {
          if (key.startsWith("clef.") || key === "keysig" || key === "key.sig" || key.startsWith("meter.")) delete el.attrs[key];
        }
        el.attrs["lines"] = String(staff.lines);
        el.attrs["clef.shape"] = staff.clef.shape;
        el.attrs["clef.line"] = String(staff.clef.line);
        if (staff.clef.dis) el.attrs["clef.dis"] = String(staff.clef.dis);
        if (staff.clef.disPlace) el.attrs["clef.dis.place"] = staff.clef.disPlace;
        el.attrs["keysig"] = staff.keysig;
        if (staff.meter.count) el.attrs["meter.count"] = staff.meter.count;
        if (staff.meter.unit) el.attrs["meter.unit"] = staff.meter.unit;
        if (staff.meter.sym) el.attrs["meter.sym"] = staff.meter.sym;
        if (staff.transSemi !== undefined) el.attrs["trans.semi"] = String(staff.transSemi);
        if (staff.transDiat !== undefined) el.attrs["trans.diat"] = String(staff.transDiat);
        if (!spec.clef) el.attrs["clef.visible"] = "false";
        if (!spec.keysig) el.attrs["keysig.visible"] = "false";
        if (!spec.meter) el.attrs["meter.form"] = "invis";
      }
    }
    if (!spec.symbols && el.tag === "staffGrp") delete el.attrs["symbol"];
    for (const c of childElements(el)) apply(c);
  };
  apply(def);
  if (!spec.symbols) def.attrs["system.leftline"] = "false";
  return def;
}

export interface TileSlice {
  xml: string;
  /** Cache key: hash of effective context + measure content. */
  key: string;
  measureIds: string[];
}

/** Control events that span time and can be stubbed with tstamp/tstamp2. */
const SPAN_TAGS = new Set(["slur", "tie", "phrase", "hairpin", "dir"]);
/** A span whose element also carries WORDS (a direction with its dashed line): the continuation in a later tile is the line alone. */
const WORDED_SPANS = new Set(["dir"]);

function collectSliceIds(el: CoreElement, out: Set<string>): void {
  const id = el.attrs["xml:id"];
  if (id) out.add(id);
  for (const c of childElements(el)) collectSliceIds(c, out);
}

function mapIdsToStaff(measure: CoreElement, out: Map<string, string>): void {
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    const n = staff.attrs["n"] ?? "1";
    const walk = (el: CoreElement): void => {
      const id = el.attrs["xml:id"];
      if (id) out.set(id, n);
      for (const c of childElements(el)) walk(c);
    };
    walk(staff);
  }
}

const stripHash = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);

interface SpanEnd {
  el: CoreElement;
  measureIndex: number;
  endRef: string;
  /** A span that ends by TIME in a later measure (`tstamp2` "1m+2" — a hairpin that ends inside a note): that measure, and the beat. */
  far?: [number, string];
}

/**
 * Index of span events (slur/tie/…) by their end reference, built once per
 * score: a tile needs to know about curves that START in an earlier measure
 * and END inside the tile, because the event element lives with its start.
 * Keyed on score.measures (refreshScore replaces the array), so commands
 * that add/remove/move span elements invalidate it by refreshing the score.
 */
const spanEndIndexCache = new WeakMap<CoreElement[], SpanEnd[]>();

function getSpanEndIndex(score: CoreScore): SpanEnd[] {
  let index = spanEndIndexCache.get(score.measures);
  if (index) return index;
  index = [];
  score.measures.forEach((measure, measureIndex) => {
    for (const child of childElements(measure)) {
      if (!SPAN_TAGS.has(child.tag)) continue;
      const endRef = stripHash(child.attrs["endid"]);
      const far = reachOf(child.attrs["tstamp2"]);
      if (endRef) index.push({ el: child, measureIndex, endRef });
      else if (far && far[0] > 0) index.push({ el: child, measureIndex, endRef: "", far: [measureIndex + far[0], far[1]] });
    }
  });
  spanEndIndexCache.set(score.measures, index);
  return index;
}

/**
 * Normalize control events for an isolated slice (DESIGN.md risk #2).
 * A curve crossing the slice boundary is rewritten as a continuation stub:
 * incoming (start outside) -> tstamp-anchored, injected into the measure that
 * holds its end note; outgoing (end outside) -> tstamp2-anchored to the end
 * of the slice. Events whose anchors are all outside are dropped. Curves that
 * pass entirely over the slice are not drawn (accepted, like system breaks).
 * Mutates the (cloned) measures in place.
 */
/**
 * A beam over a barline (`<beamSpan>`, handbeam.ts) in a slice: the beam is
 * drawn over the notes it names, and only those in the slice can be — so
 * each slice shows its part, a beam when two notes are there (rendered
 * 2026-12-02: Verovio beams exactly the notes of the list; one note alone
 * keeps its flag). The one beam across the barline is the page view's.
 */
function clipBeamSpan(span: CoreElement, ids: ReadonlySet<string>): boolean {
  const all = spanNotes(span);
  const here = all.filter((id) => ids.has(id));
  if (here.length === all.length) return true;
  if (here.length < 2 || span.attrs["plist"] === undefined) return false;
  Object.assign(span.attrs, { startid: `#${here[0]}`, endid: `#${here[here.length - 1]}`, plist: here.map((id) => `#${id}`).join(" ") });
  return true;
}

function segmentControlEvents(measures: CoreElement[], beatsPerMeasure: number, incomingCandidates: SpanEnd[], from: number, before?: CoreElement): void {
  const ids = new Set<string>();
  const staffOf = new Map<string, string>();
  const perMeasureIds: Set<string>[] = measures.map((m) => {
    const set = new Set<string>();
    collectSliceIds(m, set);
    mapIdsToStaff(m, staffOf);
    for (const id of set) ids.add(id);
    return set;
  });

  const ensureStaff = (el: CoreElement, anchor: string | undefined) => {
    if (!el.attrs["staff"] && anchor) {
      const staff = staffOf.get(anchor);
      if (staff) el.attrs["staff"] = staff;
    }
  };

  measures.forEach((measure, k) => {
    measure.children = measure.children.filter((child) => {
      if (typeof child === "string" || child.tag === "staff") return true;
      if (child.tag === "beamSpan") return clipBeamSpan(child, ids);
      const start = stripHash(child.attrs["startid"]);
      const end = stripHash(child.attrs["endid"]);
      const startIn = start === undefined || ids.has(start);
      const endIn = end === undefined || ids.has(end);
      if (startIn && endIn) {
        // a span that ends by time PAST the slice ("1m+2") ends, here, where the slice does — as one that names a note past it
        const far = SPAN_TAGS.has(child.tag) && end === undefined ? reachOf(child.attrs["tstamp2"]) : null;
        if (far && k + far[0] >= measures.length) child.attrs["tstamp2"] = `${measures.length - 1 - k}m+${beatsPerMeasure + 1}`;
        return true;
      }
      // point events: keep only if anchored — and so are words, unless they have a line to a later note; even
      // then the element is kept only where it STARTS (its line arrives in a later tile as a stub without them)
      if (!SPAN_TAGS.has(child.tag) || (WORDED_SPANS.has(child.tag) && (end === undefined || !startIn))) return startIn;
      if (!startIn && !endIn) return false;
      ensureStaff(child, startIn ? start : end);
      if (!startIn) {
        delete child.attrs["startid"];
        if (!child.attrs["tstamp"]) child.attrs["tstamp"] = "0";
      }
      if (!endIn) {
        delete child.attrs["endid"];
        if (!child.attrs["tstamp2"]) child.attrs["tstamp2"] = `${measures.length - 1 - k}m+${beatsPerMeasure + 1}`;
      }
      return true;
    });
  });

  // Inject incoming continuations: events living BEFORE the slice whose end
  // note is inside it. The stub is anchored at tstamp 0 of the end's measure.
  for (const candidate of incomingCandidates) {
    const k = candidate.far ? candidate.far[0] - from : perMeasureIds.findIndex((set) => set.has(candidate.endRef));
    if (k < 0 || k >= measures.length) continue;
    const stub = deepClone(candidate.el);
    delete stub.attrs["startid"];
    delete stub.attrs["xml:id"]; // avoid duplicating the original event's id
    stub.attrs["tstamp"] = "0";
    if (candidate.far) stub.attrs["tstamp2"] = `0m+${candidate.far[1]}`; // it ends by time: at its beat of this measure
    if (WORDED_SPANS.has(stub.tag)) stub.children = []; // "cresc." is printed once, where it starts: here only its dashes arrive
    ensureStaff(stub, candidate.endRef);
    measures[k]!.children.push(stub);
  }

  // a beam over the barline INTO the slice is written in the measure before it: its part here
  for (const span of before ? childElements(before) : []) {
    if (span.tag !== "beamSpan") continue;
    const stub = deepClone(span);
    delete stub.attrs["xml:id"];
    const k = clipBeamSpan(stub, ids) ? perMeasureIds.findIndex((set) => set.has(stripHash(stub.attrs["startid"]) ?? "")) : -1;
    if (k >= 0) measures[k]!.children.push(stub);
  }

  stubEdgeTies(measures, beatsPerMeasure);
}

const LEAF_EVENT_TAGS = new Set(["note", "chord", "rest", "mRest", "space", "mSpace"]);

function collectLeafEvents(el: CoreElement, out: CoreElement[]): void {
  for (const c of childElements(el)) {
    if (LEAF_EVENT_TAGS.has(c.tag)) out.push(c);
    else collectLeafEvents(c, out); // beam, tuplet, …
  }
}

/**
 * Attribute ties (@tie) crossing the slice edge: Verovio SKIPS an unmatched
 * @tie half ("Unable to match @tie"), so a note held across the boundary
 * lost its curve on both tiles. Inject explicit <tie> continuation stubs for
 * the edge notes — incoming (tie t/m on the first event of a layer in the
 * first measure) and outgoing (tie i/m on the last event in the last
 * measure). Interior @tie pairs match inside the slice; edges never do.
 */
function stubEdgeTies(measures: CoreElement[], beatsPerMeasure: number): void {
  const tieNotes = (event: CoreElement | undefined): CoreElement[] => {
    if (!event) return [];
    if (event.tag === "note") return [event];
    if (event.tag === "chord") return childElements(event).filter((c) => c.tag === "note");
    return [];
  };
  const eachEdgeNote = (measure: CoreElement, pick: (events: CoreElement[]) => CoreElement | undefined, fn: (note: CoreElement, staffN: string) => void): void => {
    for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
      const staffN = staff.attrs["n"] ?? "1";
      for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
        const events: CoreElement[] = [];
        collectLeafEvents(layer, events);
        for (const note of tieNotes(pick(events))) fn(note, staffN);
      }
    }
  };
  const first = measures[0]!;
  eachEdgeNote(first, (ev) => ev[0], (note, staffN) => {
    const tie = note.attrs["tie"];
    const id = note.attrs["xml:id"];
    if ((tie === "t" || tie === "m") && id) {
      first.children.push({ tag: "tie", attrs: { endid: `#${id}`, tstamp: "0", staff: staffN }, children: [] });
    }
  });
  const last = measures[measures.length - 1]!;
  eachEdgeNote(last, (ev) => ev[ev.length - 1], (note, staffN) => {
    const tie = note.attrs["tie"];
    const id = note.attrs["xml:id"];
    if ((tie === "i" || tie === "m") && id) {
      last.children.push({ tag: "tie", attrs: { startid: `#${id}`, tstamp2: `0m+${beatsPerMeasure + 1}`, staff: staffN }, children: [] });
    }
  });
}

/**
 * Synthesize a "system start" header cell for a row beginning at the given
 * measure: clef + key signature + staff-group symbols (no meter — real
 * scores re-print clef/key per system, meter only at changes), carried by a
 * single invisible measure (mSpace, invisible barline).
 */
export function synthesizeRowHeader(score: CoreScore, contexts: MeasureContext[], measureIndex: number): TileSlice {
  const ctx = contexts[measureIndex];
  if (!ctx) throw new Error(`no context for measure index ${measureIndex}`);
  const scoreDef = synthesizeScoreDef(score, ctx, { clef: true, keysig: true, meter: false, symbols: true });
  const scoreDefXml = serialize(scoreDef);
  // The staves this scoreDef DECLARES, not every staff the context holds: a staffDef between measures may name a
  // staff the score does not have, the resolver keeps it as the file says, and the engraver traps on a <staff>
  // without a definition — which left a score without clef cells from that measure on (2026-12-06).
  const declared = new Set(findAll(scoreDef, "staffDef").map((d) => Number(d.attrs["n"] ?? "1")));
  const staves = [...ctx.keys()]
    .filter((n) => declared.has(n))
    .sort((a, b) => a - b)
    .map((n) => `<staff n="${n}"><layer n="1"><mSpace/></layer></staff>`)
    .join("");
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mei xmlns="${MEI_NS}" meiversion="5.0">`,
    `<music><body><mdiv><score>`,
    scoreDefXml,
    `<section><measure n="" right="invis">${staves}</measure></section>`,
    `</score></mdiv></body></music>`,
    `</mei>`,
  ].join("\n");
  // The definitions as drawn are part of the key: a staff-group change
  // (bar.thru, a brace) is in them and not in the context (phase 12).
  return { xml, key: `rowhdr-${contextHash(ctx)}-${hashString(scoreDefXml)}`, measureIds: [] };
}

/** Synthesize the slice document for measures [from, from+count). */
export function synthesizeTile(score: CoreScore, contexts: MeasureContext[], from: number, count = 1, header: TileHeader = "full"): TileSlice {
  const ctx = contexts[from];
  if (!ctx) throw new Error(`no context for measure index ${from}`);
  const scoreDefXml = serialize(synthesizeScoreDef(score, ctx, header));
  const originals = score.measures.slice(from, from + count);
  const measures = originals.map(deepClone);
  for (const m of measures) ghostSpaces(m);
  for (const m of measures) addClefCopies(m); // a clef inside a measure is every voice's (clefs.ts): the clone carries the copies
  const firstStaff = ctx.values().next().value;
  const incoming = getSpanEndIndex(score).filter((s) => s.measureIndex < from);
  segmentControlEvents(measures, Number(firstStaff?.meter.count ?? "4") || 4, incoming, from, score.measures[from - 1]);
  // Measures living inside an <ending> keep their volta bracket in the
  // slice (per-measure tiles show a bracket segment, like other spans).
  const sliced = measures.map((m, i) => {
    const parent = score.measureParent.get(originals[i]!);
    return parent?.tag === "ending" ? ({ tag: "ending", attrs: { n: parent.attrs["n"] ?? "1" }, children: [m] } as CoreElement) : m;
  });
  const measuresXml = sliced.map((m) => serialize(m)).join("\n");
  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<mei xmlns="${MEI_NS}" meiversion="5.0">`,
    `<music><body><mdiv><score>`,
    scoreDefXml,
    `<section>`,
    measuresXml,
    `</section>`,
    `</score></mdiv></body></music>`,
    `</mei>`,
  ].join("\n");
  // Everything Verovio is given is in the key — the definitions as drawn
  // too: a staff-group change (bar.thru) alters them and neither the
  // context nor the measures, and the stale tile stayed on screen (phase 12).
  const key = `${contextHash(ctx)}-${hashString(scoreDefXml)}-${hashString(measuresXml)}-${headerKey(headerSpec(header))}`;
  const measureIds = measures.map((m) => m.attrs["xml:id"] ?? "");
  return { xml, key, measureIds };
}
