/**
 * Arranging commands: block paste (replace-measures policy) and structural
 * measure operations. Every paste is validated against the duration
 * invariant BEFORE a command is created — planPasteReplace returns a typed
 * verdict so the UI can explain refusals; the command itself is mechanical.
 */
import { CoreElement, childElements, deepClone, findAll } from "./xml.js";
import { swellPartner } from "./swell.js";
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
    /** The staff each pasted element is drawn on, by its new id (a cross-staff note: not its voice's). */
    const drawnOf = new Map<string, number>();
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
            if (c.attrs["xml:id"] !== undefined) drawnOf.set(c.attrs["xml:id"], Number(c.attrs["staff"] ?? targetN));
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
        // a mark names the staff its note is DRAWN on (a slur or a line, both ends'): the pasted note's
        const ends = [el.attrs["startid"], el.tag === "slur" || el.tag === "line" ? el.attrs["endid"] : undefined].map((r) => (r ? drawnOf.get(r.replace(/^#/, "")) : undefined)).filter((n): n is number => n !== undefined);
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

type NumberMemento = { el: CoreElement; n: string | undefined }[] | null;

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
  score.measures.forEach((el, i) => {
    el.attrs["n"] = String(base + i);
  });
  return memo;
}

function restoreNumbers(memo: NumberMemento): void {
  if (!memo) return;
  for (const { el, n } of memo) {
    if (n === undefined) delete el.attrs["n"];
    else el.attrs["n"] = n;
  }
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
    for (const clone of this.inserted) {
      // a mark that reaches out of the copied measures stays behind, as it does on copy (clipboard.ts)
      clone.children = clone.children.filter((c) => typeof c === "string" || c.tag === "staff" || controlRefs(c).every((r) => copyOf.has(r)));
      follow(clone);
    }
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

interface RemovedChild {
  parent: CoreElement;
  at: number;
  el: CoreElement;
}

const allDirty = (ctx: CommandContext): DirtyRegion[] => ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));

/**
 * Add a staff below the existing ones: a staffDef (treble, 5 lines) after
 * the last one in the initial defs, and an mRest staff in every measure —
 * duration-invariant under any meter by construction.
 */
export class AddStaffCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "add staff";
  /** The new staff's number, set by apply (max existing + 1). */
  staffN = 0;
  private added: RemovedChild[] = [];

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.added = [];
    const defs = findAll(ctx.score.scoreDef, "staffDef");
    const last = defs[defs.length - 1];
    if (!last) throw new Error("no staff definitions to extend");
    this.staffN = Math.max(...defs.map((d) => Number(d.attrs["n"] ?? "1"))) + 1;
    const def: CoreElement = { tag: "staffDef", attrs: { n: String(this.staffN), lines: "5", "clef.shape": "G", "clef.line": "2" }, children: [] };
    ensureIds(def, this.minted.next);
    const grp = (function findParent(el: CoreElement): CoreElement | null {
      for (const c of childElements(el)) {
        if (c === last) return el;
        const hit = findParent(c);
        if (hit) return hit;
      }
      return null;
    })(ctx.score.scoreDef);
    if (!grp) throw new Error("staffDef parent not found");
    const at = grp.children.indexOf(last) + 1;
    grp.children.splice(at, 0, def);
    this.added.push({ parent: grp, at, el: def });
    for (const measure of ctx.score.measures) {
      const staff: CoreElement = {
        tag: "staff",
        attrs: { n: String(this.staffN) },
        children: [{ tag: "layer", attrs: { n: "1" }, children: silenceIn(measure) }],
      };
      ensureIds(staff, this.minted.next);
      // After the last staff, before the measure's control events.
      const staves = measure.children.filter((c) => typeof c !== "string" && c.tag === "staff") as CoreElement[];
      const lastStaff = staves[staves.length - 1];
      const staffAt = lastStaff ? measure.children.indexOf(lastStaff) + 1 : 0;
      measure.children.splice(staffAt, 0, staff);
      this.added.push({ parent: measure, at: staffAt, el: staff });
    }
    return allDirty(ctx);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const a of [...this.added].reverse()) {
      const i = a.parent.children.indexOf(a.el);
      if (i >= 0) a.parent.children.splice(i, 1);
    }
    return allDirty(ctx);
  }
}

/**
 * Remove one staff everywhere: its initial staffDef, interleaved staffDefs,
 * the staff element in every measure, and control events anchored to it
 * (@staff exactly equal). Refuses to remove the last staff. Undo restores
 * every element at its exact position.
 */
export class RemoveStaffCommand implements Command {
  readonly label: string;
  private removed: RemovedChild[] = [];
  private homed: { el: CoreElement; attrs: Record<string, string> }[] = [];

  constructor(private readonly staffN: number) {
    this.label = `remove staff ${staffN}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.removed = [];
    const n = String(this.staffN);
    const defs = findAll(ctx.score.scoreDef, "staffDef");
    if (defs.length <= 1) throw new Error("cannot remove the last staff");
    const def = defs.find((d) => (d.attrs["n"] ?? "1") === n);
    if (!def) throw new Error(`no staff ${n} in the score definitions`);
    const take = (parent: CoreElement, el: CoreElement) => {
      const at = parent.children.indexOf(el);
      this.removed.push({ parent, at, el });
      parent.children.splice(at, 1);
    };
    const defParent = (function findParent(el: CoreElement): CoreElement | null {
      for (const c of childElements(el)) {
        if (c === def) return el;
        const hit = findParent(c);
        if (hit) return hit;
      }
      return null;
    })(ctx.score.scoreDef);
    if (!defParent) throw new Error("staffDef parent not found");
    take(defParent, def);
    // Interleaved per-staff defs (mid-piece clef changes for this staff).
    for (const item of ctx.score.items) {
      if (item.kind === "def" && item.el.tag === "staffDef" && (item.el.attrs["n"] ?? "1") === n) {
        const parent = (function findIn(el: CoreElement): CoreElement | null {
          for (const c of childElements(el)) {
            if (c === item.el) return el;
            const hit = findIn(c);
            if (hit) return hit;
          }
          return null;
        })(ctx.score.scoreEl);
        if (parent) take(parent, item.el);
      }
    }
    // Notes of OTHER staves drawn on this one (cross-staff, cross.ts) come home first, their marks
    // with them: they are not this staff's, and must not go with it or be left drawn on nothing.
    this.homed = [];
    for (const measure of ctx.score.measures) {
      const visitors = new Map<string, string>(); // id -> the staff of its voice
      for (const staff of childElements(measure)) {
        if (staff.tag !== "staff" || (staff.attrs["n"] ?? "1") === n) continue;
        const walk = (el: CoreElement): void => {
          for (const c of childElements(el)) {
            if (c.attrs["staff"] === n && (c.tag === "note" || c.tag === "chord")) {
              this.homed.push({ el: c, attrs: { ...c.attrs } });
              delete c.attrs["staff"];
              if (c.attrs["xml:id"] !== undefined) visitors.set(c.attrs["xml:id"], staff.attrs["n"] ?? "1");
            }
            walk(c);
          }
        };
        walk(staff);
      }
      if (visitors.size === 0) continue;
      for (const child of childElements(measure)) {
        if (child.tag === "staff" || child.attrs["staff"] !== n) continue;
        const home = visitors.get((child.attrs["startid"] ?? "").replace(/^#/, ""));
        if (home === undefined) continue;
        this.homed.push({ el: child, attrs: { ...child.attrs } });
        child.attrs["staff"] = home;
      }
    }
    // A mark drawn on this staff for a note that lives, and is drawn, on ANOTHER — a pedal sign under the lower
    // staff of a brace (staffForMark) — is not this staff's either: it goes to its note's.
    for (const measure of ctx.score.measures) {
      for (const child of childElements(measure)) {
        if (child.tag === "staff" || child.attrs["staff"] !== n) continue;
        const on = ctx.index.byId.get((child.attrs["startid"] ?? "").replace(/^#/, ""));
        if (!on || String(on.staffN) === n || String(on.drawnStaffN) === n) continue;
        this.homed.push({ el: child, attrs: { ...child.attrs } });
        child.attrs["staff"] = String(on.drawnStaffN);
      }
    }
    for (const measure of ctx.score.measures) {
      for (const child of [...childElements(measure)]) {
        if (child.tag === "staff" && (child.attrs["n"] ?? "1") === n) take(measure, child);
        else if (child.tag !== "staff" && child.attrs["staff"] === n) take(measure, child); // control events on this staff
      }
    }
    refreshScore(ctx.score); // interleaved defs left the tree
    return allDirty(ctx);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const r of [...this.removed].reverse()) r.parent.children.splice(r.at, 0, r.el);
    for (const h of [...this.homed].reverse()) {
      for (const k of Object.keys(h.el.attrs)) delete h.el.attrs[k];
      Object.assign(h.el.attrs, h.attrs);
    }
    refreshScore(ctx.score);
    return allDirty(ctx);
  }
}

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

/**
 * Volta brackets as NUMBER SETS: shift+1/2/3 toggles that number on the
 * selected range's <ending> — mixes like [1, 2][3] are one bracket with
 * n="1, 2" and one with n="3". Removing the last number unwraps the
 * bracket. After every change the sibling GROUP of endings renormalizes
 * its closing barlines: every bracket with a later sibling ends with a
 * repeat barline (rptend); the last bracket's barline is left as it is.
 */
export class ToggleVoltaCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  private steps: (
    | { op: "wrap"; parent: CoreElement; at: number; ending: CoreElement }
    | { op: "setN"; ending: CoreElement; before: string | undefined }
    | { op: "unwrap"; parent: CoreElement; at: number; ending: CoreElement }
    | { op: "barline"; el: CoreElement; before: Record<string, string> } // the attributes whole: revert keeps their order
  )[] = [];
  private touchedStructure = false;

  constructor(
    private readonly from: number,
    private readonly to: number,
    private readonly n: number,
  ) {
    this.label = `toggle volta ${n} on m${Math.min(from, to) + 1}–m${Math.max(from, to) + 1}`;
  }

  private static lastMeasureIn(ending: CoreElement): CoreElement | null {
    const measures = ending.children.filter((c): c is CoreElement => typeof c !== "string" && c.tag === "measure");
    return measures[measures.length - 1] ?? null;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.steps = [];
    this.touchedStructure = false;
    const lo = Math.min(this.from, this.to);
    const hi = Math.max(this.from, this.to);
    const first = ctx.score.measures[lo];
    const last = ctx.score.measures[hi];
    if (!first || !last) throw new Error("volta range out of the score");
    const pFirst = ctx.score.measureParent.get(first)!;
    const pLast = ctx.score.measureParent.get(last)!;
    const setBarline = (el: CoreElement, value: string | null) => {
      if ((value ?? undefined) === el.attrs["right"]) return;
      this.steps.push({ op: "barline", el, before: { ...el.attrs } });
      if (value === null) delete el.attrs["right"];
      else el.attrs["right"] = value;
    };

    let parent: CoreElement;
    let anchorAt: number;

    if (pFirst.tag === "ending" && pFirst === pLast) {
      // Toggle this number in the existing bracket's set.
      const set = new Set(
        (pFirst.attrs["n"] ?? "")
          .split(/\s*,\s*/)
          .filter((s) => s !== "")
          .map(Number),
      );
      const gp = (function find(el: CoreElement): CoreElement | null {
        for (const c of childElements(el)) {
          if (c === pFirst) return el;
          const hit = find(c);
          if (hit) return hit;
        }
        return null;
      })(ctx.score.scoreEl);
      if (!gp) throw new Error("ending parent not found");
      parent = gp;
      anchorAt = gp.children.indexOf(pFirst);
      if (set.has(this.n)) {
        set.delete(this.n);
        if (set.size === 0) {
          const lastM = ToggleVoltaCommand.lastMeasureIn(pFirst);
          // the bracket goes, and the repeat sign at its end with it (whoever put it there: it closed
          // the ending) — not a double or a final barline, which is the user's now (until 2026-11-27
          // the command wrote a double one, and cleared it here)
          if (lastM && lastM.attrs["right"] === "rptend") setBarline(lastM, null);
          gp.children.splice(anchorAt, 1, ...pFirst.children);
          this.steps.push({ op: "unwrap", parent: gp, at: anchorAt, ending: pFirst });
          this.touchedStructure = true;
        } else {
          this.steps.push({ op: "setN", ending: pFirst, before: pFirst.attrs["n"] });
          pFirst.attrs["n"] = [...set].sort((a, b) => a - b).join(", ");
        }
      } else {
        set.add(this.n);
        this.steps.push({ op: "setN", ending: pFirst, before: pFirst.attrs["n"] });
        pFirst.attrs["n"] = [...set].sort((a, b) => a - b).join(", ");
      }
    } else if (pFirst.tag === "ending" || pLast.tag === "ending" || pFirst !== pLast) {
      throw new Error("selection crosses an ending boundary");
    } else {
      const at = pFirst.children.indexOf(first);
      const end = pFirst.children.indexOf(last);
      const slice = pFirst.children.slice(at, end + 1);
      const ending: CoreElement = { tag: "ending", attrs: { "xml:id": this.minted.next(), n: String(this.n) }, children: slice };
      pFirst.children.splice(at, slice.length, ending);
      this.steps.push({ op: "wrap", parent: pFirst, at, ending });
      this.touchedStructure = true;
      parent = pFirst;
      anchorAt = at;
    }
    if (this.touchedStructure) refreshScore(ctx.score);

    // Renormalize the closing barlines of the CONTIGUOUS ending group at
    // the anchor position (rptend before a later bracket, dbl on the last,
    // the score's own final barline left alone).
    const kids = parent.children;
    let gStart = anchorAt;
    let gEnd = anchorAt;
    const isEnding = (i: number) => {
      const c = kids[i];
      return c !== undefined && typeof c !== "string" && c.tag === "ending";
    };
    if (!isEnding(anchorAt)) {
      // the anchor was unwrapped: look around it for the surviving group
      if (isEnding(anchorAt - 1)) gStart = gEnd = anchorAt - 1;
      else {
        // scan forward past the spliced-in children for a following ending
        let i = anchorAt;
        while (i < kids.length && !isEnding(i)) i++;
        if (i < kids.length) gStart = gEnd = i;
        else gStart = gEnd = -1;
      }
    }
    if (gStart >= 0) {
      while (isEnding(gStart - 1)) gStart--;
      while (isEnding(gEnd + 1)) gEnd++;
      const group: CoreElement[] = [];
      for (let i = gStart; i <= gEnd; i++) if (isEnding(i)) group.push(kids[i] as CoreElement);
      group.forEach((ending, gi) => {
        const lastM = ToggleVoltaCommand.lastMeasureIn(ending);
        if (!lastM) return;
        if (gi < group.length - 1) setBarline(lastM, "rptend");
        // The group's last bracket: its barline is left as it is, whatever it is — a double or a final
        // one is set by hand (CycleBarlineCommand), and a repeat sign there may be the user's: a lone
        // first ending closes with one, and nothing says who wrote a sign. (Until 2026-11-27 it was
        // given a double barline, over whatever stood there: the Album campaign's bug 9, seven times
        // in six pieces, none in the print.)
      });
    }
    return ctx.score.measures.slice(lo).map((_, i) => ({ measureIndex: lo + i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const s of [...this.steps].reverse()) {
      if (s.op === "barline") {
        s.el.attrs = { ...s.before };
      } else if (s.op === "setN") {
        if (s.before === undefined) delete s.ending.attrs["n"];
        else s.ending.attrs["n"] = s.before;
      } else if (s.op === "wrap") {
        s.parent.children.splice(s.at, 1, ...s.ending.children);
      } else {
        s.parent.children.splice(s.at, s.ending.children.length, s.ending);
      }
    }
    if (this.touchedStructure) refreshScore(ctx.score);
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }
}

/* ------------------------------------------------------------------ */

/** Silence at a measure's edge: a rest or a space that is the layer's own child. */
const SILENT = new Set(["rest", "space"]);
const WHOLE_SILENCE = new Set(["mRest", "mSpace"]);
const F_ZERO = frac(0, 1);
const fSub = (a: Fraction, b: Fraction): Fraction => fAdd(a, { num: -b.num, den: b.den });

/**
 * A measure cut to what is entered in it, or filled out again — the one
 * toggle for a pickup, a short close and a first ending that complements
 * an upbeat (phase 14, slice 3; the user's decisions, 2026-11-27). In the
 * file such a measure is `metcon="false"` and holds its music and nothing
 * else: the core never counted it against the meter, and nothing wrote it —
 * the Album campaign padded 28 pieces with rests, and their measure numbers
 * ran one ahead of the print after each upbeat.
 *
 * Cut: the rests every voice of every staff has in common at the measure's
 * START go (a pickup); when there are none there, those at its END (a short
 * close). A rest longer than the cut keeps what is left, beside the notes.
 * A voice that only rests is written out at the new length: a short measure
 * holds no measure rest, which could not say how long it is. An opening
 * pickup is not counted: it becomes measure 0 and the others are renumbered
 * (plain numbers only — an editorial numbering is left alone).
 *
 * Filled out: rests come back, at the start of the first measure (it was a
 * pickup) and at the end of any other; a measure 0 is 1 again.
 *
 * MARKS PLACED BY A BEAT follow (2026-11-27, with alone.ts): a hairpin
 * under one note ends on a beat, a fermata over the barline and an arc
 * out of a note stand on the barline's. Time taken from the measure's
 * START moves every beat of the measure's marks back by as much, and
 * time given back there moves them on; a measure cut or filled at its
 * END moves its barline, and what stood on the barline's beat goes with
 * it. (Until then the cut left those beats where they were: a hairpin on
 * an upbeat ended after the measure did, and the fermata over a barline
 * that had moved could no longer be reached by its key.)
 */
export class ShortMeasureCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  /** What the last apply made of the measure. */
  made: "pickup" | "close" | "full" | null = null;
  private layers: { layer: CoreElement; before: CoreElement["children"] }[] = [];
  private attrs: { el: CoreElement; before: Record<string, string> } | null = null;
  private numbers: { el: CoreElement; n: string | undefined }[] = [];
  private timed: { el: CoreElement; before: Record<string, string> }[] = [];

  constructor(
    private readonly measureIndex: number,
    /** The notated capacity of the measure on a staff (its meter's). */
    private readonly capacityOf: (staffN: number) => Fraction,
  ) {
    this.label = `short measure m${measureIndex + 1}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.layers = [];
    this.attrs = null;
    this.numbers = [];
    this.timed = [];
    this.made = null;
    const measure = ctx.score.measures[this.measureIndex];
    if (!measure) throw new Error("no measure at the caret");
    // The beats of the measure's marks, moved with its time (see the class's note): `move` is given a beat of
    // the measure and the meter's unit on the mark's staff, and says where that beat is now. A tstamp of 0 is
    // the barline the measure opens with: it does not move.
    const contexts = resolveContexts(ctx.score)[this.measureIndex];
    const retime = (move: (beat: number, unit: number, control: CoreElement) => number): void => {
      const text = (n: number) => String(Math.round(n * 10000) / 10000);
      for (const control of childElements(measure)) {
        if (control.tag === "staff") continue;
        const staffN = Number((control.attrs["staff"] ?? "1").split(/\s+/)[0]) || 1;
        const unit = Number(contexts?.get(staffN)?.meter.unit ?? "4") || 4;
        const next: Record<string, string> = {};
        const at = Number(control.attrs["tstamp"]);
        if (control.attrs["tstamp"] !== undefined && Number.isFinite(at) && at >= 1) next["tstamp"] = text(move(at, unit, control));
        const end = /^0m\+(.+)$/.exec(control.attrs["tstamp2"] ?? "");
        if (end && Number.isFinite(Number(end[1]))) next["tstamp2"] = `0m+${text(move(Number(end[1]), unit, control))}`;
        if (Object.entries(next).every(([k, v]) => control.attrs[k] === v)) continue;
        this.timed.push({ el: control, before: { ...control.attrs } });
        Object.assign(control.attrs, next);
      }
    };
    // A clef in the voice is not an event (the next measure's clef is stored at the END of this one's voice): the
    // rests at an edge are counted past it, and rests that are added go before a clef that ends the voice. Until
    // 2026-12-02 such a clef ended the run of rests, and the key refused a measure with a clef change after it.
    const eventsOf = (layer: CoreElement): CoreElement[] => childElements(layer).filter((c) => c.tag !== "clef");
    const append = (layer: CoreElement, els: CoreElement[]): void => {
      let at = layer.children.length;
      while (at > 0) {
        const c = layer.children[at - 1];
        if (c === undefined || typeof c === "string" || c.tag !== "clef") break;
        at--;
      }
      layer.children.splice(at, 0, ...els);
    };
    const beats = (time: Fraction, unit: number) => (time.num / time.den) * unit;
    // what stands ON THE BARLINE by its nature — an arc out of a note, a fermata over the barline — and not merely
    // on the same beat (a hairpin under the measure's last note ends where the note does, wherever the barline is)
    const onBarline = (c: CoreElement) => (c.tag === "slur" || c.tag === "tie" || c.tag === "fermata") && (c.tag === "fermata" ? c.attrs["startid"] === undefined : c.attrs["endid"] === undefined);
    const voices: { layer: CoreElement; capacity: Fraction }[] = [];
    for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
      const capacity = this.capacityOf(Number(staff.attrs["n"] ?? "1"));
      for (const layer of childElements(staff).filter((c) => c.tag === "layer")) voices.push({ layer, capacity });
    }
    if (voices.length === 0) throw new Error("this measure has no voice");
    // `hidden`: spaces — a voice that was hidden, or what is left of a hidden rest, stays hidden
    const rests = (value: Fraction, hidden = false): CoreElement[] =>
      decomposeDuration(value).map((d) => {
        const attrs: Record<string, string> = { "xml:id": this.minted.next(), dur: d.dur };
        if (d.dots) attrs["dots"] = String(d.dots);
        return { tag: hidden ? "space" : "rest", attrs, children: [] };
      });
    const remember = (): void => {
      for (const v of voices) this.layers.push({ layer: v.layer, before: [...v.layer.children] });
      this.attrs = { el: measure, before: { ...measure.attrs } };
    };

    if (measure.attrs["metcon"] === "false") {
      // ---- fill out ----
      const atStart = this.measureIndex === 0;
      const fills = voices.map((v) => {
        const has = layerDuration(v.layer);
        if (has.fillsMeasure) return []; // a whole-measure rest (a pickup from another tool): it fills any measure
        const missing = fSub(v.capacity, has.total);
        return fCmp(missing, F_ZERO) > 0 ? rests(missing) : [];
      });
      remember();
      // what the measure held, and what it is given: the longest voice says (they were cut alike)
      const held = voices.map((v) => layerDuration(v.layer).total).reduce((a, b) => (fCmp(a, b) >= 0 ? a : b));
      const given = voices.map((v) => fSub(v.capacity, layerDuration(v.layer).total)).reduce((a, b) => (fCmp(a, b) >= 0 ? a : b));
      const capacity = voices.map((v) => v.capacity).reduce((a, b) => (fCmp(a, b) >= 0 ? a : b));
      voices.forEach((v, i) => {
        if (atStart) v.layer.children.unshift(...fills[i]!);
        else append(v.layer, fills[i]!);
      });
      if (fCmp(given, F_ZERO) > 0) {
        // at the start every beat moves on; at the end the barline moves, and what stood on its beat with it
        if (atStart) retime((beat, unit) => beat + beats(given, unit));
        else retime((beat, unit, control) => (onBarline(control) && Math.abs(beat - (1 + beats(held, unit))) < 1e-6 ? 1 + beats(capacity, unit) : beat));
      }
      delete measure.attrs["metcon"];
      this.made = "full";
      return this.renumber(ctx, measure.attrs["n"] === "0" && this.measureIndex === 0 ? 1 : null);
    }

    // ---- cut ----
    const edges = voices.map((v) => {
      const events = eventsOf(v.layer);
      const whole = events.length === 0 || events.every((e) => SILENT.has(e.tag) || WHOLE_SILENCE.has(e.tag));
      const run = (list: CoreElement[]): Fraction => {
        let sum = F_ZERO;
        for (const e of list) {
          const d = SILENT.has(e.tag) ? eventDuration(e) : null;
          if (!d) break;
          sum = fAdd(sum, d);
        }
        return sum;
      };
      return { ...v, whole, lead: run(events), trail: run([...events].reverse()) };
    });
    const sounding = edges.filter((e) => !e.whole);
    if (sounding.length === 0) throw new Error("nothing is entered in this measure — enter the upbeat (or the short bar) first, with the rests around it");
    const least = (side: "lead" | "trail"): Fraction => sounding.map((e) => e[side]).reduce((a, b) => (fCmp(a, b) <= 0 ? a : b));
    const lead = least("lead");
    const trail = least("trail");
    const side = fCmp(lead, F_ZERO) > 0 ? "start" : fCmp(trail, F_ZERO) > 0 ? "end" : null;
    if (!side) throw new Error("no rests in common at the start or at the end of this measure's voices — a short measure is cut where all of them rest");
    const cut = side === "start" ? lead : trail;
    // everything that can refuse has; from here on the document changes
    const plans = edges.map((e) => {
      if (e.whole) {
        const events = eventsOf(e.layer);
        return { whole: rests(fSub(e.capacity, cut), events.length > 0 && events.every((ev) => ev.tag === "space")) };
      }
      // take whole rests off the edge until the cut is covered; what a rest had beyond it goes back
      const events = side === "start" ? eventsOf(e.layer) : [...eventsOf(e.layer)].reverse();
      const taken: CoreElement[] = [];
      let covered = F_ZERO;
      for (const ev of events) {
        if (fCmp(covered, cut) >= 0) break;
        taken.push(ev);
        covered = fAdd(covered, eventDuration(ev)!);
      }
      return { taken, left: rests(fSub(covered, cut), taken[taken.length - 1]?.tag === "space") };
    });
    // a mark that stands on a rest the cut would take (a fermata on a silent beat) must not be left
    // pointing at nothing: refused, before anything changes
    const going = new Set<string>();
    edges.forEach((e, i) => {
      const plan = plans[i]!;
      const gone = "whole" in plan ? childElements(e.layer).filter((c) => SILENT.has(c.tag) || WHOLE_SILENCE.has(c.tag)) : plan.taken;
      for (const el of gone) if (el.attrs["xml:id"] !== undefined) going.add(el.attrs["xml:id"]);
    });
    for (const other of ctx.score.measures) {
      for (const control of childElements(other)) {
        if (control.tag === "staff") continue;
        const on = controlRefs(control).find((ref) => going.has(ref));
        if (on !== undefined) throw new Error(`a mark (${control.tag}) stands on a rest this would take away — remove the mark first`);
      }
    }
    remember();
    edges.forEach((e, i) => {
      const plan = plans[i]!;
      if ("whole" in plan) {
        e.layer.children = e.layer.children.filter((c) => typeof c === "string" || !(SILENT.has(c.tag) || WHOLE_SILENCE.has(c.tag)));
        append(e.layer, plan.whole!);
        return;
      }
      e.layer.children = e.layer.children.filter((c) => typeof c === "string" || !plan.taken.includes(c));
      if (side === "start") e.layer.children.unshift(...plan.left);
      else append(e.layer, plan.left);
    });
    // at the start every beat moves back by the cut; at the end the barline comes in, and a beat past it stands on it
    const length = fSub(edges.map((e) => e.capacity).reduce((a, b) => (fCmp(a, b) >= 0 ? a : b)), cut);
    if (side === "start") retime((beat, unit) => Math.max(1, beat - beats(cut, unit)));
    else retime((beat, unit) => Math.min(beat, 1 + beats(length, unit)));
    measure.attrs["metcon"] = "false";
    this.made = side === "start" ? "pickup" : "close";
    return this.renumber(ctx, side === "start" && this.measureIndex === 0 ? 0 : null);
  }

  /** Number the measures from `base` (null: leave them), when the first one's number is a plain one. */
  private renumber(ctx: CommandContext, base: number | null): DirtyRegion[] {
    const first = ctx.score.measures[0]?.attrs["n"];
    if (base === null || (first !== undefined && first !== "" && !/^\d+$/.test(first))) return [{ measureIndex: this.measureIndex, staffN: 0 }];
    this.numbers = ctx.score.measures.map((el) => ({ el, n: el.attrs["n"] }));
    ctx.score.measures.forEach((el, i) => {
      el.attrs["n"] = String(base + i);
    });
    return ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    const renumbered = this.numbers.length > 0;
    for (const { el, n } of this.numbers) {
      if (n === undefined) delete el.attrs["n"];
      else el.attrs["n"] = n;
    }
    for (const { layer, before } of this.layers) layer.children = [...before];
    if (this.attrs) this.attrs.el.attrs = { ...this.attrs.before };
    for (const t of [...this.timed].reverse()) {
      for (const k of Object.keys(t.el.attrs)) delete t.el.attrs[k];
      Object.assign(t.el.attrs, t.before);
    }
    return renumbered ? ctx.score.measures.map((_, i) => ({ measureIndex: i, staffN: 0 })) : [{ measureIndex: this.measureIndex, staffN: 0 }];
  }
}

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

