/**
 * The flip key (entry.ts until 2026-12-02; its own module since, in the
 * part of core that loads after startup — rare.ts): which side of the
 * staff a mark, a slur, a tuplet's number or a stem stands on.
 */
import { CoreElement, childElements } from "./xml.js";
import { CoreScore, refreshScore } from "./score.js";
import type { EventIndex } from "./events.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { swellPartner } from "./swell.js";

/** What of a note takes a side of the staff, in the order the flip key offers it. */
export type FlipKind = "fingering" | "fermata" | "dynamic" | "hairpin" | "direction" | "tempo" | "slur" | "tuplet" | "stem";
export interface Flippable {
  kind: FlipKind;
  /** Where it stands now. "auto": the engraver chooses (no side is written). */
  side: "above" | "below" | "auto";
  /** For a person: "fingering 3", "dynamic f", "slur", "stem" … */
  label: string;
}
const FLIP_ORDER: readonly FlipKind[] = ["fingering", "fermata", "dynamic", "hairpin", "direction", "tempo", "slur", "tuplet", "stem"];

/** What `kind` is made of at an event: the elements that turn together, and how. */
function flipParts(measure: CoreElement, targetId: string): Record<FlipKind, { els: CoreElement[]; label: string }> {
  const on = (tag: string) => childElements(measure).filter((c) => c.tag === tag && (c.attrs["startid"] ?? "").replace(/^#/, "") === targetId);
  const text = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("").trim();
  // a swell under one note is two hairpins, and the second names no note (swell.ts): it turns with the first
  const hairpins = on("hairpin").flatMap((h) => {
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
  const slurs = childElements(measure).filter((c) => c.tag === "slur" && (c.attrs["startid"] === `#${targetId}` || c.attrs["endid"] === `#${targetId}`));
  const fings = on("fing");
  const dynams = on("dynam");
  return {
    fingering: { els: fings, label: `fingering ${fings.map(text).join(" ")}`.trim() },
    fermata: { els: on("fermata"), label: "fermata" },
    dynamic: { els: dynams, label: `dynamic ${dynams.map(text).join(" ")}`.trim() },
    hairpin: { els: hairpins, label: hairpins.length > 1 && hairpins.some((h) => h.attrs["startid"] === undefined) ? "swell" : "hairpin" },
    direction: { els: on("dir"), label: `words “${on("dir").map(text).join(" ")}”` },
    tempo: { els: on("tempo"), label: `tempo “${on("tempo").map(text).join(" ")}”` },
    slur: { els: slurs, label: "slur" },
    tuplet: { els: tuplet ? [tuplet] : [], label: "tuplet number" },
    stem: { els: stemmed && event ? [event.el] : [], label: "stem" },
  };
}
/** The side each kind stands on when nothing is written (a fermata and a fingering above, the rest below) — or "auto", where the engraver chooses. */
const FLIP_STANDING: Record<FlipKind, "above" | "below" | "auto"> = { fingering: "above", fermata: "above", dynamic: "below", hairpin: "below", direction: "below", tempo: "above", slur: "auto", tuplet: "auto", stem: "auto" };
const flipSide = (kind: FlipKind, el: CoreElement): "above" | "below" | "auto" => {
  const v = kind === "slur" ? el.attrs["curvedir"] : kind === "tuplet" ? el.attrs["num.place"] : kind === "stem" ? (el.attrs["stem.dir"] === "up" ? "above" : el.attrs["stem.dir"] === "down" ? "below" : undefined) : el.attrs["place"];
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
  const parts = flipParts(measure, targetId);
  return FLIP_ORDER.filter((k) => parts[k].els.length > 0).map((kind) => ({ kind, side: flipSide(kind, parts[kind].els[0]!), label: parts[kind].label }));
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
 * NOT here: a tie and an articulation. Both are attributes of their note
 * in this editor's files (`@tie`, `@artic`), and an attribute has no side;
 * each needs an element of its own first.
 */
export class FlipPlaceCommand implements Command {
  readonly label = "flip to the other side of the staff";
  /** What the last apply did: "fingering below", "fermata above" … */
  said = "";
  private mementos: { el: CoreElement; before: Record<string, string> }[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly targetId: string,
    private readonly kind?: FlipKind,
    private readonly also: readonly string[] = [],
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("flip target not found");
    const parts = flipParts(measure, this.targetId);
    const kind = this.kind ?? FLIP_ORDER.find((k) => parts[k].els.length > 0);
    if (!kind) throw new Error("nothing on this note takes a side of the staff (a fingering, a fermata, a dynamic, words, a slur, a stem)");
    let els = parts[kind].els;
    if (els.length === 0) throw new Error(`this note has no ${parts[kind].label} to turn`);
    const touch = (el: CoreElement) => this.mementos.push({ el, before: { ...el.attrs } });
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
      this.said = `${kind === "tempo" ? "tempo word" : kind} ${to}`;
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
      const where = kind === "stem" ? (to === null ? "as the engraver sets it" : to === "above" ? "up" : "down") : to === null ? "where the engraver sets it" : to;
      this.said = `${parts[kind].label} ${where}`;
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
    for (const m of [...this.mementos].reverse()) {
      for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
      Object.assign(m.el.attrs, m.before);
    }
    if (this.mementos.some((m) => m.el.tag === "slur")) refreshScore(ctx.score);
    return this.region;
  }
}
