/**
 * Accidentals, written and sounding. MEI keeps two: @accid, the accidental
 * on the page, and @accid.ges, the one the note SOUNDS with — which a
 * reader of the page supplies: the key signature, unless a written
 * accidental earlier in the measure (same staff, letter and octave) has
 * changed it, and a note tied in keeps the pitch it is tied from.
 *
 * battuta writes @accid.ges into the document, on open and after every
 * edit (as part of the edit's undo step), wherever a note without a
 * written accidental sounds altered — the convention of Verovio's own
 * imports (a B under one flat carries accid.ges="f"; a natural sounds
 * natural and carries none). Without it every other reader — Verovio's
 * MIDI values among them, probed with 6.2.0 — hears the bare letter: a B♭
 * written as the key spells it would sound B♮ everywhere but in battuta.
 *
 * An EDIT keeps the pitch of the notes it does not touch (the user,
 * 2026-11-26, on the Album campaign's bug 3 — until then the page was
 * simply read again, and an accidental entered in one voice changed the
 * later unmarked note of another). A note the edit left alone — the same
 * id, letter, octave and written accidental — that would now READ
 * differently is written the accidental that keeps it sounding what it
 * did: a ♮, or the one the key or an earlier note had given it. A change
 * of KEY SIGNATURE is such an edit (the user, 2026-11-27: the F of a piece
 * in C, given one sharp, "stay F with a ♮ printed") — the signature
 * changes how the music is written, not what it is. Two things still read
 * the page: a note the edit made or changed, and a note tied from another,
 * which is that note held. Opening a file is a reading too. One note an
 * edit changes is held like one it left alone: a note moved by whole
 * octaves (`Command.octaveMoved`) takes its alteration with it.
 *
 * Both of MEI's forms are read and written: the attributes on <note>, or
 * an <accid> child (the element form imports use, which may carry more —
 * an id, a cautionary flag). A note with an <accid> child keeps its
 * accidentals there.
 *
 * MIDI entry asks here too: a key pressed becomes a letter and an
 * accidental, spelled the way the key reads.
 */
import { CoreElement, childElements, findAll } from "./xml.js";
import { CoreScore } from "./score.js";
import { MeasureContext, resolveContexts } from "./context.js";
import { Fraction, F0, fAdd, fCmp, fMul, frac, eventDuration } from "./durations.js";
import type { Command, CommandContext, DirtyRegion } from "./commands.js";

/** Semitones of an MEI accidental value (written or gestural). */
const ALTER: Record<string, number> = { s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2, ts: 3, tf: -3, xs: 3, sx: 3, ns: 1, nf: -1 };
/** The gestural value for a sounding alteration. */
const GES: Record<string, string> = { "1": "s", "-1": "f", "0": "n", "2": "ss", "-2": "ff", "3": "ts", "-3": "tf" };

/** The written accidental for a sounding alteration (a double sharp is written x). */
const WRITTEN: Record<string, string> = { "1": "s", "-1": "f", "0": "n", "2": "x", "-2": "ff", "3": "ts", "-3": "tf" };

const SHARPS = ["f", "c", "g", "d", "a", "e", "b"];

/** Signed fifths of an MEI keysig ("3s" → 3, "2f" → -2, "0" → 0; anything else 0). */
export function keyFifths(keysig: string): number {
  const m = /^([0-7])([sf])$/.exec(keysig);
  return m ? Number(m[1]) * (m[2] === "s" ? 1 : -1) : 0;
}

/** The alteration a key signature gives a letter. */
function keyAlter(fifths: number, pname: string): number {
  const at = SHARPS.indexOf(pname);
  if (at < 0) return 0;
  if (fifths > 0) return at < fifths ? 1 : 0;
  return 6 - at < -fifths ? -1 : 0;
}

/** A note's <accid> child, when it uses MEI's element form. */
export function accidChild(note: CoreElement): CoreElement | undefined {
  return childElements(note).find((c) => c.tag === "accid");
}

/** A note's written accidental: its <accid> child's, else @accid. */
export function writtenAccid(note: CoreElement): string | undefined {
  return accidChild(note)?.attrs["accid"] ?? note.attrs["accid"];
}

/** A note's gestural accidental: its <accid> child's, else @accid.ges. */
export function gesturalAccid(note: CoreElement): string | undefined {
  return accidChild(note)?.attrs["accid.ges"] ?? note.attrs["accid.ges"];
}

/**
 * Set (or with `undefined` remove) one of a note's accidentals where the
 * note keeps them: on its <accid> child when it has one — the same
 * attribute on the note itself is then removed, never left to contradict
 * it — else on the note.
 */
export function setAccid(note: CoreElement, which: "accid" | "accid.ges", value: string | undefined): void {
  const child = accidChild(note);
  if (child) delete note.attrs[which];
  const holder = child ?? note;
  if (value === undefined) delete holder.attrs[which];
  else holder.attrs[which] = value;
  // editorial parentheses are round a WRITTEN accidental: with it gone they are round nothing, and no
  // key could take them off (the parentheses key asks for an accidental) — they go with it
  if (which === "accid" && value === undefined && child) delete child.attrs["enclose"];
}

/** Attribute snapshots of a note and its <accid> child, for exact reverts. */
export type AccidMemento = { el: CoreElement; before: Record<string, string> }[];
export function accidMemento(note: CoreElement): AccidMemento {
  const child = accidChild(note);
  return [{ el: note, before: { ...note.attrs } }, ...(child ? [{ el: child, before: { ...child.attrs } }] : [])];
}
export function restoreAccidMemento(m: AccidMemento): void {
  for (const { el, before } of m) el.attrs = { ...before };
}

interface Timed {
  note: CoreElement;
  /** The note or chord that holds the note — what the event index knows. */
  event: CoreElement;
  /** The staff of its voice — where it IS, and what a tie is counted by. */
  staffN: number;
  /**
   * The staff it is DRAWN on: its own @staff, its chord's, else its
   * voice's. A cross-staff note stays in its voice and is drawn on the
   * other staff (phase 14, slice 9), and a reader of the page reads its
   * accidentals THERE — it takes that staff's signs, and gives it its own.
   */
  drawn: number;
  layerN: string;
  onset: Fraction;
  /** The order the walk met it in, through the whole measure: at one onset, the page reads in this order. */
  seq: number;
}

/** Where an element stands in its measure's reading: its onset, the order the walk met it in, and the staff it is drawn on. */
interface Place {
  onset: Fraction;
  seq: number;
  drawn: number;
}

const staffAttr = (el: CoreElement): number | undefined => {
  const n = Number(el.attrs["staff"]);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/**
 * Every note of a measure in time order — every staff, every layer, a tie
 * keeping its voice. `places`, when given, is told where EVERY element
 * with an id stands — rests, measure rests, spaces and containers too — in
 * the same order: at one onset, an earlier staff reads before a later one,
 * an earlier layer before a later one, and within a layer the document's
 * order (a grace note before its main note).
 */
function measureTimeline(measure: CoreElement, places?: Map<string, Place>): Timed[] {
  const out: Timed[] = [];
  let seq = 0;
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    const staffN = Number(staff.attrs["n"] ?? "1");
    for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
      const layerN = layer.attrs["n"] ?? "1";
      const onset = { v: F0 };
      const place = (el: CoreElement, drawn: number): number => {
        const id = el.attrs["xml:id"];
        if (places && id !== undefined) places.set(id, { onset: onset.v, seq, drawn });
        return seq++;
      };
      const walk = (el: CoreElement, scale: Fraction): void => {
        for (const c of childElements(el)) {
          const drawn = staffAttr(c) ?? staffN;
          const at = place(c, drawn);
          if (c.tag === "note" || c.tag === "chord") {
            const notes = c.tag === "note" ? [c] : childElements(c).filter((n) => n.tag === "note");
            for (const note of notes) {
              const on = staffAttr(note) ?? drawn;
              out.push({ note, event: c, staffN, drawn: on, layerN, onset: onset.v, seq: note === c ? at : place(note, on) });
            }
            onset.v = fAdd(onset.v, fMul(eventDuration(c) ?? F0, scale));
          } else if (c.tag === "rest" || c.tag === "space") {
            onset.v = fAdd(onset.v, fMul(eventDuration(c) ?? F0, scale));
          } else if (c.tag === "tuplet") {
            walk(c, fMul(scale, frac(Number(c.attrs["numbase"] ?? "2"), Number(c.attrs["num"] ?? "3"))));
          } else {
            walk(c, scale); // beam, graceGrp, bTrem, fTrem, …
          }
        }
      };
      walk(layer, frac(1, 1));
    }
  }
  // a stable sort: at one onset the walk's order stands
  return out.sort((a, b) => fCmp(a.onset, b.onset));
}

/** What a note was before an edit: what decides its pitch, and what it sounded. */
interface NoteBefore {
  pname: string | undefined;
  oct: string | undefined;
  written: string | undefined;
  /** Semitones it sounded with; NaN when its accidental is one this module does not count in semitones. */
  alter: number;
}

/**
 * Every note with an id as it stands now — taken before an edit, so the
 * pass after it can tell the notes the edit left alone and keep their
 * pitch. The document is in step when this is taken (it was opened in step
 * and every edit leaves it so): a note sounds its written accidental, else
 * its gestural one, else natural.
 */
export function soundingBefore(score: CoreScore): Map<string, NoteBefore> {
  const out = new Map<string, NoteBefore>();
  // An id on two notes names neither: a file can be open with repeated ids
  // (the editor offers to repair them, it does not insist), and one note
  // must not be held to what its namesake sounded. Such notes read the page.
  const twice = new Set<string>();
  for (const measure of score.measures) {
    for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
      for (const note of findAll(staff, "note")) {
        const id = note.attrs["xml:id"];
        if (id === undefined) continue;
        if (out.has(id)) twice.add(id);
        const written = writtenAccid(note);
        const accid = written ?? gesturalAccid(note);
        out.set(id, { pname: note.attrs["pname"], oct: note.attrs["oct"], written, alter: accid === undefined ? 0 : (ALTER[accid] ?? NaN) });
      }
    }
  }
  for (const id of twice) out.delete(id);
  return out;
}

interface Sounding {
  note: CoreElement;
  /** The gestural accidental the note should carry (`undefined`: none). */
  ges: string | undefined;
  /** Set when the note is to be WRITTEN this accidental, to go on sounding what it did before the edit. */
  accid?: string;
  measureIndex: number;
  staffN: number;
}

/**
 * The gestural accidental each note should carry, as a reader of the page
 * hears it — key signature, the measure's earlier written accidentals,
 * ties carried over (@tie chains and <tie> elements alike) — for every
 * note WITHOUT a written accidental (`undefined`: it sounds natural and
 * carries none). Notes with a written accidental are left out: what they
 * sound is on the page.
 *
 * With `before` (the notes as they were before an edit), a note the edit
 * left alone that would read differently is not re-read: it comes back
 * with `accid`, the accidental to write on it — and that accidental then
 * stands on the page for the notes after it, so one sign serves a run.
 */
function soundingGestural(score: CoreScore, contexts: MeasureContext[], before?: Map<string, NoteBefore>, octaveMoved?: ReadonlySet<string>): Sounding[] {
  const out: Sounding[] = [];
  // <tie startid endid>: the end note sounds as its start did
  const tieStartOf = new Map<string, string>();
  for (const measure of score.measures) {
    for (const tie of findAll(measure, "tie")) {
      const start = tie.attrs["startid"]?.replace(/^#/, "");
      const end = tie.attrs["endid"]?.replace(/^#/, "");
      if (start && end) tieStartOf.set(end, start);
    }
  }
  const tieStarts = new Set(tieStartOf.values());
  const alterOfStart = new Map<string, number>();
  const tiedFrom = new Map<string, number>(); // @tie chains, per staff/layer/pitch
  score.measures.forEach((measure, m) => {
    // the measure's written accidentals so far, per staff they are DRAWN on — read in one pass through
    // the measure's time, so a tie is met in order whichever staves its two notes are drawn on
    const states = new Map<number, Map<string, number>>();
    for (const t of measureTimeline(measure)) {
      const staffN = t.staffN;
      const fifths = keyFifths((contexts[m]?.get(t.drawn) ?? contexts[m]?.get(staffN))?.keysig ?? "0");
      let state = states.get(t.drawn);
      if (!state) states.set(t.drawn, (state = new Map<string, number>()));
      const pname = t.note.attrs["pname"];
      const oct = t.note.attrs["oct"];
      if (!pname || oct === undefined) continue;
      const pitch = `${pname}${oct}`;
      const tieKey = `${staffN}/${t.layerN}/${pitch}`;
      const tie = t.note.attrs["tie"];
      const id = t.note.attrs["xml:id"];
      const w = writtenAccid(t.note);
      const startId = id !== undefined ? tieStartOf.get(id) : undefined;
      let alter: number;
      if (w !== undefined && ALTER[w] !== undefined) {
        alter = ALTER[w]!;
        state.set(pitch, alter);
      } else {
        let accid: string | undefined;
        if (startId !== undefined && alterOfStart.has(startId)) alter = alterOfStart.get(startId)!;
        else if ((tie === "t" || tie === "m") && tiedFrom.has(tieKey)) alter = tiedFrom.get(tieKey)!;
        else {
          alter = state.get(pitch) ?? keyAlter(fifths, pname);
          // the edit left this note alone (same letter, octave, no accidental written then or now) — or
          // moved it by octaves alone — and the page now reads it differently, an accidental before it or
          // the key signature over it having changed: it keeps its pitch, on the page
          const was = before && id !== undefined ? before.get(id) : undefined;
          if (was && was.pname === pname && (was.oct === oct || octaveMoved?.has(id!)) && was.written === undefined && !Number.isNaN(was.alter) && was.alter !== alter && WRITTEN[String(was.alter)] !== undefined) {
            alter = was.alter;
            accid = WRITTEN[String(alter)]!;
            state.set(pitch, alter);
          }
        }
        out.push({ note: t.note, ges: accid !== undefined || alter === 0 ? undefined : GES[String(alter)], ...(accid !== undefined && { accid }), measureIndex: m, staffN });
      }
      if (tie === "i" || tie === "m") tiedFrom.set(tieKey, alter);
      else tiedFrom.delete(tieKey);
      if (id !== undefined && tieStarts.has(id)) alterOfStart.set(id, alter);
    }
  });
  return out;
}

/**
 * Bring every note's @accid.ges in line with what it sounds. Returns what
 * it changed — attribute snapshots to revert by, and the measures touched.
 *
 * With `before` — `soundingBefore`, taken before an edit — the notes the
 * edit left alone keep their pitch: where the page would now read one of
 * them differently, its accidental is WRITTEN (see the top of this file).
 * Without it this is a plain reading of the page: what opening a file does.
 */
export function syncGesturalAccidentals(score: CoreScore, contexts: MeasureContext[], before?: Map<string, NoteBefore>, octaveMoved?: ReadonlySet<string>): { mementos: AccidMemento[]; region: DirtyRegion[]; wrote: { id: string; accid: string }[] } {
  const mementos: AccidMemento[] = [];
  const region = new Map<string, DirtyRegion>();
  /** The signs this pass WROTE to keep a pitch — the app's own, which it may take back (`AutoAccidentals`). */
  const wrote: { id: string; accid: string }[] = [];
  for (const { note, ges, accid, measureIndex, staffN } of soundingGestural(score, contexts, before, octaveMoved)) {
    if (accid !== undefined) {
      mementos.push(accidMemento(note));
      setAccid(note, "accid", accid);
      setAccid(note, "accid.ges", undefined); // the written one says what it sounds
      region.set(`${measureIndex}/${staffN}`, { measureIndex, staffN });
      const id = note.attrs["xml:id"];
      if (id !== undefined) wrote.push({ id, accid });
      continue;
    }
    const child = accidChild(note);
    const current = gesturalAccid(note);
    // in step only when it sits where the note keeps it, uncontradicted
    if (current === ges && (!child || note.attrs["accid.ges"] === undefined)) continue;
    mementos.push(accidMemento(note));
    setAccid(note, "accid.ges", ges);
    region.set(`${measureIndex}/${staffN}`, { measureIndex, staffN });
  }
  return { mementos, region: [...region.values()], wrote };
}

/**
 * The written accidentals that are THE APP'S OWN, by note id, with the
 * sign: one the pass above wrote to keep a pitch, or one a played key was
 * spelled with. A session's memory — nothing of it is in the file.
 *
 * Why it exists (2026-12-02; the second transcription round, twelve
 * pieces of two albums): such a sign was right when it was written and a
 * later edit made it unnecessary — E♭ E♮ E♭ played in, the first respelled
 * D♯, and the E kept a ♮ the print does not have; three chords moved to
 * the other staff one at a time, each given a ♮ the next one made
 * redundant. Nothing took it back.
 *
 * The user's rule: "we should try to keep it if is forced and is a valid
 * notation". So ONLY these are ever taken back, and only when the page
 * reads the same pitch without them. A sign a person pressed, and every
 * sign a file came with — its courtesy accidentals among them — is not in
 * this map and is never touched: that a sign is unnecessary does not say
 * who wanted it (an edit and its inverse would otherwise eat a printed
 * courtesy ♮ that was needed for a moment in between).
 */
export type AutoAccidentals = Map<string, string>;

/**
 * Take back the app's own signs the page no longer needs. A sign that is
 * not as the app wrote it any more — changed, removed, put in parentheses
 * — is the user's from then on: it leaves the map and stays as it is.
 */
function takeBackStale(score: CoreScore, contexts: MeasureContext[], auto: AutoAccidentals, fresh: ReadonlySet<string>, where: ReadonlySet<number>): { mementos: AccidMemento[]; region: DirtyRegion[]; dropped: [string, string][] } {
  const mementos: AccidMemento[] = [];
  const region = new Map<string, DirtyRegion>();
  const dropped: [string, string][] = [];
  if (auto.size === 0) return { mementos, region: [], dropped };
  score.measures.forEach((measure, measureIndex) => {
    // only where the edit was: a sign reads its own measure, and a piece played in remembers hundreds of them
    if (!where.has(measureIndex)) return;
    for (const t of measureTimeline(measure)) {
      const id = t.note.attrs["xml:id"];
      const sign = id !== undefined ? auto.get(id) : undefined;
      if (id === undefined || sign === undefined || fresh.has(id)) continue;
      const written = writtenAccid(t.note);
      const child = accidChild(t.note);
      if (written !== sign || child?.attrs["enclose"] !== undefined || child?.attrs["func"] !== undefined) {
        dropped.push([id, sign]); // not the sign the app wrote: the user's now
        continue;
      }
      const pname = t.note.attrs["pname"];
      const oct = Number(t.note.attrs["oct"]);
      const eventId = t.event.attrs["xml:id"];
      if (!pname || !Number.isFinite(oct) || eventId === undefined || ALTER[sign] === undefined) continue;
      // what the page reads there without it: the same pitch → the sign says nothing any more
      if (alterationsBefore(score, contexts, measureIndex, t.drawn, eventId)(pname, oct) !== ALTER[sign]) continue;
      mementos.push(accidMemento(t.note));
      setAccid(t.note, "accid", undefined);
      dropped.push([id, sign]);
      region.set(`${measureIndex}/${t.drawn}`, { measureIndex, staffN: t.drawn });
    }
  });
  return { mementos, region: [...region.values()], dropped };
}

/**
 * A command with the document's accidentals kept in step: the notes as
 * they stand, the inner command, then the sync that keeps the pitch of
 * what the command left alone — one undo step, reverted sync first. Every
 * edit runs through this (the session wraps them), so an entered note, a
 * toggled accidental, a key change or a transposition leaves the file
 * sounding as written for any reader, and changes no pitch but its own.
 */
export class WithGesturalAccidentals implements Command {
  readonly label: string;
  private mementos: AccidMemento[] = [];
  private region: DirtyRegion[] = [];
  /** What this apply did to the session's memory of its own signs, to undo with it: [id, the sign it had before]. */
  private autoSet: [string, string | undefined][] = [];
  private autoDropped: [string, string][] = [];

  constructor(
    readonly inner: Command,
    /** The session's memory of the signs the app wrote itself: with it, a sign of those that the edit made unnecessary is taken back. */
    private readonly auto?: AutoAccidentals,
  ) {
    this.label = inner.label;
  }

  apply(ctx: CommandContext): DirtyRegion[] {
    // taken on every apply — a redo too: it starts from the same document, so it writes the same signs
    const before = soundingBefore(ctx.score);
    const dirty = this.inner.apply(ctx);
    const contexts = resolveContexts(ctx.score);
    const synced = syncGesturalAccidentals(ctx.score, contexts, before, this.inner.octaveMoved);
    this.mementos = synced.mementos;
    this.region = synced.region;
    this.autoSet = [];
    this.autoDropped = [];
    if (this.auto) {
      // where the edit was: the measures it redrew, and those the pass above wrote in (a key change names every measure after it)
      const where = new Set([...dirty, ...synced.region].map((r) => r.measureIndex));
      const stale = takeBackStale(ctx.score, contexts, this.auto, new Set(synced.wrote.map((w) => w.id)), where);
      if (stale.mementos.length) {
        // a written sign went: what it said is carried by the note itself again (@accid.ges), where it sounds one
        const again = syncGesturalAccidentals(ctx.score, contexts);
        this.mementos = [...this.mementos, ...stale.mementos, ...again.mementos];
        this.region = mergeRegions(mergeRegions(this.region, stale.region), again.region);
      }
      for (const [id, sign] of stale.dropped) {
        this.auto.delete(id);
        this.autoDropped.push([id, sign]);
      }
      for (const w of synced.wrote) {
        this.autoSet.push([w.id, this.auto.get(w.id)]);
        this.auto.set(w.id, w.accid);
      }
    }
    return mergeRegions(dirty, this.region);
  }

  revert(ctx: CommandContext): DirtyRegion[] {
    for (const m of [...this.mementos].reverse()) restoreAccidMemento(m);
    if (this.auto) {
      for (const [id, had] of [...this.autoSet].reverse()) {
        if (had === undefined) this.auto.delete(id);
        else this.auto.set(id, had);
      }
      for (const [id, sign] of this.autoDropped) this.auto.set(id, sign);
    }
    return mergeRegions(this.inner.revert(ctx), this.region);
  }
}

function mergeRegions(a: DirtyRegion[], b: DirtyRegion[]): DirtyRegion[] {
  const seen = new Set(a.map((r) => `${r.measureIndex}/${r.staffN}`));
  return [...a, ...b.filter((r) => !seen.has(`${r.measureIndex}/${r.staffN}`))];
}

/**
 * The sounding alteration of a letter and octave just BEFORE an event —
 * what a note there without an accidental would sound: the key, unless a
 * written accidental earlier in the measure (same staff) changed it.
 *
 * The event is whatever a note can land on — a note, a chord, a rest, a
 * measure rest, a space, alone or inside a beam or a tuplet — and "before"
 * is the order `soundingGestural` reads the staff in, since that pass
 * decides what the entered note will sound: an earlier onset; at the same
 * onset an earlier layer, or what stands before it in its own layer (a
 * grace note). What stands at or after the event is not before it.
 *
 * `joins`: the note does not take the event's place, it is ADDED to it (a
 * second key held makes a chord, and the new note goes after the others) —
 * the event's own accidentals are then before it too.
 *
 * An event that is not in that staff of that measure is not guessed at:
 * the answer is NaN for every pitch, which no spelling matches, so
 * `spellMidi` writes the accidental and the note sounds the key pressed.
 * (Until the Album campaign of 2026-11-26 a rest was never found — the
 * search was among the notes — and every accidental of the measure, later
 * ones included, then counted.)
 */
export function alterationsBefore(score: CoreScore, contexts: MeasureContext[], measureIndex: number, staffN: number, eventId: string, joins = false): (pname: string, oct: number) => number {
  const state = new Map<string, number>();
  const measure = score.measures[measureIndex];
  const places = new Map<string, Place>();
  const timeline = measure ? measureTimeline(measure, places) : [];
  const target = places.get(eventId);
  if (!target) return () => NaN;
  // The staff the note will be DRAWN on: a note that takes the event's place is its voice's own; one
  // added to a chord is drawn with the chord — on the other staff, when the chord is a cross-staff one.
  const drawn = joins ? target.drawn : staffN;
  const fifths = keyFifths((contexts[measureIndex]?.get(drawn) ?? contexts[measureIndex]?.get(staffN))?.keysig ?? "0");
  for (const t of timeline) {
    if (t.drawn !== drawn) continue; // another staff's signs are not read here
    const order = fCmp(t.onset, target.onset);
    const own = joins && (t.note.attrs["xml:id"] === eventId || t.event.attrs["xml:id"] === eventId);
    if (!own && (order > 0 || (order === 0 && t.seq >= target.seq))) continue;
    const w = writtenAccid(t.note);
    const pname = t.note.attrs["pname"];
    if (w !== undefined && ALTER[w] !== undefined && pname) state.set(`${pname}${t.note.attrs["oct"]}`, ALTER[w]!);
  }
  return (pname, oct) => state.get(`${pname}${oct}`) ?? keyAlter(fifths, pname);
}

/** Line-of-fifths position → letter (C = 0, G = 1, F = -1, …). */
const FIFTHS_LETTERS = ["f", "c", "g", "d", "a", "e", "b"];

/**
 * Spell a MIDI note under a key. A spelling that needs no accidental where
 * it lands wins (B♭ under one flat is a plain B; after a written B♮ in the
 * measure, B♮ is a plain B too; B♯ in C♯ major is a plain B). Otherwise a
 * white key is its own letter with ♮ written (under one flat, B is B♮; in
 * E major, C is C♮ — never B♯), and a black key the spelling nearest the
 * key on the line of fifths, its accidental written: under one flat C♯
 * (D minor's leading tone) and E♭; in C, C♯ E♭ F♯ G♯ B♭.
 */
export function spellMidi(midi: number, fifths: number, alterationOf: (pname: string, oct: number) => number): { pname: string; oct: number; accid?: string } {
  const pc = ((midi % 12) + 12) % 12;
  const spellings: { pname: string; alter: number; oct: number; fifth: number }[] = [];
  for (let fifth = -8; fifth <= 12; fifth++) {
    if ((((fifth * 7) % 12) + 12) % 12 !== pc) continue;
    const alter = Math.floor((fifth + 1) / 7);
    spellings.push({ pname: FIFTHS_LETTERS[(((fifth + 1) % 7) + 7) % 7]!, alter, oct: Math.floor((midi - alter) / 12) - 1, fifth });
  }
  const centre = fifths + 2.5;
  const byKey = [...spellings].sort((a, b) => Math.abs(a.fifth - centre) - Math.abs(b.fifth - centre));
  const silent = byKey.find((s) => alterationOf(s.pname, s.oct) === s.alter);
  if (silent) return { pname: silent.pname, oct: silent.oct };
  const best = byKey.find((s) => s.alter === 0) ?? byKey[0]!;
  return { pname: best.pname, oct: best.oct, accid: GES[String(best.alter)]! };
}

const STEP_SEMITONES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const SIGN: Record<string, string> = { "-2": "𝄫", "-1": "♭", "0": "", "1": "♯", "2": "𝄪" };

/**
 * Respell: ONE note under its other name, sounding what it did — G♯ ↔ A♭,
 * B♯ ↔ C, E♯ ↔ F, C♭ ↔ B, F♭ ↔ E (phase 14, slice 5; the Album campaign's
 * bug 7: a MIDI key is spelled by the key signature, the print often has
 * the other name, and nothing could give one note of a chord another
 * letter). The names offered are the plain ones — a letter with at most one
 * sharp or flat; a note written with a double comes back to one of those,
 * and D, G and A, which have no second plain name, are refused.
 *
 * The accidental is written only where the page needs it: where the key
 * and the signs before the note would not already read the new name as
 * this pitch. The octave follows the letter (B♯3 is C4). A note of a chord
 * is named by its own id beside the chord's.
 *
 * Refused, changing nothing: a rest; a chord with no note named; a tied
 * note, in either form of tie (a tie holds one name on both sides — untie,
 * respell, tie again); a chord that already has a note on the new letter
 * and octave; an accidental this module does not count in semitones.
 */
export class RespellCommand implements Command {
  readonly label = "respell";
  /** What the last apply did, for the notice: "A♭4 → G♯4". */
  said = "";
  private memento: AccidMemento | null = null;
  private region: DirtyRegion[] = [];

  constructor(
    private readonly eventId: string,
    /** The note of the chord, when the event is one. */
    private readonly noteId?: string,
  ) {}

  apply(ctx: CommandContext): DirtyRegion[] {
    this.memento = null;
    const ref = ctx.index.byId.get(this.eventId);
    const measure = ref && ctx.score.measures[ref.measureIndex];
    if (!ref || !measure) throw new Error("respell target not found");
    if (ref.tag !== "note" && ref.tag !== "chord") throw new Error("respell needs a note — this is not one");
    const event = findAll(measure, ref.tag).find((e) => e.attrs["xml:id"] === this.eventId);
    if (!event) throw new Error("respell target not in its measure");
    let note = event;
    if (event.tag === "chord") {
      if (this.noteId === undefined) throw new Error("which note of the chord? (the picker asks)");
      const named = childElements(event).find((n) => n.tag === "note" && n.attrs["xml:id"] === this.noteId);
      if (!named) throw new Error("the chord has no such note");
      note = named;
    }
    const pname = note.attrs["pname"];
    const oct = Number(note.attrs["oct"]);
    if (!pname || STEP_SEMITONES[pname] === undefined || !Number.isFinite(oct)) throw new Error("respell needs a note with a letter and an octave");
    const accid = writtenAccid(note) ?? gesturalAccid(note);
    const alter = accid === undefined ? 0 : ALTER[accid];
    if (alter === undefined) throw new Error(`an accidental (${accid}) that is not counted in semitones cannot be respelled`);
    const id = note.attrs["xml:id"];
    const tied = note.attrs["tie"] !== undefined || (id !== undefined && ctx.score.measures.some((m) => findAll(m, "tie").some((t) => t.attrs["startid"] === `#${id}` || t.attrs["endid"] === `#${id}`)));
    if (tied) throw new Error("a tied note keeps one name on both sides — untie it, respell, and tie again");

    // every name of this key, on the line of fifths; the plain ones are a letter with at most one sign
    const midi = (oct + 1) * 12 + STEP_SEMITONES[pname]! + alter;
    const pc = ((midi % 12) + 12) % 12;
    const names: { pname: string; alter: number; oct: number; fifth: number }[] = [];
    for (let fifth = -15; fifth <= 19; fifth++) {
      if ((((fifth * 7) % 12) + 12) % 12 !== pc) continue;
      const a = Math.floor((fifth + 1) / 7);
      names.push({ pname: FIFTHS_LETTERS[(((fifth + 1) % 7) + 7) % 7]!, alter: a, oct: Math.floor((midi - a) / 12) - 1, fifth });
    }
    const here = names.find((n) => n.pname === pname && n.alter === alter);
    const plain = names.filter((n) => Math.abs(n.alter) <= 1);
    let next: (typeof names)[number] | undefined;
    if (here && plain.includes(here)) next = plain.length > 1 ? plain[(plain.indexOf(here) + 1) % plain.length] : undefined;
    else next = [...plain].sort((x, y) => Math.abs(x.fifth - (here?.fifth ?? 0)) - Math.abs(y.fifth - (here?.fifth ?? 0)))[0];
    const show = (n: { pname: string; alter: number; oct: number }) => `${n.pname.toUpperCase()}${SIGN[String(n.alter)] ?? ""}${n.oct}`;
    if (!next) throw new Error(`${show({ pname, alter, oct })} has no other name without a double accidental`);
    if (event.tag === "chord" && childElements(event).some((n) => n !== note && n.tag === "note" && n.attrs["pname"] === next.pname && n.attrs["oct"] === String(next.oct))) {
      throw new Error(`the chord already has a note written as ${next.pname.toUpperCase()}${next.oct}`);
    }
    // the sign is written only where the page would not read the new name as this pitch
    const reads = alterationsBefore(ctx.score, resolveContexts(ctx.score), ref.measureIndex, ref.staffN, id ?? this.eventId)(next.pname, next.oct);
    this.memento = accidMemento(note);
    note.attrs["pname"] = next.pname;
    note.attrs["oct"] = String(next.oct);
    setAccid(note, "accid", reads === next.alter ? undefined : WRITTEN[String(next.alter)]);
    setAccid(note, "accid.ges", undefined); // the pass over the accidentals writes what it sounds
    this.said = `${show({ pname, alter, oct })} → ${show(next)}`;
    this.region = [{ measureIndex: ref.measureIndex, staffN: ref.staffN }];
    return this.region;
  }

  revert(_ctx: CommandContext): DirtyRegion[] {
    if (this.memento) restoreAccidMemento(this.memento);
    return this.region;
  }
}

