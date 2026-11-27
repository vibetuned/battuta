/**
 * Spans on ONE note (the user, 2026-11-27, to the design written that day
 * from the Album campaign's bug 12 and three rows of its table: "Ok").
 * Until then a pedal, a hairpin, a slur and a tie each needed two events:
 *
 *  - a "Ped." with no release, the print's "Ped. Ped." and the pedal
 *    change on one chord (`PedalSignCommand`);
 *  - a slur or a tie that leaves a note for the barline, or arrives at a
 *    note from it — the open arcs at a repeat and at an ending
 *    (`OpenArcCommand`);
 *  - a hairpin, or a swell, under one note (`HairpinAloneCommand`).
 *
 * Each form was rendered in Verovio 6.2 before it was written. None of
 * them leaves its measure, so a tile needs no continuation for them
 * (tile.ts, DESIGN.md's second risk).
 */
import { CoreElement, childElements } from "./xml.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { MintedIds } from "./ids.js";
import { resolveContexts } from "./context.js";
import { refreshScore, staffForMark } from "./score.js";
import { fCmp, F0, type Fraction } from "./durations.js";
import { spansIn } from "./cross.js";
import { hairpinAloneOf } from "./swell.js";
import { fAdd, frac, fMul } from "./durations.js";

type AttrMemento = { el: CoreElement; before: Record<string, string> };
type Removed = { measure: CoreElement; at: number; el: CoreElement };
const restoreAttrs = (mementos: AttrMemento[]): void => {
  for (const m of [...mementos].reverse()) {
    for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
    Object.assign(m.el.attrs, m.before);
  }
};

/**
 * The pedal key on one event: Ped. → ✱Ped. → ✱ → none.
 *
 * A pedal is two signs in MEI, not a span: `<pedal dir="down">` and
 * `<pedal dir="up">`, each on its own event — so a "Ped." with no printed
 * release is simply the first without the second, and the print's "Ped.
 * Ped." is two of them. The change on one chord is `dir="bounce"`, which
 * Verovio draws ✱Ped. side by side; a release and a Ped. as two elements
 * on one event are drawn one above the other (what two runs that meet
 * leave — the campaign's "extra ✱"), and one press makes those the change.
 */
export class PedalSignCommand implements Command {
  readonly label = "pedal sign";
  /** What the event carries after the last apply: "down" (Ped.), "bounce" (✱Ped.), "up" (✱), or null. */
  made: "down" | "bounce" | "up" | null = null;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private attrs: AttrMemento[] = [];
  private removed: Removed[] = [];
  private added: { measure: CoreElement; el: CoreElement }[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.attrs = [];
    this.removed = [];
    this.added = [];
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("pedal target not found");
    const here = childElements(measure).filter((c) => c.tag === "pedal" && c.attrs["startid"] === `#${ref.id}`);
    const of = (dir: string) => here.find((c) => c.attrs["dir"] === dir);
    const turn = (el: CoreElement, dir: "bounce" | "up") => {
      this.attrs.push({ el, before: { ...el.attrs } });
      el.attrs["dir"] = dir;
    };
    const drop = (el: CoreElement) => {
      const at = measure.children.indexOf(el);
      measure.children.splice(at, 1);
      this.removed.push({ measure, at, el });
    };
    const down = of("down");
    const up = of("up");
    const bounce = of("bounce");
    if (down && up) {
      // stacked: the release goes into the Ped., which becomes the change
      drop(up);
      turn(down, "bounce");
      this.made = "bounce";
    } else if (down) {
      turn(down, "bounce");
      this.made = "bounce";
    } else if (bounce) {
      turn(bounce, "up");
      this.made = "up";
    } else if (up) {
      drop(up);
      this.made = null;
    } else {
      const el: CoreElement = { tag: "pedal", attrs: { "xml:id": this.minted.next(), staff: String(staffForMark(ctx.score, "pedal", ref.drawnStaffN)), startid: `#${ref.id}`, dir: "down" }, children: [] };
      measure.children.push(el);
      this.added.push({ measure, el });
      this.made = "down";
    }
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const ad of [...this.added].reverse()) {
      const i = ad.measure.children.indexOf(ad.el);
      if (i >= 0) ad.measure.children.splice(i, 1);
    }
    restoreAttrs(this.attrs);
    for (const r of [...this.removed].reverse()) r.measure.children.splice(r.at, 0, r.el);
    return this.region;
  }
}

/** A beat as MEI writes one, from a time counted in whole notes from the measure's start: 1 is its first beat. */
function beatAt(time: Fraction, unit: number): string {
  return String(Math.round((1 + (time.num / time.den) * unit) * 10000) / 10000);
}

/** How long the measure is as it is WRITTEN — its longest voice — and the meter's unit there. A short measure counts what it holds. */
function measureEnd(ctx: CommandContext, measureIndex: number, staffN: number): { end: Fraction; unit: number } {
  const measure = ctx.score.measures[measureIndex]!;
  let end = F0;
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
      for (const span of spansIn(layer).values()) if (fCmp(span.to, end) > 0) end = span.to;
    }
  }
  const unit = Number(resolveContexts(ctx.score)[measureIndex]?.get(staffN)?.meter.unit ?? "4") || 4;
  return { end, unit };
}

/**
 * A slur or a tie open at one end, on one note: OUT — from the note to
 * its measure's barline — then IN — from the barline to the note — then
 * none. The arcs print sets where a repeat or an ending cuts a slur or a
 * tie in two: the one that leaves a first ending for the repeat's start,
 * the one that arrives in a second ending from before the first.
 *
 * In the file: `startid` and a `tstamp2` at the barline's beat, counted
 * from what the measure holds (a short ending is short); `tstamp="0"` and
 * `endid`. These are the forms a tile already draws for the half of a
 * curve that crosses its edge (tile.ts), and neither leaves its measure.
 *
 * NOT the true link. A tie written from the note before the first ending
 * to the note in the second says more — and Verovio draws it as one arc
 * across the whole first ending (rendered, 2026-11-27, written in either
 * measure). So nothing here says which note an arc comes from: playback
 * strikes the note again, and the note is read for its accidental like
 * any other (the accidentals pass and the player take a tie for a link
 * only when it names two notes).
 *
 * A tie is written for each note of a chord, a slur once on the chord.
 */
export class OpenArcCommand implements Command {
  readonly label: string;
  /** What the note carries after the last apply. */
  made: "out" | "in" | null = null;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private removed: Removed[] = [];
  private added: { measure: CoreElement; el: CoreElement }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly kind: "slur" | "tie",
  ) {
    this.label = `open ${kind}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.removed = [];
    this.added = [];
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error(`open ${this.kind} target not found`);
    if (ref.tag !== "note" && ref.tag !== "chord") throw new Error(`an open ${this.kind} leaves a note, or arrives at one — this is a ${ref.tag === "rest" || ref.tag === "mRest" ? "rest" : ref.tag}`);
    // what each arc is anchored on: the event for a slur, each note of a chord for a tie
    const event = findById(measure, ref.id);
    const anchors = this.kind === "tie" && event?.tag === "chord" ? childElements(event).filter((c) => c.tag === "note").map((n) => n.attrs["xml:id"]).filter((id): id is string => id !== undefined) : [ref.id];
    const isOut = (c: CoreElement, id: string) => c.tag === this.kind && c.attrs["startid"] === `#${id}` && c.attrs["endid"] === undefined && c.attrs["tstamp2"] !== undefined;
    const isIn = (c: CoreElement, id: string) => c.tag === this.kind && c.attrs["endid"] === `#${id}` && c.attrs["startid"] === undefined && c.attrs["tstamp"] !== undefined;
    const standing = childElements(measure).filter((c) => anchors.some((id) => isOut(c, id) || isIn(c, id)));
    const was = standing.length === 0 ? null : standing.some((c) => anchors.some((id) => isOut(c, id))) ? "out" : "in";
    this.made = was === null ? "out" : was === "out" ? "in" : null;
    for (const el of standing) {
      const at = measure.children.indexOf(el);
      measure.children.splice(at, 1);
      this.removed.push({ measure, at, el });
    }
    if (this.made) {
      const staff = String(ref.drawnStaffN);
      const { end, unit } = measureEnd(ctx, ref.measureIndex, ref.staffN);
      for (const id of anchors) {
        const attrs: Record<string, string> = this.made === "out"
          ? { "xml:id": this.minted.next(), staff, startid: `#${id}`, tstamp2: `0m+${beatAt(end, unit)}` }
          : { "xml:id": this.minted.next(), staff, tstamp: "0", endid: `#${id}` };
        const el: CoreElement = { tag: this.kind, attrs, children: [] };
        measure.children.push(el);
        this.added.push({ measure, el });
      }
    }
    // a span element came or went: the tiles' index of span ends is rebuilt (the slur lesson, entry.ts)
    refreshScore(ctx.score);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const ad of [...this.added].reverse()) {
      const i = ad.measure.children.indexOf(ad.el);
      if (i >= 0) ad.measure.children.splice(i, 1);
    }
    for (const r of [...this.removed].reverse()) r.measure.children.splice(r.at, 0, r.el);
    refreshScore(ctx.score);
    return this.region;
  }
}

function findById(root: CoreElement, id: string): CoreElement | null {
  for (const c of childElements(root)) {
    if (c.attrs["xml:id"] === id) return c;
    const hit = findById(c, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * A hairpin under ONE note: a crescendo or a decrescendo from the note to
 * where it ends, or a SWELL — < > — that turns at its middle. The grid's
 * write (as its dynamics): the note's one becomes `form`, or goes when it
 * is that already.
 *
 * In the file a hairpin that ends by time: `startid` and a `tstamp2` at
 * the beat where the event ends (`0m+…`: it never leaves the measure).
 * A swell is two — see swell.ts for the second half, which names no note.
 *
 * The end is where the event ends WHEN THIS IS WRITTEN. A note made
 * longer or shorter afterwards keeps the hairpin it had: it is written
 * again from the grid.
 */
export class HairpinAloneCommand implements Command {
  readonly label = "hairpin on one note";
  /** What the last apply did. */
  made: "set" | "changed" | "removed" | null = null;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private removed: Removed[] = [];
  private added: { measure: CoreElement; el: CoreElement }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly form: "cres" | "dim" | "swell",
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.removed = [];
    this.added = [];
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("hairpin target not found");
    const staffEl = childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
    const layer = staffEl && childElements(staffEl).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === ref.layerN);
    const span = layer && spansIn(layer).get(ref.id);
    const standing = hairpinAloneOf(measure, ref.id);
    // taking one off needs no length; writing one does
    if (standing?.form !== this.form && (!span || fCmp(span.to, span.from) <= 0)) throw new Error("a hairpin under one note needs a note, a chord or a rest with a written length — this has none");
    for (const el of standing?.els ?? []) {
      const at = measure.children.indexOf(el);
      measure.children.splice(at, 1);
      this.removed.push({ measure, at, el });
    }
    if (standing?.form === this.form) {
      this.made = "removed";
    } else {
      const unit = Number(resolveContexts(ctx.score)[ref.measureIndex]?.get(ref.staffN)?.meter.unit ?? "4") || 4;
      const staff = String(ref.drawnStaffN);
      const end = beatAt(span!.to, unit);
      const add = (attrs: Record<string, string>) => {
        const el: CoreElement = { tag: "hairpin", attrs: { "xml:id": this.minted.next(), staff, ...attrs }, children: [] };
        measure.children.push(el);
        this.added.push({ measure, el });
      };
      if (this.form === "swell") {
        const middle = beatAt(fMul(fAdd(span!.from, span!.to), frac(1, 2)), unit);
        add({ form: "cres", startid: `#${ref.id}`, tstamp2: `0m+${middle}` });
        add({ form: "dim", tstamp: middle, tstamp2: `0m+${end}` });
      } else {
        add({ form: this.form, startid: `#${ref.id}`, tstamp2: `0m+${end}` });
      }
      this.made = standing ? "changed" : "set";
    }
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const ad of [...this.added].reverse()) {
      const i = ad.measure.children.indexOf(ad.el);
      if (i >= 0) ad.measure.children.splice(i, 1);
    }
    for (const r of [...this.removed].reverse()) r.measure.children.splice(r.at, 0, r.el);
    return this.region;
  }
}

/**
 * A direction's dashed line — "cresc. - - -" — from the note the words
 * stand on to a later note (the Album campaign: 4 times, 3 pieces; only
 * the word could be entered). The words are written first, in the
 * direction lane; this gives them an end: `extender="true"` and `endid`
 * on the same `<dir>`, which Verovio draws dashed — across barlines, and
 * in the tiles the line passes into (tile.ts continues it without the
 * words). The same two ends again take the line away; another end moves
 * it.
 *
 * A TEMPO word has no such line: Verovio draws none for `<tempo>`
 * (rendered), so one is refused, with the way round it.
 */
export class DirExtenderCommand implements Command {
  readonly label = "dashed line after a direction";
  /** What the last apply left. */
  made: "set" | "moved" | "removed" | null = null;
  private memento: AttrMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly startId: string,
    private readonly endId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = [];
    this.made = null;
    let a = ctx.index.byId.get(this.startId);
    let b = ctx.index.byId.get(this.endId);
    if (!a || !b) throw new Error("the line's two ends were not found");
    if (a.measureIndex > b.measureIndex || (a.measureIndex === b.measureIndex && a.eventIndex > b.eventIndex)) [a, b] = [b, a];
    if (a.id === b.id) throw new Error("a dashed line runs from the note the words stand on to a LATER note — select from one to the other");
    const measure = ctx.score.measures[a.measureIndex]!;
    const on = (tag: string) => childElements(measure).find((c) => c.tag === tag && c.attrs["startid"] === `#${a!.id}`);
    const dir = on("dir");
    if (!dir) {
      throw new Error(on("tempo")
        ? "a tempo word's dashed line is not drawn by the engraver — write the words as a direction (the direction lane) to give them one"
        : "no direction on the first selected note — write the words there first (the direction lane), then select from that note to where the line ends");
    }
    this.memento.push({ el: dir, before: { ...dir.attrs } });
    const had = dir.attrs["extender"] === "true" ? dir.attrs["endid"] : undefined;
    if (had === `#${b.id}`) {
      delete dir.attrs["extender"];
      delete dir.attrs["endid"];
      this.made = "removed";
    } else {
      dir.attrs["extender"] = "true";
      dir.attrs["endid"] = `#${b.id}`;
      this.made = had === undefined ? "set" : "moved";
    }
    // a span came, went or changed its end: the tiles' index of span ends is rebuilt; every measure the
    // line ran through, or runs through now, is drawn again
    refreshScore(ctx.score);
    const was = had === undefined ? b.measureIndex : (ctx.index.byId.get(had.slice(1))?.measureIndex ?? b.measureIndex);
    this.region = [];
    for (let m = a.measureIndex; m <= Math.max(b.measureIndex, was); m++) this.region.push({ measureIndex: m, staffN: a.staffN });
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreAttrs(this.memento);
    refreshScore(ctx.score);
    return this.region;
  }
}
