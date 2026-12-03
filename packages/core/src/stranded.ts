/**
 * What hangs on a note goes with it.
 *
 * A mark — a slur, a dynamic, a hairpin, a pedal, a fermata, a fingering, a
 * breath mark, an ornament, a chord symbol, a repeat mark, a <tie>, a word
 * a file came with — is a child of its measure that names the note it
 * hangs on (@startid, @endid). An edit that takes the note away left the
 * mark in the file naming nothing, reached by no key and saved for good:
 * Verovio draws none of them, except a slur or a hairpin with one end left
 * (a stray curve or wedge) and a mark that carries a @tstamp beside the id
 * (at its beat). Found 2026-11-27, probing the breath mark, in nine edits:
 * delete to rests, a note or a rest entered over a note, a neighbour made
 * longer, a merge, a measure repeat, a beat repeat, a measure deleted
 * under the far end of a span — and a paste and a removed staff, each in a
 * case its own rule missed. A tie written on the notes themselves (@tie)
 * was left half — the note before still tying out, the note after still
 * tied in — and Verovio draws it across whatever now stands between them.
 *
 * The rule is the one pasting over a measure and removing a voice already
 * followed (arrange.ts): a mark goes when a note it hangs on goes — the
 * whole mark, a span that only ends there too. It is held here, in the pass
 * every edit runs in, and not once in each command:
 *
 *  - only what THIS edit stranded: a mark whose anchors all resolved before
 *    the edit and do not after it. A file that came with a mark naming
 *    nothing keeps it — an edit somewhere else is no reason to take it;
 *  - a tie half comes off a note when the note it was tied with is gone and
 *    nothing tied stands in its place. A tie that had no partner before the
 *    edit (one into a second ending, say) is left alone, and so is one whose
 *    partner is still in the document but no longer next to it;
 *  - in the same undo step, and BEFORE the accidentals are read: a note no
 *    longer held from another is a note of its own again, and keeps its
 *    pitch as any other does (accidentals.ts).
 *
 * A mark belongs to the MOMENT, and stays, unless it is about the note
 * itself (the user, 2026-11-27 — first "carry over what belongs to the
 * moment … and drop what belongs to the note (fingering, slur, ornament)",
 * then, asked about the kinds that named, "ok for all the mark, the
 * important thing is being consistent"). So ONE rule:
 *
 *  - of the NOTE, and gone with it: a fingering, an ornament (trill,
 *    mordent, turn, arpeggio), and what joins two notes — a slur, a <tie>,
 *    a line from note to note (<gliss>, <line>), a beam over a barline
 *    (<beamSpan>, handbeam.ts: it names every note under it, and goes when
 *    any of them does — and when an edit puts a measure between its ends,
 *    for it would be drawn across that measure, or makes one of them a
 *    note no beam joins, a grace note or a longer one);
 *  - of the MOMENT, every other kind, whoever wrote it: a dynamic, a
 *    hairpin, a pedal mark, a fermata, a breath mark, a chord symbol, a
 *    repeat mark, a word, a tempo, and whatever else a file from elsewhere
 *    hung on a note. It is hung on the event that now STARTS where the
 *    note started, in the same voice of the same measure — the rest a
 *    Delete left, the note typed over the old one — each anchor that died
 *    on its own heir. So a pitch corrected by retyping keeps its dynamic,
 *    and nothing the editor cannot write back is lost to an edit of the
 *    note under it.
 *
 * When nothing starts at that moment any more — a longer neighbour covers
 * it, a measure repeat stands there, the measure is gone — a mark of the
 * moment goes with the note too.
 */
import { CoreElement, childElements } from "./xml.js";
import { swellPartner, reachOf, insideOf } from "./swell.js";
import { CoreScore, refreshScore, staffForMark } from "./score.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";
import { controlRefs } from "./clipboard.js";
import { EVENT_TAGS } from "./events.js";
import { type Fraction, F0 as F_ZERO, eventDuration, frac, fAdd, fMul } from "./durations.js";

/** Every xml:id under the score element — the readings the flow skips too,
 * so "names nothing" means nothing — with the flow measure it stands in
 * (-1: none), and whether any note carries @tie. */
function idsOf(score: CoreScore): { at: Map<string, number>; anyTie: boolean } {
  const flow = new Map<CoreElement, number>();
  score.measures.forEach((el, i) => flow.set(el, i));
  const at = new Map<string, number>();
  let anyTie = false;
  const walk = (el: CoreElement, m: number): void => {
    const here = flow.get(el) ?? m;
    const id = el.attrs["xml:id"];
    if (id !== undefined && !at.has(id)) at.set(id, here);
    if (el.attrs["tie"] !== undefined) anyTie = true;
    for (const c of el.children) if (typeof c !== "string") walk(c, here);
  };
  walk(score.scoreEl, -1);
  return { at, anyTie };
}

/**
 * Do the notes a beam over a barline names all still take a beam — notes and chords, an eighth or shorter, none
 * a grace note? One made a grace note, or longer, by an edit that lifts no beams leaves the beam drawn over it.
 */
function takesBeam(score: CoreScore, at: ReadonlyMap<string, number>, refs: string[]): boolean {
  const find = (el: CoreElement, id: string): CoreElement | undefined => (el.attrs["xml:id"] === id ? el : childElements(el).reduce<CoreElement | undefined>((hit, c) => hit ?? find(c, id), undefined));
  return refs.every((r) => {
    const measure = score.measures[at.get(r) ?? -1];
    const el = measure && find(measure, r);
    return !!el && (el.tag === "note" || el.tag === "chord") && !el.attrs["grace"] && Number(el.attrs["dur"]) >= 8;
  });
}

interface TiedNote {
  el: CoreElement;
  measureIndex: number;
  staffN: number;
}

function layerEvents(el: CoreElement, out: CoreElement[]): void {
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (EVENT_TAGS.has(c.tag)) out.push(c);
    else layerEvents(c, out); // beam, tuplet, graceGrp, …
  }
}

const notesOf = (ev: CoreElement): CoreElement[] => (ev.tag === "note" ? [ev] : ev.tag === "chord" ? childElements(ev).filter((c) => c.tag === "note") : []);

/**
 * The @tie links as the tie key makes and reads them (entry.ts): between an
 * event and the NEXT event of its voice — the first of the next measure,
 * after the last of this one — pitch by pitch, a note that ties out (i, m)
 * to a note that is tied in (m, t). `partner` holds both halves of every
 * link, `${id}/out` and `${id}/in`, each naming the other note; `tied`,
 * every note that carries @tie at all.
 */
function tieHalves(score: CoreScore): { partner: Map<string, string>; tied: Map<string, TiedNote> } {
  const partner = new Map<string, string>();
  const tied = new Map<string, TiedNote>();
  const last = new Map<string, { ev: CoreElement; m: number }>();
  const link = (a: CoreElement, b: CoreElement): void => {
    const outs = notesOf(a).filter((n) => n.attrs["tie"] === "i" || n.attrs["tie"] === "m");
    if (outs.length === 0) return;
    const free = notesOf(b).filter((n) => n.attrs["tie"] === "t" || n.attrs["tie"] === "m");
    for (const na of outs) {
      const at = free.findIndex((nb) => nb.attrs["pname"] === na.attrs["pname"] && nb.attrs["oct"] === na.attrs["oct"]);
      if (at < 0) continue;
      const nb = free.splice(at, 1)[0]!;
      const ia = na.attrs["xml:id"];
      const ib = nb.attrs["xml:id"];
      if (ia === undefined || ib === undefined) continue;
      partner.set(`${ia}/out`, ib);
      partner.set(`${ib}/in`, ia);
    }
  };
  score.measures.forEach((measure, m) => {
    for (const staff of measure.children) {
      if (typeof staff === "string" || staff.tag !== "staff") continue;
      const staffN = Number(staff.attrs["n"] ?? "1");
      for (const layer of staff.children) {
        if (typeof layer === "string" || layer.tag !== "layer") continue;
        const events: CoreElement[] = [];
        layerEvents(layer, events);
        if (events.length === 0) continue;
        for (const ev of events) {
          for (const n of notesOf(ev)) {
            const id = n.attrs["xml:id"];
            if (id !== undefined && n.attrs["tie"] !== undefined) tied.set(id, { el: n, measureIndex: m, staffN });
          }
        }
        const voice = `${staffN}/${layer.attrs["n"] ?? "1"}`;
        const before = last.get(voice);
        if (before && before.m === m - 1) link(before.ev, events[0]!);
        for (let i = 0; i + 1 < events.length; i++) link(events[i]!, events[i + 1]!);
        last.set(voice, { ev: events[events.length - 1]!, m });
      }
    }
  });
  return { partner, tied };
}

/** Everything a mark names: its two anchors, and the events of its @plist (an arpeggio through several voices). */
const refsOf = (c: CoreElement): string[] => [...controlRefs(c), ...(c.attrs["plist"] ?? "").split(/\s+/).filter((t) => t.startsWith("#")).map((t) => t.slice(1))];

/** The marks that are about the note itself, or join two notes (see the top of this file): they go with it. Every other kind is of the moment. */
const OF_THE_NOTE: ReadonlySet<string> = new Set(["fing", "trill", "mordent", "turn", "arpeg", "slur", "tie", "gliss", "line", "beamSpan"]);
const ofTheMoment = (tag: string): boolean => !OF_THE_NOTE.has(tag);
/** What such a mark can be hung on: something that sounds or rests for a written time. */
const CARRIES: ReadonlySet<string> = new Set(["note", "chord", "rest", "space"]);

/** Where an event stands: its measure, its voice, and when it starts there. */
interface Moment {
  measure: CoreElement;
  /** `${staff n}/${layer n}`. */
  voice: string;
  /** Its onset from the barline as a reduced fraction, "num/den". */
  onset: string;
}

/** A measure's events with the moment each starts at — and a chord's notes at their chord's (`inChord`). */
function momentsIn(measure: CoreElement, each: (el: CoreElement, voice: string, onset: string, inChord: boolean) => void): void {
  for (const staff of measure.children) {
    if (typeof staff === "string" || staff.tag !== "staff") continue;
    for (const layer of staff.children) {
      if (typeof layer === "string" || layer.tag !== "layer") continue;
      const voice = `${staff.attrs["n"] ?? "1"}/${layer.attrs["n"] ?? "1"}`;
      let onset = F_ZERO;
      const walk = (el: CoreElement, scale: Fraction): void => {
        for (const c of el.children) {
          if (typeof c === "string") continue;
          if (EVENT_TAGS.has(c.tag)) {
            const key = `${onset.num}/${onset.den}`;
            each(c, voice, key, false);
            if (c.tag === "chord") for (const n of c.children) if (typeof n !== "string" && n.tag === "note") each(n, voice, key, true);
            onset = fAdd(onset, fMul(eventDuration(c) ?? F_ZERO, scale));
          } else if (c.tag === "tuplet") {
            walk(c, fMul(scale, frac(Number(c.attrs["numbase"] ?? "2"), Number(c.attrs["num"] ?? "3"))));
          } else {
            walk(c, scale); // beam, graceGrp, bTrem, …
          }
        }
      };
      walk(layer, frac(1, 1));
    }
  }
}

/** What an edit could strand, read before it. */
export interface StrandedBefore {
  /** The marks whose anchors all resolved → how many measures past its own each reached. */
  anchored: Map<CoreElement, number>;
  /** The same, by the mark's own id (a command may put a copy in its place). */
  anchoredById: Map<string, number>;
  /** The tie halves that had their partner (see tieHalves) — null: no note is tied. */
  ties: Map<string, string> | null;
  /** Where each event stands that a mark of the moment names, by the event's id. */
  moments: Map<string, Moment>;
  /** The beams over a barline whose notes all took a beam (see takesBeam). */
  beams: Set<CoreElement>;
  /** The spans that end by TIME in a later measure (`tstamp2` "1m+2": swell.ts) — each with its own measure and the one it ends in. */
  far: { el: CoreElement; from: CoreElement; to: CoreElement }[];
}

export function strandedBefore(score: CoreScore): StrandedBefore {
  const { at, anyTie } = idsOf(score);
  const anchored = new Map<CoreElement, number>();
  const anchoredById = new Map<string, number>();
  /** The measures that hold what a mark of the moment names → the ids named there. */
  const named = new Map<number, Set<string>>();
  const far: StrandedBefore["far"] = [];
  const beams = new Set<CoreElement>();
  score.measures.forEach((measure, m) => {
    for (const c of measure.children) {
      if (typeof c === "string" || c.tag === "staff") continue;
      const to = c.attrs["endid"] === undefined ? score.measures[m + (reachOf(c.attrs["tstamp2"])?.[0] || NaN)] : undefined;
      if (to) far.push({ el: c, from: measure, to });
      const refs = refsOf(c);
      if (refs.length === 0 || !refs.every((r) => at.has(r))) continue;
      const reach = Math.max(0, ...refs.map((r) => at.get(r)! - m));
      anchored.set(c, reach);
      if (c.tag === "beamSpan" && takesBeam(score, at, refs)) beams.add(c);
      const id = c.attrs["xml:id"];
      if (id !== undefined) anchoredById.set(id, reach);
      if (!ofTheMoment(c.tag)) continue;
      for (const r of refs) {
        const home = at.get(r)!;
        if (home < 0) continue;
        if (!named.has(home)) named.set(home, new Set());
        named.get(home)!.add(r);
      }
    }
  });
  const moments = new Map<string, Moment>();
  for (const [m, ids] of named) {
    const measure = score.measures[m]!;
    momentsIn(measure, (el, voice, onset) => {
      const id = el.attrs["xml:id"];
      if (id !== undefined && ids.has(id) && !moments.has(id)) moments.set(id, { measure, voice, onset });
    });
  }
  return { anchored, anchoredById, ties: anyTie ? tieHalves(score).partner : null, moments, far, beams };
}

/** What was taken, to put back by. */
export interface Stranded {
  marks: { measure: CoreElement; at: number; el: CoreElement }[];
  ties: { el: CoreElement; attrs: Record<string, string> }[];
  /** Marks of the moment hung on what took their note's place: as they were. */
  carried: { el: CoreElement; attrs: Record<string, string> }[];
  region: DirtyRegion[];
}

const NOTHING: Stranded = { marks: [], ties: [], carried: [], region: [] };

/**
 * After an edit: take out the marks it stranded, and the tie halves whose
 * other half it took. Returns what to put back on undo, and the measures to
 * draw again — every measure a taken span crossed.
 */
export function takeStranded(score: CoreScore, before: StrandedBefore): Stranded {
  if (before.anchored.size === 0 && before.far.length === 0 && (before.ties === null || before.ties.size === 0)) return NOTHING;
  const ids = idsOf(score).at;
  const taken: Stranded = { marks: [], ties: [], carried: [], region: [] };
  const seen = new Set<string>();
  const dirty = (measureIndex: number, staffN: number): void => {
    const key = `${measureIndex}/${staffN}`;
    if (seen.has(key)) return;
    seen.add(key);
    taken.region.push({ measureIndex, staffN });
  };

  // A span that ends by time in a later measure COUNTS measures ("2m+3"), where one that names a note does not.
  // When the edit put measures between its ends, or took some out, it still ends in the measure it ended in —
  // and when that measure is gone it goes, as a span does whose last note went (2026-12-02: the hairpins that
  // end inside a note are written this way, and a measure inserted under one moved its end a bar).
  for (const f of before.far) {
    const [m, to] = [score.measures.indexOf(f.from), score.measures.indexOf(f.to)];
    const at = f.from.children.indexOf(f.el);
    const reach = reachOf(f.el.attrs["tstamp2"]);
    if (m < 0 || at < 0 || !reach || reach[0] === to - m) continue;
    const staffN = Number(f.el.attrs["staff"]) || 1;
    dirty(m, staffN);
    if (to > m) {
      taken.carried.push({ el: f.el, attrs: { ...f.el.attrs } });
      f.el.attrs["tstamp2"] = `${to - m}m+${reach[1]}`;
      dirty(to, staffN);
    } else {
      f.from.children.splice(at, 1);
      taken.marks.push({ measure: f.from, at, el: f.el });
    }
  }

  /** The event that now starts where a note that is gone started, in its voice: the last one there (a grace note comes before its main note). */
  const standing = new Map<CoreElement, Map<string, string>>();
  /** The staff each heir is written in (its voice's) and DRAWN on (its own @staff, else the same): a carried mark's staff is decided by both. */
  const heirStaff = new Map<string, { staffN: number; drawnStaffN: number }>();
  const heirOf = (was: Moment | undefined): string | undefined => {
    if (!was || !score.measures.includes(was.measure)) return undefined;
    let there = standing.get(was.measure);
    if (!there) {
      there = new Map();
      const found = there;
      momentsIn(was.measure, (el, voice, onset, inChord) => {
        const id = el.attrs["xml:id"];
        if (id !== undefined && !inChord && CARRIES.has(el.tag)) {
          found.set(`${voice}@${onset}`, id);
          const staffN = Number(voice.slice(0, voice.indexOf("/")));
          heirStaff.set(id, { staffN, drawnStaffN: Number(el.attrs["staff"] ?? staffN) });
        }
      });
      standing.set(was.measure, there);
    }
    return there.get(`${was.voice}@${was.onset}`);
  };

  score.measures.forEach((measure, m) => {
    for (let i = measure.children.length - 1; i >= 0; i--) {
      const c = measure.children[i];
      if (c === undefined || typeof c === "string" || c.tag === "staff") continue;
      const refs = refsOf(c);
      const stands = refs.every((r) => ids.has(r));
      // a beam over a barline whose notes all stand, but further apart than they did: a measure was put between them
      const now = c.tag === "beamSpan" && stands ? Math.max(0, ...refs.map((r) => ids.get(r)! - m)) : 0;
      // …or one of them takes no beam any more: made a grace note, or a longer one, by an edit that lifts no beams
      const off = stands && before.beams.has(c) && !takesBeam(score, ids, refs);
      if (refs.length === 0 || (stands && !off && now <= (before.anchored.get(c) ?? now))) continue;
      const id = c.attrs["xml:id"];
      const was = before.anchored.get(c) ?? (id !== undefined ? before.anchoredById.get(id) : undefined);
      if (was === undefined) continue; // it named nothing before this edit: not this edit's to take
      const reach = Math.max(was, now);
      if (ofTheMoment(c.tag)) {
        // it belongs to the moment: hung on whatever starts there now — every dead anchor, or it goes
        const next: Record<string, string> = {};
        // an event named in a @plist cannot be given an heir: the mark goes — but for the two notes a hairpin by
        // time at both ends names (swell.ts: insideOf): they are its ends, and are handed on as ends are
        const listed = (c.attrs["plist"] ?? "").split(/\s+/).filter((t) => t.startsWith("#")).map((t) => t.slice(1));
        const heirs = insideOf(c) ? listed.map((r) => (ids.has(r) ? r : heirOf(before.moments.get(r)))) : null;
        let whole = heirs ? heirs.every((h) => h !== undefined) : listed.every((t) => ids.has(t));
        // a direction with a dashed line (alone.ts) is words AND a line: when the note the line ends on goes
        // with nothing in its place, the line goes — the words stay where they stand
        let lineGoes = false;
        for (const a of ["startid", "endid"] as const) {
          const ref = c.attrs[a]?.replace(/^#/, "");
          if (ref === undefined || ids.has(ref)) continue;
          const heir = heirOf(before.moments.get(ref));
          if (heir !== undefined) next[a] = `#${heir}`;
          else if (a === "endid" && c.tag === "dir") lineGoes = true;
          else whole = false;
        }
        if (whole) {
          // a swell's second half names no note and is found by the first's staff (swell.ts): asked for before the first moves
          const second = swellPartner(measure, c);
          taken.carried.push({ el: c, attrs: { ...c.attrs } });
          Object.assign(c.attrs, next);
          if (heirs) c.attrs["plist"] = heirs.map((h) => `#${h}`).join(" ");
          if (lineGoes) {
            delete c.attrs["endid"];
            delete c.attrs["extender"];
          }
          // the note that went may have been drawn on another staff (cross.ts) and its heir is not: a mark
          // that names one staff names the one its start now gives it (score.ts: staffForMark)
          const on = next["startid"] ? heirStaff.get(next["startid"].slice(1)) : undefined;
          if (on !== undefined && c.attrs["staff"] !== undefined && !/\s/.test(c.attrs["staff"])) c.attrs["staff"] = String(staffForMark(score, c.tag, on));
          if (second && second.attrs["staff"] !== c.attrs["staff"] && c.attrs["staff"] !== undefined) {
            taken.carried.push({ el: second, attrs: { ...second.attrs } });
            second.attrs["staff"] = c.attrs["staff"];
          }
          const named = (c.attrs["staff"] ?? "").split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
          for (const staffN of named.length ? named : childElements(measure).filter((st) => st.tag === "staff").map((st) => Number(st.attrs["n"] ?? "1"))) dirty(m, staffN);
          continue;
        }
      }
      const half = swellPartner(measure, c); // a swell goes whole (swell.ts): asked for while the first half still stands
      measure.children.splice(i, 1);
      taken.marks.push({ measure, at: i, el: c });
      if (half) {
        const at = measure.children.indexOf(half);
        measure.children.splice(at, 1);
        taken.marks.push({ measure, at, el: half });
      }
      const named = (c.attrs["staff"] ?? "").split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      for (let k = m; k <= Math.min(score.measures.length - 1, m + reach); k++) {
        const staves = named.length ? named : childElements(score.measures[k]!).filter((s) => s.tag === "staff").map((s) => Number(s.attrs["n"] ?? "1"));
        for (const staffN of staves) dirty(k, staffN);
      }
    }
  });

  if (before.ties) {
    let after: ReturnType<typeof tieHalves> | null = null;
    const changed = new Set<CoreElement>();
    for (const [half, partnerId] of before.ties) {
      if (ids.has(partnerId)) continue; // the other note is still in the document
      after ??= tieHalves(score);
      if (after.partner.has(half)) continue; // something tied stands where it stood
      const cut = half.lastIndexOf("/");
      const note = after.tied.get(half.slice(0, cut));
      if (!note) continue; // gone itself, or its tie already taken off by the command
      const tie = note.el.attrs["tie"];
      const next = half.slice(cut + 1) === "in" ? (tie === "m" ? "i" : tie === "t" ? undefined : tie) : tie === "m" ? "t" : tie === "i" ? undefined : tie;
      if (next === tie) continue;
      if (!changed.has(note.el)) {
        changed.add(note.el);
        taken.ties.push({ el: note.el, attrs: { ...note.el.attrs } });
      }
      if (next === undefined) delete note.el.attrs["tie"];
      else note.el.attrs["tie"] = next;
      dirty(note.measureIndex, note.staffN);
    }
  }

  // a span has left the tree: the tile span-end index is kept per measures array
  if (taken.marks.length) refreshScore(score);
  return taken;
}

/** Put back what takeStranded took, to the byte (attribute order included). */
export function restoreStranded(taken: Stranded): void {
  for (const t of [...taken.ties, ...taken.carried].reverse()) {
    for (const k of Object.keys(t.el.attrs)) delete t.el.attrs[k];
    Object.assign(t.el.attrs, t.attrs);
  }
  for (const m of [...taken.marks].reverse()) m.measure.children.splice(m.at, 0, m.el);
}

/**
 * A command that strands nothing: the marks and ties as they stand, the
 * inner command, then whatever it left hanging on a note that is gone taken
 * out with it — one undo step. Every edit runs through this, inside the
 * pass over the accidentals (the session wraps them in that order).
 */
export class WithNothingStranded implements Command {
  readonly label: string;
  private taken: Stranded = NOTHING;

  constructor(readonly inner: Command) {
    this.label = inner.label;
  }

  /** The inner command's, after each apply: the pass over the accidentals asks the command IT wraps (commands.ts). */
  octaveMoved?: ReadonlySet<string>;

  apply(ctx: CommandContext): DirtyRegion[] {
    const before = strandedBefore(ctx.score);
    const dirty = this.inner.apply(ctx);
    const moved = this.inner.octaveMoved;
    if (moved) this.octaveMoved = moved;
    else delete this.octaveMoved;
    this.taken = takeStranded(ctx.score, before);
    return merge(dirty, this.taken.region);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    restoreStranded(this.taken);
    const dirty = this.inner.revert(ctx);
    if (this.taken.marks.length) refreshScore(ctx.score); // the spans are back
    return merge(dirty, this.taken.region);
  }
}

function merge(a: DirtyRegion[], b: DirtyRegion[]): DirtyRegion[] {
  if (b.length === 0) return a;
  const seen = new Set(a.map((r) => `${r.measureIndex}/${r.staffN}`));
  return [...a, ...b.filter((r) => !seen.has(`${r.measureIndex}/${r.staffN}`))];
}
