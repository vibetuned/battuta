/**
 * Cross-staff notes (phase 14, slice 9).
 *
 * The Album campaign, 2026-11-26: 108 notes, chords and beams in 16 pieces
 * cross to the other staff, and there was no way to say so. The user,
 * 2026-11-27: the gesture is a selection across two staves and the
 * auto-beam key, and "nothing moves" — the notes stay in the voice they
 * were typed in.
 *
 * In the file a cross-staff note says where it is DRAWN: `@staff` on the
 * note or the chord (MEI's own way; Verovio draws it there and beams
 * across). Everything else follows from that one attribute:
 *
 *  - what hangs on the note names the staff it is drawn on (the event
 *    index's `drawnStaffN`, and this command for the marks already there),
 *    or Verovio sets the mark by the wrong staff;
 *  - its accidentals are read on the staff it is drawn on (accidentals.ts):
 *    it takes that staff's signs and gives it its own. Sending a note
 *    across changes no pitch — the pass that follows every edit writes the
 *    sign a note needs to go on sounding what it did.
 */
import { CoreElement, childElements } from "./xml.js";
import { CoreScore, staffForMark } from "./score.js";
import { swellPartner } from "./swell.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { AutoBeamCommand } from "./beam.js";
import { EVENT_TAGS, type EventIndex } from "./events.js";
import { MintedIds } from "./ids.js";
import { writtenAccid, gesturalAccid, setAccid, accidMemento, restoreAccidMemento, type AccidMemento } from "./accidentals.js";
import { type Fraction, F0, eventDuration, fAdd, fCmp, fMul, frac } from "./durations.js";

/** When each event of a layer starts and ends, by id. */
export function spansIn(layer: CoreElement): Map<string, { from: Fraction; to: Fraction }> {
  const out = new Map<string, { from: Fraction; to: Fraction }>();
  let onset = F0;
  const walk = (el: CoreElement, scale: Fraction): void => {
    for (const c of childElements(el)) {
      if (EVENT_TAGS.has(c.tag)) {
        const to = fAdd(onset, fMul(eventDuration(c) ?? F0, scale));
        const id = c.attrs["xml:id"];
        if (id !== undefined) out.set(id, { from: onset, to });
        onset = to;
      } else if (c.tag === "tuplet") {
        walk(c, fMul(scale, frac(Number(c.attrs["numbase"] ?? "2"), Number(c.attrs["num"] ?? "3"))));
      } else {
        walk(c, scale);
      }
    }
  };
  walk(layer, frac(1, 1));
  return out;
}

function layerOf(score: CoreScore, measureIndex: number, staffN: number, layerN: number): CoreElement | null {
  const measure = score.measures[measureIndex];
  const staff = measure && childElements(measure).find((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === staffN);
  return (staff && childElements(staff).find((c) => c.tag === "layer" && Number(c.attrs["n"] ?? "1") === layerN)) ?? null;
}

/**
 * What a selection across two staves means for the notes of ONE voice:
 * `anchorId` is the FIRST note to draw on the other staff, and `otherId` —
 * an event of that staff — says how far: every note and chord of the
 * anchor's voice from the anchor on that starts before the other event
 * ENDS (a long note of the other staff reaches as far as it lasts; one in
 * a later measure reaches into it). An event that is over before the
 * anchor starts reaches the anchor alone. With it, the staff of `otherId`,
 * where they are to be drawn. Null when the two are on the same staff, or
 * either is unknown.
 */
export function crossStaffRun(score: CoreScore, index: EventIndex, anchorId: string, otherId: string): { ids: string[]; rests: string[]; staffN: number } | null {
  const a = index.byId.get(anchorId);
  const b = index.byId.get(otherId);
  if (!a || !b || a.staffN === b.staffN) return null;
  const span = (ref: { measureIndex: number; staffN: number; layerN: number; id: string }): { from: Fraction; to: Fraction } | undefined => {
    const layer = layerOf(score, ref.measureIndex, ref.staffN, ref.layerN);
    return layer ? spansIn(layer).get(ref.id) : undefined;
  };
  const start = span(a)?.from ?? F0;
  const until = span(b);
  // a whole-measure rest or repeat has no written length: it lasts its measure
  const open = !until || fCmp(until.to, until.from) <= 0;
  const ids: string[] = [];
  // the rests BETWEEN the run's notes go with them (2026-12-02; until then they stayed behind on their own
  // staff, in 19 pieces of two albums): `waiting` are the rests met since the last note taken — they join the
  // run when another note follows, so a run begins and ends on a note
  const rests: string[] = [];
  let waiting: string[] = [];
  for (let m = a.measureIndex; m <= Math.max(a.measureIndex, b.measureIndex); m++) {
    const layer = layerOf(score, m, a.staffN, a.layerN);
    if (!layer) continue;
    const spans = spansIn(layer);
    for (const id of index.eventsAt(m, a.staffN, a.layerN)) {
      const ref = index.byId.get(id);
      const t = spans.get(id)?.from;
      if (!ref || t === undefined) continue;
      if (ref.tag === "rest") {
        if (ids.length) waiting.push(id);
        continue;
      }
      if (ref.tag !== "note" && ref.tag !== "chord") continue;
      if (m === a.measureIndex && fCmp(t, start) < 0) continue; // before the first note to move
      const reached = id === anchorId || m < b.measureIndex || (m === b.measureIndex && (open || fCmp(t, until!.to) < 0));
      if (!reached) continue;
      ids.push(id);
      rests.push(...waiting);
      waiting = [];
    }
  }
  return { ids, rests, staffN: b.staffN };
}

function locate(root: CoreElement, id: string): CoreElement | null {
  for (const c of childElements(root)) {
    if (c.attrs["xml:id"] === id) return c;
    const hit = locate(c, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * Draw notes and chords on another staff — or, when every one of them is
 * drawn there already, bring them home. They stay in their voice. The
 * marks that hang on them follow to the staff they are now drawn on, and
 * the measures touched are beamed again, which is what joins the group
 * across the staves. One undo step. `made` says which way it went.
 *
 * Rests and anything else among the ids are passed over. `restIds`: the
 * rests that stand between those notes in their voice (`crossStaffRun`
 * names them) — they go where the notes go and come home with them
 * (`rest@staff`; Verovio draws it on that staff, and between the staves
 * where the staff's own voice is sounding). Refused: no note among the
 * ids; a staff the measure does not have; the notes' own staff.
 */
export class CrossStaffCommand implements Command {
  readonly label: string;
  made: "across" | "home" | null = null;
  private mementos: { el: CoreElement; attrs: Record<string, string> }[] = [];
  private beam: AutoBeamCommand | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly ids: string[],
    private readonly staffN: number,
    private readonly restIds: readonly string[] = [],
  ) {
    this.label = `draw on staff ${staffN}`;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    this.mementos = [];
    this.made = null;
    const to = String(this.staffN);
    const targets: { el: CoreElement; home: number; measureIndex: number }[] = [];
    for (const id of this.ids) {
      const ref = ctx.index.byId.get(id);
      if (!ref || (ref.tag !== "note" && ref.tag !== "chord")) continue;
      const measure = ctx.score.measures[ref.measureIndex];
      const el = measure && locate(measure, id);
      if (!measure || !el) continue;
      if (ref.staffN === this.staffN) throw new Error("these notes are that staff's own — select from the notes to move to a note of the other staff");
      if (!childElements(measure).some((c) => c.tag === "staff" && Number(c.attrs["n"] ?? "1") === this.staffN)) throw new Error(`no staff ${this.staffN} in measure ${ref.measureIndex + 1}`);
      targets.push({ el, home: ref.staffN, measureIndex: ref.measureIndex });
    }
    if (targets.length === 0) throw new Error("no note or chord to draw on the other staff");
    const home = targets.every((t) => t.el.attrs["staff"] === to);
    // the rests between them: where the notes go (whether to go or to come home is the notes' to say)
    for (const id of this.restIds) {
      const ref = ctx.index.byId.get(id);
      const measure = ref && ctx.score.measures[ref.measureIndex];
      const el = measure && locate(measure, id);
      if (ref && el && el.tag === "rest" && ref.staffN !== this.staffN) targets.push({ el, home: ref.staffN, measureIndex: ref.measureIndex });
    }
    // where each is drawn after this: by id, for the marks
    const drawn = new Map<string, number>();
    for (const t of targets) {
      this.mementos.push({ el: t.el, attrs: { ...t.el.attrs } });
      if (home) delete t.el.attrs["staff"];
      else t.el.attrs["staff"] = to;
      drawn.set(t.el.attrs["xml:id"]!, home ? t.home : this.staffN);
    }
    // the marks that hang on them: a sign at the notehead names the staff the note is drawn on NOW, a dynamic,
    // a hairpin and words the staff it is written in — which this never changes (score.ts: staffForMark)
    const placeOf = (ref: string | undefined): { staffN: number; drawnStaffN: number } | undefined => {
      const at = ref === undefined ? undefined : ctx.index.byId.get(ref.replace(/^#/, ""));
      return at && { staffN: at.staffN, drawnStaffN: drawn.get(at.id) ?? at.drawnStaffN };
    };
    for (const measure of ctx.score.measures) {
      for (const c of childElements(measure)) {
        if (c.tag === "staff" || c.attrs["staff"] === undefined) continue;
        const start = c.attrs["startid"]?.replace(/^#/, "");
        const end = c.attrs["endid"]?.replace(/^#/, "");
        if (!(start !== undefined && drawn.has(start)) && !(end !== undefined && drawn.has(end))) continue;
        const s = placeOf(c.attrs["startid"]);
        const e = placeOf(c.attrs["endid"]);
        const staves = [...new Set([s, c.tag === "slur" ? e : undefined].filter((n): n is { staffN: number; drawnStaffN: number } => n !== undefined).map((n) => staffForMark(ctx.score, c.tag, n)))].sort((x, y) => x - y);
        const next = staves.join(" ");
        if (next === "" || next === c.attrs["staff"]) continue;
        // a swell's second half names no note and is found by the first's staff (swell.ts): asked for before the first moves
        const second = swellPartner(measure, c);
        for (const el of second ? [c, second] : [c]) {
          this.mementos.push({ el, attrs: { ...el.attrs } });
          el.attrs["staff"] = next;
        }
      }
    }
    const measures = [...new Set(targets.map((t) => t.measureIndex))].sort((x, y) => x - y);
    // made once: a redo starts from the same document and must mint the beams the same ids (ids.ts)
    this.beam ??= new AutoBeamCommand(measures);
    this.beam.apply(ctx);
    this.made = home ? "home" : "across";
    this.region = measures.map((measureIndex) => ({ measureIndex, staffN: 0 }));
    return this.region;
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    this.beam?.revert(ctx);
    for (const m of [...this.mementos].reverse()) {
      for (const k of Object.keys(m.el.attrs)) delete m.el.attrs[k];
      Object.assign(m.el.attrs, m.attrs);
    }
    return this.region;
  }
}

/** The other staff of the braced pair a staff belongs to — a keyboard's two — or null. */
function bracePartner(score: CoreScore, n: number): number | null {
  const walk = (grp: CoreElement): number | null => {
    for (const c of childElements(grp)) {
      if (c.tag !== "staffGrp") continue;
      const staves = childElements(c).filter((d) => d.tag === "staffDef").map((d) => Number(d.attrs["n"] ?? "1"));
      if (c.attrs["symbol"] === "brace" && staves.length === 2 && staves.includes(n)) return staves[0] === n ? staves[1]! : staves[0]!;
      const deeper = walk(c);
      if (deeper !== null) return deeper;
    }
    return null;
  };
  return walk(score.scoreDef);
}

/**
 * ONE note of a chord drawn on the other staff of the brace (the second
 * round, 2026-12-02: a chord with one note on the other staff in nine
 * lessons of Concone and in op. 68 No. 23 — alt+b moves a chord whole).
 * The note stays in its chord and its voice and says, with its own @staff,
 * where it is drawn; Verovio joins the two staves with the chord's one
 * stem. The same call again brings it back to the rest of its chord.
 *
 * Nothing else is touched: the chord's marks stand by the chord, and the
 * accidentals pass already reads a note's own @staff (accidentals.ts).
 * Refused when it would put EVERY note of the chord there — that is the
 * whole chord on the other staff, which alt+b writes, in one form.
 */
export class ChordNoteStaffCommand implements Command {
  readonly label = "one chord note on the other staff";
  made: "across" | "home" | null = null;
  /** The staff the note is drawn on after the last apply. */
  staffN = 0;
  private memento: { el: CoreElement; attrs: Record<string, string> } | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly chordId: string,
    private readonly noteId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = null;
    this.made = null;
    const ref = ctx.index.byId.get(this.chordId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    const chord = measure && locate(measure, this.chordId);
    if (!ref || !chord || chord.tag !== "chord") throw new Error("this is not a chord — alt+b, from a note of one staff to a note of the other, draws notes on the other staff");
    const notes = childElements(chord).filter((c) => c.tag === "note");
    const note = notes.find((n) => n.attrs["xml:id"] === this.noteId);
    if (!note) throw new Error("that note of the chord was not found");
    const other = bracePartner(ctx.score, ref.drawnStaffN);
    if (note.attrs["staff"] === undefined) {
      if (other === null) throw new Error("this staff is not one of a braced pair — there is no other staff for the note to be drawn on");
      if (notes.every((n) => n === note || n.attrs["staff"] === String(other))) throw new Error("that would draw the whole chord on the other staff — alt+b does that");
    }
    this.memento = { el: note, attrs: { ...note.attrs } };
    if (note.attrs["staff"] !== undefined) delete note.attrs["staff"];
    else note.attrs["staff"] = String(other);
    this.made = note.attrs["staff"] === undefined ? "home" : "across";
    this.staffN = Number(note.attrs["staff"] ?? ref.drawnStaffN);
    this.region = [{ measureIndex: ref.measureIndex, staffN: 0 }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) {
      for (const k of Object.keys(this.memento.el.attrs)) delete this.memento.el.attrs[k];
      Object.assign(this.memento.el.attrs, this.memento.attrs);
    }
    return this.region;
  }
}

/**
 * A line from one note to another — a voice-leading line, a glide (the
 * Album campaign: dotted voice-leading lines in two pieces, a wavy glide in
 * a third). The user, 2026-11-27, once it was seen that Verovio draws
 * nothing for a <line>: "we need to use something like
 * `<gliss staff="1" startid="#note-1" endid="#note-2" lform="solid" />`,
 * remember that note one need to occurs before note 2". A <gliss> Verovio
 * draws, straight from notehead to notehead — within a staff, between
 * voices, between staves, over a barline (rendered, each).
 *
 * Between two notes or chords, any voices, any staves: the line runs from
 * the one that starts FIRST, lives in that one's measure, and names the
 * staves its ends are drawn on. The key cycles its form — none → solid →
 * dotted → wavy → none — and `made` says where it stands. Two notes that
 * start together are refused: neither comes first.
 */
export class CycleLineCommand implements Command {
  readonly label = "line from note to note";
  made: "solid" | "dotted" | "wavy" | null = null;
  private memento: { measure: CoreElement; at: number; before: CoreElement | null; after: CoreElement | null } | null = null;
  private region: DirtyRegion[] = [];
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();

  constructor(
    private readonly startId: string,
    private readonly endId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    let a = ctx.index.byId.get(this.startId);
    let b = ctx.index.byId.get(this.endId);
    if (!a || !b) throw new Error("line ends not found");
    if (a.id === b.id) throw new Error("a line needs two different notes");
    if ((a.tag !== "note" && a.tag !== "chord") || (b.tag !== "note" && b.tag !== "chord")) throw new Error("a line runs from note to note");
    const when = (r: NonNullable<typeof a>): Fraction => {
      const layer = layerOf(ctx.score, r.measureIndex, r.staffN, r.layerN);
      return (layer && spansIn(layer).get(r.id)?.from) ?? F0;
    };
    const order = a.measureIndex !== b.measureIndex ? a.measureIndex - b.measureIndex : fCmp(when(a), when(b));
    if (order === 0) throw new Error("these two notes start together — a line runs from a note to one that comes after it");
    if (order > 0) [a, b] = [b, a];
    const measure = ctx.score.measures[a.measureIndex];
    if (!measure) throw new Error("start measure not found");
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) this.region.push({ measureIndex: m, staffN: 0 });
    const deref = (v: string | undefined) => (v ? v.replace(/^#/, "") : undefined);
    const at = measure.children.findIndex((c) => typeof c !== "string" && c.tag === "gliss" && deref(c.attrs["startid"]) === a!.id && deref(c.attrs["endid"]) === b!.id);
    const NEXT: Record<string, "dotted" | "wavy" | null> = { solid: "dotted", dotted: "wavy", wavy: null };
    if (at >= 0) {
      const existing = measure.children[at] as CoreElement;
      const form = existing.attrs["lform"] ?? "solid";
      const next = form in NEXT ? NEXT[form]! : null; // a form the key does not know (dashed): off
      if (next === null) {
        measure.children.splice(at, 1);
        this.memento = { measure, at, before: existing, after: null };
      } else {
        const changed: CoreElement = { ...existing, attrs: { ...existing.attrs, lform: next } };
        measure.children[at] = changed;
        this.memento = { measure, at, before: existing, after: changed };
      }
      this.made = next;
    } else {
      const staff = a.drawnStaffN === b.drawnStaffN ? String(a.drawnStaffN) : `${Math.min(a.drawnStaffN, b.drawnStaffN)} ${Math.max(a.drawnStaffN, b.drawnStaffN)}`;
      const el: CoreElement = { tag: "gliss", attrs: { "xml:id": this.minted.next(), staff, startid: `#${a.id}`, endid: `#${b.id}`, lform: "solid" }, children: [] };
      measure.children.push(el);
      this.memento = { measure, at: measure.children.length - 1, before: null, after: el };
      this.made = "solid";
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
 * A tie between two voices (the Held list, lifted 2026-11-27; the Album
 * campaign: nine times — the last eighth of one voice tied to the same
 * pitch in another, in this measure or the next). The tie key joins a note
 * to its neighbour in its own voice with @tie; between voices there is no
 * neighbour, so this one is a `<tie startid endid>` element, from the note
 * that starts first to the one after it. A chord's end is its note of the
 * shared pitch; every pitch the two events share is tied. The same pair
 * again takes the ties away.
 *
 * The pass over the accidentals already reads a <tie> element: the note it
 * ends on sounds what its first note does.
 */
export class ToggleVoiceTieCommand implements Command {
  readonly label = "tie between voices";
  made: "tied" | "untied" | null = null;
  private removed: { measure: CoreElement; at: number; el: CoreElement }[] = [];
  private added: { measure: CoreElement; el: CoreElement }[] = [];
  private unsigned: AccidMemento[] = [];
  private region: DirtyRegion[] = [];
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();

  constructor(
    private readonly aId: string,
    private readonly bId: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.removed = [];
    this.added = [];
    this.unsigned = [];
    this.made = null;
    let a = ctx.index.byId.get(this.aId);
    let b = ctx.index.byId.get(this.bId);
    if (!a || !b) throw new Error("tie ends not found");
    if ((a.tag !== "note" && a.tag !== "chord") || (b.tag !== "note" && b.tag !== "chord")) throw new Error("a tie joins two notes");
    if (a.staffN === b.staffN && a.layerN === b.layerN) throw new Error("these are one voice's notes — the tie key on the first of them ties it to the next");
    const when = (r: NonNullable<typeof a>): Fraction => {
      const layer = layerOf(ctx.score, r.measureIndex, r.staffN, r.layerN);
      return (layer && spansIn(layer).get(r.id)?.from) ?? F0;
    };
    const order = a.measureIndex !== b.measureIndex ? a.measureIndex - b.measureIndex : fCmp(when(a), when(b));
    if (order === 0) throw new Error("these two notes start together — a tie holds a note into one that comes after it");
    if (order > 0) [a, b] = [b, a];
    const measure = ctx.score.measures[a.measureIndex]!;
    const notes = (r: NonNullable<typeof a>): CoreElement[] => {
      const el = locate(ctx.score.measures[r.measureIndex]!, r.id)!;
      return el.tag === "chord" ? childElements(el).filter((c) => c.tag === "note") : [el];
    };
    const pairs: [CoreElement, CoreElement][] = [];
    const free = notes(b);
    for (const na of notes(a)) {
      const at = free.findIndex((nb) => nb.attrs["pname"] === na.attrs["pname"] && nb.attrs["oct"] === na.attrs["oct"]);
      if (at >= 0) pairs.push([na, free.splice(at, 1)[0]!]);
    }
    if (pairs.length === 0) throw new Error("a tie joins two notes of the same pitch — these share none");
    if (pairs.some(([x, y]) => x.attrs["xml:id"] === undefined || y.attrs["xml:id"] === undefined)) throw new Error("tie ends have no id");
    this.region = [];
    for (let m = a.measureIndex; m <= b.measureIndex; m++) this.region.push({ measureIndex: m, staffN: 0 });
    const tieOf = ([x, y]: [CoreElement, CoreElement]) => measure.children.find((c) => typeof c !== "string" && c.tag === "tie" && c.attrs["startid"] === `#${x.attrs["xml:id"]}` && c.attrs["endid"] === `#${y.attrs["xml:id"]}`) as CoreElement | undefined;
    if (pairs.every((p) => tieOf(p))) {
      for (const p of pairs) {
        const el = tieOf(p)!;
        const at = measure.children.indexOf(el);
        measure.children.splice(at, 1);
        this.removed.push({ measure, at, el });
      }
      this.made = "untied";
    } else {
      for (const p of pairs) {
        if (tieOf(p)) continue;
        const el: CoreElement = { tag: "tie", attrs: { "xml:id": this.minted.next(), staff: String(a.drawnStaffN), startid: `#${p[0].attrs["xml:id"]}`, endid: `#${p[1].attrs["xml:id"]}` }, children: [] };
        measure.children.push(el);
        this.added.push({ measure, el });
        // The held note IS its first note, and an engraver prints no accidental on it (the user,
        // 2026-11-26, for the tie key): a sign on it that only repeats what the first note sounds comes
        // off. Untied, the pass over the accidentals writes it back.
        const held = writtenAccid(p[1]);
        const first = writtenAccid(p[0]) ?? gesturalAccid(p[0]);
        const SEMI: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2 };
        if (held !== undefined && SEMI[held] !== undefined && SEMI[held] === (first === undefined ? 0 : SEMI[first])) {
          this.unsigned.push(accidMemento(p[1]));
          setAccid(p[1], "accid", undefined);
        }
      }
      this.made = "tied";
    }
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.unsigned].reverse()) restoreAccidMemento(m);
    for (const ad of [...this.added].reverse()) ad.measure.children.splice(ad.measure.children.indexOf(ad.el), 1);
    for (const r of [...this.removed].reverse()) r.measure.children.splice(r.at, 0, r.el);
    return this.region;
  }
}

/**
 * One arpeggio over events of several voices or staves (the Held list,
 * lifted 2026-11-27; the Album campaign: eight pieces — a chord whose notes
 * belong to two voices, a sign that runs through both hands). The ornament
 * key puts an arpeggio on ONE chord; this one names every event it runs
 * through (`@plist`, and `@startid` for the first), all of which must
 * start together. The same events again take it away.
 */
export class ToggleArpegAcrossCommand implements Command {
  readonly label = "arpeggio across voices";
  made: "set" | "removed" | null = null;
  private memento: { measure: CoreElement; at: number; el: CoreElement; added: boolean } | null = null;
  private region: DirtyRegion[] = [];
  /** The ids this command mints, the same on every apply (ids.ts). */
  private readonly minted = new MintedIds();

  constructor(private readonly ids: string[]) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.minted.rewind();
    this.memento = null;
    this.made = null;
    const refs = [...new Set(this.ids)].map((id) => ctx.index.byId.get(id));
    if (refs.length < 2 || refs.some((r) => !r || (r.tag !== "note" && r.tag !== "chord"))) throw new Error("an arpeggio across voices runs through two or more notes or chords");
    const all = refs as NonNullable<(typeof refs)[number]>[];
    const first = all[0]!;
    if (all.some((r) => r.measureIndex !== first.measureIndex)) throw new Error("the notes of an arpeggio stand in one measure");
    const when = (r: (typeof all)[number]): Fraction => {
      const layer = layerOf(ctx.score, r.measureIndex, r.staffN, r.layerN);
      return (layer && spansIn(layer).get(r.id)?.from) ?? F0;
    };
    if (all.some((r) => fCmp(when(r), when(first)) !== 0)) throw new Error("the notes of an arpeggio start together — these do not");
    // from the top staff down, as it is read
    const ordered = [...all].sort((x, y) => x.drawnStaffN - y.drawnStaffN || x.layerN - y.layerN);
    const plist = ordered.map((r) => `#${r.id}`).join(" ");
    const measure = ctx.score.measures[first.measureIndex]!;
    this.region = [{ measureIndex: first.measureIndex, staffN: 0 }];
    const same = (c: CoreElement): boolean => c.tag === "arpeg" && c.attrs["order"] !== "nonarp" && (c.attrs["plist"] ?? "").split(/\s+/).filter(Boolean).sort().join(" ") === plist.split(" ").sort().join(" ");
    const at = measure.children.findIndex((c) => typeof c !== "string" && same(c));
    if (at >= 0) {
      this.memento = { measure, at, el: measure.children[at] as CoreElement, added: false };
      measure.children.splice(at, 1);
      this.made = "removed";
    } else {
      const staff = [...new Set(ordered.map((r) => r.drawnStaffN))].join(" ");
      const el: CoreElement = { tag: "arpeg", attrs: { "xml:id": this.minted.next(), staff, startid: `#${ordered[0]!.id}`, plist }, children: [] };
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
