/**
 * Four signs from the Album's "held" list, lifted by the user on
 * 2026-11-27 and given their gestures the same day — each an attribute or
 * an element Verovio draws (rendered before it was written):
 *
 *  - an accidental on an ornament (`@accidupper`, `@accidlower`);
 *  - a fermata over a barline (`<fermata tstamp>` past the last beat);
 *  - a bracket beside the notes one finger or one hand takes
 *    (`<arpeg order="nonarp">`, which Verovio draws as a square bracket);
 *  - a barline inside a measure (`<barLine>` in the layer, on every staff).
 */
import { CoreElement, childElements } from "./xml.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { MintedIds } from "./ids.js";
import { EVENT_TAGS } from "./events.js";
import { resolveContexts } from "./context.js";
import { fCmp, fAdd, frac, decomposeDuration, type Fraction } from "./durations.js";
import { spansIn } from "./cross.js";
import { CycleBarlineCommand } from "./arrange.js";
import { writtenAccid, accidChild } from "./accidentals.js";
import { inlineClef } from "./context.js";
import { clefInForceAt, clefEndingVoice, lastClefInside } from "./clefs.js";
import { tempoMarkOf, tempoMarkText, quarterBpm, metronomeText, composerOf, footnoteOf, isFootnote, dedicationOf, isDedication, type TempoMark } from "./commands.js";
import { markAt, wordsOf } from "./words.js";
import { clefsBefore, layerOf, sameClef, setInlineClefAttrs, type ClefSpec } from "./context-edit.js";
import { staffForMark } from "./score.js";
import { locateWithParent } from "./entry.js";

type AttrMemento = { el: CoreElement; before: Record<string, string> };
const restore = (mementos: AttrMemento[]): void => {
  for (const m of [...mementos].reverse()) {
    for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
    Object.assign(m.el.attrs, m.before);
  }
};
const deref = (v: string | undefined): string | undefined => (v ? v.replace(/^#/, "") : undefined);
const SIGN: Record<string, string> = { s: "♯", f: "♭", n: "♮" };

/**
 * The text that belongs to the piece and to no note of it (the second
 * transcription round, 2026-12-02: 25 pieces of two albums print a
 * composer line or a footnote, and the title box had a title and a
 * subtitle). Both where Verovio's page reads them, probed before they
 * were written:
 *
 *  - the COMPOSER is `<composer>` in the title statement: the page's
 *    header prints it at the right, under the title;
 *  - the FOOTNOTE is a page footer for the first page, in the score's
 *    definition — `<pgFoot func="first">`, one `<rend>` at the left in
 *    small type — printed at the foot of page one and nowhere else.
 *
 *  - the DEDICATION (the same day, later: No. 41 of the Album prints
 *    "(Gruß an Niels W. Gade.)" under its title) is one more `<title>` of the
 *    statement, `type="dedication"`, after the others: the header prints
 *    every title of the statement, each under the one before, so it stands
 *    under the subtitle — or under the title, where there is no subtitle
 *    (rendered, 6.2, both; with NO title at all it is the first text the
 *    header finds and is printed at the title's size). MEI's own
 *    `<dedication>` belongs in a work's `<creation>` or on a title page —
 *    rendered in `<creation>`: not printed — and `title/@type` is an open
 *    list of suggested values.
 *
 * `undefined` leaves a text as the file has it, "" takes it away. `first`:
 * a command to run before this one, as ONE step — the title's own, so the
 * box that holds all five writes them together.
 *
 * Refused: a footnote where the file brings a page footer of another make
 * (any `<pgFoot>` that is not the one above). It is the file's, and this
 * would write over it.
 */
export class SetScoreTextCommand implements Command {
  readonly label = "composer · dedication · footnote";
  private readonly minted = new MintedIds();
  private before: { el: CoreElement; children: CoreElement["children"] }[] = [];

  constructor(
    private readonly root: CoreElement,
    private readonly composer: string | undefined,
    private readonly footnote: string | undefined,
    private readonly first: Command | null = null,
    private readonly dedication?: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.before = [];
    const scoreDef = ctx.score.scoreDef;
    if (this.footnote && childElements(scoreDef).some((c) => (c.tag === "pgFoot" || c.tag === "pgFoot2") && !isFootnote(c))) throw new Error("this file brings a page footer of its own — a footnote would write over it");
    this.first?.apply(ctx);
    const keep = (el: CoreElement): void => void this.before.push({ el, children: [...el.children] });
    // the statement and what holds it, made where the file has none (a title is its first child, even an empty one)
    const statement = (): CoreElement => {
      let el = this.root;
      for (const tag of ["meiHead", "fileDesc", "titleStmt"]) {
        let next = childElements(el).find((c) => c.tag === tag);
        if (!next) {
          keep(el);
          next = { tag, attrs: {}, children: tag === "titleStmt" ? [{ tag: "title", attrs: {}, children: [] }] : [] };
          const music = el.children.findIndex((c) => typeof c !== "string" && c.tag === "music");
          el.children.splice(tag === "meiHead" && music >= 0 ? music : 0, 0, next);
        }
        el = next;
      }
      keep(el);
      return el;
    };
    /** Where the statement's titles end: what follows them goes there. */
    const afterTitles = (el: CoreElement): number => el.children.reduce((last, c, i) => (typeof c !== "string" && c.tag === "title" ? i : last), -1) + 1;
    if (this.dedication !== undefined && this.dedication !== dedicationOf(this.root)) {
      const el = statement();
      el.children = el.children.filter((c) => typeof c === "string" || !isDedication(c));
      if (this.dedication) el.children.splice(afterTitles(el), 0, { tag: "title", attrs: { type: "dedication" }, children: [this.dedication] });
    }
    if (this.composer !== undefined && this.composer !== composerOf(this.root)) {
      const el = statement();
      el.children = el.children.filter((c) => typeof c === "string" || c.tag !== "composer");
      if (this.composer) el.children.splice(afterTitles(el), 0, { tag: "composer", attrs: {}, children: [this.composer] });
    }
    if (this.footnote !== undefined && this.footnote !== footnoteOf(scoreDef)) {
      keep(scoreDef);
      scoreDef.children = scoreDef.children.filter((c) => typeof c === "string" || !isFootnote(c));
      if (this.footnote) scoreDef.children.unshift({ tag: "pgFoot", attrs: { "xml:id": this.minted.next(), func: "first" }, children: [{ tag: "rend", attrs: { "xml:id": this.minted.next(), halign: "left", fontsize: "small" }, children: [this.footnote] }] });
    }
    return [];
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const b of [...this.before].reverse()) b.el.children = b.children;
    this.first?.revert(ctx);
    return [];
  }
}

/**
 * A tuplet's number, hidden or shown (the second transcription round,
 * 2026-12-02: eleven of Concone's lessons print the "3" over the first
 * triplets and leave it off the rest). The key that hides a rest hides
 * it, from any note of the tuplet: `num.visible="false"`, and with it
 * `bracket.visible="false"` — a bracket with no number is not a sign, and
 * Verovio would go on drawing one over notes that are not beamed.
 *
 * Several ids are ONE toggle, as for rests: every tuplet a note among them
 * stands in is hidden while any of them shows its number, and all are
 * shown when all are hidden. The innermost tuplet of a note is the one.
 */
export class TupletNumberCommand implements Command {
  readonly label = "hide / show a tuplet's number";
  made: "hidden" | "shown" | null = null;
  /** How many tuplets the last apply changed. */
  count = 0;
  private mementos: AttrMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.region = [];
    this.made = null;
    const tuplets = new Map<CoreElement, DirtyRegion>();
    for (const id of this.ids) {
      const ref = ctx.index.byId.get(id);
      const measure = ref && ctx.score.measures[ref.measureIndex];
      const path = measure && pathTo(measure, id);
      const tuplet = path && [...path].reverse().find((p) => p.tag === "tuplet");
      if (ref && tuplet && !tuplets.has(tuplet)) tuplets.set(tuplet, { measureIndex: ref.measureIndex, staffN: ref.staffN });
    }
    if (tuplets.size === 0) throw new Error("nothing here to hide: a rest, or a note of a tuplet (its number)");
    const hide = [...tuplets.keys()].some((t) => t.attrs["num.visible"] !== "false");
    for (const [tuplet, region] of tuplets) {
      if ((tuplet.attrs["num.visible"] !== "false") !== hide) continue; // already as the run will be
      this.mementos.push({ el: tuplet, before: { ...tuplet.attrs } });
      if (hide) {
        tuplet.attrs["num.visible"] = "false";
        tuplet.attrs["bracket.visible"] = "false";
      } else {
        delete tuplet.attrs["num.visible"];
        delete tuplet.attrs["bracket.visible"];
      }
      this.region.push(region);
    }
    this.count = this.mementos.length;
    this.made = hide ? "hidden" : "shown";
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    restore(this.mementos);
    return this.region;
  }
}

/**
 * The accidental of a note's ornament (the user, 2026-11-27: "the cycle"):
 * none → ♯ above → ♭ above → ♮ above, and for a mordent or a turn, which
 * have a lower neighbour too, → ♯ below → ♭ below → ♮ below → none. On the
 * trill, mordent or turn the note carries; with none of them, refused.
 *
 * ON A TREMOLO the same key steps its SLASHES (the user, 2026-12-02: the
 * one-slash tremolo of the second round could not be written): one more
 * each press, and after three, one. In the file a tremolo is the note in
 * a `<bTrem unitdur>`, and Verovio draws the beams the unit has MORE than
 * the note (rendered, 6.2: on a quarter 8 → one slash, 16 → two, 32 →
 * three; on an eighth 16 → one, 32 → two) — so the unit is counted from
 * the note's own value and the slashes asked for.
 */
export class OrnamentAccidCycleCommand implements Command {
  readonly label = "ornament accidental";
  /** What the last apply left: "trill ♭ above", "turn: no accidental" … */
  said = "";
  private mementos: AttrMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("ornament target not found");
    const el = childElements(measure).find((c) => (c.tag === "trill" || c.tag === "mordent" || c.tag === "turn") && deref(c.attrs["startid"]) === this.targetId);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const trem = !el && locateWithParent(measure, this.targetId);
    if (trem && trem.parent.tag === "bTrem") {
      // the beams a value has: none down to the quarter, one for the eighth, two for the sixteenth …
      const beams = (dur: string | undefined) => Math.max(0, Math.log2(Number(dur) || 4) - 2);
      const own = beams(trem.el.attrs["dur"]);
      const now = beams(trem.parent.attrs["unitdur"]) - own;
      const next = now >= 1 && now < 3 ? now + 1 : 1;
      this.mementos.push({ el: trem.parent, before: { ...trem.parent.attrs } });
      trem.parent.attrs["unitdur"] = String(4 * 2 ** (own + next));
      this.said = `tremolo: ${next} slash${next === 1 ? "" : "es"}`;
      return this.region;
    }
    if (!el) throw new Error("no trill, mordent, turn or tremolo on this note — the ornament key writes one first");
    const steps: [("accidupper" | "accidlower") | null, string][] = [[null, ""], ["accidupper", "s"], ["accidupper", "f"], ["accidupper", "n"]];
    if (el.tag !== "trill") steps.push(["accidlower", "s"], ["accidlower", "f"], ["accidlower", "n"]);
    const at = steps.findIndex(([attr, v]) => (attr === null ? el.attrs["accidupper"] === undefined && el.attrs["accidlower"] === undefined : el.attrs[attr] === v && el.attrs[attr === "accidupper" ? "accidlower" : "accidupper"] === undefined));
    const [attr, value] = steps[(at + 1) % steps.length]!; // a state the cycle does not know (both set): -1, and it starts over at none
    this.mementos.push({ el, before: { ...el.attrs } });
    delete el.attrs["accidupper"];
    delete el.attrs["accidlower"];
    if (attr) el.attrs[attr] = value;
    const name = el.tag === "turn" && el.attrs["delayed"] === "true" ? "delayed turn" : el.tag;
    this.said = attr ? `${name} ${SIGN[value]} ${attr === "accidupper" ? "above" : "below"}` : `${name}: no accidental`;
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    restore(this.mementos);
    return this.region;
  }
}

/**
 * A fermata over a barline (the user, 2026-11-27: yes to shift+h on a
 * measure's last note): a `<fermata>` standing on the beat past the
 * measure's last — where Verovio sets it, by the barline — and not on a
 * note. Asked for on the LAST event of a voice's measure; again there, it
 * is taken away. The beat is counted from what the voice holds, so a
 * short measure gets its own.
 */
export class BarlineFermataCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "fermata over the barline";
  made: "set" | "removed" | null = null;
  private memento: { measure: CoreElement; at: number; el: CoreElement; added: boolean } | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("fermata target not found");
    const events = ctx.index.eventsAt(ref.measureIndex, ref.staffN, ref.layerN);
    if (events[events.length - 1] !== this.targetId) throw new Error("a fermata over the barline is asked for on the measure's last note or rest");
    const staff = childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
    const layer = staff && childElements(staff).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === ref.layerN);
    const end = layer && spansIn(layer).get(this.targetId)?.to;
    if (!end || end.num === 0) throw new Error("this measure has no written length to count the barline's beat from");
    const unit = Number(resolveContexts(ctx.score)[ref.measureIndex]?.get(ref.staffN)?.meter.unit ?? "4") || 4;
    const beat = String(Math.round((1 + (end.num / end.den) * unit) * 10000) / 10000);
    const on = String(ref.staffN);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    const at = measure.children.findIndex((c) => typeof c !== "string" && c.tag === "fermata" && c.attrs["startid"] === undefined && c.attrs["staff"] === on && c.attrs["tstamp"] === beat);
    if (at >= 0) {
      this.memento = { measure, at, el: measure.children[at] as CoreElement, added: false };
      measure.children.splice(at, 1);
      this.made = "removed";
    } else {
      const el: CoreElement = { tag: "fermata", attrs: { "xml:id": this.minted.next(), staff: on, tstamp: beat, place: "above" }, children: [] };
      measure.children.push(el);
      this.memento = { measure, at: measure.children.length - 1, el, added: true };
      this.made = "set";
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.added) m.measure.children.splice(m.measure.children.indexOf(m.el), 1);
    else m.measure.children.splice(m.at, 0, m.el);
    return this.region;
  }
}

const STEP: Record<string, number> = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6 };
const height = (n: CoreElement): number => Number(n.attrs["oct"] ?? "0") * 7 + (STEP[n.attrs["pname"] ?? "c"] ?? 0);

/**
 * The bracket beside a chord's notes (the Album campaign: "[" joining two
 * notes under one thumb, 20 times; "[" marking a chord for the other
 * hand). In the file it is an `<arpeg order="nonarp">` — MEI's bracket for
 * notes taken together — which Verovio draws as a square bracket, beside
 * the whole chord or beside the notes its `@plist` names (rendered, both).
 *
 * The key cycles on a chord: none → the whole chord → its two lowest notes
 * → each next pair of neighbours, upward → none. (A chord of two notes has
 * one bracket: the whole of it.) `said` says where it stands.
 */
export class BracketCycleCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "bracket";
  said = "";
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("bracket target not found");
    if (ref.tag !== "chord") throw new Error("a bracket joins the notes of a chord — this is not one");
    const find = (root: CoreElement): CoreElement | null => {
      for (const c of childElements(root)) {
        if (c.attrs["xml:id"] === this.targetId) return c;
        const hit = find(c);
        if (hit) return hit;
      }
      return null;
    };
    const chord = find(measure)!;
    const notes = childElements(chord).filter((c) => c.tag === "note").sort((x, y) => height(x) - height(y));
    if (notes.some((n) => n.attrs["xml:id"] === undefined)) throw new Error("the chord's notes have no ids");
    const ids = notes.map((n) => n.attrs["xml:id"]!);
    // the states, in order: null (none), "whole", then each pair of neighbours from the bottom
    const pairs = ids.length > 2 ? ids.slice(0, -1).map((id, i) => [id, ids[i + 1]!] as const) : [];
    const mine = (c: CoreElement): boolean => c.tag === "arpeg" && c.attrs["order"] === "nonarp" && (deref(c.attrs["startid"]) === this.targetId || ids.includes(deref(c.attrs["startid"]) ?? ""));
    const at = measure.children.findIndex((c) => typeof c !== "string" && mine(c));
    const existing = at >= 0 ? (measure.children[at] as CoreElement) : null;
    const state = !existing ? -1 : deref(existing.attrs["startid"]) === this.targetId ? 0 : 1 + pairs.findIndex((p) => existing.attrs["plist"] === `#${p[0]} #${p[1]}`);
    const next = state + 1 > pairs.length ? -1 : state + 1; // past the last pair (or an unknown pair, state 0 + … ): none
    const attrsOf = (): Record<string, string> => {
      const base = { "xml:id": existing?.attrs["xml:id"] ?? this.minted.next(), staff: String(staffForMark(ctx.score, "arpeg", ref)), order: "nonarp" };
      return next === 0 ? { ...base, startid: `#${this.targetId}` } : { ...base, startid: `#${pairs[next - 1]![0]}`, plist: `#${pairs[next - 1]![0]} #${pairs[next - 1]![1]}` };
    };
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    if (next === -1) {
      if (!existing) throw new Error("no bracket to cycle"); // cannot happen: none → whole
      measure.children.splice(at, 1);
      this.memento = { measure, at, before: existing, after: null };
      this.said = "bracket removed";
    } else {
      const el: CoreElement = { tag: "arpeg", attrs: attrsOf(), children: [] };
      if (existing) {
        measure.children[at] = el;
        this.memento = { measure, at, before: existing, after: el };
      } else {
        measure.children.push(el);
        this.memento = { measure, at: measure.children.length - 1, before: null, after: el };
      }
      const name = (id: string) => { const n = notes[ids.indexOf(id)]!; return `${(n.attrs["pname"] ?? "").toUpperCase()}${n.attrs["oct"] ?? ""}`; };
      this.said = next === 0 ? "bracket beside the whole chord" : `bracket joining ${name(pairs[next - 1]![0])} and ${name(pairs[next - 1]![1])}`;
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.before === null && m.after) m.measure.children.splice(m.measure.children.indexOf(m.after), 1);
    else if (m.after === null && m.before) m.measure.children.splice(m.at, 0, m.before);
    else if (m.before) m.measure.children[m.at] = m.before;
    return this.region;
  }
}

/**
 * A barline INSIDE a measure (the Album campaign: a double barline between
 * two beats, in two pieces). The measure's own barline is `@right`
 * (CycleBarlineCommand); this one is a `<barLine>` written in the layer
 * before the event it stands in front of — and on EVERY staff of the
 * measure, at the same moment, or it would be drawn through one staff
 * only. The key cycles it as it cycles the measure's: none → double →
 * final → none (the user, 2026-11-27: "cycle between the options").
 *
 * Refused at a measure's first event (there the barline is the measure
 * before's), and when some staff has no event starting at that moment —
 * a barline cannot stand in the middle of a note.
 *
 * NEVER INSIDE A BEAM OR A TUPLET (2026-12-02): Verovio ignores a
 * `<barLine>` there ("not supported and will be ignored"), and until then
 * the barline was written just before its event wherever that stood — in
 * front of a tuplet's first note it was saved inside the tuplet and drawn
 * nowhere (the second transcription round, Concone's Leçon 49). Now:
 *  - an event that OPENS a beam or a tuplet has its barline in front of
 *    that — and one an older battuta left inside is taken out in front;
 *  - in the MIDDLE of a beam the beam is cut in two there (alt+b never
 *    beams across a barline either);
 *  - in the middle of a tuplet it is refused: the group cannot be cut.
 */
const BARLINE_FREE = new Set(["beam", "tuplet"]);

/** From `root` down to the element with this id: [root, …, its parent, the element]. */
function pathTo(root: CoreElement, id: string): CoreElement[] | null {
  for (const c of childElements(root)) {
    if (c.attrs["xml:id"] === id) return [root, c];
    const below = pathTo(c, id);
    if (below) return [root, ...below];
  }
  return null;
}

/**
 * The barline that stands in front of an event, wherever this battuta or
 * an older one put it: the element just before it — or, the event opening
 * a beam or a tuplet, the one just before that.
 */
export function barlineBefore(root: CoreElement, eventId: string): CoreElement | null {
  const path = pathTo(root, eventId);
  if (!path) return null;
  for (let d = path.length - 1; d >= 1; d--) {
    const parent = path[d - 1]!;
    for (let i = parent.children.indexOf(path[d]!) - 1; i >= 0; i--) {
      const c = parent.children[i];
      if (c === undefined || typeof c === "string") continue;
      return c.tag === "barLine" ? c : null;
    }
    if (!BARLINE_FREE.has(parent.tag)) return null; // the first of a layer: nothing stands before it
  }
  return null;
}

export class InlineBarlineCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label = "barline inside the measure";
  made: "dbl" | "end" | null = null;
  private mementos: { parent: CoreElement; before: CoreElement["children"] }[] = [];
  private region: DirtyRegion[] = [];

  constructor(private readonly eventId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.mementos = [];
    this.made = null;
    const ref = ctx.index.byId.get(this.eventId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("barline target not found");
    const staves = childElements(measure).filter((c) => c.tag === "staff");
    const layersOf = (staff: CoreElement) => childElements(staff).filter((c) => c.tag === "layer");
    const own = staves.find((s) => Number(s.attrs["n"] ?? "1") === ref.staffN);
    const ownLayer = own && layersOf(own).find((l) => Number(l.attrs["n"] ?? "1") === ref.layerN);
    const moment: Fraction | undefined = ownLayer && spansIn(ownLayer).get(this.eventId)?.from;
    if (!moment) throw new Error("barline target not in its measure");
    if (moment.num === 0) throw new Error("at a measure's first note the barline is the measure's own — the same key, with the caret in the measure before");
    /** In a layer: the way down to the event that starts at the moment — [layer, …, its parent, the event]. */
    const standing = (layer: CoreElement): CoreElement[] | null => {
      const spans = spansIn(layer);
      const walk = (el: CoreElement): CoreElement[] | null => {
        for (const c of childElements(el)) {
          if (EVENT_TAGS.has(c.tag)) {
            const from = c.attrs["xml:id"] !== undefined ? spans.get(c.attrs["xml:id"])?.from : undefined;
            if (from && fCmp(from, moment) === 0) return [el, c];
          } else {
            const hit = walk(c);
            if (hit) return [el, ...hit];
          }
        }
        return null;
      };
      return walk(layer);
    };
    const paths = staves.map((staff) => {
      for (const layer of layersOf(staff)) {
        const hit = standing(layer);
        if (hit) return hit;
      }
      throw new Error(`staff ${staff.attrs["n"] ?? "1"} has no note or rest starting at that moment — a barline inside a measure stands where every staff has one`);
    });
    /** Does `el` open its parent — nothing before it there but a barline (an older battuta's)? */
    const opens = (parent: CoreElement, el: CoreElement): boolean =>
      parent.children.slice(0, parent.children.indexOf(el)).every((c) => typeof c === "string" || c.tag === "barLine");
    // nothing changes unless every staff can take it: the middle of a tuplet cannot
    for (const path of paths) {
      let cut = false; // a beam below was cut here: what holds it is not opened by the event any more
      for (let d = path.length - 1; d >= 1 && BARLINE_FREE.has(path[d - 1]!.tag); d--) {
        if (cut || !opens(path[d - 1]!, path[d]!)) {
          if (path[d - 1]!.tag === "tuplet") throw new Error("a barline cannot stand inside a tuplet — the group cannot be cut in two (put the caret on the tuplet's first note for a barline in front of it)");
          cut = true;
        }
      }
    }
    const remember = (parent: CoreElement): void => {
      if (!this.mementos.some((m) => m.parent === parent)) this.mementos.push({ parent, before: [...parent.children] });
    };
    /** Out of the beams and tuplets the event stands in: the place in front of them, in what holds them. */
    const hoist = (path: CoreElement[]): { parent: CoreElement; at: number } => {
      let el = path[path.length - 1]!;
      for (let d = path.length - 1; d >= 1; d--) {
        const parent = path[d - 1]!;
        if (!BARLINE_FREE.has(parent.tag)) return { parent, at: parent.children.indexOf(el) };
        const grand = path[d - 2]!;
        remember(parent);
        remember(grand);
        const at = parent.children.indexOf(el);
        if (opens(parent, el)) {
          // the event opens it: a barline left inside goes out in front, and the place is in front of the whole
          const bars = parent.children.slice(0, at);
          parent.children = parent.children.slice(at);
          grand.children.splice(grand.children.indexOf(parent), 0, ...bars);
          el = parent;
          continue;
        }
        // the middle of a beam: cut it there — a barline that stood inside goes between the two halves
        let from = at;
        while (from > 0) {
          const c = parent.children[from - 1];
          if (c === undefined || typeof c === "string" || c.tag !== "barLine") break;
          from--;
        }
        const first = parent.children.slice(0, from);
        const bars = parent.children.slice(from, at);
        const second = parent.children.slice(at);
        const beamed = (list: CoreElement["children"]): boolean => list.filter((c) => typeof c !== "string" && (c.tag === "note" || c.tag === "chord")).length >= 2;
        const tail: CoreElement["children"] = beamed(second) ? [{ tag: "beam", attrs: { "xml:id": this.minted.next() }, children: second }] : second;
        const where = grand.children.indexOf(parent);
        if (beamed(first)) {
          parent.children = first;
          grand.children.splice(where + 1, 0, ...bars, ...tail);
        } else {
          grand.children.splice(where, 1, ...first, ...bars, ...tail);
        }
        el = tail[0] as CoreElement;
      }
      throw new Error("barline target not in a layer");
    };
    const places = paths.map(hoist);
    const before = (p: { parent: CoreElement; at: number }): CoreElement | null => {
      for (let i = p.at - 1; i >= 0; i--) {
        const c = p.parent.children[i];
        if (c === undefined || typeof c === "string") continue;
        return c.tag === "barLine" ? c : null;
      }
      return null;
    };
    const mine = places[staves.indexOf(own!)]!;
    const form = before(mine)?.attrs["form"];
    const next: "dbl" | "end" | null = form === undefined && !before(mine) ? "dbl" : form === "dbl" ? "end" : null;
    for (const p of places) remember(p.parent);
    // back to front within a parent, so earlier places stay valid
    for (const p of [...places].sort((x, y) => (x.parent === y.parent ? y.at - x.at : 0))) {
      const existing = before(p);
      const event = p.parent.children[p.at] as CoreElement;
      const at = p.parent.children.indexOf(event);
      if (existing) {
        const i = p.parent.children.indexOf(existing);
        if (next === null) p.parent.children.splice(i, 1);
        else p.parent.children[i] = { ...existing, attrs: { ...existing.attrs, form: next } };
      } else if (next !== null) {
        p.parent.children.splice(at, 0, { tag: "barLine", attrs: { "xml:id": this.minted.next(), form: next }, children: [] });
      }
    }
    this.made = next;
    this.region = [{ measureIndex: ref.measureIndex, staffN: 0 }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) m.parent.children = [...m.before];
    return this.region;
  }
}

/**
 * The barline key, as ONE cycle through every barline it can write (the
 * user, 2026-11-27: "cycle between the options"): the measure's own —
 * double, then final — and then, with the caret past the measure's first
 * note, a barline INSIDE the measure before that note — double, then
 * final — and back to none. The first presses are what the key always
 * did, so a caret standing anywhere in a measure still reaches the
 * measure's barline first.
 *
 * Where a barline cannot stand inside the measure (another staff is in the
 * middle of a note there) the cycle is the measure's three, as before, and
 * `inside` says why.
 */
export class CycleBarlinesCommand implements Command {
  readonly label = "barline";
  /** Where the barline now stands, and its form (null: none, single). */
  made: { where: "measure" | "inside"; form: "dbl" | "end" | null } = { where: "measure", form: null };
  /** Why the cycle did not go on to a barline inside the measure, when it could not. */
  inside: string | null = null;
  private ran: Command[] = [];
  /** Kept between applies: a redo must mint the ids the first apply did (ids.ts). */
  private readonly own: { measure: CycleBarlineCommand; inline: InlineBarlineCommand | null };

  constructor(
    private readonly measureIndex: number,
    private readonly eventId: string | null,
  ) {
    this.own = { measure: new CycleBarlineCommand(measureIndex), inline: eventId ? new InlineBarlineCommand(eventId) : null };
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.ran = [];
    this.inside = null;
    const run = (cmd: Command): DirtyRegion[] => {
      const dirty = cmd.apply(ctx);
      this.ran.push(cmd);
      return dirty;
    };
    const measure = ctx.score.measures[this.measureIndex];
    if (!measure) throw new Error("no measure at the caret");
    // is a barline standing inside the measure, before the event? (the caret's own staff says)
    const standing = this.eventId ? barlineBefore(measure, this.eventId) : null;
    if (standing && this.own.inline) {
      const dirty = run(this.own.inline);
      this.made = { where: "inside", form: this.own.inline.made };
      return dirty;
    }
    const dirty = run(this.own.measure);
    this.made = { where: "measure", form: this.own.measure.made };
    if (this.own.measure.made === null && this.own.inline) {
      // the measure's own are through: on to the one inside it — when one can stand there
      try {
        dirty.push(...run(this.own.inline));
        this.made = { where: "inside", form: this.own.inline.made };
      } catch (err) {
        this.inside = err instanceof Error ? err.message : String(err);
      }
    }
    return dirty;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    const dirty: DirtyRegion[] = [];
    for (const cmd of [...this.ran].reverse()) dirty.push(...cmd.revert(ctx));
    return dirty;
  }
}

function find(root: CoreElement, id: string): { el: CoreElement; parent: CoreElement } | null {
  for (const c of childElements(root)) {
    if (c.attrs["xml:id"] === id) return { el: c, parent: root };
    const hit = find(c, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * Editorial parentheses (the Held list, lifted 2026-11-27): the parentheses
 * key puts `enclose="paren"` on what the target carries that Verovio draws
 * parentheses around — its written accidentals (every note of a chord that
 * has one), else its dynamic — and the same again takes them off.
 *
 * An accidental takes the attribute on an `<accid>` element, so one written
 * on the note itself (@accid) is moved into a child first, where the
 * editor keeps a note's accidentals once it has one (accidentals.ts).
 *
 * NOT here, because Verovio (6.2) draws nothing for it — rendered, each:
 * a hairpin and a fingering. The hairpin has another way to say the same
 * thing, `EditorialHairpinCommand` below; a fingering's stay unwritten.
 */
export class ToggleEncloseCommand implements Command {
  readonly label = "editorial parentheses";
  /** What the last apply did: "accidental in parentheses", "dynamic out of parentheses" … */
  said = "";
  private attrMementos: { el: CoreElement; before: Record<string, string> }[] = [];
  private childMementos: { el: CoreElement; before: CoreElement["children"] }[] = [];
  private region: DirtyRegion[] = [];
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.attrMementos = [];
    this.childMementos = [];
    this.said = "";
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("parentheses target not found");
    const hit = find(measure, this.targetId);
    const notes = !hit ? [] : hit.el.tag === "chord" ? childElements(hit.el).filter((c) => c.tag === "note") : hit.el.tag === "note" ? [hit.el] : [];
    const signed = notes.filter((n) => writtenAccid(n) !== undefined);
    const dynams = childElements(measure).filter((c) => c.tag === "dynam" && (c.attrs["startid"] ?? "").replace(/^#/, "") === this.targetId);
    const toggle = (els: CoreElement[], what: string): void => {
      const on = els.every((el) => el.attrs["enclose"] === "paren");
      for (const el of els) {
        this.attrMementos.push({ el, before: { ...el.attrs } });
        if (on) delete el.attrs["enclose"];
        else el.attrs["enclose"] = "paren";
      }
      this.said = `${what} ${on ? "out of" : "in"} parentheses`;
    };
    if (signed.length) {
      const holders = signed.map((n) => {
        let child = accidChild(n);
        if (!child) {
          // the note's own @accid (and @accid.ges, should it carry one) move into a child
          this.attrMementos.push({ el: n, before: { ...n.attrs } });
          this.childMementos.push({ el: n, before: [...n.children] });
          child = { tag: "accid", attrs: { "xml:id": this.minted.next(), accid: n.attrs["accid"]! }, children: [] };
          if (n.attrs["accid.ges"] !== undefined) child.attrs["accid.ges"] = n.attrs["accid.ges"];
          delete n.attrs["accid"];
          delete n.attrs["accid.ges"];
          // a list of its own, not `unshift`: a note made a chord's first shares its children with the note the
          // chord's undo puts back (entry.ts: AddChordNoteCommand), and the revert below gives this one another list
          n.children = [child, ...n.children];
        }
        return child;
      });
      toggle(holders, signed.length > 1 ? "accidentals" : "accidental");
    } else if (dynams.length) {
      toggle(dynams, "dynamic");
    } else {
      throw new Error("nothing here takes parentheses — a written accidental, or a dynamic. An editorial hairpin is drawn dashed: select it from its first note to its last, and press the key (a fingering's parentheses are not drawn)");
    }
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.attrMementos].reverse()) {
      for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
      Object.assign(m.el.attrs, m.before);
    }
    for (const m of [...this.childMementos].reverse()) m.el.children = [...m.before];
    return this.region;
  }
}

/**
 * A tempo that changes inside the piece (the user, 2026-12-02: "a small +
 * in the side of tempo that will add a tempo where the caret is"; 18
 * pieces of two albums had one, and a score had one tempo).
 *
 * At the event: a `<tempo>` carrying the speed — @midi.bpm in quarters,
 * which is what plays, and the print's own number and note value in @mm,
 * @mm.unit, @mm.dots where that is not the quarter, exactly as the score's
 * own tempo holds them — and the mark as it is drawn (`metronomeText`).
 * Where the event already has tempo WORDS it is that element: the words
 * keep their place and the mark follows them on the same line, as a print
 * sets "Lebhaft. ♩. = 80". A new one stands above the system's top staff.
 * `null` takes the mark away and leaves the words.
 *
 * A mark typed in PARENTHESES, "(72)", is played and NOT PRINTED (the
 * user, 2026-12-02 — most of the campaign's tempo changes are words with
 * no number, "Più lento", and played at the old speed): the element
 * carries the speed and no mark — its words alone, or nothing at all
 * (rendered, Verovio 6.2: a `<tempo>` with no text draws nothing, takes no
 * room, and is played). With words, the speed is theirs: the words taken
 * away in the lane, the element goes and the speed with it (words.ts — as
 * a file's own `<tempo midi.bpm>Adagio</tempo>` always went).
 *
 * Refused at the score's first event: there the tempo is the score's own
 * (SetTempoCommand, the tempo button), which the page view prints already.
 *
 * WHAT PLAYS: Verovio takes a tempo from the start of the MEASURE it is
 * written in (measured, 6.2 — a change on the third beat is heard from the
 * first). The mark is drawn at its note all the same.
 */
export class SetTempoAtCommand implements Command {
  readonly label: string;
  made: "set" | "changed" | "removed" | null = null;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private memento: { measure: CoreElement; before: CoreElement["children"]; el: CoreElement | null; attrs: Record<string, string>; children: CoreElement["children"] } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly eventId: string,
    private readonly mark: TempoMark | null,
  ) {
    this.label = mark ? `tempo ${tempoMarkText(mark)} from an event on` : "tempo change removed";
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    const ref = ctx.index.byId.get(this.eventId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("tempo target not found");
    if (ref.measureIndex === 0 && ref.eventIndex === 0) throw new Error("at the piece's first note the tempo is the piece's own — set it with the tempo button");
    const el = childElements(measure).find((c) => c.tag === "tempo" && c.attrs["startid"] === `#${ref.id}`) ?? null;
    const had = el ? tempoMarkOf(el) : null;
    this.memento = { measure, before: [...measure.children], el, attrs: el ? { ...el.attrs } : {}, children: el ? [...el.children] : [] };
    const SPEED = ["midi.bpm", "mm", "mm.unit", "mm.dots"];
    if (this.mark === null) {
      if (!el || !had) {
        this.memento = null;
        throw new Error("no tempo change on this note to take away");
      }
      for (const k of SPEED) delete el.attrs[k];
      const at = markAt(el);
      if (at >= 0) el.children = el.children.slice(0, at);
      // the words are left as they were written (the space before the mark goes with it)
      const last = el.children[el.children.length - 1];
      if (typeof last === "string") el.children[el.children.length - 1] = last.replace(/\s+$/, "");
      if (wordsOf(el) === "") measure.children = measure.children.filter((c) => c !== el);
      this.made = "removed";
    } else {
      const quarter = this.mark.unit.dur === "4" && this.mark.unit.dots === 0;
      const speed: Record<string, string> = { "midi.bpm": String(Math.round(quarterBpm(this.mark) * 1000) / 1000) };
      if (!quarter) {
        speed["mm"] = String(this.mark.value);
        speed["mm.unit"] = this.mark.unit.dur;
        if (this.mark.unit.dots) speed["mm.dots"] = "1";
      }
      // the mark's own element is minted here, so a redo writes the id the first apply did (ids.ts); a hidden one draws nothing
      const drawn = this.mark.hidden ? [] : metronomeText(this.mark);
      if (drawn[0]) (drawn[0] as CoreElement).attrs["xml:id"] = this.minted.next();
      if (el) {
        const words = wordsOf(el);
        for (const k of SPEED) delete el.attrs[k];
        Object.assign(el.attrs, speed);
        el.children = words === "" ? drawn : drawn.length ? [`${words} `, ...drawn] : [words];
      } else {
        const top = childElements(measure).find((c) => c.tag === "staff")?.attrs["n"] ?? "1";
        measure.children.push({ tag: "tempo", attrs: { "xml:id": this.minted.next(), staff: top, startid: `#${ref.id}`, place: "above", ...speed }, children: drawn });
      }
      this.made = had ? "changed" : "set";
    }
    // the tempo is the system's: every staff of the measure is drawn again — and what plays changes from here on
    this.region = [{ measureIndex: ref.measureIndex, staffN: 0 }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    m.measure.children = [...m.before];
    if (m.el) {
      for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
      Object.assign(m.el.attrs, m.attrs);
      m.el.children = [...m.children];
    }
    return this.region;
  }
}

/**
 * ONE note of a chord by an octave (the Album campaign's bug 7, its last
 * part: a chord note entered an octave off could only be put right by
 * entering the chord again — the octave keys move the whole chord).
 *
 * The note keeps its name and its sound an octave away: it is handed to
 * the pass over the accidentals as a note that moved (`octaveMoved`), so
 * an F that sounded F♯ under a sharp earlier in the measure lands as F♯,
 * with the sign written where its new octave has none. Refused where the
 * chord already has that note.
 */
export class ChordNoteOctaveCommand implements Command {
  readonly label: string;
  /** The note moved, for the pass over the accidentals. */
  readonly octaveMoved = new Set<string>();
  private memento: AttrMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly chordId: string,
    private readonly noteId: string,
    private readonly octaves: number,
  ) {
    this.label = `one chord note ${octaves > 0 ? "up" : "down"} an octave`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = [];
    this.octaveMoved.clear();
    const ref = ctx.index.byId.get(this.chordId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    const chord = measure && find(measure, this.chordId)?.el;
    if (!ref || !chord || chord.tag !== "chord") throw new Error("this is not a chord — the octave keys (alt+shift+↑/↓) move a single note");
    const notes = childElements(chord).filter((c) => c.tag === "note");
    const note = notes.find((n) => n.attrs["xml:id"] === this.noteId);
    const oct = Number(note?.attrs["oct"]);
    if (!note || !Number.isFinite(oct)) throw new Error("that note of the chord was not found");
    const to = oct + this.octaves;
    if (to < 0 || to > 9) throw new Error("no such octave");
    if (notes.some((n) => n !== note && n.attrs["pname"] === note.attrs["pname"] && Number(n.attrs["oct"]) === to)) throw new Error(`the chord already has ${note.attrs["pname"]?.toUpperCase()}${to}`);
    this.memento.push({ el: note, before: { ...note.attrs } });
    note.attrs["oct"] = String(to);
    this.octaveMoved.add(this.noteId);
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    restore(this.memento);
    return this.region;
  }
}

/**
 * A small note AFTER a note — a trill's close, a Nachschlag (the Album
 * campaign: six in No. 33, at the end of measures, with no way in: the
 * grace key makes the FIRST of a pair a grace of the note after it, and
 * at a measure's end there is none).
 *
 * The mirror of that key, on a pair: the SECOND becomes a small note
 * after the first — plain, then slashed, then a note again. A small note
 * takes no time, so on the way in its written time goes to the note
 * before it — the nearest that is not itself small, so a group is built a
 * pair at a time — and on the way out that note hands it back; the
 * measure's length never changes. In the file it is `grace="unacc"` — in
 * MEI the grace that takes its time from the note BEFORE it — and
 * Verovio draws it before the barline when nothing follows (rendered).
 */
export class AfterGraceCommand implements Command {
  readonly label = "small note after a note";
  /** What the second note is after the last apply. */
  made: "plain" | "slashed" | "note" | null = null;
  private mementos: AttrMemento[] = [];
  private region: DirtyRegion[] = [];

  constructor(
    private readonly firstId: string,
    private readonly secondId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.made = null;
    const a = ctx.index.byId.get(this.firstId);
    const b = ctx.index.byId.get(this.secondId);
    if (!a || !b) throw new Error("the two notes were not found");
    if (a.measureIndex !== b.measureIndex || a.staffN !== b.staffN || a.layerN !== b.layerN) throw new Error("a small note and the note it follows sit in one measure, staff and voice");
    const measure = ctx.score.measures[a.measureIndex]!;
    const h1 = find(measure, this.firstId);
    const h2 = find(measure, this.secondId);
    if (!h1 || !h2) throw new Error("the two notes were not found");
    // neighbours in their VOICE, whatever beam either stands in: the close of a trill is beamed, and the
    // note it closes is not in that beam
    const voice = ctx.index.eventsAt(a.measureIndex, a.staffN, a.layerN);
    const at = voice.indexOf(this.firstId);
    if (at < 0 || voice[at + 1] !== this.secondId) throw new Error("a small note follows the note it belongs to directly — select the two, one after the other");
    const pitched = (e: CoreElement): boolean => e.tag === "note" || e.tag === "chord";
    if (!pitched(h1.el) || !pitched(h2.el)) throw new Error("a small note and the note it follows are notes or chords");
    const small = h2.el;
    // the note it follows: the nearest before it in the voice that is not itself a small note
    let main: CoreElement | undefined;
    for (let i = at; i >= 0; i--) {
      const c = find(measure, voice[i]!)?.el;
      if (!c || !pitched(c)) break;
      if (!c.attrs["grace"]) {
        main = c;
        break;
      }
    }
    if (!main) throw new Error("a small note after a note needs a note before it");
    // Its time goes to that note as it is WRITTEN — an eighth is an eighth — so both have to be counted alike:
    // in the same tuplet, or in none. Across a tuplet's edge a written eighth is not the same time on the two
    // sides, and the measure came out too long or too short (found 2026-12-02 by a longer run of the property
    // pool: a note, then a triplet's first note made small after it — 49/48 of a measure).
    const tupletOf = (root: CoreElement, id: string | undefined, inside: CoreElement | null = null): CoreElement | null | undefined => {
      for (const c of childElements(root)) {
        if (c.attrs["xml:id"] === id) return inside;
        const hit = tupletOf(c, id, c.tag === "tuplet" ? c : inside);
        if (hit !== undefined) return hit;
      }
      return undefined;
    };
    if (!small.attrs["grace"] && tupletOf(measure, main.attrs["xml:id"]) !== tupletOf(measure, small.attrs["xml:id"])) {
      throw new Error("a small note and the note it follows are counted in the same time: both in one tuplet, or both outside — at a tuplet's edge its time cannot go to the note before it");
    }
    this.mementos.push({ el: small, before: { ...small.attrs } }, { el: main, before: { ...main.attrs } });
    const written = (el: CoreElement): Fraction => {
      const base = el.attrs["dur"] === "breve" ? frac(2, 1) : frac(1, Number(el.attrs["dur"]));
      const dots = Number(el.attrs["dots"] ?? "0");
      return { num: base.num * (2 ** (dots + 1) - 1), den: base.den * 2 ** dots };
    };
    const give = (value: Fraction, what: string): void => {
      const parts = value.num > 0 ? decomposeDuration(value) : [];
      if (parts.length !== 1) {
        this.mementos = [];
        throw new Error(`${what}: the note before it would not be one written value`);
      }
      main!.attrs["dur"] = parts[0]!.dur;
      if (parts[0]!.dots) main!.attrs["dots"] = String(parts[0]!.dots);
      else delete main!.attrs["dots"];
    };
    if (!small.attrs["grace"]) {
      give(fAdd(written(main), written(small)), "the small note's time goes to the note before it");
      small.attrs["grace"] = "unacc";
      delete small.attrs["stem.mod"];
      this.made = "plain";
    } else if (small.attrs["stem.mod"] !== "1slash") {
      small.attrs["grace"] = "unacc";
      small.attrs["stem.mod"] = "1slash";
      this.made = "slashed";
    } else {
      give(fAdd(written(main), { num: -written(small).num, den: written(small).den }), "the note takes its time back");
      delete small.attrs["grace"];
      delete small.attrs["stem.mod"];
      this.made = "note";
    }
    this.region = [{ measureIndex: a.measureIndex, staffN: a.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    restore(this.mementos);
    return this.region;
  }
}

/**
 * Fingers in a ROW over one note — "131" over a mordent, "232" over a
 * trill: one finger for each note of the ornament, printed side by side
 * (the Album campaign: 12 times in 4 pieces, with no way in — several
 * fingerings on a note stack one above the other, and a stack cannot hold
 * the same finger twice).
 *
 * The key turns the note's stacked fingerings into a row and a row back
 * into a stack. In the file a row is ONE `<fing>` whose text is the
 * fingers in order, which Verovio draws as that text; a stack is one
 * `<fing>` for each. The row keeps the first fingering's side and id.
 * Once a note has a row, the key that adds a finger (alt+shift+1…5)
 * writes it at the row's end (entry.ts): so "131" is 1, add 3, this key,
 * add 1.
 */
export class FingerRowCommand implements Command {
  readonly label = "fingers in a row";
  /** What the note has after the last apply. */
  made: "row" | "stack" | null = null;
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  private before: { measure: CoreElement; children: CoreElement["children"]; texts: { el: CoreElement; children: CoreElement["children"] }[] } | null = null;
  private region: DirtyRegion[] = [];

  constructor(private readonly targetId: string) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.before = null;
    this.made = null;
    const ref = ctx.index.byId.get(this.targetId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("fingering target not found");
    const mine = childElements(measure).filter((c) => c.tag === "fing" && c.attrs["startid"] === `#${ref.id}`);
    const textOf = (el: CoreElement) => el.children.filter((c): c is string => typeof c === "string").join("");
    const fingers = mine.map(textOf);
    if (mine.length === 0) throw new Error("no fingering on this note — set one first (alt+1…5), add the next (alt+shift+1…5), then put them in a row");
    if (!fingers.every((t) => /^[1-5]+$/.test(t))) throw new Error(`a row is made of plain fingers — "${fingers.find((t) => !/^[1-5]+$/.test(t))}" is a change of finger`);
    const first = mine[0]!;
    this.before = { measure, children: [...measure.children], texts: [{ el: first, children: [...first.children] }] };
    if (mine.length > 1) {
      // a stack: the first keeps its place, its side and its id, and holds them all
      first.children = [fingers.join("")];
      measure.children = measure.children.filter((c) => typeof c === "string" || c === first || !mine.includes(c));
      this.made = "row";
    } else if (fingers[0]!.length > 1) {
      // a row: one fingering for each finger, where the row stood
      const digits = [...fingers[0]!];
      first.children = [digits[0]!];
      const rest = digits.slice(1).map((d): CoreElement => ({ tag: "fing", attrs: { ...first.attrs, "xml:id": this.minted.next() }, children: [d] }));
      measure.children.splice(measure.children.indexOf(first) + 1, 0, ...rest);
      this.made = "stack";
    } else {
      this.before = null;
      throw new Error("one finger is neither a row nor a stack — add the next one first (alt+shift+1…5)");
    }
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (!this.before) return [];
    this.before.measure.children = [...this.before.children];
    for (const t of this.before.texts) t.el.children = [...t.children];
    return this.region;
  }
}

/**
 * An editorial hairpin (the user, 2026-11-27: "we can use the classical
 * lform=\"dashed\""). The print sets an editor's hairpin in parentheses;
 * Verovio draws none round a hairpin (`enclose` is read and ignored), and
 * the ways to fake them were rendered and set aside: two `<dir>` land on a
 * line below the hairpin, and two `<dynam>` reading "(" and ")" draw well
 * but say the notes have dynamics they do not have. A DASHED hairpin is
 * the other classical sign for the same thing, it is what MEI has for it
 * (`@lform`), and Verovio draws it — in the tile that only continues a
 * hairpin too, since the continuation is a copy of the element (tile.ts).
 *
 * The hairpin is named by its two ends, in either order, as the hairpin
 * key names it. `lform` absent or "solid" becomes "dashed"; any other
 * value — a file's "dotted" too — is taken for the editor's and comes
 * off. The hairpin key keeps the attribute when it turns a crescendo into
 * a decrescendo (it copies the element's attributes).
 */
export class EditorialHairpinCommand implements Command {
  readonly label = "editorial hairpin";
  /** What the last apply left the hairpin as. */
  made: "dashed" | "solid" | null = null;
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
    if (!a || !b) throw new Error("hairpin endpoints not found");
    if (a.measureIndex > b.measureIndex || (a.measureIndex === b.measureIndex && a.eventIndex > b.eventIndex)) [a, b] = [b, a];
    const measure = ctx.score.measures[a.measureIndex];
    const from = `#${a.id}`;
    const to = `#${b.id}`;
    const hairpin = measure && a.id !== b.id ? childElements(measure).find((c) => c.tag === "hairpin" && c.attrs["startid"] === from && c.attrs["endid"] === to) : undefined;
    if (!hairpin) throw new Error("no hairpin from the first of these notes to the last — select the hairpin from end to end (the hairpin key makes one)");
    this.memento.push({ el: hairpin, before: { ...hairpin.attrs } });
    const had = hairpin.attrs["lform"];
    if (had === undefined || had === "solid") {
      hairpin.attrs["lform"] = "dashed";
      this.made = "dashed";
    } else {
      delete hairpin.attrs["lform"];
      this.made = "solid";
    }
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) this.region.push({ measureIndex: m, staffN: a.staffN });
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    restore(this.memento);
    return this.region;
  }
}

/**
 * Set the clef FROM an event on: a <clef> written before it in its layer
 * (inside the beam or the tuplet it is in). Asked for the clef that is in
 * force just before that place, it takes the clef written there away —
 * there is nothing to change — and refuses when there is none to take.
 * Another clef there is replaced. `made` says which.
 *
 * Refused at the first event of a layer: there the clef is the measure's,
 * and ChangeContextCommand writes it (one way to write each thing).
 *
 * EXCEPT IN THE PIECE'S FIRST MEASURE (the user, 2026-12-02; five pieces
 * of op. 68 begin a staff in one clef and change before its first note —
 * the bass staff of a brace that starts in the treble). There the
 * measure's clef is the staff's own, which the print shows first; a clef
 * before the first event is a change from it, written as any other, and
 * Verovio draws both (rendered, 6.2). The clef select offers it apart.
 */
export class InlineClefCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  made: "set" | "changed" | "removed" | null = null;
  private memento: { parent: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly eventId: string,
    private readonly clef: ClefSpec,
  ) {
    this.label = `clef ${clef.shape}${clef.line} from an event on`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    const ref = ctx.index.byId.get(this.eventId);
    if (!ref) throw new Error("clef target not found");
    const layer = layerOf(ctx.score, ref.measureIndex, ref.staffN, ref.layerN);
    const found = layer && clefsBefore(layer, this.eventId);
    if (!found) throw new Error("clef target not in its measure");
    if (found.eventsBefore === 0 && ref.measureIndex > 0) throw new Error("at a measure's first event the clef is the measure's — set it there");
    // the clef written right before the event, if one is
    let existing: CoreElement | null = null;
    for (let i = found.at - 1; i >= 0; i--) {
      const c = found.parent.children[i];
      if (c === undefined || typeof c === "string") continue;
      if (c.tag === "clef") existing = c;
      break;
    }
    // what is in force there without that clef: the staff's, whichever voice wrote it (clefs.ts)
    const measureEl = ctx.score.measures[ref.measureIndex];
    const staffEl = measureEl && childElements(measureEl).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === ref.staffN);
    const last = staffEl ? clefInForceAt(staffEl, this.eventId, existing) : null;
    const before = (last && inlineClef(last)) ?? resolveContexts(ctx.score)[ref.measureIndex]?.get(ref.staffN)?.clef;
    if (!before) throw new Error(`no staff ${ref.staffN} to change the clef of`);

    if (sameClef(before, this.clef)) {
      if (!existing) throw new Error("that is the clef already in force there");
      const at = found.parent.children.indexOf(existing);
      found.parent.children.splice(at, 1);
      this.memento = { parent: found.parent, at, before: existing, after: null };
      this.made = "removed";
    } else if (existing) {
      const at = found.parent.children.indexOf(existing);
      const next: CoreElement = { ...existing, attrs: { ...existing.attrs } };
      setInlineClefAttrs(next, this.clef);
      found.parent.children[at] = next;
      this.memento = { parent: found.parent, at, before: existing, after: next };
      this.made = "changed";
    } else {
      const el: CoreElement = { tag: "clef", attrs: { "xml:id": this.minted.next() }, children: [] };
      setInlineClefAttrs(el, this.clef);
      found.parent.children.splice(found.at, 0, el);
      this.memento = { parent: found.parent, at: found.at, before: null, after: el };
      this.made = "set";
    }
    // the measures after read their clef from this one
    this.region = ctx.score.measures.slice(ref.measureIndex).map((_, i) => ({ measureIndex: ref.measureIndex + i, staffN: ref.staffN }));
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.before && m.after) m.parent.children[m.at] = m.before;
    else if (m.before) m.parent.children.splice(m.at, 0, m.before);
    else m.parent.children.splice(m.at, 1);
    return this.region;
  }
}

/**
 * The clef AFTER THE PIECE'S LAST NOTE (the user, 2026-12-05: a change of
 * clef "at the end of the last measure, this will be mainly do when we
 * have a da capo or a da segno") — the clef the music goes back to,
 * printed before the last barline.
 *
 * It is the `<clef>` that ends a voice: what a change at a barline has
 * always been in the file (ChangeContextCommand writes it at the end of
 * the measure BEFORE), what the resolver reads as the clef of whatever
 * follows, and what Verovio draws before the barline (rendered, 6.2:
 * alone, after a beam, beside a second voice, before a double bar). After
 * the last measure nothing follows, so no caret could ask for it: this
 * command is the way in, and the clef select offers it apart.
 *
 * ONE HOME: the last child of the staff's FIRST layer, whichever voice
 * asks — where ChangeContextCommand looks. A measure added after it begins
 * under this clef, and a clef picked at that measure changes this very
 * element. A clef that a file ends another voice with is the one changed
 * or taken away: there are never two.
 *
 * Asked for the clef in force at the end of the measure — its last change
 * inside, else its own — it takes the clef written there away, and refuses
 * when there is none. Another clef there is replaced; the clef written
 * there, asked for again, is refused (no undo step that changes nothing).
 * `made` says which.
 * Refused in any measure but the last: there the clef is the next
 * measure's (one way to write each thing, as InlineClefCommand at a
 * measure's first event).
 */
export class EndClefCommand implements Command {
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();
  readonly label: string;
  made: "set" | "changed" | "removed" | null = null;
  private memento: { parent: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly measureIndex: number,
    private readonly staffN: number,
    private readonly clef: ClefSpec,
  ) {
    this.label = `clef ${clef.shape}${clef.line} after the last note`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    const measureEl = ctx.score.measures[this.measureIndex];
    if (!measureEl) throw new Error("no measure at the target");
    if (this.measureIndex !== ctx.score.measures.length - 1) throw new Error("after a measure that is not the last the clef is the next measure's — set it there");
    const staffEl = childElements(measureEl).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === this.staffN);
    const layer = staffEl && childElements(staffEl).find((c) => c.tag === "layer");
    if (!staffEl || !layer) throw new Error(`no staff ${this.staffN} to change the clef of`);
    const existing = clefEndingVoice(staffEl);
    // what is in force at the end without that clef: the measure's last change inside, in any voice (clefs.ts), else its own
    const inside = lastClefInside(staffEl);
    const before = (inside && inlineClef(inside)) ?? resolveContexts(ctx.score)[this.measureIndex]?.get(this.staffN)?.clef;
    if (!before) throw new Error(`no staff ${this.staffN} to change the clef of`);

    if (sameClef(before, this.clef)) {
      if (!existing) throw new Error("that is the clef already in force there");
      const at = existing.parent.children.indexOf(existing.el);
      existing.parent.children.splice(at, 1);
      this.memento = { parent: existing.parent, at, before: existing.el, after: null };
      this.made = "removed";
    } else if (existing) {
      // the select shows the last note's clef, not this one: the clef written there can be asked for again — no step for nothing
      const written = inlineClef(existing.el);
      if (written && sameClef(written, this.clef)) throw new Error("that clef is already written there");
      const at = existing.parent.children.indexOf(existing.el);
      const next: CoreElement = { ...existing.el, attrs: { ...existing.el.attrs } };
      setInlineClefAttrs(next, this.clef);
      existing.parent.children[at] = next;
      this.memento = { parent: existing.parent, at, before: existing.el, after: next };
      this.made = "changed";
    } else {
      const el: CoreElement = { tag: "clef", attrs: { "xml:id": this.minted.next() }, children: [] };
      setInlineClefAttrs(el, this.clef);
      layer.children.push(el);
      this.memento = { parent: layer, at: layer.children.length - 1, before: null, after: el };
      this.made = "set";
    }
    this.region = [{ measureIndex: this.measureIndex, staffN: this.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    const m = this.memento;
    if (!m) return [];
    if (m.before && m.after) m.parent.children[m.at] = m.before;
    else if (m.before) m.parent.children.splice(m.at, 0, m.before);
    else m.parent.children.splice(m.at, 1);
    return this.region;
  }
}
