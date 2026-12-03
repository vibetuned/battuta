/**
 * Commands a piece needs a few times at most — a measure repeat, a beat
 * repeat, a breath mark, an ending's bracket, a staff added or removed
 * (entry.ts and arrange.ts until 2026-12-02; here since, in the part of
 * core that loads after startup — rare.ts: the startup bundle stood at
 * 499.2 of its 500 kB, and the user: "let's see if we can move some parts
 * to late loading"). Moved as they were; nothing in them changed.
 */
import { CoreElement, childElements, findAll } from "./xml.js";
import { refreshScore, staffForMark } from "./score.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { EVENT_TAGS } from "./events.js";
import { Fraction, fAdd, fCmp, eventDuration } from "./durations.js";
import { ensureIds, MintedIds } from "./ids.js";
import { silenceIn } from "./short.js";
import { makeRests, locateWithParent, type SpliceMemento } from "./entry.js";
import { CycleBarlineCommand, measureNumbers, recountMeasures, restoreNumbers, allDirty, type NumberMemento, type RemovedChild } from "./arrange.js";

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
    if (this.made) measure.children.push({ tag: this.made, attrs: { "xml:id": this.minted.next(), staff: String(staffForMark(ctx.score, this.made, ref)), startid: `#${this.targetId}` }, children: [] });
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) this.memento.measure.children = [...this.memento.before];
    return this.region;
  }
}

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
  private renumbered: NumberMemento = null;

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
    // two short measures in two endings are alternatives, in one ending or in none one bar (measureNumbers)
    this.renumbered = recountMeasures(ctx.score);
    return ctx.score.measures.slice(lo).map((_, i) => ({ measureIndex: lo + i, staffN: 0 }));
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreNumbers(this.renumbered);
    this.renumbered = null;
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
