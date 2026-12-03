/**
 * Arranging commands: block paste (replace-measures policy) and structural
 * measure operations. Every paste is validated against the duration
 * invariant BEFORE a command is created — planPasteReplace returns a typed
 * verdict so the UI can explain refusals; the command itself is mechanical.
 */
import { CoreElement, childElements, deepClone, findAll } from "./xml.js";
import { swellPartner, reachOf } from "./swell.js";
import { CoreScore, refreshScore, staffForMark } from "./score.js";
import { MeasureContext, resolveContexts } from "./context.js";
import { Command, CommandContext, DirtyRegion } from "./commands.js";
import { ClipboardFragment, findStaffInMeasure, materializeStaff, controlRefs } from "./clipboard.js";
import { layerDuration, meterCapacity, fEq, fAdd, fCmp, frac, eventDuration, decomposeDuration, type Fraction } from "./durations.js";
import { ensureIds, newId, MintedIds, type Mint } from "./ids.js";
import { isShort, shortLength, silenceIn } from "./short.js";

/* ------------------------------------------------------------------ */
/* Paste planning (validation)                                         */

export type PastePlan =
  | { ok: true; warnings: string[] }
  | { ok: false; reason: string };

/**
 * Validate a replace-measures paste of `frag` at (measureIndex, staffN).
 * Refusals: block exceeds the score or staff range; a pasted layer's
 * duration does not fill the target measure under the TARGET meter.
 * Warnings (allowed, surfaced to the user): meter notation differs but
 * capacities match; key signature differs (written-pitch paste).
 */
export function planPasteReplace(score: CoreScore, contexts: MeasureContext[], frag: ClipboardFragment, measureIndex: number, staffN: number): PastePlan {
  if (measureIndex < 0 || measureIndex + frag.measureCount > score.measures.length) {
    return { ok: false, reason: `block of ${frag.measureCount} measure(s) does not fit at measure ${measureIndex + 1} (score has ${score.measures.length})` };
  }
  const warnings: string[] = [];
  for (let k = 0; k < frag.measureCount; k++) {
    const ctx = contexts[measureIndex + k];
    if (!ctx) return { ok: false, reason: `no context for measure ${measureIndex + k + 1}` };
    for (let si = 0; si < frag.staves.length; si++) {
      const targetN = staffN + si;
      const staffCtx = ctx.get(targetN);
      if (!staffCtx) return { ok: false, reason: `staff ${targetN} does not exist at measure ${measureIndex + k + 1}` };
      // A short measure (a pickup, a short close) holds what its voices hold, not what the meter says —
      // and no whole-measure rest, which could not say how long it is (until 2026-11-27 a paste was
      // planned against the meter there, and a full measure went into a pickup).
      const target = score.measures[measureIndex + k]!;
      const capacity = shortLength(target) ?? meterCapacity(staffCtx.meter);
      const staffEl = frag.staves[si]!.measures[k];
      if (!capacity || !staffEl) continue;
      for (const layer of childElements(staffEl).filter((c) => c.tag === "layer")) {
        const d = layerDuration(layer);
        if (d.fillsMeasure && isShort(target)) return { ok: false, reason: `measure ${measureIndex + k + 1} is a short measure: a whole-measure rest cannot be pasted into it` };
        if (d.fillsMeasure || d.unresolved > 0) continue;
        if (!fEq(d.total, capacity)) {
          return {
            ok: false,
            reason: `duration mismatch at measure ${measureIndex + k + 1}, staff ${targetN}: layer sums ${d.total.num}/${d.total.den}, target measure holds ${capacity.num}/${capacity.den}`,
          };
        }
      }
    }
  }
  const first = contexts[measureIndex]!.get(staffN);
  if (first) {
    const tc = meterCapacity(first.meter);
    const fc = meterCapacity(frag.meter);
    if (tc && fc && (first.meter.count !== frag.meter.count || first.meter.unit !== frag.meter.unit)) {
      warnings.push(`meter notation differs (source ${frag.meter.count ?? "?"}/${frag.meter.unit ?? "?"} → target ${first.meter.count ?? "?"}/${first.meter.unit ?? "?"})`);
    }
    const fragKeysig = frag.staves[0]?.keysig;
    if (fragKeysig !== undefined && fragKeysig !== first.keysig) {
      warnings.push(`key signature differs (source ${fragKeysig} → target ${first.keysig}); pasting written pitches`);
    }
  }
  return { ok: true, warnings };
}

/* ------------------------------------------------------------------ */
/* Replace-measures paste                                              */

interface StaffMemento {
  measureEl: CoreElement;
  at: number;
  original: CoreElement | null; // null = staff slot did not exist (was inserted)
  inserted: CoreElement;
  measureIndex: number;
  staffN: number;
}

export class PasteReplaceMeasuresCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private mementos: StaffMemento[] = [];
  /** Control events removed because their anchors were replaced. */
  private removedControls: { measure: CoreElement; at: number; el: CoreElement }[] = [];
  /** Control events recreated from the fragment (anchors remapped). */
  private insertedControls: { measure: CoreElement; el: CoreElement }[] = [];
  private renumbered: NumberMemento = null;

  constructor(
    private readonly frag: ClipboardFragment,
    private readonly measureIndex: number,
    private readonly staffN: number,
  ) {
    this.label = `paste ${frag.measureCount}×${frag.staves.length} block at m${measureIndex + 1}/staff ${staffN}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    this.removedControls = [];
    this.insertedControls = [];
    const idMap = new Map<string, string>();
    /** The staff each pasted element is written in and the one it is drawn on (a cross-staff note: not its voice's), by its new id. */
    const drawnOf = new Map<string, { staffN: number; drawnStaffN: number }>();
    const replacedIds = new Set<string>();
    const collectIds = (e: CoreElement): void => {
      const id = e.attrs["xml:id"];
      if (id) replacedIds.add(id);
      for (const c of childElements(e)) collectIds(c);
    };
    for (let k = 0; k < this.frag.measureCount; k++) {
      const measureEl = ctx.score.measures[this.measureIndex + k];
      if (!measureEl) break;
      for (let si = 0; si < this.frag.staves.length; si++) {
        const targetN = this.staffN + si;
        const source = this.frag.staves[si]!.measures[k];
        if (!source) continue;
        const fresh = materializeStaff(source, idMap, this.minted.next);
        fresh.attrs["n"] = String(targetN);
        // A cross-staff note says which staff it is drawn on (cross.ts): pasted elsewhere, that staff is
        // the same number of staves away — or, when there is none there, the note is drawn at home.
        const shift = targetN - this.frag.staves[si]!.sourceStaffN;
        const there = new Set(childElements(measureEl).filter((c) => c.tag === "staff").map((c) => Number(c.attrs["n"] ?? "1")));
        for (let t = this.staffN; t < this.staffN + this.frag.staves.length; t++) there.add(t);
        const redraw = (el: CoreElement): void => {
          for (const c of childElements(el)) {
            const on = Number(c.attrs["staff"]);
            if ((c.tag === "note" || c.tag === "chord") && Number.isInteger(on) && on > 0) {
              const to = on + shift;
              if (to !== targetN && there.has(to)) c.attrs["staff"] = String(to);
              else delete c.attrs["staff"];
            }
            // where each pasted thing is drawn, for the marks that come with it (below)
            if (c.attrs["xml:id"] !== undefined) drawnOf.set(c.attrs["xml:id"], { staffN: targetN, drawnStaffN: Number(c.attrs["staff"] ?? targetN) });
            redraw(c);
          }
        };
        redraw(fresh);
        const existing = findStaffInMeasure(measureEl, targetN);
        if (existing) collectIds(existing);
        if (existing) {
          const at = measureEl.children.indexOf(existing);
          measureEl.children[at] = fresh;
          this.mementos.push({ measureEl, at, original: existing, inserted: fresh, measureIndex: this.measureIndex + k, staffN: targetN });
        } else {
          // Insert keeping <staff> elements ordered by @n.
          const staves = childElements(measureEl).filter((c) => c.tag === "staff");
          const after = staves.filter((s) => Number(s.attrs["n"] ?? "1") < targetN).pop();
          const at = after ? measureEl.children.indexOf(after) + 1 : measureEl.children.findIndex((c) => typeof c !== "string" && c.tag === "staff");
          const insertAt = at < 0 ? measureEl.children.length : at;
          measureEl.children.splice(insertAt, 0, fresh);
          this.mementos.push({ measureEl, at: insertAt, original: null, inserted: fresh, measureIndex: this.measureIndex + k, staffN: targetN });
        }
      }
    }
    // Drop control events whose anchors were just replaced (dead startids),
    // then recreate the fragment's own controls with remapped anchors.
    for (let k = 0; k < this.frag.measureCount; k++) {
      const measureEl = ctx.score.measures[this.measureIndex + k];
      if (!measureEl) break;
      for (let i = measureEl.children.length - 1; i >= 0; i--) {
        const c = measureEl.children[i];
        if (c === undefined || typeof c === "string" || c.tag === "staff") continue;
        const refs = controlRefs(c);
        if (refs.length && refs.some((r) => replacedIds.has(r))) {
          const half = swellPartner(measureEl, c); // a swell goes whole (swell.ts): asked for while the first half stands
          measureEl.children.splice(i, 1);
          this.removedControls.push({ measure: measureEl, at: i, el: c });
          if (half) {
            const at = measureEl.children.indexOf(half);
            measureEl.children.splice(at, 1);
            this.removedControls.push({ measure: measureEl, at, el: half });
            if (at < i) i--; // what stood between them has moved down one
          }
        }
      }
    }
    for (const ctl of this.frag.controls ?? []) {
      const measureEl = ctx.score.measures[this.measureIndex + ctl.atMeasure];
      if (!measureEl) continue;
      const refs = controlRefs(ctl.el);
      if (!refs.every((r) => idMap.has(r))) continue; // anchor not pasted (staff outside target range)
      // an arpeggio through several voices names every one of them: all pasted, or the mark stays behind
      const listed = (ctl.el.attrs["plist"] ?? "").split(/\s+/).filter((t) => t.startsWith("#")).map((t) => t.slice(1));
      if (!listed.every((r) => idMap.has(r))) continue;
      const el = deepClone(ctl.el);
      el.attrs["xml:id"] = this.minted.next();
      if (listed.length) el.attrs["plist"] = listed.map((r) => `#${idMap.get(r)!}`).join(" ");
      for (const a of ["startid", "endid"]) {
        const ref = el.attrs[a] ? el.attrs[a]!.replace(/^#/, "") : undefined;
        if (ref) el.attrs[a] = `#${idMap.get(ref)!}`;
      }
      if (el.attrs["staff"] !== undefined) {
        // a mark names the staff its pasted note gives it — drawn or written, by its kind (staffForMark); a slur or a line, both ends'
        const ends = [el.attrs["startid"], el.tag === "slur" || el.tag === "line" ? el.attrs["endid"] : undefined].map((r) => (r ? drawnOf.get(r.replace(/^#/, "")) : undefined)).filter((n): n is { staffN: number; drawnStaffN: number } => n !== undefined);
        el.attrs["staff"] = ends.length ? [...new Set(ends.map((n) => staffForMark(ctx.score, el.tag, n)))].sort((x, y) => x - y).join(" ") : String(this.staffN + ctl.staffOffset);
      }
      measureEl.children.push(el);
      this.insertedControls.push({ measure: measureEl, el });
    }
    // Pasted spans (slur/hairpin) must reach the tile span-end index.
    refreshScore(ctx.score);
    // Normalize measure numbering too — pasting into a document with stale
    // @n (older saves) should leave it sequential like the structural ops.
    this.renumbered = renumberMeasures(ctx.score, numberingAnchor(ctx.score));
    return this.mementos.map((m) => ({ measureIndex: m.measureIndex, staffN: m.staffN }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    for (const ic of [...this.insertedControls].reverse()) {
      const i = ic.measure.children.indexOf(ic.el);
      if (i >= 0) ic.measure.children.splice(i, 1);
    }
    for (const rc of [...this.removedControls].reverse()) rc.measure.children.splice(rc.at, 0, rc.el);
    for (const m of [...this.mementos].reverse()) {
      if (m.original) m.measureEl.children[m.at] = m.original;
      else m.measureEl.children.splice(m.at, 1);
    }
    refreshScore(ctx.score);
    return this.mementos.map((m) => ({ measureIndex: m.measureIndex, staffN: m.staffN }));
  }
}

/* ------------------------------------------------------------------ */
/* Structural measure commands                                         */

interface RemovedMeasure {
  el: CoreElement;
  parent: CoreElement;
  at: number;
}

function removeMeasures(score: CoreScore, from: number, count: number): RemovedMeasure[] {
  const removed: RemovedMeasure[] = [];
  // Collect first (indices shift as we splice), then remove back-to-front.
  const targets = score.measures.slice(from, from + count);
  for (const el of [...targets].reverse()) {
    const parent = score.measureParent.get(el);
    if (!parent) continue;
    const at = parent.children.indexOf(el);
    parent.children.splice(at, 1);
    removed.unshift({ el, parent, at });
  }
  refreshScore(score);
  return removed;
}

function insertMeasuresAt(score: CoreScore, at: number, els: CoreElement[]): void {
  const anchor = score.measures[at] ?? null;
  if (anchor) {
    const parent = score.measureParent.get(anchor)!;
    let i = parent.children.indexOf(anchor);
    // Interleaved defs bind to the measure they precede: new measures go
    // BEFORE them, staying in the PREVIOUS measure's context — a duplicate
    // must keep its source's meter, not adopt the next section's.
    while (i > 0) {
      const prev = parent.children[i - 1];
      if (prev === undefined || typeof prev === "string" || (prev.tag !== "scoreDef" && prev.tag !== "staffDef")) break;
      i--;
    }
    parent.children.splice(i, 0, ...els);
  } else {
    const last = score.measures[score.measures.length - 1];
    if (!last) throw new Error("cannot insert into an empty score");
    const parent = score.measureParent.get(last)!;
    parent.children.splice(parent.children.indexOf(last) + 1, 0, ...els);
  }
  refreshScore(score);
}

export type NumberMemento = { el: CoreElement; n: string | undefined }[] | null;

/** Pre-op numbering anchor: capture before mutating (see renumberMeasures). */
function numberingAnchor(score: CoreScore): { el: CoreElement | undefined; n: string | undefined } {
  const el = score.measures[0];
  return { el, n: el?.attrs["n"] };
}

/**
 * Sequential @n after structural changes — Verovio prints @n at system
 * starts, and template-suffix names compound into "4aaaa" otherwise.
 * The base comes from the PRE-op first measure: a surviving pickup keeps
 * its 0-based numbering, but deleting the head restarts at 1. Non-numeric
 * editorial numbering is left alone entirely.
 */
function renumberMeasures(score: CoreScore, anchor: { el: CoreElement | undefined; n: string | undefined }): NumberMemento {
  if (anchor.n !== undefined && anchor.n !== "" && !/^\d+$/.test(anchor.n)) return null;
  const base = anchor.el === score.measures[0] && anchor.n && /^\d+$/.test(anchor.n) ? Number(anchor.n) : 1;
  const memo = score.measures.map((el) => ({ el, n: el.attrs["n"] }));
  const numbers = measureNumbers(score, base);
  score.measures.forEach((el, i) => {
    el.attrs["n"] = numbers[i]!;
  });
  return memo;
}

/**
 * The measures' numbers, counted from `base` — the one place they are
 * counted (2026-12-02; until then `base + i` here and in the short
 * measure's own command, and a bar the print splits in two counted twice:
 * every number after it ran one ahead of the print — 17 pieces of op. 68).
 *
 * One more for each measure, except a short measure that COMPLETES the
 * short one before it: the two lengths make one whole measure of the meter
 * in force. That is one bar, split at a repeat sign, a double bar or the
 * end of a variation, and its second part takes the number of the first.
 * NOT one bar:
 *  - a first and a second ending that happen to add up — each in an ending
 *    of its own, they are alternatives and never follow one another;
 *  - a short measure after a pair: it starts a new one or stands alone;
 *  - two that do not add up to a measure (the close of a prelude in 2/4 and
 *    the upbeat of its fugue in 6/8, op. 68 No. 40): each keeps its number.
 */
export function measureNumbers(score: CoreScore, base: number): string[] {
  const contexts = resolveContexts(score);
  const endingOf = new Map<CoreElement, CoreElement | null>();
  (function walk(el: CoreElement, ending: CoreElement | null): void {
    for (const c of childElements(el)) {
      if (c.tag === "measure") endingOf.set(c, ending);
      else walk(c, c.tag === "ending" ? c : ending);
    }
  })(score.scoreEl, null);
  let n = base - 1;
  let paired = false; // the measure before this one was a bar's second part
  return score.measures.map((measure, i) => {
    const before = score.measures[i - 1];
    const a = before && !paired ? shortLength(before) : null;
    const b = a ? shortLength(measure) : null;
    const capacity = a && b ? meterCapacity([...(contexts[i]?.values() ?? [])][0]?.meter ?? {}) : null;
    const [ea, eb] = [before && endingOf.get(before), endingOf.get(measure)];
    paired = !!(a && b && capacity && !(ea && eb && ea !== eb) && fEq(fAdd(a, b), capacity));
    if (!paired) n++;
    return String(n);
  });
}

export function restoreNumbers(memo: NumberMemento): void {
  if (!memo) return;
  for (const { el, n } of memo) {
    if (n === undefined) delete el.attrs["n"];
    else el.attrs["n"] = n;
  }
}

/**
 * The numbers counted again after a change to what they depend on besides
 * the measures themselves — an ending put round a measure or taken off, a
 * meter — from the number the first measure has. Null, and nothing written,
 * when they stand as they are or the file's numbers are not plain ones.
 * (Two halves cut first and given a first and a second ending afterwards
 * would have kept one number between them.)
 */
export function recountMeasures(score: CoreScore): NumberMemento {
  const first = score.measures[0]?.attrs["n"];
  if (!first || !/^\d+$/.test(first)) return null;
  const numbers = measureNumbers(score, Number(first));
  if (score.measures.every((el, i) => el.attrs["n"] === numbers[i])) return null;
  const memo = score.measures.map((el) => ({ el, n: el.attrs["n"] }));
  score.measures.forEach((el, i) => {
    el.attrs["n"] = numbers[i]!;
  });
  return memo;
}

/** Synthesize an empty measure matching a template's staff AND voice shape
 * (every layer of every staff comes back as a whole-measure rest). */
export function emptyMeasureLike(template: CoreElement, mint: Mint = newId): CoreElement {
  const measure: CoreElement = { tag: "measure", attrs: { n: template.attrs["n"] ? `${template.attrs["n"]}a` : "" }, children: [] };
  for (const staff of childElements(template).filter((c) => c.tag === "staff")) {
    const layers = childElements(staff).filter((c) => c.tag === "layer");
    measure.children.push({
      tag: "staff",
      attrs: { n: staff.attrs["n"] ?? "1" },
      children: (layers.length ? layers : [null]).map((l) => ({
        tag: "layer",
        attrs: { n: l?.attrs["n"] ?? "1" },
        children: [{ tag: "mRest", attrs: {}, children: [] }],
      })),
    });
  }
  ensureIds(measure, mint);
  return measure;
}

export class InsertMeasuresCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private inserted: CoreElement[] = [];
  private renumbered: NumberMemento = null;

  constructor(
    private readonly at: number,
    private readonly count: number,
  ) {
    this.label = `insert ${count} measure(s) at m${at + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const template = ctx.score.measures[Math.min(this.at, ctx.score.measures.length - 1)];
    if (!template) return [];
    const anchor = numberingAnchor(ctx.score);
    this.inserted = Array.from({ length: this.count }, () => emptyMeasureLike(template, this.minted.next));
    insertMeasuresAt(ctx.score, this.at, this.inserted);
    this.renumbered = renumberMeasures(ctx.score, anchor);
    return this.dirtyFrom(ctx);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    for (const el of this.inserted) {
      const parent = ctx.score.measureParent.get(el);
      if (parent) parent.children.splice(parent.children.indexOf(el), 1);
    }
    refreshScore(ctx.score);
    return this.dirtyFrom(ctx);
  }

  private dirtyFrom(ctx: CommandContext): DirtyRegion[] {
    // Everything from the insertion point shifts.
    return ctx.score.measures.slice(this.at).map((_, i) => ({ measureIndex: this.at + i, staffN: 0 }));
  }
}

export class DeleteMeasuresCommand implements Command {
  readonly label: string;
  private removed: RemovedMeasure[] = [];
  private renumbered: NumberMemento = null;

  constructor(
    private readonly at: number,
    private readonly count: number,
  ) {
    this.label = `delete ${count} measure(s) at m${at + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const anchor = numberingAnchor(ctx.score);
    this.removed = removeMeasures(ctx.score, this.at, this.count);
    this.renumbered = renumberMeasures(ctx.score, anchor);
    return ctx.score.measures.slice(this.at).map((_, i) => ({ measureIndex: this.at + i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    for (const r of this.removed) r.parent.children.splice(r.at, 0, r.el);
    refreshScore(ctx.score);
    return ctx.score.measures.slice(this.at).map((_, i) => ({ measureIndex: this.at + i, staffN: 0 }));
  }
}

export class DuplicateMeasuresCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private inserted: CoreElement[] = [];
  private renumbered: NumberMemento = null;

  constructor(
    private readonly at: number,
    private readonly count: number,
  ) {
    this.label = `duplicate ${count} measure(s) at m${at + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const originals = ctx.score.measures.slice(this.at, this.at + this.count);
    // Every element of a copy gets an id of its own, and what a copy's marks
    // name is in the COPY: until 2026-11-27 the ids were new and the
    // references were not, so a copied slur, dynamic, fingering or fermata
    // still named the original's notes — drawn there a second time, and
    // missing from the copy.
    const copyOf = new Map<string, string>();
    const reId = (e: CoreElement): void => {
      if (e.tag.startsWith("#")) return; // a comment is no element (ids.ts)
      const old = e.attrs["xml:id"];
      delete e.attrs["xml:id"];
      const id = this.minted.next();
      e.attrs["xml:id"] = id;
      if (old !== undefined && !copyOf.has(old)) copyOf.set(old, id);
      for (const c of childElements(e)) reId(c);
    };
    const follow = (e: CoreElement): void => {
      for (const [k, v] of Object.entries(e.attrs)) {
        if (k === "xml:id" || !v.includes("#")) continue;
        e.attrs[k] = v
          .split(/\s+/)
          .map((tok) => (tok.startsWith("#") && copyOf.has(tok.slice(1)) ? `#${copyOf.get(tok.slice(1))!}` : tok))
          .join(" ");
      }
      for (const c of childElements(e)) follow(c);
    };
    this.inserted = originals.map((m) => {
      const clone = deepClone(m);
      reId(clone);
      return clone;
    });
    this.inserted.forEach((clone, i) => {
      // a mark that reaches out of the copied measures — by the note it names, or by time ("1m+2") — stays behind, as it does on copy (clipboard.ts)
      clone.children = clone.children.filter((c) => typeof c === "string" || c.tag === "staff" || (controlRefs(c).every((r) => copyOf.has(r)) && !(c.attrs["endid"] === undefined && i + (reachOf(c.attrs["tstamp2"])?.[0] ?? 0) >= this.inserted.length)));
      follow(clone);
    });
    const anchor = numberingAnchor(ctx.score);
    insertMeasuresAt(ctx.score, this.at + this.count, this.inserted);
    this.renumbered = renumberMeasures(ctx.score, anchor);
    return ctx.score.measures.slice(this.at).map((_, i) => ({ measureIndex: this.at + i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    for (const el of this.inserted) {
      const parent = ctx.score.measureParent.get(el);
      if (parent) parent.children.splice(parent.children.indexOf(el), 1);
    }
    refreshScore(ctx.score);
    return ctx.score.measures.slice(this.at).map((_, i) => ({ measureIndex: this.at + i, staffN: 0 }));
  }
}

/* ------------------------------------------------------------------ */

export interface RemovedChild {
  parent: CoreElement;
  at: number;
  el: CoreElement;
}

export const allDirty = (ctx: CommandContext): DirtyRegion[] => ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));

/* ------------------------------------------------------------------ */

/**
 * Toggle repeat barlines (the "bis") around a measure range: @left="rptstart"
 * on the first measure, @right="rptend" on the last. Toggling off restores
 * whatever barline values were there before (double bars survive).
 */
/**
 * Toggle an END-repeat barline (@right="rptend") on ONE measure — the
 * "repeat everything so far" gesture. Playback needs no special case:
 * Verovio's timemap auto-expands a lone rptend by looping to the top
 * (probed: m1 m2𝄇 m3 plays m1 m2 m1 m2 m3), and battuta's own expansion
 * initializes repeatStart at 0, so volta/jump scores do the same.
 */
export class ToggleEndRepeatCommand implements Command {
  readonly label: string;
  /** After apply: is the end repeat ON? (drives the notice) */
  on = false;
  /** The barline the sign took the place of ("dbl", "end" …), when it did — for the notice: undo brings it back, the toggle does not. */
  replaced: string | undefined = undefined;
  /** The measure's attributes as they were — the whole set, so revert
   * restores their ORDER too (a deleted `right` written back lands last). */
  private memento: { measure: CoreElement; before: Record<string, string> } | null = null;

  constructor(private readonly measureIndex: number) {
    this.label = `end repeat m${measureIndex + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const measure = ctx.score.measures[this.measureIndex];
    if (!measure) throw new Error("measure out of the score");
    this.memento = { measure, before: { ...measure.attrs } };
    this.replaced = undefined;
    if (measure.attrs["right"] === "rptend") {
      delete measure.attrs["right"];
      this.on = false;
    } else {
      // a double or a final barline can stand here by hand now: the sign takes its place, and says so
      this.replaced = measure.attrs["right"];
      measure.attrs["right"] = "rptend";
      this.on = true;
    }
    return [{ measureIndex: this.measureIndex, staffN: 0 }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    this.memento.measure.attrs = { ...this.memento.before };
    return [];
  }
}

export class ToggleRepeatCommand implements Command {
  readonly label: string;
  /** Both measures' attributes as they were, whole: revert restores their
   * order (first and last are one element when the range is one measure —
   * the two snapshots are then the same, taken before either change). */
  private memento: { first: CoreElement; firstBefore: Record<string, string>; last: CoreElement; lastBefore: Record<string, string> } | null = null;
  /** The barline the closing sign took the place of ("dbl", "end" …), when it did — for the notice. */
  replaced: string | undefined = undefined;

  constructor(
    private readonly from: number,
    private readonly to: number,
  ) {
    this.label = `toggle repeat m${Math.min(from, to) + 1}–m${Math.max(from, to) + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const lo = Math.min(this.from, this.to);
    const hi = Math.max(this.from, this.to);
    const first = ctx.score.measures[lo];
    const last = ctx.score.measures[hi];
    if (!first || !last) throw new Error("repeat range out of the score");
    this.memento = { first, firstBefore: { ...first.attrs }, last, lastBefore: { ...last.attrs } };
    this.replaced = undefined;
    if (first.attrs["left"] === "rptstart" && last.attrs["right"] === "rptend") {
      delete first.attrs["left"];
      delete last.attrs["right"];
    } else {
      if (last.attrs["right"] !== "rptend") this.replaced = last.attrs["right"];
      first.attrs["left"] = "rptstart";
      last.attrs["right"] = "rptend";
    }
    return [
      { measureIndex: lo, staffN: 0 },
      { measureIndex: hi, staffN: 0 },
    ];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.first.attrs = { ...m.firstBefore };
    m.last.attrs = { ...m.lastBefore };
    return [];
  }
}

/* ------------------------------------------------------------------ */

/**
 * Voices are layers. Adding a voice puts <layer n="max+1"><mRest/></layer>
 * into the staff in EVERY measure — visible, clickable, duration-valid
 * under any meter, and the caret grid stays uniform (same policy as
 * AddStaffCommand). Removing a voice takes the layer out everywhere and
 * cleans up control events anchored inside it; the last voice of a staff
 * is refused.
 */
export class AddVoiceCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  /** The new voice's layer number, set by apply (range max + 1). */
  layerN = 0;
  private added: RemovedChild[] = [];

  constructor(
    private readonly staffN: number,
    private readonly from = 0,
  ) {
    this.label = `add voice to staff ${staffN} from m${from + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.added = [];
    const n = String(this.staffN);
    const range = ctx.score.measures.slice(this.from);
    const places = range
      .map((measure) => ({ measure, staff: childElements(measure).find((c) => c.tag === "staff" && (c.attrs["n"] ?? "1") === n) }))
      .filter((p): p is { measure: CoreElement; staff: CoreElement } => p.staff !== undefined);
    const staves = places.map((p) => p.staff);
    if (staves.length === 0) throw new Error(`no staff ${n} to add a voice to`);
    let max = 0;
    for (const staff of staves) {
      for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
        max = Math.max(max, Number(layer.attrs["n"] ?? "1"));
      }
    }
    this.layerN = max + 1;
    for (const { measure, staff } of places) {
      // a whole-measure rest — or, over a pickup or a short close, rests of ITS length
      const layer: CoreElement = { tag: "layer", attrs: { n: String(this.layerN) }, children: silenceIn(measure) };
      ensureIds(layer, this.minted.next);
      const layers = staff.children.filter((c) => typeof c !== "string" && c.tag === "layer") as CoreElement[];
      const last = layers[layers.length - 1];
      const at = last ? staff.children.indexOf(last) + 1 : staff.children.length;
      staff.children.splice(at, 0, layer);
      this.added.push({ parent: staff, at, el: layer });
    }
    // No barline is written. Until 2026-11-26 a voice appearing mid-piece
    // drew a double barline before it; the Album campaign met it 456 times
    // in 35 pieces, never in the print (the user's decision that day).
    return ctx.score.measures.slice(Math.max(0, this.from - 1)).map((_, i) => ({ measureIndex: Math.max(0, this.from - 1) + i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const a of [...this.added].reverse()) {
      const i = a.parent.children.indexOf(a.el);
      if (i >= 0) a.parent.children.splice(i, 1);
    }
    return ctx.score.measures.slice(Math.max(0, this.from - 1)).map((_, i) => ({ measureIndex: Math.max(0, this.from - 1) + i, staffN: 0 }));
  }
}

export class RemoveVoiceCommand implements Command {
  readonly label: string;
  private removed: RemovedChild[] = [];

  constructor(
    private readonly staffN: number,
    private readonly layerN: number,
    private readonly from = 0,
  ) {
    this.label = `remove voice ${layerN} from staff ${staffN} from m${from + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.removed = [];
    const sn = String(this.staffN);
    const ln = String(this.layerN);
    const range = ctx.score.measures.slice(this.from);
    // Refuse when this layer is the only one anywhere it appears in range.
    for (const measure of range) {
      const staff = childElements(measure).find((c) => c.tag === "staff" && (c.attrs["n"] ?? "1") === sn);
      if (!staff) continue;
      const layers = childElements(staff).filter((c) => c.tag === "layer");
      if (layers.some((l) => (l.attrs["n"] ?? "1") === ln) && layers.length === 1) {
        throw new Error("cannot remove the last voice of a staff");
      }
    }
    const removedIds = new Set<string>();
    const collect = (e: CoreElement): void => {
      const id = e.attrs["xml:id"];
      if (id) removedIds.add(id);
      for (const c of childElements(e)) collect(c);
    };
    const take = (parent: CoreElement, el: CoreElement) => {
      const at = parent.children.indexOf(el);
      this.removed.push({ parent, at, el });
      parent.children.splice(at, 1);
    };
    for (const measure of range) {
      const staff = childElements(measure).find((c) => c.tag === "staff" && (c.attrs["n"] ?? "1") === sn);
      if (!staff) continue;
      const layer = childElements(staff).find((c) => c.tag === "layer" && (c.attrs["n"] ?? "1") === ln);
      if (!layer) continue;
      collect(layer);
      take(staff, layer);
    }
    if (this.removed.length === 0) throw new Error(`no voice ${ln} on staff ${sn}`);
    // Control events anchored inside the removed voice go too.
    for (const measure of ctx.score.measures) {
      for (const child of [...childElements(measure)]) {
        if (child.tag === "staff") continue;
        const refs = controlRefs(child);
        if (refs.length && refs.some((r) => removedIds.has(r))) {
          const half = swellPartner(measure, child); // a swell goes whole (swell.ts)
          take(measure, child);
          if (half) take(measure, half);
        }
      }
    }
    refreshScore(ctx.score); // span elements may have left the tree
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: this.staffN }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const r of [...this.removed].reverse()) r.parent.children.splice(r.at, 0, r.el);
    refreshScore(ctx.score);
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: this.staffN }));
  }
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */

/**
 * The barline key: the measure's right barline, single → double → final →
 * single (phase 14, slice 6; the Album campaign: 36 pieces have a double or
 * a final barline, and nothing set `@right` to either but the side effect
 * of another command). A repeat sign is the repeat keys' and is refused
 * here; so is a barline of a kind this key does not cycle (dashed,
 * invisible …), which a file may bring.
 */
export class CycleBarlineCommand implements Command {
  readonly label: string;
  /** What the last apply left at the barline: "dbl", "end", or null for a single one. */
  made: "dbl" | "end" | null = null;
  /** The measure's attributes as they were, whole: revert restores their order. */
  private memento: { measure: CoreElement; before: Record<string, string> } | null = null;

  constructor(private readonly measureIndex: number) {
    this.label = `barline m${measureIndex + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    const measure = ctx.score.measures[this.measureIndex];
    if (!measure) throw new Error("measure out of the score");
    const right = measure.attrs["right"];
    if (right === "rptend" || right === "rptstart" || right === "rptboth") throw new Error("this barline is a repeat sign — the repeat key (alt+r) takes it away");
    if (right !== undefined && right !== "single" && right !== "dbl" && right !== "end") throw new Error(`this barline is ${right}: not one this key cycles (single, double, final)`);
    this.memento = { measure, before: { ...measure.attrs } };
    this.made = right === "dbl" ? "end" : right === "end" ? null : "dbl";
    if (this.made) measure.attrs["right"] = this.made;
    else delete measure.attrs["right"];
    return [{ measureIndex: this.measureIndex, staffN: 0 }];
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    this.memento.measure.attrs = { ...this.memento.before };
    return [{ measureIndex: this.measureIndex, staffN: 0 }];
  }
}

