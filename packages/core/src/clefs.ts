/**
 * A clef inside a measure is the STAFF's, whichever voice it is written
 * in (2026-12-02; the second transcription round, Concone's Leçon 33).
 *
 * In the file a clef change is a `<clef>` in a layer, before the event it
 * takes effect at. Verovio reads it for THAT layer only until the next
 * barline: a second voice of the staff went on being drawn — in battuta's
 * own tiles as in any other program's render — under the old clef, its
 * notes at the wrong height, for the rest of the measure (rendered, 6.2:
 * a C3 under a bass clef drawn where the treble clef has it).
 *
 * The form Verovio does read is the clef in every voice (rendered): a
 * copy in each other layer, before its first event at or after the
 * clef's moment, with `visible="false"` — one clef is drawn, no room is
 * taken, and every voice is read under it. So:
 *
 *  - the DOCUMENT holds the clef once, where it was entered, and every
 *    reading of it here is by the staff's time (`clefInForceAt`,
 *    `clefAtEnd`): never stale, whatever is typed into another voice
 *    later;
 *  - what is DRAWN and what is SAVED has the copies (`addClefCopies`,
 *    `withClefCopies`): a tile, the page view, the file;
 *  - a copy says what it is — `copyof="#<the clef's id>"` — and is taken
 *    out again when a file is opened (`dropClefCopies`), so it is never
 *    edited, never drifts from its clef, and a file saved twice is the
 *    same file.
 *
 * A clef that ends a voice (no event after it) is the NEXT measure's,
 * where every voice reads it already: it needs no copy.
 */
import { CoreElement, childElements } from "./xml.js";
import { type Fraction, F0, eventDuration, fAdd, fMul, fCmp, frac } from "./durations.js";

/** What takes time in a layer (events.ts's EVENT_TAGS; named here to keep this module free of the index). */
const TIMED = new Set(["note", "chord", "rest", "space", "mRest", "mSpace", "beatRpt", "mRpt", "multiRest"]);

interface Timed {
  el: CoreElement;
  parent: CoreElement;
  onset: Fraction;
  /** When it ends: its onset and its written length, as its tuplets scale it. */
  end: Fraction;
}
interface ClefAt {
  el: CoreElement;
  /** When it takes effect: the onset of the event it stands before — null for a clef that ends the voice. */
  moment: Fraction | null;
}

/** A layer's events with their onsets, and its clefs with the moment each takes effect. */
function timesIn(layer: CoreElement): { events: Timed[]; clefs: ClefAt[] } {
  const events: Timed[] = [];
  const clefs: ClefAt[] = [];
  let onset = F0;
  let pending: ClefAt[] = [];
  const walk = (el: CoreElement, scale: Fraction): void => {
    for (const c of childElements(el)) {
      if (c.tag === "clef") {
        const at: ClefAt = { el: c, moment: null };
        clefs.push(at);
        pending.push(at);
      } else if (TIMED.has(c.tag)) {
        for (const p of pending) p.moment = onset;
        pending = [];
        const end = fAdd(onset, fMul(eventDuration(c) ?? F0, scale));
        events.push({ el: c, parent: el, onset, end });
        onset = end;
      } else if (c.tag === "tuplet") {
        walk(c, fMul(scale, frac(Number(c.attrs["numbase"] ?? "2") || 2, Number(c.attrs["num"] ?? "3") || 3)));
      } else {
        walk(c, scale); // a beam, …
      }
    }
  };
  walk(layer, frac(1, 1));
  return { events, clefs };
}

/** An event of a measure with when it starts and ends, whichever staff and voice it is in — null when it is not in the measure. */
export function timedIn(measure: CoreElement, id: string): { onset: Fraction; end: Fraction } | null {
  for (const staff of childElements(measure)) {
    if (staff.tag !== "staff") continue;
    for (const layer of childElements(staff)) {
      const hit = layer.tag === "layer" && timesIn(layer).events.find((e) => e.el.attrs["xml:id"] === id);
      if (hit) return hit;
    }
  }
  return null;
}

/** When an event of a measure starts — null when it is not in the measure. */
export const onsetIn = (measure: CoreElement, id: string): Fraction | null => timedIn(measure, id)?.onset ?? null;

const layersOf = (staff: CoreElement): CoreElement[] => childElements(staff).filter((c) => c.tag === "layer");

/** Is there a `<clef>` anywhere under this? Almost no staff of almost no measure has one: asked first, it spares the walk through its time. */
function hasClef(el: CoreElement): boolean {
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.tag === "clef" || hasClef(c)) return true;
  }
  return false;
}

/** A copy this module made for the engraver: marked, hidden, never the document's. */
export const isClefCopy = (el: CoreElement): boolean => el.tag === "clef" && el.attrs["copyof"] !== undefined && el.attrs["visible"] === "false";

/** The staff's clef changes inside this measure, in the order they take effect (a clef that ends a voice is not one of them). */
function timeline(staff: CoreElement): { el: CoreElement; layer: CoreElement; moment: Fraction }[] {
  const out: { el: CoreElement; layer: CoreElement; moment: Fraction }[] = [];
  for (const layer of layersOf(staff)) {
    for (const c of timesIn(layer).clefs) if (c.moment !== null && !isClefCopy(c.el)) out.push({ el: c.el, layer, moment: c.moment });
  }
  // stable: clefs at one moment keep their voices' order, and the last of them is the one in force
  return out.sort((a, b) => fCmp(a.moment, b.moment));
}

/**
 * The `<clef>` in force at an event of this staff's measure — the last one
 * that took effect at or before the event's onset, in ANY voice — or null
 * when the measure's own clef still holds. `not` leaves one clef out (the
 * one a command is about to change).
 */
export function clefInForceAt(staff: CoreElement, eventId: string, not: CoreElement | null = null): CoreElement | null {
  if (!hasClef(staff)) return null;
  let onset: Fraction | null = null;
  for (const layer of layersOf(staff)) {
    const hit = timesIn(layer).events.find((e) => e.el.attrs["xml:id"] === eventId);
    if (hit) {
      onset = hit.onset;
      break;
    }
  }
  if (onset === null) return null;
  let found: CoreElement | null = null;
  for (const c of timeline(staff)) {
    if (c.el === not) continue;
    if (fCmp(c.moment, onset) > 0) break;
    found = c.el;
  }
  return found;
}

/**
 * The `<clef>` the measures AFTER this one read, from this staff's measure:
 * a clef that ends a voice (the change at the next barline is stored
 * there), else the last one that took effect in it. Null: none here.
 */
export function clefAtEnd(staff: CoreElement): CoreElement | null {
  return clefEndingVoice(staff)?.el ?? lastClefInside(staff);
}

/**
 * The `<clef>` that ENDS a voice of this staff's measure — no event after
 * it — with the element it is a child of: the change at the next barline,
 * or, in the piece's last measure, the clef a da capo goes back to. Null:
 * none.
 */
export function clefEndingVoice(staff: CoreElement): { el: CoreElement; parent: CoreElement } | null {
  if (!hasClef(staff)) return null;
  let trailing: CoreElement | null = null;
  for (const layer of layersOf(staff)) {
    for (const c of timesIn(layer).clefs) if (c.moment === null && !isClefCopy(c.el)) trailing = c.el;
  }
  if (!trailing) return null;
  const parentOf = (el: CoreElement): CoreElement | null => {
    for (const c of childElements(el)) {
      if (c === trailing) return el;
      const hit = parentOf(c);
      if (hit) return hit;
    }
    return null;
  };
  const parent = parentOf(staff);
  return parent ? { el: trailing, parent } : null;
}

/** The last `<clef>` that took effect INSIDE this staff's measure, in any voice (one that ends a voice is not one of them). Null: the measure's own clef holds to its end. */
export function lastClefInside(staff: CoreElement): CoreElement | null {
  if (!hasClef(staff)) return null;
  const all = timeline(staff);
  return all[all.length - 1]?.el ?? null;
}

/**
 * Give every voice of every staff of a measure the staff's clef changes:
 * a hidden copy before the voice's first event at or after each change
 * it does not carry itself. Returns what was added, to take it out again.
 */
export function addClefCopies(measure: CoreElement): { parent: CoreElement; el: CoreElement }[] {
  const added: { parent: CoreElement; el: CoreElement }[] = [];
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    const layers = layersOf(staff);
    if (layers.length < 2 || !hasClef(staff)) continue;
    const changes = timeline(staff);
    if (changes.length === 0) continue;
    for (const layer of layers) {
      // `has`: how far along the staff's changes this voice is — by its own clefs, or by a copy already given
      let has = -1;
      for (const event of timesIn(layer).events) {
        let latest = -1;
        for (let i = 0; i < changes.length && fCmp(changes[i]!.moment, event.onset) <= 0; i++) latest = i;
        for (let i = has + 1; i <= latest; i++) if (changes[i]!.layer === layer) has = i; // its own clef: nothing to copy
        // …nor where it has a clef of its own at that very moment (a file with the change written in each voice)
        if (latest > has && changes.some((c) => c.layer === layer && fCmp(c.moment, changes[latest]!.moment) === 0)) has = latest;
        if (latest <= has) continue;
        has = latest;
        const from = changes[latest]!.el;
        const attrs: Record<string, string> = { copyof: `#${from.attrs["xml:id"] ?? ""}` };
        for (const k of ["shape", "line", "dis", "dis.place"]) if (from.attrs[k] !== undefined) attrs[k] = from.attrs[k]!;
        attrs["visible"] = "false";
        const el: CoreElement = { tag: "clef", attrs, children: [] };
        event.parent.children.splice(event.parent.children.indexOf(event.el), 0, el);
        added.push({ parent: event.parent, el });
      }
    }
  }
  return added;
}

/** Take out what `addClefCopies` put in. */
export function removeClefCopies(added: readonly { parent: CoreElement; el: CoreElement }[]): void {
  for (const a of [...added].reverse()) {
    const at = a.parent.children.indexOf(a.el);
    if (at >= 0) a.parent.children.splice(at, 1);
  }
}

/** Run `fn` with every measure carrying its clef copies — what a file or a whole-score render is made from — and take them out again. */
export function withClefCopies<T>(measures: readonly CoreElement[], fn: () => T): T {
  const added = measures.flatMap((m) => addClefCopies(m));
  try {
    return fn();
  } finally {
    removeClefCopies(added);
  }
}

/** A file opened: the copies a save put in are not the document's (they are made again whenever it is drawn or saved). */
export function dropClefCopies(root: CoreElement): void {
  root.children = root.children.filter((c) => typeof c === "string" || !isClefCopy(c));
  for (const c of childElements(root)) dropClefCopies(c);
}
