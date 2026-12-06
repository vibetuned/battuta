/**
 * Context editing: change or add clef / key signature / meter.
 *
 * MEI semantics, matching what the resolver reads:
 *  - at measure 0, the INITIAL <scoreDef>/<staffDef> attributes are edited
 *    (conflicting child elements like <keySig> are removed — attributes win);
 *  - mid-piece, an interleaved <scoreDef> (keysig/meter, score-wide) or
 *    <staffDef n> (clef, staff-local) is inserted before the measure, or
 *    MERGED into one already sitting there (changes never stack up).
 *
 * Meter changes can invalidate existing music, so planContextChange
 * validates the affected range (up to the next meter change) against the
 * new capacity and refuses loudly, naming the first offender. Whole-measure
 * rests always fit, so preparing empty sections works freely.
 */
import { CoreElement, childElements } from "./xml.js";
import { CoreScore, refreshScore } from "./score.js";
import { MeasureContext, resolveContexts, inlineClef, type ClefContext } from "./context.js";
import { clefInForceAt } from "./clefs.js";
import { EVENT_TAGS, type EventIndex } from "./events.js";
import { Command, CommandContext, DirtyRegion } from "./commands.js";
import { validateMeasureDurations } from "./durations.js";
import { ensureIds, MintedIds } from "./ids.js";
import { recountMeasures, restoreNumbers, type NumberMemento } from "./arrange.js";

export interface ClefSpec {
  shape: string;
  line: number;
  dis?: number;
  disPlace?: "above" | "below";
}

export interface ContextChangeSpec {
  keysig?: string;
  /** `sym`: drawn as C ("common") or ¢ ("cut") — it stands BESIDE the count and the unit, which capacity and validation read. */
  meter?: { count: string; unit: string; sym?: "common" | "cut" };
  /** Clef change; applies to staffN (required with clef). */
  clef?: ClefSpec;
  staffN?: number;
}

export type ContextPlan = { ok: true } | { ok: false; reason: string };

/** Validate a context change (only meters can be refused). */
export function planContextChange(score: CoreScore, contexts: MeasureContext[], measureIndex: number, spec: ContextChangeSpec): ContextPlan {
  if (measureIndex < 0 || measureIndex >= score.measures.length) return { ok: false, reason: "no measure at the caret" };
  if (spec.clef && spec.staffN === undefined) return { ok: false, reason: "clef changes need a target staff" };
  // A clef on a staff the score does not have was let through here and
  // thrown by the command — after it had written the key (phase 12).
  if (spec.clef && !contexts[measureIndex]?.has(spec.staffN!)) return { ok: false, reason: `no staff ${spec.staffN} to change the clef of` };
  if (!spec.keysig && !spec.meter && !spec.clef) return { ok: false, reason: "nothing to change" };
  if (spec.meter) {
    const startMeter = contexts[measureIndex]?.values().next().value?.meter;
    for (let m = measureIndex; m < score.measures.length; m++) {
      const meterHere = contexts[m]?.values().next().value?.meter;
      // A later meter change ends the affected range.
      if (m > measureIndex && meterHere && startMeter && (meterHere.count !== startMeter.count || meterHere.unit !== startMeter.unit || meterHere.sym !== startMeter.sym)) break;
      const problems = validateMeasureDurations(score.measures[m]!, { count: spec.meter.count, unit: spec.meter.unit });
      if (problems.length > 0) {
        return { ok: false, reason: `existing content in m${m + 1} does not fit ${spec.meter.count}/${spec.meter.unit} — adjust it first` };
      }
    }
  }
  return { ok: true };
}

interface AttrMemento {
  el: CoreElement;
  before: Record<string, string>;
}
interface RemovedChild {
  parent: CoreElement;
  at: number;
  el: CoreElement;
}
interface InsertedDef {
  parent: CoreElement;
  el: CoreElement;
}

const CLEF_ATTRS = ["clef.shape", "clef.line", "clef.dis", "clef.dis.place"];

export function setInlineClefAttrs(el: CoreElement, clef: ClefSpec): void {
  for (const a of ["shape", "line", "dis", "dis.place"]) delete el.attrs[a];
  el.attrs["shape"] = clef.shape;
  el.attrs["line"] = String(clef.line);
  if (clef.dis) el.attrs["dis"] = String(clef.dis);
  if (clef.disPlace) el.attrs["dis.place"] = clef.disPlace;
}

function setClefAttrs(el: CoreElement, clef: ClefSpec): void {
  for (const a of CLEF_ATTRS) delete el.attrs[a];
  el.attrs["clef.shape"] = clef.shape;
  el.attrs["clef.line"] = String(clef.line);
  if (clef.dis) el.attrs["clef.dis"] = String(clef.dis);
  if (clef.disPlace) el.attrs["clef.dis.place"] = clef.disPlace;
}

export class ChangeContextCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private attrMementos: AttrMemento[] = [];
  private removedChildren: RemovedChild[] = [];
  private insertedDefs: InsertedDef[] = [];
  private renumbered: NumberMemento = null;

  constructor(
    private readonly measureIndex: number,
    private readonly spec: ContextChangeSpec,
  ) {
    const parts = [spec.clef && "clef", spec.keysig !== undefined && "key", spec.meter && "meter"].filter(Boolean);
    this.label = `change ${parts.join("+")} at m${measureIndex + 1}`;
  }

  private touchAttrs(el: CoreElement): void {
    this.attrMementos.push({ el, before: { ...el.attrs } });
  }

  private removeChildren(el: CoreElement, tags: Set<string>): void {
    for (let i = el.children.length - 1; i >= 0; i--) {
      const c = el.children[i];
      if (c === undefined || typeof c === "string" || !tags.has(c.tag)) continue;
      this.removedChildren.push({ parent: el, at: i, el: c });
      el.children.splice(i, 1);
    }
  }

  /** A change that cannot be completed is taken back before it throws: a
   * key and a clef in one change wrote the key, threw on the clef (a
   * staff that is not there) and left the document changed with nothing to
   * undo (phase 12, slice 8). */
  apply(ctx: CommandContext): DirtyRegion[] {
    try {
      return this.write(ctx);
    } catch (e) {
      this.revert(ctx);
      throw e;
    }
  }

  private write(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.attrMementos = [];
    this.removedChildren = [];
    this.insertedDefs = [];
    const { spec } = this;
    const measure = ctx.score.measures[this.measureIndex];
    if (!measure) throw new Error("no measure at the target");

    if (this.measureIndex === 0) {
      // Edit the initial definitions in place.
      if (spec.keysig !== undefined || spec.meter) {
        const scoreDef = ctx.score.scoreDef;
        this.touchAttrs(scoreDef);
        if (spec.keysig !== undefined) {
          delete scoreDef.attrs["key.sig"];
          scoreDef.attrs["keysig"] = spec.keysig;
          this.removeChildren(scoreDef, new Set(["keySig"]));
        }
        if (spec.meter) {
          delete scoreDef.attrs["meter.sym"];
          scoreDef.attrs["meter.count"] = spec.meter.count;
          scoreDef.attrs["meter.unit"] = spec.meter.unit;
          if (spec.meter.sym) scoreDef.attrs["meter.sym"] = spec.meter.sym;
          this.removeChildren(scoreDef, new Set(["meterSig", "meterSigGrp"]));
        }
        // Per-staff overrides in the initial defs would defeat the change.
        for (const sd of childElements(ctx.score.scoreDef).flatMap(function walk(e): CoreElement[] {
          return e.tag === "staffDef" ? [e] : childElements(e).flatMap(walk);
        })) {
          this.touchAttrs(sd);
          if (spec.keysig !== undefined) {
            delete sd.attrs["keysig"];
            delete sd.attrs["key.sig"];
            this.removeChildren(sd, new Set(["keySig"]));
          }
          if (spec.meter) {
            delete sd.attrs["meter.count"];
            delete sd.attrs["meter.unit"];
            delete sd.attrs["meter.sym"];
            this.removeChildren(sd, new Set(["meterSig", "meterSigGrp"]));
          }
        }
      }
      if (spec.clef) {
        const staffDef = childElements(ctx.score.scoreDef)
          .flatMap(function walk(e): CoreElement[] {
            return e.tag === "staffDef" ? [e] : childElements(e).flatMap(walk);
          })
          .find((sd) => Number(sd.attrs["n"] ?? "1") === spec.staffN);
        if (!staffDef) throw new Error(`no staff ${spec.staffN} in the score definitions`);
        this.touchAttrs(staffDef);
        setClefAttrs(staffDef, spec.clef);
        this.removeChildren(staffDef, new Set(["clef"]));
      }
    } else {
      const parent = ctx.score.measureParent.get(measure);
      if (!parent) throw new Error("measure parent not found");
      const at = parent.children.indexOf(measure);
      // Merge into defs already sitting directly before this measure.
      const preceding: CoreElement[] = [];
      for (let i = at - 1; i >= 0; i--) {
        const c = parent.children[i];
        if (c === undefined || typeof c === "string") continue;
        if (c.tag === "scoreDef" || c.tag === "staffDef") preceding.push(c);
        else break;
      }
      if (spec.keysig !== undefined || spec.meter) {
        let scoreDef = preceding.find((d) => d.tag === "scoreDef");
        if (scoreDef) this.touchAttrs(scoreDef);
        else {
          scoreDef = { tag: "scoreDef", attrs: {}, children: [] };
          ensureIds(scoreDef, this.minted.next);
          parent.children.splice(at, 0, scoreDef);
          this.insertedDefs.push({ parent, el: scoreDef });
        }
        if (spec.keysig !== undefined) scoreDef.attrs["keysig"] = spec.keysig;
        if (spec.meter) {
          delete scoreDef.attrs["meter.sym"];
          scoreDef.attrs["meter.count"] = spec.meter.count;
          scoreDef.attrs["meter.unit"] = spec.meter.unit;
          if (spec.meter.sym) scoreDef.attrs["meter.sym"] = spec.meter.sym;
        }
      }
      if (spec.clef) {
        // Mid-piece clef changes are INLINE <clef> elements at the end of
        // the PREVIOUS measure's layer — the engraver's position (before
        // the barline). In a full-document render Verovio ignores a
        // staffDef between measures, and draws a clef that stands in a
        // scoreDef there full size AFTER the barline; a FILE's staffDef
        // between measures is given to it this way too (context.ts,
        // `withLooseStaffDefs`).
        const prev = ctx.score.measures[this.measureIndex - 1];
        const staff = prev && childElements(prev).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === spec.staffN);
        const layer = staff && childElements(staff).find((c) => c.tag === "layer");
        if (!layer) throw new Error(`no staff ${spec.staffN} before m${this.measureIndex + 1} to carry the clef change`);
        const last = layer.children[layer.children.length - 1];
        if (last && typeof last !== "string" && last.tag === "clef") {
          this.touchAttrs(last);
          setInlineClefAttrs(last, spec.clef);
        } else {
          const clefEl: CoreElement = { tag: "clef", attrs: {}, children: [] };
          setInlineClefAttrs(clefEl, spec.clef);
          ensureIds(clefEl, this.minted.next);
          layer.children.push(clefEl);
          this.insertedDefs.push({ parent: layer, el: clefEl });
        }
      }
    }
    // Inserted defs must enter the score's item walk for the resolver.
    if (this.insertedDefs.length) refreshScore(ctx.score);
    // two short measures are one bar when they fill a measure OF THE METER IN FORCE: a new meter counts again
    if (spec.meter) this.renumbered = recountMeasures(ctx.score);
    // Context propagates downstream; an inline clef also touches the
    // PREVIOUS measure's content (the glyph before the barline).
    const from = Math.max(0, this.spec.clef && this.measureIndex > 0 ? this.measureIndex - 1 : this.measureIndex);
    return ctx.score.measures.slice(from).map((_, i) => ({ measureIndex: from + i, staffN: this.spec.staffN ?? 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    this.renumbered = null;
    for (const d of this.insertedDefs) {
      const i = d.parent.children.indexOf(d.el);
      if (i >= 0) d.parent.children.splice(i, 1);
    }
    // Restore in reverse: children back first (indices), then attributes.
    for (const r of [...this.removedChildren].reverse()) r.parent.children.splice(r.at, 0, r.el);
    for (const m of [...this.attrMementos].reverse()) m.el.attrs = { ...m.before };
    if (this.insertedDefs.length) refreshScore(ctx.score);
    const from = Math.max(0, this.spec.clef && this.measureIndex > 0 ? this.measureIndex - 1 : this.measureIndex);
    return ctx.score.measures.slice(from).map((_, i) => ({ measureIndex: from + i, staffN: this.spec.staffN ?? 0 }));
  }
}

/* ------------------------------------------------------------------ */
/* A clef inside a measure (phase 14, slice 6; the Album campaign,
 * 2026-11-26: 21 pieces change clef between two notes of a measure, and
 * the clef could only be set at a barline. The user, 2026-11-27: the clef
 * select puts it where the caret is.)
 *
 * It is a <clef> in the layer, before the event it takes effect at — MEI's
 * own way, and what a change at a barline already writes at the END of the
 * measure before. The resolver has always read one: the last <clef> of a
 * staff's measure is the clef of the measures after it.
 */

/** Where an event stands in its layer, and the clefs written before it there. */
export function clefsBefore(layer: CoreElement, eventId: string): { parent: CoreElement; at: number; clefs: CoreElement[]; eventsBefore: number } | null {
  const clefs: CoreElement[] = [];
  let eventsBefore = 0;
  const walk = (el: CoreElement): { parent: CoreElement; at: number } | null => {
    for (let i = 0; i < el.children.length; i++) {
      const c = el.children[i];
      if (c === undefined || typeof c === "string") continue;
      if (c.attrs["xml:id"] === eventId) return { parent: el, at: i };
      if (c.tag === "clef") clefs.push(c);
      else if (EVENT_TAGS.has(c.tag)) eventsBefore++;
      else {
        const hit = walk(c); // beam, tuplet, …
        if (hit) return hit;
      }
    }
    return null;
  };
  const hit = walk(layer);
  return hit ? { ...hit, clefs, eventsBefore } : null;
}

export function layerOf(score: CoreScore, measureIndex: number, staffN: number, layerN: number): CoreElement | null {
  const measure = score.measures[measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === staffN);
  return (staff && childElements(staff).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === layerN)) ?? null;
}

/**
 * The clef a reader is under AT an event: its measure's, unless a <clef>
 * took effect at or before it in the measure — in ANY voice of its staff
 * (clefs.ts: until 2026-12-02 only its own voice's was read, and a second
 * voice went on under the old clef). Null for an id the index does not
 * know (a note inside a chord: ask for its chord).
 */
export function clefInForce(score: CoreScore, contexts: MeasureContext[], index: EventIndex, eventId: string): ClefContext | null {
  const ref = index.byId.get(eventId);
  if (!ref) return null;
  const measure = score.measures[ref.measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
  const last = staff ? clefInForceAt(staff, eventId) : null;
  return (last && inlineClef(last)) ?? contexts[ref.measureIndex]?.get(ref.staffN)?.clef ?? null;
}

export const sameClef = (a: { shape: string; line: number; dis?: number; disPlace?: string }, b: { shape: string; line: number; dis?: number; disPlace?: string }): boolean =>
  a.shape === b.shape && a.line === b.line && (a.dis ?? 0) === (b.dis ?? 0) && (a.dis ? a.disPlace === b.disPlace : true);
