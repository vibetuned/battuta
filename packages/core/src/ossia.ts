/**
 * The ossia — an alternative text for one staff of one measure.
 *
 * The Album campaign, 2026-11-26: No. 14 prints one, and it had no way in.
 * The user, 2026-11-27: "the `<ossia>` tag exist in mei you can also add
 * the `<oLayer>`", "it cannot exist in page view and we need a way to
 * switch the measure in the editor view"; "the ossia will be per staff and
 * per measure it will be draw like in little in the top of the measure is
 * replacing and replaced when clicked"; made and removed from the voices
 * select; one "for the whole staff", every voice of it.
 *
 * In the FILE it is MEI's own: an `<ossia>` in the measure, holding the
 * alternative as an `<oStaff>` and then the main text's `<staff>` — the
 * form Verovio and other programs draw whole (the user, 2026-12-02, to
 * the second transcription round: other programs drew every ossia bar
 * empty from the in-staff form battuta wrote until then — "ok for me").
 * In the EDITOR it is held beside the tree (`score.ossias`, score.ts),
 * never in it: every command, the page view, playback and the exports go
 * on meeting the main text and nothing else.
 *
 * So the three things done to one are small:
 *  - MAKE it: a copy of the staff's voices, under ids of its own, set
 *    aside as the alternative — to be changed after a swap;
 *  - SWAP: the alternative and the main text change places, each with the
 *    marks that hang wholly on its notes. What was the ossia is now the
 *    text every key works on; the former main text is the one held;
 *  - REMOVE it: what is held is dropped. The main text is not touched.
 *
 * The small drawing above the measure is `synthesizeOssiaTile`: that one
 * staff of that one measure, the alternative in the main text's place.
 */
import { CoreElement, childElements, deepClone, serialize, hashString } from "./xml.js";
import { CoreScore, refreshScore, marksOn, ossiaAt, type OssiaHeld } from "./score.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { MintedIds } from "./ids.js";
import type { MeasureContext } from "./context.js";
import { EVENT_TAGS } from "./events.js";

const MEI_NS = "http://www.music-encoding.org/ns/mei";

function staffAt(score: CoreScore, measureIndex: number, staffN: number): { measure: CoreElement; staff: CoreElement } {
  const measure = score.measures[measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === staffN);
  if (!measure || !staff) throw new Error(`no staff ${staffN} in measure ${measureIndex + 1}`);
  return { measure, staff };
}
const layersOf = (staff: CoreElement): CoreElement[] => childElements(staff).filter((c) => c.tag === "layer");

/**
 * A text that is set aside is tied to nothing outside its measure: the tie
 * of its last note into the next measure, and the tie its first note is
 * held by from the one before, come off it (the note at the other end
 * loses its half too, by the pass every edit runs in). Ties inside the
 * measure stay. Returns what it changed, to put back by.
 */
function untieEdges(layers: readonly CoreElement[]): { el: CoreElement; attrs: Record<string, string> }[] {
  const changed: { el: CoreElement; attrs: Record<string, string> }[] = [];
  const events = (el: CoreElement, out: CoreElement[]): CoreElement[] => {
    for (const c of childElements(el)) {
      if (EVENT_TAGS.has(c.tag)) out.push(c);
      else events(c, out);
    }
    return out;
  };
  const notes = (ev: CoreElement | undefined): CoreElement[] => (!ev ? [] : ev.tag === "note" ? [ev] : ev.tag === "chord" ? childElements(ev).filter((c) => c.tag === "note") : []);
  const set = (n: CoreElement, tie: string | undefined): void => {
    if (n.attrs["tie"] === tie) return;
    changed.push({ el: n, attrs: { ...n.attrs } });
    if (tie === undefined) delete n.attrs["tie"];
    else n.attrs["tie"] = tie;
  };
  for (const layer of layers) {
    const all = events(layer, []);
    for (const n of notes(all[0])) set(n, n.attrs["tie"] === "t" ? undefined : n.attrs["tie"] === "m" ? "i" : n.attrs["tie"]); // held from before the barline
    for (const n of notes(all[all.length - 1])) set(n, n.attrs["tie"] === "i" ? undefined : n.attrs["tie"] === "m" ? "t" : n.attrs["tie"]); // tied over the barline
  }
  return changed;
}

/** Make an ossia of a staff's measure: a copy of its voices, under ids of its own. Refused where there is one. */
export class MakeOssiaCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "make an ossia";
  private staff: CoreElement | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly measureIndex: number,
    private readonly staffN: number,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    const { staff } = staffAt(ctx.score, this.measureIndex, this.staffN);
    if (ctx.score.ossias.has(staff)) throw new Error("this measure has an ossia on this staff already");
    const main = layersOf(staff);
    if (main.length === 0) throw new Error("nothing on this staff to make an ossia of");
    const reId = (el: CoreElement): void => {
      if (el.tag.startsWith("#")) return;
      el.attrs["xml:id"] = this.minted.next();
      for (const c of childElements(el)) reId(c);
    };
    const layers = main.map((l) => {
      const copy = deepClone(l);
      copy.tag = "oLayer";
      reId(copy);
      return copy;
    });
    untieEdges(layers); // the copy is tied to nothing outside the measure
    ctx.score.ossias.set(staff, { attrs: { "xml:id": this.minted.next() }, layers, marks: [] });
    this.staff = staff;
    this.region = [{ measureIndex: this.measureIndex, staffN: this.staffN }];
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    if (this.staff) ctx.score.ossias.delete(this.staff);
    return this.region;
  }
}

/** Drop a staff's ossia. The main text is not touched. */
export class RemoveOssiaCommand implements Command {
  readonly label = "remove the ossia";
  private memento: { staff: CoreElement; held: OssiaHeld } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly measureIndex: number,
    private readonly staffN: number,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    const { staff } = staffAt(ctx.score, this.measureIndex, this.staffN);
    const held = ctx.score.ossias.get(staff);
    if (!held) throw new Error("this measure has no ossia on this staff");
    ctx.score.ossias.delete(staff);
    this.memento = { staff, held };
    this.region = [{ measureIndex: this.measureIndex, staffN: this.staffN }];
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    if (this.memento) ctx.score.ossias.set(this.memento.staff, this.memento.held);
    return this.region;
  }
}

/**
 * The ossia and the main text change places — the click on the small one.
 * Each takes the marks that hang WHOLLY on its notes; a mark that reaches
 * out of the measure (a slur into the next one) is the pass's to settle,
 * as for any note that leaves the page (stranded.ts).
 */
export class SwapOssiaCommand implements Command {
  readonly label = "swap the ossia and the main text";
  /**
   * What the text that was set aside could not take with it (2026-12-02; the second transcription round: a tie
   * into the swapped bar went without a word): the ties across the measure's barlines, and the slurs and other
   * spans that reach from one of its notes to a note outside the measure.
   */
  lost: { ties: number; spans: number } = { ties: 0, spans: 0 };
  private memento: {
    staff: CoreElement;
    staffChildren: CoreElement["children"];
    measure: CoreElement;
    measureChildren: CoreElement["children"];
    held: OssiaHeld;
    /** The layers of both texts as they were: their tags and attributes. */
    was: { el: CoreElement; tag: string; attrs: Record<string, string> }[];
    untied: { el: CoreElement; attrs: Record<string, string> }[];
  } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly measureIndex: number,
    private readonly staffN: number,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    const { measure, staff } = staffAt(ctx.score, this.measureIndex, this.staffN);
    const held = ctx.score.ossias.get(staff);
    if (!held) throw new Error("this measure has no ossia on this staff");
    const main = layersOf(staff);
    const going = marksOn(measure, main);
    const was = [...main, ...held.layers].map((el) => ({ el, tag: el.tag, attrs: { ...el.attrs } }));
    this.memento = { staff, staffChildren: [...staff.children], measure, measureChildren: [...measure.children], held, was, untied: [] };
    // The SAME elements change sides, retagged: a wrapper sharing an element's children with the one held
    // would let a later command change both and its undo put back only one.
    held.layers.forEach((l, i) => {
      l.tag = "layer";
      if (l.attrs["n"] === undefined) l.attrs["n"] = String(i + 1);
    });
    for (const l of main) l.tag = "oLayer";
    // what is set aside is tied to nothing outside its measure (the neighbour's half goes by the pass)
    this.memento.untied = untieEdges(main);
    // …and a span from one of its notes to a note of another measure has an end that is not there any more
    // (the pass every edit runs in takes it out): counted here, so the editor can say so
    const mine = new Set<string>();
    const collect = (el: CoreElement): void => {
      if (el.attrs["xml:id"] !== undefined) mine.add(el.attrs["xml:id"]);
      for (const c of childElements(el)) collect(c);
    };
    for (const l of main) collect(l);
    let spans = 0;
    for (const m of ctx.score.measures) {
      for (const c of childElements(m)) {
        if (c.tag === "staff") continue;
        const refs = [c.attrs["startid"], c.attrs["endid"]].filter((r): r is string => r !== undefined).map((r) => r.replace(/^#/, ""));
        if (refs.length === 2 && refs.some((r) => mine.has(r)) && refs.some((r) => !mine.has(r))) spans++;
      }
    }
    this.lost = { ties: this.memento.untied.length, spans };
    const first = staff.children.findIndex((c) => typeof c !== "string" && main.includes(c));
    const rest = staff.children.filter((c) => typeof c === "string" || !main.includes(c));
    const at = first < 0 ? rest.length : staff.children.slice(0, first).filter((c) => typeof c === "string" || !main.includes(c)).length;
    staff.children = [...rest.slice(0, at), ...held.layers, ...rest.slice(at)];
    measure.children = [...measure.children.filter((c) => typeof c === "string" || !going.includes(c)), ...held.marks];
    ctx.score.ossias.set(staff, { attrs: held.attrs, layers: main, marks: going });
    refreshScore(ctx.score); // spans came and went: the tile span-end index is kept per measures array
    this.region = [{ measureIndex: this.measureIndex, staffN: 0 }];
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    for (const u of [...m.untied].reverse()) {
      for (const k of Object.keys(u.el.attrs)) delete u.el.attrs[k];
      Object.assign(u.el.attrs, u.attrs);
    }
    for (const w of m.was) {
      w.el.tag = w.tag;
      for (const k of Object.keys(w.el.attrs)) delete w.el.attrs[k];
      Object.assign(w.el.attrs, w.attrs);
    }
    m.staff.children = m.staffChildren;
    m.measure.children = m.measureChildren;
    ctx.score.ossias.set(m.staff, m.held);
    refreshScore(ctx.score);
    return this.region;
  }
}

/**
 * The small drawing: one staff of one measure with the alternative in the
 * main text's place — its clef and key, no meter, no barline to the right.
 * Null where there is no ossia. `key` is of everything Verovio is given.
 */
export function synthesizeOssiaTile(score: CoreScore, contexts: MeasureContext[], measureIndex: number, staffN: number): { xml: string; key: string } | null {
  const held = ossiaAt(score, measureIndex, staffN);
  const ctx = contexts[measureIndex]?.get(staffN);
  if (!held || !ctx) return null;
  const def: Record<string, string> = { n: "1", lines: String(ctx.lines ?? 5), "clef.shape": ctx.clef.shape, "clef.line": String(ctx.clef.line) };
  if (ctx.clef.dis) def["clef.dis"] = String(ctx.clef.dis);
  if (ctx.clef.disPlace) def["clef.dis.place"] = ctx.clef.disPlace;
  const scoreDef: CoreElement = { tag: "scoreDef", attrs: { keysig: ctx.keysig }, children: [{ tag: "staffGrp", attrs: {}, children: [{ tag: "staffDef", attrs: def, children: [] }] }] };
  const staff: CoreElement = { tag: "staff", attrs: { n: "1" }, children: held.layers.map((l, i): CoreElement => ({ ...l, tag: "layer", attrs: { n: l.attrs["n"] ?? String(i + 1) } })) };
  // its marks, on the one staff there is
  const marks = held.marks.map((m): CoreElement => ({ ...m, attrs: { ...m.attrs, ...(m.attrs["staff"] !== undefined ? { staff: "1" } : {}) } }));
  const measure: CoreElement = { tag: "measure", attrs: { n: "", right: "invis", metcon: "false" }, children: [staff, ...marks] };
  const body = `${serialize(scoreDef)}\n<section>${serialize(measure)}</section>`;
  const xml = [`<?xml version="1.0" encoding="UTF-8"?>`, `<mei xmlns="${MEI_NS}" meiversion="5.0">`, `<music><body><mdiv><score>`, body, `</score></mdiv></body></music>`, `</mei>`].join("\n");
  return { xml, key: `ossia-${hashString(body)}` };
}
