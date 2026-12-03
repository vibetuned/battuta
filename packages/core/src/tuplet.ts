/**
 * Tuplets (entry.ts until 2026-12-02; a module of its own since, in the
 * part of core that loads after startup — rare.ts: the startup bundle
 * stood at 499.2 of its 500 kB, and the user: "let's see if we can move
 * some parts to late loading").
 */
import { CoreElement, childElements } from "./xml.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { EVENT_TAGS } from "./events.js";
import { fAdd, fCmp, fMul, frac, eventDuration } from "./durations.js";
import { MintedIds } from "./ids.js";
import { makeRests, locateWithParent, type SpliceMemento } from "./entry.js";

/** Written values, longest first: a triplet's members are one step shorter than the event it is made from. */
const TUPLET_VALUES = ["breve", "1", "2", "4", "8", "16", "32", "64", "128"];

/**
 * Tuplets from a selection: 3 events → triplet (3:2), 6 → sextuplet (6:4).
 * Wrapping shrinks the run to numbase/num of its written time, so the
 * freed time becomes rests AFTER the tuplet (duration invariant intact);
 * a selection inside an existing tuplet unwraps it, consuming those rests
 * back. Refuses runs whose freed time is not expressible as rests
 * (mixed-duration corner cases) and unwraps without enough rests after.
 *
 * ONE event (2026-11-27; the Album campaign's bug 5 — three events typed
 * at full value do not fit a measure's last beat, and 23 triplets were
 * saved as rests): the event becomes a triplet that fills exactly its own
 * time — itself at half its value as the first member, keeping its id and
 * everything on it, and two rests of that value after it. A quarter rest
 * is three eighth rests in the time of two. Inside the tuplet the editor
 * already does the rest: a note on each member, a longer value that takes
 * the next member, a merge, a dot. And its reverse: a tuplet that holds
 * only rests folds into rests of the time it fills, needing nothing after
 * it — so a triplet at the end of a measure can be taken away again.
 */
export class TupletCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "toggle tuplet";
  private memento: SpliceMemento | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    if (this.ids.length === 0) throw new Error("nothing selected");
    const refs = this.ids.map((id) => {
      const r = ctx.index.byId.get(id);
      if (!r) throw new Error("tuplet target not found");
      return r;
    });
    const first = refs[0]!;
    if (!refs.every((r) => r.measureIndex === first.measureIndex && r.staffN === first.staffN && r.layerN === first.layerN)) {
      throw new Error("a tuplet lives in one measure, staff, and voice");
    }
    const measure = ctx.score.measures[first.measureIndex]!;
    const hits = this.ids.map((id) => {
      const h = locateWithParent(measure, id);
      if (!h) throw new Error("tuplet target not in measure");
      return h;
    });
    this.region = [{ measureIndex: first.measureIndex, staffN: first.staffN }];
    const parent = hits[0]!.parent;

    if (parent.tag === "tuplet") {
      // ---- unwrap ----
      const tupletHit = locateWithParent(measure, parent.attrs["xml:id"] ?? "");
      if (!tupletHit) throw new Error("tuplet wrapper not found");
      const num = Number(parent.attrs["num"] ?? "3");
      const numbase = Number(parent.attrs["numbase"] ?? "2");
      const events = childElements(parent).filter((c) => EVENT_TAGS.has(c.tag));
      let written = frac(0, 1);
      for (const e of events) {
        const d = eventDuration(e);
        if (d === null) throw new Error("cannot read a tuplet member's duration");
        written = fAdd(written, d);
      }
      const occupies = fMul(written, frac(numbase, num));
      if (events.length > 0 && events.every((e) => e.tag === "rest")) {
        // ---- fold: only rests in it — rests of the time it fills, nothing after it needed ----
        let folded: CoreElement[];
        try {
          folded = makeRests(occupies, this.minted.next);
        } catch {
          throw new Error("this tuplet's time cannot be written as rests");
        }
        tupletHit.parent.children.splice(tupletHit.at, 1, ...folded);
        this.memento = { parent: tupletHit.parent, at: tupletHit.at, removed: [tupletHit.el], inserted: folded };
        return this.region;
      }
      let extra = fAdd(written, { num: -occupies.num, den: occupies.den });
      // consume following RESTS in the tuplet's container for the growth
      const removed: CoreElement[] = [tupletHit.el];
      let cursor = tupletHit.at + 1;
      while (fCmp(extra, frac(0, 1)) > 0) {
        const next = tupletHit.parent.children[cursor];
        if (next === undefined || typeof next === "string" || next.tag !== "rest") {
          throw new Error("unwrapping needs the tuplet's freed time back as rests after it — or empty it (delete its notes) and it folds into a rest");
        }
        const d = eventDuration(next);
        if (d === null) throw new Error("cannot consume a rest of unknown duration");
        removed.push(next);
        extra = fAdd(extra, { num: -d.num, den: d.den });
        cursor++;
      }
      // extra <= 0: overshoot becomes rests again after the unwrapped run
      const overshoot = { num: -extra.num, den: extra.den };
      const inserted = [...parent.children.filter((c): c is CoreElement => typeof c !== "string"), ...makeRests(overshoot, this.minted.next)];
      tupletHit.parent.children.splice(tupletHit.at, removed.length, ...inserted);
      this.memento = { parent: tupletHit.parent, at: tupletHit.at, removed, inserted };
      return this.region;
    }

    if (hits.length === 1) {
      // ---- one event: a triplet filling its own time ----
      const { el, at } = hits[0]!;
      if (el.tag === "mRest") throw new Error("a triplet cannot be made of a measure rest — enter a rest of the triplet's length first");
      if (el.tag !== "note" && el.tag !== "chord" && el.tag !== "rest") throw new Error("a triplet is made of a note, a chord or a rest — or of 3 or 6 selected");
      if (el.attrs["grace"]) throw new Error("a grace note takes no time to divide");
      const dur = el.attrs["dur"];
      if (!dur) throw new Error("a triplet needs a written duration to divide");
      if (Number(el.attrs["dots"] ?? "0") > 0) throw new Error("a dotted value divides in three by itself — a triplet needs a plain one");
      const member = TUPLET_VALUES[TUPLET_VALUES.indexOf(dur) + 1];
      if (TUPLET_VALUES.indexOf(dur) < 0 || !member) throw new Error(`no shorter value than ${dur} to make a triplet of`);
      // a copy at the member's value: the element itself goes back untouched on revert
      const first: CoreElement = { ...el, attrs: { ...el.attrs, dur: member } };
      const rest = (): CoreElement => ({ tag: "rest", attrs: { "xml:id": this.minted.next(), dur: member }, children: [] });
      const tuplet: CoreElement = { tag: "tuplet", attrs: { "xml:id": this.minted.next(), num: "3", numbase: "2" }, children: [first, rest(), rest()] };
      parent.children.splice(at, 1, tuplet);
      this.memento = { parent, at, removed: [el], inserted: [tuplet] };
      return this.region;
    }

    // ---- wrap ----
    if (!hits.every((h) => h.parent === parent)) throw new Error("tuplet members must share a container");
    const sorted = [...hits].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.at !== sorted[0]!.at + i) throw new Error("tuplet members must be consecutive");
    }
    const ratio = this.ids.length === 3 ? { num: 3, numbase: 2 } : this.ids.length === 6 ? { num: 6, numbase: 4 } : null;
    if (!ratio) throw new Error("select 3 notes for a triplet or 6 for a sextuplet");
    let written = frac(0, 1);
    for (const h of sorted) {
      const d = eventDuration(h.el);
      if (d === null) throw new Error("tuplet members need written durations");
      written = fAdd(written, d);
    }
    const freed = fMul(written, frac(ratio.num - ratio.numbase, ratio.num));
    let rests: CoreElement[];
    try {
      rests = makeRests(freed, this.minted.next);
    } catch {
      throw new Error("this run's freed time cannot be written as rests — use equal durations");
    }
    const members = sorted.map((h) => h.el);
    const tuplet: CoreElement = { tag: "tuplet", attrs: { "xml:id": this.minted.next(), num: String(ratio.num), numbase: String(ratio.numbase) }, children: members };
    const inserted = [tuplet, ...rests];
    parent.children.splice(sorted[0]!.at, members.length, ...inserted);
    this.memento = { parent, at: sorted[0]!.at, removed: members, inserted };
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.memento) return [];
    const m = this.memento;
    m.parent.children.splice(m.at, m.inserted.length, ...m.removed);
    return this.region;
  }
}
