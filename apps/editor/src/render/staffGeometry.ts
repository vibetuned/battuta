/**
 * Where a tile's drawing puts its staves, and what a row of tiles does with
 * that to stand level — apart from App.tsx so that test/row-level.test.ts
 * can drive this very code on real drawings. The edit view's row pass
 * (App.tsx, TileGrid) is its one caller.
 *
 * The pass: every tile is first drawn as it is and the gaps between its
 * staves are read. Each gap of the row then comes to the largest that gap
 * needs in any of the row's tiles (rowTargets), and a tile that has less in
 * a gap is drawn again with that spacing WRITTEN on the staff below the gap
 * — in the text that goes to the engraver (staffDef@spacing), never in the
 * document. So the staves of a row meet at the barlines, and a measure that
 * needs room between two of its staves widens that gap of its row and no
 * other.
 *
 * Until 2026-12-06 a row had ONE spacing — its largest need, in whole units,
 * no more than 48 — forced on every gap of every tile through Verovio's
 * spacingStaff option: one low passage under the viola spread its row at all
 * three gaps of a quartet.
 *
 * WHAT A WRITTEN SPACING GIVES (Verovio 6.2.0; the test pins each of these):
 * that spacing, exactly — staff by staff, fractions too, under Verovio's own
 * 12 and over the 48 its option stops at, on staves of any number of lines
 * and any size, and with nothing added above the first staff — whenever the
 * measure does not need more. A slur, a hairpin or low notes between the
 * staves do not change that.
 *
 * NOT ALWAYS, so the pass never takes it on trust: it looks at what writing
 * gave (showsWritten). What a measure needs is not one number where
 * something in it SPANS the gap and changes shape with it; then it can come
 * out wider than written. Two such things were found, and no tile off its
 * row without one of them, in every measure of 100 scores — the seven this
 * repository had that day and 93 outside it, by a scratch script that was
 * not kept (2026-12-06):
 *  - a slur or tie that names a staff on which none of its notes in the
 *    measure is written. Besides theirs: the Hymn to Joy's 18 ties that run
 *    from a note of one staff to a note of another and name both
 *    (staff="8 6"; its m24 holds the end of one, a note of staff 6). Or
 *    instead of theirs, staff="4" on notes of staff 3: more than four in
 *    ten of the slurs and ties of the MEI sample collection's Beethoven
 *    quartet op. 18 no. 1, a fixture here until that day and taken out for
 *    it (fixtures/README.md). Verovio draws such a curve as a loop across
 *    the staves, in the page view as well, and the loop grows with the
 *    gaps, another gap than its own included: up to 87 px off its row, in
 *    that quartet. That is in the file; with every such curve put on its
 *    notes' staves, in the tiles, every measure of the three fixtures that
 *    had them was level (the test shows a row of the Hymn both ways).
 *  - notes written across two staves, which is sound notation: their
 *    beams, stems and slurs span the gap. A measure that needs 12.94 and is
 *    written 12.94 comes out at 13.39 (the test's made-up measure, a slur
 *    over such notes). Small: under a unit in all but one of the 16
 *    measures seen, and under 9 px in that one.
 * Nothing here levels such a tile; the row shows whichever of its two
 * drawings stands less far off.
 *
 * WHAT FALLS OUTSIDE: a tile that does not have the staves of its row's
 * header (a staff that comes or goes in mid-row), and a staff drawn without
 * lines (it is not seen, so its tile counts as the former). Such a tile is
 * shown as first drawn and takes no part in its row's targets.
 */

export interface StaffGeometry {
  /** First staff line's offset from the viewBox top, in the outer viewBox's units (the row's baseline pin). */
  staffTop: number;
  /** The gaps between one staff and the next, top to bottom — bottom line to top line — in MEI units, exact (see parseStaffGeometry). */
  gaps: number[];
}

/**
 * One MEI unit in the drawing's inner space: Verovio's `unit` (9, never set
 * here) times its definition factor (10). Half the distance between two
 * lines of a full-size staff — and NOT to be read off a staff's own lines: a
 * small staff's stand closer, while a spacing is written, and comes out, in
 * these units all the same.
 */
const UNIT = 90;

/** The run of lines a staff's group opens with. */
const STAFF = /class="staff"[^>]*>((?:\s*<path d="M-?\d+ -?\d+ L-?\d+ -?\d+"[^>]*\/>)+)/g;
const LINE = /d="M-?\d+ (-?\d+) /g;

/**
 * Staff geometry parsed from a tile's SVG (`h` is the outer viewBox's
 * height; staff paths live in Verovio's inner definition-scale space).
 *
 * The gaps are worked out in the inner space, where the staff lines stand
 * on whole numbers, and nothing but the staff top is carried to the outer
 * one. Until 2026-12-06 everything was first divided by the ratio of the
 * two viewBox heights, and a gap of 12 units could come out as
 * 12.000000000000002: rounded up to a whole spacing, 13.
 *
 * A gap runs from the last line of one staff to the first of the next,
 * whatever lines the two have. Until 2026-12-06 it was the distance between
 * two first lines less the height of a five-line staff of the LAST staff's
 * size: right for full-size five-line staves, which was enough while every
 * tile of a row was forced to one number and only had to agree with its
 * neighbours — and not for a spacing that is written, which has to be the
 * true one (a six-line staff read 14 for 12, a small one 10, and a one-line
 * staff was not seen at all).
 */
export function parseStaffGeometry(svg: string, h: number): StaffGeometry {
  // The inner space's ratio to the outer viewBox depends on the render
  // scale (1000/scale, i.e. ×25 at scale 40) — derive it from the two
  // viewBoxes, never assume.
  const innerTag = svg.match(/<svg[^>]*class="definition-scale"[^>]*>/)?.[0];
  const innerH = Number(innerTag?.match(/viewBox="0 0 \d+ (\d+)"/)?.[1] ?? NaN);
  const factor = innerH > 0 && h > 0 ? innerH / h : 10;
  const staves: { top: number; bottom: number }[] = []; // each staff's first and last line, inner space
  for (const m of svg.matchAll(STAFF)) {
    let top = Infinity;
    let bottom = -Infinity;
    for (const line of m[1]!.matchAll(LINE)) {
      const y = Number(line[1]);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    staves.push({ top, bottom });
  }
  staves.sort((a, b) => a.top - b.top);
  const gaps: number[] = [];
  for (let i = 1; i < staves.length; i++) gaps.push((staves[i]!.top - staves[i - 1]!.bottom) / UNIT);
  return { staffTop: staves.length ? staves[0]!.top / factor : h * 0.4, gaps };
}

/**
 * What each gap of a row comes to: the largest that gap needs in any of the
 * row's tiles. `tiles` are the gaps of the row's tiles as first drawn;
 * `gapCount` is one less than the staves of the row's header, and a tile
 * with another count (or none: it could not be drawn) takes no part. []
 * when there is nothing to level by.
 *
 * NO UPPER LIMIT, and deliberately. The old 48 was Verovio's limit on its
 * option, not a choice made here, and a written spacing has none. A row is
 * as tall as its tallest tile whatever the others are given, so a limit
 * would keep a row lower only where two tiles need that much in DIFFERENT
 * gaps — at the price of both standing off the rest.
 */
export function rowTargets(tiles: Iterable<readonly number[]>, gapCount: number): number[] {
  let targets: number[] | null = null;
  for (const gaps of tiles) {
    if (gapCount < 1 || gaps.length !== gapCount) continue;
    targets = targets ? targets.map((t, i) => Math.max(t, gaps[i]!)) : [...gaps];
  }
  return targets ?? [];
}

/**
 * What to write into a tile's text for it to stand on its row's targets:
 * gap by gap, the target where the tile has less, null where it has it
 * already. null when there is nothing to write — the tile is level as it
 * is, or it has not the staves of its row.
 */
export function spacingsFor(gaps: readonly number[], targets: readonly number[]): (number | null)[] | null {
  if (gaps.length === 0 || gaps.length !== targets.length) return null;
  const out = gaps.map((g, i) => (g < targets[i]! ? targets[i]! : null));
  return out.some((s) => s !== null) ? out : null;
}

/**
 * A spacing as it is written. A quarter of an inner unit over the whole
 * one, to five places: the number Verovio makes of it is the whole one
 * whether it rounds or cuts (117 fractional gaps out of the corpus come
 * back to the inner unit).
 */
const written = (units: number): string => ((Math.round(units * UNIT) + 0.25) / UNIT).toFixed(5);

/** What tells one set of written spacings from another in a drawing's key ("" for none). */
export const spacingKey = (spacings: readonly (number | null)[]): string => (spacings.some((s) => s !== null) ? "-sp" + spacings.map((s) => (s === null ? "" : written(s))).join(",") : "");

/** A staffDef's opening tag: its attributes one by one, so that nothing inside a value is taken for a tag's end or for an attribute. */
const STAFF_DEF = /<staffDef\b((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /\s+([^\s=>/]+)\s*=\s*(?:"[^"]*"|'[^']*')/g;

/** The staves a tile's (or header's) text declares. */
export const staffDefCount = (xml: string): number => [...xml.matchAll(STAFF_DEF)].length;

/**
 * A tile's text with spacings written on its staves. `spacings[i]` is the
 * gap between the i-th staff the text declares and the next, and is written
 * on that next one — a staff's spacing is the room above it; null leaves
 * the staff as it is. A spacing the file wrote there itself is replaced,
 * not doubled (the tile as first drawn had it, so the target is no
 * smaller). null when the text does not declare the staves the spacings
 * are for.
 */
export function writeSpacings(xml: string, spacings: readonly (number | null)[]): string | null {
  const defs = [...xml.matchAll(STAFF_DEF)];
  if (defs.length !== spacings.length + 1) return null;
  let out = "";
  let at = 0;
  defs.forEach((m, i) => {
    const s = i > 0 ? spacings[i - 1] : null;
    if (s === null || s === undefined) return;
    const others = m[1]!.replace(ATTRIBUTE, (attribute, name: string) => (name === "spacing" ? "" : attribute));
    out += xml.slice(at, m.index) + `<staffDef${others} spacing="${written(s)}vu"${m[2]}>`;
    at = m.index + m[0].length;
  });
  return out + xml.slice(at);
}

/**
 * How far a drawing stands off its row: the farthest any of its staves
 * stands from where the row has it, in MEI units (a staff is off by all the
 * gaps above it together). 0 is level. Infinity for a drawing with other
 * staves, or none (it failed).
 */
export function offRow(gaps: readonly number[], targets: readonly number[]): number {
  if (gaps.length === 0 || gaps.length !== targets.length) return Infinity;
  let at = 0;
  let worst = 0;
  gaps.forEach((g, i) => {
    at += g - targets[i]!;
    worst = Math.max(worst, Math.abs(at));
  });
  return worst;
}

/**
 * Of a tile's two drawings — as it is (`drawn`), and with its spacings
 * written (`wrote`) — which the row shows: the written one, if it stands
 * closer to the row. It does wherever writing gives what was written, and
 * then it is level; where a loop makes it wider (the header's note),
 * whichever of the two is less off.
 */
export const showsWritten = (drawn: readonly number[], wrote: readonly number[], targets: readonly number[]): boolean => offRow(wrote, targets) < offRow(drawn, targets);
