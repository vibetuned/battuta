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

/** The beat a `tstamp2` names inside its own measure ("0m+3" → "3"); null when it reaches into another. */
export const beatOfTstamp2 = (v: string | undefined): string | null => /^0m\+(.+)$/.exec(v ?? "")?.[1] ?? null;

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
  const seconds = all.filter((c) => c.tag === "hairpin" && c.attrs["form"] === "dim" && c.attrs["startid"] === undefined && c.attrs["endid"] === undefined && c.attrs["staff"] === staff && c.attrs["tstamp"] === beat && beatOfTstamp2(c.attrs["tstamp2"]) !== null);
  return seconds[firsts.indexOf(first)] ?? null;
}

/** What an event carries of this kind: a crescendo, a decrescendo or a swell under it alone — with its elements — or null. */
export function hairpinAloneOf(measure: CoreElement, eventId: string): { form: "cres" | "dim" | "swell"; els: CoreElement[] } | null {
  const first = childElements(measure).find((c) => isHairpinAlone(c) && c.attrs["startid"] === `#${eventId}`);
  if (!first) return null;
  const second = swellPartner(measure, first);
  if (second) return { form: "swell", els: [first, second] };
  return { form: first.attrs["form"] === "dim" ? "dim" : "cres", els: [first] };
}
