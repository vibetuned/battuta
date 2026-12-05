/**
 * The flip key (entry.ts until 2026-12-02; its own module since, in the
 * part of core that loads after startup — rare.ts): which side of the
 * staff a mark, a slur, a tuplet's number or a stem stands on.
 */
import { CoreElement, childElements, articHome } from "./xml.js";
import { CoreScore, refreshScore, staffForMark } from "./score.js";
import type { EventIndex, EventRef } from "./events.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { swellPartner } from "./swell.js";
import { tiePairs, sidedTie, hairpinInsideAt } from "./entry.js";
import { MintedIds } from "./ids.js";

/** What of a note takes a side of the staff, in the order the flip key offers it. */
export type FlipKind = "fingering" | "fermata" | "dynamic" | "hairpin" | "direction" | "tempo" | "articulation" | "slur" | "tie" | "tuplet" | "stem";
export interface Flippable {
  kind: FlipKind;
  /** Where it stands now. "auto": the engraver chooses (no side is written). */
  side: "above" | "below" | "auto";
  /** For a person: "fingering 3", "dynamic f", "slur", "stem" … */
  label: string;
  /** ONE finger of a stack, counted from its first (2026-12-02: a stack split above and below the staff); absent for the stack whole. */
  part?: number;
}
const FLIP_ORDER: readonly FlipKind[] = ["fingering", "fermata", "dynamic", "hairpin", "direction", "tempo", "articulation", "slur", "tie", "tuplet", "stem"];
const ARTIC_NAMES: Record<string, string> = { stacc: "staccato", acc: "accent", ten: "tenuto", marc: "marcato", stacciss: "staccatissimo" };

/**
 * A tie at an event, from a note to the same pitch in the next event of its
 * voice. It is `@tie` on its two notes — which has no side — until a side is
 * written for it: then it is a `<tie startid endid curvedir>` element in
 * its first note's measure, the form a tie between two voices always had
 * (cross.ts), and its two notes say nothing of it. `el` is that element, or
 * null while the tie is the two attributes.
 */
interface TieLink {
  a: CoreElement;
  b: CoreElement;
  from: EventRef;
  to: EventRef;
  el: CoreElement | null;
  measure: CoreElement;
}

/** The ties that start or end on an event: every pitch tied to its neighbour before it, and to the one after. */
function tieLinks(score: CoreScore, index: EventIndex, ref: EventRef): TieLink[] {
  const neighbour = (r: EventRef, step: 1 | -1): EventRef | undefined => {
    const row = index.eventsAt(r.measureIndex, r.staffN, r.layerN);
    const beside = row[r.eventIndex + step];
    const over = index.eventsAt(r.measureIndex + step, r.staffN, r.layerN);
    return index.byId.get(beside ?? (step === 1 ? over[0] : over[over.length - 1]) ?? "");
  };
  const elOf = (r: EventRef): CoreElement | null =>
    (function find(el: CoreElement): CoreElement | null {
      for (const c of childElements(el)) {
        if (c.attrs["xml:id"] === r.id) return c;
        const hit = find(c);
        if (hit) return hit;
      }
      return null;
    })(score.measures[r.measureIndex]!);
  const out = (v: string | undefined) => v === "i" || v === "m";
  const into = (v: string | undefined) => v === "t" || v === "m";
  const links: TieLink[] = [];
  const between = (from: EventRef | undefined, to: EventRef | undefined): void => {
    const [x, y] = [from && elOf(from), to && elOf(to)];
    if (!from || !to || !x || !y) return;
    for (const [a, b] of tiePairs(x, y)) {
      const sided = sidedTie(score, [a, b]);
      if (sided) links.push({ a, b, from, to, el: sided.el, measure: sided.measure });
      else if (out(a.attrs["tie"]) && into(b.attrs["tie"])) links.push({ a, b, from, to, el: null, measure: score.measures[from.measureIndex]! });
    }
  };
  between(neighbour(ref, -1), ref);
  between(ref, neighbour(ref, 1));
  return links;
}

/**
 * The slurs that END on an event and began in an earlier measure: a slur is
 * written in its first note's measure, so the end note's own measure does
 * not hold it (the third transcription round, 2026-12-05: the flip key
 * offered no slur on the end note of one that came over the barline).
 */
function slursInto(score: CoreScore, measureIndex: number, targetId: string): CoreElement[] {
  const out: CoreElement[] = [];
  for (let m = 0; m < measureIndex; m++) {
    for (const c of childElements(score.measures[m]!)) if (c.tag === "slur" && c.attrs["endid"] === `#${targetId}`) out.push(c);
  }
  return out;
}

/** What `kind` is made of at an event: the elements that turn together, and how. `into`: the slurs that end on it from an earlier measure. */
function flipParts(measure: CoreElement, targetId: string, mid?: CoreElement, into: readonly CoreElement[] = []): Record<FlipKind, { els: CoreElement[]; label: string }> {
  const on = (tag: string) => childElements(measure).filter((c) => c.tag === tag && (c.attrs["startid"] ?? "").replace(/^#/, "") === targetId);
  const text = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("").trim();
  // a swell under one note is two hairpins, and the second names no note (swell.ts): it turns with the first
  // — and one that starts at the MIDDLE of this note names no note there (alone.ts: HairpinMidCommand): `mid`, found by its beat
  const hairpins = [...on("hairpin"), ...(mid ? [mid] : [])].flatMap((h) => {
    const second = swellPartner(measure, h);
    return second ? [h, second] : [h];
  });
  const event = (function find(el: CoreElement): { el: CoreElement; path: CoreElement[] } | null {
    for (const c of childElements(el)) {
      if (c.attrs["xml:id"] === targetId) return { el: c, path: [el] };
      const hit = find(c);
      if (hit) return { el: hit.el, path: [el, ...hit.path] };
    }
    return null;
  })(measure);
  const stemmed = event && (event.el.tag === "note" || event.el.tag === "chord") && event.el.attrs["dur"] !== "1" && event.el.attrs["dur"] !== "breve" && event.el.attrs["dur"] !== "long";
  const tuplet = event ? [...event.path].reverse().find((p) => p.tag === "tuplet") : undefined;
  // a slur is its two ends': it turns from either
  const slurs = [...into, ...childElements(measure).filter((c) => c.tag === "slur" && (c.attrs["startid"] === `#${targetId}` || c.attrs["endid"] === `#${targetId}`))];
  const fings = on("fing");
  const dynams = on("dynam");
  // a tempo that is played and not printed ("(72)") draws nothing: there is nothing of it to turn
  const tempos = on("tempo").filter((t) => t.children.length > 0);
  return {
    fingering: { els: fings, label: `fingering ${fings.map(text).join(" ")}`.trim() },
    fermata: { els: on("fermata"), label: "fermata" },
    dynamic: { els: dynams, label: `dynamic ${dynams.map(text).join(" ")}`.trim() },
    hairpin: { els: hairpins, label: hairpins.length > 1 && hairpins.some((h) => h.attrs["startid"] === undefined) ? "swell" : "hairpin" },
    direction: { els: on("dir"), label: `words “${on("dir").map(text).join(" ")}”` },
    tempo: { els: tempos, label: `tempo “${tempos.map(text).join(" ")}”` },
    articulation: { els: event && articHome(event.el).attrs["artic"] ? [event.el] : [], label: event ? (articHome(event.el).attrs["artic"] ?? "").split(/\s+/).filter(Boolean).map((a) => ARTIC_NAMES[a] ?? a).join(" and ") || "articulation" : "articulation" },
    slur: { els: slurs, label: "slur" },
    tie: { els: [], label: "tie" }, // found over the barline too: tieLinks
    tuplet: { els: tuplet ? [tuplet] : [], label: "tuplet number" },
    stem: { els: stemmed && event ? [event.el] : [], label: "stem" },
  };
}
/** The side each kind stands on when nothing is written (a fermata and a fingering above, the rest below) — or "auto", where the engraver chooses. */
const FLIP_STANDING: Record<FlipKind, "above" | "below" | "auto"> = { fingering: "above", fermata: "above", dynamic: "below", hairpin: "below", direction: "below", tempo: "above", articulation: "auto", slur: "auto", tie: "auto", tuplet: "auto", stem: "auto" };
const flipSide = (kind: FlipKind, el: CoreElement): "above" | "below" | "auto" => {
  const v = kind === "articulation" ? (articHome(el) === el ? undefined : articHome(el).attrs["place"]) : kind === "slur" || kind === "tie" ? el.attrs["curvedir"] : kind === "tuplet" ? el.attrs["num.place"] : kind === "stem" ? (el.attrs["stem.dir"] === "up" ? "above" : el.attrs["stem.dir"] === "down" ? "below" : undefined) : el.attrs["place"];
  return v === "above" || v === "below" ? v : FLIP_STANDING[kind];
};

/**
 * Everything of an event that takes a side of the staff, in the order the
 * flip key offers it: its marks first, then a slur that starts or ends on
 * it, the number of the tuplet it stands in, its stem.
 */
export function flippableAt(score: CoreScore, index: EventIndex, targetId: string): Flippable[] {
  const ref = index.byId.get(targetId);
  const measure = ref && score.measures[ref.measureIndex];
  if (!ref || !measure) return [];
  const parts = flipParts(measure, targetId, hairpinInsideAt(score, ref, "from")?.el, slursInto(score, ref.measureIndex, targetId));
  const ties = tieLinks(score, index, ref);
  const sideOfTies = (): "above" | "below" | "auto" => (ties[0]!.el ? flipSide("tie", ties[0]!.el) : "auto");
  const fingerText = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("").trim();
  return FLIP_ORDER.filter((k) => (k === "tie" ? ties.length > 0 : parts[k].els.length > 0)).flatMap((kind): Flippable[] => {
    if (kind === "tie") return [{ kind, side: sideOfTies(), label: ties.length > 1 ? "ties" : "tie" }];
    const whole: Flippable = { kind, side: flipSide(kind, parts[kind].els[0]!), label: parts[kind].label };
    // a stack of fingers: the stack whole first, as the key always turned it, then each finger by itself
    if (kind !== "fingering" || parts[kind].els.length < 2) return [whole];
    return [whole, ...parts[kind].els.map((el, part): Flippable => ({ kind, part, side: flipSide(kind, el), label: `finger ${fingerText(el)}` }))];
  });
}

/**
 * The flip key: one thing of a note that takes a side of the staff changes
 * sides. Which one is `kind` — the editor asks, in a grid, when the note
 * has several (the user, 2026-12-02: "we can add a grid if they are
 * multiple marks"); without it, the first there is, in the order the key
 * always had: its fingerings (all of them together), its fermata (below,
 * it is drawn inverted), the dynamic, the hairpin that starts on it, its
 * direction, its tempo word — and then what could not be turned at all
 * until then: a slur that starts or ends on it, the number of its tuplet,
 * its stem.
 *
 * A mark with a side of its own goes above ↔ below. A slur, a tuplet's
 * number and a stem are placed by the engraver unless the file says: they
 * go above → below → back to the engraver's choice (a stem: up → down).
 * `also`: more events whose STEMS turn with the target's — a beam's notes
 * are turned together, or they pull against each other.
 *
 * A tie and an articulation (the second round, 2026-12-02; until then not
 * here at all): both are attributes of their note in this editor's files
 * (`@tie`, `@artic`), and an attribute has no side. While a side is
 * written, each is the element MEI has for it — a `<tie curvedir>` in the
 * measure, an `<artic place>` inside the note — and back at the engraver's
 * choice it is the attribute again. They too go above → below → the
 * engraver's. A note's articulations turn together, and so do the ties of
 * a chord; a tie turns from either of its notes.
 *
 * ONE FINGER OF A STACK (the user, 2026-12-02; the campaign prints stacks
 * split above and below a note): `part` names it, counted from the
 * stack's first. Each `<fing>` has a place of its own and Verovio draws it
 * there (rendered, 6.2). Without `part` the stack turns whole, to the side
 * its first finger is not on — which also puts a split stack together.
 */
export class FlipPlaceCommand implements Command {
  readonly label = "flip to the other side of the staff";
  /** What the last apply did: "fingering below", "fermata above" … */
  said = "";
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];
  /** Elements put in or taken out, in the order done: an <artic> child, a <tie>. */
  private moved: { parent: CoreElement; at: number; el: CoreElement; op: "in" | "out" }[] = [];
  private region: DirtyRegion[] = [];
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();

  constructor(
    private readonly targetId: string,
    private readonly kind?: FlipKind,
    private readonly also: readonly string[] = [],
    private readonly part?: number,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    this.moved = [];
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("flip target not found");
    const parts = flipParts(measure, this.targetId, hairpinInsideAt(ctx.score, ref, "from")?.el, slursInto(ctx.score, ref.measureIndex, this.targetId));
    const ties = tieLinks(ctx.score, ctx.index, ref);
    const kind = this.kind ?? FLIP_ORDER.find((k) => (k === "tie" ? ties.length > 0 : parts[k].els.length > 0));
    if (!kind) throw new Error("nothing on this note takes a side of the staff (a fingering, a fermata, a dynamic, words, an articulation, a slur, a tie, a stem)");
    let els = parts[kind].els;
    if (kind === "tie" ? ties.length === 0 : els.length === 0) throw new Error(`this note has no ${parts[kind].label} to turn`);
    if (kind === "fingering" && this.part !== undefined) {
      const one = els[this.part];
      if (!one) throw new Error("this note has no such finger to turn");
      els = [one];
    }
    const touch = (el: CoreElement) => this.mementos.push({ el, before: { ...el.attrs } });
    const put = (parent: CoreElement, at: number, el: CoreElement) => {
      parent.children.splice(at, 0, el);
      this.moved.push({ parent, at, el, op: "in" });
    };
    const take = (parent: CoreElement, el: CoreElement) => {
      const at = parent.children.indexOf(el);
      parent.children.splice(at, 1);
      this.moved.push({ parent, at, el, op: "out" });
    };
    /** The engraver's choice → above → below → the engraver's again. */
    const next = (written: string | undefined): "above" | "below" | null => (written === undefined ? "above" : written === "above" ? "below" : null);
    const where = (to: "above" | "below" | null) => (to === null ? "where the engraver sets it" : to);
    if (kind === "articulation") {
      const el = els[0]!;
      const home = articHome(el);
      const to = next(home === el ? undefined : home.attrs["place"]);
      if (home === el) {
        // the attribute becomes the element that can say a side
        touch(el);
        put(el, 0, { tag: "artic", attrs: { "xml:id": this.minted.next(), artic: el.attrs["artic"]!, place: to! }, children: [] });
        delete el.attrs["artic"];
      } else if (to) {
        touch(home);
        home.attrs["place"] = to;
      } else {
        // back at the engraver's choice: the attribute again
        touch(el);
        el.attrs["artic"] = home.attrs["artic"]!;
        take(el, home);
      }
      this.said = `${parts.articulation.label} ${where(to)}`;
      this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
      return this.region;
    }
    if (kind === "tie") {
      const to = next(ties[0]!.el?.attrs["curvedir"]);
      const part = (el: CoreElement, side: "out" | "in", on: boolean) => {
        const v = el.attrs["tie"];
        const [o, i] = [side === "out" ? on : v === "i" || v === "m", side === "in" ? on : v === "t" || v === "m"];
        touch(el);
        if (o || i) el.attrs["tie"] = o && i ? "m" : o ? "i" : "t";
        else delete el.attrs["tie"];
      };
      for (const t of ties) {
        if (t.el && to) {
          touch(t.el);
          t.el.attrs["curvedir"] = to;
        } else if (t.el) {
          // back at the engraver's choice: the two attributes again
          take(t.measure, t.el);
          part(t.a, "out", true);
          part(t.b, "in", true);
        } else if (to) {
          part(t.a, "out", false);
          part(t.b, "in", false);
          put(t.measure, t.measure.children.length, { tag: "tie", attrs: { "xml:id": this.minted.next(), staff: String(staffForMark(ctx.score, "tie", t.from)), startid: `#${t.a.attrs["xml:id"]}`, endid: `#${t.b.attrs["xml:id"]}`, curvedir: to }, children: [] });
        }
      }
      refreshScore(ctx.score); // the tiles' index of span ends holds a <tie> (tile.ts)
      this.said = `${ties.length > 1 ? "ties" : "tie"} ${where(to)}`;
      const measures = new Set(ties.flatMap((t) => [t.from.measureIndex, t.to.measureIndex]));
      this.region = [...measures].map((measureIndex) => ({ measureIndex, staffN: ref.staffN }));
      return this.region;
    }
    if (FLIP_STANDING[kind] !== "auto") {
      const to = flipSide(kind, els[0]!) === "below" ? "above" : "below";
      for (const el of els) {
        touch(el);
        el.attrs["place"] = to;
        if (kind === "fermata") {
          if (to === "below") el.attrs["form"] = "inv";
          else delete el.attrs["form"];
        }
      }
      this.said = `${kind === "tempo" ? "tempo word" : this.part !== undefined ? `finger ${els[0]!.children.filter((c) => typeof c === "string").join("").trim()}` : kind} ${to}`;
    } else {
      // the engraver's choice → above → below → the engraver's again
      const written = kind === "slur" ? els[0]!.attrs["curvedir"] : kind === "tuplet" ? els[0]!.attrs["num.place"] : els[0]!.attrs["stem.dir"];
      const to: "above" | "below" | null = written === undefined ? "above" : written === "above" || written === "up" ? "below" : null;
      if (kind === "stem") {
        // the rest of a selection turns with it, each in its own measure
        for (const id of this.also) {
          const other = ctx.index.byId.get(id);
          const m = other && ctx.score.measures[other.measureIndex];
          const more = m ? flipParts(m, id).stem.els : [];
          els = [...els, ...more.filter((e) => !els.includes(e))];
        }
      }
      for (const el of els) {
        touch(el);
        const set = (attr: string, value: string | null) => {
          if (value === null) delete el.attrs[attr];
          else el.attrs[attr] = value;
        };
        if (kind === "slur") set("curvedir", to);
        else if (kind === "stem") set("stem.dir", to === null ? null : to === "above" ? "up" : "down");
        else {
          set("num.place", to);
          set("bracket.place", to);
        }
      }
      const said = kind === "stem" ? (to === null ? "as the engraver sets it" : to === "above" ? "up" : "down") : where(to);
      this.said = `${parts[kind].label} ${said}`;
    }
    const measures = new Set([ref.measureIndex, ...this.also.map((id) => ctx.index.byId.get(id)?.measureIndex ?? ref.measureIndex)]);
    this.region = [...measures].map((measureIndex) => ({ measureIndex, staffN: ref.staffN }));
    // a slur that ends in a later measure is drawn in every tile it runs through
    if (kind === "slur") {
      for (const el of els) {
        const end = ctx.index.byId.get((el.attrs["endid"] ?? "").replace(/^#/, ""));
        const start = ctx.index.byId.get((el.attrs["startid"] ?? "").replace(/^#/, ""));
        if (start && end) for (let m = Math.min(start.measureIndex, end.measureIndex); m <= Math.max(start.measureIndex, end.measureIndex); m++) if (!measures.has(m)) this.region.push({ measureIndex: m, staffN: ref.staffN });
      }
      refreshScore(ctx.score); // the tiles' index of span ends holds the element (tile.ts)
    }
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.moved].reverse()) {
      if (m.op === "in") m.parent.children.splice(m.at, 1);
      else m.parent.children.splice(m.at, 0, m.el);
    }
    for (const m of [...this.mementos].reverse()) {
      for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
      Object.assign(m.el.attrs, m.before);
    }
    if (this.mementos.some((m) => m.el.tag === "slur") || this.moved.some((m) => m.el.tag === "tie")) refreshScore(ctx.score);
    return this.region;
  }
}
