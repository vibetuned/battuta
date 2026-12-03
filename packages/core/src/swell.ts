/**
 * A hairpin under ONE note, read (alone.ts writes it; the user,
 * 2026-11-27). Kept apart from the command because every edit has to
 * know one thing about it, and the command loads after startup:
 *
 * a SWELL — < > under one note — is two hairpins, and the second has no
 * note of its own. The first is a crescendo from the note to a beat
 * inside it (`startid` + `tstamp2`); the second a decrescendo from that
 * beat to the note's end (`tstamp` + `tstamp2`), on the same staff. MEI
 * has no single element for it, and a hairpin that starts by time cannot
 * also name a note (Verovio reads the note and drops the beat). So what
 * removes, copies or turns over the first half has to ask here for the
 * second: nothing else ties them.
 */
import { CoreElement, childElements } from "./xml.js";
import type { Fraction } from "./durations.js";

/** A beat as MEI writes one, from a time counted in whole notes from the measure's start: 1 is its first beat. */
export const beatAt = (time: Fraction, unit: number): string => String(Math.round((1 + (time.num / time.den) * unit) * 10000) / 10000);

/**
 * How far a `tstamp2` reaches: the measures past its own, and the beat there ("1m+2.5" → [1, "2.5"]) — null when
 * there is none. A span that ends this way in a LATER measure counts measures, where one that names a note does
 * not: the tiles stub it by that count (tile.ts), an edit that puts measures between keeps its end where it was
 * (stranded.ts), and a copy that leaves its last measure behind leaves it behind too (clipboard.ts).
 */
export const reachOf = (v: string | undefined): [number, string] | null => {
  const m = /^(\d+)m\+(.+)$/.exec(v ?? "");
  return m ? [Number(m[1]), m[2]!] : null;
};

/** The beat a `tstamp2` names inside its own measure ("0m+3" → "3"); null when it reaches into another. */
export const beatOfTstamp2 = (v: string | undefined): string | null => /^0m\+(.+)$/.exec(v ?? "")?.[1] ?? null;

/**
 * The notes a hairpin written by TIME AT BOTH ENDS stands inside — the one its start is in, the one its end is in
 * (the same, where it lies inside one note) — or null: it is not one. Such a hairpin (alone.ts: HairpinMidCommand,
 * 2026-12-02) has `tstamp` and `tstamp2` and no `startid` or `endid`, which a reader draws from; the two notes are
 * named in its `@plist`, which a reader does not draw from (rendered, Verovio 6.2: the same wedge with and without
 * it). By them it is found, taken, carried and copied as a hairpin is whose ends name notes — and by them it is
 * told from a swell's second half, which names nothing at all.
 */
export const insideOf = (c: CoreElement): [string, string] | null => {
  if (c.tag !== "hairpin" || c.attrs["startid"] !== undefined || c.attrs["endid"] !== undefined) return null;
  const ids = (c.attrs["plist"] ?? "").split(/\s+/).filter((t) => t.startsWith("#")).map((t) => t.slice(1));
  return ids.length ? [ids[0]!, ids[ids.length - 1]!] : null;
};

/**
 * Is what a mark names (`id`) this event — the event itself, or a note of it? A hairpin written on a NOTE names
 * the note, and goes on naming it when another pitch makes the note a chord's: the event is then the chord.
 */
export function namesEvent(measure: CoreElement, eventId: string, id: string | undefined): boolean {
  if (id === undefined) return false;
  if (id === eventId) return true;
  const chord = (function find(el: CoreElement): CoreElement | null {
    for (const c of childElements(el)) {
      if (c.attrs["xml:id"] === eventId) return c;
      const hit = find(c);
      if (hit) return hit;
    }
    return null;
  })(measure);
  return chord?.tag === "chord" && childElements(chord).some((n) => n.attrs["xml:id"] === id);
}

/** A hairpin that starts on an event and ends by time, inside its measure: the one under a note alone. */
export const isHairpinAlone = (c: CoreElement): boolean =>
  c.tag === "hairpin" && c.attrs["startid"] !== undefined && c.attrs["endid"] === undefined && beatOfTstamp2(c.attrs["tstamp2"]) !== null;

/**
 * The second half of the swell this crescendo opens, if it opens one: a
 * decrescendo with no note, starting on the beat where it ends, on its
 * staff. Two voices of one staff can each swell over the same beats: the
 * halves pair off in the order they stand in the measure.
 */
export function swellPartner(measure: CoreElement, first: CoreElement): CoreElement | null {
  if (!isHairpinAlone(first) || first.attrs["form"] !== "cres") return null;
  const beat = beatOfTstamp2(first.attrs["tstamp2"]);
  const staff = first.attrs["staff"];
  const all = childElements(measure);
  const firsts = all.filter((c) => isHairpinAlone(c) && c.attrs["form"] === "cres" && c.attrs["staff"] === staff && beatOfTstamp2(c.attrs["tstamp2"]) === beat);
  const seconds = all.filter((c) => c.tag === "hairpin" && c.attrs["form"] === "dim" && c.attrs["startid"] === undefined && c.attrs["endid"] === undefined && c.attrs["plist"] === undefined && c.attrs["staff"] === staff && c.attrs["tstamp"] === beat && beatOfTstamp2(c.attrs["tstamp2"]) !== null);
  return seconds[firsts.indexOf(first)] ?? null;
}

/** What an event carries of this kind: a crescendo, a decrescendo or a swell under it alone — with its elements — or null. */
export function hairpinAloneOf(measure: CoreElement, eventId: string): { form: "cres" | "dim" | "swell"; els: CoreElement[] } | null {
  // …one that starts on it — or, by time at both ends, lies inside it and no other note (`insideOf`)
  const first = childElements(measure).find((c) => (isHairpinAlone(c) && namesEvent(measure, eventId, c.attrs["startid"]!.slice(1))) || insideOf(c)?.every((id) => namesEvent(measure, eventId, id)));
  if (!first) return null;
  const second = swellPartner(measure, first);
  if (second) return { form: "swell", els: [first, second] };
  return { form: first.attrs["form"] === "dim" ? "dim" : "cres", els: [first] };
}
