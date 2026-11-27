/**
 * Short measures — a pickup, a short close, a first ending cut to complement
 * an upbeat: `metcon="false"` in the file (phase 14, slice 3).
 *
 * The meter does not say how long such a measure is; its voices do. So a
 * short measure holds no whole-measure rest of the editor's making — that
 * rest could not say its length — and every command that would write one
 * asks here what silence is in this measure. The duration check exempts a
 * short measure, so this is what keeps its voices the same length.
 */
import { CoreElement, childElements } from "./xml.js";
import { Fraction, fCmp, layerDuration, decomposeDuration } from "./durations.js";

/** Is this a short measure? */
export const isShort = (measure: CoreElement): boolean => measure.attrs["metcon"] === "false";

/**
 * The length of a short measure: the longest of its voices that say theirs.
 * Null for a full measure — and for a short one in which every voice is a
 * whole-measure rest (a file from elsewhere: nothing in it says its length).
 */
export function shortLength(measure: CoreElement): Fraction | null {
  if (!isShort(measure)) return null;
  let longest: Fraction | null = null;
  for (const staff of childElements(measure).filter((c) => c.tag === "staff")) {
    for (const layer of childElements(staff).filter((c) => c.tag === "layer")) {
      const d = layerDuration(layer);
      if (d.fillsMeasure || d.unresolved > 0) continue;
      if (!longest || fCmp(d.total, longest) > 0) longest = d.total;
    }
  }
  return longest && fCmp(longest, { num: 0, den: 1 }) > 0 ? longest : null;
}

/**
 * What an EMPTY voice holds in this measure, without ids (the caller gives
 * them, as it does for the layer it builds): a whole-measure rest — or, in a
 * short measure that says its length, rests of that length.
 */
export function silenceIn(measure: CoreElement): CoreElement[] {
  const length = shortLength(measure);
  if (!length) return [{ tag: "mRest", attrs: {}, children: [] }];
  return decomposeDuration(length).map((d) => ({ tag: "rest", attrs: d.dots ? { dur: d.dur, dots: String(d.dots) } : { dur: d.dur }, children: [] }));
}
