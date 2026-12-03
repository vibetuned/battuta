/**
 * The short measure (arrange.ts until 2026-12-02; its own module since, in
 * the part of core that loads after startup — rare.ts: a pickup is made
 * once in a piece, and the startup bundle had 2 kB left).
 */
import { CoreElement, childElements } from "./xml.js";
import { resolveContexts } from "./context.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { controlRefs } from "./clipboard.js";
import { reachOf } from "./swell.js";
import { measureNumbers } from "./arrange.js";
import { layerDuration, fAdd, fCmp, frac, eventDuration, decomposeDuration, type Fraction } from "./durations.js";
import { MintedIds } from "./ids.js";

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
 *
 * A REST THE PRINT HAS at that edge (the second transcription round,
 * 2026-12-02: fourteen pieces of two albums; the cut took it with the
 * padding, and nothing in the file tells one from the other) is said by
 * the CARET: on a rest that stands before its voice's notes, the cut stops
 * in front of it — that rest and what follows it are the measure — and on
 * a rest after them, the cut starts behind it. With nothing beyond the
 * caret's rest on its side (it is the voice's first event, or its last),
 * the other edge is cut, as it would be with the caret on a note.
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
    /** The caret's event. When it is a rest at an edge of its voice, that rest is the print's and stays (see the class's note). */
    private readonly keepId?: string,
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
    // — and so is the END of a span of an earlier measure that ends by time in this one ("1m+2": a hairpin that
    // ends inside a note of it, alone.ts), counted in this measure's beats.
    const retime = (move: (beat: number, unit: number, control: CoreElement) => number): void => {
      const text = (n: number) => String(Math.round(n * 10000) / 10000);
      ctx.score.measures.slice(0, this.measureIndex + 1).forEach((from, m) => {
        const back = this.measureIndex - m;
        for (const control of childElements(from)) {
          if (control.tag === "staff") continue;
          const staffN = Number((control.attrs["staff"] ?? "1").split(/\s+/)[0]) || 1;
          const unit = Number(contexts?.get(staffN)?.meter.unit ?? "4") || 4;
          const next: Record<string, string> = {};
          const at = Number(control.attrs["tstamp"]);
          if (back === 0 && control.attrs["tstamp"] !== undefined && Number.isFinite(at) && at >= 1) next["tstamp"] = text(move(at, unit, control));
          const end = reachOf(control.attrs["tstamp2"]);
          if (end && end[0] === back && Number.isFinite(Number(end[1]))) next["tstamp2"] = `${back}m+${text(move(Number(end[1]), unit, control))}`;
          if (Object.entries(next).every(([k, v]) => control.attrs[k] === v)) continue;
          this.timed.push({ el: control, before: { ...control.attrs } });
          Object.assign(control.attrs, next);
        }
      });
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
    let lead = least("lead");
    let trail = least("trail");
    // The caret's rest (see the class's note): where it stands before its voice's notes the cut stops in front of
    // it, where it stands after them the cut starts behind it. In a voice that only rests it says nothing.
    const kept = sounding.flatMap((e) => {
      const events = eventsOf(e.layer);
      const at = this.keepId === undefined ? -1 : events.findIndex((ev) => ev.attrs["xml:id"] === this.keepId);
      if (at < 0 || !SILENT.has(events[at]!.tag)) return [];
      const time = (list: CoreElement[]): Fraction => list.reduce((sum, ev) => fAdd(sum, eventDuration(ev) ?? F_ZERO), F_ZERO);
      const silent = (list: CoreElement[]): boolean => list.every((ev) => SILENT.has(ev.tag));
      const leading = silent(events.slice(0, at));
      if (!leading && !silent(events.slice(at + 1))) return []; // a rest between notes is at no edge
      return [{ leading, before: time(events.slice(0, at)), after: time(events.slice(at + 1)) }];
    })[0];
    const less = (a: Fraction, b: Fraction): Fraction => (fCmp(a, b) <= 0 ? a : b);
    if (kept?.leading) lead = less(lead, kept.before);
    else if (kept) trail = less(trail, kept.after);
    const side = fCmp(lead, F_ZERO) > 0 ? "start" : fCmp(trail, F_ZERO) > 0 ? "end" : null;
    if (!side) throw new Error(`no rests in common at the start or at the end of this measure's voices${kept ? ", beyond the caret's rest, which is kept" : ""} — a short measure is cut where all of them rest`);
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

  /**
   * Number the measures from `base` — null: from the number the first one has — when that number is a plain one
   * (arrange.ts counts: `measureNumbers`). Every cut and every fill counts again since 2026-12-02: a measure that
   * has become the second part of a split bar takes the first part's number, and gives it back when filled out.
   */
  private renumber(ctx: CommandContext, base: number | null): DirtyRegion[] {
    const here = [{ measureIndex: this.measureIndex, staffN: 0 }];
    const first = ctx.score.measures[0]?.attrs["n"];
    if (first !== undefined && first !== "" && !/^\d+$/.test(first)) return here;
    if (base === null && !first) return here; // a file without numbers is not given any by this
    const numbers = measureNumbers(ctx.score, base ?? Number(first));
    if (ctx.score.measures.every((el, i) => el.attrs["n"] === numbers[i])) return here;
    this.numbers = ctx.score.measures.map((el) => ({ el, n: el.attrs["n"] }));
    ctx.score.measures.forEach((el, i) => {
      el.attrs["n"] = numbers[i]!;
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
